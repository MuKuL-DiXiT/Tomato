import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import type { useLiveDemoSimulator } from '../demo';
import {
  CONSTANT_RIDER_SPEED_KMH,
  STATUS_LABEL,
  distanceKm,
  isActive,
  money,
  shortId,
  time,
} from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import { useTracking } from '../track';
import type { Answer, Order, OrderStatus } from '../types';
import { ErrorNote, Items, StatusTag } from '../ui';

const STEPS: OrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED'];

export function TrackOrder({
  orderId,
  demo,
  demoSpeed = 60,
}: {
  orderId: string;
  demo?: ReturnType<typeof useLiveDemoSimulator>;
  demoSpeed?: number;
}) {
  const { data, state, error } = useTracking(orderId);
  const pay = useMutation({
    mutationFn: () => api<Order>('POST', '/api/payments/mock/pay', { order_id: orderId }),
  });
  const cancel = useMutation({
    mutationFn: () => api<Order>('POST', `/api/orders/${orderId}/status`, { status: 'CANCELLED' }),
  });
  const order = data?.order;
  const rider = data?.rider_location;
  const pins = useMemo<Pin[]>(
    () =>
      order
        ? [
            { ...order.pickup, id: 'pickup', kind: 'restaurant', label: order.restaurant_name },
            { ...order.drop, id: 'drop', kind: 'home', label: 'Delivery address' },
            ...(rider && isActive(order.status)
              ? [
                  {
                    lat: rider.lat,
                    lng: rider.lng,
                    id: 'rider',
                    kind: 'rider',
                    label: 'Delivery partner',
                  } as const,
                ]
              : []),
          ]
        : [],
    [order, rider],
  );

  const routes = useMemo<MapRoute[]>(() => {
    if (!order || !isActive(order.status)) return [];
    const list: MapRoute[] = [];
    if (rider && order.status !== 'PICKED_UP') {
      list.push({
        id: 'approach',
        points: [{ lat: rider.lat, lng: rider.lng }, order.pickup],
        color: '#1f5fae',
        dashed: true,
      });
      list.push({
        id: 'delivery',
        points: [order.pickup, order.drop],
        color: '#e23744',
      });
    } else if (rider && order.status === 'PICKED_UP') {
      list.push({
        id: 'delivery',
        points: [{ lat: rider.lat, lng: rider.lng }, order.drop],
        color: '#e23744',
      });
    } else {
      list.push({
        id: 'delivery',
        points: [order.pickup, order.drop],
        color: '#e23744',
        dashed: true,
      });
    }
    return list;
  }, [order, rider]);

  if (error && !data) return <ErrorNote error={error} />;
  if (!order) {
    return (
      <p className="loading" role="status">
        {state === 'reconnecting' ? 'Cannot reach the server. Trying again…' : 'Loading…'}
      </p>
    );
  }
  const step = STEPS.indexOf(order.status);
  const fallbackDist =
    rider && isActive(order.status)
      ? order.status === 'PICKED_UP'
        ? distanceKm(rider, order.drop)
        : distanceKm(rider, order.pickup) + distanceKm(order.pickup, order.drop)
      : distanceKm(order.pickup, order.drop);
  const shownDist = data.distance_km ?? Math.round(fallbackDist * 100) / 100;
  const shownSpeed = data.speed_kmh ?? CONSTANT_RIDER_SPEED_KMH;
  const etaMins = data.eta_seconds !== null ? Math.max(1, Math.round(data.eta_seconds / 60)) : null;

  return (
    <div className="columns">
      <section aria-labelledby="order-title">
        <h2 id="order-title">
          {order.restaurant_name} <small>{shortId(order.id)}</small>
        </h2>
        {demo && (demo.state.running || demo.state.phase || demo.state.error) && (
          <div className="note" role="status">
            <span>{demo.state.phase ?? demo.state.error}</span>
            {demo.state.running && (
              <button type="button" className="quiet" onClick={demo.stop}>
                Stop
              </button>
            )}
          </div>
        )}
        <div aria-live="polite">
          <p className="eta">
            {order.status === 'DELIVERED'
              ? 'Delivered. Enjoy!'
              : order.status === 'CANCELLED'
                ? 'This order was cancelled.'
                : data.eta_seconds === null || !data.eta_at
                  ? 'The arrival time appears once the order is paid.'
                  : `Arriving in ~${etaMins} min (${time(data.eta_at)})`}
          </p>
          <p>
            <StatusTag status={order.status} />{' '}
            {isActive(order.status) && (order.rider_id ? 'A rider is assigned.' : 'No rider yet.')}{' '}
            {state === 'reconnecting' && 'Reconnecting…'}
          </p>
          {isActive(order.status) && (
            <div className="telemetry">
              <span className="pill">Route distance: {shownDist.toFixed(2)} km</span>
              <span className="pill">Partner speed: {shownSpeed} km/h</span>
            </div>
          )}
        </div>
        {order.status !== 'CANCELLED' && (
          <ol className="steps">
            {STEPS.map((s, i) => (
              <li
                key={s}
                className={i <= step ? 'done' : ''}
                aria-current={i === step ? 'step' : undefined}
              >
                {STATUS_LABEL[s]}
              </li>
            ))}
          </ol>
        )}
        {order.payment_status === 'UNPAID' && order.status === 'PLACED' && (
          <div className="note">
            <span>The restaurant starts once you have paid. This is a test payment.</span>
            <button
              type="button"
              disabled={pay.isPending || pay.isSuccess}
              onClick={() => pay.mutate()}
            >
              {pay.isPending ? 'Paying…' : `Pay ${money(order.total, order.currency)}`}
            </button>
          </div>
        )}
        {pay.error && <ErrorNote error={pay.error} />}
        {order.payment_status === 'REFUND_PENDING' && <p>Your refund is being handled.</p>}
        <MapView
          pins={pins}
          routes={routes}
          label="Map of the restaurant, your address, route and the rider"
        />
        {demo && isActive(order.status) && !demo.state.running && (
          <div style={{ marginTop: '0.75rem' }}>
            <button
              type="button"
              className="quiet"
              onClick={() => void demo.runForOrder(order.id, demoSpeed)}
            >
              Simulate kitchen &amp; partner route for this order
            </button>
          </div>
        )}
        <Items items={order.items} />
        <p>
          <strong>Total {money(order.total, order.currency)}</strong>
        </p>
        {order.status === 'PLACED' && (
          <button
            type="button"
            className="quiet"
            disabled={cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            Cancel order
          </button>
        )}
        {cancel.error && <ErrorNote error={cancel.error} />}
      </section>
      <SupportChat orderId={orderId} />
    </div>
  );
}

function SupportChat({ orderId }: { orderId: string }) {
  const [question, setQuestion] = useState('');
  const [log, setLog] = useState<{ from: 'you' | 'support'; text: string }[]>([]);
  const ask = useMutation({
    mutationFn: (text: string) =>
      api<Answer>('POST', '/api/support/ask', { order_id: orderId, question: text }),
    onSuccess: (reply, text) => {
      setLog((l) => [...l, { from: 'you', text }, { from: 'support', text: reply.answer }]);
      setQuestion('');
    },
  });
  const QUICK = ['Where is my order?', 'Why is my order late?', 'What is my delivery status?'];
  return (
    <section aria-labelledby="support-title">
      <h2 id="support-title">Tomato Support</h2>
      <div className="chip-row" style={{ marginBottom: '0.6rem' }}>
        {QUICK.map((q) => (
          <button
            key={q}
            type="button"
            className="chip"
            disabled={ask.isPending}
            onClick={() => ask.mutate(q)}
          >
            {q}
          </button>
        ))}
      </div>
      <div className="chat" role="log" aria-label="Support conversation">
        {log.length === 0 && <p className="empty">Ask where your order is or why it is late.</p>}
        {log.map((m, i) => (
          <p key={i} className={`bubble ${m.from}`}>
            <span className="sr-only">{m.from === 'you' ? 'You: ' : 'Support: '}</span>
            {m.text}
          </p>
        ))}
        {ask.isPending && <p className="loading">Looking into it…</p>}
      </div>
      {ask.error && <ErrorNote error={ask.error} />}
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask.mutate(question.trim());
        }}
      >
        <label>
          <span className="sr-only">Your question</span>
          <input
            value={question}
            maxLength={2000}
            placeholder="Why is my order late?"
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <button type="submit" disabled={ask.isPending || !question.trim()}>
          Ask
        </button>
      </form>
    </section>
  );
}
