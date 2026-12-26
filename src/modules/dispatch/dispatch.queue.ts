import { Queue, Worker } from 'bullmq';
import type { Logger } from '../../platform/logger.js';
import type { Redis } from '../../platform/redis.js';

const QUEUE = 'dispatch';

type JobData = { orderId?: string; offerId?: string };

/** What the rest of the module asks for. Every job may be lost, duplicated or run late. */
export interface DispatchJobs {
  findRider(orderId: string, delayMs?: number): Promise<void>;
  offerExpires(offerId: string, inMs: number): Promise<void>;
  capacityFreed(): Promise<void>;
}

/** What the worker calls back into. */
export interface DispatchHandlers {
  findRider(orderId: string): Promise<unknown>;
  expireOffer(offerId: string): Promise<unknown>;
  drainWaiting(): Promise<unknown>;
  sweep(): Promise<unknown>;
}

export class DispatchQueue implements DispatchJobs {
  private readonly queue: Queue<JobData>;

  constructor(connection: Redis) {
    this.queue = new Queue<JobData>(QUEUE, {
      connection,
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: 'exponential', delay: 200 },
        removeOnComplete: true,
        removeOnFail: { count: 1000 },
      },
    });
  }

  async findRider(orderId: string, delayMs = 0): Promise<void> {
    await this.queue.add('find-rider', { orderId }, { delay: Math.ceil(delayMs) });
  }

  async offerExpires(offerId: string, inMs: number): Promise<void> {
    await this.queue.add('expire-offer', { offerId }, { delay: Math.ceil(inMs) });
  }

  /** Collapses bursts into one waiting job, but never drops a wake that arrives during a run. */
  async capacityFreed(): Promise<void> {
    await this.queue.add('drain', {}, { deduplication: { id: 'drain', keepLastIfActive: true } });
  }

  /** The scheduler lives in Redis, so many workers still give one sweep per interval. */
  async scheduleSweep(everyMs: number): Promise<void> {
    await this.queue.upsertJobScheduler('sweep', { every: everyMs }, { name: 'sweep', data: {} });
  }

  async close(): Promise<void> {
    await this.queue.close();
  }
}

export function startDispatchWorker(
  connection: Redis,
  handlers: DispatchHandlers,
  concurrency: number,
  logger: Logger,
): Worker<JobData> {
  const worker = new Worker<JobData>(
    QUEUE,
    async (job) => {
      switch (job.name) {
        case 'find-rider':
          return void (await handlers.findRider(job.data.orderId!));
        case 'expire-offer':
          return void (await handlers.expireOffer(job.data.offerId!));
        case 'drain':
          return void (await handlers.drainWaiting());
        case 'sweep':
          return void (await handlers.sweep());
        default:
          logger.warn({ name: job.name }, 'unknown dispatch job');
      }
    },
    { connection, concurrency },
  );
  worker.on('failed', (job, err) =>
    logger.error({ err, job: job?.name, data: job?.data }, 'job failed'),
  );
  worker.on('error', (err) => logger.error({ err }, 'dispatch worker error'));
  return worker;
}
