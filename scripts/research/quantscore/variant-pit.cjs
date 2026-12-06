#!/usr/bin/env node
'use strict';
// Quant-Varianten auf neu gebauten PIT-Dokumenten (22.11.2026, Owner „Ok“ zum Plan nach Backtest 2.0 Stufe 3).
// Forschung, nicht zertifiziert. Protokoll: docs/research/backtest2/PROTOKOLL.md §4c (vor dem ersten Lauf festgelegt).
//
// Frage: Trennt ein Gesamtscore mit mehr Gewicht auf Momentum und Profitabilitaet die kuenftigen Gewinner mindestens so gut
// wie die heutigen Gewichte? Gleiche Titel, gleiche Faktor-Scores (V10-Rekonstruktion der Produkt-Faktoren, Bausteine wie
// registriert), nur die Gewichtung des Gesamtscores aendert sich:
//   live   heutige Faktorgewichte (ohne Revisionen, renormiert): Q .10 G .15 V .15 P .15 M .25 R .05
//   tilt   behutsam: Q .10 G .05 V .05 P .30 M .45 R .05
//   mp     Momentum .50 + Profitabilitaet .50
//   mgpa   Momentum .50 + Bruttogewinn je Bilanzsumme .50 (Baustein grossProfitabilityTtm; Hypothese B der Stufe 3)
// Ergebnis je Variante und Horizont (3 und 12 Monate): IC, Q5-Q1, Rendite des oberen Fuenftels und dessen Abstand zu SPY
// (Kursrendite, Einstieg einen Balken spaeter); gepaarte Differenzen gegen live mit Newey-West-t und Holm.
// Dazu Vorher/Nachher am letzten Stichtag: Rangkorrelation live gegen Variante und Ueberlappung der oberen 10 %.
// Satz monitor (06.12.2026, Halbjahresprüfung nach docs/quant/MODELLPFLEGE.md): Einzelfaktoren rollierend und Marktlage-Gewichte.
// Usage: node scripts/research/quantscore/variant-pit.cjs --docs <dir mit <cik>.json.gz aus pit_docs.py> --out <file.json> [--set gewichte|monitor] [--loader-options '<json>']
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib');
const F = require('../../quant/v10/factor/common.cjs'), X = require('../../quant/v10/factor/factors.cjs');
const { docAt } = require('../../quant/v10/factor/panel.cjs');
const Q = require('../../quant/research/quality-margin-compare.cjs');
const FE = require(F.ROOT + '/quant/engines/factor-evidence.js');

const HORIZONS = [13, 52];
const VARIANTS = Object.freeze({
  live: { quality: 0.10, growth: 0.15, value: 0.15, profitability: 0.15, momentum: 0.25, risk: 0.05 },
  tilt: { quality: 0.10, growth: 0.05, value: 0.05, profitability: 0.30, momentum: 0.45, risk: 0.05 },
  mp: { momentum: 0.5, profitability: 0.5 },
  mgpa: { momentum: 0.5, gpa: 0.5 },
});
const COMPARISONS = [['tilt', 'live'], ['mp', 'live'], ['mgpa', 'live']];

/* Satz „monitor“ (06.12.2026, docs/quant/MODELLPFLEGE.md, PROTOKOLL §4t): tilt = heutige Gewichte quant-v2.5.0 ohne Revisionen;
   regime = marktlageabhängig (Abschwung: SPY unter seiner 40-Wochen-Linie am Stichtag -> defensive Gewichte, sonst tilt);
   dazu jeder Faktor allein (Faktor-Monitor: rollierender IC und oberes Fünftel gegen SPY je Halbjahresprüfung). */
const DEFENSIVE = Object.freeze({ quality: 0.25, growth: 0.05, value: 0.15, profitability: 0.25, momentum: 0.10, risk: 0.20 });
const FACTOR_IDS = ['quality', 'growth', 'value', 'profitability', 'momentum', 'risk'];
const SETS = Object.freeze({
  gewichte: { variants: VARIANTS, comparisons: COMPARISONS, base: 'live' },
  monitor: {
    variants: { tilt: VARIANTS.tilt, regime: (ctx) => (ctx.down ? DEFENSIVE : VARIANTS.tilt), ...Object.fromEntries(FACTOR_IDS.map(f => [f, { [f]: 1 }])) },
    comparisons: [['regime', 'tilt']], base: 'tilt',
  },
});
function arg(name) { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : null; }
const mean = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;

