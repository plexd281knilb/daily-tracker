import type { ItemCategory } from "@/lib/utils";

export interface WatchHit {
  id: string;
  term: string;
  label: string;
  category: string;
  sourceNote?: string | null;
}

export interface ExposureLogDTO {
  id: string;
  occurredAt: string;
  localDate: string;
  timeSlot: string;
  category: ItemCategory;
  productId: string | null;
  barcode: string | null;
  itemName: string;
  brand: string | null;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  photoUrl: string | null;
  notes: string | null;
  watchlistHits?: WatchHit[];
}

export interface HandCheckInDTO {
  id: string;
  occurredAt: string;
  localDate: string;
  timeSlot: string;
  severity: number;
  symptoms: string[];
  areas: string[];
  photoUrl: string | null;
  notes: string | null;
}

export interface ProductCatalogDTO {
  id: string;
  barcode: string | null;
  name: string;
  brand: string | null;
  category: ItemCategory;
  ingredientsRaw: string | null;
  ingredients: string[];
  allergens: string[];
  imageUrl: string | null;
  source: string;
  isFavorite: boolean;
  useCount: number;
  lastUsedAt: string | null;
  watchlistHits?: WatchHit[];
}

export interface LogEntryDraft {
  id?: string;
  productId?: string | null;
  barcode?: string | null;
  itemName: string;
  brand: string;
  category: ItemCategory;
  timeSlot: string;
  localDate: string;
  occurredTime: string;
  ingredientsRaw: string;
  allergens: string[];
  photoUrl: string | null;
  notes: string;
  source?: string;
  watchlistHits?: WatchHit[];
}

export type IssueCategory = "BUG" | "CAMERA" | "UI" | "IDEA";
export type IssueStatus = "OPEN" | "RESOLVED";

export interface IssueReportDTO {
  id: string;
  category: IssueCategory;
  status: IssueStatus;
  pagePath: string;
  summary: string;
  description: string | null;
  screenshotUrl: string | null;
  appVersion: string | null;
  viewport: string | null;
  screenSize: string | null;
  userAgent: string | null;
  resolvedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
