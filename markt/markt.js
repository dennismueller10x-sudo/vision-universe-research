/* Markt auf einen Blick (/markt/, docs/VU_FREE_DATA_SOURCE_MAP.md §23).
   Alle Märkte kommen über den eigenen Kursdienst (live.visionuniverse.de/markets, worker/src/markets.mjs):
   kein Schlüssel im Browser, und kein fremder Anbieter erfährt die Adresse des Besuchers. */
(function (global) {
  'use strict';
  var MIN = 60000, STEP = 15 * MIN, DAY = 24 * 60 * MIN;
  var SERVICE = 'https://live.visionuniverse.de', QUOTES = SERVICE + '/quote?symbols=';
  /* coin: Hyperliquid (rund um die Uhr). stock: eigener Kursdienst, derselbe wie auf der Aktienseite (Tiingo 24x5). de: veröffentlichter Xetra-Schlusskurs, kein Livekurs.
     idx: Marketstack, verzögert und ohne Uhrzeit. rate: Tageswert der Staatsanleihen, Veränderung in Prozentpunkten.
     long: Quelle für 1, 3, 5 und 10 Jahre. 'hl' = Hyperliquid, 'N225' = Tagesreihe in der Einheit der Zeile, '%QQQ' = nur in Prozent, weil der
     Vergleichswert eine andere Größe hat (QQQ 677 $, US-Tech 100 27.800 Punkte). Sein Kurs wird NIE angezeigt.
     Je Karte höchstens 20 Aktien, das ist die Grenze eines Abrufs beim Kursdienst. */
  var GROUPS = [
    { id: 'indizes', name: 'Indizes', open: true, rows: [
      { coin: 'xyz:XYZ100', name: 'US-Tech 100', digits: 0, long: ['hl', '%QQQ', '%QQQ', '%QQQ'] }, { coin: 'xyz:SP500', name: 'S&P 500', digits: 0, long: ['%SPY', '%SPY', '%SPY', '%SPY'] },
      { idx: 'us30', name: 'Dow Jones', digits: 0, proxy: 'DIA', long: ['%DIA', '%DIA', '%DIA', '%DIA'] }, { idx: 'de40', name: 'DAX', digits: 0, long: ['%DE0005933931', '%DE0005933931', '%DE0005933931', '%DE0005933931'] }, { coin: 'xyz:JP225', name: 'Nikkei 225', digits: 0, long: ['N225', 'N225', 'N225', 'N225'] }] },
    { id: 'rohstoffe', name: 'Rohstoffe und Währungen', rows: [
      { coin: 'xyz:GOLD', name: 'Gold', digits: 2, long: ['XAUUSD', 'XAUUSD', '%GLD', '%GLD'], unit: ' $' }, { coin: 'xyz:SILVER', name: 'Silber', digits: 2, long: ['XAGUSD', 'XAGUSD', '%SLV', '%SLV'], unit: ' $' },
      { coin: 'xyz:BRENTOIL', name: 'Öl (Brent)', digits: 2, long: ['%BRENT', '%BRENT', '%BRENT', '%BRENT'], unit: ' $' }, { coin: 'xyz:EUR', name: 'EUR/USD', digits: 4, long: ['EURUSD', 'EURUSD', 'EURUSD', 'EURUSD'] }] },
    { id: 'zinsen', name: 'Anleiherenditen', rows: [
      { rate: '2Y', series: 'US2Y', name: 'USA 2 Jahre', digits: 2, unit: ' %' }, { rate: '10Y', series: 'US10Y', name: 'USA 10 Jahre', digits: 2, unit: ' %' }, { rate: '30Y', series: 'US30Y', name: 'USA 30 Jahre', digits: 2, unit: ' %' },
      { rate: 'DE10Y', series: 'DE10Y', name: 'Deutschland 10 Jahre', digits: 2, unit: ' %' }] },
    { id: 'krypto', name: 'Krypto', rows: [{ coin: 'BTC', name: 'Bitcoin', digits: 0, long: ['BTCUSD', 'BTCUSD', 'BTCUSD', 'BTCUSD'], unit: ' $' }, { coin: 'ETH', name: 'Ethereum', digits: 0, long: ['ETHUSD', 'ETHUSD', 'ETHUSD', 'ETHUSD'], unit: ' $' }] },
    { id: 'mag7', name: 'Magnificent 7', average: true, rows: [
      { stock: 'NVDA', name: 'NVIDIA' }, { stock: 'AAPL', name: 'Apple' }, { stock: 'MSFT', name: 'Microsoft' }, { stock: 'AMZN', name: 'Amazon' },
      { stock: 'GOOGL', name: 'Alphabet' }, { stock: 'META', name: 'Meta' }, { stock: 'TSLA', name: 'Tesla' }] },
    { id: 'ki', name: 'KI', average: true, rows: [
      { stock: 'PLTR', name: 'Palantir' }, { stock: 'CRWD', name: 'CrowdStrike' }, { stock: 'ORCL', name: 'Oracle' }, { stock: 'CRWV', name: 'CoreWeave' }, { stock: 'NBIS', name: 'Nebius' }, { stock: 'VRT', name: 'Vertiv' }] },
    { id: 'chips', name: 'Chips', average: true, rows: [
      { stock: 'AVGO', name: 'Broadcom' }, { stock: 'TSM', name: 'TSMC' }, { stock: 'ASML', name: 'ASML' }, { stock: 'AMD', name: 'AMD' }, { stock: 'MU', name: 'Micron' }, { stock: 'INTC', name: 'Intel' }] },
    { id: 'finanzen', name: 'Finanzen', average: true, rows: [
      { stock: 'BRK-B', name: 'Berkshire Hathaway' }, { stock: 'JPM', name: 'JPMorgan' }, { stock: 'BAC', name: 'Bank of America' }, { stock: 'GS', name: 'Goldman Sachs' }, { stock: 'V', name: 'Visa' }, { stock: 'MA', name: 'Mastercard' }] },
    { id: 'klassiker', name: 'Klassiker', average: true, rows: [
      { stock: 'LLY', name: 'Eli Lilly' }, { stock: 'UNH', name: 'UnitedHealth' }, { stock: 'JNJ', name: 'Johnson & Johnson' }, { stock: 'WMT', name: 'Walmart' }, { stock: 'COST', name: 'Costco' }, { stock: 'KO', name: 'Coca-Cola' }] },
    { id: 'deutschland', name: 'Deutschland', average: true, close: true, rows: [
      { de: 'ref_SAP_DE_XETR', logo: 'SAP.DE', name: 'SAP' }, { de: 'ref_SIE_DE_XETR', logo: 'SIE.DE', name: 'Siemens' }, { de: 'ref_ALV_DE_XETR', logo: 'ALV.DE', name: 'Allianz' }, { de: 'ref_DTE_DE_XETR', logo: 'DTE.DE', name: 'Deutsche Telekom' }, { de: 'ref_RHM_DE_XETR', logo: 'RHM.DE', name: 'Rheinmetall' }, { de: 'ref_MBG_DE_XETR', logo: 'MBG.DE', name: 'Mercedes-Benz' }, { de: 'ref_BMW_DE_XETR', logo: 'BMW.DE', name: 'BMW' }] }
  ];
  var ROWS = GROUPS.reduce(function (a, g) { return a.concat(g.rows); }, []);
  var STOCKS = ROWS.filter(function (r) { return r.stock; }).map(function (r) { return r.stock; });
  var FMT = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  function ny(ms) {
    var o = {}; FMT.formatToParts(new Date(ms)).forEach(function (p) { o[p.type] = p.value; });
    return { day: o.weekday, min: Number(o.hour) * 60 + Number(o.minute) };
  }
  /* Letzter Handelsschluss: 17:00 New York an einem Werktag. In Viertelstunden zurück, damit die Zeitumstellung stimmt. */
  function lastClose(now) {
    for (var t = Math.floor(now / STEP) * STEP, end = t - 4 * DAY; t > end; t -= STEP) {
      var p = ny(t); if (p.min === 17 * 60 && p.day !== 'Sat' && p.day !== 'Sun') return t;
    }
    return null;
  }
  /* Haben die Futures-Märkte, auf die sich der Anbieter stützt, gerade offen? So 18 Uhr bis Fr 17 Uhr New York, täglich 17–18 Uhr Pause.
     Feiertage kennt diese Regel nicht. */
  function phase(now) {
    var p = ny(now), h = p.min / 60;
    if (p.day === 'Sat' || (p.day === 'Sun' && h < 18) || (p.day === 'Fri' && h >= 17)) return 'WEEKEND';
    return h >= 17 && h < 18 ? 'BREAK' : 'OPEN';
  }
  /* Schluss der letzten Kerze, die vor dem Bezugszeitpunkt endete. Älter als 2 Stunden davor zählt nicht. */
  function reference(points, ref) {
    var hit = null;
    (points || []).forEach(function (p) { if (p[0] + STEP <= ref && (!hit || p[0] > hit[0])) hit = p; });
    return hit && ref - hit[0] <= 2 * 60 * MIN && hit[1] > 0 ? hit[1] : null;
  }
  function change(price, ref) { return price > 0 && ref > 0 ? (price / ref - 1) * 100 : null; }
  function number(v, digits) { return v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }); }
  function pill(pct, unit, digits) {
    if (pct == null) return '<span class="vu-chg vu-chg--flat">–</span>';
    var d = digits == null ? 2 : digits, r = Number(pct.toFixed(d)), dir = r > 0 ? 'im Plus' : r < 0 ? 'im Minus' : 'unverändert';
    var text = (r > 0 ? '+' : r < 0 ? '−' : '') + number(Math.abs(r), d) + (unit || ' %');
    return '<span role="img" aria-label="' + dir + ', ' + text + '" class="vu-chg' + (r < 0 ? ' vu-chg--down' : r > 0 ? '' : ' vu-chg--flat') + '"><span aria-hidden="true">' + (r > 0 ? '▲' : r < 0 ? '▼' : '◆') + '</span> ' + text + '</span>';
  }
  /* Ausreißer im Kursdienst (gemessen 29.12.2026: DIA 506,53 bei Geld/Brief um 503,70): Liegt der letzte Kurs mehr als 0,3 % neben einer
     engen Geld-Brief-Spanne (höchstens 0,5 %), zählt deren Mitte. */
  function shown(q) {
    if (!q || !(q.price > 0)) return null;
    var mid = q.bid > 0 && q.ask >= q.bid ? (q.bid + q.ask) / 2 : 0;
    return mid && (q.ask - q.bid) / mid <= 0.005 && Math.abs(q.price / mid - 1) > 0.003 ? mid : q.price;
  }
  /* Kurs einer US-Aktie (Owner 02.01.2027): in der Hauptsitzung der laufende Kurs, sonst immer der Schluss des letzten Handelstags mit der
     Veränderung dieses Tages. Vor- und Nachbörse zählen hier nicht. closes: Schlussstände {date, value, pct}, der jüngste gilt. Ein Titel, der
     heute noch nicht gehandelt wurde, trägt noch den Vortag als Zeitpunkt und bleibt beim Schluss. */
  function stockQuote(q, phase, closes) {
    var v = phase === 'REGULAR' && q && q.prevDate && String(q.at).slice(0, 10) > q.prevDate ? shown(q) : null;
    if (v && q.prevClose > 0) return { value: v, pct: change(v, q.prevClose), live: true };
    return (closes || []).filter(function (c) { return c && c.value > 0 && c.date; }).sort(function (a, b) { return a.date < b.date ? 1 : a.date > b.date ? -1 : 0; })[0] || null;
  }
  /* Letzter Tag mit beendeter US-Hauptsitzung, ohne Feiertage (dort fehlt die Tagesdatei). Am verkürzten Tag meldet der Dienst die Nachbörse. */
  function closedDay(now, phase, session) {
    if (phase === 'AFTER_HOURS' && session) return session;
    var ny = new Date(now).toLocaleString('sv-SE', { timeZone: 'America/New_York' }), d = new Date(ny.slice(0, 10) + 'T12:00:00Z');
    if (ny.slice(11, 16) < '16:00') d = new Date(d - DAY);
    while (d.getUTCDay() % 6 === 0) d = new Date(d - DAY);
    return d.toISOString().slice(0, 10);
  }
  /* Tagesdatei -> Stand zum Schluss der Hauptsitzung. Gilt nur, bis die Tagesdaten der Nacht da sind. */
  function dayClose(d) {
    var p = d && (d.points || []).filter(function (x) { return x[1] > 0; }).pop();
    return p && d.previousClose > 0 ? { date: d.sessionDate, value: p[1], pct: change(p[1], d.previousClose), done: d.regularComplete === true } : null;
  }
  function berlin(ms) { return new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16); }
  function dayMonth(iso) { return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.'; }
  /* Dieselbe Leiste bei jeder Zeile. off: Grund, warum ein Zeitraum hier grau bleibt. */
  var RANGES = ['1T', '1W', '1M', '1J', '3J', '5J', '10J'], YEARS = { '1J': 1, '3J': 3, '5J': 5, '10J': 10 };
  function ranges(m) {
    return RANGES.map(function (id, i) {
      var src = i < 3 ? (m.coin ? 'hl' : m.proxy ? '%' + m.proxy : m.idx ? m.long[0] : m.rate ? m.series : 'kurs') : m.long ? m.long[i - 3] : m.rate ? m.series : 'kurs';
      var off = id === '1T' && m.rate ? 'Renditen gibt es nur als einen Wert je Tag.' : id === '1T' && m.de ? 'Für deutsche Aktien gibt es nur Schlusskurse.' :
        (id === '1T' || id === '1W') && m.idx && !m.proxy ? 'Für den DAX liegt noch kein Verlauf für Tag und Woche vor.' : '';
      return { id: id, src: src, pct: src[0] === '%', off: off };
    });
  }
  /* Punkte [ms, Wert] auf einen Zeitraum schneiden, vom letzten Punkt zurück. Reicht die Reihe nicht bis zum Beginn (Spielraum 10 Tage, beim
     Monat 8, bei der Woche 5), bleibt sie leer: Ein kürzerer Verlauf hieße sonst „10 Jahre“. Lange Verläufe werden auf Wochenwerte ausgedünnt. */
  /* rate: Renditen dürfen null oder negativ sein (Bund 2019 bis 2022), Kurse nicht. */
  function cut(points, id, rate) {
    var p = (points || []).filter(function (x) { return isFinite(x[0]) && (rate ? isFinite(x[1]) : x[1] > 0); }); if (p.length < 2 || p.length < (points || []).length * 0.99) return [];
    var last = p[p.length - 1], from = new Date(last[0]);
    if (YEARS[id]) from.setUTCFullYear(from.getUTCFullYear() - YEARS[id]); else if (id === '1M') from.setUTCMonth(from.getUTCMonth() - 1); else from = new Date(last[0] - 7 * DAY);
    var before = p.filter(function (x) { return x[0] <= from.getTime(); }).length, out = p.slice(Math.max(0, before - 1));
    if (Math.abs(out[0][0] - from.getTime()) > (YEARS[id] ? 10 : id === '1M' ? 8 : 5) * DAY) return [];
    var step = out.length > 800 ? 5 : 1; return out.filter(function (_, i) { return i === 0 || (out.length - 1 - i) % step === 0; });
  }
  function toPercent(points, base) { var b = base || (points[0] && points[0][1]); return points.map(function (p) { return [p[0], (p[1] / b - 1) * 100]; }); }
  /* Datei -> Punkte [ms, Wert]. Drei Formen: Tagesreihe (points), Fondsarchiv (price.daily/weekly), ETF-Welt (von, bis, w). */
  function readSeries(d, name, id) {
    if (d && Array.isArray(d.points)) return d.points.map(function (p) { return [Date.parse(p[0]), Number(p[1])]; });
    var g = d && d.price && d.price[YEARS[id] > 1 ? 'weekly' : 'daily'], s = d && d[name] && d[name].serie;
    if (g) { var t = Date.parse(g.t0); return g.v.map(function (v, i) { t += g.dt[i] * DAY; return [t, v]; }); }
    if (s && s.w && s.w.length > 1) { var a = Date.parse(s.von), step = (Date.parse(s.bis) - a) / (s.w.length - 1); return s.w.map(function (v, i) { return [a + i * step, v]; }); }
    return [];
  }
  /* Ablage der ETF-Welt: gleiche Rechnung wie shardOf in vorsorge/ui/etfwelt.js. */
  function seriesUrl(f) {
    if (f === 'EURUSD') return '/quant/data/market/fx/ecb/EURUSD.json';
    if (f === 'GLD' || f === 'SLV') return '/vorsorge/data/series/' + f + '.json';
    if (f.length !== 12) return '/quant/data/market/multi-asset/series/' + f + '.json';
    var h = 0; for (var i = 0; i < f.length; i++) h = (h * 31 + f.charCodeAt(i)) >>> 0;
    return '/vorsorge/data/ucits/d/' + String(h % 128).padStart(3, '0') + '.json';
  }
  /* Tagesverlauf einer US-Aktie: Hauptsitzung aus der veröffentlichten Datei (Ortszeit), davor und danach die Balken des Kursdienstes. */
  function sessionPoints(d) {
    var open = d && Date.parse(d.sessionOpen), m = function (t) { return Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)); };
    if (!open || !d.sessionOpenLocal) return [];
    return (d.points || []).map(function (p) { return [open + (m(p[0]) - m(d.sessionOpenLocal)) * MIN, Number(p[1])]; });
  }
  var SOURCES = { QQQ: 'einem Fonds auf den Nasdaq-100 (QQQ)', SPY: 'einem Fonds auf den S&P 500 (SPY)', DIA: 'einem Fonds auf den Dow Jones (DIA)', DE0005933931: 'einem Fonds auf den DAX',
    GLD: 'einem Goldfonds (GLD)', SLV: 'einem Silberfonds (SLV)', BRENT: 'dem Tagespreis für Brent (US-Energiebehörde EIA)',
    N225: 'Nikkei Inc. über FRED', EURUSD: 'Europäische Zentralbank', DE10Y: 'Deutsche Bundesbank' };
  /* Mittelwert nur, wenn jede Aktie der Liste einen Wert hat. */
  /* Tagesreihe in der Einheit der Zeile, als Ersatz ohne laufenden Kurs. Indizes, deren Verlauf nur aus einem Fonds kommt, haben keine. */
  function dailyName(m) { var n = m.rate ? m.series : m.long && m.long[0]; n = n === '%BRENT' ? 'BRENT' : n; return n && n !== 'hl' && n[0] !== '%' ? n : null; }
  function average(values) {
    return values.length && values.every(function (v) { return v != null; }) ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
  }
  function stamp(ms, seconds) { var t = berlin(ms), z = new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' }); return dayMonth(t) + t.slice(0, 4) + ', ' + (seconds ? z : z.slice(0, 5)) + ' Uhr'; }
  function fullDay(iso) { return dayMonth(iso) + iso.slice(0, 4); }
  /* Wie aktuell ist diese Zahl? kind LIVE nur, wenn der Kurs höchstens 5 Minuten alt ist; short steht in der Liste, long in der Ansicht. */
  function freshness(m, x, now) {
    if (!x) return { kind: 'NONE', short: '', long: '' };
    if (x.daily) return { kind: 'DAILY', short: (m.rate ? '' : 'Schluss ') + dayMonth(x.date), long: (m.rate ? 'Tageswert vom ' : 'Schlusskurs vom ') + fullDay(x.date) };
    if (m.coin || m.stock) { var at = Date.parse(x.at), live = now - at <= 5 * MIN; return { kind: live ? 'LIVE' : 'OLD', short: live ? '' : 'Stand ' + dayMonth(berlin(at)) + ', ' + berlin(at).slice(11), long: (live ? 'Live · ' : 'Letzter Kurs · ') + stamp(at, live) }; }
    if (m.idx) { var today = x.date === berlin(now).slice(0, 10); return { kind: 'DELAYED', short: today ? 'verzögert' : 'Stand ' + dayMonth(x.date), long: today && x.fetchedAt ? 'Verzögert · abgerufen ' + stamp(Date.parse(x.fetchedAt)) : 'Stand ' + fullDay(x.date) }; }
    return { kind: 'DAILY', short: m.rate ? dayMonth(x.date) : '', long: (m.rate ? 'Tageswert vom ' : 'Schlusskurs vom ') + fullDay(x.date) };
  }
  var api = { GROUPS: GROUPS, STOCKS: STOCKS, ROWS: ROWS, stockQuote: stockQuote, closedDay: closedDay, dayClose: dayClose, average: average, dailyName: dailyName, shown: shown, ranges: ranges, cut: cut, toPercent: toPercent, readSeries: readSeries, seriesUrl: seriesUrl, sessionPoints: sessionPoints, freshness: freshness, berlin: berlin, lastClose: lastClose, phase: phase, reference: reference, change: change, pill: pill };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!global.document) return;

  var doc = global.document, list = doc.getElementById('ml-list'), stand = doc.getElementById('ml-stand'), note = doc.getElementById('ml-phase');
  var U = global.VUUI, esc = function (t) { return String(t).replace(/&/g, '&amp;'); };
  var extra = [], painted = [], backup = {};
  var history = {}, days = {}, german = {}, px = {}, quotes = {}, phase24 = '', session = null, listed = '', ending = {}, noDay = {}, at = {}, busy = false, due = {}, indices = {}, yields = {}, open = null;
  list.innerHTML = GROUPS.map(function (g) {
    return '<details class="ml-card" data-g="' + g.id + '"' + (g.open ? ' open' : '') + '><summary><b>' + g.name + '</b><span class="ml-sum"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="ml-rows"></div></details>';
  }).join('');
  function get(url, init) {
    return global.fetch(url, Object.assign({ referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) }, init)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  function bars(coin, range) { return get(SERVICE + '/markets/bars?coin=' + encodeURIComponent(coin) + '&range=' + range).then(function (d) { return Array.isArray(d.points) ? d.points : []; }); }
  function isOpen(id) { return list.querySelector('[data-g="' + id + '"]').open; }
  /* Nur für aufgeklappte Karten, um den Dienst zu schonen. Was fehlt, holt der nächste Takt nach; ein alter Verlauf bleibt so lange stehen. */
  async function loadHistory(now, ref) {
    var want = GROUPS.filter(function (g) { return isOpen(g.id); }).reduce(function (a, g) { return a.concat(g.rows); }, []).filter(function (x) { return x.coin; });
    await Promise.all(want.map(async function (m) {
      var h = history[m.coin]; if (h && h.ref === ref && now - h.at <= STEP) return;
      try { var p = await bars(m.coin, 'T'); if (p.length) { history[m.coin] = { ref: ref, at: now, points: p }; draw(ref); } } catch (_) {}
    }));
  }
  /* Der gezeigte Tag: ab zwei Stunden vor dem Bezug, mindestens die letzten 24 Stunden. */
  function dayPoints(coin, now, ref) {
    var from = Math.min(ref - 2 * 60 * MIN, now - DAY); return (history[coin] ? history[coin].points : []).filter(function (p) { return p[0] >= from; });
  }
  /* Verlauf der Aktien: veröffentlichter Tagesverlauf der letzten Sitzung, dazu der aktuelle Kurs. */
  async function loadDays(ref) {
    await Promise.all(ROWS.filter(function (r) { return r.stock; }).map(async function (r) {
      var s = r.stock, q = quotes[s], day = q && q.prevDate; if (!day || (days[s] && days[s].day === day)) return;
      try { var d = await get('/quant/data/market/intraday/' + day + '/' + encodeURIComponent(global.VUCore.Identity.securityIdForTicker(s)) + '.json'); days[s] = { day: day, closes: closes(d) }; } catch (_) { days[s] = { day: day, closes: [] }; }
    }));
    draw(ref);
  }
  function closes(d) { return (d.points || []).map(function (x) { return Number(x[1]); }).filter(function (v) { return v > 0; }); }
  function row(m, ref) {
    var v = null, pct = null, line = [], src = null;
    if (m.coin) { v = px[m.coin] || null; pct = v ? change(v, reference(history[m.coin] && history[m.coin].points, ref)) : null; line = dayPoints(m.coin, Date.now(), ref).map(function (p) { return p[1]; }); src = v && at.markets ? { at: new Date(at.markets).toISOString() } : null; }
    if (m.idx) { var x = indices[m.idx]; v = x ? x.price : null; pct = x ? x.day : null; src = x; }
    if (m.rate) { var y = yields[m.rate]; v = y ? y.value : null; pct = y && y.prev != null ? v - y.prev : null; line = y && y.line ? y.line.slice(0, -1) : []; src = y; }
    if (m.stock) { var q = quotes[m.stock]; v = shown(q); pct = q ? change(v, q.prevClose) : null; line = days[m.stock] ? days[m.stock].closes.slice() : []; src = v ? q : null; }
    if (m.de) { var d = german[m.de] || []; line = d.slice(-60).map(function (p) { return p[1]; }); v = line.length ? line.pop() : null; pct = d.length > 1 ? change(v, d[d.length - 2][1]) : null; src = d.length ? { date: d[d.length - 1][0] } : null; }
    var b = v == null && backup[keyOf(m)];
    if (b) { v = b.v; pct = m.rate ? v - b.prev : change(v, b.prev); line = b.line.slice(0, -1); src = { daily: true, date: b.date }; }
    var fresh = freshness(m, v ? src : null, Date.now()); if (v) line.push(v);
    var step = Math.max(1, Math.ceil(line.length / 60)), thin = line.filter(function (_, i) { return (line.length - 1 - i) % step === 0; });
    var share = m.de ? m.logo : m.stock || null;
    var head = '<span class="ml-row__name">' + (share && U ? U.logo(share) : '') + '<b>' + esc(m.name) + (fresh.short ? ' <small>' + fresh.short + '</small>' : '') + '</b></span>';
    var html = head + '<span aria-hidden="true">' + (thin.length >= 5 && global.VUChart ? global.VUChart.sparkline(thin, { width: 74, height: 32 }) : '') + '</span><span class="ml-row__price"><span>' +
      (v ? number(v, m.digits == null ? 2 : m.digits) + unitOf(m) : 'Kein Kurs') + '</span>' + (m.rate ? pill(pct, ' Pkt.') : pill(pct)) + '</span>';
    return { pct: pct, value: v, fresh: fresh, html: '<button type="button" class="ml-row" data-key="' + keyOf(m) + '" aria-haspopup="dialog">' + html + '</button>' };
  }
  function keyOf(m) { return m.coin || m.idx || m.rate || m.stock || m.de; }
  function unitOf(m) { return m.unit || (m.stock ? ' $' : m.de ? ' €' : ''); }
  /* Tag des Schlusskurses, nur wenn alle Titel der Karte denselben Tag haben. */
  function closeDay() {
    var t = ROWS.filter(function (r) { return r.de; }).map(function (r) { var d = german[r.de]; return d && d.length ? d[d.length - 1][0] : ''; });
    return t[0] && t.every(function (x) { return x === t[0]; }) ? 'Schluss ' + t[0].slice(8) + '.' + t[0].slice(5, 7) + '.' : 'Schlusskurse';
  }
  /* Offene Karten alle 30 Sekunden, zugeklappte alle 5 Minuten: schont den kostenlosen Rahmen des Kursdienstes. */
  async function loadQuotes(now) {
    var jobs = GROUPS.filter(function (g) {
      return g.rows.some(function (r) { return r.stock; }) && now - (due[g.id] || 0) >= (isOpen(g.id) ? 30000 : 300000);
    });
    var ok = await Promise.all(jobs.map(async function (g) {
      try {
        var q = await get(QUOTES + g.rows.filter(function (r) { return r.stock; }).map(function (r) { return r.stock; }).sort().join(','));
        if (!Array.isArray(q.items) || !q.items.length) return false;
        q.items.forEach(function (x) { quotes[x.symbol] = x; }); phase24 = q.phase || ''; session = q.sessionDate || null; due[g.id] = at.stocks = now; return true;
      } catch (_) { return false; }
    }));
    return ok.every(Boolean);
  }
  /* Kein laufender Kurs für Märkte: letzter Tageswert aus der veröffentlichten Reihe, höchstens zehn Tage alt, immer mit Datum. */
  async function loadBackup(now) {
    await Promise.all(ROWS.filter(function (m) { return dailyName(m) && !backup[keyOf(m)]; }).map(async function (m) {
      try {
        var p = readSeries(await file(seriesUrl(dailyName(m))), dailyName(m)).filter(function (x) { return isFinite(x[1]); }).slice(-60), e = p[p.length - 1];
        if (p.length > 1 && now - e[0] < 10 * DAY) backup[keyOf(m)] = { v: e[1], prev: p[p.length - 2][1], date: new Date(e[0]).toISOString().slice(0, 10), line: p.map(function (x) { return x[1]; }) };
      } catch (_) {}
    }));
  }
  /* Zwischen Börsenschluss und den Tagesdaten der Nacht: Schlussstand aus dem veröffentlichten Tagesverlauf, nur für Aktien auf dem Schirm. */
  async function loadEnding(now) {
    var day = closedDay(now, phase24, session); if (!listed || phase24 === 'REGULAR' || day <= listed || now - (noDay[day] || 0) < 300000) return;
    var want = STOCKS.concat(extra).filter(function (s, i, l) { var e = ending[s]; return l.indexOf(s) === i && !(e && e.date === day && (e.done || now - e.at < 300000)) && !(e && e.none === day && now - e.at < 300000); });
    async function one(s) {
      var e = null; try { e = dayClose(await get('/quant/data/market/intraday/' + day + '/' + encodeURIComponent(global.VUCore.Identity.securityIdForTicker(s)) + '.json')); } catch (_) {}
      if (e && e.date === day) ending[s] = Object.assign(e, { at: now }); else if (!ending[s] || ending[s].date !== day) ending[s] = { none: day, at: now }; return !!e;
    }
    /* Eine Anfrage vorweg: Am Feiertag gibt es keine Dateien, dann bleibt es bei dieser einen. */
    if (want.length && !(await one(want[0])) && !STOCKS.some(function (s) { return ending[s] && ending[s].date === day; })) { noDay[day] = now; return; }
    await Promise.all(want.slice(1).map(one));
  }
  function closeDate() { return Object.keys(ending).reduce(function (a, s) { return ending[s].date > a ? ending[s].date : a; }, listed); }
  async function loadGerman() {
    await Promise.all(ROWS.filter(function (r) { return r.de && !german[r.de]; }).map(async function (r) {
      try { var d = await get('/discover/data/europe/series/' + r.de + '.json'); if (d.currency === 'EUR' && Array.isArray(d.points)) german[r.de] = d.points; } catch (_) {}
    }));
  }
  /* ---- Ansicht eines Marktes. Oben steht immer der Indexstand; wo der Verlauf aus einem Fonds kommt, gibt es nur Prozent. */
  var box = doc.getElementById('ml-detail'), files = {}, $ = function (id) { return doc.getElementById(id); };
  function file(url) { return files[url] || (files[url] = get(url).catch(function (e) { delete files[url]; throw e; })); }
  function head() {
    if (!open) return;
    var m = open.m, r = row(m, lastClose(Date.now()));
    $('ml-d-price').textContent = r.value ? number(r.value, digitsOf(m)) + unitOf(m) : 'Kein Kurs';
    $('ml-d-stand').textContent = r.fresh.long; $('ml-d-stand').dataset.kind = r.fresh.kind;
    var own = open.id === '1T' && !open.isPct, p = own ? r.pct : open.pct;
    $('ml-d-chg').innerHTML = pill(p, m.rate ? ' Pkt.' : ' %', !m.rate && Math.abs(p) >= 100 ? 0 : 2) + ' <span>' + ({ '1T': 'seit dem letzten Schluss', '1W': 'in 1 Woche', '1M': 'in 1 Monat', '1J': 'in 1 Jahr', '3J': 'in 3 Jahren', '5J': 'in 5 Jahren', '10J': 'in 10 Jahren' }[open.id] || '') + '</span>';
  }
  function digitsOf(m) { return m.digits == null ? 2 : m.digits; }
  /* Tag einer US-Aktie (auch DIA): vorige und laufende Sitzung, dazu Vor-, Nach- und Nachthandel. */
  async function stockDay(sym, now, ref) {
    var id = global.VUCore.Identity.securityIdForTicker(sym), q = quotes[sym], today = new Date(now).toLocaleDateString('sv-SE', { timeZone: 'America/New_York' });
    var none = function () { return null; }, dates = [q && q.prevDate, today].filter(function (d, i, a) { return d && a.indexOf(d) === i; });
    var got = await Promise.all((sym === 'DIA' ? [get('/quant/data/market/multi-asset/intraday/DIA.json').then(readSeries, none)] :
      dates.map(function (d) { return get('/quant/data/market/intraday/' + d + '/' + encodeURIComponent(id) + '.json').then(sessionPoints, none); }))
      .concat(get(SERVICE + '/quote/bars?symbol=' + encodeURIComponent(sym)).then(readSeries, none)));
    var from = Math.min(ref - 2 * 60 * MIN, now - DAY), seen = {};
    return [].concat.apply([], got.filter(Boolean)).filter(function (p) { return p[0] >= from && p[0] <= now && p[1] > 0 && !seen[p[0]] && (seen[p[0]] = 1); }).sort(function (a, b) { return a[0] - b[0]; });
  }
  function stockBars(sym, range, from) {
    return get(SERVICE + '/markets/bars?symbol=' + encodeURIComponent(sym) + '&range=' + range).then(function (d) { return (d.points || []).filter(function (p) { return p[0] >= from; }); }, function () { return []; });
  }
  /* Verlauf eines Zeitraums als [ms, Wert]; was in Punkten läuft, endet beim Kurs, der oben steht. */
  async function load(m, r, now, ref) {
    var name = r.src.replace('%', ''), sym = m.stock || m.proxy, p = [], end = m.rate ? null : row(m, ref).value;
    if (r.src === 'hl') {
      p = await bars(m.coin, r.id.slice(1));
      if (r.id === '1T') { var from = Math.min(ref - 2 * 60 * MIN, now - DAY); p = p.filter(function (x) { return x[0] >= from; }); }
      else if (r.id === '1J') p = cut(p, '1J');
    } else if (sym && r.id === '1T') {
      if (m.proxy) await get(QUOTES + sym).then(function (d) { (d.items || []).forEach(function (x) { quotes[x.symbol] = x; }); }, function () {});
      p = m.proxy ? await stockBars(sym, 'T', Math.min(ref - 2 * 60 * MIN, now - DAY)) : [];
      if (!p.length) p = await stockDay(sym, now, ref);
      /* Der letzte Kurs kommt nur dazu, wenn der Verlauf bis heute reicht; sonst entstünde eine gerade Linie über Stunden. */
      var q = shown(quotes[sym]), old = !p.length || now - p[p.length - 1][0] > 60 * MIN; if (m.proxy && old) return []; if (m.proxy && q) p.push([now, q]); if (old) end = null;
    }
    else {
      if (sym && r.id === '1W') p = await stockBars(sym, 'W', 0);
      if (!p.length) {
        var id = m.de || (m.stock && global.VUCore.Identity.securityIdForTicker(m.stock)), far = YEARS[r.id] > 1;
        var url = r.src !== 'kurs' ? seriesUrl(name) : m.de ? '/discover/data/europe/series' + (far ? '-long/' : '/') + id + '.json' : '/quant/data/market/discover-series' + (far ? '-long/' : '/') + id + '.json';
        p = readSeries(await file(url), name, r.id); if (p.length && end && !r.pct && !m.de && now - p[p.length - 1][0] < 10 * DAY) p.push([now, end]);
        return cut(p, r.id, !!m.rate);
      }
    }
    if (p.length && end && !r.pct) p = p.concat([[now, end]]);
    return p;
  }
  function show(key) {
    var m = ROWS.filter(function (r) { return keyOf(r) === key; })[0], now = Date.now(), ref = lastClose(now); if (!m) return;
    var list = ranges(m), by = function (id) { return list.filter(function (r) { return r.id === id; })[0]; }, first = list.filter(function (r) { return !r.off; })[0].id;
    open = { m: m, id: first, pct: null, isPct: by(first).pct };
    var done = {};   /* schon geladene Zeiträume: der Chart holt sie nicht noch einmal, also auch kein „lädt“ */
    function emptyNote(id) { setTimeout(function () { var e = box.querySelector('.vu-chart-empty'); if (e && open && open.id === id) e.textContent = YEARS[id] ? 'So lange gibt es hier noch keine Kurse.' : 'Gerade liegt kein aktueller Verlauf vor.'; }); }
    $('ml-d-name').textContent = m.name;
    var link = $('ml-d-link'), share = m.stock || m.de; link.hidden = !share; if (share) link.href = '/aktie/#/' + share;
    var opt = { initial: first, bleed: false, label: m.name, ranges: list.map(function (r) {
      var o = { id: r.id, label: r.id, disabled: !!r.off, reason: r.off };
      o.load = async function () {
        var p = [], base = null;
        try { p = await load(m, r, now, ref); } finally { done[r.id] = true; if (open && open.id === r.id) box.classList.remove('is-loading'); }
        if (r.id === '1T') base = m.coin ? reference(history[m.coin] && history[m.coin].points, ref) : quotes[m.stock || m.proxy] ? quotes[m.stock || m.proxy].prevClose : null;
        if (r.pct && p.length) { p = toPercent(p, base); base = 0; }
        if (!p.length) emptyNote(r.id);
        if (base != null) o.base = base;
        return p.map(function (x) { return [berlin(x[0]), x[1]]; });
      };
      return o;
    }) };
    /* Nach jeder Wahl: Kopf sofort auf den neuen Zeitraum, die Zahl folgt mit dem Verlauf. */
    var pick = opt.onSelect = function (id) { var r = by(id); open.id = id; open.pct = null; open.isPct = r.pct; $('ml-d-src').textContent = ''; box.classList.toggle('is-loading', !done[id]); if (done[id]) emptyNote(id); head(); };
    opt.onRange = function (id, g) {
      var r = by(id), svg = box.querySelector('.vu-chart-plot svg'), name = r.src.replace('%', '');
      box.classList.remove('is-loading'); open.id = id; open.isPct = r.pct; open.pct = !g ? null : r.pct ? g.last : m.rate ? g.last - g.first : g.first > 0 ? (g.last / g.first - 1) * 100 : null;
      open.text = r.pct ? signed : function (v) { return number(v, digitsOf(m)); };
      if (g && svg) {
        /* Achsen in der Schreibweise der Seite: Vergleichswerte nur in Prozent, EUR/USD mit vier Stellen, der Tag mit Uhrzeit. */
        [].forEach.call(svg.querySelectorAll('.vu-chart-axis:not([text-anchor])'), function (t) {
          var y = t.getAttribute('y') - 4; t.textContent = open.text(g.yTicks.reduce(function (a, b) { return Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a; }).v);
        });
        if (id === '1T') [].forEach.call(svg.querySelectorAll('.vu-chart-axis[text-anchor]'), function (t, i) { t.textContent = g.xTicks[i].t.slice(11, 16); });
        svg.setAttribute('aria-label', m.name + ', Verlauf seit ' + fullDay(g.pts[0].t) + (r.pct ? ', nur Veränderung in Prozent' : '') + ': zuletzt ' + open.text(g.last));
        $('ml-d-src').textContent = r.pct ? 'Verlauf nur in Prozent, gemessen an ' + SOURCES[name] + ', Stand ' + dayMonth(g.pts[g.pts.length - 1].t) :
          'Verlauf: ' + (r.src === 'hl' ? 'Hyperliquid, kein offizieller Börsenkurs' : m.stock ? 'lizenzierter Kursdatenanbieter' : m.de ? 'lizenzierter Kursdatenanbieter, Xetra-Schlusskurse' : SOURCES[name] || (m.rate ? 'US-Finanzministerium' : 'lizenzierter Kursdatenanbieter'));
      }
      head();
    };
    box.showModal(); pick(first);
    open.chart = global.VUChart.mount($('ml-d-chart'), opt);
    /* 10 Jahre steht hier gleich in der Leiste, nicht hinter „Mehr“. */
    var more = box.querySelector('.vu-ranges-more'); if (more) { more.click(); more.remove(); }
  }
  function signed(v) { var a = Math.abs(v), d = a >= 100 ? 0 : a >= 10 ? 1 : 2, r = Number(v.toFixed(d)); return (r > 0 ? '+' : r < 0 ? '−' : '') + number(Math.abs(r), d) + ' %'; }
  /* Text am Fadenkreuz in derselben Schreibweise; läuft nach dem Zeigerereignis des Charts. */
  ['pointermove', 'pointerdown'].forEach(function (n) {
    doc.getElementById('ml-d-chart').addEventListener(n, function () {
      var svg = box.querySelector('.vu-chart-plot svg'), g = svg && svg.__vuGeometry, tip = box.querySelector('.vu-chart-tip'), cross = svg && svg.querySelector('.vu-chart-cross');
      if (!open || !open.text || !g || !cross || tip.hidden) return;
      var x = Number(cross.getAttribute('x1')), p = g.pts.reduce(function (a, b) { return Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a; });
      tip.textContent = open.text(p.v) + (open.isPct ? '' : unitOf(open.m)) + ' · ' + dayMonth(p.t) + (open.id === '1T' || (open.id === '1W' && !/T0[01]:00$/.test(p.t)) ? ', ' + p.t.slice(11, 16) + ' Uhr' : p.t.slice(0, 4));
    });
  });
  box.addEventListener('close', function () {
    var key = open && keyOf(open.m); if (open && open.chart) open.chart.dispose(); open = null;
    var b = key && list.querySelector('[data-key="' + key + '"]'); if (b) b.focus();
  });
  box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('.ml-close')) box.close(); });
  list.addEventListener('click', function (e) { var b = e.target.closest('[data-key]'); if (b) show(b.dataset.key); });
  function draw(ref) {
    var had = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.key : null;
    GROUPS.forEach(function (g) {
      var card = list.querySelector('[data-g="' + g.id + '"]'), r = g.rows.map(function (m) { return row(m, ref); });
      /* Zeilen ohne Kurs und ohne Ersatz stehen nicht leer in der Liste. */
      if (g.rows.some(function (m) { return m.coin || m.idx || m.rate; })) { r = r.filter(function (x) { return x.value != null; }); card.classList.toggle('is-empty', !r.length); }
      card.querySelector('.ml-rows').innerHTML = r.map(function (x) { return x.html; }).join('');
      card.querySelector('.ml-sum').innerHTML = g.average ? '<small>' + (g.close ? closeDay() : 'Schnitt') + '</small>' + pill(average(r.map(function (x) { return x.pct; }))) : '';
    });
    if (had) { var b = list.querySelector('[data-key="' + had + '"]'); if (b) b.focus({ preventScroll: true }); }
    head(); painted.forEach(function (fn) { fn(); });
  }
  async function tick() {
    if (busy || doc.hidden) return; busy = true;
    var now = Date.now(), ref = lastClose(now), clock = function (ms) { return new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' }); };
    var got = await Promise.allSettled([get(SERVICE + '/markets'), loadQuotes(now), loadGerman(), loadExtra(now)]);
    var d = got[0].value, stocksOk = got[1].value;
    if (d && d.schemaVersion === 'vu-markets-1.0.0') { px = d.coins || {}; indices = d.indices || {}; yields = d.yields || {}; if (d.coinsAt) at.markets = Date.parse(d.coinsAt); }
    if (!at.markets) await loadBackup(now);
    await loadEnding(now);
    draw(ref);
    var late = [];
    if (at.markets && now - at.markets > 90000) late.push('Märkte zuletzt ' + clock(at.markets) + ' Uhr');
    if (!at.stocks || (!stocksOk && now - at.stocks > 60000)) late.push('Aktien' + (at.stocks ? ' zuletzt ' + clock(at.stocks) + ' Uhr' : ' nicht erreichbar'));
    var us = phase24 === 'REGULAR' ? 'US-Börse geöffnet' : 'US-Börse geschlossen' + (closeDate() ? ', Schlusskurse vom ' + dayMonth(closeDate()) : '');
    stand.textContent = late.length ? 'Gerade keine neuen Kurse: ' + late.join(', ') + '.' : at.markets ? 'Live · ' + stamp(at.markets, true) + ' · ' + us : phase24 === 'REGULAR' ? 'Live · ' + stamp(at.stocks, true) + ' · ' + us : us;
    var ph = phase(now); note.hidden = ph === 'OPEN';
    note.textContent = ph === 'WEEKEND' ? 'Wochenende: Die Börsen sind zu. Kurse von Indizes, Rohstoffen und Währungen sind nur eine grobe Orientierung.' : 'Die Futures-Börsen machen gerade ihre tägliche Pause von einer Stunde.';
    try { await Promise.all([at.markets ? loadHistory(now, ref) : null, at.stocks ? loadDays(ref) : null]); } finally { busy = false; }
  }
  /* Schnittstelle für die Seite „Aktien“ (markt/aktien.js): dieselben Kurse, Bezüge und dieselbe Marktansicht, keine zweite Rechnung.
     watch: US-Kürzel, die gerade zu sehen sind (höchstens 20, die Grenze eines Abrufs); painted: Aufruf nach jedem Kurslauf. */
  global.VUMarkt = { GROUPS: GROUPS, ROWS: ROWS, keyOf: keyOf, show: show, number: number, pill: pill, get: get, sessionPoints: sessionPoints,
    row: function (m) { return row(m, lastClose(Date.now())); }, quote: function (sym, close) { return stockQuote(quotes[sym], phase24, [close, ending[sym]]); },
    /* Tag der Schlusskurse im Verzeichnis; erst damit ist klar, ob ein neuerer Schluss fehlt. */
    closes: function (date) { listed = date || ''; loadEnding(Date.now()).then(function () { draw(lastClose(Date.now())); }); },
    watch: function (symbols) { var list = symbols.slice(0, 20), same = list.join() === extra.join(); extra = list; if (!same && list.length) Promise.all([loadExtra(Date.now()), loadEnding(Date.now())]).then(function () { draw(lastClose(Date.now())); }); }, onPaint: function (fn) { painted.push(fn); } };
  var lastExtra = '';
  async function loadExtra(now) {
    var want = extra.filter(function (s) { return STOCKS.indexOf(s) < 0; }).sort().join(',');
    if (!want || (want === lastExtra && now - (due.extra || 0) < 30000)) return;
    lastExtra = want; due.extra = now;
    try { var q = await get(QUOTES + want); (q.items || []).forEach(function (x) { quotes[x.symbol] = x; }); } catch (_) {}
  }
  tick(); global.setInterval(tick, 15000); doc.addEventListener('visibilitychange', tick);
  list.addEventListener('toggle', function (e) { if (e.target.open) tick(); }, true);
})(typeof globalThis !== 'undefined' ? globalThis : this);
