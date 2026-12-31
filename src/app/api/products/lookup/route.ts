import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { matchWatchlist } from "@/lib/ingredients";
import { lookupBarcodeOnline, normalizeBarcode } from "@/lib/product-lookup";
import { safeJsonStringArray } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  let body: { barcode?: string } | null = null;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const barcode = normalizeBarcode(body?.barcode);
  if (!barcode) {
    return NextResponse.json({ error: "Please provide a valid barcode number." }, { status: 400 });
  }

  const watchlist = await prisma.triggerWatchItem.findMany();

  // 1. Check local saved ProductCatalog first
  const local = await prisma.productCatalog.findUnique({ where: { barcode } });
  if (local) {
    const ingredients = safeJsonStringArray(local.ingredientsJson);
    const allergens = safeJsonStringArray(local.allergensJson);
    const watchlistHits = matchWatchlist(ingredients, local.ingredientsRaw, local.name, watchlist);
    return NextResponse.json(
      {
        found: true,
        source: "local",
        product: {
          productId: local.id,
          barcode,
          name: local.name,
          brand: local.brand,
          category: local.category,
          ingredientsRaw: local.ingredientsRaw,
          ingredients,
          allergens,
          imageUrl: local.imageUrl,
        },
        watchlistHits,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  // 2. Query Open Food Facts & Open Beauty Facts
  const remote = await lookupBarcodeOnline(barcode);
  if (!remote) {
    return NextResponse.json(
      {
        found: false,
        barcode,
        message: "Barcode not found in Open Food Facts or Open Beauty Facts. Try snapping the label instead!",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  const watchlistHits = matchWatchlist(remote.ingredients, remote.ingredientsRaw, remote.name, watchlist);

  return NextResponse.json(
    {
      found: true,
      source: remote.source,
      product: {
        barcode: remote.barcode,
        name: remote.name,
        brand: remote.brand,
        category: remote.category,
        ingredientsRaw: remote.ingredientsRaw,
        ingredients: remote.ingredients,
        allergens: remote.allergens,
        remoteImageUrl: remote.remoteImageUrl,
      },
      watchlistHits,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
