# ERP as a Pomelo satellite

Aria ERP implements Pomelo App Contract v1 as public client `erp`, served at
`https://erp.pomelostem.com/`. The Pomelo session provides a company identity
and AI credit. The browser Demo build (root `Dockerfile`) keeps its own Demo login and PGlite
database. The production API build (`Dockerfile.pomelo`) exchanges the Pomelo
token for an ERP session bound to the company's own database; see
[POMELO-TENANT-DB.md](POMELO-TENANT-DB.md).

## Configuration and standalone sign-in

`web/public/assets/pomelo-config.js` and `pomelo-session.js` are classic scripts
loaded before the ERP data adapter. Runtime settings come from the HTML head.

| Setting | Value |
| --- | --- |
| `pomelo-issuer` | Defaults to `https://app.pomelostem.com` |
| `pomelo-gateway` | Defaults to `https://gateway.pomelostem.com/v1` |
| `erp-base` | Populated from the Vite base. The Pomelo build uses `/` |
| `pomelo-signin` | Omit to keep standalone sign-in closed. `content="1"` opens it |
| `pomelo-mock` | `content="1"` enables a local stand-in. For localhost development, use `?pomelo_mock=1` |
| `erp-host` | The GitHub Pages build adds `github-pages` for its existing public Demo gateway |

**TK-1225** gates standalone sign-in. The Pomelo authorization endpoint must
accept app clients and their registered redirect URIs before the gate is opened.
Until then, the sign-in surfaces show a localized disabled label. The OS bridge
can still supply an authorized token, and mock mode enables the sign-in entry
for local UI checks. The mock company displays 25,000 points.

## First-run browser setup

When standalone sign-in is open, first-run setup offers Pomelo sign-in first
and keeps the local sample as a secondary action. An existing Pomelo session,
including a valid OS bridge session, opens the editable company confirmation
directly. Signed-out builds with standalone sign-in closed and the GitHub
Pages build retain the original wizard.

The organization and its first company default to `company_name` from
`/apps/api/v1/me`. The login code comes from `company_slug` when usable,
otherwise from the name, using up to 32 uppercase ASCII letters and digits.
A name without ASCII letters or digits falls back to `CO` followed by the
first six characters of `company_id`, filtered to the same character set.
Company localization follows a supported `company_country` or infers it from
`company_currency`. Malaysia/MYR is the default and Singapore/SGD is also
supported. Setup leaves the administrator email and password for the user to
enter. The local organization retains its Pomelo company ID. When a different
Pomelo company signs in, ERP shows the company mismatch and offers the sample.

## OAuth session

Standalone sign-in uses authorization code with PKCE S256 and validates
`state` before exchanging a code. The callback is the current origin plus the
configured base path. The resource is `{issuer}/apps/erp` and the scopes are
`pomelo.read` and `pomelo.tickets.report`. The client strips OAuth parameters from the history entry and
stores its own session at `erp.pomelo-session.v1` in localStorage. Refresh starts
two minutes before expiry when the issuer supplies a refresh token. Sign-out
clears the local session and attempts to revoke the refresh token, or the access
token when no refresh token was issued. An iframe opens standalone authorization
in a popup. Same-origin tabs and frames receive changes via the storage event,
and ERP listens for `pomelo-session-changed` to update the header.

## Pomelo OS

An iframe with `?host=os` starts Bridge v1 when its parent referrer origin is
`https://os.pomelostem.com` or `http://localhost:4190`–`4199`. ERP sends the
`hello` message with app ID and contract version to that exact origin. It
accepts `welcome` and the transferred MessagePort only from that parent and
origin. Over the port, ERP uses `token.get` for the access token and
`window.set` for the title. An active bridge token takes precedence over a
standalone token. The bridge token stays in memory and is checked
against the issuer's account endpoint. Signing out of ERP's Pomelo control stops
its use of the OS token for that window. The OS retains its own session.
Use the Vite development server for a local OS shell. The Cloud Run framing
policy permits the production OS origin.

## Receipt assistant and AI credit

The account control reads `/apps/api/v1/me` and displays the company and AI
credit balance. The issuer reports unlimited credit where applicable. **Top up**
opens `{issuer}/app/ai/credit`.

For the Pomelo build, the Receipt assistant discovers available models from
`GET /models`, prefers `pomelo-chat`, and sends the receipt query to
`POST /chat/completions`. The model choice is cached for the current access
token. Requests carry the bearer token, JSON content type and
`x-pomelo-feature: erp`. The gateway selects its own output budget and bills the
signed-in company. The UI reports a required sign-in (including HTTP 401),
exhausted credit (402), or unavailable company entitlement (403).

Inference receives the typed query and can propose one optional search term.
The ERP form supplies the date range, and ERP applies its normal permissions,
database query and confirmation flow to the proposed filter. The GitHub Pages
build retains its existing public Demo session and inference protocol.

See [Hosting ERP on Pomelo Cloud Run](HOSTING-POMELO.md) for the root build,
local smoke checks and the Cloud Run deploy command.


## Product feedback

Human and ERP Agent feedback uses the company's Pomelo `report_ticket` tool.
ERP stores a scoped ticket reference. The [approved feedback spec](PRODUCT_FEEDBACK_PLAN.md)
defines token and grant checks, company MCP URL configuration, draft behavior,
privacy and the replay guarantees that need confirmation when TK-1225 goes live.
