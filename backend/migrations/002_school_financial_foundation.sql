-- 002: High-school hostel financial management foundation
-- Currency: UGX. Monetary values are stored as exact whole units.
-- No room or bed allocation functionality.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- School classes
CREATE TABLE school_classes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  sort_order integer NOT NULL UNIQUE,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO school_classes (name, sort_order)
VALUES
  ('Senior 1', 1),
  ('Senior 2', 2),
  ('Senior 3', 3),
  ('Senior 4', 4),
  ('Senior 5', 5),
  ('Senior 6', 6);

-- Academic years
CREATE TABLE academic_years (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (end_date > start_date)
);

-- Three terms per academic year
CREATE TABLE school_terms (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id uuid NOT NULL REFERENCES academic_years(id),
  term_number smallint NOT NULL CHECK (term_number BETWEEN 1 AND 3),
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  status text NOT NULL DEFAULT 'planned'
    CHECK (status IN ('planned', 'active', 'completed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (academic_year_id, term_number),
  CHECK (end_date > start_date)
);

-- Student records
CREATE TABLE students (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  admission_number text NOT NULL CHECK (admission_number = btrim(admission_number) AND admission_number <> ''),
  full_name text NOT NULL,
  gender text CHECK (gender IN ('male', 'female', 'other')),
  class_id uuid NOT NULL REFERENCES school_classes(id),
  stream text,
  guardian_name text NOT NULL,
  guardian_phone text NOT NULL,
  guardian_email text,
  admission_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'inactive', 'left')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (admission_number)
);

CREATE UNIQUE INDEX students_admission_number_unique ON students (lower(admission_number));
CREATE INDEX students_name_idx ON students (full_name);
CREATE INDEX students_class_status_idx ON students (class_id, status);

-- Standard hostel fee for a class in a particular term
CREATE TABLE fee_schedules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  term_id uuid NOT NULL REFERENCES school_terms(id),
  class_id uuid NOT NULL REFERENCES school_classes(id),
  amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
  description text,
  created_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (term_id, class_id)
);

-- Fee assigned to an individual student.
-- Assigned amount is a snapshot; later schedule changes do not alter it.
CREATE TABLE student_fee_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  student_id uuid NOT NULL REFERENCES students(id),
  term_id uuid NOT NULL REFERENCES school_terms(id),
  fee_schedule_id uuid REFERENCES fee_schedules(id),
  assigned_amount_ugx bigint NOT NULL CHECK (assigned_amount_ugx >= 0),
  adjustment_reason text,
  assigned_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (student_id, term_id)
);

CREATE INDEX fee_assignments_student_idx
  ON student_fee_assignments (student_id, term_id);

-- Payment records. Only verified payments count as collections.
CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_reference text NOT NULL UNIQUE,
  student_id uuid NOT NULL REFERENCES students(id),
  amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
  payment_method text NOT NULL
    CHECK (payment_method IN ('cash', 'mobile_money', 'bank_transfer')),
  payment_status text NOT NULL DEFAULT 'pending'
    CHECK (payment_status IN ('pending', 'verified', 'failed', 'reversed')),
  provider_reference text UNIQUE,
  payer_name text,
  payer_phone text,
  received_at timestamptz,
  recorded_by uuid REFERENCES users(id),
  verified_by uuid REFERENCES users(id),
  verified_at timestamptz,
  failed_by uuid REFERENCES users(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (
    (payment_status = 'verified'
      AND verified_by IS NOT NULL
      AND verified_at IS NOT NULL)
    OR payment_status <> 'verified'
  )
);

CREATE INDEX payments_student_date_idx
  ON payments (student_id, created_at DESC);

CREATE INDEX payments_status_date_idx
  ON payments (payment_status, created_at DESC);

-- A payment may be allocated across one or more terms.
CREATE TABLE payment_allocations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL REFERENCES payments(id),
  fee_assignment_id uuid NOT NULL REFERENCES student_fee_assignments(id),
  amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by uuid REFERENCES users(id),
  UNIQUE (payment_id, fee_assignment_id)
);

