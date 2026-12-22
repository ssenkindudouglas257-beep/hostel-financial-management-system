import { readdir, readFile } from 'node:fs/promises';
import { pool } from '../db.ts';
const dir = new URL('../../migrations/', import.meta.url);
const db = await pool.connect();
try {
  await db.query('CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY)');
  await db.query('ALTER TABLE schema_migrations ENABLE ROW LEVEL SECURITY');
  for (const name of (await readdir(dir)).sort()) {
    if ((await db.query('SELECT 1 FROM schema_migrations WHERE name = $1', [name])).rowCount) continue;
    await db.query('BEGIN');
    await db.query(await readFile(new URL(name, dir), 'utf8'));
    await db.query('INSERT INTO schema_migrations VALUES ($1)', [name]);
    await db.query('COMMIT');
    console.log('Applied', name);
  }
} catch (e) { await db.query('ROLLBACK'); throw e; }
finally { db.release(); await pool.end(); }
