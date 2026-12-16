/* Ende-zu-Ende (AP3, TECHNICAL_COMPLETION_PLAN.md J1/B3/I5): Was die Trefferzeile im Screener zeigt, zeigt auch Chart
   Studio fuer denselben Titel. Chart Studio rechnet im Browser aus den 270 Tagesbars des Buendels (technical/app.js,
   Indicators.compute, Formations.analyzeAt); EMA 20/50 zeigt es seit ema-settled (EMA200_MATERIALIZATION.md, Abschnitt 5)
   aus bundle.chartSeries, also aus der Vollhistorie, und nur ohne diese Reihe aus dem Fenster. Der Screener kommt aus
   dem Erzeuger. Stichprobe: jeder 20. Titel je Scherbe,
   nur Titel, deren Buendel denselben letzten Bar hat wie die Zeile (zwischen Materialisierung und Screener-Lauf koennen
   sie auseinanderliegen) und deren Kurs nicht eingefroren ist (SCREENER_FRESHNESS.md). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
const I = require(join(root, "quant/engines/technical/indicators.js"));
const Cn = require(join(root, "quant/engines/technical/canonical-bars.js"));
const Ctx = require(join(root, "quant/engines/technical/ti/context.js"));
const F = require(join(root, "quant/engines/technical/formations.js"));
const Q = require(join(root, "quant/engines/technical/technical-query.js"));
const Staleness = require(join(root, "core/listing-staleness.js"));
const screener = JSON.parse(readFileSync(join(root, "technical/data/screener-v1.json"), "utf8"));
const c = screener.cols, row = new Map(c.s.map((s, i) => [s, i]));
const SH = join(root, "quant/data/product/technical-signals-v1");

/* Spalte -> Wert, wie Chart Studio ihn aus den Bars zeigt. Toleranz = Rundung der Spalte; RSI, ADX und ATR zusaetzlich
   die Wilder-Glaettung (Screener aus der Vollhistorie, Chart aus 270 Bars; gemessen bei 5.424 Titeln: RSI max. 0,023,
   ADX max. 0,066, ATR % max. 0,00011 bei WOK). */
const num = (x) => (Number.isFinite(x) ? x : null), dir = (x) => (Number.isFinite(x) ? x > 0 : null);
const FEATURE_STEP = 1e-5; // Rundungsstufe von featuresAtCutoff (5 Nachkommastellen)
/* EMA-Linie wie technical/app.js (renderStudio): X.cs.emaP || X.ind.emaP. Die 270-Bar-EMA haengt bei stark gefallenen
   Titeln noch vom Startwert ab (KXIN 04.11.2026: 2,2578 statt 2,2491 bei Schluss 2,25). chartSeries ist auf 1e-4
   gerundet (product-materialization.js#nz); liegt der Schluss innerhalb dieser Rundung auf der Linie, kann das Bild
   die Seite nicht zeigen (undefined = nicht entscheidbar). */
