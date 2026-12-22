import pg from 'pg';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const connectionString = process.env.MIGRATION_DATABASE_URL;

if (!connectionString) {
  throw new Error('MIGRATION_DATABASE_URL is required for migrations.');
}

let parsedUrl: URL;

try {
  parsedUrl = new URL(connectionString);
} catch {
  throw new Error('MIGRATION_DATABASE_URL must be a valid connection URL.');
}

if (
  !['postgres:', 'postgresql:'].includes(parsedUrl.protocol) ||
  !parsedUrl.hostname
) {
  throw new Error('MIGRATION_DATABASE_URL must use PostgreSQL.');
}

const supabaseCa = readFileSync(
  fileURLToPath(
    new URL('../certs/supabase-prod-ca-2021.crt', import.meta.url),
  ),
  'utf8',
);

export const migrationPool = new pg.Pool({
  connectionString,
  ssl: {
    ca: supabaseCa,
    rejectUnauthorized: true,
  },
  max: 1,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 10_000,
  keepAlive: true,
});

migrationPool.on('error', (error) => {
  console.error('Unexpected migration database pool error:', error.message);
});
