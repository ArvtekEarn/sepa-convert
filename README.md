# Excel / CSV → SEPA XML (pain.001)

Free in-browser converter: a spreadsheet of payments (.xlsx or .csv) → a SEPA credit transfer file (ISO 20022
pain.001.001.09 or .03) to upload in online banking. Checks IBANs (incl. the Belgian national check), BICs, Belgian
structured communications (+++…+++), RF references, amounts, the SEPA character set and the execution date. Nothing is
uploaded; plain JavaScript, no dependency. Pages in EN, FR, NL.

- `python3 build.py` → `dist/` (25 pages, sitemap.xml, robots.txt) from `web/template.html`, `i18n/*.json` and the guide
  pages in `i18n/routes.json`. `python3 tests/seo_check.py` checks titles, canonicals, hreflang and the sitemap.
- Tests: `sh tests/run_all.sh` (node 20, python3 with lxml and playwright/chromium): unit tests, XSD validation against
  the official ISO 20022 schemas in `tests/xsd/`, SEO check, headless Chromium e2e. CI: `.github/workflows/test.yml`.
- Code: `lib/sheet.js` xlsx/csv reader, `lib/check.js` IBAN/BIC/OGM/RF/amount/charset, `lib/pain.js` column guessing,
  line checks and XML writer, `lib/zip.js` from clip-convert, `web/app.js` the page.
- Bank notes (KBC, BNP Paribas Fortis, Belfius, ING, Febelfin): `BANKS.md`. Scope, kill rule, Pro path: `SPEC.md`.

Not affiliated with any bank. Check the count and the total in your bank before you sign. MIT licence.
