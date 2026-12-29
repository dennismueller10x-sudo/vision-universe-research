/* =========================================================================
   VISION UNIVERSE — screener/europe-query.js

   SUCHE ÜBER EUROPÄISCHE AKTIEN, für die KI (/ask/) und den Übersetzer
   (workers/vu-ask/src/translate.mjs). Browser und Node, ohne Abhängigkeiten.

   Gerechnet wird auf genau den Zeilen, die der Screener Europa zeigt
   (/screener/data/universe-EUROPE.json, products/screener/producer/build-europe.mjs,
   Regeln in screener/europe-close-metrics.js; Seite screener/europa/europa.js):
   Kurs in Euro und die Kursspalten 1/3/6 Monate, 1 Jahr, Abstand zum
   52-Wochen-Hoch, Abstand zur 50-Tage-Linie, dazu Index und Land. Wie die
   Seite blendet die Suche Aktien aus, deren letzter Schluss mehr als drei
   abgeschlossene Börsentage zurückliegt (MAX_LAG, Börsenkalender
   core/europe-exchange-calendar.js, wenn geladen).

   Der Übersetzer spricht die Feldnamen des US-Screeners (screener/engine/fields.js,
   Verhältnisse 0.1 = 10 %); hier werden sie auf die Europa-Spalten (Prozentpunkte)
   abgebildet. Was es für Europa nicht gibt, wird nicht umgebogen, sondern benannt
   (dropped). Leere Werte erfüllen keine Regel. Keine Empfehlung, keine Schätzung.
   ========================================================================= */
