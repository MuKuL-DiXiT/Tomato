# Tomato: guide for contributors and AI models

Real-time food delivery dispatch for one city. When food is ready, the nearest free rider is asked
within seconds, no order goes to two riders, and the customer watches the rider on a map.

One TypeScript deployable: Fastify API, BullMQ workers, SSE tracking and a React frontend.
Postgres is the source of truth. Redis holds positions, queues, pub/sub and rate limits, and can be
lost without breaking a guarantee.

## Commands

| Command                                | What it does                                        |
| -------------------------------------- | --------------------------------------------------- |
| `docker compose up --build`            | The whole system on http://localhost:3000           |
| `docker compose up -d postgres redis`  | Only the databases, for `npm run dev`               |
| `npm run dev`                          | API and worker with reload on port 3000             |
| `npm run dev:web`                      | Frontend with hot reload on port 5173               |
| `npm run verify`                       | Format check, lint, types, tests, build. Same as CI |
| `npm run format`                       | Fix formatting                                      |
| `npm run simulate -- --base-url <url>` | Load test through the public API                    |

Tests need Docker, or `TEST_DATABASE_URL` and `TEST_REDIS_URL` pointing at servers that may be
wiped.

## Module map

```
src/main.ts, app.ts     start-up; HTTP server and shared hooks
src/container.ts        builds every service, the only place that wires modules together
src/config.ts           every environment variable
src/platform/           db, redis, errors, http helpers, metrics, rate limits
src/db/migrations/      the schema, forward-only SQL
src/eval/               test hook that creates actors, off by default
src/modules/
  auth/                 accounts, passwords, JWT
  orders/               orders, state machine, prices, idempotency, timeline
  riders/               capacity and load
  location/             positions and online state, Redis only
  dispatch/             offers, search, queue, batching, surge
  tracking/             SSE, ETA, delay reasons, admin order list
  payments/             signed webhook, mock provider
  support/              assistant, LLM adapters
web/src/                React app, one page per role
simulator/              load test
tests/                  unit, integration, helpers
```

Each module has `routes` (HTTP), `service` (rules), `repository` (SQL), `tables` and `schemas`,
where it needs them, and exports what others may use from `index.ts`.

## Invariants

1. An order has at most one pending offer, one accepted offer and one rider.
2. `riders.load` = assigned unfinished orders + pending offers, and never exceeds `capacity`.
3. An order is accepted only when paid, and a rider is assigned only once it is READY.
4. The same `Idempotency-Key` from one customer creates one order.
5. A payment event is applied at most once.
6. Dispatch runs in a worker, never inside an HTTP request. Any job may be lost or run twice.
7. A location ping never touches Postgres.
8. The support model can only read, and only what the customer asking may read.

1 to 5 are constraints in `src/db/migrations/0001_init.sql`, apart from keeping `load` exact and
the assignment itself, which are transactions in `dispatch/offers.service.ts`.

## Coding standards

- Strict TypeScript, no `any`. Validate at the edge with Zod, trust types inside.
- Rules in services, SQL in repositories, HTTP in routes.
- Import another module only through its `index.js`. ESLint enforces this.
- Throw the helpers from `platform/errors.ts`. There is one error shape.
- Money is an integer in minor units. Times are UTC. Offers expire by the database clock.
- Comments explain why. Prefer less code, and no options nobody asked for.

## Workflow

1. Read STATUS.md, then the skill for your task.
2. Plan the smallest change that does the job.
3. Change the code and add a test that fails without it.
4. Run `npm run verify`. Run the simulator too if dispatch, orders or locations changed.
5. Update STATUS.md. Add an entry to DECISIONS.md if you made a choice the owner may question.
6. Commit one thing at a time, with a message that says what changed.

Done means: `verify` passes, new behaviour has a test, `/docs` is right, STATUS.md is true, and you
ran what you say works. If something fails or was not run, write that down.

## Never

- weaken a constraint
- delete or skip a test to make it pass
- change the public contract
- add a dependency without logging why in DECISIONS.md
- commit a secret, or invent a measurement

## Which skill to read first

| Task                                      | Read                                   |
| ----------------------------------------- | -------------------------------------- |
| Offers, assignment, capacity, queue jobs  | `skills/dispatch-concurrency/SKILL.md` |
| Endpoints, fields, errors, roles          | `skills/api-changes/SKILL.md`          |
| Tables, constraints, indexes              | `skills/database-migrations/SKILL.md`  |
| Writing or fixing tests                   | `skills/testing/SKILL.md`              |
| Auth, secrets, webhook, support assistant | `skills/security/SKILL.md`             |
| Screens and styles                        | `skills/frontend/SKILL.md`             |
| Before every commit                       | `skills/code-review/SKILL.md`          |
