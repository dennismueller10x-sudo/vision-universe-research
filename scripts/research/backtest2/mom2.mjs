/**
 * Backtest 2.0 – Forschungsplan 29.11.2026, Signale der Urteilszellen (Forschung, nicht zertifiziert).
 * Vorregistrierung: docs/research/backtest2/PROTOKOLL.md §4g (vor dem ersten Vollauf gemergt).
 *
 *   T1 resmom12_1   Residual-Momentum (Blitz/Huij/Martens 2011): Monatsrenditen der letzten 36 Monate (mindestens 24)
 *                   auf die drei Fama-French-Faktoren regressiert; Signal = Summe der Residuen der Monate t-12 .. t-2
 *                   geteilt durch deren Standardabweichung. Faktoren nur bis zum Vormonat (kein Blick in die Zukunft).
 *   T2 conservative Conservative Formula (Blitz/van Vliet 2018): im Universum die schwankungsaermere Haelfte (36-Monats-
 *                   Volatilitaet, mindestens 24 Monate); darin Mittel der Perzentile von Netto-Ausschuettungsrendite
 *                   (Dividenden + Rueckkaeufe - Emissionen, je Boersenwert) und Momentum 12-1. Uebrige Titel: kein Wert.
 *   T3 fip12_1      Frog in the Pan (Da/Gurun/Warachka 2014), vereinfacht als Rangmittel: Perzentil Momentum 12-1 und
 *                   Perzentil der negativen Information Discreteness ID = sign(Rendite) x (Anteil negativer - Anteil
 *                   positiver Tage) im Fenster t-252 .. t-21 (stetig entstandenes Momentum zaehlt mehr).
 * Alle Signale sehen nur Balken bis zum Stichtag t (Schluss). Gehandelt wird zur Eroeffnung danach (merkmale.mjs#forwardReturn).
 */
export const MOM2_VERSION = 'backtest2-mom2-1.0.0';
export const RESMOM = Object.freeze({ window: 36, minObs: 24, skip: 1, formation: 11 });
export const CONSERVATIVE = Object.freeze({ volWindow: 36, minObs: 24, keepShare: 0.5 });
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);

/** Monatsrenditen (Schluss zu Schluss) eines Titels an den Monatsultimos `ends`; fehlt ein Schluss: null. */
export function monthlyReturns(m, s, ends) {
  const base = s * m.T, out = new Array(ends.length).fill(null);
  for (let i = 1; i < ends.length; i++) {
    const a = m.c[base + ends[i - 1]], b = m.c[base + ends[i]];
    if (a > 0 && b > 0) out[i] = b / a - 1;
  }
  return out;
}

/** Kleinste Quadrate y = X b (X mit Achsenabschnitt), Loesung ueber Normalgleichungen; null bei Singularitaet. */
export function ols(y, X) {
  const n = y.length, k = X[0].length, A = Array.from({ length: k }, () => new Array(k + 1).fill(0));
  for (let r = 0; r < n; r++) for (let i = 0; i < k; i++) { A[i][k] += X[r][i] * y[r]; for (let j = 0; j < k; j++) A[i][j] += X[r][i] * X[r][j]; }
  for (let c = 0; c < k; c++) {
    let p = c; for (let r = c + 1; r < k; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]];
    for (let r = 0; r < k; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let j = c; j <= k; j++) A[r][j] -= f * A[c][j]; }
  }
  return A.map((row, i) => row[k] / row[i]);
}

/**
 * T1. rets: Monatsrenditen des Titels (rets[j] = Rendite im Monat j, vom Ultimo j-1 zum Ultimo j), factors[j] =
 * {mkt, smb, hml, rf} in Dezimal fuer denselben Monat. Signal zum Ultimo von Monat i:
 *   Schaetzung ueber die Monate i-36 .. i-1 (mindestens minObs), Formation ueber die Monate i-11 .. i-1
 *   (12-1: der juengste Monat i bleibt aussen vor). Nur Monate bis zum Stichtag, also kein Blick in die Zukunft.
 */
