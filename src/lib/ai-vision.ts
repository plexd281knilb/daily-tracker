import crypto from "crypto";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { detectCommonIrritants, parseIngredientsList } from "@/lib/ingredients";
import type { ItemCategory } from "@/lib/utils";

export const DEFAULT_OLLAMA_URLS = [
  "http://192.168.10.246:11434",
  "http://192.168.1.68:11434",
  "http://127.0.0.1:11434",
];

export const DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite";

export const GEMINI_MODEL_OPTIONS = [
  { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Fast, High Quota)" },
  { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (Fallback Lite)" },
  { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Higher Accuracy)" },
] as const;

export const VISION_MODEL_RE = /llava|vision|vl\b|minicpm-v|moondream|gemma3/i;

export interface ResolvedAiConfig {
  preferLocalOllama: boolean;
  ollamaUrl: string | null;
  ollamaModel: string | null;
  geminiApiKey: string | null;
  geminiModel: string;
  geminiSource: "database" | "env" | "none";
}

export interface OllamaProbeResult {
  online: boolean;
  endpoint: string | null;
  models: string[];
  visionModel: string | null;
  checkedUrls: string[];
}

export interface ScannedItemResult {
  itemName: string;
  brand: string | null;
  category: ItemCategory;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  confidence: "high" | "medium" | "low";
  notes: string | null;
}

export class AiUnavailableError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AiUnavailableError";
  }
}

function deriveEncryptionKey(): Buffer {
  const configured = (process.env.JWT_SECRET || "").trim();
  const base =
    configured.length >= 16
      ? configured
      : `${process.env.DATABASE_URL || "file:./dev.db"}::daily-tracker-v1`;
  return crypto.createHash("sha256").update(`${base}::ai-vision-v1`).digest();
}

export function encryptSecret(plain: string): string {
  const iv = crypto.randomBytes(12);
  const key = deriveEncryptionKey();
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `encv1$${iv.toString("hex")}$${tag.toString("hex")}$${encrypted.toString("hex")}`;
}

export function decryptSecret(stored?: string | null): string | null {
  if (!stored || typeof stored !== "string") return null;
  const parts = stored.split("$");
  if (parts.length !== 4 || parts[0] !== "encv1") return null;
  const [, ivHex, tagHex, dataHex] = parts;
  if (!ivHex || !tagHex || !dataHex) return null;
  if (!/^[0-9a-f]+$/i.test(ivHex) || !/^[0-9a-f]+$/i.test(tagHex) || !/^[0-9a-f]+$/i.test(dataHex)) {
    return null;
  }
  try {
    const iv = Buffer.from(ivHex, "hex");
    const tag = Buffer.from(tagHex, "hex");
    const data = Buffer.from(dataHex, "hex");
    if (iv.length !== 12 || tag.length !== 16) return null;
    const key = deriveEncryptionKey();
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(data), decipher.final()]);
    const out = decrypted.toString("utf8").trim();
    return out.length > 0 ? out : null;
  } catch {
    return null;
  }
}

export function maskApiKey(key?: string | null): string | null {
  if (!key) return null;
  const trimmed = key.trim();
  if (!trimmed) return null;
  if (trimmed.length <= 8) return "••••";
  return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
}

export function sanitizeOllamaUrl(raw?: string | null): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    if (!parsed.hostname) return null;
    return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
  } catch {
    return null;
  }
}

export function normalizeGeminiModel(model?: string | null): string {
  if (!model || typeof model !== "string") return DEFAULT_GEMINI_MODEL;
  const lower = model.trim().toLowerCase();
  if (!lower || lower === "auto" || lower === "default") return DEFAULT_GEMINI_MODEL;
  if (lower.includes("gemini-2.") || lower.includes("gemini-1.")) return DEFAULT_GEMINI_MODEL;
  return model.trim();
}

export function getGeminiCandidateModels(primary?: string | null): string[] {
  return Array.from(
    new Set([
      normalizeGeminiModel(primary),
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
    ])
  ).slice(0, 3);
}

