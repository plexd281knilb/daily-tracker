"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Camera,
  Check,
  Droplets,
  Hand,
  Loader2,
  Plus,
  ScanBarcode,
  Sparkles,
  Trash2,
  Utensils,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EmptyState } from "@/components/ui/empty-state";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { PhotoItemScannerModal } from "@/components/photo-item-scanner-modal";
import { LogEntryModal } from "@/components/log-entry-modal";
import { compressCameraPhoto } from "@/lib/camera-utils";
import type {
  ExposureLogDTO,
  HandCheckInDTO,
  LogEntryDraft,
  ProductCatalogDTO,
} from "@/lib/types";
import {
  CHECKIN_TIME_SLOTS,
  formatShortDate,
  formatTimeOnly,
  getSeverityMeta,
  getTimeSlotLabel,
  HAND_AREA_OPTIONS,
  HAND_SYMPTOM_OPTIONS,
  inferDefaultCheckInSlot,
  inferDefaultTimeSlot,
  ITEM_CATEGORY_LABELS,
  toLocalDateString,
  type ItemCategory,
} from "@/lib/utils";

function currentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

function makeBlankDraft(category: ItemCategory = "FOOD", dateStr?: string): LogEntryDraft {
  return {
    itemName: "",
    brand: "",
    category,
    timeSlot: inferDefaultTimeSlot(),
    localDate: dateStr || toLocalDateString(),
    occurredTime: currentTimeHHMM(),
    ingredientsRaw: "",
    allergens: [],
    photoUrl: null,
    notes: "",
    source: "manual",
  };
}

