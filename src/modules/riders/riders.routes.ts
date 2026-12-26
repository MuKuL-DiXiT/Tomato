import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { errors, requireRole, requireSelf } from '../../platform/http.js';
import { bearer, idParams } from '../../platform/schemas.js';
import { riderOut } from './riders.schemas.js';
import type { RidersService } from './riders.service.js';

export const ridersRoutes =
  (riders: RidersService): FastifyPluginAsyncZod =>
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
  };
