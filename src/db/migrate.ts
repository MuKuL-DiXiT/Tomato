import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import type pg from 'pg';
import type { Logger } from '../platform/logger.js';

const DIR = new URL('./migrations/', import.meta.url);
const LOCK_KEY = 727_001;

/**
 * Forward-only SQL migrations, one transaction each, applied in file name order.
 * An advisory lock lets several processes start at once. Editing an applied file is an error.
 */
export async function migrate(pool: pg.Pool, logger: Logger): Promise<void> {
  const files = (await readdir(DIR)).filter((f) => f.endsWith('.sql')).sort();
  const client = await pool.connect();
  try {
    await client.query('SET lock_timeout = 0');
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query<{ name: string; checksum: string }>(
      'SELECT name, checksum FROM schema_migrations',
    );
    const applied = new Map(rows.map((r) => [r.name, r.checksum]));
    for (const file of files) {
      const sql = await readFile(new URL(file, DIR), 'utf8');
      const checksum = createHash('sha256').update(sql).digest('hex');
      const known = applied.get(file);
      if (known === checksum) continue;
      if (known) throw new Error(`Migration ${file} was edited after it was applied`);
      await client.query('BEGIN');
      try {
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name, checksum) VALUES ($1, $2)', [
          file,
          checksum,
        ]);
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      }
      logger.info({ file }, 'migration applied');
    }
  } finally {
    // Dropping the connection releases the advisory lock and the changed lock_timeout.
    client.release(true);
  }
}
