// Checks for SEPA credit transfers: IBAN (length per country + mod 97, Belgian national check), BIC, Belgian
// structured communication (OGM/VCS, mod 97), ISO 11649 RF creditor reference, amounts in cents, SEPA character set.
// Pure functions, no DOM: used by the page and by the node tests.

// IBAN length per country (SWIFT IBAN registry).
export const IBAN_LEN = {
  AD: 24, AE: 23, AL: 28, AT: 20, AZ: 28, BA: 20, BE: 16, BG: 22, BH: 22, BR: 29, BY: 28, CH: 21, CR: 22, CY: 28,
  CZ: 24, DE: 22, DK: 18, DO: 28, EE: 20, EG: 29, ES: 24, FI: 18, FO: 18, FR: 27, GB: 22, GE: 22, GI: 23, GL: 18,
  GR: 27, GT: 28, HR: 21, HU: 28, IE: 22, IL: 23, IQ: 23, IS: 26, IT: 27, JO: 30, KW: 30, KZ: 20, LB: 28, LC: 32,
  LI: 21, LT: 20, LU: 20, LV: 21, MC: 27, MD: 24, ME: 22, MK: 19, MR: 27, MT: 31, MU: 30, NL: 18, NO: 15, PK: 24,
  PL: 28, PS: 29, PT: 25, QA: 29, RO: 24, RS: 22, SA: 24, SC: 31, SE: 24, SI: 19, SK: 24, SM: 27, ST: 25, SV: 28,
  TL: 23, TN: 24, TR: 26, UA: 29, VA: 22, VG: 24, XK: 20,
};
// Countries in the SEPA scheme (EPC list; AL, MD, ME, MK, RS joined in 2022–2025).
export const SEPA = new Set(('AD AL AT BE BG CH CY CZ DE DK EE ES FI FR GB GI GR HR HU IE IS IT LI LT LU LV MC MD ME ' +
  'MK MT NL NO PL PT RO RS SE SI SK SM VA').split(' '));

/** mod 97 of a string of digits and letters (A=10 … Z=35), computed in chunks. */
export function mod97(s) {
  let r = 0;
  for (const ch of s) {
    const v = ch >= 'A' && ch <= 'Z' ? ch.charCodeAt(0) - 55 : ch.charCodeAt(0) - 48;
    if (v < 0 || v > 35) return NaN;
    r = v > 9 ? (r * 100 + v) % 97 : (r * 10 + v) % 97;
  }
  return r;
}

export const cleanIban = (s) => String(s ?? '').replace(/^IBAN[:\s]*/i, '').replace(/[\s.\-]/g, '').toUpperCase();

/** {ok, iban, error?, sepa} — error codes: empty, chars, country, length, checksum, be_national */
export function checkIban(input) {
  const iban = cleanIban(input);
  if (!iban) return { ok: false, iban, error: 'empty' };
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]+$/.test(iban)) return { ok: false, iban, error: 'chars' };
  const cc = iban.slice(0, 2);
  if (!IBAN_LEN[cc]) return { ok: false, iban, error: 'country' };
  if (iban.length !== IBAN_LEN[cc]) return { ok: false, iban, error: 'length' };
  if (mod97(iban.slice(4) + iban.slice(0, 4)) !== 1) return { ok: false, iban, error: 'checksum' };
  if (cc === 'BE') { // Belgian account number: last 2 digits = first 10 mod 97 (0 -> 97)
    const b = iban.slice(4);
    if (!/^\d{12}$/.test(b)) return { ok: false, iban, error: 'chars' };
    const r = Number(b.slice(0, 10)) % 97 || 97;
    if (r !== Number(b.slice(10))) return { ok: false, iban, error: 'be_national' };
  }
  return { ok: true, iban, sepa: SEPA.has(cc) };
}

export const formatIban = (iban) => iban.replace(/(.{4})/g, '$1 ').trim();

/** BIC: 8 or 11 characters, bank code 4 letters (ISO 9362 allows alnum since 2018, we accept it), country, location. */
export function checkBic(input) {
  const bic = String(input ?? '').replace(/\s/g, '').toUpperCase();
  if (!bic) return { ok: true, bic: '' };
  if (!/^[A-Z0-9]{4}[A-Z]{2}[A-Z0-9]{2}([A-Z0-9]{3})?$/.test(bic)) return { ok: false, bic, error: 'bic' };
  return { ok: true, bic };
}

const OGM_RE = /^(?:\+{3}|\*{3})\s*(\d{3})\s*\/?\s*(\d{4})\s*\/?\s*(\d{5})\s*(?:\+{3}|\*{3})$/;
/** Belgian structured communication. Returns null if the text does not look like one,
 *  {ok:true, ref:'123456789002', pretty:'+++123/4567/89002+++'} or {ok:false, error:'ogm'}. */
export function parseOgm(text) {
  const t = String(text ?? '').trim();
  let digits = null, delimited = false;
  const m = t.match(OGM_RE);
  if (m) { digits = m[1] + m[2] + m[3]; delimited = true; }
  else if (/^\d{3}\s*\/\s*\d{4}\s*\/\s*\d{5}$/.test(t)) { digits = t.replace(/\D/g, ''); delimited = true; }
  else if (/^\d{12}$/.test(t)) digits = t;
  if (!digits) return null;
  const ok = (Number(digits.slice(0, 10)) % 97 || 97) === Number(digits.slice(10));
  if (!ok) return delimited ? { ok: false, error: 'ogm' } : null; // 12 bare digits failing the check: plain text
  return { ok: true, ref: digits, pretty: `+++${digits.slice(0, 3)}/${digits.slice(3, 7)}/${digits.slice(7)}+++` };
}

