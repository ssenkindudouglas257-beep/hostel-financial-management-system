import { PGlite } from '@electric-sql/pglite';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();

type TestRow = Record<string, any>;

async function query(sql: string, params: any[] = []) {
  return db.query<TestRow>(sql, params);
}
let passed = 0;

async function test(name: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (error) {
    console.error(`FAIL: ${name}`);
    throw error;
  }
}

async function mustReject(name: string, fn: () => Promise<unknown>): Promise<void> {
  try {
    await fn();
  } catch {
    passed++;
    console.log(`PASS (rejected correctly): ${name}`);
    return;
  }
  throw new Error(`Expected operation to be rejected: ${name}`);
}

try {
  const migration001 = await readFile(
    new URL('../../migrations/001_auth_and_audit.sql', import.meta.url),
    'utf8'
  );

  const migration002 = await readFile(
    new URL('../../migrations/002_school_financial_foundation.sql', import.meta.url),
    'utf8'
  );

  await db.exec(migration001);
  await db.exec(
    migration002.replace(
      /^\s*CREATE EXTENSION IF NOT EXISTS pgcrypto;\s*$/im,
      ''
    )
  );

  const user = await query(`
    INSERT INTO users (full_name, email, password_hash, role)
    VALUES ('Test Owner', 'owner@test.local', 'test-hash', 'owner')
    RETURNING id
  `);
  const userId = user.rows[0].id;

  const year = await query(`
    INSERT INTO academic_years (name, start_date, end_date)
    VALUES ('2027', '2027-01-01', '2027-12-31')
    RETURNING id
  `);

  const term = await query(`
    INSERT INTO school_terms
      (academic_year_id, term_number, name, start_date, end_date)
    VALUES ($1, 1, 'Term 1', '2027-01-10', '2027-04-10')
    RETURNING id
  `, [year.rows[0].id]);

  const student = await query(`
    INSERT INTO students
      (admission_number, full_name, class_id, guardian_name, guardian_phone)
    SELECT 'ADM-001', 'Test Student', id, 'Test Guardian', '0700000000'
    FROM school_classes WHERE name = 'Senior 1'
    RETURNING id
  `);

  const schedule = await query(`
    INSERT INTO fee_schedules
      (term_id, class_id, amount_ugx, created_by)
    SELECT $1, id, 500000, $2
    FROM school_classes WHERE name = 'Senior 1'
    RETURNING id
  `, [term.rows[0].id, userId]);

  const assignment = await query(`
    INSERT INTO student_fee_assignments
      (student_id, term_id, fee_schedule_id, assigned_amount_ugx, assigned_by)
    VALUES ($1, $2, $3, 500000, $4)
    RETURNING id
  `, [
    student.rows[0].id,
    term.rows[0].id,
    schedule.rows[0].id,
    userId
  ]);

  const payment = await query(`
    INSERT INTO payments
      (payment_reference, student_id, amount_ugx, payment_method, recorded_by)
    VALUES ('PAY-TEST-001', $1, 200000, 'cash', $2)
    RETURNING id
  `, [student.rows[0].id, userId]);

  const paymentId = payment.rows[0].id;
  const assignmentId = assignment.rows[0].id;

  await test('New payments cannot be inserted as verified', async () => {
    await mustReject('Direct verified payment insertion', () =>
      query(`
        INSERT INTO payments (
          payment_reference, student_id, amount_ugx,
          payment_method, payment_status, recorded_by,
          verified_by, verified_at
        )
        VALUES ('PAY-INVALID-001', $1, 100000,
                'cash', 'verified', $2, $2, now())
      `, [student.rows[0].id, userId])
    );
  });

  await test('New payments cannot be inserted as failed', async () => {
    await mustReject('Direct failed payment insertion', () =>
      query(`
        INSERT INTO payments (
          payment_reference, student_id, amount_ugx,
          payment_method, payment_status, recorded_by, failed_by
        )
        VALUES ('PAY-INVALID-002', $1, 100000,
                'cash', 'failed', $2, $2)
      `, [student.rows[0].id, userId])
    );
  });

  await test('Pending payments cannot be allocated', async () => {
    await mustReject('Allocation before verification', () =>
      query(`
        INSERT INTO payment_allocations
          (payment_id, fee_assignment_id, amount_ugx, created_by)
        VALUES ($1, $2, 100000, $3)
      `, [paymentId, assignmentId, userId])
    );
  });

  await query(`
    UPDATE payments
    SET payment_status = 'verified',
        verified_by = $2,
        verified_at = now()
    WHERE id = $1
  `, [paymentId, userId]);

  const failedPayment = await query(`
    INSERT INTO payments (
      payment_reference, student_id, amount_ugx,
      payment_method, recorded_by
    )
    VALUES ('PAY-TEST-002', $1, 100000, 'mobile_money', $2)
    RETURNING id
  `, [student.rows[0].id, userId]);

  const failedPaymentId = failedPayment.rows[0].id;

  await test('Payment cannot fail without a responsible user', async () => {
    await mustReject('Failure without failed_by', () =>
      query(`
        UPDATE payments
        SET payment_status = 'failed'
        WHERE id = $1
      `, [failedPaymentId])
    );
  });

  await test('Failed payment cannot contain verification metadata', async () => {
    await mustReject('Failure with verification metadata', () =>
      query(`
        UPDATE payments
        SET payment_status = 'failed',
            failed_by = $2,
            verified_by = $2,
            verified_at = now()
        WHERE id = $1
      `, [failedPaymentId, userId])
    );
  });

  await test('Failed payment transition is audited', async () => {
    await query(`
      UPDATE payments
      SET payment_status = 'failed',
          failed_by = $2
      WHERE id = $1
    `, [failedPaymentId, userId]);

    const audit = await query(`
      SELECT user_id, old_value, new_value
      FROM audit_logs
      WHERE action = 'payment.failed'
        AND entity_id = $1
    `, [failedPaymentId]);

    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0].user_id, userId);
    assert.equal(audit.rows[0].old_value.payment_status, 'pending');
    assert.equal(audit.rows[0].new_value.payment_status, 'failed');
    assert.equal(audit.rows[0].new_value.failed_by, userId);
    assert.equal(audit.rows[0].new_value.verified_by, null);
    assert.equal(audit.rows[0].new_value.verified_at, null);
  });

  await test('Failed payment cannot be allocated', async () => {
    await mustReject('Allocation from failed payment', () =>
      query(`
        INSERT INTO payment_allocations (
          payment_id, fee_assignment_id, amount_ugx, created_by
        )
        VALUES ($1, $2, 50000, $3)
      `, [failedPaymentId, assignmentId, userId])
    );
  });

  await test('Receipt cannot be issued for a failed payment', async () => {
    await mustReject('Receipt for failed payment', () =>
      query(`
        INSERT INTO receipts (receipt_number, payment_id, issued_by)
        VALUES ('RCT-FAILED-001', $1, $2)
      `, [failedPaymentId, userId])
    );
  });

  await test('Verified payment can be allocated', async () => {
    await query(`
      INSERT INTO payment_allocations
        (payment_id, fee_assignment_id, amount_ugx, created_by)
      VALUES ($1, $2, 150000, $3)
    `, [paymentId, assignmentId, userId]);
  });

  await test('Payment cannot be over-allocated', async () => {
    await mustReject('Allocation exceeding payment amount', () =>
      query(`
        INSERT INTO payment_allocations
          (payment_id, fee_assignment_id, amount_ugx, created_by)
        VALUES ($1, $2, 60000, $3)
      `, [paymentId, assignmentId, userId])
    );
  });

  await test('Receipt can be issued for verified payment', async () => {
    await query(`
      INSERT INTO receipts (receipt_number, payment_id, issued_by)
      VALUES ('RCT-TEST-001', $1, $2)
    `, [paymentId, userId]);
  });

  await test('Issued receipt cannot be modified', async () => {
    await mustReject('Receipt update', () =>
      query(`
        UPDATE receipts SET receipt_number = 'RCT-CHANGED'
        WHERE payment_id = $1
      `, [paymentId])
    );
  });

  await test('Fee adjustment requires a valid reason and responsible user', async () => {
    await mustReject('Fee adjustment without a reason', () =>
      query(`
        UPDATE student_fee_assignments
        SET assigned_amount_ugx = 450000,
            assigned_by = $2
        WHERE id = $1
      `, [assignmentId, userId])
    );
  });

  await test('Fee cannot be reduced below verified allocations', async () => {
    await mustReject('Fee reduction below verified allocations', () =>
      query(`
        UPDATE student_fee_assignments
        SET assigned_amount_ugx = 149999,
            adjustment_reason = 'Approved fee reduction',
            assigned_by = $2
        WHERE id = $1
      `, [assignmentId, userId])
    );
  });

  await test('Valid fee adjustment succeeds and is audited', async () => {
    await query(`
      UPDATE student_fee_assignments
      SET assigned_amount_ugx = 450000,
          adjustment_reason = 'Approved fee reduction',
          assigned_by = $2
      WHERE id = $1
    `, [assignmentId, userId]);

    const result = await query(`
      SELECT assigned_amount_ugx
      FROM student_fee_assignments
      WHERE id = $1
    `, [assignmentId]);

    assert.equal(Number(result.rows[0].assigned_amount_ugx), 450000);

    const audit = await query(`
      SELECT id, old_value, new_value
      FROM audit_logs
      WHERE action = 'fee_assignment.adjusted'
        AND entity_id = $1
    `, [assignmentId]);

    assert.equal(audit.rows.length, 1);
    assert.equal(Number(audit.rows[0].old_value.assigned_amount_ugx), 500000);
    assert.equal(Number(audit.rows[0].new_value.assigned_amount_ugx), 450000);
  });

  await test('Fee assignment cannot be deleted', async () => {
    await mustReject('Fee assignment deletion', () =>
      query(
        'DELETE FROM student_fee_assignments WHERE id = $1',
        [assignmentId]
      )
    );
  });

  await test('Standard fee schedule changes are audited without changing existing assignments', async () => {
    await mustReject('Fee schedule update without responsible user', () =>
      query(`
        UPDATE fee_schedules
        SET amount_ugx = 550000
        WHERE id = $1
      `, [schedule.rows[0].id])
    );

    await query(`
      UPDATE fee_schedules
      SET amount_ugx = 550000,
          updated_by = $2
      WHERE id = $1
    `, [schedule.rows[0].id, userId]);

    const audit = await query(`
      SELECT id, old_value, new_value
      FROM audit_logs
      WHERE action = 'fee_schedule.updated'
        AND entity_id = $1
    `, [schedule.rows[0].id]);

    assert.equal(audit.rows.length, 1);
    assert.equal(Number(audit.rows[0].old_value.amount_ugx), 500000);
    assert.equal(Number(audit.rows[0].new_value.amount_ugx), 550000);

    const snapshot = await query(`
      SELECT assigned_amount_ugx
      FROM student_fee_assignments
      WHERE id = $1
    `, [assignmentId]);

    assert.equal(Number(snapshot.rows[0].assigned_amount_ugx), 450000);
  });

  await test('Fee schedule cannot be deleted', async () => {
    await mustReject('Fee schedule deletion', () =>
      query(
        'DELETE FROM fee_schedules WHERE id = $1',
        [schedule.rows[0].id]
      )
    );
  });

  const category = await query(`
    INSERT INTO expense_categories (name, description)
    VALUES ('Food supplies', 'Hostel food purchases')
    RETURNING id
  `);

  const expense = await query(`
    INSERT INTO expenses (
      expense_reference,
      category_id,
      description,
      amount_ugx,
      recorded_by
    )
    VALUES ('EXP-TEST-001', $1, 'Food supplies purchase', 120000, $2)
    RETURNING id
  `, [category.rows[0].id, userId]);

  const expenseId = expense.rows[0].id;

  await test('Expenses cannot be silently edited', async () => {
    await mustReject('Expense update', () =>
      query(`
        UPDATE expenses
        SET amount_ugx = 150000
        WHERE id = $1
      `, [expenseId])
    );
  });

  await test('Expenses cannot be deleted', async () => {
    await mustReject('Expense deletion', () =>
      query(
        'DELETE FROM expenses WHERE id = $1',
        [expenseId]
      )
    );
  });

  await test('Expense void preserves the original record and is audited', async () => {
    await query(`
      INSERT INTO expense_voids (expense_id, reason, voided_by)
      VALUES ($1, 'Incorrect expense entry', $2)
    `, [expenseId, userId]);

    const original = await query(`
      SELECT amount_ugx, description
      FROM expenses
      WHERE id = $1
    `, [expenseId]);

    assert.equal(original.rows.length, 1);
    assert.equal(Number(original.rows[0].amount_ugx), 120000);
    assert.equal(original.rows[0].description, 'Food supplies purchase');

    const audit = await query(`
      SELECT id, new_value
      FROM audit_logs
      WHERE action = 'expense.voided'
        AND entity_id = $1
    `, [expenseId]);

    assert.equal(audit.rows.length, 1);
    assert.equal(audit.rows[0].new_value.reason, 'Incorrect expense entry');

    const voidRecord = await query(`
      SELECT id
      FROM expense_voids
      WHERE expense_id = $1
    `, [expenseId]);

    assert.equal(voidRecord.rows.length, 1);
  });

  await test('An expense cannot be voided twice', async () => {
    await mustReject('Duplicate expense void', () =>
      query(`
        INSERT INTO expense_voids (expense_id, reason, voided_by)
        VALUES ($1, 'Second void attempt', $2)
      `, [expenseId, userId])
    );
  });
  await test('Student balance and term collections are correct before reversal', async () => {
    const balance = await query(`
      SELECT assigned_amount_ugx, verified_paid_ugx,
             outstanding_balance_ugx
      FROM v_student_term_balances
      WHERE fee_assignment_id = $1
    `, [assignmentId]);

    assert.equal(Number(balance.rows[0].assigned_amount_ugx), 450000);
    assert.equal(Number(balance.rows[0].verified_paid_ugx), 150000);
    assert.equal(Number(balance.rows[0].outstanding_balance_ugx), 300000);

    const collections = await query(`
      SELECT verified_payment_count, allocation_count, collections_ugx
      FROM v_term_collections
      WHERE term_id = $1
    `, [term.rows[0].id]);

    assert.equal(Number(collections.rows[0].verified_payment_count), 1);
    assert.equal(Number(collections.rows[0].allocation_count), 1);
    assert.equal(Number(collections.rows[0].collections_ugx), 150000);
  });

  await test('Payment reversal succeeds and is audited', async () => {
    await query(`
      INSERT INTO payment_reversals (payment_id, reason, reversed_by)
      VALUES ($1, 'Test reversal reason', $2)
    `, [paymentId, userId]);

    const status = await query(
      'SELECT payment_status FROM payments WHERE id = $1',
      [paymentId]
    );

    assert.equal(status.rows[0].payment_status, 'reversed');

    const audit = await query(`
      SELECT id FROM audit_logs
      WHERE action = 'payment.reversed'
        AND entity_id = $1
    `, [paymentId]);

    assert.equal(audit.rows.length, 1);
  });

  await test('Reversed payments no longer count as term collections', async () => {
    const collections = await query(`
      SELECT verified_payment_count, allocation_count, collections_ugx
      FROM v_term_collections
      WHERE term_id = $1
    `, [term.rows[0].id]);

    assert.equal(Number(collections.rows[0].verified_payment_count), 0);
    assert.equal(Number(collections.rows[0].allocation_count), 0);
    assert.equal(Number(collections.rows[0].collections_ugx), 0);
  });

  await test('Student balance reflects payment reversal', async () => {
    const balance = await query(`
      SELECT verified_paid_ugx, outstanding_balance_ugx
      FROM v_student_term_balances
      WHERE fee_assignment_id = $1
    `, [assignmentId]);

    assert.equal(Number(balance.rows[0].verified_paid_ugx), 0);
    assert.equal(Number(balance.rows[0].outstanding_balance_ugx), 450000);
  });

  await test('Payment history retains reversed payment and reason', async () => {
    const history = await query(`
      SELECT payment_status, amount_ugx, reversal_reason
      FROM v_payment_history
      WHERE payment_id = $1
    `, [paymentId]);

    assert.equal(history.rows.length, 1);
    assert.equal(history.rows[0].payment_status, 'reversed');
    assert.equal(Number(history.rows[0].amount_ugx), 200000);
    assert.equal(history.rows[0].reversal_reason, 'Test reversal reason');
  });

  await test('Voided expenses are excluded from expense reporting', async () => {
    const records = await query(`
      SELECT expense_id
      FROM v_expense_records
      WHERE expense_id = $1
    `, [expenseId]);

    assert.equal(records.rows.length, 0);
  });

  await test('Reversed payment cannot be reversed twice', async () => {
    await mustReject('Duplicate payment reversal', () =>
      query(`
        INSERT INTO payment_reversals (payment_id, reason, reversed_by)
        VALUES ($1, 'Second reversal attempt', $2)
      `, [paymentId, userId])
    );
  });

  console.log(`\nCompleted ${passed} financial integrity checks.`);
} catch (error) {
  console.error('\nFINANCIAL TESTS FAILED:', error);
  process.exitCode = 1;
} finally {
  await db.close();
}


