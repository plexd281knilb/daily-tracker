import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export type ItemCategory = "FOOD" | "SKINCARE" | "HOUSEHOLD";

export const ITEM_CATEGORY_LABELS: Record<ItemCategory, string> = {
  FOOD: "Food / Drink",
  SKINCARE: "Skin Care",
  HOUSEHOLD: "Soap / Household",
};

export const EXPOSURE_TIME_SLOTS = [
  { id: "MORNING", label: "Morning" },
  { id: "BREAKFAST", label: "Breakfast" },
  { id: "LUNCH", label: "Lunch" },
  { id: "AFTERNOON", label: "Afternoon" },
  { id: "DINNER", label: "Dinner" },
  { id: "SNACK", label: "Snack" },
  { id: "EVENING", label: "Evening" },
  { id: "BEDTIME", label: "Bedtime" },
  { id: "OTHER", label: "Other" },
] as const;

export const CHECKIN_TIME_SLOTS = [
  { id: "MORNING", label: "Morning" },
  { id: "MIDDAY", label: "Midday" },
  { id: "AFTERNOON", label: "Afternoon" },
  { id: "EVENING", label: "Evening" },
  { id: "BEDTIME", label: "Bedtime" },
] as const;

export const HAND_SYMPTOM_OPTIONS = [
  "Itchy",
  "Redness",
  "Dry / Cracked",
  "Bumps / Blisters",
  "Swollen",
  "Burning",
] as const;

export const HAND_AREA_OPTIONS = [
  "Palms",
  "Fingers",
  "Back of Hands",
  "Wrists",
  "Between Fingers",
] as const;

export function getTimeSlotLabel(slot?: string | null): string {
  const key = (slot || "OTHER").toUpperCase();
  const found =
    EXPOSURE_TIME_SLOTS.find((s) => s.id === key) ||
    CHECKIN_TIME_SLOTS.find((s) => s.id === key);
  return found ? found.label : key.charAt(0) + key.slice(1).toLowerCase();
}

export function inferDefaultTimeSlot(date: Date = new Date()): string {
  const hr = date.getHours();
  if (hr < 10) return "BREAKFAST";
  if (hr < 14) return "LUNCH";
  if (hr < 17) return "AFTERNOON";
  if (hr < 21) return "DINNER";
  return "EVENING";
}

export function inferDefaultCheckInSlot(date: Date = new Date()): string {
  const hr = date.getHours();
  if (hr < 11) return "MORNING";
  if (hr < 14) return "MIDDAY";
  if (hr < 18) return "AFTERNOON";
  if (hr < 21) return "EVENING";
  return "BEDTIME";
}

export function toLocalDateString(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function isValidDateString(raw?: string | null): raw is string {
  if (!raw || typeof raw !== "string") return false;
  return /^\d{4}-\d{2}-\d{2}$/.test(raw.trim());
}

export function formatShortDate(dateStr: string): string {
  if (!isValidDateString(dateStr)) return dateStr;
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return dt.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function formatTimeOnly(isoOrDate: string | Date): string {
  const d = typeof isoOrDate === "string" ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

export function getSeverityMeta(severity: number): {
  label: string;
  tier: "mild" | "moderate" | "severe";
  badgeClass: string;
  buttonActiveClass: string;
  barClass: string;
} {
  if (severity <= 3) {
    return {
      label: severity === 1 ? "Clear" : "Mild",
      tier: "mild",
      badgeClass:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/35",
      buttonActiveClass: "bg-emerald-600 text-white border-emerald-600 shadow-sm",
      barClass: "bg-emerald-500",
    };
  }
  if (severity <= 6) {
    return {
      label: "Moderate",
      tier: "moderate",
      badgeClass:
        "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
      buttonActiveClass: "bg-amber-500 text-slate-950 border-amber-500 shadow-sm",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: severity >= 9 ? "Severe Flare" : "Flare-Up",
    tier: "severe",
    badgeClass: "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/35",
    buttonActiveClass: "bg-rose-600 text-white border-rose-600 shadow-sm",
    barClass: "bg-rose-500",
  };
}

export function safeJsonStringArray(raw?: string | null): string[] {
  if (!raw || typeof raw !== "string") return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((item) => (typeof item === "string" ? item.trim() : ""))
      .filter(Boolean);
  } catch {
    return [];
  }
}

export function sanitizeOptionalText(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

/**
 * Escapes a value for CSV export and neutralizes spreadsheet formula injection (=, +, -, @, \t, \r).
 */
export function escapeCsvCell(value: unknown): string {
  let str = value === null || value === undefined ? "" : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}
