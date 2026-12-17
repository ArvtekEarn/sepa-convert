// From spreadsheet rows to a SEPA credit transfer file (ISO 20022 pain.001.001.09, or .03 for older bank profiles).
// guessColumns() proposes a mapping, checkRows() validates every line, buildXml() writes the file.
import { checkIban, checkBic, parseOgm, parseRf, parseAmount, centsToStr, sepaText, sepaId } from './check.js';

// SEPA countries outside the EEA: the payer's address must travel with the payment (EU Regulation 2023/1113)
const NON_EEA = new Set(['AD', 'AL', 'CH', 'GB', 'GI', 'MC', 'MD', 'ME', 'MK', 'RS', 'SM', 'VA']);

export const FIELDS = ['name', 'iban', 'bic', 'amount', 'ref', 'e2e'];
const KEYS = {
  name: ['name', 'nom', 'naam', 'beneficiary', 'bénéficiaire', 'beneficiaire', 'begunstigde', 'creditor', 'payee', 'tegenpartij',
    'destinataire', 'fournisseur', 'leverancier', 'supplier', 'member', 'membre', 'lid', 'empfänger', 'empfanger', 'titulaire', 'houder'],
  iban: ['iban', 'account', 'compte', 'rekening', 'konto', 'n° de compte', 'rekeningnummer'],
  bic: ['bic', 'swift'],
  amount: ['amount', 'montant', 'bedrag', 'betrag', 'somme', 'total', 'eur', '€', 'prix', 'price', 'prijs'],
  ref: ['reference', 'référence', 'referentie', 'communication', 'mededeling', 'remittance', 'message', 'bericht',
    'description', 'omschrijving', 'libellé', 'libelle', 'motif', 'ogm', 'vcs', 'verwendungszweck', 'invoice', 'facture', 'factuur'],
  e2e: ['end-to-end', 'endtoend', 'end to end', 'e2e', 'id'],
};

const norm = (s) => String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

/** Does the first row look like headers? (text cells, no valid IBAN, no amount-only cells) */
export function hasHeader(rows) {
  const r = (rows[0] || []).filter((c) => c !== '');
  if (r.some((c) => typeof c !== 'string' || checkIban(c).ok || parseAmount(c).ok || parseOgm(c) || parseRf(c))) return false;
  return r.length > 0;
}

/** Propose {field: columnIndex or -1} from the header names, then from the content of the first 50 lines. */
export function guessColumns(rows, header = hasHeader(rows)) {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const map = Object.fromEntries(FIELDS.map((f) => [f, -1]));
  const used = new Set();
  if (header) {
    const h = rows[0].map(norm);
    for (const f of ['iban', 'bic', 'amount', 'e2e', 'ref', 'name']) {
      const keys = KEYS[f].map(norm);
      let col = h.findIndex((x, i) => !used.has(i) && x && keys.some((k) => x === k));
      if (col < 0) col = h.findIndex((x, i) => !used.has(i) && x && keys.some((k) => k.length > 2 && x.includes(k)));
      if (col >= 0) { map[f] = col; used.add(col); }
    }
  }
  const body = rows.slice(header ? 1 : 0, (header ? 1 : 0) + 50);
  const share = (i, test) => { const v = body.map((r) => r[i]).filter((c) => c !== '' && c != null); return v.length ? v.filter(test).length / v.length : 0; };
  const pick = (f, test, min = 0.6) => {
    if (map[f] >= 0) return;
    let best = -1, bs = min;
    for (let i = 0; i < width; i++) if (!used.has(i)) { const s = share(i, test); if (s >= bs) { bs = s; best = i; } }
    if (best >= 0) { map[f] = best; used.add(best); }
  };
  pick('iban', (c) => checkIban(c).ok);
  pick('bic', (c) => /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(String(c).trim()));
  pick('ref', (c) => !!parseOgm(c)?.ok || !!parseRf(c)?.ok, 0.5);
  pick('amount', (c) => parseAmount(c).ok && !/^\d{9,}$/.test(String(c)));
  pick('name', (c) => typeof c === 'string' && /[A-Za-zÀ-ÿ]{2}/.test(c) && !checkIban(c).ok, 0.6);
  return map;
}

/**
 * Validate rows with a mapping. Returns lines: [{row (1-based line in the sheet), ok, errors:[code], warnings:[code],
 * name, iban, bic, cents, ref:{type:'ogm'|'rf'|'text'|'', value}, e2e}].
 */
