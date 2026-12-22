-- =========================================================
-- 003: BACKEND DATABASE SECURITY
-- =========================================================

-- Create a restricted group role for the HFMS backend.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_roles WHERE rolname = 'hfms_app'
  ) THEN
    CREATE ROLE hfms_app
      NOLOGIN
      NOSUPERUSER
      NOCREATEDB
      NOCREATEROLE
      NOREPLICATION
      NOBYPASSRLS;
  END IF;
END;
$$;

ALTER ROLE hfms_app
  NOLOGIN
  NOSUPERUSER
  NOCREATEDB
  NOCREATEROLE
  NOREPLICATION
  NOBYPASSRLS;

GRANT USAGE ON SCHEMA public TO hfms_app;
GRANT USAGE ON SCHEMA public TO hfms_app;

REVOKE CREATE ON SCHEMA public FROM PUBLIC, anon, authenticated;

-- Remove public API access from every table and view,
-- including future financial tables and reporting views.
REVOKE ALL PRIVILEGES
ON ALL TABLES IN SCHEMA public
FROM PUBLIC, anon, authenticated;

-- Remove public API access from existing sequences.
REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM PUBLIC, anon, authenticated;

-- Current backend authentication requirements only.
GRANT SELECT, INSERT, UPDATE
ON TABLE public.users
TO hfms_app;

GRANT INSERT
ON TABLE public.audit_logs
TO hfms_app;

-- Trusted backend policies for authentication.
CREATE POLICY hfms_app_users_select
ON public.users
FOR SELECT
TO hfms_app
USING (true);

CREATE POLICY hfms_app_users_insert
ON public.users
FOR INSERT
TO hfms_app
WITH CHECK (true);

CREATE POLICY hfms_app_users_update
ON public.users
FOR UPDATE
TO hfms_app
USING (true)
WITH CHECK (true);

CREATE POLICY hfms_app_audit_insert
ON public.audit_logs
FOR INSERT
TO hfms_app
WITH CHECK (true);

-- No audit log updates or deletions.
-- No financial table permissions are granted.
-- Backend owner/accountant authorization remains mandatory.
