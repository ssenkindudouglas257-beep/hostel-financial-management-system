export function loadConfig(env: Record<string, string | undefined>) {
  const { DATABASE_URL, JWT_SECRET, WEB_ORIGIN, PORT, NODE_ENV } = env;
  if (!DATABASE_URL) throw new Error('DATABASE_URL is required');
  if (!JWT_SECRET || JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters');
  if (!WEB_ORIGIN) throw new Error('WEB_ORIGIN is required');
  return { databaseUrl: DATABASE_URL, jwtSecret: JWT_SECRET, webOrigin: WEB_ORIGIN, port: Number(PORT ?? 4000), production: NODE_ENV === 'production' };
}
