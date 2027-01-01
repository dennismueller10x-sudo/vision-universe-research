// Amtlicher Faktenstand Europa: Leser, Register und Sammler. Synthetische Pakete, kein Netz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readPackage } from '../ixbrl-reader.mjs';
import { createClient, registersFor, REGISTERS, sameName, USER_AGENT } from '../official-registers.mjs';
import { VERSION, buildOfficialFacts, factsOf, markdown, parsedFromStored, serialize, settle } from '../europe-official-facts.mjs';
import { buildEsefQuantInputs, yearsOf } from '../esef-quant-inputs.mjs';

const LEI = '529900D6BF99LW9R2E68', OTHER = '529900K9B0N5BT694847';
function zip(xml, entry = 'pkg/reports/report.xhtml') {
  const name = Buffer.from(entry), data = Buffer.from(xml);
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt32LE(data.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(name.length, 26);
  const central = Buffer.alloc(46); central.writeUInt32LE(0x02014b50, 0); central.writeUInt32LE(data.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(name.length, 28);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(1, 8); end.writeUInt16LE(1, 10); end.writeUInt32LE(central.length + name.length, 12); end.writeUInt32LE(local.length + name.length + data.length, 16);
  return Buffer.concat([local, name, data, central, name, end]);
}
const ctx = (id, lei, period) => `<xbrli:context id="${id}"><xbrli:entity><xbrli:identifier scheme="http://standards.iso.org/iso/17442">${lei}</xbrli:identifier></xbrli:entity><xbrli:period>${period}</xbrli:period></xbrli:context>`;
const dur = (id, lei, s, e) => ctx(id, lei, `<xbrli:startDate>${s}</xbrli:startDate><xbrli:endDate>${e}</xbrli:endDate>`);
const inst = (id, lei, d) => ctx(id, lei, `<xbrli:instant>${d}</xbrli:instant>`);
const f = (name, c, v, { unit = 'EUR', scale = '6', decimals = '-6' } = {}) => `<ix:nonFraction name="${name.includes(':') ? name : 'ifrs-full:' + name}" contextRef="${c}" unitRef="${unit}" scale="${scale}" decimals="${decimals}" format="ixt:num-dot-decimal">${v}</ix:nonFraction>`;
const facts = (d, i, rev) => f('Revenue', d, rev) + f('ProfitLoss', d, 75) + f('ProfitLossAttributableToOwnersOfParent', d, 70) + f('CashFlowsFromUsedInOperatingActivities', d, 150) + f('Assets', i, 2000) + f('EquityAttributableToOwnersOfParent', i, 800) +
  f('DilutedEarningsLossPerShare', d, '1.50', { unit: 'EPS', scale: '0', decimals: '2' });
function report({ lei = LEI, year = 2025, rev = 1000, extra = '' } = {}) {
  const p = year - 1;
  return `<html xmlns:xbrli="http://www.xbrl.org/2003/instance" xmlns:ix="http://www.xbrl.org/2013/inlineXBRL" xmlns:ifrs-full="https://xbrl.ifrs.org/taxonomy/2024-03-27/ifrs-full" xmlns:iso4217="http://www.xbrl.org/2003/iso4217" xmlns:abc="http://www.example.org/abc" xmlns:ixt="http://www.xbrl.org/inlineXBRL/transformation/2020-02-12"><body>` +
    dur('d1', lei, `${year}-01-01`, `${year}-12-31`) + dur('d0', lei, `${p}-01-01`, `${p}-12-31`) + inst('i1', lei, `${year}-12-31`) + inst('i0', lei, `${p}-12-31`) +
    `<xbrli:unit id="EUR"><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unit><xbrli:unit id="EPS"><xbrli:divide><xbrli:unitNumerator><xbrli:measure>iso4217:EUR</xbrli:measure></xbrli:unitNumerator><xbrli:unitDenominator><xbrli:measure>xbrli:shares</xbrli:measure></xbrli:unitDenominator></xbrli:divide></xbrli:unit>` +
    facts('d1', 'i1', rev) + facts('d0', 'i0', rev - 100) + extra + `</body></html>`;
}
const read = (o, lei = LEI) => factsOf(readPackage(zip(report(o)), { lei }), lei);

test('Leser: zwei Geschaeftsjahre, Waehrung, Vielfaches; fremde LEI liefert nichts', () => {
  const r = read();
  assert.equal(r.status, 'FACTS'); assert.equal(r.currency, 'EUR');
  assert.deepEqual(Object.keys(r.years).sort(), ['2024-12-31', '2025-12-31']);
  assert.equal(r.years['2025-12-31'].facts.Revenue, 1e9); assert.equal(r.years['2025-12-31'].facts.DilutedEarningsLossPerShare, 1.5);
  assert.notEqual(read({}, OTHER).status, 'FACTS');
});

test('Leser: emittenteneigene Zeile ist nur Beleg, widerspruechliche Nennungen fallen heraus', () => {
  const r = read({ extra: f('abc:NetRevenueAfterExcise', 'd1', 880) + f('Assets', 'i1', 2500) }), y = r.years['2025-12-31'];
  assert.equal(Object.entries(y.other).find(([k]) => /NetRevenueAfterExcise/.test(k))[1], 880e6);
  assert.ok(!('Assets' in y.facts)); assert.deepEqual(y.conflicts, ['Assets']);
});

test('Nennungen: Rundung ist kein Widerspruch, die genaueste gilt', () => {
  assert.deepEqual(settle([{ value: 1000e6, decimals: -6 }, { value: 1000.4e6, decimals: -5 }]), { v: 1000.4e6 });
  assert.deepEqual(settle([{ value: 1000e6, decimals: -6 }, { value: 1100e6, decimals: -6 }]), { conflict: true });
});

test('Register: Zustaendigkeit nach Land und Boerse, Namensgleichheit ohne Rechtsform', () => {
  assert.deepEqual(registersFor('FR', 'XPAR').at(0), 'FR_INFO_FINANCIERE');
  assert.deepEqual(registersFor('DE', 'XETR'), ['FILINGS_XBRL_ORG']);
  assert.ok(sameName('Nokia Oyj', 'NOKIA CORPORATION')); assert.ok(!sameName('Nokia Oyj', 'Nokian Renkaat Oyj'));
});

test('Abruf: allgemeiner Name, Wiederholung bei 503, Abschaltung nach Ausfall und Neubeginn', async () => {
  const seen = []; let n = 0;
  const ok = createClient({ spacingMs: 0, retryMs: 0, fetchImpl: async (u, o) => { seen.push(o.headers['user-agent']); return new Response(n++ ? '{"a":1}' : '', { status: n > 1 ? 200 : 503 }); } });
  assert.deepEqual(await ok.json('https://a.example/x'), { a: 1 }); assert.equal(seen[0], USER_AGENT); assert.ok(!/vision/i.test(USER_AGENT));
  let calls = 0; const bad = createClient({ spacingMs: 0, retryMs: 0, trip: 2, retries: 0, fetchImpl: async () => { calls++; throw Error('reset'); } });
  for (let i = 0; i < 4; i++) await assert.rejects(bad.text('https://b.example/'), /NETWORK|SOURCE_DOWN/);
  assert.equal(calls, 2); bad.reset(); await assert.rejects(bad.text('https://b.example/'), /NETWORK/); assert.equal(calls, 3);
});

test('CNMV: Suche mit und ohne Bindestrich, Schluessel ohne Sitzungstoken', async () => {
  const urls = [], html = `<table><tr><td data-th="No">1</td><td data-th="End">31/12/2025</td><td data-th="Filed">27/02/2026</td><td data-th="F"><a id="x_hlFicheroZIP" href="https://www.cnmv.es/webservices/verdocumento/ver?t=abc&amp;x=1">ZIP</a></td></tr></table>`;
  const c = { text: async (u) => { urls.push(u); return /nif=A-/.test(u) ? '' : html; } };
  const r = await REGISTERS.ES_CNMV({ lei: LEI, registeredAs: 'A-48010615', names: [] }, c, '2025-01-01');
  assert.equal(urls.length, 2); assert.deepEqual([r[0].end, r[0].filed], ['2025-12-31', '2026-02-27']);
  assert.equal(r[0].key, 'A48010615|2025-12-31|2026-02-27'); assert.ok(!r[0].url.includes('&amp;'));
});

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'off-')); mkdirSync(join(root, 'discover/data/europe'), { recursive: true });
  writeFileSync(join(root, 'discover/data/europe/catalog.json'), JSON.stringify({ securities: [{ securityId: 'ref_AAA_DE_XETR', ticker: 'AAA.DE', name: 'AAA SE', isin: 'DE0000000001', companyId: 'LEI:' + LEI, listings: [{ mic: 'XETR' }] },
    { securityId: 'ref_BBB_DE_XETR', ticker: 'BBB.DE', name: 'BBB AG', isin: 'DE0000000002', companyId: 'LEI:' + OTHER, listings: [{ mic: 'XETR' }] }] }));
  return root;
}
const client = (bytes) => ({ stats: {}, reset() {}, down: () => false, bytes: async (u) => { const b = bytes[u]; if (!b) throw Error('HTTP_404'); return b; } });
const reg = (list) => ({ FILINGS_XBRL_ORG: async (t) => { if (list instanceof Error) throw list; return list.filter((x) => x.lei === t.lei); } });
const opt = (root, x) => ({ root, parallel: 1, passes: 1, now: '2026-12-25T00:00:00Z', ...x });
const A = { lei: LEI, key: 'a25', url: 'https://r.example/a25.zip', end: '2025-12-31', filed: '2026-03-01' };

