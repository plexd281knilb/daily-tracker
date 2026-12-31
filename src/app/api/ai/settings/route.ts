import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import {
  encryptSecret,
  GEMINI_MODEL_OPTIONS,
  getResolvedAiConfig,
  maskApiKey,
  normalizeGeminiModel,
  probeOllama,
  sanitizeOllamaUrl,
  testGeminiApiKey,
} from "@/lib/ai-vision";

export const dynamic = "force-dynamic";

async function buildStatusResponse(withTest: boolean) {
  const cfg = await getResolvedAiConfig();
  const ollama = await probeOllama(cfg.ollamaUrl, cfg.ollamaModel);
  const geminiTest =
    withTest && cfg.geminiApiKey ? await testGeminiApiKey(cfg.geminiApiKey) : undefined;

  return {
    preferLocalOllama: cfg.preferLocalOllama,
    ollamaUrl: cfg.ollamaUrl,
    ollamaModel: cfg.ollamaModel,
    geminiModel: cfg.geminiModel,
    geminiModels: GEMINI_MODEL_OPTIONS,
    geminiConfigured: Boolean(cfg.geminiApiKey),
    geminiSource: cfg.geminiSource,
    geminiKeyHint: maskApiKey(cfg.geminiApiKey),
    ollama,
    ...(geminiTest ? { geminiTest } : {}),
  };
}

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();
  const withTest = new URL(req.url).searchParams.get("test") === "1";
  const status = await buildStatusResponse(withTest);
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: NextRequest) {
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

  const rawUrl = typeof body?.ollamaUrl === "string" ? body.ollamaUrl.trim() : "";
  const cleanUrl = rawUrl ? sanitizeOllamaUrl(rawUrl) : null;
  if (rawUrl && !cleanUrl) {
    return NextResponse.json({ error: "Ollama URL must be a valid http(s) URL." }, { status: 400 });
  }

  const existing = await prisma.aiSettings.findUnique({ where: { id: "global" } });
  let geminiApiKeyEnc = existing?.geminiApiKeyEnc ?? null;

  if (body?.clearGeminiKey === true) {
    geminiApiKeyEnc = null;
  } else if (typeof body?.geminiApiKey === "string" && body.geminiApiKey.trim().length > 0) {
    geminiApiKeyEnc = encryptSecret(body.geminiApiKey.trim());
  }

  const preferLocalOllama =
    typeof body?.preferLocalOllama === "boolean"
      ? body.preferLocalOllama
      : existing?.preferLocalOllama ?? true;
  const ollamaModel =
    typeof body?.ollamaModel === "string" ? body.ollamaModel.trim().slice(0, 80) || null : null;
  const geminiModel = normalizeGeminiModel(
    typeof body?.geminiModel === "string" ? body.geminiModel : existing?.geminiModel
  );

  await prisma.aiSettings.upsert({
    where: { id: "global" },
    update: {
      preferLocalOllama,
      ollamaUrl: cleanUrl,
      ollamaModel,
      geminiApiKeyEnc,
      geminiModel,
    },
    create: {
      id: "global",
      preferLocalOllama,
      ollamaUrl: cleanUrl,
      ollamaModel,
      geminiApiKeyEnc,
      geminiModel,
    },
  });

  const status = await buildStatusResponse(false);
  return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
}
