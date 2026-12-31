import { NextRequest, NextResponse } from "next/server";
import { getSessionFromRequest } from "@/lib/session";
import {
  deleteCustomIcon,
  isSafeRemoteImageUrl,
  MAX_IMAGE_BYTES,
  saveCustomIcon,
} from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const contentType = (req.headers.get("content-type") || "").toLowerCase();

  try {
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "Please attach an icon image." }, { status: 400 });
      }
      if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
        return NextResponse.json({ error: "Icon must be smaller than 8 MB." }, { status: 400 });
      }
      const bytes = new Uint8Array(await file.arrayBuffer());
      const saved = await saveCustomIcon(bytes);
      return NextResponse.json({ iconUrl: saved.url });
    }

    const body = (await req.json()) as { url?: string };
    const url = typeof body?.url === "string" ? body.url.trim() : "";
    if (!url || !isSafeRemoteImageUrl(url)) {
      return NextResponse.json(
        { error: "Please provide a safe public http(s) image URL." },
        { status: 400 }
      );
    }

    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      redirect: "follow",
      cache: "no-store",
    });
    if (!res.ok) {
      return NextResponse.json({ error: "Could not download image from URL." }, { status: 400 });
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    const saved = await saveCustomIcon(bytes);
    return NextResponse.json({ iconUrl: saved.url });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not update icon." },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await deleteCustomIcon();
  return NextResponse.json({ iconUrl: `/api/icon?v=${Date.now()}` });
}
