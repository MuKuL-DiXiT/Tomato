import type { LocationService } from '../location/index.js';
import { toView, type Order, type OrdersService } from '../orders/index.js';
import type { RidersService } from '../riders/index.js';
import type { DispatchRepository } from './dispatch.repository.js';
import type { Board } from './dispatch.schemas.js';
import { planRoute, type Route, type RouteJob } from './routing.js';

/** Read side of dispatch: what riders, tracking and support need to know. */
export class DispatchService {
  constructor(
    private readonly repo: DispatchRepository,
    private readonly orders: OrdersService,
    private readonly riders: RidersService,
    private readonly location: LocationService,
  ) {}

  /** The rider's remaining stops, in the order to visit them, from where they are now. */
  async routeFor(riderId: string): Promise<Route> {
    const [active, position] = await Promise.all([
      this.orders.activeForRiders([riderId]),
      this.location.get(riderId),
    ]);
    return planRoute(position, active.map(toRouteJob));
  }

  /** Whether a rider is being asked about this order right now. */
  async hasLiveOffer(orderId: string): Promise<boolean> {
    return (await this.repo.withLiveOffer([orderId])).size > 0;
  }

  ordersWithLiveOffer(orderIds: string[]): Promise<Set<string>> {
    return this.repo.withLiveOffer(orderIds);
  }

  /** Everything the rider app shows on one screen. */
  async board(riderId: string): Promise<Board> {
    const [rider, position, live, active] = await Promise.all([
      this.riders.get(riderId),
      this.location.get(riderId),
      this.repo.listLiveForRiders([riderId]),
      this.orders.activeForRiders([riderId]),
    ]);
    const offered = new Map(
      (await this.orders.getMany(live.map((o) => o.orderId))).map((o) => [o.id, o]),
    );
    const now = Date.now();
    return {
      online: position?.online ?? false,
      position: position && { lat: position.lat, lng: position.lng },
      capacity: rider.capacity,
      load: rider.load,
      offers: live.flatMap((offer) => {
        const order = offered.get(offer.orderId);
        if (!order) return [];
        return [
          {
            offer_id: offer.id,
            order_id: offer.orderId,
            restaurant_name: order.restaurantName,
            pickup: order.pickup,
            drop: order.drop,
            distance_m: offer.distanceM,
            expires_at: offer.expiresAt.toISOString(),
            seconds_left: Math.max(0, (offer.expiresAt.getTime() - now) / 1000),
          },
        ];
      }),
      orders: active.map(toView),
      stops: planRoute(position, active.map(toRouteJob)).stops.map((s) => ({
        type: s.type,
        order_id: s.orderId,
        lat: s.lat,
        lng: s.lng,
      })),
    };
  }
}

export function toRouteJob(order: Order): RouteJob {
  return {
    orderId: order.id,
    pickup: order.pickup,
    drop: order.drop,
    pickedUp: order.status === 'PICKED_UP',
  };
}
