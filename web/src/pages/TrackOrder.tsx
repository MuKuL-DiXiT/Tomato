import { useMutation } from '@tanstack/react-query';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  MessageSquare,
  Navigation,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { useSession } from '../session';
import { cssToken } from '../theme';
import { useTracking } from '../track';
import type { Answer, Order, OrderStatus } from '../types';
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorState,
  Items,
  Modal,
  Skeleton,
  StatusTag,
} from '../ui';

const STEPS: OrderStatus[] = ['PLACED', 'ACCEPTED', 'READY', 'PICKED_UP', 'DELIVERED'];
type Snap = 'low' | 'mid' | 'high';

export function TrackOrder({
  orderId,
  demo,
  demoSpeed = 60,
}: {
  orderId: string;
  demo?: ReturnType<typeof useLiveDemoSimulator>;
  demoSpeed?: number;
}) {
  const { session } = useSession();
  const isCustomer = session?.user.role === 'customer';
  const { data, state, error } = useTracking(orderId);
  const [snap, setSnap] = useState<Snap>('mid');
  const [cancelOpen, setCancelOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(id);
  }, []);

  const pay = useMutation({
    mutationFn: () => api<Order>('POST', '/api/payments/mock/pay', { order_id: orderId }),
  });
  const cancel = useMutation({
    mutationFn: () => api<Order>('POST', `/api/orders/${orderId}/status`, { status: 'CANCELLED' }),
    onSuccess: () => setCancelOpen(false),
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
    const accent = cssToken('--accent', '#d9855f');
    const muted = cssToken('--text-muted', '#bdb5a8');
    const list: MapRoute[] = [];
    if (rider && order.status !== 'PICKED_UP') {
      list.push({
        id: 'approach',
        points: [{ lat: rider.lat, lng: rider.lng }, order.pickup],
        color: muted,
        dashed: true,
      });
      list.push({
        id: 'delivery',
        points: [order.pickup, order.drop],
        color: accent,
      });
    } else if (rider && order.status === 'PICKED_UP') {
      list.push({
        id: 'delivery',
        points: [{ lat: rider.lat, lng: rider.lng }, order.drop],
        color: accent,
      });
    } else {
      list.push({
        id: 'delivery',
        points: [order.pickup, order.drop],
        color: accent,
        dashed: true,
      });
    }
    return list;
  }, [order, rider]);

  if (error && !data) return <ErrorState error={error} />;
  if (!order) {
    return (
      <Card className="stack-md">
        <div className="inline-icon" role="status">
          <RefreshCw size={18} aria-hidden="true" />
          <span>
            {state === 'reconnecting'
              ? 'Cannot reach the server. Trying again…'
              : 'Loading live tracking…'}
          </span>
        </div>
        <Skeleton width="75%" height="24px" />
        <Skeleton width="100%" height="220px" />
      </Card>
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

  const isStaleLocation = Boolean(
    rider && isActive(order.status) && now - Date.parse(rider.recorded_at) > 60_000,
  );

  return (
    <div className="tracking-layout">
      <div className="tracking-map-pane">
        <MapView
          pins={pins}
          routes={routes}
          label="Map of the restaurant, your address, route and the rider"
          height={540}
        />
      </div>

      <section
        className={`ds-card tracking-sheet snap-${snap} stack-md`}
        aria-labelledby="order-title"
      >
        <div className="sheet-snap-controls" role="group" aria-label="Sheet height">
          {(['low', 'mid', 'high'] as const).map((s) => (
            <button
              key={s}
              type="button"
              className={`chip${snap === s ? ' active' : ''}`}
              onClick={() => setSnap(s)}
            >
              {s === 'low' ? '25%' : s === 'mid' ? '55%' : '90%'}
            </button>
          ))}
        </div>

        <div className="row">
          <div>
            <h2 id="order-title" style={{ margin: 0 }}>
              {order.restaurant_name}
            </h2>
            <small>Order {shortId(order.id)}</small>
          </div>
          <StatusTag status={order.status} />
        </div>

        {demo && (demo.state.running || demo.state.phase || demo.state.error) && (
          <div className="note" role="status">
            <span>{demo.state.phase ?? demo.state.error}</span>
            {demo.state.running && (
              <Button variant="ghost" size="sm" onClick={demo.stop}>
                Stop
              </Button>
            )}
          </div>
        )}

        <div className="stack-xs" aria-live="polite">
          <p className="eta" style={{ margin: 0 }}>
            {order.status === 'DELIVERED' ? (
              <span className="inline-icon" style={{ color: 'var(--success)' }}>
                <CheckCircle2 size={22} aria-hidden="true" />
                <span>Delivered. Enjoy your meal.</span>
              </span>
            ) : order.status === 'CANCELLED' ? (
              <span className="inline-icon" style={{ color: 'var(--danger)' }}>
                <XCircle size={22} aria-hidden="true" />
                <span>This order was cancelled.</span>
              </span>
            ) : data.eta_seconds === null || !data.eta_at ? (
              'The arrival time appears once the order is paid.'
            ) : (
              `Arriving in ~${etaMins} min (${time(data.eta_at)})`
            )}
          </p>

          <div className="chip-row">
            {isActive(order.status) && !order.rider_id && (
              <Badge tone="neutral" icon={<Clock size={13} aria-hidden="true" />}>
                Finding delivery partner
              </Badge>
            )}
            {isActive(order.status) && order.rider_id && (
              <Badge tone="accent" icon={<Navigation size={13} aria-hidden="true" />}>
                Partner assigned
              </Badge>
            )}
            {state === 'reconnecting' && (
              <Badge tone="warning" icon={<RefreshCw size={13} aria-hidden="true" />}>
                Reconnecting…
              </Badge>
            )}
            {isStaleLocation && rider && (
              <Badge tone="warning" icon={<AlertTriangle size={13} aria-hidden="true" />}>
                Last ping {time(rider.recorded_at)}
              </Badge>
            )}
          </div>

          {isActive(order.status) && (
            <div className="telemetry" style={{ marginTop: '6px' }}>
              <span className="pill">Route: {shownDist.toFixed(2)} km</span>
              <span className="pill">Speed: {shownSpeed} km/h</span>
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

        {isCustomer && order.payment_status === 'UNPAID' && order.status === 'PLACED' && (
          <div className="note">
            <span>Demo payment: the restaurant starts once paid.</span>
            <Button
              variant="primary"
              size="sm"
              loading={pay.isPending}
              disabled={pay.isPending || pay.isSuccess}
              onClick={() => pay.mutate()}
            >
              {pay.isPending ? 'Paying…' : `Pay ${money(order.total, order.currency)}`}
            </Button>
          </div>
        )}
        {pay.error && <ErrorState error={pay.error} />}
        {order.payment_status === 'REFUND_PENDING' && (
          <Badge tone="warning">Your refund is being handled.</Badge>
        )}
        {order.payment_status === 'REFUNDED' && (
          <Badge tone="success">Your payment has been refunded.</Badge>
        )}

        {isCustomer && demo && isActive(order.status) && !demo.state.running && (
          <Button
            variant="ghost"
            style={{ width: '100%' }}
            onClick={() => void demo.runForOrder(order.id, demoSpeed)}
          >
            Simulate kitchen &amp; partner route for this order
          </Button>
        )}

        <div
          className="stack-xs"
          style={{ paddingTop: '12px', borderTop: '1px solid var(--border)' }}
        >
          <strong>Order summary</strong>
          <Items items={order.items} />
          <div className="row">
            <span>Total</span>
            <strong>{money(order.total, order.currency)}</strong>
          </div>
        </div>

        {isCustomer && order.status === 'PLACED' && (
          <Button
            variant="danger"
            size="sm"
            disabled={cancel.isPending}
            onClick={() => setCancelOpen(true)}
          >
            Cancel order
          </Button>
        )}
        {cancel.error && <ErrorState error={cancel.error} />}

        {isCustomer && (
          <div style={{ paddingTop: '12px', borderTop: '1px solid var(--border)' }}>
            <SupportChat orderId={orderId} />
          </div>
        )}
      </section>

      <Modal open={cancelOpen} title="Cancel this order?" onClose={() => setCancelOpen(false)}>
        <p style={{ marginTop: 0 }}>
          {order.status === 'PLACED'
            ? 'The kitchen has not accepted this order yet.'
            : 'This order has already moved past PLACED and can no longer be cancelled here.'}
        </p>
        <div className="actions">
          <Button variant="ghost" onClick={() => setCancelOpen(false)}>
            Keep order
          </Button>
          <Button
            variant="danger"
            loading={cancel.isPending}
            disabled={order.status !== 'PLACED' || cancel.isPending}
            onClick={() => cancel.mutate()}
          >
            {cancel.isPending ? 'Cancelling…' : 'Confirm cancel'}
          </Button>
        </div>
      </Modal>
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
    <section className="stack-sm" aria-labelledby="support-title">
      <h3 id="support-title" className="inline-icon" style={{ margin: 0 }}>
        <MessageSquare size={18} aria-hidden="true" />
        <span>Tomato Support</span>
      </h3>
      <div className="chip-row">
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
        {log.length === 0 && (
          <EmptyState description="Ask where your order is or why it is late." />
        )}
        {log.map((m, i) => (
          <p key={i} className={`bubble ${m.from}`} style={{ whiteSpace: 'pre-wrap' }}>
            <span className="sr-only">{m.from === 'you' ? 'You: ' : 'Support: '}</span>
            {m.text}
          </p>
        ))}
        {ask.isPending && <p className="loading">Looking into it…</p>}
      </div>
      {ask.error && (
        <ErrorState
          error={ask.error}
          onRetry={ask.variables ? () => ask.mutate(ask.variables) : undefined}
        />
      )}
      <form
        className="inline"
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask.mutate(question.trim());
        }}
      >
        <label style={{ flex: 1 }}>
          <span className="sr-only">Your question</span>
          <input
            className="ds-input"
            value={question}
            maxLength={2000}
            placeholder="Ask about your order"
            onChange={(e) => setQuestion(e.target.value)}
          />
        </label>
        <Button type="submit" loading={ask.isPending} disabled={!question.trim() || ask.isPending}>
          Send
        </Button>
      </form>
    </section>
  );
}
