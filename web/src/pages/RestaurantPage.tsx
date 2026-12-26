import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../api';
import { shortId, time } from '../format';
import type { Order, OrderStatus } from '../types';
import { Empty, ErrorNote, Items, Loaded, StatusTag } from '../ui';

const GROUPS: { title: string; status: OrderStatus; empty: string }[] = [
  { title: 'New', status: 'PLACED', empty: 'No new orders.' },
  { title: 'Preparing', status: 'ACCEPTED', empty: 'Nothing on the stove.' },
  { title: 'Ready for pickup', status: 'READY', empty: 'Nothing is waiting for a rider.' },
];

export default function RestaurantPage() {
  const orders = useQuery({
    queryKey: ['kitchen'],
    queryFn: () =>
      api<{ orders: Order[] }>('GET', '/api/orders?status=PLACED,ACCEPTED,READY&limit=200'),
    refetchInterval: 2_000,
    refetchIntervalInBackground: true,
  });
  return (
    <>
      <h1>Kitchen queue</h1>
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
