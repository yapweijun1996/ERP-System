# Multi-Tenancy

The ERP is multi-tenant with a **three-level hierarchy**. Every business row is scoped by
two keys (`master_fn`, `company_fn`); users are the third level.

```
master_fn          group / holding / franchise master   (top tenant)
   └── company_fn   legal entity in one country (SG or MY)
          └── user_id   a person who logs in
```

This mirrors the proven scope model already used in the KB-API
(`master_fn` / `company_fn` / user) and the production Globe3 ERP. We reuse it
deliberately rather than inventing a new one.

## 1. Canonical column names (single source of truth)

| Column | Level | On which tables | Notes |
| --- | --- | --- | --- |
| `master_fn` | Master/group | **every business table** | Top isolation boundary |
| `company_fn` | Company/legal entity | **every business table** | One company = one country entity |
| `user_id` | User | `app_user`, audit, ownership | The acting person |

> ⚠️ **Naming is fixed.** Earlier drafts used `company_id`; the canonical key is now
> `company_fn`, and a `master_fn` level sits above it. All docs and schema use these
> names. Do not reintroduce `company_id`.

## 2. What "company" means here

A **company (`company_fn`) is a legal entity in one country.** Multiple companies
under the same Master can share a country. A group operating in both
Singapore and Malaysia has (at least) two companies under one master:

```
master_fn = ACME-GROUP
  ├── company_fn = ACME-SG   country=SG  currency=SGD  tax=GST
  └── company_fn = ACME-MY   country=MY  currency=MYR  tax=SST
```

Country, currency, and tax regime are **attributes of the company**, which is how the
same codebase serves Singapore and Malaysia simultaneously. See
[LOCALIZATION.md](LOCALIZATION.md).

## 3. Isolation model — app-level first, RLS as prod defense-in-depth

This is the key decision (and it interacts with the dual-mode architecture):

### Layer 1 — application scoping (BOTH modes, always)
Every query is filtered in the data-access layer by `master_fn` + `company_fn`, taken
from the **authenticated session, never from client input**:

```sql
WHERE master_fn = $session_master
  AND company_fn = $session_company
  AND ...
```

This is the **portable** isolation: it behaves identically in the PGlite demo and in
production PostgreSQL. It is mandatory and is the primary guarantee.

