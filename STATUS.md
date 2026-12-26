# Status

Last updated: 2026-12-26. All phases of the first build are in place.

## Done

- Accounts and roles, orders with state machine and idempotency, signed payment webhook
- Rider positions, queue-driven dispatch, batching, surge, rate limits
- Live tracking over SSE, ETA, delay reasons, support assistant with checked answers
- Screens for customer, restaurant, rider and admin
- Dockerfile, compose file, CI workflow, simulator, skills and documentation

## What was run

| Check                                                        | Result                                         |
| ------------------------------------------------------------ | ---------------------------------------------- |
| `npm run verify` from a clean checkout                       | Passed: 54 unit and 83 integration tests       |
| Simulator, default and burst, from a clean checkout          | Passed, numbers in README.md                   |
| One order through the customer, restaurant and rider screens | Worked by hand in a browser, no console errors |
| Admin overview, and two screens at 375 px wide               | Looked at by hand                              |

These ran on macOS with Node 22, Postgres 14.23 and Redis 8.8, not in Docker.

## Not verified

- **Docker**: the image was never built and `docker compose up` never ran, because Docker was not
  running. `docker compose config` accepts the file, and the same build with production
  dependencies ran as separate API and worker processes without Docker.
- Tests in their default mode, which starts Postgres 16 and Redis 7 in Docker.
- The CI workflow. The repository has never been pushed.
- The real Anthropic API. The adapter was only tested against a local stub.
- 50,000 orders a day over hours, and 10,000 riders.
- Screen readers. Lint checks the basics of accessibility, nobody has listened to it.

## Known problems

- A rider app that dies still counts as online for 60 s, and each order offered to it loses 30 s.
- A payment that arrives for a cancelled order is refused with 409 and must be refunded by hand.
- An order offered for batching at the very moment the rider picks up can still be added.
- The frontend has no automated tests.
- Cancel buttons for customers and restaurants act at once, without asking.
- The delay reason on the tracking stream is only in the first event; later changes do not update it.

## What the owner must do before going live

1. Set real values for `JWT_SECRET`, `PAYMENT_WEBHOOK_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` and
   `METRICS_TOKEN`, with `APP_ENV=production`.
2. Turn off `EVAL_HOOKS_ENABLED`, `SEED_DEMO_DATA` and `ORDER_ALLOW_CLIENT_PRICES`, and set
   `PAYMENT_PROVIDER=none`. The compose file turns the first two **on**.
3. Connect a payment provider to `/api/payments/webhook`.
4. For real support answers: `LLM_PROVIDER=anthropic` and `LLM_API_KEY`. Claude Opus 5.6 requires
   30-day data retention.
5. Choose a map tile provider for real traffic; the address is in `web/src/map.tsx`.
6. Review DECISIONS.md. Every entry is pending.

## Next tasks, in order

1. Run `docker compose up --build`, then the simulator against it, and fix what it finds.
2. Push, and get CI green.
3. Browser tests for the main flow of each role.
4. Try the real model and look at how often answers fall back to the template.
5. Notice dead rider apps sooner, for example after three missed pings.
6. Admin screens for restaurants, riders and menus.
7. Refunds through the payment provider.
8. A longer load test with 10,000 riders.
