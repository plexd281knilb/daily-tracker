"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Flashlight,
  Focus,
  Loader2,
  ScanBarcode,
  Search,
  SwitchCamera,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  formatFriendlyCameraLabel,
  isValidGtinCheckDigit,
  pickPreferredRearCamera,
  type VideoDeviceInfo,
} from "@/lib/camera-utils";
import type { WatchHit } from "@/lib/types";
import type { ItemCategory } from "@/lib/utils";

const PREFERRED_CAM_KEY = "dailytracker_rear_camera_id";

export interface BarcodeLookupMatch {
  productId?: string;
  barcode: string;
  name: string;
  brand: string | null;
  category: ItemCategory;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  source: string;
  watchlistHits: WatchHit[];
}

interface BarcodeScannerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onProductFound: (match: BarcodeLookupMatch) => void;
  onSwitchToPhoto: () => void;
}

export function BarcodeScannerModal({
  open,
  onOpenChange,
  onProductFound,
  onSwitchToPhoto,
}: BarcodeScannerModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackRef = useRef<MediaStreamTrack | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPickedRef = useRef(false);
  const busyLookupRef = useRef(false);
  const pendingRef = useRef<{ code: string; count: number; firstAt: number }>({
    code: "",
    count: 0,
    firstAt: 0,
  });
  const lastScanRef = useRef<{ code: string; at: number }>({ code: "", at: 0 });
  const lookupRef = useRef<(code: string) => Promise<void>>(async () => {});

  const [manualCode, setManualCode] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lockingUpc, setLockingUpc] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastScanned, setLastScanned] = useState<string | null>(null);

  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number } | null>(null);
  const [zoomLevel, setZoomLevel] = useState(1);
  const [focusModes, setFocusModes] = useState<string[]>([]);
  const [focusPulse, setFocusPulse] = useState(false);
  const [engineLabel, setEngineLabel] = useState<string | null>(null);
  const [videoDevices, setVideoDevices] = useState<VideoDeviceInfo[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | null>(null);
  const [activeTrack, setActiveTrack] = useState<MediaStreamTrack | null>(null);

  const stopCamera = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current?.srcObject) {
      (videoRef.current.srcObject as MediaStream).getTracks().forEach((t) => t.stop());
      videoRef.current.srcObject = null;
    }
    trackRef.current = null;
    setActiveTrack(null);
    setCameraActive(false);
    setTorchOn(false);
    setTorchSupported(false);
    setZoomRange(null);
    setFocusModes([]);
    setEngineLabel(null);
    setLockingUpc(false);
  }, []);

  const handleSetZoom = async (target: number) => {
    if (!zoomRange || !activeTrack || typeof activeTrack.applyConstraints !== "function") return;
    const clamped = Math.max(zoomRange.min, Math.min(zoomRange.max, Math.round(target * 10) / 10));
    try {
      await activeTrack.applyConstraints({
        advanced: [{ zoom: clamped } as MediaTrackConstraintSet],
      });
      setZoomLevel(clamped);
    } catch {
      // ignore unsupported zoom adjustment
    }
  };

  const handleToggleTorch = async () => {
    if (!torchSupported || !activeTrack || typeof activeTrack.applyConstraints !== "function") return;
    const next = !torchOn;
    try {
      await activeTrack.applyConstraints({
        advanced: [{ torch: next } as MediaTrackConstraintSet],
      });
      setTorchOn(next);
    } catch {
      // ignore unsupported torch toggle
    }
  };

  const handleRefocus = async () => {
    setFocusPulse(true);
    setTimeout(() => setFocusPulse(false), 600);
    if (!activeTrack || typeof activeTrack.applyConstraints !== "function") return;
    try {
      if (focusModes.includes("single-shot")) {
        await activeTrack.applyConstraints({
          advanced: [{ focusMode: "single-shot" } as MediaTrackConstraintSet],
        });
        if (focusModes.includes("continuous")) {
          const t = activeTrack;
          setTimeout(() => {
            t.applyConstraints({
              advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
            }).catch(() => {});
          }, 400);
        }
      } else if (focusModes.includes("continuous")) {
        await activeTrack.applyConstraints({
          advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet],
        });
      }
    } catch {
      // ignore
    }
  };

  const handleSwitchLens = useCallback(() => {
    if (videoDevices.length < 2) return;
    const currentId = selectedDeviceId || activeDeviceId;
    const idx = videoDevices.findIndex((d) => d.deviceId === currentId);
    const next = videoDevices[(idx + 1) % videoDevices.length];
    if (next) {
      setSelectedDeviceId(next.deviceId);
      try {
        localStorage.setItem(PREFERRED_CAM_KEY, next.deviceId);
      } catch {
        // ignore storage errors
      }
    }
  }, [videoDevices, selectedDeviceId, activeDeviceId]);

  const lookupCode = useCallback(
    async (rawCode: string) => {
      const code = rawCode.replace(/\D+/g, "");
      if (code.length < 6 || busyLookupRef.current) return;
      busyLookupRef.current = true;
      setLookingUp(true);
      setError(null);
      setLastScanned(code);
      try {
        const res = await fetch("/api/products/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ barcode: code }),
        });
        const json = await res.json();
        if (!res.ok) {
          setError(json?.error || "Could not look up that barcode.");
          return;
        }
        if (!json.found) {
          setError(
            json.message ||
              `Barcode ${code} wasn't found. Try snapping the label photo instead!`
          );
          return;
        }
        stopCamera();
        onProductFound({
          productId: json.product.productId,
          barcode: json.product.barcode,
          name: json.product.name,
          brand: json.product.brand || null,
          category: (json.product.category as ItemCategory) || "FOOD",
          ingredientsRaw: json.product.ingredientsRaw || null,
          ingredients: Array.isArray(json.product.ingredients) ? json.product.ingredients : [],
          allergens: Array.isArray(json.product.allergens) ? json.product.allergens : [],
          source: json.source || "openfoodfacts",
          watchlistHits: Array.isArray(json.watchlistHits) ? json.watchlistHits : [],
        });
        onOpenChange(false);
      } catch {
        setError("Network error while looking up barcode.");
      } finally {
        setLookingUp(false);
        busyLookupRef.current = false;
      }
    },
    [onOpenChange, onProductFound, stopCamera]
  );

  useEffect(() => {
    lookupRef.current = lookupCode;
  }, [lookupCode]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      autoPickedRef.current = false;
      setError(null);
      setCameraError(null);
      setManualCode("");
      setLastScanned(null);
      setActiveDeviceId(null);
      setSelectedDeviceId(null);
      setVideoDevices([]);
      return;
    }
    try {
      const saved = localStorage.getItem(PREFERRED_CAM_KEY);
      if (saved) setSelectedDeviceId(saved);
    } catch {
      // ignore
    }
  }, [open, stopCamera]);

  useEffect(() => {
    if (!open) return;

    let cancelled = false;
    setCameraError(null);

    const buildZxingReader = async () => {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"),
        import("@zxing/library"),
      ]);
      const hints = new Map();
      hints.set(DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E,
        BarcodeFormat.EAN_13,
        BarcodeFormat.EAN_8,
        BarcodeFormat.CODE_128,
      ]);
      hints.set(DecodeHintType.TRY_HARDER, true);
      return new BrowserMultiFormatReader(hints);
    };

    const createNativeDetector = () => {
      if (typeof window === "undefined" || !("BarcodeDetector" in window)) return null;
      try {
        const Ctor = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (
                src: HTMLVideoElement | HTMLCanvasElement
              ) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        if (!Ctor) return null;
        return new Ctor({
          formats: ["upc_a", "upc_e", "ean_13", "ean_8", "code_128"],
        });
      } catch {
        return null;
      }
    };

    const handleDetected = (rawCode: string) => {
      const cleaned = rawCode.replace(/\D+/g, "");
      if (cleaned.length < 8) return;
      if ([8, 12, 13, 14].includes(cleaned.length) && !isValidGtinCheckDigit(cleaned)) {
        return;
      }
      const now = Date.now();
      const pending = pendingRef.current;
      if (pending.code === cleaned && now - pending.firstAt <= 1500) {
        pending.count += 1;
      } else {
        pendingRef.current = { code: cleaned, count: 1, firstAt: now };
        setLockingUpc(true);
        setTimeout(() => {
          if (pendingRef.current.code === cleaned && Date.now() - pendingRef.current.firstAt > 1500) {
            setLockingUpc(false);
          }
        }, 1600);
        return;
      }
      if (pending.count < 2) return;
      setLockingUpc(false);
      pendingRef.current = { code: "", count: 0, firstAt: 0 };

      if (cleaned === lastScanRef.current.code && now - lastScanRef.current.at < 3000) return;
      lastScanRef.current = { code: cleaned, at: now };

      if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        try {
          navigator.vibrate(50);
        } catch {
          // ignore
        }
      }
      lookupRef.current(cleaned);
    };

    const start = async () => {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Camera not available — enter the barcode digits below.");
        return;
      }

      const hdConstraints: MediaTrackConstraints = selectedDeviceId
        ? {
            deviceId: { exact: selectedDeviceId },
            width: { ideal: 1920, min: 1280 },
            height: { ideal: 1080, min: 720 },
          }
        : {
            facingMode: { exact: "environment" },
            width: { ideal: 1920, min: 1280 },
            height: { ideal: 1080, min: 720 },
          };

      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: hdConstraints });
      } catch {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            audio: false,
            video: selectedDeviceId
              ? { deviceId: { exact: selectedDeviceId } }
              : { facingMode: { ideal: "environment" } },
          });
        } catch {
          if (!cancelled) {
            setCameraError("Allow camera permission or enter the barcode number below.");
          }
          return;
        }
      }

      if (cancelled) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;
      const track = stream.getVideoTracks()[0] || null;
      trackRef.current = track;
      setActiveTrack(track);
      const activeId = track?.getSettings?.().deviceId || null;
      if (activeId) setActiveDeviceId(activeId);

      // Enumerate lenses and auto-switch to primary 1x rear lens on Samsung Galaxy multi-lens devices
      if (navigator.mediaDevices.enumerateDevices) {
        try {
          const all = await navigator.mediaDevices.enumerateDevices();
          if (cancelled) return;
          const cams = all
            .filter((d) => d.kind === "videoinput")
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
          cams.sort((a, b) => {
            const aBack = /back|rear|environment/i.test(a.label) ? 0 : 1;
            const bBack = /back|rear|environment/i.test(b.label) ? 0 : 1;
            return aBack - bBack;
          });
          setVideoDevices(cams);

          if (!selectedDeviceId && !autoPickedRef.current && cams.length > 1) {
            const preferredId = pickPreferredRearCamera(cams);
            if (preferredId && preferredId !== activeId) {
              autoPickedRef.current = true;
              stream.getTracks().forEach((t) => t.stop());
              setSelectedDeviceId(preferredId);
              return;
            }
          }
        } catch {
          // ignore
        }
      }

      const video = videoRef.current;
      if (!video) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }
      video.srcObject = stream;
      video.setAttribute("playsinline", "true");
      await new Promise<void>((resolve) => {
        if (video.readyState >= 1) return resolve();
        video.addEventListener("loadedmetadata", () => resolve(), { once: true });
        setTimeout(resolve, 1500);
      });
      await video.play().catch(() => {});
      if (cancelled) return;

      setCameraActive(true);

      // Tune Samsung S26 Dual-Pixel continuous autofocus, torch & gentle 1.8x zoom
      if (track && typeof track.getCapabilities === "function") {
        try {
          const caps = track.getCapabilities() as Record<string, unknown>;
          const modes = Array.isArray(caps.focusMode) ? (caps.focusMode as string[]) : [];
          setFocusModes(modes);
          if (modes.includes("continuous")) {
            await track
              .applyConstraints({ advanced: [{ focusMode: "continuous" } as MediaTrackConstraintSet] })
              .catch(() => {});
          }
          setTorchSupported(Boolean(caps.torch));

          const z = caps.zoom as { min?: number; max?: number; step?: number } | undefined;
          if (z && typeof z.min === "number" && typeof z.max === "number" && z.max > z.min) {
            setZoomRange({ min: z.min, max: z.max, step: typeof z.step === "number" ? z.step : 0.1 });
            if (z.min <= 1.5 && z.max >= 2) {
              const target = Math.min(z.max, Math.max(z.min, 1.8));
              const ok = await track
                .applyConstraints({ advanced: [{ zoom: target } as MediaTrackConstraintSet] })
                .then(() => true)
                .catch(() => false);
              setZoomLevel(ok ? target : z.min);
            } else {
              setZoomLevel(z.min);
            }
          }
        } catch {
          // ignore
        }
      }

      const nativeDetector = createNativeDetector();
      const zxingReader = await buildZxingReader();
      if (cancelled) return;
      setEngineLabel(nativeDetector ? "S26 Main · Native" : "S26 Main · ZXing");

      const cropCanvas = document.createElement("canvas");
      const cropCtx = cropCanvas.getContext("2d", { willReadFrequently: true });

      const scanTick = async () => {
        if (cancelled) return;
        if (busyLookupRef.current || video.readyState < 2 || video.videoWidth === 0) {
          timerRef.current = setTimeout(scanTick, 220);
          return;
        }

        let foundText: string | null = null;

        // 1. Hardware-accelerated Android Chrome BarcodeDetector
        if (nativeDetector) {
          try {
            const hits = await nativeDetector.detect(video);
            if (hits?.[0]?.rawValue) {
              foundText = hits[0].rawValue;
            }
          } catch {
            // fall through to ZXing
          }
        }

        // 2. Cropped center-band ZXing TRY_HARDER fallback
        if (!foundText && cropCtx) {
          try {
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            const cw = Math.round(vw * 0.78);
            const ch = Math.round(vh * 0.42);
            const sx = Math.round((vw - cw) / 2);
            const sy = Math.round((vh - ch) / 2);
            cropCanvas.width = cw;
            cropCanvas.height = ch;
            cropCtx.drawImage(video, sx, sy, cw, ch, 0, 0, cw, ch);
            const decoded = zxingReader.decodeFromCanvas(cropCanvas);
            if (decoded?.getText()) {
              foundText = decoded.getText();
            }
          } catch {
            // no barcode in current frame
          }
        }

        if (foundText) {
          handleDetected(foundText);
        }

        timerRef.current = setTimeout(scanTick, 180);
      };

      timerRef.current = setTimeout(scanTick, 250);
    };

    start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [open, selectedDeviceId, stopCamera]);

  const activeIdx = Math.max(
    0,
    videoDevices.findIndex((d) => d.deviceId === (selectedDeviceId || activeDeviceId))
  );
  const activeCamLabel = videoDevices[activeIdx]
    ? formatFriendlyCameraLabel(videoDevices[activeIdx].label, activeIdx)
    : "Main Back";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md max-h-[92dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ScanBarcode className="h-5 w-5 text-primary" />
            Scan Barcode
          </DialogTitle>
          <DialogDescription className="text-xs">
            Hold the barcode 8&ndash;10&Prime; away. Tap the preview to refocus if needed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5">
          {/* Live HD Viewfinder */}
          <div
            onClick={handleRefocus}
            className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-border bg-black cursor-pointer"
          >
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="h-full w-full object-cover"
            />
            <div
              className={`pointer-events-none absolute inset-x-7 top-1/2 -translate-y-1/2 h-24 rounded-md border-2 transition-colors ${
                lockingUpc
                  ? "border-emerald-400"
                  : focusPulse
                    ? "border-amber-300"
                    : "border-primary/85"
              }`}
            />
            {cameraActive && engineLabel && (
              <div className="pointer-events-none absolute top-2 left-2 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-mono text-white">
                {engineLabel}
              </div>
            )}
            {lockingUpc && (
              <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-emerald-600/90 px-2.5 py-0.5 text-[10px] font-semibold text-white">
                Locking barcode...
              </div>
            )}
            {lookingUp && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/70 text-white text-xs font-medium">
                <Loader2 className="h-6 w-6 animate-spin text-primary" />
                Looking up {lastScanned}...
              </div>
            )}
            {cameraError && (
              <div className="absolute inset-0 flex items-center justify-center bg-muted/95 p-4 text-center text-xs text-muted-foreground">
                {cameraError}
              </div>
            )}
          </div>

          {/* Samsung S26 Hardware Camera Controls */}
          {cameraActive && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {zoomRange &&
                  [1, 1.8, 2.5]
                    .filter((z) => z >= zoomRange.min - 0.05 && z <= zoomRange.max + 0.05)
                    .map((z) => (
                      <button
                        key={z}
                        type="button"
                        onClick={() => handleSetZoom(z)}
                        className={`h-8 px-2.5 rounded-md border text-[11px] font-mono tabular-nums cursor-pointer ${
                          Math.abs(zoomLevel - z) < 0.25
                            ? "bg-primary text-primary-foreground border-primary font-semibold"
                            : "bg-background border-border text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {z}x
                      </button>
                    ))}
                <Button type="button" variant="outline" size="sm" className="h-8 px-2.5 text-xs" onClick={handleRefocus}>
                  <Focus className="h-3.5 w-3.5" />
                  Focus
                </Button>
                {torchSupported && (
                  <Button
                    type="button"
                    variant={torchOn ? "default" : "outline"}
                    size="sm"
                    className="h-8 px-2.5 text-xs"
                    onClick={handleToggleTorch}
                  >
                    <Flashlight className="h-3.5 w-3.5" />
                    Light
                  </Button>
                )}
              </div>

              {videoDevices.length >= 2 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 px-2.5 text-xs"
                  onClick={handleSwitchLens}
                >
                  <SwitchCamera className="h-3.5 w-3.5" />
                  {activeCamLabel}
                </Button>
              )}
            </div>
          )}

          {/* Native Samsung Camera Shortcut */}
          <Button
            type="button"
            variant="secondary"
            className="w-full h-11 text-xs font-semibold"
            onClick={() => {
              onOpenChange(false);
              onSwitchToPhoto();
            }}
          >
            <Camera className="h-4 w-4 text-primary" />
            Snap Label / Barcode With Phone Camera
          </Button>

          {/* Manual UPC Entry */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              lookupCode(manualCode);
            }}
            className="space-y-1.5"
          >
            <Label htmlFor="manual-barcode-input" className="text-xs">
              Or enter barcode number manually
            </Label>
            <div className="flex gap-2">
              <Input
                id="manual-barcode-input"
                inputMode="numeric"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
                placeholder="e.g. 3606000537743"
                className="font-mono text-xs h-10"
              />
              <Button type="submit" className="h-10" disabled={lookingUp || manualCode.trim().length < 6}>
                <Search className="h-4 w-4" />
                Find
              </Button>
            </div>
          </form>

          {error && (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2.5 text-xs text-destructive space-y-2">
              <p>{error}</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="text-foreground"
                onClick={() => {
                  onOpenChange(false);
                  onSwitchToPhoto();
                }}
              >
                <Camera className="h-3.5 w-3.5" />
                Snap Label Photo Instead
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
