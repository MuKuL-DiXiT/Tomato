import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import { bearer, idParams } from '../../platform/schemas.js';
import {
  createOrderBody,
  createOrderHeaders,
  listQuery,
  orderList,
  orderOut,
  restaurantOut,
  statusBody,
  timelineOut,
} from './orders.schemas.js';
import { toView, type OrdersService } from './orders.service.js';

export const ordersRoutes =
  (orders: OrdersService): FastifyPluginAsyncZod =>
  async (app) => {
    app.get(
      '/api/restaurants',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['orders'],
          summary: 'Restaurants with their menus',
          security: bearer,
          response: { 200: z.object({ restaurants: z.array(restaurantOut) }), ...errors(401) },
        },
      },
      async () => ({ restaurants: await orders.listRestaurants() }),
    );

    app.post(
      '/api/orders',
      {
        onRequest: requireRole('customer'),
        schema: {
          tags: ['orders'],
          summary: 'Create an order',
          description:
            'Idempotent per customer and Idempotency-Key. The same key and body returns the ' +
            'original response with `idempotent-replayed: true`; a different body is a 422.',
          security: bearer,
          headers: createOrderHeaders,
          body: createOrderBody,
          response: { 201: orderOut, ...errors(400, 401, 403, 404, 422, 429) },
        },
      },
      async (req, reply) => {
        const { order, replayed } = await orders.create(
          actorOf(req),
          req.headers['idempotency-key'],
          req.body,
        );
        if (replayed) void reply.header('idempotent-replayed', 'true');
        return reply.status(201).send(order);
      },
    );

    app.get(
      '/api/orders',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['orders'],
          summary: "The caller's orders, newest first (all orders for an admin)",
          security: bearer,
          querystring: listQuery,
          response: { 200: orderList, ...errors(400, 401) },
        },
      },
      async (req) => {
        const { status, limit } = req.query;
        const list = await orders.listFor(actorOf(req), { statuses: status, limit });
        return { orders: list.map(toView) };
      },
    );

    app.get(
      '/api/orders/:id',
      {
        config: { rateLimit: { perMinute: 1200 } },
        onRequest: requireRole(),
        schema: {
          tags: ['orders'],
          summary: 'One order',
          security: bearer,
          params: idParams,
          response: { 200: orderOut, ...errors(400, 401, 403, 404) },
        },
      },
      async (req) => toView(await orders.getFor(actorOf(req), req.params.id)),
    );

    app.get(
      '/api/orders/:id/timeline',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['orders'],
          summary: 'Everything that happened to an order',
          security: bearer,
          params: idParams,
          response: { 200: timelineOut, ...errors(400, 401, 403, 404) },
        },
      },
      async (req) => {
        await orders.getFor(actorOf(req), req.params.id);
        return { events: await orders.timeline(req.params.id) };
      },
    );

    app.post(
      '/api/orders/:id/status',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['orders'],
          summary: 'Move an order through its state machine',
          description:
            'PLACED -> ACCEPTED -> READY by the restaurant (ACCEPTED only once paid), ' +
            'PICKED_UP -> DELIVERED by the assigned rider. CANCELLED: customer while PLACED, ' +
            'restaurant while PLACED or ACCEPTED, admin any time before PICKED_UP. ' +
            'An illegal transition is a 409.',
          security: bearer,
          params: idParams,
          body: statusBody,
          response: { 200: orderOut, ...errors(400, 401, 403, 404, 409) },
        },
      },
      async (req) => toView(await orders.transition(actorOf(req), req.params.id, req.body.status)),
    );
  };
