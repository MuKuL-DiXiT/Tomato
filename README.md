# Tomato

Real-time food delivery dispatch for one city. When food is ready, the nearest free rider is asked
to take it. No order goes to two riders, no rider gets more than they can carry, and the customer
watches the rider move on a map with an arrival time.

The design target is 50,000 orders a day. That is a target, not a measurement; see
[Simulator results](#simulator-results) for what was measured.

## Quick start

```bash
docker compose up --build
```

Open http://localhost:3000. No external account is needed. The API docs are at
http://localhost:3000/docs.

| Role       | Email                                            | Password          |
| ---------- | ------------------------------------------------ | ----------------- |
| Customer   | `customer@demo.test`                             | `demo-pass-1234`  |
| Restaurant | `restaurant1@demo.test`, `restaurant2@demo.test` | `demo-pass-1234`  |
| Rider      | `rider1@demo.test` to `rider3@demo.test`         | `demo-pass-1234`  |
| Admin      | `admin@demo.test`                                | `demo-admin-1234` |

Each browser tab keeps its own sign-in, so open one tab per role. Then: the customer orders and
pays, the restaurant accepts and presses "Food is ready", the rider goes online, accepts, and the
simulated ride starts.

### Without Docker for the app

Node 22 is needed.

```bash
npm ci
docker compose up -d postgres redis
cp .env.example .env
npm run dev
npm run dev:web
```

The last two run side by side. The frontend is then on http://localhost:5173. Set
`SEED_DEMO_DATA=true`, `ADMIN_EMAIL` and `ADMIN_PASSWORD` in `.env` for the accounts above.

## Architecture

```mermaid
flowchart LR
  web["React app<br/>4 roles"] -->|"HTTP, SSE"| api
  pay["Payment provider<br/>(mock by default)"] -->|signed webhook| api
  subgraph image["One image, PROCESS_ROLE = api, worker or all"]
    api["Fastify API"]
    worker["Dispatch worker"]
  end
  api -->|"orders, offers, payments"| pg[("Postgres<br/>source of truth")]
  worker -->|"offers, assignment"| pg
  api -->|"positions, pub/sub, rate limits"| redis[("Redis")]
  api -->|jobs| redis
  redis -->|jobs| worker
  worker -->|"nearest riders, pub/sub"| redis
  api -.->|"support questions"| llm["Language model<br/>(fake by default)"]
```

From ready to assigned:

```mermaid
sequenceDiagram
  participant R as Restaurant
  participant A as API
  participant Q as Queue
  participant W as Worker
  participant P as Postgres
  participant D as Rider
  R->>A: status READY
  A->>P: update order
  A->>Q: find-rider
  Q->>W: find-rider
  W->>P: one transaction: lock order, reserve slot, insert offer
  D->>A: accept offer
  A->>P: one transaction: lock order, accept offer, assign rider
  Note over W,P: If nobody accepts in 30 s the offer expires and the next rider is asked
```

The code is split into modules that talk through service interfaces; [AGENTS.md](AGENTS.md) has the
map and the rules.

## Questions this design answers

**How is double assignment prevented?** By Postgres, in three layers. Partial unique indexes allow
one pending and one accepted offer per order. A `CHECK (load BETWEEN 0 AND capacity)` on the rider
row makes overfilling impossible. Every accept is a transaction that locks the order and changes
the offer only `WHERE status = 'PENDING' AND expires_at > now()`, so one caller wins and everyone
else matches no row. Queue jobs can be lost or run twice without breaking this.

**What happens on a late accept?** The rider gets `409 OFFER_EXPIRED` and nothing changes. The
database clock decides, so this holds even if the expiry job has not run yet. The slot is given back
once and the next nearest rider is asked. If the accept arrives in time, the expiry job finds
nothing left to do. Repeating a successful accept succeeds again.

**How do location writes scale to 10,000 riders?** A ping every 5 seconds from 10,000 riders is
2,000 writes a second. A ping never touches Postgres. It is one Redis round trip that overwrites
the rider's last position, so the data does not grow with time. The API processes keep no state and
can be multiplied. If one Redis were not enough, positions could be split by city zone, because a
search only looks around one restaurant. 10,000 riders have not been tested.

## API

Every endpoint with its schemas is at `/docs`. Send `Authorization: Bearer <token>`. Every error
looks like this:

```json
{ "error": { "code": "OFFER_EXPIRED", "message": "...", "details": null, "request_id": "..." } }
```

### Contract

| Endpoint                                      | Who             | Notes                                                          |
| --------------------------------------------- | --------------- | -------------------------------------------------------------- |
| `POST /api/orders`                            | customer        | `Idempotency-Key` header required                              |
| `GET /api/orders/:id`                         | parties, admin  |                                                                |
| `POST /api/orders/:id/status`                 | see below       | `{"status": "ACCEPTED"}`                                       |
| `GET /api/orders/:id/track`                   | parties, admin  | SSE                                                            |
| `POST /api/riders/:id/location`               | that rider      | `{"lat", "lng"}`, the first ping puts the rider online         |
| `GET /api/riders/:id/offers`                  | that rider      | `{"offers": [{"offer_id", "order_id"}]}`                       |
| `POST /api/riders/:id/offers/:offerId/accept` | that rider      | no body                                                        |
| `POST /api/payments/webhook`                  | signature       | a replay answers 200 with `"duplicate": true` and does nothing |
| `POST /api/support/ask`                       | customer, admin | `{"order_id"?, "question"?}`                                   |
| `POST /api/eval/actors`                       | anyone          | only when `EVAL_HOOKS_ENABLED=true`                            |

Bodies are lenient. The smallest order is `{"restaurant_id": "<uuid>"}`. Useful optional fields are
`items: [{"menu_item_id" or "name", "quantity", "price"}]`, `drop: {"lat", "lng"}`, `drop_address`
and `total`. Common aliases such as `latitude` or `qty` are accepted. Money is in minor units.

Order steps: `PLACED -> ACCEPTED -> READY -> PICKED_UP -> DELIVERED`. The restaurant does the first
two, and can accept only once the order is paid. The assigned rider does the last two. A customer
can cancel while PLACED, the restaurant until READY, an admin until PICKED_UP. Any other step is a
409, a step that belongs to another role a 403.

### Additions

| Endpoint                                                                      | Purpose                                |
| ----------------------------------------------------------------------------- | -------------------------------------- |
| `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me`         | Accounts. Only customers can register  |
| `GET /api/restaurants`                                                        | Restaurants with menus                 |
| `GET /api/orders?status=&limit=`                                              | The caller's own orders                |
| `GET /api/orders/:id/timeline`                                                | Everything that happened to an order   |
| `POST /api/payments/mock/pay`                                                 | Pay through the mock provider          |
| `GET /api/riders/:id`, `GET /api/riders/:id/board`                            | Load; offers, orders and ordered stops |
| `POST /api/riders/:id/offline`, `POST /api/riders/:id/offers/:offerId/reject` | Go offline; turn an offer down         |
| `GET /api/admin/dispatch`, `GET /api/admin/orders`                            | Surge, riders and stats; delay reasons |
| `GET /health`, `GET /ready`, `GET /metrics`                                   | Operations                             |

### SSE events on `/track`

| Event      | Data                                                                                      |
| ---------- | ----------------------------------------------------------------------------------------- |
| `snapshot` | `{order, status, rider_location, delay_reason, eta_seconds, eta_at}`, once per connection |
| `status`   | `{status, order}` on every change, including assignment                                   |
| `location` | `{rider_id, lat, lng, recorded_at, online}` on every ping                                 |
| `eta`      | `{eta_seconds, eta_at}`, at most every 5 s while the rider moves                          |

A `: heartbeat` comment comes every 15 s. The stream ends after DELIVERED or CANCELLED. After a
reconnect the new `snapshot` holds the current state. `EventSource` cannot send the token, so use
`fetch` and read the body, as [web/src/track.ts](web/src/track.ts) does.

### Signing a webhook

`X-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`. The timestamp may
be 300 s off. For the compose setup:

```bash
BODY='{"id":"evt_1","type":"payment.succeeded","data":{"order_id":"<order id>","amount":37800}}'; T=$(date +%s); SIG=$(printf '%s.%s' "$T" "$BODY" | openssl dgst -sha256 -hmac whsec_aiopen_r2_test | sed 's/.* //'); curl -X POST localhost:3000/api/payments/webhook -H 'content-type: application/json' -H "X-Signature: t=$T,v1=$SIG" -d "$BODY"
```

## Configuration

Every variable has a local default. [.env.example](.env.example) lists all of them with comments.
These matter for a deployment:

| Variable                                   | Default                          | Meaning                                                |
| ------------------------------------------ | -------------------------------- | ------------------------------------------------------ |
| `APP_ENV`                                  | `local`                          | `production` refuses to start with development secrets |
| `PROCESS_ROLE`                             | `all`                            | `api`, `worker` or `all`                               |
| `DATABASE_URL`, `REDIS_URL`                | local ports                      | Redis needs `maxmemory-policy noeviction`              |
| `JWT_SECRET`                               | development value                | At least 32 characters                                 |
| `PAYMENT_WEBHOOK_SECRET`                   | development value                | Compose uses `whsec_aiopen_r2_test`                    |
| `PAYMENT_PROVIDER`                         | `mock`                           | `none` turns the test payment off                      |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`            | empty                            | Creates the first admin                                |
| `SEED_DEMO_DATA`                           | `false`                          | Demo accounts. Compose turns this on                   |
| `EVAL_HOOKS_ENABLED`                       | `false`                          | Gives anyone tokens. Compose turns this on             |
| `ORDER_ALLOW_CLIENT_PRICES`                | `true`                           | Accept the client's price for items not on the menu    |
| `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL` | `fake`, empty, `claude-opus-5-6` | `anthropic` uses a real model                          |
| `METRICS_TOKEN`                            | empty                            | Protects `/metrics`                                    |
| `TRUST_PROXY_HOPS`                         | `0`                              | Number of proxies in front, for rate limits by IP      |

## Tests and simulator

```bash
npm run verify
```

This is the format check, lint, types, unit and integration tests, and the build. The tests start
their own Postgres and Redis in Docker. Without Docker, set `TEST_DATABASE_URL` (the name must
contain "test") and `TEST_REDIS_URL` to servers that may be wiped.

The simulator uses the public API only, against a server with `EVAL_HOOKS_ENABLED=true`:

```bash
npm run simulate -- --base-url http://localhost:3000
npm run simulate -- --base-url http://localhost:3000 --profile burst
```

It moves riders, places, pays and delivers orders, repeats some requests on purpose, and ends with
a non-zero exit code if an order is assigned twice, a rider is over capacity or an order is stuck.

### Simulator results

Measured on 2026-12-26 on an Apple M1 laptop with 8 GB, from a clean checkout, with one API process,
one worker, Postgres 14.23, Redis 8.8 and the simulator all on that machine, without Docker:

|                           | Default                        | Burst                           |
| ------------------------- | ------------------------------ | ------------------------------- |
| Load                      | 100 riders, 200 orders in 60 s | 100 riders, 300 orders in 120 s |
| Delivered                 | 200 of 200                     | 300 of 300                      |
| Double assignments        | 0                              | 0                               |
| Capacity violations       | 0                              | 0                               |
| Stuck orders              | 0                              | 0                               |
| Time to assign, p50       | 1.40 s                         | 1.39 s                          |
| Time to assign, p95       | 2.72 s                         | 3.16 s                          |
| HTTP requests             | 27,144                         | 42,952                          |
| HTTP latency, p50 and p95 | 2.68 ms, 6.00 ms               | 2.84 ms, 6.59 ms                |
| Error rate                | 0.000 %                        | 0.000 %                         |

Time to assign runs from READY to accepted and includes 0.1 to 1.5 s in which a simulated rider
"thinks". Simulated riders reject 5 % of offers and ignore 3 %. They ride faster than real ones, so
that a run ends in minutes. One earlier burst run had a p95 of 32 s: it started right after another
run whose riders still counted as online, so many offers had to expire first. The simulator now
signs its riders off at the end. The same can happen with real riders; see
[Limitations](#limitations).

## Deployment

1. Provide Postgres 16 and Redis 7 with persistence and `maxmemory-policy noeviction`.
2. Build the image: `docker build -t tomato .`
3. Set `APP_ENV=production`, `DATABASE_URL`, `REDIS_URL`, `JWT_SECRET` (`openssl rand -hex 32`),
   `PAYMENT_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and `METRICS_TOKEN`. Leave
   `EVAL_HOOKS_ENABLED` and `SEED_DEMO_DATA` off, and set `PAYMENT_PROVIDER=none` and
   `ORDER_ALLOW_CLIENT_PRICES=false`.
4. Run one or more containers with `PROCESS_ROLE=api` and one or more with `PROCESS_ROLE=worker`.
   A small setup can use a single container with `all`. Migrations run at start, behind a lock.
5. Put a proxy with HTTPS in front, set `TRUST_PROXY_HOPS`, and turn off response buffering and
   short timeouts for `/api/orders/*/track`.
6. Use `/ready` as the health check, and point your payment provider at `/api/payments/webhook`.

## Limitations

- An app that stops without going offline still counts as online for 60 s. An order offered to that
  rider waits for the offer to expire, 30 s, before the next rider is asked. Mobile browsers also
  pause background GPS and polling when the screen is locked; high-volume fleets need a native
  rider app.
- When `ROUTING_PROVIDER=haversine` (default) or OSRM is unreachable, distances fall back to
  straight lines times `ROAD_FACTOR` (1.3).
- Production map tiles require setting `VITE_MAP_TILE_URL` and `VITE_MAP_ATTRIBUTION` (defaults to
  public OpenStreetMap tiles for local development).
- Transactional email sending for verification/reset tokens is not wired to an SMTP provider yet.
- One city, one currency (`CITY_LAT`, `CITY_LNG`, `CURRENCY`).

[STATUS.md](STATUS.md) holds the launch checklist and verification status.
[DECISIONS.md](DECISIONS.md) explains why things are the way they are, and
[docs/RUNBOOK.md](docs/RUNBOOK.md) covers incident recovery.