CREATE INDEX payment_allocations_fee_idx
  ON payment_allocations (fee_assignment_id);

-- Receipt issued for a verified payment
CREATE TABLE receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  receipt_number text NOT NULL UNIQUE,
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id),
  issued_at timestamptz NOT NULL DEFAULT now(),
  issued_by uuid REFERENCES users(id)
);


CREATE OR REPLACE FUNCTION validate_receipt_payment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  current_status text;
BEGIN
  SELECT payment_status
  INTO current_status
  FROM payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND OR current_status <> 'verified' THEN
    RAISE EXCEPTION 'Receipts can only be issued for verified payments';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER receipt_payment_validation
BEFORE INSERT OR UPDATE ON receipts
FOR EACH ROW EXECUTE FUNCTION validate_receipt_payment();
-- Expense categories
CREATE TABLE expense_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Hostel expenses
CREATE TABLE expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_reference text NOT NULL UNIQUE,
  category_id uuid NOT NULL REFERENCES expense_categories(id),
  description text NOT NULL,
  amount_ugx bigint NOT NULL CHECK (amount_ugx > 0),
  expense_date date NOT NULL DEFAULT CURRENT_DATE,
  payee text,
  payment_method text
    CHECK (payment_method IN ('cash', 'mobile_money', 'bank_transfer')),
  recorded_by uuid REFERENCES users(id),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX expenses_date_idx ON expenses (expense_date DESC);
CREATE INDEX expenses_category_idx ON expenses (category_id);

-- Prevent allocations to unverified payments and prevent over-allocation.
CREATE OR REPLACE FUNCTION validate_payment_allocation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  payment_amount bigint;
  payment_state text;
  assigned_amount bigint;
  payment_allocated bigint;
  fee_allocated bigint;
  assignment_student uuid;
  payment_student uuid;
BEGIN
  SELECT amount_ugx, payment_status, student_id
  INTO payment_amount, payment_state, payment_student
  FROM payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND OR payment_state <> 'verified' THEN
    RAISE EXCEPTION 'Only verified payments can be allocated';
  END IF;

  SELECT assigned_amount_ugx, student_id
  INTO assigned_amount, assignment_student
  FROM student_fee_assignments
  WHERE id = NEW.fee_assignment_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Fee assignment not found';
  END IF;

  IF payment_student <> assignment_student THEN
    RAISE EXCEPTION 'Payment and fee assignment must belong to the same student';
  END IF;

  SELECT COALESCE(SUM(amount_ugx), 0)
  INTO payment_allocated
  FROM payment_allocations
  WHERE payment_id = NEW.payment_id
    AND (TG_OP = 'INSERT' OR id <> NEW.id);

  IF payment_allocated + NEW.amount_ugx > payment_amount THEN
    RAISE EXCEPTION 'Payment allocations exceed payment amount';
  END IF;

  SELECT COALESCE(SUM(pa.amount_ugx), 0)
  INTO fee_allocated
  FROM payment_allocations pa
  JOIN payments p ON p.id = pa.payment_id
  WHERE pa.fee_assignment_id = NEW.fee_assignment_id
    AND p.payment_status = 'verified'
    AND (TG_OP = 'INSERT' OR pa.id <> NEW.id);

  IF fee_allocated + NEW.amount_ugx > assigned_amount THEN
    RAISE EXCEPTION 'Allocations exceed the outstanding term fee';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_allocation_validation
BEFORE INSERT OR UPDATE ON payment_allocations
FOR EACH ROW EXECUTE FUNCTION validate_payment_allocation();

-- Prevent silent deletion of financial transactions.
CREATE OR REPLACE FUNCTION prevent_financial_delete()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial records cannot be deleted; use an audited correction or reversal';
END;
$$;

CREATE TRIGGER payments_no_delete
BEFORE DELETE ON payments
FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();

