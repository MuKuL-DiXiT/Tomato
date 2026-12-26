import { integer, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';

const at = (name: string) => timestamp(name, { withTimezone: true });

export type OfferStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED' | 'EXPIRED' | 'CANCELLED';
export type SearchOutcome = 'OFFERED' | 'NO_RIDER' | 'ROUND_EXHAUSTED' | 'CONTENTION';

export const offers = pgTable('offers', {
  id: uuid('id').primaryKey(),
  orderId: uuid('order_id').notNull(),
  riderId: uuid('rider_id').notNull(),
  status: text('status').$type<OfferStatus>().notNull().default('PENDING'),
  round: integer('round').notNull(),
  distanceM: integer('distance_m').notNull(),
  createdAt: at('created_at').notNull().defaultNow(),
  expiresAt: at('expires_at').notNull(),
  resolvedAt: at('resolved_at'),
});

export const dispatchState = pgTable('dispatch_state', {
  orderId: uuid('order_id').primaryKey(),
  round: integer('round').notNull().default(1),
  misses: integer('misses').notNull().default(0),
  outcome: text('outcome').$type<SearchOutcome>().notNull(),
  nextAttemptAt: at('next_attempt_at'),
  updatedAt: at('updated_at').notNull().defaultNow(),
});
