# Belgian banks: what they document for pain.001 upload (checked 17 Dec 2026)

Summary: generate pain.001.001.09 by default; .03 is still accepted at KBC, Belfius and ING (no end date published).
No bank publishes a maximum number of transactions per file; ING caps a file at 10 MB (~15–25k payments from this
page). Uploads are in the **business** online banking at every bank; retail upload was not confirmed anywhere.
bnpparibasfortis.be was down (HTTP 503) on 17 Dec: its facts come from Wayback copies and search snippets.

## Febelfin standard (applies to all; what the generator follows)
"XML Message for Credit Transfer Initiation – pain.001.001.09", 2025 v1.3, 17 Oct 2025,
https://files.febelfin.be/XML/Febelfin-Standard-credit-transfer-pain.001.001.09-XML-2025-v1.3-EN.pdf
- .09 "succeeds version 03, and became the preferred version"; no phase-out date for .03.
- UTF-8, Latin set only `a-z A-Z 0-9 / - ? : ( ) . , ' +` and space (no Belgian extension); IDs not starting/ending
  with `/`, no `//`. → `sepaText`/`sepaId`.
- NbOfTxs required; CtrlSum [1..1] (bank may keep it optional). BtchBookg optional (default true). ChrgBr optional,
  SLEV only. → we always write all four.
- InitgPty/Nm max 70 (else an Id, e.g. KBO number with Issr KBO-BCE). → we write the debtor name.
- DbtrAgt: BICFI or Othr/Id = NOTPROVIDED. CdtrAgt optional. → done.
- Names max 70, EndToEndId max 35, Ustrd max 140 **or** Strd, never both; execution date at most 1 year ahead. → done
  (date_far error added after this check).
- OGM: `Strd/CdtrRefInf/Tp/CdOrPrtry/Cd=SCOR`, `Issr=BBA`, `Ref` = 12 digits without +++ or /. → done.
- RF: same with `Issr=ISO`. → **fixed on 17 Dec** (v1 first omitted the Issr; still XSD-valid but not the Febelfin form).
- Addresses: unstructured, structured or hybrid; since 15 Nov 2026 banks require structured/hybrid when an address is
  given. → we write none; non-EEA SEPA creditors are flagged.

## KBC / CBC
- Upload: KBC Business Dashboard → KBC-Online for Business → Betalen: upload, sign, process; the admin grants the right
  per user (Instellingen › Bedrijfsinstellingen › Gebruikers › Online for Business).
  https://www.kbc.be/ondernemen/nl/product/betalen-en-betaald-worden/online-bankieren/computer/alles-over-business-dashboard/kbc-business-dashboard-faq-beheerders.html
- Versions 2, 3 and 9 accepted (instant payments page):
  https://www.kbc.be/business/en/products/making-and-receiving-payments/payments/instant-payment.html
- "File Check" portal reads .xlsx, CSV (;) and pain.001 .03/.09, but only for Verification of Payee, not payment.
- Not found: KBC field spec, limits, retail upload (KBC Touch/Mobile).

## BNP Paribas Fortis / Fintro
- Easy Banking Business, module Betalingen: "importeren van overschrijvingsbestanden" (Wayback 14 Jun 2026):
  https://web.archive.org/web/20260614035046/https://www.bnpparibasfortis.be/nl/public/ondernemers/dagelijks-bankieren/online-bankieren/easy-banking-business/functionaliteiten
- Menu Paiements › Virements › Importer des fichiers de virements: search snippet only (PDF not opened).
- Group newsletter 2 Mar 2026: earlier pain.001 versions "remain currently accepted provided they support
  semi-structured address": https://cashmanagement.bnpparibas.com/sites/default/files/2026-03/ISO20022%20Newsletter-1%202026%20English.pdf
- Structured/hybrid address required from 15 Nov 2026 (FR article 26 May 2026, Wayback).
- Not confirmed: retail upload, own CSV import, limits.

## Belfius
- Spec "Belfius Standard credit transfer XML v2023 v1.1" (pain.001.001.09, 15 Feb 2024):
  https://doccenter.belfius.be/doccenter/nl/Media/Belfius%20Standard-credit_transfer-XML-v2023-EN%20-%20v1.1_tcm105-298861.pdf
  NbOfTxs mandatory, CtrlSum optional, ChrgBr only at PmtInf level (as we do), Prtry purpose codes not supported,
  creditor BIC derived from the IBAN by Belfius (a wrong BIC is overwritten), OGM/RF as Febelfin.
- Doc Center: .09 (instant-ready since 6 Oct 2025) current, .03 under previous versions, no end date:
  https://doccenter.belfius.be/doccenter/nl/Nieuwe-protocollen-SEPA-XML
- Upload in Belfius Direct Net: Bladeren → Opladen; sign under Verrichtingen › Betalingsbestanden › Te tekenen;
  unsigned files deleted after 30 days (Wayback Aug 2026):
  https://web.archive.org/web/20260810202420/https://www.belfius.be/webapps/nl/selfcare/belfius/verrichtingen/boekhoudbestanden/Hoe-kan-ik-een-betalingsbestand-versturen
- Own Excel/CSV import: on request, consumers and micro-enterprises, names max 26 chars (2014 PDF):
  https://www.belfius.be/professional/fr/Media/overschrijvingen%20in%20xlsx%20aanmaken_fr_tcm_89-74817.pdf

## ING Belgium
- SEPA CT in pain.001.001.02, .03, .09 (page 9 Oct 2026): https://www.ing.be/en/business/payments/xml-file-upload
- Payment File Centre guide (Dec 2026): Business'Bank › Payment files › Upload or create › Upload a file → send for
  execution → sign in Files to sign; max 10 MB; file name max 100 chars (letters, digits, `- . _`, space; ours:
  `sepa-YYYY-MM-DD-n.xml`). PFC can also build transfers manually in the browser (a competitor for small batches).
  https://assets.ing.com/m/20a4e2594c165042/original/Brochure-PFC-EN.pdf
- Upload "free of charge" per the Business'Bank page (27 Mar 2026); an older page said Premium €50/user/yr
  (unverified, timed out).

## What this changes
- Audience = holders of business accounts (ASBL/VZW, clubs, small firms) — which is who pays 20+ people anyway.
- Competition inside the banks: Belfius' CSV template (on request, 26-char names), ING PFC manual entry, KBC File
  Check (checks only). None takes an arbitrary spreadsheet with structured communications in one go.
