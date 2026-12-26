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
  await ensure(c, 'admin@demo.test', async () => {
    await c.auth.createAccount({
      role: 'admin',
      name: 'Tomato Admin',
      email: 'admin@demo.test',
      password: DEMO_PASSWORD,
    });
  });
  await ensure(c, 'customer@demo.test', async () => {
    await c.auth.createAccount({
      role: 'customer',
      name: 'Demo Customer',
      email: 'customer@demo.test',
      password: DEMO_PASSWORD,
      home: offsetKm(city, 2, 60),
    });
  });
  const now = new Date();
  const restaurants = [
    {
      email: 'restaurant1@demo.test',
      name: 'Basil & Brick',
      cuisine: 'Italian & Wood-Fired Pizza',
      address: '100 Feet Rd, Indiranagar',
      fssaiLicense: 'FSSAI-11223344556677',
      verificationStatus: 'VERIFIED' as const,
      verifiedAt: now,
      prepMinutes: 8,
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
      cuisine: 'South Indian & Biryani',
      address: '4th Block, Koramangala',
      fssaiLicense: 'FSSAI-22334455667788',
      verificationStatus: 'VERIFIED' as const,
      verifiedAt: now,
      prepMinutes: 10,
      at: offsetKm(city, 1.1, 320),
      menu: [
        { name: 'Masala Dosa', price: 11_900 },
        { name: 'Veg Biryani', price: 21_900 },
        { name: 'Filter Coffee', price: 4_900 },
      ],
    },
    {
      email: 'restaurant3@demo.test',
      name: 'Tandoor & Spice',
      cuisine: 'North Indian & Kebabs',
      address: 'Church Street, MG Road',
      fssaiLicense: 'FSSAI-33445566778899',
      verificationStatus: 'VERIFIED' as const,
      verifiedAt: now,
      prepMinutes: 12,
      at: offsetKm(city, 1.4, 110),
      menu: [
        { name: 'Paneer Tikka Masala', price: 28_900 },
        { name: 'Butter Naan', price: 6_500 },
        { name: 'Dal Makhani', price: 22_900 },
      ],
    },
    {
      email: 'restaurant4@demo.test',
      name: 'Boba & Bowl',
      cuisine: 'Asian Bowls & Bubble Tea',
      address: 'Ulsoor Lake Promenade',
      fssaiLicense: 'FSSAI-44556677889900',
      verificationStatus: 'PENDING' as const,
      verifiedAt: null,
      prepMinutes: 9,
      at: offsetKm(city, 1.7, 30),
      menu: [
        { name: 'Teriyaki Tofu Bowl', price: 25_900 },
        { name: 'Matcha Boba Tea', price: 16_900 },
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
          [
            {
              id: user.id,
              name: r.name,
              location: r.at,
              prepMinutes: r.prepMinutes,
              verificationStatus: r.verificationStatus,
              cuisine: r.cuisine,
              address: r.address,
              fssaiLicense: r.fssaiLicense,
              verifiedAt: r.verifiedAt,
            },
          ],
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
