import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { DELAY_LABEL, isActive, money, shortId, time } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import type { AdminDispatch, DelayReason, Order, Restaurant } from '../types';
import {
  Button,
  Dialog,
  Empty,
  ErrorNote,
  Loaded,
  SegmentedControl,
  StatusTag,
  VerificationBadge,
} from '../ui';

const seconds = (value: number | null) => (value === null ? 'No data' : `${value.toFixed(1)} s`);
type Section = 'operations' | 'riders' | 'verification' | 'refunds' | 'orders';

export default function AdminPage() {
  const queries = useQueryClient();
  const [section, setSection] = useState<Section>('operations');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [confirmReconcile, setConfirmReconcile] = useState(false);

  const dispatch = useQuery({
    queryKey: ['admin', 'dispatch'],
    queryFn: () => api<AdminDispatch>('GET', '/api/admin/dispatch'),
    refetchInterval: 3_000,
  });
  const orders = useQuery({
    queryKey: ['admin', 'orders'],
    queryFn: () =>
      api<{ orders: { order: Order; delay_reason: DelayReason }[] }>(
        'GET',
        '/api/admin/orders?limit=100',
      ),
    refetchInterval: 3_000,
  });
  const restaurants = useQuery({
    queryKey: ['admin', 'restaurants'],
    queryFn: () => api<{ restaurants: Restaurant[] }>('GET', '/api/admin/restaurants'),
    refetchInterval: 5_000,
  });
  const reconcile = useMutation({
    mutationFn: () =>
      api<{ checked: number; refunded: number }>('POST', '/api/admin/payments/reconcile'),
    onSuccess: () => {
      setConfirmReconcile(false);
      void queries.invalidateQueries({ queryKey: ['admin', 'orders'] });
    },
  });

  const activeOrders = useMemo(
    () => (orders.data?.orders ?? []).map((x) => x.order).filter((o) => isActive(o.status)),
    [orders.data?.orders],
  );

  return (
    <div className="admin-shell">
      <nav className="admin-nav" aria-label="Admin sections">
        {(
          [
            ['operations', 'Operations'],
            ['riders', 'Riders'],
            ['verification', 'Verification'],
            ['refunds', 'Refunds'],
            ['orders', 'Orders'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            className={`admin-nav-btn${section === key ? ' active' : ''}`}
            onClick={() => setSection(key)}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="admin-main stack-lg">
        {section === 'operations' && (
          <>
            <h1 style={{ margin: 0 }}>Operations</h1>
            <Loaded query={dispatch}>
              {(d) => (
                <Overview
                  data={d}
                  activeOrders={activeOrders}
                  selectedOrderId={selectedOrderId}
                  onSelectOrder={setSelectedOrderId}
                />
              )}
            </Loaded>
          </>
        )}

        {section === 'riders' && (
          <>
            <h1 style={{ margin: 0 }}>Rider onboarding</h1>
            <CreateRiderForm />
          </>
        )}

        {section === 'verification' && (
          <>
            <h1 style={{ margin: 0 }}>Restaurant verification</h1>
            <Loaded query={restaurants}>
              {(data) =>
                data.restaurants.length === 0 ? (
                  <Empty>No restaurants registered yet.</Empty>
                ) : (
                  <ul className="list">
                    {data.restaurants.map((r) => (
                      <RestaurantVerifyCard key={r.id} restaurant={r} />
                    ))}
                  </ul>
                )
              }
            </Loaded>
          </>
        )}

        {section === 'refunds' && (
          <>
            <h1 style={{ margin: 0 }}>Refund reconciliation</h1>
            <div className="card">
              <p style={{ marginTop: 0 }}>
                Processes any cancelled paid orders still in <code>REFUND_PENDING</code>.
              </p>
              <button
                type="button"
                className="btn btn-primary"
                disabled={reconcile.isPending}
                onClick={() => setConfirmReconcile(true)}
              >
                Reconcile pending refunds
              </button>
              {reconcile.data && (
                <p className="note" style={{ marginTop: '0.75rem' }} role="status">
                  Checked {reconcile.data.checked} pending refunds; processed{' '}
                  {reconcile.data.refunded}.
                </p>
              )}
              {reconcile.error && <ErrorNote error={reconcile.error} />}
            </div>
          </>
        )}

        {section === 'orders' && (
          <>
            <h1 style={{ margin: 0 }}>Latest orders</h1>
            <Loaded query={orders}>
              {(data) =>
                data.orders.length === 0 ? (
                  <Empty>No orders yet.</Empty>
                ) : (
                  // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
                  <div className="scroll" role="region" aria-label="Orders table" tabIndex={0}>
                    <table>
                      <thead>
                        <tr>
                          <th scope="col">Order</th>
                          <th scope="col">Restaurant</th>
                          <th scope="col">Status</th>
                          <th scope="col">Delay</th>
                          <th scope="col">Rider</th>
                          <th scope="col">Total</th>
                          <th scope="col">Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.orders.map(({ order, delay_reason }) => (
                          <OrderRow key={order.id} order={order} reason={delay_reason} />
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              }
            </Loaded>
          </>
        )}
      </div>

      <Dialog
        open={confirmReconcile}
        title="Reconcile pending refunds?"
        onClose={() => setConfirmReconcile(false)}
      >
        <p style={{ marginTop: 0 }}>
          This will trigger refunds for all cancelled orders awaiting refund.
        </p>
        <div className="actions">
          <Button variant="secondary" onClick={() => setConfirmReconcile(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            disabled={reconcile.isPending}
            onClick={() => reconcile.mutate()}
          >
            {reconcile.isPending ? 'Reconciling…' : 'Confirm reconcile'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

function Overview({
  data,
  activeOrders,
  selectedOrderId,
  onSelectOrder,
}: {
  data: AdminDispatch;
  activeOrders: Order[];
  selectedOrderId: string | null;
  onSelectOrder: (id: string | null) => void;
}) {
  const [riderFilter, setRiderFilter] = useState<'all' | 'busy' | 'idle'>('all');
  const online = data.riders.filter((r) => r.online);
  const busyCount = online.filter((r) => r.load > 0).length;
  const idleCount = online.length - busyCount;
  const offlineCount = data.riders.length - online.length;

  const pins = useMemo<Pin[]>(() => {
    const riderPins = data.riders.flatMap((r) => {
      if (!r.online || !r.position) return [];
      if (riderFilter === 'busy' && r.load === 0) return [];
      if (riderFilter === 'idle' && r.load > 0) return [];
      return [
        {
          ...r.position,
          id: `rider-${r.id}`,
          kind: r.load > 0 ? 'rider' : 'idle',
          label: `Rider ${shortId(r.id)}, ${r.load} of ${r.capacity}`,
        } as const,
      ];
    });
    const orderPins = activeOrders.flatMap((o): Pin[] => [
      { ...o.pickup, id: `p-${o.id}`, kind: 'restaurant', label: `Pickup ${shortId(o.id)}` },
      { ...o.drop, id: `d-${o.id}`, kind: 'home', label: `Drop ${shortId(o.id)}` },
    ]);
    return [...riderPins, ...orderPins];
  }, [data.riders, riderFilter, activeOrders]);

  const routes = useMemo<MapRoute[]>(
    () =>
      activeOrders.map((o) => ({
        id: `route-${o.id}`,
        points: [o.pickup, o.drop],
        color: selectedOrderId === null || selectedOrderId === o.id ? '#e23744' : '#9fb0a7',
        dashed: selectedOrderId !== null && selectedOrderId !== o.id,
      })),
    [activeOrders, selectedOrderId],
  );

  const { surge, stats } = data;
  return (
    <>
      <p className={surge.active ? 'note error' : 'note'} role="status">
        {surge.active
          ? `Surge is on: ${surge.waiting} orders waiting for ${surge.free_slots} free slots.`
          : `Normal load: ${surge.waiting} orders waiting, ${surge.free_slots} free slots.`}
      </p>
      <dl className="stats">
        <div>
          <dt>Assigned ({stats.window_minutes}m)</dt>
          <dd>{stats.assigned}</dd>
        </div>
        <div>
          <dt>Assign median</dt>
          <dd>{seconds(stats.time_to_assign_p50_seconds)}</dd>
        </div>
        <div>
          <dt>Assign p95</dt>
          <dd>{seconds(stats.time_to_assign_p95_seconds)}</dd>
        </div>
        <div>
          <dt>Riders (busy / idle / off)</dt>
          <dd>
            {busyCount} / {idleCount} / {offlineCount}
          </dd>
        </div>
      </dl>

      <div className="row">
        <SegmentedControl
          label="Filter riders"
          options={[
            { value: 'all', label: `All (${online.length})` },
            { value: 'busy', label: `Busy (${busyCount})` },
            { value: 'idle', label: `Idle (${idleCount})` },
          ]}
          value={riderFilter}
          onChange={setRiderFilter}
        />
        {selectedOrderId && (
          <button type="button" className="quiet" onClick={() => onSelectOrder(null)}>
            Clear selection
          </button>
        )}
      </div>

      <div className="columns">
        <MapView pins={pins} routes={routes} label="Live operations map" height={360} />
        <div>
          <h2 style={{ marginTop: 0 }}>Active orders ({activeOrders.length})</h2>
          {activeOrders.length === 0 ? (
            <Empty>No active orders.</Empty>
          ) : (
            <ul className="list short">
              {activeOrders.map((o) => (
                <li key={o.id}>
                  <button
                    type="button"
                    className={`row${selectedOrderId === o.id ? ' selected-row' : ''}`}
                    style={{ width: '100%', textAlign: 'left' }}
                    onClick={() => onSelectOrder(selectedOrderId === o.id ? null : o.id)}
                  >
                    <span>
                      <strong>{o.restaurant_name}</strong>
                      <small>{shortId(o.id)}</small>
                    </span>
                    <StatusTag status={o.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

function OrderRow({ order, reason }: { order: Order; reason: DelayReason }) {
  const queries = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const cancel = useMutation({
    mutationFn: () => api('POST', `/api/orders/${order.id}/status`, { status: 'CANCELLED' }),
    onSuccess: () => setConfirmOpen(false),
    onSettled: () => queries.invalidateQueries({ queryKey: ['admin'] }),
  });
  const cancellable = isActive(order.status) && order.status !== 'PICKED_UP';
  return (
    <tr>
      <th scope="row">
        {shortId(order.id)} <small>{time(order.created_at)}</small>
      </th>
      <td>{order.restaurant_name}</td>
      <td>
        <StatusTag status={order.status} />
      </td>
      <td>{isActive(order.status) ? DELAY_LABEL[reason] : ''}</td>
      <td>{order.rider_id ? shortId(order.rider_id) : ''}</td>
      <td>{money(order.total, order.currency)}</td>
      <td>
        {cancellable && (
          <button
            type="button"
            className="quiet"
            aria-label={`Cancel order ${shortId(order.id)}`}
            disabled={cancel.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            Cancel
          </button>
        )}
        {cancel.error && <ErrorNote error={cancel.error} />}
        <Dialog
          open={confirmOpen}
          title={`Cancel order ${shortId(order.id)}?`}
          onClose={() => setConfirmOpen(false)}
        >
          <div className="actions">
            <Button variant="secondary" onClick={() => setConfirmOpen(false)}>
              Keep
            </Button>
            <Button variant="danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>
              Confirm cancel
            </Button>
          </div>
        </Dialog>
      </td>
    </tr>
  );
}

function RestaurantVerifyCard({ restaurant }: { restaurant: Restaurant }) {
  const queries = useQueryClient();
  const [reason, setReason] = useState('');
  const verify = useMutation({
    mutationFn: (body: { status: 'VERIFIED' | 'REJECTED'; reason?: string }) =>
      api<Restaurant>('POST', `/api/admin/restaurants/${restaurant.id}/verify`, body),
    onSuccess: () => {
      setReason('');
      void queries.invalidateQueries({ queryKey: ['admin', 'restaurants'] });
      void queries.invalidateQueries({ queryKey: ['restaurants'] });
    },
  });

  return (
    <li className="card">
      <div className="row">
        <div>
          <strong>{restaurant.name}</strong>
          <small>
            {restaurant.cuisine}
            {restaurant.address ? ` · ${restaurant.address}` : ''}
            {restaurant.fssai_license ? ` · FSSAI: ${restaurant.fssai_license}` : ''}
            {` · ${restaurant.menu.length} items`}
          </small>
          {restaurant.rejection_reason && (
            <small style={{ color: 'var(--danger)' }}>Reason: {restaurant.rejection_reason}</small>
          )}
        </div>
        <VerificationBadge status={restaurant.verification_status} />
      </div>
      {verify.error && <ErrorNote error={verify.error} />}
      {restaurant.verification_status !== 'VERIFIED' && (
        <div className="actions" style={{ marginTop: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-primary"
            disabled={verify.isPending}
            onClick={() => verify.mutate({ status: 'VERIFIED' })}
          >
            Approve &amp; Verify
          </button>
          <input
            aria-label={`Rejection reason for ${restaurant.name}`}
            placeholder="Reason if rejecting…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={{ flex: '1 1 180px' }}
          />
          <button
            type="button"
            className="quiet"
            disabled={verify.isPending || !reason.trim()}
            onClick={() => verify.mutate({ status: 'REJECTED', reason: reason.trim() })}
          >
            Reject
          </button>
        </div>
      )}
    </li>
  );
}

function CreateRiderForm() {
  const queries = useQueryClient();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [capacity, setCapacity] = useState(2);

  const create = useMutation({
    mutationFn: () => api('POST', '/api/admin/riders', { name, email, password, capacity }),
    onSuccess: () => {
      setName('');
      setEmail('');
      setPassword('');
      void queries.invalidateQueries({ queryKey: ['admin', 'dispatch'] });
    },
  });

  return (
    <form
      className="card"
      onSubmit={(e) => {
        e.preventDefault();
        create.mutate();
      }}
    >
      <div className="columns" style={{ gap: '0.75rem' }}>
        <label>
          Rider name
          <input value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} />
        </label>
        <label>
          Email
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </label>
        <label>
          Password
          <input
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
        </label>
        <label>
          Capacity
          <input
            type="number"
            min={1}
            max={20}
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value))}
            required
          />
        </label>
      </div>
      {create.error && <ErrorNote error={create.error} />}
      {create.isSuccess && (
        <p className="note" role="status">
          Rider created and ready to go online.
        </p>
      )}
      <button type="submit" className="btn btn-primary" disabled={create.isPending}>
        {create.isPending ? 'Creating rider…' : 'Add rider'}
      </button>
    </form>
  );
}
