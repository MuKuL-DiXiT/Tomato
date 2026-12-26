import { and, eq, inArray, lt, sql } from 'drizzle-orm';
import type { Db, Executor, Tx } from '../../platform/db.js';
import { riders } from './riders.tables.js';

export type RiderRow = typeof riders.$inferSelect;

export class RidersRepository {
  constructor(private readonly db: Db) {}

  async insert(rows: { id: string; capacity: number }[], ex: Executor = this.db): Promise<void> {
    if (rows.length > 0) await ex.insert(riders).values(rows);
  }

  async findById(id: string): Promise<RiderRow | undefined> {
    const [row] = await this.db.select().from(riders).where(eq(riders.id, id));
    return row;
  }

  async list(limit: number): Promise<RiderRow[]> {
    return this.db
      .select()
      .from(riders)
      .orderBy(sql`created_at DESC`)
      .limit(limit);
  }

  async findWithFreeCapacity(ids: string[]): Promise<RiderRow[]> {
    if (ids.length === 0) return [];
    return this.db
      .select()
      .from(riders)
      .where(and(inArray(riders.id, ids), lt(riders.load, riders.capacity)));
  }

  /** Takes one slot. The WHERE clause and the CHECK constraint both stop an overfill. */
  async reserve(tx: Tx, id: string, expectedLoad: number): Promise<boolean> {
    const rows = await tx
      .update(riders)
      .set({ load: sql`${riders.load} + 1` })
      .where(
        and(eq(riders.id, id), lt(riders.load, riders.capacity), eq(riders.load, expectedLoad)),
      )
      .returning({ id: riders.id });
    return rows.length === 1;
  }

  async release(tx: Tx, id: string): Promise<void> {
    await tx
      .update(riders)
      .set({ load: sql`${riders.load} - 1` })
      .where(eq(riders.id, id));
  }
}
