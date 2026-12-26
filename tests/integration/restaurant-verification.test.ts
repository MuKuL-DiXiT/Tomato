import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { startHarness, type ErrorJson, type Harness } from '../helpers/harness.js';

let h: Harness;
let adminToken: string;
let customerToken: string;

beforeAll(async () => {
  h = await startHarness();
  const actors = await h.actors({ customers: 1 });
  customerToken = actors.customers[0]!.token;
  adminToken = await h.adminToken();
});
afterAll(() => h.stop());

interface RestaurantView {
  id: string;
  name: string;
  verification_status: 'PENDING' | 'VERIFIED' | 'REJECTED';
  cuisine: string;
  fssai_license: string | null;
  verified_at: string | null;
  rejection_reason: string | null;
  menu: { id: string; name: string; price: number }[];
}

describe('restaurant onboarding and verification', () => {
  it('registers a restaurant as PENDING, manages its menu, and verifies via admin', async () => {
    const reg = await h.call<{
      token: string;
      user: { id: string; role: string; email: string; name: string };
      restaurant: RestaurantView;
    }>('POST', '/api/restaurants/register', {
      body: {
        name: 'Saffron Bistro',
        email: 'saffron@demo.test',
        password: 'password123',
        cuisine: 'Mughlai',
        fssai_license: 'FSSAI-99887766554433',
        prep_minutes: 15,
        location: { lat: 12.9716, lng: 77.5946 },
        menu: [{ name: 'Biryani', price: 29_900 }],
      },
    });
    expect(reg.status).toBe(201);
    expect(reg.body.restaurant.verification_status).toBe('PENDING');
    expect(reg.body.restaurant.menu).toHaveLength(1);

    const restToken = reg.body.token;
    const restId = reg.body.restaurant.id;

    // Customer cannot access restaurant profile or verify restaurants
    const custMe = await h.call<ErrorJson>('GET', '/api/restaurant/me', { token: customerToken });
    expect(custMe.status).toBe(403);

    const custVerify = await h.call<ErrorJson>('POST', `/api/admin/restaurants/${restId}/verify`, {
      token: customerToken,
      body: { status: 'VERIFIED' },
    });
    expect(custVerify.status).toBe(403);

    // Restaurant can view its profile and add a menu item
    const me = await h.call<RestaurantView>('GET', '/api/restaurant/me', { token: restToken });
    expect(me.status).toBe(200);
    expect(me.body.name).toBe('Saffron Bistro');

    const added = await h.call<{ id: string; name: string; price: number }>(
      'POST',
      '/api/restaurant/menu',
      { token: restToken, body: { name: 'Kebab Platter', price: 34_900 } },
    );
    expect(added.status).toBe(201);

    const dup = await h.call<ErrorJson>('POST', '/api/restaurant/menu', {
      token: restToken,
      body: { name: 'Kebab Platter', price: 34_900 },
    });
    expect(dup.status).toBe(409);

    // Rejecting without reason fails with 422
    const badReject = await h.call<ErrorJson>('POST', `/api/admin/restaurants/${restId}/verify`, {
      token: adminToken,
      body: { status: 'REJECTED' },
    });
    expect(badReject.status).toBe(422);

    // Admin verifies restaurant
    const verified = await h.call<RestaurantView>(
      'POST',
      `/api/admin/restaurants/${restId}/verify`,
      { token: adminToken, body: { status: 'VERIFIED' } },
    );
    expect(verified.status).toBe(200);
    expect(verified.body.verification_status).toBe('VERIFIED');
    expect(verified.body.verified_at).not.toBeNull();
  });
});