const aboveLine = (S, t, cs, p) => {
  const v = ((cs && cs["ema" + p]) || I.compute(S, "ema", { period: p }).values)[t];
  if (!Number.isFinite(v)) return null;
  return cs && cs["ema" + p] && Math.abs(S.close[t] - v) <= 5e-5 ? undefined : S.close[t] > v;
};
const CHART = {
  rsi14: [(S, t) => num(I.compute(S, "rsi").values[t]), 0.1],
  adx: [(S, t) => num(I.compute(S, "adx").values.adx[t]), 0.1],
  stochK: [(S, t) => num(I.compute(S, "stochastic").values.k[t]), 0.006],
  williamsR: [(S, t) => num(I.compute(S, "williamsR").values[t]), 0.006],
  cci20: [(S, t) => num(I.compute(S, "cci").values[t]), 0.006],
  mfi14: [(S, t) => { const x = I.compute(S, "mfi"); return x.error ? null : num(x.values[t]); }, 0.006],
  cmf20: [(S, t) => { const x = I.compute(S, "cmf"); return x.error ? null : num(x.values[t]); }, 0.0006],
  aroonOsc: [(S, t) => num(I.compute(S, "aroon").values.oscillator[t]), 0],
  atrPct: [(S, t) => num(I.compute(S, "atr").values[t] / S.close[t]), 0.0005],
  bbPctB: [(S, t) => num(I.compute(S, "bollinger").values.percentB[t]), 0.0006],
  // Der Screener liest das MACD-Histogramm aus featuresAtCutoff, das auf 5 Nachkommastellen
  // gerundet veroeffentlicht wird. Liegt |Histogramm| unter der halben Rundungsstufe, ist das
  // veroeffentlichte Histogramm 0 und das Vorzeichen daraus nicht bestimmbar (MNDO 06.11.2026:
  // Chart 6.9e-8, Feature 0). Nur dieser Rundungsbereich wird nicht verglichen; jede Abweichung
  // ausserhalb bleibt ein Fehler.
  macdPositive: [(S, t) => { const h = I.compute(S, "macd").values.histogram[t]; return Number.isFinite(h) && Math.abs(h) < FEATURE_STEP / 2 ? undefined : dir(h); }, 0],
  supertrendUp: [(S, t) => dir(I.compute(S, "supertrend").values.direction[t]), 0],
  psarUp: [(S, t) => dir(I.compute(S, "psar").values.direction[t]), 0],
  aboveEma20: [(S, t, cs) => aboveLine(S, t, cs, 20), 0],
  aboveEma50: [(S, t, cs) => aboveLine(S, t, cs, 50), 0],
  /* Unterfenster und Schichten seit AP5b: was Chart Studio zeigt, in der Einheit der Spalte */
  roc21: [(S, t) => num(I.compute(S, "roc", { period: 21 }).values[t] / 100), 0.00006],
  roc63: [(S, t) => num(I.compute(S, "roc", { period: 63 }).values[t] / 100), 0.00006],
  connorsRsi: [(S, t) => num(I.compute(S, "connorsRsi").values[t]), 0.006],
  zScore20: [(S, t) => num(I.compute(S, "zScore").values[t]), 0.0006],
  elderImpulse: [(S, t) => num(I.compute(S, "elderImpulse").values[t]), 0],
  vortexBull: [(S, t) => { const v = I.compute(S, "vortex").values; return Number.isFinite(v.plus[t]) && Number.isFinite(v.minus[t]) ? v.plus[t] > v.minus[t] : null; }, 0],
  choppiness14: [(S, t) => num(I.compute(S, "choppiness").values[t]), 0.006],
  histVol20: [(S, t) => num(I.compute(S, "historicalVolatility").values[t] / 100), 0.00006],
  ulcer14: [(S, t) => num(I.compute(S, "ulcerIndex").values[t] / 100), 0.00006],
  hmaRising: [(S, t) => { const h = I.compute(S, "hma").values; return Number.isFinite(h[t]) && Number.isFinite(h[t - 1]) ? h[t] > h[t - 1] : null; }, 0],
  distChandelierLong: [(S, t) => { const l = I.compute(S, "chandelier").values.long[t]; return Number.isFinite(l) && l > 0 ? S.close[t] / l - 1 : null; }, 0.00006]
};

function sample() {
  const out = [];
  for (const file of readdirSync(SH).filter((x) => /^[A-Z0-9_-]{2}\.json\.gz$/.test(x)).sort()) {
    const inst = JSON.parse(gunzipSync(readFileSync(join(SH, file)))).instruments || {};
    Object.keys(inst).sort().forEach((tk, k) => {
      const i = row.get(tk), b = inst[tk].bars;
      if (k % 20 || i === undefined || !b || String(b.timestamps[b.timestamps.length - 1]).slice(0, 10) !== c.asOf[i]) return;
      const tail = Staleness.tailRun(b.timestamps.map((d, j) => [d, b.close[j]]));
      if (tail && tail.run >= Staleness.DEFAULTS.dailyMinRun) return;
      out.push({ tk, i, b, cs: inst[tk].bundle && inst[tk].bundle.chartSeries || null });
    });
  }
  return out;
}
const titles = sample();
const enough = titles.length >= 100;

