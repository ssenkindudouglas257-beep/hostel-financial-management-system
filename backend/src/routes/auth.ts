import { Router } from 'express';
import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { config, pool } from '../db.ts';
import { requireAuth, type User } from '../auth.ts';

export const auth = Router();
const limiter = rateLimit({ windowMs: 15 * 60_000, limit: 10, skipSuccessfulRequests: true });
const cookie = { httpOnly: true, secure: config.production, sameSite: 'strict' as const };
const audit = (userId: string, action: string) =>
  pool.query("INSERT INTO audit_logs (user_id, action, entity, entity_id) VALUES ($1,$2,'user',$1::text)", [userId, action]);
function startSession(res: import('express').Response, id: string, ver: number) {
  const token = jwt.sign({ ver }, config.jwtSecret, { subject: id, expiresIn: '8h' });
  res.cookie('session', token, { ...cookie, maxAge: 8 * 3600_000 });
}

auth.post('/login', limiter, async (req, res) => {
  const body = z.object({ email: z.string().email(), password: z.string().min(1).max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'Enter a valid email and password' });
  const { rows } = await pool.query('SELECT * FROM users WHERE lower(email) = lower($1) AND is_active', [body.data.email]);
  const user = rows[0];
  if (!user || !(await argon2.verify(user.password_hash, body.data.password)))
    return res.status(401).json({ error: 'Incorrect email or password' });
  startSession(res, user.id, user.token_version);
  await audit(user.id, 'login');
  res.json({ id: user.id, name: user.full_name, role: user.role });
});

auth.get('/me', requireAuth, (_req, res) => {
  const u = res.locals.user as User;
  res.json({ id: u.id, name: u.full_name, role: u.role });
});

// Signs the user out on every device.
auth.post('/logout', requireAuth, async (_req, res) => {
  const { id } = res.locals.user as User;
  await pool.query('UPDATE users SET token_version = token_version + 1, updated_at = now() WHERE id = $1', [id]);
  await audit(id, 'logout');
  res.clearCookie('session', cookie).status(204).end();
});

auth.post('/password', requireAuth, limiter, async (req, res) => {
  const body = z.object({ current: z.string().max(200), next: z.string().min(12).max(200) }).safeParse(req.body);
  if (!body.success) return res.status(400).json({ error: 'New password needs 12 or more characters' });
  const { id } = res.locals.user as User;
  const { rows } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [id]);
  if (!(await argon2.verify(rows[0].password_hash, body.data.current)))
    return res.status(400).json({ error: 'Current password is incorrect' });
  const updated = await pool.query(
    'UPDATE users SET password_hash = $2, token_version = token_version + 1, updated_at = now() WHERE id = $1 RETURNING token_version',
    [id, await argon2.hash(body.data.next)]);
  startSession(res, id, updated.rows[0].token_version);
  await audit(id, 'password_change');
  res.status(204).end();
});