test('Sammler: liest, laesst Bekanntes stehen, faellt nie auf aelteren Bericht zurueck, Ausfall loescht nichts', async () => {
  const root = fixture(), bytes = { [A.url]: zip(report()) };
  const one = await buildOfficialFacts(opt(root, { client: client(bytes), registers: reg([A]) }));
  assert.equal(one.counts.withFacts, 1); assert.equal(one.securities[1].package, null);
  const stored = JSON.parse(serialize(one)); assert.ok(!('run' in stored)); assert.equal(stored.version, VERSION);
  /* Bekannt: kein Abruf des Pakets. */
  const two = await buildOfficialFacts(opt(root, { previous: stored, client: client({}), registers: reg([A]) }));
  assert.equal(serialize(two).includes('"KNOWN"'), true); assert.deepEqual(two.securities[0].package, stored.securities[0].package);
  /* Ausfall der Quelle: Stand bleibt. */
  const three = await buildOfficialFacts(opt(root, { previous: stored, client: client({}), registers: reg(Error('SOURCE_DOWN')) }));
  assert.deepEqual(three.securities[0].package, stored.securities[0].package); assert.match(markdown(three), /SOURCE_DOWN 2/);
  /* Nur ein aelterer Bericht auffindbar. */
  const old = { ...A, key: 'a24', url: 'https://r.example/a24.zip', end: '2024-12-31' };
  const four = await buildOfficialFacts(opt(root, { previous: stored, client: client({ [old.url]: zip(report({ year: 2024 })) }), registers: reg([old]) }));
  assert.equal(four.securities[0].package.key, 'a25');
});

