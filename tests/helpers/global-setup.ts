import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { RedisContainer } from '@testcontainers/redis';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    databaseUrl: string;
    redisUrl: string;
  }
}

/**
 * Starts one real Postgres and one real Redis for the run. Without Docker, point
 * TEST_DATABASE_URL and TEST_REDIS_URL at throwaway servers instead: both get WIPED.
 */
export default async function setup(project: TestProject) {
  const databaseUrl = process.env['TEST_DATABASE_URL'];
  const redisUrl = process.env['TEST_REDIS_URL'];
  if (databaseUrl && redisUrl) {
    if (!/test/i.test(new URL(databaseUrl).pathname)) {
      throw new Error('TEST_DATABASE_URL must name a database with "test" in it: it gets wiped');
    }
    project.provide('databaseUrl', databaseUrl);
    project.provide('redisUrl', redisUrl);
    return;
  }
  const [postgres, redis] = await Promise.all([
    new PostgreSqlContainer('postgres:16-alpine')
      .withCommand(['-c', 'max_connections=200'])
      .start(),
    new RedisContainer('redis:7-alpine').start(),
  ]);
  project.provide('databaseUrl', postgres.getConnectionUri());
  project.provide('redisUrl', redis.getConnectionUrl());
  return async () => {
    await Promise.all([postgres.stop(), redis.stop()]);
  };
}
