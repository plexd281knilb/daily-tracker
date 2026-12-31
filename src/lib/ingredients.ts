export interface WatchItemLike {
  id: string;
  term: string;
  label: string;
  category: string;
  sourceNote?: string | null;
}

const NOISE_INGREDIENTS = new Set([
  "water",
  "aqua",
  "eau",
  "purified water",
  "deionized water",
  "aqua/water/eau",
  "water/aqua/eau",
  "water (aqua)",
  "aqua (water)",
]);

const ALIAS_RULES: Array<{ test: RegExp; canonical: string }> = [
  { test: /^(?:fragrance|parfum|aroma|perfume)(?:\s*\/\s*(?:parfum|fragrance))?$/i, canonical: "Fragrance / Parfum" },
  { test: /^sodium lauryl sulfate(?:\s*\(sls\))?$/i, canonical: "Sodium Lauryl Sulfate (SLS)" },
  { test: /^sodium laureth sulfate(?:\s*\(sles\))?$/i, canonical: "Sodium Laureth Sulfate (SLES)" },
  { test: /^methylisothiazolinone(?:\s*\(mi\))?$/i, canonical: "Methylisothiazolinone (MI)" },
  { test: /^methylchloroisothiazolinone(?:\s*\(mci\))?$/i, canonical: "Methylchloroisothiazolinone (MCI)" },
  { test: /^tocopherol$|^alpha-tocopherol$|^vitamin e$/i, canonical: "Vitamin E (Tocopherol)" },
  { test: /^cocamidopropyl betaine$/i, canonical: "Cocamidopropyl Betaine" },
  { test: /^propylene glycol$/i, canonical: "Propylene Glycol" },
  { test: /^phenoxyethanol$/i, canonical: "Phenoxyethanol" },
];

export const COMMON_TRIGGER_PRESETS: Array<{ term: string; label: string; category: string }> = [
  { term: "fragrance", label: "Fragrance / Parfum", category: "SKINCARE" },
  { term: "sodium lauryl sulfate", label: "Sulfates (SLS)", category: "SKINCARE" },
  { term: "sodium laureth sulfate", label: "Sulfates (SLES)", category: "SKINCARE" },
  { term: "methylisothiazolinone", label: "MI Preservative", category: "SKINCARE" },
  { term: "cocamidopropyl betaine", label: "Cocamidopropyl Betaine", category: "SKINCARE" },
  { term: "propylene glycol", label: "Propylene Glycol", category: "SKINCARE" },
  { term: "lanolin", label: "Lanolin", category: "SKINCARE" },
  { term: "paraben", label: "Parabens", category: "SKINCARE" },
  { term: "milk", label: "Dairy / Milk", category: "FOOD" },
  { term: "wheat", label: "Gluten / Wheat", category: "FOOD" },
  { term: "soy", label: "Soy", category: "FOOD" },
  { term: "egg", label: "Eggs", category: "FOOD" },
  { term: "peanut", label: "Peanuts", category: "FOOD" },
  { term: "tree nut", label: "Tree Nuts", category: "FOOD" },
  { term: "citric acid", label: "Citric Acid / Citrus", category: "BOTH" },
  { term: "red 40", label: "Red 40 / Artificial Dyes", category: "FOOD" },
  { term: "tomato", label: "Tomato / Nightshades", category: "FOOD" },
];

const IRRITANT_DETECTORS: Array<{ label: string; pattern: RegExp }> = [
  { label: "Fragrance / Parfum", pattern: /\b(?:fragrance|parfum|perfume|limonene|linalool|citronellol|geraniol|eugenol|coumarin|citral)\b/i },
  { label: "Sulfates (SLS/SLES)", pattern: /\b(?:sodium lauryl sulfate|sodium laureth sulfate|ammonium lauryl sulfate|sls|sles)\b/i },
  { label: "MI / MCI Preservatives", pattern: /\b(?:methylisothiazolinone|methylchloroisothiazolinone|benzisothiazolinone)\b/i },
  { label: "Parabens", pattern: /\b(?:methylparaben|propylparaben|butylparaben|ethylparaben|isobutylparaben|paraben)\b/i },
  { label: "Propylene Glycol", pattern: /\bpropylene glycol\b/i },
  { label: "Lanolin", pattern: /\blanolin\b/i },
  { label: "Cocamidopropyl Betaine", pattern: /\bcocamidopropyl betaine\b/i },
  { label: "Essential Oils", pattern: /\b(?:essential oil|lavender oil|tea tree oil|peppermint oil|eucalyptus oil|citrus oil|orange oil|lemon oil)\b/i },
  { label: "Formaldehyde Releasers", pattern: /\b(?:dmdm hydantoin|quaternium-15|diazolidinyl urea|imidazolidinyl urea|bronopol)\b/i },
  { label: "Dairy / Milk", pattern: /\b(?:milk|whey|casein|lactose|butter|cheese|cream|yogurt)\b/i },
  { label: "Gluten / Wheat", pattern: /\b(?:wheat|gluten|barley|rye|malt)\b/i },
  { label: "Soy", pattern: /\b(?:soy|soybean|soya|lecithin.*soy|tofu|edamame)\b/i },
  { label: "Eggs", pattern: /\b(?:egg|eggs|albumin|ovalbumin)\b/i },
  { label: "Tree Nuts / Peanuts", pattern: /\b(?:peanut|almond|walnut|cashew|pecan|hazelnut|pistachio|macadamia|shea butter)\b/i },
  { label: "Citrus / Citric Acid", pattern: /\b(?:citric acid|lemon|lime|orange|grapefruit|citrus)\b/i },
  { label: "Artificial Dyes", pattern: /\b(?:red\s*40|yellow\s*5|yellow\s*6|blue\s*1|blue\s*2|fd&c|tartrazine|ci\s*\d{5})\b/i },
  { label: "Nightshades / Tomato", pattern: /\b(?:tomato|paprika|eggplant|potato|bell pepper|chili|cayenne)\b/i },
];

