import type { Role } from '../../platform/actor.js';

export const ORDER_STATUSES = [
  'PLACED',
  'ACCEPTED',
  'READY',
  'PICKED_UP',
  'DELIVERED',
  'CANCELLED',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const PAYMENT_STATUSES = ['UNPAID', 'PAID', 'REFUND_PENDING', 'REFUNDED'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

/** from -> to -> roles that may do it. A pair that is missing here is an illegal transition. */
const TRANSITIONS: Record<OrderStatus, Partial<Record<OrderStatus, readonly Role[]>>> = {
  PLACED: { ACCEPTED: ['restaurant'], CANCELLED: ['customer', 'restaurant', 'admin'] },
  ACCEPTED: { READY: ['restaurant'], CANCELLED: ['restaurant', 'admin'] },
  READY: { PICKED_UP: ['rider'], CANCELLED: ['admin'] },
  PICKED_UP: { DELIVERED: ['rider'] },
  DELIVERED: {},
  CANCELLED: {},
};

export type TransitionCheck = 'ok' | 'illegal' | 'forbidden';

/**
 * `illegal`: nobody may do this, or this role may do it in general but not from this status
 * (a customer cancelling an accepted order). `forbidden`: the step exists, for another role.
 */
export function checkTransition(from: OrderStatus, to: OrderStatus, role: Role): TransitionCheck {
  const roles = TRANSITIONS[from][to];
  if (!roles) return 'illegal';
  if (roles.includes(role)) return 'ok';
  const possibleElsewhere = ORDER_STATUSES.some((s) => TRANSITIONS[s][to]?.includes(role));
  return possibleElsewhere ? 'illegal' : 'forbidden';
}

export const isTerminal = (status: OrderStatus): boolean =>
  status === 'DELIVERED' || status === 'CANCELLED';
