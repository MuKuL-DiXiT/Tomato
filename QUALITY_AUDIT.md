# Tomato — Quality Audit & API Integration Map

## 1. Internal API Integration Map (Verified Against Backend Routes)

| Capability                | Method & Endpoint                                                                    | Role                | Frontend Consumer                                                        |
| ------------------------- | ------------------------------------------------------------------------------------ | ------------------- | ------------------------------------------------------------------------ |
| Auth / Register           | `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`                | All                 | `LoginPage.tsx`, `session.tsx`                                           |
| Restaurant Register       | `POST /api/restaurants/register`                                                     | Public              | `LoginPage.tsx`                                                          |
| Restaurant Profile & Menu | `GET /api/restaurant/me`, `POST /api/restaurant/menu`                                | `restaurant`        | `RestaurantPage.tsx`                                                     |
| Restaurant Discovery      | `GET /api/restaurants`                                                               | All                 | `NewOrder.tsx`, `demo.ts`                                                |
| Admin Verification        | `GET /api/admin/restaurants`, `POST /api/admin/restaurants/:id/verify`               | `admin`             | `AdminPage.tsx`                                                          |
| Order Creation            | `POST /api/orders` (`Idempotency-Key`)                                               | `customer`          | `NewOrder.tsx`, `demo.ts`                                                |
| Order List & Detail       | `GET /api/orders`, `GET /api/orders/:id`                                             | All (scoped)        | `CustomerPage.tsx`, `RestaurantPage.tsx`, `AdminPage.tsx`                |
| Order Status Transition   | `POST /api/orders/:id/status`                                                        | Role-gated          | `TrackOrder.tsx`, `RestaurantPage.tsx`, `RiderPage.tsx`, `AdminPage.tsx` |
| Mock Payment & Webhook    | `POST /api/payments/mock/pay`, `POST /api/payments/webhook`                          | `customer` / signed | `TrackOrder.tsx`, `demo.ts`                                              |
| Live Tracking (SSE)       | `GET /api/orders/:id/track` (`fetch` stream)                                         | Party / `admin`     | `track.ts`, `TrackOrder.tsx`                                             |
| Rider Board & Offers      | `GET /api/riders/:id/board`, `POST /api/riders/:id/offers/:offerId/accept`, `reject` | `rider`             | `RiderPage.tsx`, `demo.ts`                                               |
| Rider Location & Offline  | `POST /api/riders/:id/location`, `POST /api/riders/:id/offline`                      | `rider`             | `RiderPage.tsx`, `demo.ts`                                               |
| Admin Dispatch Overview   | `GET /api/admin/dispatch`, `GET /api/admin/orders`                                   | `admin`             | `AdminPage.tsx`                                                          |
| AI Customer Support       | `POST /api/support/ask`                                                              | `customer`, `admin` | `TrackOrder.tsx`                                                         |

## 2. Iterative Quality Loop

### Iteration 1 — Inspection & Defect Resolution

- **Inspected:** All backend route files (`auth`, `orders`, `riders`, `location`, `dispatch`, `payments`, `tracking`, `support`, `eval`) and frontend modules (`api.ts`, `track.ts`, `map.tsx`, `pages/*`).
- **P0 Defect Found & Fixed:** `web/src/demo.ts` called `/api/offers/:offerId/accept` instead of `/api/riders/:id/offers/:offerId/accept`. Fixed to match `dispatch.routes.ts`.
- **P1 Gap Found & Built:** Restaurant onboarding & verification workflow (`0002_restaurant_verification.sql`, `POST /api/restaurants/register`, `POST /api/restaurant/menu`, `POST /api/admin/restaurants/:id/verify`), plus `distance_km` and `speed_kmh` in tracking ETA payloads.

### Iteration 2 — Design System, Map & Role-Specific UX

- **Design System:** Added `lucide-react` icons (logged in `DECISIONS.md`), sticky Zomato-style header with Bengaluru Central city context, skeleton loaders, verification badges, and responsive 375px-safe layouts.
- **Customer App:** Added debounced search, cuisine filter chips, sort selector (ETA / distance / name), Verified-only toggle, food photography cards with ETA tags, menu search, `Idempotency-Key` cart checkout, live SSE tracking with route polylines, and quick-ask AI support chips.
- **Restaurant App:** Added real KPI strip (total orders, active queue, delivered, paid revenue), verification banner, menu manager, and 3-column kitchen queue.
- **Rider App:** Constant-speed (`30 km/h` / `60 km/h`) route simulation, route polylines, live offer countdowns, and pickup/deliver controls.
- **Admin App:** Live operations map with All/Busy/Idle rider filters, surge & latency metrics, restaurant verification queue, and latest orders table.

## 3. Benchmark Evaluation (Public Zomato / Swiggy Patterns)

| Dimension                      | Status | Notes                                                                        |
| ------------------------------ | ------ | ---------------------------------------------------------------------------- |
| Visual design & hierarchy      | Pass   | Consistent Tomato Red `#e23744`, warm neutral surfaces, `lucide-react` icons |
| Discovery & search             | Pass   | Debounced search, cuisine chips, Verified filter, distance & ETA sorting     |
| Menu & cart                    | Pass   | Cover banner, menu search, quantity steppers, idempotent checkout            |
| Live tracking & map            | Pass   | Real Bengaluru Central OSM map, SSE updates, route polylines, ETA & speed    |
| Restaurant & Rider & Admin     | Pass   | Distinct purpose-built views backed 100% by real APIs                        |
| Accessibility & responsiveness | Pass   | `eslint-plugin-jsx-a11y` clean, 44px touch targets, keyboard navigation      |
