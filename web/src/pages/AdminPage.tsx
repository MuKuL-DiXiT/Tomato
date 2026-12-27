import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { DELAY_LABEL, isActive, money, shortId, time } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import { cssToken } from '../theme';
import type { AdminDispatch, DelayReason, Order, OrderStatus, Restaurant } from '../types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Input,
  Loaded,
  Modal,
  SegmentedControl,
  Select,
  StatusTag,
  Table,
  VerificationBadge,
} from '../ui';

const seconds = (value: number | null) => (value === null ? 'No data' : `${value.toFixed(1)} s`);
type Section = 'operations' | 'riders' | 'verification' | 'refunds' | 'orders';

export default function AdminPage() {
  const queries = useQueryClient();
  const [section, setSection] = useState<Section>('operations');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const [confirmReconcile, setConfirmReconcile] = useState(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'ALL' | OrderStatus>('ALL');
  const [orderQuery, setOrderQuery] = useState('');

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
            ['orders', 'Orders'],
            ['verification', 'Verification'],
            ['riders', 'Riders'],
            ['refunds', 'Refunds'],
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

      <div className="admin-main stack-md">
        {section === 'operations' && (
          <>
            <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Operations</h1>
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
            <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Rider onboarding</h1>
            <CreateRiderForm />
          </>
        )}

        {section === 'verification' && (
          <>
            <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Restaurant verification</h1>
            <Loaded query={restaurants}>
              {(data) =>
                data.restaurants.length === 0 ? (
                  <EmptyState description="No restaurants registered yet." />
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
            <h1 style={{ margin: 0, fontSize: '1.75rem' }}>Refund reconciliation</h1>
            <Card compact className="stack-md">
              <p style={{ margin: 0 }}>
                Processes any cancelled paid orders still in <code>REFUND_PENDING</code>.
              </p>
              <div>
                <Button
                  variant="primary"
                  disabled={reconcile.isPending}
                  onClick={() => setConfirmReconcile(true)}
                >
                  Reconcile pending refunds
                </Button>
              </div>
              {reconcile.data && (
                <Badge tone="success">
                  Checked {reconcile.data.checked} pending refunds; processed{' '}
                  {reconcile.data.refunded}.
                </Badge>
              )}
              {reconcile.error && <ErrorState error={reconcile.error} />}
            </Card>
          </>
        )}

        {section === 'orders' && (
          <>
            <div className="row" style={{ flexWrap: 'wrap', gap: '12px' }}>
              <h1 style={{ margin: 0, fontSize: '1.75rem' }}>City orders</h1>
              <div className="toolbar" style={{ marginLeft: 'auto' }}>
                <Input
                  label="Search orders"
                  placeholder="Order ID or restaurant…"
                  value={orderQuery}
                  onChange={(e) => setOrderQuery(e.target.value)}
                />
                <Select
                  label="Status"
                  value={orderStatusFilter}
                  onChange={(e) => setOrderStatusFilter(e.target.value as 'ALL' | OrderStatus)}
                >
                  <option value="ALL">All statuses</option>
                  <option value="PLACED">Placed</option>
                  <option value="ACCEPTED">Accepted</option>
                  <option value="READY">Ready</option>
                  <option value="PICKED_UP">Picked up</option>
                  <option value="DELIVERED">Delivered</option>
                  <option value="CANCELLED">Cancelled</option>
                </Select>
              </div>
            </div>

            <Loaded query={orders}>
              {(data) => {
                const q = orderQuery.trim().toLowerCase();
                const filtered = data.orders.filter(({ order }) => {
                  if (orderStatusFilter !== 'ALL' && order.status !== orderStatusFilter) {
                    return false;
                  }
                  if (!q) return true;
                  return (
                    order.id.toLowerCase().includes(q) ||
                    order.restaurant_name.toLowerCase().includes(q)
                  );
                });

                if (filtered.length === 0) {
                  return <EmptyState description="No matching orders." />;
                }

                return (
                  <Table
                    caption="City orders"
                    headers={['Order', 'Restaurant', 'Status', 'Delay', 'Rider', 'Total', 'Action']}
                  >
                    {filtered.map(({ order, delay_reason }) => (
                      <OrderRow key={order.id} order={order} reason={delay_reason} />
                    ))}
                  </Table>
                );
              }}
            </Loaded>
          </>
        )}
      </div>

      <Modal
        open={confirmReconcile}
        title="Reconcile pending refunds?"
        onClose={() => setConfirmReconcile(false)}
      >
        <p style={{ marginTop: 0 }}>
          This will trigger refunds for all cancelled orders awaiting refund.
        </p>
        <div className="actions">
          <Button variant="ghost" onClick={() => setConfirmReconcile(false)}>
            Cancel
          </Button>
          <Button
            variant="primary"
            loading={reconcile.isPending}
            disabled={reconcile.isPending}
            onClick={() => reconcile.mutate()}
          >
            {reconcile.isPending ? 'Reconciling…' : 'Confirm reconcile'}
          </Button>
        </div>
      </Modal>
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

  const routes = useMemo<MapRoute[]>(() => {
    const accent = cssToken('--accent', '#d9855f');
    const muted = cssToken('--text-muted', '#bdb5a8');
    return activeOrders.map((o) => ({
      id: `route-${o.id}`,
      points: [o.pickup, o.drop],
      color: selectedOrderId === null || selectedOrderId === o.id ? accent : muted,
      dashed: selectedOrderId !== null && selectedOrderId !== o.id,
    }));
  }, [activeOrders, selectedOrderId]);

  const { surge, stats } = data;
  return (
    <div className="stack-md">
      <div className={surge.active ? 'note error' : 'note'} role="status">
        <span>
          {surge.active
            ? `Surge active: ${surge.waiting} orders waiting for ${surge.free_slots} free slots.`
            : `Normal load: ${surge.waiting} orders waiting, ${surge.free_slots} free slots.`}
        </span>
        <Badge tone={surge.active ? 'danger' : 'success'}>
          {surge.active ? 'Surge on' : 'Normal'}
        </Badge>
      </div>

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
          <Button variant="ghost" size="sm" onClick={() => onSelectOrder(null)}>
            Clear selection
          </Button>
        )}
      </div>

      <div className="columns">
        <MapView pins={pins} routes={routes} label="Live operations map" height={360} />
        <div>
          <h2 style={{ marginTop: 0 }}>Active orders ({activeOrders.length})</h2>
          {activeOrders.length === 0 ? (
            <EmptyState description="No active orders." />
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
                      <small style={{ display: 'block' }}>{shortId(o.id)}</small>
                    </span>
                    <StatusTag status={o.status} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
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
        {shortId(order.id)} <small style={{ display: 'block' }}>{time(order.created_at)}</small>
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
          <Button
            variant="ghost"
            size="sm"
            aria-label={`Cancel order ${shortId(order.id)}`}
            disabled={cancel.isPending}
            onClick={() => setConfirmOpen(true)}
          >
            Cancel
          </Button>
        )}
        {cancel.error && <ErrorState error={cancel.error} />}
        <Modal
          open={confirmOpen}
          title={`Cancel order ${shortId(order.id)}?`}
          onClose={() => setConfirmOpen(false)}
        >
          <p style={{ marginTop: 0 }}>
            Current status: <strong>{order.status}</strong> → New status: <strong>CANCELLED</strong>
          </p>
          <div className="actions">
            <Button variant="ghost" onClick={() => setConfirmOpen(false)}>
              Keep
            </Button>
            <Button
              variant="danger"
              loading={cancel.isPending}
              disabled={cancel.isPending}
              onClick={() => cancel.mutate()}
            >
              Confirm cancel
            </Button>
          </div>
        </Modal>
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
    <li className="ds-card compact stack-xs">
      <div className="row">
        <div>
          <strong>{restaurant.name}</strong>
          <small style={{ display: 'block' }}>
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
      {verify.error && <ErrorState error={verify.error} />}
      {restaurant.verification_status !== 'VERIFIED' && (
        <div className="actions" style={{ flexWrap: 'wrap' }}>
          <Button
            variant="primary"
            size="sm"
            loading={verify.isPending}
            disabled={verify.isPending}
            onClick={() => verify.mutate({ status: 'VERIFIED' })}
          >
            Approve &amp; Verify
          </Button>
          <input
            className="ds-input"
            aria-label={`Rejection reason for ${restaurant.name}`}
            placeholder="Reason if rejecting…"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            style={{ flex: '1 1 180px' }}
          />
          <Button
            variant="danger"
            size="sm"
            disabled={verify.isPending || !reason.trim()}
            onClick={() => verify.mutate({ status: 'REJECTED', reason: reason.trim() })}
          >
            Reject
          </Button>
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
    <Card compact>
      <form
        className="stack-md"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        <div className="columns" style={{ gap: '12px' }}>
          <Input
            label="Rider name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
            maxLength={100}
          />
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
          />
          <Input
            label="Password"
            type="password"
            minLength={8}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
          />
          <Input
            label="Capacity"
            type="number"
            min={1}
            max={20}
            value={capacity}
            onChange={(e) => setCapacity(Number(e.target.value))}
            required
          />
        </div>
        {create.error && <ErrorState error={create.error} />}
        {create.isSuccess && <Badge tone="success">Rider created and ready to go online.</Badge>}
        <div>
          <Button type="submit" loading={create.isPending}>
            {create.isPending ? 'Creating rider…' : 'Add rider'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
