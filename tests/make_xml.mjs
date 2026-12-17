// Write sample XML files (both versions, many edge cases) into a folder, for tests/xsd_check.py.
// Usage: node tests/make_xml.mjs outdir
import { writeFileSync, mkdirSync } from 'node:fs';
import { checkRows, checkDebtor, buildXml } from '../lib/pain.js';
const out = process.argv[2];
const FUT = (() => { const d = new Date(Date.now() + 30 * 864e5); return d.toISOString().slice(0, 10); })(); mkdirSync(out, { recursive: true });
const rows = [
  ['Name', 'IBAN', 'BIC', 'Amount', 'Communication', 'ID'],
  ['Société Générale d’Électricité & Fils', 'BE71 0961 2345 6769', 'GKCCBEBB', '1.234,56', '+++090/9337/55493+++', ''],
  ['Zoë Ørsted', 'DE89370400440532013000', '', 12.5, 'RF18 5390 0754 7034', 'INV/2026/001'],
  ['Jean Dupont', 'FR1420041010050500013M02606', 'PSSTFRPPXXX', '0,01', 'Remboursement stage été — 3 jours <ok>', ''],
  ['O\'Brien', 'NL91ABNA0417164300', '', '999999999.99', '', ''],
  ['X'.repeat(90), 'IE29AIBK93115212345678', 'AIBKIE2D', 3, 'y'.repeat(200), 'a//b/'],
];
const lines = checkRows(rows, { name: 0, iban: 1, bic: 2, amount: 3, ref: 4, e2e: 5 });
if (!lines.every((l) => l.ok)) { console.error(lines.filter((l) => !l.ok)); process.exit(1); }
for (const bic of ['GEBABEBB', '']) {
  const { debtor, errors } = checkDebtor({ name: 'ASBL Les Amis du Vélo', iban: 'BE68539007547034', bic, date: FUT });
  if (errors.length) { console.error(errors); process.exit(1); }
  for (const v of ['09', '03']) {
    writeFileSync(`${out}/sample-${v}${bic ? '' : '-nobic'}.xml`, buildXml(lines, debtor, v).xml);
    writeFileSync(`${out}/single-${v}${bic ? '' : '-nobic'}.xml`, buildXml(lines.slice(3, 4), debtor, v, { batch: false }).xml);
  }
}
const many = [rows[0]];
for (let i = 0; i < 5000; i++) many.push([`Member ${i}`, 'BE71096123456769', '', (i % 300) + 0.5, `+++090/9337/55493+++`, '']);
const ml = checkRows(many, { name: 0, iban: 1, bic: 2, amount: 3, ref: 4, e2e: 5 });
const { debtor } = checkDebtor({ name: 'Club', iban: 'BE68539007547034', bic: '', date: FUT });
writeFileSync(`${out}/big-09.xml`, buildXml(ml, debtor, '09').xml);
console.log('written', out);
