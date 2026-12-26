import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { api } from '../api';
import { useLiveDemoSimulator } from '../demo';
import { money, shortId, time } from '../format';
import { useSession } from '../session';
import type { Order } from '../types';
import { Empty, ErrorNote, Loaded, StatusTag } from '../ui';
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
  const { session } = useSession();
  const openId = useOpenOrder();
  const demo = useLiveDemoSimulator();
  const [demoSpeed, setDemoSpeed] = useState(60);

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
        <TrackOrder key={openId} orderId={openId} demo={demo} demoSpeed={demoSpeed} />
      </>
    );
  }

  return (
    <>
      <div className="demo-banner">
        <div>
          <h2>Complete Live Delivery Demo</h2>
          <p>
            Auto-places an order, processes payment, prepares food, dispatches a partner, and
            simulates constant-speed route travel.
          </p>
          {demo.state.phase && (
            <p style={{ color: 'var(--tomato-dark)', fontWeight: 600, marginTop: '0.3rem' }}>
              {demo.state.phase}
            </p>
          )}
          {demo.state.error && <ErrorNote error={new Error(demo.state.error)} />}
        </div>
        <div className="chip-row">
          <button
            type="button"
            className={`chip${demoSpeed === 30 ? ' active' : ''}`}
            onClick={() => setDemoSpeed(30)}
          >
            30 km/h (1×)
          </button>
          <button
            type="button"
            className={`chip${demoSpeed === 60 ? ' active' : ''}`}
            onClick={() => setDemoSpeed(60)}
          >
            60 km/h (2×)
          </button>
          {demo.state.running ? (
            <button type="button" className="quiet" onClick={demo.stop}>
              Stop demo
            </button>
          ) : (
            <button
              type="button"
              onClick={() =>
                void demo.launchFullDemo(
                  session!.token,
                  (id) => {
                    location.hash = `order=${id}`;
                  },
                  demoSpeed,
                )
              }
            >
              Launch Live Demo
            </button>
          )}
        </div>
      </div>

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
    </>
  );
}
