import { randomUUID, timingSafeEqual } from 'node:crypto';
import { existsSync } from 'node:fs';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { resolve } from 'node:path';
import swagger from '@fastify/swagger';
import Fastify, { type FastifyBaseLogger, type FastifyInstance, type FastifyReply } from 'fastify';
import {
  jsonSchemaTransform,
  jsonSchemaTransformObject,
  serializerCompiler,
  validatorCompiler,
} from 'fastify-type-provider-zod';
import { sql } from 'drizzle-orm';
import type { Container } from './container.js';
import { EvalService } from './eval/eval.service.js';
import { evalRoutes } from './eval/eval.routes.js';
import { authRoutes } from './modules/auth/index.js';
import { dispatchRoutes } from './modules/dispatch/index.js';
import { locationRoutes } from './modules/location/index.js';
import { ordersRoutes } from './modules/orders/index.js';
import { paymentsRoutes } from './modules/payments/index.js';
import { ridersRoutes } from './modules/riders/index.js';
import { supportRoutes } from './modules/support/index.js';
import { trackingRoutes } from './modules/tracking/index.js';
import { AppError, notFound, unauthorized } from './platform/errors.js';
import { registerErrorHandling, renderError } from './platform/http.js';
import { createRateLimiter } from './platform/rate-limit.js';

/**
 * The HTTP server. `serveApi: false` gives a worker its health and metrics endpoints only.
 */
export async function buildApp(
  c: Container,
  options: { serveApi: boolean } = { serveApi: true },
): Promise<FastifyInstance> {
  const { config } = c;
  const app: FastifyInstance = Fastify<Server, IncomingMessage, ServerResponse, FastifyBaseLogger>({
    loggerInstance: c.logger,
    genReqId: (req) => {
      const given = req.headers['x-request-id'];
      return typeof given === 'string' && /^[\w.-]{1,100}$/.test(given) ? given : randomUUID();
    },
    bodyLimit: 256 * 1024,
    trustProxy: (_address, hop) => hop < config.TRUST_PROXY_HOPS,
    forceCloseConnections: true,
    // Errors raised before routing, such as a malformed URL, use the same shape.
    frameworkErrors: (err, req, reply) => {
      const { status, body } = renderError(err, req.id);
      void (reply as FastifyReply).status(status).send(body);
    },
  });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandling(app);

  app.decorateRequest('actor', null);
  app.decorateRequest('authError', null);
  const allowedOrigins = config.CORS_ORIGIN
    ? config.CORS_ORIGIN.split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  app.addHook('onRequest', async (req, reply) => {
    void reply.header('x-request-id', req.id);
    const origin = req.headers.origin;
    if (origin && allowedOrigins.includes(origin)) {
      void reply.header('access-control-allow-origin', origin);
      void reply.header('vary', 'Origin');
      void reply.header('access-control-allow-credentials', 'true');
      void reply.header(
        'access-control-allow-headers',
        'Authorization, Content-Type, Idempotency-Key',
      );
      void reply.header('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') return reply.status(204).send();
    }
    const header = req.headers.authorization;
    if (!header) return;
    const token = /^Bearer (.+)$/i.exec(header)?.[1];
    try {
      if (!token) throw unauthorized('Use Authorization: Bearer <token>', 'INVALID_TOKEN');
      req.actor = await c.auth.verifyToken(token);
    } catch (err) {
      if (!(err instanceof AppError)) throw err;
      req.authError = err;
    }
  });
  app.addHook('onSend', async (_req, reply, payload) => {
    void reply.header('x-content-type-options', 'nosniff');
    void reply.header('x-frame-options', 'DENY');
    void reply.header('referrer-policy', 'strict-origin-when-cross-origin');
    void reply.header('permissions-policy', 'camera=(), microphone=(), geolocation=(self)');
    if (config.APP_ENV === 'production') {
      void reply.header('strict-transport-security', 'max-age=31536000; includeSubDomains');
    }
    return payload;
  });

  app.addHook(
    'onRequest',
    createRateLimiter(c.hasRedis ? c.redis : null, c.metrics, {
      enabled: config.RATE_LIMIT_ENABLED,
      multiplier: config.RATE_LIMIT_MULTIPLIER,
    }),
  );
  app.addHook('onResponse', async (req, reply) => {
    // A tracking stream lasts as long as the delivery, which says nothing about latency.
    if (req.routeOptions.url === '/api/orders/:id/track') return;
    c.metrics.httpDuration.observe(
      {
        method: req.method,
        route: req.routeOptions.url ?? 'unknown',
        status: String(reply.statusCode),
      },
      reply.elapsedTime / 1000,
    );
  });

  registerOperationalRoutes(app, c);

  if (options.serveApi) {
    await app.register(swagger, {
      openapi: {
        info: {
          title: 'Tomato API',
          version: '1.0.0',
          description: 'Real-time food delivery dispatch. Every error uses the Error schema.',
        },
        components: {
          securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
        },
      },
      transform: jsonSchemaTransform,
      transformObject: jsonSchemaTransformObject,
    });
    if (!process.env['VERCEL']) {
      const { default: swaggerUi } = await import('@fastify/swagger-ui');
      await app.register(swaggerUi, { routePrefix: '/docs' });
    } else {
      app.get('/docs/json', { schema: { hide: true } }, async () => app.swagger());
      app.get('/docs', { schema: { hide: true } }, async (_req, reply) =>
        reply.type('text/html; charset=utf-8').send(`<!doctype html>
<html><head><meta charset="utf-8"/><title>Tomato API Docs</title>
<link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css"/></head>
<body><div id="swagger-ui"></div>
<script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:'/docs/json',dom_id:'#swagger-ui'});</script></body></html>`),
      );
    }
    await app.register(authRoutes(c.auth));
    await app.register(
      ordersRoutes(c.orders, async (body) => {
        const user = await c.database.db.transaction(async (tx) => {
          const created = await c.auth.createAccount(
            {
              role: 'restaurant',
              name: body.name,
              email: body.email,
              password: body.password,
              home: body.location,
            },
            tx,
          );
          await c.orders.createRestaurants(
            [
              {
                id: created.id,
                name: body.name,
                location: body.location,
                prepMinutes: body.prep_minutes,
                verificationStatus: 'PENDING',
                cuisine: body.cuisine,
                address: body.address,
                fssaiLicense: body.fssai_license,
              },
            ],
            body.menu,
            tx,
          );
          return created;
        });
        const token = await c.auth.issueToken(user);
        const restaurant = await c.orders.getRestaurant(user.id);
        return {
          token,
          user: { id: user.id, role: 'restaurant' as const, email: body.email, name: user.name },
          restaurant,
        };
      }),
    );
    await app.register(
      ridersRoutes(c.riders, async (body) =>
        c.database.db.transaction(async (tx) => {
          const user = await c.auth.createAccount(
            {
              role: 'rider',
              name: body.name,
              email: body.email,
              password: body.password,
              home: body.home ?? { lat: config.CITY_LAT, lng: config.CITY_LNG },
            },
            tx,
          );
          await c.riders.create([{ id: user.id, capacity: body.capacity }], tx);
          return {
            id: user.id,
            name: user.name,
            email: user.email,
            capacity: body.capacity,
            load: 0,
          };
        }),
      ),
    );
    await app.register(locationRoutes(c.location));
    await app.register(dispatchRoutes(c.dispatch.offers, c.dispatch.service));
    await app.register(
      paymentsRoutes(c.payments, { duplicateStatusCode: config.PAYMENT_DUPLICATE_STATUS_CODE }),
    );
    await app.register(trackingRoutes(c.tracking, c.orders, c.metrics, config));
    await app.register(supportRoutes(c.support));
    if (config.EVAL_HOOKS_ENABLED) {
      const service = new EvalService(c.database.db, c.auth, c.riders, c.orders);
      await app.register(evalRoutes(service, { lat: config.CITY_LAT, lng: config.CITY_LNG }));
    }
    if (!process.env['VERCEL']) {
      await registerFrontend(app, resolve(config.WEB_DIR));
    }
  }

  app.setNotFoundHandler((req, reply) => {
    const wantsPage = req.method === 'GET' && (req.headers.accept ?? '').includes('text/html');
    if (wantsPage && !/^\/(api|docs)(\/|$)/.test(req.url) && app.hasReplyDecorator('sendFile')) {
      return reply.sendFile('index.html');
    }
    throw notFound(`Route ${req.method} ${req.url.split('?')[0]}`);
  });
  return app;
}

