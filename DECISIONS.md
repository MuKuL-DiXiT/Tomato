# Decisions

My decision log. Every entry was drafted while the base was built and waits for my review. I change
the status after reviewing.

## 1. Tomato.com is this repository

**Context.** The brief ended with "in tomato.com only". It could mean a domain, a brand or this folder.

**Options.** Keep all work inside this repository; or build for the domain tomato.com.

**Choice.** I chose to keep all work inside this repository because nothing in the brief needs a domain, and it is the reading that touches nothing else.

**Trade-off.** No domain, DNS or hosting is set up.

**I would revisit this when** I actually want to deploy to a domain.

**Status: pending my review**

## 2. One deployable with modules

**Context.** I need an API, a worker, live tracking and a frontend.

**Options.** One image with modules; or separate services.

**Choice.** I chose one image, with `PROCESS_ROLE` to split API and worker, because one codebase is easier to run and change, and the parts can still be scaled apart.

**Trade-off.** A bad release affects every part at once.

**I would revisit this when** one module needs its own release rhythm or a different team.

**Status: pending my review**

## 3. Postgres holds every guarantee

**Context.** No order may go to two riders, even when jobs repeat or processes crash.

**Options.** Constraints and transactions in Postgres; or locks in Redis.

**Choice.** I chose Postgres because a constraint still holds when the code is wrong. A Redis lock can expire while its owner is still working.

**Trade-off.** Each accept waits for a row lock on its order.

**I would revisit this when** accepts become slow because of lock waits, which the metrics would show.

**Status: pending my review**

## 4. A pending offer already takes a slot

**Context.** A rider with one free slot could be offered three orders and accept all of them.

**Options.** Count offers in `riders.load`; or check only at accept.

**Choice.** I chose to count pending offers because then an offer the rider sees can always be accepted.

**Trade-off.** A rider who ignores offers blocks a slot for 30 seconds.

**I would revisit this when** riders ignore many offers.

**Status: pending my review**

## 5. No outbox table; a sweeper repairs

**Context.** A process can crash after saving an order and before queueing the job.

**Options.** A sweeper that looks for forgotten orders every 5 seconds; or a transactional outbox.

**Choice.** I chose the sweeper because the orders table already says who is waiting, so a second list is not needed.

**Trade-off.** After a crash an order can wait a few seconds longer.

**I would revisit this when** events have to reach other systems.

**Status: pending my review**

## 6. Positions live only in Redis

**Context.** Riders report a position every 5 seconds.

**Options.** Redis only; or also store history in Postgres.

**Choice.** I chose Redis only because dispatch and tracking need just the latest position, and it keeps the database free for orders.

**Trade-off.** There is no history of routes, and after losing Redis positions come back only with the next ping.

**I would revisit this when** I need route history for disputes or analysis.

**Status: pending my review**

## 7. Nearest first, widening search

**Context.** The nearest rider may be busy, or nobody may be close.

**Options.** Ask one rider at a time, widening from 5 to 25 km; or offer to many riders at once.

**Choice.** I chose one at a time because it is fair and simple, and nobody loses a race after accepting.

**Trade-off.** A rider who does not react costs 30 seconds.

**I would revisit this when** time to assign is too long because offers expire.

**Status: pending my review**

## 8. Batching only before pickup

**Context.** A rider with two slots can carry two orders if they fit together.

**Options.** Batch only when nothing is picked up yet, with pickups within 2 km, drops within 4 km and at most 4 km extra; or batch at any time.

**Choice.** I chose to batch only before pickup because food that is already on the way should not wait. An idle rider is preferred, except in a surge.

**Trade-off.** Some useful combinations are missed. A pickup at the very moment of an offer can still be batched.

**I would revisit this when** I have real data about detours and late orders.

**Status: pending my review**

## 9. Surge is calculated, not stored

**Context.** Surge means more orders are waiting than there are free slots.

**Options.** Calculate it from live data, reused for one second; or switch it on and off with a stored flag.

