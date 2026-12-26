import { z } from 'zod';
import { uuid, withAliases } from '../../platform/schemas.js';

/** Any signed event. Types other than payment.succeeded are acknowledged and ignored. */
export const webhookEvent = z.looseObject({
  id: z.string().min(1).max(200),
  type: z.string().min(1).max(100),
  data: z.unknown(),
});

export const succeededData = z.looseObject({
  order_id: z.string().min(1).max(100),
  amount: z.number().int().min(0).max(2_147_483_647),
});

/** Documentation only. The route verifies raw bytes before it parses anything. */
export const webhookBodyDoc = z.object({
  id: z.string(),
  type: z.literal('payment.succeeded'),
  data: z.object({ order_id: z.string(), amount: z.number().int() }),
});

export const webhookResult = z.object({
  received: z.literal(true),
  duplicate: z.boolean(),
  applied: z.boolean().meta({ description: 'True when this event marked the order paid' }),
});
export type WebhookResult = z.infer<typeof webhookResult>;

export const payBody = withAliases({ order_id: ['orderId', 'id'] }, z.object({ order_id: uuid }));
