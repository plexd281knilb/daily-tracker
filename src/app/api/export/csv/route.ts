import { NextRequest, NextResponse } from "next/server";
import { ensureSqlitePragmas, prisma } from "@/lib/prisma";
import { getSessionFromRequest } from "@/lib/session";
import {
  escapeCsvCell,
  safeJsonStringArray,
  toLocalDateString,
} from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!(await getSessionFromRequest(req))) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }
  await ensureSqlitePragmas();

  const daysRaw = new URL(req.url).searchParams.get("days") || "30";
  const allTime = daysRaw === "all";
  const days = daysRaw === "14" ? 14 : daysRaw === "90" ? 90 : 30;
  const startDate = new Date();
  startDate.setDate(startDate.getDate() - days);
  const startLocalDate = toLocalDateString(startDate);

  const where = allTime ? undefined : { localDate: { gte: startLocalDate } };

  const [exposures, checkIns] = await Promise.all([
    prisma.exposureLog.findMany({ where, orderBy: { occurredAt: "asc" } }),
    prisma.handCheckIn.findMany({ where, orderBy: { occurredAt: "asc" } }),
  ]);

  type Row = { sortMs: number; cols: unknown[] };
  const rows: Row[] = [];

  for (const e of exposures) {
    rows.push({
      sortMs: e.occurredAt.getTime(),
      cols: [
        e.localDate,
        e.occurredAt.toISOString(),
        e.timeSlot,
        "EXPOSURE",
        e.category,
        e.itemName,
        e.brand || "",
        "",
        safeJsonStringArray(e.ingredientsJson).join("; "),
        safeJsonStringArray(e.allergensJson).join("; "),
        e.notes || "",
      ],
    });
  }

  for (const c of checkIns) {
    rows.push({
      sortMs: c.occurredAt.getTime(),
      cols: [
        c.localDate,
        c.occurredAt.toISOString(),
        c.timeSlot,
        "HAND_CHECKIN",
        "HANDS",
        "Hand Flare Rating",
        "",
        c.severity,
        safeJsonStringArray(c.symptomsJson).join("; "),
        safeJsonStringArray(c.areasJson).join("; "),
        c.notes || "",
      ],
    });
  }

  rows.sort((a, b) => a.sortMs - b.sortMs);

  const header = [
    "Date",
    "Timestamp",
    "TimeSlot",
    "EntryType",
    "Category",
    "Item",
    "Brand",
    "HandSeverity_1to10",
    "Ingredients_or_Symptoms",
    "Allergens_or_Areas",
    "Notes",
  ];

  const csvLines = [
    header.map(escapeCsvCell).join(","),
    ...rows.map((r) => r.cols.map(escapeCsvCell).join(",")),
  ];

  return new NextResponse(csvLines.join("\r\n"), {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": 'attachment; filename="daily-tracker-report.csv"',
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
