import { useMutation, useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api } from '../api';
import { money } from '../format';
import type { Order, Restaurant } from '../types';
import { Empty, ErrorNote, Loaded } from '../ui';

export function NewOrder({ onPlaced }: { onPlaced: (order: Order) => void }) {
  const [restaurantId, setRestaurantId] = useState('');
  const [cart, setCart] = useState<Record<string, number>>({});
  const [address, setAddress] = useState('');
  // One key per cart: pressing the button twice, or again after a timeout, cannot order twice.
  const attempt = useRef({ cart: '', key: '' });

  const restaurants = useQuery({
    queryKey: ['restaurants'],
    queryFn: () => api<{ restaurants: Restaurant[] }>('GET', '/api/restaurants'),
    staleTime: 60_000,
  });
  const place = useMutation({
    mutationFn: () => {
      const body = {
        restaurant_id: restaurantId,
        items: Object.entries(cart)
          .filter(([, quantity]) => quantity > 0)
          .map(([menu_item_id, quantity]) => ({ menu_item_id, quantity })),
        ...(address.trim() ? { drop_address: address.trim() } : {}),
      };
      const fingerprint = JSON.stringify(body);
      if (attempt.current.cart !== fingerprint) {
        attempt.current = { cart: fingerprint, key: crypto.randomUUID() };
      }
      return api<Order>('POST', '/api/orders', body, { 'idempotency-key': attempt.current.key });
    },
    onSuccess: (order) => {
      attempt.current = { cart: '', key: '' };
      onPlaced(order);
    },
  });

  const change = (id: string, by: number) =>
    setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + by) }));

  return (
    <section aria-labelledby="new-order">
      <h2 id="new-order">Order food</h2>
      <Loaded query={restaurants}>
        {({ restaurants: all }) => {
          const withMenu = all.filter((r) => r.menu.length > 0);
          const chosen = withMenu.find((r) => r.id === restaurantId);
          const total = (chosen?.menu ?? []).reduce(
            (sum, item) => sum + item.price * (cart[item.id] ?? 0),
            0,
          );
          if (withMenu.length === 0) return <Empty>No restaurant is open right now.</Empty>;
          return (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                place.mutate();
              }}
            >
              <label>
                Restaurant
                <select
                  value={restaurantId}
                  onChange={(e) => {
                    setRestaurantId(e.target.value);
                    setCart({});
                  }}
                >
                  <option value="">Choose one</option>
                  {withMenu.map((r) => (
                    <option key={r.id} value={r.id}>
                      {r.name}
                    </option>
                  ))}
                </select>
              </label>
              {chosen && (
                <>
                  <ul className="list">
                    {chosen.menu.map((item) => (
                      <li key={item.id} className="row">
                        <span>
                          <strong>{item.name}</strong>
                          <small>{money(item.price)}</small>
                        </span>
                        <span className="stepper">
                          <button
                            type="button"
                            className="quiet"
                            aria-label={`Remove one ${item.name}`}
                            disabled={!cart[item.id]}
                            onClick={() => change(item.id, -1)}
                          >
                            −
                          </button>
                          <output aria-label={`${item.name} in cart`}>{cart[item.id] ?? 0}</output>
                          <button
                            type="button"
                            className="quiet"
                            aria-label={`Add one ${item.name}`}
                            onClick={() => change(item.id, 1)}
                          >
                            +
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <label>
                    Delivery address (optional)
                    <input
                      value={address}
                      maxLength={500}
                      autoComplete="street-address"
                      onChange={(e) => setAddress(e.target.value)}
                    />
                  </label>
                </>
              )}
              {place.error && <ErrorNote error={place.error} />}
              <button type="submit" disabled={total === 0 || place.isPending}>
                {place.isPending
                  ? 'Placing order…'
                  : total === 0
                    ? 'Choose something first'
                    : `Place order, ${money(total)}`}
              </button>
            </form>
          );
        }}
      </Loaded>
    </section>
  );
}
