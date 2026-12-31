"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Activity,
  CalendarDays,
  ClipboardList,
  FileText,
  Leaf,
  Lock,
  Menu,
  Package,
  Settings,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSession } from "@/components/session-context";
import { getAppVersionInfo } from "@/lib/version";

const NAV_ITEMS = [
  { href: "/", label: "Today", icon: CalendarDays },
  { href: "/history", label: "History", icon: ClipboardList },
  { href: "/insights", label: "Insights", icon: Activity },
  { href: "/products", label: "Products", icon: Package },
  { href: "/report", label: "Doctor Report", icon: FileText },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

const MOBILE_TABS = [
  { href: "/", label: "Today", icon: CalendarDays },
  { href: "/history", label: "History", icon: ClipboardList },
  { href: "/insights", label: "Insights", icon: Activity },
  { href: "/products", label: "Products", icon: Package },
  { href: "/settings", label: "Settings", icon: Settings },
] as const;

function BrandMark() {
  return (
    <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/15 text-primary border border-primary/25 shrink-0">
      <Leaf className="h-4 w-4" />
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { profileName, lockSession } = useSession();
  const versionInfo = getAppVersionInfo();

  return (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      <div className="flex items-center gap-2.5 px-4 py-4 border-b border-sidebar-border">
        <BrandMark />
        <div className="min-w-0">
          <div className="text-sm font-bold tracking-tight truncate">Daily Tracker</div>
          <div className="text-[11px] text-muted-foreground truncate">{profileName}</div>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
          const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              onClick={onNavigate}
              className={cn(
                "flex items-center gap-2.5 w-full rounded-md px-3 py-2 text-sm font-medium transition-colors border-l-2",
                active
                  ? "bg-primary/12 text-foreground border-primary rounded-l-none font-semibold"
                  : "text-muted-foreground hover:text-foreground hover:bg-sidebar-accent border-transparent"
              )}
            >
              <Icon className={cn("h-4 w-4 shrink-0", active ? "text-primary" : "")} />
              <span className="truncate">{label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="p-3 border-t border-sidebar-border space-y-2">
        <Button
          variant="outline"
          size="sm"
          className="w-full justify-start"
          onClick={() => {
            onNavigate?.();
            lockSession();
          }}
        >
          <Lock className="h-3.5 w-3.5 text-muted-foreground" />
          Lock Tracker
        </Button>

        <div className="flex items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card/80 px-2.5 py-0.5 text-[11px] font-mono text-muted-foreground tabular-nums">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 shrink-0" />
            {versionInfo.label}
          </span>
          <ThemeToggle />
        </div>
      </div>
    </div>
  );
}

export function DesktopSidebar() {
  return (
    <aside className="hidden md:flex md:w-60 md:shrink-0 md:flex-col md:sticky md:top-0 md:h-dvh border-r border-sidebar-border">
      <SidebarContent />
    </aside>
  );
}

export function MobileHeader() {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const { profileName } = useSession();

  useEffect(() => {
    setMounted(true);
  }, []);

  return (
    <header className="sticky top-0 z-30 flex md:hidden items-center justify-between gap-2 px-3.5 h-14 pt-[env(safe-area-inset-top)] bg-sidebar/95 backdrop-blur-md border-b border-sidebar-border">
      <div className="flex items-center gap-2 min-w-0">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Open navigation menu"
          onClick={() => setOpen(true)}
        >
          <Menu className="h-5 w-5" />
        </Button>
        <Link href="/" className="flex items-center gap-2 min-w-0">
          <BrandMark />
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight leading-none truncate">
              Daily Tracker
            </div>
            <div className="text-[10px] text-muted-foreground truncate leading-tight mt-0.5">
              {profileName}
            </div>
          </div>
        </Link>
      </div>
      <ThemeToggle />

      {mounted &&
        open &&
        createPortal(
          <div
            id="mobile-sidebar-drawer"
            className="fixed inset-0 z-50 flex md:hidden"
            role="dialog"
            aria-modal="true"
            aria-label="Navigation menu"
          >
            <div
              className="fixed inset-0 bg-black/60 backdrop-blur-xs"
              onClick={() => setOpen(false)}
            />
            <div className="relative z-10 flex w-64 max-w-[82vw] flex-col bg-sidebar shadow-2xl border-r border-sidebar-border">
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label="Close navigation menu"
                className="absolute right-2.5 top-3.5 z-20"
                onClick={() => setOpen(false)}
              >
                <X className="h-4 w-4" />
              </Button>
              <SidebarContent onNavigate={() => setOpen(false)} />
            </div>
          </div>,
          document.body
        )}
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Quick navigation"
      className="fixed bottom-0 inset-x-0 z-30 flex md:hidden items-center justify-around h-16 bg-sidebar/95 backdrop-blur-md border-t border-sidebar-border px-1 pb-[env(safe-area-inset-bottom)]"
    >
      {MOBILE_TABS.map(({ href, label, icon: Icon }) => {
        const active = href === "/" ? pathname === "/" : pathname.startsWith(href);
        return (
          <Link
            key={href}
            href={href}
            className={cn(
              "flex flex-col items-center justify-center gap-0.5 min-w-0 flex-1 py-1.5 rounded-md text-[10px] font-medium transition-colors",
              active ? "text-primary font-semibold" : "text-muted-foreground"
            )}
          >
            <Icon className="h-5 w-5 shrink-0" />
            <span className="truncate">{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
