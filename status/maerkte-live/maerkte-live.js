/* Interne Vorschau „Märkte rund um die Uhr“ (docs/VU_FREE_DATA_SOURCE_MAP.md §23).
   Der Browser fragt die öffentliche Hyperliquid-Schnittstelle direkt ab: kein Schlüssel, kein Speichern, kein Artefakt.
   Vor einem öffentlichen Einbau offen: Anzeigerecht und Datenschutz (die Abfrage überträgt die IP-Adresse des Besuchers). */
(function (global) {
  'use strict';
  var API = 'https://api.hyperliquid.xyz/info', MIN = 60000, STEP = 15 * MIN, DAY = 24 * 60 * MIN;
  var MARKETS = [
    { coin: 'xyz:XYZ100', name: 'US-Tech 100', sub: 'XYZ100', digits: 0, unit: ' Pkt.' },
    { coin: 'xyz:SP500', name: 'S&P 500', sub: 'Kontrakt auf den Index', digits: 0, unit: ' Pkt.' },
    { coin: 'xyz:GOLD', name: 'Gold', sub: 'je Feinunze', digits: 2, unit: ' $' },
    { coin: 'xyz:BRENTOIL', name: 'Öl (Brent)', sub: 'je Barrel', digits: 2, unit: ' $' },
    { coin: 'xyz:EUR', name: 'EUR/USD', sub: 'Dollar je Euro', digits: 4, unit: '' }
  ];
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
  function pill(pct) {
    if (pct == null) return '<span class="vu-chg vu-chg--flat">–</span>';
    var r = Math.round(pct * 100) / 100, dir = r > 0 ? 'im Plus' : r < 0 ? 'im Minus' : 'unverändert';
    var text = (r > 0 ? '+' : r < 0 ? '−' : '') + number(Math.abs(r), 2) + ' %';
    return '<span role="img" aria-label="' + dir + ', ' + text + '" class="vu-chg' + (r < 0 ? ' vu-chg--down' : r > 0 ? '' : ' vu-chg--flat') + '"><span aria-hidden="true">' + (r > 0 ? '▲' : r < 0 ? '▼' : '◆') + '</span> ' + text + '</span>';
  }
  function prices(meta) {
    var out = {}; if (!Array.isArray(meta) || !meta[0] || !Array.isArray(meta[1])) return out;
    meta[0].universe.forEach(function (u, i) { var v = meta[1][i] && Number(meta[1][i].markPx); if (v > 0 && !u.isDelisted) out[u.name] = v; });
    return out;
  }
  var api = { MARKETS: MARKETS, lastClose: lastClose, phase: phase, reference: reference, change: change, prices: prices, pill: pill };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!global.document) return;

  var doc = global.document, list = doc.getElementById('ml-list'), stand = doc.getElementById('ml-stand'), note = doc.getElementById('ml-phase');
  var history = {}, last = null, busy = false;
  function ask(body) {
    return global.fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(8000) })
      .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  /* Nacheinander, um das Anfragelimit zu schonen. Was fehlt, holt der nächste Takt nach; ein alter Verlauf bleibt so lange stehen. */
  async function loadHistory(now, ref) {
    for (var i = 0; i < MARKETS.length; i++) {
      var coin = MARKETS[i].coin, h = history[coin];
      if (h && h.ref === ref && now - h.at <= STEP) continue;
      try {
        var c = await ask({ type: 'candleSnapshot', req: { coin: coin, interval: '15m', startTime: Math.min(ref - 2 * 60 * MIN, now - DAY), endTime: now } });
        if (Array.isArray(c) && c.length) history[coin] = { ref: ref, at: now, candles: c };
      } catch (_) {}
    }
  }
  function draw(px, ref) {
    list.innerHTML = MARKETS.map(function (m) {
      var v = px[m.coin], c = history[m.coin] ? history[m.coin].candles : [], line = c.map(function (k) { return Number(k.c); });
      if (v) line.push(v);
      var step = Math.max(1, Math.ceil(line.length / 60)), thin = line.filter(function (_, i) { return (line.length - 1 - i) % step === 0; });
      return '<div class="ml-row"><div class="ml-row__name"><b>' + m.name.replace('&', '&amp;') + '</b><span>' + m.sub + '</span></div><div aria-hidden="true">' +
        (thin.length >= 5 && global.VUChart ? global.VUChart.sparkline(thin, { width: 74, height: 32 }) : '') + '</div><div class="ml-row__price"><span>' +
        (v ? number(v, m.digits) + m.unit : 'Kein Kurs') + '</span>' + pill(v ? change(v, reference(c, ref)) : null) + '</div></div>';
    }).join('');
  }
  async function tick() {
    if (busy || doc.hidden) return; busy = true;
    var clock = function (ms) { return new Date(ms).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin' }); };
    try {
      var now = Date.now(), ref = lastClose(now), px = prices(await ask({ type: 'metaAndAssetCtxs', dex: 'xyz' }));
      if (!Object.keys(px).length) throw new Error('leer');
      if (!last) draw(px, ref);
      await loadHistory(now, ref);
      last = now; draw(px, ref); stand.textContent = 'Stand ' + clock(now) + ' Uhr, aktualisiert sich alle 10 Sekunden.';
      var ph = phase(now); note.hidden = ph === 'OPEN';
      note.textContent = ph === 'WEEKEND' ? 'Wochenende: Die Börsen sind zu. Diese Kurse entstehen nur aus dem Handel bei Hyperliquid und können am Sonntagabend von den Futures abweichen.'
        : 'Die Futures-Börsen machen gerade ihre tägliche Pause von einer Stunde. Die Kurse entstehen so lange nur bei Hyperliquid.';
    } catch (_) {
      stand.textContent = last ? 'Gerade keine neuen Kurse. Letzter Stand ' + clock(last) + ' Uhr.' : 'Die Kurse sind gerade nicht erreichbar.';
    } finally { busy = false; }
  }
  tick(); global.setInterval(tick, 10000); doc.addEventListener('visibilitychange', tick);
})(typeof globalThis !== 'undefined' ? globalThis : this);