export function checkRows(rows, map, { header = true, lineNo = rows.lineNo } = {}) {
  const lines = [];
  const start = header ? 1 : 0;
  const seen = new Map();
  for (let i = start; i < rows.length; i++) {
    const r = rows[i], get = (f) => (map[f] >= 0 ? r[map[f]] ?? '' : '');
    if (FIELDS.every((f) => map[f] < 0 || get(f) === '')) continue;
    const errors = [], warnings = [];
    const nm = sepaText(get('name'));
    if (!nm.text) errors.push('name_empty');
    if (nm.changed) warnings.push('chars');
    if (nm.text.length > 70) warnings.push('name_cut');
    const ib = checkIban(get('iban'));
    if (!ib.ok) errors.push('iban_' + ib.error);
    else if (!ib.sepa) errors.push('iban_not_sepa');
    else if (NON_EEA.has(ib.iban.slice(0, 2))) warnings.push('non_eea');
    const bc = checkBic(get('bic'));
    if (!bc.ok) errors.push('bic');
    else if (bc.bic && ib.ok && bc.bic.slice(4, 6) !== ib.iban.slice(0, 2) && !(ib.iban.slice(0, 2) === 'MC' && bc.bic.slice(4, 6) === 'FR'))
      warnings.push('bic_country');
    const am = parseAmount(get('amount'));
    if (!am.ok) errors.push('amount_' + am.error);
    const raw = String(get('ref') ?? '').trim();
    let ref = { type: '', value: '' };
    if (raw) {
      const o = parseOgm(raw), f = parseRf(raw);
      if (o && o.ok) ref = { type: 'ogm', value: o.ref, pretty: o.pretty };
      else if (o) errors.push('ogm');
      else if (f && f.ok) ref = { type: 'rf', value: f.ref };
      else if (f) errors.push('rf');
      else {
        const t = sepaText(raw);
        if (t.changed && !warnings.includes('chars')) warnings.push('chars');
        if (t.text.length > 140) warnings.push('ref_cut');
        ref = { type: 'text', value: t.text.slice(0, 140) };
      }
    }
    const e2eRaw = get('e2e');
    const e2e = e2eRaw === '' ? '' : sepaId(e2eRaw);
    if (e2eRaw !== '' && !e2e) errors.push('e2e');
    if (ib.ok && am.ok) {
      const k = `${ib.iban}|${am.cents}|${ref.value}`;
      if (seen.has(k)) warnings.push('duplicate'); else seen.set(k, i + 1);
    }
    lines.push({ row: lineNo?.[i] ?? i + 1, ok: !errors.length, errors, warnings, name: nm.text.slice(0, 70), iban: ib.iban,
      bic: bc.bic || '', cents: am.ok ? am.cents : 0, ref, e2e });
  }
  return lines;
}

/** Check the debtor (ordering account) and options. Returns {errors:[code], warnings:[code], debtor} */
export function checkDebtor({ name, iban, bic, date }, today = isoDate(new Date())) {
  const errors = [], warnings = [];
  const nm = sepaText(name);
  if (!nm.text) errors.push('debtor_name');
  const ib = checkIban(iban);
  if (!ib.ok) errors.push('debtor_iban');
  else if (!ib.sepa) errors.push('debtor_iban_not_sepa');
  const bc = checkBic(bic);
  if (!bc.ok) errors.push('debtor_bic');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || isNaN(Date.parse(date))) errors.push('date');
  else if (date < today) errors.push('date_past');
  else if (date > String(Number(today.slice(0, 4)) + 1) + today.slice(4)) errors.push('date_far'); // Febelfin: max 1 year ahead
  else {
    const wd = new Date(date + 'T12:00:00Z').getUTCDay();
    if (wd === 0 || wd === 6) warnings.push('date_weekend');
  }
  return { errors, warnings, debtor: { name: nm.text.slice(0, 70), iban: ib.iban, bic: bc.bic || '', date } };
}

export function isoDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
/** Next banking day (Mon–Fri) from a date, today included if before 'cutoff' hour. */
export function nextBankDay(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (d.getDay() === 0 || d.getDay() === 6) d.setDate(d.getDate() + 1);
  return isoDate(d);
}

const x = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Build the XML. lines: ok lines from checkRows; debtor from checkDebtor; version '09' or '03'.
 * opts: {msgId, now: Date, batch: bool}
 */
