#!/usr/bin/env node
'use strict';
// Strategie-Labor: verdichtetes Panel für Backtests auf Abruf (quant/engines/strategy-lab.js). Forschung, nicht zertifiziert.
//
//   node scripts/quant/portfolio/build-strategy-lab-panel.cjs --out FILE.bin.gz|FILE.json [--work-dir DIR --delisted-dir DIR --delisted-raw-dir DIR]
//        [--fundamentals DIR] [--window 2010-01-01,2026-12-31] [--summary FILE]
//   node scripts/quant/portfolio/build-strategy-lab-panel.cjs --current quant/data/product/strategy-lab-v1.json
//        nur die Ränge von heute aus den veröffentlichten Dateien, ohne jede Rendite (Faktor-Mischer, öffentlich)
//
// Kurse, SEC-Bündel und delistete Ketten kommen unverändert aus model-portfolios.cjs#buildPanel, Faktoren aus
// portfolio-pit-factors.cjs (Point-in-Time), Liquidität und Spread aus portfolio-construction.cjs.
// Ausgabe enthält keine Kurse: nur Querschnittsränge, Monatserträge (auf 0,02 % gerundet) und Spreadklassen.
// Titel, die nicht im veröffentlichten Produktuniversum stehen (delistete Ketten), erscheinen ohne Kürzel.
const fs = require('node:fs'), path = require('node:path'), zlib = require('node:zlib'), crypto = require('node:crypto');
const ROOT = path.resolve(__dirname, '../../..');
const MP = require('./model-portfolios.cjs');
const BT = require(path.join(ROOT, 'quant/engines/portfolio-backtest.cjs'));
const C = require(path.join(ROOT, 'quant/engines/portfolio-construction.cjs'));
const F = require(path.join(ROOT, 'quant/engines/portfolio-pit-factors.cjs'));
const PIT = require(path.join(ROOT, 'quant/engines/pit-fundamental-history.js'));
const Lab = require(path.join(ROOT, 'quant/engines/strategy-lab.js'));
const Identity = require(path.join(ROOT, 'core/identity.js'));
const FACTORS = ['momentum', 'quality', 'value', 'growth', 'profitability', 'risk', 'dividend', 'size'];
const MAX_UNIVERSE = 1500, HISTORY_WEEKS = 52, HOLD_MONTHS = 12, JUMP = 5, MIN_ELIGIBLE = 300, MAX_VALUE_TO_SIZE = 100;
// In Dollar berichtende ADRs, deren Aktienzahl nachweislich nicht zum Papier passt (1 ADS BeOne = 13 Aktien).
const ADR_UNITS = new Set(['ref_ONC']);
// Börsennotierte Anleihen, die im Stamm als Aktie stehen (CCZ = Comcast-Schuldverschreibung).
const NOT_EQUITY = new Set(['ref_CCZ']);

// Entscheidungs-/Ausführungswochen: letzte Woche e je Monat, Entscheidung e−1. Nur Monate, deren Ende der Kalender belegt.
function schedule(calendar, window) {
  const out = [];
  for (let e = 1; e < calendar.length; e++) {
    const d = calendar[e];
    if (d < window[0] || d > window[1]) continue;
    const next = calendar[e + 1];
    const monthDone = next ? next.slice(0, 7) !== d.slice(0, 7) : new Date(Date.parse(d) + 7 * 86400000).toISOString().slice(0, 7) !== d.slice(0, 7);
    if (monthDone) out.push(e);
  }
  return out;
}
const nextMonth = d => { const y = Number(d.slice(0, 4)), m = Number(d.slice(5, 7)); return m === 12 ? (y + 1) + '-01' : y + '-' + String(m + 1).padStart(2, '0'); };

// Ertrag von Woche e bis e2. Delistung: letzter Schluss × Endwertannahme (portfolio-backtest DEFAULTS). Ein Sprung auf das
// Fünffache in einer Woche (DQ-K5, meist unbereinigter Reverse-Split) wird nicht gutgeschrieben, ein Absturz zählt voll.
function periodReturn(s, e, e2, lastObs, jump = JUMP) {
  const a = s.adj;
  if (!(a[e] > 0)) return 0; // zur Ausführung kein Kurs: nicht gekauft, bleibt Geld
  const term = s.terminal && s.terminal.lastIdx < e2 ? s.terminal.lastIdx : lastObs < e2 ? lastObs : null;
  const end = term === null ? e2 : term;
  let prev = a[e], v = a[e], skip = 1;
  for (let t = e + 1; t <= end; t++) { if (!(a[t] > 0)) continue; if (a[t] / prev >= jump) skip *= a[t] / prev; prev = a[t]; v = a[t]; }
  const g = v / a[e] / skip;
  const rec = term === null ? 1 : BT.DEFAULTS.terminalRecovery[s.terminal && s.terminal.lastIdx === term ? s.terminal.kind : 'SERIES_END'];
  return g * rec - 1;
}

