'use strict';
// Tests des blinden KI-Backtests (synthetische Daten = Softwarevalidierung, keine Studienaussage).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '../../..');
const B = require('./blind.cjs');
const R = require('./run-blind.cjs');
const PIN = require('./protocol-pin.cjs');

function panel(T = 520, n = 160) {
  let s = 7; const r = () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
  const cal = []; const d0 = Date.parse('2014-01-03T00:00:00Z');
  for (let t = 0; t < T; t++) cal.push(new Date(d0 + t * 7 * 86400000).toISOString().slice(0, 10));
  const securities = [];
  for (let i = 0; i < n; i++) { const adj = []; let p = 20 + 30 * r(); for (let t = 0; t < T; t++) { p *= 1 + (r() - 0.5) * 0.06; adj.push(p); }
    securities.push({ id: 'ref_T' + i, sector: ['A1', 'B2', 'C3', 'D4'][i % 4], adj, raw: adj.slice(), dv: new Array(T).fill(50e6), bundle: null, terminal: null }); }
  return { calendar: cal, securities, benchmark: { levels: cal.map(() => 100) } };
}
const salt = 'x'.repeat(64);

test('Protokoll, Ergänzung 1 und Prompts gepinnt', () => {
  const am = JSON.parse(fs.readFileSync(path.join(ROOT, PIN.BLIND_AMENDMENT_1_FILE)));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, PIN.BLIND_AMENDMENT_1_FILE))).digest('hex'), PIN.BLIND_AMENDMENT_1_SHA256);
  assert.equal(am.amends.sha256, PIN.BLIND_PROTOCOL_SHA256);
  for (const pr of [am.prompt, am.depotB.prompt]) assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, pr.file))).digest('hex'), pr.sha256);
  const b = fs.readFileSync(path.join(ROOT, PIN.BLIND_PROTOCOL_FILE));
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'), PIN.BLIND_PROTOCOL_SHA256);
  const doc = JSON.parse(b);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, doc.prompt.file))).digest('hex'), doc.prompt.sha256);
});

test('Pakete: monatlich, 50 Kandidaten, keine Ticker, kein Datum, keine Branche im Klartext, deterministisch je Salz', () => {
  const p = panel(), w = ['2016-01-01', '2023-12-31'];
  const a = B.buildPackets(p, { window: w, salt }), b = B.buildPackets(p, { window: w, salt }), c = B.buildPackets(p, { window: w, salt: 'y'.repeat(64) });
  assert.equal(a.packets.length, B.decisionWeeks(p, w).length);
  assert.equal(a.packetsSha256, b.packetsSha256);
  assert.notEqual(a.packetsSha256, c.packetsSha256);
  const text = JSON.stringify(a.packets);
  assert.ok(!/ref_T|\d{4}-\d{2}-\d{2}|A1|B2|C3|D4/.test(text));
  for (const x of a.packets) { assert.equal(x.candidates.length, 50); assert.equal(x.candidates[0].relativePath[0], 100); assert.equal(x.candidates[0].relativePath.length, 14); }
  // Reihenfolge nicht chronologisch: nach Paket-ID sortiert.
  const ids = a.packets.map(x => x.packetId); assert.deepEqual(ids, ids.slice().sort());
  assert.throws(() => B.buildPackets(p, { window: w, salt: 'kurz' }), /SALT_REQUIRED/);
});

test('Auswahlen -> Ziele: gleichgewichtet, Ausführung t+1, ungültige Labels gemeldet', () => {
  const p = panel(), r = B.buildPackets(p, { window: ['2016-01-01', '2016-06-30'], salt });
  const k = r.keys[0], labels = Object.keys(k.labels).slice(0, 10);
  const tg = B.targetsFromPicks(p, r.keys, { [k.packetId]: labels.concat(['K99']) });
  const tw = B.targetsFromPicks(p, r.keys, { [k.packetId]: { [labels[0]]: 0.6, [labels[1]]: 0.4 } });
  assert.deepEqual(Object.values(tw.targets[0].weights).sort(), [0.4, 0.6]);
  assert.equal(tg.targets[0].executionDate, p.calendar[k.t + 1]);
  assert.equal(Object.keys(tg.targets[0].weights).length, 10);
  assert.ok(tg.problems.some(x => x.problem === 'INVALID_LABELS'));
  assert.ok(tg.problems.some(x => x.problem === 'NO_PICKS'));
});