CREATE TRIGGER allocations_no_delete
BEFORE DELETE ON payment_allocations
FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();

CREATE TRIGGER receipts_no_delete
BEFORE DELETE ON receipts
FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();

CREATE TRIGGER expenses_no_delete
BEFORE DELETE ON expenses
FOR EACH ROW EXECUTE FUNCTION prevent_financial_delete();

-- Public Supabase API roles must not access these tables directly.
ALTER TABLE school_classes ENABLE ROW LEVEL SECURITY;
ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE school_terms ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;
ALTER TABLE fee_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE student_fee_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;


-- =========================================================
-- FINANCIAL REVERSALS AND IMMUTABILITY
-- =========================================================

-- A payment can have only one full reversal.
-- The original payment and allocations remain in the database.
CREATE TABLE payment_reversals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id uuid NOT NULL UNIQUE REFERENCES payments(id),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 5),
  reversed_by uuid NOT NULL REFERENCES users(id),
  reversed_at timestamptz NOT NULL DEFAULT now()
);

-- A reversal is allowed only while the payment is verified.
CREATE OR REPLACE FUNCTION validate_payment_reversal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  current_status text;
BEGIN
  SELECT payment_status
  INTO current_status
  FROM payments
  WHERE id = NEW.payment_id
  FOR UPDATE;

  IF NOT FOUND OR current_status <> 'verified' THEN
    RAISE EXCEPTION 'Only verified payments can be reversed';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_reversal_validation
BEFORE INSERT ON payment_reversals
FOR EACH ROW EXECUTE FUNCTION validate_payment_reversal();

-- Inserting a reversal automatically changes the payment status.
-- Both operations occur in the same database transaction.
CREATE OR REPLACE FUNCTION apply_payment_reversal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  UPDATE payments
  SET payment_status = 'reversed'
  WHERE id = NEW.payment_id;

  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_reversal_application
AFTER INSERT ON payment_reversals
FOR EACH ROW EXECUTE FUNCTION apply_payment_reversal();

-- Allocation records are immutable.
-- Corrections must use a documented payment reversal and replacement.
CREATE OR REPLACE FUNCTION prevent_allocation_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Payment allocations are immutable; use an audited payment reversal';
END;
$$;

CREATE TRIGGER allocations_no_update
BEFORE UPDATE ON payment_allocations
FOR EACH ROW EXECUTE FUNCTION prevent_allocation_update();

-- Expenses are never silently edited or deleted.
CREATE OR REPLACE FUNCTION prevent_expense_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Expenses are immutable; use an expense void and replacement';
END;
$$;

CREATE TRIGGER expenses_no_update
BEFORE UPDATE ON expenses
FOR EACH ROW EXECUTE FUNCTION prevent_expense_update();

-- An expense void preserves the original record and explains why
-- it should no longer count in financial reports.
CREATE TABLE expense_voids (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  expense_id uuid NOT NULL UNIQUE REFERENCES expenses(id),
  reason text NOT NULL CHECK (length(btrim(reason)) >= 5),
  voided_by uuid NOT NULL REFERENCES users(id),
  voided_at timestamptz NOT NULL DEFAULT now()
);

-- Only existing, non-voided expenses can be voided.
CREATE OR REPLACE FUNCTION validate_expense_void()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  PERFORM 1
  FROM expenses
  WHERE id = NEW.expense_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Expense not found';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER expense_void_validation
BEFORE INSERT ON expense_voids
FOR EACH ROW EXECUTE FUNCTION validate_expense_void();

-- =========================================================
-- FINAL FINANCIAL INTEGRITY AND AUDIT PROTECTIONS
-- =========================================================

