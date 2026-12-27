import type { z } from 'zod';
import type { Actor } from '../../platform/actor.js';
import type { Db } from '../../platform/db.js';
import { AppError, badRequest, conflict, notFound, unauthorized } from '../../platform/errors.js';
import type { Logger } from '../../platform/logger.js';
import { uuid } from '../../platform/schemas.js';
import type { Order, OrdersService } from '../orders/index.js';
import { PaymentsRepository } from './payments.repository.js';
import { succeededData, webhookEvent, type WebhookResult } from './payments.schemas.js';
import type { PaymentProvider } from './provider.js';
import { verifySignature } from './signature.js';

const SIGNATURE_ERRORS = {
  malformed: 'The X-Signature header is missing or malformed',
  mismatch: 'The signature does not match the body',
  stale: 'The signature timestamp is outside the allowed window',
};

export class PaymentsService {
  private readonly repo = new PaymentsRepository();

  constructor(
    private readonly db: Db,
    private readonly orders: OrdersService,
    private readonly provider: PaymentProvider | null,
    private readonly config: {
      PAYMENT_WEBHOOK_SECRET: string;
      PAYMENT_WEBHOOK_TOLERANCE_SECONDS: number;
    },
    private readonly logger: Logger,
  ) {}

  async handleWebhook(rawBody: Buffer, signature: string | undefined): Promise<WebhookResult> {
    const verdict = verifySignature(
      signature,
      rawBody,
      this.config.PAYMENT_WEBHOOK_SECRET,
      this.config.PAYMENT_WEBHOOK_TOLERANCE_SECONDS,
    );
    if (verdict !== 'valid') throw unauthorized(SIGNATURE_ERRORS[verdict], 'INVALID_SIGNATURE');

    const event = parse(webhookEvent, parseJson(rawBody));
    if (event.type !== 'payment.succeeded' && event.type !== 'payment.refunded') {
      return { received: true, duplicate: false, applied: false };
    }
    const data = parse(succeededData, event.data);
    if (!uuid.safeParse(data.order_id).success) throw notFound('Order');

    // The event row and its effect commit together. A rejected event leaves no row, so the
    // provider's retry is judged again instead of being swallowed as a duplicate.
    const outcome = await this.db.transaction(
      async (tx): Promise<{ duplicate: boolean; order: Order | null }> => {
        const fresh = await this.repo.recordEvent(tx, {
          id: event.id,
          type: event.type,
          orderId: data.order_id,
          amount: data.amount,
          payload: event,
        });
        if (!fresh) return { duplicate: true, order: null };
        const updated =
          event.type === 'payment.succeeded'
            ? await this.orders.markPaid(tx, data.order_id, data.amount, event.id)
            : await this.orders.markRefunded(tx, data.order_id, event.id);
        return { duplicate: false, order: updated };
      },
    );
    if (outcome.order) await this.orders.announce(outcome.order, 'paid');
    return { received: true, duplicate: outcome.duplicate, applied: outcome.order !== null };
  }

  /** Starts a payment for the customer's own order. The order turns PAID when the webhook lands. */
  async pay(actor: Actor, orderId: string): Promise<Order> {
    if (!this.provider) throw notFound('Payment provider');
    const order = await this.orders.getFor(actor, orderId);
    if (order.status === 'CANCELLED') throw conflict('ORDER_CANCELLED', 'The order is cancelled');
    if (order.paymentStatus !== 'UNPAID') throw conflict('ALREADY_PAID', 'The order is paid');
    try {
      await this.provider.startPayment(order);
    } catch (err) {
      this.logger.error({ err, orderId }, 'payment provider failed');
      throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'The payment could not be started');
    }
    return this.orders.get(orderId);
  }

  async refund(orderId: string): Promise<Order> {
    const order = await this.orders.get(orderId);
    if (order.paymentStatus !== 'REFUND_PENDING') {
      throw conflict('NOT_REFUND_PENDING', 'Order is not awaiting a refund');
    }
    if (this.provider) {
      try {
        await this.provider.refundPayment(order);
      } catch (err) {
        this.logger.error({ err, orderId }, 'refund provider failed');
        throw new AppError(502, 'PAYMENT_PROVIDER_ERROR', 'The refund could not be started');
      }
    } else {
      const updated = await this.db.transaction((tx) =>
        this.orders.markRefunded(tx, order.id, `manual_refund_${order.id}`),
      );
      if (updated) await this.orders.announce(updated, 'paid');
    }
    return this.orders.get(orderId);
  }

  async reconcilePendingRefunds(): Promise<{ checked: number; refunded: number }> {
    const pending = await this.orders.listPendingRefunds(100);
    let refunded = 0;
    for (const order of pending) {
      try {
        await this.refund(order.id);
        refunded++;
      } catch (err) {
        this.logger.warn({ err, orderId: order.id }, 'reconcile refund failed');
      }
    }
    return { checked: pending.length, refunded };
  }
}

function parseJson(raw: Buffer): unknown {
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    throw badRequest('INVALID_JSON', 'The body is not valid JSON');
  }
}

function parse<T extends z.ZodType>(schema: T, value: unknown): z.output<T> {
  const result = schema.safeParse(value);
  if (!result.success) {
    throw badRequest(
      'VALIDATION_ERROR',
      'Invalid webhook event',
      result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return result.data;
}
