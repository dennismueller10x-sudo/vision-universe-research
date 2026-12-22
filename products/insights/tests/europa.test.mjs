// Insights mit deutschen und europäischen Aktien (Owner 20.12.2026: „genau wie die US-Aktien“): ein Artikel mit ALV.DE friert Kurs
// in Euro, Geschäftszahlen aus Fiscal.ai und den Vergleich mit den DAX-Werten ein; die Datenbox zeigt Euro, nennt Quelle und Rechenweg
// und schreibt bei fehlenden Daten (Nestlé ohne Geschäftszahlen) ehrlich, was fehlt. Der Artikel liegt nur in einem Temp-Ordner.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { datenBox } from '../build.mjs';

const root = path.resolve(import.meta.dirname, '../../..');

test('IN-EU · Snapshot und Datenbox für SAP, Allianz (Euro, DAX-Werte) und Nestlé (CHF, keine Geschäftszahlen)', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'insights-eu-')), file = path.join(dir, 'artikel.json');
  /* Datenabhängig (22.12.2026, Fiscal.ai-Lauf 51009159145 lieferte Nestlé Geschäftszahlen): ob ein Titel Geschäftszahlen hat, steht in
     discover/data/europe/fundamentals/<securityId>.json. Den Fall „ohne Geschäftszahlen“ prüft ein Titel ohne diese Datei aus dem Katalog. */
  const fundamentals = (id) => fs.existsSync(path.join(root, 'discover/data/europe/fundamentals', id + '.json'));
  const catalog = JSON.parse(fs.readFileSync(path.join(root, 'discover/data/europe/catalog.json'), 'utf8'));
  const ohneSec = catalog.securities.filter((s) => s.listings[0].mic === 'XETR' && !fundamentals(s.securityId)).sort((x, y) => (x.securityId < y.securityId ? -1 : 1))[0];
  const ohne = ohneSec?.listings[0].providerSymbol, nesZahlen = fundamentals('ref_NESN_SW_XSWX');
  fs.writeFileSync(file, JSON.stringify({ slug: 'test-europa', ticker: ['SAP.DE', 'ALV.DE', 'NESN.SW', ...(ohne ? [ohne] : [])] }));
  const r = spawnSync(process.execPath, [path.join(root, 'products/insights/snapshot.mjs'), file], { encoding: 'utf8', cwd: root, env: { ...process.env, VU_FX_OHNE_ABRUF: '1' } });
  assert.equal(r.status, 0, r.stderr);
  const a = JSON.parse(fs.readFileSync(file, 'utf8')), sap = a.daten.aktien['SAP.DE'], alv = a.daten.aktien['ALV.DE'], nes = a.daten.aktien['NESN.SW'];
  fs.rmSync(dir, { recursive: true, force: true });
  /* DAX über den ETF-Proxy, sobald der Erzeuger dax.json geschrieben hat (scripts/marketstack/europe-benchmark.mjs); sonst der beschriftete Ersatz. */
  const dax = alv.vergleich.art === 'DAX_ETF_PROXY';
  for (const d of [sap, alv]) {
    assert.equal(d.region, 'EUROPE'); assert.equal(d.waehrung, 'EUR'); assert.equal(d.zahlenQuelle, 'Fiscal.ai');
    assert.equal(d.vergleich.index, 'DAX');
    if (dax) { assert.equal(d.vergleich.art, 'DAX_ETF_PROXY'); assert.match(d.vergleich.methode, /EXS1/); }
    else { assert.ok(d.vergleich.werte >= 30); assert.match(d.vergleich.methode, /nicht der Indexstand/); }
    assert.ok(d.kurs > 0 && d.umsatzTTM > 0 && d.serie.length > 100);
    assert.equal(d.fonds, null, 'keine 13F-Daten für Europa');
  }
  assert.equal(alv.securityId, 'ref_ALV_DE_XETR');
  assert.equal(nes.vergleich.index, dax ? 'DAX' : 'SMI');
  if (!nesZahlen) assert.equal(nes.umsatzTTM, null); else assert.equal(nes.zahlenQuelle, 'Fiscal.ai');
  assert.equal(nes.name, 'Nestlé');
  const o = ohne ? a.daten.aktien[ohne] : null;
  if (o) { assert.equal(o.region, 'EUROPE'); assert.equal(o.securityId, ohneSec.securityId); assert.equal(o.umsatzTTM, null); assert.equal(o.zahlenQuelle, null); }

  const html = datenBox('ALV.DE', a);
  assert.match(html, /463,10&nbsp;€/);
  assert.match(html, dax ? /Gegenüber dem DAX, 12&nbsp;Monate/ : /DAX-Werte im Schnitt, 12&nbsp;Monate/);
  assert.match(html, /Mrd\.&nbsp;€/);
  assert.match(html, /Geschäftszahlen von Fiscal\.ai/);
  assert.doesNotMatch(html, /SEC|\$|13F/);
  const n = datenBox('NESN.SW', a);
  /* Euro, wenn der EZB-Kurs des Schlusstags vorliegt (Datenzweig wie die Aktienseite), sonst ehrlich in CHF. */
  if (nes.waehrung === 'EUR') { assert.equal(nes.originalWaehrung, 'CHF'); assert.match(n, /&nbsp;€/); assert.match(n, /umgerechnet aus CHF \(EZB-Referenzkurs je Tag\)/); }
  else { assert.match(n, /85,09&nbsp;CHF/); assert.match(n, /Umrechnung in Euro derzeit nicht möglich/); }
  if (nesZahlen) assert.doesNotMatch(n, /liegen keine Geschäftszahlen vor/); else assert.match(n, /Für Umsatz, Marge und Bewertung liegen keine Geschäftszahlen vor/);
  if (o) assert.match(datenBox(ohne, a), /Für Umsatz, Marge und Bewertung liegen keine Geschäftszahlen vor/);
});