-- Protect original payment information and verification metadata.
CREATE OR REPLACE FUNCTION protect_allocated_payment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.amount_ugx IS DISTINCT FROM OLD.amount_ugx
     OR NEW.payment_method IS DISTINCT FROM OLD.payment_method
     OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
     OR NEW.provider_reference IS DISTINCT FROM OLD.provider_reference
     OR NEW.payer_name IS DISTINCT FROM OLD.payer_name
     OR NEW.payer_phone IS DISTINCT FROM OLD.payer_phone
     OR NEW.received_at IS DISTINCT FROM OLD.received_at
     OR NEW.recorded_by IS DISTINCT FROM OLD.recorded_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at
     OR NEW.notes IS DISTINCT FROM OLD.notes THEN
    RAISE EXCEPTION 'Original payment details are immutable';
  END IF;

  IF OLD.payment_status = 'pending'
     AND NEW.payment_status = 'verified' THEN
    IF OLD.verified_by IS NOT NULL OR OLD.verified_at IS NOT NULL
       OR OLD.failed_by IS NOT NULL
       OR NEW.verified_by IS NULL OR NEW.verified_at IS NULL
       OR NEW.failed_by IS NOT NULL THEN
      RAISE EXCEPTION 'Valid verification details are required';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.payment_status = 'pending'
     AND NEW.payment_status = 'failed' THEN
    IF OLD.failed_by IS NOT NULL
       OR NEW.failed_by IS NULL
       OR NEW.verified_by IS NOT NULL
       OR NEW.verified_at IS NOT NULL THEN
      RAISE EXCEPTION 'Valid failure details are required';
    END IF;
    RETURN NEW;
  END IF;

  IF OLD.payment_status = 'verified'
     AND NEW.payment_status = 'reversed'
     AND NEW.verified_by IS NOT DISTINCT FROM OLD.verified_by
     AND NEW.verified_at IS NOT DISTINCT FROM OLD.verified_at
     AND NEW.failed_by IS NOT DISTINCT FROM OLD.failed_by
     AND EXISTS (
       SELECT 1 FROM payment_reversals
       WHERE payment_id = OLD.id
     ) THEN
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'Invalid payment status transition';
END;
$$;

CREATE TRIGGER allocated_payment_protection
BEFORE UPDATE ON payments
FOR EACH ROW EXECUTE FUNCTION protect_allocated_payment();

-- Every new payment must begin pending, without verification or failure metadata.
CREATE OR REPLACE FUNCTION validate_initial_payment_state()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.payment_status <> 'pending'
     OR NEW.verified_by IS NOT NULL
     OR NEW.verified_at IS NOT NULL
     OR NEW.failed_by IS NOT NULL THEN
    RAISE EXCEPTION 'New payments must begin pending without verification or failure metadata';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER payments_initial_state
BEFORE INSERT ON payments
FOR EACH ROW
EXECUTE FUNCTION validate_initial_payment_state();
-- Audit payment verification and failure transitions.
CREATE OR REPLACE FUNCTION audit_payment_status_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  responsible_user uuid;
  audit_action text;
