import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import { bearer } from '../../platform/schemas.js';
import { askBody, askOut } from './support.schemas.js';
import type { SupportService } from './support.service.js';

export const supportRoutes =
  (support: SupportService): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/api/support/ask',
      {
        config: { rateLimit: { perMinute: 60 } },
        onRequest: requireRole('customer', 'admin'),
        schema: {
          tags: ['support'],
          summary: 'Ask about an order',
          description:
            'status and delay_reason come straight from the database. The text is written by a ' +
            'model and replaced by a template when it fails or contradicts the database.',
          security: bearer,
          body: askBody,
          response: { 200: askOut, ...errors(400, 401, 403, 404, 429) },
        },
      },
      async (req) => support.ask(actorOf(req), req.body.question, req.body.order_id),
    );
  };
