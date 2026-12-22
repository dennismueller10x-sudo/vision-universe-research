#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 18 – „20 Aktien" aus den 1.000 größten US-Titeln, einmal ehrlich, einmal geschönt. Forschung, nicht zertifiziert.
 * Protokoll: docs/research/backtest2/PROTOKOLL.md §4ad (vor dem Lauf festgelegt).
 *
 * Dieselbe Regel (20 beste Titel eines Merkmals, gleich gewichtet, monatlich neu) auf zwei Listen:
 *   damals  die 1.000 nach Börsenwert größten Titel zum jeweiligen Stichtag, einschließlich später ausgeschiedener
 *   liquide die 1.000 damals meistgehandelten Titel ab 5 $ (Gegenprobe ohne Aktienzahl)
 *   heute   die 1.000 größten Titel am LETZTEN Tag, rückwirkend für alle Jahre benutzt (absichtlich falsch: kennt die Zukunft)
 *
 *   node scripts/research/backtest2/zwanzig.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { sideBps } from './engine.mjs';
import { valueAt } from './search.mjs';
import { monthEnds, priceFeatures, fundamentalFeatures, forwardReturn, pctRank, loadInputs, parseArgs } from './merkmale.mjs';

const PIT = createRequire(import.meta.url)('../../../quant/engines/pit-fundamental-history.js');
export const TOP = 1000, SIZES = Object.freeze([20, 50]), CAP = 0.3, SANITY_RANK = 3000;
export const QUALITY = Object.freeze(['gpa', 'roe', 'fcfMargin', 'equityToAssets', 'accrualsLow']), QUALITY_MIN = 4;
export const LISTS = Object.freeze(['damals', 'liquide', 'heute']), SIGNALS = Object.freeze(['momentum', 'quality', 'beides']);
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Börsenwert zum Tag t: zuletzt vor dem Tag gemeldete Aktienzahl × Rohschluss; Splits nach der Meldung werden nachgezogen. */
export function marketCap(m, s, t, bundle) {
  if (!bundle) return null;
  const asOf = new Date(Date.parse(m.dates[t]) - 864e5).toISOString().slice(0, 10), r = PIT.visibleAnnual(bundle, 'shares_outstanding', asOf)[0];
  if (!r || !(r[3] > 0) || (Date.parse(asOf) - Date.parse(r[2])) / 864e5 > 548) return null;
  const base = s * m.T; let k = t;
  while (k > 0 && m.dates[k] > r[4]) k--;
  while (k < t && !(m.c[base + k] > 0)) k++;
  const f = (m.rc[base + k] / m.c[base + k]) / (m.rc[base + t] / m.c[base + t]); // Verhältnis roh/bereinigt springt nur beim Split stark
  return r[3] * (f > 1.4 || f < 0.7 ? f : 1) * m.rc[base + t];
}

