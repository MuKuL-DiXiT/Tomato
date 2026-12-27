import { randomUUID } from 'node:crypto';
import type { Logger } from '../../platform/logger.js';
import { sign } from './signature.js';

/** What the app needs from a payment company. The result always arrives through the webhook. */
export interface PaymentProvider {
  readonly name: string;
  startPayment(order: { id: string; total: number; currency: string }): Promise<void>;
  refundPayment(order: { id: string; total: number; currency: string }): Promise<void>;
}

/** Pretends to be a payment company: signs a real event and posts it to our own webhook. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';

  constructor(
    private readonly webhookUrl: string,
    private readonly secret: string,
    private readonly logger: Logger,
  ) {}

  async startPayment(order: { id: string; total: number }): Promise<void> {
    await this.postWebhook('payment.succeeded', order);
  }

  async refundPayment(order: { id: string; total: number }): Promise<void> {
    await this.postWebhook('payment.refunded', order);
  }

  private async postWebhook(type: string, order: { id: string; total: number }): Promise<void> {
    const body = Buffer.from(
      JSON.stringify({
        id: `evt_mock_${randomUUID()}`,
        type,
        data: { order_id: order.id, amount: order.total },
      }),
    );
    const res = await fetch(this.webhookUrl, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-signature': sign(this.secret, Math.floor(Date.now() / 1000), body),
      },
      body,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.logger.warn(
        { status: res.status, orderId: order.id, type },
        'mock webhook was rejected',
      );
      throw new Error(`Webhook answered ${res.status}`);
    }
  }
}

/**
 * Stripe REST API adapter. Payment intents and refunds carry an Idempotency-Key and order_id
 * metadata so webhook reconciliation is deterministic.
 */
export class StripePaymentProvider implements PaymentProvider {
  readonly name = 'stripe';

  constructor(
    private readonly apiKey: string,
    private readonly logger: Logger,
  ) {}

  async startPayment(order: { id: string; total: number; currency: string }): Promise<void> {
    const params = new URLSearchParams({
      amount: String(order.total),
      currency: order.currency.toLowerCase(),
      'metadata[order_id]': order.id,
    });
    const res = await fetch('https://api.stripe.com/v1/payment_intents', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': `pay_${order.id}`,
      },
      body: params,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.logger.error({ status: res.status, orderId: order.id }, 'stripe payment_intent failed');
      throw new Error(`Stripe answered ${res.status}`);
    }
  }

  async refundPayment(order: { id: string; total: number }): Promise<void> {
    const params = new URLSearchParams({
      amount: String(order.total),
      'metadata[order_id]': order.id,
    });
    const res = await fetch('https://api.stripe.com/v1/refunds', {
      method: 'POST',
      headers: {
        authorization: `Bearer ${this.apiKey}`,
        'content-type': 'application/x-www-form-urlencoded',
        'idempotency-key': `refund_${order.id}`,
      },
      body: params,
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      this.logger.error({ status: res.status, orderId: order.id }, 'stripe refund failed');
      throw new Error(`Stripe refund answered ${res.status}`);
    }
  }
}
