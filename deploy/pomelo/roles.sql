-- Run inside the placed database as its non-superuser owner (CREATEROLE).
-- The provisioner sets the password separately using a locally computed
-- SCRAM-SHA-256 verifier. No role-level search_path is needed in Pomelo.
DO $$
DECLARE
  app_role text := 'erp_app_' || substring(current_database() from '^t_([0-9a-f]{32})$');
  dev boolean := current_setting('erp.dev_provisioning', true) = 'on';
BEGIN
  IF dev THEN
    app_role := 'erp_app';
  ELSIF app_role IS NULL THEN
    RAISE EXCEPTION 'Invalid Pomelo database name';
  END IF;
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = app_role) THEN
    EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT', app_role);
  END IF;
  IF EXISTS (
    SELECT FROM pg_roles r WHERE r.rolname = app_role AND (
      NOT r.rolcanlogin OR r.rolsuper OR r.rolcreatedb OR r.rolcreaterole
      OR r.rolreplication OR r.rolbypassrls OR r.rolinherit
      OR EXISTS (SELECT FROM pg_auth_members WHERE member = r.oid)
    )
  ) THEN
    RAISE EXCEPTION 'Unexpected ERP role privileges';
  END IF;
  EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC, %I', current_database(), app_role);
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), app_role);
  IF dev THEN
    EXECUTE format('ALTER ROLE %I IN DATABASE %I SET search_path = erp', app_role, current_database());
  END IF;

  CREATE SCHEMA IF NOT EXISTS erp;
  REVOKE ALL ON SCHEMA erp FROM PUBLIC;
  EXECUTE format('GRANT USAGE, CREATE ON SCHEMA erp TO %I', app_role);
  EXECUTE format('REVOKE ALL ON SCHEMA public FROM PUBLIC, %I', app_role);
END
$$;
