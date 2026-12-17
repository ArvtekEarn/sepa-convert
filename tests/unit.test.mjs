import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkIban, checkBic, parseOgm, parseRf, parseAmount, centsToStr, sepaText, sepaId, mod97 } from '../lib/check.js';
import { parseCsv, decodeText, readSheets, readXlsx, SheetError } from '../lib/sheet.js';
import { guessColumns, hasHeader, checkRows, checkDebtor, buildXml } from '../lib/pain.js';

const fx = (n) => new URL('./fixtures/' + n, import.meta.url);
const file = (n) => { const b = readFileSync(fx(n)); const f = new Blob([b]); f.name = n; return f; };

test('IBAN: valid ones from many countries', () => {
  for (const s of ['BE71 0961 2345 6769', 'be68539007547034', 'DE89370400440532013000', 'FR1420041010050500013M02606',
    'NL91ABNA0417164300', 'GB29NWBK60161331926819', 'CH9300762011623852957', 'NO9386011117947', 'MT84MALT011000012345MTLCAST001S',
    'LU280019400644750000', 'IBAN: IT60 X054 2811 1010 0000 0123 456', 'AL47212110090000000235698741', 'MK07250120000058984', 'RS35260005601001611379'])
    assert.equal(checkIban(s).ok, true, s);
});

test('IBAN: errors', () => {
  assert.equal(checkIban('').error, 'empty');
  assert.equal(checkIban('BE71 0961 2345 6768').error, 'checksum');
  assert.equal(checkIban('BE71 0961 2345 676').error, 'length');
  assert.equal(checkIban('XX71096123456769').error, 'country');
  assert.equal(checkIban('BE71-0961-2345-676!').error, 'chars');
  assert.equal(checkIban('12BE096123456769').error, 'chars');
  // transposed digits are caught by mod 97
  assert.equal(checkIban('BE71 0961 2345 6796').ok, false);
  // Belgian national check: valid ISO checksum but wrong national digits. BE + checksum recomputed on 096123456768:
  const bban = '096123456768';
  const ck = String(98 - mod97(bban + 'BE00')).padStart(2, '0');
  assert.equal(checkIban('BE' + ck + bban).error, 'be_national');
  // non-SEPA countries: valid but flagged
  const tr = checkIban('TR330006100519786457841326'); assert.equal(tr.ok, true); assert.equal(tr.sepa, false);
  assert.equal(checkIban('BE71096123456769').sepa, true);
});

test('BIC', () => {
  for (const b of ['GKCCBEBB', 'gebabebb', 'PSSTFRPPXXX', 'KREDBEBB', '']) assert.equal(checkBic(b).ok, true, b);
  for (const b of ['GKCCBEB', 'GKCCBEBB1', 'GKCC12BB', 'GKCC BE']) assert.equal(checkBic(b).ok, false, b);
});

test('OGM / structured communication', () => {
  assert.deepEqual(parseOgm('+++090/9337/55493+++'), { ok: true, ref: '090933755493', pretty: '+++090/9337/55493+++' });
  assert.equal(parseOgm('***090/9337/55493***').ok, true);
  assert.equal(parseOgm('+++ 090 / 9337 / 55493 +++').ok, true);
  assert.equal(parseOgm('090/9337/55493').ok, true);
  assert.equal(parseOgm('090933755493').ok, true);
  assert.equal(parseOgm('+++090/9337/55494+++').error, 'ogm');
  assert.equal(parseOgm('090/9337/55494').error, 'ogm');
  assert.equal(parseOgm('090933755494'), null); // 12 bare digits failing the check = plain text
  // remainder 0 -> check digits 97
  assert.equal(parseOgm('+++000/0000/09797+++').ok, true);
  assert.equal(parseOgm('+++000/0000/09700+++').ok, false);
  assert.equal(parseOgm('Facture 123'), null);
  assert.equal(parseOgm(''), null);
});

