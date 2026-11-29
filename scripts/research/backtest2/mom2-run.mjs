#!/usr/bin/env node
/**
 * Backtest 2.0 – Forschungsplan 29.11.2026: Lauf der Urteilszellen T1-T3 und der Kontrollen. Forschung, nicht zertifiziert.
 * Signale: scripts/research/backtest2/mom2.mjs. Vorregistrierung: docs/research/backtest2/PROTOKOLL.md §4g und
 * docs/research/backtest2/mom2-protocol.json (eingefrorene Regeln; ohne sie verweigert der Final-Modus).
 *
 *   node scripts/research/backtest2/mom2-run.mjs --mode smoke|final --work-dir D --delisted-dir D --delisted-raw-dir D \
 *        --fundamentals D --french-zip F-F_Research_Data_Factors_CSV.zip --out DIR [--protocol FILE]
 *
 * smoke  laedt Kurse nur bis 2021-12-31 (Trainingszeitraum) und gibt NUR Diagnosen aus: Abdeckung je Signal und Jahr,
 *        Umschlag, Anteil spaeter delisteter Titel im Universum. Keine Rendite-, Sharpe- oder Ueberschusszahlen.
 * final  genau EIN Lauf ueber 2010-01 bis zum Protokollende; verweigert, wenn das Protokoll fehlt, sein sha256 nicht
 *        stimmt oder unter docs/research/backtest2/holdout-receipts/ schon ein Verbrauchsbeleg fuer diese Studie liegt.
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { loadMarket, loadBenchmarks } from './data.mjs';
import { setCostBase, sideBps } from './engine.mjs';
import { forwardReturn, monthEnds, fundamentalFeatures, UNIVERSE, START_YEAR } from './merkmale.mjs';
import { valueAt } from './search.mjs';
import { unzipFirst, firstMonthlyBlock } from '../longrun/french.mjs';
import * as M from './mom2.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
const PIT = require(path.join(ROOT, 'quant/engines/pit-fundamental-history.js'));
export const RUN_VERSION = 'backtest2-mom2-run-1.0.0';
export const CELLS = Object.freeze(['resmom12_1', 'conservative', 'fip12_1']);
export const CONTROLS = Object.freeze(['momentum12_1', 'combo_mom_gpa']);
const SMOKE_TO = '2021-12-31';
const RECEIPTS = path.join(ROOT, 'docs/research/backtest2/holdout-receipts');
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');

/** French-Faktoren monatlich (Dezimal) je 'YYYY-MM'. */
export function frenchFactors(zipBuf) {
  const b = firstMonthlyBlock(unzipFirst(zipBuf)), ix = Object.fromEntries(b.cols.map((c, i) => [c, i + 1])), out = new Map();
  for (const r of b.rows) {
    const ym = String(r[0]), key = ym.slice(0, 4) + '-' + ym.slice(4, 6);
    out.set(key, { mkt: r[ix['Mkt-RF']] / 100, smb: r[ix.SMB] / 100, hml: r[ix.HML] / 100, rf: r[ix.RF] / 100 });
  }
  return out;
}

/** Netto-Ausschuettungsrendite zum Stichtag: (Dividenden + Rueckkaeufe) je Boersenwert. Emissionen fehlen in der
 *  SEC-Registry (Plan D7, offen) und sind deshalb NICHT abgezogen - im Ergebnis deklariert. */