test('Erkennungstest: Schwellen nach Protokoll', () => {
  const keys = { keys: [{ state: 'BUILT', packetId: 'P1', date: '2018-03-02', labels: { K01: 'ref_AAPL', K02: 'ref_XYZ' } }, { state: 'BUILT', packetId: 'P2', date: '2021-03-05', labels: { K01: 'dl_ABC' } }] };
  const blind = R.scoreRecognition({ P1: { year: 2023, firms: {} }, P2: { year: 2016, firms: {} } }, keys);
  assert.equal(blind.failed, false);
  const leak = R.scoreRecognition({ P1: { year: 2018, firms: { K01: 'Apple (AAPL)' } }, P2: { year: 2021 } }, keys);
  assert.equal(leak.failed, true);
  assert.equal(leak.firmHits, 1);
});

test('KI-Vorwärtsledger: Hash-Kette, Manipulation fällt auf; Antwortprüfung', () => {
  const K = require('./ki-forward.cjs'), os = require('node:os');
  const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edge2-')), 'ledger.jsonl');
  K.append({ type: 'MARK', asOf: '2026-11-10', closes: {} }, f);
  K.append({ type: 'MARK', asOf: '2026-11-17', closes: {} }, f);
  assert.equal(K.ledger(f).length, 2);
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('2026-11-10', '2026-11-11'));
  assert.throws(() => K.append({ type: 'MARK', asOf: 'x', closes: {} }, f), /LEDGER_CHAIN_BROKEN/);
  // Etikett: jede Zeile trägt das Depot, dem ihr Ledger gehört (bis seq 6 stand in ledger-B.jsonl fälschlich EDGE2-KI-A-PAPER).
  const fb = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edge2-')), 'ledger-B.jsonl');
  K.append({ type: 'MARK', asOf: '2026-12-29', closes: {} }, fb, K.DEPOTS.B.id);
  assert.equal(K.ledger(fb)[0].depot, 'EDGE2-KI-B-PAPER');
  K.append({ type: 'MARK', asOf: '2027-01-05', closes: {} }, fb, K.DEPOTS.B.id);
  assert.equal(K.ledger(fb)[1].depot, 'EDGE2-KI-B-PAPER');
  assert.equal(K.ledger(f)[0].depot, 'EDGE2-KI-A-PAPER');
  // Die Kette bleibt über einen Etikettwechsel hinweg gültig: alte Zeilen mit dem A-Etikett, neue mit B.
  const fm = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'edge2-')), 'ledger-B.jsonl');
  K.append({ type: 'MARK', asOf: '2026-12-22', closes: {} }, fm, K.DEPOTS.A.id);
  K.append({ type: 'MARK', asOf: '2026-12-29', closes: {} }, fm, K.DEPOTS.B.id);
  assert.deepEqual(K.ledger(fm).map(r => r.depot), ['EDGE2-KI-A-PAPER', 'EDGE2-KI-B-PAPER']);
  const pk = { packetId: 'P1', candidates: Array.from({ length: 50 }, (_, i) => ({ label: 'K' + String(i + 1).padStart(2, '0'), group: 'ABCDEFGHIJ'[i % 10] })) };
  const pick = (ls, w) => ({ packetId: 'P1', picks: ls.map((label, i) => ({ label, weight: Array.isArray(w) ? w[i] : w })) });
  const ok = B.checkAnswer(pick(['K01', 'K02', 'K03', 'K04', 'K05'], 0.2), pk);
  assert.equal(ok.problem, null); assert.ok(Math.abs(ok.weights.K01 - 0.2) < 1e-12);
  assert.equal(B.checkAnswer(pick(['K01', 'K02', 'K03'], 1 / 3), pk).problem, 'NOT_4_TO_20_VALID_LABELS');
  assert.equal(B.checkAnswer(pick(['K01', 'K02', 'K03', 'K04'], [0.4, 0.2, 0.2, 0.2]), pk).problem, 'WEIGHT_OUT_OF_RANGE');
  assert.equal(B.checkAnswer(pick(['K01', 'K11', 'K02', 'K03', 'K04'], [0.2, 0.2, 0.2, 0.2, 0.2]), pk).problem, 'GROUP_WEIGHT_ABOVE_30');
  assert.equal(B.checkAnswer(pick(['K01', 'K02', 'K03', 'K04', 'K05'], 0.1), pk).problem, 'WEIGHTS_DO_NOT_SUM_TO_1');
  assert.equal(B.checkAnswer({ ...pick(['K01', 'K02', 'K03', 'K04', 'K05'], 0.2), packetId: 'P2' }, pk).problem, 'PACKET_ID_MISMATCH');
});