BEGIN
  IF NEW.payment_status = 'verified' THEN
    responsible_user := NEW.verified_by;
    audit_action := 'payment.verified';
  ELSIF NEW.payment_status = 'failed' THEN
    responsible_user := NEW.failed_by;
    audit_action := 'payment.failed';
  ELSE
    RETURN NEW;
  END IF;

  INSERT INTO audit_logs (
    user_id, action, entity, entity_id, old_value, new_value
  )
  VALUES (
    responsible_user,
    audit_action,
    'payments',
    NEW.id::text,
    jsonb_build_object('payment_status', OLD.payment_status),
    jsonb_build_object(
      'payment_status', NEW.payment_status,
      'payment_reference', NEW.payment_reference,
      'verified_by', NEW.verified_by,
      'verified_at', NEW.verified_at,
      'failed_by', NEW.failed_by
    )
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_status_audit
AFTER UPDATE OF payment_status ON payments
FOR EACH ROW
WHEN (OLD.payment_status IS DISTINCT FROM NEW.payment_status)
EXECUTE FUNCTION audit_payment_status_change();
-- Prevent modification or deletion of reversal and void evidence.
CREATE OR REPLACE FUNCTION prevent_correction_record_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Financial correction records cannot be changed or deleted';
END;
$$;

CREATE TRIGGER payment_reversals_no_mutation
BEFORE UPDATE OR DELETE ON payment_reversals
FOR EACH ROW EXECUTE FUNCTION prevent_correction_record_mutation();

CREATE TRIGGER expense_voids_no_mutation
BEFORE UPDATE OR DELETE ON expense_voids
FOR EACH ROW EXECUTE FUNCTION prevent_correction_record_mutation();

-- Automatically audit payment reversals.
CREATE OR REPLACE FUNCTION audit_payment_reversal()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO audit_logs (user_id, action, entity, entity_id, new_value)
  VALUES (
    NEW.reversed_by,
    'payment.reversed',
    'payments',
    NEW.payment_id::text,
    jsonb_build_object(
      'reason', NEW.reason,
      'reversal_id', NEW.id,
      'reversed_at', NEW.reversed_at
    )
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER payment_reversal_audit
AFTER INSERT ON payment_reversals
FOR EACH ROW EXECUTE FUNCTION audit_payment_reversal();

-- Automatically audit expense voids.
CREATE OR REPLACE FUNCTION audit_expense_void()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO audit_logs (user_id, action, entity, entity_id, new_value)
  VALUES (
    NEW.voided_by,
    'expense.voided',
    'expenses',
    NEW.expense_id::text,
    jsonb_build_object(
      'reason', NEW.reason,
      'void_id', NEW.id,
      'voided_at', NEW.voided_at
    )
  );
  RETURN NEW;
END;
$$;

CREATE TRIGGER expense_void_audit
AFTER INSERT ON expense_voids
FOR EACH ROW EXECUTE FUNCTION audit_expense_void();

ALTER TABLE payment_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_voids ENABLE ROW LEVEL SECURITY;

-- Issued receipts are permanent financial evidence.
CREATE OR REPLACE FUNCTION prevent_receipt_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'Issued receipts cannot be modified';
END;
$$;

CREATE TRIGGER receipts_no_update
BEFORE UPDATE ON receipts
FOR EACH ROW
EXECUTE FUNCTION prevent_receipt_update();


-- Protect student fee assignments and preserve adjustment history.
CREATE OR REPLACE FUNCTION protect_fee_assignment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  verified_allocations bigint;
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.student_id IS DISTINCT FROM OLD.student_id
     OR NEW.term_id IS DISTINCT FROM OLD.term_id
     OR NEW.fee_schedule_id IS DISTINCT FROM OLD.fee_schedule_id
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Original fee assignment details cannot be changed';
  END IF;

  IF NEW.assigned_amount_ugx IS NOT DISTINCT FROM OLD.assigned_amount_ugx THEN
    RAISE EXCEPTION 'Fee assignments can only be updated through a documented amount adjustment';
  END IF;

  IF NEW.adjustment_reason IS NULL
     OR length(btrim(NEW.adjustment_reason)) < 5
     OR NEW.assigned_by IS NULL THEN
    RAISE EXCEPTION 'A valid adjustment reason and responsible user are required';
  END IF;

  SELECT COALESCE(SUM(pa.amount_ugx), 0)
  INTO verified_allocations
  FROM payment_allocations pa
  JOIN payments p ON p.id = pa.payment_id
  WHERE pa.fee_assignment_id = OLD.id
    AND p.payment_status = 'verified';

  IF NEW.assigned_amount_ugx < verified_allocations THEN
    RAISE EXCEPTION 'Adjusted fee cannot be less than verified payments already allocated';
  END IF;

  RETURN NEW;
END;
$$;

CREATE TRIGGER fee_assignment_protection
BEFORE UPDATE ON student_fee_assignments
FOR EACH ROW
EXECUTE FUNCTION protect_fee_assignment();

CREATE TRIGGER fee_assignments_no_delete
BEFORE DELETE ON student_fee_assignments
FOR EACH ROW
EXECUTE FUNCTION prevent_financial_delete();

-- Automatically audit every authorized fee adjustment.
CREATE OR REPLACE FUNCTION audit_fee_assignment_adjustment()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO audit_logs (
    user_id,
    action,
    entity,
    entity_id,
    old_value,
    new_value
  )
  VALUES (
    NEW.assigned_by,
    'fee_assignment.adjusted',
    'student_fee_assignments',
    NEW.id::text,
    jsonb_build_object(
      'assigned_amount_ugx', OLD.assigned_amount_ugx,
      'adjustment_reason', OLD.adjustment_reason
    ),
    jsonb_build_object(
      'assigned_amount_ugx', NEW.assigned_amount_ugx,
      'adjustment_reason', NEW.adjustment_reason
    )
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER fee_assignment_adjustment_audit
AFTER UPDATE ON student_fee_assignments
FOR EACH ROW
EXECUTE FUNCTION audit_fee_assignment_adjustment();


-- Track and audit changes to standard hostel fee schedules.
ALTER TABLE fee_schedules
  ADD COLUMN updated_by uuid REFERENCES users(id),
  ADD COLUMN updated_at timestamptz;

CREATE OR REPLACE FUNCTION protect_fee_schedule()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF NEW.id IS DISTINCT FROM OLD.id
     OR NEW.term_id IS DISTINCT FROM OLD.term_id
     OR NEW.class_id IS DISTINCT FROM OLD.class_id
     OR NEW.created_by IS DISTINCT FROM OLD.created_by
     OR NEW.created_at IS DISTINCT FROM OLD.created_at THEN
    RAISE EXCEPTION 'Original fee schedule identity cannot be changed';
  END IF;

  IF NEW.amount_ugx IS NOT DISTINCT FROM OLD.amount_ugx
     AND NEW.description IS NOT DISTINCT FROM OLD.description THEN
    RAISE EXCEPTION 'No fee schedule changes were supplied';
  END IF;

  IF NEW.updated_by IS NULL THEN
    RAISE EXCEPTION 'The user responsible for the fee change is required';
  END IF;

  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER fee_schedule_protection
BEFORE UPDATE ON fee_schedules
FOR EACH ROW
EXECUTE FUNCTION protect_fee_schedule();

CREATE TRIGGER fee_schedules_no_delete
BEFORE DELETE ON fee_schedules
FOR EACH ROW
EXECUTE FUNCTION prevent_financial_delete();

CREATE OR REPLACE FUNCTION audit_fee_schedule_change()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  INSERT INTO audit_logs (
    user_id, action, entity, entity_id, old_value, new_value
  )
  VALUES (
    NEW.updated_by,
    'fee_schedule.updated',
    'fee_schedules',
    NEW.id::text,
    jsonb_build_object(
      'amount_ugx', OLD.amount_ugx,
      'description', OLD.description
    ),
    jsonb_build_object(
      'amount_ugx', NEW.amount_ugx,
      'description', NEW.description
    )
  );

  RETURN NEW;
END;
$$;

CREATE TRIGGER fee_schedule_audit
AFTER UPDATE ON fee_schedules
FOR EACH ROW
EXECUTE FUNCTION audit_fee_schedule_change();


-- =========================================================
-- AUTHORITATIVE FINANCIAL REPORTING VIEWS
-- Currency: exact whole UGX.
-- Only verified payments count as collections.
-- =========================================================

-- 1. Student balances, calculated separately for each term.
CREATE OR REPLACE VIEW v_student_term_balances
WITH (security_invoker = true)
AS
SELECT
  s.id AS student_id,
  s.admission_number,
  s.full_name,
  s.status AS student_status,
  sc.name AS class_name,
  s.stream,
  a.id AS academic_year_id,
  a.name AS academic_year,
  t.id AS term_id,
  t.term_number,
  t.name AS term_name,
  fa.id AS fee_assignment_id,
  fa.assigned_amount_ugx,
  COALESCE(SUM(
    CASE
      WHEN p.payment_status = 'verified' THEN pa.amount_ugx
      ELSE 0::bigint
    END
  ), 0::numeric)::bigint AS verified_paid_ugx,
  fa.assigned_amount_ugx -
    COALESCE(SUM(
      CASE
        WHEN p.payment_status = 'verified' THEN pa.amount_ugx
        ELSE 0::bigint
      END
    ), 0::numeric)::bigint AS outstanding_balance_ugx
FROM student_fee_assignments fa
JOIN students s ON s.id = fa.student_id
JOIN school_classes sc ON sc.id = s.class_id
JOIN school_terms t ON t.id = fa.term_id
JOIN academic_years a ON a.id = t.academic_year_id
LEFT JOIN payment_allocations pa
  ON pa.fee_assignment_id = fa.id
LEFT JOIN payments p
  ON p.id = pa.payment_id
GROUP BY
  s.id, s.admission_number, s.full_name, s.status,
  sc.name, s.stream,
  a.id, a.name,
  t.id, t.term_number, t.name,
  fa.id, fa.assigned_amount_ugx;

-- 2. Verified collections grouped by academic year and term.
CREATE OR REPLACE VIEW v_term_collections
WITH (security_invoker = true)
AS
SELECT
  a.id AS academic_year_id,
  a.name AS academic_year,
  t.id AS term_id,
  t.term_number,
  t.name AS term_name,
  COUNT(DISTINCT p.id) FILTER (
    WHERE p.payment_status = 'verified'
  )::bigint AS verified_payment_count,
  COUNT(pa.id) FILTER (
    WHERE p.payment_status = 'verified'
  )::bigint AS allocation_count,
  COALESCE(
    SUM(pa.amount_ugx) FILTER (
      WHERE p.payment_status = 'verified'
    ),
    0::numeric
  )::bigint AS collections_ugx
FROM school_terms t
JOIN academic_years a ON a.id = t.academic_year_id
LEFT JOIN student_fee_assignments fa
  ON fa.term_id = t.id
LEFT JOIN payment_allocations pa
  ON pa.fee_assignment_id = fa.id
LEFT JOIN payments p
  ON p.id = pa.payment_id
  AND p.payment_status = 'verified'
GROUP BY
  a.id, a.name, t.id, t.term_number, t.name;

-- 3. Complete payment history, including reversals.
CREATE OR REPLACE VIEW v_payment_history
WITH (security_invoker = true)
AS
SELECT
  p.id AS payment_id,
  p.payment_reference,
  p.provider_reference,
  p.student_id,
  s.admission_number,
  s.full_name,
  p.amount_ugx,
  p.payment_method,
  p.payment_status,
  p.payer_name,
  p.payer_phone,
  p.received_at,
  p.created_at,
  p.verified_at,
  p.verified_by,
  r.receipt_number,
  r.issued_at AS receipt_issued_at,
  pr.reason AS reversal_reason,
  pr.reversed_by,
  pr.reversed_at
FROM payments p
JOIN students s ON s.id = p.student_id
LEFT JOIN receipts r ON r.payment_id = p.id
LEFT JOIN payment_reversals pr ON pr.payment_id = p.id;

-- 4. Valid expenses only. Voided records remain in the source
-- tables for audit purposes but are excluded from reporting.
CREATE OR REPLACE VIEW v_expense_records
WITH (security_invoker = true)
AS
SELECT
  e.id AS expense_id,
  e.expense_reference,
  e.category_id,
  ec.name AS category_name,
  e.description,
  e.amount_ugx,
  e.expense_date,
  e.payee,
  e.payment_method,
  e.recorded_by,
  e.created_at
FROM expenses e
JOIN expense_categories ec ON ec.id = e.category_id
WHERE NOT EXISTS (
  SELECT 1
  FROM expense_voids ev
  WHERE ev.expense_id = e.id
);
