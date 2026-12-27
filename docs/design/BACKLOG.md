# Tomato Frontend Design Backlog

Ordered: **foundations → customer → rider → restaurant → admin → auth → polish**.

## Foundations (P0)

- [ ] **F1: Color, Typography & Motion Tokens** — Exact light/dark palette (`#0f1f17`, `#fafbfa`, `#ffffff`, `#e23744`, `#0b1410`, `#13201a`, `#ff5a65`), self-hosted Plus Jakarta Sans (`font-display: swap`), size scale (`12..36 px`), spacing (`4..48 px`), radii (`8, 12, 16, 24, full`), motion durations & easings, `prefers-reduced-motion`.
- [ ] **F2: Shared UI Primitives** — `Button` (variants + width-preserving loading), `IconButton`, `Input`/`Field`, `Chip`, `SegmentedControl`, `Switch`, `Card`, `Sheet` (3 snaps + keyboard/button), `Drawer`, `Dialog` (focus trap, Escape, focus return), `Toast`, `Skeleton`, `Stepper`, `QuantityControl`, `StatusTag`, `EmptyState`, `ErrorState`, `BottomNav`, `TopBar`.
- [ ] **F3: React Router & Route Guards** — Add `react-router` with `/`, `/restaurants/:id`, `/checkout`, `/orders/:id`, `/support`, `/login`, `/register/customer`, `/register/restaurant`, `/forgot-password`, `/reset-password`, `/verify-email`, `/restaurant`, `/rider`, `/admin`, role guards, `#order=` redirect, 240 ms fade+rise transition, scroll restoration.
- [ ] **F4: Shared Token Refresh & Offline Banner** — On 401, single shared `POST /api/auth/refresh` (with `refresh_token`), retry original request + SSE stream once before sign-out; global slide-down offline banner + reconnection toast.

## Customer (P0 / P1)

- [ ] **C1: Home & Discovery (`/`)** — Top bar with zone sheet trigger, sticky search bar (shrink-on-scroll header), cuisine rail with sliding chip pill, filter row (`Fastest`, `Nearest`, `Name`, `Verified only`), 16:10 photo cards (1/2/3 cols), 6 skeletons, View Transitions morph, floating active order pill, compact dismissible demo card.
- [ ] **C2: Restaurant Menu (`/restaurants/:id`)** — Hero photo with parallax + 24 px overlapping info card, sticky menu search, dish rows with `Add` -> `- 1 +` morph, rolling quantity, spring cart bar + desktop 360 px cart column.
- [ ] **C3: Cart & Checkout (`/checkout`)** — Persistent tab cart (one restaurant, "Start a new cart?" dialog on conflict), line removal with 5 s Undo, small map + address, real backend bill lines, demo payment note, sticky Place Order button with `Idempotency-Key` & 500 ms tick.
- [ ] **C4: Live Order Tracking (`/orders/:id`)** — Full-screen map + 3-snap draggable sheet (420 px side panel on desktop), status headline, animated stepper, 900 ms smooth rider gliding + heading rotation, "Recentre" after pan, stale/reconnecting honesty, cancel dialog with status guard, delivered tick + confetti.
- [ ] **C5: Support (`/support`)** — Full-screen chat on mobile, panel on desktop, quick-ask chips, 160 ms rising bubbles, pending three-dot indicator, smart auto-scroll.

## Rider (P0 / P1)

- [ ] **R1: One-Handed Home (`/rider`)** — Full-screen map, 56 px lower-third actions, Online switch with outward pulse ring & green header state.
- [ ] **R2: New Offer Sheet** — Draining countdown ring synced with server expiry (warning colour in last 10 s), large Accept / secondary Reject, vibration + notification, accidental-drag protection, expiry dim-out.
- [ ] **R3: Active Trip & Real GPS** — Slide-to-confirm with tap-and-confirm alternative for Picked up -> Delivered, leg fading & camera follow, `navigator.geolocation.watchPosition` with permission/denied/weak/stale states + throttled uploads, demo simulation behind labelled switch, screen-lock warning.

## Restaurant (P1)

- [ ] **K1: Kitchen Queue (`/restaurant`)** — Tabs (`Orders`, `Menu`, `Overview`), verification banner, 3-column desktop / segmented mobile tabs with counts, ticket age + large item quantities + 1 primary action, slide-in + double glow + optional chime, 240 ms advance, confirm dialog for Cancel/Reject.
- [ ] **K2: Menu Drawer & KPIs** — Searchable menu list, add dish drawer, animated KPI counters on change.

## Admin (P1)

- [ ] **A1: Operations Command Center (`/admin`)** — Side nav (`Operations`, `Riders`, `Verification`, `Refunds`, `Orders`), 4 stat tiles, surge banner, map plotting riders + active order pickup/drop pins & routes (30% dim on selection), verification detail drawer, confirmable refund reconcile, sticky-header tables (mobile cards).

## Auth & Onboarding (P1)

- [ ] **U1: Split Sign In (`/login`)** — Desktop split photography/form, mobile form-first, show-password, inline errors + 6 px shake, "Forgot password?", demo chips only under "Explore the demo" when enabled.
- [ ] **U2: Customer Sign Up (`/register/customer`)** — Password rule checklist ticks, success screen leading to email verification.
- [ ] **U3: Restaurant Onboarding (`/register/restaurant`)** — 4-step wizard (account, restaurant + FSSAI, map pin bounce, menu) + review, progress bar, 24 px directional slide, draft persistence (no password stored).
- [ ] **U4: Password & Email Flows** — `/forgot-password`, `/reset-password`, `/verify-email` centred cards with working/success/expired/invalid states and drawn tick.

## Quality & Polish (P1 / P2)

- [ ] **Q1: E2E Playwright Suite** — Cover sign-in per role, order-to-delivery, cart replacement, cancel, rider offer accept & expiry, restaurant status changes, token refresh, password reset, reconnect.
- [ ] **Q2: Accessibility & Performance Gates** — Zero serious/critical axe issues, keyboard walkthrough, Lighthouse mobile Performance >= 90, Accessibility >= 95, LCP < 2.5 s, CLS < 0.1, initial JS < 130 KB gzip, 4x CPU throttle smooth motion.
