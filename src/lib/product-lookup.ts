import { detectCommonIrritants, parseIngredientsList } from "@/lib/ingredients";
import type { ItemCategory } from "@/lib/utils";

export interface BarcodeProductLookupResult {
  barcode: string;
  name: string;
  brand: string | null;
  category: ItemCategory;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  remoteImageUrl: string | null;
  source: "local" | "openfoodfacts" | "openbeautyfacts";
}

export function normalizeBarcode(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const digits = raw.replace(/\D+/g, "");
  if (digits.length < 6 || digits.length > 18) return null;
  return digits;
}

interface OffProductPayload {
  status?: number;
  product?: {
    product_name?: string;
    product_name_en?: string;
    generic_name?: string;
    brands?: string;
    ingredients_text?: string;
    ingredients_text_en?: string;
    allergens_tags?: string[];
    categories_tags?: string[];
    image_front_url?: string;
    image_url?: string;
  };
}

function inferCategoryFromOpenFacts(
  source: "openfoodfacts" | "openbeautyfacts",
  categoriesTags: string[] | undefined,
  name: string
): ItemCategory {
  const tags = (categoriesTags || []).join(" ").toLowerCase();
  const hay = `${name} ${tags}`.toLowerCase();

  if (
    /\b(?:detergent|dish\s+soap|laundry|cleaner|cleaning|bleach|disinfectant|fabric\s+softener|surface\s+spray)\b/.test(
      hay
    )
  ) {
    return "HOUSEHOLD";
  }

  if (source === "openbeautyfacts") {
    return "SKINCARE";
  }

  if (
    /\b(?:lotion|cream|moisturizer|shampoo|conditioner|body\s+wash|face\s+wash|hand\s+soap|cleanser|serum|sunscreen|deodorant|lip\s+balm|cosmetic|skin\s+care|skincare|beauty|soap)\b/.test(
      hay
    )
  ) {
    return "SKINCARE";
  }

  return "FOOD";
}

function parseOpenFactsResponse(
  barcode: string,
  source: "openfoodfacts" | "openbeautyfacts",
  payload: OffProductPayload | null
): BarcodeProductLookupResult | null {
  if (!payload || payload.status !== 1 || !payload.product) return null;
  const p = payload.product;
  const name = (p.product_name_en || p.product_name || p.generic_name || "").trim();
  if (!name || name.length < 2) return null;

  const brand =
    typeof p.brands === "string" && p.brands.trim()
      ? p.brands.split(",")[0]?.trim().slice(0, 80) || null
      : null;
  const ingredientsRaw =
    (p.ingredients_text_en || p.ingredients_text || "").trim().slice(0, 4000) || null;
  const ingredients = parseIngredientsList(ingredientsRaw);

  const offAllergens = Array.isArray(p.allergens_tags)
    ? p.allergens_tags
        .map((t) => String(t).replace(/^[a-z]{2}:/i, "").replace(/-/g, " ").trim())
        .filter((t) => t.length > 1)
        .map((t) => t.charAt(0).toUpperCase() + t.slice(1))
    : [];
  const detectedAllergens = detectCommonIrritants(ingredients, ingredientsRaw);
  const allergens = Array.from(new Set([...offAllergens, ...detectedAllergens])).slice(0, 30);

  const image = (p.image_front_url || p.image_url || "").trim();
  const remoteImageUrl = image.startsWith("https://") || image.startsWith("http://") ? image : null;

  return {
    barcode,
    name: name.slice(0, 140),
    brand,
    category: inferCategoryFromOpenFacts(source, p.categories_tags, name),
    ingredientsRaw,
    ingredients,
    allergens,
    remoteImageUrl,
    source,
  };
}

export async function lookupBarcodeOnline(
  rawBarcode: string,
  fetchImpl: typeof fetch = fetch
): Promise<BarcodeProductLookupResult | null> {
  const barcode = normalizeBarcode(rawBarcode);
  if (!barcode) return null;

  const queryOne = async (
    baseUrl: string,
    source: "openfoodfacts" | "openbeautyfacts"
  ): Promise<BarcodeProductLookupResult | null> => {
    try {
      const res = await fetchImpl(`${baseUrl}/${encodeURIComponent(barcode)}.json`, {
        method: "GET",
        headers: {
          "User-Agent": "DailyTracker/1.0 (https://dailytracker.domshomelab.com)",
          Accept: "application/json",
        },
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      });
      if (!res.ok) return null;
      const json = (await res.json()) as OffProductPayload;
      return parseOpenFactsResponse(barcode, source, json);
    } catch {
      return null;
    }
  };

  const [foodRes, beautyRes] = await Promise.all([
    queryOne("https://world.openfoodfacts.org/api/v2/product", "openfoodfacts"),
    queryOne("https://world.openbeautyfacts.org/api/v2/product", "openbeautyfacts"),
  ]);

  if (beautyRes && foodRes) {
    // Prefer whichever has ingredients populated, favoring beauty facts for skincare
    if (beautyRes.ingredients.length >= foodRes.ingredients.length) {
      return beautyRes;
    }
    return foodRes;
  }

  return beautyRes || foodRes || null;
}
