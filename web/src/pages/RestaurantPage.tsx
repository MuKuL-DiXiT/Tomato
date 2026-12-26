import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { api } from '../api';
import { money, shortId, time } from '../format';
import type { Order, OrderStatus, Restaurant } from '../types';
import { Empty, ErrorNote, Items, Loaded, StatusTag, VerificationBadge } from '../ui';

const GROUPS: { title: string; status: OrderStatus; empty: string }[] = [
  { title: 'New', status: 'PLACED', empty: 'No new orders.' },
  { title: 'Preparing', status: 'ACCEPTED', empty: 'Nothing on the stove.' },
  { title: 'Ready for pickup', status: 'READY', empty: 'Nothing is waiting for a rider.' },
];

export default function RestaurantPage() {
  const queries = useQueryClient();
  const [dishName, setDishName] = useState('');
  const [dishPrice, setDishPrice] = useState('');

  const profile = useQuery({
    queryKey: ['restaurant', 'me'],
    queryFn: () => api<Restaurant>('GET', '/api/restaurant/me'),
    refetchInterval: 5_000,
  });

  const orders = useQuery({
    queryKey: ['kitchen'],
    queryFn: () =>
      api<{ orders: Order[] }>('GET', '/api/orders?status=PLACED,ACCEPTED,READY&limit=200'),
    refetchInterval: 2_000,
    refetchIntervalInBackground: true,
  });

  const allOrders = useQuery({
    queryKey: ['kitchen', 'all'],
    queryFn: () => api<{ orders: Order[] }>('GET', '/api/orders?limit=200'),
    refetchInterval: 5_000,
  });

  const addDish = useMutation({
    mutationFn: () =>
      api('POST', '/api/restaurant/menu', {
        name: dishName.trim(),
        price: Math.round(Number(dishPrice) * 100),
      }),
    onSuccess: () => {
      setDishName('');
      setDishPrice('');
      void queries.invalidateQueries({ queryKey: ['restaurant', 'me'] });
    },
  });

  return (
    <>
      <Loaded query={profile}>
        {(r) => (
          <section
            className="card"
            style={{ marginBottom: '1.25rem' }}
            aria-label="Restaurant profile"
          >
            <div className="row">
              <div>
                <h1 style={{ margin: 0 }}>{r.name}</h1>
                <small>
                  {r.cuisine}
                  {r.address ? ` · ${r.address}` : ''}
                  {r.fssai_license ? ` · License: ${r.fssai_license}` : ''}
                </small>
              </div>
              <VerificationBadge status={r.verification_status} />
            </div>
            {r.verification_status === 'PENDING' && (
              <p className="note" style={{ marginTop: '0.75rem' }} role="status">
                Your restaurant is pending Admin verification. Once verified, it appears in the
                Verified filter for all customers.
              </p>
            )}
            {r.verification_status === 'REJECTED' && (
              <p className="note error" style={{ marginTop: '0.75rem' }} role="alert">
                Verification rejected: {r.rejection_reason ?? 'Please contact support.'}
              </p>
            )}
            <details style={{ marginTop: '0.75rem' }}>
              <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
                Menu ({r.menu.length} items) — Add dish
              </summary>
              <ul className="list" style={{ marginTop: '0.5rem' }}>
                {r.menu.map((m) => (
                  <li key={m.id} className="row">
                    <span>{m.name}</span>
                    <strong>{money(m.price)}</strong>
                  </li>
                ))}
              </ul>
              <form
                className="menu-draft-row"
                style={{ marginTop: '0.75rem' }}
                onSubmit={(e) => {
                  e.preventDefault();
                  addDish.mutate();
                }}
              >
                <input
                  aria-label="New dish name"
                  placeholder="New dish name"
                  value={dishName}
                  required
                  onChange={(e) => setDishName(e.target.value)}
                />
                <input
                  aria-label="Price in INR"
                  type="number"
                  min={1}
                  placeholder="Price (₹)"
                  value={dishPrice}
                  required
                  onChange={(e) => setDishPrice(e.target.value)}
                />
                <button type="submit" disabled={addDish.isPending}>
                  {addDish.isPending ? 'Adding…' : 'Add'}
                </button>
              </form>
              {addDish.error && <ErrorNote error={addDish.error} />}
            </details>
          </section>
        )}
      </Loaded>

      <Loaded query={allOrders}>
        {(all) => {
          const paidOrders = all.orders.filter((o) => o.payment_status === 'PAID');
          const revenue = paidOrders.reduce((s, o) => s + o.total, 0);
          const delivered = all.orders.filter((o) => o.status === 'DELIVERED').length;
          const active = all.orders.filter((o) =>
            ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP'].includes(o.status),
          ).length;
          return (
            <div className="kpi-grid" aria-label="Restaurant metrics">
              <div className="kpi-card">
                <span>Total orders</span>
                <strong>{all.orders.length}</strong>
              </div>
              <div className="kpi-card">
                <span>Active queue</span>
                <strong>{active}</strong>
              </div>
              <div className="kpi-card">
                <span>Delivered</span>
                <strong>{delivered}</strong>
              </div>
              <div className="kpi-card">
                <span>Paid revenue</span>
                <strong>{money(revenue)}</strong>
              </div>
            </div>
          );
        }}
      </Loaded>

      <h2>Kitchen queue</h2>
      <Loaded query={orders}>
        {(data) => (
          <div className="columns three">
            {GROUPS.map((g) => {
              // The API sends newest first; a kitchen works oldest first.
              const list = data.orders.filter((o) => o.status === g.status).reverse();
              return (
                <section key={g.status} aria-label={g.title}>
                  <h2>
                    {g.title} <small>{list.length}</small>
                  </h2>
                  {list.length === 0 ? (
                    <Empty>{g.empty}</Empty>
                  ) : (
                    <ul className="list">
                      {list.map((o) => (
                        <Ticket key={o.id} order={o} />
                      ))}
                    </ul>
                  )}
                </section>
              );
            })}
          </div>
        )}
      </Loaded>
    </>
  );
}

function Ticket({ order }: { order: Order }) {
  const queries = useQueryClient();
  const move = useMutation({
    mutationFn: (status: OrderStatus) =>
      api<Order>('POST', `/api/orders/${order.id}/status`, { status }),
    onSettled: () => queries.invalidateQueries({ queryKey: ['kitchen'] }),
  });
  const paid = order.payment_status === 'PAID';
  return (
    <li className="card">
      <div className="row">
        <span>
          <strong>{shortId(order.id)}</strong>
          <small>{time(order.created_at)}</small>
        </span>
        <StatusTag status={order.status} />
      </div>
      <Items items={order.items} />
      {order.status === 'PLACED' && !paid && <p>Waiting for payment.</p>}
      {order.status === 'READY' && (
        <p>{order.rider_id ? 'A rider is coming.' : 'Finding a rider…'}</p>
      )}
      {move.error && <ErrorNote error={move.error} />}
      {order.status !== 'READY' && (
        <div className="actions">
          {order.status === 'PLACED' ? (
            <button
              type="button"
              disabled={!paid || move.isPending}
              onClick={() => move.mutate('ACCEPTED')}
            >
              Accept
            </button>
          ) : (
            <button type="button" disabled={move.isPending} onClick={() => move.mutate('READY')}>
              Food is ready
            </button>
          )}
          <button
            type="button"
            className="quiet"
            disabled={move.isPending}
            onClick={() => move.mutate('CANCELLED')}
          >
            Cancel
          </button>
        </div>
      )}
    </li>
  );
}
