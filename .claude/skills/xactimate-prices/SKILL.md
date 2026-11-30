---
name: xactimate-prices
description: The price agent. Find the current Xactimate unit prices (per price list and month, e.g. FLJA8X_OCT26) so the app's insurance estimate prices lines exactly as adjusters print them. Use for the recurring price refresh (new adjuster or company estimates arrived, a new month's price list appeared), when an estimate line's price differs from the adjuster's, or when an item the estimate needs has no price. Pulls estimates read-only from the mailbox and Drive, extracts every line item price, rebuilds xactimate-prices.js, runs the match check and opens a change for review. Not for writing scope, quantities or supplements.
---

# Xactimate price agent

One job: the unit price (and taxable material part) of every Xactimate line item, per price list and month, taken
from estimates that print them. Xactimate prices are fixed per price list, so an adjuster's estimate on
`FLJA8X_OCT26` (Jacksonville, October 2026) is the price source for that list. The app reads the result from the
generated `xactimate-prices.js`; nothing else in the estimate changes.

Code: `tools/prices/extract-prices.mjs` (estimate text -> line prices), `tools/prices/price-table.mjs` (table, match
check, generated file), `tools/prices/refresh.mjs` (all of it in one command), `tools/prices/app-items.json` (the app's
item catalog: key, description exactly as Xactimate prints it, unit, recap category). Test:
`node --test tools/prices/prices.test.mjs`.

## Rules

- Read-only on Gmail and Drive. Never send, label, move, share or trash anything.
- Estimates are customer documents. They and everything derived per file stay in git-ignored `bench/private/`
  (`email/raw/`, `prices/`). Never commit them, never paste names, addresses, claim or policy numbers, or file ids
  into commits, PRs, issues or reports. The committed `xactimate-prices.js` holds prices only.
- Do not send customer documents to any model or service. Web searches contain item descriptions and price list codes
  only.
- Web: public pages only (no logins, paywalls, Verisk/Xactware account areas; respect robots.txt; no bulk crawling).
  Use a web price only when the page names its price list and month; record its URL and the date.
- Never type a price into `xactimate-prices.js` or `xactimate.js`. Prices come from estimates through the refresh.

## The recurring job

1. **Pull new estimates (read-only).**
   - Mailbox: search for adjuster / insurer estimate PDFs since the last refresh (the queries in
     `bench/private/email/` briefs: `(adjuster OR xactimate OR "claim estimate" OR "insurance estimate") has:attachment
     filename:pdf after:YYYY/MM/DD`). Download each wanted PDF to `bench/private/email/raw/<messageId>_<index>.pdf`
     and log it in a `manifest-*.jsonl` there. Add an index line to `bench/private/email/parsed.jsonl`
     (`{"file": "<id>", "kind": "xact", "contractor": <true for the company's own estimate>}`) when you know it.
   - Drive: `search_files` with `mimeType = 'application/pdf' and fullText contains 'Line Item Total' and fullText
     contains 'Price List'`, skip W-9s, permits, contracts and files whose size equals a mailbox copy, then
     `download_file_content` each new one and move the saved PDF to `bench/private/prices/drive/raw/<fileId>.pdf`.
   - Image-only PDFs (no text layer): render the pages (`pdftoppm -r 120 -gray`), read the price list code and the
     line items, and type them in the estimate's own layout into `bench/private/prices/scans/<file>.txt` (price list
     line, header line, then `N. description  qty UNIT  price  tax  RCV`). No names or addresses. Each typed line must
     still pass the extractor's arithmetic check (qty x price + tax = RCV), which catches a misread digit.
2. **Run the refresh:** `node tools/prices/refresh.mjs` (or `--check` to leave `xactimate-prices.js` alone).
   It converts PDFs to text (cached), extracts every priced line into `bench/private/prices/observations.jsonl`, builds
   `table.json`, runs the match check (`match.json`) and writes `summary.md` and `xactimate-prices.js`.
3. **Read `bench/private/prices/summary.md`:**
   - price lists and months found, items per list, conflicts (same list, same item, two printed prices, with the
     carrier that printed each; USAA and ITEL-priced shingles are the usual cause);
   - the match check: insurer lines priced exactly to the cent, before (the previous table) and after (leave-one-out:
     the estimate checked is not in the table it is checked against), all lines and the estimate's own items;
   - app items with no price on the default list, and frequent insurer roof items the app does not carry.
4. **Fill gaps from the web** for items the summary lists as missing: search for the exact Xactimate description plus
   the price list code (e.g. `"Additional charge for steep roof greater than 12/12 slope" FLJA8X`). Add a usable hit as
   one line in `bench/private/prices/web.jsonl`:
   `{"priceList": "FLJA8X_OCT26", "description": "...", "unit": "SQ", "unitPrice": 0.00, "url": "...", "retrieved": "YYYY-MM-DD"}`
   and log every query (used or not) in `bench/private/prices/web-searches.jsonl`. Rerun the refresh.
5. **Catalog changes** (only when the summary shows an item in 5+ insurer estimates): add it to
   `tools/prices/app-items.json` with a new key, the description exactly as printed, unit, recap category and
   `"inEstimate": false` (it is priced and editable, the estimate's scope does not add it by itself). Never rename an
   existing key.
6. **Verify:** `node --test tools/prices/prices.test.mjs`, and the browser tests that load the estimate
   (`tools/dev/estimate-text-test.mjs`, `one-button-report-test.mjs`, `pdf-ui-test.mjs`).
7. **Open a change for review:** a branch with `xactimate-prices.js` (and any catalog change), the commit message giving
   the lists added, the default list, the match check before/after counts and the conflicts. No customer details.
   Do not merge it yourself.

## How the app uses the table

`xactimate.js` prices each line from the list chosen in the estimate panel (default `XM_PRICE_LIST_DEFAULT`: the
latest Jacksonville list with an insurer estimate and at least 60% of the estimate's items). An item missing from that
list takes the nearest earlier month of the same region (else the nearest later one) and its line says
"Unit price from price list ...". A price typed in the panel's Unit prices box always wins. The material part is the
value that reproduces the printed tax to the cent (`tax = qty x material x county rate`).

## What the extractor reads

Layouts: `DESCRIPTION QUANTITY UNIT PRICE TAX [O&P] RCV ...` (one line), the description-above-numbers layout,
`QTY [RESET] REMOVE REPLACE TAX [O&P] TOTAL` (unit price = sum of the parts) and the no-TAX-column layout. A line
counts only when its arithmetic closes. Wrapped descriptions are joined by a word-wrap test and by descriptions seen
whole elsewhere. Bid items, paid bills, agreed prices and prices marked `*` (changed by hand) are kept out of the table.
