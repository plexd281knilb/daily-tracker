"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Droplets,
  Package,
  Plus,
  Search,
  Star,
  Trash2,
  Utensils,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import { LogEntryModal } from "@/components/log-entry-modal";
import { COMMON_TRIGGER_PRESETS } from "@/lib/ingredients";
import type { LogEntryDraft, ProductCatalogDTO, WatchHit } from "@/lib/types";
import {
  inferDefaultTimeSlot,
  ITEM_CATEGORY_LABELS,
  toLocalDateString,
} from "@/lib/utils";

export function ProductsClient() {
  const [products, setProducts] = useState<ProductCatalogDTO[]>([]);
  const [watchlist, setWatchlist] = useState<WatchHit[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);

  const [newTerm, setNewTerm] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [newNote, setNewNote] = useState("");
  const [addingWatch, setAddingWatch] = useState(false);

  const [logDraft, setLogDraft] = useState<LogEntryDraft | null>(null);
  const [logOpen, setLogOpen] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [pRes, wRes] = await Promise.all([
        fetch("/api/products", { cache: "no-store" }),
        fetch("/api/watchlist", { cache: "no-store" }),
      ]);
      if (pRes.ok) {
        const j = await pRes.json();
        setProducts(j.products || []);
      }
      if (wRes.ok) {
        const j = await wRes.json();
        setWatchlist(j.items || []);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const addWatchTerm = async (term: string, label?: string, category = "BOTH", sourceNote?: string) => {
    if (term.trim().length < 2) return;
    setAddingWatch(true);
    try {
      const res = await fetch("/api/watchlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          term: term.trim(),
          label: label?.trim() || undefined,
          category,
          sourceNote: sourceNote?.trim() || undefined,
        }),
      });
      if (res.ok) {
        setNewTerm("");
        setNewLabel("");
        setNewNote("");
        await loadAll();
      }
    } finally {
      setAddingWatch(false);
    }
  };

  const filteredProducts = products.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return `${p.name} ${p.brand || ""} ${p.barcode || ""} ${p.ingredientsRaw || ""}`
      .toLowerCase()
      .includes(q);
  });

  const watchedTermsSet = new Set(watchlist.map((w) => w.term.toLowerCase()));

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Products &amp; Watchlist</h1>
        <p className="text-sm text-muted-foreground">
          Re-log saved foods and skincare items in one tap, and track ingredients that trigger flares for you or Dad.
        </p>
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {banner}
        </div>
      )}

      {/* Family / Suspected Trigger Watchlist */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            Trigger Watchlist
          </CardTitle>
          <CardDescription className="text-xs">
            Any scanned or logged food or product containing these terms will highlight a warning immediately.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              addWatchTerm(newTerm, newLabel, "BOTH", newNote);
            }}
            className="grid grid-cols-1 sm:grid-cols-4 gap-2"
          >
            <Input
              value={newTerm}
              onChange={(e) => setNewTerm(e.target.value)}
              placeholder="Ingredient (e.g. fragrance)"
              className="h-9 text-xs"
              required
            />
            <Input
              value={newLabel}
              onChange={(e) => setNewLabel(e.target.value)}
              placeholder="Display label (optional)"
              className="h-9 text-xs"
            />
            <Input
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
              placeholder="Note (e.g. Triggers Dad's hands)"
              className="h-9 text-xs"
            />
            <Button type="submit" disabled={addingWatch || newTerm.trim().length < 2} className="h-9 font-semibold">
              <Plus className="h-4 w-4" />
              Add Trigger
            </Button>
          </form>

          {watchlist.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {watchlist.map((item) => (
                <div
                  key={item.id}
                  className="inline-flex items-center gap-1.5 rounded-full border border-rose-500/40 bg-rose-500/10 px-3 py-1 text-xs"
                  title={item.sourceNote || item.term}
                >
                  <span className="font-semibold text-rose-700 dark:text-rose-300">
                    {item.label}
                  </span>
                  {item.sourceNote && (
                    <span className="text-[10px] text-rose-700/80 dark:text-rose-300/80">
                      · {item.sourceNote}
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${item.label}`}
                    onClick={async () => {
                      await fetch(`/api/watchlist/${item.id}`, { method: "DELETE" });
                      await loadAll();
                    }}
                    className="ml-0.5 text-rose-700/70 hover:text-rose-700 dark:text-rose-300 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5 pt-2 border-t border-border">
            <div className="text-[11px] font-medium text-muted-foreground">
              Quick-add common hand flare &amp; food triggers:
            </div>
            <div className="flex flex-wrap gap-1.5">
              {COMMON_TRIGGER_PRESETS.filter((p) => !watchedTermsSet.has(p.term)).map((preset) => (
                <button
                  key={preset.term}
                  type="button"
                  onClick={() => addWatchTerm(preset.term, preset.label, preset.category)}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/40 hover:bg-accent px-2.5 py-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <Plus className="h-3 w-3" />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Saved Products Library */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <h2 className="text-base font-bold">Saved Foods &amp; Skincare ({products.length})</h2>
          <div className="relative w-full sm:w-64">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search saved items..."
              className="pl-9 h-9 text-xs"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-muted-foreground">Loading products...</div>
        ) : filteredProducts.length === 0 ? (
          <EmptyState
            icon={Package}
            title="No saved products yet"
            description="Items you scan or log on the Today page are saved here automatically for 1-tap logging."
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {filteredProducts.map((p) => {
              const Icon = p.category === "FOOD" ? Utensils : Droplets;
              const hasHits = (p.watchlistHits || []).length > 0;
              return (
                <Card key={p.id} className={`py-3 ${hasHits ? "border-rose-500/40" : ""}`}>
                  <CardContent className="px-4 space-y-2.5">
                    <div className="flex items-start gap-2.5">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary border border-primary/20">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-sm truncate">{p.name}</div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {[p.brand, ITEM_CATEGORY_LABELS[p.category], `logged ${p.useCount}x`]
                            .filter(Boolean)
                            .join(" · ")}
                        </div>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={p.isFavorite ? "Remove favorite" : "Mark favorite"}
                        onClick={async () => {
                          await fetch(`/api/products/${p.id}`, {
                            method: "PATCH",
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({ isFavorite: !p.isFavorite }),
                          });
                          await loadAll();
                        }}
                      >
                        <Star
                          className={`h-4 w-4 ${
                            p.isFavorite ? "fill-amber-500 text-amber-500" : "text-muted-foreground"
                          }`}
                        />
                      </Button>
                    </div>

                    {hasHits && (
                      <div className="flex flex-wrap gap-1">
                        {p.watchlistHits!.map((h) => (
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

                    <div className="flex items-center justify-between gap-2 pt-1">
                      <span className="text-[11px] text-muted-foreground tabular-nums">
                        {p.ingredients.length} ingredient{p.ingredients.length === 1 ? "" : "s"}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Delete ${p.name}`}
                          onClick={async () => {
                            await fetch(`/api/products/${p.id}`, { method: "DELETE" });
                            await loadAll();
                          }}
                          className="text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          size="sm"
                          className="h-7 px-2.5 text-xs font-semibold"
                          onClick={() => {
                            const now = new Date();
                            setLogDraft({
                              productId: p.id,
                              barcode: p.barcode,
                              itemName: p.name,
                              brand: p.brand || "",
                              category: p.category,
                              timeSlot: inferDefaultTimeSlot(now),
                              localDate: toLocalDateString(now),
                              occurredTime: `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`,
                              ingredientsRaw: p.ingredientsRaw || p.ingredients.join(", "),
                              allergens: p.allergens || [],
                              photoUrl: p.imageUrl,
                              notes: "",
                              source: p.source,
                              watchlistHits: p.watchlistHits || [],
                            });
                            setLogOpen(true);
                          }}
                        >
                          Log Now
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      <LogEntryModal
        open={logOpen}
        onOpenChange={setLogOpen}
        draft={logDraft}
        onSaved={async (msg) => {
          setBanner(msg);
          await loadAll();
        }}
      />
    </div>
  );
}
