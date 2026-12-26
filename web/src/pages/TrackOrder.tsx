import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api } from '../api';
import { STATUS_LABEL, isActive, money, shortId, time } from '../format';
import { MapView, type Pin } from '../map';
import { useTracking } from '../track';
import type { Answer, Order, OrderStatus } from '../types';
import { ErrorNote, Items, StatusTag } from '../ui';

const STEPS: OrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED'];

export function TrackOrder({ orderId }: { orderId: string }) {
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
                    label: 'Rider',
                  } as const,
                ]
              : []),
          ]
        : [],
    [order, rider],
  );

  if (error && !data) return <ErrorNote error={error} />;
  if (!order) {
    return (
      <p className="loading" role="status">
        {state === 'reconnecting' ? 'Cannot reach the server. Trying again…' : 'Loading…'}
      </p>
    );
  }
  const step = STEPS.indexOf(order.status);
  return (
    <div className="columns">
      <section aria-labelledby="order-title">
        <h2 id="order-title">
          {order.restaurant_name} <small>{shortId(order.id)}</small>
        </h2>
        <div aria-live="polite">
          <p className="eta">
            {order.status === 'DELIVERED'
              ? 'Delivered. Enjoy!'
              : order.status === 'CANCELLED'
                ? 'This order was cancelled.'
                : data.eta_seconds === null || !data.eta_at
                  ? 'The arrival time appears once the order is paid.'
                  : `Arriving around ${time(data.eta_at)}`}
          </p>
          <p>
            <StatusTag status={order.status} />{' '}
            {isActive(order.status) && (order.rider_id ? 'A rider is assigned.' : 'No rider yet.')}{' '}
            {state === 'reconnecting' && 'Reconnecting…'}
          </p>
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
        <MapView pins={pins} label="Map of the restaurant, your address and the rider" />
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
  return (
    <section aria-labelledby="support-title">
      <h2 id="support-title">Support</h2>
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