export function TodayTrackerClient() {
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateString());
  const [logs, setLogs] = useState<ExposureLogDTO[]>([]);
  const [checkIns, setCheckIns] = useState<HandCheckInDTO[]>([]);
  const [quickProducts, setQuickProducts] = useState<ProductCatalogDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Hand check-in form state
  const handPhotoInputRef = useRef<HTMLInputElement | null>(null);
  const [severity, setSeverity] = useState<number>(3);
  const [checkInSlot, setCheckInSlot] = useState(() => inferDefaultCheckInSlot());
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [areas, setAreas] = useState<string[]>([]);
  const [handPhotoUrl, setHandPhotoUrl] = useState<string | null>(null);
  const [uploadingHandPhoto, setUploadingHandPhoto] = useState(false);
  const [handNotes, setHandNotes] = useState("");
  const [savingCheckIn, setSavingCheckIn] = useState(false);

  // Modals
  const [barcodeOpen, setBarcodeOpen] = useState(false);
  const [photoScanOpen, setPhotoScanOpen] = useState(false);
  const [logModalOpen, setLogModalOpen] = useState(false);
  const [entryDraft, setEntryDraft] = useState<LogEntryDraft | null>(null);

  const loadDay = useCallback(async (dateStr: string) => {
    setLoading(true);
    try {
      const [logsRes, checkInsRes, prodsRes] = await Promise.all([
        fetch(`/api/logs?date=${encodeURIComponent(dateStr)}`, { cache: "no-store" }),
        fetch(`/api/checkins?date=${encodeURIComponent(dateStr)}`, { cache: "no-store" }),
        fetch(`/api/products`, { cache: "no-store" }),
      ]);
      if (logsRes.ok) {
        const j = await logsRes.json();
        setLogs(j.logs || []);
      }
      if (checkInsRes.ok) {
        const j = await checkInsRes.json();
        setCheckIns(j.checkIns || []);
      }
      if (prodsRes.ok) {
        const j = await prodsRes.json();
        setQuickProducts((j.products || []).slice(0, 8));
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDay(selectedDate);
  }, [selectedDate, loadDay]);

  const toggleChip = (list: string[], value: string, setter: (next: string[]) => void) => {
    setter(list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);
  };

  const handleUploadHandPhoto = async (file: File) => {
    setUploadingHandPhoto(true);
    setError(null);
    try {
      const optimized = await compressCameraPhoto(file, 1600, 0.85);
      const fd = new FormData();
      fd.append("file", optimized);
      fd.append("kind", "hand");
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not upload hand photo.");
        return;
      }
      setHandPhotoUrl(json.url);
    } catch {
      setError("Network error while uploading hand photo.");
    } finally {
      setUploadingHandPhoto(false);
    }
  };

  const handleSaveCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCheckIn(true);
    setError(null);
    setBanner(null);
    try {
      const now = new Date();
      const occurredAt =
        selectedDate === toLocalDateString(now)
          ? now.toISOString()
          : new Date(`${selectedDate}T${currentTimeHHMM()}:00`).toISOString();

      const res = await fetch("/api/checkins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          localDate: selectedDate,
          occurredAt,
          timeSlot: checkInSlot,
          severity,
          symptoms,
          areas,
          photoUrl: handPhotoUrl,
          notes: handNotes.trim() || null,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not save hand check-in.");
        return;
      }
      setBanner(
        `Saved ${getTimeSlotLabel(checkInSlot)} hand check-in: ${severity}/10 (${getSeverityMeta(severity).label}).`
      );
      setSymptoms([]);
      setAreas([]);
      setHandPhotoUrl(null);
      setHandNotes("");
      await loadDay(selectedDate);
    } catch {
      setError("Network error while saving hand check-in.");
    } finally {
      setSavingCheckIn(false);
    }
  };

  const handleDeleteLog = async (id: string) => {
    await fetch(`/api/logs/${id}`, { method: "DELETE" });
    await loadDay(selectedDate);
  };

  const handleDeleteCheckIn = async (id: string) => {
    await fetch(`/api/checkins/${id}`, { method: "DELETE" });
    await loadDay(selectedDate);
  };

  const timeline = useMemo(() => {
    const merged: Array<
      | { kind: "log"; sortMs: number; data: ExposureLogDTO }
      | { kind: "checkin"; sortMs: number; data: HandCheckInDTO }
    > = [
      ...logs.map((d) => ({ kind: "log" as const, sortMs: new Date(d.occurredAt).getTime(), data: d })),
      ...checkIns.map((d) => ({
        kind: "checkin" as const,
        sortMs: new Date(d.occurredAt).getTime(),
        data: d,
      })),
    ];
    return merged.sort((a, b) => b.sortMs - a.sortMs);
  }, [logs, checkIns]);

  const sevMeta = getSeverityMeta(severity);
  const peakToday =
    checkIns.length > 0 ? Math.max(...checkIns.map((c) => c.severity)) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {selectedDate === toLocalDateString() ? "Today" : formatShortDate(selectedDate)}
          </h1>
          <p className="text-sm text-muted-foreground">
            Log how your hands look (1–10) and scan foods or skincare products as you go.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {peakToday !== null && (
            <Badge
              variant="outline"
              className={`font-mono text-xs tabular-nums ${getSeverityMeta(peakToday).badgeClass}`}
            >
              Peak {peakToday}/10
            </Badge>
          )}
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value || toLocalDateString())}
            className="h-9 w-40 text-xs tabular-nums"
            aria-label="Select date"
          />
        </div>
      </div>

      {banner && (
        <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
          {banner}
        </div>
      )}
      {error && (
        <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-4 py-2.5 text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Quick Log Food / Skincare Bar */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base">Log Food or Product</CardTitle>
          <CardDescription className="text-xs">
            Scan a barcode, snap the ingredient label or meal, or add it manually.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid grid-cols-3 gap-2">
            <Button onClick={() => setBarcodeOpen(true)} className="h-12 font-semibold text-xs sm:text-sm px-2">
              <ScanBarcode className="h-4 w-4 shrink-0" />
              <span className="truncate">Barcode</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => setPhotoScanOpen(true)}
              className="h-12 text-xs sm:text-sm px-2"
            >
              <Camera className="h-4 w-4 shrink-0 text-primary" />
              <span className="truncate">Snap Label</span>
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setEntryDraft(makeBlankDraft("FOOD", selectedDate));
                setLogModalOpen(true);
              }}
              className="h-12 text-xs sm:text-sm px-2"
            >
              <Plus className="h-4 w-4 shrink-0" />
              <span className="truncate">Manual</span>
            </Button>
          </div>

          {quickProducts.length > 0 && (
            <div className="space-y-1.5 pt-1">
              <div className="text-[11px] font-medium text-muted-foreground">
                Quick re-log recent &amp; favorites:
              </div>
              <div className="flex flex-wrap gap-1.5">
                {quickProducts.map((prod) => (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => {
                      setEntryDraft({
                        productId: prod.id,
                        barcode: prod.barcode,
                        itemName: prod.name,
                        brand: prod.brand || "",
                        category: prod.category,
                        timeSlot: inferDefaultTimeSlot(),
                        localDate: selectedDate,
                        occurredTime: currentTimeHHMM(),
                        ingredientsRaw: prod.ingredientsRaw || prod.ingredients.join(", "),
                        allergens: prod.allergens || [],
                        photoUrl: prod.imageUrl,
                        notes: "",
                        source: prod.source,
                        watchlistHits: prod.watchlistHits || [],
                      });
                      setLogModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/50 hover:bg-accent hover:border-primary/40 px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors cursor-pointer"
                  >
                    <Plus className="h-3 w-3 text-primary shrink-0" />
                    <span className="truncate max-w-[160px]">{prod.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Hand Flare Check-In (1–10) */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between gap-2">
            <div className="space-y-0.5">
              <CardTitle className="text-base flex items-center gap-2">
                <Hand className="h-4 w-4 text-primary" />
                How Are Your Hands Looking?
              </CardTitle>
              <CardDescription className="text-xs">
                1 = completely clear, 10 = worst flare-up.
              </CardDescription>
            </div>
            <Badge variant="outline" className={`font-mono text-xs tabular-nums ${sevMeta.badgeClass}`}>
              {severity}/10 · {sevMeta.label}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveCheckIn} className="space-y-4">
            {/* 1–10 Touch Grid */}
            <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
              {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((num) => {
                const active = severity === num;
                const meta = getSeverityMeta(num);
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setSeverity(num)}
                    className={`h-12 rounded-md border font-bold text-sm tabular-nums transition-all cursor-pointer ${
                      active
                        ? meta.buttonActiveClass
                        : "bg-background border-border text-foreground hover:bg-muted"
                    }`}
                  >
                    {num}
                  </button>
                );
              })}
            </div>

            {/* Time of Day */}
            <div className="space-y-1.5">
              <Label className="text-xs">Time of Day</Label>
              <div className="flex flex-wrap gap-1.5">
                {CHECKIN_TIME_SLOTS.map((slot) => (
                  <button
                    key={slot.id}
                    type="button"
                    onClick={() => setCheckInSlot(slot.id)}
                    className={`px-3 py-1.5 rounded-md border text-xs font-medium transition-colors cursor-pointer ${
                      checkInSlot === slot.id
                        ? "bg-primary text-primary-foreground border-primary font-semibold"
                        : "bg-background border-border text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {slot.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Symptoms */}
            <div className="space-y-1.5">
              <Label className="text-xs">Symptoms (optional)</Label>
              <div className="flex flex-wrap gap-1.5">
                {HAND_SYMPTOM_OPTIONS.map((sym) => {
                  const active = symptoms.includes(sym);
                  return (
                    <button
                      key={sym}
                      type="button"
                      onClick={() => toggleChip(symptoms, sym, setSymptoms)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-primary/15 border-primary text-primary font-semibold"
                          : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {sym}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Areas */}
            <div className="space-y-1.5">
              <Label className="text-xs">Affected Areas (optional)</Label>
              <div className="flex flex-wrap gap-1.5">
                {HAND_AREA_OPTIONS.map((area) => {
                  const active = areas.includes(area);
                  return (
                    <button
                      key={area}
                      type="button"
                      onClick={() => toggleChip(areas, area, setAreas)}
                      className={`px-2.5 py-1 rounded-full border text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "bg-primary/15 border-primary text-primary font-semibold"
                          : "bg-muted/40 border-border text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {area}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Photo + Notes */}
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                ref={handPhotoInputRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadHandPhoto(f);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={uploadingHandPhoto}
                onClick={() => handPhotoInputRef.current?.click()}
                className="shrink-0 h-9"
              >
                {uploadingHandPhoto ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4 text-primary" />
                )}
                {handPhotoUrl ? "Replace Hand Photo" : "Add Hand Photo"}
              </Button>
              <Input
                value={handNotes}
                onChange={(e) => setHandNotes(e.target.value)}
                placeholder="Any notes (stress, weather, gloves, new soap)..."
                className="h-9 text-xs"
              />
            </div>

            {handPhotoUrl && (
              <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/35 p-2">
                <img
                  src={handPhotoUrl}
                  alt="Hand check-in photo"
                  className="h-14 w-14 rounded-md object-cover border border-border"
                />
                <span className="text-xs text-muted-foreground flex-1">Hand photo ready to save.</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setHandPhotoUrl(null)}
                >
                  Remove
                </Button>
              </div>
            )}

            <Button type="submit" disabled={savingCheckIn} className="w-full sm:w-auto font-semibold">
              {savingCheckIn ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Check className="h-4 w-4" />
              )}
              Save Hand Check-In ({severity}/10)
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Today's Timeline */}
      <div className="space-y-3">
        <h2 className="text-base font-bold tracking-tight">
          {selectedDate === toLocalDateString() ? "Today's Timeline" : `${formatShortDate(selectedDate)} Log`}
        </h2>

        {loading ? (
          <div className="py-8 text-center text-xs text-muted-foreground">Loading entries...</div>
        ) : timeline.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title="Nothing logged yet for this day"
            description="Rate how your hands feel above or scan a food or skincare product to start tracking patterns."
          />
        ) : (
          <div className="space-y-2.5">
            {timeline.map((entry) => {
              if (entry.kind === "checkin") {
                const c = entry.data;
                const meta = getSeverityMeta(c.severity);
                return (
                  <Card key={`c-${c.id}`} className="py-3">
                    <CardContent className="px-4 flex items-start gap-3">
                      <div
                        className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border font-bold text-sm tabular-nums ${meta.badgeClass}`}
                      >
                        {c.severity}
                      </div>
                      <div className="flex-1 min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-sm font-semibold text-foreground">
                            Hand Check-In · {meta.label}
                          </span>
                          <Badge variant="outline" className="text-[10px]">
                            {getTimeSlotLabel(c.timeSlot)}
                          </Badge>
                          <span className="text-[11px] text-muted-foreground tabular-nums">
                            {formatTimeOnly(c.occurredAt)}
                          </span>
                        </div>
                        {(c.symptoms.length > 0 || c.areas.length > 0) && (
                          <div className="flex flex-wrap gap-1">
                            {c.symptoms.map((s) => (
                              <Badge key={s} variant="secondary" className="text-[10px]">
                                {s}
                              </Badge>
                            ))}
                            {c.areas.map((a) => (
                              <Badge key={a} variant="outline" className="text-[10px]">
                                {a}
                              </Badge>
                            ))}
                          </div>
                        )}
                        {c.notes && (
                          <p className="text-xs text-muted-foreground">{c.notes}</p>
                        )}
                      </div>
                      {c.photoUrl && (
                        <img
                          src={c.photoUrl}
                          alt="Hand check-in"
                          className="h-12 w-12 rounded-md object-cover border border-border shrink-0"
                        />
                      )}
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Delete check-in"
                        onClick={() => handleDeleteCheckIn(c.id)}
                        className="text-muted-foreground hover:text-destructive shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </CardContent>
                  </Card>
                );
              }

              const l = entry.data;
              const CatIcon = l.category === "FOOD" ? Utensils : Droplets;
              const hasHits = (l.watchlistHits || []).length > 0;
              return (
                <Card
                  key={`l-${l.id}`}
                  className={`py-3 ${hasHits ? "border-rose-500/40" : ""}`}
                >
                  <CardContent className="px-4 flex items-start gap-3">
                    {l.photoUrl ? (
                      <img
                        src={l.photoUrl}
                        alt={l.itemName}
                        className="h-11 w-11 rounded-lg object-cover border border-border shrink-0"
                      />
                    ) : (
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary border border-primary/20">
                        <CatIcon className="h-4 w-4" />
                      </div>
                    )}
                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-sm font-semibold text-foreground break-words">
                          {l.itemName}
                        </span>
                        {l.brand && (
                          <span className="text-xs text-muted-foreground">{l.brand}</span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
                        <Badge variant="outline" className="text-[10px]">
                          {getTimeSlotLabel(l.timeSlot)}
                        </Badge>
                        <Badge variant="secondary" className="text-[10px]">
                          {ITEM_CATEGORY_LABELS[l.category] || l.category}
                        </Badge>
                        <span className="tabular-nums">{formatTimeOnly(l.occurredAt)}</span>
                        {l.ingredients.length > 0 && (
                          <span className="tabular-nums">· {l.ingredients.length} ingredients</span>
                        )}
                      </div>
                      {hasHits && (
                        <div className="flex flex-wrap items-center gap-1 pt-0.5">
                          <AlertTriangle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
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
                      {l.notes && <p className="text-xs text-muted-foreground">{l.notes}</p>}
                    </div>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Delete log"
                      onClick={() => handleDeleteLog(l.id)}
                      className="text-muted-foreground hover:text-destructive shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </CardContent>
                </Card>
              );
            })}
          </div>
        )}
      </div>

      {/* Modals */}
      <BarcodeScannerModal
        open={barcodeOpen}
        onOpenChange={setBarcodeOpen}
        onSwitchToPhoto={() => setPhotoScanOpen(true)}
        onProductFound={(match) => {
          setEntryDraft({
            productId: match.productId || null,
            barcode: match.barcode,
            itemName: match.name,
            brand: match.brand || "",
            category: match.category,
            timeSlot: inferDefaultTimeSlot(),
            localDate: selectedDate,
            occurredTime: currentTimeHHMM(),
            ingredientsRaw: match.ingredientsRaw || match.ingredients.join(", "),
            allergens: match.allergens,
            photoUrl: null,
            notes: "",
            source: match.source,
            watchlistHits: match.watchlistHits,
          });
          setLogModalOpen(true);
        }}
      />

      <PhotoItemScannerModal
        open={photoScanOpen}
        onOpenChange={setPhotoScanOpen}
        onItemScanned={(match) => {
          setEntryDraft({
            itemName: match.itemName,
            brand: match.brand || "",
            category: match.category,
            timeSlot: inferDefaultTimeSlot(),
            localDate: selectedDate,
            occurredTime: currentTimeHHMM(),
            ingredientsRaw: match.ingredientsRaw || match.ingredients.join(", "),
            allergens: match.allergens,
            photoUrl: match.photoUrl,
            notes: "",
            source: `ai-${match.provider}`,
            watchlistHits: match.watchlistHits,
          });
          setLogModalOpen(true);
        }}
        onFallbackManual={(photoUrl, cat) => {
          const d = makeBlankDraft(cat, selectedDate);
          d.photoUrl = photoUrl;
          setEntryDraft(d);
          setLogModalOpen(true);
        }}
      />

      <LogEntryModal
        open={logModalOpen}
        onOpenChange={setLogModalOpen}
        draft={entryDraft}
        onSaved={async (msg) => {
          setBanner(msg);
          await loadDay(selectedDate);
        }}
      />
    </div>
  );
}
