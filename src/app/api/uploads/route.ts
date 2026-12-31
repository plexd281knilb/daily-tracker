import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/session";
import { MAX_IMAGE_BYTES, saveUploadedImage } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json({ error: "Expected multipart/form-data." }, { status: 400 });
  }

  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Please select an image file." }, { status: 400 });
  }

  if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
    return NextResponse.json({ error: "Image must be smaller than 8 MB." }, { status: 400 });
  }

  const rawKind = String(formData.get("kind") || "img").toLowerCase();
  const prefix = rawKind === "hand" ? "hand" : rawKind === "issue" ? "issue" : "item";
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const saved = await saveUploadedImage(bytes, prefix);
    return NextResponse.json(saved, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not save image." },
      { status: 400 }
    );
  }
}
