"use client";

import { useEffect, useState } from "react";
import { AlertTriangle, Loader2 } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { LogEntryDraft } from "@/lib/types";
import {
  EXPOSURE_TIME_SLOTS,
  type ItemCategory,
} from "@/lib/utils";

interface LogEntryModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft: LogEntryDraft | null;
  onSaved: (message: string) => void;
}

export function LogEntryModal({ open, onOpenChange, draft, onSaved }: LogEntryModalProps) {
  const [form, setForm] = useState<LogEntryDraft | null>(draft);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open && draft) {
      setForm({ ...draft });
      setError(null);
    }
  }, [open, draft]);

  if (!form) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.itemName.trim().length < 2) {
      setError("Please enter an item or meal name.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const occurredAt = new Date(`${form.localDate}T${form.occurredTime || "12:00"}:00`);
      const payload = {
        itemName: form.itemName.trim(),
        brand: form.brand.trim() || null,
        category: form.category,
        timeSlot: form.timeSlot,
        localDate: form.localDate,
        occurredAt: Number.isNaN(occurredAt.getTime())
          ? new Date().toISOString()
          : occurredAt.toISOString(),
        productId: form.productId || null,
        barcode: form.barcode || null,
        ingredientsRaw: form.ingredientsRaw.trim() || null,
        allergens: form.allergens,
        photoUrl: form.photoUrl,
        notes: form.notes.trim() || null,
        source: form.source || "manual",
      };

      const isEdit = Boolean(form.id);
      const res = await fetch(isEdit ? `/api/logs/${form.id}` : "/api/logs", {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not save log entry.");
        return;
      }

      const hits = Array.isArray(json.log?.watchlistHits) ? json.log.watchlistHits : [];
      const warn =
        hits.length > 0
          ? ` — heads up: matches watched trigger${hits.length === 1 ? "" : "s"} (${hits
              .map((h: { label: string }) => h.label)
              .join(", ")})`
          : "";
      onSaved(`${isEdit ? "Updated" : "Logged"} "${form.itemName.trim()}"${warn}`);
      onOpenChange(false);
    } catch {
      setError("Network error while saving entry.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{form.id ? "Edit Logged Item" : "Log Food or Product"}</DialogTitle>
          <DialogDescription className="text-xs">
            Save what she ate or used along with the meal/time of day so flare-ups can be linked back accurately.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {form.watchlistHits && form.watchlistHits.length > 0 && (
            <div className="rounded-lg border border-rose-500/40 bg-rose-500/10 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-xs font-bold text-rose-700 dark:text-rose-300">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                Watched Trigger Detected
              </div>
              <div className="flex flex-wrap gap-1.5">
                {form.watchlistHits.map((hit) => (
                  <Badge
                    key={hit.id}
                    variant="outline"
                    className="bg-rose-500/15 border-rose-500/40 text-rose-700 dark:text-rose-300 text-[10px]"
                  >
                    {hit.label}
                  </Badge>
                ))}
              </div>
            </div>
          )}

          {form.photoUrl && (
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/35 p-2">
              <img
                src={form.photoUrl}
                alt={form.itemName || "Captured item"}
                className="h-14 w-14 rounded-md object-cover border border-border shrink-0"
              />
              <div className="text-xs text-muted-foreground min-w-0">
                Photo attached to this entry.
              </div>
            </div>
          )}

          <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-muted p-1">
            {(
              [
                { id: "FOOD", label: "Food / Drink" },
                { id: "SKINCARE", label: "Skin Care" },
                { id: "HOUSEHOLD", label: "Household" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setForm((f) => (f ? { ...f, category: opt.id as ItemCategory } : f))}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  form.category === opt.id
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label htmlFor="entry-name" className="text-xs">
                Product or Meal Name
              </Label>
              <Input
                id="entry-name"
                value={form.itemName}
                onChange={(e) => setForm((f) => (f ? { ...f, itemName: e.target.value } : f))}
                placeholder="e.g. CeraVe Hand Cream, Pasta"
                required
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-brand" className="text-xs">
                Brand (optional)
              </Label>
              <Input
                id="entry-brand"
                value={form.brand}
                onChange={(e) => setForm((f) => (f ? { ...f, brand: e.target.value } : f))}
                placeholder="e.g. CeraVe, Dove"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div className="space-y-1">
              <Label htmlFor="entry-slot" className="text-xs">
                Meal / Time
              </Label>
              <select
                id="entry-slot"
                value={form.timeSlot}
                onChange={(e) => setForm((f) => (f ? { ...f, timeSlot: e.target.value } : f))}
                className="flex h-9 w-full rounded-md border border-input bg-background px-2 text-xs"
              >
                {EXPOSURE_TIME_SLOTS.map((slot) => (
                  <option key={slot.id} value={slot.id}>
                    {slot.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-date" className="text-xs">
                Date
              </Label>
              <Input
                id="entry-date"
                type="date"
                value={form.localDate}
                onChange={(e) => setForm((f) => (f ? { ...f, localDate: e.target.value } : f))}
                className="h-9 text-xs tabular-nums"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-time" className="text-xs">
                Time
              </Label>
              <Input
                id="entry-time"
                type="time"
                value={form.occurredTime}
                onChange={(e) => setForm((f) => (f ? { ...f, occurredTime: e.target.value } : f))}
                className="h-9 text-xs tabular-nums"
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label htmlFor="entry-ingredients" className="text-xs">
              Ingredients (comma-separated)
            </Label>
            <Textarea
              id="entry-ingredients"
              value={form.ingredientsRaw}
              onChange={(e) => setForm((f) => (f ? { ...f, ingredientsRaw: e.target.value } : f))}
              placeholder="Paste or edit ingredients from label..."
              rows={3}
              className="text-xs"
            />
          </div>

          {form.allergens.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {form.allergens.slice(0, 12).map((a) => (
                <Badge key={a} variant="outline" className="text-[10px]">
                  {a}
                </Badge>
              ))}
            </div>
          )}

          <div className="space-y-1">
            <Label htmlFor="entry-notes" className="text-xs">
              Notes (optional)
            </Label>
            <Input
              id="entry-notes"
              value={form.notes}
              onChange={(e) => setForm((f) => (f ? { ...f, notes: e.target.value } : f))}
              placeholder="e.g. Applied right after washing dishes, ate a small bowl"
              className="text-xs"
            />
          </div>

          {error && (
            <p className="text-xs text-destructive bg-destructive/10 border border-destructive/25 rounded-md px-3 py-2">
              {error}
            </p>
          )}

          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving} className="font-semibold">
              {saving && <Loader2 className="h-4 w-4 animate-spin" />}
              {form.id ? "Save Changes" : "Save Log"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
