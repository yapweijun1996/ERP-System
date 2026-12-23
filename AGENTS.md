Read [CONTEXT.md](CONTEXT.md) first.

# ERP-System repository instructions

## Main project knowledge base

The following KB workflow is for maintainers with access to the original private
project KB. See [CONTEXT.md](CONTEXT.md#external-dependencies) for handoff with the
repository alone.

- Main project KBID: `erp-system-project-logic`
- KB UUID resolved from `kb_list`: `ef47bf4b-83e1-42b2-a412-66912d04ea24`
- Use this KB as the primary cross-session project knowledge base for ERP-System
  architecture, Employee, Leave Application, Staff Calendar, Expense Claim and
  related implementation decisions.
- Before technical work, resolve the KBID with `kb_list` and retrieve the relevant
  entries with `kb_search`. Do not treat a semantic hit as proof when it disagrees
  with the current source or tests.
- `docs/PROJECT_LOGIC.md` is the human-readable source-backed mirror of the domain
  logic. When a domain contract changes, update that file and the relevant KB item
  in the same task.

## Source-of-truth boundaries

1. Current code and tests are the implementation truth.
2. `docs/STATUS.md` is the current built/mock/status truth.
3. `docs/SPEC.md` contains binding cross-cutting invariants.
4. `docs/PROJECT_LOGIC.md` explains the current domain contract and points to
   source symbols.
5. The KB is the main agent context and continuity layer; it must remain concise,
   source-backed and dated.

If these layers disagree, verify the source and tests first, then repair the docs
and KB instead of silently choosing an old summary.

## Repository rules

- `src/` is the canonical core. Keep domain commands in `src/modules/`, schemas in
  `src/data/schema/`, and API authorization/tenant derivation in `src/api/` and
  `src/auth/`.
- `drizzle/` — append-only generated migrations; `0000_init.sql` is the historical
  initial baseline, while the journal and later migrations define the current schema.
- Demo/PGlite and production/PostgreSQL share one schema and one business-logic
  contract. Do not create a demo-only domain rule.
- Every business query and write is scoped by `masterFn` and `companyFn` from the
  authenticated session/context; never trust client-supplied tenant identifiers.
- Employee, Leave and Expense Claim mutations use the shared transactional command
  layer, optimistic version checks or idempotency keys where defined, and audit or
  append-only evidence where defined. Do not physically delete governed records.
- `web/public/db/erp-system-schema.sql` and `erp-system-migrations.sql` are
  generated files. Regenerate/check them after schema changes; never hand-edit them.
- The frontend under `web/public/assets/` is vanilla JavaScript with the global
  `SCREENS` registry. Preserve script order and Demo/API adapter parity.
- Do not add secrets, provider keys or credential plaintext to source, docs, KB or
  browser bundles.

## Domain entry points

- Employee master/onboarding/account lifecycle:
  `src/data/schema/hr.ts`, `src/modules/hr/employee.ts`,
  `src/modules/hr/staffOnboarding.ts`, `src/modules/hr/employeeAccount.ts`.
- Governed Leave Application and balance ledger:
  `src/data/schema/hr.ts`, `src/modules/hr/leaveApplication.ts`,
  `src/modules/hr/leaveApproval.ts`, `src/modules/hr/leaveApprovalWorkflow.ts`,
  `src/modules/hr/leaveBalance.ts`.
- Staff Calendar and external sync:
  `src/modules/hr/appointment.ts`, `src/modules/hr/calendarSync.ts`,
  `src/modules/hr/teamCalendar.ts`.
- Employee Expense Claim record:
  `src/data/schema/expenses.ts`, `src/modules/expenses/claims.ts`,
  `src/modules/expenses/controls.ts`, `src/modules/expenses/postings.ts`.
- Implemented `Expenses & Tax` v1 core: Company Receipts reuse the governed
  managed-document upload/scan/OCR/version boundary but are a separate Company-owned
  aggregate under the active `masterFn` + `companyFn`. They do not depend on
  `expense_claim`, reimbursement, GL posting or Tax Treatment. Direct domain/API
  commands and the eligible-evidence picker do not require an Employee. The upstream
  My Receipts capture/upload workflow remains Employee Self Service. Entry points
  include `src/data/schema/expenses.ts`,
  `src/modules/expenses/companyReceipt.ts`,
  `src/modules/expenses/companyReceiptPack.ts`,
  `src/api/routes/companyReceipts.ts` and `web/public/assets/screens-company-receipts.js`.
  Pack permission-downgrade and edit/void/date-correction repairs are source-complete
  (TASK-196/197); production Pack release/UAT evidence remains separate (TASK-202).
  Use current `docs/STATUS.md` and `docs/PROJECT_LOGIC.md`, not the historical review,
  to determine remaining work.
- Project billing Progress Claim is a separate record:
  `src/modules/project/progressClaim.ts` and `project/progress-claims` API
  resources. Do not conflate it with Employee Expense Claims.
- Localization currently provides effective-dated tenant tax-rate lookup, not complete
  `GstEngine`/`SstEngine` mechanics. Until TASK-204 is complete, preserve the
  `[valid_from, valid_to)` requirement, do not call MY SST posting compliant, and do not
  default Malaysia tax to Singapore-style recoverable Input Tax.

## Documentation and verification

- Apply `docs/ERP_QUALITY_BASELINE.md` as the product-owner acceptance framework for
  ERP workflow, performance, UX/mobile/i18n/themes, SG/MY, Agent operability, Demo,
  production, scale and safe client upgrades. Goals are not evidence of completion.

- Read `docs/PROJECT_LOGIC.md` for the domain workflow, then follow its source and
  test references before changing behavior.
- For documentation-only work, at minimum run `git diff --check` and inspect the
  rendered Markdown links. For code changes, follow the full verification gates in
  [Commands](#commands) and report any gate that was not run.
- Preserve unrelated user changes in the worktree. Do not reset, checkout or
  overwrite files outside the requested documentation/knowledge scope.

## Read in this order (5 minutes)

1. [docs/STATUS.md](docs/STATUS.md) — what is real vs mock vs documented-only. **Trust
   this over any other doc when they disagree.**
2. [docs/MVP.md](docs/MVP.md) — scope gates (MVP-1 browser demo → MVP-2 Docker).
3. [docs/SPEC.md](docs/SPEC.md) — binding invariants (transactions, tenancy, tax, BYOK).
4. [docs/DESIGN.md](docs/DESIGN.md) — file map, golden paths, landmines.
5. `tasks/tasks.jsonl` — pick work from here.

## Task workflow (mandatory)

- Pick the lowest-numbered `todo` task whose `depends_on` are all `done`, matching the
  current roadmap phase ([docs/ROADMAP.md](docs/ROADMAP.md)).
- Set it to `in_progress` (edit its line), do the work, verify every `acceptance`
  item, then set `done` and append what was actually done to its `description`.
- **Never delete or renumber task lines.** New work = new `TASK-NNN` appended at the
  end, linked to an epic in [docs/EPICS.md](docs/EPICS.md).
- One task per commit/PR where practical. Update [docs/STATUS.md](docs/STATUS.md) when
  an epic-level milestone lands.

## Commands

```bash
npm install && npm --prefix web install   # once
npm run lint           # every change — eslint.config.js, 0 errors AND 0 warnings
npm run typecheck && npm run typecheck:web  # every change
npm run demo          # transaction proof (PGlite; + PostgreSQL if POSTGRES_URL set)
npm run build:demo    # static demo bundle → web/dist/
npm run dev           # vite dev server for web/
npm run generate      # drizzle-kit generate (after schema changes)
```

Definition of done for any change: `npm run lint` passes with 0 errors and 0 warnings
(that's the real, maintained baseline — a new warning means either fix it or, if it's a
deliberate exception, add a targeted `eslint-disable-next-line` with a reason, not a
blanket rule downgrade), typechecks pass, `npm run demo` passes, `npm run build:demo`
passes, affected screens
verified in browser at desktop AND 375 px with zero console errors.

## Landmines (violating these breaks the product)

1. **Generated Demo artifacts:** `web/public/db/erp-system-schema.sql` and
   `erp-system-migrations.sql` are generated from `drizzle/*.sql` by
   `npm run generate:demo-schema` (verify with `npm run check:demo-schema`) — run it
   after every `npm run generate` and never hand-edit the artifacts. Canonical commands
   such as sales confirmation now use the bundled TypeScript runtime under `web/src/`;
   do not reintroduce a second raw-SQL implementation of a shared domain command.
2. **Stock/money writes are one transaction** with full rollback; in production they
   are server-side only. Never post an unbalanced GL entry.
3. **Tenant scoping:** every business query filters `master_fn` (+ `company_fn`);
   values come from session/context, never client input.
4. Frontend is **vanilla JS with a global `SCREENS` registry** — do not introduce a
   framework, module bundler for `public/assets`, or TypeScript there piecemeal.
5. Script tag order in `web/index.html` matters: data → adapter → screens → app.
6. No secrets or provider API keys in the repo or bundle. Runtime document-Vision BYOK
   credentials use the encrypted server connector, never a `VITE_` variable; the setup
   wizard's AI field is a non-persisted preview.
7. Odoo is studied concept-only (LGPLv3) — never port its code.
8. Demo-only shortcuts (fake auth, mock modules) must be visibly labeled as demo.

## Locked design decisions (owner rule, 2026-12-15)

The project memory lookup in this section requires the original owner’s private
access. [CONTEXT.md](CONTEXT.md#external-dependencies) describes repository-local
sources for a new owner.

- Do NOT make major layout or design changes unless the user explicitly asked for them in this task. Major = docking or squeezing the page, reserving page space, navigation structure, widget form factor (floating vs docked vs full screen), adding or removing major sections.
- A bug fix changes only what the bug needs. Do not add new layout behaviour on the side.
- Anything the user already decided is locked. Read `docs/decisions/ui-locked.md` if it exists, and the project memory, before any UI change. Changing a locked item needs the user's approval first: stop and ask, do not code it.
- Known locked example: the website chat on desktop is a floating bottom-right window (no side panel, no page squeeze).
