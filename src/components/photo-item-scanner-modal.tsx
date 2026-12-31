"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Camera, Loader2, Settings, Sparkles, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { compressCameraPhoto } from "@/lib/camera-utils";
import type { WatchHit } from "@/lib/types";
import type { ItemCategory } from "@/lib/utils";

export interface ScannedPhotoMatch {
  itemName: string;
  brand: string | null;
  category: ItemCategory;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  photoUrl: string | null;
  watchlistHits: WatchHit[];
  provider: string;
  model: string;
}

interface PhotoItemScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultCategory?: ItemCategory;
  onItemScanned: (match: ScannedPhotoMatch) => void;
  onFallbackManual: (photoUrl: string | null, category: ItemCategory) => void;
}

export function PhotoItemScannerModal({
  open,
  onOpenChange,
  defaultCategory = "FOOD",
  onItemScanned,
  onFallbackManual,
}: PhotoItemScannerModalProps) {
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const uploadRef = useRef<HTMLInputElement | null>(null);

  const [category, setCategory] = useState<ItemCategory>(defaultCategory);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [savedPhotoUrl, setSavedPhotoUrl] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsAi, setNeedsAi] = useState(false);

  const reset = useCallback(() => {
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
    setSavedPhotoUrl(null);
    setError(null);
    setNeedsAi(false);
    setScanning(false);
  }, []);

  useEffect(() => {
    if (!open) {
      reset();
    } else {
      setCategory(defaultCategory);
    }
  }, [open, defaultCategory, reset]);

  const handleFile = async (rawFile: File) => {
    setScanning(true);
    setError(null);
    setNeedsAi(false);
    setSavedPhotoUrl(null);
    setPreviewUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(rawFile);
    });

    try {
      const optimized = await compressCameraPhoto(rawFile, 2048, 0.88);
      const formData = new FormData();
      formData.append("file", optimized);
      formData.append("category", category);

      const res = await fetch("/api/ai/scan-item", {
        method: "POST",
        body: formData,
      });
      const json = await res.json();
      if (json.photoUrl) setSavedPhotoUrl(json.photoUrl);

      if (!res.ok) {
        setError(json?.error || "Could not read ingredients from this photo.");
        if (res.status === 503) setNeedsAi(true);
        return;
      }

      onItemScanned({
        itemName: json.item.itemName,
        brand: json.item.brand || null,
        category: (json.item.category as ItemCategory) || category,
        ingredientsRaw: json.item.ingredientsRaw || null,
        ingredients: Array.isArray(json.item.ingredients) ? json.item.ingredients : [],
        allergens: Array.isArray(json.item.allergens) ? json.item.allergens : [],
        photoUrl: json.photoUrl || null,
        watchlistHits: Array.isArray(json.watchlistHits) ? json.watchlistHits : [],
        provider: json.provider || "gemini",
        model: json.model || "vision",
      });
      onOpenChange(false);
    } catch {
      setError("Network error while analyzing photo.");
    } finally {
      setScanning(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Camera className="h-5 w-5 text-primary" />
            Snap Label or Meal
          </DialogTitle>
          <DialogDescription className="text-xs">
            Take a picture of a product&apos;s ingredient label or a meal/snack. AI reads the ingredients and flags any watched triggers automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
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
                onClick={() => setCategory(opt.id)}
                className={`rounded-md py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                  category === opt.id
                    ? "bg-card text-foreground shadow-xs font-semibold"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />
          <input
            ref={uploadRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
              e.target.value = "";
            }}
          />

          {previewUrl && scanning ? (
            <div className="rounded-lg border border-border bg-muted/35 p-4 flex flex-col items-center gap-3">
              <img
                src={previewUrl}
                alt="Analyzing item"
                className="h-44 w-auto rounded-md object-contain border border-border"
              />
              <div className="flex items-center gap-2 text-xs font-semibold text-foreground">
                <Loader2 className="h-4 w-4 animate-spin text-primary" />
                Reading label &amp; ingredients...
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Button
                type="button"
                onClick={() => cameraRef.current?.click()}
                className="h-12 font-semibold"
              >
                <Camera className="h-4 w-4" />
                Take Photo
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => uploadRef.current?.click()}
                className="h-12"
              >
                <Upload className="h-4 w-4" />
                Upload Photo
              </Button>
            </div>
          )}

          {!scanning && (
            <p className="text-[11px] text-muted-foreground text-center flex items-center justify-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-primary shrink-0" />
              <span>Tip: Focus closely on the back Ingredients list for the most accurate match.</span>
            </p>
          )}

          {error && (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs text-destructive space-y-2">
              <p>{error}</p>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="text-foreground"
                  onClick={() => {
                    onOpenChange(false);
                    onFallbackManual(savedPhotoUrl, category);
                  }}
                >
                  Save Photo &amp; Enter Manually
                </Button>
                {needsAi && (
                  <Button type="button" size="sm" variant="outline" asChild className="text-foreground">
                    <Link href="/settings" onClick={() => onOpenChange(false)}>
                      <Settings className="h-3.5 w-3.5" />
                      AI Settings
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