/** Alle Depots über alle Monate. Rückgabe: Monate und je Depot Nettorendite, Bruttorendite, gekappte Rendite, Beiträge. */
export function zwanzig(m, bundleOf, { from = '2009-12', top = TOP, sizes = SIZES } = {}) {
  const ends = monthEnds(m.dates, +from.slice(0, 4)).filter((t) => m.dates[t] >= from), last = ends.at(-1);
  const largest = (t, alive) => {
    const v = [];
    for (let s = 0; s < m.S; s++) {
      const i = s * m.T + t;
      if (!(m.c[i] > 0) || m.rank[i] > SANITY_RANK || (alive && m.terminal[s] >= 0)) continue;
      const cap = marketCap(m, s, t, bundleOf(s)); if (cap > 0) v.push([s, cap]);
    }
    return v.sort((a, b) => b[1] - a[1]).slice(0, top).map((x) => x[0]);
  };
  const today = largest(last, true), months = [], P = {}, info = { heute: today.length, damals: [], verschwunden: [] };
  const book = (k) => P[k] ||= { net: [], gross: [], capped: [], prev: new Set(), turn: 0, contrib: new Map() };
  for (let e = 0; e + 1 < ends.length; e++) {
    const t = ends[e], tn = ends[e + 1], then = largest(t, false);
    months.push(m.dates[t]); info.damals.push(then.length); info.verschwunden.push(then.filter((s) => !(m.c[s * m.T + last] > 0)).length);
    const liquid = []; for (let s = 0; s < m.S; s++) if (m.rank[s * m.T + t] <= top && m.rc[s * m.T + t] >= 5) liquid.push(s);
    const feat = new Map();
    const row = (s) => {
      if (!feat.has(s)) { const r = forwardReturn(m, s, t, tn); feat.set(s, isNum(r) ? { s, r, adv: m.adv[s * m.T + t], ...(priceFeatures(m, s, t) || {}), ...(fundamentalFeatures(bundleOf(s), m.dates[t], m.rc[s * m.T + t]) || {}) } : null); }
      return feat.get(s);
    };
    for (const [list, ids] of [['damals', then], ['liquide', liquid], ['heute', today]]) {
      const rows = ids.map(row).filter(Boolean), pm = pctRank(rows.map((x) => (isNum(x.momentum12_1) ? x.momentum12_1 : null)));
      const pq0 = QUALITY.map((k) => pctRank(rows.map((x) => (isNum(x[k]) ? x[k] : null))));
      const pq = rows.map((_, j) => { const v = pq0.map((p) => p[j]).filter(isNum); return v.length >= QUALITY_MIN ? v.reduce((a, x) => a + x, 0) / v.length : null; });
      const both = rows.map((_, j) => (isNum(pm[j]) && isNum(pq[j]) ? (pm[j] + pq[j]) / 2 : null));
      const put = (k, h) => {
        const b = book(k), n = h.length || 1, ids2 = new Set(h.map((x) => x.s)), mean = (f) => h.reduce((a, x) => a + f(x), 0) / n;
        const changed = [...ids2].filter((x) => !b.prev.has(x)).length + [...b.prev].filter((x) => !ids2.has(x)).length;
        const cost = (changed / n) * mean((x) => sideBps(x.adv)) / 1e4, g = mean((x) => x.r);
        b.gross.push(g); b.net.push(g - cost); b.capped.push(mean((x) => Math.min(x.r, CAP)) - cost); b.turn += changed / n / 2; b.prev = ids2;
        for (const x of h) b.contrib.set(x.s, (b.contrib.get(x.s) || 0) + x.r / n);
      };
      put(`${list}|alle|0`, rows);
      for (const [sig, p] of [['momentum', pm], ['quality', pq], ['beides', both]]) {
        const order = rows.map((x, j) => [x, p[j]]).filter((x) => isNum(x[1])).sort((a, b) => b[1] - a[1] || a[0].s - b[0].s);
        for (const n of sizes) put(`${list}|${sig}|${n}`, order.slice(0, n).map((x) => x[0]));
      }
    }
  }
  return { months, ends, books: P, info };
}

export const cagr = (r) => { let v = 1; for (const x of r) v *= 1 + x; return r.length ? Math.max(v, 0) ** (12 / r.length) - 1 : null; };
export const maxDd = (r) => { let v = 1, p = 1, d = 0; for (const x of r) { v *= 1 + x; p = Math.max(p, v); d = Math.min(d, v / p - 1); } return d; };

export function summarize(z, m, spyM) {
  const win = [['gesamt', '2009', '2100'], ['2010-2016', '2009', '2016-12-15'], ['2017-2022', '2016-12-15', '2022-12-15'], ['ab 2023', '2022-12-15', '2100']];
  const line = (key, r, b) => {
    const o = { key };
    for (const [n, a, e] of win) o[n] = cagr(r.filter((_, i) => z.months[i] >= a && z.months[i] < e));
    o.maxDd = maxDd(r);
    if (b) Object.assign(o, { brutto: cagr(b.gross), gekappt: cagr(b.capped), umschlagMonat: b.turn / r.length, top: [...b.contrib].sort((x, y) => y[1] - x[1]).slice(0, 5).map(([s, v]) => [m.ids[s], +v.toFixed(3)]) });
    return o;
  };
  return [line('SPY', spyM), ...Object.entries(z.books).map(([k, b]) => line(k, b.net, b))];
}

async function main() {
  const a = parseArgs(process.argv), { m, bench, counts, diagnostics, bundleOf } = loadInputs(a);
  const z = zwanzig(m, bundleOf), D = z.ends.map((t) => m.dates[t]);
  const spyM = z.months.map((_, i) => valueAt(bench.SPY, D[i + 1]) / valueAt(bench.SPY, D[i]) - 1), rows = summarize(z, m, spyM);
  const mean = (v) => v.reduce((x, y) => x + y, 0) / v.length;
  const res = { schema: 'backtest2-zwanzig-1.0.0', label: 'Forschung, nicht zertifiziert', smoke: !!a.smoke, window: [D[0], D.at(-1)], months: z.months.length, data: counts, dataFingerprint: diagnostics.dataFingerprint,
    listen: { heute: z.info.heute, damalsMittel: mean(z.info.damals), damalsMin: Math.min(...z.info.damals), verschwundenMittel: mean(z.info.verschwunden), verschwundenErsterMonat: z.info.verschwunden[0] }, rows };
  fs.mkdirSync(a.out, { recursive: true });
  fs.writeFileSync(path.join(a.out, 'zwanzig.json'), JSON.stringify(res, null, 1));
  console.log('ZWANZIG ' + JSON.stringify({ ...res, rows: undefined }));
  for (const r of rows) console.log('ZWANZIG ' + JSON.stringify(r, (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v)));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
