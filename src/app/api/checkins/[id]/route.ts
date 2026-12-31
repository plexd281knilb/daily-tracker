import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { isValidDateString, sanitizeOptionalText } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();
  const { id } = await context.params;

  let body: Record<string, unknown> | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const existing = await prisma.handCheckIn.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Check-in not found." }, { status: 404 });
  }

  const data: Record<string, unknown> = {};
  if (body?.severity !== undefined) {
    const s = Number(body.severity);
    if (!Number.isInteger(s) || s < 1 || s > 10) {
      return NextResponse.json({ error: "Severity must be 1 to 10." }, { status: 400 });
    }
    data.severity = s;
  }
  if (body?.timeSlot !== undefined) {
    data.timeSlot = sanitizeOptionalText(body.timeSlot, 24)?.toUpperCase() || existing.timeSlot;
  }
  if (isValidDateString(typeof body?.localDate === "string" ? body.localDate : null)) {
    data.localDate = String(body!.localDate);
  }
  if (Array.isArray(body?.symptoms)) {
    data.symptomsJson = JSON.stringify(
      body.symptoms.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 12)
    );
  }
  if (Array.isArray(body?.areas)) {
    data.areasJson = JSON.stringify(
      body.areas.map((v) => String(v || "").trim()).filter(Boolean).slice(0, 10)
    );
  }
  if (body?.notes !== undefined) data.notes = sanitizeOptionalText(body.notes, 600);

  const updated = await prisma.handCheckIn.update({ where: { id }, data });
  return NextResponse.json({ checkIn: updated });
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();
  const { id } = await context.params;
  await prisma.handCheckIn.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