**Choice.** I chose to calculate it because a flag can get stuck. In a surge the radius doubles and batching goes first.

**Trade-off.** It can switch back and forth near the limit.

**I would revisit this when** the switching bothers riders or customers.

**Status: pending my review**

## 10. Lenient request bodies

**Context.** The brief fixes the endpoints but not every request body.

**Options.** Require only what is needed and accept common aliases; or strict bodies.

**Choice.** I chose lenient bodies because an unknown client should not fail over a field name. They are documented in `/docs` and the README.

**Trade-off.** A typo in an optional field goes unnoticed.

**I would revisit this when** all clients are under my control.

**Status: pending my review**

## 11. Client prices are accepted for unknown items

**Context.** An order can hold items that are not on the menu, for example from test clients.

**Options.** Use the menu price, and the client's price only for unknown items; or refuse unknown items.

**Choice.** I chose to accept them, switchable with `ORDER_ALLOW_CLIENT_PRICES`, so that clients without a menu work.

**Trade-off.** While it is on, a customer can invent a cheap item. It must be off in production.

**I would revisit this when** I open the system to real customers.

**Status: pending my review**

## 12. Payment first, then the restaurant accepts

**Context.** The brief does not say when payment happens.

**Options.** The webhook marks the order paid, then the restaurant accepts; or accept first, pay later.

**Choice.** I chose payment first because a kitchen should not cook unpaid food.

**Trade-off.** An order waits in the queue until it is paid.

**I would revisit this when** I offer cash on delivery.

**Status: pending my review**

## 13. A replayed webhook gets 200

**Context.** Payment providers send an event again until they get a success.

**Options.** 200 with `duplicate: true`; or 409.

**Choice.** I chose 200 because an error would make the provider retry forever. The code is one setting, `PAYMENT_DUPLICATE_STATUS_CODE`.

**Trade-off.** A caller must read the body to notice the replay.

**I would revisit this when** my provider expects something else.

**Status: pending my review**

## 14. Rejected payment events are not stored

**Context.** An event can have a wrong amount or an unknown or cancelled order.

**Options.** Answer with an error and store nothing; or store it as handled.

**Choice.** I chose to store nothing because the provider's retry is then judged again. Money for a cancelled order gives 409.

**Trade-off.** Such a payment must be refunded by hand and is visible only in the logs.

**I would revisit this when** this happens often enough to need a list.

**Status: pending my review**

## 15. Refunds are only marked

**Context.** A paid order can be cancelled.

**Options.** Mark it `REFUND_PENDING`; or call a refund API.

**Choice.** I chose to mark it because there is no real provider yet.

**Trade-off.** Someone has to do the refund.

**I would revisit this when** I connect a real payment provider.

**Status: pending my review**

## 16. 403 for someone else's order

**Context.** A user can ask for an order that is not theirs.

**Options.** 403; or 404, which hides that it exists.

**Choice.** I chose 403 because it is clearer, and order ids are random and cannot be guessed.

**Trade-off.** A caller can tell that an id exists.

**I would revisit this when** order ids become guessable.

**Status: pending my review**

## 17. 409 for a wrong step, 403 for a wrong role

**Context.** A status change can fail for two reasons.

**Options.** 409 when the step is not possible from here, 403 when it belongs to another role; or one code for both.

**Choice.** I chose two codes because the client should react differently. Repeating the current status is also a 409.

**Trade-off.** The rule takes a moment to understand.

**I would revisit this when** a client struggles with it.

**Status: pending my review**

## 18. Only customers can register

**Context.** Restaurants and riders need checks before they start.

**Options.** Customers register, the rest is created by seeding; or open registration for everyone.

**Choice.** I chose customers only because an unchecked rider could take real orders.

**Trade-off.** There is no screen to add a restaurant or a rider yet.

**I would revisit this when** I build that screen for admins.

**Status: pending my review**

## 19. Simple tokens for 24 hours

