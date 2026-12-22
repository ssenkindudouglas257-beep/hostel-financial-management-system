import argon2 from 'argon2';
import type { PoolClient } from 'pg';
import { pool } from '../db.ts';

const ownerName = process.env.OWNER_NAME?.trim();
const ownerEmail = process.env.OWNER_EMAIL?.trim().toLowerCase();
const ownerPassword = process.env.OWNER_PASSWORD;

const BOOTSTRAP_LOCK_1 = 734202;
const BOOTSTRAP_LOCK_2 = 1;

function validateOwnerDetails(): void {
  if (!ownerName || ownerName.length < 2 || ownerName.length > 120) {
    throw new Error('OWNER_NAME must contain between 2 and 120 characters.');
  }

  if (
    !ownerEmail ||
    ownerEmail.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(ownerEmail)
  ) {
    throw new Error('Provide a valid OWNER_EMAIL address.');
  }

  if (!ownerPassword || ownerPassword.length < 12) {
    throw new Error('OWNER_PASSWORD must contain at least 12 characters.');
  }
}

async function createFirstOwner(): Promise<void> {
  let client: PoolClient | undefined;
  let transactionStarted = false;

  try {
    validateOwnerDetails();

    const passwordHash = await argon2.hash(ownerPassword!, {
      type: argon2.argon2id,
    });

    client = await pool.connect();

    await client.query('BEGIN');
    transactionStarted = true;

    await client.query(
      'SELECT pg_advisory_xact_lock($1, $2)',
      [BOOTSTRAP_LOCK_1, BOOTSTRAP_LOCK_2],
    );

    const existingOwner = await client.query(
      `SELECT id FROM users WHERE role = 'owner' LIMIT 1`,
    );

    if (existingOwner.rowCount && existingOwner.rowCount > 0) {
      throw new Error(
        'An owner account already exists. First-owner bootstrap is disabled.',
      );
    }

    const result = await client.query<{ id: string }>(
      `INSERT INTO users (full_name, email, password_hash, role)
       VALUES ($1, $2, $3, 'owner')
       RETURNING id`,
      [ownerName, ownerEmail, passwordHash],
    );

    const ownerId = result.rows[0]?.id;

    if (!ownerId) {
      throw new Error('Owner account creation returned no account ID.');
    }

    await client.query(
      `INSERT INTO audit_logs
        (user_id, action, entity, entity_id, new_value)
       VALUES ($1, $2, $3, $4, $5)`,
      [
        ownerId,
        'owner_created',
        'users',
        ownerId,
        { email: ownerEmail, role: 'owner' },
      ],
    );

    await client.query('COMMIT');
    transactionStarted = false;

    console.log('Initial owner account created successfully.');
  } catch (error: unknown) {
    if (transactionStarted && client) {
      try {
        await client.query('ROLLBACK');
      } catch (rollbackError) {
        console.error('CRITICAL: Owner creation rollback failed:', rollbackError);
      }
    }

    if (
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      error.code === '23505'
    ) {
      throw new Error(
        'An account with this email already exists. No duplicate account was created.',
      );
    }

    throw error;
  } finally {
    client?.release();
    await pool.end();
  }
}

await createFirstOwner();
