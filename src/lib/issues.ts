import type { IssueCategory, IssueReportDTO } from "@/lib/types";

const UPLOAD_FILENAME_RE = /^[a-z0-9][a-z0-9._-]{2,80}\.(jpg|png|webp|gif)$/i;

export const ISSUE_CATEGORIES: ReadonlyArray<{ value: IssueCategory; label: string }> = [
  { value: "BUG", label: "Bug / Broken" },
  { value: "CAMERA", label: "Camera / Scanner" },
  { value: "UI", label: "Layout / Display" },
  { value: "IDEA", label: "Feature Idea" },
];

export const ISSUE_CATEGORY_LABELS: Record<IssueCategory, string> = {
  BUG: "Bug / Broken",
  CAMERA: "Camera / Scanner",
  UI: "Layout / Display",
  IDEA: "Feature Idea",
};

const VALID_ISSUE_CATEGORIES = new Set<IssueCategory>(["BUG", "CAMERA", "UI", "IDEA"]);

export function normalizeIssueCategory(raw: unknown): IssueCategory {
  const upper = typeof raw === "string" ? raw.trim().toUpperCase() : "";
  if (VALID_ISSUE_CATEGORIES.has(upper as IssueCategory)) {
    return upper as IssueCategory;
  }
  return "BUG";
}

export function sanitizePagePath(raw: unknown): string {
  if (typeof raw !== "string") return "/";
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleaned) return "/";
  const withLeadingSlash = cleaned.startsWith("/") ? cleaned : `/${cleaned}`;
  return withLeadingSlash.slice(0, 200);
}

export function validateIssueScreenshotUrl(raw: unknown): string | null | "INVALID" {
  if (raw === null || raw === undefined || raw === "") return null;
  if (typeof raw !== "string") return "INVALID";
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("/api/uploads/")) return "INVALID";
  const filename = trimmed.slice("/api/uploads/".length);
  if (!UPLOAD_FILENAME_RE.test(filename)) return "INVALID";
  return `/api/uploads/${filename}`;
}

export function getCandidateFilesForPath(pagePath: string): string[] {
  const basePath = sanitizePagePath(pagePath).split("?")[0] || "/";
  switch (basePath) {
    case "/":
      return [
        "src/app/page.tsx",
        "src/components/today-tracker-client.tsx",
        "src/components/barcode-scanner-modal.tsx",
        "src/components/photo-item-scanner-modal.tsx",
      ];
    case "/history":
      return ["src/app/history/page.tsx", "src/components/history-client.tsx"];
    case "/insights":
      return [
        "src/app/insights/page.tsx",
        "src/components/insights-client.tsx",
        "src/lib/trigger-analytics.ts",
      ];
    case "/products":
      return ["src/app/products/page.tsx", "src/components/products-client.tsx"];
    case "/report":
      return ["src/app/report/page.tsx", "src/components/report-client.tsx"];
    case "/settings":
      return ["src/app/settings/page.tsx", "src/components/settings-client.tsx"];
    default:
      return ["src/components/app-shell.tsx", "src/components/sidebar.tsx"];
  }
}

export function buildAntigravityIssuePrompt(issue: IssueReportDTO): string {
  const categoryLabel = ISSUE_CATEGORY_LABELS[issue.category] || issue.category;
  const candidateFiles = getCandidateFilesForPath(issue.pagePath)
    .map((f) => `- \`${f}\``)
    .join("\n");

  const lines = [
    `### Task: Resolve Website Issue in \`daily-tracker\``,
    `**Target Repo:** \`daily-tracker\``,
    `**Reported Page:** \`${issue.pagePath}\``,
    `**Category:** ${categoryLabel}`,
    `**Status:** ${issue.status}`,
    `**Summary:** ${issue.summary}`,
  ];

  if (issue.description) {
    lines.push(`**Details:**\n${issue.description}`);
  }
  if (issue.screenshotUrl) {
    lines.push(`**Screenshot URL:** \`${issue.screenshotUrl}\``);
  }

  lines.push(
    ``,
    `**Device Telemetry:**`,
    `- App Version: ${issue.appVersion || "Unknown"}`,
    `- Viewport: ${issue.viewport || "Unknown"}`,
    `- Screen Size: ${issue.screenSize || "Unknown"}`,
    `- User Agent: ${issue.userAgent || "Unknown"}`,
    `- Logged At: ${issue.createdAt}`,
    ``,
    `**Candidate Files:**`,
    candidateFiles,
    ``,
    `**Verification Steps:**`,
    `1. Fix the root cause cleanly while preserving mobile/S26 usability.`,
    `2. Run \`npm test\` and \`npm run build\` to confirm clean compilation and passing checks.`
  );

  return lines.join("\n");
}
