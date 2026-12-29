/* VISION UNIVERSE TECHNICAL — Ideen-Engine (Owner 05.12.2026), UMD: Browser (globalThis.VUIdeen) und Node (module.exports).
   Auswahl: Regel aus dem Rückwärtstest (scripts/research/ki-engine/stufe3.mjs, „Regel (neue Lesart)“): unter den 1.000 größten
   US-Werten mit Schluss ≥ 5 $ der Rang aus dem Mittel der Perzentile von Momentum 12-1, Bruttogewinn je Bilanzsumme und Rückkäufen;
   Top 20 mit Haltepuffer 40, monatlich. Ersatz-Lesart: fehlt die Aktienzahl, gilt die verwässerte Durchschnittszahl; fehlt der
   Bruttogewinn, gilt die operative Profitabilität (Betriebsergebnis + F&E je Bilanzsumme). Größere Universen (2.000/3.000/alle ab
   2 Mio. $ Umsatz) bestanden den Test nicht (Lauf 05.12.2026): die Ideen kommen nur aus den 1.000; Zonen, Technik-Check und die
   Perzentile gibt es für jede Aktie als Orientierung.
   Zonen und Technik-Check sind kein Teil der Auswahl (Bausteine A–E haben die Regel im Test nicht verbessert). */
(function (global) {
  "use strict";
var VERSION = "technical-ideen-1.1.0";
var RULE = Object.freeze({ universe: 1000, minPrice: 5, top: 20, buffer: 40, maxFundAgeDays: 548 });
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

/** Perzentil (Durchschnittsrang 0..1], null bleibt null – wie scripts/research/backtest2/merkmale.mjs#pctRank. */
function pctRank(vals) {
  const idx = vals.map((v, i) => [v, i]).filter(([v]) => isNum(v)).sort((a, b) => a[0] - b[0]), out = vals.map(() => null), n = idx.length;
  for (let i = 0; i < n;) { let j = i; while (j + 1 < n && idx[j + 1][0] === idx[i][0]) j++; for (let k = i; k <= j; k++) out[idx[k][1]] = ((i + j) / 2 + 1) / n; i = j + 1; }
  return out;
}

/** Fundamentalwerte zum Stichtag (nur Eingereichtes vor dem Stichtag) mit Ersatz-Lesart. PIT = quant/engines/pit-fundamental-history.js */
function fundamentals(PIT, bundle, asOf, close) {
  if (!bundle) return null;
  const day = new Date(Date.parse(asOf + "T00:00:00Z") - 864e5).toISOString().slice(0, 10);
  const rev = PIT.visibleAnnual(bundle, "revenue", day);
  if (!rev.length || (Date.parse(asOf) - Date.parse(rev[0][4])) / 864e5 > RULE.maxFundAgeDays) return null;
  const L = (k) => PIT.latest(bundle, k, day), src = {};
  let shares = L("shares_outstanding"); if (!(shares > 0)) { shares = L("diluted_weighted_average_shares"); src.size = "verwässerte Aktienzahl"; }
  const size = shares > 0 && close > 0 ? shares * close : null;
  let bb = PIT.changeOver(bundle, "shares_outstanding", day, 1);
  if (!(isNum(bb) && Math.abs(bb) < 1)) { bb = PIT.changeOver(bundle, "diluted_weighted_average_shares", day, 1); src.buyback = "verwässerte Aktienzahl"; }
  const buyback = isNum(bb) && Math.abs(bb) < 1 ? -bb : null;
  const assets = L("total_assets"), gp = L("gross_profit");
  let gpa = assets > 0 && isNum(gp) ? gp / assets : null;
  if (gpa == null) { const oi = L("operating_income"), rd = L("research_and_development") || 0; if (assets > 0 && isNum(oi)) { gpa = (oi + rd) / assets; src.gpa = "operative Profitabilität"; } }
  return { size, buyback, gpa, src };
}

/** Momentum 12-1 aus Wochenschlüssen (Schluss vor 4 Wochen zu Schluss vor 52 Wochen). */
function momentum(closes) { const n = closes.length - 1; return n >= 53 && closes[n - 52] > 0 ? closes[n - 4] / closes[n - 52] - 1 : null; }

/** Monatsauswahl: rows {t, size, close, mom, gpa, buyback}; prev = Set der Vormonats-Ticker. */
function select(rows, prev = new Set()) {
  const U = rows.filter((r) => r.size > 0 && r.close >= RULE.minPrice).sort((a, b) => b.size - a.size).slice(0, RULE.universe);
  const pm = pctRank(U.map((r) => r.mom)), pg = pctRank(U.map((r) => r.gpa)), pb = pctRank(U.map((r) => r.buyback));
  const ranked = U.map((r, i) => ({ ...r, pm: pm[i], pg: pg[i], pb: pb[i], score: pm[i] != null && pg[i] != null && pb[i] != null ? (pm[i] + pg[i] + pb[i]) / 3 : null }))
    .filter((r) => r.score != null).sort((a, b) => b.score - a.score || (a.t < b.t ? -1 : 1));
  ranked.forEach((r, i) => (r.rang = i + 1));
  const pos = new Map(ranked.map((r, i) => [r.t, i])), pick = [];
  for (const t of prev) if (pos.has(t) && pos.get(t) < RULE.buffer) pick.push(ranked[pos.get(t)]);
  for (const r of ranked) { if (pick.length >= RULE.top) break; if (!pick.includes(r)) pick.push(r); }
  pick.sort((a, b) => a.rang - b.rang);
  return { universum: U.length, bewertbar: ranked.length, picks: pick };
}

const sma = (c, n, i) => { if (i < n - 1) return null; let s = 0; for (let k = i - n + 1; k <= i; k++) s += c[k]; return s / n; };
/** Zonen ohne Fibonacci aus Wochenschlüssen P = [[datum, schluss], …] (mindestens 60 Wochen). */
function zones(P) {
  const W = Math.min(156, P.length), S = P.slice(-W), c = P.map((x) => x[1]), off = c.length - W, n = c.length - 1, close = c[n];
  const line = (len) => S.map((_, i) => (off + i >= len - 1 ? +sma(c, len, off + i).toFixed(4) : null));
  const ma10 = line(10), ma30 = line(30), ma40 = line(40);
  const piv = []; for (let i = 4; i < W - 2; i++) { const w = S.slice(i - 4, i + 5).map((p) => p[1]); if (S[i][1] === Math.max(...w)) piv.push({ i, p: S[i][1], k: "H" }); if (S[i][1] === Math.min(...w)) piv.push({ i, p: S[i][1], k: "L" }); }
  let atr = 0; for (let k = n - 13; k <= n; k++) atr += Math.abs(c[k] - c[k - 1]); atr /= 14;
  const marks = [["10-Wochen-Linie", ma10.at(-1)], ["30-Wochen-Linie", ma30.at(-1)], ["40-Wochen-Linie", ma40.at(-1)], ...piv.filter((q) => q.i > W - 105).map((q) => [q.k === "L" ? "Unterstützung" : "Altes Hoch", q.p])]
    .filter(([, v]) => v && v <= close && v >= close * 0.85);
  let best = null; for (const [, a] of marks) { const inW = marks.filter(([, v]) => v >= a && v <= a * 1.05); if (!best || inW.length > best.length || (inW.length === best.length && a > best[0][1])) best = inW; }
  if (!best || !best.length) best = [["Kurs", close * 0.95]];
  const eLo = Math.min(...best.map((q) => q[1])) * 0.99, eHi = Math.min(close, Math.max(...best.map((q) => q[1])) * 1.01);
  const lowBelow = piv.filter((q) => q.k === "L" && q.p < eLo).sort((a, b) => b.p - a.p)[0];
  const inv = Math.min(eLo - 1.5 * atr, lowBelow ? lowBelow.p * 0.99 : Infinity);
  const ath = Math.max(...c), hi52 = Math.max(...c.slice(n - 51)), base = c.slice(n - 25), bHi = Math.max(...base), bLo = Math.min(...base);
  const res = piv.filter((q) => q.k === "H" && q.p > close * 1.03).sort((a, b) => a.p - b.p)[0];
  const t1 = res ? res.p : hi52 > close * 1.03 ? hi52 : bHi + (bHi - bLo) * 0.5;
  const t1src = res ? "Widerstand (Wendehoch " + S[res.i][0].slice(5, 7) + "/" + S[res.i][0].slice(0, 4) + ")" : hi52 > close * 1.03 ? "52-Wochen-Hoch" : "halbe Basistiefe über dem Basishoch";
  let t2 = Math.max(bHi + (bHi - bLo), t1 * 1.05), t2src = "Messbewegung: Basistiefe über dem Basishoch"; if (ath > t1 * 1.05 && ath < t2) { t2 = ath; t2src = "Allzeithoch"; }
  const near = (v, tol = 0.025) => v >= eLo * (1 - tol) && v <= eHi * (1 + tol), layers = [];
  const sup = piv.filter((q) => near(q.p, 0.03) && q.i < W - 3);
  if (sup.length) layers.push({ id: "sup", name: "Unterstützung", how: touchText(sup.filter((q) => q.k === "L").length, sup.filter((q) => q.k === "H").length), level: sup.reduce((a, q) => a + q.p, 0) / sup.length, pts: sup.map((q) => [q.i, q.p]), hit: true });
  const trendWord = (l) => (close > l.at(-1) ? "Kurs darüber, Linie " : "Kurs darunter, Linie ") + (l.at(-1) > l.at(-5) ? "steigt" : "fällt");
  layers.push({ id: "ma10", name: "10-Wochen-Linie (≈ 50 Tage)", how: trendWord(ma10), level: ma10.at(-1), line: ma10, hit: near(ma10.at(-1)) });
  layers.push({ id: "ma30", name: "30-Wochen-Linie (Weinstein)", how: trendWord(ma30), level: ma30.at(-1), line: ma30, hit: near(ma30.at(-1)) });
  layers.push({ id: "ma40", name: "40-Wochen-Linie (≈ 200 Tage)", how: trendWord(ma40), level: ma40.at(-1), line: ma40, hit: near(ma40.at(-1)) });
  const oldH = piv.filter((q) => q.k === "H" && q.p < close && q.i < W - 8).sort((a, b) => Math.abs(a.p - eHi) - Math.abs(b.p - eHi))[0];
  if (oldH) layers.push({ id: "brk", name: "Altes Hoch (Ausbruchsniveau)", how: "Hoch vom " + S[oldH.i][0].split("-").reverse().join(".") + ", überschritten – jetzt Boden", level: oldH.p, from: oldH.i, hit: near(oldH.p) });
  const mag = Math.pow(10, Math.floor(Math.log10(eHi))), step = mag >= 100 ? mag / 2 : mag, rnd = Math.round(((eLo + eHi) / 2) / step) * step;
  if (near(rnd, 0.01)) layers.push({ id: "rnd", name: "Runde Marke", how: rnd + " $", level: rnd, hit: true });
  let g = 0, l = 0; const rsiW = []; for (let k = 1; k < c.length; k++) { const d = c[k] - c[k - 1]; g = (g * 13 + Math.max(0, d)) / 14; l = (l * 13 + Math.max(0, -d)) / 14; if (k >= c.length - W) rsiW.push(+(l === 0 ? 100 : 100 - 100 / (1 + g / l)).toFixed(1)); }
  const r4 = (x) => +x.toFixed(4);
  return { P: S.map(([d, v]) => [d, r4(v)]), entry: { lo: r4(eLo), hi: r4(eHi), quellen: best.map((q) => q[0]) }, inZone: close <= eHi * 1.005,
    inv: { p: r4(inv), rule: lowBelow ? "Schluss unter dem letzten Wendetief unter der Zone" : "Schluss 1,5 Wochenschwankungen unter der Zone" },
    tg: [{ lo: r4(t1 * 0.99), hi: r4(t1 * 1.01), src: [t1src] }, { lo: r4(t2 * 0.99), hi: r4(t2 * 1.01), src: [t2src] }],
    layers: layers.map((x) => ({ ...x, level: r4(x.level) })), hits: layers.filter((x) => x.hit).length, rsiW,
    wochen: { w10: close > ma10.at(-1), w30: close > ma30.at(-1), w30r: ma30.at(-1) > ma30.at(-5), w40: close > ma40.at(-1) } };
}

/** „3 Berührungen: 1 Tief, 2 frühere Hochs (Rollentausch)“, mit richtiger Einzahl. */
function touchText(lows, highs) {
  const n = lows + highs;
  return n + (n === 1 ? " Berührung: " : " Berührungen: ") + lows + (lows === 1 ? " Tief, " : " Tiefs, ") + highs + (highs === 1 ? " früheres Hoch" : " frühere Hochs") + " (Rollentausch)";
}
/** Lage des Kurses zur Zone in Worten (beschreibend, ohne Handlungswort); auch für ältere Daten mit anderem `tpl`. */
function lage(x) { return x.inZone ? "in der Zone" : x.entry && x.close < x.entry.lo ? "unter der Zone" : "über der Zone"; }

/** Technik-Check aus dem Technical-Screener (Spaltenwerte des Titels). */
function techCheck(col, z) {
  return {
    linien: { ...z.wochen, s50: col("aboveSma50"), s150: col("aboveSma150"), s200: col("aboveSma200"), s200r: col("sma200Rising"), s50ueber200: col("sma50AboveSma200") },
    rsi: { tag: col("rsi14"), woche: z.rsiW.at(-1) },
    volumen: { rel: col("relVol"), ueberSchnitt: col("volAboveAvg"), obv: col("obvRising"), cmf: col("cmf20"), mfi: col("mfi14"), hat: col("hasVolume") },
    trend: { adx: col("adx"), rsRang: col("rsRank"), abstandHoch52: col("distHigh52w"), macd: col("macdPositive") },
  };
}

  var api = { VERSION: VERSION, RULE: RULE, pctRank: pctRank, fundamentals: fundamentals, momentum: momentum, select: select, zones: zones, techCheck: techCheck, touchText: touchText, lage: lage };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  global.VUIdeen = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
