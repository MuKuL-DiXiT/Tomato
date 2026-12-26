import { haversineKm } from '../../platform/geo.js';
import type { Order } from '../orders/index.js';
import { travelSeconds, type EtaConfig } from './eta.js';

export const DELAY_REASONS = [
  'AWAITING_PAYMENT',
  'RESTAURANT_SLOW',
  'NO_RIDER_AVAILABLE',
  'RIDER_DELAYED',
  'NOT_DELAYED',
] as const;
export type DelayReason = (typeof DELAY_REASONS)[number];

export interface DelayConfig extends EtaConfig {
  RESTAURANT_ACCEPT_SLA_SECONDS: number;
  RIDER_PICKUP_SLA_SECONDS: number;
  DELAY_GRACE_SECONDS: number;
}

export interface DelayFacts {
  order: Pick<
    Order,
    | 'status'
    | 'paymentStatus'
    | 'riderId'
    | 'paidAt'
    | 'acceptedAt'
    | 'assignedAt'
    | 'pickedUpAt'
    | 'prepMinutes'
    | 'pickup'
    | 'drop'
  >;
  /** A rider is looking at an offer for this order right now. */
  hasLiveOffer: boolean;
  /** The assigned rider pinged within the offline window. */
  riderOnline: boolean;
  now: Date;
}

/** Why an order is waiting, from facts alone. The support assistant may only explain this. */
export function delayReason(facts: DelayFacts, config: DelayConfig): DelayReason {
  const { order, now } = facts;
  const since = (at: Date | null) => (at ? (now.getTime() - at.getTime()) / 1000 : 0);
  switch (order.status) {
    case 'PLACED':
      if (order.paymentStatus === 'UNPAID') return 'AWAITING_PAYMENT';
      return since(order.paidAt) > config.RESTAURANT_ACCEPT_SLA_SECONDS
        ? 'RESTAURANT_SLOW'
        : 'NOT_DELAYED';
    case 'ACCEPTED':
      return since(order.acceptedAt) > order.prepMinutes * 60 + config.DELAY_GRACE_SECONDS
        ? 'RESTAURANT_SLOW'
        : 'NOT_DELAYED';
    case 'READY':
      if (!order.riderId) return facts.hasLiveOffer ? 'NOT_DELAYED' : 'NO_RIDER_AVAILABLE';
      if (!facts.riderOnline) return 'RIDER_DELAYED';
      return since(order.assignedAt) > config.RIDER_PICKUP_SLA_SECONDS
        ? 'RIDER_DELAYED'
        : 'NOT_DELAYED';
    case 'PICKED_UP': {
      if (!facts.riderOnline) return 'RIDER_DELAYED';
      const direct = travelSeconds(haversineKm(order.pickup, order.drop), null, config);
      return since(order.pickedUpAt) > direct * 1.5 + config.DELAY_GRACE_SECONDS
        ? 'RIDER_DELAYED'
        : 'NOT_DELAYED';
    }
    case 'DELIVERED':
    case 'CANCELLED':
      return 'NOT_DELAYED';
  }
}
