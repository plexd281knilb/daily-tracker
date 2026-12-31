"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Printer } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSession } from "@/components/session-context";
import type { TriggerInsightsResult } from "@/lib/trigger-analytics";
import type { ExposureLogDTO, HandCheckInDTO } from "@/lib/types";
import {
  formatShortDate,
  formatTimeOnly,
  getSeverityMeta,
  getTimeSlotLabel,
  ITEM_CATEGORY_LABELS,
  toLocalDateString,
} from "@/lib/utils";

export function ReportClient() {
  const { profileName } = useSession();
  const [days, setDays] = useState<"14" | "30" | "90" | "all">("30");
  const [insights, setInsights] = useState<TriggerInsightsResult | null>(null);
  const [logs, setLogs] = useState<ExposureLogDTO[]>([]);
  const [checkIns, setCheckIns] = useState<HandCheckInDTO[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const startParam = (() => {
        if (days === "all") return "";
        const d = new Date();
        d.setDate(d.getDate() - Number(days));
        return `from=${encodeURIComponent(toLocalDateString(d))}`;
      })();

      const [iRes, lRes, cRes] = await Promise.all([
        fetch(`/api/insights?window=24&days=${days === "all" ? "365" : days}`, {
          cache: "no-store",
        }),
        fetch(`/api/logs${startParam ? `?${startParam}` : ""}`, { cache: "no-store" }),
        fetch(`/api/checkins${startParam ? `?${startParam}` : ""}`, { cache: "no-store" }),
      ]);
      if (iRes.ok) setInsights(await iRes.json());
      if (lRes.ok) {
        const j = await lRes.json();
        setLogs(j.logs || []);
      }
      if (cRes.ok) {
        const j = await cRes.json();
        setCheckIns(j.checkIns || []);
      }
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 no-print">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Doctor Report</h1>
          <p className="text-sm text-muted-foreground">
            Printable summary of hand flare scores, suspected ingredients, and daily logs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={days}
            onChange={(e) => setDays(e.target.value as "14" | "30" | "90" | "all")}
            className="h-9 rounded-md border border-input bg-background px-2.5 text-xs"
            aria-label="Report range"
          >
            <option value="14">Last 14 Days</option>
            <option value="30">Last 30 Days</option>
            <option value="90">Last 90 Days</option>
            <option value="all">All Time</option>
          </select>
          <Button variant="outline" size="sm" asChild>
            <a href={`/api/export/csv?days=${days}`} download="daily-tracker-report.csv">
              <Download className="h-3.5 w-3.5" />
              Export CSV
            </a>
          </Button>
          <Button size="sm" onClick={() => window.print()} className="font-semibold">
            <Printer className="h-3.5 w-3.5" />
            Print / PDF
          </Button>
        </div>
      </div>

      {/* Print header */}
      <div className="border-b border-border pb-3 space-y-1">
        <h2 className="text-xl font-bold">{profileName} — Hand Flare &amp; Exposure Summary</h2>
        <p className="text-xs text-muted-foreground tabular-nums">
          Generated {new Date().toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })} · Range:{" "}
          {days === "all" ? "All Time" : `Last ${days} Days`}
        </p>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">Building report...</div>
      ) : (
        <>
          {insights && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="py-3">
                <CardContent className="px-4">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Check-Ins</div>
                  <div className="text-xl font-bold tabular-nums">{insights.summary.totalCheckIns}</div>
                </CardContent>
              </Card>
              <Card className="py-3">
                <CardContent className="px-4">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Avg Hand Score</div>
                  <div className="text-xl font-bold tabular-nums">
                    {insights.summary.avgSeverity !== null ? `${insights.summary.avgSeverity}/10` : "--"}
                  </div>
                </CardContent>
              </Card>
              <Card className="py-3">
                <CardContent className="px-4">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Peak Score</div>
                  <div className="text-xl font-bold tabular-nums">
                    {insights.summary.peakSeverity !== null ? `${insights.summary.peakSeverity}/10` : "--"}
                  </div>
                </CardContent>
              </Card>
              <Card className="py-3">
                <CardContent className="px-4">
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Items Logged</div>
                  <div className="text-xl font-bold tabular-nums">{insights.summary.totalExposures}</div>
                </CardContent>
              </Card>
            </div>
          )}

          {insights && insights.suspectedIngredients.length > 0 && (
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-base">Top Suspected Ingredients (24h Correlation)</CardTitle>
                <CardDescription className="text-xs">
                  Observed flare rate when a check-in occurred within 24 hours after exposure.
                </CardDescription>
              </CardHeader>
              <CardContent className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-semibold">Ingredient</th>
                      <th className="py-2 pr-3 font-semibold">Flare Rate</th>
                      <th className="py-2 pr-3 font-semibold">Avg After</th>
                      <th className="py-2 pr-3 font-semibold">Checked</th>
                      <th className="py-2 font-semibold">Seen In</th>
                    </tr>
                  </thead>
                  <tbody>
                    {insights.suspectedIngredients.slice(0, 10).map((it) => (
                      <tr key={it.key} className="border-b border-border/60">
                        <td className="py-2 pr-3 font-medium">{it.label}</td>
                        <td className="py-2 pr-3 tabular-nums">{it.flareRate}%</td>
                        <td className="py-2 pr-3 tabular-nums">{it.avgPeakAfter}/10</td>
                        <td className="py-2 pr-3 tabular-nums">{it.evaluatedCount}</td>
                        <td className="py-2 text-muted-foreground">{it.relatedProducts.join(", ")}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </CardContent>
            </Card>
          )}

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Hand Flare Check-Ins</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {checkIns.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">No check-ins in this range.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-semibold">Date</th>
                      <th className="py-2 pr-3 font-semibold">Time</th>
                      <th className="py-2 pr-3 font-semibold">Score</th>
                      <th className="py-2 pr-3 font-semibold">Symptoms / Areas</th>
                      <th className="py-2 font-semibold">Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {checkIns.map((c) => (
                      <tr key={c.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 tabular-nums whitespace-nowrap">{formatShortDate(c.localDate)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{getTimeSlotLabel(c.timeSlot)}</td>
                        <td className="py-2 pr-3">
                          <Badge variant="outline" className={`text-[10px] font-mono tabular-nums ${getSeverityMeta(c.severity).badgeClass}`}>
                            {c.severity}/10
                          </Badge>
                        </td>
                        <td className="py-2 pr-3">{[...c.symptoms, ...c.areas].join(", ") || "—"}</td>
                        <td className="py-2 text-muted-foreground">{c.notes || "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-base">Logged Foods, Skincare &amp; Household Items</CardTitle>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              {logs.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">No exposures logged in this range.</p>
              ) : (
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-semibold">Date / Time</th>
                      <th className="py-2 pr-3 font-semibold">Meal / Slot</th>
                      <th className="py-2 pr-3 font-semibold">Category</th>
                      <th className="py-2 pr-3 font-semibold">Item</th>
                      <th className="py-2 font-semibold">Watched / Notes</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((l) => (
                      <tr key={l.id} className="border-b border-border/60">
                        <td className="py-2 pr-3 tabular-nums whitespace-nowrap">
                          {formatShortDate(l.localDate)} {formatTimeOnly(l.occurredAt)}
                        </td>
                        <td className="py-2 pr-3 whitespace-nowrap">{getTimeSlotLabel(l.timeSlot)}</td>
                        <td className="py-2 pr-3 whitespace-nowrap">{ITEM_CATEGORY_LABELS[l.category]}</td>
                        <td className="py-2 pr-3 font-medium">
                          {l.itemName}
                          {l.brand ? ` (${l.brand})` : ""}
                        </td>
                        <td className="py-2 text-muted-foreground">
                          {[
                            l.watchlistHits && l.watchlistHits.length > 0
                              ? `WATCH: ${l.watchlistHits.map((h) => h.label).join(", ")}`
                              : "",
                            l.notes || "",
                          ]
                            .filter(Boolean)
                            .join(" · ") || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
