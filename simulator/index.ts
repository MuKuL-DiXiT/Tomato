import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { parseArgs } from 'node:util';
import { haversineKm, offsetKm, type LatLng } from '../src/platform/geo.js';
import { Api } from './api.js';

const { values: args } = parseArgs({
  options: {
    'base-url': { type: 'string', default: process.env['BASE_URL'] ?? 'http://localhost:3000' },
    profile: { type: 'string', default: 'default' },
    riders: { type: 'string' },
    orders: { type: 'string' },
    /** Seconds over which the orders arrive. */
    window: { type: 'string' },
    capacity: { type: 'string', default: '2' },
    /** Faster than real life so that deliveries finish and capacity frees within the run. */
    'speed-kmh': { type: 'string', default: '400' },
    /** Seconds to wait for the last deliveries after the last order. */
    drain: { type: 'string', default: '240' },
  },
});

const PROFILES: Record<string, { riders: number; orders: number; window: number }> = {
  default: { riders: 100, orders: 200, window: 60 },
  burst: { riders: 100, orders: 300, window: 120 },
};
const profile = PROFILES[args.profile];
if (!profile) {
  console.error(`Unknown profile ${args.profile}. Use one of: ${Object.keys(PROFILES).join(', ')}`);
  process.exit(2);
}
const riderCount = Number(args.riders ?? profile.riders);
const orderCount = Number(args.orders ?? profile.orders);
const windowSeconds = Number(args.window ?? profile.window);
const speedKmh = Number(args['speed-kmh']);

const NEAR: LatLng = { lat: 12.9716, lng: 77.5946 };
const PING_MS = 5_000;
const POLL_MS = 1_000;
const REJECT_RATE = 0.05;
const IGNORE_RATE = 0.03;
const DUPLICATE_RATE = 0.1;
const TRACKED_ORDERS = 10;

const between = (min: number, max: number) => min + Math.random() * (max - min);
const somewhere = (radiusKm: number) =>
  offsetKm(NEAR, radiusKm * Math.sqrt(Math.random()), between(0, 360));

interface Actor {
  id: string;
  token: string;
}
interface Order {
  id: string;
  status: string;
  rider_id: string | null;
  ready_at: string | null;
  assigned_at: string | null;
}
interface Stop extends LatLng {
  type: 'PICKUP' | 'DROP';
  order_id: string;
}

const api = new Api(args['base-url'].replace(/\/$/, ''));
const violations: string[] = [];
const acceptedBy = new Map<string, Set<string>>();
const placed: { id: string; customer: Actor }[] = [];
const delivered = new Set<string>();
let running = true;
let tracked = 0;
let trackedSawLocation = 0;
let trackedSawEnd = 0;

class Rider {
  private position = somewhere(3);
  private readonly held = new Set<string>();
  private readonly handled = new Set<string>();

  constructor(
    private readonly me: Actor,
    private readonly capacity: number,
  ) {}

  async run(): Promise<void> {
    await sleep(between(0, PING_MS));
    await this.ping();
    await Promise.all([
      this.every(PING_MS, () => this.ping()),
      this.every(POLL_MS, () => this.pollOffers()),
      this.every(500, () => this.drive()),
    ]);
    // Otherwise a run started within the offline window offers its orders to these riders.
    await api.call('POST', `/api/riders/${this.me.id}/offline`, this.me.token);
  }

  private async every(ms: number, step: () => Promise<unknown>): Promise<void> {
    while (running) {
      const started = Date.now();
      await step();
      await sleep(Math.max(0, ms - (Date.now() - started)));
    }
  }

  private ping() {
    return api.call('POST', `/api/riders/${this.me.id}/location`, this.me.token, {
      body: this.position,
    });
  }

  private async pollOffers(): Promise<void> {
    const heldBefore = [...this.held];
    const { body, status } = await api.call<{ offers: { offer_id: string; order_id: string }[] }>(
      'GET',
      `/api/riders/${this.me.id}/offers`,
      this.me.token,
    );
    if (status !== 200) return;
    // Orders held before and after the request were certainly held while the server answered.
    const held = heldBefore.filter((id) => this.held.has(id));
    const open = body.offers.filter((o) => !held.includes(o.order_id));
    if (held.length + open.length > this.capacity) {
      violations.push(
        `capacity: rider ${this.me.id} has ${held.length} orders and ${open.length} offers`,
      );
    }
    for (const offer of open) {
      if (this.handled.has(offer.offer_id)) continue;
      this.handled.add(offer.offer_id);
      void this.answer(offer.offer_id);
    }
  }

