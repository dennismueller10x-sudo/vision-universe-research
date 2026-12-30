/* Interne Vorschau „Markt auf einen Blick“ (docs/VU_FREE_DATA_SOURCE_MAP.md §23).
   Alle Märkte kommen über den eigenen Kursdienst (live.visionuniverse.de/markets, Entwurf in worker/entwurf/markets.mjs):
   kein Schlüssel im Browser, und kein fremder Anbieter erfährt die Adresse des Besuchers. */
(function (global) {
  'use strict';
  var MIN = 60000, STEP = 15 * MIN, DAY = 24 * 60 * MIN;
  var SERVICE = 'https://live.visionuniverse.de', QUOTES = SERVICE + '/quote?symbols=';
  /* coin: Hyperliquid (rund um die Uhr). stock: eigener Kursdienst, derselbe wie auf der Aktienseite (Tiingo 24x5). de: veröffentlichter Xetra-Schlusskurs, kein Livekurs.
     idx: Marketstack, verzögert und ohne Uhrzeit. rate: Tageswert der Staatsanleihen, Veränderung in Prozentpunkten.
     fund: Fonds für lange Zeiträume. Sein Kurs hat eine andere Größe als der Index (QQQ 677 $, US-Tech 100 27.800 Punkte) und wird deshalb
     NIE angezeigt, nur seine Veränderung in Prozent. year: Hyperliquid hat selbst ein volles Jahr.
     Je Karte höchstens 20 Aktien, das ist die Grenze eines Abrufs beim Kursdienst. */
  var GROUPS = [
    { id: 'indizes', name: 'Indizes', open: true, rows: [
      { coin: 'xyz:XYZ100', name: 'US-Tech 100', digits: 0, year: true, fund: 'QQQ' }, { coin: 'xyz:SP500', name: 'S&P 500', digits: 0, fund: 'SPY' },
      { idx: 'us30', name: 'Dow Jones', digits: 0, fund: 'DIA' }, { idx: 'de40', name: 'DAX', digits: 0, fund: 'DE0005933931' }, { coin: 'xyz:JP225', name: 'Nikkei 225', digits: 0 }] },
    { id: 'rohstoffe', name: 'Rohstoffe und Währungen', rows: [
      { coin: 'xyz:GOLD', name: 'Gold', digits: 2, year: true, unit: ' $' }, { coin: 'xyz:SILVER', name: 'Silber', digits: 2, year: true, unit: ' $' },
      { coin: 'xyz:BRENTOIL', name: 'Öl (Brent)', digits: 2, unit: ' $' }, { coin: 'xyz:EUR', name: 'EUR/USD', digits: 4, year: true }] },
    { id: 'zinsen', name: 'Anleiherenditen', rows: [
      { rate: '2Y', name: 'USA 2 Jahre', digits: 2, unit: ' %' }, { rate: '10Y', name: 'USA 10 Jahre', digits: 2, unit: ' %' }, { rate: '30Y', name: 'USA 30 Jahre', digits: 2, unit: ' %' },
      { rate: 'DE10Y', name: 'Deutschland 10 Jahre', digits: 2, unit: ' %' }] },
    { id: 'krypto', name: 'Krypto', rows: [{ coin: 'BTC', name: 'Bitcoin', digits: 0, year: true, unit: ' $' }, { coin: 'ETH', name: 'Ethereum', digits: 0, year: true, unit: ' $' }] },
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
  function berlin(ms) { return new Date(ms).toLocaleString('sv-SE', { timeZone: 'Europe/Berlin' }).replace(' ', 'T').slice(0, 16); }
  function dayMonth(iso) { return iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.'; }
  /* Zeiträume der Ansicht: Verlauf des Marktes, soweit vorhanden, danach der Fonds in Prozent. */
  function ranges(m) {
    return (m.coin ? [['1T', 'T'], ['1W', 'W'], ['1M', 'M']].concat(m.year ? [['1J', 'J']] : []).map(function (x) { return { id: x[0], range: x[1] }; }) : [])
      .concat(m.fund ? (m.year ? ['10J'] : ['1J', '10J']).map(function (id) { return { id: id, fund: true }; }) : []);
  }
  /* Fondsreihe -> [[Tag, Veränderung in Prozent seit Beginn des Zeitraums]]. Der Fondskurs selbst verlässt diese Funktion nicht.
     US-Fonds: vorsorge/data/series (price, ohne Ausschüttungen), DAX-Fonds: Wochenreihe der ETF-Welt (von, bis, w). Reicht die Reihe nicht bis zum
     Beginn (höchstens 10 Tage Abstand), bleibt sie leer: Ein kürzerer Verlauf hieße sonst „10 Jahre“. */
  function percentSeries(d, isin, years) {
    var pts = [], g = d && d.price && d.price[years > 1 ? 'weekly' : 'daily'], s = d && d[isin] && d[isin].serie;
    if (g) { var t = Date.parse(g.t0); pts = g.v.map(function (v, i) { t += g.dt[i] * DAY; return [t, v]; }); }
    else if (s && s.w && s.w.length > 1) { var a = Date.parse(s.von), step = (Date.parse(s.bis) - a) / (s.w.length - 1); pts = s.w.map(function (v, i) { return [a + i * step, v]; }); }
    if (pts.length < 2 || pts.some(function (p) { return !(p[1] > 0) || !isFinite(p[0]); })) return [];
    var from = new Date(pts[pts.length - 1][0]); from.setUTCFullYear(from.getUTCFullYear() - years);
    var before = pts.filter(function (p) { return p[0] <= from.getTime(); }).length, cut = pts.slice(Math.max(0, before - 1));
    if (Math.abs(cut[0][0] - from.getTime()) > 10 * DAY) return [];
    return cut.map(function (p) { return [new Date(p[0]).toISOString().slice(0, 10), (p[1] / cut[0][1] - 1) * 100]; });
  }
  /* Ablage der ETF-Welt: gleiche Rechnung wie shardOf in vorsorge/ui/etfwelt.js. */
  function fundUrl(f) {
    if (f.length !== 12) return '/vorsorge/data/series/' + f + '.json';
    var h = 0; for (var i = 0; i < f.length; i++) h = (h * 31 + f.charCodeAt(i)) >>> 0;
    return '/vorsorge/data/ucits/d/' + String(h % 128).padStart(3, '0') + '.json';
  }
  /* Mittelwert nur, wenn jede Aktie der Liste einen Wert hat. */
  function average(values) {
    return values.length && values.every(function (v) { return v != null; }) ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
  }
  var api = { GROUPS: GROUPS, STOCKS: STOCKS, ROWS: ROWS, average: average, shown: shown, ranges: ranges, percentSeries: percentSeries, fundUrl: fundUrl, berlin: berlin, lastClose: lastClose, phase: phase, reference: reference, change: change, pill: pill };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!global.document) return;

  var doc = global.document, list = doc.getElementById('ml-list'), stand = doc.getElementById('ml-stand'), note = doc.getElementById('ml-phase');
  var U = global.VUUI, esc = function (t) { return String(t).replace(/&/g, '&amp;'); };
  var history = {}, days = {}, german = {}, px = {}, quotes = {}, phaseLabel = '', at = {}, busy = false, due = {}, indices = {}, yields = {}, ready = false, open = null;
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
    var v = null, pct = null, line = [], tag = '';
    if (m.coin) { v = px[m.coin] || null; pct = v ? change(v, reference(history[m.coin] && history[m.coin].points, ref)) : null; line = dayPoints(m.coin, Date.now(), ref).map(function (p) { return p[1]; }); }
    if (m.idx) { var x = indices[m.idx]; v = x ? x.price : null; pct = x ? x.day : null; tag = x ? (x.date === berlin(Date.now()).slice(0, 10) ? 'verzögert' : 'Stand ' + dayMonth(x.date)) : ''; }
    if (m.rate) { var y = yields[m.rate]; v = y ? y.value : null; pct = y && y.prev != null ? v - y.prev : null; line = y && y.line ? y.line.slice(0, -1) : []; }
    if (m.stock) { var q = quotes[m.stock]; v = shown(q); pct = q ? change(v, q.prevClose) : null; line = days[m.stock] ? days[m.stock].closes.slice() : []; }
    if (m.de) { var d = german[m.de] || []; line = d.slice(-60).map(function (p) { return p[1]; }); v = line.length ? line.pop() : null; pct = d.length > 1 ? change(v, d[d.length - 2][1]) : null; }
    if (v) line.push(v);
    var step = Math.max(1, Math.ceil(line.length / 60)), thin = line.filter(function (_, i) { return (line.length - 1 - i) % step === 0; });
    var share = m.de ? m.logo : m.stock || null;
    var head = '<span class="ml-row__name">' + (share && U ? U.logo(share) : '') + '<b>' + esc(m.name) + (tag ? ' <small>' + tag + '</small>' : '') + '</b></span>';
    var html = head + '<span aria-hidden="true">' + (thin.length >= 5 && global.VUChart ? global.VUChart.sparkline(thin, { width: 74, height: 32 }) : '') + '</span><span class="ml-row__price"><span>' +
      (v ? number(v, m.digits == null ? 2 : m.digits) + (m.unit || (m.stock ? ' $' : m.de ? ' €' : '')) : 'Kein Kurs') + '</span>' + (m.rate ? pill(pct, ' Pkt.') : pill(pct)) + '</span>';
    var key = m.coin || m.idx;
    return { pct: pct, value: v, tag: tag, html: share ? '<a class="ml-row" href="/aktie/#/' + (m.de || m.stock) + '">' + html + '</a>' : key ? '<button type="button" class="ml-row" data-key="' + key + '" aria-haspopup="dialog">' + html + '</button>' : '<div class="ml-row">' + html + '</div>' };
  }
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
        q.items.forEach(function (x) { quotes[x.symbol] = x; }); phaseLabel = q.phaseLabel || ''; due[g.id] = at.stocks = now; return true;
      } catch (_) { return false; }
    }));
    return ok.every(Boolean);
  }
  async function loadGerman() {
    await Promise.all(ROWS.filter(function (r) { return r.de && !german[r.de]; }).map(async function (r) {
      try { var d = await get('/discover/data/europe/series/' + r.de + '.json'); if (d.currency === 'EUR' && Array.isArray(d.points)) german[r.de] = d.points; } catch (_) {}
    }));
  }
  /* ---- Ansicht eines Marktes. Oben steht immer der Indexstand; wo der Verlauf aus einem Fonds kommt, gibt es nur Prozent. */
  var box = doc.getElementById('ml-detail'), funds = {};
  function fundData(f) { return funds[f] || (funds[f] = get(fundUrl(f)).catch(function (e) { delete funds[f]; throw e; })); }
  function head() {
    if (!open) return;
    var m = open.m, r = row(m, lastClose(Date.now()));
    doc.getElementById('ml-d-price').textContent = r.value ? number(r.value, m.digits) + (m.unit || '') : 'Kein Kurs';
    doc.getElementById('ml-d-tag').textContent = r.tag;
    var p = open.id === '1T' || !open.id ? r.pct : open.pct;
    doc.getElementById('ml-d-chg').innerHTML = pill(p, ' %', open.id === '10J' ? 0 : 2) + ' <span>' + (open.id ? { '1T': 'seit dem letzten Schluss', '1W': 'in 1 Woche', '1M': 'in 1 Monat', '1J': 'in 1 Jahr', '10J': 'in 10 Jahren' }[open.id] : '') + '</span>';
  }
  function show(key) {
    var m = ROWS.filter(function (r) { return (r.coin || r.idx) === key; })[0], ref = lastClose(Date.now()); if (!m) return;
    open = { m: m, id: null, pct: null };
    doc.getElementById('ml-d-name').textContent = m.name;
    var list = ranges(m).map(function (r) {
      return r.fund ? { id: r.id, base: 0, load: function () { return fundData(m.fund).then(function (d) { return percentSeries(d, m.fund, r.id === '1J' ? 1 : 10); }); } } :
        { id: r.id, base: r.id === '1T' ? reference(history[key] && history[key].points, ref) : undefined, load: function () {
          return bars(key, r.range).then(function (p) {
            if (r.id === '1T') { var from = Math.min(ref - 2 * 60 * MIN, Date.now() - DAY); p = p.filter(function (x) { return x[0] >= from; }); }
            if (r.id === '1J') { var y = Date.now() - 365 * DAY; p = p.filter(function (x) { return x[0] >= y - DAY; }); if (!p.length || p[0][0] - y > 10 * DAY) return []; }
            if (px[key] && p.length) p = p.concat([[Date.now(), px[key]]]);
            return p.map(function (x) { return [berlin(x[0]), x[1]]; });
          });
        } };
    });
    box.showModal();
    var opt = { ranges: list, initial: list[0].id, bleed: false, label: m.name }; opt.onRange = function (id, g) {
      var r = ranges(m).filter(function (x) { return x.id === id; })[0], svg = box.querySelector('.vu-chart-plot svg');
      open.id = id; open.pct = !g ? null : r.fund ? g.last : g.first > 0 ? (g.last / g.first - 1) * 100 : null;
      open.text = r.fund ? signed : function (v) { return number(v, m.digits); };
      if (g && svg) {
        /* Achsen in der Schreibweise der Seite: Fonds nur in Prozent, EUR/USD mit vier Stellen, der Tag mit Uhrzeit. */
        [].forEach.call(svg.querySelectorAll('.vu-chart-axis:not([text-anchor])'), function (t) {
          var y = t.getAttribute('y') - 4; t.textContent = open.text(g.yTicks.reduce(function (a, b) { return Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a; }).v);
        });
        if (id === '1T') [].forEach.call(svg.querySelectorAll('.vu-chart-axis[text-anchor]'), function (t, i) { t.textContent = g.xTicks[i].t.slice(11, 16); });
        svg.setAttribute('aria-label', m.name + ', Verlauf seit ' + dayMonth(g.pts[0].t) + g.pts[0].t.slice(0, 4) + (r.fund ? ', nur Veränderung in Prozent' : '') + ': zuletzt ' + open.text(g.last));
      }
      doc.getElementById('ml-d-src').textContent = r.fund ? 'Verlauf nur in Prozent, gemessen an einem Fonds auf den ' + (m.idx === 'de40' ? 'DAX' : m.idx ? 'Dow Jones' : m.fund === 'QQQ' ? 'Nasdaq-100' : 'S&P 500') + (m.fund.length < 12 ? ' (' + m.fund + ', ohne Ausschüttungen)' : '') + ', Stand ' + dayMonth(g.pts[g.pts.length - 1].t) : 'Verlauf: Hyperliquid, kein offizieller Börsenkurs';
      head();
    };
    open.chart = global.VUChart.mount(doc.getElementById('ml-d-chart'), opt);
    /* 10 Jahre steht hier gleich in der Leiste, nicht hinter „Mehr“. */
    var more = box.querySelector('.vu-ranges-more'); if (more) { more.click(); more.remove(); }
  }
  function signed(v) { var d = Math.abs(v) >= 100 ? 0 : 1, r = Number(v.toFixed(d)); return (r > 0 ? '+' : r < 0 ? '−' : '') + number(Math.abs(r), d) + ' %'; }
  /* Text am Fadenkreuz in derselben Schreibweise; läuft nach dem Zeigerereignis des Charts. */
  ['pointermove', 'pointerdown'].forEach(function (n) {
    doc.getElementById('ml-d-chart').addEventListener(n, function () {
      var svg = box.querySelector('.vu-chart-plot svg'), g = svg && svg.__vuGeometry, tip = box.querySelector('.vu-chart-tip'), cross = svg && svg.querySelector('.vu-chart-cross');
      if (!open || !open.text || !g || !cross || tip.hidden) return;
      var x = Number(cross.getAttribute('x1')), p = g.pts.reduce(function (a, b) { return Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a; });
      tip.textContent = open.text(p.v) + ' · ' + dayMonth(p.t) + (open.id === '1T' || open.id === '1W' ? ', ' + p.t.slice(11, 16) + ' Uhr' : p.t.slice(0, 4));
    });
  });
  box.addEventListener('close', function () {
    var key = open && (open.m.coin || open.m.idx); if (open && open.chart) open.chart.dispose(); open = null;
    var b = key && list.querySelector('[data-key="' + key + '"]'); if (b) b.focus();
  });
  box.addEventListener('click', function (e) { if (e.target === box || e.target.closest('.ml-close')) box.close(); });
  list.addEventListener('click', function (e) { var b = e.target.closest('[data-key]'); if (b) show(b.dataset.key); });
  function draw(ref) {
    var had = doc.activeElement && doc.activeElement.dataset ? doc.activeElement.dataset.key : null;
    GROUPS.forEach(function (g) {
      var card = list.querySelector('[data-g="' + g.id + '"]'), r = g.rows.map(function (m) { return row(m, ref); });
      card.querySelector('.ml-rows').innerHTML = r.map(function (x) { return x.html; }).join('');
      card.querySelector('.ml-sum').innerHTML = g.average ? '<small>' + (g.close ? closeDay() : 'Schnitt') + '</small>' + pill(average(r.map(function (x) { return x.pct; }))) : '';
    });
    if (had) { var b = list.querySelector('[data-key="' + had + '"]'); if (b) b.focus({ preventScroll: true }); }
    head();
  }
  async function tick() {
    if (busy || doc.hidden) return; busy = true;
    var now = Date.now(), ref = lastClose(now), clock = function (ms) { return new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' }); };
    var got = await Promise.allSettled([get(SERVICE + '/markets'), loadQuotes(now), loadGerman()]);
    var d = got[0].value, stocksOk = got[1].value;
    if (d && d.schemaVersion === 'vu-markets-1.0.0') { px = d.coins || {}; indices = d.indices || {}; yields = d.yields || {}; if (d.coinsAt) at.markets = Date.parse(d.coinsAt); }
    draw(ref);
    var late = [];
    if (!at.markets || now - at.markets > 90000) late.push('Märkte' + (at.markets ? ' zuletzt ' + clock(at.markets) + ' Uhr' : ' nicht erreichbar'));
    if (!at.stocks || (!stocksOk && now - at.stocks > 60000)) late.push('Aktien' + (at.stocks ? ' zuletzt ' + clock(at.stocks) + ' Uhr' : ' nicht erreichbar'));
    stand.textContent = late.length ? 'Gerade keine neuen Kurse: ' + late.join(', ') + '.' : 'Stand ' + clock(at.markets) + ' Uhr' + (phaseLabel ? ' · US-Aktien: ' + phaseLabel : '');
    var ph = phase(now); note.hidden = ph === 'OPEN';
    note.textContent = ph === 'WEEKEND' ? 'Wochenende: Die Börsen sind zu. Kurse von Indizes, Rohstoffen und Währungen sind nur eine grobe Orientierung.' : 'Die Futures-Börsen machen gerade ihre tägliche Pause von einer Stunde.';
    try { await Promise.all([at.markets ? loadHistory(now, ref) : null, at.stocks ? loadDays(ref) : null]); } finally { busy = false; }
  }
  tick(); global.setInterval(tick, 15000); doc.addEventListener('visibilitychange', tick);
  list.addEventListener('toggle', function (e) { if (e.target.open) tick(); }, true);
})(typeof globalThis !== 'undefined' ? globalThis : this);
