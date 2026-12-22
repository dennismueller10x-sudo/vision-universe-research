/**
 * Weltprobe: Faktor-Depots über 100 Jahre USA und 36 Jahre Europa, Japan, Asien-Pazifik, Schwellenländer.
 * Forschung, nicht zertifiziert. Regeln vor dem ersten Lauf: docs/research/weltprobe/PROTOKOLL.md.
 * Quelle: Kenneth R. French Data Library (Owner-Freigabe der Quelle 21.11.2026). Reine Rechenfunktionen, kein Netz, keine Dateien.
 */

/** Erster Datenblock (wertgewichtet, monatlich): Map Spalte -> Map yyyymm -> Dezimalrendite; -99.99/-999 = fehlt. */
export function parseMonthly(text) {
  const lines = text.split(/\r?\n/);
  const h = lines.findIndex((l) => /^\s*,/.test(l));
  if (h < 0) throw new Error('HEADER_MISSING');
  const cols = lines[h].split(',').slice(1).map((s) => s.trim().replace(/\s+/g, ' '));
  const out = new Map(cols.map((c) => [c, new Map()]));
  for (let i = h + 1; i < lines.length; i++) {
    const p = lines[i].split(',').map((s) => s.trim());
    if (!/^\d{6}$/.test(p[0])) break;
    cols.forEach((c, k) => { const v = Number(p[k + 1]); if (Number.isFinite(v) && v > -99) out.get(c).set(p[0], v / 100); });
  }
  return out;
}

/** Zellen „gute Seite“ eines 5x5- bzw. 2x3-Rasters: Größenband (Quintile) x bestes Merkmalsfünftel, gleich gewichtet über die Bänder. */
const CELLS = {
  MOM: { 3: 'ME3 PRIOR5', 4: 'ME4 PRIOR5', 5: 'BIG HiPRIOR' }, VAL: { 3: 'ME3 BM5', 4: 'ME4 BM5', 5: 'BIG HiBM' },
  OP: { 3: 'ME3 OP5', 4: 'ME4 OP5', 5: 'BIG HiOP' }, INV: { 3: 'ME3 INV1', 4: 'ME4 INV1', 5: 'BIG LoINV' },
  NI: { 3: 'ME3 NegNI', 4: 'ME4 NegNI', 5: 'BIG NegNI' },
};
export const BANDS = { 'ME5': [5], 'ME4-5': [4, 5], 'ME3-5': [3, 4, 5] };
export function sleeve(kind, table, band, months, grid = '5x5') {
  const cells = grid === '2x3' ? [CELLS[kind][5]] : BANDS[band].map((q) => CELLS[kind][q]);
  for (const c of cells) if (!table.has(c)) throw new Error(`CELL_MISSING ${kind} ${c}`);
  return months.map((m) => { const v = cells.map((c) => table.get(c).get(m)); return v.some((x) => x === undefined) ? null : v.reduce((a, b) => a + b, 0) / v.length; });
}

/** Umschlag je Monat, Käufe plus Verkäufe als Anteil des Depots (Festlegung im Protokoll §4). */
export const TURNOVER = { MOM: 0.65, VAL: 0.05, OP: 0.04, INV: 0.12, NI: 0.10 };
const REBALANCE = 0.02;
export const COSTS = {
  historisch: { US: (m) => (m < '197505' ? 0.0100 : m < '200001' ? 0.0050 : 0.0020), INT: (m) => (m < '200001' ? 0.0050 : 0.0030), EM: () => 0.0060 },
  heute: { US: () => 0.0020, INT: () => 0.0030, EM: () => 0.0060 },
};

/** Gleich gewichtete Mischung der Bausteine nach Kosten. */
export function mix(kinds, sleeves, months, cost) {
  const to = kinds.reduce((a, k) => a + TURNOVER[k], 0) / kinds.length + (kinds.length > 1 ? REBALANCE : 0);
  return months.map((m, i) => { const v = kinds.map((k) => sleeves[k][i]); return v.some((x) => x === null) ? null : v.reduce((a, b) => a + b, 0) / v.length - to * cost(m); });
}

/** Trendstand am Ende von t-1: Anteil der Durchschnitte (6, 8, 10, 12 Monate), über denen der Marktindex liegt. */
export function trendScore(mkt, spans = [6, 8, 10, 12]) {
  let lv = 1; const L = mkt.map((r) => (r === null ? null : (lv *= 1 + r)));
  return mkt.map((_, i) => {
    const n = Math.max(...spans); if (i < n) return null;
    const w = L.slice(i - n, i); if (w.some((x) => x === null)) return null;
    return spans.filter((s) => w.at(-1) >= w.slice(-s).reduce((a, b) => a + b, 0) / s).length / spans.length;
  });
}

