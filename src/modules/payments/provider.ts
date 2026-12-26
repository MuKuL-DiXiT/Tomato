import { randomUUID } from 'node:crypto';
import type { Logger } from '../../platform/logger.js';
import { sign } from './signature.js';

/** What the app needs from a payment company. The result always arrives through the webhook. */
export interface PaymentProvider {
  readonly name: string;
  startPayment(order: { id: string; total: number; currency: string }): Promise<void>;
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
    const body = Buffer.from(
      JSON.stringify({
        id: `evt_mock_${randomUUID()}`,
        type: 'payment.succeeded',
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
      this.logger.warn({ status: res.status, orderId: order.id }, 'mock webhook was rejected');
      throw new Error(`Webhook answered ${res.status}`);
    }
  }
}
