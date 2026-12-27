import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errors, requireRole, requireSelf } from '../../platform/http.js';
import { bearer, idParams, latLng } from '../../platform/schemas.js';
import { riderOut } from './riders.schemas.js';
import type { RidersService } from './riders.service.js';

export const createRiderBody = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(200),
  password: z.string().min(8).max(200),
  capacity: z.coerce.number().int().min(1).max(20).default(2),
  home: latLng.optional(),
});
export type CreateRiderBody = z.infer<typeof createRiderBody>;

export type CreateRiderFn = (
  body: CreateRiderBody,
) => Promise<{ id: string; name: string; email: string | null; capacity: number; load: number }>;

export const ridersRoutes =
  (riders: RidersService, createRider?: CreateRiderFn): FastifyPluginAsyncZod =>
  async (app) => {
    app.get(
      '/api/riders/:id',
      {
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: "The rider's own capacity and load",
          security: bearer,
          params: idParams,
          response: { 200: riderOut, ...errors(400, 401, 403, 404) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        return riders.get(req.params.id);
      },
    );

    app.get(
      '/api/admin/riders',
      {
        onRequest: requireRole('admin'),
        schema: {
          tags: ['riders'],
          summary: 'List all riders',
          security: bearer,
          response: { 200: z.object({ riders: z.array(riderOut) }), ...errors(401, 403) },
        },
      },
      async () => ({ riders: await riders.list(200) }),
    );

    if (createRider) {
      app.post(
        '/api/admin/riders',
        {
          onRequest: requireRole('admin'),
          schema: {
            tags: ['riders'],
            summary: 'Create a rider account and capacity row',
            security: bearer,
            body: createRiderBody,
            response: {
              201: z.object({
                id: z.string(),
                name: z.string(),
                email: z.string().nullable(),
                capacity: z.number().int(),
                load: z.number().int(),
              }),
              ...errors(400, 401, 403, 409),
            },
          },
        },
        async (req, reply) => reply.status(201).send(await createRider(req.body)),
      );
    }
  };
