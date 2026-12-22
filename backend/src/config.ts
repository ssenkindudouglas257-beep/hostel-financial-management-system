
export function loadConfig(env: Record<string, string | undefined>) {
  const {
    DATABASE_URL,
    JWT_SECRET,
    WEB_ORIGIN,
    PORT,
    NODE_ENV,
  } = env;

  const production = NODE_ENV === 'production';

  if (!DATABASE_URL) {
    throw new Error('DATABASE_URL is required');
  }

  let databaseUrl: URL;

  try {
    databaseUrl = new URL(DATABASE_URL);
  } catch {
    throw new Error('DATABASE_URL must be a valid connection URL');
  }

  if (
    !['postgres:', 'postgresql:'].includes(databaseUrl.protocol) ||
    !databaseUrl.hostname
  ) {
    throw new Error('DATABASE_URL must use PostgreSQL');
  }

  if (!JWT_SECRET || Buffer.byteLength(JWT_SECRET, 'utf8') < 32) {
    throw new Error('JWT_SECRET must contain at least 32 bytes');
  }

  if (!WEB_ORIGIN) {
    throw new Error('WEB_ORIGIN is required');
  }

  let webOrigin: URL;

  try {
    webOrigin = new URL(WEB_ORIGIN);
  } catch {
    throw new Error('WEB_ORIGIN must be a valid URL');
  }

  if (
    !['http:', 'https:'].includes(webOrigin.protocol) ||
    webOrigin.origin !== WEB_ORIGIN ||
    webOrigin.username ||
    webOrigin.password
  ) {
    throw new Error('WEB_ORIGIN must contain only a valid origin');
  }

  if (production && webOrigin.protocol !== 'https:') {
    throw new Error('Production WEB_ORIGIN must use HTTPS');
  }

  const port = Number(PORT ?? 4000);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be a valid TCP port');
  }

  return {
    databaseUrl: DATABASE_URL,
    jwtSecret: JWT_SECRET,
    webOrigin: webOrigin.origin,
    port,
    production,
  };
}