  private async answer(offerId: string): Promise<void> {
    await sleep(between(100, 1_500));
    const path = `/api/riders/${this.me.id}/offers/${offerId}`;
    const dice = Math.random();
    if (dice < IGNORE_RATE) return;
    if (dice < IGNORE_RATE + REJECT_RATE) {
      await api.call('POST', `${path}/reject`, this.me.token, { expect: ['OFFER_EXPIRED'] });
      return;
    }
    // Riders double-tap. Both answers must agree.
    const taps = Math.random() < DUPLICATE_RATE ? 2 : 1;
    const replies = await Promise.all(
      Array.from({ length: taps }, () =>
        api.call<{ order_id: string }>('POST', `${path}/accept`, this.me.token, {
          expect: ['OFFER_EXPIRED', 'OFFER_CANCELLED'],
        }),
      ),
    );
    for (const reply of replies) {
      if (reply.status !== 200) continue;
      const orderId = reply.body.order_id;
      const riders = acceptedBy.get(orderId) ?? new Set();
      acceptedBy.set(orderId, riders.add(this.me.id));
      if (riders.size > 1) violations.push(`double assignment: order ${orderId}`);
      this.held.add(orderId);
      if (this.held.size > this.capacity) {
        violations.push(`capacity: rider ${this.me.id} holds ${this.held.size} orders`);
      }
    }
  }

  /** Moves towards the next stop the server planned and reports the pickup or delivery there. */
  private async drive(): Promise<void> {
    if (this.held.size === 0) return;
    const { body, status } = await api.call<{ stops: Stop[] }>(
      'GET',
      `/api/riders/${this.me.id}/board`,
      this.me.token,
    );
    const stop = status === 200 ? body.stops[0] : undefined;
    if (!stop) return;
    const step = (speedKmh / 3600) * 0.5;
    const left = haversineKm(this.position, stop);
    if (left > step) {
      const share = step / left;
      this.position = {
        lat: this.position.lat + (stop.lat - this.position.lat) * share,
        lng: this.position.lng + (stop.lng - this.position.lng) * share,
      };
      return;
    }
    this.position = { lat: stop.lat, lng: stop.lng };
    const dropping = stop.type === 'DROP';
    // The server frees the slot before we see the answer, so stop counting it first.
    if (dropping) this.held.delete(stop.order_id);
    const res = await api.call('POST', `/api/orders/${stop.order_id}/status`, this.me.token, {
      body: { status: dropping ? 'DELIVERED' : 'PICKED_UP' },
    });
    if (dropping && res.status === 200) delivered.add(stop.order_id);
  }
}

async function placeOrder(customer: Actor, restaurant: Actor): Promise<void> {
  const key = randomUUID();
  const body = {
    restaurant_id: restaurant.id,
    items: [{ name: 'Margherita', quantity: 1 + Math.floor(Math.random() * 3) }],
    drop: somewhere(3),
  };
  const send = () => api.call<Order>('POST', '/api/orders', customer.token, { body, key });
  const replies = await Promise.all(Math.random() < DUPLICATE_RATE ? [send(), send()] : [send()]);
  const ids = new Set(replies.filter((r) => r.status === 201).map((r) => r.body.id));
  if (ids.size > 1) violations.push(`idempotency: key ${key} made ${ids.size} orders`);
  const [id] = ids;
  if (!id) return;
  placed.push({ id, customer });
  if (tracked < TRACKED_ORDERS) void track(id, customer);

  const setStatus = (status: string) =>
    api.call('POST', `/api/orders/${id}/status`, restaurant.token, { body: { status } });
  await api.call('POST', '/api/payments/mock/pay', customer.token, { body: { order_id: id } });
  await setStatus('ACCEPTED');
  await sleep(between(500, 3_000));
  await setStatus('READY');
}

/** Watches one order the way a customer's browser does. */
async function track(id: string, customer: Actor): Promise<void> {
  tracked++;
  try {
    const res = await fetch(`${api.baseUrl}/api/orders/${id}/track`, {
      headers: { authorization: `Bearer ${customer.token}` },
    });
    let text = '';
    const decoder = new TextDecoder();
    for await (const chunk of res.body!)
      text += decoder.decode(chunk as Uint8Array, { stream: true });
    if (text.includes('event: location')) trackedSawLocation++;
    if (text.includes('"status":"DELIVERED"')) trackedSawEnd++;
  } catch (err) {
    console.error(`tracking ${id} failed:`, err instanceof Error ? err.message : err);
  }
}

