// Page logic: read the sheet, map columns, check every line, write the SEPA XML. Everything stays in the browser.
import { readSheets } from './lib/sheet.js';
import { FIELDS, guessColumns, hasHeader, checkRows, checkDebtor, buildXml, nextBankDay, isoDate } from './lib/pain.js';
import { formatIban } from './lib/check.js';

const T = window.T;
const $ = (s) => document.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) if (v != null && v !== false) k === 'text' ? (e.textContent = v) : e.setAttribute(k, v === true ? '' : v);
  for (const k of kids) e.append(k);
  return e;
};
const money = new Intl.NumberFormat(T.lang + '-BE', { style: 'currency', currency: 'EUR' });
const eur = (cents) => money.format(cents / 100);
const msg = (code) => T['e_' + code] || code;
const colName = (i) => { let s = ''; for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s; return s; };

const S = { sheets: null, sheet: 0, header: true, map: null, file: '' };
const drop = $('#drop'), work = $('#work');

drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
drop.addEventListener('dragleave', () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) load(e.dataTransfer.files[0]); });
$('#pick').addEventListener('change', (e) => { if (e.target.files[0]) load(e.target.files[0]); e.target.value = ''; });
$('#example').addEventListener('click', (e) => {
  e.preventDefault();
  const csv = [T.ex_head, ...T.ex_rows].join('\r\n') + '\r\n';
  save(new Blob(['﻿' + csv], { type: 'text/csv' }), T.ex_file);
});

// debtor form: date default = next bank day, not before today
const dateIn = $('#d_date');
dateIn.min = isoDate(new Date());
dateIn.value = nextBankDay();
for (const id of ['d_name', 'd_iban', 'd_bic', 'd_date', 'd_ver', 'd_batch', 'skip']) $('#' + id).addEventListener('input', render);

async function load(file) {
  $('#status').textContent = T.working; $('#status').className = 'small';
  try {
    S.sheets = await readSheets(file);
    S.file = file.name; S.sheet = 0;
    pickSheet(0);
    $('#status').textContent = '';
    work.hidden = false;
  } catch (e) {
    console.error(e);
    S.sheets = null; work.hidden = true;
    $('#status').textContent = T['err_' + (e.code || 'bad')] || T.err_bad; $('#status').className = 'err';
  }
}

function pickSheet(i) {
  S.sheet = i;
  const rows = S.sheets[i].rows;
  S.header = hasHeader(rows);
  S.map = guessColumns(rows, S.header);
  drawMapping();
  render();
}

function drawMapping() {
  const box = $('#mapping'); box.replaceChildren();
  const { rows } = S.sheets[S.sheet];
  box.append(el('p', { class: 'small', text: `${S.file} — ${rows.length} ${T.rows_n}` }));
  if (S.sheets.length > 1) {
    const sel = el('select', { id: 'sheet' });
    S.sheets.forEach((s, i) => sel.append(el('option', { value: i, selected: i === S.sheet, text: s.name })));
    sel.addEventListener('change', () => pickSheet(Number(sel.value)));
    box.append(el('label', { class: 'f' }, el('span', { text: T.sheet }), sel));
  }
  const hd = el('input', { type: 'checkbox', id: 'hdr', checked: S.header });
  hd.addEventListener('change', () => { S.header = hd.checked; S.map = guessColumns(rows, S.header); drawMapping(); render(); });
  box.append(el('label', { class: 'chk' }, hd, ' ' + T.has_header));
  const width = Math.max(0, ...rows.map((r) => r.length));
  const grid = el('div', { class: 'grid' });
  for (const f of FIELDS) {
    const sel = el('select', { id: 'map_' + f, 'data-f': f });
    sel.append(el('option', { value: -1, text: f === 'name' || f === 'iban' || f === 'amount' ? '—' : T.none }));
    for (let c = 0; c < width; c++) {
      const sample = rows[S.header ? 1 : 0]?.[c] ?? '';
      const label = S.header ? `${colName(c)}: ${rows[0][c] || ''}` : `${colName(c)}: ${String(sample).slice(0, 24)}`;
      sel.append(el('option', { value: c, selected: S.map[f] === c, text: label }));
    }
    sel.addEventListener('change', () => { S.map[f] = Number(sel.value); render(); });
    grid.append(el('label', { class: 'f' }, el('span', { text: T['f_' + f] + (['name', 'iban', 'amount'].includes(f) ? ' *' : '') }), sel));
  }
  box.append(grid);
}

