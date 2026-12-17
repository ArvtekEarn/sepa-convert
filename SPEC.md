# sepa-convert (idea #98, small free bet; built 17 Dec 2026, NOT live: deploy waits for his Go)

## What
Static page: an Excel (.xlsx) or CSV list of payments → a SEPA credit transfer file (ISO 20022 pain.001.001.09, or
pain.001.001.03 for older bank software) to upload in online banking. Everything runs in the browser, nothing is
uploaded. Pages in EN, FR, NL plus guide pages per search intent. Sibling of the converter sites (clip-convert build,
template, SEO check).

## For whom
Treasurers of clubs, parents' associations, ASBL/VZW, and bookkeepers of small firms in Belgium (then FR/NL) who pay
20–300 people from a spreadsheet (refunds, volunteer allowances, expense claims, supplier invoices with a structured
communication) and today type each transfer by hand.

## Why (evidence: ideas.md "17 Dec: new directions", candidate B)
- Paid tools exist: SEPA Manager €19–149/mo (NL only), De Betaalfabriek from €14.95, JAM SEPA-Transfer (paid desktop),
  Business-Logics CSV-SEPA Converter €800 + €120/yr. The free one, Mobilefish, caps at 350 items, sends data to its
  server and has a 2002-era UI.
- Belgian banks also offer their own CSV/Excel import (Belfius, Crelan PDFs): this weakens the paid case for pain.001;
  hence free first, paid only for pain.008 (direct debit) if traffic comes.

## v1 (done 17 Dec)
- `lib/sheet.js`: own .xlsx reader (zip + XML, shared and inline strings, several sheets, original line numbers kept)
  and CSV reader (; , tab |, quotes, UTF-8/UTF-16/Windows-1252). Old .xls → clear "save as .xlsx" message.
- `lib/check.js`: IBAN (length per country, mod 97, Belgian national check, SEPA country list), BIC format, Belgian
  structured communication (+++/***, mod 97, 97 for remainder 0), ISO 11649 RF reference, amounts to integer cents
  (1.234,56 / 1,234.56 / 1 234,56 / Excel floats; ambiguous 12,345 refused, never guessed; > 2 decimals refused;
  max 999 999 999.99), SEPA character set with transliteration (é→e, ß→ss, &→+, ’→').
- `lib/pain.js`: column guessing (header words EN/FR/NL/DE, then content), per-line errors and warnings (duplicates,
  BIC/IBAN country mismatch, non-EEA SEPA country → address warning, name > 70 and text > 140 cut), debtor checks
  (name, IBAN, BIC, execution date not in the past, weekend warning), XML writer: one PmtInf, SEPA service level,
  SLEV, batch booking option, CtrlSum/NbOfTxs, DbtrAgt BIC or NOTPROVIDED, CdtrAgt only when a BIC is given, OGM as
  Strd/CdtrRefInf SCOR + Issr BBA, RF as SCOR without issuer, else Ustrd. Refuses to write lines with errors; the user can
  leave them out explicitly.
- Page (`web/`): drop file → mapping (sheet choice, header row, 6 columns) → debtor form → table with red/orange notes,
  count and total → download `sepa-<date>-<n>.xml`, then a reminder to compare count and total in the bank before
  signing. Example CSV download.
- 13 pages: home EN/FR/NL + guides CSV→SEPA XML (3), bulk payment / virement groupé / groepsbetaling (3), Belgian
  structured communication (3), pain.001 generator (EN). Bank pages (KBC, BNP Paribas Fortis, Belfius, ING): see
  `BANKS.md` and `i18n/routes.json`.
- Tests (`sh tests/run_all.sh`, also `.github/workflows/test.yml`): 14 node unit tests (IBAN edge cases incl. Belgian
  national check, OGM incl. remainder 0, RF, 30 amount formats, charset, CSV encodings, xlsx made by openpyxl,
  40 corrupted xlsx, column guessing, row and debtor checks, XML structure); XSD validation with lxml against the
  official ISO 20022 schemas (`tests/xsd/`, from iso20022.org) of 9 files (both versions, with/without BIC, edge cases,
  5000 lines); SEO check; headless Chromium e2e (FR xlsx with an error line → both versions XSD-valid, NL CSV with
  quotes and BIC, EN example round trip, bad file / .xls messages).

## Out of v1
- pain.008 direct debit (the Pro path below). Non-EUR payments, urgent/instant payments (SvcLvl INST), several debit
  accounts or dates in one file, postal addresses (needed only for SEPA countries outside the EEA: flagged per line),
  ultimate debtor/creditor, purpose codes, .ods/.numbers input (save as .xlsx), BIC derivation from Belgian bank codes.
- Not tested by uploading to a real bank (needs his account): the XSD and the Febelfin/EPC rules are the check.

## Risk
A wrong amount or IBAN moves money. Mitigations: lines with errors are never written silently; ambiguous amounts are
refused; the count and total are shown and written in the file (the bank compares them); the bank validates the file
again and shows the batch before signature. Page footer: "check the count and total in your bank before you sign".
No liability claims; MIT licence "as is".

## Money
Free page, €0 expected at first; the test is traffic.
- **Kill rule:** < 300 visits in the 8 weeks after Search Console shows the pages indexed → stop (leave it up, no more
  work). Also stop if a bank or Febelfin publishes the same free tool.
- **Pro path (only after traction, e.g. ≥ 300 visits/month or ≥ 20 downloads/week):** pain.008.001.08 direct debit for
  clubs collecting membership fees: mandate list (ID, date of signature), FRST/RCUR, creditor identifier (BE…ZZZ…)
  check, pre-notification email text; plus saved templates. €29/yr, licence key checked in the browser (no account,
  no server), sold via Gumroad/Lemon Squeezy under ArvtekEarn. Needs his Go (payment account, his name) and the
  accountant's view on VAT before going live. His outside-work rules apply (contract; EU Staff Regulations Art. 12b if
  he joins).

## Going live (waits for his Go)
1. Public repo ArvtekEarn/sepa-convert (code only), GitHub Pages from `dist/` (python3 build.py), base URL in build.py.
2. Sitemap in the org root robots.txt, Search Console sitemap submit (his account, 1 min).
3. Listings: Belgian ASBL/VZW help sites, r/belgium, alternativeTo (vs Mobilefish).
