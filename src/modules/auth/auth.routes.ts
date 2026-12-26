import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import { bearer } from '../../platform/schemas.js';
import { loginBody, profile, registerBody, session } from './auth.schemas.js';
import type { AuthService } from './auth.service.js';

export const authRoutes =
  (auth: AuthService): FastifyPluginAsyncZod =>
  async (app) => {
    app.post(
      '/api/auth/register',
      {
        config: { rateLimit: { perMinute: 30 } },
        schema: {
          tags: ['auth'],
          summary: 'Register as a customer',
          description: 'Restaurants, riders and admins are created by seeding, not self-service.',
          body: registerBody,
          response: { 201: session, ...errors(400, 409, 429) },
        },
      },
      async (req, reply) => {
        const user = await auth.createAccount({ ...req.body, role: 'customer' });
        return reply.status(201).send({ token: await auth.issueToken(user), user });
      },
    );

    app.post(
      '/api/auth/login',
      {
        config: { rateLimit: { perMinute: 30 } },
        schema: {
          tags: ['auth'],
          summary: 'Exchange email and password for a token',
          body: loginBody,
          response: { 200: session, ...errors(400, 401, 429) },
        },
      },
      async (req) => auth.login(req.body.email, req.body.password),
    );

    app.get(
      '/api/auth/me',
      {
        onRequest: requireRole(),
        schema: {
          tags: ['auth'],
          summary: 'The current user',
          security: bearer,
          response: { 200: profile, ...errors(401, 404) },
        },
      },
      async (req) => auth.getProfile(actorOf(req).id),
    );
  };