async function registerFrontend(app: FastifyInstance, dir: string): Promise<void> {
  if (!existsSync(dir)) {
    app.log.warn({ dir }, 'no frontend build found, serving the API only');
    return;
  }
  const { default: fastifyStatic } = await import('@fastify/static');
  await app.register(fastifyStatic, {
    root: dir,
    schemaHide: true,
    setHeaders: (res, path) => {
      // Vite puts a content hash in asset names; index.html must always be revalidated.
      const hashed = path.includes('/assets/');
      void res.header('cache-control', hashed ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
}

function registerOperationalRoutes(app: FastifyInstance, c: Container): void {
  const hidden = { schema: { hide: true }, logLevel: 'warn' as const };
  app.get('/health', hidden, async () => ({ status: 'ok' }));

  app.get('/ready', hidden, async (_req, reply) => {
    const check = async (probe: Promise<unknown>) => {
      try {
        await Promise.race([
          probe,
          new Promise((_, reject) => {
            setTimeout(() => reject(new Error('timeout')), 2_000).unref();
          }),
        ]);
        return 'ok';
      } catch {
        return 'down';
      }
    };
    const [postgres, redis] = await Promise.all([
      check(c.database.db.execute(sql`SELECT 1`)),
      c.hasRedis ? check(c.redis.ping()) : Promise.resolve('memory'),
    ]);
    const ready = postgres === 'ok' && (redis === 'ok' || redis === 'memory');
    return reply.status(ready ? 200 : 503).send({ status: ready ? 'ok' : 'down', postgres, redis });
  });

  app.get('/metrics', hidden, async (req, reply) => {
    const expected = c.config.METRICS_TOKEN;
    if (expected) {
      const given = Buffer.from(req.headers.authorization ?? '');
      const wanted = Buffer.from(`Bearer ${expected}`);
      if (given.length !== wanted.length || !timingSafeEqual(given, wanted)) throw unauthorized();
    }
    return reply.type(c.metrics.registry.contentType).send(await c.metrics.registry.metrics());
  });
}
