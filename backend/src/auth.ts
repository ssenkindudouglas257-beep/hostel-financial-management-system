
import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { config, pool } from './db.ts';
import { hasRole, type Role } from './roles.ts';

export type User = {
  id: string;
  full_name: string;
  role: Role;
  token_version: number;
};

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction
) {
  let claims: jwt.JwtPayload;

  try {
    const token = req.cookies?.session;

    if (typeof token !== 'string' || !token) {
      return res.status(401).json({
        error: 'Please sign in again',
      });
    }

    const verified = jwt.verify(token, config.jwtSecret, {
      algorithms: ['HS256'],
    });

    if (
      typeof verified !== 'object' ||
      typeof verified.sub !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(verified.sub) ||
      !Number.isSafeInteger(verified.ver) ||
      (verified.ver as number) < 0
    ) {
      return res.status(401).json({
        error: 'Please sign in again',
      });
    }

    claims = verified;
  } catch {
    return res.status(401).json({
      error: 'Please sign in again',
    });
  }

  const { rows } = await pool.query<User>(
    `SELECT id, full_name, role, token_version
     FROM users
     WHERE id = $1 AND is_active = true`,
    [claims.sub]
  );

  const user = rows[0];

  if (
    !user ||
    user.token_version !== claims.ver ||
    !['owner', 'accountant'].includes(user.role)
  ) {
    return res.status(401).json({
      error: 'Please sign in again',
    });
  }

  res.locals.user = user;

  return next();
}

export const requireRole =
  (...allowed: Role[]) =>
  (_req: Request, res: Response, next: NextFunction) =>
    hasRole(res.locals.user?.role, allowed)
      ? next()
      : res.status(403).json({
          error: 'Not permitted',
        });
