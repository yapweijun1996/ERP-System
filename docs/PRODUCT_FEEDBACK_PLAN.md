# Product Feedback v1 — Pomelo tickets

**Approved 2026-12-09.** The product owner, via the Pomelo coordinator,
designated ERP a Pomelo satellite for product feedback from people and ERP
Agents. Every new satellite report goes to the verified company's Pomelo ticket
queue. Pomelo owns triage, assignment, engineering fixes, AI workers, QA,
deployment gates, release verification, and closure. This replaces the ERP
feedback workflow planned in [EPIC-069](EPICS.md).

## ERP responsibilities

ERP keeps a tenant-scoped reference with a case ID, kind, redacted subject,
submitter ID, source (`human` or `agent`), hashed idempotency key, payload
fingerprint, Pomelo ticket ID and number, last reported status, and creation time.
The evidence summary describes the presence of a page URL and screenshot count.
ERP stores neither the report body, URL, nor screenshots in the reference. ERP
makes no business writes. Customer warranty Service tickets follow their
existing workflow.

The satellite retires its Admin Product Cases workflow and old Agent intake
routes. Historical rows and migrations are preserved. Existing Product Cases
routes remain available on the separate password-authenticated ERP deployment
for its historical clients and records because those users lack a verified
Pomelo company binding. That deployment exposes no satellite feedback flow.

## API and authority

- `POST /api/feedback` requires an active ERP Pomelo session, CSRF, and a
  caller-supplied `X-Pomelo-Token` that `/apps/api/v1/me` verifies for the
  same company and ERP user. Every active satellite member can submit.
- `GET /api/feedback` lists the signed-in user's own submitted references.
  `?scope=company` requires the existing `product.cases.read`
  permission (see [permission catalog](../src/auth/permissionKeys.ts) for the
  canonical key). List results page newest first and contain ticket links.
- `POST /api/agent/feedback` and `GET /api/agent/feedback` require an ERP
  Agent bearer credential and an `X-Pomelo-Token` for its accountable owner.
  ERP uses the verified Pomelo token to select the company database and checks
  its subject binding against the active Agent grant owner. Submit uses
  `product_case.submit` and read uses `product_case.read_own` on `product/cases`.
  Grant `kind`, `subject` and `body` for submit, plus `priority`, `pageUrl`
  and `screenshots` for any optional inputs the Agent may send. Read fields
  include `id`, `kind`, `subject`, `source`, `ticketId`, `ticketNumber`,
  `ticketUrl`, `status`, and `createdAt`. Existing field allowlists must be
  explicitly updated before they can cover the new inputs. Reads return
  only the Agent's own references, filtered to granted fields. No browser
  session, body-supplied identity, or receipt dispatcher participates.
- Demo uses the same form, submission contract and reference storage in
  PGlite. It uses the browser's Pomelo session or bridge and partitions
  references by the verified Pomelo company and subject within the active
  Demo workspace. Demo has no company-wide or Agent feedback read. A signed-out
  user can draft locally even when standalone Pomelo sign-in is gated.
- The status mirror reflects the create/replay result. If Pomelo supplies only
  ID and number, ERP shows `submitted`. Use the ticket link for current status
  and closure. A live status mirror requires a Pomelo read or event contract.

## Ticket delivery and replay

ERP sends a Streamable HTTP JSON-RPC 2.0 `tools/call` for `report_ticket` with
the caller's Pomelo bearer token and `pomelo.tickets.report` entitlement.
The company endpoint is `${POMELO_ISSUER}/mcp/c/<company slug>`. Take
`company_slug` from the verified `/apps/api/v1/me` response. That field is
absent from the documented account contract. Until it is provided, operators
may configure `ERP_POMELO_COMPANY_MCP_URL` with a fixed company endpoint or
a template using `{company_id}` (only when the ID is also the company slug)
or `{company_slug}` (requires the verified field). For a fixed endpoint without
`company_slug`, pin the verified company ID in
`ERP_POMELO_COMPANY_MCP_COMPANY_ID`. Keep the endpoint on the issuer origin.
Static Demo builds can supply the equivalent `pomelo-company-mcp-url` and
`pomelo-company-mcp-company-id` HTML settings. Request fields never control routing.

Send explicit kind (`bug`, `feedback`, or `question`), subject (1–200),
description (1–8000), optional page URL (up to 2000), and up to three PNG,
JPEG, or WebP screenshots (512 KiB each before base64). Priority is
`normal` by default. An Agent can explicitly supply `low` or `high`.
The API expects `Idempotency-Key` (16–128 safe ASCII characters). Reuse the
same key and payload for retries. ERP reserves the key within the company,
submitter and source, and replays the existing reference on success. A changed
normalized payload with the same key returns `409 feedback_idempotency_conflict`.
ERP forwards a stable derived key in `Idempotency-Key` and uses it as the
JSON-RPC request ID. It automatically retries a transport failure once with
the same key. Crash recovery and ambiguous transport failures depend on Pomelo
honoring that key across requests. Confirm this behavior before production use.

| HTTP | Code | Meaning |
| --- | --- | --- |
| 400 | `feedback_invalid`, `feedback_idempotency_key_invalid` | Correct the form or request key. |
| 401 | `pomelo_auth_required`, `pomelo_auth_invalid` | Sign in to Pomelo again. |
| 403 | `pomelo_feedback_identity_mismatch`, `pomelo_feedback_scope_denied`, `permission_denied` | Verify the workspace, Pomelo permission, or ERP permission. |
| 409 | `feedback_idempotency_conflict` | The key already belongs to a different report. |
| 413 | `request_too_large` | Reduce the request size. |
| 429 | `pomelo_feedback_rate_limited` | Retry later with the same key. |
| 502 / 503 | `pomelo_feedback_bad_response`, `pomelo_feedback_unavailable`, `pomelo_feedback_not_configured` | The ticket result, service, or company endpoint is unavailable. |

Agent authentication and grant errors retain their existing codes. Malformed
requests and upstream diagnostics return bounded, generic messages.

## Privacy and launch gates

ERP never gathers business records, browser diagnostics, or PII automatically.
Report text and screenshots are explicitly supplied by the user. The form
asks the reporter to review sensitive content, including screenshots, before
sending it to Pomelo. ERP strips URL credentials, query data and unsafe
fragments, and redacts common credential and PII patterns in submitted text.
For ERP routes, only an allowlisted screen key can enter the prefilled URL.
ERP does not inspect pixels for secrets. The API never stores or logs the
forwarded token. Browser sign-in uses the existing Pomelo session lifecycle.
The feedback form keeps an unsent redacted text draft in browser storage and
holds screenshots only while the page is open.

Automatic tickets for errors and automatic deployment are out of scope.
TK-1225 gates live app-token access. Before launch, verify the real app scope,
company-slug resolution, cross-origin support for static Demo, ticket link
format and idempotent replay against Pomelo. The ERP integration is verified
against mocks while that ticket is open.
