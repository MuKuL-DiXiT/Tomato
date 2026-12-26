import type { OrderStatus } from '../orders/index.js';
import type { DelayReason } from '../tracking/index.js';

export interface Facts {
  status: OrderStatus;
  delay_reason: DelayReason;
  eta_seconds: number | null;
}

const BY_STATUS: Record<OrderStatus, string> = {
  PLACED: 'We have your order and are waiting for the restaurant to accept it.',
  ACCEPTED: 'The restaurant is preparing your food.',
  READY: 'Your food is ready and is waiting to be collected.',
  PICKED_UP: 'Your rider has your food and is on the way to you.',
  DELIVERED: 'Your order has been delivered. Enjoy your meal!',
  CANCELLED: 'Your order was cancelled.',
};

const BY_REASON: Record<DelayReason, string> = {
  AWAITING_PAYMENT:
    'It has not been paid yet, so the restaurant cannot start. Please finish the payment.',
  RESTAURANT_SLOW: 'The restaurant is taking longer than usual. Sorry about the wait.',
  NO_RIDER_AVAILABLE:
    'All riders nearby are busy. We keep looking and will assign the next free one.',
  RIDER_DELAYED: 'Your rider is taking longer than expected. Sorry about the wait.',
  NOT_DELAYED: '',
};

/** The answer used when no model can be trusted with it. True by construction. */
export function templateAnswer(facts: Facts): string {
  const minutes =
    facts.eta_seconds === null ? null : Math.max(1, Math.round(facts.eta_seconds / 60));
  // Without payment or a rider an arrival time would be a guess.
  const promise =
    minutes !== null && !['AWAITING_PAYMENT', 'NO_RIDER_AVAILABLE'].includes(facts.delay_reason)
      ? `It should arrive in about ${minutes} minute${minutes === 1 ? '' : 's'}.`
      : '';
  return [BY_STATUS[facts.status], BY_REASON[facts.delay_reason], promise]
    .filter(Boolean)
    .join(' ');
}

const HEDGED = /\b(not|never|once|when|until|after|before|if|as soon as|yet|will)\b|n['’]t\b/i;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/**
 * Looks for statements the database does not support. It would rather reject a good answer, which
 * only costs a template, than let a wrong one through.
 */
export function contradicts(
  answer: string,
  facts: { status: OrderStatus; refundPending: boolean; orderId: string },
): string | null {
  const { status } = facts;
  if ((answer.match(UUID) ?? []).some((id) => id.toLowerCase() !== facts.orderId)) {
    return 'mentions another order';
  }
  if (/https?:|www\./i.test(answer)) return 'contains a link';
  if (/refund/i.test(answer) && !facts.refundPending) return 'talks about a refund';
  const claims: [RegExp, OrderStatus[]][] = [
    [/\bdelivered\b/i, ['DELIVERED']],
    [/\bcancell?ed\b/i, ['CANCELLED']],
    [/\bpicked (it )?up\b|\bon (the|its|their) way\b/i, ['PICKED_UP', 'DELIVERED']],
  ];
  for (const sentence of answer.split(/(?<=[.!?])\s+/)) {
    if (HEDGED.test(sentence)) continue;
    for (const [claim, allowed] of claims) {
      if (claim.test(sentence) && !allowed.includes(status)) return `claims "${sentence}"`;
    }
  }
  return null;
}
