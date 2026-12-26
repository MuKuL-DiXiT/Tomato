import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { api } from '../api';
import { DELAY_LABEL, isActive, money, shortId, time } from '../format';
import { MapView, type Pin } from '../map';
import type { AdminDispatch, DelayReason, Order } from '../types';
import { Empty, ErrorNote, Loaded, StatusTag } from '../ui';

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
  return (
    <>
      <h1>Dispatch overview</h1>
      <Loaded query={dispatch}>{(d) => <Overview data={d} />}</Loaded>
      <section aria-labelledby="orders">
        <h2 id="orders">Latest orders</h2>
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
  const online = data.riders.filter((r) => r.online);
  const pins = useMemo<Pin[]>(
    () =>
      data.riders.flatMap((r) =>
        r.online && r.position
          ? [
              {
                ...r.position,
                id: r.id,
                kind: r.load > 0 ? 'rider' : 'idle',
                label: `Rider ${shortId(r.id)}, ${r.load} of ${r.capacity}`,
              } as const,
            ]
          : [],
      ),
    [data.riders],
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
          <dt>Riders online</dt>
          <dd>{online.length}</dd>
        </div>
      </dl>
      <section aria-labelledby="riders">
        <h2 id="riders">Riders</h2>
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
