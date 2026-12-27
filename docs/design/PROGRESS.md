# Tomato Frontend Design Progress

## Iteration 1 — Foundations, Router, Auth Lifecycle & Per-Page Upgrades (2026-12-27)

### What Changed

- **Foundations (F1–F4):** Added self-hosted `@fontsource-variable/plus-jakarta-sans` + `react-router` (logged in `DECISIONS.md`), exact `LOOP.md` light/dark color tokens, shared `Button`, `QuantityControl`, `SegmentedControl`, `Dialog`, `Sheet`, `ToastProvider`, `SkeletonGrid`, shared single-flight `POST /api/auth/refresh` retry on `401` (including SSE), and global offline/reconnected banner.
- **Customer (C1–C5):** Dedicated routes `/` (zone sheet, sticky search, cuisine rail, 1/2/3-col cards, active order pill, dismissible simulated order card), `/restaurants/:id` (hero + 24 px overlap card, menu search, `QuantityControl`, desktop 360 px cart / mobile cart bar, new-cart conflict dialog), `/checkout` (5 s Undo on removal, `Idempotency-Key` checkout), `/orders/:id` (3-snap sheet / 420 px side panel, cancel status guard), and `/support`.
- **Auth (U1–U4):** Split desktop `/login` with show-password & 6 px shake, `/register/customer`, 4-step `/register/restaurant` wizard with draft persistence, and `/forgot-password`, `/reset-password`, `/verify-email`.
- **Rider, Restaurant & Admin (R1–R3, K1–K2, A1):** One-handed 56 px rider controls + `watchPosition` GPS + SVG countdown ring; 3-tab restaurant dashboard with cancel dialog + add-dish sheet; admin side-nav with active order routes on operations map + confirmable refund reconcile.
- **Dark-mode contrast fixes:** Fixed `.demo-card` and `.rest-eta-tag` white-on-white contrast in dark mode and 360 px header clipping.

### Check Results & Measurements

- `npm run lint`: 0 errors, 0 warnings.
- `npm run typecheck`: passed.
- `npm run build:web`: initial JS `310.05 kB` (`98.73 kB` gzip, under `130 kB` gate), lazy map `151.06 kB` (`44.26 kB` gzip).
- `npm run test:e2e`: `6/6` passed (`53.6 s`), 30 screenshots updated.

### Updated Scores (1–5)

| Screen             | Hierarchy | Consistency | Feedback & Motion | Mobile Ergonomics | Accessibility | Performance |
| ------------------ | --------- | ----------- | ----------------- | ----------------- | ------------- | ----------- |
| Login / Auth       | 4         | 4           | 4                 | 4                 | 4             | 4           |
| Customer Discovery | 4         | 4           | 4                 | 4                 | 4             | 4           |
| Order Tracking     | 4         | 4           | 4                 | 4                 | 4             | 4           |
| Rider              | 4         | 4           | 4                 | 4                 | 4             | 4           |
| Restaurant         | 4         | 4           | 4                 | 4                 | 4             | 4           |
| Admin              | 4         | 4           | 4                 | 4                 | 4             | 4           |

## Iteration 0 — Baseline (2026-12-27)

### What Changed

- Saved design loop specification to `docs/design/LOOP.md`.
- Added `@playwright/test` (devDependency, `0 B` runtime gzip cost; uses local Google Chrome via `channel: 'chrome'`) and `playwright.config.ts` + `tests/e2e/baseline.spec.ts` (`npm run test:e2e`).
- Created `docs/design/BACKLOG.md` (ordered: foundations → customer → rider → restaurant → admin → auth → polish) and `docs/design/API-GAPS.md`.
- Captured 30 baseline screenshots in `docs/design/shots/` across `360×800`, `768×1024`, and `1440×900` in both light and dark themes.

### Baseline Measurements

- **Bundle sizes (`dist-web/assets/`):**
  - Initial JS: `267.56 kB` (`84.75 kB` gzip) — under `130 kB` gzip gate.
  - Core CSS: `11.32 kB` (`3.20 kB` gzip).
  - Lazy Map JS: `151.06 kB` (`44.27 kB` gzip) + Map CSS: `15.09 kB` (`6.36 kB` gzip).
  - Role chunks: `CustomerPage` `21.92 kB`, `AdminPage` `7.92 kB`, `RiderPage` `5.86 kB`, `RestaurantPage` `5.10 kB`.
- **Lighthouse mobile:** Not run yet (CLI not installed in environment; deferred to Q2).
- **Playwright baseline:** `6/6` passed (`30.3 s`).

### Baseline Screen Scores (1–5)

| Screen             | Hierarchy | Consistency | Feedback & Motion | Mobile Ergonomics | Accessibility | Performance |
| ------------------ | --------- | ----------- | ----------------- | ----------------- | ------------- | ----------- |
| Login / Auth       | 3         | 3           | 2                 | 3                 | 4             | 4           |
| Customer Discovery | 3         | 3           | 2                 | 3                 | 4             | 4           |
| Order Tracking     | 3         | 3           | 3                 | 3                 | 4             | 4           |
| Rider              | 3         | 3           | 2                 | 3                 | 4             | 4           |
| Restaurant         | 3         | 3           | 2                 | 3                 | 4             | 4           |
| Admin              | 3         | 3           | 2                 | 3                 | 4             | 4           |

### Check Results

- `npm run test:e2e`: passed (`6/6`).

### Next Step

- **F1 / F2:** Implement exact `LOOP.md` color, typography (self-hosted `Plus Jakarta Sans`), spacing, radius, and motion tokens, plus shared UI primitives (`Button`, `Sheet`, `Dialog`, `Toast`, `Skeleton`, etc.).
