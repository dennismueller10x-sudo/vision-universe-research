// Quant-Eingaben aus ESEF-Jahresberichten. Synthetische Mini-Pakete, kein Netz, Katalog und Quant-Stand als Fixture in tmp.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { extractYears, mergeYears, needList, knownFrom, xbrlOrgFilings, buildEsefQuantInputs, SCHEMA } from '../esef-quant-inputs.mjs';

const LEI = '529900D6BF99LW9R2E68', OTHER = '529900K9B0N5BT694847';
function zip(xml, entry = 'pkg/reports/report.xhtml') {
  const name = Buffer.from(entry), data = Buffer.from(xml);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(local.length + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
const dur = (id, lei, s, e) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">${lei}</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:startDate>${s}</xbrli:startDate><xbrli:endDate>${e}</xbrli:endDate></xbrli:period></xbrli:context>`;
const inst = (id, lei, d) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">${lei}</xbrli:identifier></xbrli:entity><xbrli:period><xbrli:instant>${d}</xbrli:instant></xbrli:period></xbrli:context>`;
const f = (name, c, v, { sign = '', unit = 'EUR', scale = '6' } = {}) => `<ix:nonFraction name="ifrs-full:${name}" contextRef="${c}" unitRef="${unit}" scale="${scale}" decimals="-6" format="ixt:num-dot-decimal"${sign ? ' sign="-"' : ''}>${v}</ix:nonFraction>`;
const UNITS = `<xbrli:unit id="EUR"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit><xbrli:unit id="USD"><xbrli:measure>iso4217:USD</xbrli:measure></xbrli:unit>` +
  `<xbrli:unit id="EPS"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unitNumerator><xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>`;
function report({ lei = LEI, year = 2025, facts }) {
  const p = year - 1;
  return `<html xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2020-02-12"><body>` +
    dur('d1', lei, `${year}-01-01`, `${year}-12-31`) + dur('d0', lei, `${p}-01-01`, `${p}-12-31`) + inst('i1', lei, `${year}-12-31`) + inst('i0', lei, `${p}-12-31`) +
    UNITS + facts + `</body></html>`;
}
/* Ein vollstaendiges Jahr: Umsatz 1.000, EBIT 120, EBT 100, Steuer 25, Ergebnis 75, OCF 150, Capex 40+10, Dividende 30,
 * Bilanzsumme 2.000 = Passiva, EK Mutter 800, Kasse 100, Schulden 300 + 50, EPS 1,50. */
const full = (c, i, k = 1) => f('Revenue', c, 1000 * k) + f('ProfitLossFromOperatingActivities', c, 120 * k) + f('ProfitLossBeforeTax', c, 100 * k) +
  f('IncomeTaxExpenseContinuingOperations', c, 25 * k) + f('ProfitLoss', c, 75 * k) + f('CashFlowsFromUsedInOperatingActivities', c, 150 * k) +
  f('PurchaseOfPropertyPlantAndEquipmentClassifiedAsInvestingActivities', c, 40 * k) + f('PurchaseOfIntangibleAssetsClassifiedAsInvestingActivities', c, 10 * k) +
  f('DividendsPaidClassifiedAsFinancingActivities', c, 30) + f('DilutedEarningsLossPerShare', c, '1.50', { unit: 'EPS', scale: '0' }) +
  f('Assets', i, 2000) + f('EquityAndLiabilities', i, 2000) + f('EquityAttributableToOwnersOfParent', i, 800) + f('CashAndCashEquivalents', i, 100) +
  f('NoncurrentPortionOfNoncurrentBorrowings', i, 300) + f('CurrentBorrowingsAndCurrentPortionOfNoncurrentBorrowings', i, 50);

test('Jahreswerte: Berichtsjahr und Vorjahr, Stichtage, abgeleitete Werte mit Herkunft', () => {
  const r = extractYears(zip(report({ facts: full('d1', 'i1') + full('d0', 'i0', 0.9) })), { lei: LEI });
  assert.equal(r.status, 'PLAUSIBLE'); assert.equal(r.currency, 'EUR');
  assert.deepEqual(Object.keys(r.years), ['2024-12-31', '2025-12-31']);
  const m = r.years['2025-12-31'].metrics;
  assert.equal(m.revenue.v, 1000e6); assert.equal(m.operating_income.v, 120e6); assert.equal(m.income_tax_expense.v, 25e6);
  assert.equal(m.total_assets.v, 2000e6); assert.equal(m.stockholders_equity.concept, 'ifrs-full:EquityAttributableToOwnersOfParent');
  assert.equal(m.capital_expenditures.v, 50e6); assert.match(m.capital_expenditures.concept, /^derived:/);
  assert.equal(m.free_cash_flow.v, 100e6); assert.equal(m.total_debt.v, 350e6); assert.equal(m.eps_diluted.v, 1.5);
  assert.equal(r.years['2024-12-31'].metrics.revenue.v, 900e6);
});

test('keine Werte erfinden: fehlende Posten fehlen, Eigenkapital-Summe nur ohne Minderheiten, Bilanz muss aufgehen', () => {
  const holding = extractYears(zip(report({ facts: f('ProfitLoss', 'd1', 50) + f('Assets', 'i1', 900) + f('Equity', 'i1', 700) })), { lei: LEI });
  const h = holding.years['2025-12-31'].metrics;
  assert.equal(h.revenue, undefined); assert.equal(h.operating_income, undefined); assert.equal(h.total_debt, undefined);
  assert.equal(h.stockholders_equity.v, 700e6, 'Equity ohne Minderheiten');
  const nci = extractYears(zip(report({ facts: f('ProfitLoss', 'd1', 50) + f('Equity', 'i1', 700) + f('NoncontrollingInterests', 'i1', 40) })), { lei: LEI });
  assert.equal(nci.years['2025-12-31'].metrics.stockholders_equity, undefined, 'mit Minderheiten keine Summe als Eigenkapital der Eigentuemer');
  const off = extractYears(zip(report({ facts: f('ProfitLoss', 'd1', 50) + f('Assets', 'i1', 900) + f('EquityAndLiabilities', 'i1', 1000) + f('EquityAttributableToOwnersOfParent', 'i1', 400) })), { lei: LEI });
  assert.equal(off.years['2025-12-31'].metrics.total_assets, undefined); assert.equal(off.years['2025-12-31'].metrics.stockholders_equity, undefined);
  assert.ok(off.held.some((x) => x.reason === 'BALANCE_SHEET_MISMATCH'));
});

test('Widerspruch, Sprung, fremde LEI und gemischte Waehrung werden verworfen', () => {
  const conflict = extractYears(zip(report({ facts: f('Revenue', 'd1', 100) + f('Revenue', 'd1', 101) + f('ProfitLoss', 'd1', 5) })), { lei: LEI });
  assert.equal(conflict.years['2025-12-31'].metrics.revenue, undefined); assert.ok(conflict.held.some((x) => x.reason === 'CONFLICTING_VALUES'));
  const jump = extractYears(zip(report({ facts: f('Revenue', 'd1', 1000) + f('Revenue', 'd0', 100) + f('ProfitLoss', 'd1', 5) })), { lei: LEI });
  assert.equal(jump.years['2025-12-31'].metrics.revenue, undefined);
  assert.equal(extractYears(zip(report({ lei: OTHER, facts: full('d1', 'i1') })), { lei: LEI }).status, 'PACKAGE_UNSUPPORTED');
  assert.equal(extractYears(zip(report({ facts: f('Revenue', 'd1', 100) + f('ProfitLoss', 'd1', 5, { unit: 'USD' }) })), { lei: LEI }).status, 'MIXED_CURRENCY');
});

test('mehrere Pakete: Originalbericht je Jahr, Luecken aus dem juengeren Paket, bekannt ab Veroeffentlichung oder +120 Tage', () => {
  const y25 = extractYears(zip(report({ facts: full('d1', 'i1') + f('Revenue', 'd0', 950) + f('Assets', 'i0', 1900) })), { lei: LEI });
  const y24 = extractYears(zip(report({ year: 2024, facts: f('Revenue', 'd1', 900) + f('ProfitLoss', 'd1', 60) })), { lei: LEI });
  const m = mergeYears([
    { source: { sha256: 'a'.repeat(64), fiscalYearEnd: '2025-12-31', filed: '2026-03-20' }, result: y25 },
    { source: { sha256: 'b'.repeat(64), fiscalYearEnd: '2024-12-31', filed: null }, result: y24 },
  ]);
  const by = Object.fromEntries(m.years.map((y) => [y.end, y]));
  assert.equal(by['2024-12-31'].metrics.revenue, 900e6, 'Originalbericht 2024 vor der Vorjahresspalte 2025');
  assert.equal(by['2024-12-31'].metrics.total_assets, 1900e6, 'fehlender Posten aus dem juengeren Paket');
  const src = Object.fromEntries(by['2024-12-31'].sources.map((s) => [s.sha256[0], s]));
  assert.equal(src.b.knownFrom, '2025-04-30'); assert.equal(src.a.knownFrom, '2026-03-20'); assert.deepEqual(src.a.metrics, ['total_assets']);
  assert.equal(knownFrom('2025-12-31', '2026-01-02'), '2026-04-30', 'unplausibel fruehes Datum gilt nicht');
});

test('needList: nur Titel ohne Quant Score oder ohne Geschaeftszahlen, keine delisteten', () => {
  const catalog = { securities: [{ securityId: 'a', listings: [{}] }, { securityId: 'b', listings: [{}] }, { securityId: 'c', listings: [{ discoverPublication: { reasonClass: 'DELISTED' } }] }, { securityId: 'd', listings: [{}] }] };
  const quant = { rows: [{ securityId: 'a', quantScore: { value: 50 }, fundamentals: {} }, { securityId: 'b', quantScore: null, fundamentals: {} }, { securityId: 'c', quantScore: null }, { securityId: 'd', quantScore: { value: 1 }, fundamentals: null }] };
  assert.deepEqual(needList(quant, catalog), ['b', 'd']);
});

test('filings.xbrl.org: je Geschaeftsjahr ein Paket, juengste zuerst, nur relative Pfade', async () => {
  const body = { data: [
    { attributes: { period_end: '2025-12-31', date_added: '2026-03-30T10:00:00Z', package_url: '/LEI/2025-12-31/ESEF/NL/0/a.zip' } },
    { attributes: { period_end: '2025-12-31', date_added: '2026-05-01T10:00:00Z', package_url: '/LEI/2025-12-31/ESEF/NL/1/b.zip' } },
    { attributes: { period_end: '2024-12-31', date_added: '2025-03-28', package_url: '/LEI/2024-12-31/ESEF/NL/0/c.zip' } },
    { attributes: { period_end: '2023-12-31', package_url: 'https://evil.example/x.zip' } },
  ] };
  const calls = [];
  const rows = await xbrlOrgFilings(LEI, async (u) => { calls.push(u); return { ok: true, status: 200, json: async () => body }; });
  assert.match(calls[0], /^https:\/\/filings\.xbrl\.org\/api\/entities\/529900D6BF99LW9R2E68\/filings/);
  assert.deepEqual(rows.map((r) => [r.fiscalYearEnd, r.filed, r.url.split('/').pop()]), [['2025-12-31', '2026-03-30', 'a.zip'], ['2024-12-31', '2025-03-28', 'c.zip']]);
  assert.deepEqual(await xbrlOrgFilings(LEI, async () => ({ ok: false, status: 404 })), []);
});

test('Erzeuger: Quellenliste mit Hash, Entdeckung fuer fehlende Titel, bekannte Pakete werden nicht erneut geladen', async () => {
  const root = mkdtempSync(join(tmpdir(), 'esef-quant-'));
  mkdirSync(join(root, 'discover/data/europe'), { recursive: true });
  const cat = { securities: [
    { securityId: 'ref_AAA_DE_XETR', ticker: 'AAA.DE', name: 'A AG', companyId: 'LEI:' + LEI, listings: [{}] },
    { securityId: 'ref_BBB_AS_XAMS', ticker: 'BBB.AS', name: 'B NV', companyId: 'LEI:' + OTHER, listings: [{}] },
  ] };
  writeFileSync(join(root, 'discover/data/europe/catalog.json'), JSON.stringify(cat));
  const pkgA = zip(report({ facts: full('d1', 'i1') })), pkgB = zip(report({ lei: OTHER, facts: full('d1', 'i1') }));
  const sha = (b) => createHash('sha256').update(b).digest('hex');
  const sources = { sources: [{ ticker: 'AAA.DE', lei: LEI, fiscalYearEnd: '2025-12-31', zipUrl: 'https://issuer.example/a.zip', sha256: sha(pkgA) },
    { ticker: 'AAA.DE', lei: LEI, fiscalYearEnd: '2024-12-31', zipUrl: 'https://issuer.example/old.zip', sha256: '0'.repeat(64) }] };
  const quant = { rows: [{ securityId: 'ref_AAA_DE_XETR', quantScore: { value: 1 }, fundamentals: {} }, { securityId: 'ref_BBB_AS_XAMS', quantScore: null, fundamentals: null }] };
  const calls = [];
  const fetchImpl = async (u) => {
    calls.push(u);
    const body = u.includes('/api/entities/' + OTHER) ? { data: [{ attributes: { period_end: '2025-12-31', date_added: '2026-04-02', package_url: '/x/b.zip' } }] } : null;
    if (body) return { ok: true, status: 200, json: async () => body };
    const b = u.endsWith('a.zip') ? pkgA : u.endsWith('b.zip') ? pkgB : pkgA;
    return { ok: true, status: 200, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length) };
  };
  const first = await buildEsefQuantInputs({ root, sources, quant, previous: null, fetchImpl });
  assert.equal(first.schema, SCHEMA);
  const a = first.securities.find((t) => t.ticker === 'AAA.DE'), b = first.securities.find((t) => t.ticker === 'BBB.AS');
  assert.equal(a.years[0].metrics.revenue, 1000e6); assert.equal(a.years[0].sources[0].knownFrom, '2026-04-30');
  assert.ok(a.errors.some((e) => e.reason === 'PACKAGE_HASH_MISMATCH'), 'falscher Hash wird nicht gelesen');
  assert.equal(b.packages[0].kind, 'FILINGS_XBRL_ORG'); assert.equal(b.years[0].sources[0].knownFrom, '2026-04-02');
  assert.ok(!calls.some((u) => u.includes('/api/entities/' + LEI)), 'Titel mit Score und Quellenliste: keine Entdeckung');
  calls.length = 0;
  const second = await buildEsefQuantInputs({ root, sources, quant, previous: first, fetchImpl });
  assert.deepEqual(calls.filter((u) => u.endsWith('a.zip') || u.endsWith('b.zip')), [], 'bekannte Pakete aus dem letzten Stand');
  assert.deepEqual(second.securities.map((t) => t.years), first.securities.map((t) => t.years));
});
