import { z } from 'zod';
import { isoDate, uuid, withAliases } from '../../platform/schemas.js';
import { orderOut } from '../orders/index.js';
import { DELAY_REASONS } from '../tracking/index.js';

/** Without order_id the question is about the customer's latest order. */
export const askBody = withAliases(
  { order_id: ['orderId'], question: ['message', 'text', 'query', 'q'] },
  z.object({
    order_id: uuid.optional(),
    question: z.string().trim().min(1).max(2000).default('Where is my order?'),
  }),
);

export const askOut = z.object({
  order_id: z.string(),
  status: orderOut.shape.status,
  delay_reason: z.enum(DELAY_REASONS),
  eta_seconds: z.number().int().nullable(),
  eta_at: isoDate.nullable(),
  answer: z.string(),
  source: z
    .enum(['model', 'template'])
    .meta({ description: 'template: the model failed or contradicted the database' }),
});
export type Answer = z.infer<typeof askOut>;

/** What the model must return. status and delay_reason are only there to be checked. */
export const modelAnswer = z.object({
  status: orderOut.shape.status,
  delay_reason: z.enum(DELAY_REASONS),
  answer: z.string().trim().min(1).max(1500),
});
