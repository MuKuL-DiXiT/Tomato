---
name: frontend
description: Change the React app in web/. Covers where components go, fetching data, live tracking, loading, empty and error states, and accessibility.
---

# Frontend

## When to use

Any change under `web/`.

## Layout

- `src/pages/`: one page per role, loaded on demand by `App.tsx`.
- `src/ui.tsx`: shared states (`Loaded`, `Empty`, `ErrorNote`, `StatusTag`).
- `src/api.ts`: the only place that calls the API, except for the stream in `track.ts`.
- `src/types.ts`: response shapes, kept in step with the server's schemas by hand.
- `src/styles.css`: all styles. Colours are variables at the top.

## Rules

- Server data lives in TanStack Query. Do not copy it into `useState`.
- Wrap every query in `Loaded`, and handle the empty list yourself with `Empty`.
- After a mutation, invalidate the query. Show `mutation.error` with `ErrorNote`.
- Creating an order reuses one `Idempotency-Key` until the cart changes.
- The server decides. The offer countdown is only a display; a late accept shows the 409.
- Tracking uses `fetch`, because `EventSource` cannot send the token.
- The map is extra. Everything on it must also be there as text.

## Good, from `CustomerPage.tsx`

```tsx
<Loaded query={orders}>
  {(data) => (data.orders.length === 0 ? <Empty>Nothing yet. …</Empty> : <ul>…</ul>)}
</Loaded>
```

## Bad

```tsx
const [orders, setOrders] = useState([]);
useEffect(() => {
  fetch('/api/orders')
    .then((r) => r.json())
    .then((d) => setOrders(d.orders)); // no token
}, []);
return orders.map((o) => <div onClick={() => open(o.id)}>{o.id}</div>); // no keyboard access
```

## Checklist

- [ ] Loading, empty and error states exist and read well.
- [ ] Works with the keyboard; controls have names; status changes are announced.
- [ ] No sideways scrolling at 375 px wide.
- [ ] Tried in a browser, with the console open.

## Verify

```bash
npm run lint
npm run typecheck
npm run build:web
```

There are no automated browser tests yet. Try the flow by hand: one browser tab per role.
