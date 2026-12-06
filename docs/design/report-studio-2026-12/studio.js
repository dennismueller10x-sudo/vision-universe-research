/* Report Studio – Konzept-Prototyp 12/2026.
   Ein Report ist ein Rezept (Grundmenge, Bedingungen, Spalten, Sortierung, Bausteine) von wenigen hundert Zeichen.
   Gerechnet wird im Browser auf dem gemeinsamen Datenstand; das PDF entsteht über den Druckdialog. Kein Server, keine Kundendaten. */
(function () {
  'use strict';
  var D = window.VU_REPORT_DATA, C = D.cols, N = C.s.length;
  var EMBED = !!window.VUR_EMBED; /* index.html (Reports) nutzt nur Rechnen und PDF; profi.html die ganze Oberfläche */
  var APP = 'https://research.visionuniverse.de';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };

  /* ---------- Kennzahlen (eine Definition für App, Tabelle, PDF und Methodik-Seite) ---------- */
  var F = {
    price: { l: 'Kurs', u: 'usd', g: 'Kurs', d: 'Letzter Tagesschlusskurs in US-Dollar.' },
    chg1d: { l: 'Tag', u: 'pct', tone: 1, g: 'Kurs', d: 'Veränderung zum Schluss des Vortags.' },
    mcap: { l: 'Börsenwert', u: 'big', g: 'Kurs', d: 'Kurs × ausstehende Aktien laut letztem Unternehmensbericht.' },
    perf1m: { l: '1 Monat', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über einen Monat.' },
    perf3m: { l: '3 Monate', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über drei Monate.' },
    perf6m: { l: '6 Monate', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über sechs Monate.' },
    perfYtd: { l: 'Seit Jahresbeginn', s: 'Lfd. Jahr', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung seit dem letzten Schluss des Vorjahres.' },
    perf1y: { l: '1 Jahr', u: 'pct', tone: 1, g: 'Kurs', d: 'Kursveränderung über zwölf Monate.' },
    dist52wH: { l: 'Abstand zum 52-Wochen-Hoch', s: 'Zum Hoch', u: 'pct', g: 'Kurs', d: 'Schlusskurs gegenüber dem höchsten Schluss der letzten zwölf Monate.' },
    rsPct: { l: 'Relative Stärke (Rang)', s: 'Rel. Stärke', u: 'score', g: 'Kurs', d: 'Rang der Kursstärke im Universum, 0 bis 100.' },
    rsi14: { l: 'RSI (14 Tage)', s: 'RSI', u: 'num', g: 'Kurs', d: 'RSI nach Wilder, 14 Tage, Tagesschluss.' },
    pe: { l: 'KGV', u: 'x', g: 'Bewertung', d: 'Kurs / Gewinn je Aktie der letzten zwölf Monate (TTM).' },
    pe1y: { l: 'KGV vor 1 Jahr', s: 'KGV vor 1 J.', u: 'x', calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KGV × (1 + Gewinnwachstum TTM) / (1 + Kurs 1 Jahr). Näherung ohne Veränderung der Aktienzahl.' },
    dpe: { l: 'KGV-Veränderung', s: 'KGV Δ', u: 'pct', arrow: 1, calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KGV heute gegenüber KGV vor einem Jahr.' },
    ps: { l: 'KUV', u: 'x', g: 'Bewertung', d: 'Börsenwert / Umsatz der letzten zwölf Monate (TTM).' },
    ps1y: { l: 'KUV vor 1 Jahr', s: 'KUV vor 1 J.', u: 'x', calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KUV × (1 + Umsatzwachstum TTM) / (1 + Kurs 1 Jahr). Näherung ohne Veränderung der Aktienzahl.' },
    dps: { l: 'KUV-Veränderung', s: 'KUV Δ', u: 'pct', arrow: 1, calc: 1, g: 'Bewertung', d: 'Eigene Rechnung: KUV heute gegenüber KUV vor einem Jahr.' },
    pb: { l: 'KBV', u: 'x', g: 'Bewertung', d: 'Börsenwert / Eigenkapital laut letztem Bericht.' },
    evEbitda: { l: 'EV/EBITDA', u: 'x', g: 'Bewertung', d: 'Unternehmenswert / EBITDA (TTM).' },
    fcfYield: { l: 'FCF-Rendite', u: 'pct', g: 'Bewertung', d: 'Freier Cashflow (TTM) / Börsenwert.' },
    revGrowth: { l: 'Umsatzwachstum', s: 'Umsatz +', u: 'pct', tone: 1, g: 'Geschäft', d: 'Umsatz der letzten zwölf Monate gegenüber dem Vorjahreszeitraum.' },
    niGrowthTtm: { l: 'Gewinnwachstum', s: 'Gewinn +', u: 'pct', tone: 1, g: 'Geschäft', d: 'Gewinn der letzten zwölf Monate gegenüber dem Vorjahreszeitraum.' },
    grossMargin: { l: 'Bruttomarge', u: 'pct', g: 'Geschäft', d: 'Bruttogewinn / Umsatz (TTM).' },
    opMargin: { l: 'Operative Marge', s: 'Op. Marge', u: 'pct', g: 'Geschäft', d: 'Operatives Ergebnis / Umsatz (TTM).' },
    netMargin: { l: 'Nettomarge', u: 'pct', g: 'Geschäft', d: 'Gewinn / Umsatz (TTM).' },
    roic: { l: 'Kapitalrendite (ROIC)', s: 'ROIC', u: 'pct', g: 'Geschäft', d: 'Operatives Ergebnis nach Steuern / eingesetztes Kapital.' },
    debtToEquity: { l: 'Schulden / Eigenkapital', s: 'Schulden/EK', u: 'x', g: 'Geschäft', d: 'Finanzschulden / Eigenkapital laut letztem Bericht.' },
    fQuality: { l: 'Quant-Faktor Qualität', s: 'Qualität', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Qualität, 0 bis 100 (Faktorevidenz Quant V2).' },
    fGrowth: { l: 'Quant-Faktor Wachstum', s: 'Wachstum', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Wachstum, 0 bis 100.' },
    fProfitability: { l: 'Quant-Faktor Profitabilität', s: 'Profitab.', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Profitabilität, 0 bis 100.' },
    fValue: { l: 'Quant-Faktor Bewertung', s: 'Bewertung', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Bewertung, 0 bis 100.' },
    fMomentum: { l: 'Quant-Faktor Momentum', s: 'Momentum', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Momentum, 0 bis 100.' },
    fRisk: { l: 'Quant-Faktor Risiko', s: 'Risiko', u: 'score', q: 1, g: 'Quant', d: 'Quant-Faktor Risiko, 0 bis 100 (höher = ruhiger).' }
  };
  var GROUPS = ['Kurs', 'Bewertung', 'Geschäft', 'Quant'];
  var PER = 22; /* Tabellenzeilen je A4-Seite */
  var QF = ['fQuality', 'fGrowth', 'fProfitability', 'fValue', 'fMomentum', 'fRisk'];
  C.dpe = C.pe.map(function (v, i) { return v > 0 && C.pe1y[i] > 0 ? v / C.pe1y[i] - 1 : null; });
  C.dps = C.ps.map(function (v, i) { return v > 0 && C.ps1y[i] > 0 ? v / C.ps1y[i] - 1 : null; });
  var IDX = {}; C.s.forEach(function (s, i) { IDX[s] = i; });
  var LISTS = {}; D.lists.forEach(function (l) { LISTS[l.id] = l; });

  /* ---------- Zahlenformat ---------- */
  var nf = function (v, d) { return v.toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d }); };
  function fmt(k, v) {
    if (v == null || !isFinite(v)) return '–';
    var u = F[k].u;
    if (u === 'pct') { var p = v * 100, a = Math.abs(p); return (p > 0 ? '+' : p < 0 ? '−' : '') + nf(a, a >= 100 ? 0 : 1) + ' %'; }
    if (u === 'x') return nf(v, v >= 100 ? 0 : 1);
    if (u === 'usd') return nf(v, 2) + ' $';
    if (u === 'big') return v >= 1e12 ? nf(v / 1e12, 2) + ' Bio. $' : v >= 1e9 ? nf(v / 1e9, 1) + ' Mrd. $' : nf(v / 1e6, 0) + ' Mio. $';
    if (u === 'score') return nf(v, 0);
    return nf(v, 1);
  }
  var plain = function (k, v) { return fmt(k, v).replace(/^\+/, ''); };
  var toRaw = function (k, v) { return F[k].u === 'pct' ? v / 100 : F[k].u === 'big' ? v * 1e9 : v; };
  var unitHint = function (k) { return { pct: '%', big: 'Mrd. $', usd: '$', x: '', score: '0–100', num: '' }[F[k].u]; };
  function median(a) { a = a.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); if (!a.length) return null; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }
  var dateDe = function (iso) { var p = iso.split('-'); return p[2] + '.' + p[1] + '.' + p[0]; };

  /* ---------- Rezept ---------- */
  var BASES = [['all', 'Alle US-Aktien'], ['SP500', 'S&P 500'], ['NDX', 'Nasdaq-100'], ['DJIA', 'Dow Jones'], ['wl', 'Meine Watchlist']];
  var BLOCKS = [['cover', 'Deckblatt mit Kennzahlen'], ['chart', 'Grafiken'], ['table', 'Tabelle'], ['cards', 'Steckbriefe der ersten sechs'], ['method', 'Regeln, Definitionen, Hinweise']];
  function baseLabel(b) { if (b.indexOf('list:') === 0) { var l = LISTS[b.slice(5)]; return 'Discover: ' + cap(l ? l.title : b.slice(5)); } return (BASES.filter(function (x) { return x[0] === b; })[0] || [0, b])[1]; }
  function cap(t) { return t.charAt(0) + t.slice(1).toLowerCase().replace(/(^|[\s+–-])([a-zäöü])/g, function (m, a, b) { return a + b; }); }
  var enc = function (r) { return btoa(unescape(encodeURIComponent(JSON.stringify(r)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var dec = function (s) { try { return JSON.parse(decodeURIComponent(escape(atob(s.replace(/-/g, '+').replace(/_/g, '/'))))); } catch (e) { return null; } };
  var ALLK = ['cover', 'chart', 'table', 'cards', 'method'];
  function R(t, sub, b, f, c, s, n) { return { t: t, sub: sub, b: b, f: f, c: c, s: s, n: n, k: ALLK.slice() }; }
  var LIB = [
    { g: 'Aus Discover', items: [
      R('Fallen Angels', 'Starke Zahlen, Kurs weit unter dem Hoch', 'list:fallen-angels', [], ['price', 'dist52wH', 'perf1y', 'revGrowth', 'netMargin', 'pe'], ['dist52wH', 1], 25),
      R('Neue Jahreshochs', 'Höchster Stand seit zwölf Monaten', 'list:new-52-week-highs', [], ['price', 'perf1m', 'perf1y', 'rsPct', 'mcap', 'pe'], ['perf1y', -1], 25),
      R('Qualität zum vernünftigen Preis', 'Mindestens 10 % Nettomarge, KGV bis 20', 'list:qualitaet-zum-preis', [], ['pe', 'netMargin', 'roic', 'revGrowth', 'perf1y', 'mcap'], ['pe', 1], 25),
      R('Comeback?', 'Deutlich gefallen, seit drei Monaten im Plus', 'list:comeback', [], ['price', 'perf3m', 'dist52wH', 'perf1y', 'rsi14', 'mcap'], ['perf3m', -1], 25)
    ] },
    { g: 'Aus Quant', items: [
      R('Quant-Faktor Qualität ab 70', 'Alle US-Aktien mit hohem Qualitätswert', 'all', [['fQuality', 'gte', 70]], ['fQuality', 'fProfitability', 'fGrowth', 'roic', 'netMargin', 'pe'], ['fQuality', -1], 50),
      R('Stark in drei Faktoren', 'Qualität, Wachstum und Profitabilität je ab 60', 'all', [['fQuality', 'gte', 60], ['fGrowth', 'gte', 60], ['fProfitability', 'gte', 60]], ['fQuality', 'fGrowth', 'fProfitability', 'fValue', 'perf1y', 'mcap'], ['fGrowth', -1], 50),
      R('S&P 500 nach Quant-Faktor Wachstum', 'Die 25 höchsten Wachstumswerte im Index', 'SP500', [], ['fGrowth', 'revGrowth', 'niGrowthTtm', 'pe', 'ps', 'perf1y'], ['fGrowth', -1], 25)
    ] },
    { g: 'Bewertung im Zeitvergleich', items: [
      R('Nasdaq-100: KGV und KUV im Jahresvergleich', 'Wie sich die Bewertung in zwölf Monaten verändert hat', 'NDX', [['pe', 'gte', 5]], ['pe', 'pe1y', 'dpe', 'ps', 'ps1y', 'dps'], ['dpe', 1], 50),
      R('Dow Jones: Bewertung auf einen Blick', 'Alle 30 Werte mit KGV, KUV und Veränderung', 'DJIA', [], ['pe', 'dpe', 'ps', 'dps', 'fcfYield', 'perf1y'], ['pe', 1], 30),
      R('S&P 500: KGV deutlich gesunken', 'KGV mindestens 25 % niedriger als vor einem Jahr', 'SP500', [['dpe', 'lte', -25]], ['pe', 'pe1y', 'dpe', 'niGrowthTtm', 'perf1y', 'mcap'], ['dpe', 1], 50)
    ] },
    { g: 'Eigene Filter (Screener)', items: [
      R('Profitables Wachstum', 'Umsatz +20 %, Nettomarge ab 10 %, Börsenwert ab 2 Mrd. $', 'all', [['revGrowth', 'gte', 20], ['netMargin', 'gte', 10], ['mcap', 'gte', 2]], ['revGrowth', 'netMargin', 'roic', 'pe', 'ps', 'perf1y'], ['revGrowth', -1], 50),
      R('Hohe Kapitalrendite, wenig Schulden', 'ROIC ab 20 %, Schulden/EK bis 0,5', 'all', [['roic', 'gte', 20], ['debtToEquity', 'lte', 0.5], ['mcap', 'gte', 2]], ['roic', 'debtToEquity', 'netMargin', 'fcfYield', 'pe', 'mcap'], ['roic', -1], 50)
    ] },
    { g: 'Themen', items: [
      R('Künstliche Intelligenz', 'Discover-Thema KI', 'list:thema-ki', [], ['mcap', 'revGrowth', 'netMargin', 'pe', 'ps', 'perf1y'], ['mcap', -1], 30),
      R('Halbleiter und Chips', 'Discover-Thema', 'list:thema-halbleiter-chips', [], ['mcap', 'revGrowth', 'grossMargin', 'pe', 'dpe', 'perf1y'], ['mcap', -1], 30),
      R('Cybersecurity', 'Discover-Thema', 'list:thema-cybersecurity', [], ['mcap', 'revGrowth', 'grossMargin', 'ps', 'dps', 'perf1y'], ['mcap', -1], 30)
    ] },
    { g: 'Meine Aktien', items: [
      R('Meine Watchlist im Überblick', 'Kurs, Bewertung und Quant-Faktoren deiner gemerkten Aktien', 'wl', [], ['price', 'perf1y', 'pe', 'dpe', 'fQuality', 'fGrowth'], ['perf1y', -1], 50)
    ] }
  ];
  var store = { get: function (k, d) { try { return JSON.parse(localStorage.getItem(k)) || d; } catch (e) { return d; } }, set: function (k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };
  var WL0 = ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL', 'COST', 'LLY', 'JPM', 'V', 'NFLX'];
  var watchlist = function () { return store.get('vu-rs-wl', WL0).filter(function (s) { return IDX[s] != null; }); };

  /* ---------- Rechnen ---------- */
  function run(r) {
    var ids = [];
    if (r.b.indexOf('list:') === 0) (LISTS[r.b.slice(5)] || { symbols: [] }).symbols.forEach(function (s) { ids.push(IDX[s]); });
    else if (r.b === 'wl') watchlist().forEach(function (s) { ids.push(IDX[s]); });
    else for (var i = 0; i < N; i++) if (r.b === 'all' || (C.idx[i] || []).indexOf(r.b) >= 0) ids.push(i);
    var base = ids.length;
    r.f.forEach(function (c) {
      if (!F[c[0]] || c[2] === '' || c[2] == null || isNaN(c[2])) return;
      var col = C[c[0]], v = toRaw(c[0], +c[2]);
      ids = ids.filter(function (i) { var x = col[i]; return x != null && (c[1] === 'gte' ? x >= v : x <= v); });
    });
    var sc = C[r.s[0]], dir = r.s[1];
    ids.sort(function (a, b) { var x = sc[a], y = sc[b]; if (x == null) return y == null ? 0 : 1; if (y == null) return -1; return dir * (x - y); });
    return { base: base, all: ids, rows: ids.slice(0, r.n || ids.length) };
  }
  function ruleText(r) {
    var p = [baseLabel(r.b)];
    r.f.forEach(function (c) { if (F[c[0]] && c[2] !== '' && c[2] != null) p.push(F[c[0]].l + (c[1] === 'gte' ? ' ab ' : ' bis ') + nf(+c[2], (+c[2]) % 1 ? 1 : 0) + (unitHint(c[0]) && F[c[0]].u !== 'score' ? ' ' + unitHint(c[0]) : '')); });
    return p.join(' · ') + ' · sortiert nach ' + F[r.s[0]].l + (r.s[1] < 0 ? ' (höchste zuerst)' : ' (niedrigste zuerst)');
  }

  /* ---------- Zustand und Router ---------- */
  var cur = null, res = null, pane = 'build';
  function go(h) { location.hash = h; }
  function route() {
    var h = location.hash.replace(/^#\/?/, '');
    if (h.indexOf('r/') === 0) { var r = dec(h.slice(2)); if (r) { cur = r; res = run(cur); renderReport(); return; } }
    cur = null; renderLib();
  }
  function commit() { res = run(cur); history.replaceState(null, '', '#/r/' + enc(cur)); paint(); }

  /* ---------- Bibliothek ---------- */
  function card(r, saved, i) {
    var x = run(r);
    return '<a class="rc" href="#/r/' + enc(r) + '"><div class="rc-t">' + esc(r.t) + '</div><div class="rc-s">' + esc(r.sub || ruleText(r)) + '</div>' +
      '<div class="rc-f"><span class="pill dk">' + Math.min(x.rows.length, x.all.length) + ' Aktien</span><span class="pill ol">' + r.c.length + ' Kennzahlen</span>' +
      (saved ? '<button class="del" data-del="' + i + '" title="Entfernen">✕</button>' : '') + '<span class="arr">PDF →</span></div></a>';
  }
  function renderLib() {
    document.body.className = 'lib';
    var mine = store.get('vu-rs-saved', []);
    var h = '<header class="top"><span class="ic">▤</span><b>Reports</b><span class="sp"></span><span class="stand">Stand ' + dateDe(D.asOf) + '</span></header>' +
      '<div class="wrap hero"><div class="eb l">Report Studio · Konzept</div><h1>Dein Report.<br>Auf Knopfdruck.</h1>' +
      '<p class="lead">Fertige Listen aus Discover, Quant und dem Screener. Jede lässt sich anpassen und als PDF im Heft-Design ausgeben.</p>' +
      '<a class="btn" href="#/r/' + enc(R('Mein Report', '', 'SP500', [['pe', 'lte', 25]], ['pe', 'dpe', 'revGrowth', 'netMargin', 'perf1y', 'mcap'], ['pe', 1], 25)) + '">＋ Eigenen Report bauen</a></div>';
    if (mine.length) h += '<section class="wrap"><h2>Meine Reports</h2><div class="grid">' + mine.map(function (r, i) { return card(r, 1, i); }).join('') + '</div></section>';
    LIB.forEach(function (g) { h += '<section class="wrap"><h2>' + g.g + '</h2><div class="grid">' + g.items.map(function (r) { return card(r); }).join('') + '</div></section>'; });
    h += '<p class="wrap legal">Trefferlisten nach festen Regeln auf dem Datenstand vom ' + dateDe(D.asOf) + '. Keine Anlageberatung, keine Empfehlung. Prototyp mit ' + nf(D.universe.shown, 0) + ' von ' + nf(D.universe.total, 0) + ' US-Aktien (ab 300 Mio. $ Börsenwert).</p>';
    $('#app').innerHTML = h; $('#pdf').innerHTML = ''; window.scrollTo(0, 0);
  }

  /* ---------- Report: Baukasten, Treffer, PDF ---------- */
  function fieldOptions(sel) { return GROUPS.map(function (g) { return '<optgroup label="' + g + '">' + Object.keys(F).filter(function (k) { return F[k].g === g; }).map(function (k) { return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + esc(F[k].l) + '</option>'; }).join('') + '</optgroup>'; }).join(''); }
  function renderReport() {
    document.body.className = 'rep p-' + pane;
    $('#app').innerHTML = '<header class="top"><a class="rnd" href="#/" title="Zurück">←</a><b>Report</b><span class="sp"></span><button class="atlas" id="print">PDF erstellen</button></header>' +
      '<div class="seg" id="seg"><span data-p="build">Baukasten</span><span data-p="hits">Treffer</span><span data-p="pdf">PDF</span></div>' +
      '<div id="build" class="wrap"></div><div id="hits" class="wrap"></div>';
    paint(); window.scrollTo(0, 0);
  }
  function paint() {
    var r = cur, listOpt = D.lists.map(function (l) { return '<option value="list:' + l.id + '"' + (r.b === 'list:' + l.id ? ' selected' : '') + '>' + esc(cap(l.title)) + '</option>'; }).join('');
    document.body.className = 'rep p-' + pane;
    [].forEach.call(document.querySelectorAll('#seg span'), function (s) { s.className = s.dataset.p === pane ? 'on' : ''; });
    var b = '<input id="title" class="title" value="' + esc(r.t) + '" maxlength="60" aria-label="Titel">' +
      '<div class="count"><b>' + res.rows.length + '</b><span>' + (res.all.length > res.rows.length ? 'von ' + res.all.length + ' Treffern im PDF' : res.all.length === 1 ? 'Treffer' : 'Treffer') + ' · Grundmenge ' + res.base + '</span></div>' +
      '<div class="step"><div class="eb">1 · Grundmenge</div><div class="chips">' + BASES.map(function (x) { return '<button class="chip' + (r.b === x[0] ? ' on' : '') + '" data-base="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<label class="sel"><span>Discover-Liste</span><select id="list"><option value="">wählen …</option>' + listOpt + '</select></label>' +
      (r.b === 'wl' ? '<label class="sel"><span>Kürzel</span><input id="wl" value="' + esc(watchlist().join(', ')) + '"></label>' : '') + '</div>' +
      '<div class="step"><div class="eb">2 · Bedingungen</div>' + r.f.map(function (c, i) {
        return '<div class="cond"><select data-cf="' + i + '">' + fieldOptions(c[0]) + '</select><select data-co="' + i + '"><option value="gte"' + (c[1] === 'gte' ? ' selected' : '') + '>ab</option><option value="lte"' + (c[1] === 'lte' ? ' selected' : '') + '>bis</option></select>' +
          '<input type="number" step="any" data-cv="' + i + '" value="' + esc(c[2]) + '"><em>' + unitHint(c[0]) + '</em><button data-cx="' + i + '" title="Entfernen">✕</button></div>';
      }).join('') + '<button class="add" id="addc">＋ Bedingung</button></div>' +
      '<div class="step"><div class="eb">3 · Kennzahlen im Report <i>' + r.c.length + ' von 6</i></div>' + GROUPS.map(function (g) {
        return '<div class="gl">' + g + '</div><div class="chips">' + Object.keys(F).filter(function (k) { return F[k].g === g; }).map(function (k) { var n = r.c.indexOf(k); return '<button class="chip sm' + (n >= 0 ? ' l' : '') + '" data-col="' + k + '">' + (n >= 0 ? '<b>' + (n + 1) + '</b>' : '') + esc(F[k].s || F[k].l) + '</button>'; }).join('') + '</div>';
      }).join('') + '</div>' +
      '<div class="step"><div class="eb">4 · Reihenfolge und Umfang</div><div class="cond"><select id="sortf">' + fieldOptions(r.s[0]) + '</select><select id="sortd"><option value="-1"' + (r.s[1] < 0 ? ' selected' : '') + '>höchste zuerst</option><option value="1"' + (r.s[1] > 0 ? ' selected' : '') + '>niedrigste zuerst</option></select></div>' +
      '<div class="chips">' + [10, 25, 50, 100].map(function (n) { return '<button class="chip' + (r.n === n ? ' on' : '') + '" data-n="' + n + '">Erste ' + n + '</button>'; }).join('') + '</div></div>' +
      '<div class="step"><div class="eb">5 · Seiten im PDF</div><div class="chips">' + BLOCKS.map(function (x) { return '<button class="chip sm' + (r.k.indexOf(x[0]) >= 0 ? ' on' : '') + '" data-blk="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="acts"><button class="btn" id="print2">PDF erstellen</button><button class="btn ol" id="save">Speichern</button><button class="btn ol" id="share">Link kopieren</button></div>' +
      '<p class="legal">Das Rezept dieses Reports hat ' + enc(r).length + ' Zeichen. Gespeichert wird nur das Rezept, nie die Trefferliste.</p>';
    var act = document.activeElement, keep = act && act.id === 'title' ? [act.selectionStart, act.selectionEnd] : null, keepCv = act && act.dataset && act.dataset.cv != null ? act.dataset.cv : null;
    $('#build').innerHTML = b;
    if (keep) { var t = $('#title'); t.focus(); t.setSelectionRange(keep[0], keep[1]); }
    if (keepCv != null) { var cv = $('[data-cv="' + keepCv + '"]'); if (cv) cv.focus(); }
    $('#hits').innerHTML = '<div class="eb">' + esc(ruleText(r)) + '</div>' + (res.rows.length ? res.rows.map(function (i, n) {
      return '<a class="row" href="' + APP + '/aktie/#/' + C.s[i] + '" target="_blank" rel="noopener"><span class="rk">' + (n + 1) + '</span><span class="av">' + esc(C.s[i].slice(0, 4)) + '</span><span class="f1"><b>' + esc(C.n[i]) + '</b><small>' + r.c.slice(1, 4).map(function (k) { return (F[k].s || F[k].l) + ' ' + fmt(k, C[k][i]); }).join(' · ') + '</small></span>' +
        '<span class="val' + (F[r.c[0]].tone ? (C[r.c[0]][i] < 0 ? ' dn' : ' up') : '') + '"><small>' + esc(F[r.c[0]].s || F[r.c[0]].l) + '</small>' + fmt(r.c[0], C[r.c[0]][i]) + '</span></a>';
    }).join('') : '<p class="empty">Keine Aktie erfüllt diese Bedingungen. Eine Bedingung lockern oder die Grundmenge wechseln.</p>');
    renderPdf();
  }

  /* ---------- PDF (A4 hoch, Heft-Design) ---------- */
  function pill(k, v) {
    if (v == null) return '<span class="na">–</span>';
    if (F[k].tone) return '<span class="pl ' + (v < 0 ? 'dn' : 'up') + '">' + (v < 0 ? '▼' : '▲') + ' ' + plain(k, Math.abs(v)) + '</span>';
    if (F[k].arrow) return '<span class="pl nt">' + (v < 0 ? '▼' : '▲') + ' ' + plain(k, Math.abs(v)) + '</span>';
    if (F[k].q) return '<span class="sc"><i style="width:' + Math.max(0, Math.min(100, v)) + '%"></i></span><b class="scn">' + fmt(k, v) + '</b>';
    return fmt(k, v);
  }
  var link = function (i, inner) { return '<a href="' + APP + '/aktie/#/' + C.s[i] + '">' + inner + '</a>'; };
  /* Logo und Kursform (ein Jahr, ohne Kursniveau) für das PDF */
  var A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  function plogo(i, cls) { return '<span class="plg ' + (cls || '') + '">' + (window.VUR_LOGO ? window.VUR_LOGO(C.s[i]) : '<img src="../../../discover/logos/files/' + encodeURIComponent(C.s[i]) + '.png" alt="" onerror="this.remove()">') + '</span>'; }
  function pspark(i, w, h) {
    var sp = D.spark && D.spark[i]; if (!sp) return '';
    var d = '', n = sp.length, x = 0, y = 0;
    for (var k = 0; k < n; k++) { x = k / (n - 1) * w; y = h - 3 - A62.indexOf(sp[k]) / 61 * (h - 6); d += (k ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1); }
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none"><path d="' + d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="#c8f531" opacity=".55"/><path d="' + d + '" fill="none" stroke="#000" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>';
  }
  function renderPdf() {
    var r = cur, rows = res.rows, pages = [], has = function (k) { return r.k.indexOf(k) >= 0; };
    var open = APP + '/reports/studio/#/r/' + enc(r), sf = r.s[0], today = new Date().toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' });
    var TOPN = 10;
    var run_ = '<div class="run"><span class="wm"><i class="dot"></i>Vision Universe · Report</span><span>' + esc(r.t) + '</span></div>';
    var foot = function () { return '<div class="foot"><span><b>Datenstand ' + dateDe(D.asOf) + '</b> · erstellt am ' + today + ' · Keine Anlageberatung, keine Empfehlung</span><span>Seite <b class="pn"></b></span></div>'; };
    var stats = r.c.filter(function (k) { return rows.some(function (i) { return C[k][i] != null; }); }).slice(0, 3).map(function (k) { return '<div class="stat"><div class="v">' + plain(k, median(rows.map(function (i) { return C[k][i]; }))) + '</div><div class="l">Median ' + esc(F[k].l) + '</div></div>'; }).join('');
    if (has('cover')) pages.push('<div class="page cover">' + run_ + '<div class="pad"><span class="kick l">Report auf Knopfdruck</span><div class="h1">' + esc(r.t) + '</div><p class="lead">' + esc(ruleText(r)) + '.</p>' +
      '<div class="stats"><div class="stat lime"><div class="v">' + rows.length + '</div><div class="l">Aktien im Report' + (res.all.length > rows.length ? ' (von ' + res.all.length + ' Treffern)' : '') + '</div></div>' + stats + '</div>' +
      '<div class="pod3">' + rows.slice(0, 3).map(function (i, n) { return '<div class="pc"><div class="pr"><span class="pn2">' + (n + 1) + '</span>' + plogo(i, 'b') + '</div>' + link(i, '<b>' + esc(C.n[i]) + '</b>') + '<span class="tk">' + C.s[i] + ' · ' + esc(D.sectors[C.sec[i]] || '') + '</span><div class="psp">' + pspark(i, 200, 46) + '</div><div class="pv"><span class="mu">' + esc(F[sf].l) + '</span>' + pill(sf, C[sf][i]) + '</div></div>'; }).join('') + '</div>' +
      (rows.length > 3 ? '<div class="h3">Plätze 4 bis ' + Math.min(TOPN, rows.length) + ' nach ' + esc(F[sf].l) + '</div><table class="t top8"><tbody>' + rows.slice(3, TOPN).map(function (i, n) { return '<tr><td class="rk">' + (n + 4) + '</td><td>' + link(i, plogo(i) + '<b>' + esc(C.n[i]) + '</b> <span class="tk">' + C.s[i] + '</span>') + '</td><td class="mu">' + esc(D.sectors[C.sec[i]] || '') + '</td><td class="r">' + pill(sf, C[sf][i]) + '</td></tr>'; }).join('') + '</tbody></table>' : '') +
      '<div class="open"><div><b>Dieser Report aktualisiert sich selbst.</b><br>Der Link öffnet dasselbe Rezept in der App mit dem Datenstand von heute. Jeder Aktienname im PDF führt zur Aktienseite.</div><a class="cta" href="' + open + '">In der App öffnen →</a></div></div>' + foot() + '</div>');
    if (has('chart') && rows.length > 1) {
      var top = rows.filter(function (i) { return C[sf][i] != null; }).slice(0, 12), mx = Math.max.apply(null, top.map(function (i) { return Math.abs(C[sf][i]); })) || 1;
      var bars = top.map(function (i) { var v = C[sf][i]; return '<div class="br"><span class="bn">' + link(i, esc(C.s[i])) + '</span><span class="bt"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + (Math.abs(v) / mx * 100).toFixed(1) + '%"></i></span><span class="bv">' + fmt(sf, v) + '</span></div>'; }).join('');
      var sec = {}; rows.forEach(function (i) { var s = D.sectors[C.sec[i]] || 'Sonstige'; sec[s] = (sec[s] || 0) + 1; });
      var sl = Object.keys(sec).sort(function (a, b) { return sec[b] - sec[a]; }).slice(0, 8), smx = sec[sl[0]];
      var secs = sl.map(function (s) { return '<div class="br"><span class="bn w">' + esc(s) + '</span><span class="bt"><i class="ink" style="width:' + (sec[s] / smx * 100).toFixed(1) + '%"></i></span><span class="bv">' + sec[s] + '</span></div>'; }).join('');
      var pair = r.c.indexOf('pe1y') >= 0 || r.c.indexOf('dpe') >= 0 ? ['pe', 'pe1y'] : r.c.indexOf('ps1y') >= 0 || r.c.indexOf('dps') >= 0 ? ['ps', 'ps1y'] : null, second;
      if (pair) {
        var dr = rows.filter(function (i) { return C[pair[0]][i] != null && C[pair[1]][i] != null; }).slice(0, 12), dv = dr.map(function (i) { return Math.max(C[pair[0]][i], C[pair[1]][i]); }).sort(function (x, y) { return y - x; }), dm = (dv.length > 2 && dv[0] > 2 * dv[1] ? dv[1] * 1.15 : dv[0]) || 1; /* ein Ausreißer staucht die Skala nicht */
        second = '<div class="h3">' + F[pair[0]].l + ': heute und vor einem Jahr</div><div class="lg"><span><i class="d now"></i>heute</span><span><i class="d old"></i>vor einem Jahr (eigene Rechnung)</span></div>' + dr.map(function (i) {
          var a = Math.min(100, C[pair[1]][i] / dm * 100), b2 = Math.min(100, C[pair[0]][i] / dm * 100);
          return '<div class="br"><span class="bn">' + link(i, esc(C.s[i])) + '</span><span class="bt db"><u style="left:' + Math.min(a, b2).toFixed(1) + '%;width:' + Math.abs(a - b2).toFixed(1) + '%"></u><i class="d old" style="left:' + a.toFixed(1) + '%"></i><i class="d now" style="left:' + b2.toFixed(1) + '%"></i></span><span class="bv">' + fmt(pair[0], C[pair[0]][i]) + '</span></div>';
        }).join('');
      } else {
        var qf = QF.map(function (k) { return [k, median(rows.map(function (i) { return C[k][i]; }))]; });
        second = '<div class="h3">Quant-Faktoren der Treffer (Median, 0 bis 100)</div>' + qf.map(function (x) { return '<div class="br"><span class="bn w">' + esc(F[x[0]].s) + '</span><span class="bt"><i style="width:' + (x[1] || 0) + '%"></i></span><span class="bv">' + (x[1] == null ? '–' : nf(x[1], 0)) + '</span></div>'; }).join('');
      }
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Grafiken</span><div class="h2">Das Bild hinter der Liste</div><div class="h3">' + esc(F[sf].l) + ': die ersten ' + top.length + '</div>' + bars +
        '<div class="two"><div>' + second + '</div><div><div class="h3">Verteilung nach Sektor</div>' + secs + '</div></div></div>' + foot() + '</div>');
    }
    if (has('table')) for (var p = 0; p < rows.length; p += PER) {
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Tabelle' + (rows.length > PER ? ' · ' + (p + 1) + ' bis ' + Math.min(p + PER, rows.length) : '') + '</span><div class="h2 s">' + esc(r.t) + '</div>' +
        '<table class="t main"><thead><tr><th>#</th><th>Aktie</th>' + r.c.map(function (k) { return '<th class="r' + (k === sf ? ' srt' : '') + '">' + esc(F[k].s || F[k].l) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        rows.slice(p, p + PER).map(function (i, n) { return '<tr><td class="rk">' + (p + n + 1) + '</td><td class="nm">' + link(i, plogo(i) + '<span><b>' + esc(C.n[i]) + '</b><span class="tk">' + C.s[i] + ' · ' + esc(D.sectors[C.sec[i]] || '') + '</span></span>') + '</td>' + r.c.map(function (k) { return '<td class="r">' + pill(k, C[k][i]) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table></div>' + foot() + '</div>');
    }
    if (has('cards') && rows.length) pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">Steckbriefe</span><div class="h2">Die ersten ' + Math.min(6, rows.length) + ' im Profil</div><div class="cards">' + rows.slice(0, 6).map(function (i, n) {
      return '<div class="card"><div class="ch"><span class="rk">' + (n + 1) + '</span>' + plogo(i, 'b') + '<div>' + link(i, '<b>' + esc(C.n[i]) + '</b>') + '<span class="tk">' + C.s[i] + ' · ' + esc(D.sectors[C.sec[i]] || '') + ' · ' + fmt('mcap', C.mcap[i]) + '</span></div></div>' + (C.was[i] ? '<p class="was">' + esc(C.was[i]) + '</p>' : '') +
        '<div class="kv">' + r.c.slice(0, 6).map(function (k) { return '<div><span>' + esc(F[k].s || F[k].l) + '</span><b>' + fmt(k, C[k][i]) + '</b></div>'; }).join('') + '</div>' +
        '<div class="qf">' + QF.map(function (k) { var v = C[k][i]; return '<div><span>' + F[k].s + '</span><span class="sc"><i style="width:' + (v || 0) + '%"></i></span><b>' + (v == null ? '–' : nf(v, 0)) + '</b></div>'; }).join('') + '</div></div>';
    }).join('') + '</div></div>' + foot() + '</div>');
    if (has('method')) {
      var defs = r.c.concat(r.f.map(function (c) { return c[0]; }), [sf]).filter(function (k, i, a) { return F[k] && a.indexOf(k) === i; });
      var l = r.b.indexOf('list:') === 0 ? LISTS[r.b.slice(5)] : null;
      pages.push('<div class="page">' + run_ + '<div class="pad"><span class="kick">So ist dieser Report entstanden</span><div class="h2">Regeln, Definitionen, Hinweise</div>' +
        '<div class="card lime"><div class="h3">Die Regel in einem Satz</div><p class="sm">' + esc(ruleText(r)) + '. Im Report stehen die ersten ' + rows.length + ' von ' + res.all.length + ' Treffern.</p>' + (l && l.rule ? '<p class="sm"><b>Regel der Discover-Liste:</b> ' + esc(l.rule) + '</p>' : '') + '</div>' +
        '<div class="h3">Kennzahlen in diesem Report</div><table class="t defs"><tbody>' + defs.map(function (k) { return '<tr><td><b>' + esc(F[k].l) + '</b>' + (F[k].calc ? ' <span class="tag">eigene Rechnung</span>' : '') + '</td><td>' + esc(F[k].d) + '</td></tr>'; }).join('') + '</tbody></table>' +
        '<div class="h3">Daten</div><p class="sm">Kurse: Tagesschluss vom ' + dateDe(D.asOf) + '. Geschäftszahlen: Unternehmensberichte (SEC), Stand ' + dateDe(D.fundamentalsAsOf) + '. Sektor nach SIC-Code. Ein Strich bedeutet: Für diese Kennzahl liegt kein belastbarer Wert vor; es wird nichts geschätzt.</p>' +
        '<div class="h3">Hinweise</div><p class="sm">Dieser Report ist eine Trefferliste nach den oben genannten, von der Nutzerin oder dem Nutzer eingestellten Regeln. Er beschreibt Kennzahlen und Kursverhalten zum Datenstand. Er ist keine Anlageberatung, keine Empfehlung und enthält kein Kursziel. Quant-Faktoren sind relative Kennzahlen innerhalb des Universums und keine Wahrscheinlichkeiten. Wertentwicklungen der Vergangenheit sagen nichts über die Zukunft.</p>' +
        '<div class="open"><div><b>Rezept dieses Reports</b><br><span class="mono">' + esc(enc(r)) + '</span></div><a class="cta" href="' + open + '">Neu berechnen →</a></div></div>' + foot() + '</div>');
    }
    $('#pdf').innerHTML = '<div class="sheets">' + pages.join('') + '</div>';
    [].forEach.call(document.querySelectorAll('#pdf .pn'), function (e, i, a) { e.textContent = (i + 1) + ' / ' + a.length; });
    fit();
  }
  /* Verkleinern per transform, nicht per zoom: iOS-Safari skaliert mit zoom Schrift und Maße verschieden */
  function fit() {
    var s = $('#pdf .sheets'), box = $('#pdf'); if (!s) return;
    var cs = getComputedStyle(box), w = box.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight);
    s.style.transform = ''; s.style.margin = '';
    var k = Math.min(1, w / s.offsetWidth); if (k >= 1) return;
    s.style.transformOrigin = '0 0'; s.style.transform = 'scale(' + k + ')';
    s.style.margin = '0 ' + (-(s.offsetWidth * (1 - k))) + 'px ' + (-(s.offsetHeight * (1 - k))) + 'px 0';
  }
  window.addEventListener('resize', fit);
  window.addEventListener('beforeprint', function () { var s = $('#pdf .sheets'); if (s) { s.style.transform = ''; s.style.margin = ''; } });
  window.addEventListener('afterprint', fit);

  if (EMBED) {
    window.VUR = { F: F, C: C, D: D, run: run, enc: enc, dec: dec, fmt: fmt, nf: nf, ruleText: ruleText, baseLabel: baseLabel, dateDe: dateDe, watchlist: watchlist, store: store,
      pdf: function (r) { cur = r; res = run(r); renderPdf(); return res; } };
    return;
  }
  /* ---------- Bedienung ---------- */
  function toast(t) { var e = $('#toast'); e.textContent = t; e.className = 'on'; setTimeout(function () { e.className = ''; }, 1800); }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-p]'); if (!t) return; var d = t.dataset;
    if (d.del != null) { e.preventDefault(); var m = store.get('vu-rs-saved', []); m.splice(+d.del, 1); store.set('vu-rs-saved', m); renderLib(); return; }
    if (!cur) return;
    if (d.p) { pane = d.p; paint(); window.scrollTo(0, 0); return; }
    if (t.id === 'print' || t.id === 'print2') { document.title = cur.t + ' · Vision Universe Report'; window.print(); return; }
    if (t.id === 'save') { var s = store.get('vu-rs-saved', []); s.unshift(JSON.parse(JSON.stringify(cur))); store.set('vu-rs-saved', s.slice(0, 20)); toast('Gespeichert unter „Meine Reports“'); return; }
    if (t.id === 'share') { (navigator.clipboard ? navigator.clipboard.writeText(location.href) : Promise.reject()).then(function () { toast('Link kopiert'); }, function () { toast('Link steht in der Adresszeile'); }); return; }
    if (d.base) cur.b = d.base;
    else if (d.col) { var i = cur.c.indexOf(d.col); if (i >= 0) { if (cur.c.length > 1) cur.c.splice(i, 1); } else if (cur.c.length < 6) cur.c.push(d.col); else return toast('Höchstens sechs Kennzahlen je Report'); }
    else if (d.n) cur.n = +d.n;
    else if (d.blk) { var j = cur.k.indexOf(d.blk); if (j >= 0) cur.k.splice(j, 1); else cur.k.push(d.blk); cur.k = ALLK.filter(function (k) { return cur.k.indexOf(k) >= 0; }); }
    else if (d.cx != null) cur.f.splice(+d.cx, 1);
    else if (t.id === 'addc') cur.f.push(['pe', 'lte', 25]);
    else return;
    commit();
  });
  document.addEventListener('input', function (e) {
    var t = e.target, d = t.dataset; if (!cur) return;
    if (t.id === 'title') { cur.t = t.value; history.replaceState(null, '', '#/r/' + enc(cur)); renderPdf(); return; }
    if (d.cv != null) { cur.f[+d.cv][2] = t.value === '' ? '' : +t.value; res = run(cur); history.replaceState(null, '', '#/r/' + enc(cur)); var c = $('.count'); if (c) c.firstChild.textContent = res.rows.length; clearTimeout(paint.t); paint.t = setTimeout(paint, 500); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target, d = t.dataset; if (!cur) return;
    if (t.id === 'list' && t.value) cur.b = t.value;
    else if (t.id === 'wl') store.set('vu-rs-wl', t.value.toUpperCase().split(/[\s,;]+/).filter(Boolean));
    else if (d.cf != null) cur.f[+d.cf][0] = t.value;
    else if (d.co != null) cur.f[+d.co][1] = t.value;
    else if (t.id === 'sortf') cur.s[0] = t.value;
    else if (t.id === 'sortd') cur.s[1] = +t.value;
    else return;
    commit();
  });
  window.addEventListener('hashchange', function () { var h = location.hash; if (cur && h === '#/r/' + enc(cur)) return; route(); });
  route();
})();
