import type { FastifyPluginAsyncZod } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { actorOf, errors, requireRole } from '../../platform/http.js';
import { bearer } from '../../platform/schemas.js';
import {
  loginBody,
  profile,
  refreshBody,
  registerBody,
  resetConfirmBody,
  resetRequestBody,
  session,
  tokenBody,
} from './auth.schemas.js';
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
        const [token, refresh_token] = await Promise.all([
          auth.issueToken(user),
          auth.issueRefreshToken(user.id),
        ]);
        return reply.status(201).send({ token, refresh_token, user });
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

    app.post(
      '/api/auth/refresh',
      {
        config: { rateLimit: { perMinute: 30 } },
        schema: {
          tags: ['auth'],
          summary: 'Exchange a refresh token for a new access and refresh token pair',
          body: refreshBody,
          response: { 200: session, ...errors(400, 401, 429) },
        },
      },
      async (req) => auth.refresh(req.body.refresh_token),
    );

    app.post(
      '/api/auth/logout',
      {
        schema: {
          tags: ['auth'],
          summary: 'Revoke a refresh token',
          body: refreshBody,
          response: { 200: z.object({ revoked: z.boolean() }), ...errors(400) },
        },
      },
      async (req) => auth.logout(req.body.refresh_token),
    );

    app.post(
      '/api/auth/verify-email/request',
      {
        config: { rateLimit: { perMinute: 10 } },
        onRequest: requireRole(),
        schema: {
          tags: ['auth'],
          summary: 'Request an email verification token',
          security: bearer,
          response: {
            200: z.object({ ok: z.literal(true), token: z.string().optional() }),
            ...errors(401, 404, 429),
          },
        },
      },
      async (req) => auth.requestEmailVerification(actorOf(req).id),
    );

    app.post(
      '/api/auth/verify-email/confirm',
      {
        config: { rateLimit: { perMinute: 20 } },
        schema: {
          tags: ['auth'],
          summary: 'Confirm email verification with a token',
          body: tokenBody,
          response: { 200: z.object({ verified: z.literal(true) }), ...errors(400, 401, 429) },
        },
      },
      async (req) => auth.confirmEmailVerification(req.body.token),
    );

    app.post(
      '/api/auth/password-reset/request',
      {
        config: { rateLimit: { perMinute: 10 } },
        schema: {
          tags: ['auth'],
          summary: 'Request a password reset token',
          body: resetRequestBody,
          response: {
            200: z.object({ ok: z.literal(true), token: z.string().optional() }),
            ...errors(400, 429),
          },
        },
      },
      async (req) => auth.requestPasswordReset(req.body.email),
    );

    app.post(
      '/api/auth/password-reset/confirm',
      {
        config: { rateLimit: { perMinute: 10 } },
        schema: {
          tags: ['auth'],
          summary: 'Reset password using a single-use token (revokes all refresh tokens)',
          body: resetConfirmBody,
          response: { 200: z.object({ reset: z.literal(true) }), ...errors(400, 401, 429) },
        },
      },
      async (req) => auth.confirmPasswordReset(req.body.token, req.body.password),
    );
  };