/** ISO 11649 creditor reference. null if not starting with RF + 2 digits; else {ok, ref} or {ok:false, error:'rf'}. */
export function parseRf(text) {
  const t = String(text ?? '').replace(/\s/g, '').toUpperCase();
  if (!/^RF\d{2}/.test(t)) return null;
  const body = t.slice(4);
  if (!/^[A-Z0-9]{1,21}$/.test(body) || mod97(body + t.slice(0, 4)) !== 1) return { ok: false, error: 'rf' };
  return { ok: true, ref: t };
}

/** Amount to integer cents. Accepts numbers (Excel cells) and text like "1.234,56", "1,234.56", "€ 12,5", "12.50 EUR".
 *  {ok, cents} or {ok:false, error: 'amount'|'decimals'|'negative'|'zero'|'too_big'} */
export function parseAmount(v) {
  let x;
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return { ok: false, error: 'amount' };
    const c = Math.round(v * 100);
    if (Math.abs(v * 100 - c) > 1e-6 * Math.max(1, Math.abs(v))) return { ok: false, error: 'decimals' };
    x = c;
  } else {
    let s = String(v ?? '').replace(/[\s  ']/g, '').replace(/^(EUR|€)|(EUR|€)$/gi, '');
    if (!s) return { ok: false, error: 'amount' };
    let neg = false;
    if (/^-/.test(s)) { neg = true; s = s.slice(1); }
    if (!/^[\d.,]+$/.test(s)) return { ok: false, error: 'amount' };
    const lastC = s.lastIndexOf(','), lastD = s.lastIndexOf('.');
    let intPart, dec = '';
    if (lastC >= 0 && lastD >= 0) { // both: the last one is the decimal mark
      const d = Math.max(lastC, lastD), th = d === lastC ? '.' : ',';
      intPart = s.slice(0, d); dec = s.slice(d + 1);
      if (intPart.includes(s[d]) || !new RegExp(`^\\d{1,3}(\\${th}\\d{3})*$`).test(intPart)) return { ok: false, error: 'amount' };
      intPart = intPart.split(th).join('');
    } else if (lastC >= 0 || lastD >= 0) {
      const sep = lastC >= 0 ? ',' : '.';
      const parts = s.split(sep);
      if (parts.length === 2) { intPart = parts[0] || '0'; dec = parts[1]; }
      else if (parts.slice(1).every((p) => p.length === 3) && /^\d{1,3}$/.test(parts[0])) intPart = parts.join(''); // 1.234.567
      else return { ok: false, error: 'amount' };
    } else intPart = s;
    if (!/^\d+$/.test(intPart) || !/^\d*$/.test(dec)) return { ok: false, error: 'amount' };
    if (dec.length > 2) return { ok: false, error: 'decimals' };
    x = Number(intPart) * 100 + Number((dec + '00').slice(0, 2));
    if (neg) x = -x;
  }
  if (x < 0) return { ok: false, error: 'negative' };
  if (x === 0) return { ok: false, error: 'zero' };
  if (x > 99999999999) return { ok: false, error: 'too_big' }; // 999 999 999.99, the EPC maximum
  return { ok: true, cents: x };
}

export const centsToStr = (c) => `${Math.floor(c / 100)}.${String(c % 100).padStart(2, '0')}`;

// SEPA basic Latin character set (EPC guidelines): a-z A-Z 0-9 / - ? : ( ) . , ' + space.
const SPECIAL = { ß: 'ss', Æ: 'AE', æ: 'ae', Œ: 'OE', œ: 'oe', Ø: 'O', ø: 'o', Ð: 'D', ð: 'd', Þ: 'TH', þ: 'th', Ł: 'L',
  ł: 'l', Đ: 'D', đ: 'd', ı: 'i', '&': '+', '’': "'", '‘': "'", '`': "'", '´': "'", '“': '', '”': '', '"': '', '–': '-',
  '—': '-', _: '-', '\t': ' ', '\n': ' ', '\r': ' ', ';': ',', '€': 'EUR', '@': '(at)', '°': '.', '#': '', '*': '', '!': '.',
  '[': '(', ']': ')', '{': '(', '}': ')', '<': '(', '>': ')', '|': '/', '\\': '/', '=': '-', '%': ' pct', '$': 'USD', '~': '-' };
/** Transliterate to the SEPA set. Returns {text, changed}. */
export function sepaText(input) {
  const src = String(input ?? '');
  let out = '';
  for (const ch of src.normalize('NFC')) {
    if (/[A-Za-z0-9\/\-?:().,'+ ]/.test(ch)) { out += ch; continue; }
    if (SPECIAL[ch] !== undefined) { out += SPECIAL[ch]; continue; }
    const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
    out += /^[A-Za-z0-9]+$/.test(base) ? base : ' ';
  }
  out = out.replace(/ {2,}/g, ' ').trim();
  // EPC: identifiers and texts must not start or end with '/' nor contain '//'
  return { text: out, changed: out !== src.trim().replace(/\s+/g, ' ') };
}

/** Make an identifier (MsgId, EndToEndId): SEPA set without spaces, no leading/trailing '/', no '//', max 35. */
export function sepaId(input) {
  return sepaText(input).text.replace(/ /g, '').replace(/\/{2,}/g, '/').replace(/^\/+|\/+$/g, '').slice(0, 35);
}
