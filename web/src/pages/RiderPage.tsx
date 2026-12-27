import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigation, Radio } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { CONSTANT_RIDER_SPEED_KMH, distanceKm, moveTowards, shortId } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import { useSession } from '../session';
import { cssToken } from '../theme';
import type { Board, LatLng, Offer, Order, OrderStatus, Stop } from '../types';
import {
  Badge,
  Button,
  EmptyState,
  ErrorState,
  Items,
  Loaded,
  SegmentedControl,
  StatusTag,
} from '../ui';

const PING_MS = 5_000;
const CITY: LatLng = { lat: 12.9716, lng: 77.5946 };
const ARRIVED_KM = 0.05;

function useLocationFeed(
  riderId: string,
  online: boolean,
  mode: 'gps' | 'demo',
  board: Board | undefined,
  kmh: number,
) {
  const { session } = useSession();
  const [position, setPosition] = useState<LatLng | null>(null);
  const [gpsStatus, setGpsStatus] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const latest = useRef({ board, kmh, position });
  useEffect(() => {
    latest.current = { board, kmh, position };
  });

  useEffect(() => {
    if (!online) return;
    let stopped = false;

    if (mode === 'gps') {
      if (!('geolocation' in navigator)) return;
      let lastSent = 0;
      const watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setPosition(next);
          setGpsStatus(`GPS active (±${Math.round(pos.coords.accuracy)} m)`);
          const now = Date.now();
          if (now - lastSent >= PING_MS) {
            lastSent = now;
            void api('POST', `/api/riders/${riderId}/location`, next).catch((err) => {
              if (!stopped) setError(err as Error);
            });
          }
        },
        (err) => {
          if (!stopped) setGpsStatus(`GPS error: ${err.message}. Switch to Demo mode to test.`);
        },
        { enableHighAccuracy: true, maximumAge: 5_000, timeout: 10_000 },
      );
      return () => {
        stopped = true;
        navigator.geolocation.clearWatch(watchId);
      };
    }

    const ping = async () => {
      const { board: b, kmh: speed, position: at } = latest.current;
      const here = at ?? b?.position ?? session?.user.home ?? CITY;
      const target = b?.stops[0];
      const next = target ? moveTowards(here, target, (speed * PING_MS) / 3_600_000) : here;
      try {
        await api('POST', `/api/riders/${riderId}/location`, { lat: next.lat, lng: next.lng });
        if (stopped) return;
        setPosition(next);
        setError(null);
      } catch (err) {
        if (!stopped) setError(err as Error);
      }
    };
    void ping();
    const timer = setInterval(() => void ping(), PING_MS);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [online, mode, riderId, session]);

  const effectiveGpsStatus =
    online && mode === 'gps'
      ? !('geolocation' in navigator)
        ? 'Device GPS is unavailable in this browser.'
        : (gpsStatus ?? 'Waiting for device GPS signal…')
      : null;

  return { position, gpsStatus: effectiveGpsStatus, error };
}