test('KI-Export: ausstehende Entscheidung, Einstieg am Folgetag, Wertentwicklung je Position und Depot', () => {
  const X = require('./ki-export.cjs');
  const days = ['2026-11-05', '2026-11-06', '2026-11-09', '2026-11-10'];
  const cache = new Map([['ref_SPY', days.map((d, i) => [d, 500 + i])], ['ref_AAA', days.map((d, i) => [d, 10 + i])], ['ref_BBB', days.map(d => [d, 20])]]);
  const rows = [{ type: 'DECISION', valid: true, decisionDate: '2026-11-05', count: 2, countReason: 'x', prompt: { version: 'v2' }, picks: [{ securityId: 'ref_AAA', ticker: 'AAA', weight: 0.5, reason: 'r' }, { securityId: 'ref_BBB', ticker: 'BBB', weight: 0.5, reason: 'r' }] }];
  const pend = X.buildDepot({ key: 'A', id: 'A', name: 'A', method: '' }, rows, '2026-11-05', new Map([...cache].map(([k, v]) => [k, v.slice(0, 1)])));
  assert.equal(pend.positions.length, 0); assert.equal(pend.pending.positions.length, 2);
  const d = X.buildDepot({ key: 'A', id: 'A', name: 'A', method: '' }, rows, '2026-11-10', cache);
  assert.equal(d.pending, null);
  assert.equal(d.positions.find(p => p.ticker === 'AAA').entryPrice, 11);
  assert.equal(d.positions.find(p => p.ticker === 'AAA').since, '2026-11-06');
  assert.equal(d.performance.start, '2026-11-06');
  assert.ok(d.performance.index[0][1] < 100 && d.performance.index[0][1] > 99.8, 'Kosten am Einstieg');
  assert.ok(Math.abs(d.positions.find(p => p.ticker === 'AAA').changeSinceEntry - (13 / 11 - 1)) < 1e-4);
});

test('KI-Export Wortwahl: Handlungsbegriffe neutralisiert, sachliche Begründung unverändert', () => {
  const X = require('./ki-export.cjs');
  const a = X.neutral('Spitzenqualität, zuletzt gefallen und damit günstigerer Einstieg.');
  assert.equal(a.changed, true); assert.ok(!/Einstieg/.test(a.text));
  const b = X.neutral('Starkes Momentum, hohe Margen.');
  assert.equal(b.changed, false); assert.equal(b.text, 'Starkes Momentum, hohe Margen.');
  assert.ok(!/Empfehlung/.test(X.neutral('klare Kaufempfehlung').text));
});

