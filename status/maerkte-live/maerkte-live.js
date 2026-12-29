/* Interne Vorschau „Märkte rund um die Uhr“ (docs/VU_FREE_DATA_SOURCE_MAP.md §23).
   Der Browser fragt die öffentliche Hyperliquid-Schnittstelle direkt ab: kein Schlüssel, kein Speichern, kein Artefakt.
   Vor einem öffentlichen Einbau offen: Anzeigerecht und Datenschutz (die Abfrage überträgt die IP-Adresse des Besuchers). */
(function (global) {
  'use strict';
  var API = 'https://api.hyperliquid.xyz/info', MIN = 60000, STEP = 15 * MIN, DAY = 24 * 60 * MIN;
  var QUOTES = 'https://live.visionuniverse.de/quote?symbols=';
  var BUND = 'https://api.statistiken.bundesbank.de/rest/data/BBSIS/D.I.ZST.ZI.EUR.S1311.B.A604.R10XX.R.A.A._Z._Z.A?lastNObservations=60&format=sdmx_csv';
  /* coin: Hyperliquid (rund um die Uhr). stock: eigener Kursdienst, derselbe wie auf der Aktienseite (Tiingo 24x5). de: veröffentlichter Xetra-Schlusskurs, kein Livekurs.
     level: Rendite live, ohne Veränderung: Die Umsätze dort sind so dünn, dass der gehandelte Kurs um mehrere Hundertstel neben der Rendite liegt.
     bund: Tageswert der Bundesbank.
     Je Karte höchstens 20 Aktien, das ist die Grenze eines Abrufs beim Kursdienst. */
  var GROUPS = [
    { id: 'indizes', name: 'Indizes', open: true, rows: [
      { coin: 'xyz:XYZ100', name: 'US-Tech 100', digits: 0 }, { coin: 'xyz:SP500', name: 'S&P 500', digits: 0 }, { coin: 'xyz:JP225', name: 'Nikkei 225', digits: 0 }] },
    { id: 'rohstoffe', name: 'Rohstoffe und Währungen', rows: [
      { coin: 'xyz:GOLD', name: 'Gold', digits: 2, unit: ' $' }, { coin: 'xyz:SILVER', name: 'Silber', digits: 2, unit: ' $' },
      { coin: 'xyz:BRENTOIL', name: 'Öl (Brent)', digits: 2, unit: ' $' }, { coin: 'xyz:EUR', name: 'EUR/USD', digits: 4 }] },
    { id: 'zinsen', name: 'Anleiherenditen', rows: [
      { coin: 'para:2Y', name: 'USA 2 Jahre', digits: 2, unit: ' %', level: true }, { coin: 'para:10Y', name: 'USA 10 Jahre', digits: 2, unit: ' %', level: true }, { coin: 'para:30Y', name: 'USA 30 Jahre', digits: 2, unit: ' %', level: true },
      { bund: true, name: 'Deutschland 10 Jahre', digits: 2, unit: ' %' }] },
    { id: 'krypto', name: 'Krypto', rows: [{ coin: 'BTC', name: 'Bitcoin', digits: 0, unit: ' $' }, { coin: 'ETH', name: 'Ethereum', digits: 0, unit: ' $' }] },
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
  var MARKETS = ROWS.filter(function (r) { return r.coin; }), STOCKS = ROWS.filter(function (r) { return r.stock; }).map(function (r) { return r.stock; });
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
  function reference(candles, ref) {
    var hit = null;
    (candles || []).forEach(function (c) { if (c.t + STEP <= ref && (!hit || c.t > hit.t)) hit = c; });
    return hit && ref - hit.t <= 2 * 60 * MIN && Number(hit.c) > 0 ? Number(hit.c) : null;
  }
  function change(price, ref) { return price > 0 && ref > 0 ? (price / ref - 1) * 100 : null; }
  function number(v, digits) { return v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }); }
  function pill(pct, unit) {
    if (pct == null) return '<span class="vu-chg vu-chg--flat">–</span>';
    var r = Math.round(pct * 100) / 100, dir = r > 0 ? 'im Plus' : r < 0 ? 'im Minus' : 'unverändert';
    var text = (r > 0 ? '+' : r < 0 ? '−' : '') + number(Math.abs(r), 2) + (unit || ' %');
    return '<span role="img" aria-label="' + dir + ', ' + text + '" class="vu-chg' + (r < 0 ? ' vu-chg--down' : r > 0 ? '' : ' vu-chg--flat') + '"><span aria-hidden="true">' + (r > 0 ? '▲' : r < 0 ? '▼' : '◆') + '</span> ' + text + '</span>';
  }
  /* Ausreißer im Kursdienst (gemessen 29.12.2026: DIA 506,53 bei Geld/Brief um 503,70): Liegt der letzte Kurs mehr als 0,3 % neben einer
     engen Geld-Brief-Spanne (höchstens 0,5 %), zählt deren Mitte. */
  function shown(q) {
    if (!q || !(q.price > 0)) return null;
    var mid = q.bid > 0 && q.ask >= q.bid ? (q.bid + q.ask) / 2 : 0;
    return mid && (q.ask - q.bid) / mid <= 0.005 && Math.abs(q.price / mid - 1) > 0.003 ? mid : q.price;
  }
  function prices(meta) {
    var out = {}; if (!Array.isArray(meta) || !meta[0] || !Array.isArray(meta[1])) return out;
    meta[0].universe.forEach(function (u, i) { var x = meta[1][i], v = x && Number(/^para:/.test(u.name) ? x.oraclePx : x.markPx); if (v > 0 && !u.isDelisted) out[u.name] = v; });
    return out;
  }
  /* Bundesbank-CSV: [Tag, Rendite], ältester zuerst; Tage ohne Wert fallen weg. */
  function bund(csv) {
    var rows = String(csv).trim().split(/\r?\n/).map(function (l) { return l.split(';'); }), h = rows.shift() || [], d = h.indexOf('TIME_PERIOD'), v = h.indexOf('OBS_VALUE');
    return d < 0 || v < 0 ? [] : rows.filter(function (x) { return /^\d{4}-\d\d-\d\d$/.test(x[d]) && x[v] !== '' && isFinite(x[v]); }).map(function (x) { return [x[d], Number(x[v])]; });
  }
  /* Mittelwert nur, wenn jede Aktie der Liste einen Wert hat. */
  function average(values) {
    return values.length && values.every(function (v) { return v != null; }) ? values.reduce(function (a, b) { return a + b; }, 0) / values.length : null;
  }
  var api = { GROUPS: GROUPS, STOCKS: STOCKS, average: average, bund: bund, shown: shown, MARKETS: MARKETS, lastClose: lastClose, phase: phase, reference: reference, change: change, prices: prices, pill: pill };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!global.document) return;

  var doc = global.document, list = doc.getElementById('ml-list'), stand = doc.getElementById('ml-stand'), note = doc.getElementById('ml-phase');
  var U = global.VUUI, esc = function (t) { return String(t).replace(/&/g, '&amp;'); };
  var history = {}, days = {}, german = {}, px = {}, quotes = {}, phaseLabel = '', at = {}, busy = false, due = {}, slowAt = 0, bunds = [], bundAt = 0;
  list.innerHTML = GROUPS.map(function (g) {
    return '<details class="ml-card" data-g="' + g.id + '"' + (g.open ? ' open' : '') + '><summary><b>' + g.name + '</b><span class="ml-sum"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></summary><div class="ml-rows"></div></details>';
  }).join('');
  function get(url, init) {
    return global.fetch(url, Object.assign({ referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) }, init)).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return /csv/.test(url) ? r.text() : r.json(); });
  }
  function ask(body) { return get(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  function isOpen(id) { return list.querySelector('[data-g="' + id + '"]').open; }
  /* Nur für aufgeklappte Karten und nacheinander, um das Anfragelimit zu schonen. Was fehlt, holt der nächste Takt nach; ein alter Verlauf bleibt so lange stehen. */
  async function loadHistory(now, ref) {
    var want = GROUPS.filter(function (g) { return isOpen(g.id); }).reduce(function (a, g) { return a.concat(g.rows); }, []).filter(function (x) { return x.coin && !x.level; });
    for (var i = 0; i < want.length; i++) {
      var coin = want[i].coin, h = history[coin];
      if (h && h.ref === ref && now - h.at <= STEP) continue;
      try {
        var c = await ask({ type: 'candleSnapshot', req: { coin: coin, interval: '15m', startTime: Math.min(ref - 2 * 60 * MIN, now - DAY), endTime: now } });
        if (Array.isArray(c) && c.length) { history[coin] = { ref: ref, at: now, candles: c }; draw(ref); }
      } catch (_) {}
    }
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
    var v = null, pct = null, line = [];
    if (m.coin) { var c = history[m.coin] ? history[m.coin].candles : []; v = px[m.coin] || null; pct = v ? change(v, reference(c, ref)) : null; line = c.map(function (k) { return Number(k.c); }); }
    if (m.stock) { var q = quotes[m.stock]; v = shown(q); pct = q ? change(v, q.prevClose) : null; line = days[m.stock] ? days[m.stock].closes.slice() : []; }
    if (m.de) { var d = german[m.de] || []; line = d.slice(-60).map(function (p) { return p[1]; }); v = line.length ? line.pop() : null; pct = d.length > 1 ? change(v, d[d.length - 2][1]) : null; }
    if (m.bund) { line = bunds.map(function (p) { return p[1]; }); v = line.length ? line.pop() : null; pct = line.length ? v - line[line.length - 1] : null; }
    if (v) line.push(v);
    var step = Math.max(1, Math.ceil(line.length / 60)), thin = line.filter(function (_, i) { return (line.length - 1 - i) % step === 0; });
    var share = m.de ? m.logo : m.stock || null;
    var head = '<span class="ml-row__name">' + (share && U ? U.logo(share) : '') + '<b>' + esc(m.name) + '</b></span>';
    var html = head + '<span aria-hidden="true">' + (thin.length >= 5 && global.VUChart ? global.VUChart.sparkline(thin, { width: 74, height: 32 }) : '') + '</span><span class="ml-row__price"><span>' +
      (v ? number(v, m.digits == null ? 2 : m.digits) + (m.unit || (m.stock ? ' $' : m.de ? ' €' : '')) : 'Kein Kurs') + '</span>' + (m.level ? '' : m.bund ? pill(pct, ' Pkt.') : pill(pct)) + '</span>';
    return { pct: pct, html: share ? '<a class="ml-row" href="/aktie/#/' + (m.de || m.stock) + '">' + html + '</a>' : '<div class="ml-row">' + html + '</div>' };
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
  async function loadBund(now) {
    if (now - bundAt < 60 * MIN) return;
    var b = bund(await get(BUND)); if (b.length) { bunds = b; bundAt = now; }
  }
  function draw(ref) {
    GROUPS.forEach(function (g) {
      var card = list.querySelector('[data-g="' + g.id + '"]'), r = g.rows.map(function (m) { return row(m, ref); });
      card.querySelector('.ml-rows').innerHTML = r.map(function (x) { return x.html; }).join('');
      card.querySelector('.ml-sum').innerHTML = g.average ? '<small>' + (g.close ? closeDay() : 'Schnitt') + '</small>' + pill(average(r.map(function (x) { return x.pct; }))) : '';
    });
  }
  async function tick() {
    if (busy || doc.hidden) return; busy = true;
    var now = Date.now(), ref = lastClose(now), clock = function (ms) { return new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' }); };
    var slow = now - slowAt >= 60000, got = await Promise.allSettled([ask({ type: 'metaAndAssetCtxs', dex: 'xyz' }), slow ? ask({ type: 'metaAndAssetCtxs' }) : null, loadQuotes(now), loadGerman(), slow ? ask({ type: 'metaAndAssetCtxs', dex: 'para' }) : null, loadBund(now)]);
    var a = prices(got[0].value), b = prices(got[1].value), stocksOk = got[2].value;
    if (Object.keys(a).length) { Object.assign(px, a); at.markets = now; }
    if (Object.keys(b).length) { Object.assign(px, b); slowAt = now; }
    Object.assign(px, prices(got[4].value));
    draw(ref);
    var late = [];
    if (!at.markets || now - at.markets > 30000) late.push('Märkte' + (at.markets ? ' zuletzt ' + clock(at.markets) + ' Uhr' : ' nicht erreichbar'));
    if (!at.stocks || (!stocksOk && now - at.stocks > 60000)) late.push('Aktien' + (at.stocks ? ' zuletzt ' + clock(at.stocks) + ' Uhr' : ' nicht erreichbar'));
    stand.textContent = late.length ? 'Gerade keine neuen Kurse: ' + late.join(', ') + '.' : 'Stand ' + clock(at.markets) + ' Uhr' + (phaseLabel ? ' · US-Aktien: ' + phaseLabel : '');
    var ph = phase(now); note.hidden = ph === 'OPEN';
    note.textContent = ph === 'WEEKEND' ? 'Wochenende: Die Börsen sind zu. Kurse von Indizes, Rohstoffen und Währungen sind nur eine grobe Orientierung.' : 'Die Futures-Börsen machen gerade ihre tägliche Pause von einer Stunde.';
    try { await Promise.all([at.markets ? loadHistory(now, ref) : null, at.stocks ? loadDays(ref) : null]); } finally { busy = false; }
  }
  tick(); global.setInterval(tick, 15000); doc.addEventListener('visibilitychange', tick);
  list.addEventListener('toggle', function (e) { if (e.target.open) tick(); }, true);
})(typeof globalThis !== 'undefined' ? globalThis : this);
