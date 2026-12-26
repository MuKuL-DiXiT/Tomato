import { doublePrecision, pgTable, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import type { Role } from '../../platform/actor.js';

export const users = pgTable('users', {
  id: uuid('id').primaryKey(),
  role: text('role').$type<Role>().notNull(),
  email: text('email'),
  passwordHash: text('password_hash'),
  name: text('name').notNull(),
  homeLat: doublePrecision('home_lat'),
  homeLng: doublePrecision('home_lng'),
  createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
});
