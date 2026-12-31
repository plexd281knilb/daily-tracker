import { NextRequest } from "next/server";
import { ensureSqlitePragmas, prisma } from "../src/lib/prisma";
import { SESSION_COOKIE_NAME, signSessionToken, hashPasscode, verifyHashedPasscode } from "../src/lib/session";
import {
  detectCommonIrritants,
  matchWatchlist,
  parseIngredientsList,
} from "../src/lib/ingredients";
import { lookupBarcodeOnline, normalizeBarcode } from "../src/lib/product-lookup";
import {
  decryptSecret,
  encryptSecret,
  maskApiKey,
  scanItemPhotoWithAi,
} from "../src/lib/ai-vision";
import { computeTriggerInsights } from "../src/lib/trigger-analytics";
import { isSafeRemoteImageUrl, isValidUploadFilename, sniffImageType } from "../src/lib/uploads";
import { escapeCsvCell } from "../src/lib/utils";
import { isValidGtinCheckDigit, pickPreferredRearCamera } from "../src/lib/camera-utils";
import { GET as authGet, POST as authPost, PATCH as authPatch } from "../src/app/api/auth/route";
import { GET as logsGet, POST as logsPost } from "../src/app/api/logs/route";
import { GET as checkInsGet, POST as checkInsPost } from "../src/app/api/checkins/route";
import { POST as lookupPost } from "../src/app/api/products/lookup/route";
import { POST as watchlistPost } from "../src/app/api/watchlist/route";
import { GET as insightsGet } from "../src/app/api/insights/route";
import { GET as csvGet } from "../src/app/api/export/csv/route";
import { GET as uploadGet, } from "../src/app/api/uploads/[filename]/route";
import { GET as iconGet } from "../src/app/api/icon/route";
import { GET as issuesGet, POST as issuesPost } from "../src/app/api/issues/route";
import { PATCH as issuePatch, DELETE as issueDelete } from "../src/app/api/issues/[id]/route";
import {
  buildAntigravityIssuePrompt,
  getCandidateFilesForPath,
  normalizeIssueCategory,
  sanitizePagePath,
} from "../src/lib/issues";

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

