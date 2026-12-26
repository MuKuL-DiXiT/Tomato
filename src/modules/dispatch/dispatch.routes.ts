import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errors, requireRole, requireSelf } from '../../platform/http.js';
import { bearer, idParams } from '../../platform/schemas.js';
import { toView } from '../orders/index.js';
import { acceptOut, adminDispatch, boardOut, offerParams, offersOut } from './dispatch.schemas.js';
import type { DispatchService } from './dispatch.service.js';
import type { OffersService } from './offers.service.js';

export const dispatchRoutes =
  (offers: OffersService, dispatch: DispatchService): FastifyPluginAsyncZod =>
  async (app) => {
    app.get(
      '/api/riders/:id/offers',
      {
        config: { rateLimit: { perMinute: 1200 } },
        logLevel: 'warn',
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: "The rider's open offers",
          security: bearer,
          params: idParams,
          response: { 200: offersOut, ...errors(400, 401, 403) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        const live = await offers.listLive(req.params.id);
        return { offers: live.map((o) => ({ offer_id: o.id, order_id: o.orderId })) };
      },
    );

    app.get(
      '/api/riders/:id/board',
      {
        config: { rateLimit: { perMinute: 1200 } },
        logLevel: 'warn',
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: 'Offers with details, active orders and ordered stops, for the rider app',
          security: bearer,
          params: idParams,
          response: { 200: boardOut, ...errors(400, 401, 403, 404) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        return dispatch.board(req.params.id);
      },
    );

    app.post(
      '/api/riders/:id/offers/:offerId/accept',
      {
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: 'Accept an offer',
          description:
            'Repeating a successful accept succeeds again. After expires_at, by the database ' +
            'clock, the answer is 409 OFFER_EXPIRED.',
          security: bearer,
          params: offerParams,
          response: { 200: acceptOut, ...errors(400, 401, 403, 404, 409) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        const order = await offers.accept(req.params.id, req.params.offerId);
        return {
          offer_id: req.params.offerId,
          order_id: order.id,
          status: 'ACCEPTED' as const,
          order: toView(order),
        };
      },
    );

    app.post(
      '/api/riders/:id/offers/:offerId/reject',
      {
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: 'Reject an offer so the next rider is asked at once',
          security: bearer,
          params: offerParams,
          response: {
            200: z.object({ offer_id: z.string(), status: z.literal('REJECTED') }),
            ...errors(400, 401, 403, 404, 409),
          },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        await offers.reject(req.params.id, req.params.offerId);
        return { offer_id: req.params.offerId, status: 'REJECTED' as const };
      },
    );

    app.get(
      '/api/admin/dispatch',
      {
        onRequest: requireRole('admin'),
        schema: {
          tags: ['admin'],
          summary: 'Surge, riders and time-to-assign over the last hour',
          security: bearer,
          response: { 200: adminDispatch, ...errors(401, 403) },
        },
      },
      async () => dispatch.overview(),
    );
  };
