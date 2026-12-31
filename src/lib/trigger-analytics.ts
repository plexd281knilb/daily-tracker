import { normalizeIngredientKey } from "@/lib/ingredients";
import { safeJsonStringArray } from "@/lib/utils";

export interface AnalyticsExposure {
  id: string;
  occurredAt: Date | string;
  localDate: string;
  category: string;
  itemName: string;
  brand?: string | null;
  ingredientsJson: string;
  allergensJson?: string;
}

export interface AnalyticsCheckIn {
  id: string;
  occurredAt: Date | string;
  localDate: string;
  severity: number;
}

export interface SuspectedTriggerMetric {
  key: string;
  label: string;
  kind: "ingredient" | "product";
  category?: string;
  exposureCount: number;
  evaluatedCount: number;
  flareCount: number;
  flareRate: number; // 0..100
  avgPeakAfter: number;
  baselineAvg: number;
  lift: number;
  relatedProducts: string[];
  sampleDates: string[];
  isStrongSignal: boolean;
}

export interface DailyTrendPoint {
  date: string;
  avgSeverity: number | null;
  peakSeverity: number | null;
  checkInCount: number;
  exposureCount: number;
}

export interface TriggerInsightsResult {
  windowHours: number;
  flareThreshold: number;
  summary: {
    totalDays: number;
    totalExposures: number;
    totalCheckIns: number;
    avgSeverity: number | null;
    peakSeverity: number | null;
    flareDaysCount: number;
  };
  dailyTrend: DailyTrendPoint[];
  suspectedIngredients: SuspectedTriggerMetric[];
  suspectedProducts: SuspectedTriggerMetric[];
}

