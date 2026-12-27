import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import { bearer, idParams } from '../../platform/schemas.js';
import { orderOut, toView } from '../orders/index.js';
import { payBody, webhookBodyDoc, webhookResult } from './payments.schemas.js';
import type { PaymentsService } from './payments.service.js';

export const paymentsRoutes =
  (payments: PaymentsService, options: { duplicateStatusCode: number }): FastifyPluginAsyncZod =>
  async (app) => {
    // Encapsulated so only the webhook sees raw bytes; every other route keeps the JSON parser.
    await app.register(async (raw) => {
      raw.removeAllContentTypeParsers();
      raw.addContentTypeParser('*', { parseAs: 'buffer' }, (_req, body, done) => done(null, body));
      raw.post(
        '/api/payments/webhook',
        {
          // Authenticated by signature. Throttling a payment provider only delays paid orders.
          config: { rateLimit: false },
          // The body is checked in the service, after the signature.
          validatorCompiler: () => (value: unknown) => ({ value }),
          schema: {
            tags: ['payments'],
            summary: 'Payment provider webhook',
            description:
              'Signed with `X-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256(secret, "<t>.<raw body>")>`. ' +
              'A replayed event id answers with `duplicate: true` and has no effect.',
            headers: z.object({ 'x-signature': z.string() }),
            body: webhookBodyDoc,
            response: { 200: webhookResult, ...errors(400, 401, 404, 409, 422) },
          },
        },
        async (req, reply) => {
          const body: unknown = req.body;
          const signature = req.headers['x-signature'] as string | undefined;
          const result = await payments.handleWebhook(
            Buffer.isBuffer(body) ? body : Buffer.alloc(0),
            signature,
          );
          return reply
            .status((result.duplicate ? options.duplicateStatusCode : 200) as 200)
            .send(result);
        },
      );
    });

    app.post(
      '/api/payments/mock/pay',
      {
        onRequest: requireRole('customer'),
        schema: {
          tags: ['payments'],
          summary: 'Pay an order through the mock provider',
          description: 'The mock provider signs an event and posts it to the webhook above.',
          security: bearer,
          body: payBody,
          response: { 200: orderOut, ...errors(400, 401, 403, 404, 409) },
        },
      },
      async (req) => toView(await payments.pay(actorOf(req), req.body.order_id)),
    );

    app.post(
      '/api/admin/orders/:id/refund',
      {
        onRequest: requireRole('admin'),
        schema: {
          tags: ['payments'],
          summary: 'Issue or reconcile a refund for a cancelled paid order',
          security: bearer,
          params: idParams,
          response: { 200: orderOut, ...errors(400, 401, 403, 404, 409, 503) },
        },
      },
      async (req) => toView(await payments.refund(req.params.id)),
    );

    app.post(
      '/api/admin/payments/reconcile',
      {
        onRequest: requireRole('admin'),
        schema: {
          tags: ['payments'],
          summary: 'Reconcile pending refunds',
          security: bearer,
          response: {
            200: z.object({ checked: z.number().int(), refunded: z.number().int() }),
            ...errors(401, 403),
          },
        },
      },
      async () => payments.reconcilePendingRefunds(),
    );
  };