/** Gesamtscore einer Variante aus Faktor-Scores (und dem gpa-Perzentil); null, wenn ein benoetigter Teil fehlt. */
function composite(weights, s) {
  let sw = 0, sv = 0;
  for (const [k, w] of Object.entries(weights)) { const v = s[k]; if (!X.finite(v)) return null; sw += w; sv += w * v; }
  return sv / sw;
}

/** Je Stichtag: Faktor-Scores (V10), gpa-Perzentil, Gesamtscores aller Varianten; nur Titel mit allen Varianten. */
function scoreDate(rows, variants = VARIANTS, ctx = {}) {
  const scores = X.scoreCrossSection(rows);
  const raw = rows.map(r => (r.template ? null : (X.finite(r.raws.grossProfitabilityTtm) ? r.raws.grossProfitabilityTtm : null)));
  const b = FE.winsorBounds(raw), gp = raw.filter(v => v !== null).length >= X.UNIVERSE_MIN ? FE.midrankPercentiles(raw.map(v => (v === null ? null : FE.clamp(v, b))), 'higher') : rows.map(() => null);
  const out = [];
  rows.forEach((r, k) => {
    const s = { ...scores[k], gpa: gp[k] };
    if (!X.finite(s.composite)) return; // wie das Produkt: Gesamtscore nur mit allen sechs Faktoren
    const v = Object.fromEntries(Object.entries(variants).map(([n, w]) => [n, composite(typeof w === 'function' ? w(ctx) : w, s)]));
    if (Object.values(v).every(X.finite)) out.push({ id: r.id, ...v });
  });
  return out;
}

function buildDates(frame, docsDir, variants = VARIANTS) {
  const rankIndex = new Map(frame.rankDates.map((d, k) => [d, k]));
  const issuerListings = new Map([...frame.ciks].map(([c, ids]) => [c, ids.length]));
  const perDate = frame.rankDates.map(() => []);
  const counts = { listings: 0, rows: 0, noDoc: 0, docAfterCutoff: 0 };
  const byCik = new Map();
  for (const l of frame.listings) { const k = l.cik || null; if (!k) continue; if (!byCik.has(k)) byCik.set(k, []); byCik.get(k).push(l); }
  for (const [cik, listings] of byCik) {
    const p = path.join(docsDir, cik + '.json.gz');
    const versions = fs.existsSync(p) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(p))).versions : null;
    for (const l of listings) {
      counts.listings++;
      const dates = l.points.map(x => x[0]), closes = l.points.map(x => x[1]);
      const factors = X.weeklySplitFactors(dates, l.splits), template = X.needsIndustryTemplate(l.sic4);
      dates.forEach((t, i) => {
        const r = rankIndex.get(t); if (r === undefined) return;
        const cutoff = F.dayBefore(t), raws = X.priceComponents(dates, closes, i, frame.spyMap);
        const v = versions ? docAt(versions, t) : null;
        if (!v) { counts.noDoc++; return; }
        if (v.asOf > cutoff) { counts.docAfterCutoff++; return; }
        const mc = X.marketCapAt({ doc: v.doc, cutoff, dates, closes, factors, i, issuerListings: issuerListings.get(cik) || 1 });
        const f = X.fundamentalComponents(v.doc, cutoff, mc.value);
        if (f) Object.assign(raws, f.raws);
        counts.rows++;
        perDate[r].push({ id: l.securityId, template, raws });
      });
    }
  }
  const down = spyDown(frame);
  return { dates: frame.rankDates.map((d, r) => ({ date: d, down: down.get(d) === true, rows: scoreDate(perDate[r].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)), variants, { down: down.get(d) === true }) })), counts };
}

/** Marktlage je Stichtag: Abschwung, wenn SPY unter dem Mittel seiner letzten 40 Wochenschlüsse liegt (nur Daten bis zum Stichtag). */
function spyDown(frame) {
  const out = new Map(), win = [];
  let sum = 0;
  for (const d of frame.calendar) {
    const c = frame.spyMap.get(d); if (!X.finite(c)) continue;
    win.push(c); sum += c; if (win.length > 40) sum -= win.shift();
    if (win.length === 40) out.set(d, c < sum / 40);
  }
  return out;
}

