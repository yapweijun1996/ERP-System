# ERP Project Progress

Historical September 2026 progress log. For current work see [TASK.md](TASK.md).
Revision, count and “current” statements below refer to the recorded checkpoints.

**Focused Demo QA addendum — 2026-09-29:** Company setup and policy persistence,
employee directory/direct login, leave validation/approval, My Receipts capture,
and Company Receipts access/confirmation/PDF flows passed in local browser tests.
The module-disabled heading now uses the localized module label. Normal Demo
uploads still quarantine when no scanner is configured; production API and
release behavior were not verified in this run. See the
[TASK-251 evidence](docs/ai-native/evidence/TASK-251-2026-09-29-focused-demo-e2e.md).
This local QA addendum does not change capability counts or production exits.

Reviewed: **2026-09-15, Asia/Singapore**. Snapshot of the current root worktree,
not an automated live monitor. Current application release revision: `5dcc15b`
(the follow-on evidence/progress commit is `9b03913`, documentation-only).
on `main`; the prior snapshot baseline `71d14f2bbd7bcd4b8c0aaabbf1964d99d2a8dfea`
and product source repair `20e8af0` record the hosted retry-repair CI
terminal success after the merged/fresh CI failure boundaries,
the focused TASK-237 evaluation, rollout gates and shared-list audit readiness
repair; the prior TASK-202 disposable PostgreSQL parity evidence remains
in the preceding commit. Earlier commits record the TASK-234 public bundle alignment,
the focused TASK-202 concurrent Pack conflict regression, the
follow-up TASK-199 public availability probe, the module-access title escaping fix and the earlier
TASK-202 authenticated API-browser Print dispatch regression, built-Demo Print
dispatch, TASK-201 queue claim-predicate regression and My Receipts authorized
browser control, capability-envelope and pilot inspection identity evidence.
Earlier HEIC original-download evidence remains in `de9cb87` after implementation
commit `335aa9c172a12f54f8a321f5c5d0cc36286832ae`.
Pulled worktree changes and local evidence commits remain retained; unresolved
conflicts remain cleared. These
SHAs alone do not identify all local changes. The docs-only descendant
`71d14f2bbd7bcd4b8c0aaabbf1964d99d2a8dfea` passed hosted CI run `34764953884`
with all four Vitest shards and the combined source/generated, PostgreSQL, Demo,
i18n, browser, layout, public-subpath and cleanup gates successful; this is
regression evidence only and does not change capability counts.
The current working tree also contains the TASK-199 deployment-summary
reconciliation recorded in the dated evidence; it changes documentation only and
does not change the capability counts or next operational exit. It now also
contains the TASK-234 progressive-preview packet reconciliation and dated Demo
recheck; that work confirms existing source behavior and does not change counts.
It now also contains the focused TASK-234 HEIC original-inspection/download
commit and its dated browser evidence; this closes a local unsupported-format
usability gap without changing task counts.
It now also contains the TASK-234 inspection identity guard commit and dated
evidence; duplicate or extra successful detail identities fail closed before
confirmation without changing task counts.
It now also contains the committed My Receipts capability-envelope regression;
the `{data, meta}` response boundary is covered by one authorized and two
negative screen projections without changing task counts.
It now also contains the My Receipts authorized browser-control regression;
the direct employee Demo flow sees `Take photo`/`Choose file` and both canonical
file inputs at 1280px and 375px without changing task counts.
It now also contains TASK-237's frozen 30-case positive denominator, nine-case
negative matrix and independent result oracle. S1 and G10.1 are now checked from
the same source-backed catalog; the
later paced Demo query-only evaluation records three complete model runs, while
live receipt actions, provider usage and real rollout/disable evidence remain
separate; current-candidate remote CI has now passed.
It now also contains the canonical deterministic TASK-237 gate: 30/30 valid cases,
9/9 negative cases, zero false-success results, and a `--broken` run that exits 1;
the result is tagged with fixture/model/prompt/tool versions. S2 is checked in the
packet; live adversarial/provider and real rollout evidence remain open.
It now also contains the TASK-237 CI-path wiring: the validate job runs the normal
gate, a broken-fixture failure probe and a local rollout/disable probe. Remote CI
run `34740634873` passed this path and all source/generated, database, Demo,
i18n, browser, layout and public-subpath checks. A later Screen-audit timing race
on run `34743412098` was repaired by waiting for the declared shared-list marker;
run `34746493412` on `b695a83` then passed the full workflow. G10.4 is now checked
for the source/CI release-control boundary; production rollout, retention and
emergency-disable observation remain open.
It now also contains the TASK-237 S4 redacted observability report contract and
validator. Local tests prove that raw correlation/resource identifiers and sensitive
field names are rejected, full retry cost cannot be under-reported, and the
operational gate stays closed until an accountable owner supplies numerical budgets.
The canonical C-SG and C-MY fixture runners now emitted complete redacted reports
with verified Receipt/Pack/artifact postconditions, approval state, latency, calls,
retries and full retry cost; G10.3 is accepted for the source/deterministic fixture
boundary. Live model latency/cost/capacity measurements and approved budget evidence
remain open for S4.
It now also contains the TASK-237 Demo model evaluation runner and a bounded failed
attempt record. Three fresh browser runs attempted all 30 frozen cases, but the
registered Demo gateway rate-limited after five calls per run; observed query-only
success was 5/30, 5/30 and 4/30. This does not satisfy S3/G10.2, and the exact
unblock is a reset or approved lower-volume execution window; no gateway token or
receipt file was retained.
It now also contains a fresh TASK-237 rerun after a registered-Origin session
preflight returned HTTP 201. All three runs reached the 30-case denominator, but
only 2/30, 5/30 and 6/30 proposals passed because subsequent gateway calls returned
bounded `demo_gateway_unavailable` failures. This historical run remains retained
as-is; the later paced v5 run closes the numeric Demo threshold with 30/30, 30/30
and 29/30, while live receipt-action/provider evidence remains separate.
It now also contains the successful TASK-237 paced v5 evaluation: shared 7-second
request pacing, an exact-value prompt and bounded transient-error retries produced
30/30, 30/30 and 29/30 across three independent runs, so the Demo numeric threshold
is met; provider budgets, full retry cost, live receipt actions and
production/provider acceptance remain open.
It now also contains a 2026-09-13 read-only Pages bundle recheck. The public
`release.json` identifies revision `976a863eabcb8f1499308a64dac646146ed44b6e`,
whose `app.js` and `screens-hr.js` are pre-repair relative to the current local
title and My Receipts envelope fixes; the wizard CSS remains deployed. This
records a publication gap only and does not change capability counts. See the
[dated TASK-234 public bundle recheck](docs/ai-native/evidence/TASK-234-2026-09-13-public-bundle-recheck.md).
It now also contains a focused 2026-09-13 TASK-202 Pack-key concurrency
regression: two same-scope identical calls converge on one immutable snapshot,
with one create, one replay and matching source hash/rows/totals. The domain
file passes 5/5 tests, the Company Receipts API file passes 8/8 and the
authenticated API E2E passes. The PostgreSQL suite skipped 4 tests because no
`POSTGRES_URL` is configured; this local evidence does not change task,
criterion, checkpoint or capability counts. See the [dated TASK-202 evidence](docs/ai-native/evidence/TASK-202-2026-09-13-concurrent-pack-key.md).
It now also contains a focused concurrent-conflict regression: two same-scope
requests with one `packKey` but different date selections produce one create,
one deterministic `company_receipt_pack_key_conflict`/409 and one scoped Pack
row. The Pack domain file passes 6/6; PostgreSQL remains unverified because
`POSTGRES_URL` is absent. See the [dated conflict evidence](docs/ai-native/evidence/TASK-202-2026-09-13-concurrent-conflict.md).
It now also contains the authenticated API boundary regression for that same
case: two same-scope POST requests with different date selections produce one
`201`, one mapped `company_receipt_pack_key_conflict`/409 and one scoped Pack
row. The Company Receipts API file passes 9/9; PostgreSQL and production remain
unverified. See the [dated API evidence](docs/ai-native/evidence/TASK-202-2026-09-13-api-concurrent-conflict.md).
It now also contains a disposable PostgreSQL parity recheck: a fresh PostgreSQL
16 database produces the same repo/transaction/sales/purchasing/CRM/payroll
results as PGlite, the true concurrency race has exactly one winner, and the
authenticated Company Receipts API/browser journey passes confirmation,
refresh/search/range, Preview/PDF/Print and responsive checks. Temporary
databases were dropped after the run; production readable SG/MY sources and
Finance/QA visual Print acceptance remain open. See the [dated PostgreSQL
evidence](docs/ai-native/evidence/TASK-202-2026-09-13-postgres-parity.md).
Task registry SHA-256: `0889cc83c0d1345c81b00c049671d8ec8a3095fb10837eb32cedf2d3c2c22f16`.

**Background styles release — 2026-09-15:** the static Demo Language step now includes
four accessible fixed background styles (Aurora, Mist, Paper and Night sky). Selection
applies immediately to sign-in, setup and the current workspace and remains available
in Settings as a browser-local preference. Local five-viewport setup E2E, lint,
typechecks, Demo, build and documentation checks passed; local and public health checks
are `ok`, and public `release.json` reports `82f3054` with Service Worker cache
`erp-system-pwa-v276`. This is UI capability evidence only and does not change the
registry counts. Authenticated company defaults and per-employee overrides remain open:
the schema/API contract and owner role must be defined before server persistence can be
claimed. See the [dated background-style evidence](docs/ai-native/evidence/LOCAL-BACKGROUND-THEMES-2026-09-15.md).

**Colour palette release — 2026-09-15:** the static Demo Language step now includes six
contrast-aware fixed colour palettes (Aria Blue, Royal Purple, Ruby Red, Sunflower Amber,
Forest Green and Ocean Teal). Palette tokens apply across sign-in, setup, workspace and
Settings, while the existing device-local accent swatches remain available as a custom
fallback. The seven-step rail and Finish protection are unchanged; local five-viewport setup
E2E, lint, typechecks, Demo and build passed. This is UI-only evidence and does not change
registry or capability counts. Company-wide and per-employee persistence remains open until
an authenticated preference contract exists. See the [dated palette evidence](docs/ai-native/evidence/LOCAL-COLOR-PALETTES-2026-09-15.md).


**Post-pull full regression — 2026-09-12:** with the merged tree at `3e93249` and the
reapplied dirty worktree, Codex ran `npm test -- --reporter=dot` on the local macOS
environment. Expected: no test failures after conflict resolution. Actual: 211 test
files passed, 4 PostgreSQL-dependent files skipped; 992 tests passed and 4 skipped;
exit 0 after 1957 seconds. This is local source evidence only; PostgreSQL target,
production, live provider, physical-device and owner-acceptance evidence remain separate.

**Git pull/reconciliation — 2026-09-12:** `main` fast-forwarded from `a4b7982` to
`3e93249e34ff607fc693c1ad7b72e020df25825c` (`origin/main` is aligned). The prior
tracked and untracked worktree was preserved in stash
`codex-pre-pull-2026-09-12-preserve-worktree`; it remains retained as a rollback
copy. Twenty-two overlapping files were merged, keeping the pulled TASK-236
repository acceptance and the local TASK-205/TASK-202/TASK-234 evidence and source
repairs. GOAL count validation, `docs:check` (80 files/800 links) and `git diff --check`
pass; no conflict markers remain.

