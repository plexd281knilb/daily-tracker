import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { detectCommonIrritants, parseIngredientsList } from "@/lib/ingredients";
import { sanitizeOptionalText, type ItemCategory } from "@/lib/utils";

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

  const existing = await prisma.productCatalog.findUnique({ where: { id } });
  if (!existing) {
    return NextResponse.json({ error: "Product not found." }, { status: 404 });
  }

  const data: Record<string, unknown> = {};
  if (typeof body?.name === "string" && body.name.trim().length >= 2) {
    data.name = body.name.trim().slice(0, 140);
  }
  if (body?.brand !== undefined) data.brand = sanitizeOptionalText(body.brand, 80);
  if (body?.category !== undefined) {
    const c = String(body.category).toUpperCase();
    if (ALLOWED_CATEGORIES.has(c as ItemCategory)) data.category = c;
  }
  if (typeof body?.isFavorite === "boolean") data.isFavorite = body.isFavorite;
  if (body?.ingredientsRaw !== undefined) {
    const raw = sanitizeOptionalText(body.ingredientsRaw, 4000);
    const parsed = parseIngredientsList(raw);
    const allergens = detectCommonIrritants(parsed, raw);
    data.ingredientsRaw = raw;
    data.ingredientsJson = JSON.stringify(parsed);
    data.allergensJson = JSON.stringify(allergens);
  }

  const updated = await prisma.productCatalog.update({ where: { id }, data });
  return NextResponse.json({ product: updated });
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
  await prisma.productCatalog.delete({ where: { id } }).catch(() => null);
  return NextResponse.json({ ok: true });
}