test("Indikatorwerte: Trefferzeile = Chart Studio (26 Spalten, Stichprobe)", { skip: enough ? false : "zu wenige vergleichbare Titel (" + titles.length + "), Materialisierung und Screener-Lauf liegen auseinander" }, () => {
  const off = [];
  for (const { tk, i, b, cs } of titles) {
    const S = { dates: b.timestamps, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume }, t = b.close.length - 1;
    for (const [col, [f, tol]] of Object.entries(CHART)) {
      const chart = f(S, t, cs), scr = c[col][i];
      if (chart === undefined) continue;
      if (chart === null || scr === null) { if ((chart === null) !== (scr === null)) off.push(tk + " " + col + " chart=" + chart + " screener=" + scr); continue; }
      const ok = typeof scr === "boolean" ? chart === scr : Math.abs(chart - scr) <= tol;
      if (!ok) off.push(tk + " " + col + " chart=" + chart + " screener=" + scr);
    }
  }
  assert.deepEqual(off, [], titles.length + " Titel");
});

test("Formationen: Trefferzeile = Chart Studio (Typ, Zustand, Erkennung, Ausbruch)", { skip: enough ? false : "zu wenige vergleichbare Titel" }, () => {
  const off = [];
  for (const { tk, i, b } of titles) {
    /* wie technical/app.js: Zeilen mit date, Kanonisierung, Kontext, Analyse am letzten Bar */
    const series = Cn.fromRows(b.timestamps.map((d, k) => ({ date: d, open: b.open[k], high: b.high[k], low: b.low[k], close: b.close[k], volume: b.volume[k] })),
      { instrumentId: tk, exchange: "US", currency: "USD", timeframe: "1D", priceSeriesType: "SPLIT_ADJUSTED", source: "tiingo", sourceRevision: "technical-signals-v1" });
    const chart = F.analyzeAt(Ctx.prepare(series), series.length - 1).formations.filter((x) => x.state !== "INVALIDATED")
      .map((x) => [x.type, x.state, x.detectedAt, x.breakout ? x.breakout.at : null, x.breakout ? x.breakout.direction : null]);
    const scr = (c.formations[i] || []).map((x) => x.slice(0, 5));
    const key = (l) => l.map((x) => JSON.stringify(x)).sort();
    if (JSON.stringify(key(chart)) !== JSON.stringify(key(scr))) off.push(tk + " chart=" + JSON.stringify(chart) + " screener=" + JSON.stringify(scr));
  }
  assert.deepEqual(off, []);
});

test("Abfrage-Budget: komplexe Suche ueber das ganze Universum unter 100 ms (Median von 9 Laeufen)", () => {
  const ds = Q.createDataset(screener);
  const q = { timeframe: "1D", logic: "AND", sort: { field: "rs6m", dir: "desc" }, groups: [
    { filters: [{ field: "aboveSma200", op: "is", value: true }, { field: "rsi14", op: "between", value: 40, value2: 70 }, { field: "adx", op: "gt", value: 20 },
      { field: "formationConfirmed", op: "in", value: Object.keys(Q.FORMATION_TYPES) }, { field: "goldenCrossDays", op: "lte", value: 20 }] },
    { op: "OR", filters: [{ field: "volSpike", op: "is", value: true }, { field: "candleBullish", op: "in", value: Object.keys(Q.CANDLE_TYPES) }] }] };
  const times = [];
  for (let k = 0; k < 9; k++) { const s = performance.now(); const r = Q.evaluate(ds, q); times.push(performance.now() - s); assert.ok(!r.error, JSON.stringify(r.errors)); }
  times.sort((a, b) => a - b);
  assert.ok(times[4] < 100, "Median " + times[4].toFixed(1) + " ms");
});