function toMs(d: Date | string): number {
  return d instanceof Date ? d.getTime() : new Date(d).getTime();
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function computeTriggerInsights(
  exposures: AnalyticsExposure[],
  checkIns: AnalyticsCheckIn[],
  opts: { windowHours?: number; flareThreshold?: number } = {}
): TriggerInsightsResult {
  const windowHours = opts.windowHours === 48 ? 48 : 24;
  const windowMs = windowHours * 3600 * 1000;
  const flareThreshold =
    typeof opts.flareThreshold === "number" && opts.flareThreshold >= 2 && opts.flareThreshold <= 10
      ? Math.round(opts.flareThreshold)
      : 5;

  const sortedCheckIns = [...checkIns]
    .map((c) => ({ ...c, ms: toMs(c.occurredAt) }))
    .filter((c) => Number.isFinite(c.ms))
    .sort((a, b) => a.ms - b.ms);

  const baselineAvg =
    sortedCheckIns.length > 0
      ? sortedCheckIns.reduce((sum, c) => sum + c.severity, 0) / sortedCheckIns.length
      : 0;

  // Summary + Daily Trend
  const byDate = new Map<
    string,
    { severities: number[]; exposureCount: number }
  >();
  for (const c of sortedCheckIns) {
    const entry = byDate.get(c.localDate) || { severities: [], exposureCount: 0 };
    entry.severities.push(c.severity);
    byDate.set(c.localDate, entry);
  }
  for (const e of exposures) {
    const entry = byDate.get(e.localDate) || { severities: [], exposureCount: 0 };
    entry.exposureCount += 1;
    byDate.set(e.localDate, entry);
  }

  const dailyTrend: DailyTrendPoint[] = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, info]) => {
      const avg =
        info.severities.length > 0
          ? round1(info.severities.reduce((s, n) => s + n, 0) / info.severities.length)
          : null;
      const peak = info.severities.length > 0 ? Math.max(...info.severities) : null;
      return {
        date,
        avgSeverity: avg,
        peakSeverity: peak,
        checkInCount: info.severities.length,
        exposureCount: info.exposureCount,
      };
    });

  const flareDaysCount = dailyTrend.filter(
    (d) => d.peakSeverity !== null && d.peakSeverity >= flareThreshold
  ).length;

  const ingredientAcc = new Map<
    string,
    {
      label: string;
      exposureCount: number;
      evaluatedPeaks: number[];
      flareCount: number;
      products: Set<string>;
      dates: Set<string>;
    }
  >();

  const productAcc = new Map<
    string,
    {
      label: string;
      category: string;
      exposureCount: number;
      evaluatedPeaks: number[];
      flareCount: number;
      dates: Set<string>;
    }
  >();

  for (const exp of exposures) {
    const expMs = toMs(exp.occurredAt);
    if (!Number.isFinite(expMs)) continue;

    // Only check-ins occurring AFTER this exposure within windowMs (no reverse causality)
    const afterCheckIns = sortedCheckIns.filter(
      (c) => c.ms >= expMs && c.ms - expMs <= windowMs
    );
    const peakAfter =
      afterCheckIns.length > 0 ? Math.max(...afterCheckIns.map((c) => c.severity)) : null;

    // Product accumulator
    const prodKey = normalizeIngredientKey(exp.itemName);
    if (prodKey.length >= 2) {
      const pEntry = productAcc.get(prodKey) || {
        label: exp.itemName,
        category: exp.category,
        exposureCount: 0,
        evaluatedPeaks: [],
        flareCount: 0,
        dates: new Set<string>(),
      };
      pEntry.exposureCount += 1;
      pEntry.dates.add(exp.localDate);
      if (peakAfter !== null) {
        pEntry.evaluatedPeaks.push(peakAfter);
        if (peakAfter >= flareThreshold) pEntry.flareCount += 1;
      }
      productAcc.set(prodKey, pEntry);
    }

    // Ingredient + allergen accumulator (deduped per single exposure)
    const tokens = [
      ...safeJsonStringArray(exp.ingredientsJson),
      ...safeJsonStringArray(exp.allergensJson),
    ];
    const seenKeysThisExposure = new Set<string>();
    for (const token of tokens) {
      const key = normalizeIngredientKey(token);
      if (!key || key.length < 2 || seenKeysThisExposure.has(key)) continue;
      seenKeysThisExposure.add(key);

      const iEntry = ingredientAcc.get(key) || {
        label: token,
        exposureCount: 0,
        evaluatedPeaks: [],
        flareCount: 0,
        products: new Set<string>(),
        dates: new Set<string>(),
      };
      iEntry.exposureCount += 1;
      iEntry.products.add(exp.itemName);
      iEntry.dates.add(exp.localDate);
      if (peakAfter !== null) {
        iEntry.evaluatedPeaks.push(peakAfter);
        if (peakAfter >= flareThreshold) iEntry.flareCount += 1;
      }
      ingredientAcc.set(key, iEntry);
    }
  }

  const finalizeList = (
    items: SuspectedTriggerMetric[]
  ): SuspectedTriggerMetric[] =>
    items
      .filter((it) => it.evaluatedCount > 0)
      .sort((a, b) => {
        if (a.isStrongSignal !== b.isStrongSignal) return a.isStrongSignal ? -1 : 1;
        if (b.lift !== a.lift) return b.lift - a.lift;
        if (b.flareRate !== a.flareRate) return b.flareRate - a.flareRate;
        return b.evaluatedCount - a.evaluatedCount;
      })
      .slice(0, 20);

  const suspectedIngredients = finalizeList(
    Array.from(ingredientAcc.entries()).map(([key, e]) => {
      const evaluatedCount = e.evaluatedPeaks.length;
      const avgPeakAfter =
        evaluatedCount > 0
          ? round1(e.evaluatedPeaks.reduce((s, n) => s + n, 0) / evaluatedCount)
          : 0;
      const flareRate =
        evaluatedCount > 0 ? Math.round((e.flareCount / evaluatedCount) * 100) : 0;
      const lift = round1(avgPeakAfter - baselineAvg);
      const isStrongSignal = evaluatedCount >= 2 && (lift >= 1.2 || flareRate >= 60);

      return {
        key,
        label: e.label,
        kind: "ingredient" as const,
        exposureCount: e.exposureCount,
        evaluatedCount,
        flareCount: e.flareCount,
        flareRate,
        avgPeakAfter,
        baselineAvg: round1(baselineAvg),
        lift,
        relatedProducts: Array.from(e.products).slice(0, 4),
        sampleDates: Array.from(e.dates).sort().slice(-5),
        isStrongSignal,
      };
    })
  );

  const suspectedProducts = finalizeList(
    Array.from(productAcc.entries()).map(([key, e]) => {
      const evaluatedCount = e.evaluatedPeaks.length;
      const avgPeakAfter =
        evaluatedCount > 0
          ? round1(e.evaluatedPeaks.reduce((s, n) => s + n, 0) / evaluatedCount)
          : 0;
      const flareRate =
        evaluatedCount > 0 ? Math.round((e.flareCount / evaluatedCount) * 100) : 0;
      const lift = round1(avgPeakAfter - baselineAvg);
      const isStrongSignal = evaluatedCount >= 2 && (lift >= 1.2 || flareRate >= 60);

      return {
        key,
        label: e.label,
        kind: "product" as const,
        category: e.category,
        exposureCount: e.exposureCount,
        evaluatedCount,
        flareCount: e.flareCount,
        flareRate,
        avgPeakAfter,
        baselineAvg: round1(baselineAvg),
        lift,
        relatedProducts: [e.label],
        sampleDates: Array.from(e.dates).sort().slice(-5),
        isStrongSignal,
      };
    })
  );

  return {
    windowHours,
    flareThreshold,
    summary: {
      totalDays: dailyTrend.length,
      totalExposures: exposures.length,
      totalCheckIns: sortedCheckIns.length,
      avgSeverity: sortedCheckIns.length > 0 ? round1(baselineAvg) : null,
      peakSeverity:
        sortedCheckIns.length > 0
          ? Math.max(...sortedCheckIns.map((c) => c.severity))
          : null,
      flareDaysCount,
    },
    dailyTrend,
    suspectedIngredients,
    suspectedProducts,
  };
}
