import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import { CONSTANT_RIDER_SPEED_KMH, distanceKm, moveTowards, shortId } from '../format';
import { LazyMap as MapView } from '../LazyMap';
import type { MapRoute, Pin } from '../map';
import { useSession } from '../session';
import type { Board, LatLng, Offer, Order, OrderStatus, Stop } from '../types';
import { Empty, ErrorNote, Items, Loaded, StatusTag } from '../ui';

const PING_MS = 5_000;
const CITY: LatLng = { lat: 12.9716, lng: 77.5946 };
/** Close enough to a stop to count as arrived. */
const ARRIVED_KM = 0.05;

/**
 * Pretends to ride: every five seconds it moves towards the next stop and reports the position,
 * exactly as a phone with GPS would.
 */
function useSimulatedRide(riderId: string, online: boolean, board: Board | undefined, kmh: number) {
  const { session } = useSession();
  const [position, setPosition] = useState<LatLng | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const latest = useRef({ board, kmh, position });
  useEffect(() => {
    latest.current = { board, kmh, position };
  });

  useEffect(() => {
    if (!online) return;
    let stopped = false;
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
  }, [online, riderId, session]);

  return { position, error };
}

export default function RiderPage() {
  const { session } = useSession();
  const riderId = session!.user.id;
  const queries = useQueryClient();
  const [online, setOnline] = useState(false);
  const [kmh, setKmh] = useState(CONSTANT_RIDER_SPEED_KMH);
  const board = useQuery({
    queryKey: ['board', riderId],
    queryFn: () => api<Board>('GET', `/api/riders/${riderId}/board`),
    refetchInterval: 1_000,
    // An offer must not be missed because another tab is in front.
    refetchIntervalInBackground: true,
  });
  const ride = useSimulatedRide(riderId, online, board.data, kmh);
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
    <>
      <div className="row">
        <h1>{online ? 'You are online' : 'You are offline'}</h1>
        <button
          type="button"
          className={online ? 'quiet' : ''}
          disabled={goOffline.isPending}
          onClick={() => {
            if (!online && 'Notification' in window && Notification.permission === 'default') {
              void Notification.requestPermission();
            }
            if (online) goOffline.mutate();
            setOnline(!online);
          }}
        >
          {online ? 'Go offline' : 'Go online'}
        </button>
      </div>
      <p className="note" style={{ marginBottom: '0.75rem' }}>
        Keep this app open while online. Mobile browsers pause GPS and offer polling when the screen
        locks.
      </p>
      {ride.error && <ErrorNote error={ride.error} />}
      {goOffline.error && <ErrorNote error={goOffline.error} />}
      <Loaded query={board}>
        {(b) => (
          <div className="columns">
            <div>
              <section aria-labelledby="offers">
                <h2 id="offers">Offers</h2>
                <div aria-live="polite">
                  {b.offers.length === 0 ? (
                    <Empty>
                      {!online
                        ? 'Go online to get offers.'
                        : b.load >= b.capacity
                          ? 'You are carrying as much as you can.'
                          : 'Waiting for the next order.'}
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
                  Your trip{' '}
                  <small>
                    {b.load} of {b.capacity} slots used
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
            <section aria-labelledby="ride">
              <h2 id="ride">Simulated ride</h2>
              <label>
                Constant partner speed
                <select value={kmh} onChange={(e) => setKmh(Number(e.target.value))}>
                  <option value={30}>30 km/h (constant city speed)</option>
                  <option value={60}>60 km/h (2× demo speed)</option>
                </select>
              </label>
              <MapView pins={pins} routes={routes} label="Map of your position and stops" />
            </section>
          </div>
        )}
      </Loaded>
    </>
  );
}

/** Counts down between refreshes. The server decides whether an accept is in time. */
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
    mutationFn: (verb: 'accept' | 'reject') =>
      api('POST', `/api/riders/${riderId}/offers/${offer.offer_id}/${verb}`),
    onSettled: () => queries.invalidateQueries({ queryKey: ['board', riderId] }),
  });
  const closed = answer.isPending || answer.isSuccess || left === 0;
  return (
    <li className="card offer">
      <div className="row">
        <span>
          <strong>{offer.restaurant_name}</strong>
          <small>
            {(offer.distance_m / 1000).toFixed(1)} km to pickup, then{' '}
            {distanceKm(offer.pickup, offer.drop).toFixed(1)} km to the customer
          </small>
        </span>
        <span className="countdown" role="timer" aria-live="off" aria-label="Seconds left">
          {left}s
        </span>
      </div>
      {answer.error && <ErrorNote error={answer.error} />}
      <div className="actions">
        <button type="button" disabled={closed} onClick={() => answer.mutate('accept')}>
          Accept
        </button>
        <button
          type="button"
          className="quiet"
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
  const move = useMutation({
    mutationFn: (status: OrderStatus) =>
      api<Order>('POST', `/api/orders/${order.id}/status`, { status }),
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
            {shortId(order.id)}
            {pickedUp && order.drop_address ? `, to ${order.drop_address}` : ''}
          </small>
        </span>
        <StatusTag status={order.status} />
      </div>
      <Items items={order.items} />
      <p>
        {isNext ? 'Next stop: ' : 'Later: '}
        {pickedUp ? 'the customer' : 'the restaurant'}
        {km !== null && (km <= ARRIVED_KM ? '. You have arrived.' : `, ${km.toFixed(1)} km away.`)}
      </p>
      {move.error && <ErrorNote error={move.error} />}
      <button
        type="button"
        disabled={move.isPending}
        onClick={() => move.mutate(pickedUp ? 'DELIVERED' : 'PICKED_UP')}
      >
        {pickedUp ? 'Mark as delivered' : 'Mark as picked up'}
      </button>
    </li>
  );
}
