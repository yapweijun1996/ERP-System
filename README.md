# ERP System

[CONTEXT.md](CONTEXT.md) is the entry point for maintainers and AI agents.
[FEATURES.md](FEATURES.md) links product capabilities to source and detail docs.
[TASK.md](TASK.md) points to the current backlog.

A modular, full-stack ERP (Enterprise Resource Planning) system designed to run in
**two modes from a single codebase**:

| Mode | Runtime | Data store | Purpose |
| --- | --- | --- | --- |
| **Demo** | Static `web/dist/` (GitHub Pages) | **PGlite → IndexedDB** + mock data | Public, zero-backend showcase |
| **Production** | Docker Compose (`web`, `api`, workers and `db`) | **PostgreSQL** | Real multi-user deployment |

The two modes replay the same **ordered Drizzle schema migrations** and reuse shared
transactional domain commands where the browser can provide the required guarantees.
The transport and trust boundary change with `VITE_DATA_MODE`: Demo runs a single-user
PGlite adapter, while API mode adds server sessions, workers, PostgreSQL concurrency and
the production-only RLS overlay.

## Quick start

### Try the public Demo

The project has a [reference Pages Demo](https://yapweijun1996.github.io/ERP-System/).
Use the local build below to run this checkout.

The public Demo is a static GitHub Pages build. It runs the shared ERP domain logic in
PGlite/WASM and stores ERP Demo records in the current browser’s IndexedDB.
Optional hosted integrations are listed in [CONTEXT.md](CONTEXT.md#external-dependencies).

On a fresh browser profile, continue through the first-run setup and then choose the
showcase persona offered on the sign-in screen. To start over, use **Reset demo database**
on the sign-in screen or the Demo data reset control in Settings.

> **Demo only:** the sample accounts and records are public. Never enter real customer,
> employee, payroll, bank, password, API key or other business data into this Demo.

### Demo mode (no backend, builds to `web/dist/`)

```bash
npm install && npm --prefix web install
npm run build:demo        # VITE_DATA_MODE=demo → web/dist/
npm run preview           # serve web/dist locally
```

The Demo stores seeded sample data and local changes in the browser’s IndexedDB.
See [Demo Mode](docs/DEMO_MODE.md).

### Local client Demo in Docker (no backend)

Use the checked-in Demo Compose file when a client needs a local URL without GitHub
Pages or a PostgreSQL stack:

```bash
make demo-docker-up
# open http://localhost:8081
curl -fsS http://localhost:8081/health
make demo-docker-down
```

The image builds the same `VITE_DATA_MODE=demo` bundle used by the public Demo and
serves it as static files. PGlite/WASM runs in the browser and persists Demo data in
that browser's IndexedDB; the container has no API, database, worker, credentials or
production data. Set `DEMO_WEB_PORT` to use another host port. The existing Demo
database boot progress bar (`demo-boot-progress`) and setup provisioning stepper are
part of this bundle and remain visible in the local run.

### Production mode (Docker: web + api + PostgreSQL) — one command

```bash
make setup             # local API-mode stack, including database migration
make setup-production  # hardened client server, with only the web port published
```

Choose the target for the environment. Setup leaves the database unseeded unless
you explicitly opt into sample data. The default local ports are web 8080, API
3000 and PostgreSQL 5432. The hardened overlay removes public API and database
port bindings. Complete first-run setup in the web app. Run `make help` for the
available targets.

For a later client source-code update, use `make release`. It recreates the web, API
and calendar worker containers and preserves PostgreSQL volumes. If a feature includes a schema migration,
apply it separately with `CONFIRM_DATABASE_CHANGE=YES ./deploy/migrate.sh` after backup and
staging verification; source code alone cannot safely invent a missing table or column.

Follow [Deployment](docs/DEPLOYMENT.md#1-production--docker-compose) and the
[Release Checklist](docs/RELEASE_CHECKLIST.md) for the target environment.

### Multi-tenant, multi-country

Three-level tenancy — **`master_fn` → `company_fn` → `user_id`** — where a company is one
legal entity per country. The current baseline seeds **Singapore (GST)** and
**Malaysia (SST)** country/currency plus effective-dated tax rules from one codebase;
full regime engines and statutory filing integrations remain target scope. See
[MULTI_TENANCY.md](docs/MULTI_TENANCY.md) and
[LOCALIZATION.md](docs/LOCALIZATION.md).

### Also built in

- **i18n** — the browser UI supports English, Malay, Simplified Chinese, Japanese and
  Vietnamese. Language is stored in the current browser, defaults to English and is
  independent of company country/tax and document locale
  ([I18N.md](docs/I18N.md)).
- **Governed OCR / BYOK Vision** — document scanning and local OCR use configured
  worker endpoints. Optional OpenAI, Google or OpenAI-compatible extraction uses
  the server-side Vision gateway.
  The setup-wizard AI selector is preview-only and a general ERP chat assistant is not
  implemented ([AI_PROVIDERS.md](docs/AI_PROVIDERS.md)).
- **Guided setup** — one-command host bootstrap + an in-app first-run wizard
  ([SETUP_WIZARD.md](docs/SETUP_WIZARD.md)).

---

## Documentation

Use [CONTEXT.md](CONTEXT.md#what-to-read-by-task) to find the instructions and
domain references for a specific task. See [Contributing](CONTRIBUTING.md) for the
PR checklist and [Changelog](CHANGELOG.md) for release history.

## Tech stack

- **Frontend:** Vite web app → static `web/dist/`
- **Backend:** Node.js + Express (production mode only)
- **ORM:** Drizzle (one schema, two drivers: `node-postgres` and PGlite)
- **Database:** PostgreSQL 16+ (production) · PGlite/IndexedDB (demo)
- **Container:** Docker Compose
- **CI/CD:** GitHub Actions (builds `web/dist`, deploys demo to GitHub Pages)

## Status

The source implements shared ERP workflows in both modes, including sales to cash,
purchasing and receipt matching, perpetual inventory valuation, HR and expense
records. [FEATURES.md](FEATURES.md) lists the supported scope. Search
[STATUS.md](docs/STATUS.md) for the relevant feature or task ID to find dated
verification and release gaps.

## License

TBD.