export default function RiderPage() {
  const { session } = useSession();
  const riderId = session!.user.id;
  const queries = useQueryClient();
  const [online, setOnline] = useState(false);
  const [locMode, setLocMode] = useState<'gps' | 'demo'>('demo');
  const [kmh, setKmh] = useState(CONSTANT_RIDER_SPEED_KMH);

  const board = useQuery({
    queryKey: ['board', riderId],
    queryFn: () => api<Board>('GET', `/api/riders/${riderId}/board`),
    refetchInterval: 1_000,
    refetchIntervalInBackground: true,
  });

  const ride = useLocationFeed(riderId, online, locMode, board.data, kmh);
  const goOffline = useMutation({
    mutationFn: () => api('POST', `/api/riders/${riderId}/offline`),
    onSettled: () => queries.invalidateQueries({ queryKey: ['board', riderId] }),
  });

  const seenOffers = useRef(new Set<string>());
  useEffect(() => {
    const offers = board.data?.offers ?? [];
    for (const o of offers) {
      if (seenOffers.current.has(o.offer_id)) continue;
      seenOffers.current.add(o.offer_id);
      if ('vibrate' in navigator) navigator.vibrate([120, 60, 120]);
      if ('Notification' in window && Notification.permission === 'granted') {
        new Notification('New delivery offer', {
          body: `${o.restaurant_name} · ${(o.distance_m / 1000).toFixed(1)} km away`,
        });
      }
    }
  }, [board.data?.offers]);

  const here = ride.position ?? board.data?.position ?? null;
  const pins = useMemo<Pin[]>(
    () => [
      ...(here ? [{ ...here, id: 'me', kind: 'rider', label: 'You' } as const] : []),
      ...(board.data?.stops ?? []).map((s): Pin => ({
        lat: s.lat,
        lng: s.lng,
        id: `${s.type}-${s.order_id}`,
        kind: s.type === 'PICKUP' ? 'restaurant' : 'home',
        label: `${s.type === 'PICKUP' ? 'Pick up' : 'Deliver'} ${shortId(s.order_id)}`,
      })),
    ],
    [here, board.data?.stops],
  );

  const routes = useMemo<MapRoute[]>(() => {
    const stops = board.data?.stops ?? [];
    if (!here || stops.length === 0) return [];
    return [
      { id: 'rider-route', points: [here, ...stops], color: cssToken('--accent', '#d9855f') },
    ];
  }, [here, board.data?.stops]);

  return (
    <div className="tracking-layout rider-phone-first">
      <section
        className="ds-card compact tracking-sheet snap-mid stack-md"
        aria-label="Rider controls"
      >
        <div className={`rider-status-bar${online ? ' online' : ''}`}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.5rem' }}>
              {online ? 'You are online' : 'You are offline'}
            </h1>
            <small>{online ? 'Ready for dispatch offers' : 'Go online to receive offers'}</small>
          </div>
          <Button
            variant={online ? 'secondary' : 'primary'}
            className="rider-big-btn"
            loading={goOffline.isPending}
            onClick={() => {
              if (!online && 'Notification' in window && Notification.permission === 'default') {
                void Notification.requestPermission();
              }
              if (online) goOffline.mutate();
              setOnline(!online);
            }}
          >
            <Radio size={18} aria-hidden="true" />
            <span>{online ? 'Go offline' : 'Go online'}</span>
          </Button>
        </div>

        <div className="row" style={{ flexWrap: 'wrap', gap: '8px' }}>
          <SegmentedControl
            label="Location source"
            options={[
              { value: 'gps', label: 'Device GPS' },
              { value: 'demo', label: 'Demo ride' },
            ]}
            value={locMode}
            onChange={setLocMode}
          />
          {locMode === 'demo' && (
            <SegmentedControl
              label="Demo speed"
              options={[
                { value: '30', label: '30 km/h' },
                { value: '60', label: '60 km/h' },
              ]}
              value={String(kmh)}
              onChange={(v) => setKmh(Number(v))}
            />
          )}
        </div>

        {ride.gpsStatus && (
          <p className="note" role="status">
            <span className="inline-icon">
              <Navigation size={16} aria-hidden="true" />
              <span>{ride.gpsStatus}</span>
            </span>
          </p>
        )}

        {ride.error && <ErrorState error={ride.error} />}
        {goOffline.error && <ErrorState error={goOffline.error} />}

        <Loaded query={board}>
          {(b) => (
            <div className="stack-md">
              <section className="stack-xs" aria-labelledby="offers">
                <h2 id="offers" style={{ margin: 0 }}>
                  Offers
                </h2>
                <div aria-live="polite">
                  {b.offers.length === 0 ? (
                    <EmptyState
                      description={
                        !online
                          ? 'Go online to get offers.'
                          : b.load >= b.capacity
                            ? 'At full capacity.'
                            : 'Waiting for nearby orders.'
                      }
                    />
                  ) : (
                    <ul className="list">
                      {b.offers.map((o) => (
                        <OfferCard key={o.offer_id} riderId={riderId} offer={o} />
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section className="stack-xs" aria-labelledby="trip">
                <div className="row">
                  <h2 id="trip" style={{ margin: 0 }}>
                    Active trip
                  </h2>
                  <Badge tone="neutral">
                    {b.load} / {b.capacity} slots
                  </Badge>
                </div>
                {b.orders.length === 0 ? (
                  <EmptyState description="No active deliveries." />
                ) : (
                  <ul className="list">
                    {b.orders.map((o) => (
                      <Delivery key={o.id} order={o} stops={b.stops} here={here} />
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}
        </Loaded>
      </section>

      <div className="tracking-map-pane">
        <MapView pins={pins} routes={routes} label="Rider route map" height={480} />
      </div>
    </div>
  );
}

function useSecondsLeft(seconds: number): number {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const end = Date.now() + seconds * 1000;
    const tick = () => setLeft(Math.max(0, (end - Date.now()) / 1000));
    tick();
    const timer = setInterval(tick, 250);
    return () => clearInterval(timer);
  }, [seconds]);
  return Math.ceil(left);
}

function OfferCard({ riderId, offer }: { riderId: string; offer: Offer }) {
  const queries = useQueryClient();
  const left = useSecondsLeft(offer.seconds_left);
  const answer = useMutation({
    mutationFn: (action: 'accept' | 'reject') =>
      api('POST', `/api/riders/${riderId}/offers/${offer.offer_id}/${action}`),
    onSettled: () => queries.invalidateQueries({ queryKey: ['board', riderId] }),
  });
  const closed = answer.isPending || answer.isSuccess || left === 0;
  const pct = Math.max(0, Math.min(100, (left / 30) * 100));

  return (
    <li className={`ds-card compact offer${left === 0 ? ' expired' : ''}`}>
      <div className="row">
        <div>
          <strong>{offer.restaurant_name}</strong>
          <small style={{ display: 'block' }}>
            {(offer.distance_m / 1000).toFixed(1)} km to pickup
          </small>
        </div>
        <span className={`countdown-ring${left <= 10 ? ' warn' : ''}`} aria-live="off">
          <svg viewBox="0 0 36 36" width="40" height="40" aria-hidden="true">
            <circle cx="18" cy="18" r="15" className="ring-bg" />
            <circle cx="18" cy="18" r="15" className="ring-fg" strokeDasharray={`${pct} 100`} />
          </svg>
          <span>{left === 0 ? '0s' : `${left}s`}</span>
        </span>
      </div>
      {left === 0 && <small>Offer expired</small>}
      {answer.error && <ErrorState error={answer.error} />}
      <div className="actions" style={{ marginTop: '8px' }}>
        <Button
          variant="primary"
          className="rider-big-btn"
          style={{ flex: 2 }}
          disabled={closed}
          onClick={() => answer.mutate('accept')}
        >
          Accept
        </Button>
        <Button
          variant="ghost"
          className="rider-big-btn"
          style={{ flex: 1 }}
          disabled={closed}
          onClick={() => answer.mutate('reject')}
        >
          Reject
        </Button>
      </div>
    </li>
  );
}

function Delivery({ order, stops, here }: { order: Order; stops: Stop[]; here: LatLng | null }) {
  const queries = useQueryClient();
  const [confirmReady, setConfirmReady] = useState(false);
  const move = useMutation({
    mutationFn: (status: OrderStatus) =>
      api<Order>('POST', `/api/orders/${order.id}/status`, { status }),
    onSuccess: () => setConfirmReady(false),
    onSettled: () => queries.invalidateQueries({ queryKey: ['board'] }),
  });
  const pickedUp = order.status === 'PICKED_UP';
  const target = pickedUp ? order.drop : order.pickup;
  const km = here ? distanceKm(here, target) : null;
  const isNext = stops[0]?.order_id === order.id;

  return (
    <li className="ds-card compact stack-xs">
      <div className="row">
        <div>
          <strong>{order.restaurant_name}</strong>
          <small style={{ display: 'block' }}>
            {shortId(order.id)} · {pickedUp ? 'Deliver to customer' : 'Pick up at kitchen'}
          </small>
        </div>
        <StatusTag status={order.status} />
      </div>
      {order.drop_address && <p style={{ margin: 0 }}>{order.drop_address}</p>}
      <Items items={order.items} />
      {km !== null && (
        <Badge tone={km <= ARRIVED_KM ? 'success' : 'neutral'}>
          {km <= ARRIVED_KM ? 'You have arrived' : `${km.toFixed(2)} km away`}
        </Badge>
      )}
      {move.error && <ErrorState error={move.error} />}
      {isNext &&
        (!confirmReady ? (
          <Button
            variant="primary"
            className="rider-big-btn"
            style={{ width: '100%', marginTop: '6px' }}
            onClick={() => setConfirmReady(true)}
          >
            {pickedUp ? 'Mark delivered' : 'Confirm pickup'}
          </Button>
        ) : (
          <div className="actions" style={{ marginTop: '6px' }}>
            <Button
              variant="ghost"
              className="rider-big-btn"
              onClick={() => setConfirmReady(false)}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              className="rider-big-btn"
              loading={move.isPending}
              disabled={move.isPending}
              onClick={() => move.mutate(pickedUp ? 'DELIVERED' : 'PICKED_UP')}
            >
              {move.isPending
                ? 'Saving…'
                : pickedUp
                  ? 'Tap to confirm delivery'
                  : 'Tap to confirm pickup'}
            </Button>
          </div>
        ))}
    </li>
  );
}
