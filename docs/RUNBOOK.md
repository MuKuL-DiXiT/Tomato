# Tomato Operations Runbook

## 1. Redis Down

- **Symptoms:** `/ready` returns `503` (`redis: "error"`), rider location pings fail, dispatch worker pauses.
- **Guarantee:** Postgres remains the source of truth; no double assignment or capacity violation can occur.
- **Recovery:**
  1. Verify Redis process/managed instance health and `maxmemory-policy noeviction`.
  2. Restart Redis (`redis-server` or managed failover).
  3. BullMQ workers reconnect automatically; the dispatch sweeper (`DISPATCH_SWEEP_INTERVAL_MS`) re-queues any `READY` unassigned orders within 5 s.
  4. Online riders reappear on their next location ping (`<= 60 s`).

## 2. Postgres Down

- **Symptoms:** `/ready` returns `503` (`postgres: "error"`), order creation/status transitions return `500`/`503`.
- **Recovery:**
  1. Check primary Postgres health, disk space, and connection pool saturation (`DATABASE_POOL_MAX`).
  2. Promote read replica / restore from latest `pg_dump` or PITR snapshot if primary is unrecoverable.
  3. Run `npm run db:migrate` (safe under advisory lock) before routing traffic.
  4. Trigger `POST /api/admin/payments/reconcile` to process any `REFUND_PENDING` orders.

## 3. Payment Provider Down

- **Symptoms:** `POST /api/payments/mock/pay` or provider checkout returns `503`/`502`, orders stay `PLACED` + `UNPAID`.
- **Recovery:**
  1. Switch `PAYMENT_PROVIDER=none` if checkout initiation is failing so webhooks remain accepted when the provider recovers.
  2. Once the provider is back, replayed webhooks are safely idempotent (`payment_events.id` primary key).
  3. Run `POST /api/admin/payments/reconcile` for any cancelled orders stuck in `REFUND_PENDING`.

## 4. Safe Migrations & Rollback

- Migrations in `src/db/migrations/` are **forward-only** under an advisory lock (`src/db/migrate.ts`).
- Never edit an applied migration file.
- Rollback strategy: deploy the previous application container image (all schema additions are additive/nullable or have defaults so the N-1 binary keeps running), then write a new forward migration if schema cleanup is needed.
