# ERP-System context

Last checked 2026-12-23 against the checked-in source and task registry.

Aria ERP is a multi-tenant ERP for Singapore and Malaysia. The static Demo runs
PGlite in the browser and keeps sample data in IndexedDB. Standalone production
runs the web shell, Express API, workers and PostgreSQL under Docker Compose.
Both modes share Drizzle migrations and transactional business commands. Pomelo
satellite mode is a separate deployment option for the same product.

Read [AGENTS.md](AGENTS.md) for rules. Use [FEATURES.md](FEATURES.md) to find a
feature's source and [TASK.md](TASK.md) to find work. Treat test output, source
implementation and production release evidence as distinct.

## Main folders

| Path | Start here for |
| --- | --- |
| [src/modules/](src/modules/) and [src/data/schema/](src/data/schema/) | Domain commands and shared Drizzle schema |
| [src/api/](src/api/), [src/auth/](src/auth/) and [src/server.ts](src/server.ts) | Express API, session scope, permissions and startup |
| [src/worker/](src/worker/) and [src/worker.ts](src/worker.ts) | Background jobs and external drivers |
| [web/public/assets/](web/public/assets/) and [web/src/](web/src/) | Classic-script screens and adapters, bundled Demo commands and reporting |
| [drizzle/](drizzle/) and [web/public/db/](web/public/db/) | Ordered migrations and generated Demo artifacts |
| [tests/e2e/](tests/e2e/) and [scripts/](scripts/) | Browser journeys and verification scripts. Unit/integration tests are colocated in [src/](src/) |
| [deploy/](deploy/) and [.github/workflows/](.github/workflows/) | Release, migration, CI and Pages entry points |
| [docs/](docs/) and [tasks/](tasks/) | Domain contracts, dated evidence and the executable backlog |

## Run, test and release