test('Blind v2: quartalsweise, nur die größten Titel nach Marktwert, Protokoll gepinnt', () => {
  const b = fs.readFileSync(path.join(ROOT, PIN.BLIND_V2_PROTOCOL_FILE));
  assert.equal(crypto.createHash('sha256').update(b).digest('hex'), PIN.BLIND_V2_PROTOCOL_SHA256);
  const doc = JSON.parse(b);
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, doc.prompt.file))).digest('hex'), doc.prompt.sha256);
  const p = panel(), w = ['2016-01-01', '2023-12-31'];
  const q = B.decisionWeeks(p, w, 'QUARTERLY');
  assert.ok(q.every(t => ['01', '04', '07', '10'].includes(p.calendar[t].slice(5, 7))));
  for (const s of p.securities) s.bundle = null;
  // Ohne Marktwert gibt es kein Großwerte-Universum (fail closed: Paket TOO_FEW).
  const r = B.buildPackets(p, { window: w, salt, cadence: 'QUARTERLY', topByMarketCap: 500 });
  assert.equal(r.packets.length, 0); assert.ok(r.keys.every(k => k.state === 'TOO_FEW'));
});

// ---- Ergänzung 3 (Owner 22.12.2026): Europa-Titel in den KI-Depots A und B, ohne Sonderbehandlung, ohne Rückwirkung.
const AM3 = 'docs/research/edge2/ki/KI_ERGAENZUNG_3.json';
const shaFile = f => crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, f))).digest('hex');

test('Ergänzung 3: hängt an Ergänzung 2, Prompts wörtlich gleich (kein neuer Prompt-Hash), gilt erst ab der nächsten Entscheidung', () => {
  const K = require('./ki-forward.cjs');
  const am3 = JSON.parse(fs.readFileSync(path.join(ROOT, AM3), 'utf8')), am2 = JSON.parse(fs.readFileSync(path.join(ROOT, am3.amends.file), 'utf8'));
  assert.equal(K.AMENDMENT, AM3);
  assert.equal(am3.amends.file, 'docs/research/edge2/ki/KI_ERGAENZUNG_2.json');
  assert.equal(shaFile(am3.amends.file), am3.amends.sha256, 'Ergänzung 2 unverändert');
  assert.deepEqual(am3.prompts, am2.prompts, 'Prompts und Kandidatenzahl wie in Ergänzung 2');
  for (const d of ['A', 'B']) { assert.equal(shaFile(am3.prompts[d].file), am3.prompts[d].sha256); assert.equal(K.promptInfo(d).sha256, am3.prompts[d].sha256); }
  // Ab der nächsten Entscheidung: alle bisher aufgezeichneten Entscheidungen liegen vor dem Stichtag.
  const from = K.europeFrom();
  assert.equal(from, '2026-12-21');
  for (const d of ['A', 'B']) for (const r of K.ledger(K.DEPOTS[d].ledger)) if (r.type === 'DECISION') assert.equal(K.europeActive(r.decisionDate), false, d + ' ' + r.decisionDate);
  assert.equal(K.europeActive('2026-12-21'), true);
});