export function resmom(rets, factors, i, cfg = RESMOM) {
  const ys = [], xs = [], idx = [];
  for (let j = i - cfg.window; j <= i - 1; j++) {
    if (j < 1) continue;
    const r = rets[j], f = factors[j];
    if (!isNum(r) || !f || ![f.mkt, f.smb, f.hml, f.rf].every(isNum)) continue;
    ys.push(r - f.rf); xs.push([1, f.mkt, f.smb, f.hml]); idx.push(j);
  }
  if (ys.length < cfg.minObs) return null;
  const b = ols(ys, xs); if (!b) return null;
  const lo = i - cfg.skip - cfg.formation + 1, hi = i - cfg.skip;
  const w = [];
  idx.forEach((j, r) => { if (j >= lo && j <= hi) w.push(ys[r] - xs[r].reduce((a, x, q) => a + x * b[q], 0)); });
  if (w.length < Math.ceil(cfg.formation * 0.8)) return null;
  const mean = w.reduce((a, x) => a + x, 0) / w.length, sd = Math.sqrt(w.reduce((a, x) => a + (x - mean) ** 2, 0) / Math.max(1, w.length - 1));
  return sd > 0 ? w.reduce((a, x) => a + x, 0) / sd : null;
}

/** Tagesschluesse eines Titels bis t (letzte `need` gueltige Balken, neuester zuerst); null, wenn nicht genug. */
function lastCloses(m, s, t, need) {
  const base = s * m.T, out = [];
  for (let k = t; k >= 0 && out.length < need; k--) if (m.c[base + k] > 0) out.push(m.c[base + k]);
  return out.length === need && m.c[base + t] > 0 ? out : null;
}

/** T3-Baustein. Information Discreteness im Fenster t-252 .. t-21; null ohne 253 Balken. */
export function infoDiscreteness(m, s, t) {
  const c = lastCloses(m, s, t, 253); if (!c) return null;
  let pos = 0, neg = 0, n = 0;
  for (let j = 21; j < 252; j++) { const r = c[j] / c[j + 1] - 1; if (r > 0) pos++; else if (r < 0) neg++; n++; }
  const pret = c[21] / c[252] - 1;
  return Math.sign(pret) * (neg / n - pos / n);
}

/** Momentum 12-1 aus den Tagesschluessen (wie merkmale.mjs#priceFeatures). */
export function momentum12_1(m, s, t) { const c = lastCloses(m, s, t, 253); return c ? c[21] / c[252] - 1 : null; }

/** Volatilitaet der Monatsrenditen der Monate i-35 .. i (mindestens minObs). */
export function monthlyVol(rets, i, cfg = CONSERVATIVE) {
  const w = []; for (let j = i - cfg.volWindow + 1; j <= i; j++) if (j >= 1 && isNum(rets[j])) w.push(rets[j]);
  if (w.length < cfg.minObs) return null;
  const mu = w.reduce((a, x) => a + x, 0) / w.length;
  return Math.sqrt(w.reduce((a, x) => a + (x - mu) ** 2, 0) / (w.length - 1));
}

/** Perzentile (Durchschnittsrang) ueber Werte, null bleibt null. */
export function pct(vals) {
  const idx = vals.map((v, i) => [v, i]).filter(([v]) => isNum(v)).sort((a, b) => a[0] - b[0]), out = vals.map(() => null), n = idx.length;
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) out[idx[k][1]] = ((i + j) / 2 + 1) / n; i = j + 1; }
  return out;
}

/** T2 und T3 sind Querschnittsregeln: aus Zeilen {mom, vol, npy, id} je Titel das Signal je Titel. */
export function crossSection(rows) {
  const momP = pct(rows.map((r) => r.mom));
  /* T3: Rangmittel aus Momentum und niedriger Information Discreteness, nur wo beide vorhanden */
  const idP = pct(rows.map((r) => (isNum(r.id) ? -r.id : null)));
  const fip = rows.map((_, k) => (isNum(momP[k]) && isNum(idP[k]) ? (momP[k] + idP[k]) / 2 : null));
  /* T2: schwankungsaermere Haelfte, darin Mittel der Perzentile von Ausschuettung und Momentum */
  const vols = rows.map((r) => r.vol).filter(isNum).sort((a, b) => a - b);
  const cut = vols.length ? vols[Math.max(0, Math.ceil(vols.length * CONSERVATIVE.keepShare) - 1)] : null;
  const keep = rows.map((r) => isNum(r.vol) && cut !== null && r.vol <= cut && isNum(r.npy) && isNum(r.mom));
  const npyK = pct(rows.map((r, k) => (keep[k] ? r.npy : null))), momK = pct(rows.map((r, k) => (keep[k] ? r.mom : null)));
  const conservative = rows.map((_, k) => (keep[k] ? (npyK[k] + momK[k]) / 2 : null));
  return { fip, conservative };
}

