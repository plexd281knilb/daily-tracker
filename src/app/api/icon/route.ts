import { NextResponse } from "next/server";
import { getDefaultAppIconSvg, readCustomIcon } from "@/lib/uploads";

export const dynamic = "force-dynamic";

export async function GET() {
  const custom = await readCustomIcon();
  if (custom) {
    return new NextResponse(new Uint8Array(custom.bytes), {
      status: 200,
      headers: {
        "Content-Type": custom.mime,
        "Cache-Control": "public, max-age=3600",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const svg = getDefaultAppIconSvg();
  return new NextResponse(svg, {
    status: 200,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Cache-Control": "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
