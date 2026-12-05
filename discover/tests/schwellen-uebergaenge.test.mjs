/* Schwellen beim Uebergang eines Titels (Steuerung 05.12.2026).

   In vier Tagen fiel der naechtliche Marktdaten-Refresh dreimal an einem Schwellenfall eines einzelnen Titels aus: ANT (10 Schluesse,
   #2634), HYNE (252 Bars: Fuehrerschaftszahl, aber kein Zwoelfmonatskurs, #2650), Abgaenge ohne eingefrorene Forschungsreihe
   (#2629/#2635/#2636). Gemeinsames Muster: eine Schwelle wurde an EINER Stelle geaendert oder war an zwei Stellen verschieden, und der
   erste Titel, der genau auf der Grenze lag, machte den Lauf rot.

   Dieser Test pinnt die Schwellen, an denen ein Titel seinen Zustand wechselt, auf synthetischen Reihen (kein Tagesstand, keine
   Produktionsdaten) und prueft, dass dieselbe Schwelle an jeder Stelle dieselbe ist. Aendert ein PR eine Schwelle, wird er hier rot -
   in seinem eigenen CI, nicht im naechsten Nachtlauf. Dann: die Tabelle bewusst nachziehen, alle Verbraucher pruefen und mit
   scripts/discover/schwellen-harness.mjs den ganzen Erzeuger samt Pruefung auf Grenztiteln laufen lassen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { MIN_POINTS } from "../../scripts/market/publish-discover-series.mjs";

const require = createRequire(import.meta.url);
const MarketFactors = require("../../quant/engines/market-factors.js");
const MarketQuality = require("../../quant/engines/market-quality.js");
const Kurzhistorie = require("../engines/kurzhistorie.js");
const BUILD = readFileSync(new URL("../../scripts/discover/build-discover-data.mjs", import.meta.url), "utf8");

/* N Handelstage (Mo-Fr) bis zum Stichtag, ruhiger Seitwaertsverlauf ohne Ausreisser. */
function bars(n, close = (i) => 20 * (1 + 0.1 * Math.sin(i / 9))) {
  const tage = [];
  for (let d = Date.parse("2026-12-03T00:00:00Z"); tage.length < n; d -= 864e5) {
    const w = new Date(d).getUTCDay();
    if (w !== 0 && w !== 6) tage.unshift(new Date(d).toISOString().slice(0, 10));
  }
  return tage.map((date, i) => {
    const c = close(i);
    return { date, open: c, high: c * 1.01, low: c * 0.99, close: c, volume: 1e6, adjustedOpen: c, adjustedHigh: c * 1.01,
             adjustedLow: c * 0.99, adjustedClose: c, adjustedVolume: 1e6, splitFactor: 1, dividend: 0 };
  });
}
const payload = (n) => ({ ticker: "GRENZ", securityId: "ref_GRENZ", provider: "tiingo", adjustmentStatus: "adjusted", bars: bars(n) });
const BENCH = (() => {
  const b = bars(600, (i) => 100 * Math.pow(1.0005, i));
  return { id: "SPY", returnBasis: "SPLIT_ADJUSTED_PRICE", priceSource: "PROVIDER_COLUMN", adjustmentStatus: "adjusted",
           dates: b.map((x) => x.date), closes: b.map((x) => x.close), last: b[b.length - 1].date, bars: b.length };
})();
function felder(values, p = "") {
  return Object.entries(values).flatMap(([k, v]) => v && typeof v === "object" && !Array.isArray(v) ? felder(v, p + k + ".") : [[p + k, v]]);
}

/* Erste Bar-Zahl, ab der ein Feld der Faktorzeile gerechnet ist (market-factors.js). Eine Rendite ueber w Handelstage braucht w + 1
   Schluesse (1M = 21 -> 22 ... 12M = 252 -> 253); 52-Wochen-Hoch/-Tief und maxDrawdown252d brauchen 252. Unter 30 verwertbaren Bars
   gibt es keine Faktorzeile (market-quality.js, FAIL), deshalb beginnt die Tabelle bei 30. */
const ERSTE_BAR = {
  "sma20": 30, "distanceToSMA20": 30, "returns.1M": 30, "volatility20d": 30, "avgVolume20d": 30, "relativeStrength.1M": 30,
  "sma50": 50, "distanceToSMA50": 50, "avgVolume60d": 60, "volumeRatio20over60": 60, "volumeSpikeRatio": 60, "volatility60d": 61,
  "returns.3M": 64, "momentumAcceleration": 64, "relativeStrength.3M": 64, "sma100": 100, "distanceToSMA100": 100,
  "returns.6M": 127, "relativeStrength.6M": 127, "sma200": 200, "distanceToSMA200": 200, "beta252d": 241,
  "high52w": 252, "low52w": 252, "distanceTo52wHigh": 252, "distanceTo52wLow": 252, "maxDrawdown252d": 252,
  "returns.12M": 253, "return12M1M": 253, "volatility252d": 253, "downsideVolatility252d": 253, "relativeStrength.12M": 253,
  "relativeStrength12M1M": 253
};

