import type { FastifyError, FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { Actor, Role } from './actor.js';
import { isUnstorableText } from './db.js';
import { AppError, forbidden, unauthorized } from './errors.js';

declare module 'fastify' {
  interface FastifyRequest {
    actor: Actor | null;
    /** Set when a bearer token was sent but did not verify. */
    authError: AppError | null;
  }
}

export const errorBody = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      details: z.unknown(),
      request_id: z.string(),
    }),
  })
  .meta({ id: 'Error', description: 'The one error shape used by every endpoint' });

/** Error responses to spread into a route's `response` schema so /docs lists them. */
export function errors(...codes: (400 | 401 | 403 | 404 | 409 | 422 | 429 | 500 | 503)[]) {
  return Object.fromEntries(codes.map((c) => [c, errorBody])) as Record<number, typeof errorBody>;
}

export function renderError(err: unknown, requestId: string) {
  const { status, code, message, details } = describe(err);
  return {
    status,
    body: { error: { code, message, details: details ?? null, request_id: requestId } },
  };
}

function describe(err: unknown): {
  status: number;
  code: string;
  message: string;
  details?: unknown;
} {
  if (err instanceof AppError) {
    return { status: err.statusCode, code: err.code, message: err.message, details: err.details };
  }
  const e = err as Partial<FastifyError>;
  if (e.validation) {
    return {
      status: 400,
      code: 'VALIDATION_ERROR',
      message: `Invalid request ${e.validationContext ?? 'input'}`,
      details: e.validation.map((v) => ({
        path: v.instancePath.replace(/^\//, '').replaceAll('/', '.'),
        message: v.message,
      })),
    };
  }
  if (e.statusCode && e.statusCode >= 400 && e.statusCode < 500) {
    const code = e.code === 'FST_ERR_CTP_INVALID_JSON_BODY' ? 'INVALID_JSON' : e.code;
    return {
      status: e.statusCode,
      code: code?.replace(/^FST_ERR_(CTP_)?/, '') ?? 'BAD_REQUEST',
      message: e.message ?? 'Bad request',
    };
  }
  if (isUnstorableText(err)) {
    return {
      status: 400,
      code: 'INVALID_TEXT',
      message: 'The request contains unsupported characters',
    };
  }
  return { status: 500, code: 'INTERNAL_ERROR', message: 'Something went wrong' };
}

/** Route guard: requires a valid token and, if roles are given, one of them. */
export function requireRole(...roles: Role[]) {
  return async (req: FastifyRequest): Promise<void> => {
    if (req.authError) throw req.authError;
    if (!req.actor) throw unauthorized();
    if (roles.length > 0 && !roles.includes(req.actor.role)) {
      throw forbidden(`This needs role ${roles.join(' or ')}`);
    }
  };
}

/** The authenticated actor. Only call it in routes guarded by requireRole. */
export function actorOf(req: FastifyRequest): Actor {
  if (!req.actor) throw unauthorized();
  return req.actor;
}

/** For /riders/:id routes: riders act only as themselves. */
export function requireSelf(req: FastifyRequest, id: string): Actor {
  const actor = actorOf(req);
  if (actor.id !== id) throw forbidden('You can only act as yourself');
  return actor;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err, req, reply) => {
    const { status, body } = renderError(err, req.id);
    if (status >= 500) req.log.error({ err }, 'request failed');
    else req.log.info({ code: body.error.code, status }, 'request rejected');
    return reply.status(status).type('application/json').send(JSON.stringify(body));
  });
}
