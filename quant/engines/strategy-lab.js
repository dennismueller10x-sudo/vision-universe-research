/* =========================================================================
   VISION UNIVERSE QUANT — strategy-lab.js             Strategie-Labor (Rechenkern)

   Rechnet eine selbst gewichtete Faktor-Strategie auf Abruf, im Browser oder in Node.
   Rückrechnung, keine Prognose. Reine Funktionen: kein Abruf, keine Uhr.

   Panel (Erzeuger scripts/quant/portfolio/build-strategy-lab-panel.cjs):
     Entscheidung zum vorletzten Wochenschluss eines Monats, Ausführung zum letzten. Periode k läuft von der
     Ausführung k bis zur Ausführung k+1 und heißt nach dem Monat, in dem sie fast ganz liegt (Folgemonat).
     Je Periode: zuerst die handelbaren Titel nach Börsenwert, danach nur noch gehaltene („carry“, nicht wählbar).
     Ränge 0–1000 in Zehnteln (höher = mehr von der Eigenschaft), 65535 = fehlt; ganze Zahlen ließen sich bis zu
     15 von 1.500 Titeln einen Rang teilen, und der Börsenwert entschied über kleine Depots. Monatsertrag als (1+r)·5000, 65535 = noch offen.
     Ab 1.2.0 je Zeile auch Branche (Index in SECTORS), Börsenwert (ln Mio. $ · 1000) und Jahresschwankung (· 10000);
     1.1.0 bleibt lesbar, kann aber weder Branchen-Ausgleich noch Gewichtung (extras = false).
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUStrategyLab = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";
  var VERSION = "strategy-lab-1.2.0", SCHEMA = "strategy-lab-panel-1.2.0", SCHEMA_OLD = "strategy-lab-panel-1.1.0";
  var MISSING = 65535, RANK = 10, OPEN = 65535, SCALE = 5000;
  var MIN_WEIGHT = 0.6;      /* wie der Quant Score: Rang nur, wenn mindestens 60 % des Gewichts belegt sind */
  var FLAT_BPS = 6;          /* Gebühr 1 + Slippage 5 je Seite (portfolio-construction STANDARD); halber Spread kommt je Titel dazu */
  var EVERY = [1, 3, 6, 12], UNIVERSES = [500, 1000, 1500], SIZES = [5, 10, 15, 20, 25, 30, 50];
  /* Branchen wie in den Musterportfolios (Fama/French-12 aus dem SIC-Code, model-portfolios.cjs#ff12). Reihenfolge = Code im Panel. */
  var SECTORS = [["UNKNOWN", "Ohne Angabe"], ["NoDur", "Täglicher Bedarf"], ["Durbl", "Autos und Haushalt"], ["Manuf", "Industrie"], ["Enrgy", "Energie"], ["Chems", "Chemie"], ["BusEq", "Technik"],
    ["Telcm", "Telekommunikation"], ["Utils", "Versorger"], ["Shops", "Handel"], ["Hlth", "Gesundheit"], ["Money", "Finanzen und Immobilien"], ["Other", "Übrige"]];
  var CAPS = [0, 25, 40], WEIGHTINGS = ["equal", "size", "risk"];
  var MIN_SECTOR = 15;       /* Branchen-Ausgleich erst ab so vielen bewerteten Firmen; kleinere Branchen messen sich am ganzen Markt */

  function fail(code) { var e = new Error(code); e.code = code; throw e; }

  /* Datei: uint32 LE Kopflänge · Kopf (JSON) · Spalten hintereinander. */
  function decode(buffer) {
    var bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), len = dv.getUint32(0, true);
    var head = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + len)));
    if (head.schemaVersion !== SCHEMA && head.schemaVersion !== SCHEMA_OLD) fail("PANEL_SCHEMA_UNKNOWN");
    var n = head.rows, at = 4 + len, extras = head.schemaVersion === SCHEMA;
    if (bytes.byteLength !== at + n * ((extras ? 10 : 5) + 2 * head.factors.length)) fail("PANEL_LENGTH_MISMATCH");
    function u16() { var a = new Uint16Array(n), i; for (i = 0; i < n; i++) a[i] = dv.getUint16(at + 2 * i, true); at += 2 * n; return a; }
    function u8() { var a = bytes.slice(at, at + n); at += n; return a; }
    var p = { head: head, title: u16(), ret: u16(), spread: u8(), factor: {} };
    head.factors.forEach(function (f) { p.factor[f] = u16(); });
    p.extras = extras; if (extras) { p.sector = u8(); p.cap = u16(); p.vol = u16(); }
    return p;
  }
  function encode(head, cols) {
    var h = new TextEncoder().encode(JSON.stringify(head)), n = head.rows, out = new Uint8Array(4 + h.length + n * (10 + 2 * head.factors.length)), dv = new DataView(out.buffer), at = 4 + h.length, i;
    dv.setUint32(0, h.length, true); out.set(h, 4);
    [cols.title, cols.ret].forEach(function (c) { for (i = 0; i < n; i++) dv.setUint16(at + 2 * i, c[i], true); at += 2 * n; });
    out.set(cols.spread, at); at += n;
    head.factors.forEach(function (f) { var c = cols.factor[f]; for (i = 0; i < n; i++) dv.setUint16(at + 2 * i, c[i], true); at += 2 * n; });
    out.set(cols.sector, at); at += n;
    [cols.cap, cols.vol].forEach(function (c) { for (i = 0; i < n; i++) dv.setUint16(at + 2 * i, c[i], true); at += 2 * n; });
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
  /* Auswahl aus bewerteten Titeln [{score, order, sector}]. neutral: Rang innerhalb der eigenen Branche statt im ganzen Markt.
     maxSector (Prozent): höchstens so viele der n Titel je Branche, mindestens einer. Gleichstand: größerer Börsenwert zuerst. */
  function order(list, neutral) {
    if (neutral) {
      var groups = {}, set = function (l, all) { var r = ranksOf(l.map(function (x) { return x.score; })); l.forEach(function (x, i) { if (all || l.length >= MIN_SECTOR) x.eff = 100 * (r[i] + 0.5) / l.length; }); };
      set(list, true);
      list.forEach(function (x) { if (x.sector) (groups[x.sector] = groups[x.sector] || []).push(x); });
      Object.keys(groups).forEach(function (k) { set(groups[k], false); });
    } else list.forEach(function (x) { x.eff = x.score; });
    return list.sort(function (a, b) { return b.eff - a.eff || a.order - b.order; });
  }
  function choose(list, c) {
    var sorted = order(list, c.neutral); if (!c.maxSector) return sorted.slice(0, c.n);
    var max = Math.max(1, Math.floor(c.n * c.maxSector / 100 + 1e-9)), n = {}, out = [], i;
    for (i = 0; i < sorted.length && out.length < c.n; i++) { var k = sorted[i].sector || 0; if ((n[k] || 0) < max) { n[k] = (n[k] || 0) + 1; out.push(sorted[i]); } }
    return out;
  }
  /* Gewichte der Auswahl. size = nach Börsenwert, risk = ruhigere Aktien höher (1 / Schwankung). Höchstens 10 % je Aktie
     (bei unter 20 Aktien das Doppelte der Gleichverteilung); der Überschuss geht anteilig an die übrigen. Fehlt ein Wert, zählt der mittlere. */
  function weigh(sel, kind) {
    var n = sel.length; if (!n) return [];
    if (!kind || kind === "equal") return sel.map(function () { return 1 / n; });
    var raw = sel.map(function (x) { var v = kind === "size" ? x.cap : x.vol > 0 ? 1 / x.vol : null; return v > 0 ? v : null; }), ok = raw.filter(function (v) { return v !== null; }).sort(function (a, b) { return a - b; });
    if (!ok.length) return sel.map(function () { return 1 / n; });
    raw = raw.map(function (v) { return v === null ? ok[ok.length >> 1] : v; });
    var cap = Math.min(1, Math.max(0.1, 2 / n)), fixed = raw.map(function () { return false; }), out, again = true;
    while (again) {
      var free = 0, left = 1; raw.forEach(function (v, i) { if (fixed[i]) left -= cap; else free += v; }); again = false;
      out = raw.map(function (v, i) { return fixed[i] ? cap : left * v / free; });
      out.forEach(function (w, i) { if (!fixed[i] && w > cap + 1e-12) { fixed[i] = true; again = true; } });
    }
    return out;
  }
  function needsExtras(c) { return !!(c.neutral || c.maxSector || (c.weighting && c.weighting !== "equal")); }
  function checkConfig(head, c) {
    var w = normalize(c.weights, head.factors);
    if (!w) fail("WEIGHTS_REQUIRED");
    if (EVERY.indexOf(c.every) < 0) fail("EVERY_INVALID");
    if (!(c.universe >= 1) || c.universe > head.maxUniverse) fail("UNIVERSE_INVALID");
    if (!(c.n >= 1 && c.n <= 100 && c.n === Math.floor(c.n))) fail("SIZE_INVALID");
    if (c.weighting && WEIGHTINGS.indexOf(c.weighting) < 0) fail("WEIGHTING_INVALID");
    if (c.maxSector && !(c.maxSector > 0 && c.maxSector <= 100)) fail("MAX_SECTOR_INVALID");
    if (needsExtras(c) && head.schemaVersion !== SCHEMA) fail("PANEL_WITHOUT_SECTORS");
    return w;
  }
  /* Die n bestplatzierten Titel der Periode k. Gleichstand: größerer Börsenwert zuerst. */
  function pick(p, k, w, c) {
    var per = p.head.periods[k], end = per.at + Math.min(per.eligible, c.universe), list = [], i, s;
    for (i = per.at; i < end; i++) {
      if (c.survivorsOnly && p.head.titles[p.title[i]][1]) continue;
      s = score(w, function (f) { var v = p.factor[f][i]; return v === MISSING ? null : v / RANK; });
      if (s !== null) list.push({ row: i, order: i, title: p.title[i], score: s, sector: p.extras ? p.sector[i] : 0 });
    }
    list = choose(list, c);
    if (p.extras) list.forEach(function (x) { x.cap = p.cap[x.row] === MISSING ? null : Math.exp(p.cap[x.row] / 1000); x.vol = p.vol[x.row] === MISSING ? null : p.vol[x.row] / 1e4; });
    return list;
  }

  /* Ein Lauf. Rückgabe: Monatsreihe, Umschichtungen, Kosten, Bestand der letzten Umschichtung. */
  function run(p, c) {
    var head = p.head, w = checkConfig(head, c), P = head.periods, first = 0, K = P.length, k, i;
    if (c.from) while (first < K && P[first].from < c.from) first++;
    while (K > first && P[K - 1].open) K--;
    var nav = 1, bench = 1, equal = 1, cash = 1, held = new Map(), months = [], parts = c.detail && p.extras ? [] : null, rebalances = [], turnover = 0, costs = 0, delistedHeld = 0, since = 0;
    for (k = first; k < K; k++) {
      var per = P[k], paid = 0;
      if ((k - first) % c.every === 0) {
        var sel = pick(p, k, w, c), target = new Map(), shares = weigh(sel, c.weighting), traded = 0, cost = 0;
        sel.forEach(function (x, i) { target.set(x.title, { w: shares[i], hs: p.spread[x.row], s: x.sector }); });
        held.forEach(function (h, t) { var d = Math.abs((target.has(t) ? target.get(t).w : 0) - h.w); traded += d; cost += d * (FLAT_BPS + h.hs) / 1e4; });
        target.forEach(function (x, t) { if (!held.has(t)) { traded += x.w; cost += x.w * (FLAT_BPS + x.hs) / 1e4; } });
        rebalances.push({ k: k, date: per.from, titles: sel.map(function (x) { return x.title; }), sectors: sel.map(function (x) { return x.sector; }), weights: shares, inn: sel.filter(function (x) { return !held.has(x.title); }).length, out: Array.from(held.keys()).filter(function (t) { return !target.has(t); }).length });
        held = target; cash = sel.length ? 0 : 1; turnover += traded / 2;
        if (c.costs !== false) { nav *= 1 - cost; costs += cost; paid = cost; }
      }
      /* Erträge der Periode: gewählte und weiter gehaltene Titel; ein Titel ohne Zeile ist beendet und liegt als Geld. */
      var ret = new Map(), eqSum = 0, eqN = 0, lastE = per.at + Math.min(per.eligible, c.universe), secSum = [], secN = [];
      for (i = per.at; i < per.at + per.rows; i++) {
        var r = p.ret[i] / SCALE - 1;
        if (held.has(p.title[i])) { ret.set(p.title[i], r); if (parts && p.sector[i]) held.get(p.title[i]).s = p.sector[i]; }
        if (i < lastE && !(c.survivorsOnly && head.titles[p.title[i]][1])) { eqSum += r; eqN++; if (parts) { var q = p.sector[i]; secSum[q] = (secSum[q] || 0) + r; secN[q] = (secN[q] || 0) + 1; } }
      }
      var port = 0;
      held.forEach(function (h, t) { if (ret.has(t)) port += h.w * ret.get(t); });
      if (parts) parts.push({ cost: paid, secSum: secSum, secN: secN, eqN: eqN, held: Array.from(held, function (e) { return { title: e[0], w: e[1].w, s: e[1].s, r: ret.has(e[0]) ? ret.get(e[0]) : 0 }; }) });
      held.forEach(function (h, t) { var g = ret.has(t) ? ret.get(t) : 0; h.w = port > -1 ? h.w * (1 + g) / (1 + port) : 0; });
      var eq = eqN ? eqSum / eqN : 0;
      nav *= 1 + port; bench *= 1 + per.bench; equal *= 1 + eq;
      months.push({ from: per.from, to: per.to, month: per.month, port: months.length ? nav / since - 1 : nav - 1, bench: per.bench, equal: eq, nav: nav, benchNav: bench, equalNav: equal });
      since = nav;
    }
    if (months.length < 1) return { version: VERSION, state: "NO_HISTORY", months: [] };
    var all = new Set(); rebalances.forEach(function (r) { r.titles.forEach(function (t) { all.add(t); }); });
    all.forEach(function (t) { if (head.titles[t][1]) delistedHeld++; });
    return { version: VERSION, state: "RUN", config: { weights: w, n: c.n, every: c.every, universe: c.universe, costs: c.costs !== false, survivorsOnly: !!c.survivorsOnly, neutral: !!c.neutral, maxSector: c.maxSector || 0, weighting: c.weighting || "equal" }, months: months, parts: parts, rebalances: rebalances,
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
  /* Kennzahlen gegen den Vergleichsmaßstab, wie sie professionelle Berichte führen; aus Monatserträgen, auf ein Jahr gerechnet. */
  function relative(run) {
    var M = run.months, n = M.length, i; if (n < 12) return null;
    var mean = function (f) { return M.reduce(function (a, m) { return a + f(m); }, 0) / n; };
    var mp = mean(function (m) { return m.port; }), mb = mean(function (m) { return m.bench; }), cov = 0, vb = 0, peak = 1, since = 0, water = 0, worst = null, ahead = 0;
    M.forEach(function (m) { cov += (m.port - mp) * (m.bench - mb); vb += (m.bench - mb) * (m.bench - mb); if (m.port > m.bench) ahead++; if (m.nav >= peak) { peak = m.nav; since = 0; } else water = Math.max(water, ++since); });
    for (i = 11; i < n; i++) { var t = M[i].nav / (i === 11 ? 1 : M[i - 12].nav) - 1; if (!worst || t < worst.value) worst = { value: t, to: M[i].to }; }
    var te = vol(M.map(function (m) { return m.port - m.bench; }));
    return { trackingError: te, informationRatio: te > 0 ? (mp - mb) * 12 / te : null, beta: vb > 0 ? cov / vb : null, monthsAhead: ahead, months: n, worstYear: worst, longestUnderwater: water };
  }
  /* Woher kam der Abstand zum Vergleichsmaßstab? Je Monat restlos zerlegt (Brinson-Fachler gegen alle Aktien der Auswahl, gleich gewichtet):
     Auswahlkreis = alle Aktien minus S&P 500; Branchen = Übergewicht mal Branchenertrag gegen alle; Aktien = Ertrag der gewählten
     Aktien gegen ihre Branche; Kosten. Verkettung nach Carino (logarithmisch), dann auf den Abstand der Jahresrenditen skaliert.
     Die Teile ergeben zusammen genau diesen Abstand. titles: Beitrag je Aktie zum eigenen Ertrag vor Kosten, ebenso verkettet. */
  function attribute(run) {
    if (!run.parts || run.months.length < 12 || run.months.some(function (m) { return m.port <= -1 || m.bench <= -1; })) return null;
    var M = run.months, n = M.length, sum = { pool: 0, sectors: 0, stocks: 0, costs: 0 }, sec = {}, tit = new Map(), gross = 0;
    M.forEach(function (m, i) {
      var q = run.parts[i], R = m.port, B = m.bench, k = Math.abs(R - B) < 1e-12 ? 1 / (1 + R) : (Math.log(1 + R) - Math.log(1 + B)) / (R - B), g = 0, by = {};
      q.held.forEach(function (h) { var o = by[h.s] || (by[h.s] = { w: 0, c: 0 }); o.w += h.w; o.c += h.w * h.r; g += h.w * h.r; });
      var kg = Math.abs(g) < 1e-12 ? 1 : Math.log(1 + g) / g; gross += kg * g;
      q.held.forEach(function (h) { tit.set(h.title, (tit.get(h.title) || 0) + kg * h.w * h.r); });
      sum.pool += k * (m.equal - B); sum.costs -= k * q.cost * (1 + g);
      var ids = {}; Object.keys(by).forEach(function (s) { ids[s] = 1; }); q.secN.forEach(function (_, s) { ids[s] = 1; });
      Object.keys(ids).forEach(function (s) {
        var o = by[s] || { w: 0, c: 0 }, wb = q.eqN ? (q.secN[s] || 0) / q.eqN : 0, rb = q.secN[s] ? q.secSum[s] / q.secN[s] : m.equal, z = sec[s] || (sec[s] = { sector: Number(s), weight: 0, base: 0, allocation: 0, selection: 0 });
        var a = k * (o.w - wb) * (rb - m.equal), b = k * (o.c - o.w * rb); z.weight += o.w / n; z.base += wb / n; z.allocation += a; z.selection += b; sum.sectors += a; sum.stocks += b;
      });
      if (!q.held.length) sum.stocks -= k * m.equal;
    });
    var last = M[n - 1], lp = Math.log(last.nav) * 12 / n, lb = Math.log(last.benchNav) * 12 / n, cp = Math.exp(lp) - 1, cb = Math.exp(lb) - 1, f = (Math.abs(lp - lb) < 1e-12 ? 1 + cp : (cp - cb) / (lp - lb)) * 12 / n;
    Object.keys(sum).forEach(function (x) { sum[x] *= f; });
    var list = Array.from(tit, function (e) { return { title: e[0], part: e[1] }; }).sort(function (a, b) { return b.part - a.part; }), top = list.slice(0, 10).reduce(function (a, x) { return a + Math.max(0, x.part); }, 0), year = function (v) { return Math.exp(v * 12 / n) - 1; };
    return { excess: cp - cb, parts: sum, sectors: Object.keys(sec).map(function (s) { var z = sec[s]; z.allocation *= f; z.selection *= f; return z; }).sort(function (a, b) { return b.allocation + b.selection - a.allocation - a.selection; }),
      titles: { count: list.length, winners: list.filter(function (x) { return x.part > 0; }).length, gross: year(gross), withoutTop: year(gross - top), top: list.slice(0, 10), bottom: list.slice(-3).reverse() } };
  }
  /* Mittlere Ränge bei Gleichstand; Grundlage der Rangkorrelation. */
  function ranksOf(v) { var o = v.map(function (_, i) { return i; }).sort(function (a, b) { return v[a] - v[b]; }), r = new Array(v.length), i = 0, j, k; while (i < o.length) { j = i; while (j + 1 < o.length && v[o[j + 1]] === v[o[i]]) j++; for (k = i; k <= j; k++) r[o[k]] = (i + j) / 2; i = j + 1; } return r; }
  function corr(a, b) { var n = a.length, ma = 0, mb = 0, x = 0, y = 0, z = 0, i; for (i = 0; i < n; i++) { ma += a[i] / n; mb += b[i] / n; } for (i = 0; i < n; i++) { x += (a[i] - ma) * (b[i] - mb); y += (a[i] - ma) * (a[i] - ma); z += (b[i] - mb) * (b[i] - mb); } return y > 0 && z > 0 ? x / Math.sqrt(y * z) : null; }
  /* Fünftel-Test: jeden Monat alle bewerteten Titel in fünf gleich große Gruppen, gleich gewichtet, ohne Kosten.
     Dazu die Rangkorrelation zwischen Punktzahl und Ertrag des Folgemonats (Informationskoeffizient). */
  function layers(p, c) {
    var head = p.head, w = checkConfig(head, c), nav = [1, 1, 1, 1, 1], ics = [], months = 0, top = 0;
    head.periods.forEach(function (per, k) {
      if (per.open || (c.from && per.from < c.from)) return;
      var list = pick(p, k, w, { n: Infinity, universe: c.universe, neutral: c.neutral }), N = list.length; if (N < 50) return;
      var ret = list.map(function (x) { return p.ret[x.row] / SCALE - 1; }), sum = [0, 0, 0, 0, 0], cnt = [0, 0, 0, 0, 0];
      ret.forEach(function (r, i) { var g = Math.floor(i * 5 / N); sum[g] += r; cnt[g]++; });
      var g = sum.map(function (x, i) { return x / cnt[i]; }); g.forEach(function (x, i) { nav[i] *= 1 + x; }); if (g[0] > g[4]) top++; months++;
      var ic = corr(ranksOf(list.map(function (x) { return x.eff; })), ranksOf(ret)); if (ic !== null) ics.push(ic);
    });
    if (months < 12) return null;
    var m = ics.reduce(function (a, b) { return a + b; }, 0) / ics.length, sd = Math.sqrt(ics.reduce(function (a, b) { return a + (b - m) * (b - m); }, 0) / (ics.length - 1));
    return { months: months, cagr: nav.map(function (v) { return Math.pow(v, 12 / months) - 1; }), topAhead: top, ic: m, icT: sd > 0 ? m / sd * Math.sqrt(ics.length) : null };
  }
  return { VERSION: VERSION, SCHEMA: SCHEMA, MISSING: MISSING, RANK: RANK, OPEN: OPEN, SCALE: SCALE, FLAT_BPS: FLAT_BPS, MIN_WEIGHT: MIN_WEIGHT, EVERY: EVERY, UNIVERSES: UNIVERSES, SIZES: SIZES, SECTORS: SECTORS, CAPS: CAPS, WEIGHTINGS: WEIGHTINGS, MIN_SECTOR: MIN_SECTOR,
    decode: decode, encode: encode, normalize: normalize, score: score, choose: choose, weigh: weigh, needsExtras: needsExtras, pick: pick, run: run, summarize: summarize, relative: relative, attribute: attribute, layers: layers };
});
