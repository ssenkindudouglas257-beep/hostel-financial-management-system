import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.ts';

export const config = loadConfig(process.env);

const supabaseCa = readFileSync(
  fileURLToPath(
    new URL('../certs/supabase-prod-ca-2021.crt', import.meta.url),
  ),
  'utf8',
);

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ssl: {
    ca: supabaseCa,
    rejectUnauthorized: true,
  },
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
});

pool.on('error', (error) => {
  console.error('Unexpected database pool error:', error.message);
});
