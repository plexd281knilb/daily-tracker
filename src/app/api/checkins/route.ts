import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import {
  isValidDateString,
  safeJsonStringArray,
  sanitizeOptionalText,
  toLocalDateString,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

function sanitizePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.startsWith("/api/uploads/") ? trimmed : null;
}

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const { searchParams } = new URL(req.url);
  const date = searchParams.get("date");
  const from = searchParams.get("from");
  const to = searchParams.get("to");

  const where: Record<string, unknown> = {};
  if (isValidDateString(date)) {
    where.localDate = date;
  } else if (isValidDateString(from) || isValidDateString(to)) {
    const range: Record<string, string> = {};
    if (isValidDateString(from)) range.gte = from;
    if (isValidDateString(to)) range.lte = to;
    where.localDate = range;
  }

  const rows = await prisma.handCheckIn.findMany({
    where,
    orderBy: [{ occurredAt: "desc" }],
    take: 400,
  });

  return NextResponse.json(
    {
      checkIns: rows.map((r) => ({
        ...r,
        symptoms: safeJsonStringArray(r.symptomsJson),
        areas: safeJsonStringArray(r.areasJson),
      })),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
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

  const severity = Number(body?.severity);
  if (!Number.isInteger(severity) || severity < 1 || severity > 10) {
    return NextResponse.json(
      { error: "Hand condition rating must be a whole number from 1 to 10." },
      { status: 400 }
    );
  }

  const rawOccurred =
    typeof body?.occurredAt === "string" ? new Date(body.occurredAt) : new Date();
  const occurredAt = Number.isNaN(rawOccurred.getTime()) ? new Date() : rawOccurred;
  const localDate = isValidDateString(typeof body?.localDate === "string" ? body.localDate : null)
    ? String(body!.localDate)
    : toLocalDateString(occurredAt);
  const timeSlot = sanitizeOptionalText(body?.timeSlot, 24)?.toUpperCase() || "MORNING";
  const symptoms = Array.isArray(body?.symptoms)
    ? body.symptoms.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 12)
    : [];
  const areas = Array.isArray(body?.areas)
    ? body.areas.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 10)
    : [];
  const photoUrl = sanitizePhotoUrl(body?.photoUrl);
  const notes = sanitizeOptionalText(body?.notes, 600);

  const created = await prisma.handCheckIn.create({
    data: {
      occurredAt,
      localDate,
      timeSlot,
      severity,
      symptomsJson: JSON.stringify(symptoms),
      areasJson: JSON.stringify(areas),
      photoUrl,
      notes,
    },
  });

  return NextResponse.json(
    {
      checkIn: {
        ...created,
        symptoms,
        areas,
      },
    },
    { status: 201 }
  );
}
