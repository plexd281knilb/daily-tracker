"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Droplets,
  Hand,
  Search,
  Trash2,
  Utensils,
} from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import type { ExposureLogDTO, HandCheckInDTO } from "@/lib/types";
import {
  formatShortDate,
  formatTimeOnly,
  getSeverityMeta,
  getTimeSlotLabel,
  ITEM_CATEGORY_LABELS,
} from "@/lib/utils";

type FilterKind = "ALL" | "FOOD" | "SKINCARE" | "HOUSEHOLD" | "CHECKINS";

export function HistoryClient() {
  const [logs, setLogs] = useState<ExposureLogDTO[]>([]);
  const [checkIns, setCheckIns] = useState<HandCheckInDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterKind>("ALL");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const [lRes, cRes] = await Promise.all([
        fetch("/api/logs", { cache: "no-store" }),
        fetch("/api/checkins", { cache: "no-store" }),
      ]);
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
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const grouped = useMemo(() => {
    const q = search.trim().toLowerCase();
    const map = new Map<
      string,
      {
        logs: ExposureLogDTO[];
        checkIns: HandCheckInDTO[];
      }
    >();

    for (const l of logs) {
      if (filter === "CHECKINS") continue;
      if (filter !== "ALL" && l.category !== filter) continue;
      if (q) {
        const hay = `${l.itemName} ${l.brand || ""} ${l.ingredientsRaw || ""} ${l.ingredients.join(" ")} ${l.notes || ""}`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const bucket = map.get(l.localDate) || { logs: [], checkIns: [] };
      bucket.logs.push(l);
      map.set(l.localDate, bucket);
    }

    for (const c of checkIns) {
      if (filter !== "ALL" && filter !== "CHECKINS") continue;
      if (q) {
        const hay = `${c.symptoms.join(" ")} ${c.areas.join(" ")} ${c.notes || ""} hand flare`.toLowerCase();
        if (!hay.includes(q)) continue;
      }
      const bucket = map.get(c.localDate) || { logs: [], checkIns: [] };
      bucket.checkIns.push(c);
      map.set(c.localDate, bucket);
    }

    return Array.from(map.entries()).sort((a, b) => b[0].localeCompare(a[0]));
  }, [logs, checkIns, search, filter]);

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">History</h1>
        <p className="text-sm text-muted-foreground">
          Search past meals, products, ingredients, and daily hand flare ratings.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ingredient, product, or note..."
            className="pl-9 h-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
          {(
            [
              { id: "ALL", label: "All" },
              { id: "FOOD", label: "Food" },
              { id: "SKINCARE", label: "Skin Care" },
              { id: "HOUSEHOLD", label: "Household" },
              { id: "CHECKINS", label: "Hands" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setFilter(opt.id)}
              className={`px-2.5 py-1 rounded-md text-xs font-medium cursor-pointer transition-colors ${
                filter === opt.id
                  ? "bg-card text-foreground shadow-xs font-semibold"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-xs text-muted-foreground">Loading history...</div>
      ) : grouped.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No matching entries"
          description="Try clearing your search or log today's items from the Today screen."
        />
      ) : (
        <div className="space-y-6">
          {grouped.map(([dateStr, bucket]) => {
            const peak =
              bucket.checkIns.length > 0
                ? Math.max(...bucket.checkIns.map((c) => c.severity))
                : null;
            const merged = [
              ...bucket.logs.map((d) => ({
                kind: "log" as const,
                ms: new Date(d.occurredAt).getTime(),
                data: d,
              })),
              ...bucket.checkIns.map((d) => ({
                kind: "checkin" as const,
                ms: new Date(d.occurredAt).getTime(),
                data: d,
              })),
            ].sort((a, b) => b.ms - a.ms);

            return (
              <section key={dateStr} className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 pb-1 border-b border-border">
                  <h2 className="text-sm font-bold text-foreground">{formatShortDate(dateStr)}</h2>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-muted-foreground tabular-nums">
                      {bucket.logs.length} item{bucket.logs.length === 1 ? "" : "s"} ·{" "}
                      {bucket.checkIns.length} check-in{bucket.checkIns.length === 1 ? "" : "s"}
                    </span>
                    {peak !== null && (
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-mono tabular-nums ${getSeverityMeta(peak).badgeClass}`}
                      >
                        Peak {peak}/10
                      </Badge>
                    )}
                  </div>
                </div>

                <div className="space-y-2">
                  {merged.map((entry) => {
                    if (entry.kind === "checkin") {
                      const c = entry.data;
                      const meta = getSeverityMeta(c.severity);
                      return (
                        <Card key={`hc-${c.id}`} className="py-2.5">
                          <CardContent className="px-3.5 flex items-start gap-3">
                            <div
                              className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-md border font-bold text-xs tabular-nums ${meta.badgeClass}`}
                            >
                              {c.severity}/10
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <Hand className="h-3.5 w-3.5 text-primary shrink-0" />
                                <span className="font-semibold">Hands: {meta.label}</span>
                                <Badge variant="outline" className="text-[10px]">
                                  {getTimeSlotLabel(c.timeSlot)}
                                </Badge>
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {formatTimeOnly(c.occurredAt)}
                                </span>
                              </div>
                              {(c.symptoms.length > 0 || c.areas.length > 0) && (
                                <div className="flex flex-wrap gap-1">
                                  {[...c.symptoms, ...c.areas].map((tag) => (
                                    <Badge key={tag} variant="secondary" className="text-[10px]">
                                      {tag}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                              {c.notes && <p className="text-xs text-muted-foreground">{c.notes}</p>}
                            </div>
                            <Button
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Delete check-in"
                              onClick={async () => {
                                await fetch(`/api/checkins/${c.id}`, { method: "DELETE" });
                                loadHistory();
                              }}
                              className="text-muted-foreground hover:text-destructive shrink-0"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </CardContent>
                        </Card>
                      );
                    }

                    const l = entry.data;
                    const Icon = l.category === "FOOD" ? Utensils : Droplets;
                    const isOpen = Boolean(expanded[l.id]);
                    const hasHits = (l.watchlistHits || []).length > 0;
                    return (
                      <Card key={`el-${l.id}`} className={`py-2.5 ${hasHits ? "border-rose-500/40" : ""}`}>
                        <CardContent className="px-3.5 space-y-2">
                          <div className="flex items-start gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary border border-primary/20">
                              <Icon className="h-4 w-4" />
                            </div>
                            <div className="flex-1 min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                                <span className="font-semibold break-words">{l.itemName}</span>
                                {l.brand && <span className="text-muted-foreground">{l.brand}</span>}
                                <Badge variant="outline" className="text-[10px]">
                                  {getTimeSlotLabel(l.timeSlot)}
                                </Badge>
                                <Badge variant="secondary" className="text-[10px]">
                                  {ITEM_CATEGORY_LABELS[l.category]}
                                </Badge>
                                <span className="text-[11px] text-muted-foreground tabular-nums">
                                  {formatTimeOnly(l.occurredAt)}
                                </span>
                              </div>
                              {hasHits && (
                                <div className="flex flex-wrap items-center gap-1">
                                  <AlertTriangle className="h-3 w-3 text-rose-600 dark:text-rose-400" />
                                  {l.watchlistHits!.map((h) => (
                                    <Badge
                                      key={h.id}
                                      variant="outline"
                                      className="text-[10px] bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300"
                                    >
                                      {h.label}
                                    </Badge>
                                  ))}
                                </div>
                              )}
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {l.ingredients.length > 0 && (
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label="Toggle ingredients"
                                  onClick={() =>
                                    setExpanded((prev) => ({ ...prev, [l.id]: !prev[l.id] }))
                                  }
                                >
                                  {isOpen ? (
                                    <ChevronUp className="h-4 w-4" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4" />
                                  )}
                                </Button>
                              )}
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label="Delete log"
                                onClick={async () => {
                                  await fetch(`/api/logs/${l.id}`, { method: "DELETE" });
                                  loadHistory();
                                }}
                                className="text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>

                          {isOpen && l.ingredients.length > 0 && (
                            <div className="pl-12 pt-1 flex flex-wrap gap-1">
                              {l.ingredients.map((ing) => (
                                <Badge key={ing} variant="outline" className="text-[10px]">
                                  {ing}
                                </Badge>
                              ))}
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