test('RF creditor reference (ISO 11649)', () => {
  assert.deepEqual(parseRf('RF18 5390 0754 7034'), { ok: true, ref: 'RF18539007547034' });
  assert.equal(parseRf('rf18539007547034').ok, true);
  assert.equal(parseRf('RF71 4567 8912 3456 7891 2345 6').ok, false); // 23 chars body > 21
  assert.equal(parseRf('RF19539007547034').error, 'rf');
  assert.equal(parseRf('REF 123'), null);
});

test('amounts', () => {
  const c = (v) => parseAmount(v).cents;
  assert.equal(c(12.5), 1250); assert.equal(c(0.1 + 0.2), 30); assert.equal(c(1234.56), 123456);
  assert.equal(c('1.234,56'), 123456); assert.equal(c('1,234.56'), 123456); assert.equal(c('1 234,56'), 123456);
  assert.equal(c('€ 12,5'), 1250); assert.equal(c('12.50 EUR'), 1250); assert.equal(c('1.234.567'), 123456700);
  assert.equal(c("1'234.50"), 123450); assert.equal(c('0,01'), 1); assert.equal(c('999999999,99'), 99999999999);
  assert.equal(c('7'), 700); assert.equal(c(',5'), 50);
  assert.equal(parseAmount('12,345').error, 'decimals'); // ambiguous: refused, never guessed
  assert.equal(parseAmount(12.345).error, 'decimals');
  assert.equal(parseAmount('1.2.3').error, 'amount');
  assert.equal(parseAmount('1,234,5').error, 'amount');
  assert.equal(parseAmount('abc').error, 'amount');
  assert.equal(parseAmount('').error, 'amount');
  assert.equal(parseAmount('-5').error, 'negative');
  assert.equal(parseAmount(0).error, 'zero');
  assert.equal(parseAmount('1000000000').error, 'too_big');
  assert.equal(parseAmount(NaN).error, 'amount');
  assert.equal(centsToStr(5), '0.05'); assert.equal(centsToStr(123456), '1234.56');
});

test('SEPA character set', () => {
  assert.equal(sepaText('Société Générale d’Électricité & Fils').text, "Societe Generale d'Electricite + Fils");
  assert.equal(sepaText('Ørsted Straße Œuvre Æsir Łódź').text, 'Orsted Strasse OEuvre AEsir Lodz');
  assert.equal(sepaText('A  \t b').text, 'A b');
  assert.equal(sepaText('Plain 123 /-?:().,\'+').changed, false);
  assert.equal(sepaText('名前').text, '');
  assert.equal(sepaText('Café').changed, true);
  assert.equal(sepaId(' //INV 2026//001/ '), 'INV2026/001');
  assert.equal(sepaId('x'.repeat(50)).length, 35);
});

test('CSV: delimiter, quotes, encodings', () => {
  const rows = parseCsv(decodeText(readFileSync(fx('leden.csv'))));
  assert.deepEqual(rows[0], ['Naam', 'Rekeningnummer', 'BIC', 'Bedrag', 'Mededeling']);
  assert.deepEqual(rows[2], ['De Smet; Els', 'NL91ABNA0417164300', '', '15,5', 'Lidgeld "2027"']);
  const w = parseCsv(decodeText(readFileSync(fx('cp1252.csv'))));
  assert.equal(w[1][0], 'Hélène Brûlé');
  assert.deepEqual([...parseCsv('a,b\n\n1,2\n3')], [['a', 'b'], ['1', '2'], ['3', '']]);
  assert.deepEqual([...parseCsv('a\tb\r\n1\t2')], [['a', 'b'], ['1', '2']]);
  assert.deepEqual([...parseCsv('\ufeffx;y\n"a\nb";c')], [['x', 'y'], ['a\nb', 'c']]);
});

