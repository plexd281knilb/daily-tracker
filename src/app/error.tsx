"use client";

import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-destructive/15 text-destructive border border-destructive/25">
        <AlertCircle className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h2 className="text-xl font-bold tracking-tight">Something went wrong</h2>
        <p className="text-sm text-muted-foreground max-w-sm">
          The page hit an unexpected hiccup. Try refreshing or tap retry below.
        </p>
      </div>
      <Button onClick={reset}>Try Again</Button>
    </div>
  );
}