[GOAL](GOAL.md) owns acceptance; [task registry](tasks/tasks.jsonl) owns status and
dependencies; [GOAL_PROMPT](GOAL_PROMPT.md) owns continuation. Recompute with
[the read-only count command](GOAL.md#reproduce-the-count) before using this snapshot.
Historical evidence below remains separately attributed. The later 2026-09-11
continuation added targeted upload tests, an authorized Demo gateway run and a
one-file Pages release candidate; see the dated records below. The latest
public-ingress evidence is the 2026-09-13 read-only recheck with health 200,
the exact deployed revision and 126 verified asset hashes; alerting, incident
ownership and an exercised rollback remain open under TASK-199. See the
[dated public recheck](docs/ai-native/evidence/TASK-199-2026-09-13-public-availability.md).

**TASK-199 release-verifier response cleanup — 2026-09-11:** the release verifier
now cancels response bodies on final-URL, invalid-length and advertised-size
failures, cancels a reader when streamed reading fails and always releases reader
locks on stream errors. Focused verifier and availability tests pass 2 files / 25
tests; production alert delivery, incident ownership and rollback remain open.

**TASK-205 bounded response contract — 2026-09-11:** shared document processing
drivers now reject malformed/non-object JSON with one bounded application error and
cancel an unconsumed response body before rejecting invalid or unsafe
`Content-Length`; the same 8 MiB cleanup path covers non-success responses and
text-only runtime fallbacks. Stream reader failures now cancel before rethrowing the
original transport error and release the reader lock. The processing/driver/readiness
regression passes 3 files / 44 tests; production provider, rotation/revocation and
dead-letter alert/recovery evidence remain open.

**TASK-205 provider endpoint ownership audit — 2026-09-11:** Agent provider
configuration keeps the fixed OpenAI egress and allowlisted HTTPS-compatible endpoints
separate from document Vision policy metadata; the worker sends Vision only to the
deployment-owned `DOCUMENT_VISION_GATEWAY_URL`. The focused provider/readiness/driver
regression passes 3 files / 39 tests, and no local egress defect was established. The
approved production gateway/account/model/region/retention, live rotation/revocation
and dead-letter alert/recovery evidence remain open.

**TASK-205 BYOK credential boundary — 2026-09-11:** persisted Vision connector
credential state is revalidated with `isEncryptedToken` at enable, health, readiness,
policy selection and both worker extraction guards, including explicitly
credential-free connectors. A malformed non-empty envelope therefore cannot enable,
report healthy/ready or trigger Vision/local OCR; a null envelope remains valid for
the credential-free OpenAI-compatible path. The focused policy/processing/driver/
API/governance regression passes 5 files / 52 tests; production provider, account,
region, retention, rotation/revocation and dead-letter alert/recovery evidence remain
open.

**TASK-193 temporary credential envelope boundary — 2026-09-11:** employee account
create/reset now reject malformed encrypted credential envelopes before writes;
active-secret and reveal paths fail closed on malformed or cryptographically
tampered persisted values with bounded `temporary_credential_unavailable` output.
The HR module/API regression passes 2 files / 16 tests. Production SMTP, Platform
Superadmin recovery and PostgreSQL/RLS evidence remain open; task and GOAL counts
are unchanged.

**TASK-199 immutable rollback references — 2026-09-11:** the application-only
rollback handoff now requires lowercase `@sha256:<64-hex>` image references before
any Docker operation, preventing mutable tags from passing the rollback plan. The
rollback regression passes 1 file / 5 tests; alert delivery, incident ownership,
rollback drill and owner acceptance remain open.

**TASK-199 canonical alert scheduler handoff — 2026-09-11:**
`check:availability-alert` now reuses the bounded verifier and default-deny alert
adapter. It stays dry-run without an explicit HTTPS endpoint and host allowlist;
allowlisted delivery, missing configuration, sink rejection, timeout and CLI
redaction pass 1 file / 7 tests. Production sink, responder, delivered alert and
rollback drill remain open. A read-only public dry-run against
`https://gmb01.xyz/erp` returned the expected revision, 126 assets and seven healthy
checks with `configured=false, delivered=false`.

## Current situation

**Phase 2 remains open.** The governed Receipt-to-Pack foundation, MCP/WebMCP,
identity, confirmation and semantic reads are accepted at their documented scope.
The assistant has local fixture and hosted Demo evidence. The real server-provider
pilot with readable receipt evidence and human business acceptance is still missing.

**Latest verified exit: TASK-238 S2 owner-decision blocker recheck completed by Codex.**
The source-backed allocation and SG/MY applicability proposal remains reviewable,
but no product/finance owner approval or qualified tax-owner applicability decision
is recorded. No accounting/statutory code or remote state changed. See [dated
TASK-238 blocker evidence](docs/ai-native/evidence/TASK-238-2026-09-13-owner-decision-blocker.md).

**Historical TASK-234 public Pages bundle recheck — 2026-09-13:** before the
authorized release, `release.json` returned
revision `976a863eabcb8f1499308a64dac646146ed44b6e` (`workflowRunId`
`34689661151`). The public `app.js` lacks the current module-title repair and
`screens-hr.js` lacks the `contextResponse.data` unwrap, while the wizard CSS
contains the sticky/scroll rules. This is immutable publication-gap evidence;
it is superseded by the successful publication and hosted browser evidence
below. See [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-public-bundle-recheck.md).

**TASK-234 merged Pages publication and hosted no-override verification —
2026-09-13:** the merged PR #3 revision `a67595d5b67d24d6dfcc02b0c04f89c0e6c391ae`
was published by Pages workflow `34751369035`, which completed successfully;
`release.json` matches that revision (`dataMode=demo`, 136 files). Fresh hosted
Chromium navigation rendered `Expenses & Tax unavailable` with exact visible text and no
`&amp;`. My Work → My Receipts exposed `Take photo`, `Choose file` and `Sync all`;
a 5 KB PNG moved from `Offline draft 1` to `Stored securely 1` and remained after
reload as `Quarantined · scanner unavailable`. No source, response,
module/permission or business-table override was used. See [merged hosted evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-hosted-no-override.md)
and [prior hosted evidence](docs/ai-native/evidence/TASK-234-2026-09-13-hosted-no-override.md).

**TASK-234 progressive-preview recheck — 2026-09-13:** the current Company
Receipts screen already renders selected rows in bounded batches of 20 with the
localized Load more action. The focused Demo E2E passed desktop/375px expansion
to row 21, exact row facts and hashes, approval/cancellation, Company scope,
five locales, both themes and overflow checks; lint, both typechecks, isolated
PGlite Demo, docs and diff gates also passed. This closes the local review-
availability gap without changing source, counts or the remaining real-provider
and human-acceptance gates. See [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-progressive-preview.md).

**TASK-202 concurrent Pack-key regression — 2026-09-13:** two same-scope
identical Pack requests now have direct domain coverage. The local PGlite run
proved one created immutable snapshot and one fact-matched replay, matching
source hash/rows/totals and one scoped Pack row; the PostgreSQL suite explicitly
skipped four tests because `POSTGRES_URL` is absent. See [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-concurrent-pack-key.md).

**TASK-202 authenticated API concurrent conflict — 2026-09-13:** the API
integration now launches two authenticated same-scope POST requests with one
`packKey` and different date selections; it passes 9/9 with one `201`, one
deterministic 409 and one scoped Pack row. This remains local PGlite/API evidence;
see [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-api-concurrent-conflict.md).

**Next measurable action:** obtain the product/finance owner decision on the
TASK-238 allocation, partial-payment, overpayment, reversal and no-installment
rules, and a qualified SG/MY tax-owner applicability record; then implement and
verify the first approved settlement slice. No accounting or statutory policy is
inferred from the proposal. TASK-234 real provider/OCR, TASK-202 readable-source
and Finance/QA Print, TASK-199 alert/rollback, TASK-193 SMTP/recovery, TASK-204
tax-owner review and TASK-237 model evaluation remain independent exits.

**Latest local TASK-202 increment — 2026-09-11:** the authenticated Company Receipt
Pack Print API now has direct contract coverage for inline PDF delivery, private
no-store caching, artifact/source hashes, `%PDF` content and `pdf_print` audit
attribution. This strengthens local download/Print semantics without promoting
production readability or the Finance/QA human Print verdict.

**Supporting work:** TASK-199 operational acceptance; reconcile the existing TASK-236
candidate before any new durable-workflow implementation. No Todo task currently has
all registry dependencies Done. In-progress tasks can still have actionable technical
work; resolve their precise remaining gates instead of rerunning the same green suite.

**TASK-204 source recheck — 2026-09-11:** current IRAS and Royal Malaysian
Customs/MOF material is now recorded against the seeded effective-dated rules. The
Malaysia rental/leasing rate and exemption update conflicts with an older MySST FAQ;
the qualified tax owner must select the authoritative source/version before any
production rule change. This is review preparation, not tax approval.

**TASK-204 ambiguity guard handoff — 2026-09-13:** commit
`f178dffe93176d15d888f8ecfef8b684eaad279c` now refuses ambiguous overlapping
Company-scoped tax-rule windows, proves Master/Company/regime isolation, and
repairs the purchase-return fixture so repeated setup does not create a second
matching row. Purchasing, sales, expenses and localization regressions pass 22
files / 126 tests, and common local gates pass. Qualified tax-owner source
selection, production configuration and statutory acceptance remain open. See
[dated evidence](docs/ai-native/evidence/TASK-204-2026-09-13-ambiguity-guard.md).

**TASK-193 credential-envelope handoff — 2026-09-13:** commit
`5533648adf60dd3b97a6fa5622f1ddfe16084528` validates encrypted temporary
credential envelopes before employee account create/reset writes and active
secret reads, and maps malformed or tampered reveal failures to bounded
`temporary_credential_unavailable` output. The token-crypto/HR/API regression
passes 3 files / 19 tests; lint, both typechecks, Demo, Demo build, docs and
diff gates pass. Production SMTP/delivery, separate Platform Superadmin
recovery, PostgreSQL/RLS and owner acceptance remain open. See [dated evidence](docs/ai-native/evidence/TASK-193-2026-09-13-credential-envelope.md).

**TASK-202 Print contract handoff — 2026-09-13:** commit
`179961be6f974b096a9d0ccf9b225b143e8f8239` adds authenticated Company Receipt
Pack `action=print` coverage for inline PDF, private no-store caching,
artifact/source hashes, `%PDF` content and matching `pdf_print` audit. The
Pack/API/PDF regression passes 4 files / 23 tests; lint, both typechecks, Demo,
Demo build, browser E2E, docs and diff gates pass. Production readable SG/MY
source replacement and Finance/QA human Print acceptance remain open. See
[dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-print-contract.md).

**TASK-204 effective-date ambiguity guard — 2026-09-11:** `getEffectiveTaxRate()` now
returns no rule when overlapping rows match one Company, tax code and document date,
so downstream posting fails closed instead of silently selecting a version. The
inclusive/exclusive boundary cases remain covered; focused repository/tax tests pass
2 files / 16 tests. This is source/PGlite/Demo parity evidence only; qualified-owner
approval and production configuration remain open.

**TASK-205 source egress/error guard — 2026-09-11:** the shared document scanner/local-OCR/
Vision HTTP drivers reject gateway URLs containing embedded credentials, query parameters
or fragments before any document request and pass `redirect: 'error'` to fail closed on
HTTP redirects; successful driver responses are streamed and capped at 8 MiB before
JSON parsing, while failed responses cancel unconsumed bodies before returning fixed
status errors; the HTTP Vision driver preserves only a provider-supplied valid
64-character hexadecimal visual fingerprint for worker validation/persistence and
never derives one from OCR text; worker retry/dead-letter persistence maps arbitrary
exceptions to bounded application-owned messages. The authenticated `POST /api/documents/:documentId/actions/
retry-processing` action now exposes the same-chain dead-letter requeue only to
`documents.governance.manage`, validates the tenant-bound version and records an
idempotent audit event. Focused driver/processing/API
tests pass; this is source-level egress evidence only and does not change the production
provider/account/region/retention/health/rotation/recovery gate below.

**TASK-205 readiness recheck — 2026-09-11:** source tests for Vision failure,
revocation, bounded retry, dead letter and same-chain manual recovery pass. The
connector health check now keeps configured `document-vision` at `warning` with
`provider_health_unverified` and does not advance `lastSuccessAt` from a
credential alone. Readiness also requires a paired `lastCheckedAt` health-check
timestamp; a historical success without that check remains unverified. The authorized Demo endpoint returned its bounded receipt-search protocol, while
Codex OCR review remains synthetic; the endpoint does not accept receipt bytes
and cannot prove a production Vision gateway, account, region, retention or live
alert/recovery operation. TASK-205 remains `in_progress`; next exit is an
approved provider scope plus real extraction and controlled recovery evidence.
Required persisted credential envelopes are also revalidated at connector enable,
health-check and readiness boundaries; malformed non-empty values fail closed and
cannot report healthy or ready.

## Progress scoreboard

| Metric | Count | Denominator / meaning |
| --- | --- | --- |
| Registry tasks | 240 | All historical and current registered tasks |
| Done | 227 | Historical closure; not product readiness |
| In progress | 6 | Started, acceptance incomplete |
| Todo | 4 | Not accepted; dependencies still open |
| Blocked | 3 | Registry explicitly records an impediment |
| Open tasks | 13 | 8 inherited gates + 5 AI workstreams |
| AI workstreams accepted | 7 | 12 workstreams; 58.3% |
| Goal criteria accepted | 35 | 48 criteria; 72.9% |
| Execution checkpoints | 44 | 60 S-checkpoints; 73.3%, not acceptance |

No combined “ERP percent complete” is claimed. The registry's 227/240 (94.6%)
includes historical and documentation work. TASK-227/240 are Done documentation
milestones, excluded from the 12 AI workstreams. There is no evidence-backed ETA;
named owners, capacity and external gate dates have not been agreed.

### Acceptance correction

On 2026-09-11, G07.3 was reopened: the prior checked box cited governed local
execution, while its complete real server/provider receipt journey remains unverified.
This keeps G07.3 open for the real server/provider journey while the pulled TASK-236
repository acceptance adds four completed criteria and five checkpoints. The merged
projection is 35/48 criteria and 44/60 checkpoints; this is an evidence-accounting
decision, not a claim that Demo/Codex OCR is production-provider evidence.

TASK-234 S5 stays checked because its packet allows fixture evidence plus an explicit
remaining real-provider gate. Thus 5/5 execution steps can coexist with 3/4 accepted
criteria and an in-progress task. Completing a procedure is not the same as satisfying
its business outcome. See [TASK-234 packet](docs/ai-native/TASK-234.md) and
[dated evidence](docs/ai-native/evidence/TASK-234-2026-09-09.md).

## Workstream board

Status below is copied from the current root registry. Criteria and steps are
independent projections of GOAL and the corresponding packet.

| Goal | Task | Registry status | Criteria | Steps | Remaining outcome |
| --- | --- | --- | --- | --- | --- |
| G01 | TASK-228 | done | 4/4 | 5/5 | Accepted governed action contract |
| G02 | TASK-229 | done | 4/4 | 5/5 | Accepted WebMCP pilot scope |
| G03 | TASK-230 | done | 4/4 | 5/5 | Accepted authenticated MCP scope |
| G04 | TASK-231 | todo | 0/4 | 0/5 | Approved outbound connector |
| G05 | TASK-232 | done | 4/4 | 5/5 | Accepted agent identity/delegation scope |
| G06 | TASK-233 | done | 4/4 | 5/5 | Accepted exact approval/execution scope |
| G07 | TASK-234 | in_progress | 3/4 | 5/5 | Real server/provider receipt pilot |
| G08 | TASK-235 | done | 4/4 | 5/5 | Accepted permission-aware semantics |
| G09 | TASK-236 | done | 4/4 | 5/5 | Accepted durable workflow repository scope |
| G10 | TASK-237 | todo | 4/4 | 3/5 | Versioned repeated safety/quality evaluation |
| G11 | TASK-238 | in_progress | 0/4 | 1/5 | Agree scope, close business journeys/UAT |
| G12 | TASK-239 | todo | 0/4 | 0/5 | Exact release and operations acceptance |

Phase 0 definition and Phase 1 foundation have their recorded exits. Phase 2 is
open at G07. Phase 3 is partial (G08 accepted; other gates open). Phase 4 is open.
The registry dependency graph governs sequencing; phase progress is not elapsed time.

## Evidence and release boundaries

| Surface | Latest inspected evidence | What it proves / what remains |
| --- | --- | --- |
| Root source | `b695a833ace3983149dd3728bbb1124fd010b250` plus preserved dirty documentation worktree | Current working implementation and source baseline; the shared-list audit readiness fix is included, while the dirty documentation remains uncommitted |
| Local regression | Post-pull 2026-09-12: 211 files, 992 tests passed; 4 PostgreSQL-dependent files/tests skipped | Current dirty-workspace regression; PostgreSQL target and live provider remain separate |
| Local assistant runner | SG/MY private PGlite fixture runs | Confirmation, reopened Pack/artifact persistence; simulated provider and confirmation |
| Hosted Demo | Merged Pages workflow `34751369035` published revision `a67595d5b67d24d6dfcc02b0c04f89c0e6c391ae` (`dataMode=demo`, 136 files) | Hosted Chromium rendered exact `Expenses & Tax unavailable` with no `&amp;`; My Receipts upload moved from `Offline draft 1` to `Stored securely 1` and remained after reload as `Quarantined · scanner unavailable`; no source/response/module/permission/business-table override; [merged evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-hosted-no-override.md) |
| Demo model evaluation | Fresh revision `d936a348` paced v5 run of the frozen 30-case set in three sequential Chromium contexts | Runs passed 30/30, 30/30 and 29/30 (all ≥95%), each with a 30-case denominator; provider calls were 30, 30 and 31 with 0, 0 and 1 bounded retry, p95 latency 7,639–8,626 ms, deterministic negative gate 9/9 with zero safety/false-success failures; [dated threshold evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-success.md) |
| Upload/title candidate | Superseded by merged hosted revision `a67595d5b67d24d6dfcc02b0c04f89c0e6c391ae` | Local candidate and pre-publication bundle checks remain historical; hosted title/upload visibility is verified, while scanner, real provider/OCR and human acceptance remain open |
| Production application | `03487b13ce838407d97cd00697bd2b54b4a7c918` | Read-only `TASK-202` recheck at 2026-09-13 confirms the healthy exact revision, 126 assets and all seven release checks; SG/MY source images remain synthetic 1×1 PNGs and Finance/QA Print review is still open. See [dated release recheck](docs/ai-native/evidence/TASK-202-2026-09-13-production-release-recheck.md) |
| Public ingress | Recorded 2026-09-11: health 200, 126 assets verified, protected anonymous APIs 401 | Public recovery verified; alerting, incident ownership and exercised rollback still open |
| Remote CI | [Run `34730030719`](https://github.com/yapweijun1996/ERP-System/actions/runs/34730030719), head `d936a348e50d0b9edf7718ac1eadba1f5a17a4b6`, concluded `success`; all four Vitest shards, source/generated checks, Demo build, i18n matrix/report upload, desktop/mobile Browser smoke, Screen, transaction-list, operational-workspace, production public-subpath and cleanup steps passed | Remote CI regression-safety gate is closed for that revision; production/provider/OCR and human Pack/Print acceptance remain separate and open; [terminal CI evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-terminal.md) |
| Remote CI (TASK-237 candidate) | Repaired candidate [run `34746493412`](https://github.com/yapweijun1996/ERP-System/actions/runs/34746493412), head `b695a833ace3983149dd3728bbb1124fd010b250`, concluded `success`; all four Vitest shards and the combined source/generated, database, Demo, i18n, browser, Screen/layout, public-subpath and cleanup checks passed after the bounded shared-list readiness wait repair | That prior candidate run remains valid for `b695a833`; the later merged push run `34751368911` exposed a cold-run Screen-audit failure and the 30-second recovery-budget repair needs a fresh terminal CI run; production rollout/retention/disable, real provider/OCR and owner acceptance remain separate; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-remote-ci.md), [prior failure/repair evidence](docs/ai-native/evidence/TASK-237-2026-09-13-remote-ci-screen-audit-failure.md) and [current failure evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-ci-failure.md) |
| Durable workflow | Integrated TASK-236 repository acceptance on `3e93249`; route, retry-budget, child-process restart, scope-boundary and PostgreSQL evidence retained | Production/provider/business-owner acceptance remains separate |

Sources: [STATUS](docs/STATUS.md), [execution evidence history](docs/GOAL_EXECUTION_PLAN.md),
[TASK-234 evidence](docs/ai-native/evidence/TASK-234-2026-09-09.md),
[latest TASK-234 hosted evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-hosted-no-override.md),
[latest TASK-234 public bundle evidence](docs/ai-native/evidence/TASK-234-2026-09-13-public-bundle-recheck.md),
[latest TASK-237 Demo rerun evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-rerun.md),
[latest TASK-237 threshold evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-success.md),
[public recovery evidence](docs/ai-native/evidence/TASK-199-2026-09-11.md),
[TASK-238 blocker recheck](docs/ai-native/evidence/TASK-238-2026-09-13-owner-decision-blocker.md).
Do not reuse earlier “public 502” as the current blocker. Do not rerun an old
TASK-209 migration instruction without checking the actual target journal; the
recorded production journal already reaches migration 0111.

CI provisioning is defined in [.github/workflows/ci.yml](.github/workflows/ci.yml):
root dependency installation and sharded tests, followed by a validation job with
disposable PostgreSQL, web dependencies, static/schema checks, database tests and
Demo/browser gates. This describes configured coverage, not evidence that a particular
revision passed. `docs:check` scans README/docs, so these three root files also need
separate rendered-link validation.

### Existing durable-workflow candidate

The inspected worktree is `/private/tmp/erp-freeze-task234-20260911-b` on
`task-236-docs-final`. Its current HEAD is `103e4ef`, with source scope boundary
`bc726cc` and implementation commit
`fc64f34`, route/retry follow-up `7953efa`, process-boundary follow-up `702ccc6` and
scope-boundary follow-up `77829ce`,
`src/modules/agent/durableWorkflow.ts`, migrations 0112–0114 and
`docs/ai-native/evidence/TASK-236-2026-09-11.md`. These paths belong to that
candidate, not the current root. Locate it again with `git worktree list`; temporary
paths can disappear. The local `origin/main` ref also points to `fc64f34`; root
HEAD has not been pulled or merged because the worktree contains unrelated changes.

The candidate records durable runs/steps, leases, bounded retries, cancellation and
fresh permission checks, with local tests and disposable PostgreSQL/RLS proof.
Its registry and GOAL now mark TASK-236 done for repository scope after CI run
`34530777179`; the pulled implementation is integrated on `3e93249` with the
local worktree changes reapplied. The candidate has authenticated workflow-route
coverage, repeated retryable-failure exhaustion, disposable PostgreSQL child-process
kill/restart proof and foreign actor/Company-boundary coverage. Browser integration,
production/provider and business-owner acceptance remain separate. The route/retry
follow-up reported 2 files / 29 tests; the process-boundary suite reports 1 file /
2 tests and the combined suite reports 3 files / 33 tests. The current full
`test:postgres` gate reports 4 files / 5 tests. Generated/schema/permission/RLS/i18n/
pack checks also passed. See [TASK-236 evidence](docs/ai-native/evidence/TASK-236-2026-09-11.md).

## Open-task ledger

Owners are accountable roles to assign, not claims that a named person has accepted
work. `In progress` does not imply an external gate is available. The next exit is
a measurable deliverable, not a promise to finish the entire task in one session.

| Task | Status | Accountable role | Current gap | Next observable exit |
| --- | --- | --- | --- | --- |
| TASK-017 | blocked | Product owner + device tester | Physical-phone layout/PWA/business proof missing | Record one real-device journey, device/browser and owner verdict; emulation stays separate |
| TASK-193 | blocked | Identity engineer + mail operator | Real SMTP unavailable; Platform Superadmin recovery unimplemented; target RLS/delivery proof open | Separate tenant recovery from platform implementation; complete one scoped flow with expiry/replay and delivery evidence |
| TASK-199 | in_progress | Operations owner | Public route is healthy at the verified revision; the 2026-09-13 read-only recheck matched revision `03487b13ce838407d97cd00697bd2b54b4a7c918`, all 126 assets and seven checks. Source-controlled rollback handoff and default-deny availability/verification response cleanup also exist, but approved alert sink/incident route, named responder and exercised rollback evidence are missing | Connect the checker to the approved alert destination and responder, observe a test alert, then execute/document an approved rollback drill |
| TASK-201 | todo | Operations + database owner | Document telemetry now matches scan/extraction claimable statuses, records aggregate `queryDurationMs`, accepts a bounded transaction-local query timeout and has a source-controlled budget handoff validator; TASK-195/TASK-199 dependencies, representative budgets, off-machine DR and scale proof remain absent | After prerequisite closure, define workload/SLO/RPO/RTO and prove representative load plus isolated restore with measured outcomes |
| TASK-202 | in_progress | Finance owner + QA | Disposable PostgreSQL parity and authenticated API/browser evidence now pass; the production revision is freshly identified and healthy, but Pack still needs readable SG/MY source and a human Print verdict | Process readable SG/MY receipts on revision `03487b13ce838407d97cd00697bd2b54b4a7c918`; owner verifies selected contents and rendered/downloaded PDF |
| TASK-204 | in_progress | Qualified SG/MY tax owner | Effective-date/regime safeguards now fail closed on overlapping windows; current official-source review exposes a rental/leasing rate/exemption conflict and statutory policy sign-off is missing | Select the authoritative source/version, approve versioned rate/exemption/transitional cases and verify effective-date boundaries; do not label MY SST compliant |
| TASK-205 | in_progress | OCR operator + security owner | Source failure/recovery fixtures, gateway URL egress guard, bounded error persistence, bounded JSON response shape, 8 MiB response boundary including text-only fallback with advertised-size and invalid-metadata body cleanup, provider visual-fingerprint validation/persistence and tenant-scoped audited dead-letter retry action pass; Demo protocol passes; production gateway/account/region/retention/health/rotation/recovery not accepted | Record approved provider/data policy and a real extraction plus controlled recovery outcome |
| TASK-209 | blocked | Release owner | TASK-199 open; current release CI/role/RLS/backup evidence needs reconciliation | Replace stale migration assumptions with exact revision/journal/role evidence and close remaining release checks |
| TASK-231 | todo | Integration engineer + service owner | TASK-234 open; generic approved outbound MCP connector absent | Select one useful read-only connector and approved consent/egress scope after prerequisites |
| TASK-234 | in_progress | AI engineer + release owner | Hosted Demo publication, exact module-title rendering and governed My Receipts upload/persistence now pass; scanner-unavailable, real server/provider and human business acceptance remain open | Obtain approved provider/model/data-policy scope, then run the real receipt-to-Pack journey and record Finance/QA acceptance |
| TASK-236 | done | Workflow engineer + reviewer | Repository durable-workflow scope accepted; production/provider/business-owner evidence remains separate | Preserve the integrated run/step, lease, restart and PostgreSQL evidence; close only the remaining external acceptance gates |
| TASK-237 | todo | Evaluation owner + QA | S1 catalog, S2 deterministic gate, S3 Demo query-only threshold, local rollout/disable probe and current-candidate remote CI are recorded; owner-approved budgets, live receipt-action/provider scope and production rollout/disable evidence remain open | Obtain approved provider/model/data-policy/spend scope and numerical budgets; add redacted live cost/retry traces, then record production rollout/disable retention |
| TASK-238 | in_progress | Product owner + finance owner | S1 inventory and a concrete S2 proposal exist, but no owner-approved settlement policy or qualified C-SG/C-MY applicability decision is recorded | Approve or change the allocation/partial-payment/overpayment/reversal/no-installment rules and record qualified SG/MY applicability, then implement/verify the first agreed gap; [current blocker recheck](docs/ai-native/evidence/TASK-238-2026-09-13-owner-decision-blocker.md) |
| TASK-239 | todo | Release + product owner | Depends on remaining AI and inherited gates | Assemble exact candidate CI/UAT/operations matrix; release only with applicable gates satisfied |

Detailed evidence and scope: [inherited tasks](docs/ai-native/INHERITED_TASKS.md),
[TASK-202 Demo Pack/export](docs/ai-native/evidence/TASK-202-2026-09-11-codex-demo.md),
[AI packets](docs/AI_NATIVE_EXECUTION.md), [TASK-238 inventory](docs/ai-native/evidence/TASK-238-2026-09-09.md),
[domain contracts](docs/PROJECT_LOGIC.md). Registry dependencies remain authoritative.

## Prioritized improvement ideas

These are proposals inside existing tasks, not newly completed work. S/M/L are
relative engineering effort after prerequisites, not calendar estimates. Risk means
implementation/operational exposure. Business owner choices remain pending.

| Rank | Idea / existing task | Expected value | Effort / risk | First deliverable and acceptance |
| --- | --- | --- | --- | --- |
| 1 | Close the real receipt pilot / TASK-234 | Converts fixture confidence into a usable business result | M / medium | Approved readiness record; actual server-provider run binds exact confirmation to one persisted Pack, and independently verifies authorized artifact/hash plus sanitized usage |
| 2 | Accept readable Pack output / TASK-202 | Removes synthetic-artifact false confidence; supports #1 | S–M / low | Readable SG/MY source examples; selected source identities match the PDF, and finance owner records visual/print acceptance |
| 3 | Complete operational ownership / TASK-199 | Unblocks release and operations dependents | M / medium | Named responder and reversible drill plan; injected incident produces actionable alert, and approved rollback restores the verified release within recorded time |
| 4 | Operate durable workflows / TASK-236 | Keeps accepted run/step recovery evidence actionable | S review, M operations / medium | Preserve restart/RLS proofs and document production/provider/business-owner handoff before release |
| 5 | Decide one financial allocation slice / TASK-238 | Closes a concrete money workflow gap | M–L / high | Owner-approved ordinary sales-invoice allocation contract; partial allocation conserves balances, and overpayment/cross-currency cases reject or follow explicitly approved rules |
| 6 | Separate recovery scopes / TASK-193 | Makes hidden implementation work visible | M / high | Tenant and Platform recovery checklist; expiry/replay/isolation pass, and real delivery plus approved Platform recovery is evidenced separately |
| 7 | Approve SG/MY tax decision table / TASK-204 | Prevents unsupported tax-compliance claims | M / high | Qualified-owner rate/regime/exemption cases; interval boundaries are tested, and unsupported MY treatment fails closed |
| 8 | Prove OCR custody and recovery / TASK-205 | Converts enabled code into an operable document workflow | M / medium | Approved region/retention/provider and failure drill; real source extracts correctly, and rotation/dead-letter recovery preserves traceability without secrets |
| 9 | Ship one bounded external read / TASK-231 | Tests connector value without broad write exposure | M / medium | Approved document/calendar use case; least-privilege consent and SSRF/egress denial pass, and revocation removes access |
| 10 | Establish release evaluation and budgets / TASK-237 | Makes quality, latency and cost measurable | M / medium | Versioned case set; all 3 Demo runs meet GOAL thresholds, and owner-approved latency/cost budgets report measured pass/fail |
| 11 | Exercise recovery and scale with explicit targets / TASK-201 | Makes operability claims testable | L / high | Agreed workload/capacity/RPO/RTO; off-machine restore verifies data, and representative load reports p95/error/resource measurements |
| 12 | Use one release acceptance matrix / TASK-017/209/239 | Prevents mixing local, Demo and production evidence | M / medium | Candidate SHA × environment × journey × owner matrix; physical-device evidence is distinct, and each required gate links to matching source/release proof |

Quick wins are readiness/owner records, readable-source review and candidate inventory;
none substitutes for its task's exit. Larger investments are financial allocation,
durable integration, evaluation and scale. For TASK-238, current
[bank receipt code](src/modules/finance/bankReceipt.ts) handles Project Progress Claim
receipts; this is not ordinary sales-invoice allocation or Employee Expense Claims.
The S1 inventory's local 26-file/140-test record does not establish full market UAT.
Start with an owner-approved narrow allocation rule; do not infer financial policy.

## Operating and update cadence

At each work session, inspect current source/registry/worktrees, run the count check,
and choose one primary outcome. Keep one primary implementation writer; independent
review or investigation must have a bounded purpose. Urgent service recovery may
preempt the pilot with an explicit reason. No background schedule is created by this file.

At each verified checkpoint or genuine blocker change:

1. Record task/criterion, source revision plus dirty-state limits, environment, actor,
   expected/actual postconditions and a dated evidence link. Redact secrets.
2. Update packet steps only when their exits pass. Change registry status and goal
   checkmarks only to the extent supported; all four criteria, five steps and common
   DoD are required for Done. Record any reopening and preserve acceptance history.
3. Recompute this board, open ledger and registry fingerprint; update relevant STATUS,
   test/domain docs and KB. Keep detailed logs in dated evidence, not this dashboard.
4. Report the new outcome, remaining gap and next measurable action. If no gate changed,
   say “no acceptance delta” and identify why; do not count repeated tests or prose.

Evidence becomes suspect when affected code, configuration, dependency, schema,
provider/model, permissions or deployment changes. Revalidate the affected boundary;
old passing tests do not certify a new revision. A hash-consistent board still needs
human/source review of evidence quality. Do not silently replace an unavailable
resource with a fixture and claim the original gate passed.

## Session changes

| Date | Change | Acceptance impact |
| --- | --- | --- |
| 2026-09-11, prior operational work | Public Tunnel recovery verified with health, protected APIs and 126 asset hashes | Public-access gate resolved; TASK-199 remains in progress |
| 2026-09-11, this documentation review | Three root documents separated by responsibility; complete open ledger, candidate inventory and prioritized ideas added | No new capability or task closure |
| 2026-09-11, this documentation review | G07.3 reopened to match missing real server/provider acceptance | Criteria 28 → 27; tasks and S-checkpoints unchanged |
| 2026-09-11, Codex Demo evidence | Hosted Demo source readability, exact Pack totals, PDF hash/text read-back and PDF/Print control invocation recorded for TASK-202 | Demo acceptance slice strengthened; production readable-source and human Print verdict remain open |
| 2026-09-11, TASK-199/TASK-201 source-truth reconciliation | Marked pre-recovery 502 as historical and aligned Deployment/Scalability telemetry text with claim-aware non-blocking worker source | Documentation accuracy improved; alert sink/owner, rollback, budget and recovery acceptance remain open; [TASK-201 record](docs/ai-native/evidence/TASK-201-2026-09-11.md) |
| 2026-09-11, TASK-199 current verifier recheck | Re-ran the bounded public release verifier against `https://gmb01.xyz/erp` and matched health, setup, manifest, revision and all 126 asset hashes | Fresh public identity evidence; no alert, owner or rollback acceptance was claimed |
| 2026-09-11, TASK-201 local query-plan baseline | Ran source-equivalent eight queue aggregates with `EXPLAIN (ANALYZE, BUFFERS)` as `erp_worker` against the local production Compose database | 0–4 rows per queue and 0.032–0.052 ms scans provide a tiny-volume baseline only; no representative scale or budget acceptance claimed |
| 2026-09-11, TASK-201 claim-alignment repair | Aligned document scan/extraction telemetry `ready` predicates with worker claimable statuses and added an expired-lease regression; focused telemetry, lint, typecheck, web typecheck, Demo build and PGlite Demo gates pass | False-ready SLI risk is removed at source; representative query budget, alert ownership, backup/restore, capacity and failover evidence remain open; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md) |
| 2026-09-11, TASK-201 telemetry duration measurement | Added `queryDurationMs` to aggregate-only worker snapshots, preserving single-flight/non-blocking emission and existing queue predicates; focused telemetry 7/7, lint, both typechecks, PGlite Demo and Demo build pass | Duration is now observable for a future approved budget run; no SLO, alert, scale, restore or task-status acceptance is claimed; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#aggregate-duration-measurement--2026-09-11) |
| 2026-09-11, TASK-201 budget handoff checker | Added the read-only `check:worker-telemetry` validator with explicit `--max-query-ms` classification, aggregate-only schema/privacy checks and sanitized output; focused 4/4 tests and a Demo-shaped eight-queue record pass | Owner-approved threshold, representative PostgreSQL volume, alert delivery, restore/failover and reviewed operational ownership remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#source-controlled-budget-handoff-checker--2026-09-11) |
| 2026-09-11, TASK-201 transaction-local timeout handoff | Added optional `WORKER_TELEMETRY_QUERY_TIMEOUT_MS`, clamped to 1–120,000 ms and applied with `SET LOCAL` inside each telemetry transaction; focused telemetry tests pass 9/9 and Demo/PGlite accepts the same scoped setting | This is a bounded source handoff only; representative PostgreSQL cancellation/budget, alert ownership, restore/failover and capacity evidence remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#optional-transaction-local-query-timeout--2026-09-11t035857z) |
| 2026-09-11, TASK-201 isolated PostgreSQL timeout proof | Disposable PostgreSQL 16 cancelled `pg_sleep(200ms)` under a `25ms` transaction-local setting with SQLSTATE `57014` at 28ms; the setting reset to `0` after commit, telemetry returned 8 queues, and parity/concurrency plus 3 PostgreSQL integration files passed | Local cancellation semantics are now evidenced; representative 100–800 GB plans/volume, owner-approved p95/p99 budget, alert/restore/failover and production acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#isolated-postgresql-timeout-cancellation--2026-09-11t041409z) |
| 2026-09-11, TASK-201 synthetic queue-volume plan baseline | Disposable PostgreSQL 16 fixture used 25,000 synthetic rows per monitored queue (200,000 total); the real snapshot returned 8 queues in 49ms under 250ms, and source-equivalent plans were captured with `calendar-leave` at 169.348ms | Local 122MiB plan/volume baseline is recorded; required 100–800 GB workload, owner-approved p95/p99 budget, alert/restore/failover, capacity and production acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#synthetic-queue-volume-plan-baseline--2026-09-11t042327z) |
| 2026-09-11, TASK-201 calendar connection join experiment | Compared three PostgreSQL `EXPLAIN (ANALYZE, BUFFERS)` runs for the 25,000-row calendar aggregate: correlated `EXISTS` 14.176–15.116ms versus tenant-scoped derived enabled-connection `LEFT JOIN` 8.856–9.252ms; current source snapshot returned 25,000 ready leave events in 32ms and the 9-test telemetry suite passed | Calendar ready lookup is cheaper while disabled connections remain pending; representative 100–800 GB workload, owner-approved p95/p99 budget, alert/restore/failover, capacity and production acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-201-2026-09-11.md#calendar-connection-join-experiment-and-source-repair--2026-09-11t044232z) |
| 2026-09-11, TASK-199 rollback handoff | Added confirmation-gated `deploy/rollback-release.sh` with explicit application image references, no-Docker plan, temporary mode-0600 Compose override and private `/health` check; focused shell/plan/execute guards pass 1 file / 4 tests and the isolated fake-Docker path proves service scoping/cleanup | Production rollback, alert destination, incident owner and exercised recovery remain open; no registry status or acceptance count change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#source-controlled-rollback-handoff--2026-09-11) |
| 2026-09-11, TASK-199 public verifier recheck | Resolved a stale KB Tunnel note by directly checking `/erp/health` (HTTP 200) and running the complete verifier for revision `03487b13ce838407d97cd00697bd2b54b4a7c918`; all 126 asset hashes and seven checks pass | This is read-only release identity evidence; alert delivery, incident ownership and exercised rollback remain open; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#current-public-verifier-recheck--2026-09-11t032750z) |
| 2026-09-11, TASK-199 availability event handoff | Added `check:availability` around the release verifier with bounded timeout and sanitized healthy/degraded JSON; focused 3/3 fixture tests pass, and the public wrapper recheck reports revision `03487b13ce838407d97cd00697bd2b54b4a7c918`, 126 assets and seven checks healthy | The source event contract is ready for scheduler integration; approved alert sink, incident owner, delivered alert and exercised rollback remain open; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#source-controlled-availability-event-handoff--2026-09-11) |
| 2026-09-11, TASK-199 availability event sanitization | Unexpected verifier exceptions now map to a fixed message while verifier codes and known bounded messages remain stable; focused availability tests pass 5/5 including internal URL/detail and invalid-option redaction fixtures | The source event contract is safer for scheduler integration; approved alert sink, incident owner, delivered alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#availability-event-unexpected-error-sanitization--2026-09-11t050017z) |
| 2026-09-11, TASK-199 default-deny alert delivery boundary | Added fixed-message degraded/recovered events plus an HTTPS host-allowlisted delivery adapter with credential/query/fragment and redirect rejection, bounded timeout and response-body cleanup; focused fixture passes 13/13 | Source alert delivery is now reviewable without sending an external notification; approved sink, incident owner, delivered alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#default-deny-alert-delivery-boundary--2026-09-11) |
| 2026-09-11, TASK-199 deterministic alert dedupe | Availability events now carry a secret-free SHA-256 `dedupeKey` stable across scheduler retries and deliver it as the sink `idempotency-key`; focused availability regression passes 1 file / 14 tests | Source alert retries are now deduplicable; approved sink, incident owner, delivered production alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#deterministic-alert-dedupe-key--2026-09-11t092708z) |
| 2026-09-11, TASK-199 degraded-code dedupe regression | Added a focused retry/separation assertion for controlled degraded codes: same `revision_mismatch` identity remains stable while `health_mismatch` produces a new key; availability regression passes 1 file / 15 tests | The source contract now covers both recovered revision identity and degraded-code identity; approved sink, incident owner, delivered production alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#degraded-code-dedupe-regression--2026-09-11t093423z) |
| 2026-09-11, TASK-199 current availability input | `npm run check:availability` against `https://gmb01.xyz/erp` exited 0 with healthy revision `03487b13ce838407d97cd00697bd2b54b4a7c918`, 126 files and all seven verifier checks true | Fresh read-only event input confirms the public release identity; no alert sink, responder or rollback drill was exercised, so TASK-199 remains in progress; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#current-availability-event-input--2026-09-11t100924z) |
| 2026-09-11, TASK-199 release verifier response cleanup | Release verifier now cancels early-failing response bodies and releases reader locks on stream errors; verifier/availability regression passes 2 files / 24 tests plus lint, typechecks, Demo and Demo build | Source resource cleanup is strengthened; approved alert sink, incident owner, delivered alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#release-verifier-response-cleanup--2026-09-11t110150z) |
| 2026-09-11, TASK-199 streamed response reader cleanup | Release verifier now cancels a streamed reader when reading fails before returning the fixed `evidence_read_error`, then releases its lock; verifier/availability regression passes 2 files / 25 tests | Source probe cleanup covers failed reads as well as early URL/size rejection; approved alert sink, incident owner, delivered alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#streamed-response-reader-cleanup--2026-09-11t120654z) |
| 2026-09-11, TASK-199 immutable rollback references | `deploy/rollback-release.sh` now requires lowercase `@sha256:<64-hex>` image references before Docker; mutable tags are rejected by the no-Docker plan, and rollback regression passes 1 file / 5 tests | Rollback provenance is source-enforced; approved alert sink, incident owner, delivered alert and exercised production rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#immutable-rollback-image-references--2026-09-11t133226z) |
| 2026-09-11, TASK-199 canonical alert scheduler handoff | Added `check:availability-alert`; it reuses the verifier and default-deny delivery adapter, stays dry-run without endpoint/allowlist, passes 1 file / 7 tests and returned a healthy 126-asset public dry-run | Source scheduler handoff is reviewable; approved sink, incident owner, delivered production alert and exercised rollback remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-199-2026-09-11.md#canonical-availability-alert-scheduler-handoff--2026-09-11t134731z) |
| 2026-09-11, TASK-205 gateway URL egress guard | Shared scanner/local-OCR/BYOK-Vision driver construction rejects embedded credentials, query parameters and fragments; focused processing-driver regression passes 2 files / 22 tests and common Demo/PostgreSQL/docs gates pass | Source egress safety is strengthened; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#gateway-url-egress-guard--2026-09-11t061126z) |
| 2026-09-11, TASK-205 HTTP redirect hardening | Shared scanner/local-OCR/BYOK-Vision HTTP drivers now pass `redirect: 'error'` to every document request; focused processing-driver regression passes 2 files / 26 tests | Source egress is fail-closed for redirect handling; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#http-redirect-fail-closed-guard--2026-09-11t065046z) |
| 2026-09-11, TASK-205 bounded response body | Shared scanner/local-OCR/BYOK-Vision responses are streamed with an 8 MiB cap before JSON parsing, including missing `Content-Length`; focused processing-driver regression passes 2 files / 28 tests | Source memory-safety boundary is strengthened; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#response-body-size-boundary--2026-09-11t070308z) |
| 2026-09-11, TASK-205 advertised response-size cleanup | Shared scanner/local-OCR/BYOK-Vision drivers now cancel an unconsumed body before rejecting an advertised `Content-Length` above 8 MiB; processing/driver/readiness regression passes 3 files / 41 tests | Source bounded-response ownership is strengthened; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#advertised-response-size-cleanup--2026-09-11t111123z) |
| 2026-09-11, TASK-205 invalid response-size declaration cleanup | Shared scanner/local-OCR/BYOK-Vision drivers reject malformed, non-decimal or unsafe `Content-Length` before parsing, cancel the unconsumed body and return a bounded application error; processing/driver/readiness regression passes 3 files / 42 tests | Source transport metadata now fails closed with cleanup; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#invalid-response-size-declaration-cleanup--2026-09-11t111958z) |
| 2026-09-11, TASK-205 bounded JSON response shape | Shared scanner/local-OCR/BYOK-Vision drivers now reject syntax-invalid JSON and non-object JSON with one bounded application error before field access; processing/driver/readiness regression passes 3 files / 42 tests | Source provider-response contract is stable for malformed shapes while response-size errors remain distinct; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#bounded-json-response-shape--2026-09-11t113329z) |
| 2026-09-11, TASK-205 body-less response bound | The shared HTTP driver now byte-checks text-only successful responses against the same 8 MiB limit before JSON parsing; processing/driver/readiness regression passes 3 files / 43 tests | Source bounded-response ownership covers both streamed and body-less runtimes; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#body-less-response-bound--2026-09-11t114655z) |
| 2026-09-11, TASK-205 streamed response reader cleanup | Streamed scanner/local-OCR/BYOK-Vision response reads now cancel the reader on transport failure before rethrowing the original error and always release its lock; processing/driver/readiness regression passes 3 files / 44 tests | Source response cleanup covers both bounded overflow and failed reads; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#streamed-response-reader-cleanup--2026-09-11t115624z) |
| 2026-09-11, TASK-205 failed response-body cleanup | Failed scanner/local-OCR/BYOK-Vision HTTP responses now cancel unconsumed bodies before the fixed status error; focused processing-driver regression passes 2 files / 29 tests | Source resource cleanup is strengthened; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#failed-response-body-cleanup--2026-09-11t072243z) |
| 2026-09-11, TASK-205 authenticated dead-letter retry | `POST /api/documents/:documentId/actions/retry-processing` now validates the tenant-bound document version, requires `documents.governance.manage`, requeues the existing extraction chain and records an idempotent audit event; API/PGlite recovery regression passes 2 files / 14 tests and full Vitest passes 208 files / 932 tests with 3 skipped files/tests | Local/API manual-recovery boundary is strengthened; delivered production dead-letter alerting, responder ownership, approved provider scope and real recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#authenticated-dead-letter-retry-action--2026-09-11t075758z) |
| 2026-09-11, TASK-205 bounded worker error persistence | Worker scan/extraction retry and dead-letter records now persist fixed application-owned messages; synthetic credential/URL provider errors are absent from document jobs and processing outbox signals; focused processing/driver regression passes 2 files / 23 tests | Source privacy boundary is strengthened; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#bounded-worker-error-persistence--2026-09-11t062707z) |
| 2026-09-11, TASK-205 source/configured provider readiness | Added tenant-scoped `GET /api/integration/document-processing-readiness` and a secret-free domain projection that separates local OCR/BYOK source capability, Company policy/connector configuration and live health evidence; focused readiness/API regression passes 2 files / 5 tests, with credential-only Vision remaining unverified | Source readiness is now explicit without exposing encrypted credentials or crossing Company scope; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#source-configured-provider-readiness-projection--2026-09-11) |
| 2026-09-11, TASK-205 cross-Master readiness isolation | Readiness regression now proves a configured `M1/C-SG` Vision connector is invisible to foreign Master `M2/C-SG`, which returns the local-OCR default with no endpoint or credential; readiness/API tests pass 2 files / 5 tests | Source tenant boundary is directly covered across both Company and Master scope; approved provider gateway/account/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#cross-master-readiness-isolation-regression--2026-09-11t093744z) |
| 2026-09-11, TASK-205 HTTP readiness scope tamper | Authenticated readiness API regression proves client-supplied `masterFn`/`companyFn` query parameters are ignored and the session-scoped response contains no foreign identifiers; readiness/API tests pass 2 files / 5 tests | Source tenant boundary now covers HTTP query tampering as well as cross-Master projection; approved provider gateway/account/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#http-readiness-scope-tamper-regression--2026-09-11t094224z) |
| 2026-09-11, TASK-205 readiness invalidation after connector pause | Readiness regression proves a previously healthy connector loses `externalProviderReady` after pause even when historical `lastSuccessAt` remains; readiness 1 file / 4 tests, connector 1 file / 6 tests and API 1 file / 2 tests pass | Source health evidence is now subordinate to current enabled/status state; approved provider gateway/account/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#readiness-invalidation-after-connector-pause--2026-09-11t094912z) |
| 2026-09-11, TASK-205 paired readiness health evidence | Readiness now requires paired `lastCheckedAt` and `lastSuccessAt` timestamps; a historical success without its health-check timestamp remains `configured-provider-unverified`; focused processing/driver/readiness/connector regression passes 4 files / 51 tests, while the authorized Demo probe returned session 201 and completed response 200 | Source evidence closes the missing-timestamp misclassification; Demo/Codex OCR remains synthetic and needs no user action, while production gateway/account/region/retention, live rotation/revocation, delivered alert and controlled recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#paired-health-check-evidence--2026-09-11t121730z) |
| 2026-09-11, TASK-205 persisted credential-envelope revalidation | Connector enable, health-check and readiness now revalidate required stored credentials with `isEncryptedToken`; a malformed non-empty envelope fails closed, remains unhealthy/unready and is never serialized; processing/driver/readiness/connector regression passes 4 files / 53 tests | Source credential boundary is strengthened without exposing secrets or changing tenant/approval/fallback behavior; production provider/account/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#persisted-credential-envelope-revalidation--2026-09-11t123127z) |
| 2026-09-11, TASK-205 BYOK credential revalidation at policy and worker boundaries | BYOK Vision policy selection and both worker extraction guards now require `isEncryptedToken`; malformed persisted credentials fail closed before Vision egress and do not trigger local OCR; focused policy/processing/driver/API/governance regression passes 5 files / 52 tests | Source fail-closed coverage is strengthened without changing tenant, approval or manual-retry policy; approved provider gateway/account/model/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#byok-credential-revalidation-at-policy-and-worker-boundaries--2026-09-11t130554z) |
| 2026-09-11, TASK-193 temporary credential envelope revalidation | Employee account create/reset reject malformed envelopes before writes; active reveal validates persisted structure and maps malformed/tampered credentials to bounded `temporary_credential_unavailable` output without crypto detail; HR module/API regression passes 2 files / 16 tests | Local credential-custody boundary is strengthened; Platform Superadmin recovery, production SMTP/delivery, PostgreSQL/RLS and owner acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-193-2026-09-09.md) |
| 2026-09-11, TASK-205 Demo parity gate | After the readiness regression, `npm run demo` passes all PGlite transaction/rollback/approval/stock/GL assertions and `npm run build:demo` completes with exit code 0; no generated schema or migration changed | Local Demo/PGlite parity remains green; real provider, production gateway/account/region/retention, live rotation/revocation and dead-letter alert/manual recovery remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#demo-parity-gate-after-readiness-regression--2026-09-11t095323z) |
| 2026-09-11, current full regression | `npm test -- --reporter=dot` passes 209 files / 943 tests with 3 skipped files/tests (212 files / 946 tests total) in 1330.15 seconds; PostgreSQL target separately passes 3/3 against the disposable PostgreSQL 16 instance | Current source/test regression is green after the TASK-205 readiness projection; no task, criterion or checkpoint count changed; production, provider and external alert acceptance remain separate; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#full-regression-recheck--2026-09-11t085626z) |
| 2026-09-11, TASK-205 HTTP driver-to-worker failure boundary | Added a cross-layer 401/500 HTTP Vision regression; extraction remains failed with `rawText=null` and bounded error, and local OCR is not called; processing/driver tests pass 2 files / 31 tests plus lint, typechecks, Demo and Demo build | Non-success provider responses are now directly evidenced as unsafe at the worker boundary; production provider configuration, rotation/revocation, alert/recovery and owner acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#http-vision-driver-to-worker-failure-boundary--2026-09-11t101459z) |
| 2026-09-11, TASK-205 HTTP visual-fingerprint propagation | HTTP Vision now preserves and normalizes a provider-supplied 64-character hexadecimal visual fingerprint; invalid type/format fails closed, and the driver-to-worker test persists the value; processing/driver tests pass 2 files / 37 tests plus lint, typechecks, Demo and Demo build | Provider provenance is no longer silently dropped at the HTTP boundary; live provider/account/region/retention, rotation/revocation, alert/recovery and owner acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#http-vision-visual-fingerprint-propagation--2026-09-11t104542z) |
| 2026-09-11, TASK-234 candidate recheck | Reviewed detached `02f28fe` upload-envelope repair, ran candidate lint/typechecks, focused 3-test capability check, PGlite Demo, Demo build, docs and diff gates; temporary dependency/test files were removed | Candidate evidence is clean and reviewable; publication, hosted post-push verification and real-provider/OCR acceptance remain open; CI for the separately published pre-repair revision is recorded below; [dated record](docs/ai-native/evidence/TASK-234-2026-09-11-codex-demo.md) |
| 2026-09-11, TASK-234 public candidate recheck | Read-only Pages manifest/hash verification passed (136 files; 135 served assets); fresh Finance Preparer Demo showed the published My Receipts bundle still hides upload controls because it reads the response envelope before unwrapping `data` | Hosted pre-repair gap is confirmed; exact candidate publication and post-push upload verification remain open; [dated record](docs/ai-native/evidence/TASK-234-2026-09-11-codex-demo.md#public-pages-candidate-recheck--2026-09-11t023929z) |
| 2026-09-11, TASK-204 official-source recheck | Rechecked current IRAS and Royal Malaysian Customs/MOF rates, thresholds and transitions against the seeded resolver; recorded the rental/leasing source conflict and preserved fail-closed scope | Review packet is stronger and current; qualified tax-owner approval, authoritative source selection and production configuration remain open; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md) |
| 2026-09-11, TASK-204 effective-date ambiguity guard | Overlapping effective tax-rule rows now return no match; 2 repository/tax files / 16 tests plus lint, typechecks, Demo and Demo build pass | Source ambiguity is fail-closed while owner decisions remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md#effective-date-ambiguity-guard--2026-09-11t105346z) |
| 2026-09-11, TASK-204 purchasing fixture repair | Full regression exposed duplicate identical fixture rows being treated as ambiguous; the fixture now reuses the tenant-scoped `SR` rule for repeated setup, and purchasing 11 files / 60 tests plus repository/localization/purchase-return 3 files / 22 tests pass | Production effective-date, classification, official-source and qualified-owner acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md#purchasing-fixture-preserves-ambiguity-guard--2026-09-11t150229z) |
| 2026-09-11, current full regression after TASK-204 fixture repair | Current root `npm test -- --reporter=dot` passes 210 files / 984 tests with 3 PostgreSQL-dependent files / 3 tests skipped because no PostgreSQL target is configured | Full local Vitest regression is green; qualified tax-owner, production configuration, provider, alerting, deployment and Print acceptance remain separate; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md#full-current-root-regression-after-fixture-repair--2026-09-11t152424z) |
| 2026-09-11, TASK-204 disposable PostgreSQL parity | Using the existing disposable `codex-erp-postgres-s5` PostgreSQL 16 target, `POSTGRES_URL=... npm run test:postgres -- --reporter=dot` passes 3 files / 3 tests in 12.22 seconds after the purchasing fixture repair | Local PostgreSQL parity is green; qualified SG/MY tax-owner approval, production configuration, provider, alerting, deployment and Print acceptance remain separate; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md#disposable-postgresql-parity-after-fixture-repair--2026-09-11t153034z) |
| 2026-09-11, TASK-204 Company/regime isolation regression | Added a cross-Company/foreign-Master tax lookup regression for identical `SR` codes with GST/SST-specific rates; focused repo test passes 1 file / 10 tests and the 4-file repository/localization/purchasing regression passes 31/31; complete current-root Vitest passes 210 files / 985 tests with 3 PostgreSQL-dependent files / 3 tests skipped | Tenant/regime lookup evidence is stronger without changing production logic; qualified SG/MY tax-owner approval, production configuration, provider, alerting, deployment and Print acceptance remain separate; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-204-2026-09-11-source-review.md#company-and-regime-isolation-regression--2026-09-11t155951z) |
| 2026-09-11, TASK-205 local OCR HTTP worker extraction | A loopback-only Tesseract 5.5.3 endpoint carried a readable synthetic receipt through `createHttpLocalOcrExtractor` and `processDocumentJobBatch`; one clean scan and one `local_ocr` extraction persisted with source/output hashes; durable processing regression passes 1 file / 17 tests and the 4-file document/driver/readiness/control-plane regression passes 52/52 | Local HTTP OCR source/worker evidence is stronger; production gateway/account/region/retention, live rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; no count/criterion/checkpoint/status change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#local-ocr-http-worker-extraction--2026-09-11t161239z) |
| 2026-09-11, TASK-205 OCR worker full regression and parity gates | Current root `npm test -- --reporter=dot` passes 210 files / 986 tests with 3 PostgreSQL-dependent files / 3 tests skipped because the full run has no default PostgreSQL URL; the explicit disposable PostgreSQL target passes 3 files / 3 tests; lint, both typechecks, Demo, Demo build, docs check, root Markdown/link review and `git diff --check` pass | Local OCR worker evidence is fully regression-gated across PGlite and disposable PostgreSQL; no task, criterion or checkpoint count changed; production provider/account/model/region/retention, live rotation/revocation, delivered alert/recovery and owner acceptance remain open; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#verification-gates-after-local-ocr-http-worker--2026-09-11t163920z) |
| 2026-09-11, TASK-205 cross-tenant Local OCR worker scope | One shared worker claimed `M1/C-SG` and `M1/C-MY` jobs, sent each exact source byte/hash to Local OCR and persisted each result under its matching composite scope; focused processing passes 1 file / 18 tests and the 4-file document/driver/readiness/control-plane regression passes 53/53 | Worker tenant-boundary evidence is stronger without changing production RLS or task status; production provider/account/model/region/retention, live rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; no count/criterion/checkpoint change; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#cross-tenant-local-ocr-worker-scope--2026-09-11t164628z) |
| 2026-09-11, TASK-205 cross-tenant full regression and parity recheck | Current root Vitest passes 210 files / 987 tests with 3 PostgreSQL-dependent files / 3 tests skipped; diagnostic isolated PostgreSQL files pass 1/1 each and the final serial disposable PostgreSQL 16 suite passes 3 files / 3 tests after one concurrent harness observation returned two assertion failures | Cross-tenant worker evidence is fully regression-gated; the concurrent PostgreSQL harness observation is retained as a stability note and does not change task counts; production provider/account/model/region/retention, rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#verification-after-cross-tenant-scope-regression--2026-09-11t170811z) |
| 2026-09-11, TASK-205 canonical PostgreSQL parity clean-window rerun | After the long local Vitest run terminated, the unmodified `POSTGRES_URL=... npm run test:postgres -- --reporter=dot` command passed 3 files / 3 tests in 11.83 seconds; the earlier concurrent observation remains separately recorded | Canonical PostgreSQL parity is confirmed without changing the test script or registry counts; production provider/account/model/region/retention, rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#canonical-postgresql-parity-rerun-after-full-regression--2026-09-11t171223z) |
| 2026-09-11, TASK-205 documentation gates after parity rerun | Exact GOAL validator passes with 226 done / 6 in progress / 5 todo / 3 blocked, 27/48 criteria and 36/60 checkpoints; `npm run docs:check` passes 79 Markdown files / 795 local links, root review reports `8 196 0`, and `git diff --check` passes | Documentation consistency is current; repeated gates add no capability progress and no task/criterion/checkpoint status changes; production provider/account/model/region/retention, rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#documentation-gates-after-canonical-postgresql-parity--2026-09-11t171548z) |
| 2026-09-11, TASK-205 cross-tenant extraction policy and credential routing | One shared worker processed `C-SG` Local OCR and `C-MY` BYOK Vision jobs; each received only its own source bytes/hash and policy, Malaysia received its own region/model/base URL/credential, and persisted rows retained the matching provider/scope; focused processing 1 file / 19 tests and four-file regression 54/54; full local 210/988 with 3 PG-dependent tests skipped; canonical PostgreSQL 3/3 | Tenant/policy/credential routing evidence is stronger across Local OCR and Vision without changing task counts; production provider/account/model/region/retention/health, rotation/revocation, dead-letter alert/recovery and owner acceptance remain open; [dated record](docs/ai-native/evidence/TASK-205-2026-09-11-source-review.md#cross-tenant-extraction-policy-and-credential-routing--2026-09-11t174711z) |
| 2026-09-11, TASK-202 Pack Print API artifact boundary | Authenticated Company Receipt Pack `action=print` now has a focused contract regression: HTTP 200 `application/pdf`, inline disposition, private no-store headers, bounded artifact/source hashes, `%PDF` body prefix and `pdf_print` audit under the matching Company scope; full Company Receipts API file passes 1/8 and the new case 1/1 | Local API download/print semantics are directly evidenced without changing Pack lifecycle or task counts; production readable SG/MY source replacement and human Finance/QA Print acceptance remain open; [dated record](docs/ai-native/evidence/TASK-202-2026-09-11-codex-demo.md#api-print-artifact-boundary--2026-09-11t180836z) |
| 2026-09-11, TASK-234 remote CI terminal recheck | Read-only GitHub Actions query confirms run `34423634351` concluded `cancelled`; all four Vitest shards passed, but the combined typecheck/transaction/Demo-build job stopped during the i18n browser matrix | Corrected stale `in progress` wording; no green remote CI or task/criterion/checkpoint promotion is claimed; [dated record](docs/ai-native/evidence/TASK-234-2026-09-09.md) |
| 2026-09-11, TASK-234 published-revision CI recheck | Read-only GitHub Actions query confirms run `34539106998` passed for published pre-repair revision `3e93249`; four Vitest shards, typecheck/transaction/Demo build, i18n browser matrix, smoke and layout audits all passed | This is hosted pre-repair evidence, not current root or detached upload-repair candidate acceptance; publication and post-push upload verification remain open; [dated record](docs/ai-native/evidence/TASK-234-2026-09-09.md) |
| 2026-09-11, TASK-234 Demo gateway response cleanup | Browser Demo gateway cancels unconsumed 403/503/redirect response bodies before bounded errors; denied-session path dispatches no inference request; gateway 1-file/10-test and assistant 3-file/32-test regressions, lint/typechecks, Demo/build and desktop/375px E2E pass | Source/Demo transport robustness is stronger; no provider/production acceptance, release-owner authorization, task/criterion/checkpoint or count change; [dated record](docs/ai-native/evidence/TASK-234-2026-09-09.md) |
| 2026-09-11, TASK-234 Agent persisted credential-envelope revalidation | Agent provider public views now use `isEncryptedToken`; malformed stored credentials are unconfigured/disabled with no label, and updates fail closed until clear or valid replacement; provider/API/assistant regression passes 3 files / 30 tests | Local TASK-234/S2 secret-safety evidence is strengthened without changing tenant, approval, Demo/PGlite parity or status; real provider account/model/region/retention, live model/OCR, production and human acceptance remain open; no count/criterion/checkpoint change; [dated record](docs/ai-native/evidence/TASK-234-2026-09-09.md) |

Documentation acceptance: run the GOAL count command, `npm run docs:check`, separately
render/check links in GOAL/PROGRESS/GOAL_PROMPT, inspect the final diff and run
`git diff --check`; read back the concise project KB update. Runtime gates are outside
this documentation-only change and must not be reported as newly passed.

Verification recorded for the prior documentation update: the read-only validator passes, all 48 acceptance
strings match the registry, and only G07.3 changed checkbox state. The registry is
byte-for-byte unchanged. Isolated negative checks reject a stale total, changed
acceptance text and a missing open-task row. Markdown rendering verifies 78 local
link targets/anchors across the three root files; three pre-existing evidence anchors
were repaired. The repository docs checker passes 73 files / 774 local links.
Final `git diff --check` passed. The project goal KB item
`24435a44-ca84-4794-a242-3d10bae8a7ab` was updated and read back exactly.
These are documentation checks, not new application test results.

Verification recorded for the 2026-09-11 TASK-201 runtime repair: the exact
GOAL count/dependency/fingerprint validator passes with 240 registry rows (226
done / 6 in progress / 5 todo / 3 blocked), 27/48 criteria and 36/60 checkpoints;
`npm run docs:check` passes 77 Markdown files / 784 local links; the rendered root
Markdown review passes 81 links; and `git diff --check` passes. The focused telemetry
test passes 1 file / 7 tests; lint, root/web typechecks, Demo build and PGlite Demo
pass. `npm run test:postgres` was invoked but its three configured files were all
skipped because no PostgreSQL test URL was available, so no PostgreSQL pass is claimed.

## Continuation resource check — 2026-09-11

Candidate reconciliation added no accepted capability: tasks/criteria/checkpoints
delta **0/0/0**. Count totals remain unchanged; the registry fingerprint above
includes the new source-review record. TASK-234 is still the next acceptance exit.
The user subsequently authorized the existing Demo endpoint with Codex OCR/review.
That Demo run is complete; no user action or separate provider credential is pending
for it. The separate server-provider configuration was inventoried and locally revalidated; no live provider account/model call or production acceptance is claimed.

The 2026-09-11 TASK-201 PostgreSQL follow-up used only the empty disposable
`codex-erp-postgres-s5` container. A 25ms transaction-local budget cancelled a
deliberate 200ms sleep with SQLSTATE `57014` at 28ms, and a new connection showed
the default timeout `0` after commit; the configured telemetry snapshot returned
8 queues. `POSTGRES_URL=... npm run demo` passed parity/concurrency and
`npm run test:postgres` passed 3 files / 3 tests. This closes local cancellation
semantics only; representative queue volume/plans, owner-approved p95/p99
budgets, alert/restore/failover and production acceptance remain open. The exact
GOAL validator still passes with 226/240 done, 6 in progress, 5 todo, 3 blocked,
27/48 criteria and 36/60 checkpoints; `npm run docs:check` passes 79 files / 792
links, root Markdown review passes 95 local links, and `git diff --check` passes.
Evidence and KB read-back: [TASK-201 PostgreSQL timeout record](docs/ai-native/evidence/TASK-201-2026-09-11.md#isolated-postgresql-timeout-cancellation--2026-09-11t041409z),
KB item `ab6adbe0-b8ee-4c96-8400-a6e118f62036`.
The upload UI fix and targeted verification are actual engineering progress, while
full task/criterion/checkpoint counts remain unchanged.

The follow-up calendar connection join experiment used a fresh temporary PostgreSQL
database in the same disposable container. The current source keeps queue-wide
aggregates and worker RLS, but evaluates enabled calendar connections through a
tenant-scoped derived `LEFT JOIN`; 25,000 synthetic leave events remained pending and
ready as expected, and the source calendar snapshot completed in 32ms. The comparison
and focused 9/9 telemetry test result are recorded in the [TASK-201 join evidence](docs/ai-native/evidence/TASK-201-2026-09-11.md#calendar-connection-join-experiment-and-source-repair--2026-09-11t044232z).
This is a local query improvement only; the task counts, criteria and checkpoints are
unchanged.

The project KB connector recovered during this continuation. `kb_list` resolved
`erp-system-project-logic` to UUID `ef47bf4b-83e1-42b2-a412-66912d04ea24`, and the
source-backed reconciliation item was synchronized and read back successfully.
The KB remains continuity context; current source, tests and STATUS/SPEC docs remain
authoritative.

## Demo authorization boundary recheck — 2026-09-11

The user reconfirmed that the existing Demo endpoint may be used directly and that
Codex may perform the AI OCR/receipt/PDF review without any manual user action. This
matches the already recorded Demo evidence and creates no new capability, criterion or
checkpoint. The public Pages `release.json` still reports revision
`3e93249e34ff607fc693c1ad7b72e020df25825c`, while the verified local upload-repair
candidate `02f28fe5a3aaa69b1d6f63c09cf00a1415a8dca4` remains unpushed. The exact
missing resource is release-owner authorization for external push and Pages
deployment; the next measurable exit is publication followed by a fresh Hosted Demo
upload check without a screen override. The confirmation is recorded in KB item
`a9237e74-94ab-4612-9696-dbf411256c56` and does not authorize provider credentials,
production writes or business-owner acceptance.

2026-09-11, TASK-234 current hosted/local recheck | Fresh public Pages Chromium
at revision `3e93249e34ff607fc693c1ad7b72e020df25825c` still rendered My Receipts
with zero camera/file/capture controls and no console errors; the local response-
envelope repair passed the focused 3-test screen regression and Company Receipts
desktop/mobile E2E | Hosted gap remains. The exact missing resource is release-
owner authorization to publish candidate `02f28fe5a3aaa69b1d6f63c09cf00a1415a8dca4`,
then repeat the hosted upload check without a screen override. See [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-11-codex-demo.md#current-public-and-local-candidate-recheck--2026-09-11t100220z).
| 2026-09-12, TASK-234 parameterized UI text repair | Removed redundant outer HTML escaping from parameterized localized text and verified five locale module titles plus an ampersand-containing access message; local Demo/browser gates pass | UI rendering evidence strengthened; no task, criterion or checkpoint count changed; real provider, release-owner publication and production acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-12-i18n-text.md) |
| 2026-09-13, TASK-234 upload/title candidate reconciliation | Combined the reviewed My Receipts `{data, meta}` capability-envelope repair with the parameterized title/i18n fixes; the source handoff is committed as `5e983e9`, and Company Receipts/Receipt Assistant E2E, lint, typechecks, Demo/build, i18n and docs gates pass; the full route audit stopped after 60 seconds during Chromium enumeration | Local source is committed but not published; release-owner authorization, hosted upload verification and the real server/provider/business gates remain open; no task, criterion or checkpoint count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-upload-title-candidate.md) |
| 2026-09-13, documentation fragment reconciliation | Repaired 14 stale root/evidence fragment links and added stable TASK-236 S2–S5 anchors; root Markdown review passes 3 files / 170 local links / 0 missing, with GOAL validator, docs:check and diff check also passing | Documentation navigation is current; no task, criterion, checkpoint or capability count changed; real provider, publication, production and owner gates remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-docs-reconciliation.md) |
| 2026-09-13, STATUS current/history boundary reconciliation | Clarified the duplicate status heading as a historical evidence log and completed the interrupted dirty-workspace regression paragraph; no source or capability count changed | Current STATUS navigation is unambiguous while all prior dated evidence remains intact; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-status-log-reconciliation.md) |
| 2026-09-13, STATUS local regression sentence reconciliation | Completed the truncated phrase in the 2026-09-11 local regression paragraph so it explicitly identifies local dirty-workspace evidence and keeps PostgreSQL/production/Tunnel/OCR/human gates separate | Documentation clarity only; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-status-log-sentence-reconciliation.md) |
| 2026-09-13, TASK-205 source safety/readiness boundary | Focused processing/driver/connector/readiness/retry implementation and API tests pass 6 files / 65 tests; lint, both typechecks, PGlite Demo, Demo build, docs and diff gates pass | Local source/API evidence now covers bounded errors, response cleanup, malformed credential fail-closed behavior, tenant-scoped readiness and audited retry; production provider/account/region/retention/health/rotation/recovery and owner acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-205-2026-09-13-source-boundary.md) |
| 2026-09-13, TASK-205 final documentation and KB reconciliation | Re-read PROJECT_LOGIC/STATUS and KB item TASK-205 source safety/readiness boundary — 2026-09-13; GOAL validator passes 227/240 tasks, 31/48 criteria and 41/60 checkpoints with no dependency-ready Todo; npm run docs:check passes 86 Markdown files / 803 local links; root review passes 3 files / 174 local links / 0 missing; git diff --check and conflict-marker scan pass | Documentation and KB are synchronized with the committed local source boundary; no task, criterion, checkpoint or capability count changed; production provider/account/region/retention/health/rotation/recovery and owner acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-205-2026-09-13-source-boundary.md) |
| 2026-09-13, TASK-199 availability and rollback source handoff | Committed verifier response cleanup, bounded sanitized availability events, stable dedupe keys, default-deny alert delivery and immutable application-only rollback guards; focused regression passes 4 files / 37 tests plus lint, root/Web typechecks, PGlite Demo and Demo build | Local source/fixture/Demo boundary is committed; approved alert sink, incident responder, delivered production alert and exercised production rollback remain open; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-199-2026-09-13-source-handoff.md) |
| 2026-09-13, TASK-199 public availability recheck | Read-only `npm run check:availability` against `https://gmb01.xyz/erp` returned healthy for revision `03487b13ce838407d97cd00697bd2b54b4a7c918`; all seven release checks passed across 126 manifest assets | Public availability and exact release identity are freshly verified; no alert sink, incident responder, delivered alert or rollback drill was exercised, so TASK-199 remains in progress; [dated evidence](docs/ai-native/evidence/TASK-199-2026-09-13-public-availability.md) |
| 2026-09-13, TASK-201 bounded worker telemetry handoff | Committed query-duration observations, bounded transaction-local timeout, claim-aligned document/calendar telemetry and secret-free NDJSON validator; stdin smoke and focused regression pass 2 files / 14 tests plus lint, typechecks, PGlite Demo and Demo build | Local source/fixture/Demo boundary is committed; TASK-199 dependency, owner-approved production SLO/query budget, representative scale, alert/restore/failover and production acceptance remain open; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-201-2026-09-13-telemetry-handoff.md) |
| 2026-09-13, TASK-234 My Receipts capability-envelope handoff | Committed `5e983e9` to unwrap `{data, meta}` before reading receipt write capability; Company Receipts E2E passed title/access, Demo upload/confirmation, Pack/PDF and responsive checks after a fresh Demo build; the reloaded local preview exposes `Expenses & Tax unavailable` with no literal `&amp;`; title-runtime evidence is committed in `7bdefcc`; lint, typechecks, Demo, i18n, docs and diff gates pass | Local source candidate is now committed; release-owner publication, hosted upload verification, real server/provider and human business acceptance remain open; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-upload-title-candidate.md) |
| 2026-09-13, TASK-234 progressive selected-receipt preview recheck | Current source already renders 20-row batches with localized Load more; Receipt Assistant E2E passed desktop/375px expansion to row 21 with exact facts/hashes, scope/approval/cancellation, five locales, two themes and overflow checks; lint, typechecks, isolated PGlite Demo, docs and diff gates pass | Local review-availability gap is closed by source and regression evidence; publication, real server/provider and human business acceptance remain open; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-progressive-preview.md) |
| 2026-09-13, TASK-225 setup wizard scroll and persistent navigation recheck | Built-Demo setup-wizard E2E passed desktop 1280x900, split-pane 753x837, reported-pane 603x837, iPhone 390x844 and 375x812; long-step checks proved `#wizStepBody` owns scrolling while the brand bar, progress rail and Back/Continue savebar stay visible with no panel/document overflow | Local first-run layout slice is source-complete and verified; no task, criterion, checkpoint or capability count changed; physical-device, hosted and production acceptance remain separate; [dated evidence](docs/ai-native/evidence/TASK-225-2026-09-13-wizard-scroll-recheck.md) |
| 2026-09-13, TASK-234 governed HEIC original inspection/download | Assistant evidence inspection now accepts HEIC/HEIF after receipt/document/version/SHA-256 checks, avoids a false image preview, and offers a localized original-file download; Company Receipts HEIC browser regression, Receipt Assistant E2E, Pack/API/upload tests, lint, typecheck and Demo build pass | Local unsupported-format usability gap is closed; no task, criterion, checkpoint or capability count changed; release-owner publication, hosted no-override verification, real provider and production/human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-heic-original-download.md) |
| 2026-09-13, TASK-234 inspection identity guard | `verifyPilotInspection` now requires unique preview IDs, unique successful `receipt.get` IDs and an exact identity set before version/document/hash checks; three duplicate/extra negatives plus SG/MY fixture runners pass | Local pilot evidence is stronger and still preserves the existing tenant/document/Pack boundaries; no task, criterion or checkpoint count changed; real provider, production OCR and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-inspection-identity-guard.md) |
| 2026-09-13, TASK-234 My Receipts capability-envelope regression | Committed `src/myReceiptsScreen.test.ts`; the actual `SCREENS['my-receipts']` projection now has 1 authorized and 2 denied-envelope regression cases, passing 1 file / 3 tests | Local `{data, meta}` capability handling is guarded without changing tenant or upload commands; no task, criterion or checkpoint count changed; publication, real provider and human business acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-my-receipts-capability-regression.md) |
| 2026-09-13, TASK-234 authorized My Receipts browser controls | Extended the existing immediate-account browser regression to assert visible `Take photo`/`Choose file` actions and exactly one camera/file input at 1280px and 375px; both runs passed | Local built-Demo browser visibility is guarded without changing upload or tenant authorization; hosted no-override confirmation is recorded separately; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-my-receipts-browser-controls.md) |
| 2026-09-13, TASK-234 hosted publication/title/upload no-override | Pages workflow `34730030718` published `d936a348`; hosted Chromium rendered exact `Expenses & Tax unavailable` with no visible `&amp;`, uploaded a 5 KB PNG through My Receipts, synced it to `Stored securely 1`, and retained the quarantined record after reload | Hosted Demo publication/title/upload visibility is proven without source, response, module/permission or business-table override; `Quarantined · scanner unavailable`, real provider/OCR, production and human Finance/QA acceptance remain open; no task, criterion or checkpoint count changed; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-hosted-no-override.md) |
| 2026-09-13, TASK-201 queue claim-predicate regression | Added an isolated PGlite fixture for report, tax-evidence, calendar-appointment and calendar-reminder queued/running/failed, lease, retry and due-time states; focused telemetry regression passes 1 file / 10 tests; lint, typechecks, docs, PGlite Demo and Demo build pass | Local claim alignment is now directly guarded for all eight telemetry queue families; production SLO/query budget, representative scale, alert ownership, restore/failover and production acceptance remain open; no task, criterion or checkpoint count changed; [dated evidence](docs/ai-native/evidence/TASK-201-2026-09-13-queue-claim-regression.md) |
| 2026-09-13, TASK-202 Receipt Pack browser Print dispatch | Extended the built-Demo Company Receipts E2E to verify that Print requests the PDF action and opens the generated `blob:` artifact with `_blank` and `noopener`; desktop/responsive checks, lint, typechecks, Demo and build pass | Local Print dispatch is directly guarded; production release identity, readable SG/MY source and Finance/QA human visual Print acceptance remain open; no task, criterion or checkpoint count changed; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-print-dispatch.md) |
| 2026-09-13, TASK-202 authenticated API-browser Print dispatch | Committed implementation `4d0a3e0f501f1811618b64be8a256471255c6fbf` and evidence `54c20d9ca14cf57f2076cfa8b11be6f93c0424ac`; isolated PGlite API-mode Playwright now waits for the consumed Print response body and verifies the authenticated button opens a `blob:` PDF with `_blank` and `noopener`; API E2E, existing Demo E2E, lint, typechecks, Demo, Demo build and docs gates pass | Local authenticated UI/API dispatch is directly guarded; production release identity, readable SG/MY source and Finance/QA human visual Print acceptance remain open; no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-authenticated-print-dispatch.md) |
| 2026-09-13, TASK-237 S1 frozen evaluation catalog | Committed case set `860d19fb4e19255e9e1f8665d2f7150ece789f69` and packet/evidence `a73adc98736005a770f6abdfb038c40408e47ecf`; 30 distinct valid P01–P16 cases, 9 negative cases, versioned fixture/model/prompt/tool identifiers and an independent oracle pass 1 file / 7 tests; lint, both typechecks, PGlite Demo, Demo build, required Receipt Pack/telemetry regressions, Company Receipts API E2E, docs and diff gates pass | S1 case/evaluator exit is recorded; TASK-237 remains Todo because three-run ≥95% scoring, deterministic/adversarial nonzero failure, redacted observability/budgets, CI gating, rollout/disable and required upstream tasks remain open; no G10 criterion or task status changed; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-s1-case-set.md) |
| 2026-09-13, TASK-237 G10.1 acceptance mapping | Re-read the frozen case catalog and independent oracle against the exact G10.1 wording; the 30 P01–P16 cases and 9 negative cases cover happy paths, invalid input, prompt injection, unauthorized data, stale approval, revocation and retry/replay, with focused Vitest 1 file / 8 tests and the canonical gate returning 30/30 plus 9/9 | G10.1 is now checked; TASK-237 remains Todo because G10.3/G10.4 and remaining upstream/provider/production evidence are open; no S-checkpoint or task status was promoted; [dated acceptance](docs/ai-native/evidence/TASK-237-2026-09-13-g10-1-acceptance.md) |
| 2026-09-13, TASK-237 G10.3 fixture observability | Canonical C-SG and C-MY fixture runners exited 0 and emitted redacted version/correlation/approval/postcondition/latency/cost reports; both recorded `fullRetryCostMicros=280`, 5 provider calls, 0 retries and verified Receipt/Pack/artifact postconditions; focused observability and pilot regression passes 2 files / 20 tests, and the deterministic gate remains 30/30 plus 9/9 | G10.3 is now checked for source/deterministic fixture evidence; S4 remains open for owner-approved numerical budgets and live measurements, while real provider, production retention/disable and human acceptance remain separate; [dated acceptance](docs/ai-native/evidence/TASK-237-2026-09-13-g10-3-fixture-observability.md) |
| 2026-09-13, TASK-237 G10.4 CI release-control acceptance | Current candidate `b695a833` passed remote CI run `34746493412`, including the same deterministic evaluator, broken-fixture fail-closed probe and rollout/emergency-disable probe; focused release/evaluator regression passes 2 files / 10 tests, with broken-candidate rejection, valid version advancement and disabled-state blocking observed | G10.4 is now checked for the source/CI boundary; S5 remains open for production rollout/retention/disable observation and TASK-237 remains Todo while upstream/provider/owner gates remain incomplete; [dated acceptance](docs/ai-native/evidence/TASK-237-2026-09-13-g10-4-ci-acceptance.md) |
| 2026-09-13, TASK-237 S2 deterministic evaluation gate | Gate implementation `8bc9f1bf53563eced4d90f7ba869390e1602b3a1`, version metadata `72ee850609ed369c928f71d7117f6e84d845775e` and evidence `57fc31bae2cc02b8b2046f7f6ffad21af73ba1ff`; canonical command returns 30/30 valid and 9/9 negative results with zero safety failures/false successes, while `--broken` injects `P06-create-sg` wrong ID and exits 1; focused regression passes 1 file / 8 tests plus both typechecks, lint, Demo and Demo build | Deterministic failure detection is now executable and recorded; live prompt/tool/provider runs, three model runs, approved budgets, CI rollout/disable and production/owner acceptance remain open; no G10 criterion or task status changed; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-s2-deterministic-gate.md) |
| 2026-09-13, TASK-237 CI deterministic gate wiring | Committed workflow wiring `356a68b788d161664e4e1584e08739bc47917be6` and evidence/packet reconciliation `fa3a3977d4375f00bea0123e995d46f9206d2dd6`; `validate` runs the normal gate and a broken-fixture probe that requires `receipt_pilot_evaluation_gate_failed:P06-create-sg`, with YAML parse and local shell simulation passing | The CI path is ready for a remote run; no remote CI, prompt/model version-change, rollout retention, emergency disable or owner acceptance is claimed; no G10 criterion or task status changed; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-ci-gate-wiring.md) |
| 2026-09-13, TASK-237 S4 redacted observability contract | Committed `2d6193f`; added a versioned report builder/validator for redacted run/request/grant/approval/tool/database/artifact correlations, approvals, resource postconditions, latency, calls, retries, conservative full retry cost and owner budget state; focused post-embedding pilot/observability regression passes 2 files / 20 tests, with lint and root typecheck passing | Local contract and fixture evidence are source-complete for this increment; the operational gate remains open because no owner-approved numerical budgets or live model measurements exist; no G10 criterion, task status or production/provider claim changed; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-observability-contract.md) |
| 2026-09-13, TASK-237 Demo model evaluation attempt | Committed runner `ff00c54` with failure classification follow-up `97b8693`; fresh browser contexts attempted the frozen 30-case set three times, while the gateway rate limit stopped each run after five accepted calls; query-only results were 5/30, 5/30 and 4/30, and the deterministic negative gate stayed 9/9 | Demo query-only evidence is recorded but S3/G10.2 remains open because the required complete model-scored receipt-action runs did not reach their denominator or threshold; the unblock is a gateway reset/approved window and owner-approved budgets; no task or count status changed; [dated evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-attempt.md) |
| 2026-09-13, TASK-237 Demo model evaluation rerun | Registered-Origin session preflight returned HTTP 201; three fresh runs completed all 30 case slots but passed 2/30, 5/30 and 6/30 proposals, with 24–28 bounded `demo_gateway_unavailable` failures and deterministic negative gate 9/9 | S3/G10.2 remains open; the exact missing resource is a stable Demo gateway execution window or operator repair, followed by the unchanged versioned command; no task, criterion, checkpoint or capability count changed; [dated rerun evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-rerun.md) |
| 2026-09-13, TASK-237 rollout and emergency-disable probe | Added a version-aware local release probe to the deterministic evaluator and CI validate job; focused regression passes 2 files / 10 tests, and `npm run check:receipt-pilot-rollout` proves broken-candidate rejection, valid version advancement and post-disable blocking | Local S5 behavior is executable and recorded; remote CI execution plus real rollout/retention/disable evidence remain open; no task, criterion, checkpoint or capability count changed; [dated probe evidence](docs/ai-native/evidence/TASK-237-2026-09-13-rollout-disable-probe.md) |
| 2026-09-13, TASK-237 Demo model evaluation threshold | Added shared 7-second gateway pacing, sequential independent runs and v5 exact-value prompt; formal Demo evaluation exited 0 with 30/30, 30/30 and 29/30 verified proposals, 30-case denominators, 9/9 deterministic negative cases and zero safety/false-success failures | S3 and G10.2 are now accepted for Demo query-only scope; owner-approved budgets, remote CI execution, live receipt actions/provider evidence and production rollout remain open; [dated threshold evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-success.md) |
| 2026-09-13, TASK-237 Demo model evaluation retry recheck | Added bounded retries for transient Demo gateway unavailable/timeout responses; the formal v5 command exited 0 with 30/30, 30/30 and 29/30 verified proposals, 0/0/1 retries, p95 latency 7,639–8,626 ms, 9/9 deterministic negative cases and zero safety/false-success failures | S3 and G10.2 remain supported for Demo query-only scope; owner-approved budgets, full retry cost, live receipt actions/provider evidence and production rollout remain open; [dated threshold evidence](docs/ai-native/evidence/TASK-237-2026-09-13-demo-model-evaluation-success.md) |
| 2026-09-13, TASK-237 current-candidate remote CI | GitHub Actions run `34740634873` for `a4216346` passed the full candidate path; after run `34743412098` exposed an async `user-mgmt` shared-list root race, `scripts/audit-screens.mjs` added a bounded readiness wait and repaired run `34746493412` for `b695a83` passed the full workflow | Current-branch regression-safety evidence is recorded; production rollout/retention/disable, real provider/OCR, approved budgets and human acceptance remain open; [dated success evidence](docs/ai-native/evidence/TASK-237-2026-09-13-remote-ci.md) and [failure/repair evidence](docs/ai-native/evidence/TASK-237-2026-09-13-remote-ci-screen-audit-failure.md) |
| 2026-09-13, TASK-202 concurrent Pack-key convergence regression | Added one focused domain test that launches two same-scope identical Pack requests and proves one immutable snapshot, one replay, matching source hash/rows/totals and one scoped row; Pack domain 5/5, Company Receipts API 8/8 and authenticated API E2E pass; PostgreSQL suite explicitly skips 4 tests without `POSTGRES_URL` | Local PGlite/source evidence closes the direct regression gap without changing task, criterion, checkpoint or capability counts; PostgreSQL true-concurrency, production readable SG/MY source and Finance/QA Print acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-concurrent-pack-key.md) |
| 2026-09-13, TASK-202 concurrent conflicting Pack facts | Added a second focused domain test for two same-scope requests sharing one `packKey` but using different date selections; Pack domain 6/6 and authenticated API E2E pass, while PostgreSQL explicitly skips 4 tests without `POSTGRES_URL` | Local PGlite/source evidence now covers both identical replay convergence and concurrent differing-fact 409 behavior; no task, criterion, checkpoint or capability count changed; PostgreSQL true-concurrency, production readable SG/MY source and Finance/QA Print acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-concurrent-conflict.md) |
| 2026-09-13, TASK-202 authenticated API concurrent conflicting Pack facts | Added one authenticated API integration regression for two same-scope POST requests sharing one `packKey` but using different date selections; API file 9/9, Demo/API E2E, lint, typechecks and Demo build pass; PostgreSQL explicitly skips 4 tests without `POSTGRES_URL` | The HTTP boundary now directly maps the shared command conflict to one `409` while retaining one scoped Pack row; no task, criterion, checkpoint or capability count changed; PostgreSQL true-concurrency, production readable SG/MY source and Finance/QA Print acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-api-concurrent-conflict.md) |
| 2026-09-13, TASK-234 remote CI running observation | Run `34730030719` for pushed revision `d936a348` remains `in_progress`; four Vitest shards and all pre-browser checks are successful, while the i18n browser matrix is running and later browser/cleanup steps are pending | This is a status observation only: no task, criterion, checkpoint or capability count changed; wait for terminal CI evidence, while scanner, real provider/OCR, production and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-running.md) |
| 2026-09-13, TASK-234 remote CI progress milestone | Run `34730030719` for pushed revision `d936a348` completed the i18n browser matrix and report upload; Browser smoke test is now running after all pre-browser checks succeeded | This is an intermediate status milestone, not terminal CI evidence; no task, criterion, checkpoint or capability count changed, and scanner, real provider/OCR, production and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-progress.md) |
| 2026-09-13, TASK-234 remote CI screen-audit progress | Run `34730030719` for pushed revision `d936a348` advanced from Browser smoke to the Screen audit after the i18n matrix/report upload and desktop/mobile Browser smoke test succeeded; later layout, public-subpath and cleanup steps remain pending | This is an intermediate status milestone, not terminal CI evidence; no task, criterion, checkpoint or capability count changed, and scanner, real provider/OCR, production and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-screen-audit-progress.md) |
| 2026-09-13, TASK-234 remote CI transaction-list progress | Run `34730030719` for pushed revision `d936a348` completed the full Screen audit and advanced to the transaction-list layout audit, which is running; operational-workspace, public-subpath and cleanup remain pending | This is an intermediate status milestone, not terminal CI evidence; no task, criterion, checkpoint or capability count changed, and scanner, real provider/OCR, production and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-transaction-list-progress.md) |
| 2026-09-13, TASK-234 remote CI operational-workspace progress | Run `34730030719` for pushed revision `d936a348` completed the transaction-list layout audit and advanced to the operational-workspace layout audit, which is running; public-subpath and cleanup remain pending | This is an intermediate status milestone, not terminal CI evidence; no task, criterion, checkpoint or capability count changed, and scanner, real provider/OCR, production and human acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-workspace-progress.md) |
| 2026-09-13, TASK-234 remote CI terminal acceptance | Run `34730030719` for pushed revision `d936a348` concluded `success`; all declared source/generated, Demo, i18n, desktop/mobile browser, Screen, transaction-list, operational-workspace, production public-subpath and cleanup steps passed | Remote CI regression-safety gate is closed for this revision; scanner, real provider/OCR, production Pack release, readable SG/MY source and human Finance/QA acceptance remain open; no task, criterion, checkpoint or capability count changed; [dated terminal record](docs/ai-native/evidence/TASK-234-2026-09-13-ci-terminal.md) |
| 2026-09-13, STATUS remote CI terminal reconciliation | Added the terminal run `34730030719` to the current STATUS section with its exact revision and evidence boundary | Current status now agrees with GOAL, packet and PROGRESS; no task, criterion, checkpoint or capability count changed; scanner, real provider/OCR, production Pack and human acceptance remain open |
| 2026-09-13, PROJECT_LOGIC hosted-gap wording reconciliation | Marked the pre-publication no-override upload finding as historical and linked the later authorized hosted verification | Project logic now distinguishes superseded publication evidence from current hosted truth; no task, criterion, checkpoint or capability count changed |
| 2026-09-13, PROJECT_LOGIC remote CI terminal reconciliation | Added the terminal CI success entry for run `34730030719` and revision `d936a348` beside the hosted publication evidence | The project logic mirror now records the remote regression-safety boundary; scanner, real provider/OCR, production Pack and human acceptance remain open; no count changed; [dated reconciliation](docs/ai-native/evidence/TASK-234-2026-09-13-project-logic-reconciliation.md) |
| 2026-09-13, TASK-238 S2 owner-decision blocker recheck | Re-read the concrete settlement/applicability proposal and confirmed no product/finance or qualified SG/MY tax-owner approval exists | S2 remains correctly unchecked; no accounting/statutory code or count changed; exact owner roles and unblock action are recorded; [dated blocker recheck](docs/ai-native/evidence/TASK-238-2026-09-13-owner-decision-blocker.md) |
| 2026-09-13, TASK-234 G07.3 acceptance-boundary reconciliation | Reconciled the packet's G07.3 current result with GOAL: fixture, Demo and API/operator evidence prove governed Pack/artifact postconditions but not a live assistant-provider call or public hosted server/provider acceptance | G07.3 remains open pending approved provider/model/data-policy/spend scope and same-run provider evidence; no task, criterion, checkpoint or capability count changed; [packet boundary](docs/ai-native/TASK-234.md) |
| 2026-09-13, TASK-234 STATUS current/history boundary reconciliation | Marked the pre-publication Pages revision `976a863e...` and local capability handoff as historical, with the authorized d936a348 hosted no-override result as the current publication/upload evidence | STATUS now agrees with GOAL, TASK-234 and PROGRESS; no task, criterion, checkpoint or capability count changed; real provider/OCR and human business acceptance remain open; [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-13-status-current-history-reconciliation.md) |
| 2026-09-13, TASK-202 production release identity recheck | Read-only `npm run check:availability` against `https://gmb01.xyz/erp` matched revision `03487b13ce838407d97cd00697bd2b54b4a7c918`; health, setup, manifest, all 126 asset hashes, revision and final URLs passed | Release identity and availability are freshly verified for the later Pack review; no Pack download/Print, readable SG/MY source or Finance/QA human verdict was claimed, and no task, criterion, checkpoint or capability count changed; [dated evidence](docs/ai-native/evidence/TASK-202-2026-09-13-production-release-recheck.md) |
| 2026-09-13, TASK-237 provider scope and budget handoff | Consolidated the measured local fixture and hosted Demo facts, the exact provider/data-policy and p95/cost/call/concurrency fields still required, and the existing fail-closed `approved_budget_required` result at revision `b695a833`; focused observability, deterministic gate, rollout probe, docs and diff checks pass | A reviewable owner handoff now exists, but S4 remains unchecked and no budget, provider account, production rollout or human acceptance was invented; counts remain 227/240 tasks, 35/48 criteria and 44/60 checkpoints; [dated handoff](docs/ai-native/evidence/TASK-237-2026-09-13-budget-scope-handoff.md) |
| 2026-09-13, TASK-234 merged hosted title/upload no-override | Pages workflow `34751369035` published `a67595d5b67d24d6dfcc02b0c04f89c0e6c391ae`; fresh hosted Chromium rendered exact `Expenses & Tax unavailable` without visible `&amp;`, uploaded the 5 KB PNG through My Receipts, and retained the quarantined record after reload; console errors/warnings were zero | The merged hosted Demo publication/title/upload visibility is proven without source, response, module/permission or business-table override; scanner unavailable, real provider/OCR, production and human Finance/QA acceptance remain open; no task, criterion, checkpoint or capability count changed; [merged evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-hosted-no-override.md) |
| 2026-09-13, merged revision CI terminal failure and local repair | GitHub Actions run `34751368911` for `a67595d5b67d24d6dfcc02b0c04f89c0e6c391ae` completed with one Screen-audit failure: `LAYOUT [desktop:user-mgmt] transaction-list-v1 root missing`; all four Vitest shards, pre-browser, i18n/report upload and desktop/mobile Browser smoke passed, while later layout/public-subpath/cleanup steps were skipped. The local audit recovery budget is now 30 seconds; desktop shared-list 50/50, default desktop+mobile shared-list 50/50 and full desktop+mobile 130/130 screen audits pass | Remote regression safety for the merged revision remains open until a fresh candidate CI run reaches terminal success; no task, goal-criterion, checkpoint or capability count changed; [CI run](https://github.com/yapweijun1996/ERP-System/actions/runs/34751368911); [failure/repair evidence](docs/ai-native/evidence/TASK-234-2026-09-13-merged-ci-failure.md) |
| 2026-09-13, fresh candidate CI terminal failure and bounded retry repair | Candidate run `34755628672` for `a6b2bb7d836d5bd2dfc3914637b80400e97f8c6d` repeated `LAYOUT [desktop:user-mgmt] transaction-list-v1 root missing` after all pre-browser, i18n and Browser smoke gates passed; transaction-list, operational-workspace, public-subpath and cleanup steps were skipped. The audit now re-navigates once when a declared list root is still absent after the 30-second wait; local shared-list 50/50 and full 130-route desktop/mobile audits plus lint pass | Hosted regression safety remains open until a new candidate CI terminal succeeds; no task, criterion, checkpoint or capability count changed; [CI run](https://github.com/yapweijun1996/ERP-System/actions/runs/34755628672); [fresh failure evidence](docs/ai-native/evidence/TASK-234-2026-09-13-fresh-ci-failure.md) |
| 2026-09-13, TASK-234 hosted retry-repair CI terminal acceptance | Hosted CI run `34759696683` passed for revision `20e8af00da0a9a4fdeee2a73b88abe2fde9bc791`; four Vitest shards, source/generated, PostgreSQL, Demo, i18n, Browser smoke, Screen, transaction-list, operational-workspace, production public-subpath and cleanup gates all passed. Pages run `34759696630` also succeeded for the same revision | Hosted regression safety is closed for the bounded audit-recovery repair; real provider/model/data-policy/spend scope, real-provider OCR, production Pack release and human Finance/QA acceptance remain open; no task, criterion, checkpoint or capability count changed; [CI run](https://github.com/yapweijun1996/ERP-System/actions/runs/34759696683); [terminal evidence](docs/ai-native/evidence/TASK-234-2026-09-13-ci-retry-terminal.md) |
| 2026-09-13, TASK-234 current hosted title/upload no-override | Latest browser-tested Pages revision `07d2b08d34b6fe9aa52bf06fb50386befc7709c8` rendered exact `Expenses & Tax unavailable` without `&amp;`; normal My Receipts upload reached `Stored securely 1` and `Quarantined · scanner unavailable`, and the row remained after reload with zero browser console errors/warnings | Current publication and Demo upload visibility are verified without overrides; scanner, real-provider OCR, production Pack and human Finance/QA acceptance remain open; no task, criterion, checkpoint or capability count changed; [Pages run](https://github.com/yapweijun1996/ERP-System/actions/runs/34764665157); [current hosted evidence](docs/ai-native/evidence/TASK-234-2026-09-13-current-hosted-no-override.md) |
| 2026-09-14, TASK-234 docs-only hosted CI terminal acceptance | Documentation descendant `71d14f2bbd7bcd4b8c0aaabbf1964d99d2a8dfea` passed hosted CI run `34764953884`; four Vitest shards, source/generated, PostgreSQL, Demo, i18n, Browser smoke, Screen, transaction-list, operational-workspace, public-subpath and cleanup gates all succeeded | Regression evidence is closed for the documentation descendant; no task, criterion, checkpoint or capability count changed; G07.3 still requires approved provider/model/data-policy/spend scope and same-run real-provider Receipt-to-Pack evidence; [CI run](https://github.com/yapweijun1996/ERP-System/actions/runs/34764953884); [dated evidence](docs/ai-native/evidence/TASK-234-2026-09-14-ci-docs-terminal.md) |
| 2026-09-15, local Docker audit and safe cleanup | Read-only inventory separated the current Demo/public proxy, production API/DB/calendar-worker, optional migration/email profiles, test PostgreSQL and unrelated Codeloom resources. Removed only the unreferenced `erp-system-web` image, one zero-link anonymous volume, unused ClamAV/old Node/Alpine images and all reclaimable BuildKit cache; Demo/public/prod health checks remained successful | Docker reported 14 images, 6.423 GB build cache and 5 volumes before cleanup, then 8 images, 0 B build cache and 4 volumes; production web image and migration path remain preserved. No capability, task, GOAL criterion or checkpoint count changed; [dated Docker evidence](docs/ai-native/evidence/LOCAL-DOCKER-AUDIT-2026-09-15.md) |
