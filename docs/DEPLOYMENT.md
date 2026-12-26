# Deployment

For a new installation, start with [Docker Compose](#1-production--docker-compose)
or the [static Demo workflow](#4-demo--github-pages). Use the target owner's
environment and run the [Release Checklist](RELEASE_CHECKLIST.md).
The release records before the Docker section describe dated installations.

For the company-database satellite on Cloud Run, see [Pomelo satellite deployment](POMELO-TENANT-DB.md).

## Static Demo revalidation (TASK-310, 26 December 2026)

This applies to the public static server in `hosting/server.mjs` only.
Every GET or HEAD for a regular file carries a content-based ETag.
Reuse a persistent browser profile for repeated checks. For existence
use HEAD. For changes send the saved tag with If-None-Match. A match
returns 304 without a body. The normal cache policy, health endpoints
and file contents are unchanged. Do not apply this to tenant responses.

Run `node --test tests/e2e/hosting.test.mjs` for the seven HTTP controls.
On loopback with the same built Demo and service worker, four Chrome
visits alternating 1440 and 375 px transferred 193,484,440 response body
bytes before and 70,085,697 after. Each repeat transferred 20,708 bytes
after the change. The ten JS, CSS and PNG responses of at least 100,000
bytes each went from 5,552,764 combined bytes per repeat to ten 304s.
The database opened and the browser reported zero errors on every visit.
These measurements exclude headers and do not establish production savings.

The Pages build does not deploy this server. For Cloud Run follow the
release checklist, compare the public asset tree with the serving image
and keep the previous revision available for rollback. Local build sizes
alone cannot establish identity with deployed assets.

### Prior lessons checked

- Searched: "ERP-System erp.pomelostem.com Cloud Run static demo release 32ce527 Dockerfile macminim6 candidate deployment rollback health release.txt" without project filter. Keep the existing Mac mini image builder and immutable rollback target.
- Searched: "ERP-System Cloud Run release static demo Mac builder" in the skill registry. No ERP release procedure matched. Use the repository gates.

## Historical records

System Settings layout release — 2026-09-25: revision
`bc9cf0595dbd6a5580e47bad832f7394bf99eeb3` is live at
`https://gmb01.xyz/erp/` in Compose project `erp-system-production-fresh`.
The application-only release preserved the healthy PostgreSQL container and ran
no migration or seed. The loopback verifier passed all seven checks and matched
all 126 asset hashes. The public manifest reports the same revision, and all
126 assets matched when requested with that revision as a query parameter.
Local browser checks of the real screen renderer and stylesheet covered
320px, 375px, 620px, 842px and 1280px, five languages, long company names,
dark theme, input focus and page scrolling with no document overflow or console
errors. Company facts now uses a responsive definition list within one panel;
policy fields have associated labels, consistent spacing and a separate save
action. The standard public verifier still reports `asset_bytes_mismatch` for
Cloudflare's stale unversioned `erp-blocks.css`; the released HTML references
the verified version-qualified CSS and screen script.

Company onboarding layout release — 2026-09-25: revision
`9c535505f97e30f6a93cfc9f7c6bc34a9c3f5cf6` is live at
`https://gmb01.xyz/erp/` in Compose project `erp-system-production-fresh`.
The application-only release preserved the healthy PostgreSQL container and ran
no migration or seed. The loopback release verifier matched revision and all
126 asset hashes. The public release manifest and version-qualified requests
matched all 126 assets; a fresh authenticated 842px browser reload showed the
eight onboarding stages in a readable 4-by-2 grid without horizontal overflow.
The live-status copy now matches the Company state. Cloudflare still serves a
cached older `erp-blocks.css` at the unversioned URL, so the standard public
verifier reports `asset_bytes_mismatch`; the HTML references the new CSS and JS
with release-specific query versions, which were verified publicly.

Dashboard KPI application hotfix — 2026-09-25: revision
`7332545358942c88d5435da16187a6b5546cf513` was live at
`https://gmb01.xyz/erp/` in Compose project `erp-system-production-fresh`.
The application-only release recreated API, Web and calendar-worker without a
database migration or seed. The PostgreSQL container kept the same ID and is
healthy. The public release verifier passed root, health, setup status, revision
matching and all 126 asset hashes. After a fresh browser reload, the employee
simulation dashboard loaded the new `screens-ops.js` version and hid all three
monetary KPIs under its effective module access. The KPI values follow Company
order and ledger facts; see [project logic](PROJECT_LOGIC.md). This release
supersedes the application revision in the next checkpoint.

Product feedback initial release — 2026-09-24: revision
`b8c0208aae430d26d672ce10f2a62ad88f068f71` was live at
`https://gmb01.xyz/erp/` in Compose project `erp-system-production-fresh`.
An isolated restore of the pre-release production backup successfully rehearsed
migration `0116_majestic_prowler` and the production RLS overlay before the
guarded production migration. The live database now has 117 migration records
and 265 public tables; both product-case tables have forced RLS, and the case
event immutability trigger is enabled. Company, user and audit counts were
unchanged; the database container was not recreated. API, Web and calendar-worker
were recreated, and the public verifier matched the release revision and all
126 asset hashes. Post-release case/event and Agent-principal/grant counts were
all zero. The code is deployed, but the Agent pilot is not activated; a named
owner and private credential destination are needed before issuing a grant.
The complete feedback-to-release loop remains open in
[the product feedback plan](PRODUCT_FEEDBACK_PLAN.md). This release supersedes
the application revision described in the next checkpoint.

Previous production UI release — 2026-09-24: application revision
`1ff580c5ebc7334f238c238f7d2f51904dae8225` was live at
`https://gmb01.xyz/erp/`. The application-only release recreated API, Web and
calendar-worker in `erp-system-production-fresh`; local and public release
verification matched the API health revision and Web `release.json`, with all 126
manifest asset hashes passing. PostgreSQL remained healthy with the same container
identity before and after release; no migration, seed or database restart ran. The
Platform mobile header now compacts on scroll, preserves the tenant summary and Sign
out controls, and truncates long user names without horizontal overflow. Focused E2E,
lint, typechecks, Demo and production builds passed before release.
Evidence: [2026-09-24 production release](ai-native/evidence/PLATFORM-WORKSPACE-2026-09-24.md).

Public Tunnel recovery — 2026-09-11: `https://gmb01.xyz/erp/` is available.
The system Tunnel now routes ERP to `127.0.0.1:18791`; public health returns 200
and the complete release verifier matches revision
`03487b13ce838407d97cd00697bd2b54b4a7c918` and all 126 asset hashes.
A narrowly scoped Cloudflare rule prevents email and performance-beacon HTML
injection on the ERP shell URLs. Chrome renders the Production sign-in page;
unauthenticated Employee, Company Receipt and Platform session APIs return 401.
This supersedes earlier public-502/pending-cutover checkpoints below. TASK-199
remains open for operational alerting/ownership and exercised rollback; OCR,
real-provider and business acceptance are separate. No database or application
release was changed. Evidence: [public recovery](ai-native/evidence/TASK-199-2026-09-11.md).


Public availability recheck — 2026-09-13: the read-only checker against
`https://gmb01.xyz/erp` returned healthy for revision
`03487b13ce838407d97cd00697bd2b54b4a7c918`; all seven release checks passed across
126 manifest assets. This confirms public revision and asset identity at probe time.
TASK-199 remains open for an approved alert destination, named incident responder,
delivered test alert and exercised immutable application rollback. Evidence:
[dated public recheck](ai-native/evidence/TASK-199-2026-09-13-public-availability.md).

Two release targets are defined from one repo; GitHub Pages is the public static Demo
deployment and Docker is the production deployment:

1. **Demo artifact** → static `web/dist/` → GitHub Pages at
   `https://yapweijun1996.github.io/ERP-System/` (no backend).
2. **Production** → Docker Compose (`web` + `api` + PostgreSQL), targeting 100–800 GB; measured sizing, load and recovery proof remains TASK-201.
   Use `docker-compose.production.yml` on a client server so only `web` is exposed.

Historical code schema boundary at the earlier checkpoint: migration
`0111_immediate_account_access` (112 journal entries, schema version 111, 261 public
tables). The fresh local production instance matched this boundary then. Migration 0111
removes mandatory account activation; it does not re-enable disabled accounts or
change passwords. Migrations 0104–0110 add the governed Agent, MCP, knowledge and
provider configuration foundations. Migrations 0084–0085 add the separate platform support control plane and exact
master/company boundary; migration 0086 adds assignment validity/provenance and
assignment-owned scope rows with a compatibility backfill; migration 0087 adds
tenant-scoped reasoned user permission overrides and explicit deny precedence;
migration 0088 adds the company-scoped `authorization_version` freshness source; and
migration 0089 adds the explicit, immutable company-scoped Company Owner role and
legacy Superadmin assignment cutover. Migrations 0090–0093 add the Company Receipt
aggregate, evidence/Pack rules and read grants; migrations 0094–0096 add platform-owned
module entitlement, tenant-MAC retirement and the independent Platform Superadmin realm;
migration 0097 adds canonical Company Receipt mutation grants; migration 0098 adds the
durable Master Admin identity, platform idempotency and existing-Superadmin tenant
provisioning permission backfill; migration 0099 adds the hidden Platform tenant
actor/session foundation; migrations 0100/0101 add governed tax facts; and migration
0102 adds Receipt Pack governance and Company timezone facts; migration 0103 adds
bounded document-processing dead-letter state and outbox observability. Authentication invitation
and password-reset delivery also uses a five-attempt default cap, configurable through
`OUTBOX_MAX_ATTEMPTS` and clamped by the worker to 1–20; terminal failures are visible as
`dead_letter` in the integration event log. Application-only release
does not apply migrations automatically. The target production deployment was historically
advanced through 0098 on 2026-08-12 and production RLS was re-applied before the authorized
reset; this is not proof that 0103 or the current HEAD is deployed. Production RLS includes
the override/company tables; the application central evaluator remains authoritative for
decision semantics.

### Previous deployment checkpoint — 2026-09-11

The current application-only release is
`03487b13ce838407d97cd00697bd2b54b4a7c918`. API, Web, calendar-worker and
PostgreSQL are healthy in the local `erp-system-production` Compose project; API
health and Web `release.json` report the same revision. The release uses
`--force-recreate` for every application container and preserves the PostgreSQL
volume without running migrations. The Receipt Pack renderer now emits a readable
identity page for PNG/JPEG sources below 2×2 pixels while retaining the governed
source bytes. Final SG/MY PDFs are private mode-0600 two-page A4 artifacts with
embedded Noto OpenType fonts, no page-2 image XObject, and hashes recorded in the
[TASK-234 production evidence](ai-native/evidence/TASK-234-2026-09-09.md#tiny-image-evidence-page-repair--2026-09-11).
The source material is still a synthetic 68-byte 1×1 PNG, so human visual/business
acceptance remains open. The local `scripts/verify-release.mjs` run passed root,
health, setup status, release manifest, all 126 asset hashes, revision matching and
final URL checks against the loopback `/erp` origin.

The user approved a fresh production database on this Mac, without importing old
data. The active local API/Web release is
`03487b13ce838407d97cd00697bd2b54b4a7c918` in the `erp-system-production` Compose
project, built from the guarded `erp-hr-idempotency-fix-20260910` release worktree.
Only the web proxy is published, on `127.0.0.1:18791`; API and PostgreSQL stay private.
The API, web and database are healthy, and the calendar worker runs with no outbound
endpoint. The optional email worker, Receipt Assistant activation and OCR endpoint
remain disabled.

Local verification passes actual nginx `/erp` relative redirect, API health,
initialized setup state, revision and all 126 public asset hashes. The independent
Platform Superadmin exists together with the fresh Master `M-47F82ACB0A19` and SG/MY
Companies `C-SG-136B3C173074` and `C-MY-B2796BF9D340`; no old business data was
imported. Runtime
API/worker roles have no superuser, RLS-bypass, database-creation or role-creation
rights. There are 231 forced-RLS tables. A mode-0600 initial backup was restored in
an isolated PostgreSQL 16 container and its schema counts and principal data matched.
The local Receipt-to-Pack persistence and PDF evidence is recorded in
[TASK-234 production evidence](ai-native/evidence/TASK-234-2026-09-09.md#production-receipt-to-pack-pilot--2026-09-10).
This does not establish off-machine recovery, production scale, public HTTPS health,
OCR worker readiness or human visual PDF review.

The active system Tunnel reads `/etc/cloudflared/config.yml` and now routes
`/erp` to `http://127.0.0.1:18791`. The home Tunnel config and old Node placeholder
at 8791 are not the production route. Administrator activation and public
health/revision/126-file verification completed on 2026-09-11; see the
[recovery and rollback record](ai-native/evidence/TASK-199-2026-09-11.md).
The ERP shell configuration rule disables only Email Obfuscation and RUM injection
for `/erp`, `/erp/` and `/erp/index.html` on `gmb01.xyz`, preserving exact manifest
hashes without changing WAF, TLS or authentication.

Historical pre-cutover recheck — 2026-09-11: the loopback production revision and Compose
services remain healthy; public `/erp/health` is still HTTP 502 and the active
system configuration remains unchanged.
The activation script's syntax, ShellCheck result, non-root guard, pinned candidate
hash and 0700/0600 file modes pass; privileged install and rollback remain unrun.
The active cloudflared log confirms the 502 path: `/erp/health` reaches ingress rule
5 at `localhost:6859`, which refuses the connection; the candidate routes `/erp` to
the healthy `127.0.0.1:18791` production proxy.

Production Pack source-image audit — 2026-09-11: both fresh-production source
versions are database-backed 68-byte PNG blobs whose headers declare `1x1` pixels.
The exported two-page A4 PDFs pass structural/hash checks and the register page is
readable, but the source page is only a single pixel. Treat this as synthetic pilot
material, not readable business evidence; a human review and replacement with a
readable receipt image/PDF remain required before production sign-off.

Pages run [34475283620](https://github.com/yapweijun1996/ERP-System/actions/runs/34475283620)
published the same revision; 135 served assets match the reviewed Demo build. CI
[34475283757](https://github.com/yapweijun1996/ERP-System/actions/runs/34475283757)
completed successfully with all four unit shards and its aggregate typecheck,
transaction/security proof and Demo build job. The later 9ec8c0e production delta
has targeted local verification. See the [current production evidence](ai-native/evidence/TASK-199-2026-09-09.md).

### Historical availability evidence (TASK-194, 2026-08-12)

The 0098 reset/release paragraphs below are immutable historical checkpoints. They are
not proof that HEAD `00e2533` is deployed or that the service is currently healthy.
Public `/health` and `/api/setup/status` probes returned HTTP 502 during TASK-194. The
historical HEAD workflow run `31603746668` started zero jobs because GitHub reported
failed account payment or an exhausted spending limit. Current-HEAD CI run
`34189671568` on the latest code-bearing revision `ff6e0d9` passed all four Vitest shards and every validation gate,
including PostgreSQL security/concurrency, five-language browser, smoke, full screen and
both layout audits. The following older run is retained as historical failure analysis:
`34132475891` on remote head `4a49706bdb95e060714febe32859aa9d6a0a5fbd` executed all
four Vitest shards successfully, but its validation job failed at the PostgreSQL 16
security lifecycle proof: the old remote assertion at
`src/api/postgresSecurity.integration.test.ts:278` omitted the returned `deadLettered: 0`
field. Local commit `dc0f10d` includes the corrected contract and a temporary PostgreSQL
16 rerun passes 2 files / 2 tests. The older `34017037310` i18n failure is historical;
both source fixes are now covered by the green current-HEAD run above. GitHub Pages run
`34189671604` published the static Demo for the same HEAD. Its `release.json` reports the
same full revision, `fileCount: 133` and `dataMode: demo`. Later source
adds Platform Demo quick login, password visibility, responsive containment and safe
existing-Company resume, but no current deployed revision/asset hash was independently
proven. A fresh read-only probe on 2026-09-08 returned the Pages root and `/release.json`
as HTTP 200. The latest manifest reports revision `ff6e0d9355c38ce06065267034c020ac55eea7e9`,
workflow `34189671604`, `fileCount: 133`, and `dataMode: demo`.
These prove static Demo availability but not production API health. Pages `/health` and `/api/setup/status` remain HTTP 404 HTML fallbacks, as
expected for a static Demo origin, and do not prove API health. TASK-199 owns
availability/revision proof; TASK-203 current-HEAD CI proof is complete. A separate read-only probe
on the production Cloudflare origin `https://gmb01.xyz/erp` and `/erp/health` still returns
HTTP 502 HTML responses; Cloudflare DNS resolves the proxy anycast addresses but exposes no
origin health payload. No tenant write, reset, reseed or deployment was attempted. TASK-199
remains open for authorized origin repair and current-revision proof. A source-only merged
Compose configuration check passes on 2026-09-08; the generated `web/nginx.conf` from
`web/nginx.conf.template` routes `/health` to the private `api:3000` service and
`deploy/release.sh` probes that same path from inside `web`.
This validates repository release wiring only and cannot prove the remote Cloudflare
tunnel/host process is running.

The verifier was rerun read-only against both origins with local HEAD
`c4aea93a64d123dd9882ceb3bf783be2eb28a78e`:
Pages exited `1` with `health_http_404`, and the production origin exited `1` with
`root_http_502`; both emitted no stderr. These are structured confirmations of the
existing availability boundary, not a deployment attempt.

On 2026-09-09, the same verifier was rerun against the release revision
`ff6e0d9355c38ce06065267034c020ac55eea7e9` at `https://gmb01.xyz/erp`; it returned
`root_http_502` with exit `1` before health, manifest or asset checks. See the
[dated TASK-199 evidence](ai-native/evidence/TASK-199-2026-09-09.md). No remote
state was changed.

The final-review Platform workspace edits were later committed in `84a18b5`: they
further refactor that resume behavior into an explicit presentation state machine and
extend its E2E assertions. They are source-present only, have no current deployment
evidence, and must not be treated as live until the deployed revision is identified.

### Release identity evidence

The application now emits two non-secret release identity surfaces:

- API `GET /health` includes `revision`, sourced from `ERP_RELEASE_COMMIT`. The
  application-only `deploy/release.sh` derives this value from the checkout's Git HEAD
  and passes it through Compose.
- Static `web/dist/release.json` records the revision, optional workflow/run identity,
  data mode and SHA-256/byte size for every emitted file except the manifest itself.
  The Pages workflow writes it from `github.sha`; the Docker web image receives the
  same revision through its build argument. The writer stages the manifest in a
  same-directory `0600` temporary file, flushes it and atomically renames it after
  rejecting symbolic-link or non-file targets, so an interrupted write cannot publish
  a partial identity artifact.

These surfaces make a deployed revision auditable but do not prove availability by
themselves. After release, fetch `/health` and `/release.json` from the same public
origin and require their revision to match the intended commit before recording TASK-199
as complete. The repository now provides a bounded read-only verifier for this release
evidence:

For a host whose protected Compose environment file is outside the checkout, set
`ERP_DEPLOY_ENV_FILE` to its absolute path when running `deploy/migrate.sh` and
`deploy/release.sh`; do not copy credentials into the repository. Set the intended
`COMPOSE_PROJECT_NAME` explicitly and obtain the current database container ID from
that selected project. Pass it as `ERP_EXPECTED_DB_CONTAINER_ID` to both scripts so a
project mismatch fails before schema or application changes. A schema release still
requires a verified restorable backup, isolated migration/RLS rehearsal and the
separate `CONFIRM_DATABASE_CHANGE=YES` migration gate. These flags identify a target;
they do not replace release approval or post-release verification.

```bash
npm run verify:release -- <public-origin> --expected-revision <commit>
```

It checks the root, `/health`, `/api/setup/status` and `/release.json` from the same
origin, fetches every manifest-listed asset as bounded binary evidence, validates each
byte count and SHA-256 hash plus health/manifest revision equality, rejects redirects
that end at an unreviewed origin or path, and emits machine-readable JSON with exit
status `0` or `1`. `scripts/verify-release.test.ts` exercises the command against a
local HTTP fixture, including asset byte/hash mismatch, revision mismatch and
redirect-path failures. A local
fixture pass remains source/tooling evidence; it does not replace the selected public
origin's two independent read-only probes, deployed revision, monitoring or rollback
evidence. A local build or a stale cached asset is not deployment evidence.

For scheduler and incident-sink handoff, `npm run check:availability` wraps the same
verifier with a bounded per-request timeout and emits one sanitized JSON event. A
healthy release returns `status: "healthy"` with the verified revision, file count and
check booleans; any verifier failure or timeout returns `status: "degraded"` with a
stable code and exits `1`. Invalid command options exit `2`. The command never sends
an alert, writes remote state or includes response bodies, credentials or transport
details. The exported `buildAvailabilityAlert`/`deliverAvailabilityAlert` boundary
adds a fixed-message degraded/recovered event, requires an explicit HTTPS host
allowlist, rejects credentials/query strings/fragments and redirects, bounds delivery
time, and cancels the sink response body. An Operations owner can connect it to the
approved alert destination without changing application behavior:

```bash
npm run check:availability -- <public-origin> \
  --expected-revision <commit> \
  --timeout-ms 15000 \
  --target erp-public
```

The canonical scheduler handoff is `npm run check:availability-alert`. It emits the
same fixed-message event and performs a delivery only when
`ERP_AVAILABILITY_ALERT_ENDPOINT` and the comma-separated
`ERP_AVAILABILITY_ALERT_ALLOWED_HOSTS` environment value are present. Optional
`ERP_AVAILABILITY_ALERT_AUTHORIZATION` and
`ERP_AVAILABILITY_ALERT_TIMEOUT_MS` values stay in the process environment and are
never included in command output. Missing or invalid delivery configuration fails
closed; without an endpoint the command is an explicit dry-run. A successful health
check still returns exit `1` when the release is degraded, while a delivery
configuration or sink failure returns exit `2` for an otherwise healthy release.

```bash
ERP_AVAILABILITY_ALERT_ENDPOINT='https://alerts.example.test/events' \
ERP_AVAILABILITY_ALERT_ALLOWED_HOSTS='alerts.example.test' \
ERP_AVAILABILITY_ALERT_TIMEOUT_MS=15000 \
npm run check:availability-alert -- <public-origin> \
  --expected-revision <commit> --target erp-public
```

`scripts/check-availability.test.ts` covers healthy/degraded verification, the bounded
timeout path, unexpected-error message redaction, invalid-option redaction, endpoint
allowlisting, credential/query rejection, redirect/error response cleanup and bounded
alert-delivery timeout (13 tests). `scripts/check-availability-alert.test.ts` covers
the canonical dry-run, allowlisted delivery, missing allowlist, sink rejection,
bounded timeout and CLI redaction. These are source-controlled delivery contracts;
an approved sink, responder and exercised production alert remain TASK-199 acceptance
evidence.

### Worker telemetry source boundary

`src/worker/telemetry.ts` provides a read-only structured queue snapshot for `npm run
worker` and `npm run worker:calendar`. Every 60 seconds by default, each process emits
one `erp.worker.telemetry` JSON record with pending, ready, in-flight, attempted/retrying,
failed, dead-letter and oldest-pending-age values. The primary worker covers auth/document
outbox, reporting, tax-evidence, document scan/extraction and calendar/reminder queues;
the dedicated calendar worker covers its three calendar/reminder queues. Set
`WORKER_TELEMETRY_POLL_MS` to change the interval, subject to a 10-second minimum.
When an Operations/database owner has approved a per-statement budget, set
`WORKER_TELEMETRY_QUERY_TIMEOUT_MS` to a positive millisecond value; the worker
clamps it to 1–120,000 ms and applies it with PostgreSQL `SET LOCAL` inside each
telemetry transaction. Leaving it unset preserves the current no-timeout behavior.
Each snapshot also records `queryDurationMs`, the wall-clock duration of its aggregate
queue read. This measurement supports later representative-volume budget evidence; it
does not define an SLO, alert threshold or production acceptance by itself.

For a bounded, secret-free handoff check, pipe captured NDJSON records through
`npm run check:worker-telemetry`. It validates only the aggregate snapshot shape and
queue predicates. Supply an Operations/database-owner-approved threshold explicitly
with `--max-query-ms`; without that option the command deliberately performs no
performance judgment. See [SCALABILITY.md](SCALABILITY.md#11-worker-telemetry-and-operational-handoff)
for the evidence and recovery handoff procedure.

The snapshot is deliberately aggregate-only: it contains no tenant identifiers, queue
payloads, credentials, lock owners or raw transport errors. Reporting, document and
calendar reads run under the same transaction-local worker flags used by the processing
commands; `outbox_event` remains a separately restricted operational table. This is a
source-level observability primitive, not production proof. Both worker entry points
invoke a single-flight, non-blocking emitter before processing work, so a slow telemetry
query does not delay the business tick. Queue-specific `ready` and active `inFlight`
predicates mirror the worker claim boundaries for leases, document processing statuses,
report attempts, enabled calendar connections and reminder due time. The aggregate queries still scan each queue
without a top-level row filter. TASK-201 must prove query plans and a bounded budget at
representative volume, then connect an operational sink, alert thresholds/ownership,
exercised recovery, backup integrity/restore timing and capacity/failover runbooks.

### Platform switch-scroll hotfix evidence (2026-08-13)

Commits `e411931` and `9bcdb50` were released through the application-only path. The
hotfix anchors visually hidden entitlement inputs inside their switch labels, locks
document-level scrolling only while the authenticated Platform workspace is active and
advances the PWA cache/update contract to v262. No migration, seed, reset or volume
operation ran. Before and after release the production counts remained 99 migration
journal entries, one Platform principal, one Master, two Companies and three tenant
users. Local and public health plus the public root returned HTTP 200, and all Compose
application services were healthy.

An authenticated production check scrolled the internal workspace body to the final
`Expenses & Tax` row and toggled its Master switch without saving. Before and after the
click, `window.scrollY` and root overflow remained zero and the 80vh shell top stayed at
87.203125 px; Reset restored the unsaved value. The browser reported no console errors.
This is UI containment evidence only: no entitlement PATCH was sent.

TASK-195 closes the source/deployment role gap. `production-rls.sql` is now paired with
explicit API and worker roles (`NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE`), a
profiled migration owner, and a current Platform Company context established before
the first FORCE-RLS write. Disposable PostgreSQL HTTP integrations pass bootstrap →
Master → Company, hidden actor/session lifecycle and cross-tenant denial. This is not
production revision or CI evidence; TASK-199/TASK-203/TASK-209 remain release gates.
The current-HEAD PostgreSQL gate was rerun on 2026-09-08 in a temporary PostgreSQL 16
container and passed both `postgresSecurity.integration.test.ts` and
`platformProvisioning.postgres.integration.test.ts` (2 files / 2 tests). The test
database was removed after verification; no production database or deployment was
changed.

Current TASK-175 evidence (2026-08-10): a disposable PostgreSQL 16 database passed
`POSTGRES_URL=... npm run demo` (cross-engine parity and exactly-one-winner stock
concurrency) and `npm run test:postgres` (non-superuser RLS/security integration). The
temporary database was removed after verification. The target database was backed up
to `output/production-backup-20260810/erp-before-0089.dump`, migrations 0084–0089 were
applied with `CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh`, production RLS was
re-applied, and `./deploy/release.sh` completed through the existing Cloudflare tunnel.
Post-release verification confirmed 90 journal entries, 219 forced-RLS tenant
tables/policies, zero active Superadmin flags/assignments, healthy Compose services,
public `/health` 200, public root 200 and unauthenticated session 401.

Before a release, the current authorization/schema gates are:

```bash
npm run check:permissions
npm run check:demo-schema
npm run check:drift
npm run typecheck && npm run typecheck:web && npm run lint
npx vitest run src/api/permissionMatrix.integration.test.ts
npm run audit:access-matrix
npm run test:e2e:platform-workspace-layout
npm run test:e2e:platform-workspace-demo-autofill
```

The access-matrix checks are regression evidence for the current route/module/permission
catalog. TASK-174 completes authorization-version invalidation: browser API requests
carry the active Company version, stale snapshots fail closed with
`authorization_state_stale` and recover only through the session endpoint, while server
permission, scope and workflow decisions remain current-row evaluations. Unknown
business-module keys fail closed; authenticated `account/*` services are explicitly
non-module-gated but still permission-protected. `./deploy/release.sh` is application-only;
`CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh` is the separate, reviewed schema-change
operation. After the purchase-requisition adapter was aligned, serial `npm run build:demo`,
`npm run audit:access-matrix`, full Vitest, full i18n and desktop/mobile smoke pass.
These repository gates and the deployment evidence above are separate from the remaining
TASK-017 physical-device acceptance.

---

## 1. Production — Docker Compose

### Services

```yaml
# docker-compose.yml (reference shape — see repo root for the real file)
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_DB: erp
      POSTGRES_USER: ${DB_USER}
      POSTGRES_PASSWORD: ${DB_PASSWORD}
      DB_API_USER: ${DB_API_USER}
      DB_API_PASSWORD: ${DB_API_PASSWORD}
      DB_WORKER_USER: ${DB_WORKER_USER}
      DB_WORKER_PASSWORD: ${DB_WORKER_PASSWORD}
    volumes:
      - pgdata:/var/lib/postgresql/data
      - ./deploy/db-init:/docker-entrypoint-initdb.d   # runs on empty volume
    ports: ["5432:5432"]
    shm_size: "1gb"                              # large joins/sorts need shared memory

  api:
    build: ./api
    environment:
      DATABASE_URL: ${API_DATABASE_URL}
    depends_on: [db]
    ports: ["3000:3000"]

  web:
    build:
      context: .
      args:
        VITE_DATA_MODE: api
        VITE_PLATFORM_DEMO_AUTOFILL: ${VITE_PLATFORM_DEMO_AUTOFILL:-false}
    ports: ["8080:80"]
    depends_on: [api]

volumes:
  pgdata:
```

This shape is a target contract. The repository must include real Docker assets before
production is considered supported:

- `docker-compose.yml`
- `docker-compose.production.yml` (private DB/API production overlay)
- API Dockerfile
- web Dockerfile or static web image build
- Postgres volume and init directory
- health checks for `web`, `api`, and `db`
- an always-on `calendar-worker` for appointment reminders and optional one-way calendar delivery
- separate application-release and migration scripts

### First-run setup — ONE command

```bash
make setup             # local: creates .env, starts services, waits for DB, migrates
make setup-production  # client server: same first install, only web is published
```

`make setup` runs [`scripts/setup.sh`](../scripts/setup.sh), which is idempotent (safe to
re-run), creates the schema and prints the app/API/DB URLs when done. It does **not** load
demo rows by default. `make help` lists every target (`up`, `down`, `release`, `logs`,
`migrate`, `seed`, `reset`, `psql`, …).

[Setup](../scripts/setup.sh) applies migrations through the profiled migrator using
the migration credential. Use `make setup` to preserve the migration/runtime role boundary. Load sample data only into an explicitly disposable
environment using the [Demo seed instructions](../README.md#quick-start).

> ⚠️ **Init scripts only run once.** Anything in `/docker-entrypoint-initdb.d/` runs
> **only on the first boot with an empty `pgdata` volume**. For intentional demo data,
> use `make seed` against a disposable database. `make reset` wipes the volume and is
> destructive; it is not a production update mechanism.

### Connecting to an already-provisioned external database

```bash
make setup-interactive     # scripts/setup.sh --interactive
# For a client server, use the hardened overlay from the first boot:
make setup-production      # scripts/setup.sh --production --interactive
```

By default `make setup` provisions the bundled `db` container for local use. If you
already run a managed PostgreSQL instance (RDS, Cloud SQL, Supabase, a shared on-prem
server, …), `make setup-production` walks through it instead of hand-editing `.env`
and keeps the API private on the Compose network. `make setup-interactive` is the
convenient local/base-Compose variant:

1. Choose **[2] already-provisioned external database** and paste its
   `postgres://user:pass@host:port/db` connection string (validated by prefix before
   continuing).
2. Answer (or leave blank to auto-generate) `ERP_TOKEN_ENCRYPTION_KEY` /
   `ERP_PUBLIC_URL`, same as the bundled path. The first-run web setup is tokenless
   when the database has no tenant data.
3. The script never starts or waits on the bundled `db` service
   (`docker compose up -d api web calendar-worker --no-deps`) and proves readiness by
   retrying the profiled `migrator` service against your configured migration URL
   instead of running migrations through the API runtime role.

This first-install path intentionally applies the committed migrations to the selected
database. Take a backup and use a staging copy first when the external database already
contains client data. It is not the command to use for routine source-code releases.

`ERP_PUBLIC_URL` is also the public mount contract for API builds. A root URL keeps
the application at `/`; a URL such as `https://gmb01.xyz/erp` builds `/erp/` asset and
API paths, then generates nginx's one-time `/erp/` to root rewrite for the private
Compose network. The build rejects credentials, query strings and fragments. This
source-level mapping does not prove that a Cloudflare tunnel or remote origin is live.

This only takes effect the first time — once `.env` exists, `make setup`,
`make setup-interactive`, and `make setup-production` leave it untouched. To switch an
*existing* deployment onto an external database later, set the explicit
`API_DATABASE_URL`, `WORKER_DATABASE_URL` and `MIGRATION_DATABASE_URL` values in `.env`
(or the legacy `DATABASE_URL` fallback), provision the two runtime roles with
`deploy/provision-runtime-roles.sh`, and use the production overlay when starting the
application containers.

### Updating source code without replacing the database

The normal client-server release is application-only:

```bash
make release                 # rebuild/restart web + api + calendar-worker; no migration, no seed
# or: ./deploy/release.sh
```

The production overlay keeps PostgreSQL and the document-storage volume in place and
removes the DB/API host ports. `deploy/release.sh` checks `/health` from inside the web
container through the nginx-to-api Compose-network path, so the release gate does not
depend on a published `WEB_PORT`. The release script never calls `docker compose down -v`,
never runs `npm run migrate`, and never runs the seed. A source-only change therefore
does not alter existing rows or schema. Keep `COMPOSE_PROJECT_NAME=erp-system` stable in
`.env` so the named volume namespace remains stable even if the checkout path changes.

For an application-only rollback, first review the previous immutable image
references and run the no-Docker plan check. Each reference must be pinned to an
`@sha256:<64-hex>` digest so the reviewed application revision cannot move under a
mutable tag:

```bash
./deploy/rollback-release.sh --plan \
  --api-image <previous-api-image> \
  --web-image <previous-web-image> \
  --calendar-worker-image <previous-calendar-worker-image>
```

After an approved backup and incident decision, execute the same rollback with
`CONFIRM_RELEASE_ROLLBACK=YES` and the three `ERP_ROLLBACK_*_IMAGE` values. The helper
validates each local digest-pinned image, writes a temporary mode-0600 Compose override, recreates
only `api`, `web` and `calendar-worker`, and checks the private `web -> nginx -> api
/health` path. It never runs migrations, seeds data, deletes containers outside those
three services or removes PostgreSQL/document volumes. A successful command proves the
selected application images are healthy on that host; it is not by itself evidence of a
reviewed production incident, alert delivery, RPO/RTO or a completed rollback drill.

The `calendar-worker` is part of the application release and does not own the database
schema. It always processes durable Staff Calendar reminders; external delivery is
enabled only when `CALENDAR_OUTBOUND_URL` is configured. `CALENDAR_OUTBOUND_TOKEN` and
`CALENDAR_OUTBOUND_TIMEOUT_MS` stay server-side. HR Staff Calendar connection records
contain only a provider label and calendar reference; connector credentials are
deployment-managed and are never returned to the browser. Appointment recurrence and
reminder jobs are bounded to a 93-day look-ahead and are safe to retry by their unique
tenant-scoped event keys.

Migrations through **0103** are additive schema changes for appointment automation,
the platform support control plane, assignment-scoped authorization and reasoned
user-level permission overrides, Company Receipts, platform entitlement and first-run
Platform provisioning, governed tax facts, Receipt Pack governance and Company timezone facts.
Apply all committed migrations explicitly before the application release,
then re-apply the production-only RLS script so the calendar worker receives only its
allow-listed queue/source tables and the API database role keeps platform/security
tables behind its separately restricted service boundary:

```bash
CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh
docker compose -f docker-compose.yml -f docker-compose.production.yml \
  exec -T db sh -lc 'psql -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/sql/production-rls.sql
./deploy/release.sh
```

This sequence does not delete or reseed existing employee, leave or appointment data.

Do not promise that every future feature can avoid database work: code that requires a
new table/column needs a schema migration. Use an expand/contract release:

1. Back up the client database and test the migration against a staging copy.
2. Make the migration backward-compatible (add nullable/table/index first; do not drop or
   rename data in the same release).
3. Apply it only when explicitly approved:
   `CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh`.
4. Run `make release` with code that supports the old and new shape, then backfill or
   remove legacy columns in a later reviewed release.

`deploy/migrate.sh` is the only deployment entry point that changes database schema. It
does not create backups because an 800 GB PostgreSQL backup should use the client's
physical backup/WAL/PITR tooling, not an application container.

### EPIC-065 first-run release and authorized reset runbook

The order below is mandatory for the current release and is intentionally separate from
`make reset` (which is too broad for production):

1. Build/test/commit the scoped implementation, push the branch and wait for CI.
2. Create a fresh pre-deploy backup, apply migrations through 0103 with
   `CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh`, re-apply
   `deploy/sql/production-rls.sql`, and run the application release. Verify existing
   records remain usable, `/health` is 200 and public Platform bootstrap is rejected on
   the non-empty database.
3. Before deleting anything, create a UTC-timestamped PostgreSQL custom-format dump and
   document-storage tar archive. Validate `pg_restore --list` and perform one isolated
   restore rehearsal; retain the earlier `pre-reset-20260812T000401Z` backup as an
   additional recovery point.
4. Stop the ERP Compose stack and inspect Docker project labels/volume mounts. Delete
   **only** `erp-system_pgdata` and `erp-system_document_storage`; never run a broad
   volume prune. Recreate services, apply all migrations and production RLS, and do not
   run seed.
5. Verify the tables are empty but schema/RLS are intact, document storage is empty,
   `/health` and the public root are 200, `/api/setup/status` reports
   `requiresPlatformBootstrap: true`, and the page shows Create Platform Superadmin.
   Stop there: do not create the real account on the user's behalf.

The reset is destructive and recoverable only through the validated backups. The public
bootstrap's first-caller takeover window is accepted until the operator completes the
first registration. Platform Superadmin remains password-only/no-MFA for v1; TASK-193
email reset is blocked while `SMTP_HOST` is empty.

## Migration 0099 / EPIC-067 release hold

Migration 0099 and application source for Platform tenant administration are generated
but **not approved for production release**. Do not apply 0099 until TASK-195's
explicit NOSUPERUSER/NOBYPASSRLS runtime-role and FORCE RLS proof, TASK-206's hidden-
actor/session evidence, and TASK-203's CI execution gate are complete.

The eventual release is backup + migration 0099 + production RLS reapplication +
application rollout only: no reset, seed or volume deletion. Pre/post counts and exact
revision must be recorded. Production smoke is read-only: verify separate Admin/Employee
entry, MAC-effective session projection, persistent banner/scope/expiry and Return; do
not unlock or perform sensitive business mutation. TASK-209 owns the final evidence.

### TASK-192 completion evidence (2026-08-12 UTC)

The existing stack was migrated/released first and verified with migration journal 99,
Master 1, Company 1, app users 3, employees 18, audit rows 207, health/root 200,
legacy setup `410 legacy_setup_disabled` and non-empty public bootstrap
`409 already_initialized`. Restore points are
`output/pre-deploy-20260812T064439Z` and `output/post-deploy-20260812T065602Z`;
the latter has a PostgreSQL custom dump, 2,867-line `pg_restore --list`, document-storage
archive and isolated PostgreSQL restore counts Master 1 / Company 1 / app users 3. The
earlier `output/pre-reset-20260812T000401Z` recovery point remains retained.

Compose was stopped, labels were rechecked, and only `erp-system_pgdata` and
`erp-system_document_storage` were removed. The recreated stack ran migrations and
production RLS without seed. Final proof: 249 public tables, 221 forced-RLS tables,
zero non-migration rows, zero document-storage entries, healthy services, local/public
health and root 200, and setup status
`requiresPlatformBootstrap:true, hasPlatformAdmin:false, hasMaster:false,
hasCompany:false, hasTenantAdmin:false`. Desktop and 375px public browser checks had no
console errors or overflow and showed Create Platform Superadmin. No real account was
created. Source CI run `31570902479` passed all four Vitest shards; the later docs-only
push run `31573438483` was blocked before any job started by the same GitHub Actions
account-billing limitation, so neither run is represented as a full CI gate pass.

### Platform Demo quick-setup application release (2026-08-12 UTC)

Commit `4d1b7d7` was pushed to `main` and released with `./deploy/release.sh`. The release
rebuilt/restarted only `api`, `web` and `calendar-worker`; it did not migrate, seed, clear
PostgreSQL or touch document storage. Compose/local and public checks returned health 200,
and the served HTML contains `__ERP_PLATFORM_DEMO_AUTOFILL__='true'` plus the versioned
quick-setup assets. The live setup status is source-verified as
`hasPlatformAdmin:true`, `hasMaster:true`, `hasCompany:false`, `hasTenantAdmin:false` and
`requiresPlatformBootstrap:false`, so the demo opens in the existing-Master/no-Company
continuation stage. The public sample credentials remain Demo-only and must be disabled
(`VITE_PLATFORM_DEMO_AUTOFILL=false`) before any real customer release.

### Second authorized reset and first-run handoff (2026-08-12T094234Z UTC)

The user requested a second complete reset after the Demo quick-setup release. Before
deletion, `output/pre-reset-20260812T094234Z/erp-before-reset.dump` was created in
PostgreSQL custom format and validated with a 2,867-entry `pg_restore --list`; an
isolated PostgreSQL 16 restore passed with Master 1 / Company 0 / Platform principal 1 /
app users 0 / audit rows 2 / migration rows 99. The accompanying
`document-storage-before-reset.tar.gz` was readable and contained no document files.

The Compose stack was stopped, project labels and mount points were rechecked, and only
`erp-system_pgdata` and `erp-system_document_storage` were removed. The stack was
recreated without seed, migrations through 0098 were applied with the guarded migration
script, and `deploy/sql/production-rls.sql` was reapplied. Final proof is recorded under
`output/post-reset-20260812T094234Z/`: 249 public tables, 221 forced-RLS tables, zero
public rows, migration journal 99, Master/Company/Platform principal/app user/audit all
zero, and zero document-storage files. Local and public health/root return 200; the old
anonymous setup endpoint returns 410; and `/api/setup/status` returns
`requiresPlatformBootstrap:true` with all foundation counts false. After a reload, the
public browser visibly shows Create Platform Superadmin with the Demo-only sample values.
No account was created by this reset. The hosted Demo flag remains enabled for this
handoff and must be set to `false` before any real customer deployment.

### Platform provisioning-progress application release (2026-08-13)

Commit `a5f1a3b` was pushed to `main` and released with `./deploy/release.sh`. This was an
application-only release: only `api`, `web` and `calendar-worker` were rebuilt/replaced;
no migration, seed, database reset or volume operation ran. Read-only PostgreSQL counts
were identical before and after release: migration journal 99, Platform principal 1,
Master 1, Company 2 and tenant users 3. Public `/health` and `/` returned 200 and the
served HTML referenced `platform-progress-v1` assets.

The authenticated live browser at 1255×872 showed `Platform tenant control` with no
completed provisioning-progress DOM, no automatic Company form/action bar, a visible
Master/Company toolbar and `+ Create Company`; the shell measured 80vh with zero document
overflow. At 390×844, the shell used the available mobile viewport, the toolbar collapsed
to one column, the Company trigger retained a 44px touch target, the body remained the
internal scroll region and there was no horizontal overflow or console error. The
production counts and existing Companies were not changed by smoke testing.

GitHub Actions run `31672873423` is not test evidence: all four Vitest shards failed with
zero steps because recent account payments failed or the spending limit must be raised,
and the aggregate job was skipped. Local gates for this commit passed both typechecks,
lint, permission registry, API and Demo builds, isolated Platform layout/autofill E2E,
the full 129-route desktop/mobile screen audit and the workspace audit.

### Platform entitlement-control application release (2026-08-13)

Commits `21a5579` and `746fa52` were pushed to `main` and released with
`./deploy/release.sh`. The release rebuilt/replaced only `api`, `web` and
`calendar-worker`; no migration, seed, reset or volume operation ran. Read-only
PostgreSQL counts remained migration journal 99, Platform principal 1, Master 1,
Company 2 and tenant users 3. Local/public health and public root returned 200, and the
served HTML references the `platform-entitlements-v2` assets.

The authenticated desktop smoke measured a 1,112px full-width Module access workspace,
zero table/document horizontal overflow and a visible Action column. At 390×844 the
Company rows rendered as cards, switches retained 44px touch height, both tab labels
used normal wrapping without clipping and document overflow remained zero. The smoke
sent zero entitlement PATCH requests and signed out afterward; the only console network
messages were expected unauthenticated 401 realm probes during initial login discovery,
with no page exception. Local gates passed both typechecks, lint, API and Demo builds,
the focused Platform authorization integration test, isolated autofill/layout E2E,
permission registry, 129-route screen audit, workspace audit and `git diff --check`.

GitHub Actions runs `31676576720` and `31677057551` are not test evidence. In the final
run all four Vitest jobs failed before executing any step, and GitHub's annotation states
that recent account payments failed or the spending limit must be increased; the
aggregate job was skipped.

### Auto-creating the database

PostgreSQL's official image auto-creates the database named by `POSTGRES_DB` on first
boot, then runs every `*.sql` / `*.sh` in `/docker-entrypoint-initdb.d/` in alphabetical
order. Put extension setup and base roles there:

```sql
-- db/init/00-extensions.sql
CREATE EXTENSION IF NOT EXISTS pg_stat_statements;
-- CREATE EXTENSION IF NOT EXISTS pg_partman;   -- if used for partition management
```

Schema itself is applied by Drizzle migrations (`npm run migrate`), not the init script,
so demo and production stay in lockstep.

### Runtime database roles (TASK-195)

`DB_USER`/`DB_PASSWORD` identify the bundled PostgreSQL bootstrap and migration owner;
they are not the credentials used by the running API or workers. Compose creates
`DB_API_USER`/`DB_API_PASSWORD` and `DB_WORKER_USER`/`DB_WORKER_PASSWORD` through
`deploy/sql/runtime-roles.sql`. The API receives `API_DATABASE_URL` (or its generated
runtime URL), while the email/report/document/calendar workers receive
`WORKER_DATABASE_URL`. The profiled `migrator` service alone receives
`MIGRATION_DATABASE_URL` (or the bundled owner URL).

The runtime roles have table DML needed by the application, no schema/role/database
administration, and `NOBYPASSRLS`; worker deletion is limited to maintenance and queue
tables. `production-rls.sql` remains the tenant boundary. A fresh database runs the
role script during PostgreSQL initialization; `scripts/setup.sh` reruns it for an
existing bundled volume. For an external database, provision roles as the database
owner before starting services:

```bash
DATABASE_ADMIN_URL='postgresql://<migration-owner>@<host>:5432/<db>' \
DB_API_PASSWORD='<api-secret>' \
DB_WORKER_PASSWORD='<worker-secret>' \
./deploy/provision-runtime-roles.sh
DATABASE_ADMIN_URL='postgresql://<migration-owner>@<host>:5432/<db>' \
./deploy/verify-runtime-roles.sh
```

The commands print role names and flags only; do not put credentials in tracked files.
The migration path remains guarded by `CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh`.
Rollback is the existing release procedure: stop application containers, restore the
previous image/configuration or database backup as appropriate, and rerun the role
verification. Runtime-role provisioning is idempotent and does not alter tenant data;
schema rollback still requires the reviewed backup/restore procedure and is never
performed with `make reset` on a client database.

### Production-only RLS migration

Row Level Security is **not** part of the shared schema (it would be bypassed in the
PGlite demo — see [MULTI_TENANCY.md](MULTI_TENANCY.md#3-isolation-model--app-level-first-rls-as-prod-defense-in-depth)).
Apply it as a **production-only** step after the shared migrations:

```bash
psql "$MIGRATION_DATABASE_URL" -f deploy/sql/production-rls.sql   # enables + FORCEs RLS policies
```

This keeps tenant isolation enforced at the database level in production while the
ordered Drizzle migration chain remains portable to PGlite.

### Optional single-node document filesystem

Document content uses PostgreSQL `bytea` by default and needs no extra configuration.
For a deliberately single-node deployment, set
`DOCUMENT_STORAGE_FS_ROOT=/var/lib/erp-documents`. The bundled Compose stack mounts
the named `document_storage` volume there for both API and worker services. Back up
that volume together with PostgreSQL: the files contain only content, while PostgreSQL
remains authoritative for tenant ownership, version, SHA-256, MIME, size, retention,
legal hold and the opaque relative locator. Do not enable this backend behind multiple
API/worker nodes unless the path is replaced by shared durable storage in a future
provider.

---

## 2. PostgreSQL tuning (100–800 GB)

Set in `postgresql.conf` or via Compose `command:` flags. Starting points for a server
with, say, 32 GB RAM (tune to the actual host):

| Setting | Guidance |
| --- | --- |
| `shared_buffers` | ~25% of RAM |
| `effective_cache_size` | ~50–75% of RAM |
| `work_mem` | Per-sort; modest globally, raised per-session for heavy reports |
| `maintenance_work_mem` | High (1–2 GB) — speeds index builds / vacuum on big tables |
| `max_connections` | Keep modest; use **PgBouncer** for concurrency |
| `autovacuum_*` | Tuned aggressively for big tables — see [SCALABILITY.md](SCALABILITY.md#6-vacuum--bloat-management) |
| `wal_compression` | `on` — reduces WAL volume at scale |

Connection pooling (PgBouncer) and read replicas are described in
[SCALABILITY.md](SCALABILITY.md#5-connection-pooling).

---

## 3. Backups at scale — see IMPORT_EXPORT.md

At 800 GB, `pg_dump` through the app is **not** a backup strategy. Use physical backups
(`pg_basebackup` / snapshots) + WAL archiving for point-in-time recovery. Full detail in
[IMPORT_EXPORT.md](IMPORT_EXPORT.md#b-admin-level-database-backup--restore).

---

## 4. Demo — GitHub Pages

### Build

```bash
npm run build:demo            # VITE_DATA_MODE=demo → web/dist/
```

The GitHub Pages demo is static only. It must not require Docker, the API container,
PostgreSQL, or any private environment variable.
It also includes the PWA shell (`manifest.webmanifest`, `sw.js`, icons, safe-area CSS,
and automatic service-worker updates). See [PWA.md](PWA.md).

The repository includes `.github/workflows/deploy-pages.yml` as the reproducible Pages
workflow. It builds the static PGlite Demo and publishes only the `web/dist/` artifact;
it does not publish the Node API, PostgreSQL data, `.env` files or production secrets.

### Vite config requirements (Pages-specific)

The Pages workflow sets `GITHUB_PAGES=true`. [Vite configuration](../web/vite.config.ts)
derives the asset base from the current repository name in `GITHUB_REPOSITORY`.
The workflow also copies `index.html` to `404.html` for SPA fallback. On another
static host, build and serve the bundle with the asset base for that host.

### CI/CD — Pages workflow

For the normal same-repository Pages deploy, use the checked-in workflow:

```yaml
# .github/workflows/deploy-pages.yml
permissions:
  contents: read
  pages: write
  id-token: write
```

It uses GitHub's official Pages actions:

- `actions/configure-pages`
- `actions/upload-pages-artifact`
- `actions/deploy-pages`

GitHub setup is:

1. Push the workflow to `main`.
2. Open repository **Settings → Pages**.
3. Set **Build and deployment → Source** to **GitHub Actions**.
4. Run the workflow or push to `main`.

No PAT is required for same-repository Pages deployment. Verify the workflow run and
the published URL after each release.

### Authorization registry CI gate (TASK-171)

Every release must run `npm run check:permissions` before building or deploying. The
gate validates application permission literals, role templates, compatibility mappings,
resource/action metadata and canonical route projections. The command reports
counts from the current source. This
gate complements, but does not replace, the completed database cutover and browser
authorization-version invalidation paths or the operational platform-identity bootstrap.
Apply all committed migrations required by the target revision before a release; migration 0088
provides the freshness marker, 0089 makes the legacy Superadmin flag inert, and 0094–0098
provide the platform-entitlement, canonical Company Receipt and Platform provisioning
contracts; 0099–0103 provide the hidden Platform actor, governed tax, Receipt Pack
governance and bounded document-processing contracts.

---

## 5. Environment summary

| Variable | Mode | Purpose |
| --- | --- | --- |
| `VITE_DATA_MODE` | both | `demo` (PGlite) or `api` (Node+Postgres) |
| `VITE_PLATFORM_DEMO_AUTOFILL` | web build | `true` only for the explicitly hosted API demo; keep `false` for real customers |
| `API_DATABASE_URL` | production | Non-superuser/non-BYPASSRLS API connection string |
| `WORKER_DATABASE_URL` | production | Non-superuser/non-BYPASSRLS worker connection string |
| `MIGRATION_DATABASE_URL` | migration | Database-owner connection used only by the profiled migrator |
| `DATABASE_URL` | compatibility | Legacy external connection fallback for API/worker/migrator; prefer the explicit URLs |
| `DB_USER` / `DB_PASSWORD` | bundled production | PostgreSQL bootstrap/migration-owner credentials, never runtime API/worker credentials |
| `DB_API_*` / `DB_WORKER_*` | bundled production | Runtime role names/passwords provisioned by the database init script |
| `OUTBOX_MAX_ATTEMPTS` | worker | Optional auth-email automatic retry cap; defaults to 5 and is clamped to 1–20 |
| `COMPOSE_PROJECT_NAME` | production | Stable namespace for named volumes |

Never commit `.env`. See `.env.example`.

## 6. Deployment readiness checklist

Demo is ready when:

- GitHub Actions can build the frontend and publish `web/dist`.
- the published page boots with PGlite and seed data.
- refresh/deep-link behavior works on GitHub Pages.
- no production credentials or customer data are bundled.

Production is ready when:

- `docker compose up -d` starts `web`, `api`, and `db`.
- `make release` replaces only application containers and passes the `/health` readiness
  check, including a real `SELECT 1` against PostgreSQL.
- API migrations apply successfully against PostgreSQL.
- first-run production setup shows Platform Superadmin registration on a truly empty
  database, then Platform workspace creates the Master, Company, Master Admin and
  Company Owner with tax rules and base chart of accounts; the retired anonymous tenant
  setup endpoint returns 410.
- stock and finance writes run through the API, not directly from the browser.
- PostgreSQL transaction/concurrency tests pass, including no stock over-sell.
- API and workers use explicit non-superuser/non-BYPASSRLS runtime roles, and current
  Platform bootstrap/Master/Company provisioning passes under FORCE RLS (TASK-195
  source/disposable proof complete; run `deploy/verify-runtime-roles.sh` on the target).
- the deployed commit and web asset hashes are recorded; public probes and CI are current
  rather than historical or zero-step infrastructure failures.

## Staff Calendar worker deployment

Migration 0083 adds durable appointment reminder and outbound calendar queues. After
backup and staging proof, production deployment must:

1. run the explicit guarded migration command;
2. re-apply the production RLS script so the new tables and narrow calendar-worker
   policies are present;
3. deploy/restart the API and resident calendar worker;
4. verify health and one idempotent reminder/outbound retry path;
5. confirm the worker cannot read unrelated tenant business tables.

Do not deploy only the application containers when committed migrations through 0103 have
not been applied; the source code cannot safely invent missing tables at runtime.


## Receipt assistant opt-in

The API service passes the Receipt assistant settings from `.env.example` through
Compose to `receiptAssistantOptionsFromEnvironment`. Default activation is false;
credential presence does not activate calls. Review
[AI_PROVIDERS.md](AI_PROVIDERS.md#receipt-assistant-runtime-connection--2026-09-09)
for the required Agent key, explicit pricing/output cap, Company data policy and
run budget. Use the authenticated Company integration API to configure encrypted
provider credentials; never place provider keys in browser settings or `VITE_*`.
Only the fixed global OpenAI Responses GPT-4.1 mini snapshot is supported by this
pilot adapter. Keep the switch off until account/model/data/spend authorization
is recorded. These local source changes are not a deployment or live-model proof.
