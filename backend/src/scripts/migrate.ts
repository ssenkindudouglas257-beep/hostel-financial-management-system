import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import pg, { type PoolClient } from 'pg';
import { migrationPool } from '../migrationDb.ts';

const dir = new URL('../../migrations/', import.meta.url);

const LOCK_KEY_1 = 734201;
const LOCK_KEY_2 = 1;

async function runMigrations(): Promise<void> {
  let db: PoolClient | undefined;
  let lockAcquired = false;
  let connectionError: Error | undefined;

  try {
    const client = await migrationPool.connect();
    db = client;

    await client.query(
      'SELECT pg_advisory_lock($1, $2)',
      [LOCK_KEY_1, LOCK_KEY_2],
    );

    lockAcquired = true;
    console.log('Migration lock acquired.');

    await client.query(`
      CREATE TABLE IF NOT EXISTS public.schema_migrations (
        name text PRIMARY KEY,
        checksum text NOT NULL,
        applied_at timestamptz NOT NULL DEFAULT now()
      )
    `);

    await client.query(
      'ALTER TABLE public.schema_migrations ENABLE ROW LEVEL SECURITY',
    );

    const columns = await client.query<{ column_name: string }>(
      `SELECT column_name
       FROM information_schema.columns
       WHERE table_schema = 'public'
         AND table_name = 'schema_migrations'`,
    );

    const columnNames = new Set(
      columns.rows.map((row) => row.column_name),
    );

    for (const required of ['name', 'checksum', 'applied_at']) {
      if (!columnNames.has(required)) {
        throw new Error(
          `Migration tracking table is missing the ${required} column.`,
        );
      }
    }

    const migrationFiles = (await readdir(dir))
      .filter((file) => file.endsWith('.sql'))
      .sort();

    if (migrationFiles.length === 0) {
      throw new Error('No SQL migration files were found.');
    }

    for (const name of migrationFiles) {
      const migration = await readFile(new URL(name, dir), 'utf8');

      const checksum = createHash('sha256')
        .update(migration, 'utf8')
        .digest('hex');

      const existing = await client.query<{ checksum: string }>(
        `SELECT checksum
         FROM public.schema_migrations
         WHERE name = $1`,
        [name],
      );

      if (existing.rows[0]) {
        if (existing.rows[0].checksum !== checksum) {
          throw new Error(
            `Checksum mismatch for ${name}. ` +
            'An applied migration was modified. ' +
            'Create a new migration instead.',
          );
        }

        console.log('Already applied and verified:', name);
        continue;
      }

      let inTransaction = false;

      try {
        await client.query('BEGIN');
        inTransaction = true;

        await client.query(migration);

        await client.query(
          `INSERT INTO public.schema_migrations (name, checksum)
           VALUES ($1, $2)`,
          [name, checksum],
        );

        await client.query('COMMIT');
        inTransaction = false;

        console.log('Applied successfully:', name);
      } catch (error) {
        if (inTransaction) {
          try {
            await client.query('ROLLBACK');
            console.error('Migration rolled back:', name);
          } catch (rollbackError) {
            console.error('CRITICAL: Rollback failed:', rollbackError);
          }
        }

        throw error;
      }
    }

    console.log('All database migrations completed successfully.');
  } finally {
    try {
      if (db && lockAcquired) {
        try {
          const result = await db.query<{ unlocked: boolean }>(
            'SELECT pg_advisory_unlock($1, $2) AS unlocked',
            [LOCK_KEY_1, LOCK_KEY_2],
          );

          if (result.rows[0]?.unlocked !== true) {
            throw new Error('PostgreSQL did not confirm migration lock release.');
          }

          console.log('Migration lock released.');
        } catch (error) {
          connectionError = error instanceof Error
            ? error
            : new Error('Migration lock release failed.');

          console.error('Could not release migration lock:', connectionError);
        }
      }
    } finally {
      if (db) {
        db.release(connectionError);
      }

      await migrationPool.end();
    }
  }
}

await runMigrations();
