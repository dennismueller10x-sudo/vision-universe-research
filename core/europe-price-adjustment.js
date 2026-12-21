/* Kapitalmassnahmen europaeischer Schlusskursreihen (Splits, Dividenden) aus dem Verhaeltnis zweier Quellen.
 *
 * Marketstack liefert die europaeischen Tagesschluesse unbereinigt (RAW_UNADJUSTED): die Rueckhistorie ist
 * zum Ladezeitpunkt splitbereinigt, neuere Splits stehen als Sprung in der Reihe, Dividenden sind nie bereinigt.
 * Fiscal.ai liefert dieselben Tage bereinigt (Splits und Dividenden, normiert auf den juengsten Stand). Das
 * Verhaeltnis r(d) = Marketstack(d) / Fiscal(d) ist deshalb stueckweise konstant und springt genau an den
 * Ex-Tagen der Massnahmen, die Marketstack nicht bereinigt hat:
 *
 *   k = r(vorher) / r(ab Ex-Tag)
 *   Split (auch Zusammenlegung):  k = Splitfaktor (2:1 -> 2, 1:10 -> 0,1), nahe an einer rationalen Zahl p/q
 *   Bardividende:                 k = 1 / (1 - Dividende / Vortagesschluss), also k leicht ueber 1
 *
 * Gemessen wird nur auf Tagen, an denen BEIDE Quellen einen echten Schluss haben (gefuellte Tage aus
 * europe-close-fill zaehlen nicht, sie stammen selbst aus Fiscal). Die Fiscal-Antwort kommt aus dem ohnehin
 * laufenden Lueckenabruf (0 zusaetzliche Credits) und bleibt im Speicher; veroeffentlicht werden nur die
 * abgeleiteten Ereignisse (Datum, Splitfaktor, Dividende je Aktie), nie Fiscal-Kurse.
 *
 * Pruefungen (sonst kein Ereignis, der Grund wird gezaehlt):
 *   - Basis: am aktuellen Ende stimmen beide Quellen ueberein (|r - 1| <= 3 %), sonst ist die Einheit unklar.
 *   - Stabilitaet: je RULES.window Tage vor und ab dem Schritt liegen innerhalb RULES.stableTolerance um ihren Median.
 *   - Split: k liegt innerhalb RULES.splitTolerance an einem ueblichen Verhaeltnis p:q (ein Term <= 4, der andere <= 100), und der Kurssprung der
 *     Marketstack-Reihe am Ex-Tag verschwindet nach der Bereinigung (sonst stammt der Schritt nicht aus den Kursen).
 *   - Dividende: 0 < Rendite <= RULES.maxDividendYield, hoechstens eine je RULES.minDividendSpacing Messtagen.
 *   - Datum: zwischen dem letzten Messtag davor und dem Ex-Tag liegt kein veroeffentlichter Schluss (sonst ist
 *     unklar, auf welcher Seite er steht).
 *
 * Angewendet werden die Ereignisse ausschliesslich ueber quant/engines/return-series.js#splitFactors (ADR-002):
 * jeder Schluss bekommt splitFactor (1 oder der Faktor am Ex-Tag) und divCash; die Bereinigung rechnet nur
 * splitFactors. Dividenden bleiben in der splitbereinigten Reihe stehen (Vertrag SPLIT_ADJUSTED_PRICE); sie
 * werden fuer eine spaetere Gesamtrendite mitgefuehrt. Die Originalschluesse bleiben unveraendert gespeichert. */
