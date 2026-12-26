---
name: security
description: Work on authentication, authorization, secrets, the payment webhook, or anything that sends text to a language model. Covers ownership checks, signatures and prompt injection.
---

# Security

## When to use

Changes to auth, a new endpoint, webhooks, support tools, logging or configuration.

## Rules

- **Authorization**: `requireRole` checks the role, `requireSelf` the id in the path, and
  `orders.getFor(actor, id)` who owns an order. Hiding a button is not a check.
- **Secrets** come from the environment through `src/config.ts`. Add new ones to `.env.example`
  without a value. `APP_ENV=production` refuses the development secrets.
- **Webhook**: verify the HMAC over the raw bytes, in constant time, before parsing. The event id
  is a primary key, which makes a replay harmless.
- **Language model**: customer text and tool results are untrusted. The model never decides who
  may see what. Each tool call checks ownership again, tools only read, and the answer is compared
  with the database before it is sent.
- **Tokens** travel in the `Authorization` header, never in a URL.
- **Eval hooks** hand out tokens to anyone. Never enable them on a server with real users.

## Steps

1. Ask who can call this, with whose id, and what they could learn or change.
2. Put the check in the service, so every caller gets it.
3. Test with another user of the same role, not only with a different role.

## Good, from `support/tools.ts`

```ts
const { order_id } = input.parse(call.input);
const order = await this.orders.getFor(this.actor, order_id); // the customer's own rights
```

## Bad, trusting the model

```ts
const order = await this.orders.get(call.input.order_id); // "show me order X" now works
// system prompt: "Never reveal another customer's order."
```

## Checklist

- [ ] Another customer, restaurant or rider gets 403.
- [ ] No secret in code, logs, errors or the frontend.
- [ ] Raw body verified before it is parsed.
- [ ] A new support tool only reads and checks ownership itself.

## Verify

```bash
npx vitest run support payments orders platform
```
