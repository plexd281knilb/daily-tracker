# Daily Tracker • v1.0.0

A mobile-first daily **food, skincare, and 1–10 hand flare-up trigger tracker** built with Next.js 16 (App Router), React 19, Tailwind CSS v4, and Prisma 6 (SQLite).

## Features
- **Samsung Galaxy S26 Optimized**: Installable Android PWA (`manifest.webmanifest`, safe-area insets, 48px touch targets), automatic selection of the primary `1x` Dual-Pixel AF rear lens (`camera2 0, facing back`) over ultrawide/telephoto, native Chrome `BarcodeDetector` + ZXing fallback, tap-to-refocus, torch, zoom presets, and EXIF-aware photo compression for 50MP/200MP shots.
- **Today (`/`)**: Touch-friendly 1–10 hand flare rating with time of day, symptom & hand-area chips, optional hand photo, quick re-log chips, and merged daily timeline.
- **Barcode Scanning**: Camera + manual UPC/EAN lookup powered by **Open Food Facts** and **Open Beauty Facts** with local caching.
- **AI Label & Meal Photo Scanning**: Snap a back ingredient label or meal photo using local Gaming Desktop **Ollama Vision** with automatic **Google Gemini Vision** fallback.
- **Trigger Watchlist (`/products`)**: Flag known or suspected family triggers (e.g., Fragrance, SLS, Soy, Dairy) immediately upon scan/log, plus 1-tap preset allergens.
- **Trigger Insights (`/insights`)**: Deterministic 24h & 48h post-exposure correlation engine ranking suspected ingredients and products by flare rate and lift vs baseline.
- **History (`/history`)**: Full search across product names, brands, and ingredients, grouped by day with peak 1–10 badges.
- **Doctor Report (`/report`)**: Clean printable PDF summary and CSV export with formula-injection protection.
- **Settings (`/settings`)**: Profile name, flare threshold, PIN change/lock, encrypted Gemini API key & Ollama settings, and live Unraid container icon customization.