**Context.** Every request must show who is asking.

**Options.** Signed tokens that are not stored; or sessions in the database.

**Choice.** I chose signed tokens because every process can check them without a lookup.

**Trade-off.** A stolen token works until it expires.

**I would revisit this when** I need to sign someone out at once.

**Status: pending my review**

## 20. The eval endpoint has no login

**Context.** `POST /api/eval/actors` creates test users and their tokens.

**Options.** No login, off by default; or admin only.

**Choice.** I chose no login because the contract shows none. It is off unless `EVAL_HOOKS_ENABLED=true`. The compose file turns it on, because it is for local use and evaluation.

**Trade-off.** If it is on, anyone who reaches the server gets tokens.

**I would revisit this when** the evaluation is over; then compose should turn it off.

**Status: pending my review**

## 21. The support model explains, the database decides

**Context.** A language model can be wrong or be talked into things.

**Options.** Check its answer against the database and fall back to a fixed text; or trust the model.

**Choice.** I chose to check because a customer must never be told something false about their order. The tools only read and check ownership each time.

**Trade-off.** A good answer is sometimes replaced by a plainer one.

**I would revisit this when** I see how often that happens in `support_answers_total`.

**Status: pending my review**

## 22. Claude for the support assistant, fake by default

**Context.** The assistant needs a model, but the system must run without an account.

**Options.** A fake by default and Anthropic behind an interface; or a real model always.

**Choice.** I chose Claude Opus 5.6 as the default real model, with low effort, and a fallback model when a request is refused. Changing it means one setting or one new adapter.

**Trade-off.** Opus 5.6 requires 30-day data retention at Anthropic. The real API has not been called yet.

**I would revisit this when** cost, privacy rules or answer quality call for another model.

**Status: pending my review**

## 23. Rate limits fail open

**Context.** Redis can be unavailable for a moment.

**Options.** Let requests through; or refuse them.

**Choice.** I chose to let them through because a broken limiter should not stop deliveries. It is a small own implementation, because a plugin would not save much.

**Trade-off.** There is no protection while Redis is down.

**I would revisit this when** the system is attacked.

**Status: pending my review**

## 24. Plain SQL migrations with a small own runner

**Context.** The schema relies on partial indexes and checks.

**Options.** SQL files and a runner of about 60 lines; or Drizzle's migration tool.

**Choice.** I chose SQL files because the constraints are the heart of the system and should be readable as they are.

**Trade-off.** I maintain the runner. It cannot create indexes concurrently yet.

**I would revisit this when** a large table needs an index without blocking.

**Status: pending my review**

## 25. Dependencies beyond the brief

**Context.** The brief names most of the stack.

**Options.** Add a few small, maintained packages; or write everything myself.

**Choice.** I chose `jose` for tokens, `@prometheus-io/client` for metrics (the successor of the deprecated `prom-client`), and `@anthropic-ai/sdk` for the assistant. Passwords use `scrypt`, which is part of Node.

**Trade-off.** Three more packages to update.

**I would revisit this when** one of them is no longer maintained.

**Status: pending my review**

## 26. The frontend keeps the sign-in per tab

**Context.** I want to show all four roles side by side.

**Options.** `sessionStorage`, one sign-in per tab; or one sign-in for the whole browser.

**Choice.** I chose one per tab because a demo then needs only one browser, and closing the tab signs out.

**Trade-off.** Customers must sign in again in every new tab.

**I would revisit this when** real customers use it.

**Status: pending my review**

## 27. `lucide-react` for frontend iconography

**Context.** The UI needs consistent, accessible icons across all four role applications.

**Options.** Hand-author inline SVGs for every action; or add `lucide-react`.

**Choice.** I chose `lucide-react` because it is tree-shakeable, dependency-free, and gives consistent stroke icons across navigation, maps, carts, and status indicators.

**Trade-off.** One additional frontend dependency.

**I would revisit this when** bundle size constraints require custom icon sprites.

**Status: pending my review**