export function canonicalizeIngredient(raw: string): string {
  const cleaned = raw
    .replace(/\b\d+(?:\.\d+)?%\s*(?:or less)?\b/gi, "")
    .replace(/\*+/g, "")
    .replace(/\s+/g, " ")
    .replace(/^[\s.,;:/\-–—()\[\]]+|[\s.,;:/\-–—()\[\]]+$/g, "")
    .trim();

  if (!cleaned) return "";
  for (const rule of ALIAS_RULES) {
    if (rule.test.test(cleaned)) {
      return rule.canonical;
    }
  }
  return cleaned.length > 72 ? cleaned.slice(0, 72).trim() : cleaned;
}

export function parseIngredientsList(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];

  const sanitized = raw
    .replace(/\r?\n/g, ", ")
    .replace(/^(?:inactive|active|other)?\s*ingredients?\s*:?\s*/gi, "")
    .replace(/\bcontains?\s+(?:2%|two percent)?\s*or\s+less\s+of\s*:?\s*/gi, ", ")
    .replace(/\bmay\s+contain\s*:?\s*/gi, ", ")
    .replace(/[;•·]+/g, ", ");

  const tokens: string[] = [];
  for (const chunk of sanitized.split(",")) {
    // Keep outer and inner parenthetical ingredients as separate searchable tokens when useful
    const trimmed = chunk.trim();
    if (!trimmed) continue;
    const parenMatch = trimmed.match(/^([^(]+)\(([^)]+)\)(.*)$/);
    if (parenMatch && parenMatch[2].includes("/")) {
      tokens.push(parenMatch[1].trim());
    } else if (parenMatch && parenMatch[2].length > 2) {
      tokens.push(parenMatch[1].trim());
      for (const inner of parenMatch[2].split(/[/]/)) {
        if (inner.trim().length > 2 && !/^\d/.test(inner.trim())) {
          tokens.push(inner.trim());
        }
      }
    } else {
      tokens.push(trimmed.replace(/\(.*?\)/g, " ").trim());
    }
  }

  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of tokens) {
    const canon = canonicalizeIngredient(token);
    if (!canon || canon.length < 2) continue;
    const key = canon.toLowerCase();
    if (NOISE_INGREDIENTS.has(key)) continue;
    if (key === "may contain" || key === "and" || key === "or" || key === "contains") continue;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(canon);
    if (out.length >= 120) break;
  }
  return out;
}

export function normalizeIngredientKey(term: string): string {
  return canonicalizeIngredient(term || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function detectCommonIrritants(
  ingredients: string[],
  rawText?: string | null
): string[] {
  const haystack = [rawText || "", ...ingredients].join(" , ");
  if (!haystack.trim()) return [];
  const hits: string[] = [];
  for (const det of IRRITANT_DETECTORS) {
    if (det.pattern.test(haystack)) {
      hits.push(det.label);
    }
  }
  return hits;
}

export function matchWatchlist(
  ingredients: string[],
  rawText: string | null | undefined,
  itemName: string,
  watchlist: WatchItemLike[]
): WatchItemLike[] {
  if (!watchlist || watchlist.length === 0) return [];
  const haystack = [itemName || "", rawText || "", ...ingredients].join(" , ").toLowerCase();
  const matches: WatchItemLike[] = [];
  const seen = new Set<string>();

  for (const item of watchlist) {
    const term = (item.term || "").trim().toLowerCase();
    if (!term || term.length < 2 || seen.has(item.id)) continue;
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const regex = term.length <= 3 ? new RegExp(`\\b${escaped}\\b`, "i") : new RegExp(escaped, "i");
    if (regex.test(haystack)) {
      seen.add(item.id);
      matches.push(item);
    }
  }

  return matches;
}
