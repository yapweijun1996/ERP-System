# Pomelo satellite deployment

The ERP satellite deployment is designed for a Pomelo-hosted origin. Pomelo owns database
placement. A verified Pomelo
`company_id` identifies one group (ERP Master). Its PostgreSQL database
`t_<32 lowercase hex digits>` contains the group's Pomelo apps. Only that group
may use the database. The main ERP Company and all sub-companies share its
`erp` schema, each with a distinct `company_fn` under the same `master_fn`. The
`DATABASE_URL` database is separate and holds the ERP platform session index.
The satellite uses the existing canonical ERP schema, commands, company scoping
and production RLS. Installations with `ERP_AUTH_MODE` unset continue using the
existing single-database configuration.

## Sign-in and sessions

1. In API mode the frontend checks `GET /api/setup/status` for
   `authMode: "pomelo"`. The sign-in button uses an existing Pomelo browser
   or OS bridge token. Without one, it starts [PKCE authorization](POMELO-INTEGRATION.md#oauth-session).
   A verified callback continues directly to the ERP session exchange.
2. The browser POSTs to `/api/auth/pomelo/session` with the Pomelo bearer token.
   ERP calls `GET ${POMELO_ISSUER}/apps/api/v1/me` and requires a successful
   response for `app_id: "erp"` with `sub`, `company_id`, `company_name`,
   `role` and `scopes`. Every sign-in fetches a fresh identity, even for the
   same token. Feedback requests can reuse the result for up to 60 seconds
   by SHA-256 token digest. The issuer defaults to `https://app.pomelostem.com`.
3. ERP resolves the verified company, checks its placement state and applies
   pending migrations under an advisory lock. A transaction bootstraps the
   ERP Master and Company plus the user's company membership. The verified
   subject binds to a stable ERP identity. Pomelo `manager` and `superadmin`
   map to ERP Company Owner (group owner). `staff` maps to Employee.
   ERP rejects other roles, including `owner`.
   An Employee can use My Work after HR links a real employee profile.
4. ERP sends its usual `erp_session` HttpOnly cookie and `erp_csrf` cookie
   with SameSite=Strict. The platform database stores the session and CSRF
   **hashes**, Pomelo company key, expected database name and scoped ERP user
   identity. Idle expiry is 30 minutes and absolute expiry is eight hours.
   Business API requests resolve placement from this record and recheck the
   current ERP account and membership. A database-name change requires a new
   sign-in. An embed on `https://os.pomelostem.com` is same-site with ERP.
5. Use `POST /api/auth/logout` with the existing CSRF header. This removes the
   platform session and clears ERP cookies even while the group DB is
   disabled, read-only or offline. ERP also clears the local Pomelo tokens.
   The host's Pomelo session remains intact.

The satellite exposes the Pomelo human session flow. Legacy password and
Platform tenant tooling and the independent Agent/MCP
authentication routes belong to the standalone deployment. The canonical company
module defaults still apply. Configure `ERP_POMELO_DEFAULT_COUNTRY=SG` or `MY`
before first sign-in to select the existing country, currency and accounting
defaults. The default is SG. TK-1432 and `/me` supply no country or HR/payroll
facts. Review company localization before posting.

## Group companies

In Settings → Current session, choose **Add sub-company** beside Active company.
Enter a legal name and select SG or MY. Choose the company in the existing
top-bar switcher or use the Active company button in Settings on a phone.
Creation keeps the current company selected. Signing in again starts in the
main company.

- `POST /api/settings/companies` accepts only `name`, `country` and optional
  `language`. It requires CSRF, an `Idempotency-Key`, a live Pomelo SSO
  Company Owner grant in the main company, `settings.manage` and
  `session.switch_company`. The server generates the company key, initializes
  operations and assigns the existing SSO owners in one audited transaction.
  No extra database, Platform principal or password is created.
- `POST /api/auth/session/actions/switch-company` accepts only a target
  `companyFn`. It checks CSRF, current switch permission, group ownership,
  membership and the target Master. Only the active company in the platform
  session changes. Both actions require an active placement. A browser can
  send `X-ERP-Expected-Company` to reject writes from a stale tab.
- After upgrading, managers with the previous Company Admin assignment must
  sign in again to receive Company Owner grants in the main company and
  existing sub-companies. Company Admin alone cannot create or switch companies.
- When a manager becomes staff, the next successful sign-in revokes managed
  owner grants across the group. Existing main-company sessions see the
  reduced permissions on their next request. Existing sub-company sessions
  return 401 because they require current owner grants in both companies.
- Human feedback uses the original Pomelo group ticket endpoint and records
  its reference in the active ERP company.

## TK-1432 placement contract

ERP uses the verified company ID in the request.

```http
GET ${POMELO_INTERNAL_URL}/internal/placements/{url-encoded companyId}?app=erp
Authorization: Bearer <POMELO_PLACEMENT_SECRET>
X-Pomelo-App: erp
```

The response is `{ companyId, database, host, port, schema, role, state }`.
ERP requires the requested company, schema `erp`, database `t_<key>` and
role `erp_app_<key>`. ERP derives the key from the verified company UUID by
removing hyphens and lowercasing its 32 hex digits. It rejects even a matching
pair for another UUID, a password field, redirects and invalid endpoints. The request timeout
is five seconds and successful placements are cached for 60 seconds per process.

Both sides derive the role password as unpadded base64url of HMAC-SHA256.
The key is the UTF-8 string in `POMELO_PLACEMENT_SECRET`. The message is the
UTF-8 string `pomelo-db-role-v1:` followed by the full role name. ERP derives
it in the PostgreSQL password callback. Pomelo provisions idempotently and
sets the role password with a locally computed SCRAM-SHA-256 verifier.
Require SCRAM authentication on the database endpoint. Never put plaintext
in SQL, logs, errors or the placement response. Coordinate secret rotation
with reprovisioning each role and refreshing the ERP processes. A rotated
secret takes effect for a role on the next provisioning.

| Placement result | ERP behavior |
| --- | --- |
| `active` | Sign-in, reads and writes proceed under ERP permissions. |
| `read_only` | Reads use PostgreSQL read-only transactions. Business writes return 403 `workspace_read_only`. Sign-in can reuse a current schema and an existing identity and role. Initial provisioning, role changes, and operations requiring a business audit write wait for an active workspace. |
| `migrating`, `maintenance` | 503 `workspace_updating` with `Retry-After: 60` and “This workspace is being updated, retry shortly.” |
| `disabled` | 403 `workspace_disabled`. |
| Upstream 404 | 403 `placement_not_found`. ERP is unavailable for the company. |
| Upstream 401 | 503 `placement_unauthorized`. Check the placement service's credential. |
| Invalid response or unavailable endpoint | 503 `placement_unavailable`. |

Default placement is `pomelo` in production and `env` in development/test.
Set `ERP_TENANT_PLACEMENT=pomelo` to exercise the real contract in development.
For the dev/test resolver, use `ERP_TENANT_DB_URL_TEMPLATE` with a
`{database}` pathname and optionally `ERP_TENANT_DB_NAME_TEMPLATE`
(default `t_{tenant}`). The supplied tenant slug and rendered database name
must contain only lowercase ASCII letters, digits, or underscores and each
can be at most 63 characters including the database prefix where applicable.

## Connections and roles

PostgreSQL has `max_connections=20` shared with Pomelo. A single ERP instance
caches up to five tenant pools with two connections each by default, so tenant
traffic occupies at most ten slots without PgBouncer. The separate platform
pool is capped at two. Reserve the remaining connections for Pomelo, database
administration and maintenance. Review the budget across all replicas and CLI
jobs. Start with a Cloud Run maximum of one instance unless PgBouncer and the
measured aggregate PostgreSQL budget support more.

`ERP_TENANT_POOL_MAX_TENANTS` and `ERP_TENANT_POOL_SIZE` override those defaults.
Idle pools retire after about one minute. LRU eviction waits for outstanding
leases and a new placement waits if all slots are busy. Each tenant transaction
first sets a quoted `SET LOCAL search_path TO "erp"`, then sets RLS context with
`set_config(..., true)`. Standalone SQL statements use the same boundary. The
API uses unnamed queries and transaction pooling can release its server
connection at commit or rollback. Configure PgBouncer in **transaction** mode
and budget its upstream connections across database/user pairs. Set idle and
connection limits for the aggregate Pomelo workload.

The platform's non-superuser provisioner has CREATEDB and CREATEROLE.
It creates the database and owns schema `erp`. The [role template](../deploy/pomelo/roles.sql)
runs as that owner inside the placed database. It revokes PUBLIC access to
the database and schemas and grants the per-company login CONNECT to this
database and USAGE, CREATE on `erp`. The login owns its migrated objects,
including the tables on which the overlay forces RLS. It needs no database
CREATE, TEMP, schema ownership, role memberships or default search path.
For an existing installation, check object ownership before switching logins.
A new grant on the schema alone cannot confer ownership of existing tables.

Roles are cluster-wide. Remove PUBLIC CONNECT on other databases, including
maintenance and platform databases. Grant each app access only to its own
database and schema. Verify each ERP login is denied the other databases.

## Migrations and local provisioning

**Platform session database.** Before starting the service, point `DATABASE_URL`
at the separate platform database with a migration credential and run
`npm run migrate` from the release root. [Drizzle Kit](../drizzle.config.ts)
applies the full journal to the default `public` schema, including
[0120_pomelo_session.sql](../drizzle/0120_pomelo_session.sql), and maintains
its own `drizzle.__drizzle_migrations` journal. The migration principal needs
DDL rights in `public` and permission to create and maintain the journal schema.
The server does not run this step. Switch `DATABASE_URL` to a separate login
whose search path resolves `public.pomelo_session` and grant only the following
privileges, substituting the actual database and login identifiers.

```sql
GRANT CONNECT ON DATABASE platform_db TO platform_runtime;
GRANT USAGE ON SCHEMA public TO platform_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.pomelo_session TO platform_runtime;
```

No sequence, DDL, tenant grants or RLS bypass are required. The
[session code](../src/auth/pomeloSession.ts) stores hashed tokens and
refreshes, switches and expires sessions. `GET /health` probes table access.

**Tenant databases**

- On first sign-in for an active placement, ERP checks the tenant journal in
  `erp.__drizzle_migrations` (the Drizzle `migrationsSchema`). The runner validates
  canonical timestamps and hashes and applies entries in batches of up to 12
  migration files to bound PostgreSQL shared lock use. Each batch takes a
  database/schema advisory transaction lock and advances the journal atomically.
  The final transaction applies the production RLS overlay and records its digest
  in `erp.system_state`. Requests wait for a current journal and overlay. The placement owner
  creates `erp` before migration. A read-only placement can verify a current
  journal and overlay.
- Historical generated foreign keys qualify targets as `REFERENCES "public".`.
  The runner retargets that form to the placed schema at execution time and
  records the original file hash. Other `public.` qualifications fail closed.
  Keep the canonical Drizzle files append-only. Following a schema change,
  run `npm run generate`, `npm run generate:demo-schema`, and
  `npm run check:demo-schema`. Refresh the checked-in Demo lineage with
  `npm run generate:demo-lineage`.
- Set `ERP_TENANT_COMPANIES` to a comma-separated list of verified Pomelo
  company IDs and run `npm run tenant:migrate-all`. TK-1432 specifies no
  enumeration endpoint. The CLI checks companies sequentially, reports each
  failure and exits nonzero when any company fails. Before deploying a schema
  change, take backups, coordinate the maintenance window, apply migrations
  using the intended release, then bring up that revision. Migrations requiring
  an active placement need a serving pause at the gateway or rollout layer
  while the CLI runs.
- For local dev/test, `ERP_TENANT_PROVISIONING=admin` and
  `ERP_TENANT_ADMIN_URL` allow ERP to create databases and the `erp` schema
  and role on a loopback PostgreSQL instance. Configure the URL template for
  `erp_app` on the same cluster and supply its disposable password. Use
  `npm run tenant:provision -- --company <slug>` or the bulk CLI. Production
  startup and both CLIs reject admin provisioning in production.

## Reviewed group export

Use [the operator CLI](../scripts/tenant-export.ts) for a handoff of **one
group's entire ERP schema**. The separate platform session index, other app
schemas, cluster credentials, ownership and ACLs are outside the handoff.
The archive and CSVs contain sensitive business records, authentication hashes,
encrypted fields, document content and audit history. Use an isolated operator
host, private encrypted storage and an approved recipient. Never put this output
in source control, CI artifacts or an application download directory.

1. Review the requested Pomelo group ID, placement database, intended recipient
   and local destination against the operator ticket. Confirm that the source
   schema and its stored functions are trusted before running the restore.
   Schedule around migrations and file purges. Allow space for the dump, an
   expanded test cluster, the CSVs (binary fields expand to hex) and any files.
2. Run as a non-root OS user with PostgreSQL 16 tools on PATH or set
   `ERP_EXPORT_PG_BIN` to their absolute bin directory. Set `TMPDIR` to a short
   private path with space for the rehearsal. The machine must support local
   Unix sockets. Use the production placement resolver with
   `ERP_TENANT_PLACEMENT=pomelo`, `POMELO_INTERNAL_URL` and
   `POMELO_PLACEMENT_SECRET`. Set the [tenant TLS settings](#cloud-run-service-configuration)
   for both the snapshot connection and `pg_dump`. Supply the CA file for
   libpq certificate verification. The resolver must point to the PostgreSQL database supporting
   the shared snapshot. Allow two source connections.
3. Inject `ERP_EXPORT_USER` and `ERP_EXPORT_PASSWORD` through the operator
   secret store. Use a dedicated short-lived backup role with CONNECT on the
   reviewed database, USAGE on `erp`, read access to all its tables and
   sequences and authority to read through forced RLS. Restrict grants to the
   reviewed database. Keep the application role unchanged. The CLI refuses
   partial RLS reads. The platform `DATABASE_URL` is never a fallback.
4. If filesystem storage is enabled, mount the corresponding store read-only
   and set `DOCUMENT_STORAGE_FS_ROOT`. The command reports this setting even
   for an empty store. Every referenced file is checked against the generated
   tenant locator, byte length and SHA-256 and copied under `documents/`.
   Missing storage, invalid paths, symlinks and content mismatches fail the
   handoff. Database-backed `document_blob` bytes are always included and
   checked against the restored version metadata.
5. Set the non-secret shell variables below to the reviewed values. Choose a
   **new absolute directory** outside the repository under a trusted parent.

```sh
npm run tenant:export -- --group "$GROUP_ID" --database "$PLACED_DB" \
  --output "$HANDOFF_DIR" --reviewed
```

The CLI verifies the placement, `system_state.pomelo_company`, single matching
Master, deterministic main company and all tenant-keyed rows. A read-only
repeatable-read transaction counts every ordinary `erp` table and exports its
snapshot to `pg_dump`. The command takes no restore destination. It starts a
fresh, socket-only PG16 cluster and restores `erp.dump` with `pg_restore`.
It compares the full table list and counts, then uses client-side COPY to
write `csv/<table>.csv` with UTF-8 headers, UTC timestamps and PostgreSQL
hex bytea. COPY row counts are also checked. Import CSV columns as text in
spreadsheet software to avoid interpreting business text as formulas.
The rehearsal stops and removes only its own disposable cluster.

Distribute only after a zero exit. Compare the independently recorded digest
of `SHA256SUMS` through a trusted channel and verify the files after transfer.

```sh
(cd "$HANDOFF_DIR" && shasum -a 256 -c SHA256SUMS)
```

`manifest.json` identifies the Master, source database, snapshot time, tool
evidence, per-table source/restore/CSV counts and file hashes. Failed output
is private and incomplete. Investigate, retain it under the operator's data
handling policy and retry in a new directory. The export performs no source
deletion, migration, ERP sign-in or cleanup. A count rehearsal does not exercise
application sign-in or restore deployment secrets. Reapply the reviewed role
and ACL configuration, restore any `documents/` tree to its dedicated root,
arrange separate custody for encryption keys and follow the recovery checks
below before serving a recovered database.

## Local verification

Run `npm run test:pomelo:postgres` as a non-root user with PostgreSQL 16
binaries under `/usr/lib/postgresql/16/bin` or set `ERP_TEST_PG_BIN`. OpenSSL
with `req -addext` generates a disposable certificate. The test uses loopback
PG16 with SCRAM and tenant TLS, a non-superuser provisioning owner, the role
template and mocked Pomelo endpoints. It runs the platform migration CLI,
checks migrations, forced RLS, cross-database denial and read-only placement,
and rehearses export using a separate backup login and both document stores.
For desktop and 375 px Chromium verification, build the API bundle with
`ERP_POMELO_SIGNIN=1 npm --prefix web run build -- --base=/` and run
`ERP_TEST_POMELO_WEB=1 npm run test:pomelo:postgres`. Set
`ERP_TEST_POMELO_SCREENSHOTS` to a directory to save the sign-in, workspace,
reload and logout views. The fixture replaces only the issuer URL in the built HTML.

## Cloud Run service configuration

The [server entry point](../src/server.ts) uses the following settings with
[Dockerfile.pomelo](../Dockerfile.pomelo). Grant the service identity access
to its secrets. Keep administrative and backup credentials out of the service.

| Setting | Source and use |
| --- | --- |
| `DATABASE_URL` | Required secret. Platform **runtime** PostgreSQL URL, with its own TLS settings. Pool limit 2. |
| `POMELO_INTERNAL_URL` | Required control-plane base URL. Use a trusted HTTPS endpoint. |
| `POMELO_PLACEMENT_SECRET` | Required ERP app secret. Authenticates placement and derives tenant logins. No separate tenant password setting. |
| `ERP_TENANT_DB_SSLMODE`, `ERP_TENANT_DB_SSLROOTCERT` | Use `verify-full` and a mounted PEM CA file path for private trust. The certificate must match the placement host or IP. A CA implies verification. Explicit `disable` cannot be combined with a CA. If both are absent, node-postgres uses its normal defaults, including `PGSSLMODE`. |
| `NODE_ENV`, `ERP_AUTH_MODE`, `ERP_SERVE_WEB`, `PORT` | Image defaults are `production`, `pomelo`, `1`, `8080`. Cloud Run supplies the listening port. |
| `ERP_PUBLIC_URL`, `COOKIE_SECURE`, `TRUST_PROXY` | Image sets the public ERP origin and both flags to `true`. Keep the origin aligned with the web build and proxy. |
| `ERP_RELEASE_COMMIT`, `CHROMIUM_EXECUTABLE_PATH` | Build argument for the release revision (default `unknown`), and image browser path `/usr/bin/chromium`. |
| `ERP_TENANT_PLACEMENT`, `ERP_TENANT_POOL_MAX_TENANTS`, `ERP_TENANT_POOL_SIZE` | Production defaults to `pomelo`, 5, 2. Leave admin provisioning unset. |
| `POMELO_ISSUER`, `ERP_POMELO_DEFAULT_COUNTRY` | Optional issuer override for server verification. Match the browser issuer in `web/index.html`. Country defaults to SG and also accepts MY. |
| `ERP_POMELO_COMPANY_MCP_URL`, `ERP_POMELO_COMPANY_MCP_COMPANY_ID` | Optional same-origin ticket endpoint template and fixed-company binding. Default uses the verified company slug. |
| `ERP_TOKEN_ENCRYPTION_KEY` | Separate stable secret for encrypted features including connectors and payout data. Supply 32 bytes as base64 or 64 hex characters. Optional for sign-in. |
| `DOCUMENT_STORAGE_FS_ROOT` | Optional durable mounted document store. Database storage works without it. |
| `ERP_RECEIPT_ASSISTANT_ENABLED` | Defaults off. Enabling the pilot requires the encryption key, Company provider setup, `ERP_RECEIPT_ASSISTANT_AGENT_KEY`, `ERP_RECEIPT_ASSISTANT_INPUT_MICROS_PER_MILLION`, `ERP_RECEIPT_ASSISTANT_OUTPUT_MICROS_PER_MILLION` and `ERP_RECEIPT_ASSISTANT_MAX_OUTPUT_TOKENS`. |

**Sizing.** The image declares no CPU or memory minimum. A local Linux ARM64
container capped at 1 vCPU and 1 GiB peaked at about 277 MiB during a synthetic
API sign-in, migration and write/read test including the test client. The peak
rose to 647 MiB when Playwright generated a single small PDF with the API still
running. Use 1 vCPU and 1 GiB as a low-concurrency starting point and measure
on the target architecture under representative load.

Chromium uses the non-root user's writable home. Only the [report worker](../src/worker.ts)
calls [the PDF renderer](../src/modules/reporting/reportJobs.ts), which launches
and closes a browser per PDF. The server command starts no worker. Budget
separately for rendering and load-test with real report sizes before rollout.

## Cloud Run and recovery

Build from the repository root on an amd64 runner with
`docker build --platform linux/amd64 -f Dockerfile.pomelo .`. See the
[Cloud Run container contract](https://docs.cloud.google.com/run/docs/container-contract).
The image uses Node 22, a non-root user and port 8080. It serves an API-mode
build from `web/dist` with SPA fallback and CSP
`frame-ancestors 'self' https://os.pomelostem.com`. API and HTML responses
revalidate or use no-store where appropriate. Use an absolute web base for
local nested route checks with `npm --prefix web run build -- --base=/`.

Before launch, configure Direct VPC egress to the PostgreSQL or PgBouncer VM's
internal IP. See [Direct VPC with a VPC network](https://docs.cloud.google.com/run/docs/configuring/vpc-direct-vpc). Configure private `listen_addresses` or PgBouncer
`listen_addr`, TLS and `pg_hba.conf` for the approved subnet or PgBouncer host.
Allow the required internal port in the firewall from the Cloud Run subnet.
Use Secret Manager for the [service secrets](#cloud-run-service-configuration). Verify
PgBouncer authentication, connection headroom, Pomelo token delivery into the
ERP iframe and end-to-end access through TK-1432 on the target network.

Back up the separate platform database and each group database with encryption,
retention and a restore rehearsal. Coordinate company backups with Pomelo to
preserve the other app schemas. Preserve the tenant migration journal,
`system_state`, role grants and production RLS on restore. Revoke restored ERP
sessions, verify the correct placement, schema ACLs and RLS, and smoke-test
sign-in and company isolation before releasing traffic. A failed batch rolls back and the next run resumes at the committed
journal prefix. Roll back a
completed incompatible migration using the reviewed restore or forward-fix plan.