/** Spearman zweier gleich langer Wertlisten (Durchschnittsraenge). */
function spearman(a, b) {
  const rank = v => { const o = v.map((x, i) => [x, i]).sort((p, q) => p[0] - q[0]), r = new Array(v.length); for (let i = 0; i < o.length;) { let j = i; while (j + 1 < o.length && o[j + 1][0] === o[i][0]) j++; for (let k = i; k <= j; k++) r[o[k][1]] = (i + j) / 2; i = j + 1; } return r; };
  const ra = rank(a), rb = rank(b), ma = mean(ra), mb = mean(rb);
  let n = 0, da = 0, db = 0; for (let i = 0; i < ra.length; i++) { n += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
  return n / Math.sqrt(da * db);
}

/** Vorher/Nachher am letzten Stichtag mit Werten. */
function beforeAfter(scored, base = 'live', names = Object.keys(VARIANTS)) {
  const last = scored.filter(d => d.rows.length).at(-1); if (!last) return null;
  const top = (n) => new Set(last.rows.slice().sort((a, b) => b[n] - a[n]).slice(0, Math.max(1, Math.floor(last.rows.length / 10))).map(r => r.id));
  const live = top(base);
  return { date: last.date, titles: last.rows.length, base, variants: Object.fromEntries(names.filter(n => n !== base).map(n => {
    const t = top(n); return [n, { spearmanVsLive: spearman(last.rows.map(r => r[base]), last.rows.map(r => r[n])), top10Overlap: [...t].filter(x => live.has(x)).length / t.size }];
  })) };
}

/** Rendite des oberen Fuenftels minus SPY je Stichtag (gleicher Einstieg einen Balken spaeter). */
function q5VsSpy(per, frame, spy, names) {
  const idx = new Map(frame.calendar.map((d, k) => [d, k])), close = new Map(spy.bars.map(b => [b.date, b.close]));
  const out = {}, byDate = {};
  for (const h of HORIZONS) for (const n of names) {
    const vals = [], m = new Map();
    for (const [d, x] of per[n + ':' + h]) {
      const k = idx.get(d), a = close.get(frame.calendar[k + 1]), b = close.get(frame.calendar[k + 1 + h]);
      if (X.finite(x.q5) && X.finite(a) && X.finite(b)) { vals.push(x.q5 - (b / a - 1)); m.set(d, x.q5 - (b / a - 1)); }
    }
    out[n + ':' + h] = { n: vals.length, mean: mean(vals), positiveShare: vals.length ? vals.filter(v => v > 0).length / vals.length : null };
    byDate[n + ':' + h] = m;
  }
  Object.defineProperty(out, 'byDate', { value: byDate, enumerable: false });
  return out;
}

/* Halbjahresprüfung (docs/quant/MODELLPFLEGE.md): Stichtage 30.06. und 31.12. Eine Prüfung am Tag R kennt nur Signale, deren
   12-Monats-Ergebnis bis R feststeht (Signaldatum <= R - 12 Monate). Je Faktor: mittlerer IC und oberes Fünftel − SPY über die
   letzten 12, 24 und 36 Monate dieser Signale, dazu das Langfristmittel aller bis dahin bekannten Signale. Regel:
     Alarm        IC über 24 Monate < 0
     Signal ab    IC über 36 Monate < 0 in zwei Prüfungen hintereinander -> Gewicht höchstens −5 Pp
     Signal auf   IC über 36 Monate der höchste aller Faktoren UND über dem eigenen Langfristmittel, zwei Prüfungen
                  hintereinander -> Gewicht höchstens +5 Pp */
const MONITOR_WINDOWS = [12, 24, 36];
const minusMonths = (d, m) => { const t = new Date(d + 'T00:00:00Z'); t.setUTCMonth(t.getUTCMonth() - m); return t.toISOString().slice(0, 10); };
function reviewDates(first, last) {
  const out = [];
  for (let y = +first.slice(0, 4); y <= +last.slice(0, 4) + 1; y++) for (const md of ['-06-30', '-12-31']) { const d = y + md; if (d >= first && d <= last) out.push(d); }
  return out;
}
function factorMonitor(per, q5, factors = FACTOR_IDS, h = 52, endDate = null) {
  const ic = Object.fromEntries(factors.map(f => [f, [...per[f + ':' + h]].map(([d, x]) => [d, x.ic]).filter(([, v]) => X.finite(v)).sort()]));
  const all = factors.flatMap(f => ic[f].map(x => x[0])).sort();
  if (!all.length) return { reviews: [] };
  const lastKnown = endDate || minusMonths(all.at(-1), -12);
  const reviews = [], prev = {};
  for (const R of reviewDates(minusMonths(all[0], -48), lastKnown)) {
    const known = minusMonths(R, 12), row = { date: R, knownThrough: known, factors: {} };
    for (const f of factors) {
      const k = ic[f].filter(([d]) => d <= known), longRun = mean(k.map(x => x[1]));
      const w = Object.fromEntries(MONITOR_WINDOWS.map(m => { const from = minusMonths(known, m), sel = k.filter(([d]) => d > from); return ['ic' + m, sel.length >= 4 ? mean(sel.map(x => x[1])) : null]; }));
      const qsel = [...(q5[f + ':' + h] || new Map())].filter(([d]) => d <= known && d > minusMonths(known, 36)).map(x => x[1]);
      row.factors[f] = { ...w, icLongRun: longRun, q5MinusSpy36: qsel.length >= 4 ? mean(qsel) : null };
    }
    const best = factors.filter(f => X.finite(row.factors[f].ic36)).sort((a, b) => row.factors[b].ic36 - row.factors[a].ic36)[0];
    for (const f of factors) {
      const x = row.factors[f];
      x.alarm = X.finite(x.ic24) && x.ic24 < 0;
      x.weakNow = X.finite(x.ic36) && x.ic36 < 0;
      x.strongNow = f === best && X.finite(x.ic36) && X.finite(x.icLongRun) && x.ic36 > x.icLongRun;
      x.signal = x.weakNow && prev[f]?.weakNow ? 'AB' : x.strongNow && prev[f]?.strongNow ? 'AUF' : null;
    }
    for (const f of factors) prev[f] = row.factors[f];
    reviews.push(row);
  }
  return { reviews, windows: MONITOR_WINDOWS, horizonBars: h };
}

function run(docsDir, loaderOptions, setName = 'gewichte') {
  const t0 = Date.now(), log = k => process.stderr.write(k + ' ' + Math.round((Date.now() - t0) / 1000) + 's\n');
  const frame = F.buildFrame(loaderOptions), spy = F.spyWeekly(frame.calendar);
  frame.spyMap = new Map(spy.bars.map(b => [b.date, b.close]));
  log('frame');
  const SET = SETS[setName]; if (!SET) throw Error('unbekannter Satz ' + setName + ' (' + Object.keys(SETS).join(', ') + ')');
  const { dates, counts } = buildDates(frame, docsDir, SET.variants);
  log('rows');
  const names = Object.keys(SET.variants);
  const per = Q.perDateOutcomes(dates, names, frame, spy, HORIZONS, log);
  const s = Q.summarize(per, names, HORIZONS, SET.comparisons);
  const q5 = q5VsSpy(per, frame, spy, names);
  const withRows = dates.filter(d => d.rows.length), downShare = withRows.length ? withRows.filter(d => d.down).length / withRows.length : null;
  const titles = dates.map(d => d.rows.length).filter(n => n > 0).sort((a, b) => a - b);
  return {
    schemaVersion: 'quant-variant-pit-1.0.0', label: 'Forschung, nicht zertifiziert', evidenceKind: 'RECONSTRUCTION',
    satz: setName,
    frage: setName === 'monitor' ? 'Faktor-Monitor: Wie gut trennt jeder Faktor allein die kuenftigen Gewinner, je Halbjahresprüfung rollierend? Und trennt ein marktlageabhaengiger Score (regime) mindestens so gut wie die heutigen Gewichte (tilt)?'
      : 'Trennt ein Gesamtscore mit mehr Gewicht auf Momentum und Profitabilitaet die kuenftigen Gewinner mindestens so gut wie die heutigen Gewichte?',
    varianten: Object.fromEntries(Object.entries(SET.variants).map(([n, w]) => [n, typeof w === 'function' ? { aufschwung: w({ down: false }), abschwung: w({ down: true }) } : w])),
    abschwungAnteil: downShare, population: { rankDates: titles.length, titelJeStichtagMedian: titles[Math.floor(titles.length / 2)] || 0, ...counts },
    returnBasis: 'PRICE_RETURN', buckets: 5, ...s, q5MinusSpy: q5, vorherNachher: beforeAfter(dates, SET.base, names),
    monitor: setName === 'monitor' ? factorMonitor(per, q5.byDate) : undefined,
    grenzen: 'Rueckblickend auf heutigen Survivors (bedingte Population), Kursrendite ohne Kosten; Faktor-Bausteine der V10-Rekonstruktion; keine Revisionen.',
    input: { masterHash: frame.masterHash, loaderOptions }, certificationStatus: 'NOT_CERTIFIED', seconds: Math.round((Date.now() - t0) / 1000)
  };
}

function report(r) {
  const f = (x, d = 4) => (X.finite(x) ? x.toFixed(d) : '–'), f2 = (x) => (X.finite(x) ? x.toFixed(3) : '–');
  const L = [(r.satz === 'monitor' ? '# Faktor-Monitor und Marktlage-Gewichte auf PIT-Dokumenten' : '# Quant-Varianten auf PIT-Dokumenten') + ' (Forschung, nicht zertifiziert)', '', r.frage, '',
    `Stichtage ${r.population.rankDates}, Titel je Stichtag im Median ${r.population.titelJeStichtagMedian}; ${r.grenzen}`, ''];
  for (const row of r.table) {
    L.push(`## ${row.horizonMonths} Monate (${row.first} bis ${row.last}, ${row.dates} Stichtage)`, '', '| Variante | IC | t | Q5−Q1 | oberes Fünftel | oberes Fünftel − SPY | Anteil vor SPY |', '|---|---|---|---|---|---|---|');
    for (const [n, v] of Object.entries(row.varianten)) { const q = r.q5MinusSpy[n + ':' + row.horizonBars]; L.push(`| ${n} | ${f(v.ic.mean)} | ${f(v.ic.t, 2)} | ${f(v.spread.mean)} | ${f(v.q5)} | ${f(q.mean)} | ${f(q.positiveShare, 2)} |`); }
    L.push('', '| Vergleich | Δ IC | t | Holm | Δ Q5−Q1 | t | Holm |', '|---|---|---|---|---|---|---|');
    for (const c of row.vergleiche) L.push(`| ${c.a} − ${c.b} | ${f(c.ic.mean)} | ${f(c.ic.t, 2)} | ${f(c.ic.holm, 3)} | ${f(c.spread.mean)} | ${f(c.spread.t, 2)} | ${f(c.spread.holm, 3)} |`);
    L.push('');
  }
  if (X.finite(r.abschwungAnteil)) L.push(`Anteil der Stichtage im Abschwung (SPY unter 40-Wochen-Linie): ${(r.abschwungAnteil * 100).toFixed(1)} %`, '');
  if (r.monitor && r.monitor.reviews.length) {
    const fac = Object.keys(r.monitor.reviews[0].factors);
    L.push('## Faktor-Monitor: Halbjahresprüfungen (IC über 12 Monate Horizont; 24 / 36 Monate rollierend; Langfristmittel)', '',
      '| Prüfung | ' + fac.join(' | ') + ' |', '|---|' + fac.map(() => '---').join('|') + '|');
    for (const rv of r.monitor.reviews) L.push(`| ${rv.date} | ` + fac.map(f => { const x = rv.factors[f]; return `${f2(x.ic24)} / ${f2(x.ic36)} / ${f2(x.icLongRun)}${x.alarm ? ' ⚠' : ''}${x.signal ? ' **' + x.signal + '**' : ''}`; }).join(' | ') + ' |');
    const lr = r.monitor.reviews.at(-1);
    L.push('', `Letzte Prüfung ${lr.date} (Ergebnisse bekannt bis ${lr.knownThrough}): ` + fac.map(f => `${f} ${lr.factors[f].signal || (lr.factors[f].alarm ? 'Alarm' : 'unverändert')}`).join(', '), '',
      '⚠ Alarm = IC über 24 Monate < 0. AB/AUF = Signal nach der Regel (zwei Prüfungen in Folge); höchstens ±5 Pp je Prüfung, Änderung nur als neue Version mit Vorher/Nachher.', '');
  }
  if (r.vorherNachher) { L.push(`## Vorher/Nachher am ${r.vorherNachher.date} (${r.vorherNachher.titles} Titel, Basis ${r.vorherNachher.base || 'live'})`, '', '| Variante | Rangkorrelation zur Basis | Überlappung obere 10 % |', '|---|---|---|');
    for (const [n, v] of Object.entries(r.vorherNachher.variants)) L.push(`| ${n} | ${f(v.spearmanVsLive, 3)} | ${f(v.top10Overlap, 2)} |`); }
  return L.join('\n') + '\n';
}

function main() {
  const docsDir = arg('--docs'), out = arg('--out');
  if (!docsDir || !out) throw Error('usage: --docs <dir> --out <file.json> [--loader-options <json>]');
  const r = run(path.resolve(docsDir), F.parseLoaderOptions(arg('--loader-options')), arg('--set') || 'gewichte');
  fs.mkdirSync(path.dirname(path.resolve(out)), { recursive: true });
  fs.writeFileSync(out, JSON.stringify(r, null, 1) + '\n');
  fs.writeFileSync(path.join(path.dirname(path.resolve(out)), r.satz === 'monitor' ? 'FAKTOR-MONITOR.md' : 'QUANT-VARIANTEN.md'), report(r));
  console.log(report(r));
}
if (require.main === module) main();
module.exports = { VARIANTS, COMPARISONS, SETS, DEFENSIVE, FACTOR_IDS, composite, scoreDate, spearman, beforeAfter, factorMonitor, reviewDates, spyDown, report };
