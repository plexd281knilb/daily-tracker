import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { sanitizeOptionalText } from "@/lib/utils";
import {
  normalizeIssueCategory,
  sanitizePagePath,
  validateIssueScreenshotUrl,
} from "@/lib/issues";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const statusParam = (req.nextUrl.searchParams.get("status") || "ALL").toUpperCase();
  const where =
    statusParam === "OPEN" || statusParam === "RESOLVED"
      ? { status: statusParam }
      : undefined;

  const [issues, openCount] = await Promise.all([
    prisma.issueReport.findMany({
      where,
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    }),
    prisma.issueReport.count({ where: { status: "OPEN" } }),
  ]);

  return NextResponse.json(
    { issues, openCount },
    { headers: { "Cache-Control": "no-store" } }
  );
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

  const rawSummary = typeof body?.summary === "string" ? body.summary.trim() : "";
  if (rawSummary.length < 2) {
    return NextResponse.json(
      { error: "Please briefly describe what went wrong (at least 2 characters)." },
      { status: 400 }
    );
  }
  const summary = rawSummary.slice(0, 160);
  const category = normalizeIssueCategory(body?.category);
  const pagePath = sanitizePagePath(body?.pagePath);
  const description = sanitizeOptionalText(body?.description, 2000);
  const screenshotUrl = validateIssueScreenshotUrl(body?.screenshotUrl);
  if (screenshotUrl === "INVALID") {
    return NextResponse.json(
      { error: "Invalid screenshot URL. Upload an image through the tracker." },
      { status: 400 }
    );
  }

  const appVersion = sanitizeOptionalText(body?.appVersion, 40);
  const viewport = sanitizeOptionalText(body?.viewport, 32);
  const screenSize = sanitizeOptionalText(body?.screenSize, 32);
  const userAgent = sanitizeOptionalText(body?.userAgent, 300);

  const issue = await prisma.issueReport.create({
    data: {
      category,
      status: "OPEN",
      pagePath,
      summary,
      description,
      screenshotUrl,
      appVersion,
      viewport,
      screenSize,
      userAgent,
    },
  });

  return NextResponse.json(
    { issue },
    { status: 201, headers: { "Cache-Control": "no-store" } }
  );
}