function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)]!;
}
const show = (v: number | null, unit: string) => (v === null ? 'n/a' : `${v.toFixed(2)} ${unit}`);

async function main(): Promise<void> {
  console.log(
    `Simulating ${riderCount} riders and ${orderCount} orders over ${windowSeconds} s against ${api.baseUrl}`,
  );
  const restaurantCount = Math.max(1, Math.round(orderCount / 15));
  const customerCount = Math.max(1, Math.round(orderCount / 4));
  const setup = await api.call<{ riders: Actor[]; restaurants: Actor[]; customers: Actor[] }>(
    'POST',
    '/api/eval/actors',
    null,
    {
      body: {
        riders: riderCount,
        restaurants: restaurantCount,
        customers: customerCount,
        near: NEAR,
        rider_capacity: Number(args.capacity),
      },
    },
  );
  if (setup.status !== 200) {
    console.error('Could not create actors. Is the server up with EVAL_HOOKS_ENABLED=true?');
    process.exit(2);
  }
  const { riders, restaurants, customers } = setup.body;
  const riderLoops = riders.map((r) => new Rider(r, Number(args.capacity)).run());

  const started = Date.now();
  const orderFlows: Promise<void>[] = [];
  for (let i = 0; i < orderCount; i++) {
    const due = started + (i / orderCount) * windowSeconds * 1000;
    await sleep(Math.max(0, due - Date.now()));
    orderFlows.push(
      placeOrder(customers[i % customers.length]!, restaurants[i % restaurants.length]!),
    );
  }
  await Promise.all(orderFlows);

  const deadline = Date.now() + Number(args.drain) * 1000;
  while (delivered.size < placed.length && Date.now() < deadline) {
    console.log(`  delivered ${delivered.size}/${placed.length}`);
    await sleep(5_000);
  }
  running = false;
  await Promise.all(riderLoops);

  const toAssign: number[] = [];
  const stuck: string[] = [];
  for (const { id, customer } of placed) {
    const { body: order } = await api.call<Order>('GET', `/api/orders/${id}`, customer.token);
    if (order.status !== 'DELIVERED') stuck.push(`${id} (${order.status})`);
    if (order.ready_at && order.assigned_at) {
      toAssign.push((Date.parse(order.assigned_at) - Date.parse(order.ready_at)) / 1000);
    }
    const [winner] = acceptedBy.get(id) ?? [];
    if (winner && order.rider_id !== winner) {
      violations.push(`double assignment: ${id} was won by ${winner} but shows ${order.rider_id}`);
    }
  }
  const doubles = violations.filter((v) => v.startsWith('double')).length;
  const overfull = violations.filter((v) => v.startsWith('capacity')).length;
  const errorRate = api.failed / api.requests;
  const missing = orderCount - placed.length;

  console.log(`
Result
  orders placed        ${placed.length}/${orderCount}
  orders delivered     ${placed.length - stuck.length}
  double assignments   ${doubles}
  capacity violations  ${overfull}
  duplicate orders     ${violations.length - doubles - overfull}
  stuck orders         ${stuck.length}
  time to assign p50   ${show(percentile(toAssign, 0.5), 's')}
  time to assign p95   ${show(percentile(toAssign, 0.95), 's')}
  http requests        ${api.requests}
  http latency p50     ${show(percentile(api.latencies, 0.5), 'ms')}
  http latency p95     ${show(percentile(api.latencies, 0.95), 'ms')}
  error rate           ${(errorRate * 100).toFixed(3)} %
  live streams         ${tracked} opened, ${trackedSawLocation} saw movement, ${trackedSawEnd} saw delivery
  duration             ${((Date.now() - started) / 1000).toFixed(0)} s`);
  for (const [what, n] of api.expected) console.log(`  expected: ${n} x ${what}`);
  for (const [what, n] of api.failures) console.log(`  FAILED: ${n} x ${what}`);
  for (const line of [...violations, ...stuck.map((s) => `stuck: ${s}`)].slice(0, 20)) {
    console.log(`  ${line}`);
  }
  const ok = violations.length === 0 && stuck.length === 0 && missing === 0 && errorRate <= 0.01;
  console.log(ok ? '\nAll invariants held.' : '\nINVARIANT BROKEN');
  process.exit(ok ? 0 : 1);
}

await main();
