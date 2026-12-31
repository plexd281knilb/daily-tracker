import Link from "next/link";
import { Leaf } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="flex flex-col items-center justify-center py-16 text-center space-y-4">
      <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary/15 text-primary border border-primary/25">
        <Leaf className="h-6 w-6" />
      </div>
      <div className="space-y-1">
        <h1 className="text-xl font-bold tracking-tight">Page not found</h1>
        <p className="text-sm text-muted-foreground max-w-sm">
          That tracker page doesn&apos;t exist. Head back to Today to log your check-in or products.
        </p>
      </div>
      <Button asChild>
        <Link href="/">Go to Today</Link>
      </Button>
    </div>
  );
}
