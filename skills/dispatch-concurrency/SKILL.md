---
name: dispatch-concurrency
description: Change offers, assignment, capacity or anything else that several requests or jobs can do at the same moment. Covers transactions, constraints, lock order and race tests.
---

# Dispatch and concurrency

## When to use

Any change in `src/modules/dispatch`, to `riders.load`, to `orders.rider_id`, or to a status that
two callers can change at once.

## How it works

- Postgres decides, not the code. `offers_one_pending_per_order`, `offers_one_accepted_per_order`
  and `riders_load_within_capacity` hold even when the code is wrong.
- `riders.load` = assigned unfinished orders + pending offers. It moves only next to the
  conditional `UPDATE` or `INSERT` that justifies it, in the same transaction.
- A conditional `UPDATE ... WHERE status = 'PENDING' RETURNING` is the proof that this caller won.
- Lock order: order row, then offer, then rider. A transaction touches one order and at most one
  rider.
- Any job may be lost, repeated, late or run twice in parallel. The sweeper repairs what is lost.
- Time is judged by the database clock (`now()`), never by Node.

## Steps

1. Write down which two callers can collide and what each should see.
2. Put the guarantee in a constraint or a conditional write. Put the friendly error in the code.
3. Take locks in the order above, starting with `orders.lock(tx, orderId)`.
4. Enqueue jobs and publish events after the commit, never inside the transaction.
5. Add a race test (see `skills/testing`) and end it with `expectBooksBalanced()`.

## Good, from `OffersService.reject`

```ts
const rejected = await this.db.transaction(async (tx) => {
  await this.orders.lock(tx, offer.orderId);
  if (!(await this.repo.reject(tx, offerId))) return false; // someone else resolved it
  await this.riders.releaseSlot(tx, riderId); // happens exactly once
  return true;
});
```

## Bad, the same thing as check-then-act

```ts
const offer = await this.repo.findOffer(offerId);
if (offer.status === 'PENDING') {
  await this.repo.reject(this.db, offerId); // expiry may have run since the read
  await this.riders.releaseSlot(this.db, riderId); // the slot is released twice
}
```

## Checklist

- [ ] The guarantee survives if this code runs twice in parallel.
- [ ] Every load change has a matched row as its proof, in the same transaction.
- [ ] Lock order kept, no HTTP, Redis or queue call while a lock is held.
- [ ] No constraint was weakened or dropped.
- [ ] A race test fails without the change.

## Verify

```bash
npx vitest run dispatch-races dispatch-flow batching-surge
npm run simulate -- --base-url http://localhost:3000 --profile burst
```
