/* =========================================================================
   VISION UNIVERSE — core/search.js

   EINE Suchlogik für alle Suchfelder (Discover/globale Suche, Fundamental,
   Screener „Aktie suchen“, Fachbegriffe). UMD, ohne Abhängigkeiten,
   deterministisch.

   Rangfolge (kleiner ist besser), genaue Treffer stehen IMMER vor unscharfen:
     0  Name oder Name ohne Rechtsform ist genau die Eingabe
     1  Kürzel ist genau die Eingabe ("brk.b", "brk-b", "brk b", "brkb")
     2  Name oder Kürzel beginnt mit der Eingabe
     3  Kennung (Alias, ISIN, WKN) passt
     4  Eingabe steht im Namen/Kürzel oder jedes Wort der Eingabe beginnt ein Wort des Namens
     5  unscharf: Tippfehler (Damerau-Levenshtein mit Längenschranke)

   Unscharf wird nur gesucht, wenn die genaue Suche weniger als FUZZY_BELOW
   Treffer hat, die Eingabe keine Kennung (ISIN/WKN) ist und ein Wort der
   Eingabe mindestens FUZZY_MIN Zeichen hat. Eingaben mit 1–3 Zeichen je Wort
   werden nie unscharf gesucht. Kürzel werden nie unscharf verglichen
   (jede Vier-Buchstaben-Eingabe läge sonst neben Dutzenden Kürzeln).
   ========================================================================= */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {};
  root.VUCore.Search = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var FUZZY_MIN = 4;      // kürzere Wörter nie unscharf
  var FUZZY_BELOW = 5;    // unscharf nur, wenn die genaue Suche weniger Treffer hat
  var RANK_FUZZY = 5;

  function normalize(v) { return String(v == null ? '' : v).normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/ß/g, 'ss').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  /** Name ohne Rechtsform und Gattung am Ende ("SAP SE" -> "sap", "Alphabet Class A" -> "alphabet"). */
  function companyKey(v) { return normalize(v).replace(/(?:\s+(?:se|ag|aktiengesellschaft|sa|s a|nv|n v|inc|incorporated|corp|corporation|plc|holding|holdings|technologies|class [ab]))+$/g, '').trim(); }
  function compact(s) { return s.replace(/ /g, ''); }
  /** Erlaubte Tippfehler je Wortlänge: 4–6 Zeichen einer, ab 7 Zeichen zwei. */
  function allowance(length) { return length < FUZZY_MIN ? 0 : length < 7 ? 1 : 2; }

  /** Damerau-Levenshtein (Vertauschung benachbarter Zeichen zählt als ein Fehler), mit Schranke: mehr als max -> max + 1. */
  function distance(a, b, max) {
    var la = a.length, lb = b.length;
    if (Math.abs(la - lb) > max) return max + 1;
    var before = null, prev = new Array(lb + 1), cur, i, j, best, cost, v;
    for (j = 0; j <= lb; j++) prev[j] = j;
    for (i = 1; i <= la; i++) {
      cur = new Array(lb + 1); cur[0] = i; best = i;
      for (j = 1; j <= lb; j++) {
        cost = a.charCodeAt(i - 1) === b.charCodeAt(j - 1) ? 0 : 1;
        v = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + cost);
        if (before && i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, before[j - 2] + 1);
        cur[j] = v; if (v < best) best = v;
      }
      if (best > max) return max + 1;
      before = prev; prev = cur;
    }
    return prev[lb];
  }

  /** Form der Eingabe: vollständige ISIN, WKN (6 Zeichen mit mindestens einer Ziffer) oder nichts davon. */
  function identifier(query) {
    var c = String(query == null ? '' : query).toUpperCase().replace(/[\s.\-]/g, '');
    if (/^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(c)) return 'ISIN';
    if (/^[A-Z0-9]{6}$/.test(c) && /[0-9]/.test(c)) return 'WKN';
    return null;
  }
  /** WKN aus einer deutschen ISIN: DE + 000 + WKN (6 Zeichen) + Prüfziffer. Nur bei genau diesem Aufbau, sonst null. */
  function wknFromIsin(isin) { var m = /^DE000([A-Z0-9]{6})[0-9]$/.exec(String(isin || '').toUpperCase()); return m ? m[1] : null; }

  /* Vorbereitung je Liste genau einmal (WeakMap): normalisierte Felder und ein Wortverzeichnis,
     damit jedes verschiedene Wort je Abfrage nur einmal verglichen wird. */
  var compiled = new WeakMap();
  function plain(item) { return { name: item.n, ticker: item.ticker || item.s, ids: (item.aliases || []).concat(item.isin || []), wkn: wknFromIsin(item.isin) }; }
  function compile(list, get) {
    var hit = compiled.get(list);
    if (hit && hit.get === get) return hit;
    var vocabulary = [], seen = new Map(), docs = [];
    for (var i = 0; i < list.length; i++) {
      var item = list[i]; if (item == null) continue;
      var f = get(item) || {}, n = normalize(f.name), brand = companyKey(f.name), ticker = normalize(f.ticker), words = [];
      (n ? n.split(' ') : []).forEach(function (w) {
        var k = seen.get(w); if (k === undefined) { k = vocabulary.length; vocabulary.push(w); seen.set(w, k); }
        if (words.indexOf(k) < 0) words.push(k);
      });
      docs.push({ item: item, n: n, brand: brand, brandC: compact(brand), ticker: ticker, tickerC: compact(ticker), words: words,
        ids: (f.ids || []).map(normalize).filter(Boolean), idsC: (f.ids || []).map(function (x) { return compact(normalize(x)); }).filter(Boolean), wkn: f.wkn ? String(f.wkn).toLowerCase() : null });
    }
    hit = { get: get, docs: docs, vocabulary: vocabulary };
    compiled.set(list, hit);
    return hit;
  }

  function exactRank(d, q, qc) {
    if (d.n === q || (d.brand && d.brand === q)) return 0;
    if (d.ticker && (d.ticker === q || d.tickerC === qc)) return 1;
    if (d.n.indexOf(q) === 0 || d.brand.indexOf(q) === 0 || (d.ticker && (d.ticker.indexOf(q) === 0 || d.tickerC.indexOf(qc) === 0))) return 2;
    if (d.wkn && d.wkn === qc) return 3;
    for (var i = 0; i < d.ids.length; i++) if (d.ids[i].indexOf(q) === 0 || d.idsC[i].indexOf(qc) === 0) return 3;
    if (d.n.indexOf(q) >= 0 || (d.ticker && d.ticker.indexOf(q) >= 0)) return 4;
    return -1;
  }
  /** Kosten je Wort des Verzeichnisses für ein Wort der Eingabe: 0 = Wortanfang passt, sonst Tippfehlerkosten, Infinity = passt nicht. */
  function wordCosts(token, vocabulary, fuzzy) {
    var out = new Float32Array(vocabulary.length), max = fuzzy ? allowance(token.length) : 0, lt = token.length;
    for (var k = 0; k < vocabulary.length; k++) {
      var w = vocabulary[k], c = Infinity;
      if (w.indexOf(token) === 0) c = 0;
      else if (max) {
        var d = distance(token, w, max);
        if (d <= max) c = d;
        /* noch nicht fertig getippt ("micrsof"): Tippfehler gegen den gleich langen Wortanfang, deutlich nachrangig */
        else if (lt >= 5 && w.length > lt + max) { d = distance(token, w.slice(0, lt), max); if (d <= max) c = d + 0.75; }
        if (c !== Infinity && w.charCodeAt(0) !== token.charCodeAt(0)) c += 0.5;
      }
      out[k] = c;
    }
    return out;
  }
  function tokenCost(d, costs) {
    var sum = 0;
    for (var t = 0; t < costs.length; t++) {
      var best = Infinity, c = costs[t];
      for (var w = 0; w < d.words.length; w++) if (c[d.words[w]] < best) best = c[d.words[w]];
      if (best === Infinity) return Infinity;
      sum += best;
    }
    return sum;
  }

  /**
   * find(list, query, options) -> { hits: [{ item, rank, cost, fuzzy }], kind, exact, total }
   *   options.get(item)      -> { name, ticker, ids, wkn } (Vorgabe: Felder n, ticker|s, aliases, isin)
   *   options.accept(item)   -> false blendet einen Eintrag aus (Freigaben, Dubletten); wird nur für Treffer gefragt
   *   options.order(a, b)    -> Reihenfolge bei gleichem Rang (a, b sind Einträge der Liste)
   *   options.limit          -> höchstens so viele Treffer (Vorgabe 14)
   *   options.fuzzy === false schaltet die Tippfehler-Suche ab
   */
  function find(list, query, options) {
    var o = options || {}, q = normalize(query), result = { hits: [], kind: identifier(query), exact: 0, total: 0 };
    if (!list || !list.length) return result;
    var c = compile(list, o.get || plain); // auch bei leerer Eingabe: das Vorwärmen (Suche geöffnet) bereitet die Liste vor
    if (!q) return result;
    var docs = c.docs, qc = compact(q), tokens = q.split(' '), hits = [], rest = [], i, d, rank;
    var prefixCosts = tokens.map(function (t) { return wordCosts(t, c.vocabulary, false); });
    for (i = 0; i < docs.length; i++) {
      d = docs[i]; rank = exactRank(d, q, qc);
      if (rank < 0 && tokens.length > 1 && tokenCost(d, prefixCosts) === 0) rank = 4;
      if (rank < 0) { rest.push(d); continue; }
      if (o.accept && o.accept(d.item) === false) continue;
      hits.push({ item: d.item, rank: rank, cost: 0, fuzzy: false });
    }
    result.exact = hits.length;
    var long = tokens.some(function (t) { return t.length >= FUZZY_MIN; });
    if (o.fuzzy !== false && hits.length < FUZZY_BELOW && !result.kind && long) {
      var costs = tokens.map(function (t) { return wordCosts(t, c.vocabulary, true); }), whole = allowance(qc.length);
      for (i = 0; i < rest.length; i++) {
        d = rest[i];
        var cost = tokenCost(d, costs);
        /* Leerzeichen falsch gesetzt ("micro soft", "berkshirehathaway"): ganze Eingabe gegen den ganzen Namen ohne Rechtsform */
        if (whole && d.brandC && Math.abs(d.brandC.length - qc.length) <= whole) { var w = distance(qc, d.brandC, whole); if (w <= whole && w + 0.25 < cost) cost = w + 0.25; }
        if (cost === Infinity) continue;
        if (o.accept && o.accept(d.item) === false) continue;
        hits.push({ item: d.item, rank: RANK_FUZZY, cost: cost, fuzzy: true });
      }
    }
    hits.sort(function (a, b) { return a.rank - b.rank || a.cost - b.cost || (o.order ? o.order(a.item, b.item) : 0); });
    result.total = hits.length;
    result.hits = hits.slice(0, o.limit || 14);
    return result;
  }

  /** Fachbegriffe (core/search-terms.json: t Titel, d Erklärung, k Stichwörter, g Quelle, href Ziel). Ab drei Zeichen;
      ähnliche Schreibweisen nur, wenn kein Begriff genau passt. */
  function termFields(t) { return { name: t.t, ids: t.k }; }
  function termOrder(a, b) { return a.t.length - b.t.length || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0); }
  function terms(list, query, limit) {
    if (normalize(query).length < 3) return [];
    var r = find(list || [], query, { get: termFields, order: termOrder, limit: limit || 4 });
    return r.hits.filter(function (h) { return !h.fuzzy || r.exact === 0; }).map(function (h) { return h.item; });
  }

  return { terms: terms, normalize: normalize, companyKey: companyKey, distance: distance, allowance: allowance, identifier: identifier, wknFromIsin: wknFromIsin,
    find: find, FUZZY_MIN: FUZZY_MIN, FUZZY_BELOW: FUZZY_BELOW, RANK_FUZZY: RANK_FUZZY };
});
