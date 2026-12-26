---
name: testing
description: Write or fix tests. Covers which level to use, how to test races against real Postgres and Redis, and what to do instead of sleeping or mocking.
---

# Testing

## When to use

Every behaviour change needs a test, and every bug fix needs one that failed before the fix.

## Levels

- `tests/unit`: pure functions (state machine, pricing, routing, ETA, delay reasons).
- `tests/integration`: a real server over real Postgres and Redis, called over HTTP.
- `npm run simulate`: the whole system under load, through the public API only.

Never mock the database or Redis to test concurrency: the lock and the constraint are what is
being tested. The language model is the one thing that is faked, through `LlmProvider`.

## Setup

With Docker running, `npm test` starts its own Postgres 16 and Redis 7. Without Docker, set
`TEST_DATABASE_URL` and `TEST_REDIS_URL` to throwaway servers. **Both get wiped**, and no other
Tomato process may use that Redis, or its worker will take the tests' jobs.

## Race test pattern

1. `startHarness()` runs no worker, so the test decides when dispatch happens.
2. Set up the state through the API (`h.readyOrder`, `h.ping`).
3. Start all competitors in one `Promise.all`.
4. Check the answers, then the final state, then `h.expectBooksBalanced()`.
5. Repeat the race in a loop when timing decides who wins.

## Good, from `dispatch-races.test.ts`

```ts
const [accepted, cancelled] = await Promise.all([
  h.accept(rider, offerId),
  h.setStatus(admin, order.id, 'CANCELLED'),
]);
expect(cancelled.status).toBe(200);
expect([200, 409]).toContain(accepted.status);
expect(await loadOf(rider)).toBe(0);
```

## Bad, the same test with a mock and a sleep

```ts
repo.accept = vi.fn().mockResolvedValue(true); // no lock, no constraint, nothing tested
await h.accept(rider, offerId);
await new Promise((r) => setTimeout(r, 2000)); // slow, and still fails on a busy machine
```

Wait for a condition with `waitFor(...)`. To make an offer overdue, change `expires_at` in the
database instead of waiting.

## Checklist

- [ ] The test fails without the change.
- [ ] No fixed sleeps, no mocked database.
- [ ] Nothing skipped, deleted or loosened to get to green.
- [ ] Passes three times in a row if it involves a race.

## Verify

```bash
npm run test:unit
npm run test:integration
```
