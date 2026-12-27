# Status & Launch Checklist

Last updated: 2026-12-27. Phases 1–4 implemented.

## Launch Checklist

| Item                                                          | Status         | Notes                                                                                                                                           |
| ------------------------------------------------------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| Production startup guards (`APP_ENV=production`)              | **verified**   | Refuses dev secrets, `EVAL_HOOKS_ENABLED`, `SEED_DEMO_DATA`, `ORDER_ALLOW_CLIENT_PRICES`, `PAYMENT_PROVIDER=mock` (`tests/unit/config.test.ts`) |
| Server-side pricing & empty/unknown item rejection            | **verified**   | `tests/unit/orders.test.ts`                                                                                                                     |
| Short-lived JWT + revocable refresh, reset, email verify      | **verified**   | `tests/integration/auth-lifecycle.test.ts`                                                                                                      |
| Security headers, CORS, `npm audit --omit=dev`                | **verified**   | `0` vulnerabilities; `nosniff`, `DENY`, `HSTS` in prod                                                                                          |
| Support prompt-injection & cross-user leak protection         | **verified**   | `tests/integration/support.test.ts`                                                                                                             |
| Restaurant onboarding, menus & admin verification             | **verified**   | `tests/integration/restaurant-verification.test.ts`                                                                                             |
| Admin rider creation & refund reconciliation                  | **verified**   | `tests/integration/phase2-business.test.ts`                                                                                                     |
| Road routing (`OSRM`) with haversine fallback                 | **verified**   | `tests/unit/tracking.test.ts`                                                                                                                   |
| Backup & restore (`pg_dump` -> `psql`)                        | **verified**   | `scripts/backup-restore-test.sh` restored all 12 tables                                                                                         |
| Operations runbook & Prometheus alert rules                   | **verified**   | `docs/RUNBOOK.md`, `docs/alerts.yml`                                                                                                            |
| Rider PWA (`manifest.webmanifest`, `sw.js`, notifications)    | **verified**   | Built in `dist-web/`; background GPS caveat documented                                                                                          |
| Light & dark theme, lazy-loaded map, smooth rider marker      | **verified**   | `web/src/LazyMap.tsx`, `web/src/map.tsx`, `web/src/App.tsx`                                                                                     |
| Simulator (`default`: 200/200, `burst`: 300/300)              | **verified**   | `0` double assignments, `0` capacity violations, `0.000%` errors                                                                                |
| Production Stripe API & live webhook                          | **needs you**  | Set `PAYMENT_PROVIDER=stripe`, `PAYMENT_API_KEY`, `PAYMENT_WEBHOOK_SECRET`                                                                      |
| Commercial map tile URL (`VITE_MAP_TILE_URL`)                 | **needs you**  | Set MapTiler/Stadia/Protomaps URL & attribution before prod build                                                                               |
| Transactional email sender for verification/reset             | **needs you**  | Wire SMTP/Resend/SES to `auth.service.ts` token hooks                                                                                           |
| Production secrets (`JWT_SECRET`, `ADMIN_*`, `METRICS_TOKEN`) | **needs you**  | Set in hosting environment with `APP_ENV=production`                                                                                            |
| Legal pages (Terms, Privacy Policy) & domain/TLS              | **needs you**  | Configure at reverse proxy / hosting provider                                                                                                   |
| 10,000 riders / 50,000 orders peak load test on prod DB       | **unverified** | Not yet run at 10k-rider scale                                                                                                                  |
| Docker Compose build & real Anthropic LLM key                 | **unverified** | Docker daemon not running locally; fake LLM tested                                                                                              |

## Rider PWA Background Note

Mobile browsers (iOS Safari and Android Chrome) pause JavaScript timers, geolocation `watchPosition`, and background polling when the screen is locked or the browser is backgrounded. For reliable locked-screen GPS pings and wake-up offer alerts at scale, a native Rider app (iOS/Android) is required.
