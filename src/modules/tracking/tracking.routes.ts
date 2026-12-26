import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import type { Metrics } from '../../platform/metrics.js';
import { bearer, idParams } from '../../platform/schemas.js';
import { toView, type OrdersService } from '../orders/index.js';
import { adminOrders } from './tracking.schemas.js';
import type { TrackingService } from './tracking.service.js';

/** A viewer that stops reading is dropped once this much is waiting for it. */
const MAX_BUFFERED_BYTES = 256 * 1024;

export const trackingRoutes =
  (
    tracking: TrackingService,
    orders: OrdersService,
    metrics: Metrics,
    config: { SSE_HEARTBEAT_MS: number },
  ): FastifyPluginAsyncZod =>
  async (app) => {
    const open = new Set<() => void>();
    app.addHook('preClose', async () => {
      for (const close of [...open]) close();
    });

    app.get(
      '/api/orders/:id/track',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['tracking'],
          summary: 'Follow an order live (Server-Sent Events)',
          description:
            'Sends `snapshot` once, then `status`, `location` and `eta` events, with `: heartbeat` ' +
            'comments in between. The stream ends after DELIVERED or CANCELLED. Use fetch ' +
            'streaming, because EventSource cannot send the Authorization header.',
          security: bearer,
          params: idParams,
          produces: ['text/event-stream'],
          response: {
            200: z.string().meta({ description: 'text/event-stream' }),
            ...errors(400, 401, 403, 404),
          },
        },
      },
      async (req, reply) => {
        const { id } = req.params;
        // Errors up to here are ordinary JSON; after hijack the reply is ours.
        await orders.getFor(actorOf(req), id);
        reply.hijack();
        const res = reply.raw;
        res.writeHead(200, {
          'content-type': 'text/event-stream; charset=utf-8',
          'cache-control': 'no-cache, no-transform',
          connection: 'keep-alive',
          'x-accel-buffering': 'no',
          'x-request-id': req.id,
        });
        res.write('retry: 2000\n\n');
        metrics.sseConnections.inc();

        let stop: (() => void) | null = null;
        let closed = false;
        const close = () => {
          if (closed) return;
          closed = true;
          clearInterval(heartbeat);
          open.delete(close);
          metrics.sseConnections.dec();
          stop?.();
          res.end();
        };
        const write = (chunk: string) => {
          if (closed) return;
          res.write(chunk);
          if (res.writableLength > MAX_BUFFERED_BYTES) res.destroy();
        };
        const heartbeat = setInterval(() => write(': heartbeat\n\n'), config.SSE_HEARTBEAT_MS);
        open.add(close);
        res.on('close', close);
        res.on('error', close);

        try {
          stop = await tracking.follow(
            id,
            ({ event, data }) => write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`),
            (err) => {
              if (err) req.log.error({ err }, 'tracking stream failed');
              close();
            },
          );
          // The viewer left before the subscription was ready.
          if (closed) stop();
        } catch (err) {
          req.log.error({ err }, 'could not start tracking stream');
          close();
        }
      },
    );

    app.get(
      '/api/admin/orders',
      {
        onRequest: requireRole('admin'),
        schema: {
          tags: ['admin'],
          summary: 'Latest orders with the reason each one is waiting',
          security: bearer,
          querystring: z.object({ limit: z.coerce.number().int().min(1).max(200).default(100) }),
          response: { 200: adminOrders, ...errors(400, 401, 403) },
        },
      },
      async (req) => {
        const list = await orders.listFor(actorOf(req), { limit: req.query.limit });
        const reasons = await tracking.delayReasons(list);
        return {
          orders: list.map((o) => ({ order: toView(o), delay_reason: reasons.get(o.id)! })),
        };
      },
    );
  };