test("Kerzenmuster: Chartmarken am letzten Bar = Spalten candleBullish/-Bearish/-Neutral der Trefferzeile", { skip: enough ? false : "zu wenige vergleichbare Titel" }, () => {
  const K = require(join(root, "quant/engines/technical/candlesticks.js"));
  const Model = require(join(root, "technical/engine/model.js"));
  const off = [];
  let marked = 0;
  for (const { tk, i, b } of titles) {
    const t = b.close.length - 1, S = { dates: b.timestamps, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume };
    const pats = K.detect({ open: b.open, high: b.high, low: b.low, close: b.close }, { only: Object.keys(Q.CANDLE_TYPES) }).patterns;
    const marks = Model.candleMarks(S, pats, K.PATTERNS, Q.CANDLE_TYPES, Math.max(0, t - 62));
    const last = (kind) => (marks.find((m) => m.time === b.timestamps[t] && m.kind === kind) || { ids: [] }).ids.slice().sort();
    marked += marks.length;
    for (const [kind, col] of [["bull", "candleBullish"], ["bear", "candleBearish"], ["neutral", "candleNeutral"]]) {
      if (c[col][i] === null) continue;
      if (JSON.stringify(last(kind)) !== JSON.stringify(c[col][i].slice().sort())) off.push(tk + " " + col + " chart=" + last(kind) + " screener=" + c[col][i]);
    }
    for (const m of marks) assert.ok(m.kind === "neutral" ? m.price === S.close[S.dates.indexOf(m.time)] : m.kind === "bull" ? m.price === S.low[S.dates.indexOf(m.time)] : m.price === S.high[S.dates.indexOf(m.time)]);
    assert.ok(marks.filter((m) => m.label).length <= 2, "hoechstens eine Beschriftung je Richtung");
  }
  assert.deepEqual(off, []);
  assert.ok(marked > titles.length, "Marken vorhanden (" + marked + ")");
});

test("Jedes Indikatorfeld des Screeners hat eine Darstellung in Chart Studio (model.js#FIELD_CHART)", () => {
  const Model = require(join(root, "technical/engine/model.js"));
  const layers = new Set(Model.CHART_LAYERS.map((x) => x[0])), panes = new Set(Model.CHART_PANES.map((x) => x[0]));
  const skip = new Set(["Ereignisse", "Kurs", "Datenqualität", "Chartmuster", "Kerzenmuster"]);
  const open = [];
  for (const f of Q.FIELDS.filter((x) => !skip.has(x.group))) {
    assert.ok(f.id in Model.FIELD_CHART, "ohne Eintrag: " + f.id);
    const m = Model.FIELD_CHART[f.id];
    if (m === null) { open.push(f.id); continue; }
    if (m[0] === "layer") assert.ok(layers.has(m[1]), f.id + " -> Schicht " + m[1]);
    else if (m[0] === "pane") assert.ok(panes.has(m[1]), f.id + " -> Unterfenster " + m[1]);
    else assert.ok(["price", "weekly", "signals"].includes(m[0]), f.id);
  }
  assert.deepEqual(open, [], "seit G4 hat jedes Feld eine Darstellung");
});