test('Paket eines anderen Emittenten wird abgelehnt und gemerkt', async () => {
  const root = fixture(), d = await buildOfficialFacts(opt(root, { client: client({ [A.url]: zip(report({ lei: OTHER })) }), registers: reg([A]) }));
  assert.equal(d.securities[0].package, null); assert.ok(d.securities[0].rejected.a25);
});

test('Gespeicherter Stand traegt die Quant-Eingaben ohne Netz; Ausfall behaelt bekannte Pakete', async () => {
  const root = fixture(), d = await buildOfficialFacts(opt(root, { client: client({ [A.url]: zip(report()) }), registers: reg([A]) }));
  const y = yearsOf(parsedFromStored(d.securities[0].package, LEI), LEI);
  assert.equal(y.currency, 'EUR'); assert.equal(y.years['2025-12-31'].metrics.revenue.v, 1e9);
  const quant = { rows: [{ securityId: 'ref_AAA_DE_XETR', state: 'MISSING' }] }, sources = { sources: [] };
  const prev = { securities: [{ securityId: 'ref_AAA_DE_XETR', packages: [{ kind: 'FILINGS_XBRL_ORG', url: 'https://filings.xbrl.org/x.zip', page: null, sha256: 'ab', fiscalYearEnd: '2025-12-31', filed: '2026-03-01', result: y }] }] };
  const down = await buildEsefQuantInputs({ root, sources, quant, previous: prev, officialFacts: { securities: [] }, fetchImpl: async () => { throw Error('NETWORK'); } });
  assert.equal(down.securities.length, 1); assert.equal(down.counts.errors, 1);
  const off = await buildEsefQuantInputs({ root, sources, quant, previous: prev, officialFacts: d, offline: true });
  assert.equal(off.counts.fromOfficialFacts, 1); assert.equal(off.securities[0].packages[0].sha256, d.securities[0].package.sha256);
});