export function extractJsonObject<T = Record<string, unknown>>(rawText: string): T {
  const cleaned = String(rawText || "")
    .replace(/```json/gi, "")
    .replace(/```/g, "")
    .trim();
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start !== -1 && end > start) {
      return JSON.parse(cleaned.slice(start, end + 1)) as T;
    }
    throw new Error("AI response did not contain valid JSON.");
  }
}

export async function getResolvedAiConfig(): Promise<ResolvedAiConfig> {
  await ensureSqlitePragmas();
  const row = await prisma.aiSettings
    .findUnique({ where: { id: "global" } })
    .catch(() => null);

  const dbKey = decryptSecret(row?.geminiApiKeyEnc);
  const envKey = (process.env.GEMINI_API_KEY || "").trim() || null;
  const geminiApiKey = dbKey || envKey || null;

  return {
    preferLocalOllama: row?.preferLocalOllama ?? true,
    ollamaUrl: sanitizeOllamaUrl(row?.ollamaUrl),
    ollamaModel: row?.ollamaModel?.trim() || null,
    geminiApiKey,
    geminiModel: normalizeGeminiModel(row?.geminiModel),
    geminiSource: dbKey ? "database" : envKey ? "env" : "none",
  };
}

export async function probeOllama(
  overrideUrl?: string | null,
  preferredModel?: string | null,
  fetchImpl: typeof fetch = fetch
): Promise<OllamaProbeResult> {
  const envUrl = sanitizeOllamaUrl(process.env.OLLAMA_URL || process.env.OLLAMA_HOST || null);
  const customUrl = sanitizeOllamaUrl(overrideUrl);
  const checkedUrls = Array.from(
    new Set([customUrl, envUrl, ...DEFAULT_OLLAMA_URLS].filter((u): u is string => Boolean(u)))
  );

  const probeOne = async (endpoint: string) => {
    const res = await fetchImpl(`${endpoint}/api/tags`, {
      method: "GET",
      signal: AbortSignal.timeout(1800),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
    const models = Array.isArray(json?.models)
      ? json.models.map((m) => (m?.name || m?.model || "").trim()).filter(Boolean)
      : [];
    return { endpoint, models };
  };

  try {
    const winner = await Promise.any(checkedUrls.map((url) => probeOne(url)));
    const pref = (preferredModel || "").trim().toLowerCase();
    const prefMatch =
      pref && pref !== "auto"
        ? winner.models.find((m) => m.toLowerCase() === pref && VISION_MODEL_RE.test(m))
        : undefined;
    const visionModel =
      prefMatch || winner.models.find((m) => VISION_MODEL_RE.test(m)) || null;
    return {
      online: true,
      endpoint: winner.endpoint,
      models: winner.models,
      visionModel,
      checkedUrls,
    };
  } catch {
    return {
      online: false,
      endpoint: null,
      models: [],
      visionModel: null,
      checkedUrls,
    };
  }
}

export async function testGeminiApiKey(
  apiKey: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ ok: boolean; error?: string }> {
  if (!apiKey || !apiKey.trim()) {
    return { ok: false, error: "No Gemini API key configured." };
  }
  try {
    const res = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(apiKey.trim())}`,
      {
        method: "GET",
        signal: AbortSignal.timeout(5000),
        cache: "no-store",
      }
    );
    if (!res.ok) {
      return { ok: false, error: `Google Gemini returned HTTP ${res.status}.` };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Could not reach Google Gemini API.",
    };
  }
}

function normalizeScannedCategory(raw: unknown, fallback?: ItemCategory): ItemCategory {
  const upper = String(raw || "").trim().toUpperCase();
  if (upper === "FOOD" || upper === "SKINCARE" || upper === "HOUSEHOLD") return upper;
  if (fallback) return fallback;
  return "FOOD";
}

function normalizeScannedItemPayload(
  raw: Record<string, unknown>,
  categoryHint?: ItemCategory
): ScannedItemResult {
  const itemName =
    typeof raw.itemName === "string" && raw.itemName.trim().length >= 2
      ? raw.itemName.trim().slice(0, 140)
      : typeof raw.name === "string" && raw.name.trim().length >= 2
        ? raw.name.trim().slice(0, 140)
        : "Logged Item";

  const brand =
    typeof raw.brand === "string" && raw.brand.trim() && raw.brand.toLowerCase() !== "null"
      ? raw.brand.trim().slice(0, 80)
      : null;

  const ingredientsRaw =
    typeof raw.ingredientsRaw === "string" && raw.ingredientsRaw.trim()
      ? raw.ingredientsRaw.trim().slice(0, 4000)
      : Array.isArray(raw.ingredients)
        ? raw.ingredients
            .map((v) => String(v || "").trim())
            .filter(Boolean)
            .join(", ")
            .slice(0, 4000) || null
        : null;

  const parsedFromRaw = parseIngredientsList(ingredientsRaw);
  const explicitList = Array.isArray(raw.ingredients)
    ? raw.ingredients.map((v) => String(v || "").trim()).filter((v) => v.length >= 2)
    : [];
  const ingredients = Array.from(new Set([...parsedFromRaw, ...parseIngredientsList(explicitList.join(", "))])).slice(0, 100);

  const rawAllergens = Array.isArray(raw.allergens)
    ? raw.allergens.map((v) => String(v || "").trim()).filter((v) => v.length >= 2)
    : [];
  const allergens = Array.from(
    new Set([...rawAllergens, ...detectCommonIrritants(ingredients, ingredientsRaw)])
  ).slice(0, 30);

  const confRaw = String(raw.confidence || "medium").trim().toLowerCase();
  const confidence: "high" | "medium" | "low" =
    confRaw === "high" || confRaw === "low" ? confRaw : "medium";
  const notes =
    typeof raw.notes === "string" && raw.notes.trim() ? raw.notes.trim().slice(0, 300) : null;

  return {
    itemName,
    brand,
    category: normalizeScannedCategory(raw.category, categoryHint),
    ingredientsRaw,
    ingredients,
    allergens,
    confidence,
    notes,
  };
}

export async function scanItemPhotoWithAi(
  input: {
    base64Data: string;
    mimeType: string;
    categoryHint?: ItemCategory;
  },
  opts?: {
    configOverride?: Partial<ResolvedAiConfig>;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  }
): Promise<{
  item: ScannedItemResult;
  provider: "ollama" | "gemini";
  model: string;
  fallbackUsed: boolean;
  fallbackReason: string | null;
}> {
  if (!input.base64Data || !input.mimeType.startsWith("image/")) {
    throw new Error("A valid image file is required.");
  }

  const fetchImpl = opts?.fetchImpl ?? fetch;
  const loaded = opts?.configOverride
    ? {
        preferLocalOllama: opts.configOverride.preferLocalOllama ?? true,
        ollamaUrl: opts.configOverride.ollamaUrl ?? null,
        ollamaModel: opts.configOverride.ollamaModel ?? null,
        geminiApiKey: opts.configOverride.geminiApiKey ?? null,
        geminiModel: normalizeGeminiModel(opts.configOverride.geminiModel),
      }
    : await getResolvedAiConfig();

  const systemPrompt = `You are a dermatology & nutrition label reader helping track food, skincare, and household triggers for hand flare-ups / eczema / contact dermatitis.
Inspect the photo carefully — it may be:
1. A skincare/soap/household product front label or back ingredient list (INCI).
2. A packaged food front label or back Ingredients/Allergens panel.
3. A photo of an unwrapped/home-cooked meal, snack, or drink.

Extract the clearest accurate details. For ingredient lists, transcribe the visible ingredients verbatim into "ingredientsRaw" and as a clean array in "ingredients". For unwrapped meals, list clearly visible likely ingredients (mark confidence "medium" or "low" when guessing hidden ingredients).
Allowed "category": "FOOD", "SKINCARE", or "HOUSEHOLD".

Return ONLY a single strict JSON object:
{
  "itemName": "Product or meal name",
  "brand": "Brand name or null",
  "category": "FOOD" | "SKINCARE" | "HOUSEHOLD",
  "ingredientsRaw": "Verbatim comma-separated ingredients list or null",
  "ingredients": ["Ingredient 1", "Ingredient 2"],
  "allergens": ["Fragrance", "Soy", "Milk"],
  "confidence": "high" | "medium" | "low",
  "notes": "Brief note if part of the label was blurry/cut off or null"
}`;

  const userText = input.categoryHint
    ? `Identify this ${input.categoryHint.toLowerCase()} item and read its ingredients/allergens.`
    : "Identify this food, drink, skincare, or household item and read its ingredients/allergens.";

  const tryOllamaVision = async () => {
    const probe = await probeOllama(loaded.ollamaUrl, loaded.ollamaModel, fetchImpl);
    if (!probe.online || !probe.endpoint) {
      throw new Error("Gaming Desktop Ollama is offline");
    }
    if (!probe.visionModel) {
      throw new Error("No vision model installed on Gaming Desktop Ollama");
    }
    const res = await fetchImpl(`${probe.endpoint}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: probe.visionModel,
        stream: false,
        format: "json",
        options: { temperature: 0.15, num_ctx: 8192 },
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userText, images: [input.base64Data] },
        ],
      }),
      signal: AbortSignal.timeout(opts?.timeoutMs || 35000),
      cache: "no-store",
    });
    if (!res.ok) throw new Error(`Ollama vision returned HTTP ${res.status}`);
    const payload = (await res.json()) as { message?: { content?: string } };
    const content = payload?.message?.content;
    if (!content) throw new Error("Ollama vision returned empty output");
    return {
      data: extractJsonObject<Record<string, unknown>>(content),
      model: probe.visionModel,
    };
  };

  const tryGeminiVision = async () => {
    if (!loaded.geminiApiKey) throw new Error("No Gemini API key configured");
    const candidates = getGeminiCandidateModels(loaded.geminiModel);
    let lastError = "Gemini Vision failed";
    for (const model of candidates) {
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(loaded.geminiApiKey)}`;
        const res = await fetchImpl(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            system_instruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                parts: [
                  { text: userText },
                  {
                    inline_data: {
                      mime_type: input.mimeType,
                      data: input.base64Data,
                    },
                  },
                ],
              },
            ],
            generationConfig: {
              response_mime_type: "application/json",
              temperature: 0.15,
            },
          }),
          signal: AbortSignal.timeout(opts?.timeoutMs || 30000),
          cache: "no-store",
        });
        if (!res.ok) {
          if (res.status === 401 || res.status === 403) {
            lastError = `Gemini rejected API key (HTTP ${res.status})`;
            break;
          }
          lastError = `Gemini Vision returned HTTP ${res.status}`;
          continue;
        }
        const json = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const rawText = json?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!rawText) {
          lastError = `Gemini (${model}) returned empty output`;
          continue;
        }
        return {
          data: extractJsonObject<Record<string, unknown>>(rawText),
          model,
        };
      } catch (err) {
        lastError = err instanceof Error ? err.message : "Gemini Vision timed out";
      }
    }
    throw new Error(lastError);
  };

  let fallbackReason: string | null = null;
  if (loaded.preferLocalOllama) {
    try {
      const res = await tryOllamaVision();
      return {
        item: normalizeScannedItemPayload(res.data, input.categoryHint),
        provider: "ollama",
        model: res.model,
        fallbackUsed: false,
        fallbackReason: null,
      };
    } catch (err) {
      fallbackReason = err instanceof Error ? err.message : "Ollama Vision unavailable";
    }
  }

  if (loaded.geminiApiKey) {
    try {
      const res = await tryGeminiVision();
      return {
        item: normalizeScannedItemPayload(res.data, input.categoryHint),
        provider: "gemini",
        model: res.model,
        fallbackUsed: Boolean(fallbackReason),
        fallbackReason: fallbackReason ? `${fallbackReason} — used Gemini Vision.` : null,
      };
    } catch (err) {
      throw new AiUnavailableError(
        err instanceof Error ? err.message : "Could not analyze photo with Gemini Vision."
      );
    }
  }

  throw new AiUnavailableError(
    fallbackReason
      ? `${fallbackReason}, and no Google Gemini API key is configured. Add one in Settings to enable label photo scanning.`
      : "Configure a Google Gemini API key in Settings to scan labels and meal photos."
  );
}
