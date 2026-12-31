"use client";

import { useRef, useState } from "react";
import {
  Bug,
  Camera,
  CheckCircle2,
  ImagePlus,
  Layout,
  Lightbulb,
  Loader2,
  MessageSquareWarning,
  Trash2,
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
import { Textarea } from "@/components/ui/textarea";
import { compressCameraPhoto } from "@/lib/camera-utils";
import { ISSUE_CATEGORIES, sanitizePagePath } from "@/lib/issues";
import type { IssueCategory } from "@/lib/types";
import { getAppVersionInfo } from "@/lib/version";

const CATEGORY_ICONS: Record<IssueCategory, typeof Bug> = {
  BUG: Bug,
  CAMERA: Camera,
  UI: Layout,
  IDEA: Lightbulb,
};

export function IssueReporterButton() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [currentPath, setCurrentPath] = useState("/");
  const [category, setCategory] = useState<IssueCategory>("BUG");
  const [summary, setSummary] = useState("");
  const [description, setDescription] = useState("");
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const resetForm = () => {
    setCategory("BUG");
    setSummary("");
    setDescription("");
    setScreenshotUrl(null);
    setError(null);
    setSubmitted(false);
  };

  const handleOpen = () => {
    const path =
      typeof window !== "undefined"
        ? sanitizePagePath(window.location.pathname + window.location.search)
        : "/";
    setCurrentPath(path);
    resetForm();
    setOpen(true);
  };

  const handleScreenshotUpload = async (rawFile: File) => {
    setUploading(true);
    setError(null);
    try {
      const compressed = await compressCameraPhoto(rawFile, 1600, 0.86);
      const fd = new FormData();
      fd.append("file", compressed);
      fd.append("kind", "issue");
      const res = await fetch("/api/uploads", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not upload screenshot.");
        return;
      }
      setScreenshotUrl(json.url);
    } catch {
      setError("Network error while uploading screenshot.");
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (summary.trim().length < 2) {
      setError("Please add a quick summary of what went wrong.");
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const versionInfo = getAppVersionInfo();
      const pagePath =
        typeof window !== "undefined"
          ? sanitizePagePath(window.location.pathname + window.location.search)
          : currentPath;
      const viewport =
        typeof window !== "undefined" ? `${window.innerWidth}x${window.innerHeight}` : null;
      const screenSize =
        typeof window !== "undefined" && window.screen
          ? `${window.screen.width}x${window.screen.height}`
          : null;
      const userAgent = typeof navigator !== "undefined" ? navigator.userAgent : null;

      const res = await fetch("/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          pagePath,
          summary: summary.trim(),
          description: description.trim() || null,
          screenshotUrl,
          appVersion: versionInfo.label,
          viewport,
          screenSize,
          userAgent,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not save your issue report.");
        return;
      }

      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("dailytracker:issue-created"));
      }
      setSubmitted(true);
    } catch {
      setError("Network error while sending issue report.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Report a website issue"
        className="print:hidden fixed z-40 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 md:bottom-6 md:right-6 h-12 rounded-full border border-border bg-card/95 backdrop-blur-md shadow-lg hover:border-primary/60 text-foreground px-3.5 inline-flex items-center gap-2 text-xs font-semibold cursor-pointer transition-colors"
      >
        <MessageSquareWarning className="h-4 w-4 text-primary shrink-0" />
        <span>Issue</span>
      </button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md max-h-[92dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <MessageSquareWarning className="h-5 w-5 text-primary shrink-0" />
              Report a Website Issue
            </DialogTitle>
            <DialogDescription className="text-xs">
              Spotted a bug or glitch? Log it here so Dad can fix it.
            </DialogDescription>
          </DialogHeader>

          {submitted ? (
            <div className="space-y-4 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))]">
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-4 flex items-start gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <div className="text-sm font-semibold text-foreground">Logged!</div>
                  <p className="text-xs text-muted-foreground">
                    Dad can view it in Settings &rarr; Website Issues.
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2">
                <Button type="button" variant="outline" className="h-11" onClick={resetForm}>
                  Log Another
                </Button>
                <Button
                  type="button"
                  className="h-11 font-semibold"
                  onClick={() => setOpen(false)}
                >
                  Done
                </Button>
              </div>
            </div>
          ) : (
            <form
              onSubmit={handleSubmit}
              className="space-y-3.5 pb-[max(0.5rem,env(safe-area-inset-bottom))]"
            >
              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <span>Page:</span>
                <span className="rounded-md border border-border bg-muted/50 px-2 py-0.5 font-mono text-foreground truncate max-w-[260px]">
                  {currentPath}
                </span>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs">What kind of issue?</Label>
                <div className="grid grid-cols-2 gap-2">
                  {ISSUE_CATEGORIES.map(({ value, label }) => {
                    const Icon = CATEGORY_ICONS[value];
                    const active = category === value;
                    return (
                      <button
                        key={value}
                        type="button"
                        onClick={() => setCategory(value)}
                        className={`h-11 px-3 rounded-md border text-xs font-medium inline-flex items-center gap-2 transition-colors cursor-pointer ${
                          active
                            ? "bg-primary text-primary-foreground border-primary font-semibold"
                            : "bg-background border-border text-foreground hover:border-primary/50"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-summary" className="text-xs">
                  What went wrong? *
                </Label>
                <Input
                  id="issue-summary"
                  required
                  minLength={2}
                  maxLength={160}
                  value={summary}
                  onChange={(e) => setSummary(e.target.value)}
                  placeholder="e.g. Barcode scanner won't focus"
                  className="h-11 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="issue-details" className="text-xs">
                  Details (optional)
                </Label>
                <Textarea
                  id="issue-details"
                  maxLength={2000}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What were you tapping or trying to scan?"
                  className="text-sm"
                />
              </div>

              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleScreenshotUpload(file);
                    e.target.value = "";
                  }}
                />
                {screenshotUrl ? (
                  <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/35 p-2">
                    <img
                      src={screenshotUrl}
                      alt="Issue screenshot preview"
                      className="h-12 w-12 rounded-md border border-border object-cover shrink-0 bg-background"
                    />
                    <span className="flex-1 text-xs text-muted-foreground truncate">
                      Screenshot attached
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label="Remove screenshot"
                      onClick={() => setScreenshotUrl(null)}
                      className="text-destructive"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full h-11 text-xs"
                  >
                    {uploading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-primary" />
                    ) : (
                      <ImagePlus className="h-4 w-4 text-primary" />
                    )}
                    {uploading ? "Uploading screenshot..." : "Attach Screenshot (optional)"}
                  </Button>
                )}
              </div>

              {error && (
                <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  className="h-11"
                  onClick={() => setOpen(false)}
                  disabled={submitting}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  className="h-11 font-semibold"
                  disabled={submitting || uploading || summary.trim().length < 2}
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  Send Issue
                </Button>
              </div>
            </form>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
