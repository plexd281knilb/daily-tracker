import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import { computeTriggerInsights } from "@/lib/trigger-analytics";
import { toLocalDateString } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const { searchParams } = new URL(req.url);
  const windowHours = searchParams.get("window") === "48" ? 48 : 24;
  const daysRaw = Number(searchParams.get("days") || 30);
  const days = daysRaw === 14 || daysRaw === 90 || daysRaw === 365 ? daysRaw : 30;

  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startLocalDate = toLocalDateString(startDate);

  const [config, exposures, checkIns, watchlist] = await Promise.all([
    prisma.appConfig.findUnique({ where: { id: "global" }, select: { flareThreshold: true } }),
    prisma.exposureLog.findMany({
      where: { localDate: { gte: startLocalDate } },
      orderBy: [{ occurredAt: "asc" }],
    }),
    prisma.handCheckIn.findMany({
      where: { localDate: { gte: startLocalDate } },
      orderBy: [{ occurredAt: "asc" }],
    }),
    prisma.triggerWatchItem.findMany({ orderBy: { createdAt: "desc" } }),
  ]);

  const insights = computeTriggerInsights(exposures, checkIns, {
    windowHours,
    flareThreshold: config?.flareThreshold ?? 5,
  });

  return NextResponse.json(
    { ...insights, days, watchlist },
    { headers: { "Cache-Control": "no-store" } }
  );
}
