import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { money, shortId, time } from '../format';
import type { Order } from '../types';
import { Empty, Loaded, StatusTag } from '../ui';
import { NewOrder } from './NewOrder';
import { TrackOrder } from './TrackOrder';

const ORDER_HASH = /^#order=([\w-]+)$/;
const orderInUrl = () => ORDER_HASH.exec(location.hash)?.[1] ?? null;

/** The open order is in the URL, so Back and a reload work. */
function useOpenOrder() {
  const [id, setId] = useState(orderInUrl);
  useEffect(() => {
    const update = () => {
      // The skip link also changes the hash; it must not close the order.
      if (location.hash !== '#main') setId(orderInUrl());
    };
    window.addEventListener('hashchange', update);
    return () => window.removeEventListener('hashchange', update);
  }, []);
  return id;
}

export default function CustomerPage() {
  const openId = useOpenOrder();
  const orders = useQuery({
    queryKey: ['orders'],
    queryFn: () => api<{ orders: Order[] }>('GET', '/api/orders?limit=20'),
    enabled: openId === null,
  });
  if (openId) {
    return (
      <>
        <a className="back" href="#orders">
          ← All orders
        </a>
        <TrackOrder key={openId} orderId={openId} />
      </>
    );
  }
  return (
    <div className="columns">
      <NewOrder onPlaced={(order) => (location.hash = `order=${order.id}`)} />
      <section aria-labelledby="mine">
        <h2 id="mine">Your orders</h2>
        <Loaded query={orders}>
          {(data) =>
            data.orders.length === 0 ? (
              <Empty>Nothing yet. Your orders will show up here.</Empty>
            ) : (
              <ul className="list">
                {data.orders.map((o) => (
                  <li key={o.id}>
                    <a className="row" href={`#order=${o.id}`}>
                      <span>
                        <strong>{o.restaurant_name}</strong>
                        <small>
                          {shortId(o.id)} at {time(o.created_at)}, {money(o.total, o.currency)}
                        </small>
                      </span>
                      <StatusTag status={o.status} />
                    </a>
                  </li>
                ))}
              </ul>
            )
          }
        </Loaded>
      </section>
    </div>
  );
}
