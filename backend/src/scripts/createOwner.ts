import argon2 from 'argon2';
import { pool } from '../db.ts';
const { OWNER_NAME, OWNER_EMAIL, OWNER_PASSWORD } = process.env;
if (!OWNER_NAME || !OWNER_EMAIL || !OWNER_PASSWORD || OWNER_PASSWORD.length < 12)
  throw new Error('Set OWNER_NAME, OWNER_EMAIL and OWNER_PASSWORD (12+ characters)');
await pool.query("INSERT INTO users (full_name,email,password_hash,role) VALUES ($1,$2,$3,'owner')",
  [OWNER_NAME, OWNER_EMAIL, await argon2.hash(OWNER_PASSWORD)]);
console.log('Owner created');
await pool.end();
