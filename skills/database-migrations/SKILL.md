---
name: database-migrations
description: Add or change tables, columns, constraints or indexes. Covers forward-only SQL files, changes that are safe while the app runs, and keeping Drizzle tables in step.
---

# Database migrations

## When to use

Any schema change. The schema is `src/db/migrations/*.sql`; `*.tables.ts` only describes it to
Drizzle.

## How it works

`src/db/migrate.ts` runs each file once, in name order, each in one transaction, under an advisory
lock. It stores a checksum: editing an applied file stops the app from starting. There is no
"down". To undo something, write the next migration.

## Steps

1. Add `src/db/migrations/NNNN_what_it_does.sql` with the next number.
2. Name every constraint that code or a test refers to.
3. Update the module's `*.tables.ts` in the same commit.
4. The old version of the app keeps running during a deploy, so each step must work with both
   versions: add as nullable, deploy code that writes it, backfill, then add `NOT NULL`.
5. For a check or foreign key on a big table: `ADD CONSTRAINT ... NOT VALID`, then
   `VALIDATE CONSTRAINT` in a later file.
6. Index what a query filters on. Use a partial index when the query has a fixed condition.

`CREATE INDEX CONCURRENTLY` cannot run in a transaction, so the runner does not support it. Until
it does, create such an index by hand first and use `IF NOT EXISTS` in the file.

## Good, from `0001_init.sql`

```sql
CREATE INDEX orders_waiting_idx ON orders (ready_at) WHERE status = 'READY' AND rider_id IS NULL;
```

Small and exact: it holds only the orders the dispatcher looks for.

## Bad

```sql
-- in 0001_init.sql, after it was applied: the checksum changes and the app will not start
CREATE INDEX ON orders (status); -- most rows are DELIVERED, so it is large and rarely useful
ALTER TABLE riders DROP CONSTRAINT riders_load_within_capacity; -- never
```

## Checklist

- [ ] New file, no applied file edited.
- [ ] Works while the previous version of the app is still running.
- [ ] No constraint weakened.
- [ ] `*.tables.ts` matches.

## Verify

```bash
npm run test:integration
```

Every integration file starts from an empty schema and runs all migrations.
