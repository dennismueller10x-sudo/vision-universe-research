/* DQ-PQ-1..5: Zustandspruefungen, die frueher als Tests auf Live-Artefakten liefen (docs/quality/TESTARTEN.md).
   Hier mit eigener Eingabe: jede Regel besteht bei gesunden und faellt bei kaputten Daten. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Q = require('../product-quality.js');
const REASONS = ['A_REASON'];
const entries = n => Array.from({ length: n }, (_, i) => ({ s: 'T' + i, c: 10, d: '2026-11-06', n: 'Name ' + i }));
const index = (over = {}) => ({ schemaVersion: 'universe-list-1.3.0', coverage: { universe: 6100, entries: 6100, withName: 6100, withPrice: 6100, withValuationReason: 1 },
  entries: Object.assign(entries(6100), { 0: { s: 'T0', c: 10, d: '2026-11-06', n: 'Name 0', v: 'A_REASON' } }), ...over });

test('PQ-1: gesundes Verzeichnis besteht; Zukunft, Ticker-Name, fehlende Deckung, unbekannter Grund fallen', () => {
  assert.equal(Q.universeList(index(), '2026-11-10', REASONS).status, 'PASS');
  assert.equal(Q.universeList(null, '2026-11-10', REASONS).checked, 0);
  const bad = (mut) => { const i = index(); mut(i); return Q.universeList(i, '2026-11-10', REASONS); };
  assert.match(bad(i => { i.entries[1].d = '2026-12-01'; }).samples.join(), /Zukunft/);
  assert.match(bad(i => { i.entries[1].n = 'T1'; }).samples.join(), /Name ist der Ticker/);
  assert.match(bad(i => { i.entries[1].c = -1; }).samples.join(), /keine Zahl/);
  assert.match(bad(i => { i.entries[1].v = 'X'; i.coverage.withValuationReason = 2; }).samples.join(), /unbekannter Bewertungsgrund/);
  assert.match(bad(i => { i.coverage.withPrice = 10; }).samples.join(), /nur 10 Kurse/);
  /* Deckung relativ (29.11.2026): eine begruendete Bereinigung (5.800 statt 6.100 Titel) loest keine Warnung aus,
     ein Verzeichnis neben dem Produktuniversum (Halbstand) oder duenne Deckung schon. */
  const klein = () => index({ coverage: { universe: 5800, entries: 5800, withName: 5800, withPrice: 5800, withValuationReason: 1 }, entries: Object.assign(entries(5800), { 0: { s: 'T0', c: 10, d: '2026-11-06', n: 'Name 0', v: 'A_REASON' } }) });
  assert.equal(Q.universeList(klein(), '2026-11-10', REASONS, 5800).status, 'PASS');
  assert.equal(Q.universeList(klein(), '2026-11-10', REASONS, 5830).status, 'PASS', 'bis 1 % Abweichung');
  assert.match(Q.universeList(klein(), '2026-11-10', REASONS, 5996).samples.join(), /Universum 5800, Produktuniversum der Eignung 5996/);
  assert.match(bad(i => { i.coverage.universe = 0; }).samples.join(), /Universum leer/);
  assert.match(bad(i => { i.coverage.withPrice = 5083; }).samples.join(), /nur 5083 Kurse/);
  assert.doesNotMatch(bad(i => { i.coverage.withPrice = 5084; }).samples.join(), /Kurse im Verzeichnis \(/, '5/6 von 6100 = 5083,3');
  assert.match(bad(i => { i.coverage.withName = 4066; }).samples.join(), /nur 4066 Namen/);
  assert.match(bad(i => { i.schemaVersion = 'x'; }).samples.join(), /unbekannte Fassung/);
  assert.match(bad(i => { i.entries[2] = { s: 'T2' }; }).samples.join(), /ohne Kurs und ohne Namen/);
  assert.match(bad(i => { i.entries[1].v = 'SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING'; i.entries[1].il = 1; i.coverage.withValuationReason = 2; }).samples.join(), /mehrerer Notierungen/);
});