test('XLSX: own reader (file made by openpyxl)', async () => {
  const sheets = await readSheets(file('remboursements.xlsx'));
  assert.equal(sheets[0].name, 'Remboursements');
  assert.deepEqual(sheets[0].rows[0], ['Bénéficiaire', 'Numéro de compte', 'Montant', 'Communication']);
  assert.deepEqual(sheets[0].rows[1], ['Société Générale d’Électricité', 'BE71 0961 2345 6769', 1234.56, '+++090/9337/55493+++']);
  assert.equal(sheets[0].rows.length, 5); // empty row dropped
  assert.deepEqual([...sheets[1].rows], [['x', ''], ['', 'hello']]); assert.deepEqual(sheets[1].lineNo, [1, 3]);
  assert.deepEqual(sheets[0].lineNo, [1, 2, 3, 4, 6]);
});

test('readSheets: wrong files', async () => {
  const b = (bytes, name) => { const f = new Blob([new Uint8Array(bytes)]); f.name = name; return f; };
  await assert.rejects(readSheets(b([0xd0, 0xcf, 0x11, 0xe0, 0, 0, 0, 0], 'old.xls')), (e) => e.code === 'xls');
  await assert.rejects(readSheets(b([0x50, 0x4b, 3, 4, 0, 0, 0, 0], 'broken.xlsx')), (e) => e.code === 'not_xlsx');
  await assert.rejects(readSheets(b([], 'empty.csv')), (e) => e.code === 'empty');
  await assert.rejects(readSheets(b([1, 2, 3], 'x.ods')), (e) => e instanceof SheetError);
  for (let i = 0; i < 40; i++) { // corrupted xlsx: only SheetError or a clean Error, never a hang
    const buf = new Uint8Array(readFileSync(fx('remboursements.xlsx')));
    for (let k = 0; k < 8; k++) buf[(Math.random() * buf.length) | 0] = (Math.random() * 256) | 0;
    try { await readXlsx(Object.assign(new Blob([buf]), { name: 'c.xlsx' })); } catch (e) { assert.ok(e instanceof Error); }
  }
});

test('column guessing: FR headers, NL headers, no headers', async () => {
  const fr = (await readSheets(file('remboursements.xlsx')))[0].rows;
  assert.equal(hasHeader(fr), true);
  assert.deepEqual(guessColumns(fr), { name: 0, iban: 1, bic: -1, amount: 2, ref: 3, e2e: -1 });
  const nl = parseCsv(decodeText(readFileSync(fx('leden.csv'))));
  assert.deepEqual(guessColumns(nl), { name: 0, iban: 1, bic: 2, amount: 3, ref: 4, e2e: -1 });
  const bare = [['12,50', 'Jan', 'BE71096123456769', '+++090/9337/55493+++'], ['3', 'Piet', 'NL91ABNA0417164300', '+++090/9337/55493+++']];
  assert.equal(hasHeader(bare), false);
  assert.deepEqual(guessColumns(bare, false), { name: 1, iban: 2, bic: -1, amount: 0, ref: 3, e2e: -1 });
});

