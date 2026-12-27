import type { PubSub } from '../../platform/pubsub.js';
import type { DispatchService } from '../dispatch/index.js';
import type { LocationService, RiderPosition } from '../location/index.js';
import { isTerminal, toView, type Order, type OrdersService } from '../orders/index.js';
import { delayReason, type DelayConfig, type DelayReason } from './delay.js';
import { etaDetails, remainingPrepSeconds } from './eta.js';
import { estimateRoadRoute, type RoutingConfig } from './routing.js';
import type { Eta, RiderLocation, Snapshot } from './tracking.schemas.js';

const channel = (orderId: string) => `order:${orderId}`;

export type TrackEvent =
  | { event: 'snapshot'; data: Snapshot }
  | { event: 'status'; data: { status: string; order: Snapshot['order'] } }
  | { event: 'location'; data: RiderLocation }
  | { event: 'eta'; data: Eta };

export class TrackingService {
  constructor(
    private readonly orders: OrdersService,
    private readonly dispatch: DispatchService,
    private readonly location: LocationService,
    private readonly pubsub: PubSub,
    private readonly config: DelayConfig & {
      ETA_MIN_INTERVAL_MS: number;
      ROUTING_PROVIDER?: RoutingConfig['ROUTING_PROVIDER'];
      OSRM_BASE_URL?: string | undefined;
    },
  ) {
    // The message is only a nudge: viewers re-read the order, so late or reordered messages
    // can never show an old status.
    orders.onChange((order, change) => pubsub.publish(channel(order.id), { change }));
  }

  async eta(order: Order): Promise<Eta> {
    const now = new Date();
    let rider: Parameters<typeof etaDetails>[0]['rider'] = null;
    if (order.riderId && !isTerminal(order.status)) {
      const [position, route] = await Promise.all([
        this.location.get(order.riderId),
        this.dispatch.routeFor(order.riderId),
      ]);
      rider = { position, speedKmh: position?.speedKmh ?? null, stops: route.stops };
    }
    if (
      this.config.ROUTING_PROVIDER === 'osrm' &&
      this.config.OSRM_BASE_URL &&
      !isTerminal(order.status)
    ) {
      const last = rider
        ? rider.stops.findIndex((s) => s.type === 'DROP' && s.orderId === order.id)
        : -1;
      const path =
        rider && last >= 0
          ? [...(rider.position ? [rider.position] : []), ...rider.stops.slice(0, last + 1)]
          : [order.pickup, order.drop];
      const road = await estimateRoadRoute(path, rider?.speedKmh ?? null, {
        ROUTING_PROVIDER: 'osrm',
        OSRM_BASE_URL: this.config.OSRM_BASE_URL,
        ROAD_FACTOR: this.config.ROAD_FACTOR,
        DEFAULT_RIDER_SPEED_KMH: this.config.DEFAULT_RIDER_SPEED_KMH,
      });
      const totalSeconds = Math.round(remainingPrepSeconds(order, now) + road.durationSeconds);
      return {
        eta_seconds: totalSeconds,
        eta_at: new Date(now.getTime() + totalSeconds * 1000).toISOString(),
        distance_km: road.distanceKm,
        speed_kmh: rider?.speedKmh ?? this.config.DEFAULT_RIDER_SPEED_KMH,
      };
    }
    const { seconds, distanceKm, speedKmh } = etaDetails({ order, now, rider }, this.config);
    return {
      eta_seconds: seconds,
      eta_at: seconds === null ? null : new Date(now.getTime() + seconds * 1000).toISOString(),
      distance_km: distanceKm,
      speed_kmh: speedKmh,
    };
  }

  async riderLocation(order: Order): Promise<RiderLocation | null> {
    if (!order.riderId || isTerminal(order.status)) return null;
    const p = await this.location.get(order.riderId);
    return p && toLocation(p, p.online);
  }

  async delayReasons(list: Order[]): Promise<Map<string, DelayReason>> {
    const now = new Date();
    const live = await this.dispatch.ordersWithLiveOffer(list.map((o) => o.id));
    const online = new Set(list.some((o) => o.riderId) ? await this.location.onlineIds() : []);
    return new Map(
      list.map((order) => [
        order.id,
        delayReason(
          {
            order,
            now,
            hasLiveOffer: live.has(order.id),
            riderOnline: order.riderId !== null && online.has(order.riderId),
          },
          this.config,
        ),
      ]),
    );
  }

  async delayReason(order: Order): Promise<DelayReason> {
    return (await this.delayReasons([order])).get(order.id)!;
  }

  private async snapshot(order: Order): Promise<Snapshot> {
    const [eta, rider_location, delay_reason] = await Promise.all([
      this.eta(order),
      this.riderLocation(order),
      this.delayReason(order),
    ]);
    return { order: toView(order), status: order.status, rider_location, delay_reason, ...eta };
  }

  /**
   * Follows one order until it is finished or the returned function is called. The caller has
   * already checked that the viewer may see it. `end` is called after the final status.
   */
  async follow(
    orderId: string,
    send: (event: TrackEvent) => void,
    end: (err?: unknown) => void,
  ): Promise<() => void> {
    let closed = false;
    let current: Order | null = null;
    let lastEtaAt = 0;
    let stopLocation: { riderId: string; stop: () => void } | null = null;

    const emit = (event: TrackEvent) => {
      if (!closed) send(event);
    };
    const sendEta = async () => {
      if (!current) return;
      lastEtaAt = Date.now();
      emit({ event: 'eta', data: await this.eta(current) });
    };

    const watchRider = async (riderId: string | null) => {
      if (stopLocation?.riderId === riderId) return;
      stopLocation?.stop();
      stopLocation = null;
      if (!riderId) return;
      const stop = await this.location.subscribe(riderId, (p) => {
        emit({ event: 'location', data: toLocation(p, true) });
        if (Date.now() - lastEtaAt >= this.config.ETA_MIN_INTERVAL_MS) enqueue(sendEta);
      });
      // The viewer may have left while Redis was confirming the subscription.
      if (closed) stop();
      else stopLocation = { riderId, stop };
    };

    const refresh = async () => {
      const order = await this.orders.get(orderId);
      const first = current === null;
      const changed = first || JSON.stringify(toView(order)) !== JSON.stringify(toView(current!));
      if (!changed) return;
      current = order;
      const finished = isTerminal(order.status);
      await watchRider(finished ? null : order.riderId);
      if (first) {
        lastEtaAt = Date.now();
        emit({ event: 'snapshot', data: await this.snapshot(order) });
      } else {
        emit({ event: 'status', data: { status: order.status, order: toView(order) } });
        await sendEta();
      }
      if (finished) end();
    };

    // One step at a time keeps events in order and never runs two refreshes over each other.
    let tail = Promise.resolve();
    const enqueue = (step: () => Promise<void>) => {
      tail = tail.then(() => (closed ? undefined : step())).catch((err: unknown) => end(err));
    };

    // Subscribe before the first read, so a change in between is not missed.
    const stopOrder = await this.pubsub.subscribe(channel(orderId), () => enqueue(refresh));
    enqueue(refresh);
    return () => {
      closed = true;
      stopOrder();
      stopLocation?.stop();
    };
  }
}

function toLocation(p: RiderPosition, online: boolean): RiderLocation {
  return {
    rider_id: p.riderId,
    lat: p.lat,
    lng: p.lng,
    recorded_at: new Date(p.at).toISOString(),
    online,
  };
}
