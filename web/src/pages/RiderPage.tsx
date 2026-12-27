import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Navigation, Radio } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { CONSTANT_RIDER_SPEED_KMH, distanceKm, moveTowards, shortId } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import { useSession } from '../session';
import type { Board, LatLng, Offer, Order, OrderStatus, Stop } from '../types';
import { Empty, ErrorNote, Items, Loaded, SegmentedControl, StatusTag } from '../ui';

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
    return [{ id: 'rider-route', points: [here, ...stops], color: '#e23744' }];
  }, [here, board.data?.stops]);

  return (
    <div className="tracking-layout">
      <div className="tracking-map-pane">
        <MapView pins={pins} routes={routes} label="Rider route map" height={420} />
      </div>

      <section className="card tracking-sheet snap-mid" aria-label="Rider controls">
        <div className={`rider-status-bar${online ? ' online' : ''}`}>
          <div>
            <h1 style={{ margin: 0 }}>{online ? 'You are online' : 'You are offline'}</h1>
            <small>{online ? 'Ready for dispatch offers' : 'Go online to receive offers'}</small>
          </div>
          <button
            type="button"
            className={`btn rider-big-btn ${online ? 'btn-secondary' : 'btn-primary'}`}
            disabled={goOffline.isPending}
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
          </button>
        </div>

        <div className="row" style={{ margin: '0.75rem 0' }}>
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
        <p className="note" style={{ marginBottom: '0.75rem' }}>
          Keep this screen open while online. Mobile browsers pause GPS when the screen locks.
        </p>

        {ride.error && <ErrorNote error={ride.error} />}
        {goOffline.error && <ErrorNote error={goOffline.error} />}

        <Loaded query={board}>
          {(b) => (
            <div className="stack-md">
              <section aria-labelledby="offers">
                <h2 id="offers">Offers</h2>
                <div aria-live="polite">
                  {b.offers.length === 0 ? (
                    <Empty>
                      {!online
                        ? 'Go online to get offers.'
                        : b.load >= b.capacity
                          ? 'At full capacity.'
                          : 'Waiting for nearby orders.'}
                    </Empty>
                  ) : (
                    <ul className="list">
                      {b.offers.map((o) => (
                        <OfferCard key={o.offer_id} riderId={riderId} offer={o} />
                      ))}
                    </ul>
                  )}
                </div>
              </section>

              <section aria-labelledby="trip">
                <h2 id="trip">
                  Active trip{' '}
                  <small>
                    {b.load} / {b.capacity} slots
                  </small>
                </h2>
                {b.orders.length === 0 ? (
                  <Empty>No active deliveries.</Empty>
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
    <li className={`card offer${left === 0 ? ' expired' : ''}`}>
      <div className="row">
        <div>
          <strong>{offer.restaurant_name}</strong>
          <small>{(offer.distance_m / 1000).toFixed(1)} km to pickup</small>
        </div>
        <span className={`countdown-ring${left <= 10 ? ' warn' : ''}`} aria-live="off">
          <svg viewBox="0 0 36 36" width="38" height="38" aria-hidden="true">
            <circle cx="18" cy="18" r="15" className="ring-bg" />
            <circle cx="18" cy="18" r="15" className="ring-fg" strokeDasharray={`${pct} 100`} />
          </svg>
          <span>{left === 0 ? '0s' : `${left}s`}</span>
        </span>
      </div>
      {left === 0 && <small>Offer expired</small>}
      {answer.error && <ErrorNote error={answer.error} />}
      <div className="actions">
        <button
          type="button"
          className="btn btn-primary rider-big-btn"
          style={{ flex: 2 }}
          disabled={closed}
          onClick={() => answer.mutate('accept')}
        >
          Accept
        </button>
        <button
          type="button"
          className="quiet rider-big-btn"
          style={{ flex: 1 }}
          disabled={closed}
          onClick={() => answer.mutate('reject')}
        >
          Reject
        </button>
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
    <li className="card">
      <div className="row">
        <span>
          <strong>{order.restaurant_name}</strong>
          <small>
            {shortId(order.id)} · {pickedUp ? 'Deliver to customer' : 'Pick up at kitchen'}
          </small>
        </span>
        <StatusTag status={order.status} />
      </div>
      {order.drop_address && <p style={{ margin: '0.25rem 0' }}>{order.drop_address}</p>}
      <Items items={order.items} />
      {km !== null && (
        <p style={{ margin: '0.25rem 0' }}>
          {km <= ARRIVED_KM ? 'You have arrived.' : `${km.toFixed(2)} km away`}
        </p>
      )}
      {move.error && <ErrorNote error={move.error} />}
      {isNext &&
        (!confirmReady ? (
          <button
            type="button"
            className="btn btn-primary rider-big-btn"
            style={{ width: '100%', marginTop: '0.5rem' }}
            onClick={() => setConfirmReady(true)}
          >
            {pickedUp ? 'Mark delivered' : 'Confirm pickup'}
          </button>
        ) : (
          <div className="actions" style={{ marginTop: '0.5rem' }}>
            <button
              type="button"
              className="quiet rider-big-btn"
              onClick={() => setConfirmReady(false)}
            >
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary rider-big-btn"
              disabled={move.isPending}
              onClick={() => move.mutate(pickedUp ? 'DELIVERED' : 'PICKED_UP')}
            >
              {move.isPending
                ? 'Saving…'
                : pickedUp
                  ? 'Tap to confirm delivery'
                  : 'Tap to confirm pickup'}
            </button>
          </div>
        ))}
    </li>
  );
}
