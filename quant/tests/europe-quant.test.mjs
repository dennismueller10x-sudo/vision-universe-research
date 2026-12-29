// Quant Europa (quant/engines/europe-quant.js, scripts/quant/build-europe-quant.mjs): Eignungstor, Faktoren aus dem
// unveraenderten US-Vertrag, eigene Grundgesamtheit. Synthetische Reihen, keine Produktionsdaten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const EQ = require('../engines/europe-quant.js');
const FE = require('../engines/factor-evidence.js');
const contract = JSON.parse(readFileSync(new URL('../methodology/quant-v2.json', import.meta.url), 'utf8'));

/* Werktage ab 2025-01-01 als Kalender (ohne Feiertage, reicht fuer die Regeln). */
function weekdays(n, from = '2025-01-01') {
  const out = [];
  for (let d = new Date(from + 'T00:00:00Z'); out.length < n; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10));
  return out;
}
function series(sessions, seed = 1, drift = 0.0004) {
  let x = 100, s = seed;
  return sessions.map((d) => { s = (s * 16807) % 2147483647; x *= 1 + drift + ((s / 2147483647) - 0.5) * 0.03; return [d, Math.round(x * 100) / 100]; });
}

test('EQ-1 saubere Reihe ist geeignet, Kennzahlen zaehlen Fenster und Fuellungen', () => {
  const sessions = weekdays(300), points = series(sessions);
  const v = EQ.assess({ points, sessions, fillDates: [sessions[290], sessions[10]] });
  assert.equal(v.eligible, true, JSON.stringify(v.reasons));
  assert.equal(v.metrics.windowSessions, 253);
  assert.equal(v.metrics.missing, 0);
  assert.equal(v.metrics.filledInWindow, 1, 'nur Fuellungen im Fenster');
});

test('EQ-2 zu kurze Historie, zu viele Luecken, zu lange Luecke, veraltet: je ein benannter Grund', () => {
  const sessions = weekdays(300);
  assert.equal(EQ.assess({ points: series(sessions.slice(-200)), sessions }).reasons[0].code, 'INSUFFICIENT_HISTORY');
  const gappy = series(sessions).filter((_, i) => i % 15 !== 0); // ~6,7 % fehlen, keine lange Luecke
  const g = EQ.assess({ points: gappy, sessions });
  assert.deepEqual(g.reasons.map((r) => r.code), ['TOO_MANY_GAPS']);
  assert.match(g.reasons[0].text, /% im letzten Jahr \(erlaubt 5 %\)/);
  const hole = series(sessions).filter((_, i) => i < 250 || i > 256);
  assert.ok(EQ.assess({ points: hole, sessions }).reasons.some((r) => r.code === 'GAP_TOO_LONG'));
  const stale = EQ.assess({ points: series(sessions).slice(0, 296), sessions });
  assert.deepEqual(stale.reasons.map((r) => r.code), ['STALE_PRICES']);
  assert.equal(EQ.assess({ points: series(sessions).slice(0, 297), sessions }).eligible, true, 'drei Sitzungen Rueckstand sind erlaubt');
});

test('EQ-3 ungeklaerter Kurssprung sperrt; ein verbuchter Split (corporateActions, splitFactors) loest ihn', () => {
  const sessions = weekdays(300), points = series(sessions).map(([d, c], i) => [d, i >= 280 ? Math.round(c / 10 * 100) / 100 : c]);
  const blocked = EQ.assess({ points, sessions });
  assert.equal(blocked.eligible, false);
  assert.equal(blocked.reasons[0].code, 'UNRESOLVED_PRICE_JUMP');
  assert.deepEqual(blocked.metrics.jumps, [sessions[280]]);
  const actions = { version: 'europe-price-adjustment-1', method: 'X', events: [{ date: sessions[280], kind: 'SPLIT', splitFactor: 10 }, { date: sessions[200], kind: 'DIVIDEND', divCash: 1 }] };
  assert.equal(EQ.assess({ points, sessions, corporateActions: actions }).eligible, true);
  // Schon bereinigt geliefert (europe-market-data nach #3099): Ereignisse werden nicht ein zweites Mal angewendet.
  assert.equal(EQ.barsFrom(points, actions, true)[280].splitFactor, 1);
  assert.equal(EQ.barsFrom(points, actions, false)[280].splitFactor, 10);
  assert.equal(EQ.barsFrom(points, actions, false)[200].splitFactor, 1, 'Dividende ist kein Split');
});

test('EQ-4 Rangfolge: Komponenten, Gewichte, Pflichtkomponente und Stufe aus quant-v2.json', () => {
  const sessions = weekdays(300);
  const rows = Array.from({ length: 220 }, (_, k) => ({ securityId: 'eu' + k, factorRow: EQ.factorRow(series(sessions, k + 3, (k - 110) / 200000), null, false, null) }));
  assert.ok(rows.every((r) => r.factorRow));
  const ranked = EQ.rankPopulation(rows, contract);
  const m = ranked[0].factors.momentum, r = ranked[0].factors.risk;
  assert.equal(m.state, 'AVAILABLE');
  assert.deepEqual(m.components.map((c) => [c.id, c.weight, c.direction]), contract.factors.momentum.components.map((c) => [c.id, c.weight, c.direction]));
  assert.equal(r.components.find((c) => c.id === 'beta252d').state, 'UNAVAILABLE', 'ohne DAX kein Beta');
  assert.equal(r.availableWeight, 0.85);
  const bands = new Set(ranked.map((x) => x.factors.momentum.band));
  assert.ok(bands.has('VERY_STRONG') && bands.has('VERY_WEAK'));
  // Unter 200 gueltigen Titeln (Vertragsminimum Universum) entsteht kein Perzentil.
  assert.equal(EQ.rankPopulation(rows.slice(0, 150), contract)[0].factors.momentum.state, 'UNAVAILABLE');
});

test('EQ-5 Beta gegen den DAX, sobald die Vergleichsreihe vorliegt', () => {
  const sessions = weekdays(300), dax = series(sessions, 99);
  const f = EQ.factorRow(series(sessions, 5), null, false, { dates: dax.map((p) => p[0]), closes: dax.map((p) => p[1]) });
  assert.ok(Number.isFinite(f.values.beta252d));
});