let last = null;
function render() {
  if (!S.sheets) return;
  const { rows, lineNo } = S.sheets[S.sheet];
  const out = $('#result'); out.replaceChildren();
  const missing = ['name', 'iban', 'amount'].filter((f) => S.map[f] < 0);
  if (missing.length) { out.append(el('p', { class: 'err', text: T.map_missing + ' ' + missing.map((f) => T['f_' + f]).join(', ') })); last = null; dlState(); return; }
  const lines = checkRows(rows, S.map, { header: S.header, lineNo });
  const bad = lines.filter((l) => !l.ok), good = lines.filter((l) => l.ok);
  const d = checkDebtor({ name: $('#d_name').value, iban: $('#d_iban').value, bic: $('#d_bic').value, date: dateIn.value });
  const skip = $('#skip').checked;
  $('#skipbox').hidden = !bad.length;
  const total = good.reduce((s, l) => s + l.cents, 0);
  out.append(el('p', { class: 'sum', id: 'summary' },
    el('strong', { text: `${good.length} ${T.payments} · ${T.total} ${eur(total)}` }),
    bad.length ? el('span', { class: 'err', text: ` · ${bad.length} ${T.with_errors}` }) : ''));
  const dmsg = [...d.errors.map((c) => ['err', c]), ...d.warnings.map((c) => ['warn', c])];
  if (dmsg.length) out.append(el('ul', { class: 'notes', id: 'debtor_msgs' }, ...dmsg.map(([k, c]) => el('li', { class: k, text: msg(c) }))));
  const tb = el('tbody');
  for (const l of lines) {
    const notes = [...l.errors.map((c) => el('span', { class: 'err', text: msg(c) })), ...l.warnings.map((c) => el('span', { class: 'warn', text: msg(c) }))];
    const ref = l.ref.type === 'ogm' ? l.ref.pretty : l.ref.value;
    tb.append(el('tr', { class: l.ok ? '' : 'bad' }, el('td', { text: l.row }), el('td', { text: l.name }), el('td', { class: 'mono', text: formatIban(l.iban) }),
      el('td', { class: 'num', text: l.cents ? eur(l.cents) : '' }), el('td', { text: ref + (l.ref.type ? ` (${T['r_' + l.ref.type]})` : '') }),
      el('td', {}, ...notes.flatMap((n, i) => (i ? [el('br'), n] : [n]))) || ''));
  }
  out.append(el('div', { class: 'tablewrap' }, el('table', {}, el('thead', {}, el('tr', {}, ...[T.c_line, T.f_name, T.f_iban, T.f_amount, T.f_ref, T.c_check].map((h) => el('th', { text: h })))), tb)));
  const can = !d.errors.length && good.length > 0 && (!bad.length || skip);
  last = can ? { lines: good, debtor: d.debtor, skipped: bad.length } : null;
  dlState();
}

function dlState() {
  $('#dl').disabled = !last;
  $('#dl_hint').textContent = last ? '' : T.dl_hint;
}

$('#dl').addEventListener('click', () => {
  if (!last) return;
  const ver = $('#d_ver').value;
  const r = buildXml(last.lines, last.debtor, ver, { batch: $('#d_batch').checked });
  const name = `sepa-${last.debtor.date}-${r.count}.xml`;
  save(new Blob([r.xml], { type: 'application/xml' }), name);
  $('#done').hidden = false;
  $('#done_text').textContent = T.done.replace('{file}', name).replace('{n}', r.count).replace('{total}', eur(r.total))
    .replace('{date}', new Date(last.debtor.date + 'T12:00:00').toLocaleDateString(T.lang + '-BE', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))
    + (last.skipped ? ' ' + T.done_skipped.replace('{n}', last.skipped) : '');
});

function save(blob, name) {
  const a = el('a', { href: URL.createObjectURL(blob), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