const MONEY = ['revenue', 'net_income', 'total_assets', 'stockholders_equity'];
// Nur Berichte in US-Dollar nach US-GAAP: bei ADRs passt die Aktienzahl nicht zum Kurs (Verhältnis unbekannt), bei Fremdwährung
// der Gewinn nicht zum Börsenwert. Eine Aktienzahl, die um mehr als das Dreifache von der verwässerten Zahl desselben
// Geschäftsjahres abweicht (Tausender-Fehler in der Meldung), wird durch diese ersetzt.
function cleanBundle(b) {
  if (!b || !b.annual) return null;
  if (MONEY.some(m => b.units && b.units[m] && b.units[m] !== 'USD')) return null;
  if (MONEY.some(m => ((b.conceptsUsed || {})[m] || []).some(c => c.startsWith('ifrs')))) return null;
  const sh = b.annual.shares_outstanding, di = new Map((b.annual.diluted_weighted_average_shares || []).map(r => [r[0], r[3]]));
  const rows = (sh || []).map(r => { const d = di.get(r[0]), q = d > 0 ? r[3] / d : 1; return q > 3 || q < 1 / 3 ? [...r.slice(0, 3), d, ...r.slice(4)] : r; });
  // Ohne gemeldeten Bestand (mehrere Aktienklassen, z. B. Meta, Mastercard) zählt die verwässerte Zahl desselben Jahres.
  const have = new Set(rows.map(r => r[0]));
  for (const r of b.annual.diluted_weighted_average_shares || []) if (!have.has(r[0]) && r[3] > 0) rows.push(r);
  if (!rows.length) return b;
  return { ...b, annual: { ...b.annual, shares_outstanding: rows } };
}
// Split zwischen letzter Meldung und Stichtag: die gemeldete Aktienzahl ist noch die alte. Faktor aus Roh- und Stufenkurs.
function splitSince(s, cal, filed, d) {
  let lo = 0, hi = d; while (lo < hi) { const m = (lo + hi) >> 1; if (cal[m] < filed) lo = m + 1; else hi = m; }
  const q = s.raw[lo] / s.adj[lo] / (s.raw[d] / s.adj[d]);
  return q > 1.3 || q < 0.75 ? q : 1;
}
function prepare(panel) {
  return panel.securities.map(s => { let first = s.adj.findIndex(x => x > 0), last = s.adj.length - 1; while (last >= 0 && !(s.adj[last] > 0)) last--;
    const jumps = []; let prev = null; for (let t = first; t <= last && t >= 0; t++) { if (!(s.adj[t] > 0)) continue; if (prev && (s.adj[t] / prev >= JUMP || s.adj[t] / prev <= 1 / JUMP)) jumps.push(t); prev = s.adj[t]; }
    return { first, last, jumps, seen: -99, bundle: cleanBundle(s.bundle) }; });
}
// Handelbare Titel der Woche d, nach Börsenwert, mit Querschnittsrängen. Liest nur Kurse bis d und Meldungen vor d.
function snapshot(panel, meta, d, counts, minWeeks = HISTORY_WEEKS) {
  const cal = panel.calendar, secs = panel.securities, std = C.standardOf({}), date = cal[d], asOf = new Date(Date.parse(date) - 86400000).toISOString().slice(0, 10), rows = [];
  secs.forEach((s, i) => {
    const m = meta[i];
    if (!m.bundle || ADR_UNITS.has(s.id) || NOT_EQUITY.has(s.id) || !(s.adj[d] > 0) || !(s.raw[d] > 0) || d - m.first < minWeeks || (s.terminal && s.terminal.lastIdx < d)) return;
    const filed = PIT.visibleAnnual(m.bundle, 'shares_outstanding', asOf)[0];
    if (!filed) { counts.noMarketCap++; return; }
    const ff = F.fundamentalFactors(m.bundle, date, s.raw[d] * splitSince(s, cal, filed[4], d));
    if (!(ff.marketCap > 0)) { counts.noMarketCap++; return; }
    const liq = { price: s.raw[d], dollarVolume: s.dv && s.dv[d] > 0 ? s.dv[d] : undefined, marketCap: ff.marketCap };
    if (!C.liquidity(liq, std).eligible) { counts.illiquid++; return; }
    // ADR in Dollar (ein Papier = viele Aktien): Börsenwert weit über dem, was Umsatz und Eigenkapital tragen, dann unbekannt.
    const base = Math.max(PIT.latest(m.bundle, 'revenue', asOf) || 0, PIT.latest(m.bundle, 'total_assets', asOf) || 0);
    if (ff.marketCap > 1e9 && ff.marketCap > MAX_VALUE_TO_SIZE * base) { counts.implausibleMarketCap++; return; }
    const pf = F.priceFactors(s.adj, d);
    if (m.jumps.some(t => t > d - 53 && t <= d)) { pf.momentum12_1 = null; pf.negVol52 = null; }
    const paid = ff.fundamentalsAsOfEnd ? PIT.visibleAnnual(m.bundle, 'dividends_paid', asOf)[0] : null;
    const y = paid && paid[2] === ff.fundamentalsAsOfEnd && Math.abs(paid[3]) > 0 ? Math.abs(paid[3]) / ff.marketCap : null;
    rows.push({ i, ...pf, ...ff, dividend: y !== null && y < 0.25 ? y : null, size: -ff.marketCap, sector: Math.max(0, Lab.SECTORS.findIndex(x => x[0] === ((s.sectorAt && s.sectorAt[d]) || s.sector))), hs: C.halfSpreadBps(liq).bps, dv: liq.dollarVolume || 0 });
  });
  // Ein Emittent zählt einmal (mehrere Aktienklassen tragen denselben Börsenwert): die meistgehandelte Linie, ohne Umsatzdaten die erste der SEC-Liste.
  const byCik = new Map(), order = r => { const k = (secs[r.i].bundle.securityIds || []).indexOf(secs[r.i].id); return k < 0 ? 1e9 + r.i : k; };
  for (const r of rows) { const c = String(secs[r.i].bundle.cik || secs[r.i].id), o = byCik.get(c); if (o) counts.duplicateIssuer++; if (!o || r.dv > o.dv || (r.dv === o.dv && order(r) < order(o))) byCik.set(c, r); }
  const uniq = [...byCik.values()].sort((x, y) => y.marketCap - x.marketCap || (secs[x.i].id < secs[y.i].id ? -1 : 1)).slice(0, MAX_UNIVERSE);
  const fam = F.familyScores(uniq), pct = Object.fromEntries(FACTORS.map(f => [f, F.percentiles(f === 'dividend' || f === 'size' ? uniq.map(r => r[f]) : fam.map(x => x[f])).map(v => v === null ? null : Math.round(v * 1000) / 10)]));
  return { uniq, pct };
}

