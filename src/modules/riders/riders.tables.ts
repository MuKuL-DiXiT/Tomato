import { integer, pgTable, timestamp, uuid } from 'drizzle-orm/pg-core';

export const riders = pgTable('riders', {
  id: uuid('id').primaryKey(),
  capacity: integer('capacity').notNull(),
  load: integer('load').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
