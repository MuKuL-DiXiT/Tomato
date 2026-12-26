import { describe, expect, it } from 'vitest';
import { priceOrder } from '../../src/modules/orders/pricing.js';
import { requestHash } from '../../src/modules/orders/request-hash.js';
import { ORDER_STATUSES, checkTransition } from '../../src/modules/orders/state-machine.js';
import { ROLES } from '../../src/platform/actor.js';

describe('state machine', () => {
  it('allows exactly the documented transitions', () => {
    const allowed: string[] = [];
    for (const from of ORDER_STATUSES)
      for (const to of ORDER_STATUSES)
        for (const role of ROLES)
          if (checkTransition(from, to, role) === 'ok') allowed.push(`${role}: ${from}>${to}`);
    expect(allowed.sort()).toEqual(
      [
        'restaurant: PLACED>ACCEPTED',
        'restaurant: ACCEPTED>READY',
        'rider: READY>PICKED_UP',
        'rider: PICKED_UP>DELIVERED',
        'customer: PLACED>CANCELLED',
        'restaurant: PLACED>CANCELLED',
        'restaurant: ACCEPTED>CANCELLED',
        'admin: PLACED>CANCELLED',
        'admin: ACCEPTED>CANCELLED',
        'admin: READY>CANCELLED',
      ].sort(),
    );
  });

  it('separates a wrong status from a wrong role', () => {
    expect(checkTransition('ACCEPTED', 'CANCELLED', 'customer')).toBe('illegal');
    expect(checkTransition('PLACED', 'ACCEPTED', 'customer')).toBe('forbidden');
    expect(checkTransition('PLACED', 'DELIVERED', 'restaurant')).toBe('illegal');
  });
});

describe('pricing', () => {
  const menu = [{ id: 'm1', name: 'Dosa', price: 100 }];
  const open = { allowClientPrices: true, defaultItemPrice: 500 };
  const closed = { allowClientPrices: false, defaultItemPrice: 500 };

  it('uses the menu price even when the client sends another', () => {
    const { total } = priceOrder([{ name: 'dosa', quantity: 2, price: 1 }], undefined, menu, open);
    expect(total).toBe(200);
  });
  it('falls back to the client price, then the default, for unknown items', () => {
    const items = [
      { name: 'x', quantity: 2, price: 30 },
      { name: 'y', quantity: 1 },
    ];
    expect(priceOrder(items, 7, menu, open).total).toBe(560);
  });
  it('refuses unknown items when client prices are off', () => {
    expect(() =>
      priceOrder([{ name: 'x', quantity: 1, price: 1 }], undefined, menu, closed),
    ).toThrow(/not on the menu/);
  });
  it('refuses empty orders when client prices are off', () => {
    expect(() => priceOrder([], 500, menu, closed)).toThrow(/at least one menu item/);
  });
  it('ignores client-supplied total when client prices are off', () => {
    const { total } = priceOrder([{ menu_item_id: 'm1', quantity: 3, price: 1 }], 1, menu, closed);
    expect(total).toBe(300);
  });
  it('refuses totals that do not fit the column', () => {
    const items = [{ name: 'x', quantity: 1000, price: 100_000_000 }];
    expect(() => priceOrder(items, undefined, menu, open)).toThrow(/too large/);
  });
});

describe('request hash', () => {
  it('ignores key order but not values', () => {
    expect(requestHash({ a: 1, b: { c: 2, d: 3 } })).toBe(requestHash({ b: { d: 3, c: 2 }, a: 1 }));
    expect(requestHash({ a: [1, 2] })).not.toBe(requestHash({ a: [2, 1] }));
  });
});
