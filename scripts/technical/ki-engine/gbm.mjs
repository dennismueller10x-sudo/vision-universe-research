/* Technical KI-Engine: Gradient Boosting für Regression (Histogramm-Splits, reines Node ohne Abhängigkeiten).
   Deterministisch: Teilstichproben über einen festen Startwert (mulberry32), gleiche Eingaben → gleiches Modell. */
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

/** rows: Array von Float32Array/Arrays gleicher Länge (NaN = fehlt), y: Ziele. */
export function fitGBM(rows, y, { trees = 150, depth = 4, lr = 0.05, sub = 0.6, bins = 32, seed = 1, minLeaf = null } = {}) {
  const n = rows.length, NF = rows[0].length, B = bins, edges = [], bin = new Uint8Array(n * NF), rand = rng(seed);
  for (let f = 0; f < NF; f++) {
    const v = []; for (let r = 0; r < n; r += Math.max(1, Math.floor(n / 20000))) { const q = rows[r][f]; if (!Number.isNaN(q)) v.push(q); }
    v.sort((a, b) => a - b); const e = []; for (let b = 1; b < B - 1; b++) e.push(v.length ? v[Math.floor((b / (B - 1)) * (v.length - 1))] : 0); edges.push(e);
    for (let r = 0; r < n; r++) { const q = rows[r][f]; let b; if (Number.isNaN(q)) b = B - 1; else { let lo = 0, hi = e.length; while (lo < hi) { const m = (lo + hi) >> 1; if (e[m] < q) lo = m + 1; else hi = m; } b = lo; } bin[r * NF + f] = b; }
  }
  const base = y.reduce((a, b) => a + b, 0) / n, pred = new Float64Array(n).fill(base), out = [], MIN = minLeaf ?? Math.max(100, Math.floor(n / 2000)), gainF = new Float64Array(NF);
  const g = new Float64Array(n);
  for (let t = 0; t < trees; t++) {
    for (let r = 0; r < n; r++) g[r] = y[r] - pred[r];
    const grow = (idx, d) => {
      let sum = 0; for (const r of idx) sum += g[r];
      if (d >= depth || idx.length < 2 * MIN) return { v: sum / idx.length };
      let best = null;
      for (let f = 0; f < NF; f++) {
        const hs = new Float64Array(B), hc = new Uint32Array(B); for (const r of idx) { const b = bin[r * NF + f]; hs[b] += g[r]; hc[b]++; }
        let ls = 0, lc = 0;
        for (let b = 0; b < B - 2; b++) {
          ls += hs[b]; lc += hc[b]; const rc = idx.length - lc - hc[B - 1], rs = sum - ls - hs[B - 1]; if (lc < MIN || rc < MIN) continue;
          const gain = (ls * ls) / lc + (rs * rs) / rc - (sum * sum) / idx.length; if (!best || gain > best.gain) best = { f, b, gain, nanLeft: hs[B - 1] / Math.max(1, hc[B - 1]) < ls / lc };
        }
      }
      if (!best || best.gain <= 0) return { v: sum / idx.length };
      gainF[best.f] += best.gain;
      const L = [], R = []; for (const r of idx) { const b = bin[r * NF + best.f]; (b === B - 1 ? best.nanLeft : b <= best.b) ? L.push(r) : R.push(r); }
      return { f: best.f, th: edges[best.f][best.b], nanLeft: best.nanLeft, l: grow(L, d + 1), r: grow(R, d + 1) };
    };
    const idx = []; for (let r = 0; r < n; r++) if (rand() < sub) idx.push(r);
    const tree = grow(idx, 0); out.push(tree);
    for (let r = 0; r < n; r++) pred[r] += lr * walk(tree, rows[r]);
  }
  return { base, trees: out, lr, gain: Array.from(gainF) };
}
export function walk(n, x) { while (n.f !== undefined) { const q = x[n.f]; n = Number.isNaN(q) ? (n.nanLeft ? n.l : n.r) : q <= n.th ? n.l : n.r; } return n.v; }
export const predict = (m, x) => m.trees.reduce((s, t) => s + m.lr * walk(t, x), m.base);
