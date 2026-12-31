import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { detectCommonIrritants, matchWatchlist, parseIngredientsList } from "@/lib/ingredients";
import { normalizeBarcode } from "@/lib/product-lookup";
import { safeJsonStringArray, sanitizeOptionalText, type ItemCategory } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set<ItemCategory>(["FOOD", "SKINCARE", "HOUSEHOLD"]);

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const { searchParams } = new URL(req.url);
  const q = (searchParams.get("q") || "").trim().toLowerCase();
  const favoritesOnly = searchParams.get("favorites") === "1";

  const [rows, watchlist] = await Promise.all([
    prisma.productCatalog.findMany({
      where: favoritesOnly ? { isFavorite: true } : undefined,
      orderBy: [{ isFavorite: "desc" }, { useCount: "desc" }, { updatedAt: "desc" }],
      take: 250,
    }),
    prisma.triggerWatchItem.findMany(),
  ]);

  const products = rows
    .map((p) => {
      const ingredients = safeJsonStringArray(p.ingredientsJson);
      const allergens = safeJsonStringArray(p.allergensJson);
      const watchlistHits = matchWatchlist(ingredients, p.ingredientsRaw, p.name, watchlist);
      return { ...p, ingredients, allergens, watchlistHits };
    })
    .filter((p) => {
      if (!q) return true;
      return `${p.name} ${p.brand || ""} ${p.barcode || ""} ${p.ingredientsRaw || ""}`
        .toLowerCase()
        .includes(q);
    });

  return NextResponse.json({ products }, { headers: { "Cache-Control": "no-store" } });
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

  const name = typeof body?.name === "string" ? body.name.trim().slice(0, 140) : "";
  if (name.length < 2) {
    return NextResponse.json({ error: "Product name is required." }, { status: 400 });
  }

  const rawCat = String(body?.category || "FOOD").toUpperCase();
  const category: ItemCategory = ALLOWED_CATEGORIES.has(rawCat as ItemCategory)
    ? (rawCat as ItemCategory)
    : "FOOD";
  const barcode = normalizeBarcode(typeof body?.barcode === "string" ? body.barcode : null);
  const brand = sanitizeOptionalText(body?.brand, 80);
  const ingredientsRaw = sanitizeOptionalText(body?.ingredientsRaw, 4000);
  const ingredients = parseIngredientsList(ingredientsRaw);
  const allergens = detectCommonIrritants(ingredients, ingredientsRaw);

  const created = barcode
    ? await prisma.productCatalog.upsert({
        where: { barcode },
        update: {
          name,
          brand,
          category,
          ingredientsRaw,
          ingredientsJson: JSON.stringify(ingredients),
          allergensJson: JSON.stringify(allergens),
          isFavorite: body?.isFavorite === true,
        },
        create: {
          barcode,
          name,
          brand,
          category,
          ingredientsRaw,
          ingredientsJson: JSON.stringify(ingredients),
          allergensJson: JSON.stringify(allergens),
          isFavorite: body?.isFavorite === true,
          source: "manual",
        },
      })
    : await prisma.productCatalog.create({
        data: {
          name,
          brand,
          category,
          ingredientsRaw,
          ingredientsJson: JSON.stringify(ingredients),
          allergensJson: JSON.stringify(allergens),
          isFavorite: body?.isFavorite === true,
          source: "manual",
        },
      });

  return NextResponse.json(
    { product: { ...created, ingredients, allergens } },
    { status: 201 }
  );
}
