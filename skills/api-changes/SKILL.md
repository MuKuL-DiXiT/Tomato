---
name: api-changes
description: Add or change an HTTP endpoint, request field, response field, error code or role check without breaking the public contract. Covers Zod schemas, OpenAPI, auth and errors.
---

# API changes

## When to use

Any edit to a `*.routes.ts` or `*.schemas.ts` file.

## The contract is fixed

The endpoints listed under "Contract" in README.md are used by others. Never rename, remove or
retype their paths, fields or status codes. `GET /api/riders/:id/offers` returns exactly
`offer_id` and `order_id`; richer data goes on `/board`. New optional fields and new endpoints
are fine.

## Steps

1. Schema first, in `<module>.schemas.ts`. It validates, types and documents at once.
2. Request bodies are lenient: accept common aliases with `withAliases`, require only what is
   needed.
3. Route in `<module>.routes.ts`: `requireRole(...)` in `onRequest`, `requireSelf` when the path
   holds the caller's own id, `response` with `...errors(...)` for every error it can give.
4. Business rules in the service. Ownership of an order is `orders.getFor(actor, id)`.
5. Throw `AppError` through the helpers in `src/platform/errors.ts`. Never build an error body.
6. Mirror a changed response in `web/src/types.ts` if a screen uses it.

Status codes: 400 invalid, 401 no or bad token, 403 not yours or wrong role, 404 unknown,
409 wrong state, 422 valid but refused, 429 too many.

## Good, from `orders.routes.ts`

```ts
onRequest: requireRole(),
schema: { params: idParams, response: { 200: orderOut, ...errors(400, 401, 403, 404) } },
},
async (req) => toView(await orders.getFor(actorOf(req), req.params.id)),
```

## Bad, the same route without them

```ts
async (req, reply) => {
  const order = await orders.get(req.params.id); // anyone can read any order
  if (!order) return reply.status(404).send({ message: 'not found' }); // second error shape
  return order; // leaks internal columns, missing from /docs
};
```

## Checklist

- [ ] Contract paths, fields and codes are unchanged.
- [ ] Role and ownership are both checked, with a test for each.
- [ ] Every possible error status is in `response`.
- [ ] The endpoint shows up correctly in `/docs`.

## Verify

```bash
npx vitest run platform orders
```
