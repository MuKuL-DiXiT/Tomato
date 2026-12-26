import { Redis } from 'ioredis';
import type { Logger } from './logger.js';

export type { Redis };

export function createRedis(url: string, logger: Logger, name: string): Redis {
  const redis = new Redis(url, {
    // BullMQ requires null; request paths still fail fast through commandTimeout below.
    maxRetriesPerRequest: null,
    connectionName: `tomato-${name}`,
    ...(name === 'main' ? { commandTimeout: 5_000 } : {}),
  });
  redis.on('error', (err: Error) => logger.error({ err, name }, 'redis error'));
  return redis;
}
