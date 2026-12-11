# Pass 12 home dashboard

## Baseline audit

The default sign-in and setup route was already `dashboard`. The previous
`screens-ops.js` Home combined canonical open order, sales and cash numbers
with legacy operational cards and a separate stock alert threshold.
`src/api/dashboard.ts` served legacy metrics, and the Demo adapter separately
mapped legacy home data into the browser. The implemented reporting sources
included sales analytics, AR aging, inventory valuation reconciliation,
warehouse replenishment, purchasing analytics and order and count approvals.
Supplier matching validated receipt quantities and invoice evidence during
posting, then rolled back a mismatch without a saved invoice.

## Implemented contract

[Project logic](../PROJECT_LOGIC.md#active-company-home-dashboard-epic-073-2026-12-11)
covers date boundaries, monetary bases, data scope and workflow state. The session must have access to the source before the shell displays its widget.
The browser loads each report independently so a failed widget can be retried
while the others remain usable. The reports use bounded presentation data.
The action feed shows up to three initial records in each available queue.
Warehouse value displays up to eight warehouses with a link to the full report.

## Local verification

macOS on Apple Silicon, with Chromium and the Acme PGlite seed. The signed-in
home measures from visible skeletons to settled widgets. Warm navigation
measures from returning to Home until all widgets settle. Initial WASM and
IndexedDB provisioning are a separate startup cost.

| Viewport | Seeded home | Warm navigation | Console errors |
| --- | ---: | ---: | ---: |
| 1440 px | 894 ms | 820 ms | 0 |
| 375 px | 1,032 ms | 900 ms | 0 |

The browser verified reporting period changes, SGD and MYR company switching,
Sales self scope, chart hover and tap, keyboard chart controls, a retryable
widget failure, stable positions for the main sections, 44 px controls,
light and dark contrast, and print styling. The focused i18n matrix passed
both viewports in all five languages. Smoke, purchasing and order-to-cash
journeys, the live language switch and the action contrast check also passed.

Full Vitest passed 249 files and 1,317 tests with zero failures or skips.
The run included PostgreSQL 16, Pomelo browser coverage and Python MCP
interoperability. A separate authenticated PostgreSQL 16 check read the shell
and all 15 permitted widget resources. ESLint, both typechecks, schema and drift
checks, permission registry, Demo transaction proof with PostgreSQL parity,
Demo build and API build passed. The access matrix passed 61 canonical route
contracts across 13 role templates.

Local results cover the seeded company and disposable PostgreSQL. Production
deployment, customer UAT and representative production-scale timing remain
outside this verification.

## Chinese dashboard captures

- [Desktop light](../screenshots/pass12/dashboard-zh-1440-light.jpg)
- [Desktop dark](../screenshots/pass12/dashboard-zh-1440-dark.jpg)
- [Mobile light](../screenshots/pass12/dashboard-zh-375-light.jpg)
- [Mobile dark](../screenshots/pass12/dashboard-zh-375-dark.jpg)

The browser uses the seeded company. After verifying a historical invoice
period, it posts an approved SGD 200 sale through the shared command and
checks that the selected month reflects the recognized amount. The capture viewport height is extended to show all widgets.
Interaction and overflow assertions run at regular desktop and mobile heights.