async function main() {
  console.log("==============================================");
  console.log("  DAILY TRACKER VERIFICATION SUITE");
  console.log("==============================================");

  await ensureSqlitePragmas();

  // 1. Auth setup, PIN hashing, duplicate setup lock & fail-closed 401s
  const ua1 = await logsGet(new NextRequest("http://localhost:3039/api/logs"));
  const ua2 = await checkInsGet(new NextRequest("http://localhost:3039/api/checkins"));
  const ua3 = await insightsGet(new NextRequest("http://localhost:3039/api/insights"));
  const ua4 = await csvGet(new NextRequest("http://localhost:3039/api/export/csv"));
  const ua5 = await lookupPost(new NextRequest("http://localhost:3039/api/products/lookup", { method: "POST" }));
  assert(
    ua1.status === 401 && ua2.status === 401 && ua3.status === 401 && ua4.status === 401 && ua5.status === 401,
    "All protected API routes must fail closed with 401"
  );

  const publicIcon = await iconGet();
  assert(publicIcon.status === 200 && publicIcon.headers.get("content-type")?.includes("svg"), "Public /api/icon must return SVG");

  const statusBefore = await (await authGet(new NextRequest("http://localhost:3039/api/auth"))).json();
  assert(statusBefore.needsSetup === true && statusBefore.authenticated === false, "Expected needsSetup before first PIN");

  const setupRes = await authPost(
    new NextRequest("http://localhost:3039/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        mode: "setup",
        profileName: "Test Daughter",
        passcode: "2468",
        confirmPasscode: "2468",
      }),
    })
  );
  assert(setupRes.status === 200, `Expected 200 on first-time setup, got ${setupRes.status}`);

  const dupSetup = await authPost(
    new NextRequest("http://localhost:3039/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "setup", passcode: "9999", confirmPasscode: "9999" }),
    })
  );
  assert(dupSetup.status === 409, "Duplicate setup must be blocked with 409");

  const badLogin = await authPost(
    new NextRequest("http://localhost:3039/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode: "login", passcode: "0000" }),
    })
  );
  assert(badLogin.status === 401, "Wrong PIN must return 401");

  const hash = hashPasscode("my-pin-123");
  assert(verifyHashedPasscode("my-pin-123", hash) && !verifyHashedPasscode("wrong", hash), "scrypt hash verification failed");
  console.log("PASS 1: Fail-closed 401s, first-time PIN setup, scrypt auth & duplicate-setup lock verified");

  // 2. Ingredient parsing, irritant detection & watchlist matching
  const parsed = parseIngredientsList(
    "Ingredients: Aqua/Water/Eau, Glycerin, Sodium Lauryl Sulfate, Parfum, Tocopherol, Soy Lecithin (Soy)"
  );
  assert(!parsed.some((i) => i.toLowerCase().includes("aqua")), "Water/Aqua noise must be stripped");
  assert(parsed.includes("Fragrance / Parfum"), `Expected Fragrance canonicalization, got ${JSON.stringify(parsed)}`);
  assert(parsed.includes("Sodium Lauryl Sulfate (SLS)"), "Expected SLS canonicalization");
  assert(parsed.includes("Vitamin E (Tocopherol)"), "Expected Tocopherol canonicalization");

  const irritants = detectCommonIrritants(parsed);
  assert(
    irritants.includes("Fragrance / Parfum") &&
      irritants.includes("Sulfates (SLS/SLES)") &&
      irritants.includes("Soy"),
    `Expected irritants detected, got ${JSON.stringify(irritants)}`
  );

  const watchMatches = matchWatchlist(parsed, null, "Gentle Soap", [
    { id: "w1", term: "fragrance", label: "Fragrance / Parfum", category: "SKINCARE", sourceNote: "Dad reacts too" },
    { id: "w2", term: "peanut", label: "Peanuts", category: "FOOD" },
  ]);
  assert(watchMatches.length === 1 && watchMatches[0].id === "w1", "Expected exact watchlist hit");
  console.log("PASS 2: Ingredient normalization, irritant detection & watchlist matching verified");

  // 3. Barcode lookup (Open Food Facts + Open Beauty Facts mock)
  assert(normalizeBarcode("036060-00537743") === "03606000537743", "Barcode normalization failed");
  const mockBarcodeFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("openbeautyfacts")) {
      return new Response(
        JSON.stringify({
          status: 1,
          product: {
            product_name: "Foaming Hand Wash",
            brands: "ExampleBrand",
            ingredients_text: "Water, Sodium Laureth Sulfate, Parfum, Cocamidopropyl Betaine",
            categories_tags: ["en:hand-soaps"],
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response(JSON.stringify({ status: 0 }), { status: 200 });
  };
  const beautyMatch = await lookupBarcodeOnline("012345678905", mockBarcodeFetch);
  assert(
    beautyMatch !== null &&
      beautyMatch.category === "SKINCARE" &&
      beautyMatch.ingredients.includes("Sodium Laureth Sulfate (SLES)") &&
      beautyMatch.allergens.includes("Fragrance / Parfum"),
    `Expected Open Beauty Facts match, got ${JSON.stringify(beautyMatch)}`
  );
  console.log("PASS 3: Open Food / Open Beauty Facts barcode lookup & parsing verified");

  // 4. AI encryption & Vision Ollama -> Gemini fallback
  const enc = encryptSecret("AIzaSySecretKey9876");
  assert(enc.startsWith("encv1$") && decryptSecret(enc) === "AIzaSySecretKey9876", "AES-256-GCM round-trip failed");
  assert(maskApiKey("AIzaSySecretKey9876") === "AIza••••9876", "API key masking failed");

  const visionMockFetch: typeof fetch = async (input) => {
    const url = String(input);
    if (url.includes("/api/tags")) {
      return new Response(JSON.stringify({ models: [{ name: "qwen2.5:7b-instruct" }] }), { status: 200 });
    }
    if (url.includes("generativelanguage.googleapis.com")) {
      return new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      itemName: "Lavender Lotion",
                      brand: "SoftSkin",
                      category: "SKINCARE",
                      ingredientsRaw: "Water, Glycerin, Lavender Oil, Fragrance",
                      ingredients: ["Glycerin", "Lavender Oil", "Fragrance"],
                      allergens: ["Fragrance"],
                      confidence: "high",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    }
    throw new Error(`Unexpected URL: ${url}`);
  };
  const scanRes = await scanItemPhotoWithAi(
    { base64Data: "AAAA", mimeType: "image/jpeg", categoryHint: "SKINCARE" },
    {
      configOverride: {
        preferLocalOllama: true,
        ollamaUrl: "http://127.0.0.1:11434",
        geminiApiKey: "test-gem-key",
        geminiModel: "gemini-3.5-flash-lite",
      },
      fetchImpl: visionMockFetch,
    }
  );
  assert(
    scanRes.provider === "gemini" &&
      scanRes.fallbackUsed === true &&
      scanRes.item.itemName === "Lavender Lotion" &&
      scanRes.item.allergens.includes("Essential Oils"),
    `Expected Gemini Vision fallback & irritant detection, got ${JSON.stringify(scanRes)}`
  );
  console.log("PASS 4: AI secret encryption & Ollama->Gemini Vision fallback verified");

  // 5. Upload security (magic bytes, SSRF, path traversal)
  const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]);
  assert(sniffImageType(pngBytes)?.mime === "image/png", "PNG magic-byte sniffing failed");
  assert(sniffImageType(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>")) === null, "SVG must be rejected");
  assert(!isSafeRemoteImageUrl("http://192.168.10.246/secret.png") && !isSafeRemoteImageUrl("http://127.0.0.1/a.png"), "Private/loopback SSRF must be blocked");
  assert(isSafeRemoteImageUrl("https://images.openfoodfacts.org/sample.jpg"), "Public HTTPS URL should be allowed");
  assert(!isValidUploadFilename("../etc/passwd.png") && isValidUploadFilename("hand-abc123def456.jpg"), "Filename containment check failed");
  console.log("PASS 5: Upload magic-byte validation, SSRF block & path traversal protection verified");

  // 6. Authenticated CRUD, Watchlist alerts, Trigger Analytics (24h/48h) & CSV injection safety
  const token = await signSessionToken();
  const authCookie = { cookie: `${SESSION_COOKIE_NAME}=${token}` };

  const badUploadRes = await uploadGet(
    new NextRequest("http://localhost:3039/api/uploads/..%2Fsecret.png", { headers: authCookie }),
    { params: Promise.resolve({ filename: "../secret.png" }) }
  );
  assert(badUploadRes.status === 404, "Traversal upload filename must return 404");

  const watchRes = await watchlistPost(
    new NextRequest("http://localhost:3039/api/watchlist", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({
        term: "fragrance",
        label: "Fragrance / Parfum",
        category: "SKINCARE",
        sourceNote: "Triggers Dad's hands",
      }),
    })
  );
  assert(watchRes.status === 201, "Expected 201 creating watch item");

  const logRes = await logsPost(
    new NextRequest("http://localhost:3039/api/logs", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({
        itemName: "Scented Soap",
        brand: "BrandX",
        category: "SKINCARE",
        timeSlot: "MORNING",
        localDate: "2026-12-28",
        occurredAt: "2026-12-28T08:00:00.000Z",
        ingredientsRaw: "Water, Glycerin, Fragrance",
        notes: "=SUM(1,2)", // CSV injection test
      }),
    })
  );
  assert(logRes.status === 201, "Expected 201 creating exposure log");
  const logJson = await logRes.json();
  assert(
    Array.isArray(logJson.log.watchlistHits) && logJson.log.watchlistHits.length === 1,
    "Expected watchlist hit on Scented Soap"
  );

  // Two check-ins: flare 4h after Scented Soap (8/10), calm baseline on earlier day (2/10)
  await checkInsPost(
    new NextRequest("http://localhost:3039/api/checkins", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({
        localDate: "2026-12-27",
        occurredAt: "2026-12-27T09:00:00.000Z",
        timeSlot: "MORNING",
        severity: 2,
        symptoms: [],
        areas: [],
      }),
    })
  );
  const badSev = await checkInsPost(
    new NextRequest("http://localhost:3039/api/checkins", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({ localDate: "2026-12-28", severity: 11 }),
    })
  );
  assert(badSev.status === 400, "Severity > 10 must be rejected with 400");

  await checkInsPost(
    new NextRequest("http://localhost:3039/api/checkins", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({
        localDate: "2026-12-28",
        occurredAt: "2026-12-28T12:00:00.000Z",
        timeSlot: "MIDDAY",
        severity: 8,
        symptoms: ["Itchy", "Redness"],
        areas: ["Palms"],
      }),
    })
  );

  // Pure analytics test (reverse-causality excluded: Dec 27 check-in is BEFORE Dec 28 soap)
  const analytics = computeTriggerInsights(
    [
      {
        id: "e1",
        occurredAt: "2026-12-28T08:00:00.000Z",
        localDate: "2026-12-28",
        category: "SKINCARE",
        itemName: "Scented Soap",
        ingredientsJson: JSON.stringify(["Fragrance / Parfum", "Glycerin"]),
      },
      {
        id: "e2",
        occurredAt: "2026-12-29T08:00:00.000Z",
        localDate: "2026-12-29",
        category: "SKINCARE",
        itemName: "Scented Soap",
        ingredientsJson: JSON.stringify(["Fragrance / Parfum", "Glycerin"]),
      },
    ],
    [
      { id: "c0", occurredAt: "2026-12-27T09:00:00.000Z", localDate: "2026-12-27", severity: 2 },
      { id: "c1", occurredAt: "2026-12-28T12:00:00.000Z", localDate: "2026-12-28", severity: 8 },
      { id: "c2", occurredAt: "2026-12-29T18:00:00.000Z", localDate: "2026-12-29", severity: 7 },
    ],
    { windowHours: 24, flareThreshold: 5 }
  );
  const fragMetric = analytics.suspectedIngredients.find((i) => i.label === "Fragrance / Parfum");
  assert(
    fragMetric &&
      fragMetric.evaluatedCount === 2 &&
      fragMetric.flareRate === 100 &&
      fragMetric.isStrongSignal === true,
    `Expected Fragrance strong signal (100% flare rate), got ${JSON.stringify(fragMetric)}`
  );

  // CSV formula injection escaping (comma also quotes cell per RFC 4180)
  assert(escapeCsvCell("=SUM(1,2)") === `"'=SUM(1,2)"`, `CSV formula escaping failed: ${escapeCsvCell("=SUM(1,2)")}`);
  assert(escapeCsvCell("=1+1") === "'=1+1", "CSV formula escaping without comma failed");
  const csvRes = await csvGet(
    new NextRequest("http://localhost:3039/api/export/csv?days=all", { headers: authCookie })
  );
  const csvText = await csvRes.text();
  assert(csvRes.status === 200 && csvText.includes("'=SUM(1,2)") && csvText.includes("Scented Soap"), "CSV export must include sanitized notes");

  // Update threshold via PATCH /api/auth
  const patchRes = await authPatch(
    new NextRequest("http://localhost:3039/api/auth", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({ flareThreshold: 6 }),
    })
  );
  assert(patchRes.status === 200 && (await patchRes.json()).flareThreshold === 6, "PATCH /api/auth threshold update failed");

  console.log("PASS 6: Authenticated CRUD, Watchlist alerts, Trigger Analytics (24h/48h) & CSV export safety verified");

  // 7. Samsung Galaxy S26 multi-lens camera selection & GS1 check digit guard
  const preferredCam = pickPreferredRearCamera([
    { deviceId: "cam-front", label: "camera2 1, facing front" },
    { deviceId: "cam-ultra", label: "camera2 2, facing back (ultra-wide)" },
    { deviceId: "cam-tele", label: "Back Telephoto 3x" },
    { deviceId: "cam-main", label: "camera2 0, facing back" },
  ]);
  assert(
    preferredCam === "cam-main",
    `Expected Samsung S26 primary rear lens (camera2 0, facing back), got ${preferredCam}`
  );
  assert(isValidGtinCheckDigit("036000291452") === true, "Valid UPC-A check digit must pass");
  assert(isValidGtinCheckDigit("036000291453") === false, "Corrupted UPC-A check digit must fail");
  console.log("PASS 7: Samsung Galaxy S26 rear main camera selection & GS1 check-digit guard verified");

  // 8. Website Issues floating reporter API, validation, prompt builder & lifecycle
  const uaIssue1 = await issuesGet(new NextRequest("http://localhost:3039/api/issues"));
  const uaIssue2 = await issuesPost(new NextRequest("http://localhost:3039/api/issues", { method: "POST" }));
  const uaIssue3 = await issuePatch(
    new NextRequest("http://localhost:3039/api/issues/fake", { method: "PATCH" }),
    { params: Promise.resolve({ id: "fake" }) }
  );
  const uaIssue4 = await issueDelete(
    new NextRequest("http://localhost:3039/api/issues/fake", { method: "DELETE" }),
    { params: Promise.resolve({ id: "fake" }) }
  );
  assert(
    uaIssue1.status === 401 && uaIssue2.status === 401 && uaIssue3.status === 401 && uaIssue4.status === 401,
    "All /api/issues routes must fail closed with 401"
  );

  assert(sanitizePagePath("history?d=1") === "/history?d=1", "sanitizePagePath must prepend leading slash");
  assert(normalizeIssueCategory("CAMERA") === "CAMERA", "Valid category CAMERA must normalize cleanly");
  assert(normalizeIssueCategory("unknown") === "BUG", "Unknown category must fall back to BUG");
  assert(
    getCandidateFilesForPath("/insights").some((f) => f.includes("insights-client.tsx")),
    "Candidate files for /insights must include insights-client.tsx"
  );

  const shortIssue = await issuesPost(
    new NextRequest("http://localhost:3039/api/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({ summary: "x" }),
    })
  );
  assert(shortIssue.status === 400, "Too-short issue summary must return 400");

  for (const badUrl of ["https://evil.example/x.png", "javascript:alert(1)"]) {
    const badShot = await issuesPost(
      new NextRequest("http://localhost:3039/api/issues", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authCookie },
        body: JSON.stringify({ summary: "Bad screenshot test", screenshotUrl: badUrl }),
      })
    );
    assert(badShot.status === 400, `Malicious screenshotUrl (${badUrl}) must return 400`);
  }

  const createIssueRes = await issuesPost(
    new NextRequest("http://localhost:3039/api/issues", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({
        category: "CAMERA",
        pagePath: "/insights",
        summary: "Scanner zoom button overlaps edge",
        description: "Happens on S26 in portrait mode",
        appVersion: "v1.1.0",
        viewport: "390x844",
      }),
    })
  );
  assert(createIssueRes.status === 201, `Expected 201 creating issue, got ${createIssueRes.status}`);
  const createdIssue = (await createIssueRes.json()).issue;

  const prompt = buildAntigravityIssuePrompt({
    ...createdIssue,
    createdAt: String(createdIssue.createdAt),
    updatedAt: String(createdIssue.updatedAt),
    resolvedAt: createdIssue.resolvedAt ? String(createdIssue.resolvedAt) : null,
  });
  assert(
    prompt.includes("Scanner zoom button overlaps edge") && prompt.includes("insights-client.tsx"),
    "Antigravity issue prompt must include summary and candidate files"
  );

  const listAllRes = await issuesGet(
    new NextRequest("http://localhost:3039/api/issues", { headers: authCookie })
  );
  const listAllJson = await listAllRes.json();
  assert(
    listAllRes.status === 200 && listAllJson.openCount === 1,
    `Expected openCount === 1, got ${JSON.stringify(listAllJson)}`
  );

  const resolveRes = await issuePatch(
    new NextRequest(`http://localhost:3039/api/issues/${createdIssue.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({ status: "RESOLVED" }),
    }),
    { params: Promise.resolve({ id: createdIssue.id }) }
  );
  const resolveJson = await resolveRes.json();
  assert(
    resolveRes.status === 200 &&
      resolveJson.issue.status === "RESOLVED" &&
      Boolean(resolveJson.issue.resolvedAt),
    "Resolving issue must set resolvedAt"
  );

  const listOpenRes = await issuesGet(
    new NextRequest("http://localhost:3039/api/issues?status=OPEN", { headers: authCookie })
  );
  const listOpenJson = await listOpenRes.json();
  assert(listOpenJson.openCount === 0, "Expected openCount === 0 after resolving");

  const reopenRes = await issuePatch(
    new NextRequest(`http://localhost:3039/api/issues/${createdIssue.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", ...authCookie },
      body: JSON.stringify({ status: "OPEN" }),
    }),
    { params: Promise.resolve({ id: createdIssue.id }) }
  );
  const reopenJson = await reopenRes.json();
  assert(
    reopenRes.status === 200 && reopenJson.issue.status === "OPEN" && reopenJson.issue.resolvedAt === null,
    "Reopening issue must clear resolvedAt"
  );

  const delRes = await issueDelete(
    new NextRequest(`http://localhost:3039/api/issues/${createdIssue.id}`, {
      method: "DELETE",
      headers: authCookie,
    }),
    { params: Promise.resolve({ id: createdIssue.id }) }
  );
  assert(delRes.status === 200, "Expected 200 deleting issue");

  const delAgainRes = await issueDelete(
    new NextRequest(`http://localhost:3039/api/issues/${createdIssue.id}`, {
      method: "DELETE",
      headers: authCookie,
    }),
    { params: Promise.resolve({ id: createdIssue.id }) }
  );
  assert(delAgainRes.status === 404, "Expected 404 deleting already-deleted issue");
  console.log("PASS 8: Website Issues API fail-closed auth, validation, prompt builder & lifecycle verified");

  await prisma.$disconnect();
  console.log("==============================================");
  console.log("  ALL 8 VERIFICATION SUITES PASSED");
  console.log("==============================================");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
