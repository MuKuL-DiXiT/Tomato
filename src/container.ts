import type { Config } from './config.js';
import { AuthService } from './modules/auth/index.js';
import { createDispatch } from './modules/dispatch/index.js';
import { LocationService } from './modules/location/index.js';
import { OrdersService } from './modules/orders/index.js';
import {
  MockPaymentProvider,
  PaymentsService,
  StripePaymentProvider,
} from './modules/payments/index.js';
import { RidersService } from './modules/riders/index.js';
import { SupportService, createLlmProvider, type LlmProvider } from './modules/support/index.js';
import { TrackingService } from './modules/tracking/index.js';
import { createDatabase } from './platform/db.js';
import { createLogger, type Logger } from './platform/logger.js';
import { createMetrics } from './platform/metrics.js';
import { PubSub } from './platform/pubsub.js';
import { createRedis } from './platform/redis.js';

export type Container = ReturnType<typeof createContainer>;

/** Builds every service once and wires the modules together. Nothing starts running here. */
export function createContainer(
  config: Config,
  logger: Logger = createLogger(config.LOG_LEVEL),
  overrides: { llm?: LlmProvider } = {},
) {
  const database = createDatabase(config.DATABASE_URL, config.DATABASE_POOL_MAX, logger);
  const useMemoryRedis = !config.REDIS_URL || config.REDIS_URL === 'memory';
  const redis = useMemoryRedis ? null : createRedis(config.REDIS_URL, logger, 'main');
  const subscriber = useMemoryRedis ? null : createRedis(config.REDIS_URL, logger, 'subscriber');
  const queueRedis = useMemoryRedis ? null : createRedis(config.REDIS_URL, logger, 'queue');
  const metrics = createMetrics();
  const pubsub = new PubSub(redis, subscriber, logger);
  const { db } = database;

  const auth = new AuthService(db, config);
  const riders = new RidersService(db);
  const location = new LocationService(redis, pubsub, config, logger);
  const orders = new OrdersService(
    db,
    config,
    async (customerId) => (await auth.getProfile(customerId)).home,
    logger,
  );
  const dispatch = createDispatch({
    db,
    queueRedis,
    orders,
    riders,
    location,
    metrics,
    logger,
    config,
  });
  const tracking = new TrackingService(orders, dispatch.service, location, pubsub, config);
  const paymentProvider =
    config.PAYMENT_PROVIDER === 'mock'
      ? new MockPaymentProvider(
          config.PAYMENT_MOCK_WEBHOOK_URL ?? `http://127.0.0.1:${config.PORT}/api/payments/webhook`,
          config.PAYMENT_WEBHOOK_SECRET,
          logger,
        )
      : config.PAYMENT_PROVIDER === 'stripe' && config.PAYMENT_API_KEY
        ? new StripePaymentProvider(config.PAYMENT_API_KEY, logger)
        : null;
  const payments = new PaymentsService(db, orders, paymentProvider, config, logger);

  const support = new SupportService(
    orders,
    tracking,
    overrides.llm ?? createLlmProvider(config),
    metrics,
    config,
    logger,
  );

  return {
    config,
    logger,
    database,
    hasRedis: !useMemoryRedis,
    redis: redis as NonNullable<typeof redis>,
    metrics,
    pubsub,
    auth,
    riders,
    location,
    orders,
    dispatch,
    tracking,
    payments,
    support,
    async close(): Promise<void> {
      await dispatch.close();
      queueRedis?.disconnect();
      subscriber?.disconnect();
      redis?.disconnect();
      await database.close();
    },
  };
}
