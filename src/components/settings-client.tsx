"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Camera,
  Check,
  CheckCircle2,
  Cloud,
  Copy,
  Cpu,
  ImagePlus,
  KeyRound,
  Loader2,
  Lock,
  MessageSquareWarning,
  RefreshCw,
  RotateCcw,
  Trash2,
  Upload,
  User,
  XCircle,
} from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/session-context";
import { buildAntigravityIssuePrompt, ISSUE_CATEGORY_LABELS } from "@/lib/issues";
import type { IssueReportDTO } from "@/lib/types";
import { getAppVersionInfo } from "@/lib/version";

const PUBLIC_ICON_URL = "https://dailytracker.domshomelab.com/api/icon";

interface AiStatus {
  preferLocalOllama: boolean;
  ollamaUrl: string | null;
  ollamaModel: string | null;
  geminiModel: string;
  geminiModels: Array<{ id: string; label: string }>;
  geminiConfigured: boolean;
  geminiSource: "database" | "env" | "none";
  geminiKeyHint: string | null;
  ollama: {
    online: boolean;
    endpoint: string | null;
    models: string[];
    visionModel: string | null;
    checkedUrls: string[];
  };
  geminiTest?: { ok: boolean; error?: string };
}

export function SettingsClient() {
  const { profileName: initialName, flareThreshold: initialThreshold, refreshSession, lockSession } =
    useSession();
  const versionInfo = getAppVersionInfo();

  // Profile & Security
  const [profileName, setProfileName] = useState(initialName);
  const [flareThreshold, setFlareThreshold] = useState(String(initialThreshold));
  const [currentPw, setCurrentPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [profSaving, setProfSaving] = useState(false);
  const [profMsg, setProfMsg] = useState<string | null>(null);
  const [profErr, setProfErr] = useState<string | null>(null);

  // AI Vision
  const [aiStatus, setAiStatus] = useState<AiStatus | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiTesting, setAiTesting] = useState(false);
  const [aiSaving, setAiSaving] = useState(false);
  const [preferLocalOllama, setPreferLocalOllama] = useState(true);
  const [ollamaUrl, setOllamaUrl] = useState("");
  const [ollamaModel, setOllamaModel] = useState("auto");
  const [geminiModel, setGeminiModel] = useState("gemini-3.5-flash-lite");
  const [geminiKey, setGeminiKey] = useState("");
  const [clearGeminiKey, setClearGeminiKey] = useState(false);
  const [aiMsg, setAiMsg] = useState<string | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);

  // Container Icon
  const iconInputRef = useRef<HTMLInputElement | null>(null);
  const [iconSrc, setIconSrc] = useState("/api/icon");
  const [iconUrlInput, setIconUrlInput] = useState("");
  const [iconBusy, setIconBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [iconMsg, setIconMsg] = useState<string | null>(null);
  const [iconErr, setIconErr] = useState<string | null>(null);

  // Website Issues Log
  const [issues, setIssues] = useState<IssueReportDTO[]>([]);
  const [openIssueCount, setOpenIssueCount] = useState(0);
  const [issuesFilter, setIssuesFilter] = useState<"OPEN" | "RESOLVED" | "ALL">("OPEN");
  const [issuesLoading, setIssuesLoading] = useState(false);
  const [issuesErr, setIssuesErr] = useState<string | null>(null);
  const [copiedIssueId, setCopiedIssueId] = useState<string | null>(null);
  const [busyIssueId, setBusyIssueId] = useState<string | null>(null);

  useEffect(() => {
    setProfileName(initialName);
    setFlareThreshold(String(initialThreshold));
  }, [initialName, initialThreshold]);

  const loadAi = useCallback(async (withTest = false) => {
    if (withTest) setAiTesting(true);
    else setAiLoading(true);
    setAiErr(null);
    if (withTest) setAiMsg(null);
    try {
      const res = await fetch(withTest ? "/api/ai/settings?test=1" : "/api/ai/settings", {
        cache: "no-store",
      });
      const json = await res.json();
      if (!res.ok) {
        setAiErr(json?.error || "Could not load AI settings.");
        return;
      }
      setAiStatus(json);
      setPreferLocalOllama(json.preferLocalOllama);
      setOllamaUrl(json.ollamaUrl || "");
      setOllamaModel(json.ollamaModel || "auto");
      setGeminiModel(json.geminiModel || "gemini-3.5-flash-lite");
      if (withTest) {
        const oMsg = json.ollama?.visionModel
          ? `Ollama Vision ready (${json.ollama.visionModel})`
          : json.ollama?.online
            ? "Ollama online (no vision model)"
            : "Ollama offline";
        const gMsg = json.geminiTest?.ok
          ? "Gemini verified"
          : json.geminiConfigured
            ? `Gemini error: ${json.geminiTest?.error || "failed"}`
            : "Gemini key not set";
        setAiMsg(`${oMsg} · ${gMsg}`);
      }
    } finally {
      setAiLoading(false);
      setAiTesting(false);
    }
  }, []);

  useEffect(() => {
    loadAi(false);
  }, [loadAi]);

  const loadIssues = useCallback(async () => {
    setIssuesLoading(true);
    setIssuesErr(null);
    try {
      const res = await fetch("/api/issues?status=ALL", { cache: "no-store" });
      const json = await res.json();
      if (!res.ok) {
        setIssuesErr(json?.error || "Could not load website issues.");
        return;
      }
      setIssues(Array.isArray(json.issues) ? json.issues : []);
      setOpenIssueCount(typeof json.openCount === "number" ? json.openCount : 0);
    } catch {
      setIssuesErr("Network error while loading website issues.");
    } finally {
      setIssuesLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIssues();
    const onIssueCreated = () => {
      loadIssues();
    };
    window.addEventListener("dailytracker:issue-created", onIssueCreated);
    return () => window.removeEventListener("dailytracker:issue-created", onIssueCreated);
  }, [loadIssues]);

  const toggleIssueStatus = async (issue: IssueReportDTO) => {
    const nextStatus = issue.status === "RESOLVED" ? "OPEN" : "RESOLVED";
    setBusyIssueId(issue.id);
    setIssuesErr(null);
    try {
      const res = await fetch(`/api/issues/${issue.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        setIssuesErr(j?.error || "Could not update issue status.");
        return;
      }
      await loadIssues();
    } finally {
      setBusyIssueId(null);
    }
  };

  const deleteIssue = async (id: string) => {
    setBusyIssueId(id);
    setIssuesErr(null);
    try {
      const res = await fetch(`/api/issues/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const j = await res.json().catch(() => null);
        setIssuesErr(j?.error || "Could not delete issue.");
        return;
      }
      await loadIssues();
    } finally {
      setBusyIssueId(null);
    }
  };

  const visibleIssues = issues.filter((it) =>
    issuesFilter === "ALL" ? true : it.status === issuesFilter
  );

  const saveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfSaving(true);
    setProfErr(null);
    setProfMsg(null);
    try {
      const payload: Record<string, unknown> = {
        profileName: profileName.trim(),
        flareThreshold: Number(flareThreshold),
      };
      if (newPw.trim()) {
        payload.currentPasscode = currentPw;
        payload.newPasscode = newPw;
        payload.confirmPasscode = confirmPw;
      }
      const res = await fetch("/api/auth", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        setProfErr(json?.error || "Could not save settings.");
        return;
      }
      setCurrentPw("");
      setNewPw("");
      setConfirmPw("");
      setProfMsg(json.passcodeUpdated ? "Settings & PIN updated." : "Settings saved.");
      await refreshSession();
    } finally {
      setProfSaving(false);
    }
  };

  const saveAi = async (e: React.FormEvent) => {
    e.preventDefault();
    setAiSaving(true);
    setAiErr(null);
    setAiMsg(null);
    try {
      const res = await fetch("/api/ai/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          preferLocalOllama,
          ollamaUrl: ollamaUrl.trim(),
          ollamaModel: ollamaModel === "auto" ? "" : ollamaModel,
          geminiModel,
          ...(clearGeminiKey
            ? { clearGeminiKey: true }
            : geminiKey.trim()
              ? { geminiApiKey: geminiKey.trim() }
              : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setAiErr(json?.error || "Could not save AI settings.");
        return;
      }
      setAiStatus(json);
      setGeminiKey("");
      setClearGeminiKey(false);
      setAiMsg("AI Vision settings saved.");
    } finally {
      setAiSaving(false);
    }
  };

  const uploadIcon = async (file: File) => {
    setIconBusy(true);
    setIconErr(null);
    setIconMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await fetch("/api/admin/icon", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) {
        setIconErr(json?.error || "Could not upload icon.");
        return;
      }
      setIconSrc(json.iconUrl);
      setIconMsg("Container & site icon updated.");
    } finally {
      setIconBusy(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">Settings</h1>
          <p className="text-sm text-muted-foreground">
            Customize profile settings, AI label scanning, PIN lock, and the Unraid container icon.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {openIssueCount > 0 && (
            <a
              href="#website-issues"
              className="inline-flex items-center gap-1.5 rounded-full border border-primary/40 bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary tabular-nums hover:bg-primary/15 transition-colors"
            >
              <MessageSquareWarning className="h-3.5 w-3.5 shrink-0" />
              {openIssueCount} open {openIssueCount === 1 ? "issue" : "issues"}
            </a>
          )}
          <Badge variant="outline" className="font-mono text-xs tabular-nums">
            {versionInfo.label}
            {versionInfo.shortSha && versionInfo.shortSha !== "local"
              ? ` · ${versionInfo.shortSha}`
              : ""}
          </Badge>
        </div>
      </div>

      {/* 1. Profile & Flare Threshold & PIN */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <User className="h-5 w-5 text-primary" />
            Profile &amp; Security
          </CardTitle>
          <CardDescription>
            Set her display name, what score counts as a flare-up in Insights, and optionally update the PIN.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={saveProfile} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="prof-name" className="text-xs">Tracker Name</Label>
                <Input
                  id="prof-name"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  maxLength={60}
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="flare-threshold" className="text-xs">
                  Flare Threshold (scores &ge; count as a flare)
                </Label>
                <Input
                  id="flare-threshold"
                  type="number"
                  min={2}
                  max={10}
                  value={flareThreshold}
                  onChange={(e) => setFlareThreshold(e.target.value)}
                  className="tabular-nums"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-border space-y-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold">
                <KeyRound className="h-3.5 w-3.5 text-primary" />
                Change PIN / Passcode (optional)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Input
                  type="password"
                  placeholder="Current PIN"
                  value={currentPw}
                  onChange={(e) => setCurrentPw(e.target.value)}
                />
                <Input
                  type="password"
                  placeholder="New PIN (4+ chars)"
                  value={newPw}
                  onChange={(e) => setNewPw(e.target.value)}
                />
                <Input
                  type="password"
                  placeholder="Confirm new PIN"
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                />
              </div>
            </div>

            {profMsg && (
              <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                {profMsg}
              </div>
            )}
            {profErr && (
              <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                {profErr}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <Button type="button" variant="outline" onClick={lockSession}>
                <Lock className="h-3.5 w-3.5" />
                Lock Tracker
              </Button>
              <Button type="submit" disabled={profSaving} className="font-semibold">
                {profSaving && <Loader2 className="h-4 w-4 animate-spin" />}
                Save Settings
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* 2. Website Issues Log */}
      <Card id="website-issues">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-lg">
                <MessageSquareWarning className="h-5 w-5 text-primary" />
                Website Issues Log
              </CardTitle>
              <CardDescription>
                Bugs, camera quirks, and ideas logged from the floating Issue button.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Refresh website issues"
              onClick={loadIssues}
              disabled={issuesLoading}
            >
              <RefreshCw className={`h-3.5 w-3.5 ${issuesLoading ? "animate-spin" : ""}`} />
            </Button>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { value: "OPEN", label: `Open (${openIssueCount})` },
                { value: "RESOLVED", label: "Resolved" },
                { value: "ALL", label: "All" },
              ] as const
            ).map((pill) => {
              const active = issuesFilter === pill.value;
              return (
                <button
                  key={pill.value}
                  type="button"
                  onClick={() => setIssuesFilter(pill.value)}
                  className={`h-8 px-3 rounded-full border text-xs font-medium tabular-nums transition-colors cursor-pointer ${
                    active
                      ? "bg-primary text-primary-foreground border-primary font-semibold"
                      : "bg-background border-border text-muted-foreground hover:text-foreground"
                  }`}
                >
                  {pill.label}
                </button>
              );
            })}
          </div>

          {issuesErr && (
            <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {issuesErr}
            </div>
          )}

          {issuesLoading && issues.length === 0 ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Loading issues...
            </div>
          ) : visibleIssues.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border bg-muted/20 px-4 py-6 text-center text-xs text-muted-foreground">
              {issuesFilter === "OPEN"
                ? "No open website issues logged right now."
                : "No issues match this filter."}
            </div>
          ) : (
            <div className="space-y-3">
              {visibleIssues.map((issue) => {
                const isBusy = busyIssueId === issue.id;
                const isCopied = copiedIssueId === issue.id;
                return (
                  <div
                    key={issue.id}
                    className="rounded-lg border border-border bg-muted/20 p-3.5 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Badge variant="outline" className="text-[10px]">
                        {ISSUE_CATEGORY_LABELS[issue.category] || issue.category}
                      </Badge>
                      <Badge
                        variant={issue.status === "RESOLVED" ? "success" : "secondary"}
                        className="text-[10px]"
                      >
                        {issue.status === "RESOLVED" ? "Resolved" : "Open"}
                      </Badge>
                      <span className="font-mono text-[10px] text-muted-foreground">
                        {issue.pagePath}
                      </span>
                      <span className="text-[10px] text-muted-foreground tabular-nums ml-auto">
                        {new Date(issue.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <div className="text-sm font-semibold text-foreground">{issue.summary}</div>

                    {issue.description && (
                      <p className="text-xs text-muted-foreground whitespace-pre-wrap">
                        {issue.description}
                      </p>
                    )}

                    {issue.screenshotUrl && (
                      <div>
                        <a
                          href={issue.screenshotUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-block rounded-md overflow-hidden border border-border hover:border-primary/60 transition-colors"
                        >
                          <img
                            src={issue.screenshotUrl}
                            alt={`Screenshot for ${issue.summary}`}
                            className="h-20 w-auto max-w-[200px] object-cover bg-background"
                          />
                        </a>
                      </div>
                    )}

                    {(issue.viewport || issue.appVersion) && (
                      <div className="text-[10px] font-mono text-muted-foreground tabular-nums">
                        {[issue.appVersion, issue.viewport ? `viewport ${issue.viewport}` : null]
                          .filter(Boolean)
                          .join(" · ")}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-8 text-xs"
                        onClick={async () => {
                          await navigator.clipboard
                            ?.writeText(buildAntigravityIssuePrompt(issue))
                            .catch(() => {});
                          setCopiedIssueId(issue.id);
                          setTimeout(() => setCopiedIssueId(null), 1600);
                        }}
                      >
                        {isCopied ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {isCopied ? "Copied" : "Copy AI Prompt"}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs"
                        disabled={isBusy}
                        onClick={() => toggleIssueStatus(issue)}
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        {issue.status === "RESOLVED" ? "Reopen" : "Mark Resolved"}
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-8 text-xs text-destructive ml-auto"
                        disabled={isBusy}
                        onClick={() => deleteIssue(issue.id)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 3. AI Vision Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <Cpu className="h-5 w-5 text-primary" />
            AI Label &amp; Meal Scanner
          </CardTitle>
          <CardDescription>
            Connect your Gaming Desktop Ollama Vision model first, with automatic fallback to Google Gemini Vision.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {aiLoading && !aiStatus ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin text-primary" />
              Checking AI providers...
            </div>
          ) : (
            <form onSubmit={saveAi} className="space-y-4">
              <div className="rounded-lg border border-border bg-muted/35 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Camera className="h-4 w-4 text-primary shrink-0" />
                  <span className="font-medium">Label Vision:</span>
                  <span className="text-muted-foreground">
                    {aiStatus?.ollama?.visionModel
                      ? `Local (${aiStatus.ollama.visionModel})`
                      : aiStatus?.geminiConfigured
                        ? `Gemini Vision (${geminiModel})`
                        : "Add Gemini key or pull qwen2.5vl:7b on Ollama"}
                  </span>
                </div>
                <Badge variant={aiStatus?.ollama?.visionModel || aiStatus?.geminiConfigured ? "success" : "outline"} className="text-[10px]">
                  {aiStatus?.ollama?.visionModel || aiStatus?.geminiConfigured ? "Ready" : "Setup Needed"}
                </Badge>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-3">
                  <div className="text-xs">
                    <div className="font-semibold">Prefer Gaming Desktop Ollama First</div>
                    <div className="text-[11px] text-muted-foreground">
                      Falls back to Gemini Vision automatically if offline or missing a vision model.
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={preferLocalOllama}
                    onClick={() => setPreferLocalOllama((v) => !v)}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors cursor-pointer shrink-0 ${
                      preferLocalOllama ? "bg-primary" : "bg-muted-foreground/30"
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                        preferLocalOllama ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Custom Ollama URL (optional)</Label>
                    <Input
                      value={ollamaUrl}
                      onChange={(e) => setOllamaUrl(e.target.value)}
                      placeholder="Auto (192.168.10.246:11434)"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Preferred Vision Model</Label>
                    <Input
                      value={ollamaModel === "auto" ? "" : ollamaModel}
                      onChange={(e) => setOllamaModel(e.target.value || "auto")}
                      placeholder="Auto (e.g. qwen2.5vl:7b)"
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-border bg-muted/30 p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Cloud className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold">Google Gemini Fallback</span>
                    <Badge variant={aiStatus?.geminiConfigured && !clearGeminiKey ? "secondary" : "outline"} className="text-[10px]">
                      {clearGeminiKey
                        ? "Clearing on save"
                        : aiStatus?.geminiConfigured
                          ? "Configured"
                          : "Not set"}
                    </Badge>
                  </div>
                  {aiStatus?.geminiConfigured && aiStatus.geminiSource === "database" && !clearGeminiKey && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setClearGeminiKey(true)}
                      className="text-destructive"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Clear
                    </Button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label className="text-[11px]">Gemini API Key (encrypted)</Label>
                    <Input
                      type="password"
                      autoComplete="new-password"
                      value={geminiKey}
                      onChange={(e) => {
                        setGeminiKey(e.target.value);
                        if (clearGeminiKey) setClearGeminiKey(false);
                      }}
                      placeholder={
                        aiStatus?.geminiKeyHint && !clearGeminiKey
                          ? `Saved: ${aiStatus.geminiKeyHint}`
                          : "AIza..."
                      }
                      className="h-9 font-mono text-xs"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px]">Gemini Model</Label>
                    <select
                      value={geminiModel}
                      onChange={(e) => setGeminiModel(e.target.value)}
                      className="flex h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs"
                    >
                      {(aiStatus?.geminiModels || [
                        { id: "gemini-3.5-flash-lite", label: "Gemini 3.5 Flash-Lite (Fast, High Quota)" },
                        { id: "gemini-3.1-flash-lite", label: "Gemini 3.1 Flash-Lite (Fallback Lite)" },
                        { id: "gemini-3.8-flash", label: "Gemini 3.8 Flash (Higher Accuracy)" },
                      ]).map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              {aiStatus?.geminiTest && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <div className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5">
                    {aiStatus.ollama.online ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">
                      Ollama: {aiStatus.ollama.online ? aiStatus.ollama.visionModel || "Online (text only)" : "Offline"}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5">
                    {aiStatus.geminiTest.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                    )}
                    <span className="truncate">
                      Gemini: {aiStatus.geminiTest.ok ? "Verified" : aiStatus.geminiTest.error || "Not set"}
                    </span>
                  </div>
                </div>
              )}

              {aiMsg && (
                <div className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-800 dark:text-emerald-300">
                  {aiMsg}
                </div>
              )}
              {aiErr && (
                <div className="rounded-lg border border-destructive/35 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                  {aiErr}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <Button type="button" variant="outline" onClick={() => loadAi(true)} disabled={aiTesting || aiSaving}>
                  {aiTesting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                  Test Connection
                </Button>
                <Button type="submit" disabled={aiSaving} className="font-semibold">
                  {aiSaving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Save AI Settings
                </Button>
              </div>
            </form>
          )}
        </CardContent>
      </Card>

      {/* 4. Container & Site Icon */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-lg">
            <ImagePlus className="h-5 w-5 text-primary" />
            Container &amp; Site Icon
          </CardTitle>
          <CardDescription>
            Change the Unraid Docker tab &amp; browser icon anytime without rebuilding.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center gap-4 rounded-lg border border-border bg-muted/35 p-3">
            <img
              src={iconSrc}
              alt="Daily Tracker Icon"
              className="h-14 w-14 rounded-xl border border-border object-cover shrink-0 bg-card"
            />
            <div className="flex-1 min-w-0">
              <div className="text-xs font-semibold">Live App Icon</div>
              <div className="text-[11px] text-muted-foreground font-mono truncate">{PUBLIC_ICON_URL}</div>
            </div>
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={iconBusy}
              onClick={async () => {
                setIconBusy(true);
                try {
                  const res = await fetch("/api/admin/icon", { method: "DELETE" });
                  if (res.ok) {
                    const j = await res.json();
                    setIconSrc(j.iconUrl);
                    setIconMsg("Icon reset to default.");
                  }
                } finally {
                  setIconBusy(false);
                }
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </Button>
          </div>

          <div className="flex gap-2">
            <Input readOnly value={PUBLIC_ICON_URL} className="font-mono text-xs bg-muted/40" />
            <Button
              type="button"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard?.writeText(PUBLIC_ICON_URL).catch(() => {});
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy"}
            </Button>
          </div>

          <div className="flex flex-wrap gap-2">
            <input
              ref={iconInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) uploadIcon(f);
                e.target.value = "";
              }}
            />
            <Button type="button" variant="outline" disabled={iconBusy} onClick={() => iconInputRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" />
              Upload Icon
            </Button>
            <Input
              type="url"
              placeholder="Or import from https://..."
              value={iconUrlInput}
              onChange={(e) => setIconUrlInput(e.target.value)}
              className="flex-1 min-w-[200px] h-9 font-mono text-xs"
            />
            <Button
              type="button"
              variant="secondary"
              disabled={iconBusy || !iconUrlInput.trim()}
              onClick={async () => {
                setIconBusy(true);
                setIconErr(null);
                try {
                  const res = await fetch("/api/admin/icon", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ url: iconUrlInput.trim() }),
                  });
                  const json = await res.json();
                  if (!res.ok) {
                    setIconErr(json?.error || "Could not fetch icon.");
                    return;
                  }
                  setIconSrc(json.iconUrl);
                  setIconUrlInput("");
                  setIconMsg("Icon updated from URL.");
                } finally {
                  setIconBusy(false);
                }
              }}
            >
              Save URL
            </Button>
          </div>

          {iconMsg && <p className="text-xs text-emerald-700 dark:text-emerald-300">{iconMsg}</p>}
          {iconErr && <p className="text-xs text-destructive">{iconErr}</p>}
        </CardContent>
      </Card>
    </div>
  );
}
