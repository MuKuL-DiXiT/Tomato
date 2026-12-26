import { and, eq, gt, isNull } from 'drizzle-orm';
import type { Db, Executor } from '../../platform/db.js';
import { authTokens, refreshTokens, users, type AuthTokenPurpose } from './auth.tables.js';

export type UserRow = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type RefreshTokenRow = typeof refreshTokens.$inferSelect;
export type AuthTokenRow = typeof authTokens.$inferSelect;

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

  async insertRefreshToken(
    row: typeof refreshTokens.$inferInsert,
    ex: Executor = this.db,
  ): Promise<void> {
    await ex.insert(refreshTokens).values(row);
  }

  async consumeRefreshToken(tokenHash: string, now: Date): Promise<RefreshTokenRow | undefined> {
    const [row] = await this.db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(
        and(
          eq(refreshTokens.tokenHash, tokenHash),
          isNull(refreshTokens.revokedAt),
          gt(refreshTokens.expiresAt, now),
        ),
      )
      .returning();
    return row;
  }

  async revokeRefreshToken(tokenHash: string, now: Date): Promise<boolean> {
    const rows = await this.db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)))
      .returning({ id: refreshTokens.id });
    return rows.length > 0;
  }

  async revokeAllRefreshTokens(userId: string, now: Date, ex: Executor = this.db): Promise<void> {
    await ex
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.userId, userId), isNull(refreshTokens.revokedAt)));
  }

  async insertAuthToken(row: typeof authTokens.$inferInsert): Promise<void> {
    await this.db.insert(authTokens).values(row);
  }

  async consumeAuthToken(
    tokenHash: string,
    purpose: AuthTokenPurpose,
    now: Date,
    ex: Executor = this.db,
  ): Promise<AuthTokenRow | undefined> {
    const [row] = await ex
      .update(authTokens)
      .set({ usedAt: now })
      .where(
        and(
          eq(authTokens.tokenHash, tokenHash),
          eq(authTokens.purpose, purpose),
          isNull(authTokens.usedAt),
          gt(authTokens.expiresAt, now),
        ),
      )
      .returning();
    return row;
  }

  async markEmailVerified(userId: string, now: Date, ex: Executor = this.db): Promise<void> {
    await ex.update(users).set({ emailVerifiedAt: now }).where(eq(users.id, userId));
  }

  async updatePasswordHash(
    userId: string,
    passwordHash: string,
    ex: Executor = this.db,
  ): Promise<void> {
    await ex.update(users).set({ passwordHash }).where(eq(users.id, userId));
  }
}
