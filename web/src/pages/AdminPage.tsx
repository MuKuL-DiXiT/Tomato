import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { DELAY_LABEL, isActive, money, shortId, time } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { Pin } from '../map';
import type { AdminDispatch, DelayReason, Order, Restaurant } from '../types';
import { Empty, ErrorNote, Loaded, StatusTag, VerificationBadge } from '../ui';

const seconds = (value: number | null) => (value === null ? 'No data' : `${value.toFixed(1)} s`);

export default function AdminPage() {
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
    onSuccess: () => void queries.invalidateQueries({ queryKey: ['admin', 'orders'] }),
  });
  const queries = useQueryClient();

  return (
    <>
      <h1>Dispatch &amp; platform overview</h1>
      <Loaded query={dispatch}>{(d) => <Overview data={d} />}</Loaded>
      <section aria-labelledby="rider-create">
        <h2 id="rider-create">Rider onboarding</h2>
        <CreateRiderForm />
      </section>
      <section aria-labelledby="rest-verify">
        <h2 id="rest-verify">Restaurant verification</h2>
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
      </section>
      <section aria-labelledby="orders">
        <div className="row" style={{ marginBottom: '0.6rem' }}>
          <h2 id="orders" style={{ margin: 0 }}>
            Latest orders
          </h2>
          <button
            type="button"
            className="quiet"
            disabled={reconcile.isPending}
            onClick={() => reconcile.mutate()}
          >
            {reconcile.isPending ? 'Reconciling…' : 'Reconcile pending refunds'}
          </button>
        </div>
        {reconcile.data && (
          <p className="note" role="status">
            Checked {reconcile.data.checked} pending refunds; processed {reconcile.data.refunded}.
          </p>
        )}
        {reconcile.error && <ErrorNote error={reconcile.error} />}
        <Loaded query={orders}>
          {(data) =>
            data.orders.length === 0 ? (
              <Empty>No orders yet.</Empty>
            ) : (
              // A scrolling table must be reachable by keyboard.
              // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
              <div className="scroll" role="region" aria-labelledby="orders" tabIndex={0}>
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
      </section>
    </>
  );
}

function Overview({ data }: { data: AdminDispatch }) {
  const [riderFilter, setRiderFilter] = useState<'all' | 'busy' | 'idle'>('all');
  const online = data.riders.filter((r) => r.online);
  const busyCount = online.filter((r) => r.load > 0).length;
  const idleCount = online.length - busyCount;
  const offlineCount = data.riders.length - online.length;
  const pins = useMemo<Pin[]>(
    () =>
      data.riders.flatMap((r) => {
        if (!r.online || !r.position) return [];
        if (riderFilter === 'busy' && r.load === 0) return [];
        if (riderFilter === 'idle' && r.load > 0) return [];
        return [
          {
            ...r.position,
            id: r.id,
            kind: r.load > 0 ? 'rider' : 'idle',
            label: `Rider ${shortId(r.id)}, ${r.load} of ${r.capacity}`,
          } as const,
        ];
      }),
    [data.riders, riderFilter],
  );
  const { surge, stats } = data;
  return (
    <>
      <p className={surge.active ? 'note error' : 'note'} role="status">
        {surge.active
          ? `Surge is on: ${surge.waiting} orders are waiting for ${surge.free_slots} free slots.`
          : `Normal load: ${surge.waiting} orders waiting, ${surge.free_slots} free slots.`}
      </p>
      <dl className="stats">
        <div>
          <dt>Assigned in the last {stats.window_minutes} min</dt>
          <dd>{stats.assigned}</dd>
        </div>
        <div>
          <dt>Time to assign, median</dt>
          <dd>{seconds(stats.time_to_assign_p50_seconds)}</dd>
        </div>
        <div>
          <dt>Time to assign, 95th percentile</dt>
          <dd>{seconds(stats.time_to_assign_p95_seconds)}</dd>
        </div>
        <div>
          <dt>Riders (busy / idle / offline)</dt>
          <dd>
            {busyCount} / {idleCount} / {offlineCount}
          </dd>
        </div>
      </dl>
      <section aria-labelledby="riders">
        <div className="row" style={{ marginBottom: '0.6rem' }}>
          <h2 id="riders" style={{ margin: 0 }}>
            Live Operations Map
          </h2>
          <div className="chip-row">
            {(['all', 'busy', 'idle'] as const).map((f) => (
              <button
                key={f}
                type="button"
                className={`chip${riderFilter === f ? ' active' : ''}`}
                onClick={() => setRiderFilter(f)}
              >
                {f === 'all'
                  ? `All (${online.length})`
                  : f === 'busy'
                    ? `Busy (${busyCount})`
                    : `Idle (${idleCount})`}
              </button>
            ))}
          </div>
        </div>
        {online.length === 0 ? (
          <Empty>Nobody is online.</Empty>
        ) : (
          <div className="columns">
            <MapView pins={pins} label="Map of online riders" />
            <ul className="list short">
              {online.map((r) => (
                <li key={r.id} className="row">
                  <span>{shortId(r.id)}</span>
                  <span>
                    {r.load} of {r.capacity} slots used
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>
    </>
  );
}

function OrderRow({ order, reason }: { order: Order; reason: DelayReason }) {
  const queries = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => api('POST', `/api/orders/${order.id}/status`, { status: 'CANCELLED' }),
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
            onClick={() => {
              if (window.confirm(`Cancel order ${shortId(order.id)}?`)) cancel.mutate();
            }}
          >
            Cancel
          </button>
        )}
        {cancel.error && <ErrorNote error={cancel.error} />}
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
            {` · ${restaurant.menu.length} menu items`}
          </small>
          {restaurant.rejection_reason && (
            <small style={{ color: 'var(--tomato-dark)' }}>
              Reason: {restaurant.rejection_reason}
            </small>
          )}
        </div>
        <VerificationBadge status={restaurant.verification_status} />
      </div>
      {verify.error && <ErrorNote error={verify.error} />}
      {restaurant.verification_status !== 'VERIFIED' && (
        <div className="actions" style={{ marginTop: '0.6rem', flexWrap: 'wrap' }}>
          <button
            type="button"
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
      <button type="submit" disabled={create.isPending}>
        {create.isPending ? 'Creating rider…' : 'Add rider'}
      </button>
    </form>
  );
}
