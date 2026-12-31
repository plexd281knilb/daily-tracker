import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { MAX_IMAGE_BYTES, saveUploadedImage, sniffImageType } from "@/lib/uploads";
import { matchWatchlist } from "@/lib/ingredients";
import { AiUnavailableError, scanItemPhotoWithAi } from "@/lib/ai-vision";
import type { ItemCategory } from "@/lib/utils";

export const dynamic = "force-dynamic";

const ALLOWED_CATS = new Set<ItemCategory>(["FOOD", "SKINCARE", "HOUSEHOLD"]);

export async function POST(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { error: "Expected multipart/form-data with a photo." },
      { status: 400 }
    );
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please attach a label or meal photo." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Photo must be smaller than 8 MB." }, { status: 400 });
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const detected = sniffImageType(bytes);
  if (!detected) {
    return NextResponse.json(
      { error: "Unsupported format. Use JPG, PNG, WebP, or GIF." },
      { status: 400 }
    );
  }

  const rawCat = String(formData.get("category") || "").toUpperCase();
  const categoryHint = ALLOWED_CATS.has(rawCat as ItemCategory)
    ? (rawCat as ItemCategory)
    : undefined;

  let photoUrl: string | null = null;
  try {
    const saved = await saveUploadedImage(bytes, "item");
    photoUrl = saved.url;
  } catch {
    // Non-fatal
  }

  try {
    const result = await scanItemPhotoWithAi({
      base64Data: Buffer.from(bytes).toString("base64"),
      mimeType: detected.mime,
      categoryHint,
    });

    await ensureSqlitePragmas();
    const watchlist = await prisma.triggerWatchItem.findMany();
    const watchlistHits = matchWatchlist(
      result.item.ingredients,
      result.item.ingredientsRaw,
      result.item.itemName,
      watchlist
    );

    return NextResponse.json(
      {
        item: result.item,
        photoUrl,
        watchlistHits,
        provider: result.provider,
        model: result.model,
        fallbackUsed: result.fallbackUsed,
        fallbackReason: result.fallbackReason,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof AiUnavailableError) {
      return NextResponse.json(
        { error: err.message, photoUrl },
        { status: 503 }
      );
    }
    return NextResponse.json(
      { error: "Could not read this photo. Try again with clearer lighting.", photoUrl },
      { status: 500 }
    );
  }
}
