import type { Config } from '../config.js';
import type { Container } from '../container.js';
import { offsetKm } from '../platform/geo.js';

const DEMO_PASSWORD = 'demo-pass-1234';

/** Creates the admin and, if asked, demo accounts. Safe to run on every start. */
export async function seed(c: Container, config: Config): Promise<void> {
  if (config.ADMIN_EMAIL && config.ADMIN_PASSWORD) {
    await ensure(c, config.ADMIN_EMAIL, async () => {
      await c.auth.createAccount({
        role: 'admin',
        name: 'Admin',
        email: config.ADMIN_EMAIL as string,
        password: config.ADMIN_PASSWORD as string,
      });
    });
  }
  if (!config.SEED_DEMO_DATA) return;

  const city = { lat: config.CITY_LAT, lng: config.CITY_LNG };
  await ensure(c, 'customer@demo.test', async () => {
    await c.auth.createAccount({
      role: 'customer',
      name: 'Demo Customer',
      email: 'customer@demo.test',
      password: DEMO_PASSWORD,
      home: offsetKm(city, 2, 60),
    });
  });
  const restaurants = [
    {
      email: 'restaurant1@demo.test',
      name: 'Basil & Brick',
      at: offsetKm(city, 0.6, 200),
      menu: [
        { name: 'Margherita', price: 24_900 },
        { name: 'Burrata Pizza', price: 39_900 },
        { name: 'Garlic Bread', price: 12_900 },
      ],
    },
    {
      email: 'restaurant2@demo.test',
      name: 'Curry Leaf Kitchen',
      at: offsetKm(city, 1.1, 320),
      menu: [
        { name: 'Masala Dosa', price: 11_900 },
        { name: 'Veg Biryani', price: 21_900 },
        { name: 'Filter Coffee', price: 4_900 },
      ],
    },
  ];
  for (const r of restaurants) {
    await ensure(c, r.email, () =>
      c.database.db.transaction(async (tx) => {
        const user = await c.auth.createAccount(
          { role: 'restaurant', name: r.name, email: r.email, password: DEMO_PASSWORD, home: r.at },
          tx,
        );
        await c.orders.createRestaurants(
          [{ id: user.id, name: r.name, location: r.at }],
          r.menu,
          tx,
        );
      }),
    );
  }
  for (const [i, bearing] of [20, 140, 260].entries()) {
    const email = `rider${i + 1}@demo.test`;
    await ensure(c, email, () =>
      c.database.db.transaction(async (tx) => {
        const user = await c.auth.createAccount(
          {
            role: 'rider',
            name: `Demo Rider ${i + 1}`,
            email,
            password: DEMO_PASSWORD,
            home: offsetKm(city, 1.5, bearing),
          },
          tx,
        );
        await c.riders.create([{ id: user.id, capacity: 2 }], tx);
      }),
    );
  }
}

async function ensure(c: Container, email: string, create: () => Promise<void>): Promise<void> {
  if (await c.auth.emailExists(email)) return;
  try {
    await create();
    c.logger.info({ email }, 'seeded account');
  } catch (err) {
    // Another process starting at the same moment may have created it first.
    if (!(await c.auth.emailExists(email))) throw err;
  }
}
