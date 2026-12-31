"use client";

import type { ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { DesktopSidebar, MobileBottomNav, MobileHeader } from "@/components/sidebar";
import { IssueReporterButton } from "@/components/issue-reporter-button";
import { PinLockGate } from "@/components/pin-lock-gate";
import { useSession } from "@/components/session-context";

export function AppShell({ children }: { children: ReactNode }) {
  const { loading, authenticated } = useSession();

  if (loading) {
    return (
      <div className="min-h-dvh flex items-center justify-center bg-background">
        <Loader2 className="h-6 w-6 animate-spin text-primary" />
      </div>
    );
  }

  if (!authenticated) {
    return <PinLockGate />;
  }

  return (
    <div className="flex min-h-dvh flex-col md:flex-row bg-background">
      <DesktopSidebar />
      <div className="flex flex-1 flex-col min-w-0">
        <MobileHeader />
        <main className="flex-1 min-w-0 w-full max-w-5xl mx-auto px-4 sm:px-6 py-5 sm:py-7 pb-24 md:pb-8">
          {children}
        </main>
        <MobileBottomNav />
        <IssueReporterButton />
      </div>
    </div>
  );
}
