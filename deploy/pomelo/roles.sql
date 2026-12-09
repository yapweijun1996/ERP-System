-- Run in each ERP-enabled company database as its provisioning owner.
-- Set the login password using Secret Manager and the control plane.
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'erp_app') THEN
    CREATE ROLE erp_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
  END IF;
  ALTER ROLE erp_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
  IF EXISTS (
    SELECT FROM pg_auth_members AS memberships
    JOIN pg_roles AS roles ON roles.oid = memberships.member
    WHERE roles.rolname = 'erp_app'
  ) THEN
    RAISE EXCEPTION 'erp_app must have no role memberships';
  END IF;
  EXECUTE format('REVOKE CONNECT, TEMPORARY ON DATABASE %I FROM PUBLIC', current_database());
  EXECUTE format('GRANT CONNECT ON DATABASE %I TO erp_app', current_database());
  EXECUTE format('REVOKE CREATE, TEMPORARY ON DATABASE %I FROM erp_app', current_database());
  EXECUTE format('ALTER ROLE erp_app IN DATABASE %I SET search_path = erp', current_database());
END
$$;

CREATE SCHEMA IF NOT EXISTS erp;
REVOKE ALL ON SCHEMA erp FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA erp TO erp_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC, erp_app;
