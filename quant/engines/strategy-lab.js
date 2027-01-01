/* =========================================================================
   VISION UNIVERSE QUANT — strategy-lab.js             Strategie-Labor (Rechenkern)

   Rechnet eine selbst gewichtete Faktor-Strategie auf Abruf, im Browser oder in Node.
   Forschung, nicht zertifiziert. Reine Funktionen: kein Abruf, keine Uhr.

   Panel (Erzeuger scripts/quant/portfolio/build-strategy-lab-panel.cjs):
     Entscheidung zum vorletzten Wochenschluss eines Monats, Ausführung zum letzten. Periode k läuft von der
     Ausführung k bis zur Ausführung k+1 und heißt nach dem Monat, in dem sie fast ganz liegt (Folgemonat).
     Je Periode: zuerst die handelbaren Titel nach Börsenwert, danach nur noch gehaltene („carry“, nicht wählbar).
     Ränge 0–1000 in Zehnteln (höher = mehr von der Eigenschaft), 65535 = fehlt; ganze Zahlen ließen sich bis zu
     15 von 1.500 Titeln einen Rang teilen, und der Börsenwert entschied über kleine Depots. Monatsertrag als (1+r)·5000, 65535 = noch offen.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUStrategyLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = "strategy-lab-1.1.0", SCHEMA = "strategy-lab-panel-1.1.0";
  var MISSING = 65535, RANK = 10, OPEN = 65535, SCALE = 5000;
  var MIN_WEIGHT = 0.6;      /* wie der Quant Score: Rang nur, wenn mindestens 60 % des Gewichts belegt sind */
  var FLAT_BPS = 6;          /* Gebühr 1 + Slippage 5 je Seite (portfolio-construction STANDARD); halber Spread kommt je Titel dazu */
  var EVERY = [1, 3, 6, 12], UNIVERSES = [500, 1000, 1500], SIZES = [5, 10, 15, 20, 25, 30, 50];

  function fail(code) { var e = new Error(code); e.code = code; throw e; }

  /* Datei: uint32 LE Kopflänge · Kopf (JSON) · Spalten hintereinander. */
  function decode(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), len = dv.getUint32(0, true);
    var head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len)));
    if (head.schemaVersion !== SCHEMA) fail("PANEL_SCHEMA_UNKNOWN");
    var n = head.rows, at = 4 + len;
    if (bytes.byteLength !== at + n * (5 + 2 * head.factors.length)) fail("PANEL_LENGTH_MISMATCH");
    function u16() { var a = new Uint16Array(n), i; for (i = 0; i < n; i++) a[i] = dv.getUint16(at + 2 * i, true); at += 2 * n; return a; }
    function u8() { var a = bytes.slice(at, at + n); at += n; return a; }
    var p = { head: head, title: u16(), ret: u16(), spread: u8(), factor: {} };
    head.factors.forEach(function (f) { p.factor[f] = u16(); });
    return p;
  }
  function encode(head, cols) {
    var h = new TextEncoder().encode(JSON.stringify(head)), n = head.rows, out = new Uint8Array(4 + h.length + n * (5 + 2 * head.factors.length)), dv = new DataView(out.buffer), at = 4 + h.length, i;
    dv.setUint32(0, h.length, true); out.set(h, 4);
    [cols.title, cols.ret].forEach(function (c) { for (i = 0; i < n; i++) dv.setUint16(at + 2 * i, c[i], true); at += 2 * n; });
    out.set(cols.spread, at); at += n;
    head.factors.forEach(function (f) { var c = cols.factor[f]; for (i = 0; i < n; i++) dv.setUint16(at + 2 * i, c[i], true); at += 2 * n; });
    return out;
  }

  function normalize(weights, known) {
    var out = {}, sum = 0;
    Object.keys(weights || {}).forEach(function (k) { var v = Number(weights[k]); if ((!known || known.indexOf(k) >= 0) && v > 0 && isFinite(v)) { out[k] = v; sum += v; } });
    if (!(sum > 0)) return null;
    Object.keys(out).forEach(function (k) { out[k] /= sum; });
    return out;
  }
  /* Gewichteter Rang eines Titels. get(f) → 0–100 oder null. null = zu wenig belegt. */
  function score(w, get) {
    var s = 0, have = 0, k, v;
    for (k in w) { v = get(k); if (v !== null && v !== undefined) { s += w[k] * v; have += w[k]; } }
    return have >= MIN_WEIGHT - 1e-9 ? s / have : null;
  }
  function checkConfig(head, c) {
    var w = normalize(c.weights, head.factors);
    if (!w) fail("WEIGHTS_REQUIRED");
    if (EVERY.indexOf(c.every) < 0) fail("EVERY_INVALID");
    if (!(c.universe >= 1) || c.universe > head.maxUniverse) fail("UNIVERSE_INVALID");
    if (!(c.n >= 1 && c.n <= 100 && c.n === Math.floor(c.n))) fail("SIZE_INVALID");
    return w;
  }
  /* Die n bestplatzierten Titel der Periode k. Gleichstand: größerer Börsenwert zuerst. */
  function pick(p, k, w, c) {
    var per = p.head.periods[k], end = per.at + Math.min(per.eligible, c.universe), list = [], i, s;
    for (i = per.at; i < end; i++) {
      if (c.survivorsOnly && p.head.titles[p.title[i]][1]) continue;
      s = score(w, function (f) { var v = p.factor[f][i]; return v === MISSING ? null : v / RANK; });
      if (s !== null) list.push([s, i]);
    }
    list.sort(function (a, b) { return b[0] - a[0] || a[1] - b[1]; });
    return list.slice(0, c.n).map(function (x) { return { row: x[1], title: p.title[x[1]], score: x[0] }; });
  }

  /* Ein Lauf. Rückgabe: Monatsreihe, Umschichtungen, Kosten, Bestand der letzten Umschichtung. */
  function run(p, c) {
    var head = p.head, w = checkConfig(head, c), P = head.periods, first = 0, K = P.length, k, i;
    if (c.from) while (first < K && P[first].from < c.from) first++;
    while (K > first && P[K - 1].open) K--;
    var nav = 1, bench = 1, equal = 1, cash = 1, held = new Map(), months = [], rebalances = [], turnover = 0, costs = 0, delistedHeld = 0, since = 0;
    for (k = first; k < K; k++) {
      var per = P[k];
      if ((k - first) % c.every === 0) {
        var sel = pick(p, k, w, c), target = new Map(), each = sel.length ? 1 / sel.length : 0, traded = 0, cost = 0;
        sel.forEach(function (x) { target.set(x.title, { w: each, hs: p.spread[x.row] }); });
        held.forEach(function (h, t) { var d = Math.abs((target.has(t) ? target.get(t).w : 0) - h.w); traded += d; cost += d * (FLAT_BPS + h.hs) / 1e4; });
        target.forEach(function (x, t) { if (!held.has(t)) { traded += x.w; cost += x.w * (FLAT_BPS + x.hs) / 1e4; } });
        rebalances.push({ k: k, date: per.from, titles: sel.map(function (x) { return x.title; }), inn: sel.filter(function (x) { return !held.has(x.title); }).length, out: Array.from(held.keys()).filter(function (t) { return !target.has(t); }).length });
        held = target; cash = sel.length ? 0 : 1; turnover += traded / 2;
        if (c.costs !== false) { nav *= 1 - cost; costs += cost; }
      }
      /* Erträge der Periode: gewählte und weiter gehaltene Titel; ein Titel ohne Zeile ist beendet und liegt als Geld. */
      var ret = new Map(), eqSum = 0, eqN = 0, lastE = per.at + Math.min(per.eligible, c.universe);
      for (i = per.at; i < per.at + per.rows; i++) {
        var r = p.ret[i] / SCALE - 1;
        if (held.has(p.title[i])) ret.set(p.title[i], r);
        if (i < lastE && !(c.survivorsOnly && head.titles[p.title[i]][1])) { eqSum += r; eqN++; }
      }
      var port = 0;
      held.forEach(function (h, t) { if (ret.has(t)) port += h.w * ret.get(t); });
      held.forEach(function (h, t) { var g = ret.has(t) ? ret.get(t) : 0; h.w = port > -1 ? h.w * (1 + g) / (1 + port) : 0; });
      var eq = eqN ? eqSum / eqN : 0;
      nav *= 1 + port; bench *= 1 + per.bench; equal *= 1 + eq;
      months.push({ from: per.from, to: per.to, month: per.month, port: months.length ? nav / since - 1 : nav - 1, bench: per.bench, equal: eq, nav: nav, benchNav: bench, equalNav: equal });
      since = nav;
    }
    if (months.length < 1) return { version: VERSION, state: "NO_HISTORY", months: [] };
    var all = new Set(); rebalances.forEach(function (r) { r.titles.forEach(function (t) { all.add(t); }); });
    all.forEach(function (t) { if (head.titles[t][1]) delistedHeld++; });
    return { version: VERSION, state: "RUN", config: { weights: w, n: c.n, every: c.every, universe: c.universe, costs: c.costs !== false, survivorsOnly: !!c.survivorsOnly }, months: months, rebalances: rebalances,
      turnoverPerYear: turnover / (months.length / 12), costPerYear: costs / (months.length / 12), distinctTitles: all.size, distinctDelisted: delistedHeld };
  }

  function dd(list) { var peak = 1, m = 0; list.forEach(function (v) { if (v > peak) peak = v; m = Math.min(m, v / peak - 1); }); return m; }
  function vol(r) { var n = r.length; if (n < 2) return null; var m = r.reduce(function (a, b) { return a + b; }, 0) / n; return Math.sqrt(r.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (n - 1) * 12); }
  function side(months, rk, nk) {
    var n = months.length, last = months[n - 1][nk];
    return { total: last - 1, cagr: n >= 12 ? Math.pow(last, 12 / n) - 1 : null, vol: vol(months.map(function (m) { return m[rk]; })), maxDrawdown: dd(months.map(function (m) { return m[nk]; })) };
  }
  function summarize(run) {
    var M = run.months, years = {}, order = [], win5 = 0, n5 = 0, i;
    M.forEach(function (m) {
      var y = m.month.slice(0, 4), o = years[y];
      if (!o) { o = years[y] = { year: y, months: {}, port: 1, bench: 1, equal: 1, n: 0 }; order.push(y); }
      o.months[Number(m.month.slice(5, 7))] = m.port; o.port *= 1 + m.port; o.bench *= 1 + m.bench; o.equal *= 1 + m.equal; o.n++;
    });
    for (i = 60; i <= M.length; i++) { var a = i === 60 ? { nav: 1, benchNav: 1 } : M[i - 61], b = M[i - 1]; n5++; if (b.nav / a.nav > b.benchNav / a.benchNav) win5++; }
    return { from: M[0].from, to: M[M.length - 1].to, monthCount: M.length, portfolio: side(M, "port", "nav"), benchmark: side(M, "bench", "benchNav"), equal: side(M, "equal", "equalNav"),
      years: order.map(function (y) { var o = years[y]; return { year: y, months: o.months, portfolio: o.port - 1, benchmark: o.bench - 1, equal: o.equal - 1, partial: o.n < 12 }; }),
      fiveYear: { windows: n5, ahead: win5 } };
  }
  return { VERSION: VERSION, SCHEMA: SCHEMA, MISSING: MISSING, RANK: RANK, OPEN: OPEN, SCALE: SCALE, FLAT_BPS: FLAT_BPS, MIN_WEIGHT: MIN_WEIGHT, EVERY: EVERY, UNIVERSES: UNIVERSES, SIZES: SIZES,
    decode: decode, encode: encode, normalize: normalize, score: score, pick: pick, run: run, summarize: summarize };
});