function build(panel, opt) {
  const cal = panel.calendar, ends = opt.ends || schedule(cal, opt.window), secs = panel.securities, meta = prepare(panel);
  const ids = new Map(), titles = [], col = { title: [], ret: [], spread: [], sector: [], cap: [], vol: [], factor: Object.fromEntries(FACTORS.map(f => [f, []])) }, periods = [], sets = [], counts = { clipped: 0, duplicateIssuer: 0, noMarketCap: 0, implausibleMarketCap: 0, illiquid: 0 };
  const titleOf = i => { if (!ids.has(i)) { ids.set(i, titles.length); const t = opt.tickerOf(secs[i].id); titles.push([t && !secs[i].terminal ? t : null, secs[i].terminal || meta[i].last < cal.length - 3 ? 1 : 0]); } return ids.get(i); };
  const enc = r => { const x = Math.round((1 + r) * Lab.SCALE); if (x > Lab.OPEN - 1) { counts.clipped++; return Lab.OPEN - 1; } return Math.max(0, x); };
  ends.forEach((e, k) => {
    const d = e - 1, date = cal[d], e2 = ends[k + 1], open = e2 === undefined, { uniq, pct } = snapshot(panel, meta, d, counts, opt.minWeeks);
    const at = col.title.length, now = new Set();
    const push = (i, hs, get, r) => { col.sector.push(r ? r.sector : 0); col.cap.push(r ? Math.max(0, Math.min(Lab.MISSING - 1, Math.round(1000 * Math.log(r.marketCap / 1e6)))) : Lab.MISSING); col.vol.push(r && r.negVol52 < 0 ? Math.min(Lab.MISSING - 1, Math.round(-1e4 * r.negVol52)) : Lab.MISSING); col.title.push(titleOf(i)); col.ret.push(open ? Lab.OPEN : enc(periodReturn(secs[i], e, e2, meta[i].last, opt.jump))); col.spread.push(Math.min(255, hs)); for (const f of FACTORS) { const v = get(f); col.factor[f].push(v === null ? Lab.MISSING : Math.round(v * Lab.RANK)); } };
    uniq.forEach((r, j) => { now.add(r.i); push(r.i, r.hs, f => pct[f][j], r); });
    secs.forEach((s, i) => { const m = meta[i]; if (now.has(i) || k - m.seen >= HOLD_MONTHS || m.seen < 0) return; if (m.last < e || (s.terminal && s.terminal.lastIdx < e) || !(s.adj[e] > 0)) return; push(i, 50, () => null); });
    now.forEach(i => { meta[i].seen = k; }); sets.push([d, now]);
    periods.push({ from: cal[e], to: open ? null : cal[e2], month: nextMonth(cal[e]), decision: date, at, rows: col.title.length - at, eligible: uniq.length, bench: open ? null : panel.benchmark.levels[e2] / panel.benchmark.levels[e] - 1, ...(open ? { open: true } : {}) });
  });
  // Anfang ohne genügend Titel (SEC-Zahlen beginnen um 2010) fällt weg: ein Backtest über zehn Aktien sagt nichts.
  while (periods.length && periods[0].eligible < MIN_ELIGIBLE) periods.shift();
  if (!periods.length) throw Error('NO_PERIOD_WITH_ENOUGH_TITLES');
  const cut = periods[0].at; for (const c of [col.title, col.ret, col.spread, col.sector, col.cap, col.vol, ...Object.values(col.factor)]) c.splice(0, cut); periods.forEach(p => { p.at -= cut; });
  if (titles.length > 65535) throw Error('TOO_MANY_TITLES');
  const tr = panel.basis === 'TOTAL_RETURN', delisted = titles.filter(t => t[1]).length;
  const head = { schemaVersion: Lab.SCHEMA, label: 'Rückrechnung, keine Prognose', certification: 'NOT_CERTIFIED', asOf: periods.at(-1).from, factors: FACTORS, maxUniverse: MAX_UNIVERSE, rows: col.title.length,
    basis: panel.basis, benchmark: tr ? 'S&P 500 (SPY) mit Dividenden' : 'S&P 500 (SPY) ohne Dividenden', includesDelisted: secs.some(s => s.terminal), pitFundamentals: panel.meta.fundamentalsSource === 'PIT_ORIGINAL_FILING',
    terminalRecovery: BT.DEFAULTS.terminalRecovery, counts: { titles: titles.length, delisted, ...counts }, provenance: { datasetHash: panel.provenance.datasetHash, engines: [MP.VERSION, F.VERSION, C.VERSION] }, periods, titles };
  return { head, cols: col, sets, meta };
}
// Dieselbe Auswahlmenge wie das Labor für die Referenz-Engine: nur die Titel der letzten Monatsliste, eine Branche für alle
// (keine Branchengrenze), bereinigte Aktienzahlen. Was danach noch abweicht, liegt an der Rechnung und nicht an den Regeln.
function sameRules(panel, sets, meta) {
  const T = panel.calendar.length;
  return { ...panel, securities: panel.securities.map((s, i) => { const at = Array(T).fill(null); sets.forEach(([d, now], k) => { if (now.has(i)) at.fill('ALLE', d, k + 1 < sets.length ? sets[k + 1][0] : T); }); return { ...s, sector: 'ALLE', sectorAt: at, bundle: meta[i].bundle }; }) };
}