/** Quote lo..hi nach Trendstand; Kasse zu rf, Kredit zu rf + spread, Wechselkosten je Einheit Quote. */
export function overlay(r, rf, score, { lo, hi }, { spread = 0.015, switchCost = 0.0010 } = {}) {
  let prev = null;
  return r.map((x, i) => {
    if (x === null || score[i] === null) return null;
    const e = lo + (hi - lo) * score[i], c = prev === null ? 0 : Math.abs(e - prev) * switchCost; prev = e;
    return e * x + (1 - e) * rf[i] - Math.max(0, e - 1) * spread / 12 - c;
  });
}

const both = (a, b, from, to) => { const k = []; for (let i = from; i <= to; i++) if (a[i] !== null && b[i] !== null) k.push(i); return k; };
export function stats(r, rf, idx) {
  let lv = 1, pk = 1, dd = 0; const ex = [];
  for (const i of idx) { lv *= 1 + r[i]; pk = Math.max(pk, lv); dd = Math.min(dd, lv / pk - 1); ex.push(r[i] - rf[i]); }
  const mu = ex.reduce((a, b) => a + b, 0) / ex.length, sd = Math.sqrt(ex.reduce((a, b) => a + (b - mu) ** 2, 0) / (ex.length - 1));
  return { cagr: lv ** (12 / idx.length) - 1, maxDD: dd, vol: sd * Math.sqrt(12), sharpe: mu / sd * Math.sqrt(12), months: idx.length, endwert: lv };
}

/** Newey-West-t (Lag 6) des Mittelwerts. */
export function nwT(d, lag = 6) {
  const n = d.length, mu = d.reduce((a, b) => a + b, 0) / n, e = d.map((x) => x - mu);
  let s = e.reduce((a, x) => a + x * x, 0) / n;
  for (let l = 1; l <= lag; l++) { let g = 0; for (let i = l; i < n; i++) g += e[i] * e[i - l]; s += 2 * (1 - l / (lag + 1)) * g / n; }
  return mu / Math.sqrt(s / n);
}
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
/** Einseitiger p-Wert (Mittel <= 0) aus stationärem Block-Bootstrap der zentrierten Reihe. */
export function bootP(d, { block = 12, reps = 4999, seed = 20261222 } = {}) {
  const n = d.length, mu = d.reduce((a, b) => a + b, 0) / n, e = d.map((x) => x - mu), u = rng(seed); let hit = 0;
  for (let b = 0; b < reps; b++) { let s = 0, j = 0; for (let i = 0; i < n; i++) { j = i === 0 || u() < 1 / block ? Math.floor(u() * n) : (j + 1) % n; s += e[j]; } if (s / n >= mu) hit++; }
  return (hit + 1) / (reps + 1);
}
const normP = (t) => { const x = Math.abs(t), k = 1 / (1 + 0.2316419 * x), q = Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI) * k * (0.31938153 + k * (-0.356563782 + k * (1.781477937 + k * (-1.821255978 + k * 1.330274429)))); return t >= 0 ? q : 1 - q; };

/** Vergleich Strategie gegen Markt auf gemeinsamen Monaten; Überschuss als Log-Differenz (Wachstum, nicht Mittelwert). */
export function compare(r, mkt, rf, months, { from = '000000', to = '999999', boot = false } = {}) {
  const a = months.findIndex((m) => m >= from), b = months.findLastIndex((m) => m <= to), idx = both(r, mkt, a, b);
  const d = idx.map((i) => Math.log(1 + r[i]) - Math.log(1 + mkt[i])), t = nwT(d), s = stats(r, rf, idx), m = stats(mkt, rf, idx);
  let win = 0, tot = 0, run = 0; const cs = [0]; for (const x of d) cs.push(run += x);
  for (let k = 120; k < cs.length; k++) { tot++; if (cs[k] > cs[k - 120]) win++; }
  const mu = d.reduce((x, y) => x + y, 0) / d.length, te = Math.sqrt(d.reduce((x, y) => x + (y - mu) ** 2, 0) / (d.length - 1));
  return { from: months[idx[0]], to: months[idx.at(-1)], strat: s, markt: m, excess: s.cagr - m.cagr, ir: mu / te * Math.sqrt(12), t, p: boot ? Math.max(normP(t), bootP(d)) : normP(t), win10y: tot ? win / tot : null, d, idx };
}
export function holm(ps) { const o = ps.map((p, i) => [p, i]).sort((x, y) => x[0] - y[0]), out = []; let mx = 0; o.forEach(([p, i], k) => { mx = Math.max(mx, Math.min(1, p * (ps.length - k))); out[i] = mx; }); return out; }
export function subsets(a) { const o = []; for (let k = 1; k < 1 << a.length; k++) o.push(a.filter((_, i) => k >> i & 1)); return o; }
