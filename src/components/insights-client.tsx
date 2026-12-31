"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ArrowRight, Flame, Package } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { SuspectedTriggerMetric, TriggerInsightsResult } from "@/lib/trigger-analytics";
import { formatShortDate, getSeverityMeta } from "@/lib/utils";

function TriggerRow({ item }: { item: SuspectedTriggerMetric }) {
  const high = item.isStrongSignal;
  return (
    <div
      className={`rounded-lg border p-3.5 space-y-2 ${
        high ? "border-rose-500/40 bg-rose-500/5" : "border-border bg-card"
      }`}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-semibold text-sm text-foreground break-words">
              {item.label}
            </span>
            {high && (
              <Badge
                variant="outline"
                className="text-[10px] bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300"
              >
                <Flame className="h-3 w-3 mr-0.5" />
                Strong Link
              </Badge>
            )}
          </div>
          {item.kind === "ingredient" && item.relatedProducts.length > 0 && (
            <p className="text-[11px] text-muted-foreground">
              Found in: {item.relatedProducts.join(", ")}
            </p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0 text-right">
          <div>
            <div className="text-sm font-bold tabular-nums text-foreground">
              {item.flareRate}% flare rate
            </div>
            <div className="text-[10px] text-muted-foreground tabular-nums">
              avg {item.avgPeakAfter}/10 vs {item.baselineAvg}/10 base
              {item.lift > 0 ? ` (+${item.lift})` : ""}
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="tabular-nums">
          {item.flareCount} of {item.evaluatedCount} checked exposures hit flare threshold
        </span>
        {item.sampleDates.length > 0 && (
          <span className="tabular-nums">
            Recent: {item.sampleDates.map((d) => formatShortDate(d).replace(/,\s*\d{4}$/, "")).join(", ")}
          </span>
        )}
      </div>
    </div>
  );
}

export function InsightsClient() {
  const [windowHours, setWindowHours] = useState<24 | 48>(24);
  const [days, setDays] = useState<14 | 30 | 90>(30);
  const [data, setData] = useState<TriggerInsightsResult | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/insights?window=${windowHours}&days=${days}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [windowHours, days]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Trigger Insights</h1>
          <p className="text-sm text-muted-foreground">
            Patterns between logged foods or skincare ingredients and hand flare-ups afterward.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg bg-muted p-1">
            {([24, 48] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWindowHours(w)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums cursor-pointer ${
                  windowHours === w ? "bg-card text-foreground shadow-xs font-semibold" : "text-muted-foreground"
                }`}
              >
                {w}h Window
              </button>
            ))}
          </div>
          <div className="flex rounded-lg bg-muted p-1">
            {([14, 30, 90] as const).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDays(d)}
                className={`px-2.5 py-1 rounded-md text-xs font-medium tabular-nums cursor-pointer ${
                  days === d ? "bg-card text-foreground shadow-xs font-semibold" : "text-muted-foreground"
                }`}
              >
                {d}d
              </button>
            ))}
          </div>
        </div>
      </div>

      {loading && !data ? (
        <div className="py-12 text-center text-xs text-muted-foreground">Analyzing patterns...</div>
      ) : !data || (data.summary.totalExposures === 0 && data.summary.totalCheckIns === 0) ? (
        <EmptyState
          icon={Activity}
          title="Not enough data yet"
          description="Keep logging meals, skincare products, and 1–10 hand check-ins for a few days to uncover suspected triggers."
          action={
            <Button asChild>
              <Link href="/">
                Go to Today <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          }
        />
      ) : (
        <>
          {/* Summary KPIs */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <Card className="py-3">
              <CardContent className="px-4">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Avg Score
                </div>
                <div className="text-2xl font-bold tabular-nums">
                  {data.summary.avgSeverity !== null ? `${data.summary.avgSeverity}` : "--"}
                  <span className="text-xs font-normal text-muted-foreground">/10</span>
                </div>
              </CardContent>
            </Card>
            <Card className="py-3">
              <CardContent className="px-4">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Peak Flare
                </div>
                <div className="text-2xl font-bold tabular-nums">
                  {data.summary.peakSeverity !== null ? `${data.summary.peakSeverity}` : "--"}
                  <span className="text-xs font-normal text-muted-foreground">/10</span>
                </div>
              </CardContent>
            </Card>
            <Card className="py-3">
              <CardContent className="px-4">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Flare Days (&ge;{data.flareThreshold})
                </div>
                <div className="text-2xl font-bold tabular-nums text-rose-600 dark:text-rose-400">
                  {data.summary.flareDaysCount}
                </div>
              </CardContent>
            </Card>
            <Card className="py-3">
              <CardContent className="px-4">
                <div className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Logged Items
                </div>
                <div className="text-2xl font-bold tabular-nums">{data.summary.totalExposures}</div>
              </CardContent>
            </Card>
          </div>

          {/* Daily Trend Bars */}
          {data.dailyTrend.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Daily Peak Hand Score</CardTitle>
                <CardDescription className="text-xs">
                  Each bar shows the highest 1–10 hand rating recorded that day.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="flex items-end gap-1.5 h-32 overflow-x-auto pb-2">
                  {data.dailyTrend.slice(-21).map((day) => {
                    const peak = day.peakSeverity ?? 0;
                    const pct = peak > 0 ? Math.max(10, peak * 10) : 4;
                    const meta = peak > 0 ? getSeverityMeta(peak) : null;
                    return (
                      <div
                        key={day.date}
                        className="flex flex-col items-center gap-1 min-w-[26px] flex-1"
                        title={`${formatShortDate(day.date)}: ${peak > 0 ? `Peak ${peak}/10` : "No check-in"} · ${day.exposureCount} logged`}
                      >
                        <span className="text-[10px] text-muted-foreground tabular-nums">
                          {peak > 0 ? peak : ""}
                        </span>
                        <div className="w-full h-20 flex items-end justify-center bg-muted/40 rounded-sm overflow-hidden">
                          <div
                            className={`w-full rounded-sm transition-all ${meta ? meta.barClass : "bg-muted-foreground/20"}`}
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[9px] text-muted-foreground tabular-nums">
                          {day.date.slice(5)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Suspected Ingredients */}
          <Card>
            <CardHeader className="pb-3 flex flex-row items-start justify-between gap-2">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
                  Suspected Ingredients ({windowHours}h after exposure)
                </CardTitle>
                <CardDescription className="text-xs">
                  Ranked by how often hands reached {data.flareThreshold}/10+ after exposure compared to her baseline.
                </CardDescription>
              </div>
              <Button variant="outline" size="sm" asChild className="shrink-0">
                <Link href="/products">
                  <Package className="h-3.5 w-3.5" />
                  Watchlist
                </Link>
              </Button>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.suspectedIngredients.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Log more items with ingredient lists followed by hand check-ins to surface ingredient patterns.
                </p>
              ) : (
                data.suspectedIngredients.slice(0, 10).map((item) => (
                  <TriggerRow key={item.key} item={item} />
                ))
              )}
            </CardContent>
          </Card>

          {/* Suspected Products / Meals */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="text-base">Suspected Products &amp; Meals</CardTitle>
              <CardDescription className="text-xs">
                Individual foods, soaps, or lotions most frequently followed by a flare-up.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2.5">
              {data.suspectedProducts.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">
                  Need at least one hand check-in within {windowHours}h after logging a product.
                </p>
              ) : (
                data.suspectedProducts.slice(0, 10).map((item) => (
                  <TriggerRow key={item.key} item={item} />
                ))
              )}
            </CardContent>
          </Card>

          <p className="text-[11px] text-muted-foreground">
            Note: Correlations highlight patterns to review with a doctor or dermatologist — they are not a medical diagnosis.
          </p>
        </>
      )}
    </div>
  );
}