test('PQ-2: Statusbericht ohne Zugang nennt fehlende Kurse; Zugangsdaten und fehlende Grenze fallen', () => {
  const ok = { dataMode: 'mock', configured: false, notice: 'Keine echten Kursdaten', publicDataState: { mode: 'UNAVAILABLE' }, boundary: 'x' };
  assert.equal(Q.marketStatus(ok, ['mock', 'real']).status, 'PASS');
  assert.equal(Q.marketStatus({ ...ok, dataMode: 'real' }, ['mock', 'real']).status, 'FAIL');
  assert.equal(Q.marketStatus({ ...ok, notice: 'Mock-Modus aktiv, Keine Kursdaten' }, ['mock']).status, 'FAIL');
  assert.equal(Q.marketStatus({ ...ok, extra: 'apikey=1' }, ['mock']).status, 'FAIL');
  assert.equal(Q.marketStatus({ ...ok, boundary: '' }, ['mock']).status, 'FAIL');
  assert.equal(Q.marketStatus({ ...ok, dataMode: 'zzz' }, ['mock']).status, 'FAIL');
  assert.equal(Q.marketStatus(null, ['mock']).checked, 0);
});

test('PQ-3: SPY in einer Liste faellt, fehlende Listen werden uebersprungen', () => {
  assert.equal(Q.benchmarkNotInUniverse({ a: [{ ticker: 'AAPL' }], b: [{ s: 'MSFT' }], c: null }).checked, 2);
  assert.equal(Q.benchmarkNotInUniverse({ a: [{ ticker: 'AAPL' }] }).status, 'PASS');
  assert.match(Q.benchmarkNotInUniverse({ Produktuniversum: [{ ticker: 'A' }], Marktfaehigkeit: [] }).samples.join(), /nicht dieselbe Menge/);
  for (const spy of [{ ticker: 'SPY' }, { securityId: 'ref_SPY' }, { s: 'SPY' }, { m: 'ref_SPY' }])
    assert.deepEqual(Q.benchmarkNotInUniverse({ liste: [spy] }).samples, ['SPY in liste']);
});

test('PQ-4: Drift-Feld nur geprueft, wenn vorhanden; Stichtag, Hinweis und Zahlen muessen stimmen', () => {
  const s = (d) => ({ asOf: '2026-11-06', observationDrift: d });
  const good = { asOf: '2026-11-06', note: 'wird nicht durch eine heutige Neuberechnung ersetzt', rowsPublished: 5, rowsToday: 6 };
  assert.equal(Q.observationSummary({ asOf: '2026-11-06' }).checked, 0);
  assert.equal(Q.observationSummary(s(good)).status, 'PASS');
  assert.equal(Q.observationSummary(s({ ...good, asOf: '2026-11-05' })).status, 'FAIL');
  assert.equal(Q.observationSummary(s({ ...good, note: 'x' })).status, 'FAIL');
  assert.equal(Q.observationSummary(s({ ...good, rowsToday: null })).status, 'FAIL');
});

test('PQ-5: SEC-Universum traegt Ausschlusszahl und Validierungssatz', () => {
  const ok = { totals: { excluded: { wrongType: 0 } }, description: 'Validierungssatz' };
  assert.equal(Q.secUniverse(ok).status, 'PASS');
  assert.equal(Q.secUniverse({ ...ok, description: '' }).status, 'FAIL');
  assert.equal(Q.secUniverse({ ...ok, totals: {} }).status, 'FAIL');
});

test('PQ-6: Technical v3 besteht mit Methodenschluessel und aktueller Engine; alte Engine, Gewicht und fehlender Schluessel fallen', () => {
  const ok = () => ({ index: { methodologyKey: 'elliott-v3' }, meta: { elliott: { engine: 'v3', confluenceWeight: 0, status: 'EXPERIMENTAL_STRUCTURE_MODEL' } },
    shard: { X: { versions: { elliott: 'e3.1', elliottStatus: 'EXPERIMENTAL_STRUCTURE_MODEL', ruleSet: 'r', dataAsOf: '2026-11-06', api: 'a' } } } });
  assert.equal(Q.technicalV3(ok(), 'e3.1').status, 'PASS');
  assert.equal(Q.technicalV3({}, 'e3.1').checked, 0);
  assert.match(Q.technicalV3(ok(), 'e3.2').samples.join(), /nicht von der aktuellen Engine/);
  const a = ok(); delete a.index.methodologyKey; assert.match(Q.technicalV3(a, 'e3.1').samples.join(), /methodologyKey/);
  const b = ok(); b.meta.elliott.confluenceWeight = 1; assert.match(Q.technicalV3(b, 'e3.1').samples.join(), /confluenceWeight/);
  const d = ok(); d.shard.X.versions.elliottStatus = 'X'; assert.match(Q.technicalV3(d, 'e3.1').samples.join(), /elliottStatus/);
  const c = ok(); delete c.shard.X.versions.api; assert.match(Q.technicalV3(c, 'e3.1').samples.join(), /ruleSet\/dataAsOf\/api/);
});

