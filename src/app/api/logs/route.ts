import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import {
  detectCommonIrritants,
  matchWatchlist,
  parseIngredientsList,
} from "@/lib/ingredients";
import { normalizeBarcode } from "@/lib/product-lookup";
import {
  isValidDateString,
  sanitizeOptionalText,
  toLocalDateString,
  type ItemCategory,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED_CATEGORIES = new Set<ItemCategory>(["FOOD", "SKINCARE", "HOUSEHOLD"]);

function sanitizePhotoUrl(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/api/uploads/")) return trimmed;
  return null;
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
  const category = searchParams.get("category");
  const q = (searchParams.get("q") || "").trim().toLowerCase();

  const where: Record<string, unknown> = {};
  if (isValidDateString(date)) {
    where.localDate = date;
  } else if (isValidDateString(from) || isValidDateString(to)) {
    const range: Record<string, string> = {};
    if (isValidDateString(from)) range.gte = from;
    if (isValidDateString(to)) range.lte = to;
    where.localDate = range;
  }
  if (category && ALLOWED_CATEGORIES.has(category.toUpperCase() as ItemCategory)) {
    where.category = category.toUpperCase();
  }

  const [rows, watchlist] = await Promise.all([
    prisma.exposureLog.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }],
      take: 400,
    }),
    prisma.triggerWatchItem.findMany(),
  ]);

  const enriched = rows
    .map((row) => {
      let ingredients: string[] = [];
      let allergens: string[] = [];
      try {
        ingredients = JSON.parse(row.ingredientsJson);
      } catch {
        ingredients = [];
      }
      try {
        allergens = JSON.parse(row.allergensJson);
      } catch {
        allergens = [];
      }
      const watchlistHits = matchWatchlist(ingredients, row.ingredientsRaw, row.itemName, watchlist);
      return {
        ...row,
        ingredients,
        allergens,
        watchlistHits,
      };
    })
    .filter((row) => {
      if (!q) return true;
      const hay = `${row.itemName} ${row.brand || ""} ${row.ingredientsRaw || ""} ${row.ingredients.join(" ")} ${row.notes || ""}`.toLowerCase();
      return hay.includes(q);
    });

  return NextResponse.json({ logs: enriched }, { headers: { "Cache-Control": "no-store" } });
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

  const itemName = typeof body?.itemName === "string" ? body.itemName.trim().slice(0, 140) : "";
  if (itemName.length < 2) {
    return NextResponse.json({ error: "Please enter an item or meal name." }, { status: 400 });
  }

  const rawCat = String(body?.category || "FOOD").toUpperCase();
  const category: ItemCategory = ALLOWED_CATEGORIES.has(rawCat as ItemCategory)
    ? (rawCat as ItemCategory)
    : "FOOD";
  const brand = sanitizeOptionalText(body?.brand, 80);
  const barcode = normalizeBarcode(typeof body?.barcode === "string" ? body.barcode : null);
  const timeSlot = sanitizeOptionalText(body?.timeSlot, 24)?.toUpperCase() || "OTHER";
  const notes = sanitizeOptionalText(body?.notes, 600);
  const photoUrl = sanitizePhotoUrl(body?.photoUrl);

  const rawOccurred =
    typeof body?.occurredAt === "string" ? new Date(body.occurredAt) : new Date();
  const occurredAt = Number.isNaN(rawOccurred.getTime()) ? new Date() : rawOccurred;
  const localDate = isValidDateString(typeof body?.localDate === "string" ? body.localDate : null)
    ? String(body!.localDate)
    : toLocalDateString(occurredAt);

  const ingredientsRaw = sanitizeOptionalText(body?.ingredientsRaw, 4000);
  const providedIngredients = Array.isArray(body?.ingredients)
    ? body.ingredients
        .map((v) => String(v || "").trim())
        .filter((v) => v.length >= 2)
    : [];
  const ingredients =
    providedIngredients.length > 0
      ? Array.from(new Set([...parseIngredientsList(providedIngredients.join(", ")), ...parseIngredientsList(ingredientsRaw)])).slice(0, 120)
      : parseIngredientsList(ingredientsRaw);

  const providedAllergens = Array.isArray(body?.allergens)
    ? body.allergens.map((v) => String(v || "").trim()).filter(Boolean)
    : [];
  const allergens = Array.from(
    new Set([...providedAllergens, ...detectCommonIrritants(ingredients, ingredientsRaw)])
  ).slice(0, 30);

  // Upsert into ProductCatalog when barcode or productId provided (or save new reusable item)
  let productId: string | null =
    typeof body?.productId === "string" && body.productId.trim() ? body.productId.trim() : null;

  if (productId) {
    const existingProd = await prisma.productCatalog.findUnique({ where: { id: productId } });
    if (existingProd) {
      await prisma.productCatalog.update({
        where: { id: productId },
        data: { useCount: { increment: 1 }, lastUsedAt: occurredAt },
      });
    } else {
      productId = null;
    }
  } else if (barcode) {
    const prod = await prisma.productCatalog.upsert({
      where: { barcode },
      update: {
        useCount: { increment: 1 },
        lastUsedAt: occurredAt,
        ...(ingredientsRaw ? { ingredientsRaw, ingredientsJson: JSON.stringify(ingredients) } : {}),
        ...(allergens.length > 0 ? { allergensJson: JSON.stringify(allergens) } : {}),
      },
      create: {
        barcode,
        name: itemName,
        brand,
        category,
        ingredientsRaw,
        ingredientsJson: JSON.stringify(ingredients),
        allergensJson: JSON.stringify(allergens),
        imageUrl: photoUrl,
        source: sanitizeOptionalText(body?.source, 32) || "manual",
        useCount: 1,
        lastUsedAt: occurredAt,
      },
    });
    productId = prod.id;
  } else if (body?.saveToProducts !== false) {
    const existingByName = await prisma.productCatalog.findFirst({
      where: { name: itemName, category },
    });
    if (existingByName) {
      await prisma.productCatalog.update({
        where: { id: existingByName.id },
        data: {
          useCount: { increment: 1 },
          lastUsedAt: occurredAt,
          ...(brand && !existingByName.brand ? { brand } : {}),
          ...(ingredientsRaw && !existingByName.ingredientsRaw
            ? { ingredientsRaw, ingredientsJson: JSON.stringify(ingredients) }
            : {}),
        },
      });
      productId = existingByName.id;
    } else {
      const createdProd = await prisma.productCatalog.create({
        data: {
          name: itemName,
          brand,
          category,
          ingredientsRaw,
          ingredientsJson: JSON.stringify(ingredients),
          allergensJson: JSON.stringify(allergens),
          imageUrl: photoUrl,
          source: sanitizeOptionalText(body?.source, 32) || "manual",
          useCount: 1,
          lastUsedAt: occurredAt,
        },
      });
      productId = createdProd.id;
    }
  }

  const created = await prisma.exposureLog.create({
    data: {
      occurredAt,
      localDate,
      timeSlot,
      category,
      productId,
      barcode,
      itemName,
      brand,
      ingredientsRaw,
      ingredientsJson: JSON.stringify(ingredients),
      allergensJson: JSON.stringify(allergens),
      photoUrl,
      notes,
    },
  });

  const watchlist = await prisma.triggerWatchItem.findMany();
  const watchlistHits = matchWatchlist(ingredients, ingredientsRaw, itemName, watchlist);

  return NextResponse.json(
    {
      log: {
        ...created,
        ingredients,
        allergens,
        watchlistHits,
      },
    },
    { status: 201 }
  );
}