test('EQ-6 Quant Score wie in den USA (ranking-score.js): ab 60 % belegtem Gewicht, sonst der Grund mit den fehlenden Faktoren', () => {
  const W = contract.factorWeights;
  const full = { momentum: { score: 80 }, risk: { score: 40 }, quality: { score: 60 }, growth: { score: 50 }, profitability: { score: 70 },
    value: { state: 'UNAVAILABLE' }, revisions: { state: 'UNAVAILABLE', reason: 'BLOCKED_EXTERNAL' } };
  const priceOnly = { momentum: { score: 90 }, risk: { score: 90 }, quality: { score: 90 }, growth: { score: 90 },
    profitability: { state: 'UNAVAILABLE', reason: 'INSUFFICIENT_WEIGHTED_COVERAGE' }, value: { state: 'UNAVAILABLE' }, revisions: { state: 'UNAVAILABLE' } };
  const [a, b] = EQ.quantScores([full, priceOnly], contract);
  const used = W.momentum + W.risk + W.quality + W.growth + W.profitability;
  assert.equal(a.state, 'AVAILABLE');
  assert.equal(a.value, Math.round(((80 * W.momentum + 40 * W.risk + 60 * W.quality + 50 * W.growth + 70 * W.profitability) / used) * 100) / 100);
  assert.equal(a.place, 1); assert.equal(a.of, 1);
  assert.equal(b.state, 'UNAVAILABLE');
  assert.equal(b.weight, 0.55, 'Momentum, Risiko, Qualität und Wachstum ergeben 55,25 % - unter 60 %');
  assert.deepEqual(b.missingFactors, ['value', 'profitability', 'revisions']);
  assert.equal(EQ.scoreText(b), 'Quant Score nicht verfügbar: belegt sind 55 % des Gewichts, nötig sind 60 %. Es fehlen Bewertung, Profitabilität, Erwartungstrend.');
  assert.equal(EQ.scoreText(a), null);
  // MLP/TPE (Dezember 2026): alles ausser Profitabilitaet und Erwartungstrend = 59,5 %. Gerundet zeigte weight 0,6
  // („60 %“), die Schwelle bleibt aber verfehlt wie in den USA; der Satz nennt den abgerundeten Anteil.
  const noProfit = { ...full, value: { score: 50 }, profitability: { state: 'UNAVAILABLE' } };
  const [c] = EQ.quantScores([noProfit], contract);
  assert.equal(c.state, 'UNAVAILABLE');
  assert.equal(c.weight, 0.6, 'gerundet wie ranking-score.js');
  assert.equal(c.share, 0.595);
  assert.equal(EQ.scoreText(c), 'Quant Score nicht verfügbar: belegt sind 59 % des Gewichts, nötig sind 60 %. Es fehlen Profitabilität, Erwartungstrend.');
  // Stufe des Quant Score erst ab 100 Titeln mit Score (factor-band-2.0.0, Mindestuniversum).
  const many = EQ.quantScores(Array.from({ length: 120 }, (_, k) => ({ ...full, momentum: { score: k / 1.2 } })), contract);
  assert.equal(many.at(-1).band, 'VERY_STRONG');
  assert.equal(many[0].band, 'VERY_WEAK');
  assert.equal(many[0].place, 120);
});