- Run locally with [Development → Install and local modes](docs/DEVELOPMENT.md#2-install)
  or [README → Quick start](README.md#quick-start). Use [Demo Mode → Build & run](docs/DEMO_MODE.md#2-build--run)
  for static hosting and resets.
- Choose checks from [Development → Scripts](docs/DEVELOPMENT.md#3-scripts) and
  [AGENTS → Commands](AGENTS.md#commands). See [Contributing](CONTRIBUTING.md#pull-request-checklist)
  for checks at review.
- For Docker, use [Deployment → First-run setup](docs/DEPLOYMENT.md#first-run-setup--one-command)
  and [Updating source code](docs/DEPLOYMENT.md#updating-source-code-without-replacing-the-database).
  Use the [Release Checklist](docs/RELEASE_CHECKLIST.md) for Demo and production
  gates and [Deployment → Demo — GitHub Pages](docs/DEPLOYMENT.md#4-demo--github-pages)
  for Pages publication.

## What to read by task

| Task | Read |
| --- | --- |
| Pick or resume work | [TASK.md](TASK.md), then the task ID in [tasks.jsonl](tasks/tasks.jsonl) and its epic heading in [EPICS.md](docs/EPICS.md). |
| Check whether a capability is real | [FEATURES.md](FEATURES.md), then the feature name or task ID in [STATUS.md](docs/STATUS.md). Start at the top for recent changes. The “Historical status and evidence log” and “Task backlog snapshot” sections record older checkpoints. |
| Change domain behavior | [SPEC → Hard invariants](docs/SPEC.md#2-hard-invariants-never-violate), [DESIGN → Transaction design](docs/DESIGN.md#4-transaction-design-the-heart-of-the-system) and the feature section in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md). Follow source/test references before editing. |
| Change a screen, mobile layout or copy | [Frontend plan](docs/FRONTEND_PLAN.md), [Web workspace](web/README.md), [I18N](docs/I18N.md), the locked decisions in [ui-locked.md](docs/decisions/ui-locked.md) and the rules in [AGENTS.md](AGENTS.md#locked-design-decisions-owner-rule-2026-12-15). |
| Change tenancy, access or provisioning | [Multi-tenancy](docs/MULTI_TENANCY.md), [Role and permission architecture](docs/ROLE_PERMISSION_ARCHITECTURE.md) and `Platform Bootstrap` in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md). |
| Change HR, Leave, Calendar or expense records | Search `Employee logic`, `Leave Application logic`, `Staff Calendar`, `Employee Expense Claim Record logic` or `Company Receipt logic` in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md). |
| Change finance, stock or tax | Search `Sales order to cash`, `Perpetual inventory valuation` or `GST/SST effective-date` in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md). See [Localization](docs/LOCALIZATION.md) and [Scalability](docs/SCALABILITY.md#10-checklist-before-any-large-table-feature-ships). |
| Change Agent tools, assistant or document processing | [AI Providers](docs/AI_PROVIDERS.md) and the selected packet under [AI Native execution](docs/AI_NATIVE_EXECUTION.md#recommended-sequence). Search `AI Native target` or `Governed document Vision` in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md). |
| Triage Demo startup or a retained database | [Demo Mode](docs/DEMO_MODE.md), then search `Static Demo startup identity` in [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md) and `retained Demo` in [STATUS.md](docs/STATUS.md). |
| Check acceptance or release evidence | [ERP Quality Baseline](docs/ERP_QUALITY_BASELINE.md) and [Test Coverage → Module evidence inventory](docs/TEST_COVERAGE.md#module-evidence-inventory). Search the relevant task ID in [STATUS.md](docs/STATUS.md) and follow the dated evidence. |

## External dependencies

| Service and code | What requires it and how to replace it |
| --- | --- |
| PostgreSQL ([server](src/server.ts), [Compose](docker-compose.yml)) | API mode needs a database. Provision PostgreSQL under the new owner or point the stack at a compatible instance and apply migrations and RLS. Static Demo runs without it. [Deployment](docs/DEPLOYMENT.md#1-production--docker-compose) |
| Document scanner, OCR and optional Vision ([worker](src/worker.ts), [HTTP drivers](src/modules/documents/processingDrivers.ts)) | Uploads cannot become clean without a scanner. Automatic extraction needs an OCR endpoint or the configured Vision gateway. Supply compatible deployment-owned endpoints and configure Company Vision if needed. [AI Providers](docs/AI_PROVIDERS.md) |
| SMTP and calendar relay ([outbox](src/worker/outbox.ts), [calendar worker](src/worker/calendar.ts)) | Email invitations/recovery delivery and outbound calendar sync need their respective connections. Configure the new owner's SMTP relay and calendar endpoint. In-app calendars work without outbound sync. [Deployment](docs/DEPLOYMENT.md#staff-calendar-worker-deployment) · [Security](docs/SECURITY.md) |
| Receipt assistant model service ([API route](src/api/routes/assistant.ts), [Demo gateway](web/public/assets/receipt-demo-gateway.js)) | Natural-language receipt queries depend on an enabled Company OpenAI configuration in the API pilot, or the origin-registered Pages gateway or Pomelo AI gateway in supported Demo builds. Manual receipt filters remain available. Configure the owner's provider or compatible gateway adapter. The setup wizard’s optional browser connection test also needs the selected provider endpoint or local model server. [AI Providers](docs/AI_PROVIDERS.md) · [Pomelo integration](docs/POMELO-INTEGRATION.md#receipt-assistant-and-ai-credit) |
| OAuth/OIDC authorization server ([MCP route](src/api/routes/mcp.ts)) | Remote ERP MCP requires an issuer and ERP-side identity mapping. Use an approved issuer and supply the authorization adapter and issuer to `createApp`. The stock server does not wire those options. [MCP packet](docs/ai-native/TASK-230.md) |
| Pomelo identity, placement and Company ticket tool ([satellite API](src/api/pomeloSatellite.ts), [placement](src/data/tenantPlacement.ts)) | Pomelo sign-in, database placement and satellite feedback require their host services. Use standalone Compose with ERP-managed accounts and PostgreSQL, or supply compatible Pomelo issuer, placement and ticket endpoints. [Integration](docs/POMELO-INTEGRATION.md) · [Tenant DB](docs/POMELO-TENANT-DB.md) · [Hosting](docs/HOSTING-POMELO.md) |
| Hosting, registry and DNS ([Pages workflow](.github/workflows/deploy-pages.yml), [deploy/](deploy/)) | Existing public URLs, build publication and hosted probes need account access. Build locally or publish the static bundle and Compose images under the new owner's accounts, with its own public URL and routing. [Deployment](docs/DEPLOYMENT.md) |

The original project KB ID, KB sync and project-memory lookup in [AGENTS.md](AGENTS.md)
require private access and are optional for the original owner only. Use this folder's source,
tests, [PROJECT_LOGIC.md](docs/PROJECT_LOGIC.md), checked-in design decisions and
the current owner's approval for changes to locked design. Historical deployment
evidence records its original environment. A new release needs evidence from the
new owner's environment.
