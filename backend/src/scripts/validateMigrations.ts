import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';

interface CountRow {
  total: number;
}

interface ClassRow {
  name: string;
}

interface ViewRow {
  table_name: string;
}

const db = new PGlite();

const expectedViews = [
  'v_student_term_balances',
  'v_term_collections',
  'v_payment_history',
  'v_expense_records',
];

try {
  console.log('\n--- HOSTEL DATABASE MIGRATION VALIDATION ---');

  const migration001 = await readFile(
    new URL('../../migrations/001_auth_and_audit.sql', import.meta.url),
    'utf8'
  );

  const migration002 = await readFile(
    new URL('../../migrations/002_school_financial_foundation.sql', import.meta.url),
    'utf8'
  );

  console.log('\nExecuting migration 001...');
  await db.exec(migration001);
  console.log('PASS: Migration 001 executed.');

  console.log('\nExecuting migration 002...');

  const validationSQL = migration002.replace(
    /^\s*CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*$/im,
    ''
  );

  await db.exec(validationSQL);
  console.log('PASS: Migration 002 executed.');

  const tables = await db.query<CountRow>(`
    SELECT count(*)::int AS total
    FROM information_schema.tables
    WHERE table_schema = 'public'
      AND table_type = 'BASE TABLE'
  `);

  const functions = await db.query<CountRow>(`
    SELECT count(*)::int AS total
    FROM information_schema.routines
    WHERE routine_schema = 'public'
      AND routine_type = 'FUNCTION'
  `);

  const triggers = await db.query<CountRow>(`
    SELECT count(*)::int AS total
    FROM information_schema.triggers
    WHERE trigger_schema = 'public'
  `);

  const rls = await db.query<CountRow>(`
    SELECT count(*)::int AS total
    FROM pg_class
    WHERE relnamespace = 'public'::regnamespace
      AND relkind = 'r'
      AND relrowsecurity = true
  `);

  const classes = await db.query<ClassRow>(`
    SELECT name
    FROM school_classes
    ORDER BY sort_order
  `);

  const views = await db.query<ViewRow>(`
    SELECT table_name
    FROM information_schema.views
    WHERE table_schema = 'public'
      AND table_name = ANY($1::text[])
    ORDER BY table_name
  `, [expectedViews]);

  console.log('\n--- VALIDATION RESULTS ---');
  console.log('Tables:', tables.rows[0].total);
  console.log('Functions:', functions.rows[0].total);
  console.log('Triggers:', triggers.rows[0].total);
  console.log('RLS-enabled tables:', rls.rows[0].total);
  console.log('Seeded school classes:', classes.rows.length);
  console.log(classes.rows.map((row) => row.name).join(', '));

  console.log('\nReporting views:', views.rows.length);
  for (const view of views.rows) {
    console.log('PASS:', view.table_name);
  }

  if (classes.rows.length !== 6) {
    throw new Error('Expected exactly six seeded school classes.');
  }

  if (tables.rows[0].total < 15) {
    throw new Error('Expected at least 15 public tables including authentication tables.');
  }

  if (rls.rows[0].total !== 15) {
    throw new Error('Expected RLS to be enabled on all 15 tables.');
  }

  const actualViews = new Set(views.rows.map((row) => row.table_name));
  const missingViews = expectedViews.filter((name) => !actualViews.has(name));

  if (missingViews.length > 0) {
    throw new Error(
      `Missing financial reporting views: ${missingViews.join(', ')}`
    );
  }

  console.log('\nPASS: All migration and reporting view validations completed.');
} catch (error) {
  console.error('\nVALIDATION FAILED:');
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.close();
}