test('Keine Rückwirkung: bisherige Ledger-Einträge, Prompts und Bewertung bleiben unverändert', () => {
  const K = require('./ki-forward.cjs');
  // Die ersten vier Einträge je Depot (Entscheidung 05.11. und Kursmarken) sind gepinnt; das Ledger wird nur angehängt.
  const PIN4 = { A: '6a8b9e330b12b14d9e7a026c2556f00b5df9da30782cb0539c71ca59ef8b1251', B: '0ee9a604a50050888d3acc26bf8470b21eb83940bb9ba9c907aacd77b1458695' };
  for (const d of ['A', 'B']) {
    const rows = K.ledger(K.DEPOTS[d].ledger);
    let prev = 'GENESIS';
    for (const r of rows) { const { hash, ...body } = r; assert.equal(body.prevHash, prev); assert.equal(crypto.createHash('sha256').update(JSON.stringify(body)).digest('hex'), hash); prev = hash; }
    assert.equal(rows[3].hash, PIN4[d], d + ': frühere Einträge geändert');
    for (const r of rows.filter(x => x.type === 'DECISION' && x.decisionDate < K.europeFrom())) {
      assert.ok(r.picks.every(p => !/^ref_[A-Z0-9_]+_[A-Z0-9]+_[A-Z0-9]{4}$/.test(p.securityId) && !p.region), d + ': Europa-Titel in einer früheren Entscheidung');
      assert.notEqual(r.prompt.amendment, AM3);
    }
  }
  // Ein Paket für einen früheren Datenstand bleibt ein reines US-Paket (Europa-Eingaben werden gar nicht geladen).
  const p = panel(), before = p.securities.length;
  let called = false;
  const r = K.addEurope(p, { today: '2026-11-06', decisionDate: '2026-11-05', load: () => { called = true; throw Error('darf nicht laden'); } });
  assert.equal(r.state, 'NOT_YET_EFFECTIVE'); assert.equal(called, false); assert.equal(p.securities.length, before);
  // Export: ein US-Bestand rechnet mit den Europa-Änderungen genau wie vorher (keine Europa-Felder, gleiche Werte).
  const X = require('./ki-export.cjs');
  const days = ['2026-11-05', '2026-11-06', '2026-11-09'];
  const cache = new Map([['ref_SPY', days.map((d, i) => [d, 500 + i])], ['ref_AAA', days.map((d, i) => [d, 10 + i])], ['ref_BBB', days.map(d => [d, 20])]]);
  const rows = [{ type: 'DECISION', valid: true, decisionDate: '2026-11-05', count: 2, countReason: 'x', prompt: { version: 'v2' }, picks: [{ securityId: 'ref_AAA', ticker: 'AAA', weight: 0.5, reason: 'r' }, { securityId: 'ref_BBB', ticker: 'BBB', weight: 0.5, reason: 'r' }] }];
  const dep = X.buildDepot({ key: 'A', id: 'A', name: 'A', method: '' }, rows, '2026-11-09', cache);
  for (const q of dep.positions) { assert.equal(q.currency, 'USD'); assert.equal(q.region, undefined); assert.equal(q.originalCurrency, undefined); }
  assert.deepEqual(dep.performance.index.map(x => x[0]), ['2026-11-06', '2026-11-09']);
});

