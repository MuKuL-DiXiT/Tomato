import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import type { Logger } from './logger.js';

export type Db = NodePgDatabase;
/** A transaction handle. Service methods that must join a caller's transaction take one. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** Either the pool or a transaction, for reads that work in both. */
export type Executor = Db | Tx;

export interface Database {
  db: Db;
  pool: pg.Pool;
  close(): Promise<void>;
}

export function createDatabase(url: string, max: number, logger: Logger): Database {
  const pool = new pg.Pool({
    connectionString: url,
    max,
    connectionTimeoutMillis: 10_000,
    // Bounds how long a stuck transaction can hold row locks (skipped on PgBouncer poolers).
    ...(url.includes('-pooler')
      ? {}
      : { options: '-c lock_timeout=10000 -c idle_in_transaction_session_timeout=15000' }),
  });
  pool.on('error', (err) => logger.error({ err }, 'idle postgres client error'));
  return { db: drizzle(pool), pool, close: () => pool.end() };
}

/** Drizzle wraps driver errors, so the Postgres code may sit on a cause. */
function postgresError(err: unknown): { code: string; constraint?: string } | undefined {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    if (e instanceof pg.DatabaseError && e.code) {
      return { code: e.code, ...(e.constraint ? { constraint: e.constraint } : {}) };
    }
  }
  return undefined;
}

/** True for a Postgres unique violation, optionally on one constraint or index. */
export function isUniqueViolation(err: unknown, constraint?: string): boolean {
  const e = postgresError(err);
  return e?.code === '23505' && (!constraint || e.constraint === constraint);
}

/** True when Postgres refused text such as a NUL character, which JSON allows. */
export function isUnstorableText(err: unknown): boolean {
  const code = postgresError(err)?.code;
  return code === '22021' || code === '22P05';
}