test('EQ-7 Erzeuger schreibt nur nach --out; US-Daten liest er nur in loadUsReference, nur lesend', () => {
  const src = readFileSync(new URL('../../scripts/quant/build-europe-quant.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /factors-FULL_UNIVERSE/);
  // US-Pfade nur in loadUsReference (europe-quant-2.0.0, US-Massstab), und nur lesend.
  const ref = src.slice(src.indexOf('export function loadUsReference'), src.indexOf('/**\n * Einen Stand bauen'));
  assert.ok(ref.length > 100);
  const rest = src.replace(ref, '');
  assert.doesNotMatch(rest.slice(rest.indexOf('export async function buildEuropeQuant')), /readFileSync\(join\(root, "quant\/data\/(sec|product\/factor-evidence)/);
  assert.doesNotMatch(ref, /writeFileSync|rmSync|mkdirSync/);
  assert.match(src, /writeFileSync\(target/);
  assert.equal((src.match(/writeFileSync\(/g) || []).length, 1);
  assert.equal(EQ.POPULATION, 'EUROPE');
});

/* ---------------- Geschaeftszahlen (europe-quant-1.1.0, Owner 21.12.2026) ---------------- */
const Doc = require('../engines/europe-fundamental-doc.js');
const FI = require('../engines/fundamental-inputs.js');

function projection({ fyEnds = ['2021-12-31', '2022-12-31', '2023-12-31', '2024-12-31', '2025-12-31'], ttmEnd = '2026-09-30', template = 'Standard', scale = 1 } = {}) {
  const track = (f) => fyEnds.map((end, i) => ({ fy: Number(end.slice(0, 4)), end, v: f(i), filed: '2026-02-26', accn: null }));
  const rev = (i) => scale * 1000 * (1 + 0.1 * i);
  const last = fyEnds.length - 1;
  return {
    schema: 'vu-europe-fundamentals-1', securityId: 'ref_TEST_DE_XETR', ticker: 'TEST.DE', name: 'Test AG',
    source: { mapping: 'fiscal-fundamentals-1.3.0', projection: 'fundamental-projection-1.0.0' },
    fetch: { reportingTemplate: template, currency: 'EUR' },
    fundamentals: {
      available: true, units: { revenue: 'EUR' },
      journey: { tracks: {
        revenue: track(rev), net_income: track((i) => scale * (80 + 5 * i)), free_cash_flow: track((i) => scale * (60 + 4 * i)),
        operating_cash_flow: track((i) => scale * (100 + 5 * i)), eps_diluted: track((i) => 1 + 0.1 * i), cash: track(() => scale * 200),
        debt: track(() => scale * 300), shares: track(() => 100),
        margins: { operating: track((i) => 0.12 + 0.01 * i), gross: [], net: [] } } },
      latest: { available: true, fiscalYear: Number(fyEnds[last].slice(0, 4)),
        annual: { total_assets: { v: scale * 2000, end: fyEnds[last] }, stockholders_equity: { v: scale * 900, end: fyEnds[last] },
          operating_income: { v: rev(last) * (0.12 + 0.01 * last), end: fyEnds[last] }, revenue: { v: rev(last), end: fyEnds[last] } },
        ttmThrough: 'FY2026Q3',
        ttm: ttmEnd ? {
          revenue: { v: scale * 1500, end: ttmEnd, through: 'FY2026Q3', kind: 'TTM' }, net_income: { v: scale * 110, end: ttmEnd, kind: 'TTM' },
          gross_profit: { v: scale * 600, end: ttmEnd, kind: 'TTM' }, operating_cash_flow: { v: scale * 130, end: ttmEnd, kind: 'TTM' },
          free_cash_flow: { v: scale * 90, end: ttmEnd, kind: 'TTM', derived: true },
          cash_and_equivalents: { v: scale * 250, end: ttmEnd, kind: 'INSTANT' }, total_debt: { v: scale * 350, end: ttmEnd, kind: 'INSTANT' },
          total_assets: { v: scale * 2100, end: ttmEnd, kind: 'INSTANT' } } : {} } }
  };
}

test('EQ-8 Annahme zum Veröffentlichungsdatum: Quartal/TTM +60 Tage, Geschäftsjahr +120 Tage; vorher unsichtbar', () => {
  assert.equal(Doc.ASSUMPTION_TEXT, 'Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht; nennt der Datenanbieter für ein Geschäftsjahr ein Veröffentlichungsdatum, gilt dieses. Fehlt ein Wert der letzten zwölf Monate, rechnet Quant mit dem letzten veröffentlichten Geschäftsjahr (Geschäftsjahr statt letzte zwölf Monate).');
  assert.equal(Doc.knownQuarter('2026-09-30'), '2026-11-29');
  assert.equal(Doc.knownAnnual('2025-12-31'), '2026-04-30');
  const doc = Doc.toConsumerDoc(projection(), '2026-12-18');
  assert.equal(doc.schema, FI.CONSUMER_SCHEMA);
  assert.equal(doc.ttm.revenue.filed, '2026-11-29', 'nicht das "filed" der Projektion (Datum der juengsten Quelle)');
  assert.equal(doc.annual.revenue.at(-1)[4], '2026-04-30');
  assert.equal(doc.ttm.net_debt.v, 100, 'Gesamtschulden minus Kasse desselben Stichtags');
  // Einen Tag vor dem angenommenen Datum ist das TTM-Fenster unbekannt, am Tag selbst bekannt.
  assert.equal(FI.compute(doc, '2026-11-28', null).fundamentalsAsOf, '2025-12-31');
  const known = FI.compute(doc, '2026-11-29', null);
  assert.equal(known.fundamentalsAsOf, '2026-09-30');
  assert.equal(known.availableAt, '2026-11-29');
  // Das Geschaeftsjahr 2025 zaehlt erst ab 30.04.2026: vorher endet die Jahresreihe 2024.
  assert.equal(FI.compute(doc, '2026-04-29', null).raws.revenueCagr3y, FI.cagr(FI.annualSeries(doc, 'revenue', '2026-04-29'), 3));
  assert.equal(FI.annualSeries(doc, 'revenue', '2026-04-29').at(-1).end, '2024-12-31');
  assert.equal(FI.annualSeries(doc, 'revenue', '2026-04-30').at(-1).end, '2025-12-31');
});

test('EQ-9 was Fiscal nicht liefert, fehlt wie in den USA: TTM-Betriebsergebnis, Quartalsreihen, ausstehende Aktienzahl; altes TTM faellt weg', () => {
  const doc = Doc.toConsumerDoc(projection(), '2026-12-18');
  const r = FI.compute(doc, '2026-12-18', null);
  for (const id of ['accrualRatio', 'netDebtToAssets', 'equityToAssets', 'positiveFcfYears', 'operatingMarginDrawdown', 'revenueCagr3y', 'epsCagr3y',
    'fcfCagr3y', 'operatingMarginExpansion3y', 'revenueGrowthAcceleration', 'grossProfitabilityTtm', 'fcfMarginTtm', 'roaTtm']) assert.ok(Number.isFinite(r.raws[id]), id);
  for (const id of ['operatingMarginTtm', 'roicTtm', 'roicMedian3y', 'revenueGrowthTtmYoy']) assert.equal(r.raws[id], undefined, id);
  assert.equal(r.shares, null, 'keine ausstehende Aktienzahl -> kein Boersenwert');
  // Operative Marge je Jahr aus Marge x Umsatz: die Marge selbst bleibt erhalten.
  assert.ok(Math.abs(r.raws.operatingMarginExpansion3y - 0.03) < 1e-9);
  const stale = Doc.toConsumerDoc(projection({ ttmEnd: '2025-09-30' }), '2026-12-18');
  assert.deepEqual(Object.keys(stale.ttm), [], 'TTM-Fenster aelter als 400 Tage');
  assert.equal(Doc.toConsumerDoc({ fundamentals: { available: false } }, '2026-12-18'), null);
  assert.equal(Doc.templateFor('Financials'), 'BALANCE_SHEET_FINANCIAL');
  assert.equal(Doc.templateFor('Capital Markets'), 'BALANCE_SHEET_FINANCIAL');
  assert.equal(Doc.templateFor('Insurance'), 'INSURANCE_CARRIER');
  assert.equal(Doc.templateFor('Real Estate'), 'REAL_ESTATE_TRUST');
  assert.equal(Doc.templateFor('Utilities'), null);
  assert.equal(Doc.templateFor('Standard'), null);
});

test('EQ-10 Abschriften aus dem US-Skript stimmen: Pflichtkomponenten, Zaehlgroessen, Richtungen der Vorlagen, Boersenwert-Abhaengigkeit', () => {
  const src = readFileSync(new URL('../../scripts/quant/build-factor-evidence.mjs', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('function mandatoryUnmet(factorId, components) {'));
  const usMandatory = new Function('return ' + body.slice(0, body.indexOf('\n}\n') + 2))();
  const ids = Object.values(contract.factors).flatMap((f) => f.components.map((c) => c.id));
  let seed = 7;
  for (const factorId of ['momentum', 'risk', 'quality', 'growth', 'value', 'profitability']) {
    for (let k = 0; k < 400; k++) {
      const comps = ids.map((id) => { seed = (seed * 16807) % 2147483647; return { id, state: seed % 3 ? 'AVAILABLE' : 'UNAVAILABLE' }; });
      assert.equal(EQ.mandatoryUnmet(factorId, comps), usMandatory(factorId, comps), factorId);
    }
  }
  const noWinsor = [...src.matchAll(/id: "(\w+)"[^\n]*noWinsor: true/g), ...src.matchAll(/(\w+): \{ label: "[^"]*"[^\n]*noWinsor: true/g)].map((m) => m[1]).sort();
  assert.deepEqual(EQ.NO_WINSOR.slice().sort(), noWinsor);
  const lowerTemplates = [...src.slice(src.indexOf('const TEMPLATE_LABELS'), src.indexOf('const TEMPLATE_GATES')).matchAll(/(\w+): \{ label: "[^"]*", direction: "lower"/g)].map((m) => m[1]);
  assert.deepEqual(Object.keys(EQ.TEMPLATE_DIRECTION), lowerTemplates);
  assert.deepEqual(EQ.MARKET_CAP_DEPENDENT, FI.MARKET_CAP_DEPENDENT_RAWS);
  const usTemplateMandatory = src.slice(src.indexOf('const TEMPLATE_MANDATORY'), src.indexOf('/* Die Vorlagen entstehen'));
  for (const [tpl, rules] of Object.entries(EQ.TEMPLATE_MANDATORY)) {
    assert.ok(usTemplateMandatory.includes(tpl + ': {'), tpl);
    for (const [factorId, fn] of Object.entries(rules)) {
      const needed = [...String(fn).matchAll(/has\("(\w+)"\)/g)].map((m) => m[1]);
      const usBlock = usTemplateMandatory.slice(usTemplateMandatory.indexOf(tpl + ': {'));
      const usLine = usBlock.slice(usBlock.indexOf(factorId + ':'), usBlock.indexOf('\n', usBlock.indexOf(factorId + ':') + factorId.length + 40));
      for (const id of needed) assert.ok(usLine.includes('has("' + id + '")'), tpl + ':' + factorId + ':' + id);
    }
  }
});

test('EQ-11 Fundamentalfaktoren in der Grundgesamtheit EUROPE: generisch ab 200 Titeln, Vorlagen eigene Kohorte, Revisions gesperrt', () => {
  const records = Array.from({ length: 240 }, (_, k) => {
    const tpl = k < 30 ? 'Financials' : 'Standard';
    const doc = Doc.toConsumerDoc(projection({ template: tpl, scale: 1 + k / 10 }), '2026-12-18');
    // Unterschiedliche Rohwerte je Titel: Eigenkapital und Ertrag variieren.
    doc.annual.stockholders_equity[0][3] = 500 + k * 3;
    doc.ttm.net_income.v = 50 + (k * 37) % 113;
    const f = FI.compute(doc, '2026-12-18', null);
    f.marketCap = null; f.marketCapReason = 'NO_PIT_SHARE_COUNT';
    return { securityId: 'eu' + k, fundamentals: f, template: Doc.templateFor(tpl) };
  }).concat([{ securityId: 'none', fundamentals: null, template: null }]);
  const out = EQ.rankFundamentals(records, contract);
  const generic = out[100], bank = out[0], none = out.at(-1);
  assert.equal(generic.quality.state, 'AVAILABLE');
  assert.equal(generic.growth.state, 'AVAILABLE');
  assert.equal(generic.profitability.state, 'UNAVAILABLE');
  assert.equal(generic.profitability.reason, 'INSUFFICIENT_WEIGHTED_COVERAGE', 'ohne TTM-Betriebsergebnis 45 %');
  assert.equal(generic.profitability.availableWeight, 0.45);
  assert.equal(generic.value.components.find((c) => c.id === 'fcfYield').reason, 'NO_PIT_SHARE_COUNT');
  assert.equal(generic.revisions.reason, 'BLOCKED_EXTERNAL');
  assert.ok(generic.quality.band && Number.isFinite(generic.quality.position));
  // Bank: Vorlage, eigene Kohorte von 30 Titeln -> unter dem Vertragsminimum 200, kein Perzentil.
  assert.equal(bank.quality.template, 'BALANCE_SHEET_FINANCIAL');
  assert.equal(bank.quality.components.find((c) => c.id === 'equityToAssets').reason, 'POPULATION_TOO_SMALL');
  assert.equal(bank.growth.template, null, 'Wachstum bleibt generisch');
  assert.equal(bank.growth.state, 'AVAILABLE');
  assert.equal(none.quality.reason, 'FUNDAMENTALS_UNAVAILABLE');
  // Bankwerte stehen nicht in der generischen Grundgesamtheit (Qualitaet): 210 generische Titel.
  const genericEquity = out.filter((o) => o.quality.template === null && o.quality.components.find((c) => c.id === 'equityToAssets').state === 'AVAILABLE');
  assert.equal(genericEquity.length, 210);
});

test('EQ-12 · Eine Ansicht (Owner 21.12.2026): Europa in Rangliste und Aktienseite der Quant-App, Vorgabe Alle, US-Massstab genannt', async () => {
  const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
  const ranking = read('../app/page-ranking.js'), app = read('../app/app.js'), stock = read('../app/stock-europe-source.js'), page = read('../app/page-stock.js');
  const ASSUMPTION = 'Annahme: Geschäftszahlen gelten 60 Tage nach Quartalsende bzw. 120 Tage nach Geschäftsjahresende als veröffentlicht; nennt der Datenanbieter für ein Geschäftsjahr ein Veröffentlichungsdatum, gilt dieses. Fehlt ein Wert der letzten zwölf Monate, rechnet Quant mit dem letzten veröffentlichten Geschäftsjahr (Geschäftsjahr statt letzte zwölf Monate).';
  // Filter Alle | USA | Europa | Deutschland; ohne Parameter „Alle“ (Owner 21.12.2026: Europa nicht gesondert, gemeinsamer Massstab).
  assert.match(ranking, /\["alle", "Alle"\], \["usa", "USA"\], \["europa", "Europa"\], \["deutschland", "Deutschland"\]/);
  assert.match(ranking, /: "alle"; \}/);
  assert.match(ranking, /function mixPlaces\(\)/);
  for (const src of [ranking, stock]) { assert.ok(src.includes('Eingestuft im Vergleich zu US-Aktien derselben Branche')); assert.ok(src.includes(ASSUMPTION)); }
  assert.doesNotMatch(stock, /der europäischen Aktien"|Rang in Europa/);
  // Aktienseite: securityId-Adresse in der App, dieselbe Ansicht wie US (Owner 22.12.2026), Unteradressen leiten weiter.
  assert.match(app, /r\.view = parts\[2\] \? "euWeiter" : "aktie"/);
  assert.match(app, /stock-europe-source\.js/);
  assert.doesNotMatch(app, /aktieEu|page-stock-europe/);
  assert.equal(existsSync(new URL('../app/page-stock-europe.js', import.meta.url)), false, 'keine eigene Europa-Aktienseite');
  assert.match(page, /QXEuropeStock/);
  assert.match(page, /SCX\.fromEurope/);
  // Owner 22.12.2026: „Europa wird in EUR gezeigt, der USD-Schalter lässt Europa in EUR.“ Reihe in Euro wie /aktie/
  // (VUFx.Bootstrap.regionSeries „EUROPE“), der Chart rechnet sie nicht um, der Kopf zeigt kein „≈ $“.
  assert.match(stock, /regionSeries\(pts, quote, "EUROPE"\)/);
  assert.match(page, /currency: eu \? "EUR" : "USD", fixedCurrency: !!eu/);
  assert.match(page, /if \(!eu\) \{\n      showClose\(\);/);
  const chart = read('../app/chart.js');
  assert.match(chart, /if \(st\.std && !o\.fixedCurrency\) \{ var shown = st\.std\.displaySeries/);
  assert.match(chart, /if \(CS && !o\.fixedCurrency && opt\.intraday && opt\.snap\)/);
  assert.equal(existsSync(new URL('../europa/', import.meta.url)), false, 'keine zweite Europa-Seite');
  assert.doesNotMatch(read('../../products/quant/module.json'), /europa/);
  const SC = require('../../core/stock-context.js');
  assert.equal(SC.href(SC.fromEurope({ securityId: 'ref_SAP_DE_XETR', ticker: 'SAP.DE' }), 'quant'), '/quant/#/aktie/ref_SAP_DE_XETR');
  // Euro ueber den zentralen FX-Layer; ohne Kurs bleibt die Boersenwaehrung mit Grund.
  const { lastPrice } = await import('../../scripts/quant/build-europe-quant.mjs');
  assert.deepEqual(lastPrice(null, [['2026-12-18', 187.2]], 'EUR'), { date: '2026-12-18', close: 187.2, currency: 'EUR', eur: 187.2, eurReason: null });
  assert.equal(lastPrice(null, [['2026-12-18', 100]], 'GBX').eurReason, 'FX_UNAVAILABLE');
  const fx = { regionSeries: (pts, cur) => ({ available: true, points: pts.map((p) => [p[0], p[1] / 10]) }) };
  assert.equal(lastPrice(fx, [['2026-12-18', 100]], 'SEK').eur, 10);
});

test('EQ-13 · Geschäftsjahr statt letzte zwölf Monate: Datum filed, Jahresdokument, Aktienzahl, Börsenwert in Berichtswährung', async () => {
  // filed gilt ab 14 Tagen nach Jahresende, sonst Jahresende + 120 Tage
  assert.equal(Doc.FILED_MIN_DAYS, 14);
  assert.equal(Doc.knownAnnualFrom('2025-12-31', '2026-02-26'), '2026-02-26');
  assert.equal(Doc.knownAnnualFrom('2025-12-31', '2026-01-05'), '2026-04-30', 'unplausibel frueh');
  assert.equal(Doc.knownAnnualFrom('2025-12-31', null), '2026-04-30');
  const p = projection();
  const a = p.fundamentals.latest.annual;
  Object.assign(a, { operating_income: { v: 210, end: '2025-12-31', filed: '2026-02-26' }, income_tax_expense: { v: 50, end: '2025-12-31', filed: '2026-02-26' },
    pretax_income: { v: 200, end: '2025-12-31', filed: '2026-02-26' }, total_debt: { v: 300, end: '2025-12-31', filed: '2026-02-26' },
    cash_and_equivalents: { v: 200, end: '2025-12-31', filed: '2026-02-26' }, diluted_weighted_average_shares: { v: 100, end: '2025-12-31', filed: '2026-02-26' } });
  a.revenue.filed = '2026-02-26';
  const doc = Doc.toConsumerDoc(p, '2026-12-18');
  // Aktienzahl erst ab Veroeffentlichung
  assert.equal(Doc.sharesAt(doc, '2026-02-25'), null);
  const sh = Doc.sharesAt(doc, '2026-12-18');
  assert.equal(sh.value, 100); assert.equal(sh.basis, 'DILUTED_WEIGHTED_AVERAGE_FY'); assert.equal(sh.end, '2025-12-31');
  // Jahresdokument: dasselbe compute(), Stichtag = Geschaeftsjahresende, keine Quartalsreihe
  const fyDoc = Doc.toFiscalYearDoc(doc, '2026-12-18');
  assert.equal(fyDoc.ttm.operating_income.end, '2025-12-31');
  assert.equal(fyDoc.ttm.net_debt.v, 100);
  assert.deepEqual(fyDoc.quarterly, {});
  const ttm = FI.compute(doc, '2026-12-18', 1000), fy = FI.compute(fyDoc, '2026-12-18', 1000);
  assert.equal(ttm.raws.operatingMarginTtm, undefined, 'TTM ohne operatives Ergebnis');
  assert.ok(Number.isFinite(fy.raws.operatingMarginTtm) && Number.isFinite(fy.raws.roicTtm));
  assert.equal(fy.raws.revenueGrowthTtmYoy, undefined);
  const { FY_FILL, marketCapFor } = await import('../../scripts/quant/build-europe-quant.mjs');
  assert.ok(FY_FILL.includes('roicTtm') && FY_FILL.includes('operatingMarginTtm') && FY_FILL.includes('earningsYield'));
  assert.ok(!FY_FILL.includes('revenueGrowthTtmYoy') && !FY_FILL.includes('revenueCagr3y'), 'Wachstum nie aus dem Geschaeftsjahr ersetzt');
  // Boersenwert: gleiche Waehrung, Pence -> Pfund, Umrechnung ueber Euro, US-Dollar-Bericht bei Fremdnotierung zurueckgehalten
  const price = (close, currency) => ({ date: '2026-12-18', close, currency });
  assert.equal(marketCapFor(null, price(10, 'EUR'), sh, 'EUR').value, 1000);
  assert.equal(marketCapFor(null, price(500, 'GBX'), sh, 'GBP').value, 500);
  const fx = { regionSeries: (pts, cur) => ({ available: true, points: pts.map((x) => [x[0], x[1] * ({ SEK: 0.1, CHF: 1.05 })[cur]]) }) };
  const sek = marketCapFor(fx, price(100, 'SEK'), sh, 'EUR');
  assert.equal(sek.value, 1000); assert.equal(sek.currency, 'EUR');
  assert.equal(marketCapFor(fx, price(100, 'GBX'), sh, 'USD').reason, 'REPORTING_CURRENCY_MISMATCH', 'Aktienzahl kann ADS-Einheiten meinen');
  assert.equal(marketCapFor(null, price(100, 'SEK'), sh, 'EUR').reason, 'FX_UNAVAILABLE');
  assert.equal(marketCapFor(null, price(100, 'EUR'), null, 'EUR').reason, 'NO_SHARE_COUNT');
  assert.equal(marketCapFor(null, null, sh, 'EUR').reason, 'NO_PRICE');
  // Kennzeichnung auf der Aktienseite
  const page = readFileSync(new URL('../app/stock-europe-source.js', import.meta.url), 'utf8');
  assert.match(page, /Geschäftsjahr statt letzte zwölf Monate/);
  assert.match(page, /fiscalYearBasis/);
  // Workflow liest den aktuellen EZB-Stand vom Datenzweig vor dem Bau
  const wf = readFileSync(new URL('../../.github/workflows/quant-europe.yml', import.meta.url), 'utf8');
  assert.ok(wf.indexOf('seed-data-branch.sh fxReference') > 0 && wf.indexOf('seed-data-branch.sh fxReference') < wf.indexOf('name: Quant Europa erzeugen'));
});

const US = require('../engines/europe-us-scale.js');

test('EQ-14 · US-Massstab (europe-us-scale-1.0.0): Einfügen in die US-Verteilung = Mittelrang über n+1, US-Winsorgrenzen, SIC-Bereich 70/30', () => {
  // Einfuegen eines Werts entspricht dem Mittelrang in der um ihn erweiterten Liste (midrankPercentiles der US-Seite).
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const usVals = Array.from({ length: 400 }, () => Math.round(rnd() * 50) / 10);
  for (const x of [-1, 0, 1.3, 2.5, 4.9, 9]) for (const dir of ['higher', 'lower']) {
    const sorted = usVals.slice().sort((a, b) => a - b);
    const all = usVals.concat([x]), pct = FE.midrankPercentiles(all, dir);
    assert.ok(Math.abs(US.insertedPercentile(sorted, x, dir) - pct[pct.length - 1]) < 1e-9, x + ' ' + dir);
  }
  // Referenz: Universum aller US-Titel (winsorisiert 2/98), Bereich H ab 40 Titeln, Bereich E mit 10 Titeln zu klein.
  const records = usVals.map((v, i) => ({ division: i < 60 ? 'H' : i < 70 ? 'E' : 'D', values: { 'momentum:priceReturn3m': v, 'INDUSTRY:quality:equityToAssets': i < 60 ? v : undefined } }));
  const ref = US.buildReference(records, { noWinsor: EQ.NO_WINSOR, minimumUniverse: 200, minimumSector: 40 });
  const k = ref.keys['momentum:priceReturn3m'];
  assert.deepEqual(k.bounds, FE.winsorBounds(usVals));
  assert.deepEqual(Object.keys(k.divisions).sort(), ['D', 'H']);
  const u = US.place(ref, 'momentum:priceReturn3m', 99, 'higher', null);
  assert.equal(u.peerLevel, 'universe');
  assert.equal(u.score, u.universePercentile, 'Ausreisser auf die US-Obergrenze gekappt, Universum allein');
  assert.ok(u.score < 100);
  const h = US.place(ref, 'momentum:priceReturn3m', 2.5, 'higher', 'H');
  assert.equal(h.peerLevel, 'sic_division');
  assert.ok(Math.abs(h.score - (0.7 * h.peerPercentile + 0.3 * h.universePercentile)) < 1e-9);
  assert.equal(US.place(ref, 'momentum:priceReturn3m', 2.5, 'higher', 'E').peerLevel, 'universe', 'Bereich unter 40 US-Titeln');
  assert.equal(US.place(ref, 'INDUSTRY:quality:equityToAssets', 2.5, 'higher', 'H'), null, 'Vorlagenkohorte unter 200 US-Titeln: kein Wert');
  assert.equal(US.place(ref, 'value:fcfYield', 0.1, 'higher', null), null);
  // SIC-4-Branche vor dem Bereich, ab 20 US-Titeln (wie peerFallback der USA).
  const rec2 = usVals.map((v, i) => ({ division: 'D', industry: i < 25 ? 3711 : i < 35 ? 3714 : 2834, values: { 'momentum:priceReturn3m': v } }));
  const ref2 = US.buildReference(rec2, { noWinsor: EQ.NO_WINSOR, minimumUniverse: 200, minimumSector: 40, minimumIndustry: 20 });
  assert.equal(US.place(ref2, 'momentum:priceReturn3m', 2.5, 'higher', 'D', 3711).peerLevel, 'sic4_industry');
  assert.equal(US.place(ref2, 'momentum:priceReturn3m', 2.5, 'higher', 'D', 3714).peerLevel, 'sic_division', 'Branche unter 20 US-Titeln: Bereich');
  assert.equal(US.place(ref2, 'momentum:priceReturn3m', 2.5, 'higher', null, null).peerLevel, 'universe');
  // Branchenvorlage nach SIC wie in den USA.
  assert.deepEqual([6021, 6220, 6221, 6331, 6798, 6513, null].map(US.templateForSic),
    ['BALANCE_SHEET_FINANCIAL', 'BALANCE_SHEET_FINANCIAL', null, 'INSURANCE_CARRIER', 'REAL_ESTATE_TRUST', null, null]);
  const usSrc = readFileSync(new URL('../../scripts/quant/build-factor-evidence.mjs', import.meta.url), 'utf8');
  assert.match(usSrc, /const isBank = \(sic4\) => sic4 >= 6020 && sic4 <= 6220;/);
  assert.match(usSrc, /const isInsurer = \(sic4\) => sic4 >= 6300 && sic4 <= 6399;/);
  assert.match(usSrc, /const isReit = \(sic4\) => sic4 === 6798;/);
  // Ersatz ohne Klassifikationsdatei: Fiscal-Vorlage -> SIC-Bereich.
  assert.equal(US.divisionFor('Insurance'), 'H');
  assert.equal(US.divisionFor('Utilities'), 'E');
  assert.equal(US.divisionFor('Standard'), null);
  // Position in der US-Verteilung: Anteil der niedrigeren US-Werte.
  const scores = Array.from({ length: 200 }, (_, i) => i);
  assert.equal(US.insertedPosition(scores, 100), 50);
  assert.equal(US.insertedPosition(scores.slice(0, 99), 50), null, 'unter 100 US-Werten keine Position');
});

test('EQ-15 · Europa im US-Massstab: Fundamentaldaten, Kurse und Quant Score gegen die US-Referenz; Platz X von N in Europa', () => {
  const records = Array.from({ length: 12 }, (_, k) => {
    const tpl = k < 4 ? 'Financials' : 'Standard';
    const doc = Doc.toConsumerDoc(projection({ template: tpl, scale: 1 + k / 10 }), '2026-12-18');
    doc.annual.stockholders_equity[0][3] = 500 + k * 3;
    const f = FI.compute(doc, '2026-12-18', null);
    f.marketCap = null; f.marketCapReason = 'NO_PIT_SHARE_COUNT';
    return { securityId: 'eu' + k, fundamentals: f, template: Doc.templateFor(tpl), division: US.divisionFor(tpl) };
  });
  const alone = EQ.rankFundamentals(records, contract);
  assert.equal(alone[0].quality.components.find((c) => c.id === 'equityToAssets').reason, 'POPULATION_TOO_SMALL', 'Europa allein: zu wenige Titel');
  // US-Referenz: 300 Titel, Vorlagenkennzahl unter dem Praefix INDUSTRY, allgemeine ohne.
  const usRecords = Array.from({ length: 300 }, (_, i) => ({ division: i % 2 ? 'H' : 'D', values: {
    'INDUSTRY:quality:equityToAssets': 0.05 + i / 1000, 'quality:equityToAssets': 0.2 + i / 1000, 'growth:revenueCagr3y': -0.1 + i / 1000 } }));
  const reference = US.buildReference(usRecords, { noWinsor: EQ.NO_WINSOR, minimumUniverse: 200, minimumSector: 40 });
  const factorScores = { quality: Array.from({ length: 300 }, (_, i) => i / 3), growth: Array.from({ length: 300 }, (_, i) => i / 3) };
  const usScale = { reference, factorScores, weighted: Array.from({ length: 300 }, (_, i) => i / 3) };
  const out = EQ.rankFundamentals(records, contract, { usScale });
  const bank = out[0].quality.components.find((c) => c.id === 'equityToAssets');
  const exp = US.place(reference, 'INDUSTRY:quality:equityToAssets', records[0].fundamentals.raws.equityToAssets, 'higher', 'H');
  assert.equal(bank.state, 'AVAILABLE');
  assert.equal(bank.score, Math.round(exp.score * 100) / 100, 'Bank gegen die US-Kohorte INDUSTRY, Bereich H');
  const gen = out[5].quality.components.find((c) => c.id === 'equityToAssets');
  const expG = US.place(reference, 'quality:equityToAssets', records[5].fundamentals.raws.equityToAssets, 'higher', null);
  assert.equal(gen.score, Math.round(expG.score * 100) / 100, 'allgemeiner Titel gegen die allgemeine US-Grundgesamtheit, Universum');
  assert.equal(out[5].quality.components.find((c) => c.id === 'accrualRatio').reason === 'US_REFERENCE_MISSING' || out[5].quality.components.find((c) => c.id === 'accrualRatio').raw === null, true);
  // Quant Score: Wert aus den US-Massstab-Faktoren, Platz unter den europaeischen Titeln, Position in der US-Verteilung.
  const factorsList = [{ momentum: { score: 80 }, risk: { score: 60 }, profitability: { score: 70 } }, { momentum: { score: 40 }, risk: { score: 50 }, profitability: { score: 45 } }];
  const q = EQ.quantScores(factorsList, contract, { usScale });
  assert.deepEqual([q[0].place, q[0].of, q[1].place], [1, 2, 2]);
  assert.equal(q[0].position, US.insertedPosition(usScale.weighted, q[0].value));
});

test('EQ-16 · US-Referenz aus factor-evidence-v1: rangierbare Titel, Vorlagen in INDUSTRY (eigene Komponente aus dem Datensatz, fremde per compute()), Verteilungen', async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import('node:fs');
  const { gzipSync } = await import('node:zlib');
  const { tmpdir } = await import('node:os');
  const { join } = await import('node:path');
  const { loadUsReference } = await import('../../scripts/quant/build-europe-quant.mjs');
  const root = mkdtempSync(join(tmpdir(), 'eq16-'));
  try {
    mkdirSync(join(root, './quant/data/product/factor-evidence-v1'), { recursive: true });
    const comp = (id, raw) => ({ id, state: raw === null ? 'UNAVAILABLE' : 'AVAILABLE', raw });
    const securities = {
      BANK: { securityId: 'ref_BANK', cik: '1', dataCutoff: '2026-12-18', marketCap: 100, peer: { division: 'H' }, template: { id: 'BALANCE_SHEET_FINANCIAL' },
        weighted: { state: 'AVAILABLE', value: 55 },
        factors: { quality: { state: 'AVAILABLE', score: 40, components: [comp('equityToAssets', 0.1), comp('roaStability5y', null)] }, value: { state: 'UNAVAILABLE', components: [] },
          profitability: { state: 'UNAVAILABLE', components: [] }, momentum: { state: 'AVAILABLE', score: 70, components: [comp('priceReturn3m', 0.2)] }, growth: { state: 'UNAVAILABLE', components: [comp('revenueCagr3y', null)] } } },
      GEN: { securityId: 'ref_GEN', cik: '2', dataCutoff: '2026-12-18', peer: { division: 'D' }, template: null, weighted: { state: 'UNAVAILABLE', value: null },
        factors: { quality: { state: 'AVAILABLE', score: 60, components: [comp('equityToAssets', 0.5)] } } },
      PREF: { securityId: 'ref_PREF', cik: '1', template: { id: 'BALANCE_SHEET_FINANCIAL' }, factors: { quality: { state: 'NOT_APPLICABLE', components: [] }, momentum: { state: 'NOT_APPLICABLE', components: [] } } }
    };
    writeFileSync(join(root, './quant/data/product/factor-evidence-v1/BA.json.gz'), gzipSync(JSON.stringify({ asOf: '2026-12-18', securities })));
    const calls = [];
    const fake = { compute: (doc, cutoff, cap) => { calls.push([doc.id, cutoff, cap]); return { raws: { netMarginTtm: 0.123456789, roaStability5y: 9, equityToAssets: 9 } }; } };
    mkdirSync(join(root, './quant/data/sec/consumer'), { recursive: true });
    writeFileSync(join(root, './quant/data/sec/consumer/CIK1.json'), JSON.stringify({ id: 'doc1' }));
    const out = loadUsReference(root, contract, { FundamentalInputs: fake });
    assert.equal(out.titles, 2, 'nicht rangierbarer Titel zaehlt nicht');
    const bank = out.records.find((r) => r.division === 'H').values, gen = out.records.find((r) => r.division === 'D').values;
    assert.equal(bank['INDUSTRY:quality:equityToAssets'], 0.1, 'eigene Komponente aus factor-evidence, nicht neu gerechnet');
    assert.equal(bank['INDUSTRY:quality:roaStability5y'], undefined, 'eigene Komponente ohne Wert bleibt leer');
    assert.equal(bank['INDUSTRY:profitability:netMarginTtm'], 0.123457, 'fremde Vorlagenkomponente per compute()');
    assert.equal(bank['quality:equityToAssets'], undefined, 'Vorlagentitel nicht in der allgemeinen Grundgesamtheit');
    assert.equal(bank['momentum:priceReturn3m'], 0.2);
    assert.equal(bank['growth:revenueCagr3y'], undefined, 'nur verfuegbare Komponenten');
    assert.equal(gen['quality:equityToAssets'], 0.5);
    assert.deepEqual(calls, [['doc1', '2026-12-18', 100]]);
    assert.deepEqual(out.factorScores.quality, [40, 60]);
    assert.deepEqual(out.weighted, [55]);
  } finally { rmSync(root, { recursive: true, force: true }); }
});

/* ---------------- Bereinigte Kursdaten (europe-quant-2.1.0): kein Handel, bestaetigte Bewegungen, Fiscal-Schluss ---------------- */
const EAI = require('../../core/europe-analysis-input.js');

test('EQ-17 · Kein Handel an jedem Platz (provenance.noTrade) ist keine Luecke; Regel aus core/europe-analysis-input.js', () => {
  const sessions = weekdays(300), full = series(sessions);
  const quiet = [sessions[270], sessions[271], sessions[272], sessions[273], sessions[274], sessions[275], sessions[290]];
  const points = full.filter(([d]) => !quiet.includes(d));
  const without = EQ.assess({ points, sessions });
  assert.deepEqual(without.reasons.map((r) => r.code), ['GAP_TOO_LONG'], 'ohne Nachweis: 6 Sitzungen am Stueck fehlen');
  const prov = { provenance: { noTrade: { kind: 'NO_TRADE_ANY_VENUE', dates: quiet.slice().reverse().concat(['2026-02-30']) } } };
  assert.deepEqual(EAI.noTradeDates(prov), quiet, 'sortiert, ungueltige Tage fallen weg');
  assert.deepEqual(EAI.noTradeDates({ provenance: { noTrade: { kind: 'ANDERS', dates: quiet } } }), [], 'nur NO_TRADE_ANY_VENUE');
  assert.deepEqual(EAI.noTradeDates({}), []);
  const v = EQ.assess({ points, sessions, noTradeDates: EAI.noTradeDates(prov) });
  assert.equal(v.eligible, true, JSON.stringify(v.reasons));
  assert.equal(v.metrics.missing, 0);
  assert.equal(v.metrics.longestGap, 0);
  assert.equal(v.metrics.noTradeInWindow, 7);
  assert.equal(v.metrics.windowObserved, 253);
  // Ein Tag mit Schluss bleibt beobachtet, auch wenn er zusaetzlich als kein Handel gefuehrt wird (wie core: !have.has(d)).
  assert.equal(EQ.assess({ points: full, sessions, noTradeDates: [sessions[280]] }).metrics.noTradeInWindow, 0);
});

test('EQ-18 · Am Ersatzplatz bestaetigte Bewegung (CONFIRMED_MARKET_MOVE) sperrt nicht; jede andere bleibt UNRESOLVED_PRICE_JUMP', () => {
  const sessions = weekdays(300), points = series(sessions).map(([d, c], i) => [d, i >= 280 ? Math.round(c * 1.9 * 100) / 100 : c]);
  const blocked = EQ.assess({ points, sessions });
  assert.deepEqual(blocked.reasons.map((r) => r.code), ['UNRESOLVED_PRICE_JUMP']);
  const prov = { provenance: { priceJumps: { events: [{ date: sessions[280], factor: 1.9, verdict: 'CONFIRMED_MARKET_MOVE', venue: 'XFRA' },
    { date: sessions[100], factor: 2, verdict: 'UNRESOLVED' }] } } };
  assert.deepEqual(EAI.confirmedMoveDates(prov), [sessions[280]], 'nur CONFIRMED_MARKET_MOVE');
  const ok = EQ.assess({ points, sessions, confirmedMoveDates: EAI.confirmedMoveDates(prov) });
  assert.equal(ok.eligible, true, JSON.stringify(ok.reasons));
  assert.deepEqual(ok.metrics.jumps, []);
  assert.deepEqual(ok.metrics.confirmedMoves, [sessions[280]]);
  // Bestaetigung an einem anderen Tag hilft nicht.
  assert.equal(EQ.assess({ points, sessions, confirmedMoveDates: [sessions[279]] }).reasons[0].code, 'UNRESOLVED_PRICE_JUMP');
});

test('EQ-19 · Marketstack-Splits (MARKETSTACK_EOD_SPLIT_FACTOR) liest splitFactorByDate wie die Fiscal-Ableitung', () => {
  const Adj = require('../../core/europe-price-adjustment.js');
  const sessions = weekdays(300), points = series(sessions).map(([d, c], i) => [d, i >= 280 ? Math.round(c / 4 * 100) / 100 : c]);
  const actions = { version: Adj.VERSION, method: Adj.MARKETSTACK_METHOD, events: [{ date: sessions[280], kind: 'SPLIT', splitFactor: 4, ratio: '4:1' }] };
  assert.equal(Adj.MARKETSTACK_METHOD, 'MARKETSTACK_EOD_SPLIT_FACTOR');
  assert.equal(Adj.valid(actions), true);
  assert.equal(EQ.barsFrom(points, actions, false)[280].splitFactor, 4);
  assert.equal(EQ.assess({ points, sessions, corporateActions: actions }).eligible, true);
  // Bereinigt die Seite schon (europe-market-data, splitAdjusted), kommt kein zweiter Faktor dazu.
  const adjusted = Adj.adjust(points, null, actions);
  assert.equal(adjusted.splits, 1);
  assert.equal(EQ.assess({ points: adjusted.points, sessions, corporateActions: actions, alreadyAdjusted: true }).eligible, true);
  assert.equal(EQ.barsFrom(adjusted.points, actions, true)[280].splitFactor, 1);
});

test('EQ-20 · Erzeuger liest den Fiscal-Schluss (FISCAL_ADJUSTED_CLOSE) als schon bereinigt, Regeln aus core', async () => {
  const { SERIES_BASES } = await import('../../scripts/quant/build-europe-quant.mjs');
  assert.deepEqual([...SERIES_BASES], ['RAW_UNADJUSTED', 'FISCAL_ADJUSTED_CLOSE']);
  const src = readFileSync(new URL('../../scripts/quant/build-europe-quant.mjs', import.meta.url), 'utf8');
  assert.match(src, /alreadyAdjusted = !!res\.data\.splitAdjusted \|\| res\.data\.basis === "FISCAL_ADJUSTED_CLOSE"/);
  assert.match(src, /noTradeDates: AnalysisInput\.noTradeDates\(raw\), confirmedMoveDates: AnalysisInput\.confirmedMoveDates\(raw\)/);
  assert.equal(EQ.VERSION, 'europe-quant-2.1.0');
});

test("Rangliste „Alle“: neben dem gemeinsamen Platz steht der Platz der eigenen Region (wie auf der Aktienseite)", () => {
  const src = readFileSync(new URL("../app/page-ranking.js", import.meta.url), "utf8");
  const body = /function regionPlace\(tag, region, r\) \{[^\n]*\}/.exec(src);
  assert.ok(body, "regionPlace fehlt");
  const f = new Function("esc", "de", "europe", body[0] + "; return regionPlace;")(String, (n) => n.toLocaleString("de-DE"), {});
  assert.equal(f("USA", "USA", { place: 470 }), "USA · Platz 470");
  assert.equal(f("DE", "Europa", { place: 225 }), "DE · Platz 225 in Europa");
  assert.equal(f("DE", "Europa", { place: null }), "DE");
});