(function (root, factory) {
  'use strict';
  var api = factory(root, typeof module === 'object' && module.exports ? require('../quant/engines/return-series.js') : null);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.EuropePriceAdjustment = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root, nodeReturnSeries) {
  'use strict';
  var VERSION = 'vu-europe-price-adjustment-1';
  var METHOD = 'FISCAL_MARKETSTACK_CLOSE_RATIO';
  /* Splits aus dem Marketstack-split_factor am Sprungtag (scripts/marketstack/europe-gap-venue-fill.mjs, 21.12.2026). */
  var MARKETSTACK_METHOD = 'MARKETSTACK_EOD_SPLIT_FACTOR';
  var RULES = Object.freeze({ window: 5, stableTolerance: 0.004, minStep: 0.003, baseTolerance: 0.03, splitThreshold: 0.25,
    splitTolerance: 0.005, maxSplitTerm: 100, maxSplitSmallTerm: 4, maxDividendYield: 0.2, minDividendSpacing: 15, splitResidualJump: 0.3 });

  function finite(x) { return typeof x === 'number' && isFinite(x) && x > 0; }
  function median(values) { var v = values.slice().sort(function (a, b) { return a - b; }), m = v.length >> 1; return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2; }
  function stable(values, m) { return values.every(function (x) { return Math.abs(x / m - 1) <= RULES.stableTolerance; }); }
  function gcd(a, b) { while (b) { var t = b; b = a % b; a = t; } return a; }
  /** Uebliche Split-Verhaeltnisse: p:q mit q <= 4 (2:1, 3:2, 5:4, 10:1, ...) oder p <= 4 (1:10, 1:25, 2:5, ...), Terme bis 100.
   *  Die einfachste passende Zahl innerhalb der Toleranz, sonst null. */
  function rational(k) {
    var best = null;
    for (var t = 1; t <= RULES.maxSplitTerm; t++) {
      for (var small = 1; small <= RULES.maxSplitSmallTerm; small++) {
        [[t, small], [small, t]].forEach(function (pq) {
          var err = Math.abs(pq[0] / pq[1] / k - 1);
          if (err > RULES.splitTolerance) return;
          var g = gcd(pq[0], pq[1]), c = { p: pq[0] / g, q: pq[1] / g, err: err };
          if (!best || c.p + c.q < best.p + best.q) best = c;
        });
      }
    }
    return best;
  }
  function round(x) { return Number(x.toPrecision(10)); }

  /**
   * Ereignisse einer Reihe ableiten (rein, ohne I/O).
   * @param {{points:Array<[string,number]>, fiscal:Map<string,number>, excluded?:Set<string>}} input
   *   points: veroeffentlichte Marketstack-Reihe (aufsteigend), fiscal: bereinigte Fiscal-Schluesse (nur im Speicher),
   *   excluded: gefuellte Tage (provenance.fill.dates), die nicht gemessen werden.
   * @returns {{status:string, overlap:number, events:Array, rejected:Object}}
   */
  function derive(input) {
    var points = input.points || [], fiscal = input.fiscal, excluded = input.excluded || new Set();
    var out = { status: 'NO_OVERLAP', overlap: 0, events: [], rejected: {} };
    var reject = function (reason) { out.rejected[reason] = (out.rejected[reason] || 0) + 1; };
    var obs = [], index = new Map();
    points.forEach(function (p, i) { index.set(p[0], i); });
    for (var i = 0; i < points.length; i++) {
      var d = points[i][0], f = fiscal && fiscal.get(d);
      if (excluded.has(d) || !finite(points[i][1]) || !finite(f)) continue;
      obs.push({ date: d, at: i, close: points[i][1], r: points[i][1] / f });
    }
    out.overlap = obs.length;
    var W = RULES.window;
    if (obs.length < 2 * W) return out;
    var tail = median(obs.slice(-W).map(function (o) { return o.r; }));
    if (Math.abs(tail - 1) > RULES.baseTolerance) { out.status = 'BASE_MISMATCH'; return out; }
    out.status = 'CHECKED';
    var lastDividend = -Infinity;
    for (var j = W; j <= obs.length - W; j++) {
      var left = obs.slice(j - W, j).map(function (o) { return o.r; }), right = obs.slice(j, j + W).map(function (o) { return o.r; });
      var mL = median(left), mR = median(right), k = mL / mR;
      if (Math.abs(Math.log(k)) < Math.log(1 + RULES.minStep)) continue;
      // Ein Schritt muss genau zwischen j-1 und j liegen: beide Seiten sind in sich ruhig.
      if (!stable(left, mL) || !stable(right, mR)) continue;
      var a = obs[j - 1], b = obs[j];
      if (b.at - a.at !== 1) { reject('DATE_AMBIGUOUS'); continue; }
      if (Math.abs(k - 1) > RULES.splitThreshold) {
        var q = rational(k);
        if (!q) { reject('SPLIT_NOT_RATIONAL'); continue; }
        var factor = q.p / q.q, jump = a.close / b.close / factor;
        if (Math.abs(jump - 1) > RULES.splitResidualJump) { reject('SPLIT_NOT_IN_PRICES'); continue; }
        out.events.push({ date: b.date, kind: 'SPLIT', splitFactor: round(factor), ratio: q.p + ':' + q.q });
      } else if (k > 1) {
        var yieldShare = 1 - 1 / k;
        if (yieldShare > RULES.maxDividendYield) { reject('DIVIDEND_TOO_LARGE'); continue; }
        if (j - lastDividend < RULES.minDividendSpacing) { reject('DIVIDEND_TOO_CLOSE'); continue; }
        lastDividend = j;
        out.events.push({ date: b.date, kind: 'DIVIDEND', divCash: Number((yieldShare * a.close).toPrecision(6)) });
      } else reject('NEGATIVE_SMALL_STEP');
    }
    return out;
  }

  /** Huelle fuer die veroeffentlichte Reihe (nur abgeleitete Ereignisse, keine Fiscal-Werte). */
  function record(result, at) {
    return { version: VERSION, method: METHOD, derivedAt: at, status: result.status,
      events: result.events.map(function (e) { return Object.assign({}, e); }) };
  }

  function valid(actions) {
    return !!actions && actions.version === VERSION && (actions.method === METHOD || actions.method === MARKETSTACK_METHOD) && Array.isArray(actions.events) &&
      actions.events.every(function (e) { return e && typeof e.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        (e.kind === 'SPLIT' ? finite(e.splitFactor) : e.kind === 'DIVIDEND' ? finite(e.divCash) : false); });
  }
  function returnSeries() { return nodeReturnSeries || root.VUReturnSeries || null; }

  /** Bars im Format der Rueckgabereihen (date, close, splitFactor, divCash) aus Punkten und Ereignissen. */
  function bars(points, actions) {
    var split = new Map(), cash = new Map();
    (valid(actions) ? actions.events : []).forEach(function (e) { if (e.kind === 'SPLIT') split.set(e.date, e.splitFactor); else cash.set(e.date, e.divCash); });
    return points.map(function (p) { return { date: p[0], close: p[1], splitFactor: split.has(p[0]) ? split.get(p[0]) : 1, divCash: cash.has(p[0]) ? cash.get(p[0]) : 0 }; });
  }
  function splitCount(points, actions) {
    if (!valid(actions) || !Array.isArray(points) || !points.length) return 0;
    var have = new Set(points.slice(1).map(function (p) { return p[0]; }));
    return actions.events.filter(function (e) { return e.kind === 'SPLIT' && have.has(e.date); }).length;
  }
  function roundClose(x) { return Number(x.toFixed(x < 1 ? 6 : 4)); }

  /**
   * Splitbereinigte Punkte (und Segmente) fuer Anzeige und Kennzahlen. Die Faktoren kommen allein aus
   * ReturnSeries.splitFactors; ohne gueltige Ereignisse oder ohne die Engine bleibt die Reihe unveraendert.
   * @returns {{points:Array, segments:Array|null, splits:number}}
   */
  function adjust(points, segments, actions) {
    var RS = returnSeries(), n = splitCount(points, actions);
    if (!n || !RS || typeof RS.splitFactors !== 'function') return { points: points, segments: segments || null, splits: 0 };
    var factors = RS.splitFactors(bars(points, actions)), map = new Map();
    var adjusted = points.map(function (p, i) { var v = factors[i] === 1 ? p[1] : roundClose(p[1] / factors[i]); map.set(p[0], v); return [p[0], v]; });
    var segs = Array.isArray(segments) ? segments.map(function (g) { return g.map(function (p) { return [p[0], map.has(p[0]) ? map.get(p[0]) : p[1]]; }); }) : null;
    return { points: adjusted, segments: segs, splits: n };
  }

  return { VERSION: VERSION, METHOD: METHOD, MARKETSTACK_METHOD: MARKETSTACK_METHOD, RULES: RULES, derive: derive, record: record, valid: valid, bars: bars, adjust: adjust, rational: rational, splitCount: splitCount };
});
