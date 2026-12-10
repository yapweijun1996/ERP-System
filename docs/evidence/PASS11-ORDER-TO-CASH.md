# Pass 11 sales order to cash

## Baseline Demo audit

On macOS at `d6a0632`, Chromium ran the shared Demo adapter against a fresh
PGlite database. A new quotation for one stocked item advanced from Draft to
Sent and Accepted, converted to a pending order, and posted after approval.
Order confirmation produced one delivery, one stock movement and an invoice
for SGD 109.00, including SGD 9.00 tax. The invoice linked to the delivery and
could export PDF. The finance and sales smoke suite passed at 1440 and 375 px.

The quotation detail did not provide revisions or customer output. Conversion
resolved the tax again and had no persisted quotation warehouse or price list.
The invoice displayed its balance from an unpaid/paid flag. Project progress
claim receipts had no sales invoice allocation path. The credit note register
had no credit application or refund, and AR aging used the full unpaid invoice
amount without document drill-down.

## Local implementation

| Task | Evidence |
| --- | --- |
| TASK-300 | Quote revision links, issue/accept/convert history, validity enforcement, original tax snapshot and PDF. A regression changes the effective tax rate after quoting and verifies the converted order retains the original rate and warehouse. |
| TASK-301 | Dated bank/cash receipts, multi-invoice and partial allocation, unapplied balance and atomic reversal. Tests check exact cents, journal balance, missing-account rollback, replay, period lock and tenant isolation. |
| TASK-302 | Invoice-only credits and the delivery-based return path. Tests check cumulative credit limits, original FIFO valuation on returns, application to another open invoice and refund of the remaining balance. |
| TASK-303 | Outstanding balances feed aging and open-item statements. The company credit policy can warn or block. Statements link to source documents and export a PDF. |
| TASK-304 | The browser workflow creates a quotation and revision, approves and confirms the order, follows the delivery to its invoice, posts two receipts, applies and refunds a credit, receives linked returned goods and opens the AR statement. |

The bank and cash methods share the current chart's Cash & Bank account. The
statement reports current open items in the company functional currency.
Production deployment and customer UAT are separate.

## Verification

- Vitest ran all 248 files and 1,293 tests with zero failures or skips, including
  the conditional PostgreSQL 16 and Python MCP suites.
- Chromium completed both order-to-cash journeys with zero console errors.
  Quotation and statement PDFs were downloaded and parsed. The five-language
  route audit passed 100 combinations across desktop and mobile. The document
  gutter suite passed 24 combinations, selected order print, invoice PDF and
  delivery link checks. The Pass 10 finance and invoice smoke passed both widths.
- Lint passed with zero errors and warnings. Root and web typechecks, Demo and
  API builds, Demo schema, index, lineage and drift checks, permission registry,
  production RLS coverage and documentation links passed.
- The Demo proof passed on PGlite and a disposable PostgreSQL 16 database.
  A separate PostgreSQL receipt, credit, refund and reversal walkthrough
  verified statement readback and zero differences across five journals.

## Chinese Demo screenshots

| Screen | 1440 px | 375 px |
| --- | --- | --- |
| Quotation | [Desktop](../screenshots/pass11/quotation-1440.jpg) | [Phone](../screenshots/pass11/quotation-375.jpg) |
| Payment allocation | [Desktop](../screenshots/pass11/payment-allocation-1440.jpg) | [Phone](../screenshots/pass11/payment-allocation-375.jpg) |
| Credit note | [Desktop](../screenshots/pass11/credit-note-1440.jpg) | [Phone](../screenshots/pass11/credit-note-375.jpg) |
| AR aging | [Desktop](../screenshots/pass11/ar-aging-1440.jpg) | [Phone](../screenshots/pass11/ar-aging-375.jpg) |