test('PQ-7: Doppelzeilen-Register faellt, wenn eine Serie fehlt', () => {
  const recs = [{ securityId: 'ref_A', series: { file: 'a.json' } }, { securityId: 'ref_B', series: { file: 'b.json' } }];
  assert.equal(Q.duplicateResolutionSeries(recs, f => f === 'a.json' || f === 'b.json').status, 'PASS');
  assert.deepEqual(Q.duplicateResolutionSeries(recs, f => f === 'a.json').samples, ['ref_B: Serie fehlt (b.json)']);
  assert.equal(Q.duplicateResolutionSeries(null, () => true).checked, 0);
});

test('PQ-8: Pflichttitel in beiden Regionen auffindbar; fehlender Titel, falsche Region, zu kleiner Index fallen', () => {
  const entries = [...Array(401).fill(0).map((_, i) => ({ region: 'US', n: 'U' + i })), ...Array(401).fill(0).map((_, i) => ({ region: 'EUROPE', n: 'E' + i }))];
  const idx = { entries };
  const cases = [['NVIDIA', 'US'], ['SAP', 'EUROPE']];
  const search = (_, q) => q === 'NVIDIA' ? [{ region: 'US', n: 'NVIDIA' }] : q === 'SAP' ? [{ region: 'EUROPE', n: 'SAP' }] : [];
  assert.equal(Q.requiredSearchTitles(idx, search, cases).status, 'PASS');
  assert.match(Q.requiredSearchTitles(idx, () => [], cases).samples.join(), /NVIDIA nicht auffindbar/);
  assert.match(Q.requiredSearchTitles(idx, (_, q) => [{ region: 'US', n: q }], cases).samples.join(), /SAP: erster Treffer/);
  assert.match(Q.requiredSearchTitles({ entries: entries.slice(0, 10) }, search, cases).samples.join(), /beide Regionen/);
  assert.equal(Q.requiredSearchTitles(null).checked, 0);
});

test('PQ-9: Total-Return-Messung besteht bei passendem Urteil; falsches Urteil, falsche Summen, Mismatch unter Toleranz fallen', () => {
  const ok = () => ({ schemaVersion: 'total-return-verification-1.0.0', tolerance: 0.002, minimumEvents: 2, seriesChecked: 1, dividendEventsChecked: 3, dividendEventsMatching: 3,
    verdict: 'TOTAL_RETURN_CONFIRMED', worstRelativeError: 0.0001, series: [{ ticker: 'A', dividendEvents: 3, matching: 3, mismatches: [] }] });
  assert.equal(Q.totalReturnMeasurement(ok()).status, 'PASS');
  assert.equal(Q.totalReturnMeasurement(null).checked, 0);
  assert.match(Q.totalReturnMeasurement({ ...ok(), verdict: 'INCONSISTENT' }).samples.join(), /Evidenz ergibt TOTAL_RETURN_CONFIRMED/);
  assert.match(Q.totalReturnMeasurement({ ...ok(), seriesChecked: 2 }).samples.join(), /seriesChecked/);
  const m = ok(); m.series[0].matching = 2; m.dividendEventsMatching = 2; m.series[0].mismatches = [{ error: 0.0001 }]; m.verdict = 'INCONSISTENT';
  assert.match(Q.totalReturnMeasurement(m).samples.join(), /unter der Toleranz/);
  assert.match(Q.totalReturnMeasurement({ ...ok(), worstRelativeError: 0.01 }).samples.join(), /worstRelativeError/);
});

test('PQ-10: Faktordeckung ab 97 % besteht; darunter faellt sie mit Gruenden; ohne Artefakt nichts geprueft', () => {
  const art = (computed, requested = 6309) => ({ coverage: { requested, computed, skipped: requested - computed, skippedByReason: { FAIL: requested - computed } } });
  assert.equal(Q.factorCoverage(art(6169)).status, 'PASS');
  const low = Q.factorCoverage(art(5935));
  assert.equal(low.status, 'FAIL');
  assert.match(low.samples.join(), /5935 von 6309 \(94\.1 %\).*FAIL/);
  assert.equal(Q.factorCoverage(null).checked, 0);
});

