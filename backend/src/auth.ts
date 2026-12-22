import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config, pool } from './db.ts';
import { hasRole, type Role } from './roles.ts';

export type User = { id: string; full_name: string; role: Role; token_version: number };

export async function requireAuth(req: Request, res: Response, next: NextFunction) {
  let claims: jwt.JwtPayload;
  try {
    claims = jwt.verify(req.cookies.session, config.jwtSecret, { algorithms: ['HS256'] }) as jwt.JwtPayload;
  } catch {
    return res.status(401).json({ error: 'Please sign in again' });
  }
  // Read the user each time so deactivation and password changes apply immediately.
  const { rows } = await pool.query<User>(
    'SELECT id, full_name, role, token_version FROM users WHERE id = $1 AND is_active', [claims.sub]);
  if (!rows[0] || rows[0].token_version !== claims.ver) return res.status(401).json({ error: 'Please sign in again' });
  res.locals.user = rows[0];
  next();
}

export const requireRole = (...allowed: Role[]) => (_req: Request, res: Response, next: NextFunction) =>
  hasRole(res.locals.user?.role, allowed) ? next() : res.status(403).json({ error: 'Not permitted' });
