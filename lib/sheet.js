// Read a spreadsheet in the browser (or node 20): .xlsx (zip + XML, own reader, no dependency) or .csv/.txt
// (delimiter ; , tab or |, quotes, UTF-8 or Windows-1252). Returns [{name, rows: [[cell, ...], ...]}]: cells are
// strings, numbers or booleans; empty cells are ''.
import { readZipDirectory, entryBlob } from './zip.js';

export class SheetError extends Error {
  constructor(code, msg) { super(msg || code); this.code = code; }
}

export function decodeText(bytes) {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) bytes = bytes.subarray(3);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes.subarray(2));
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes.subarray(2));
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { return new TextDecoder('windows-1252').decode(bytes); } // Excel "CSV" on Windows in BE/FR/NL
}

export function parseCsv(text) {
  text = text.replace(/^﻿/, '');
  const first = text.split(/\r?\n/).find((l) => l.trim()) || '';
  let best = ',', n = -1;
  for (const d of [';', '\t', ',', '|']) {
    const c = first.split('"').filter((_, i) => i % 2 === 0).join('').split(d).length - 1;
    if (c > n) { n = c; best = d; }
  }
  const rows = [];
  let row = [], cell = '', q = false, i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (q) {
      if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i += 2; continue; } q = false; i++; continue; }
      cell += ch; i++; continue;
    }
    if (ch === '"' && cell.trim() === '') { q = true; cell = ''; i++; continue; }
    if (ch === best) { row.push(cell); cell = ''; i++; continue; }
    if (ch === '\r' || ch === '\n') {
      row.push(cell); rows.push(row); row = []; cell = '';
      i += ch === '\r' && text[i + 1] === '\n' ? 2 : 1; continue;
    }
    cell += ch; i++;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return trimRows(rows.map((r) => r.map((c) => c.trim())));
}  // note: line numbers count records, not physical lines, when a quoted cell spans lines

// Drop empty rows and pad to the same width. The sheet's own line numbers (1-based) are kept in rows.lineNo.
function trimRows(rows) {
  const lineNo = [];
  rows = rows.filter((r, i) => { const keep = r.some((c) => c !== '' && c != null); if (keep) lineNo.push(i + 1); return keep; });
  const w = Math.max(0, ...rows.map((r) => r.length));
  const out = rows.map((r) => { const o = r.slice(); while (o.length < w) o.push(''); return o; });
  out.lineNo = lineNo;
  return out;
}

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const unxml = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e) =>
  e[0] === '#' ? String.fromCodePoint(e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENT[e] ?? m);
const attr = (tag, name) => { const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`)); return m ? unxml(m[1]) : null; };
// text of an <si> or <is>: all <t> runs, phonetic <rPh> runs left out
const runs = (x) => [...x.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>|<t\s*\/>/g)].map((m) => unxml(m[1] || '')).join('');
const colIndex = (ref) => { let n = 0; for (const ch of ref.match(/^[A-Z]+/)[0]) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; };

export async function readXlsx(blob) {
  let dir;
  try { dir = await readZipDirectory(blob); } catch { throw new SheetError('not_xlsx'); }
  const byName = new Map(dir.map((e) => [e.name.replace(/^\//, ''), e]));
  const text = async (name) => {
    const e = byName.get(name);
    return e ? await (await entryBlob(blob, e)).text() : null;
  };
  const wb = await text('xl/workbook.xml');
  if (wb == null) throw new SheetError('not_xlsx');
  const rels = (await text('xl/_rels/workbook.xml.rels')) || '';
  const target = {};
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) target[attr(m[0], 'Id')] = attr(m[0], 'Target');
  const sst = [];
  const ss = await text('xl/sharedStrings.xml');
  if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>|<si\/>/g)) sst.push(runs(m[1] || ''));
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
    const name = attr(m[0], 'name'), rid = attr(m[0], 'r:id');
    let t = target[rid] || '';
    t = t.startsWith('/') ? t.slice(1) : 'xl/' + t.replace(/^\.\//, '');
    const xml = await text(t);
    if (xml == null) continue;
    const rows = [];
    for (const r of xml.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const rn = Number(attr(r[0].match(/<row\b[^>]*>/)[0], 'r')) || rows.length + 1;
      const row = [];
      for (const c of (r[1] || '').matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const head = '<c' + c[1] + '>', ref = attr(head, 'r'), t2 = attr(head, 't'), body = c[2] || '';
        const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
        let val = '';
        if (t2 === 's') val = sst[Number(v)] ?? '';
        else if (t2 === 'inlineStr') val = runs((body.match(/<is>([\s\S]*?)<\/is>/) || [, ''])[1]);
        else if (t2 === 'str' || t2 === 'e') val = v != null ? unxml(v) : '';
        else if (t2 === 'b') val = v === '1';
        else if (v != null && v !== '') val = Number(v);
        row[ref ? colIndex(ref) : row.length] = val;
      }
      rows[rn - 1] = Array.from(row, (x) => x ?? '');
    }
    const tr = trimRows(Array.from(rows, (x) => x ?? []).map((r) => r.map((c) => (typeof c === 'string' ? c.trim() : c))));
    sheets.push({ name, rows: tr, lineNo: tr.lineNo });
  }
  if (!sheets.length) throw new SheetError('not_xlsx');
  return sheets;
}

/** Read a File/Blob by name and content. Throws SheetError('xls'|'not_xlsx'|'empty'|'unknown'). */
export async function readSheets(file) {
  const head = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  const name = (file.name || '').toLowerCase();
  let sheets;
  if (head[0] === 0x50 && head[1] === 0x4b) sheets = await readXlsx(file);
  else if (head[0] === 0xd0 && head[1] === 0xcf) throw new SheetError('xls'); // old Excel 97–2003 binary
  else if (/\.(xlsx|xlsm|ods|numbers)$/.test(name)) throw new SheetError('not_xlsx');
  else {
    const rows = parseCsv(decodeText(new Uint8Array(await file.arrayBuffer())));
    sheets = [{ name: file.name || 'CSV', rows, lineNo: rows.lineNo }];
  }
  sheets = sheets.filter((s) => s.rows.length);
  if (!sheets.length) throw new SheetError('empty');
  return sheets;
}
