import type { Logger } from './logger.js';
import type { Redis } from './redis.js';

type Listener = (message: unknown) => void;

/**
 * Fans Redis pub/sub out to any number of local listeners over one connection.
 * When Redis is omitted (memory fallback), delivers directly to local listeners in-process.
 */
export class PubSub {
  private readonly listeners = new Map<string, Set<Listener>>();

  constructor(
    private readonly publisher: Redis | null,
    private readonly subscriber: Redis | null,
    private readonly logger: Logger,
  ) {
    subscriber?.on('message', (channel: string, raw: string) => {
      this.dispatch(channel, JSON.parse(raw));
    });
  }

  private dispatch(channel: string, message: unknown): void {
    const set = this.listeners.get(channel);
    if (!set) return;
    for (const listener of [...set]) {
      try {
        listener(message);
      } catch (err) {
        this.logger.error({ err, channel }, 'pubsub listener failed');
      }
    }
  }

  async publish(channel: string, message: unknown): Promise<void> {
    if (!this.publisher) {
      this.dispatch(channel, message);
      return;
    }
    await this.publisher.publish(channel, JSON.stringify(message));
  }

  /** Resolves once Redis has confirmed the subscription, so a snapshot read after it has no gap. */
  async subscribe(channel: string, listener: Listener): Promise<() => void> {
    let set = this.listeners.get(channel);
    if (!set) {
      set = new Set();
      this.listeners.set(channel, set);
    }
    set.add(listener);
    // Subscribing twice is harmless and means every caller waits for a live subscription.
    if (this.subscriber) {
      await this.subscriber.subscribe(channel);
    }
    return () => this.unsubscribe(channel, listener);
  }

  private unsubscribe(channel: string, listener: Listener): void {
    const set = this.listeners.get(channel);
    if (!set?.delete(listener) || set.size > 0) return;
    this.listeners.delete(channel);
    if (this.subscriber) {
      this.subscriber.unsubscribe(channel).catch((err: unknown) => {
        this.logger.warn({ err, channel }, 'unsubscribe failed');
      });
    }
  }

  /** Number of channels with at least one local listener. */
  get channelCount(): number {
    return this.listeners.size;
  }
}
