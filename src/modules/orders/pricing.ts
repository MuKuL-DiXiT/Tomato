import { unprocessable } from '../../platform/errors.js';
import type { OrderItem } from './orders.tables.js';

export interface RequestedItem {
  menu_item_id?: string | undefined;
  name?: string | undefined;
  quantity: number;
  price?: number | undefined;
}

const MAX_TOTAL = 2_000_000_000;

/**
 * Prices an order. The restaurant's menu always wins over a price sent by the client. Anything
 * that is not on the menu is only accepted while `allowClientPrices` is on (see DECISIONS.md).
 */
export function priceOrder(
  requested: RequestedItem[],
  requestedTotal: number | undefined,
  menu: { id: string; name: string; price: number }[],
  options: { allowClientPrices: boolean; defaultItemPrice: number },
): { items: OrderItem[]; total: number } {
  if (requested.length === 0 && !options.allowClientPrices) {
    throw unprocessable('EMPTY_ORDER', 'An order needs at least one menu item');
  }
  const byId = new Map(menu.map((m) => [m.id, m]));
  const byName = new Map(menu.map((m) => [m.name.toLowerCase(), m]));
  const items = requested.map((item): OrderItem => {
    const known =
      (item.menu_item_id && byId.get(item.menu_item_id)) ||
      (item.name && byName.get(item.name.toLowerCase()));
    if (known) return { name: known.name, quantity: item.quantity, unit_price: known.price };
    if (!options.allowClientPrices) {
      throw unprocessable('UNKNOWN_MENU_ITEM', 'This item is not on the menu', {
        item: item.menu_item_id ?? item.name ?? null,
      });
    }
    return {
      name: item.name ?? item.menu_item_id ?? 'Item',
      quantity: item.quantity,
      unit_price: item.price ?? options.defaultItemPrice,
    };
  });
  const total =
    items.length > 0
      ? items.reduce((sum, i) => sum + i.unit_price * i.quantity, 0)
      : (requestedTotal ?? options.defaultItemPrice);
  if (total > MAX_TOTAL) throw unprocessable('TOTAL_TOO_LARGE', 'The order total is too large');
  return { items, total };
}
