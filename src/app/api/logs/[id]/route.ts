import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { detectCommonIrritants, parseIngredientsList } from "@/lib/ingredients";
import { isValidDateString, sanitizeOptionalText, type ItemCategory } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set<ItemCategory>(["FOOD", "SKINCARE", "HOUSEHOLD"]);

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

  const existing = await prisma.exposureLog.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Log entry not found." }, { status: 404 });
  }

  const data: Record<string, unknown> = {};
  if (typeof body?.itemName === "string" && body.itemName.trim().length >= 2) {
    data.itemName = body.itemName.trim().slice(0, 140);
  }
  if (body?.brand !== undefined) data.brand = sanitizeOptionalText(body.brand, 80);
  if (body?.category !== undefined) {
    const c = String(body.category).toUpperCase();
    if (ALLOWED_CATEGORIES.has(c as ItemCategory)) data.category = c;
  }
  if (body?.timeSlot !== undefined) {
    data.timeSlot = sanitizeOptionalText(body.timeSlot, 24)?.toUpperCase() || existing.timeSlot;
  }
  if (isValidDateString(typeof body?.localDate === "string" ? body.localDate : null)) {
    data.localDate = String(body!.localDate);
  }
  if (typeof body?.occurredAt === "string") {
    const dt = new Date(body.occurredAt);
    if (!Number.isNaN(dt.getTime())) data.occurredAt = dt;
  }
  if (body?.notes !== undefined) data.notes = sanitizeOptionalText(body.notes, 600);
  if (body?.ingredientsRaw !== undefined) {
    const raw = sanitizeOptionalText(body.ingredientsRaw, 4000);
    const parsed = parseIngredientsList(raw);
    const allergens = detectCommonIrritants(parsed, raw);
    data.ingredientsRaw = raw;
    data.ingredientsJson = JSON.stringify(parsed);
    data.allergensJson = JSON.stringify(allergens);
  }

  const updated = await prisma.exposureLog.update({ where: { id }, data });
  return NextResponse.json({ log: updated });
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
  await prisma.exposureLog.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