test("SU-1 Qualitaetsurteil wechselt bei 1/2, 30 und 252 Bars (keine Faktorzeile unter 30, Warnung bis 251)", () => {
  const urteil = (n) => { const q = MarketQuality.assessSeries(payload(n), { today: "2026-12-03" }); return q.status + "/" + q.statusReason; };
  assert.equal(urteil(1), "FAIL/too_few_bars");
  assert.equal(urteil(2), "FAIL/insufficient_history");
  assert.equal(urteil(29), "FAIL/insufficient_history");
  assert.equal(urteil(30), "WARNING/insufficient_history_for_factors");
  assert.equal(urteil(251), "WARNING/insufficient_history_for_factors");
  assert.equal(urteil(252), "PASS/clean");
  assert.equal(MarketQuality.ASSESS_DEFAULTS.minBarsUsable, 30);
  assert.equal(MarketQuality.ASSESS_DEFAULTS.minBarsForFactors, 252);
});

test("SU-2 Faktorzeile: erste Bar-Zahl je Feld ist gepinnt (Schwelle aendern heisst: diese Tabelle und alle Verbraucher nachziehen)", () => {
  const erste = {};
  for (const n of [29, 30, 49, 50, 59, 60, 61, 63, 64, 99, 100, 126, 127, 199, 200, 240, 241, 251, 252, 253]) {
    const p = payload(n);
    if (MarketQuality.assessSeries(p, { today: "2026-12-03" }).status === "FAIL") continue;
    const f = MarketFactors.computeFactors(Object.assign({ ticker: "GRENZ" }, p), { benchmark: BENCH, module: "quantV2Momentum" });
    assert.equal(f.status, "OK", String(n));
    for (const [k, v] of felder(f.values)) if (typeof v === "number" && Number.isFinite(v) && !(k in erste)) erste[k] = n;
  }
  assert.deepEqual(erste, ERSTE_BAR);
});

test("SU-3 252 Bars: Fuehrerschafts-Felder (52W-Abstand, Drawdown) sind da, der Zwoelfmonatskurs noch nicht (HYNE) - Discover traegt das", () => {
  const f = (n) => MarketFactors.computeFactors(Object.assign({ ticker: "GRENZ" }, payload(n)), { benchmark: BENCH, module: "quantV2Momentum" }).values;
  assert.equal(typeof f(252).distanceTo52wHigh, "number");
  assert.equal(typeof f(252).maxDrawdown252d, "number");
  assert.equal(f(252).returns["12M"], null);
  assert.equal(typeof f(253).returns["12M"], "number");
  /* Der Erzeuger laesst Karten ohne Klartext-Aussage aus der Reihe (#2650) - unabhaengig davon, WARUM die Aussage fehlt. Ohne diese
     Regel wird jeder Titel im Fenster 252 Bars (und jeder andere Titel ohne passende Geschichte) zu einem roten verify-discover-data. */
  assert.match(BUILD, /\.filter\(\(s\) => !!Klartext\.karte\(s, \{ rowId: config\.id \}\)\.story\)/);
  /* Ob der Filter auch Rang, Trefferzahl und Zugehoerigkeit richtig mitnimmt (Lauf 47486122946, Titel ohne Aussage VOR einer Karte),
     prueft kein Regex, sondern der Erzeuger selbst: scripts/discover/schwellen-harness.mjs erzwingt in jeder Reihe Titel ohne Aussage
     auf Platz 1, 2, 4, 8, 30, 31 und laesst Bau und Nachrechnung laufen (ci.yml, Job discover). */
});

test("SU-4 eine Schwelle fuer 'neu an der Boerse': Qualitaet, Kurzreihe/kompakte Reihe, Kurzhistorie-Seite und Kartenindex sagen alle 30", () => {
  /* Unter 30: keine Faktorzeile (Qualitaet FAIL), Kurzreihe (publish-discover-series shortSeries), Kurzhistorie-Seite. Ab 30:
     Faktorzeile, kompakte Reihe, regulaere Karte. Laege eine dieser Grenzen woanders, haette ein Titel genau dort entweder zwei
     Seiten oder keine. */
  assert.equal(MIN_POINTS, 30);
  assert.equal(Kurzhistorie.MIN_BARS, 30);
  assert.equal(MarketQuality.ASSESS_DEFAULTS.minBarsUsable, 30);
  assert.match(BUILD, /payload\.points\.length >= 30\)/, "Kartenindex discoverSeriesIndex liest kompakte Reihen ab 30 Punkten");
});

test("SU-5 Micro-Kursreihe ab 10 Schluessen, Chart der Kurzhistorie-Seite ab 2 (zustandsabhaengig gepruefte Grenze aus #2634)", () => {
  assert.match(BUILD, /function microSeries[\s\S]*?if \(valid\.length < 10\) \{\s*return withheldSeries\("INSUFFICIENT_HISTORY"/);
  assert.match(BUILD, /if \(stock\.seriesPath && bars >= 2\)/);
  /* Der Pruefer verlangt von jeder ausgelieferten Reihendatei im Series-Store mindestens 5 Punkte; die Karten verweisen nur auf
     CALCULATED-Reihen (>= 10), Kurzhistorie-Reihen liegen ausserhalb des Series-Store (discover-series-kurz). */
  const verify = readFileSync(new URL("../../scripts/discover/verify-discover-data.mjs", import.meta.url), "utf8");
  assert.match(verify, /reihe\.points\.length >= 5/);
});