test('PQ-11: Dienste-Deckung des Live-Stands: Breite, Technical, Signale, ein Universum; ohne Artefakt nichts geprueft', () => {
  const cap = (n) => ({ members: Array.from({ length: n }, (_, i) => 'ref_' + i) });
  const tech = (n, k = 5600) => ({ counts: { productUniverse: n, signalsCapable: k, technicalFullBundles: k, elliottCapable: k } });
  const sig = (n, a = 5700) => ({ counts: { requested: n, available: a } });
  assert.equal(Q.serviceCoverage(cap(6340), tech(6340), sig(6340)).status, 'PASS');
  assert.equal(Q.serviceCoverage(cap(6340), tech(6340), sig(6340), 6340).status, 'PASS');
  /* nach einer Bereinigung: kleineres Universum, gleiche Deckung -> keine Warnung (frueher "Grenze > 6000") */
  assert.equal(Q.serviceCoverage(cap(5800), tech(5800, 5300), sig(5800, 5400), 5800).status, 'PASS');
  const halb = Q.serviceCoverage(cap(6340), tech(6315), sig(6340));
  assert.equal(halb.status, 'FAIL');
  assert.match(halb.samples.join(), /Technical zaehlt 6315 Titel, die Faehigkeitsliste 6340/);
  assert.match(Q.serviceCoverage(cap(5900), tech(5900), sig(5900), 5996).samples.join(), /Faehigkeitsliste 5900 Titel, Produktuniversum der Eignung 5996/);
  assert.match(Q.serviceCoverage(cap(6340), tech(6340, 4900), sig(6340)).samples.join(), /elliottCapable 4900/);
  assert.match(Q.serviceCoverage(cap(6340), tech(6340), sig(6340, 4000)).samples.join(), /Signale verfuegbar 4000/);
  assert.equal(Q.serviceCoverage(cap(6000), tech(6000, 5000), sig(6000, 5000)).status, 'PASS', 'genau 5/6');
  assert.equal(Q.serviceCoverage(cap(6000), tech(6000, 4999), sig(6000, 5000)).status, 'FAIL');
  assert.match(Q.serviceCoverage(cap(0), tech(0, 0), sig(0, 0)).samples.join(), /Faehigkeitsliste leer/);
  assert.equal(Q.serviceCoverage(null).checked, 0);
});

/* DQ-PQ-12..14 (02.12.2026): aus quant/tests/market-calendar und quant/tests/factor-evidence verlegt, die im naechtlichen
   Marktdaten-Refresh laufen. Dort pruefen sie jetzt eine eingefrorene Kopie bzw. nur Zeilenvertraege; den Live-Stand meldet die Datenqualitaet. */
const tage = (from, to) => {
  const out = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z'); t += 86400000) {
    const d = new Date(t), w = d.getUTCDay();
    if (w && w < 6) out.push(d.toISOString().slice(0, 10));
  }
  return out;
};
const kalender = (holidays) => ({ coverage: { from: '2022-01-01', to: '2027-12-31' }, exchanges: { XNYS: { holidays } } });

test('PQ-12: Referenzreihen gegen den Kalender: Bar am Feiertag und Handelstag ohne Bar fallen; zu kurzer Zeitraum faellt', () => {
  /* 45 kuenstliche Feiertage (jeder 20. Wochentag) in einem Zeitraum mit mehr als 900 Handelstagen */
  const alle = tage('2022-01-03', '2026-11-10'), feiertage = alle.filter((_, i) => i % 20 === 5).slice(0, 45);
  const handel = alle.filter((d) => !feiertage.includes(d));
  const reihen = (dates) => ['AAA', 'BBB', 'CCC', 'DDD', 'EEE'].map((name) => ({ name, dates }));
  const ok = Q.calendarReferenceSeries(reihen(handel), kalender(feiertage));
  assert.equal(ok.status, 'PASS', ok.samples.join());
  const amFeiertag = reihen(handel); amFeiertag[1] = { name: 'BBB', dates: handel.concat([feiertage[3]]) };
  assert.match(Q.calendarReferenceSeries(amFeiertag, kalender(feiertage)).samples.join(), new RegExp(feiertage[3] + ' ist als Feiertag eingetragen, aber BBB'));
  const luecke = handel[400];
  assert.match(Q.calendarReferenceSeries(reihen(handel.filter((d) => d !== luecke)), kalender(feiertage)).samples.join(), new RegExp(luecke + ' ist ein Wochentag ohne Feiertagseintrag'));
  /* Ein Tag, der nur einer Reihe fehlt (AAPL/JPM am 01.12.2026), ist kein Befund. */
  const eineFehlt = reihen(handel); eineFehlt[0] = { name: 'AAA', dates: handel.filter((d) => d !== luecke) };
  assert.equal(Q.calendarReferenceSeries(eineFehlt, kalender(feiertage)).status, 'PASS');
  assert.match(Q.calendarReferenceSeries(reihen(handel.slice(-100)), kalender(feiertage)).samples.join(), /nur \d+ Feiertage geprueft/);
  assert.equal(Q.calendarReferenceSeries(reihen(handel).slice(0, 4), kalender(feiertage)).checked, 0);
});

