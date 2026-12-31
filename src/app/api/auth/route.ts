import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import {
  attachSessionCookie,
  clearSessionCookie,
  getSessionFromRequest,
  hashPasscode,
  signSessionToken,
  verifyHashedPasscode,
} from "@/lib/session";
import { sanitizeOptionalText } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  await ensureSqlitePragmas();
  const [authenticated, config] = await Promise.all([
    getSessionFromRequest(req),
    prisma.appConfig.findUnique({
      where: { id: "global" },
      select: { id: true, profileName: true, flareThreshold: true },
    }),
  ]);

  return NextResponse.json(
    {
      authenticated,
      needsSetup: !config,
      profileName: authenticated ? config?.profileName || "Daily Tracker" : undefined,
      flareThreshold: authenticated ? config?.flareThreshold ?? 5 : undefined,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(req: NextRequest) {
  await ensureSqlitePragmas();
  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const mode = String(body?.mode || "login").toLowerCase();
  const passcode = typeof body?.passcode === "string" ? body.passcode.trim() : "";

  const existing = await prisma.appConfig.findUnique({ where: { id: "global" } });

  if (mode === "setup") {
    if (existing) {
      return NextResponse.json(
        { error: "Passcode is already set up. Please sign in." },
        { status: 409 }
      );
    }
    const confirm = typeof body?.confirmPasscode === "string" ? body.confirmPasscode.trim() : "";
    if (passcode.length < 4 || passcode.length > 64) {
      return NextResponse.json(
        { error: "Choose a PIN or passcode between 4 and 64 characters." },
        { status: 400 }
      );
    }
    if (confirm && confirm !== passcode) {
      return NextResponse.json({ error: "Passcodes do not match." }, { status: 400 });
    }
    const profileName = sanitizeOptionalText(body?.profileName, 60) || "Daily Tracker";
    const created = await prisma.appConfig.create({
      data: {
        id: "global",
        passcodeHash: hashPasscode(passcode),
        profileName,
        flareThreshold: 5,
      },
    });
    const token = await signSessionToken();
    const res = NextResponse.json({
      authenticated: true,
      profileName: created.profileName,
      flareThreshold: created.flareThreshold,
    });
    attachSessionCookie(res, token, req);
    return res;
  }

  if (!existing) {
    return NextResponse.json(
      { error: "First-time setup required. Please create a PIN/passcode." },
      { status: 409 }
    );
  }
  if (!passcode || !verifyHashedPasscode(passcode, existing.passcodeHash)) {
    return NextResponse.json({ error: "Incorrect PIN or passcode." }, { status: 401 });
  }

  const token = await signSessionToken();
  const res = NextResponse.json({
    authenticated: true,
    profileName: existing.profileName,
    flareThreshold: existing.flareThreshold,
  });
  attachSessionCookie(res, token, req);
  return res;
}

export async function PATCH(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const existing = await prisma.appConfig.findUnique({ where: { id: "global" } });
  if (!existing) {
    return NextResponse.json({ error: "App is not initialized." }, { status: 404 });
  }

  const data: { profileName?: string; flareThreshold?: number; passcodeHash?: string } = {};

  if (body?.profileName !== undefined) {
    const clean = sanitizeOptionalText(body.profileName, 60);
    if (!clean) {
      return NextResponse.json({ error: "Profile name cannot be blank." }, { status: 400 });
    }
    data.profileName = clean;
  }

  if (body?.flareThreshold !== undefined) {
    const t = Number(body.flareThreshold);
    if (!Number.isInteger(t) || t < 2 || t > 10) {
      return NextResponse.json(
        { error: "Flare threshold must be a whole number between 2 and 10." },
        { status: 400 }
      );
    }
    data.flareThreshold = t;
  }

  if (body?.newPasscode !== undefined && String(body.newPasscode).trim().length > 0) {
    const current = typeof body.currentPasscode === "string" ? body.currentPasscode.trim() : "";
    const next = typeof body.newPasscode === "string" ? body.newPasscode.trim() : "";
    const confirm = typeof body.confirmPasscode === "string" ? body.confirmPasscode.trim() : "";
    if (!verifyHashedPasscode(current, existing.passcodeHash)) {
      return NextResponse.json({ error: "Current passcode is incorrect." }, { status: 400 });
    }
    if (next.length < 4 || next.length > 64) {
      return NextResponse.json(
        { error: "New passcode must be between 4 and 64 characters." },
        { status: 400 }
      );
    }
    if (confirm !== next) {
      return NextResponse.json({ error: "New passcodes do not match." }, { status: 400 });
    }
    data.passcodeHash = hashPasscode(next);
  }

  const updated =
    Object.keys(data).length > 0
      ? await prisma.appConfig.update({ where: { id: "global" }, data })
      : existing;

  return NextResponse.json({
    profileName: updated.profileName,
    flareThreshold: updated.flareThreshold,
    passcodeUpdated: Boolean(data.passcodeHash),
  });
}

export async function DELETE(req: NextRequest) {
  const res = NextResponse.json({ authenticated: false });
  clearSessionCookie(res, req);
  return res;
}
