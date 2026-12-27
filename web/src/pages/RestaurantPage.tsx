import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search } from 'lucide-react';
import { useState } from 'react';
import { api } from '../api';
import { money, shortId, time } from '../format';
import type { Order, OrderStatus, Restaurant } from '../types';
import {
  Button,
  Dialog,
  Empty,
  ErrorNote,
  Items,
  Loaded,
  SegmentedControl,
  Sheet,
  StatusTag,
  VerificationBadge,
} from '../ui';

const GROUPS: { title: string; status: OrderStatus; empty: string }[] = [
  { title: 'New', status: 'PLACED', empty: 'No new orders.' },
  { title: 'Preparing', status: 'ACCEPTED', empty: 'Nothing on the stove.' },
  { title: 'Ready for pickup', status: 'READY', empty: 'Nothing waiting for a rider.' },
];

export default function RestaurantPage() {
  const queries = useQueryClient();
  const [tab, setTab] = useState<'orders' | 'menu' | 'overview'>('orders');
  const [mobileGroup, setMobileGroup] = useState<OrderStatus>('PLACED');
  const [menuSearch, setMenuSearch] = useState('');
  const [addOpen, setAddOpen] = useState(false);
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
      setAddOpen(false);
      void queries.invalidateQueries({ queryKey: ['restaurant', 'me'] });
    },
  });

  return (
    <div className="stack-lg">
      <Loaded query={profile}>
        {(r) => (
          <section className="card" aria-label="Restaurant profile">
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
                Pending Admin verification. Once verified, your restaurant appears in Verified
                results.
              </p>
            )}
            {r.verification_status === 'REJECTED' && (
              <p className="note error" style={{ marginTop: '0.75rem' }} role="alert">
                Verification rejected: {r.rejection_reason ?? 'Please contact support.'}
              </p>
            )}
          </section>
        )}
      </Loaded>

      <SegmentedControl
        label="Restaurant section"
        options={[
          { value: 'orders', label: 'Orders' },
          { value: 'menu', label: 'Menu' },
          { value: 'overview', label: 'Overview' },
        ]}
        value={tab}
        onChange={setTab}
      />

      {tab === 'orders' && (
        <Loaded query={orders}>
          {(data) => {
            const counts: Record<OrderStatus, number> = {
              PLACED: data.orders.filter((o) => o.status === 'PLACED').length,
              ACCEPTED: data.orders.filter((o) => o.status === 'ACCEPTED').length,
              READY: data.orders.filter((o) => o.status === 'READY').length,
              PICKED_UP: 0,
              DELIVERED: 0,
              CANCELLED: 0,
            };
            return (
              <>
                <div className="mobile-only-tabs">
                  <SegmentedControl
                    label="Kitchen status"
                    options={GROUPS.map((g) => ({
                      value: g.status,
                      label: `${g.title} (${counts[g.status]})`,
                    }))}
                    value={mobileGroup}
                    onChange={setMobileGroup}
                  />
                </div>
                <div className="columns three kitchen-cols">
                  {GROUPS.map((g) => {
                    const list = data.orders.filter((o) => o.status === g.status).reverse();
                    return (
                      <section
                        key={g.status}
                        aria-label={g.title}
                        className={mobileGroup === g.status ? 'kitchen-col active' : 'kitchen-col'}
                      >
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
              </>
            );
          }}
        </Loaded>
      )}

      {tab === 'menu' && (
        <Loaded query={profile}>
          {(r) => {
            const q = menuSearch.trim().toLowerCase();
            const items = r.menu.filter((m) => !q || m.name.toLowerCase().includes(q));
            return (
              <section className="card" aria-label="Menu management">
                <div className="row" style={{ marginBottom: '0.75rem' }}>
                  <h2 style={{ margin: 0 }}>Menu ({r.menu.length})</h2>
                  <button
                    type="button"
                    className="btn btn-primary icon-btn"
                    onClick={() => setAddOpen(true)}
                  >
                    <Plus size={16} aria-hidden="true" />
                    <span>Add dish</span>
                  </button>
                </div>
                <div className="search-wrap" style={{ marginBottom: '0.75rem' }}>
                  <Search size={16} aria-hidden="true" className="search-icon" />
                  <input
                    type="search"
                    aria-label="Search menu items"
                    placeholder="Search dishes…"
                    value={menuSearch}
                    onChange={(e) => setMenuSearch(e.target.value)}
                  />
                </div>
                {items.length === 0 ? (
                  <Empty>No dishes found.</Empty>
                ) : (
                  <ul className="list">
                    {items.map((m) => (
                      <li key={m.id} className="row">
                        <strong>{m.name}</strong>
                        <strong>{money(m.price)}</strong>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            );
          }}
        </Loaded>
      )}

      {tab === 'overview' && (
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
      )}

      <Sheet open={addOpen} title="Add dish to menu" onClose={() => setAddOpen(false)}>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            addDish.mutate();
          }}
        >
          <label>
            Dish name
            <input
              value={dishName}
              onChange={(e) => setDishName(e.target.value)}
              required
              maxLength={120}
            />
          </label>
          <label>
            Price (₹)
            <input
              type="number"
              min={1}
              value={dishPrice}
              onChange={(e) => setDishPrice(e.target.value)}
              required
            />
          </label>
          {addDish.error && <ErrorNote error={addDish.error} />}
          <button type="submit" className="btn btn-primary" disabled={addDish.isPending}>
            {addDish.isPending ? 'Adding…' : 'Save dish'}
          </button>
        </form>
      </Sheet>
    </div>
  );
}

function Ticket({ order }: { order: Order }) {
  const queries = useQueryClient();
  const [confirmCancel, setConfirmCancel] = useState(false);
  const move = useMutation({
    mutationFn: (status: OrderStatus) =>
      api<Order>('POST', `/api/orders/${order.id}/status`, { status }),
    onSuccess: () => setConfirmCancel(false),
    onSettled: () => queries.invalidateQueries({ queryKey: ['kitchen'] }),
  });
  const paid = order.payment_status === 'PAID';
  return (
    <li className="card ticket-card">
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
              className="btn btn-primary"
              disabled={!paid || move.isPending}
              onClick={() => move.mutate('ACCEPTED')}
            >
              Accept
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={move.isPending}
              onClick={() => move.mutate('READY')}
            >
              Food is ready
            </button>
          )}
          <button
            type="button"
            className="quiet"
            disabled={move.isPending}
            onClick={() => setConfirmCancel(true)}
          >
            Cancel
          </button>
        </div>
      )}
      <Dialog
        open={confirmCancel}
        title={`Cancel order ${shortId(order.id)}?`}
        onClose={() => setConfirmCancel(false)}
      >
        <p style={{ marginTop: 0 }}>This cannot be undone.</p>
        <div className="actions">
          <Button variant="secondary" onClick={() => setConfirmCancel(false)}>
            Keep order
          </Button>
          <Button
            variant="danger"
            disabled={move.isPending}
            onClick={() => move.mutate('CANCELLED')}
          >
            {move.isPending ? 'Cancelling…' : 'Confirm cancel'}
          </Button>
        </div>
      </Dialog>
    </li>
  );
}
