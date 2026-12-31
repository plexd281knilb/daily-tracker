import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { sanitizeOptionalText } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED_CATS = new Set(["FOOD", "SKINCARE", "BOTH"]);

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const items = await prisma.triggerWatchItem.findMany({
    orderBy: [{ createdAt: "desc" }],
  });

  return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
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

  const rawTerm = typeof body?.term === "string" ? body.term.trim().toLowerCase().slice(0, 80) : "";
  if (rawTerm.length < 2) {
    return NextResponse.json(
      { error: "Enter an ingredient or trigger word (min 2 characters)." },
      { status: 400 }
    );
  }
  const label = sanitizeOptionalText(body?.label, 80) || rawTerm.charAt(0).toUpperCase() + rawTerm.slice(1);
  const rawCat = String(body?.category || "BOTH").toUpperCase();
  const category = ALLOWED_CATS.has(rawCat) ? rawCat : "BOTH";
  const sourceNote = sanitizeOptionalText(body?.sourceNote, 200);

  const item = await prisma.triggerWatchItem.upsert({
    where: { term: rawTerm },
    update: { label, category, sourceNote },
    create: { term: rawTerm, label, category, sourceNote },
  });

  return NextResponse.json({ item }, { status: 201 });
}