test('Europa-Titel: dieselben Schwellen wie US-Titel (universeAt unverändert), Depot B ohne Analysten wie ein US-Titel ohne Abdeckung', () => {
  const K = require('./ki-forward.cjs');
  const p = panel(), T = p.calendar.length, t = T - 2, sector = 'A1';
  const eu = (id, price, weeks) => { const adj = new Float64Array(T).fill(NaN); for (let k = T - weeks; k < T; k++) adj[k] = price; return { id, sector, region: 'EUROPE', mic: 'XAMS', adj, raw: Float64Array.from(adj), dv: null, bundle: null, terminal: null, dqFlags: [] }; };
  // Ohne Tagesumsatz entscheidet der Marktwert (wie beim US-Nur-Kurs-Panel); ohne Geschäftszahlen fällt der Titel heraus, wie ein US-Titel ohne Daten.
  const withCap = s => { s.bundle = { annual: {} }; return s; };
  const securities = [eu('ref_GOOD_AS_XAMS', 40, 200), eu('ref_SHORT_AS_XAMS', 40, 60), eu('ref_CHEAP_AS_XAMS', 3, 200)].map(withCap);
  const byId = new Map(securities.map(s => [s.id, { securityId: s.id, ticker: s.id.split('_')[1] + '.AS', name: s.id, region: 'EUROPE', mic: 'XAMS', currency: 'EUR' }]));
  const load = a => { assert.equal(a.calendar, p.calendar); return { state: 'LOADED', securities, byId, counts: { inPanel: 3 } }; };
  const r = K.addEurope(p, { today: '2026-12-22', decisionDate: '2026-12-21', load });
  assert.equal(r.state, 'LOADED'); assert.deepEqual(Object.keys(r.listings).sort(), securities.map(s => s.id).sort());
  // Kein Sondergewicht, keine Sonderschwelle: Europa-Titel laufen durch dieselbe Funktion; zu kurze Historie fällt heraus.
  const F = require(path.join(ROOT, 'quant/engines/portfolio-pit-factors.cjs'));
  const orig = F.fundamentalFactors;
  F.fundamentalFactors = (bundle, d, px) => (bundle && bundle.annual ? { marketCap: px > 0 ? px * 1e8 : null } : orig(bundle, d, px));
  try {
    const ids = new Set(B.universeAt(p, t).map(x => x.s.id));
    assert.ok(ids.has('ref_GOOD_AS_XAMS'), 'qualifiziert wie ein US-Titel');
    assert.ok(!ids.has('ref_SHORT_AS_XAMS'), '104 Wochen Historie gelten auch für Europa');
    assert.ok(!ids.has('ref_CHEAP_AS_XAMS'), 'Mindestkurs 5 USD gilt auch für Europa');
  } finally { F.fundamentalFactors = orig; }
  // Depot B: Börsenkürzel der Notierung, analysts null (bestehender Weg für US-Titel ohne Analystenabdeckung).
  const c = K.contextB('ref_GOOD_AS_XAMS', byId.get('ref_GOOD_AS_XAMS'));
  assert.deepEqual(c, { ticker: 'GOOD.AS', analysts: null, news: [] });
  assert.equal(K.contextB('ref_ZZZZNOTEXIST').analysts, null);
  // Ledger-Eintrag einer Europa-Position: Kürzel der Notierung, Börsenplatz und Notierungswährung; US unverändert.
  assert.equal(K.tickerOf('ref_GOOD_AS_XAMS', r.listings), 'GOOD.AS'); assert.equal(K.tickerOf('ref_AAPL', r.listings), 'AAPL');
  assert.deepEqual(K.europeFields(byId.get('ref_GOOD_AS_XAMS')), { region: 'EUROPE', name: 'ref_GOOD_AS_XAMS', mic: 'XAMS', originalCurrency: 'EUR' });
  assert.deepEqual(K.europeFields(undefined), {});
});

test('KI-Export: Europa-Position in USD mit originalCurrency, Kurse aus der Europa-Reihe', () => {
  const X = require('./ki-export.cjs');
  const days = ['2026-12-21', '2026-12-22', '2026-12-23'];
  const id = 'ref_ABN_AS_XAMS';
  const cache = new Map([['ref_SPY', days.map((d, i) => [d, 700 + i])], [id, days.map((d, i) => [d, 40 + i])], ['ref_AAA', days.map(d => [d, 10])]]);
  const rows = [{ type: 'DECISION', valid: true, decisionDate: '2026-12-21', count: 2, countReason: 'x', prompt: { version: 'v2' },
    picks: [{ securityId: id, ticker: 'ABN.AS', region: 'EUROPE', name: 'ABN AMRO Bank N.V.', mic: 'XAMS', originalCurrency: 'EUR', weight: 0.5, reason: 'r' }, { securityId: 'ref_AAA', ticker: 'AAA', weight: 0.5, reason: 'r' }] }];
  const d = X.buildDepot({ key: 'A', id: 'A', name: 'A', method: '' }, rows, '2026-12-23', cache);
  const e = d.positions.find(q => q.securityId === id), u = d.positions.find(q => q.securityId === 'ref_AAA');
  assert.equal(e.currency, 'USD'); assert.equal(e.originalCurrency, 'EUR'); assert.equal(e.region, 'EUROPE'); assert.equal(e.mic, 'XAMS'); assert.equal(e.ticker, 'ABN.AS');
  assert.equal(e.entryPrice, 41); assert.equal(e.lastPrice, 42);
  assert.equal(u.region, undefined);
});
