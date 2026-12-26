import type { Db, Executor, Tx } from '../../platform/db.js';
import { notFound } from '../../platform/errors.js';
import { RidersRepository } from './riders.repository.js';

export interface Rider {
  id: string;
  capacity: number;
  /** Assigned, unfinished orders plus pending offers. */
  load: number;
}

export class RidersService {
  private readonly repo: RidersRepository;

  constructor(db: Db) {
    this.repo = new RidersRepository(db);
  }

  async create(list: { id: string; capacity: number }[], ex?: Executor): Promise<void> {
    await this.repo.insert(list, ex);
  }

  async get(id: string): Promise<Rider> {
    const rider = await this.repo.findById(id);
    if (!rider) throw notFound('Rider');
    return rider;
  }

  list(limit: number): Promise<Rider[]> {
    return this.repo.list(limit);
  }

  withFreeCapacity(ids: string[]): Promise<Rider[]> {
    return this.repo.findWithFreeCapacity(ids);
  }

  /**
   * Reserves one slot inside the caller's transaction. Returns false when the rider is full or
   * their load is no longer what the caller based its decision on.
   */
  reserveSlot(tx: Tx, id: string, expectedLoad: number): Promise<boolean> {
    return this.repo.reserve(tx, id, expectedLoad);
  }

  /**
   * Gives one slot back. The caller must hold proof that this happens once, which means a
   * conditional status UPDATE that matched a row in the same transaction.
   */
  releaseSlot(tx: Tx, id: string): Promise<void> {
    return this.repo.release(tx, id);
  }
}