export function buildXml(lines, debtor, version = '09', opts = {}) {
  if (!lines.length) throw new Error('no lines');
  if (lines.some((l) => !l.ok)) throw new Error('lines with errors');
  const now = opts.now || new Date();
  const p2 = (v) => String(v).padStart(2, '0');
  const stamp = `${isoDate(now).replace(/-/g, '')}${p2(now.getHours())}${p2(now.getMinutes())}${p2(now.getSeconds())}`;
  const msgId = sepaId(opts.msgId || `SEPA-${stamp}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`);
  const cre = `${isoDate(now)}T${p2(now.getHours())}:${p2(now.getMinutes())}:${p2(now.getSeconds())}`;
  const total = lines.reduce((s, l) => s + l.cents, 0);
  const n = lines.length, sum = centsToStr(total);
  const v09 = version === '09';
  const bicTag = v09 ? 'BICFI' : 'BIC';
  const agent = (bic, required) => bic ? `<FinInstnId><${bicTag}>${x(bic)}</${bicTag}></FinInstnId>`
    : required ? '<FinInstnId><Othr><Id>NOTPROVIDED</Id></Othr></FinInstnId>' : '';
  const o = [];
  o.push('<?xml version="1.0" encoding="UTF-8"?>');
  o.push(`<Document xmlns="urn:iso:std:iso:20022:tech:xsd:pain.001.001.${version}" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">`);
  o.push('<CstmrCdtTrfInitn>');
  o.push(`<GrpHdr><MsgId>${x(msgId)}</MsgId><CreDtTm>${cre}</CreDtTm><NbOfTxs>${n}</NbOfTxs><CtrlSum>${sum}</CtrlSum>` +
    `<InitgPty><Nm>${x(debtor.name)}</Nm></InitgPty></GrpHdr>`);
  o.push(`<PmtInf><PmtInfId>${x(sepaId(msgId + '-1'))}</PmtInfId><PmtMtd>TRF</PmtMtd>` +
    `<BtchBookg>${opts.batch === false ? 'false' : 'true'}</BtchBookg><NbOfTxs>${n}</NbOfTxs><CtrlSum>${sum}</CtrlSum>` +
    '<PmtTpInf><SvcLvl><Cd>SEPA</Cd></SvcLvl></PmtTpInf>' +
    (v09 ? `<ReqdExctnDt><Dt>${debtor.date}</Dt></ReqdExctnDt>` : `<ReqdExctnDt>${debtor.date}</ReqdExctnDt>`) +
    `<Dbtr><Nm>${x(debtor.name)}</Nm></Dbtr><DbtrAcct><Id><IBAN>${debtor.iban}</IBAN></Id></DbtrAcct>` +
    `<DbtrAgt>${agent(debtor.bic, true)}</DbtrAgt><ChrgBr>SLEV</ChrgBr>`);
  lines.forEach((l, i) => {
    const e2e = l.e2e || sepaId(`${stamp}-${i + 1}`);
    let rmt = '';
    if (l.ref.type === 'ogm' || l.ref.type === 'rf')
      rmt = '<RmtInf><Strd><CdtrRefInf><Tp><CdOrPrtry><Cd>SCOR</Cd></CdOrPrtry>' + (l.ref.type === 'ogm' ? '<Issr>BBA</Issr>' : '<Issr>ISO</Issr>') +
        `</Tp><Ref>${x(l.ref.value)}</Ref></CdtrRefInf></Strd></RmtInf>`;
    else if (l.ref.value) rmt = `<RmtInf><Ustrd>${x(l.ref.value)}</Ustrd></RmtInf>`;
    o.push(`<CdtTrfTxInf><PmtId><EndToEndId>${x(e2e)}</EndToEndId></PmtId>` +
      `<Amt><InstdAmt Ccy="EUR">${centsToStr(l.cents)}</InstdAmt></Amt>` +
      (l.bic ? `<CdtrAgt>${agent(l.bic)}</CdtrAgt>` : '') +
      `<Cdtr><Nm>${x(l.name)}</Nm></Cdtr><CdtrAcct><Id><IBAN>${l.iban}</IBAN></Id></CdtrAcct>${rmt}</CdtTrfTxInf>`);
  });
  o.push('</PmtInf></CstmrCdtTrfInitn></Document>');
  return { xml: o.join('\n') + '\n', msgId, count: n, total, sum };
}
