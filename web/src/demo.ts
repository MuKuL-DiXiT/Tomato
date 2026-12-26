import { useCallback, useEffect, useRef, useState } from 'react';
import { distanceKm, moveTowards } from './format';
import type { Board, Order, Restaurant, Session } from './types';

const DEMO_PASS = 'demo-pass-1234';
const TICK_MS = 1_200;
const ARRIVED_KM = 0.05;

const DEMO_RESTAURANT_EMAILS: Record<string, string> = {
  'Basil & Brick': 'restaurant1@demo.test',
  'Curry Leaf Kitchen': 'restaurant2@demo.test',
  'Tandoor & Spice': 'restaurant3@demo.test',
};

async function callApi<T>(
  method: string,
  path: string,
  token: string | null,
  body?: unknown,
  headers?: Record<string, string>,
): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : undefined;
  if (!res.ok) {
    const msg =
      typeof data === 'object' && data && 'message' in data
        ? String(data.message)
        : `HTTP ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface DemoState {
  running: boolean;
  phase: string | null;
  error: string | null;
}

/**
 * Orchestrates a complete end-to-end live delivery demo using the real backend APIs:
 * places & pays an order (if needed), transitions the kitchen, brings a demo rider online,
 * accepts the dispatch offer, and moves the partner at a constant speed along the route.
 */
export function useLiveDemoSimulator() {
  const [state, setState] = useState<DemoState>({ running: false, phase: null, error: null });
  const abortRef = useRef(false);

  useEffect(() => {
    return () => {
      abortRef.current = true;
    };
  }, []);

  const stop = useCallback(() => {
    abortRef.current = true;
    setState((s) => ({ ...s, running: false, phase: 'Simulation stopped' }));
  }, []);

  const runForOrder = useCallback(async (orderId: string, speedKmh = 60) => {
    abortRef.current = false;
    setState({ running: true, phase: 'Starting live simulation…', error: null });
    try {
      const order = await (async () => {
        const cust = await callApi<Session>('POST', '/api/auth/login', null, {
          email: 'customer@demo.test',
          password: DEMO_PASS,
        });
        return callApi<Order>('GET', `/api/orders/${orderId}`, cust.token);
      })();

      const restEmail = DEMO_RESTAURANT_EMAILS[order.restaurant_name] ?? 'restaurant1@demo.test';
      const [restSession, riderSession] = await Promise.all([
        callApi<Session>('POST', '/api/auth/login', null, {
          email: restEmail,
          password: DEMO_PASS,
        }),
        callApi<Session>('POST', '/api/auth/login', null, {
          email: 'rider1@demo.test',
          password: DEMO_PASS,
        }),
      ]);
      const riderId = riderSession.user.id;

      if (order.payment_status === 'UNPAID' && order.status === 'PLACED') {
        setState({ running: true, phase: 'Processing test payment…', error: null });
        await callApi('POST', '/api/payments/mock/pay', restSession.token, { order_id: orderId });
        await sleep(1000);
      }
      if (abortRef.current) return;

      let latest = await callApi<Order>('GET', `/api/orders/${orderId}`, restSession.token);
      if (latest.status === 'PLACED') {
        setState({ running: true, phase: 'Restaurant accepting order…', error: null });
        await callApi('POST', `/api/orders/${orderId}/status`, restSession.token, {
          status: 'ACCEPTED',
        });
        await sleep(1200);
        latest = await callApi<Order>('GET', `/api/orders/${orderId}`, restSession.token);
      }
      if (abortRef.current) return;

      if (latest.status === 'ACCEPTED') {
        setState({ running: true, phase: 'Kitchen preparing food…', error: null });
        await sleep(1500);
        await callApi('POST', `/api/orders/${orderId}/status`, restSession.token, {
          status: 'READY',
        });
      }
      if (abortRef.current) return;

      // Bring rider online near the restaurant and wait for dispatch offer
      let pos = {
        lat: order.pickup.lat + 0.008,
        lng: order.pickup.lng - 0.008,
      };
      setState({ running: true, phase: 'Dispatching nearest delivery partner…', error: null });
      await callApi('POST', `/api/riders/${riderId}/location`, riderSession.token, pos);

      for (let i = 0; i < 20; i++) {
        if (abortRef.current) return;
        const board = await callApi<Board>(
          'GET',
          `/api/riders/${riderId}/board`,
          riderSession.token,
        );
        const offer = board.offers.find((o) => o.order_id === orderId);
        if (offer) {
          setState({
            running: true,
            phase: `Partner accepted! Heading to ${order.restaurant_name} at ${speedKmh} km/h`,
            error: null,
          });
          await callApi(
            'POST',
            `/api/riders/${riderId}/offers/${offer.offer_id}/accept`,
            riderSession.token,
            {},
          );
          break;
        }
        if (board.orders.some((o) => o.id === orderId)) break;
        await sleep(800);
      }

      // Phase 1: Travel to restaurant at constant speed
      while (!abortRef.current) {
        const d = distanceKm(pos, order.pickup);
        if (d <= ARRIVED_KM) {
          pos = { ...order.pickup };
          await callApi('POST', `/api/riders/${riderId}/location`, riderSession.token, pos);
          break;
        }
        pos = moveTowards(pos, order.pickup, (speedKmh * TICK_MS) / 3_600_000);
        await callApi('POST', `/api/riders/${riderId}/location`, riderSession.token, pos);
        setState({
          running: true,
          phase: `Partner en route to restaurant (${d.toFixed(2)} km left · ${speedKmh} km/h)`,
          error: null,
        });
        await sleep(TICK_MS);
      }
      if (abortRef.current) return;

      // Pick up order
      const beforePickup = await callApi<Order>(
        'GET',
        `/api/orders/${orderId}`,
        riderSession.token,
      );
      if (beforePickup.status === 'READY') {
        setState({ running: true, phase: 'Partner picked up order! Heading to you…', error: null });
        await callApi('POST', `/api/orders/${orderId}/status`, riderSession.token, {
          status: 'PICKED_UP',
        });
      }

      // Phase 2: Travel to customer at constant speed
      while (!abortRef.current) {
        const d = distanceKm(pos, order.drop);
        if (d <= ARRIVED_KM) {
          pos = { ...order.drop };
          await callApi('POST', `/api/riders/${riderId}/location`, riderSession.token, pos);
          break;
        }
        pos = moveTowards(pos, order.drop, (speedKmh * TICK_MS) / 3_600_000);
        await callApi('POST', `/api/riders/${riderId}/location`, riderSession.token, pos);
        setState({
          running: true,
          phase: `Partner on the way to you (${d.toFixed(2)} km left · ${speedKmh} km/h)`,
          error: null,
        });
        await sleep(TICK_MS);
      }
      if (abortRef.current) return;

      await callApi('POST', `/api/orders/${orderId}/status`, riderSession.token, {
        status: 'DELIVERED',
      });
      setState({ running: false, phase: 'Delivered! Demo complete.', error: null });
    } catch (err) {
      setState({
        running: false,
        phase: null,
        error: err instanceof Error ? err.message : 'Simulation failed',
      });
    }
  }, []);

  const launchFullDemo = useCallback(
    async (customerToken: string, onOrderCreated: (orderId: string) => void, speedKmh = 60) => {
      abortRef.current = false;
      setState({ running: true, phase: 'Creating demo order…', error: null });
      try {
        const { restaurants } = await callApi<{ restaurants: Restaurant[] }>(
          'GET',
          '/api/restaurants',
          customerToken,
        );
        const target =
          restaurants.find((r) => r.verification_status === 'VERIFIED' && r.menu.length > 0) ??
          restaurants.find((r) => r.menu.length > 0);
        if (!target) throw new Error('No restaurant with menu items available');
        const firstDish = target.menu[0]!;
        const order = await callApi<Order>(
          'POST',
          '/api/orders',
          customerToken,
          {
            restaurant_id: target.id,
            items: [{ menu_item_id: firstDish.id, quantity: 1 }],
            drop_address: 'Indiranagar 100ft Rd, Bengaluru',
          },
          { 'idempotency-key': crypto.randomUUID() },
        );
        onOrderCreated(order.id);
        await runForOrder(order.id, speedKmh);
      } catch (err) {
        setState({
          running: false,
          phase: null,
          error: err instanceof Error ? err.message : 'Could not launch demo',
        });
      }
    },
    [runForOrder],
  );

  return { state, runForOrder, launchFullDemo, stop };
}