export function netPayoutYield(bundle, date, rawClose) {
  if (!bundle) return null;
  const asOf = new Date(Date.parse(date + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);
  const L = (k) => PIT.latest(bundle, k, asOf);
  const shares = L('shares_outstanding'), div = L('dividends_paid'), rep = L('share_repurchases');
  const cap = shares > 0 && rawClose > 0 ? shares * rawClose : null;
  if (!cap || (!isNum(div) && !isNum(rep))) return null;
  return ((isNum(div) ? Math.abs(div) : 0) + (isNum(rep) ? Math.abs(rep) : 0)) / cap;
}

/** Eine Studie ueber alle Signalmonate. recovery: Ersatz-Endwertquote fuer delistete Titel mit unbekanntem Ende (0,7). */
export function study(m, { bundleOf, factors, from = START_YEAR, recoveryUnknown = null, spyOpen = null, wantReturns = true }) {
  const allEnds = monthEnds(m.dates, 2007), ends = allEnds.filter((t) => +m.dates[t].slice(0, 4) >= from);
  const ym = allEnds.map((t) => m.dates[t].slice(0, 7)), monthIx = new Map(allEnds.map((t, i) => [t, i]));
  const fac = ym.map((k) => factors.get(k) || null);
  /* resmom nutzt nur Monate bis i-1: der Faktorwert eines Monats geht erst nach dessen Ende ein */
  const origRec = recoveryUnknown !== null ? Float32Array.from(m.recovery) : null;
  if (recoveryUnknown !== null) for (let s = 0; s < m.S; s++) if (Math.abs(m.recovery[s] - 0.7) < 1e-6) m.recovery[s] = recoveryUnknown;
  const rets = new Map();
  const retsOf = (s) => { if (!rets.has(s)) rets.set(s, M.monthlyReturns(m, s, allEnds)); return rets.get(s); };
  const keys = [...CELLS, ...CONTROLS];
  const res = Object.fromEntries(keys.map((k) => [k, { top: [], cost: [], turnover: [], n: [], covered: [], ewEligible: [], prev: new Set() }]));
  const months = [], ew = [], spy = [], universeIds = [];
  for (let e = 0; e + 1 < ends.length; e++) {
    const t = ends[e], tn = ends[e + 1], date = m.dates[t], i = monthIx.get(t), rows = [];
    for (let s = 0; s < m.S; s++) {
      const k = s * m.T + t;
      if (!(m.rank[k] <= UNIVERSE.maxRank && m.rc[k] >= UNIVERSE.minPrice)) continue;
      const r = wantReturns ? forwardReturn(m, s, t, tn) : 0; if (!isNum(r)) continue;
      const rs = retsOf(s), b = bundleOf(s), ff = fundamentalFeatures(b, date, m.rc[k]);
      rows.push({ s, r, adv: m.adv[k], mom: M.momentum12_1(m, s, t), id: M.infoDiscreteness(m, s, t), vol: M.monthlyVol(rs, i),
        res: M.resmom(rs, fac, i), npy: ff ? netPayoutYield(b, date, m.rc[k]) : null, gpa: ff ? ff.gpa : null });
    }
    if (rows.length < 50) continue;
    months.push(date); universeIds.push(rows.map((x) => x.s));
    ew.push(rows.reduce((a, x) => a + x.r, 0) / rows.length);
    spy.push(spyOpen ? spyOpen(t, tn) : null);
    const cs = M.crossSection(rows), momP = M.pct(rows.map((x) => x.mom)), gpaP = M.pct(rows.map((x) => x.gpa));
    const sig = {
      resmom12_1: rows.map((x) => x.res), conservative: cs.conservative, fip12_1: cs.fip, momentum12_1: rows.map((x) => x.mom),
      combo_mom_gpa: rows.map((_, j) => (isNum(momP[j]) && isNum(gpaP[j]) ? (momP[j] + gpaP[j]) / 2 : null)),
    };
    for (const kk of keys) {
      const f = res[kk], withV = rows.map((x, j) => [x, sig[kk][j]]).filter(([, v]) => isNum(v)).sort((a, b) => b[1] - a[1]);
      const q = Math.floor(withV.length / 5);
      f.covered.push(withV.length);
      f.ewEligible.push(withV.length ? withV.reduce((a, [x]) => a + x.r, 0) / withV.length : null);
      if (q < 10) { f.top.push(null); f.cost.push(0); f.turnover.push(null); f.n.push(0); continue; }
      const top = withV.slice(0, q).map((x) => x[0]), ids = new Set(top.map((x) => x.s));
      const changed = [...ids].filter((x) => !f.prev.has(x)).length + [...f.prev].filter((x) => !ids.has(x)).length;
      const turn = changed / Math.max(1, top.length), meanBps = top.reduce((a, x) => a + sideBps(x.adv), 0) / top.length;
      f.top.push(top.reduce((a, x) => a + x.r, 0) / top.length); f.cost.push(turn * meanBps / 1e4); f.turnover.push(turn); f.n.push(top.length); f.prev = ids;
    }
  }
  for (const k of keys) delete res[k].prev;
  if (origRec) m.recovery.set(origRec);
  return { months, ew, spy, features: res, universeIds };
}

/** SPY als Gesamtrendite in derselben Taktung (erste Eroeffnung nach t bis erste Eroeffnung nach tn), wenn die
 *  Tagesreihe im Arbeitsverzeichnis liegt; sonst null (dann Wochenreihe aus vorsorge/data/series, deklariert). */
export function spyOpenToOpen(workDir, dates) {
  const f = path.join(workDir, 'tiingo/daily/SPY.json');
  if (!fs.existsSync(f)) return null;
  const o = new Float64Array(dates.length).fill(NaN), ix = new Map(dates.map((d, i) => [d, i]));
  for (const b of JSON.parse(fs.readFileSync(f, 'utf8')).bars || []) { const t = ix.get(String(b.date).slice(0, 10)); if (t !== undefined) o[t] = +b.adjustedOpen; }
  const next = (t) => { for (let k = t + 1; k < Math.min(dates.length, t + 6); k++) if (o[k] > 0) return o[k]; return NaN; };
  return (t, tn) => { const a = next(t), b = next(tn); return a > 0 && b > 0 ? b / a - 1 : null; };
}

function loadBundleIndex(dir) {
  const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8')), bySec = new Map();
  for (const [cik, e] of Object.entries(idx.issuers || {})) for (const id of e.securityIds || []) bySec.set(id, cik);
  return bySec;
}

/** Diagnosen ohne Ergebniszahlen (Rauchtest). */
export function diagnostics(st, m, delistedIds) {
  const years = {};
  st.months.forEach((d, e) => {
    const y = d.slice(0, 4), Y = years[y] ||= { months: 0, universe: 0, laterDelisted: 0, cells: {} };
    Y.months++; Y.universe += st.universeIds[e].length;
    Y.laterDelisted += st.universeIds[e].filter((s) => delistedIds.has(m.ids[s])).length;
    for (const [k, f] of Object.entries(st.features)) {
      const c = Y.cells[k] ||= { covered: 0, topNames: 0, turnover: 0, turnoverMonths: 0 };
      c.covered += f.covered[e]; c.topNames += f.n[e]; if (isNum(f.turnover[e])) { c.turnover += f.turnover[e]; c.turnoverMonths++; }
    }
  });
  for (const Y of Object.values(years)) {
    Y.universe = Math.round(Y.universe / Y.months); Y.laterDelistedShare = +(Y.laterDelisted / (Y.universe * Y.months)).toFixed(4); delete Y.laterDelisted;
    for (const c of Object.values(Y.cells)) { c.covered = Math.round(c.covered / Y.months); c.topNames = Math.round(c.topNames / Y.months); c.turnover = c.turnoverMonths ? +(c.turnover / c.turnoverMonths).toFixed(3) : null; delete c.turnoverMonths; }
  }
  return years;
}

/** Urteil einer Zelle nach §4g. p: Primaer-p (2010 bis Ende), protokoll: eingefrorene Schwellen. */
export function verdict(cell, proto) {
  const pass = cell.holmP <= proto.alpha && cell.holdoutMean > 0 && cell.fullMean > 0 && cell.pEw <= proto.alphaEw &&
    cell.dsr !== null && cell.dsr >= proto.minDsr && cell.stressMean > 0 && cell.recoverySignsPositive;
  if (pass) return 'KANDIDAT_VORWAERTSBESTAETIGUNG';
  if (cell.pRaw <= proto.alphaHint && cell.holdoutMean > 0 && cell.fullMean > 0 && cell.ewMean > 0) return 'HINWEIS';
  return 'NICHT_NACHGEWIESEN';
}

function parseArgs(argv) {
  const a = {}; for (let i = 2; i < argv.length; i++) a[argv[i].slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase())] = argv[++i];
  if (!['smoke', 'final'].includes(a.mode)) throw new Error('--mode smoke|final');
  for (const k of ['workDir', 'fundamentals', 'frenchZip', 'out']) if (!a[k]) throw new Error('--' + k + ' fehlt');
  return a;
}

