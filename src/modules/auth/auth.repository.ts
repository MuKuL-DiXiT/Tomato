import { eq } from 'drizzle-orm';
import type { Db, Executor } from '../../platform/db.js';
import { users } from './auth.tables.js';

export type UserRow = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;

export class AuthRepository {
  constructor(private readonly db: Db) {}

  async insert(rows: NewUser[], ex: Executor = this.db): Promise<void> {
    if (rows.length > 0) await ex.insert(users).values(rows);
  }

  async findByEmail(email: string): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(eq(users.email, email));
    return row;
  }

  async findById(id: string): Promise<UserRow | undefined> {
    const [row] = await this.db.select().from(users).where(eq(users.id, id));
    return row;
  }
}