/* ------------------------------------------------------------------ Statistik der Urteilszellen (Plan 29.11.2026, §4g) */

/** Newey-West-t des Mittels (Bartlett-Gewichte, Bandbreite lag). */
export function neweyWestT(x, lag = 6) {
  const v = x.filter(isNum), n = v.length; if (n < 12) return null;
  const mu = v.reduce((a, b) => a + b, 0) / n, e = v.map((y) => y - mu);
  let s = e.reduce((a, y) => a + y * y, 0) / n;
  for (let L = 1; L <= lag; L++) { let g = 0; for (let k = L; k < n; k++) g += e[k] * e[k - L]; s += 2 * (1 - L / (lag + 1)) * g / n; }
  return s > 0 ? mu / Math.sqrt(s / n) : null;
}
/** Einseitiges p aus einem t-Wert (Normalnaeherung). */
export const pFromT = (t) => (isNum(t) ? 1 - 0.5 * (1 + erf(t / Math.SQRT2)) : null);
function erf(x) { const s = Math.sign(x), a = Math.abs(x), t = 1 / (1 + 0.3275911 * a); return s * (1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-a * a)); }

/** Stationaerer Block-Bootstrap (mittlere Blocklaenge `block` Monate): einseitiges p fuer "Mittel > 0", fester Seed. */
export function blockBootstrapP(x, { block = 6, reps = 1999, seed = 20261129 } = {}) {
  const v = x.filter(isNum), n = v.length; if (n < 24) return null;
  let a = seed >>> 0; const u = () => { a = (Math.imul(a, 1664525) + 1013904223) >>> 0; return a / 4294967296; };
  const mu = v.reduce((p, q) => p + q, 0) / n, c = v.map((y) => y - mu);
  let hit = 0;
  for (let r = 0; r < reps; r++) {
    let s = 0, i = Math.floor(u() * n);
    for (let k = 0; k < n; k++) { if (k > 0 && u() < 1 / block) i = Math.floor(u() * n); else if (k > 0) i = (i + 1) % n; s += c[i]; }
    if (s / n >= mu) hit++;
  }
  return (hit + 1) / (reps + 1);
}

/** Holm-Korrektur: angepasste p in derselben Reihenfolge. */
export function holm(ps) {
  const o = ps.map((p, i) => [p, i]).sort((a, b) => a[0] - b[0]), out = new Array(ps.length), m = ps.length;
  let run = 0; o.forEach(([p, i], k) => { run = Math.max(run, Math.min(1, (m - k) * p)); out[i] = run; });
  return out;
}

/** Deflated Sharpe mit EINGEFRORENER Vergleichsschwelle sr0 (aus dem Versuchsledger, §4g), nicht aus den wenigen Zellen
 *  dieses Laufs (Kritik 29.11.2026, Punkt 3). x: Monatsreihe des Netto-Ueberschusses gegen SPY. */
export function deflatedSharpeFrozen(x, sr0) {
  const v = x.filter(isNum), n = v.length; if (n < 24 || !isNum(sr0)) return null;
  const mu = v.reduce((a, b) => a + b, 0) / n, sd = Math.sqrt(v.reduce((a, b) => a + (b - mu) ** 2, 0) / (n - 1)); if (!(sd > 0)) return null;
  const sr = mu / sd, m3 = v.reduce((a, b) => a + ((b - mu) / sd) ** 3, 0) / n, m4 = v.reduce((a, b) => a + ((b - mu) / sd) ** 4, 0) / n;
  const den = Math.sqrt(Math.max(1e-12, 1 - m3 * sr + (m4 - 1) / 4 * sr * sr));
  const z = (sr - sr0) * Math.sqrt(n - 1) / den;
  return { sr, sr0, z, dsr: 0.5 * (1 + erf(z / Math.SQRT2)) };
}