test('row checks', async () => {
  const rows = (await readSheets(file('remboursements.xlsx')))[0].rows;
  const lines = checkRows(rows, guessColumns(rows));
  assert.equal(lines.length, 4);
  assert.deepEqual(lines.map((l) => l.ok), [true, true, true, false]);
  assert.deepEqual(lines[3].errors, ['iban_checksum', 'ogm']);
  assert.equal(lines[3].row, 6);
  assert.deepEqual(lines[0].ref, { type: 'ogm', value: '090933755493', pretty: '+++090/9337/55493+++' });
  assert.equal(lines[1].ref.type, 'rf'); assert.equal(lines[2].ref.value, 'Stage ete');
  assert.equal(lines[2].cents, 10);
  assert.ok(lines[0].warnings.includes('chars'));
  const dup = checkRows([['a', 'BE71096123456769', '1'], ['b', 'BE71096123456769', '1']], { name: 0, iban: 1, bic: -1, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.deepEqual(dup[1].warnings, ['duplicate']);
  const ns = checkRows([['a', 'TR330006100519786457841326', '1']], { name: 0, iban: 1, bic: -1, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.deepEqual(ns[0].errors, ['iban_not_sepa']);
  const ch = checkRows([['a', 'CH9300762011623852957', '1']], { name: 0, iban: 1, bic: -1, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.deepEqual(ch[0].warnings, ['non_eea']); assert.equal(ch[0].ok, true);
  const bic = checkRows([['a', 'BE71096123456769', '1', 'DEUTDEFF']], { name: 0, iban: 1, bic: 3, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.deepEqual(bic[0].warnings, ['bic_country']);
  const empty = checkRows([['', 'BE71096123456769', '']], { name: 0, iban: 1, bic: -1, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.deepEqual(empty[0].errors, ['name_empty', 'amount_amount']);
});

test('debtor and date', () => {
  const ok = { name: 'Club', iban: 'BE68539007547034', bic: '', date: '2026-12-18' };
  assert.deepEqual(checkDebtor(ok, '2026-12-17').errors, []);
  assert.deepEqual(checkDebtor({ ...ok, date: '2026-12-17' }, '2026-12-17').errors, []); // today is allowed
  assert.deepEqual(checkDebtor({ ...ok, date: '2026-12-16' }, '2026-12-17').errors, ['date_past']);
  assert.deepEqual(checkDebtor({ ...ok, date: '2026-12-19' }, '2026-12-17').warnings, ['date_weekend']);
  assert.deepEqual(checkDebtor({ ...ok, date: '' }, '2026-12-17').errors, ['date']);
  assert.deepEqual(checkDebtor({ ...ok, date: '2027-12-17' }, '2026-12-17').errors, []);
  assert.deepEqual(checkDebtor({ ...ok, date: '2027-12-18' }, '2026-12-17').errors, ['date_far']);
  assert.deepEqual(checkDebtor({ ...ok, iban: 'BE68539007547035', name: ' ', bic: 'X' }, '2026-12-17').errors, ['debtor_name', 'debtor_iban', 'debtor_bic']);
});

test('XML: totals, structure, refuses lines with errors', () => {
  const lines = checkRows([['A', 'BE71096123456769', '0,10', '+++090/9337/55493+++'], ['B', 'NL91ABNA0417164300', 0.2, 'RF18539007547034']],
    { name: 0, iban: 1, bic: -1, amount: 2, ref: 3, e2e: -1 }, { header: false });
  const { debtor } = checkDebtor({ name: 'Club', iban: 'BE68539007547034', bic: 'GEBABEBB', date: '2027-01-05' }, '2026-12-17');
  const r = buildXml(lines, debtor, '09', { msgId: 'TEST1', now: new Date(2026, 11, 17, 9, 5, 7) });
  assert.equal(r.sum, '0.30'); assert.equal(r.count, 2);
  assert.match(r.xml, /<CreDtTm>2026-12-17T09:05:07<\/CreDtTm><NbOfTxs>2<\/NbOfTxs><CtrlSum>0.30<\/CtrlSum>/);
  assert.match(r.xml, /<Issr>BBA<\/Issr><\/Tp><Ref>090933755493<\/Ref>/);
  assert.match(r.xml, /<Cd>SCOR<\/Cd><\/CdOrPrtry><Issr>ISO<\/Issr><\/Tp><Ref>RF18539007547034<\/Ref>/);
  assert.match(r.xml, /<ReqdExctnDt><Dt>2027-01-05<\/Dt><\/ReqdExctnDt>/);
  assert.match(buildXml(lines, debtor, '03').xml, /<ReqdExctnDt>2027-01-05<\/ReqdExctnDt>.*<BIC>GEBABEBB<\/BIC>/s);
  assert.match(buildXml(lines, { ...debtor, bic: '' }, '09').xml, /<DbtrAgt><FinInstnId><Othr><Id>NOTPROVIDED<\/Id>/);
  const bad = checkRows([['A', 'BE71096123456768', '1']], { name: 0, iban: 1, bic: -1, amount: 2, ref: -1, e2e: -1 }, { header: false });
  assert.throws(() => buildXml(bad, debtor));
  assert.throws(() => buildXml([], debtor));
});