(function (root, factory) {
  'use strict';
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUScreenerEuropeQuery = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var VERSION = 'screener-europe-query-1.0.0';
  /* US-Feld -> Europa-Spalte; scale rechnet die Einheit des US-Felds in die der Spalte um. */
  var FIELDS = {
    perf1m: { col: 'r1m', scale: 100, label: '1 Monat', pct: true },
    perf3m: { col: 'r3m', scale: 100, label: '3 Monate', pct: true },
    perf6m: { col: 'r6m', scale: 100, label: '6 Monate', pct: true },
    perf1y: { col: 'r1y', scale: 100, label: '1 Jahr', pct: true },
    distance52wHigh: { col: 'fromHigh52w', scale: 100, label: 'vom 52-Wochen-Hoch', pct: true },
    priceVsSma50: { col: 'vsSma50', scale: 100, label: 'zur 50-Tage-Linie', pct: true },
    price: { col: 'price', scale: 1, label: 'Kurs', pct: false }
  };
  var INDEXES = ['DAX', 'MDAX', 'SDAX', 'TecDAX', 'EURO STOXX 50', 'CAC 40', 'AEX', 'SMI', 'FTSEMIB', 'FTSE 100', 'IBEX 35', 'BEL 20', 'ATX',
    'OMXS30', 'OMXC25', 'OMXH25', 'OBX', 'PSI', 'ISEQ 20'];
  var COUNTRIES = { DE: 'Deutschland', FR: 'Frankreich', NL: 'Niederlande', BE: 'Belgien', IT: 'Italien', ES: 'Spanien', CH: 'Schweiz', AT: 'Österreich',
    SE: 'Schweden', DK: 'Dänemark', FI: 'Finnland', NO: 'Norwegen', LU: 'Luxemburg', IE: 'Irland', GB: 'Großbritannien', PT: 'Portugal', JE: 'Jersey' };
  var OPS = ['gt', 'gte', 'lt', 'lte', 'eq', 'between'];
  var MAX_LAG = 3;
  var MAX_LIMIT = 100;

  function num(v) { return typeof v === 'number' && isFinite(v) ? v : null; }
  function fold(s) { return String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function indexOf(v) { var f = fold(v); for (var i = 0; i < INDEXES.length; i++) if (fold(INDEXES[i]) === f) return INDEXES[i]; return null; }

  /**
   * Prüft eine Abfrage in US-Feldnamen und bildet sie auf die Europa-Spalten ab.
   * @param {{filters?:Array<{field,op,value,value2,values}>, sort?:{field,dir}, limit?:number}} raw
   * @returns {{v:1, universe:'EUROPE', filters:Array, indexes:string[], countries:string[], sort:{field,col,dir}, limit:number, dropped:string[]}}
   */
  function validate(raw) {
    raw = raw || {};
    var out = { v: 1, universe: 'EUROPE', filters: [], indexes: [], countries: [], sort: null, limit: 25, dropped: [] };
    (Array.isArray(raw.filters) ? raw.filters : []).slice(0, 12).forEach(function (f) {
      var id = f && f.field;
      if (id === 'index') {
        var ix = (Array.isArray(f.values) ? f.values : Array.isArray(f.value) ? f.value : []).map(indexOf).filter(Boolean);
        if (ix.length) ix.forEach(function (x) { if (out.indexes.indexOf(x) < 0) out.indexes.push(x); }); else out.dropped.push('index');
        return;
      }
      if (id === 'country') {
        var cs = (Array.isArray(f.values) ? f.values : Array.isArray(f.value) ? f.value : []).map(function (c) { return String(c).toUpperCase(); }).filter(function (c) { return COUNTRIES[c]; });
        if (cs.length) cs.forEach(function (c) { if (out.countries.indexOf(c) < 0) out.countries.push(c); }); else out.dropped.push('country');
        return;
      }
      var def = FIELDS[id];
      if (!def || OPS.indexOf(f.op) < 0 || num(f.value) === null || (f.op === 'between' && num(f.value2) === null)) { out.dropped.push(String(id)); return; }
      var q = { field: id, col: def.col, op: f.op, value: Math.round(f.value * def.scale * 1e6) / 1e6 };
      if (f.op === 'between') q.value2 = Math.round(f.value2 * def.scale * 1e6) / 1e6;
      out.filters.push(q);
    });
    var s = raw.sort && FIELDS[raw.sort.field];
    if (raw.sort && raw.sort.field && raw.sort.field !== 'none' && !s) out.dropped.push('sort:' + raw.sort.field);
    out.sort = s ? { field: raw.sort.field, col: s.col, dir: raw.sort.dir === 'asc' ? 'asc' : 'desc' } : { field: 'perf1m', col: 'r1m', dir: 'desc' };
    if (Number.isInteger(raw.limit)) out.limit = Math.min(MAX_LIMIT, Math.max(1, raw.limit));
    return out;
  }

  function test(v, f) {
    if (num(v) === null) return false;
    switch (f.op) {
      case 'gt': return v > f.value;
      case 'gte': return v >= f.value;
      case 'lt': return v < f.value;
      case 'lte': return v <= f.value;
      case 'eq': return v === f.value;
      case 'between': return v >= f.value && v <= f.value2;
      default: return false;
    }
  }
  /** Abgeschlossene Börsentage nach dem letzten Schluss (wie screener/europa/europa.js). */
  function lag(row, now, Cal) {
    if (!Cal || typeof Cal.sessions !== 'function' || !row.asOf) return 0;
    try {
      var from = new Date(Date.parse(row.asOf) + 86400000).toISOString().slice(0, 10), to = new Date(now).toISOString().slice(0, 10);
      if (from > to) return 0;
      return Cal.sessions(row.mic, from, to).filter(function (s) { return Date.parse(s.close) <= now; }).length;
    } catch (e) { return 0; }
  }

  /**
   * @param {object[]} rows Zeilen aus universe-EUROPE.json
   * @param {object} q Ergebnis von validate
   * @param {{now?:number, calendar?:object}} [opts]
   * @returns {{universe:number, matched:number, stale:number, rows:object[], scope:object[]}}
   */
  function run(rows, q, opts) {
    var now = opts && opts.now || Date.now(), Cal = opts && opts.calendar;
    var live = (rows || []).filter(function (r) { return lag(r, now, Cal) <= MAX_LAG; });
    var hits = live.filter(function (r) {
      if (q.indexes.length && !(r.indexes || []).some(function (x) { return q.indexes.indexOf(x) >= 0; })) return false;
      if (q.countries.length && q.countries.indexOf(r.country) < 0) return false;
      return q.filters.every(function (f) { return test(r[f.col], f); });
    });
    var col = q.sort.col, dir = q.sort.dir === 'asc' ? 1 : -1;
    hits.sort(function (a, b) {
      var x = num(a[col]), y = num(b[col]);
      if (x === null && y === null) return String(a.name).localeCompare(String(b.name), 'de');
      if (x === null) return 1; if (y === null) return -1;
      return (x - y) * dir || String(a.name).localeCompare(String(b.name), 'de');
    });
    return { universe: live.length, matched: hits.length, stale: (rows || []).length - live.length, rows: hits.slice(0, q.limit), sortCol: col };
  }

  function de(v, d) { return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function pp(v) { return num(v) === null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + de(Math.abs(v), 1) + ' %'; }
  /** Spaltenwert lesbar (Prozentpunkte bzw. Euro). */
  function value(col, v) {
    if (col === 'price') return num(v) === null ? '–' : de(v, 2) + ' €';
    return pp(v);
  }
  function label(col) { for (var k in FIELDS) if (FIELDS[k].col === col) return FIELDS[k].label; return col; }
  var OPTEXT = { gt: 'über', gte: 'mindestens', lt: 'unter', lte: 'höchstens', eq: 'genau' };
  /** Regel-Chips: Index, Land, Filter, Sortierung. */
  function rules(q) {
    var out = [];
    if (q.indexes.length) out.push({ kind: 'index', id: 'index', text: 'Index: ' + q.indexes.join(', ') });
    if (q.countries.length) out.push({ kind: 'country', id: 'country', text: 'Land: ' + q.countries.map(function (c) { return COUNTRIES[c]; }).join(', ') });
    q.filters.forEach(function (f, i) {
      var v = function (x) { return f.col === 'price' ? de(x, 2) + ' €' : (x > 0 ? '+' : x < 0 ? '−' : '') + de(Math.abs(x), 1).replace(/,0$/, '') + ' %'; };
      out.push({ kind: 'filter', id: i, text: label(f.col) + ' ' + (f.op === 'between' ? 'zwischen ' + v(f.value) + ' und ' + v(f.value2) : OPTEXT[f.op] + ' ' + v(f.value)) });
    });
    out.push({ kind: 'sort', id: 'sort', text: 'Sortiert nach ' + label(q.sort.col) + (q.sort.dir === 'asc' ? ', aufsteigend' : ', absteigend') });
    return out;
  }

  return { VERSION: VERSION, FIELDS: FIELDS, INDEXES: INDEXES, COUNTRIES: COUNTRIES, MAX_LAG: MAX_LAG, validate: validate, run: run, rules: rules, value: value, label: label, pp: pp };
});
