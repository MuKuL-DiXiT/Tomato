import { randomUUID } from 'node:crypto';
import type { Role } from '../platform/actor.js';
import type { Db } from '../platform/db.js';
import { offsetKm, type LatLng } from '../platform/geo.js';
import type { AuthService } from '../modules/auth/index.js';
import type { OrdersService } from '../modules/orders/index.js';
import type { RidersService } from '../modules/riders/index.js';

export interface ActorCounts {
  riders: number;
  restaurants: number;
  customers: number;
  near: LatLng;
  rider_capacity: number;
}

const MENU = [
  { name: 'Margherita', price: 24_900 },
  { name: 'Paneer Tikka Roll', price: 18_900 },
  { name: 'Veg Biryani', price: 21_900 },
];

/** Even spread over a disc, the same for the same count, so tests are repeatable. */
function scatter(near: LatLng, index: number, count: number, radiusKm: number): LatLng {
  return offsetKm(near, radiusKm * Math.sqrt((index + 0.5) / count), index * 137.508);
}

/** Creates actors with ready-made tokens for automated tests. Never enable it for real users. */
export class EvalService {
  constructor(
    private readonly db: Db,
    private readonly auth: AuthService,
    private readonly riders: RidersService,
    private readonly orders: OrdersService,
  ) {}

  async createActors(input: ActorCounts) {
    const make = (role: Role, count: number, radiusKm: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: randomUUID(),
        role,
        name: `Eval ${role} ${i + 1}`,
        home: scatter(input.near, i, count, radiusKm),
      }));
    const riders = make('rider', input.riders, 2);
    const restaurants = make('restaurant', input.restaurants, 1);
    const customers = make('customer', input.customers, 2);

    await this.db.transaction(async (tx) => {
      await this.auth.createTokenOnlyUsers([...riders, ...restaurants, ...customers], tx);
      await this.riders.create(
        riders.map((r) => ({ id: r.id, capacity: input.rider_capacity })),
        tx,
      );
      await this.orders.createRestaurants(
        restaurants.map((r) => ({ id: r.id, name: r.name, location: r.home })),
        MENU,
        tx,
      );
    });

    const withToken = (list: { id: string; role: Role }[]) =>
      Promise.all(
        list.map(async ({ id, role }) => ({ id, token: await this.auth.issueToken({ id, role }) })),
      );
    return {
      riders: (await withToken(riders)).map((r) => ({ ...r, capacity: input.rider_capacity })),
      restaurants: await withToken(restaurants),
      customers: await withToken(customers),
    };
  }
}