test('Zip64-Paket (Hugo Boss 2025) wird gelesen', async () => {
  const { zipEntries } = await import('../de-esef-facts.mjs');
  const nm = Buffer.from('a.xhtml'), data = Buffer.from('<html/>'), F = 0xffffffff;
  const u64 = (...v) => { const b = Buffer.alloc(8 * v.length); v.forEach((x, i) => b.writeBigUInt64LE(BigInt(x), 8 * i)); return b; };
  const local = Buffer.alloc(30); local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(nm.length, 26);
  const extra = Buffer.concat([Buffer.from([1, 0, 24, 0]), u64(data.length, data.length, 0)]);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt32LE(F, 20); c.writeUInt32LE(F, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt16LE(extra.length, 30); c.writeUInt32LE(F, 42);
  const at = 30 + nm.length + data.length, dir = Buffer.concat([c, nm, extra]);
  const e64 = Buffer.alloc(56); e64.writeUInt32LE(0x06064b50, 0); e64.writeBigUInt64LE(1n, 32); e64.writeBigUInt64LE(BigInt(at), 48);
  const loc = Buffer.alloc(20); loc.writeUInt32LE(0x07064b50, 0); loc.writeBigUInt64LE(BigInt(at + dir.length), 8);
  const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(0xffff, 10); end.writeUInt32LE(F, 16);
  const [e] = zipEntries(Buffer.concat([local, nm, data, dir, e64, loc, end]));
  assert.equal(e.name, 'a.xhtml'); assert.equal(e.read().toString(), '<html/>');
});

test('Quellenliste der Firmenpakete: je Eintrag LEI, Stichtag, SHA-256 und eigene Fundseite, keine ausgeschlossenen Register', async () => {
  const { readFileSync } = await import('node:fs');
  const d = JSON.parse(readFileSync(new URL('../europe-official-sources.json', import.meta.url)));
  assert.ok(d.sources.length >= 29);
  for (const s of d.sources) {
    assert.match(s.lei, /^[A-Z0-9]{20}$/); assert.match(s.sha256, /^[0-9a-f]{64}$/); assert.match(s.fiscalYearEnd, /^\d{4}-\d\d-\d\d$/);
    for (const u of [s.zipUrl, s.pageUrl]) { assert.match(u, /^https:/); assert.doesNotMatch(u, /unternehmensregister|bundesanzeiger/i); }
  }
  assert.equal(new Set(d.sources.map((s) => s.lei + s.fiscalYearEnd)).size, d.sources.length);
});
