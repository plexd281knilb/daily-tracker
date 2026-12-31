"use client";

import { useState } from "react";
import { KeyRound, Leaf, Loader2, Lock } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useSession } from "@/components/session-context";

export function PinLockGate() {
  const { needsSetup, refreshSession } = useSession();
  const [profileName, setProfileName] = useState("");
  const [passcode, setPasscode] = useState("");
  const [confirmPasscode, setConfirmPasscode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          needsSetup
            ? {
                mode: "setup",
                profileName: profileName.trim() || "Daily Tracker",
                passcode,
                confirmPasscode,
              }
            : { mode: "login", passcode }
        ),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json?.error || "Could not unlock.");
        if (res.status === 409) await refreshSession();
        return;
      }
      setPasscode("");
      setConfirmPasscode("");
      await refreshSession();
    } catch {
      setError("Network error while unlocking.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-4 bg-background">
      <Card className="w-full max-w-sm shadow-sm">
        <CardHeader className="space-y-3 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/25">
            {needsSetup ? <Leaf className="h-6 w-6" /> : <Lock className="h-5 w-5" />}
          </div>
          <div className="space-y-1">
            <CardTitle className="text-xl">
              {needsSetup ? "Set Up Daily Tracker" : "Daily Tracker"}
            </CardTitle>
            <CardDescription className="text-xs">
              {needsSetup
                ? "Create a simple PIN or passcode to keep her daily logs and hand photos private."
                : "Enter the PIN or passcode to view and log today's items."}
            </CardDescription>
          </div>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-3.5">
            {needsSetup && (
              <div className="space-y-1.5">
                <Label htmlFor="setup-name">Name (optional)</Label>
                <Input
                  id="setup-name"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder="e.g. Emma's Tracker"
                  maxLength={60}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="pin-input">
                {needsSetup ? "Create PIN or Passcode (4+ chars)" : "PIN or Passcode"}
              </Label>
              <Input
                id="pin-input"
                type="password"
                inputMode="text"
                value={passcode}
                onChange={(e) => setPasscode(e.target.value)}
                placeholder={needsSetup ? "Choose a PIN or passcode" : "Enter PIN or passcode"}
                minLength={needsSetup ? 4 : 1}
                required
                autoFocus
              />
            </div>

            {needsSetup && (
              <div className="space-y-1.5">
                <Label htmlFor="pin-confirm">Confirm PIN or Passcode</Label>
                <Input
                  id="pin-confirm"
                  type="password"
                  value={confirmPasscode}
                  onChange={(e) => setConfirmPasscode(e.target.value)}
                  placeholder="Re-enter PIN or passcode"
                  minLength={4}
                  required
                />
              </div>
            )}

            {error && (
              <p className="text-xs text-destructive bg-destructive/10 border border-destructive/25 rounded-md px-3 py-2">
                {error}
              </p>
            )}

            <Button type="submit" disabled={busy} className="w-full font-semibold">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" />
              )}
              {needsSetup ? "Create PIN & Start Tracking" : "Unlock Tracker"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
