
import { Router, type Response } from 'express';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config, pool } from '../db.ts';
import { requireAuth, type User } from '../auth.ts';

export const auth = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
});

const passwordLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: 5,
  standardHeaders: true,
  legacyHeaders: false,
});

const cookie = {
  httpOnly: true,
  secure: config.production,
  sameSite: 'strict' as const,
  path: '/',
};

function startSession(
  res: Response,
  id: string,
  version: number
): void {
  const token = jwt.sign(
    { ver: version },
    config.jwtSecret,
    {
      subject: id,
      expiresIn: '8h',
      algorithm: 'HS256',
    }
  );

  res.cookie('session', token, {
    ...cookie,
    maxAge: 8 * 60 * 60 * 1000,
  });
}

async function recordAudit(
  db: import('pg').PoolClient,
  userId: string,
  action: string
): Promise<void> {
  await db.query(
    `INSERT INTO audit_logs
      (user_id, action, entity, entity_id)
     VALUES ($1, $2, 'user', $1::text)`,
    [userId, action]
  );
}

auth.post('/login', loginLimiter, async (req, res) => {
  const body = z.object({
    email: z.string().email().max(254),
    password: z.string().min(1).max(200),
  }).safeParse(req.body);

  if (!body.success) {
    return res.status(400).json({
      error: 'Enter a valid email and password',
    });
  }

  const { rows } = await pool.query<{
    id: string;
    full_name: string;
    email: string;
    password_hash: string;
    role: 'owner' | 'accountant';
    token_version: number;
  }>(
    `SELECT id, full_name, email, password_hash, role, token_version
     FROM users
     WHERE lower(email) = lower($1)
       AND is_active = true`,
    [body.data.email]
  );

  const user = rows[0];

  if (
    !user ||
    !(await argon2.verify(user.password_hash, body.data.password))
  ) {
    return res.status(401).json({
      error: 'Incorrect email or password',
    });
  }

  // Audit the login before issuing the session cookie.
  const db = await pool.connect();

  try {
    await db.query('BEGIN');

    await recordAudit(db, user.id, 'login');

    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch((rollbackError) => {
      console.error('Login audit rollback failed:', rollbackError);
    });

    throw error;
  } finally {
    db.release();
  }

  startSession(res, user.id, user.token_version);

  return res.json({
    id: user.id,
    name: user.full_name,
    role: user.role,
  });
});

auth.get('/me', requireAuth, (_req, res) => {
  const user = res.locals.user as User;

  return res.json({
    id: user.id,
    name: user.full_name,
    role: user.role,
  });
});

// Signs the user out on every device.
auth.post('/logout', requireAuth, async (_req, res) => {
  const user = res.locals.user as User;
  const db = await pool.connect();

  try {
    await db.query('BEGIN');

    await db.query(
      `UPDATE users
       SET token_version = token_version + 1,
           updated_at = now()
       WHERE id = $1`,
      [user.id]
    );

    await recordAudit(db, user.id, 'logout');

    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK').catch((rollbackError) => {
      console.error('Logout rollback failed:', rollbackError);
    });

    throw error;
  } finally {
    db.release();
  }

  return res.clearCookie('session', cookie).status(204).end();
});

auth.post(
  '/password',
  requireAuth,
  passwordLimiter,
  async (req, res) => {
    const body = z.object({
      current: z.string().min(1).max(200),
      next: z.string().min(12).max(200),
    }).safeParse(req.body);

    if (!body.success) {
      return res.status(400).json({
        error: 'New password needs 12 or more characters',
      });
    }

    const user = res.locals.user as User;

    const { rows } = await pool.query<{ password_hash: string }>(
      `SELECT password_hash
       FROM users
       WHERE id = $1 AND is_active = true`,
      [user.id]
    );

    if (
      !rows[0] ||
      !(await argon2.verify(
        rows[0].password_hash,
        body.data.current
      ))
    ) {
      return res.status(400).json({
        error: 'Current password is incorrect',
      });
    }

    const newHash = await argon2.hash(body.data.next, {
      type: argon2.argon2id,
    });

    const db = await pool.connect();
    let newVersion: number;

    try {
      await db.query('BEGIN');

      // Compare the old hash to prevent concurrent password changes
      // from overwriting one another.
      const updated = await db.query<{ token_version: number }>(
        `UPDATE users
         SET password_hash = $2,
             token_version = token_version + 1,
             updated_at = now()
         WHERE id = $1
           AND password_hash = $3
           AND is_active = true
         RETURNING token_version`,
        [user.id, newHash, rows[0].password_hash]
      );

      if (!updated.rows[0]) {
        throw new Error(
          'Password changed or account deactivated during the request.'
        );
      }

      newVersion = updated.rows[0].token_version;

      await recordAudit(db, user.id, 'password_change');

      await db.query('COMMIT');
    } catch (error) {
      await db.query('ROLLBACK').catch((rollbackError) => {
        console.error('Password change rollback failed:', rollbackError);
      });

      throw error;
    } finally {
      db.release();
    }

    // Issue the replacement session only after the transaction commits.
    startSession(res, user.id, newVersion);

    return res.status(204).end();
  }
);