async function main() {
  const a = parseArgs(process.argv);
  let proto = null;
  if (a.mode === 'final') {
    if (!a.protocol) throw new Error('FINAL_WITHOUT_PROTOCOL');
    const buf = fs.readFileSync(a.protocol); proto = JSON.parse(buf);
    if (proto.study !== 'mom2' || !isNum(proto.sr0) || !proto.end) throw new Error('PROTOCOL_INVALID');
    if (fs.existsSync(RECEIPTS) && fs.readdirSync(RECEIPTS).some((f) => f.startsWith('mom2'))) throw new Error('HOLDOUT_ALREADY_CONSUMED: ein Verbrauchsbeleg liegt vor, ein zweiter Final-Lauf ist unzulaessig');
    proto._sha256 = sha(buf);
    setCostBase(proto.costs.base);
  }
  const frenchBuf = fs.readFileSync(a.frenchZip), factors = frenchFactors(frenchBuf);
  const to = a.mode === 'smoke' ? SMOKE_TO : proto.dataTo;
  const { market: m, counts, diagnostics: dg, delistedCik } = loadMarket({ workDir: a.workDir, delistedDir: a.delistedDir, delistedRawDir: a.delistedRawDir, to });
  const secCik = loadBundleIndex(a.fundamentals), cache = new Map();
  const bundleOf = (s) => {
    const id = m.ids[s], cik = secCik.get(id) || delistedCik.get(id); if (!cik) return null;
    if (!cache.has(cik)) { const f = path.join(a.fundamentals, 'CIK' + cik + '.json'); cache.set(cik, fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null); }
    return cache.get(cik);
  };
  const head = { schema: 'backtest2-mom2-1.0.0', label: 'Forschung, nicht zertifiziert', version: RUN_VERSION, signals: M.MOM2_VERSION, mode: a.mode,
    data: counts, dataFingerprint: dg.dataFingerprint, frenchSha256: sha(frenchBuf), frenchMonths: factors.size,
    declared: ['Netto-Ausschuettung ohne Emissionen (issuance_of_common_stock fehlt in der SEC-Registry, Plan D7)',
      'Fama-French-Faktoren im heutigen (revidierten) Datenstand; nur als Regressoren',
      'XBRL fuer kleinere Emittenten erst ab Mitte 2011: T2 und die Kontrolle combo_mom_gpa starten faktisch 2011/12'] };
  fs.mkdirSync(a.out, { recursive: true });
  if (a.mode === 'smoke') {
    const st = study(m, { bundleOf, factors, wantReturns: false });
    const out = { ...head, window: [st.months[0], st.months.at(-1)], months: st.months.length, byYear: diagnostics(st, m, new Set(delistedCik.keys())) };
    fs.writeFileSync(path.join(a.out, 'mom2-smoke.json'), JSON.stringify(out, null, 1));
    console.log(JSON.stringify({ months: out.months, window: out.window, data: counts }, null, 1));
    return;
  }
  /* final */
  const spyOpen = spyOpenToOpen(a.workDir, m.dates);
  const bench = spyOpen ? null : loadBenchmarks(ROOT, ['SPY']);
  const runOnce = (recoveryUnknown) => {
    const st = study(m, { bundleOf, factors, recoveryUnknown, spyOpen });
    if (!spyOpen) { const ends = monthEnds(m.dates).map((t) => m.dates[t]); st.spy = st.months.map((d0) => valueAt(bench.SPY, ends[ends.indexOf(d0) + 1]) / valueAt(bench.SPY, d0) - 1); }
    return st;
  };
  const base = runOnce(null), variants = proto.recoveryUnknown.map((r) => runOnce(r));
  const inWin = (d, w) => d >= w[0] && d <= w[1];
  const cells = {};
  for (const k of [...CELLS, ...CONTROLS]) {
    const f = base.features[k], months = base.months;
    const net = f.top.map((r, i) => (isNum(r) && months[i] < proto.end ? r - f.cost[i] : null)); // nur ganze Monate bis zum Ende (§4r)
    const ex = net.map((r, i) => (isNum(r) && isNum(base.spy[i]) ? r - base.spy[i] : null));
    const exEw = net.map((r, i) => (isNum(r) && isNum(f.ewEligible[i]) ? r - f.ewEligible[i] : null));
    const stress = f.top.map((r, i) => (isNum(r) && months[i] < proto.end ? r - f.cost[i] - (f.turnover[i] || 0) * (proto.costs.stress - proto.costs.base) / 1e4 - (isNum(base.spy[i]) ? base.spy[i] : NaN) : null));
    const mean = (xs) => { const v = xs.filter(isNum); return v.length ? v.reduce((p, q) => p + q, 0) / v.length : null; };
    const pNw = M.pFromT(M.neweyWestT(ex, proto.nwLag)), pBoot = M.blockBootstrapP(ex, { block: proto.bootstrapBlock, reps: proto.bootstrapReps, seed: proto.seed });
    const recSigns = variants.every((st) => { const g = st.features[k]; const e2 = g.top.map((r, i) => (isNum(r) && isNum(st.spy[i]) && st.months[i] < proto.end ? r - g.cost[i] - st.spy[i] : null)); return mean(e2) > 0; });
    const d = M.deflatedSharpeFrozen(ex, proto.sr0);
    const dS = isNum(proto.sr0Sensitivity) ? M.deflatedSharpeFrozen(ex, proto.sr0Sensitivity) : null;
    cells[k] = { cell: CELLS.includes(k), months: ex.filter(isNum).length, avgNames: Math.round(mean(f.n.filter((x) => x > 0)) || 0), turnover: mean(f.turnover),
      fullMean: mean(ex), holdoutMean: mean(ex.map((x, i) => (inWin(months[i], proto.holdout) ? x : null))),
      pRaw: Math.max(pNw ?? 1, pBoot ?? 1), pNw, pBoot, ewMean: mean(exEw), pEw: M.blockBootstrapP(exEw, { block: proto.bootstrapBlock, reps: proto.bootstrapReps, seed: proto.seed }),
      stressMean: mean(stress), recoverySignsPositive: recSigns, dsr: d ? d.dsr : null, dsrSensitivity: dS ? dS.dsr : null, sharpeMonthly: d ? d.sr : null };
  }
  const adj = M.holm(CELLS.map((k) => cells[k].pRaw));
  CELLS.forEach((k, i) => { cells[k].holmP = adj[i]; cells[k].verdict = verdict(cells[k], proto); });
  const out = { ...head, protocolSha256: proto._sha256, spyTiming: spyOpen ? 'OPEN_TO_OPEN_DAILY_TR' : 'WEEKLY_TR_MONTH_END (deklariert)', window: [base.months[0], base.months.at(-1)], months: base.months.length, cells };
  fs.writeFileSync(path.join(a.out, 'mom2-final.json'), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(Object.fromEntries(CELLS.map((k) => [k, cells[k].verdict])), null, 1));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
