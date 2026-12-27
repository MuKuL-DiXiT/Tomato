# Frontend Redesign Progress

## Phase 0: Audit (done)

- Stack: React 19.3.1, TypeScript ~6.0, Vite 8.4.6, React Router 8.5.5, TanStack Query 5.108.10, Leaflet 1.9.4, Lucide React 1.96.0.
- Audited all 10 page files, router, `ui.tsx`, `styles.css`, `session.tsx`, `cart.tsx`, `track.ts`, `media.ts`.

## Phase 1: Design system and shared components (done)

Files changed: `web/index.html`, `web/src/styles.css`, `web/src/ui.tsx`, `web/src/theme.ts`, `web/src/App.tsx`
Shared components documented:

- `Button` (`variant`: `'primary' | 'secondary' | 'ghost' | 'danger'`, `size`: `'md' | 'sm'`, `loading`)
- `Input` (`label`, `error`, `hint`, `rightAdornment`, 16px radius, >=44px)
- `Select` (`label`, `error`, `hint`, 16px radius, >=44px)
- `Card` (`variant`: `'surface' | 'raised'`, `compact`, 28px radius)
- `Badge` (`tone`: `'neutral' | 'accent' | 'cream' | 'success' | 'warning' | 'danger'`, `icon`), plus `StatusTag` & `VerificationBadge`
- `Modal` (alias `Dialog`), `Drawer` (alias `Sheet`)
- `Tabs` and `SegmentedControl`
- `Table` (sticky header, horizontal scroll wrapper)
- `PageHeader` (`title`, `subtitle`, `backTo`, `backLabel`, `actions`)
- `Skeleton`, `SkeletonGrid`, `Loaded`, `EmptyState` (alias `Empty`), `ErrorState` (alias `ErrorNote`), `ToastProvider` / `useToast`
- Role-aware navigation in `App.tsx` (`Browse`/`Support` for customer, `Kitchen` for restaurant, `Delivery` for rider, `Operations` for admin) + warm dark default theme (`#161412`, `#24201D`, `#332D28`, `#F3EDE2`, `#BDB5A8`, `#D9855F`, `#EDE6D8`).

## Phase 2: Login and registration (done)

Files changed: `web/src/pages/AuthLayout.tsx`, `web/src/pages/LoginPage.tsx`, `web/src/styles.css`
Decisions made: Shared `AuthLayout` split-screen with food hero and focused panel; clear Customer vs Partner kitchen modes; inline validation and password show/hide toggle.

## Phase 3: Auth lifecycle (done)

Files changed: `web/src/pages/AuthLifecyclePage.tsx`
Decisions made: Uses `AuthLayout`; handles form, sending, email sent (without leaking account existence), password updated, verifying, verified, and invalid/expired link states.

## Phase 4: Customer home and browse (done)

Files changed: `web/src/media.ts`, `web/src/pages/CustomerPage.tsx`, `web/src/styles.css`
Decisions made: Full-width hero with rotating round pizza SVG (`40s`, respects `prefers-reduced-motion`), slim ticker, prominent active order banner, tabbed Restaurants / Past orders, cuisine chips, and `Drawer` for delivery zone selection.

## Phase 5: Restaurant menu and cart (done)

Files changed: `web/src/pages/RestaurantMenuPage.tsx`, `web/src/styles.css`
Decisions made: `PageHeader`, hero metadata pills, sticky menu search, dish rows with thumbnails and `QuantityControl`, sticky cart sidebar on laptop, mobile checkout bar, and `Modal` confirmation on restaurant switch.

## Phase 6: Checkout (done)

Files changed: `web/src/pages/CheckoutPage.tsx`, `web/src/styles.css`
Decisions made: Two-column layout (delivery location + payment note on left, sticky order summary on right), idempotency key preserved, double-submit prevention, and `EmptyState` with CTA.

## Phase 7: Live order tracking (done)

Files changed: `web/src/pages/TrackOrderPage.tsx`, `web/src/pages/TrackOrder.tsx`
Decisions made: Large map + side sheet, `cssToken` for route colors, pure `now` interval for stale location detection (>60s), role-gated customer actions (Pay, Cancel, Simulate, inline Support).

## Phase 8: Support assistant (done)

Files changed: `web/src/pages/SupportPage.tsx`, `web/src/styles.css`
Decisions made: Centred 720px chat, suggested questions, `Enter` to send / `Shift+Enter` for newline, `white-space: pre-wrap` safe text rendering, retry on failure.

## Phase 9: Restaurant dashboard (done)

Files changed: `web/src/pages/RestaurantPage.tsx`, `web/src/styles.css`
Decisions made: Compact operations density, tabbed Orders / Menu / Overview, 3-column kitchen board with elapsed minutes, highlighted new (`PLACED`) tickets, `Drawer` for adding dishes, `Modal` for cancel confirmation.

## Phase 10: Rider dashboard (done)

Files changed: `web/src/pages/RiderPage.tsx`, `web/src/styles.css`
Decisions made: Phone-first layout with 48px+ touch targets, online/offline toggle, countdown offer cards, pickup/delivery step confirmation, `cssToken` route color.

## Phase 11: Admin dashboard (done)

Files changed: `web/src/pages/AdminPage.tsx`
Decisions made: Compact laptop layout, surge banner, dispatch stats, filterable city orders `Table` with sticky header, restaurant verification, rider onboarding, and refund reconciliation `Modal`.

## Phase 12: Quality pass (done)

- Verified `npm run format:check`, `npm run lint` (0 warnings), `npm run typecheck`, `npm run test:unit` (64/64 tests), and `npm run build` (`dist/` + `dist-web/`).
- Still open: Interactive browser visual check at `1440x900`, `1366x768`, `768px`, and `390px` with live API/Docker databases (`npm run dev` + `npm run dev:web`).

### Phase Checklist

- [x] Phase 1: Design system and shared components
- [x] Phase 2: Login and registration
- [x] Phase 3: Auth lifecycle
- [x] Phase 4: Customer home and browse
- [x] Phase 5: Restaurant menu and cart
- [x] Phase 6: Checkout
- [x] Phase 7: Live order tracking
- [x] Phase 8: Support assistant
- [x] Phase 9: Restaurant dashboard
- [x] Phase 10: Rider dashboard
- [x] Phase 11: Admin dashboard
- [x] Phase 12: Quality pass