test('IN-EU · Themenkandidaten: Europa nur mit --europa, US-Gruppen unverändert', () => {
  const us = spawnSync(process.execPath, [path.join(root, 'products/insights/themen.mjs'), '--json'], { encoding: 'utf8', cwd: root });
  const eu = spawnSync(process.execPath, [path.join(root, 'products/insights/themen.mjs'), '--json', '--europa'], { encoding: 'utf8', cwd: root });
  assert.equal(us.status, 0, us.stderr); assert.equal(eu.status, 0, eu.stderr);
  const a = JSON.parse(us.stdout), b = JSON.parse(eu.stdout);
  assert.deepEqual(Object.keys(a), ['gross', 'neben']);
  assert.deepEqual(b.gross, a.gross); assert.deepEqual(b.neben, a.neben);
  assert.ok(b.europa.length > 0 && b.europa.every((x) => /\.[A-Z]{1,3}$/.test(x.t) && Number.isFinite(x.tag) && x.index));
});

test('IN-EU · Rotation: etwa jeder dritte Artikel ist ein Europa-Lauf (die letzten zwei ohne Europa-Aktie)', async () => {
  const { rotation } = await import('../rotation.mjs');
  const eu = (t) => /\.[A-Z]{1,3}$/.test(t) && t !== 'BRK.B';
  const a = (datum, zeit, ...ticker) => ({ datum, zeit, ticker, slug: datum + zeit });
  assert.equal(rotation([a('2026-12-20', '06:00', 'NVDA'), a('2026-12-20', '12:00', 'BRK.B')], eu).europaLauf, true);
  assert.equal(rotation([a('2026-12-20', '06:00', 'SAP.DE'), a('2026-12-20', '12:00', 'NVDA')], eu).europaLauf, false);
  assert.equal(rotation([a('2026-12-21', '06:00', 'NVDA'), a('2026-12-20', '12:00', 'ALV.DE', 'MSFT'), a('2026-12-20', '06:00', 'AAPL')], eu).europaLauf, false, 'sortiert nach Datum und Uhrzeit');
  assert.equal(rotation([a('2026-12-21', '06:00', 'NVDA')], eu).europaLauf, false);
  /* Über viele Läufe: genau jeder dritte. */
  const liste = [];
  for (let i = 0; i < 30; i++) { const r = rotation(liste, eu); liste.push(a('2026-12-' + String(1 + Math.floor(i / 3)).padStart(2, '0'), ['06:00', '12:00', '15:00'][i % 3], r.europaLauf ? 'SAP.DE' : 'NVDA')); }
  assert.equal(liste.filter((x) => x.ticker[0] === 'SAP.DE').length, 10);
  const cli = spawnSync(process.execPath, [path.join(root, 'products/insights/themen.mjs'), '--rotation', '--json'], { encoding: 'utf8', cwd: root });
  assert.equal(cli.status, 0, cli.stderr); assert.equal(typeof JSON.parse(cli.stdout).europaLauf, 'boolean');
});