function samePhase(panel, { window, from, to, phase, tickerOf }) {
  const cal = panel.calendar, start = cal.indexOf(from) + phase, end = cal.indexOf(to), ends = [], x = v => Number((100 * v).toFixed(1));
  for (let t = start; t < end; t += BT.DEFAULTS.rebalanceWeeks) ends.push(t + 1);
  if (ends.at(-1) < end) ends.push(end);
  const b = build(panel, { window, ends, minWeeks: BT.DEFAULTS.riskWindowWeeks, jump: Infinity, tickerOf }), p = Lab.decode(Lab.encode(b.head, b.cols));
  const lab = f => { const r = Lab.run(p, { weights: { [f]: 1 }, n: 25, every: 1, universe: MAX_UNIVERSE }), M = r.months, y = (Date.parse(M.at(-1).to) - Date.parse(M[0].from)) / 31557600000; return [x(M.at(-1).nav ** (1 / y) - 1), x(Lab.summarize(r).portfolio.maxDrawdown)]; };
  return { lab, same: sameRules(panel, b.sets, b.meta), cfg: { standard: { maxSectorWeight: 1 }, window: [cal[start], to] } };
}

// Ränge von heute, ohne Rendite und ohne Kurs: letzte Woche, in der mindestens 80 % der Titel einen Schluss haben.
function current(panel, listed) {
  const meta = prepare(panel), secs = panel.securities, n = secs.filter((_, i) => meta[i].last >= panel.calendar.length - 5).length;
  let d = panel.calendar.length - 1; while (d > 0 && secs.filter(s => s.adj[d] > 0).length < 0.8 * n) d--;
  const counts = { noMarketCap: 0, implausibleMarketCap: 0, illiquid: 0, duplicateIssuer: 0 }, { uniq, pct } = snapshot(panel, meta, d, counts), rows = [];
  uniq.forEach((r, j) => { const e = listed.get(secs[r.i].id); if (e) rows.push([e.s, e.n, Math.round(r.marketCap / 1e6), FACTORS.map(f => pct[f][j]), r.sector, r.negVol52 < 0 ? Math.round(-1000 * r.negVol52) / 10 : null]); });
  return { schemaVersion: 'strategy-lab-current-1.0.0', label: 'Rechenmodell, keine Empfehlung', recommendation: false, asOf: panel.calendar[d], currency: 'USD', factors: FACTORS, columns: ['ticker', 'name', 'marketCapMillion', 'ranks', 'sector', 'volatility'], sectors: Lab.SECTORS, rows };
}

