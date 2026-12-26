import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { errors, requireRole, requireSelf } from '../../platform/http.js';
import { bearer, idParams, latLng } from '../../platform/schemas.js';
import { locationOut } from './location.schemas.js';
import type { LocationService } from './location.service.js';

export const locationRoutes =
  (location: LocationService): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/api/riders/:id/location',
      {
        // A ping every 5 s is 12 a minute. The limit only stops a runaway client.
        config: { rateLimit: { perMinute: 600 } },
        logLevel: 'warn',
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: 'Report a position; the first ping puts the rider online',
          security: bearer,
          params: idParams,
          body: latLng,
          response: { 200: locationOut, ...errors(400, 401, 403, 429) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        const p = await location.record(req.params.id, req.body);
        return {
          rider_id: p.riderId,
          lat: p.lat,
          lng: p.lng,
          recorded_at: new Date(p.at).toISOString(),
        };
      },
    );

    app.post(
      '/api/riders/:id/offline',
      {
        onRequest: requireRole('rider'),
        schema: {
          tags: ['riders'],
          summary: 'Go offline now instead of after the silence window',
          security: bearer,
          params: idParams,
          response: { 200: z.object({ online: z.literal(false) }), ...errors(400, 401, 403) },
        },
      },
      async (req) => {
        requireSelf(req, req.params.id);
        await location.goOffline(req.params.id);
        return { online: false as const };
      },
    );
  };
