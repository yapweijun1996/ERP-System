# Pomelo tenant databases

ERP is a Pomelo satellite (`erp.pomelostem.com`). In Pomelo mode the verified
company identity is the only source of tenant placement. Each company owns one
PostgreSQL database, and each Pomelo app owns a schema in that database; ERP uses
`erp`. The platform database is separate.

`POST /api/auth/pomelo/session` accepts `Authorization: Bearer` and verifies it
against `${POMELO_ISSUER}/apps/api/v1/me` (default `https://app.pomelostem.com`).
The response must contain `sub`, `company_id`, `company_name`, `role`, `app_id=erp`
and `scopes`. A SHA-256 token-keyed, process-local cache lasts at most 60 seconds.
The server resolves placement, rejects `provisioning` and `suspended`, and stores
the database key in the server-side ERP session. Browser input never supplies a
tenant. The expected internal placement contract is:

`GET {POMELO_INTERNAL_URL}/internal/placements/{companyId}?app=erp` with a
server-to-server bearer secret, returning `{database, schema, host?, state}` where
state is `active`, `provisioning`, or `suspended`. The endpoint is not yet part of
Pomelo; the client and mockable cache are implemented here.

`ERP_TENANT_PLACEMENT=env` is the default. It uses
`ERP_TENANT_DB_NAME_TEMPLATE` (`{tenant}` is a strict slug plus hash),
`ERP_TENANT_DB_URL_TEMPLATE` (`{database}`), and `ERP_TENANT_SCHEMA` (default
`erp`). `ERP_TENANT_PLACEMENT=pomelo` selects the internal resolver. Pools are
bounded to two connections per tenant, five cached tenants by default, with a
60-second idle eviction. With `DATABASE_URL` only, the existing single-database
mode remains unchanged.

Every tenant transaction must set `SET LOCAL search_path TO erp, pg_catalog` and
the RLS context with transaction-local `set_config(..., true)`. This is safe with
PgBouncer transaction pooling; session-level `SET` is forbidden. Existing
canonical migrations are unqualified. The production overlay uses the current
schema names and must be run with `search_path=erp`; any future `public.`-qualified
migration must be handled by the migration runner rather than rewritten.

The `erp_app` role has only CONNECT, schema USAGE/CREATE, table DML and sequence
usage in `erp`, with default search path `erp, pg_catalog`; it has no access to
other schemas or databases. See `deploy/pomelo/roles.sql`.

Provisioning is deliberately admin-only behind `ERP_TENANT_PROVISIONING=admin`.
The planned CLI commands are `npm run tenant:provision -- --company <id>` and
`npm run tenant:migrate-all`; they use `ERP_TENANT_ADMIN_URL`, an advisory lock,
idempotent database/schema/role setup, canonical migrations, the RLS overlay, and
the existing platform provisioning command. Without the flag, an unknown tenant
returns “workspace is being prepared”. Control-plane database creation remains
the long-term owner. Backups must cover every company database, migration journal,
RLS overlay and restore test, with per-company retention and encryption.

Production launch still needs Cloud Run Direct VPC egress to the database VM's
internal IP, PostgreSQL `listen_addresses`/`pg_hba.conf`, firewall rules, Secret
Manager values, PgBouncer transaction mode, and a dedicated DB VM before go-live.
With max_connections=20 shared with Pomelo, five tenant pools × two connections
is the application ceiling; PgBouncer and headroom are recommended.