test("Eingefroren: Chart Studio (model.js#seriesState) = Spalte frozenSince der Trefferzeile, ganzes Universum", { skip: c.frozenSince ? false : "Datensatz vor screen-row 1.10.0 (ohne frozenSince)" }, () => {
  const Model = require(join(root, "technical/engine/model.js"));
  const off = [];
  let compared = 0, frozen = 0;
  for (const file of readdirSync(SH).filter((x) => /^[A-Z0-9_-]{2}\.json\.gz$/.test(x)).sort()) {
    const inst = JSON.parse(gunzipSync(readFileSync(join(SH, file)))).instruments || {};
    for (const tk of Object.keys(inst)) {
      const i = row.get(tk), b = inst[tk].bars;
      if (i === undefined || !b || String(b.timestamps[b.timestamps.length - 1]).slice(0, 10) !== c.asOf[i]) continue;
      const st = Model.seriesState(b.timestamps, b.close, screener.asOf, Staleness);
      compared++; if (st.frozenSince) frozen++;
      if (st.frozenSince !== (c.frozenSince[i] || null)) off.push(tk + " chart=" + st.frozenSince + " screener=" + c.frozenSince[i]);
    }
  }
  assert.deepEqual(off, [], compared + " Titel, " + frozen + " eingefroren");
});

test("Relative Staerke: Unterfenster in Chart Studio (model.js#relativeStrength) = rs3m/rs6m/rsPositive der Trefferzeile", { skip: enough ? false : "zu wenige vergleichbare Titel" }, () => {
  const Model = require(join(root, "technical/engine/model.js"));
  const spy = JSON.parse(readFileSync(join(root, Model.BENCHMARK_PATH.slice(1)), "utf8"));
  const pts = spy.points.filter((p) => Number.isFinite(p[1])), bm = { dates: pts.map((p) => p[0]), close: pts.map((p) => p[1]) };
  const off = [];
  let both = 0;
  for (const { tk, i, b } of titles) {
    const t = b.close.length - 1;
    for (const [w, col] of [[63, "rs3m"], [126, "rs6m"]]) {
      const v = Model.relativeStrength(b.timestamps, b.close, bm, w)[t], chart = Number.isFinite(v) ? v : null, scr = c[col][i];
      if ((chart === null) !== (scr === null) || (chart !== null && Math.abs(chart - scr) > 0.00006)) off.push(tk + " " + col + " chart=" + chart + " screener=" + scr);
      /* rsPositive ist in screen-row.js die gerundete Spalte rs6m > 0 (4 Stellen, wie die Vorlage „rs6m gt 0“).
         Ein Chartwert unter 0,00005 rundet dort auf 0 und zaehlt nicht als positiv (RS am 15.12.2026: +0,0000295). */
      if (chart !== null && w === 126) { both++; if ((Math.round(chart * 1e4) / 1e4 > 0) !== c.rsPositive[i]) off.push(tk + " rsPositive"); }
    }
  }
  assert.deepEqual(off, []);
  assert.ok(both > titles.length / 2, "Werte vorhanden (" + both + ")");
});

test("Orakel folgt Chart Studio: EMA 20/50 aus bundle.chartSeries, Fensterrechnung nur ohne diese Reihe (technical/app.js)", () => {
  const app = readFileSync(join(root, "technical/app.js"), "utf8");
  for (const p of [20, 50]) assert.ok(app.includes("values: X.cs.ema" + p + " || X.ind.ema" + p), "app.js zeichnet EMA " + p + " anders als das Orakel");
  /* Startwert-Abhaengigkeit des Fensters: ein Titel, der seit dem Fensterstart auf ein Zwanzigstel gefallen ist */
  const n = 270, close = Array.from({ length: n }, (_, k) => (k < 50 ? 400 + 8 * k : 2.25));
  const S = { dates: close.map((_, k) => String(k)), open: close, high: close, low: close, close, volume: close.map(() => 1) };
  const win = I.compute(S, "ema", { period: 50 }).values[n - 1];
  assert.ok(win > 2.25, "Fenster-EMA traegt noch den Startwert (" + win + ")");
  assert.equal(CHART.aboveEma50[0](S, n - 1, { ema50: close.map(() => 2.2491) }), true);
  assert.equal(CHART.aboveEma50[0](S, n - 1, { ema50: close.map(() => 2.25) }), undefined);
  assert.equal(CHART.aboveEma50[0](S, n - 1, null), false);
});