### Layer 2 — PostgreSQL Row Level Security (PRODUCTION ONLY)
[RLS](https://aws.amazon.com/blogs/database/multi-tenant-data-isolation-with-postgresql-row-level-security/)
adds defense-in-depth at the database level, so even a buggy query cannot leak across
tenants.

> ⚠️ **RLS is NOT in the shared schema.** It lives in a **production-only migration**,
> because:
> - PGlite (demo) runs as a single owner connection; Postgres **bypasses RLS for the
>   table owner** unless `FORCE ROW LEVEL SECURITY` is set, so an RLS policy would be
>   silently bypassed in the demo and the demo would behave differently from prod.
> - RLS is a production trust overlay rather than part of the shared migration chain
>   ([ARCHITECTURE.md](ARCHITECTURE.md#1-goal)).
>
> **Gating check before adopting RLS:** verify in PGlite whether an RLS policy actually
> *blocks* a cross-tenant `SELECT` or is bypassed by the single owner connection. If
> bypassed (expected), keep RLS production-only. Same gating discipline as the
> [PGlite feature check](DEMO_MODE.md#5-known-limits).

Production RLS sketch (prod-only migration, with `FORCE`):

```sql
ALTER TABLE sales_order ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales_order FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON sales_order
  USING (master_fn = current_setting('app.master_fn')
     AND company_fn = current_setting('app.company_fn'));
-- the API sets app.master_fn / app.company_fn per connection from the session
```

The production overlay currently applies the generic `tenant_scope` policy to every
generated table carrying both tenant keys, including `sales_enquiry_line`. The local
`npm run check:production-rls` gate first verifies the generated Demo schema is current,
then checks for missing, unknown, malformed or duplicate policy entries. The current
schema has 235 tenant-keyed tables: 225 use the generic policy and 10 explicitly listed
security/control-plane tables remain outside that generic loop. This guard proves table
coverage only; TASK-195 now supplies the non-superuser/non-BYPASSRLS runtime roles,
generated Platform provisioning context and disposable PostgreSQL 16 current-path proof.
Target-host role verification and deployed revision evidence remain release gates.

## 4. User ↔ Company is many-to-many

A user is **not** locked to a single company. An accountant may handle both the SG and MY
entities under one master:

```
master              (master_fn, login_code, …)                 -- login tenant
app_user            (user_id, master_fn, username, email, …)   -- ONE master
user_company        (user_id, company_fn, role_id)              -- company membership
user_company_role   (assignment_id PK, user_id, company_fn, role_id,
                     valid_from, valid_until, revoked_at, provenance) -- active assignments
user_company_role_scope (assignment_id, resource_key, scope, target_type, target_id)
user_permission_override (id, user_id, company_fn, permission_key, effect, validity,
                          resource_key, scope target and revocation metadata)
role                (role_id, master_fn, name, is_superadmin)
```

- A user always belongs to exactly **one `master_fn`**.
- Production login resolves the unique normalized `master.login_code` first and then
  the normalized `app_user.username`, whose uniqueness is scoped to that master.
- A user can be granted access to **many `company_fn`** within that master through
  `user_company`.
- `user_company_role` may assign several reusable roles, including multiple independent
  assignments of the same role, to one membership. Authorization unions only active
  assignments without widening the membership's company boundary. Assignment validity
  is `[valid_from, valid_until)` and `revoked_at` denies immediately; child scope rows
  carry validated `none/company/department/team/employee` targets.
- `user_company.role_id` remains a compatibility/default-role column for existing
  integrations; current authorization reads `user_company_role`. Migration 0046
  backfills exactly one role assignment from every existing membership.
- On login the user picks an **active company**; the session carries
  `(master_fn, active company_fn)` and scopes all queries.
- `is_superadmin` is now a legacy migration/audit flag only. Migration 0089 makes it
  inert for authorization and the explicit immutable Company Owner role is the tenant
  administration path. Company Owner is company-scoped, cannot cross masters and does
  not imply platform support, business approval/payment, payroll or sensitive
  tax-evidence authority.
- Migration 0087 adds `user_permission_override`, which is always filtered by the
  active master/company membership. Its explicit `deny` effect is evaluated before
  explicit allow and role grants; validity and revocation are checked on every central
  authorization decision. The legacy Superadmin flag is not an authorization source.
- Migration 0088 adds `company.authorization_version`, defaulting to `1`. Core tenant
  authorization lifecycle writers bump it in the same transaction as role, assignment,
  scope, module, override and invitation changes; it is a freshness marker for session
  and capability projections, not a substitute for tenant-bound backend checks.

## 5. Scoping rules (enforced everywhere)

1. `master_fn` + `company_fn` come from the **session**, never the request body.
2. Every business query filters by both — no exceptions.
3. They are the **leading columns** of composite indexes (most selective first) — see
   [SCALABILITY.md](SCALABILITY.md#3-partitioning-the-big-tables).
4. The active company can be switched in-session only to a company the user is granted in
   `user_company`.
5. Cross-company reporting (group consolidation) is an explicit, audited feature — never
   an accidental missing filter.

## 6. Standalone deployment placement

The standalone deployment uses a shared PostgreSQL schema. The [Pomelo satellite](POMELO-TENANT-DB.md)
places one Master per database. Its main company and sub-companies share schema `erp`. Both
placements use identical migrations, application scopes and the production RLS overlay.

| Model | Verdict at 100–800 GB, SG+MY |
| --- | --- |
| Database-per-tenant | Operationally heavy; backups/migrations × N; rejected |
| Schema-per-tenant | Migration sprawl across hundreds of schemas; rejected |
| **Shared schema + `master_fn`/`company_fn` + RLS** | ✅ One schema, one migration set, scales, matches dual-mode invariant |

Shared-schema row scoping supports standalone consolidated group reporting across
companies. Satellite requests are company-bound by the platform session.

## Company-owned authorization

Roles and module state are legal-entity facts. A user's C-SG role cannot authorize a
C-MY request; company switch requires an explicit membership and recomputes roles,
actions, scopes and enabled modules. Data-scope resolution reads only active employees
inside the same master/company. Records without an ownership mapping are unavailable
to restricted roles. The migration copies legacy shared roles per assigned company
before repointing memberships, while existing tenants are explicitly marked live.

## Platform, tenant and company terminology

`master_fn` is the customer tenant/group security boundary. `company_fn` is one legal
entity inside it. A platform principal is neither a master user nor a company employee.
Migration 0084/0085 implements separate `platform_principal`, `platform_role`,
`platform_session` and `support_access_grant` tables. A support grant is master-scoped,
optionally company-scoped, time-bounded and audited; it does not by itself bypass the
tenant API or proxy customer data. Interactive Platform login and the locked first-run
bootstrap are implemented outside tenant identity; other Platform principal/SSO
bootstrap remains operational.

Current roles, multiple-role union, assignment-owned scopes with legacy role-scope
fallback, and explicit Company Owner tenant-administration behavior are
documented as compatibility facts in
[ROLE_PERMISSION_ARCHITECTURE.md](ROLE_PERMISSION_ARCHITECTURE.md). TASK-171 now adds
the application-owned tenant permission registry, explicit compatibility mappings and
platform/tenant domain separation; TASK-172 adds the assignment lifecycle and scope
table; TASK-173 adds the central decision service, explicit user-level overrides and
safe/audited explanations. Direct Sales/Purchasing order decisions now require their
dedicated approval permission in both the action dispatcher and domain command, while
their pending order/approval rows remain the active workflow gate. The cross-layer access
matrix is a regression contract for route/module/permission metadata, not a replacement
for backend authorization. Purchase Requisition decisions now use the same
`purchasing.approve` central check and its locked `submitted` row as the current legacy
workflow gate; no generic approval instance/step is claimed. Sales Commission's
dedicated `sales.commission.approve` domain check is now part of the implemented
legacy-state coverage; its locked `draft` run is the current workflow gate without a
generic approval instance/step. Allowance calculation approval now re-checks
`expenses.allowance.manage` before its locked `calculated` transition, and budget
approval now re-checks `finance.budget.approve` before its draft/active/version/line
transition; neither introduces a generic approval instance/step. HR leave and expense
decisions now bind permission checks to the locked current step and pass resolved
resource/module/scope/policy context into the central evaluator. A manager-owned step
cannot be covered by a broad HR permission; existing in-flight instances retain their
snapshot without an implicit migration. Unknown business-module keys fail closed;
authenticated `account/*` services are explicitly non-module-gated but still
permission-protected. Migration 0088 supplies the authorization-version marker and
migration 0089 delivers explicit Company Owner permissions. TASK-174 adds Master-wide
support invalidation plus fail-closed browser snapshot/session recovery and direct-URL
proof. Server organization and workflow-policy decisions query current tenant rows and
are not cached. Instance/step/resource/policy-bound delegation remains target work;
none of those capabilities may be inferred from the legacy `is_superadmin` column.

## Company Receipt scope

A Company Receipt belongs to exactly one active `master_fn + company_fn`; TASK-177
derives those keys and `uploader_user_id` from Session/transaction context and rejects
tenant keys anywhere in API query/body input. It needs no linked Employee identity.
Mutation/confirmation commands filter by uploader. TASK-179 list/detail reads instead
require a registered own/company permission and pass only the resolved visibility to
the domain: `own` adds the uploader predicate; `company` omits only that predicate and
retains exact Master/Company predicates. `company_receipt` is in the
production company RLS policy set, and disposable non-superuser PostgreSQL proof covers
same-tenant access plus cross-tenant denial.

TASK-181 Receipt Pack selection, snapshot read and original-document rendering reapply
the same tenant/company and permission scope. TASK-196 makes the frozen visibility
explicit: a company snapshot requires current `read_company`, while an own snapshot
allows current own/company read; wrong active tenant, cross-tenant and revoked/frozen-
visibility cases return safe denial without existence leakage. The immutable snapshot is
creator-only; every source version is reread inside the active tenant and checked against
the frozen document id/hash before bytes are composed. Preview versus original-evidence
download/Print has an explicit purpose in the audit boundary and uses a private
no-store artifact. A platform support principal receives no implicit Company Receipt
access, and a disabled Expenses & Tax entitlement must deny the UI route and every direct
API/background path. The employee-independent `/api/company-receipts/evidence` picker
derives the uploader and active tenant from Session, requires canonical create permission,
and excludes stale, voided and already-bound evidence before bounded pagination.
Governed binary capture remains in My Receipts by explicit product boundary. Own/company
visibility is an authorization scope over the same
aggregate—not a client filter—and is implemented for list/detail/Pack reads. TASK-182
completes the canonical/module-entitlement cutover: the commercial `expenses_tax` route
and `/api/company-receipts` first require Master enabled AND Company allocated, then apply
explicit tenant permission/scope. Neither path reintroduces tenant MAC authority.

## Master entitlement and Company allocation foundation

`company_module` is now the platform-owned Company allocation. TASK-186 removed tenant
mutation authority and changed `src/auth/moduleAccess.ts` to require both entitlement
layers. Tenant APIs receive only the effective projection; they cannot read the Master
or Company control layers.

- Master/client is the commercial purchaser. Migration 0094 and
  `src/auth/platformEntitlement.ts` now store the platform-owned purchased-module
  ceiling in versioned `master_module` rows.
- Company/legal entity receives a platform-owned `company_module` allocation inside the
  same Master. Its `(master_fn, company_fn)` pair remains validated and tenant-scoped.
- Effective availability is `master_module.enabled AND company_module.allocated`.
  Missing Master, Company, module, entitlement or allocation state denies.
- Master disable masks all Companies but preserves their allocation rows. Re-enable
  restores the previous Company distribution.
- Migration 0094 enables a Master module if any of its current Companies has that
  module enabled, then preserves every Company row, so TASK-186's dual-layer read
  preserves the pre-cutover effective access.
- Each Master stores one default Company allocation set selected by Platform
  Superadmin. Trusted Master/Company bootstrap applies those defaults; tenant
  onboarding contains no module selector.

Platform Superadmin may list all Masters/Companies only through the separate platform
realm. When explicitly simulating an active assigned tenant user, the trusted target
`masterFn/companyFn` and user membership are fixed server-side; authorization is exactly
the target user's and audit retains the platform principal. Simulation never converts
the platform principal into a tenant user or grants cross-target access.

## Platform provisioning hierarchy (EPIC-065)

Platform Superadmin is the only authority allowed to create a Master or Company. A
truly empty production database is claimed once through the independent platform realm;
the first caller creates `platform_principal` only, then creates tenant rows through
platform APIs. The first Company transaction creates a distinct Master Admin identity
and Company Owner, while each later Company receives its own Owner plus a
system-managed membership for the durable Master Admin account (`master_admin_account`).

Master Admin is still constrained by ordinary `user_company` membership and the active
Company session; it has no implicit Master-wide bypass. Tenant identifiers supplied by a
client are never trusted for business access. Platform list/provisioning endpoints derive
their authority from the independent platform session and require `platform.tenants.read`
or `platform.tenants.manage`; support roles and simulated tenant sessions cannot create
or mutate a Master/Company. `platform_idempotency` stores only hashed request/replay
metadata and response facts, never initial passwords.

TASK-195 closes the Platform provisioning/runtime-role gap: `createCompanyWithin`
generates the exact Company key and sets transaction-local
`app.master_fn`/`app.company_fn` before its first FORCE-RLS write, while bundled Compose
uses separate migration/bootstrap, API and worker roles. The PostgreSQL 16 HTTP proof
passes bootstrap → Master → Company and cross-tenant denial. Application predicates and
target-host role verification remain required release evidence.
# Platform tenant administration boundary (migration 0099 source)

Elevated Platform tenant access does not create a login-capable tenant Superadmin and
does not relax tenant predicates. One hidden, non-login `platform_actor` bridge exists
per Platform principal and Master; each accessed Company receives an immutable
system-managed membership/role assignment. Every tenant query/write still uses the
server-owned `masterFn + companyFn` bound to the active platform tenant-access session.

Admin-mode scope switching is a Platform API mutation, not `session.switch_company`:
the server verifies the new Company belongs to the requested Master, revokes the old
Company break-glass window, refreshes authorization/module projection and audits both
scopes. Exact Employee simulation remains Company-locked and must return before selecting
another scope. Missing or unresolved Master/Company entitlement fails closed. TASK-195's
non-superuser/non-BYPASSRLS current-path PostgreSQL proof and TASK-206's hidden
actor/session proof are complete; TASK-207's authorization, switching, break-glass and
cross-tenant proof plus TASK-208's browser/accessibility/i18n proof are complete; the
remaining Platform Admin release proof is TASK-209.