test('PQ-13: ein 270-Bar-Fenster vor der Deckung faellt; zu wenige Reihen fallen; ohne Reihen nichts geprueft', () => {
  const w = (n, from = '2025-01-02') => Array.from({ length: n }, (_, i) => ({ id: 'ref_T' + i, from }));
  assert.equal(Q.calendarWindowCoverage(w(1200), kalender([])).status, 'PASS');
  const vorher = w(1200); vorher[7] = { id: 'ref_DUENN', from: '2021-05-03' };
  assert.match(Q.calendarWindowCoverage(vorher, kalender([])).samples.join(), /ref_DUENN: Fenster ab 2021-05-03, Deckung ab 2022-01-01/);
  assert.match(Q.calendarWindowCoverage(w(900), kalender([])).samples.join(), /zu wenige Reihen geprueft: 900/);
  assert.equal(Q.calendarWindowCoverage([], kalender([])).checked, 0);
});

test('PQ-14: Faktor-Evidenz-Breite mit den Grenzen des alten Tests; andere Methodik wird nicht bewertet', () => {
  const agg = (over = {}) => ({ current: true, shards: 637, published: 5734, checked: 5734, available: 30000, withReason: 200, withMarketCap: 3911,
    multiListingGroups: 110, singleWithMarketCap: 3800, snapshots: [{ asOf: '2026-11-30', rows: 5734 }], ...over });
  assert.equal(Q.factorEvidenceBreadth(agg()).status, 'PASS');
  for (const [k, v, re] of [['shards', 100, /Shards 100/], ['published', 5000, /veroeffentlichte Titel/], ['checked', 4999, /gepruefte Titel 4999/],
    ['available', 10000, /verfuegbare Faktoren 10000/], ['withReason', 0, /SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING 0/], ['withMarketCap', 3000, /Boersenwert 3000/],
    ['multiListingGroups', 50, /mehreren Notierungen 50/], ['singleWithMarketCap', 2999, /Einzelnotierungen/]]) {
    const r = Q.factorEvidenceBreadth(agg({ [k]: v }));
    assert.equal(r.status, 'FAIL', k);
    assert.match(r.samples.join(), re, k);
  }
  assert.match(Q.factorEvidenceBreadth(agg({ snapshots: [{ asOf: '2026-11-30', rows: 4000 }] })).samples.join(), /Snapshot 2026-11-30: 4000 Zeilen/);
  const alt = Q.factorEvidenceBreadth(agg({ current: false, checked: 0 }));
  assert.deepEqual([alt.status, alt.checked], ['PASS', 0]);
  assert.equal(Q.factorEvidenceBreadth(null).checked, 0);
});

test('PQ-15: Deckung je SEC-Kennzahl; der Schuldenfall vom 05.12.2026 faellt, der Stand danach besteht', () => {
  const per = Object.fromEntries(Object.entries(Q.SEC_FLOORS).map(([m, f]) => [m, { annual: Math.ceil(5155 * (f + 0.05)) }]));
  assert.equal(Q.secMetricCoverage({ latestFundamentals: 5155, perMetric: per }).status, 'PASS');
  const vorher = Q.secMetricCoverage({ latestFundamentals: 5155, perMetric: { ...per, total_debt: { annual: 2729 } } });
  assert.equal(vorher.status, 'FAIL');
  assert.equal(vorher.severity, 'WARN', 'meldend, nie blockierend');
  assert.match(vorher.samples.join(), /total_debt 2729 von 5155 \(52\.9 %, Grenze 77\.0 %\)/);
  assert.equal(Q.secMetricCoverage(null).checked, 0);
});