function main() {
  const a = { window: ['2010-01-01', '2099-12-31'], keepUnknownSector: true };
  for (let i = 2; i < process.argv.length; i += 2) {
    const k = process.argv[i], v = process.argv[i + 1], key = { '--out': 'out', '--work-dir': 'workDir', '--delisted-dir': 'delistedDir', '--delisted-raw-dir': 'delistedRawDir', '--fundamentals': 'fundamentals', '--window': 'window', '--summary': 'summary', '--current': 'current', '--check': 'check' }[k];
    if (!key || v === undefined) throw Error('UNKNOWN_ARG ' + k);
    a[key] = key === 'window' ? v.split(',') : v;
  }
  if (!a.out && !a.current) throw Error('--out oder --current verlangt');
  if (a.delistedDir && !(a.workDir && a.delistedRawDir)) throw Error('--delisted-dir verlangt --work-dir und --delisted-raw-dir');
  const list = JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(ROOT, 'quant/data/product/universe-list-v1.json.gz')))).entries;
  const listed = new Map(list.map(x => [Identity.securityIdForTicker(x.s), x]));
  if (a.current) {
    const doc = current(MP.buildPanel(a), listed);
    if (doc.rows.length < 1000) throw Error('CURRENT_TOO_FEW_ROWS ' + doc.rows.length);
    fs.mkdirSync(path.dirname(path.resolve(a.current)), { recursive: true }); fs.writeFileSync(a.current, JSON.stringify(doc) + '\n');
    console.log(JSON.stringify({ asOf: doc.asOf, rows: doc.rows.length })); return;
  }
  const panel = MP.buildPanel(a), { head, cols, sets, meta } = build(panel, { window: a.window, tickerOf: id => (listed.get(id) || {}).s || null });
  const raw = Lab.encode(head, cols), gz = zlib.gzipSync(raw, { level: 9, mtime: 0 });
  Lab.decode(raw); // Gegenprobe
  fs.mkdirSync(path.dirname(path.resolve(a.out)), { recursive: true }); fs.writeFileSync(a.out, /\.json$/.test(a.out) ? JSON.stringify({ state: 'OK', schemaVersion: 'strategy-lab-package-1.0.0', label: head.label, certification: head.certification, asOf: head.asOf, gzip: gz.toString('base64') }) : gz);
  const { periods, titles, ...rest } = head, sum = { ...rest, periodCount: periods.length, first: periods[0].from, last: periods.at(-1).from, eligible: [periods[0].eligible, periods.at(-1).eligible], bytes: gz.length, sha256: crypto.createHash('sha256').update(raw).digest('hex') };
  if (a.summary) fs.writeFileSync(a.summary, JSON.stringify(sum, null, 1));
  console.log(JSON.stringify(sum));
  // Gegenprobe (Forschung, nicht zertifiziert): dieselbe Familie mit der Referenz-Engine portfolio-backtest.cjs (Wochenbasis,
  // Branchen- und Gewichtsgrenzen, ganzes Universum). Gleich müssen die Zahlen nicht sein, nur in derselben Größenordnung.
  // `gleicherTakt` rechnet beide auf derselben Auswahl, ohne Branchengrenze, mit 104 Wochen Mindesthistorie und im selben
  // Vier-Wochen-Takt, je Startwoche [Ertrag, Rückgang]: Was dann noch abweicht, liegt an der Rechnung und nicht an den Regeln.
  if (a.check) {
    const p = Lab.decode(raw), from = periods[0].from, to = periods.at(-1).from, x = v => Number((100 * v).toFixed(1)), phases = [0, 1, 2, 3].map(k => samePhase(panel, { window: a.window, from, to, phase: k, tickerOf: () => null }));
    for (const f of a.check.split(',')) {
      const own = o => { const s = Lab.summarize(Lab.run(p, { weights: { [f]: 1 }, n: 25, every: 1, universe: MAX_UNIVERSE, ...o })); return { cagr: x(s.portfolio.cagr), maxDrawdown: x(s.portfolio.maxDrawdown), benchmark: x(s.benchmark.cagr), equal: x(s.equal.cagr) }; };
      const ref = q => { const r = BT.runModelPortfolio(q.panel, { profileId: 'check-' + f, profileFamilies: [f], weighting: 'EQUAL', window: [from, to], ...q.cfg }), m = r.metrics && (r.metrics.portfolio || r.metrics) || {}; return { state: r.state, cagr: m.cagr === undefined ? null : x(m.cagr), maxDrawdown: m.maxDrawdown === undefined ? null : x(m.maxDrawdown) }; };
      console.log('GEGENPROBE ' + f + ' ' + JSON.stringify({ labor: own({}), ohneDelistete: own({ survivorsOnly: true }), referenz: ref({ panel }), gleicherTakt: phases.map(q => ({ labor: q.lab(f), ...(({ cagr, maxDrawdown }) => ({ referenz: [cagr, maxDrawdown] }))(ref({ panel: q.same, cfg: q.cfg })) })) }));
    }
    // Branchenvergleich: vier vorab festgelegte Regeln (die Vorlagen der Seite), sonst gleiche Einstellungen. Nichts wird nach dem Ergebnis ausgewählt.
    for (const r of sectorCheck(p)) console.log('BRANCHEN ' + JSON.stringify(r));
  }
}
const SECTOR_RULES = { ausgewogen: { momentum: 5, quality: 5, profitability: 5, value: 5, growth: 5, risk: 5 }, momentumQualitaet: { momentum: 8, quality: 5, profitability: 3 }, guenstigSolide: { value: 8, quality: 5, risk: 3 }, dividende: { dividend: 8, quality: 4, risk: 4 } };
function sectorCheck(p) {
  const x = v => Number((100 * v).toFixed(1));
  return Object.entries(SECTOR_RULES).map(([regel, weights]) => {
    const one = o => { const s = Lab.summarize(Lab.run(p, { weights, n: 20, every: 3, universe: 1000, ...o })); return { cagr: x(s.portfolio.cagr), maxDrawdown: x(s.portfolio.maxDrawdown), benchmark: x(s.benchmark.cagr) }; };
    return { regel, ohne: one({}), neutral: one({ neutral: 1 }), grenze25: one({ maxSector: 25 }), neutralUndGrenze: one({ neutral: 1, maxSector: 25 }) };
  });
}
if (require.main === module) main();
module.exports = { SECTOR_RULES, sectorCheck, build, sameRules, samePhase, current, snapshot, prepare, cleanBundle, splitSince, schedule, periodReturn, FACTORS, MAX_UNIVERSE };
