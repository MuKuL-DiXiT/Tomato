import type { Db } from '../../platform/db.js';
import type { Logger } from '../../platform/logger.js';
import type { Metrics } from '../../platform/metrics.js';
import type { Redis } from '../../platform/redis.js';
import type { LocationService } from '../location/index.js';
import type { OrdersService } from '../orders/index.js';
import type { RidersService } from '../riders/index.js';
import { DispatchQueue, startDispatchWorker } from './dispatch.queue.js';
import { DispatchRepository } from './dispatch.repository.js';
import { DispatchService } from './dispatch.service.js';
import { Dispatcher, type DispatchConfig } from './dispatcher.js';
import { Pressure } from './pressure.js';
import { OffersService } from './offers.service.js';

export { dispatchRoutes } from './dispatch.routes.js';
export type { DispatchService } from './dispatch.service.js';

/** Builds the module and hooks it into orders and location. */
export function createDispatch(deps: {
  db: Db;
  queueRedis: Redis | null;
  orders: OrdersService;
  riders: RidersService;
  location: LocationService;
  metrics: Metrics;
  logger: Logger;
  config: DispatchConfig & {
    OFFER_TTL_SECONDS: number;
    DISPATCH_SWEEP_INTERVAL_MS: number;
    DISPATCH_CONCURRENCY: number;
  };
}) {
  const { db, orders, riders, location, metrics, logger, config } = deps;
  const repo = new DispatchRepository(db);
  const queue = new DispatchQueue(deps.queueRedis);
  const offers = new OffersService(db, repo, orders, riders, queue, metrics, config);
  const pressure = new Pressure(repo, orders, riders, location);
  const dispatcher = new Dispatcher(
    repo,
    offers,
    orders,
    riders,
    location,
    pressure,
    queue,
    metrics,
    config,
    logger,
  );

  orders.onTransition((tx, order, from) => offers.onOrderTransition(tx, order, from));
  // HTTP requests only ever put a job on the queue. If that fails the sweeper finds the order.
  orders.onChange(async (order, change) => {
    if (change !== 'status') return;
    if (order.status === 'READY') await queue.findRider(order.id);
    if (order.status === 'CANCELLED' || order.status === 'DELIVERED') await queue.capacityFreed();
  });
  location.onOnline(() => queue.capacityFreed());

  return {
    offers,
    dispatcher,
    service: new DispatchService(repo, orders, riders, location, pressure),
    /** Starts consuming jobs. Returns a function that lets running jobs finish and stops. */
    async startWorker(): Promise<() => Promise<void>> {
      if (!deps.queueRedis) {
        queue.bindMemoryHandlers(dispatcher, logger);
        const timer = setInterval(() => {
          void dispatcher.sweep().catch((err: unknown) => logger.error({ err }, 'sweep failed'));
        }, config.DISPATCH_SWEEP_INTERVAL_MS);
        timer.unref();
        return async () => {
          clearInterval(timer);
        };
      }
      const worker = startDispatchWorker(
        deps.queueRedis,
        dispatcher,
        config.DISPATCH_CONCURRENCY,
        logger,
      );
      // Registered again and again, because a Redis that lost its data also lost the schedule.
      const every = config.DISPATCH_SWEEP_INTERVAL_MS;
      await queue.scheduleSweep(every);
      const keepAlive = setInterval(() => {
        queue
          .scheduleSweep(every)
          .catch((err: unknown) => logger.error({ err }, 'could not schedule the sweeper'));
      }, every * 6);
      return async () => {
        clearInterval(keepAlive);
        await worker?.close();
      };
    },
    close: () => queue.close(),
  };
}
