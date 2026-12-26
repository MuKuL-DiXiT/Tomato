import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { LatLng } from '../platform/geo.js';
import { errors } from '../platform/http.js';
import { latLng } from '../platform/schemas.js';
import type { EvalService } from './eval.service.js';

const countOf = z.number().int().min(0).max(2000).default(0);
const actor = z.object({ id: z.string(), token: z.string() });

/** Registered only when EVAL_HOOKS_ENABLED=true; otherwise the path is a plain 404. */
export const evalRoutes =
  (service: EvalService, city: LatLng): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/api/eval/actors',
      {
        schema: {
          tags: ['eval'],
          summary: 'Create test actors with tokens (EVAL_HOOKS_ENABLED only)',
          description:
            'Unauthenticated by design. Riders are offline until their first location ping.',
          body: z.object({
            riders: countOf,
            restaurants: countOf,
            customers: countOf,
            near: latLng.default(city),
            rider_capacity: z.number().int().min(1).max(20).default(2),
          }),
          response: {
            200: z.object({
              riders: z.array(actor.extend({ capacity: z.number().int() })),
              restaurants: z.array(actor),
              customers: z.array(actor),
            }),
            ...errors(400),
          },
        },
      },
      async (req) => service.createActors(req.body),
    );
  };
