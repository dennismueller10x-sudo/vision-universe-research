/* Reports (/reports/) – Oberfläche: Start, Bauen in einem Satz, Report, PDF. Rechenkern und PDF-Seiten: core.js.
   Formensprache nach App-Konzept 2; Kopf, Menü und Dock stellt der Seitenrahmen. Konzept und Entscheidungen: docs/design/report-studio-2026-12. */
(function () {
  'use strict';
  var V = window.VUR;
  if (!V) { var miss = document.getElementById('screen'); if (miss) miss.innerHTML = '<div class="rmiss"><b>Reports sind gerade nicht erreichbar.</b>Der Datenstand des Abends fehlt. Bitte später noch einmal öffnen.</div>'; return; }
  var D = V.D, C = V.C, F = V.F, nf = V.nf, store = V.store;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); };
  var AKTIE = '/aktie/#/';
  /* Ziel einer Zeile: US-Aktienseite oder Discover Europa (securityId) */
  var href = function (i) { return V.isEU && V.isEU(i) ? '/discover/#/s/EUROPE/' + encodeURIComponent(C.eu[i]) : AKTIE + C.s[i]; };
  var A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';

  /* ---------- Symbole ---------- */
  var sv = function (p, s, w) { return '<svg width="' + (s || 18) + '" height="' + (s || 18) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' + (w || 2.3) + '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + p + '</svg>'; };
  var I = {
    rep: '<path d="M6 3h9l4 4v14H6z"/><path d="M9 17v-3M12 17v-6M15 17v-4"/>', search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-5 15-5 16 0"/>', back: '<path d="M15 5l-7 7 7 7"/>', chev: '<path d="M9 5l7 7-7 7"/>', down: '<path d="M6 9l6 6 6-6"/>',
    heart: '<path d="M12 21s-7.5-4.600-9.300-9.400C1.400 8 3.600 4.500 7 4.500c2 0 3.700 1.100 5 3 1.300-1.900 3-3 5-3 3.400 0 5.600 3.500 4.300 7.100C19.500 16.400 12 21 12 21z"/>',
    share: '<path d="M12 15V3M7 8l5-5 5 5M5 13v7h14v-7"/>', pdf: '<path d="M3 5.5C5.5 4 8.5 4 12 6c3.5-2 6.5-2 9-.5V19c-2.5-1.5-5.5-1.5-9 .5-3.5-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>', full: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>', prev: '<path d="M15 5l-7 7 7 7"/>', dice: '<rect x="4" y="4" width="16" height="16" rx="4"/><circle cx="9" cy="9" r=".8" fill="currentColor"/><circle cx="15" cy="15" r=".8" fill="currentColor"/><circle cx="15" cy="9" r=".8" fill="currentColor"/><circle cx="9" cy="15" r=".8" fill="currentColor"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>', home: '<path d="M3 11l9-8 9 8v9a1 1 0 01-1 1h-5v-6h-6v6H4a1 1 0 01-1-1z"/>', disc: '<circle cx="12" cy="12" r="9"/><path d="M15.500 8.500l-2 5-5 2 2-5z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.500l9 5 9-5M3 17l9 5 9-5"/>', news: '<rect x="4" y="4" width="14" height="16" rx="2"/><path d="M8 9h6M8 13h6M8 17h3M18 8h2v10a2 2 0 01-2 2"/>',
    ki: '<path d="M12 2l2.200 7.800L22 12l-7.800 2.200L12 22l-2.200-7.800L2 12l7.800-2.200z" fill="currentColor"/>', grid: '<rect x="4" y="4" width="6.500" height="6.500" rx="2"/><rect x="13.500" y="4" width="6.500" height="6.500" rx="2"/><rect x="4" y="13.500" width="6.500" height="6.500" rx="2"/><rect x="13.500" y="13.500" width="6.500" height="6.500" rx="2"/>',
    shelf: '<path d="M5 3h14v18l-7-4.500L5 21z"/><path d="M9 8h6"/>', tune: '<path d="M4 7h10M18 7h2M4 17h2M10 17h10"/><circle cx="16" cy="7" r="2"/><circle cx="8" cy="17" r="2"/>', q: '<path d="M4 20V11M9.300 20V5M14.700 20v-7M20 20V8"/>'
  };

  /* ---------- Logo und Kurslinie (echte Verläufe aus data.js, ohne Kursniveau) ---------- */
  function logo(i, cls) { var t = C.s[i]; return '<span class="lo ' + (cls || '') + '">' + esc(t.slice(0, 4)) + (C.lg && C.lg[i] === 0 ? '' : '<img src="/discover/logos/files/' + encodeURIComponent(t) + '.png" alt="" loading="lazy" onerror="this.remove()">') + '</span>'; }
  function stack(ids, cls, n) { return '<span class="stack ' + (cls || '') + '">' + ids.slice(0, n || 5).map(function (i) { return logo(i, 's'); }).join('') + '</span>'; }
  var gid = 0;
  function spark(i, w, h, o) {
    o = o || {}; var s = D.spark[i]; if (!s) return '<svg width="' + w + '" height="' + h + '"></svg>';
    var n = s.length, pad = o.pad == null ? 4 : o.pad, d = '', lx = 0, ly = 0;
    for (var k = 0; k < n; k++) { lx = k / (n - 1) * w; ly = h - pad - A62.indexOf(s[k]) / 61 * (h - 2 * pad); d += (k ? 'L' : 'M') + lx.toFixed(1) + ' ' + ly.toFixed(1); }
    var id = 'g' + (++gid), c = o.color || 'var(--rp-spark,#c8f531)';
    return '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" style="display:block">' +
      (o.fill ? '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" style="stop-color:var(--rp-spark,#c8f531)" stop-opacity="' + o.fill + '"/><stop offset="1" style="stop-color:var(--rp-spark,#c8f531)" stop-opacity="0"/></linearGradient></defs><path d="' + d + 'L' + w + ' ' + h + 'L0 ' + h + 'Z" fill="url(#' + id + ')"/>' : '') +
      '<path d="' + d + '" fill="none" style="stroke:' + c + '" stroke-width="' + (o.sw || 2) + '" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' +
      (o.dot ? '<circle cx="' + (lx - 3) + '" cy="' + ly.toFixed(1) + '" r="4" style="fill:var(--rp-spark,#c8f531);stroke:var(--rp-bg,#000)" stroke-width="1.5"/>' : '') + '</svg>';
  }
  function val(k, v, i) {
    var t = V.fmt(k, v, i); if (v == null) return '<span class="pill dk">–</span>';
    if (F[k].tone) return '<span class="pill ' + (v < 0 ? 'wh' : '') + '">' + (v < 0 ? '▼' : '▲') + ' ' + t.replace(/^[+−]/, '') + '</span>';
    return '<span class="pill dk">' + t + '</span>';
  }

  /* ---------- Orte, Bedingungen (mit drei Stärken), Blickwinkel ---------- */
  /* Orte: Märkte, Sektoren, alle Discover-Reihen, alle Themen (Reihenfolge wie in Discover, data.js#themes) */
  var LISTN = {
    'fallen-angels': ['Fallen Angels', 'kurs'], 'new-52-week-highs': ['Neue Jahreshochs', 'kurs'], 'comeback': ['Comeback?', 'kurs'], 'qualitaet-zum-preis': ['Qualität zum Preis', 'bewertung'],
    'cashflow-maschinen': ['Cashflow-Maschinen', 'cashflow'], 'gewinne-beschleunigen': ['Gewinne beschleunigen', 'wachstum', ['niGrowthTtm', -1]], 'ueberraschungen': ['Überraschungen', 'kurs'],
    'starke-bilanz-wachstum': ['Starke Bilanz und Wachstum', 'wachstum'], 'langfristige-compounder': ['Langfristige Compounder', 'qualitaet'], 'margen-werden-staerker': ['Margen werden stärker', 'qualitaet', ['opMargin', -1]],
    'fundamentale-turnarounds': ['Fundamentale Turnarounds', 'wachstum', ['niGrowthTtm', -1]], 'market-leaders': ['Die stärksten Aktien', 'kurs'], 'sector-leaders': ['Branchenführer', 'kurs'], 'momentum-leaders': ['Seit Monaten im Aufwind', 'kurs', ['perf6m', -1]],
    'breakout-watch': ['Gerade in Bewegung', 'woche'], 'trend-quality': ['Stabile Aufwärtstrends', 'kurs'], 'bekannte-namen': ['Bekannte Namen in Bewegung', 'woche'], 'im-blick': ['Heute im Blick', 'woche'],
    'relative-strength': ['Dem Markt voraus', 'kurs'], 'profitables-wachstum': ['Profitables Wachstum', 'wachstum'], 'qualitaet-wachstum': ['Qualität und Wachstum', 'wachstum'], 'umsatz-waechst-stark': ['Umsatz wächst stark', 'wachstum'],
    'sp500-staerkste': ['Stärkste im S&P 500', 'kurs'], 'ndx-staerkste': ['Stärkste im Nasdaq-100', 'kurs'], 'djia-staerkste': ['Stärkste im Dow Jones', 'kurs']
  };
  var DLIST = {}; D.lists.forEach(function (l) { DLIST[l.id] = l; });
  var LIDS = Object.keys(LISTN).filter(function (id) { return DLIST[id]; });
  var SECS = Object.keys(D.sectors).filter(function (k) { return k !== 'other'; });
  var WO = [['all', 'Alle Aktien', 'dem ganzen Markt'], ['us', 'Alle US-Aktien', 'dem US-Markt'], ['SP500', 'S&P 500', 'dem S&P 500'], ['NDX', 'Nasdaq-100', 'dem Nasdaq-100'], ['DJIA', 'Dow Jones', 'dem Dow Jones'], ['wl', 'Meine Watchlist', 'meiner Watchlist']];
  var WO_M = WO.length;
  SECS.forEach(function (k) { WO.push(['sec:' + k, D.sectors[k], 'dem Sektor ' + D.sectors[k]]); });
  var WO_S = WO.length;
  LIDS.forEach(function (id) { WO.push(['list:' + id, LISTN[id][0]]); });
  var WO_L = WO.length;
  /* Startseite: zwölf Themen mit kurzem Namen; alle Themen aus data.js#themes */
  var FEAT = [['ki', 'KI', 'kuenstliche-intelligenz'], ['halbleiter-chips', 'Halbleiter', 'halbleiter-chips'], ['rechenzentren-cloud', 'Rechenzentren', 'rechenzentren-cloud'], ['cybersecurity', 'Cybersecurity', 'cybersecurity'],
    ['raumfahrt', 'Raumfahrt', 'raumfahrt'], ['kernenergie-uran', 'Kernenergie', 'kernenergie-uran'], ['humanoide-robotik', 'Humanoide Robotik', 'humanoide-robotik'], ['defense-aerospace', 'Verteidigung', 'defense-aerospace'],
    ['quantencomputing', 'Quantencomputing', 'quantencomputing'], ['biotechnologie', 'Biotechnologie', 'biotechnologie'], ['erneuerbare-energien', 'Erneuerbare Energien', 'erneuerbare-energien'], ['banken-fintech', 'Banken & Fintech', 'banken-fintech']];
  var ticon = function (id) { var x = (D.themeIcons || {})[id]; return x ? '<svg width="30" height="30" viewBox="' + x[0] + '" aria-hidden="true">' + x[1] + '</svg>' : ''; };
  var THEMES = (D.themes || []).map(function (t) { return [t[0].slice(6), t[1], t[2]]; }).filter(function (t) { return DLIST['thema-' + t[0]]; });
  THEMES.forEach(function (t) { WO.push(['list:thema-' + t[0], t[1], 'dem Thema „' + t[1] + '“']); });
  /* Europa (20.12.2026): Region, europäische Indizes und Börsenländer als eigene Gruppe „Europa“ */
  var WO_T = WO.length, EU_IX = ['DAX', 'MDAX', 'SDAX', 'TecDAX', 'EURO STOXX 50', 'CAC 40', 'FTSE 100', 'SMI', 'AEX', 'IBEX 35', 'FTSEMIB', 'ATX'];
  if (D.europe) {
    WO.push(['eu', 'Alle Europa-Aktien', 'ganz Europa']);
    EU_IX.filter(function (x) { return V.euIndexes.indexOf(x) >= 0; }).forEach(function (x) { WO.push([x, x, x === 'DAX' || x === 'MDAX' || x === 'SDAX' || x === 'TecDAX' || x === 'SMI' || x === 'ATX' || x === 'AEX' ? 'dem ' + x : 'den Werten im ' + x]); });
    Object.keys(V.countries).sort(function (a, b) { return a === 'DE' ? -1 : b === 'DE' ? 1 : V.countries[a] < V.countries[b] ? -1 : 1; }).forEach(function (c) { WO.push(['land:' + c, V.countries[c], 'dem Börsenland ' + V.countries[c]]); });
  }
  WO.forEach(function (w) { if (w[0].indexOf('list:') === 0) V.names[w[0]] = w[1]; });
  var woOf = function (w) { return WO.filter(function (x) { return x[0] === w; })[0] || [w, V.baseLabel(w)]; };
  var woLabel = function (w) { return woOf(w)[1]; };
  var woPhrase = function (w) { var x = woOf(w); return x[2] || 'der Liste „' + x[1] + '“'; };
  var GROUPS = [
    { q: 'Wächst es?', bw: 'wachstum', items: [['rev', 'Umsatz wächst', 'revGrowth', 'gte', [10, 20, 40], 'der Umsatz wächst'], ['ni', 'Gewinn wächst', 'niGrowthTtm', 'gte', [10, 25, 50], 'der Gewinn wächst'], ['qg', 'Quant: Wachstum hoch', 'fGrowth', 'gte', [60, 70, 80], 'der Quant-Faktor Wachstum hoch ist']] },
    { q: 'Verdient es Geld?', bw: 'qualitaet', items: [['mar', 'Hohe Marge', 'netMargin', 'gte', [10, 15, 25], 'die Marge hoch ist'], ['roic', 'Hohe Kapitalrendite', 'roic', 'gte', [10, 20, 30], 'die Kapitalrendite hoch ist'], ['debt', 'Wenig Schulden', 'debtToEquity', 'lte', [1, 0.5, 0.2], 'die Schulden niedrig sind'], ['qq', 'Quant: Qualität hoch', 'fQuality', 'gte', [60, 70, 80], 'der Quant-Faktor Qualität hoch ist'], ['qp', 'Quant: Profitabilität hoch', 'fProfitability', 'gte', [60, 75, 90], 'der Quant-Faktor Profitabilität hoch ist']] },
    { q: 'Was kostet es?', bw: 'bewertung', items: [['pe', 'Niedriges KGV', 'pe', 'lte', [25, 18, 12], 'das KGV niedrig ist'], ['ps', 'Niedriges KUV', 'ps', 'lte', [5, 3, 1.5], 'das KUV niedrig ist'], ['dpe', 'KGV gesunken', 'dpe', 'lte', [-10, -25, -40], 'das KGV gesunken ist', 'zeit'], ['dps', 'KUV gesunken', 'dps', 'lte', [-10, -25, -40], 'das KUV gesunken ist', 'zeit'], ['fcf', 'Hohe FCF-Rendite', 'fcfYield', 'gte', [3, 5, 8], 'die FCF-Rendite hoch ist']] },
    { q: 'Wie läuft der Kurs?', bw: 'kurs', items: [['up', 'Im Aufwind', 'perf6m', 'gte', [10, 25, 50], 'der Kurs im Aufwind ist'], ['hi', 'Nahe am Hoch', 'dist52wH', 'gte', [-10, -5, -2], 'der Kurs nahe am Hoch steht'], ['lo', 'Weit unter dem Hoch', 'dist52wH', 'lte', [-20, -35, -50], 'der Kurs weit unter dem Hoch steht'], ['rs', 'Stärker als der Markt', 'rsPct', 'gte', [70, 80, 90], 'der Kurs stärker läuft als der Markt'], ['dn', 'Ein Jahr im Minus', 'perf1y', 'lte', [0, -20, -40], 'der Kurs seit einem Jahr im Minus ist']] },
    { q: 'Wie groß?', bw: 'ueberblick', items: [['big', 'Groß', 'mcap', 'gte', [10, 50, 200], 'das Unternehmen groß ist'], ['small', 'Klein', 'mcap', 'lte', [10, 5, 2], 'das Unternehmen klein ist']] },
    { q: 'Schüttet es aus?', bw: 'dividende', items: [['dy', 'Dividendenrendite', 'divYield', 'gte', [2, 3, 5], 'die Dividendenrendite hoch ist'], ['ds', 'Dividende steigt seit Jahren', 'divYrs', 'gte', [5, 10, 15], 'die Dividende seit Jahren steigt'], ['dg', 'Dividende wächst', 'divGr', 'gte', [5, 10, 20], 'die Dividende wächst']] },
    { q: 'Zuletzt gemeldet?', bw: 'gemeldet', items: [['just', 'Gerade Zahlen gemeldet', 'repAgo', 'lte', [30, 14, 7], 'gerade Zahlen gemeldet wurden', 'gemeldet']] },
    { q: 'Mehr Kennzahlen', bw: 'quant', items: [['qv', 'Quant: Bewertung hoch', 'fValue', 'gte', [60, 70, 80], 'der Quant-Faktor Bewertung hoch ist'], ['qm', 'Quant: Momentum hoch', 'fMomentum', 'gte', [60, 70, 80], 'der Quant-Faktor Momentum hoch ist'], ['qr', 'Ruhiger Kurs', 'fRisk', 'gte', [60, 70, 80], 'der Kurs ruhig läuft'],
      ['wk', 'Starke Woche', 'perf1w', 'gte', [3, 5, 10], 'die Woche stark war', 'woche'], ['rsl', 'RSI niedrig', 'rsi14', 'lte', [40, 35, 30], 'der RSI niedrig ist', 'kurs'], ['rsh', 'RSI hoch', 'rsi14', 'gte', [60, 65, 70], 'der RSI hoch ist', 'kurs'],
      ['pb', 'Niedriges KBV', 'pb', 'lte', [3, 2, 1], 'das KBV niedrig ist', 'bewertung'], ['ev', 'Niedriges EV/EBITDA', 'evEbitda', 'lte', [15, 10, 7], 'das EV/EBITDA niedrig ist', 'bewertung'], ['fcm', 'Hohe FCF-Marge', 'fcfMargin', 'gte', [10, 15, 25], 'die FCF-Marge hoch ist', 'cashflow']] }
  ];
  var LENS = {}; GROUPS.forEach(function (gr) { gr.items.forEach(function (x) { LENS[x[0]] = { id: x[0], l: x[1], f: x[2], op: x[3], v: x[4], p: x[5], bw: x[6] || gr.bw }; }); });
  var BW = {
    ueberblick: ['Überblick', ['mcap', 'perf1y', 'pe', 'revGrowth', 'netMargin', 'fQuality'], ['mcap', -1]],
    bewertung: ['Bewertung', ['pe', 'ps', 'pb', 'evEbitda', 'fcfYield', 'mcap'], ['pe', 1]],
    zeit: ['Jahresvergleich', ['pe', 'pe1y', 'dpe', 'ps', 'ps1y', 'dps'], ['dpe', 1]],
    wachstum: ['Wachstum', ['revGrowth', 'niGrowthTtm', 'fGrowth', 'grossMargin', 'netMargin', 'mcap'], ['revGrowth', -1]],
    qualitaet: ['Qualität', ['fQuality', 'fProfitability', 'roic', 'netMargin', 'debtToEquity', 'mcap'], ['fQuality', -1]],
    kurs: ['Kurs', ['perf1y', 'perf6m', 'perf1m', 'dist52wH', 'rsPct', 'mcap'], ['perf1y', -1]],
    quant: ['Quant-Faktoren', ['fQuality', 'fGrowth', 'fProfitability', 'fValue', 'fMomentum', 'fRisk'], ['fQuality', -1]],
    woche: ['Woche', ['perf1w', 'perf1m', 'perfYtd', 'dist52wH', 'rsPct', 'mcap'], ['perf1w', -1]],
    cashflow: ['Cashflow', ['fcfYield', 'fcfMargin', 'netMargin', 'roic', 'debtToEquity', 'pe'], ['fcfYield', -1]],
    dividende: ['Dividende', ['divYield', 'divGr', 'divYrs', 'payout', 'fcfYield', 'mcap'], ['divYield', -1]],
    gemeldet: ['Gemeldet', ['repAgo', 'revGrowth', 'niGrowthTtm', 'netMargin', 'perf1w', 'mcap'], ['repAgo', 1]]
  };
  var STR = ['locker', 'mittel', 'streng'];
  function thr(x, lv) { var v = x.v[lv], u = F[x.f].u; return (x.op === 'gte' ? 'ab ' : 'bis ') + V.limit(x.f, v); }

  /* ---------- Zustand ---------- */
  var S = null, view = '', R = null, last = 0;
  var fresh = function (wo) { return { wo: wo || 'all', L: {}, bw: null, n: 25, t: '' }; };
  var clone = function (s) { return JSON.parse(JSON.stringify(s)); };
  var lensIds = function (s) { return Object.keys(s.L).filter(function (k) { return LENS[k]; }); };
  function bwOf(s) { if (s.bw && BW[s.bw]) return s.bw; var ids = lensIds(s); if (ids.some(function (k) { return LENS[k].bw === 'zeit'; })) return 'zeit'; return ids.length ? LENS[ids[ids.length - 1]].bw : s.wo.indexOf('list:') === 0 ? (LISTN[s.wo.slice(5)] || [0, 'kurs'])[1] : 'ueberblick'; }
  function autoTitle(s) { var l = lensIds(s).slice(0, 2).map(function (k) { return LENS[k].l; }); return l.length ? woLabel(s.wo) + ': ' + l.join(', ') : woLabel(s.wo); }
  function recipe(s) {
    var b = BW[bwOf(s)];
    var lsort = !s.bw && !s.s && s.wo.indexOf('list:') === 0 && !lensIds(s).length && LISTN[s.wo.slice(5)] && LISTN[s.wo.slice(5)][2];
    return { t: s.t || autoTitle(s), sub: '', b: s.wo, f: (s.x || []).concat(lensIds(s).map(function (k) { var x = LENS[k]; return [x.f, x.op, x.v[s.L[k]]]; })),
      c: (s.c || b[1]).slice(), s: (s.s || lsort || b[2]).slice(), n: s.n || 25, k: ['cover', 'notes', 'chart', 'table', 'cards', 'profile', 'method'] };
  }
  var runS = function (s) { return V.run(recipe(s)); };
  var count = function (s) { return runS(s).all.length; };
  var link = function (v, s) { return '#/' + v + '/' + V.enc(s); };
  /* Nur nach einer Geste: sonst meldet der Browser einen blockierten Aufruf in der Konsole (z. B. beim Seitenaufbau). */
  function buzz(ms) { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(ms); } catch (e) { } }
  function toast(t) { var e = $('#toast'); e.textContent = t; e.className = 'on'; clearTimeout(toast.t); toast.t = setTimeout(function () { e.className = ''; }, 2200); }
  function median(a) { a = a.filter(function (x) { return x != null; }).sort(function (x, y) { return x - y; }); if (!a.length) return null; var m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; }

  /* ---------- Fertige Reports ---------- */
  /* o: feste Spalten (c), Sortierung (s) und feste Bedingungen (x, Rohwerte wie im Bauen) eines fertigen Reports */
  function mk(t, wo, L, bw, n, o) { var r = { wo: wo, L: L, bw: bw, n: n || 25, t: t }; if (o) { if (o.c) r.c = o.c; if (o.s) r.s = o.s; if (o.x) r.x = o.x; } return r; }
  var lst = function (id, n) { var x = LISTN[id]; return mk(x[0], 'list:' + id, {}, x[1], n || 30, x[2] ? { s: x[2] } : null); };
  var KURS = ['perf1m', 'perf1w', 'perfYtd', 'perf1y', 'dist52wH', 'mcap'];
  var DAILY = [
    ['Nasdaq-100', 'KGV deutlich gesunken', 'Welche Nasdaq-100-Aktien haben heute ein deutlich niedrigeres KGV als vor einem Jahr?', mk('Nasdaq-100: KGV deutlich gesunken', 'NDX', { dpe: 2 }, 'zeit')],
    ['Alle Aktien', 'Wachstum mit Marge', 'Wer wächst zweistellig und verdient dabei richtig Geld?', mk('Wachstum mit Marge', 'all', { rev: 1, mar: 2, big: 0 }, 'wachstum')],
    ['Alle Aktien', 'Große Namen unter dem Hoch', 'Welche großen Unternehmen stehen weit unter ihrem Hoch?', mk('Große Namen unter dem Hoch', 'all', { big: 1, lo: 1 }, 'kurs')],
    ['S&P 500', 'Qualität, niedriges KGV', 'Welche S&P-500-Aktien haben hohe Qualität und ein niedriges KGV?', mk('S&P 500: Qualität, niedriges KGV', 'SP500', { qq: 0, pe: 1 }, 'qualitaet')]
  ];
  var POP = [lst('fallen-angels'), lst('new-52-week-highs'), mk('Profitables Wachstum', 'all', { rev: 1, mar: 1, big: 0 }, 'wachstum', 50),
    mk('Nasdaq-100: KGV gesunken', 'NDX', { dpe: 1 }, 'zeit', 50), mk('Große Namen unter dem Hoch', 'all', { big: 1, lo: 1 }, 'kurs'), mk('Meine Watchlist', 'wl', {}, 'kurs')];
  var QUANT = [mk('Qualität hoch', 'all', { qq: 2 }, 'quant', 50), mk('Wachstum hoch', 'all', { qg: 2 }, 'quant', 50), mk('Profitabilität hoch', 'all', { qp: 2 }, 'quant', 50), mk('Stark in drei Faktoren', 'all', { qq: 1, qg: 1, qp: 0 }, 'quant', 50),
    mk('Bewertung hoch', 'all', { qv: 2 }, 'quant', 50, { s: ['fValue', -1] }), mk('Momentum hoch', 'all', { qm: 2 }, 'quant', 50, { s: ['fMomentum', -1] }), mk('Ruhiger Kurs', 'all', { qr: 2, big: 0 }, 'quant', 50, { s: ['fRisk', -1] })];
  /* Diese Woche: Stand heute, ohne Blick in die Zukunft (Owner 14.12.2026: keine Termine) */
  var WEEK = [mk('Gerade Zahlen gemeldet', 'all', {}, 'gemeldet', 50, { x: [['repAgo', 'lte', 7]] }), mk('Meine Watchlist: die Woche', 'wl', {}, 'woche', 50),
    mk('Die Woche: Stärkste im S&P 500', 'SP500', {}, 'woche', 25), mk('Starke Woche, große Werte', 'all', { big: 1, wk: 1 }, 'woche', 30)];
  /* Rückblick: Woche, Monat und laufendes Jahr, stärkste und schwächste */
  var BACK = [mk('Die Woche: Stärkste im S&P 500', 'SP500', {}, 'woche', 25), mk('Die Woche: Schwächste im S&P 500', 'SP500', {}, 'woche', 25, { s: ['perf1w', 1] }),
    mk('Der Monat: Stärkste im S&P 500', 'SP500', {}, 'kurs', 25, { c: KURS, s: ['perf1m', -1] }), mk('Der Monat: Schwächste im S&P 500', 'SP500', {}, 'kurs', 25, { c: KURS, s: ['perf1m', 1] }),
    mk('Der Monat: Stärkste im Nasdaq-100', 'NDX', {}, 'kurs', 25, { c: KURS, s: ['perf1m', -1] }), mk('Der Monat: Schwächste im Nasdaq-100', 'NDX', {}, 'kurs', 25, { c: KURS, s: ['perf1m', 1] }),
    mk('Seit Jahresbeginn: Stärkste im S&P 500', 'SP500', {}, 'kurs', 25, { c: KURS, s: ['perfYtd', -1] }), mk('Seit Jahresbeginn: Schwächste im S&P 500', 'SP500', {}, 'kurs', 25, { c: KURS, s: ['perfYtd', 1] })];
  var DIV = [mk('Dividende steigt seit 10 Jahren', 'all', { ds: 1 }, 'dividende', 50, { s: ['divYrs', -1] }), mk('Hohe Dividendenrendite, große Werte', 'all', { big: 0 }, 'dividende', 50, { x: [['divYield', 'gte', 4]] }),
    mk('Dividende wächst zweistellig', 'all', {}, 'dividende', 50, { x: [['divGr', 'gte', 10], ['divYield', 'gte', 1.5]], s: ['divGr', -1] }),
    mk('Dividende aus dem Cashflow gedeckt', 'all', {}, 'dividende', 50, { x: [['divYield', 'gte', 2], ['payout', 'gte', 0], ['payout', 'lte', 80]] }), mk('Dividenden im Dow Jones', 'DJIA', {}, 'dividende', 30)];
  var EUR = D.europe ? [mk('DAX-Werte mit KGV unter 15', 'DAX', {}, 'bewertung', 40, { x: [['pe', 'lte', 15]], s: ['pe', 1] }),
    mk('DAX: Dividendenrendite', 'DAX', {}, 'dividende', 40, { c: ['divYield', 'payout', 'fcfYield', 'pe', 'mcap'], s: ['divYield', -1] }),
    mk('Deutschland: die größten Werte', 'land:DE', {}, 'ueberblick', 25, { c: ['mcap', 'perf1y', 'pe', 'revGrowth', 'netMargin', 'divYield'], s: ['mcap', -1] }),
    mk('Europa: Wachstum mit Marge', 'eu', { rev: 1, mar: 2, big: 0 }, 'wachstum', 50, { c: ['revGrowth', 'niGrowthTtm', 'grossMargin', 'netMargin', 'mcap'] }),
    mk('Europa: Große Namen unter dem Hoch', 'eu', { big: 1, lo: 1 }, 'kurs', 30, { c: ['perf1y', 'perf6m', 'perf1m', 'dist52wH', 'pe', 'mcap'] }),
    mk('EURO STOXX 50: Bewertung', 'EURO STOXX 50', {}, 'bewertung', 50)].filter(function (s) { return V.euIndexes.indexOf(s.wo) >= 0 || s.wo === 'eu' || s.wo.indexOf('land:') === 0; }) : [];
  var SECR = SECS.map(function (k) { return mk('Sektor ' + D.sectors[k], 'sec:' + k, {}, 'ueberblick', 25); });
  var MARKT = mk('Der Markt nach Sektoren', 'all', { big: 0 }, 'ueberblick', 50);
  /* Report des Tages: wechselt täglich durch alle fertigen Reports mit Frage; übersprungen wird, was heute unter 5 Treffer hat */
  var POOL = DAILY.concat([
    ['Diese Woche', 'Gerade Zahlen gemeldet', 'Wer hat in den letzten sieben Tagen neue Zahlen gemeldet?', WEEK[0]],
    ['Rückblick', 'Stärkste Woche im S&P 500', 'Welche S&P-500-Aktien hatten die stärkste Woche?', BACK[0]],
    ['Rückblick', 'Schwächster Monat im Nasdaq-100', 'Welche Nasdaq-100-Aktien hatten den schwächsten Monat?', BACK[5]],
    ['Dividende', 'Dividende steigt seit 10 Jahren', 'Wer erhöht seit mindestens zehn Jahren die Dividende?', DIV[0]],
    ['Dividende', 'Hohe Dividendenrendite', 'Welche großen Unternehmen zahlen mindestens 4 % Dividendenrendite?', DIV[1]],
    ['Sektoren', 'Der Markt nach Sektoren', 'Wie stehen die Sektoren im Vergleich da?', MARKT],
    ['Quant', 'Ruhiger Kurs', 'Welche großen Werte laufen besonders ruhig?', QUANT[6]]
  ], LIDS.filter(function (id) { return DLIST[id].sub; }).map(function (id) { return ['Aus Discover', LISTN[id][0], DLIST[id].sub, lst(id)]; }),
    FEAT.slice(0, 8).filter(function (t) { return DLIST['thema-' + t[0]]; }).map(function (t) { return ['Thema', t[1], 'Wie stehen die Aktien zum Thema ' + t[1] + ' da?', mk('Thema ' + t[1], 'list:thema-' + t[0], {}, 'wachstum', 30)]; }));
  var daily = function () { var d0 = Math.floor(Date.now() / 864e5); for (var k = 0; k < POOL.length; k++) { var d = POOL[(d0 + k) % POOL.length]; if (count(d[3]) >= 5) return d; } return POOL[0]; };

  /* ---------- Rahmen ---------- */
  /* Kopf, Menü und Dock kommen vom Seitenrahmen (assets/site-navigation.js) */
  function hdr() { return ''; }
  var back = function (href, label) { return '<a class="bkc" href="' + href + '">' + sv(I.back, 13, 3) + esc(label) + '</a>'; };
  var DOCK = '';
  function paint(cls, head, body, act, keep) {
    var old = $('#view'), top = keep && old ? old.scrollTop : 0;
    $('#screen').innerHTML = head + '<div class="view ' + cls + (keep ? ' still' : '') + '" id="view">' + body + '</div>' + (act || '') + DOCK;
    var v = $('#view'); v.scrollTop = top;
  }

  /* ---------- Start ---------- */
  function poster(s) {
    var r = runS(s), a = r.all;
    return '<a class="tile tap rp" href="' + link('r', s) + '">' + stack(a, '', 3) + '<div class="num n">' + a.length + '<small>Aktien</small></div><div class="t">' + esc(s.t) + '</div><div class="c">' + (a.length ? spark(a[0], 140, 40, { fill: .3 }) : '') + '</div></a>';
  }
  /* Kopf des Starts: der Report des Tages als aufgefächertes Heft (Owner-Entscheidung 06.12.2026) */
  function hero(d, r) {
    var a = r.all, s = d[3], rc = recipe(s), sf = rc.s[0], go = link('r', s);
    var top = r.rows.slice(0, 3).map(function (i, n) { return '<span class="hr"><b>' + (n + 1) + '</b>' + logo(i, 's') + '<span>' + esc(C.n[i]) + '</span><em>' + V.fmt(sf, C[sf][i], i) + '</em></span>'; }).join('');
    return '<section class="hero h2v"><div class="eb">Report des Tages · ' + esc(d[0]) + '</div><a class="desk" href="' + go + '"><span class="sh3 s3"></span><span class="sh3 s2"></span><span class="sh3 s1"><span class="k"><i></i>Vision Universe · Report</span><span class="tg">Heute neu</span><span class="tt">' + esc(d[1]) + '</span><span class="nn"><b>' + a.length + '</b>Aktien</span>' + top + '</span></a>' +
      '<h1>' + esc(d[2]) + '</h1><div class="cta2"><a class="btn tap go" href="' + go + '">Aufschlagen</a><a class="rnd tap" href="' + link('p', s) + '" aria-label="PDF ansehen">' + sv(I.pdf, 20) + '</a><button class="rnd tap" id="dice" aria-label="Überrasch mich">' + sv(I.dice, 20) + '</button></div></section>';
  }
  function themeTile(t) {
    var sx = mk('Thema ' + t[1], 'list:thema-' + t[0], {}, 'wachstum', 30), q = runS(sx).all, up = q.filter(function (i) { return C.perf1y[i] > 0; }).length;
    return '<a class="tile tap tm" href="' + link('r', sx) + '"><span class="ti">' + ticon(t[2]) + '</span><b>' + esc(t[1]) + '</b><span class="mb"><i style="width:' + (q.length ? up / q.length * 100 : 0).toFixed(0) + '%"></i></span><span class="xs mut">' + up + ' von ' + q.length + ' im Plus</span></a>';
  }
  var shead = function (id, h2, sub) { return '<div class="sh"' + (id ? ' id="' + id + '"' : '') + '><h2>' + h2 + '</h2><span>' + sub + '</span></div>'; };
  var rail = function (a) { return '<div class="rail">' + a.map(poster).join('') + '</div>'; };
  var TABS = [['Bauen', 'sec-bauen'], ['Diese Woche', 'sec-woche']].concat(D.europe ? [['Europa', 'sec-europa']] : []).concat([ ['Beliebt', 'sec-beliebt'], ['Discover', 'sec-discover'], ['Themen', 'sec-themen'], ['Rückblick', 'sec-rueck'], ['Dividende', 'sec-div'], ['Sektoren', 'sec-sektoren'], ['Quant', 'sec-quant'], ['Meine', 'sec-meine']]);
  function home(keep) {
    document.body.className = ''; view = 'home';
    var d = daily(), r = runS(d[3]), shelf = store.get('vu-rs-shelf', []), eds = editions();
    var h = hero(d, r);
    h += '<div class="tabs2">' + TABS.map(function (t) { return '<button class="tab" data-go="' + t[1] + '">' + t[0] + '</button>'; }).join('') + '</div>';
    h += '<section class="build" id="sec-bauen"><div class="eb">Dein eigener Report · in einem Satz</div><div class="s">Zeig mir Aktien aus <u>dem S&amp;P 500</u>, bei denen <u>der Umsatz wächst</u> und <u>das KGV gesunken ist</u>.</div><div class="bb"><a class="btn bk tap" href="' + link('b', fresh('all')) + '">Report bauen</a><button class="btn o tap" id="dice2">' + sv(I.dice, 18) + 'Überrasch mich</button></div></section>';
    h += shead('sec-woche', 'Diese Woche', 'Stand heute') + rail(WEEK);
    if (EUR.length) h += shead('sec-europa', 'Europa', 'Kurse und Zahlen in Euro') + rail(EUR);
    h += shead('sec-beliebt', 'Beliebte Reports', 'Trefferzahl von heute') + rail(POP);
    h += shead('sec-discover', 'Aus Discover', LIDS.length + ' Listen') + rail(LIDS.map(function (id) { return lst(id); }));
    h += shead('sec-themen', 'Themen als Report', THEMES.length + ' Themen · 1 Jahr · ab ' + V.usd(3e8, 0, 'USD') + ' Börsenwert') + '<div class="rail">' + FEAT.filter(function (t) { return DLIST['thema-' + t[0]]; }).map(themeTile).join('') +
      '<a class="tile tap tm all" href="#/alle-themen"><span class="ti">' + sv(I.grid, 26) + '</span><b>Alle ' + THEMES.length + ' Themen</b><span class="xs mut">von Bau bis Wasserstoff</span></a></div>';
    h += shead('sec-rueck', 'Rückblick', 'Woche, Monat, Jahr') + rail(BACK);
    h += shead('sec-div', 'Dividende', 'aus den Unternehmensberichten') + rail(DIV);
    h += shead('sec-sektoren', 'Sektoren', SECS.length + ' Sektoren') + rail([MARKT].concat(SECR));
    h += shead('sec-quant', 'Aus Quant', 'Einzelfaktoren') + '<div class="qg">' + QUANT.map(function (s, k) {
      var n = count(s), hs = [10, 16, 13, 22, 18, 30].map(function (x, j) { return '<i style="height:' + ((x + k * 7 + j * 3) % 24 + 8) + 'px"></i>'; }).join('');
      return '<a class="tile tap qt" href="' + link('r', s) + '"><span class="hud">' + sv(I.q, 20, 2.2) + '</span><div class="num n">' + n + '</div><div class="t">' + esc(s.t) + '</div><div class="xs mut">Aktien heute</div><div class="bars">' + hs + '</div></a>';
    }).join('') + '</div>';
    h += shead('sec-meine', 'Meine Reports', shelf.length + ' gemerkt') + '<div class="px">' + (shelf.length ? shelf.map(function (s, k) {
      var a2 = runS(s).all;
      return '<div class="tile mine"><a class="fl g12 f1" href="' + link('r', s) + '">' + stack(a2, '', 3) + '<span class="f1"><b style="display:block;font-size:15.5px">' + esc(s.t || autoTitle(s)) + '</b><span class="sm mut">' + a2.length + ' Aktien · neu gerechnet</span></span></a><button class="x" data-del="' + k + '" aria-label="Entfernen">' + sv(I.x, 14, 2.8) + '</button></div>';
    }).join('') : '<div class="tile mut" style="font-size:14px">Noch nichts gemerkt. Das Herz an einem Report legt ihn hier ab. Gemerkt wird nur die Einstellung, gerechnet wird jedes Mal neu.</div>') + '</div>';
    h += shead('sec-ausgaben', 'Meine Ausgaben', eds.length + ' abgelegt') + '<div class="px">' + (eds.length ? eds.map(function (e, k) {
      return '<div class="tile mine"><a class="fl g12 f1" href="#/e/' + k + '"><span class="edc">' + sv(I.pdf, 20) + '</span><span class="f1"><b style="display:block;font-size:15.5px">' + esc(e.t) + '</b><span class="sm mut">Ausgabe vom ' + V.dateDe(e.a) + ' · bleibt so</span></span></a><button class="x" data-edel="' + k + '" aria-label="Ausgabe entfernen">' + sv(I.x, 14, 2.8) + '</button></div>';
    }).join('') : '<div class="tile mut" style="font-size:14px">Noch keine Ausgabe abgelegt. Im PDF legt „Ablegen“ den Report mit dem Datenstand des Tages hier ab, wie ein Heft. Er wird nicht neu gerechnet.</div>') + '</div>';
    h += '<p class="legal">Trefferlisten nach eingestellten Regeln auf dem Datenstand vom ' + V.dateDe(D.asOf) + '. Keine Anlageberatung, keine Empfehlung.' + '</p>';
    paint('', hdr('Start'), h, '', keep === true);
    V.pdf(recipe(d[3]));
  }
  function allThemes() {
    document.body.className = ''; view = 'themen';
    var h = '<div class="px" style="padding-top:8px">' + back('#/', 'Reports') + '</div><section class="rtop"><div class="kick2"><span class="pill up">Themen</span><span>' + THEMES.length + ' Themen aus Discover</span></div><h1>Alle Themen als Report</h1><p class="sm mut">Grüner Balken: Anteil der Aktien mit Kursplus über ein Jahr.</p></section>';
    h += '<div class="tgrid">' + THEMES.map(themeTile).join('') + '</div>';
    paint('', hdr('Themen'), h, '', false);
  }

  /* ---------- Ausgaben: ein Report mit dem Datenstand des Tages, im Gerät abgelegt (wie ein Heft im Kiosk-Leser) ---------- */
  function editions() { var a = store.get('vu-rs-ed', []); return Array.isArray(a) ? a : []; }
  function keepEdition(t) {
    var html = V.html(); if (!html) return toast('Nichts zum Ablegen');
    var a = editions().filter(function (e) { return !(e.t === t && e.a === D.asOf); }); a.unshift({ t: t, a: D.asOf, st: R && R.rows ? V.stand(R.rows) : null, h: html });
    a = a.slice(0, 12);
    while (a.length) { try { localStorage.setItem('vu-rs-ed', JSON.stringify(a)); break; } catch (e) { a.pop(); } }
    buzz(20); toast('Abgelegt unter „Meine Ausgaben“');
  }
  /* Neu seit dem letzten Datenstand, an dem dieser Report auf diesem Gerät geöffnet war */
  function seenNew(all) {
    var k = V.enc(S).slice(0, 120), m = store.get('vu-rs-seen', {}), cur = all.map(function (i) { return C.s[i]; }), rec = m[k];
    if (!rec) rec = { a: D.asOf, s: cur }; else if (rec.a !== D.asOf) rec = { a: D.asOf, s: cur, pa: rec.a, ps: rec.s };
    m[k] = rec; var ks = Object.keys(m); if (ks.length > 40) delete m[ks[0]]; store.set('vu-rs-seen', m);
    if (!rec.ps) return null;
    var old = {}; rec.ps.forEach(function (x) { old[x] = 1; });
    var nw = all.filter(function (i) { return !old[C.s[i]]; });
    return nw.length ? (nw.length === 1 ? 'Neu seit dem ' + V.dateDe(rec.pa) + ': ' + C.n[nw[0]] + '.' : nw.length + ' neu seit dem ' + V.dateDe(rec.pa) + ', darunter ' + nw.slice(0, 3).map(function (i) { return C.n[i]; }).join(', ') + '.') : 'Seit dem ' + V.dateDe(rec.pa) + ' ist keine Aktie neu dazugekommen.';
  }

  /* ---------- Report ---------- */
  function report(keep) {
    document.body.className = ''; view = 'r';
    var rc = recipe(S); R = V.pdf(rc);
    var rows = R.rows, all = R.all, bw = bwOf(S), cols = BW[bw][1], sf = rc.s[0], saved = isSaved();
    var h = '<section class="rtop">' + back('#/', 'Reports') + '<div class="kick2"><span class="pill up">Report</span><span>' + esc(woLabel(S.wo)) + '</span></div><h1 contenteditable="true" spellcheck="false" id="title">' + esc(rc.t) + '</h1><p class="sm mut">' + esc(V.ruleText(rc)) + '.</p>' + (V.listNote(rc.b) ? '<p class="xs mut">' + esc(V.listNote(rc.b)) + '</p>' : '') +
      '<div class="cnt"><div class="num" id="cnt">' + nf(all.length, 0) + '</div><div class="l">' + (all.length === 1 ? 'Aktie' : 'Aktien') + '<small>von ' + nf(R.base, 0) + ' · Stand ' + V.stand(rows) + '</small></div></div></section>';
    var fx = V.facts(rc, R), sn = seenNew(all); if (sn) fx.unshift(sn);
    if (fx.length) h += '<div class="sh"><h2>Was auffällt</h2><span>aus den Zahlen</span></div><div class="px"><ol class="tile fxl">' + fx.map(function (t) { return '<li>' + esc(t) + '</li>'; }).join('') + '</ol></div>';
    if (!all.length) h += '<div class="zero">Keine Aktie erfüllt alle Bedingungen. Nimm eine Bedingung heraus oder stelle sie lockerer.</div>';
    else {
      h += '<div class="sh"><h2>Die ersten drei</h2><span>nach ' + esc(F[sf].l) + '</span></div><div class="rail" style="gap:4px">' + rows.slice(0, 3).map(function (i, n) {
        return '<div class="pod"><span class="nr">' + (n + 1) + '</span><a class="tile tap" href="' + href(i) + '">' + logo(i) + '<div class="nm">' + esc(C.n[i]) + '</div><div class="c">' + spark(i, 100, 36, { fill: .3 }) + '</div>' + val(sf, C[sf][i], i) + '</a></div>';
      }).join('') + '</div>';
      h += '<div class="st3 mt16"><div class="tile"><div class="num">' + rows.length + '</div><div class="xs">im Report' + (all.length > rows.length ? ' von ' + nf(all.length, 0) : '') + '</div></div>' + V.withValue(cols, rows).filter(function (k) { return k !== 'mcap'; }).slice(0, 2).map(function (k) {
        return '<div class="tile"><div class="num">' + V.fmt(k, median(rows.map(function (i) { return V.val ? V.val(k, i) : C[k][i]; }))).replace(' %', '&#8239;%') + '</div><div class="xs mut">Median ' + esc(F[k].l) + '</div></div>';
      }).join('') + '</div>';
      h += '<div class="sh"><h2>Rangliste</h2><span>Blickwinkel</span></div><div class="tabs2" style="padding-top:0">' + Object.keys(BW).map(function (k) { return '<button class="tab' + (k === bw ? ' on' : '') + '" data-bw="' + k + '">' + BW[k][0] + '</button>'; }).join('') + '</div>';
      var vv = function (i) { return (V.val ? V.val(sf, i) : C[sf][i]) || 0; }, mx = Math.max.apply(null, rows.map(function (i) { return Math.abs(vv(i)); })) || 1, sub = V.withValue(cols, rows).filter(function (k) { return k !== sf; }).slice(0, 2);
      h += '<div class="px"><div class="tile rk">' + rows.map(function (i, n) {
        var v = C[sf][i];
        return '<a class="rr" href="' + href(i) + '"><span class="no">' + (n + 1) + '</span>' + logo(i, 's') + '<span class="f1"><span class="nm" style="display:block">' + esc(C.n[i]) + '</span>' + (C.was[i] ? '<span class="sub wa" style="display:block">' + esc(C.was[i]) + '</span>' : '') + '<span class="sub" style="display:block">' + sub.map(function (k) { return esc(F[k].l) + ' ' + V.fmt(k, C[k][i], i); }).join(' · ') + '</span><span class="mb"><i class="' + (v < 0 ? 'neg' : '') + '" style="width:' + (v == null ? 0 : Math.max(3, Math.abs(vv(i)) / mx * 100)).toFixed(1) + '%"></i></span></span><span class="c">' + spark(i, 46, 26, { sw: 1.6, color: 'var(--rp-fg,#fff)' }) + '</span>' + val(sf, v, i) + '</a>';
      }).join('') + '</div></div>';
      var sec = {}; rows.forEach(function (i) { var s = (V.grpName || V.secName)(i) || 'Sonstige'; sec[s] = (sec[s] || 0) + 1; });
      var sl = Object.keys(sec).sort(function (a, b) { return sec[b] - sec[a]; }), top = sl.slice(0, 4), rest = sl.slice(4).reduce(function (a, s) { return a + sec[s]; }, 0), col = ['var(--rp-c0)', 'var(--rp-c1)', 'var(--rp-c2)', 'var(--rp-c3)', 'var(--rp-c4)'];
      var parts = top.map(function (s) { return [s, sec[s]]; }); if (rest) parts.push(['Weitere', rest]);
      h += '<div class="sh"><h2>' + (V.region() === 'EUROPE' ? 'Börsenländer' : 'Sektoren') + '</h2><span>' + sl.length + ' im Report</span></div><div class="px"><div class="tile"><div class="secb">' + parts.map(function (p, k) { return '<i style="flex:' + p[1] + ';background:' + col[k] + '"></i>'; }).join('') + '</div><div class="secl">' + parts.map(function (p, k) { return '<span><i style="background:' + col[k] + '"></i>' + esc(p[0]) + ' ' + p[1] + '</span>'; }).join('') + '</div></div></div>';
      h += '<div class="px mt16"><div class="tile"><b style="display:block">Wie viele im Report?</b><span class="sm mut">Die Rangliste und das PDF zeigen die ersten ' + rows.length + '.</span><div class="fl g8 mt12" role="group" aria-label="Anzahl im Report">' + [10, 25, 50].map(function (n) { return '<button class="tab' + ((S.n || 25) === n ? ' on' : '') + '" data-n="' + n + '" aria-pressed="' + ((S.n || 25) === n) + '">' + n + '</button>'; }).join('') + '</div></div></div>';
    }
    h += '<p class="legal">Trefferliste nach den eingestellten Regeln. Keine Anlageberatung, keine Empfehlung. Kurslinien zeigen den Verlauf über ein Jahr.</p>';
    var act = '<div class="act"><a class="btn tap" href="' + link('p', S) + '">' + sv(I.pdf, 18) + 'PDF ansehen</a><a class="btn ol tap" href="' + link('b', S) + '">' + sv(I.tune, 18) + 'Anpassen</a><button class="rnd tap' + (saved ? ' on' : '') + '" id="keep" aria-label="Merken">' + sv(I.heart, 20) + '</button></div>';
    paint('bleed acts', hdr('Report'), h, act, keep);
  }
  function isSaved() { var e = V.enc(S); return store.get('vu-rs-shelf', []).some(function (s) { return V.enc(s) === e; }); }

  /* ---------- Bauen: ein Satz ---------- */
  function build(keep) {
    document.body.className = ''; view = 'b';
    var rc = recipe(S); R = V.pdf(rc);
    var ids = lensIds(S), all = R.all;
    var sen = 'Zeig mir Aktien aus <button data-sheet="wo">' + esc(woPhrase(S.wo)) + '</button>' + (ids.length ? ', bei denen ' + ids.map(function (k, n) {
      return (n ? (n === ids.length - 1 ? ' und ' : ', ') : '') + '<button data-sheet="lens" data-id="' + k + '">' + esc(LENS[k].p) + '</button>';
    }).join('') : '');
    var h = '<div class="px" style="padding-top:8px">' + back('#/', 'Reports') + '</div><section class="sent"><div class="eb">In einem Satz · ' + Object.keys(LENS).length + ' Bedingungen</div><div class="s">' + sen + '</div>' +
      '<button class="addc tap" data-sheet="add"><span class="pl" aria-hidden="true">' + sv('<path d="M12 5v14M5 12h14"/>', 20, 2.8) + '</span><span class="tx"><b>' + (ids.length ? 'Weitere Bedingung hinzufügen' : 'Bedingung hinzufügen') + '</b><small>z. B. Wenig Schulden oder Im Aufwind</small></span></button>' +
      '<p class="hint">Grün markierte Wörter antippen, um sie zu ändern.</p></section>';
    if (ids.length) h += '<div class="lvl">' + ids.map(function (k) {
      var lv = S.L[k];
      return '<button class="tab" data-cycle="' + k + '">' + esc(LENS[k].l) + ' <em>' + STR[lv] + '</em><i>' + [0, 1, 2].map(function (j) { return '<b class="' + (j <= lv ? 'on' : '') + '"></b>'; }).join('') + '</i></button>';
    }).join('') + '</div>';
    h += '<div class="hitz"><div class="num' + (all.length > 999 ? ' w' : '') + '" id="cnt">' + nf(last, 0) + '</div><div class="l">Treffer<small>von ' + nf(R.base, 0) + ' · ' + esc(woLabel(S.wo)) + '</small></div>' + stack(all, 'k', 3) + '</div>';
    if (!all.length) h += '<div class="zero">Keine Aktie erfüllt alle Bedingungen. Tippe eine Bedingung an und stelle sie lockerer.</div>';
    else {
      var sf = rc.s[0];
      h += '<div class="px mt12"><div class="tile rk">' + R.rows.slice(0, 4).map(function (i, n) {
        return '<div class="rr"><span class="no">' + (n + 1) + '</span>' + logo(i, 's') + '<span class="f1"><span class="nm" style="display:block">' + esc(C.n[i]) + '</span><span class="sub" style="display:block">' + esc(V.secName(i)) + '</span></span><span class="c">' + spark(i, 46, 26, { sw: 1.6, color: 'var(--rp-fg,#fff)' }) + '</span>' + val(sf, C[sf][i], i) + '</div>';
      }).join('') + '</div></div>';
    }
    h += '<p class="legal">Jede Bedingung hat drei Stärken: locker, mittel, streng. Ein Tipp auf das grüne Wort ändert sie.</p>';
    var act = '<div class="act"><a class="btn tap" href="' + link('r', S) + '">Report ansehen · ' + nf(all.length, 0) + '</a><button class="btn ol tap" id="dice2" style="flex:none;width:52px;padding:0" aria-label="Überrasch mich">' + sv(I.dice, 20) + '</button></div>';
    paint('acts', hdr('Bauen'), h, act, keep);
    tick(all.length);
  }
  function tick(to) {
    var e = $('#cnt'), from = last; last = to; if (!e) return; if (from === to) { e.textContent = nf(to, 0); return; }
    if (window.matchMedia && matchMedia('(prefers-reduced-motion:reduce)').matches) { e.textContent = nf(to, 0); return; }
    var t0 = performance.now(); buzz(12);
    (function f(t) { var p = Math.min(1, (t - t0) / 420), q = 1 - Math.pow(1 - p, 3); e.textContent = nf(from + (to - from) * q, 0); if (p < 1) requestAnimationFrame(f); })(t0);
  }

  /* ---------- Fenster ---------- */
  function sheet(html) { $('#sheet').innerHTML = '<div class="grab"></div><div class="shc">' + html + '</div>'; $('#sheet').classList.add('on'); $('#sheetbg').classList.add('on'); document.body.classList.add('rs-sheet'); }
  function closeSheet() { $('#sheet').classList.remove('on'); $('#sheetbg').classList.remove('on'); document.body.classList.remove('rs-sheet'); }
  function sheetWo() {
    var grp = [['Märkte', WO.slice(0, WO_M)], ['Europa (in Euro)', WO.slice(WO_T)], ['Sektoren', WO.slice(WO_M, WO_S)], ['Listen aus Discover', WO.slice(WO_S, WO_L)], ['Themen', WO.slice(WO_L, WO_T)]].filter(function (g) { return g[1].length; });
    sheet('<h2>Wo suchen?</h2><p class="sm mut">Die Zahl zeigt, wie viele Aktien dort mit deinen Bedingungen bleiben.</p>' + grp.map(function (g) {
      return '<div class="q">' + g[0] + '</div><div class="opts">' + g[1].map(function (w) { var s = clone(S); s.wo = w[0]; var n = count(s); return '<button class="opt' + (w[0] === S.wo ? ' on' : '') + '" data-wo="' + w[0] + '">' + esc(w[1]) + ' <em class="' + (n ? '' : 'z') + '">' + n + '</em></button>'; }).join('') + '</div>';
    }).join(''));
  }
  function sheetAdd() {
    sheet('<h2>Bedingung dazu</h2><p class="sm mut">Die Zahl zeigt, wie viele Treffer mit dieser Bedingung bleiben.</p>' + GROUPS.map(function (g) {
      return '<div class="q">' + g.q + '</div><div class="opts">' + g.items.map(function (x) {
        var on = S.L[x[0]] != null, s = clone(S); if (!on) s.L[x[0]] = 1; var n = count(s);
        return '<button class="opt' + (on ? ' on' : '') + '" data-lens="' + x[0] + '">' + esc(x[1]) + ' <em class="' + (n ? '' : 'z') + '">' + (on ? '✓' : n) + '</em></button>';
      }).join('') + '</div>';
    }).join(''));
  }
  function sheetLens(id) {
    var x = LENS[id];
    sheet('<h2>' + esc(x.l) + '</h2><p class="sm mut">' + esc(F[x.f].l) + ' · wie streng soll die Bedingung sein?</p><div class="s3">' + [0, 1, 2].map(function (lv) {
      var s = clone(S); s.L[id] = lv;
      return '<button class="' + (S.L[id] === lv ? 'on' : '') + '" data-lv="' + lv + '" data-id="' + id + '"><b>' + STR[lv] + '</b><span>' + thr(x, lv) + '</span><em>' + count(s) + '</em></button>';
    }).join('') + '</div><button class="btn ol mt16" data-rm="' + id + '" style="width:100%">Bedingung entfernen</button>');
  }

  /* ---------- PDF: Vollbild-Leser in der App (Owner 07.12.2026) ----------
     Das PDF wird nur in der App gelesen, wie ein Heft im Kiosk-Leser: Seiten im Vollbild, wischen,
     doppelt tippen oder mit zwei Fingern vergrößern. Kein Speichern als Datei, kein Drucken, kein Teilen. */
  var RD = null;
  var ED = null; /* geöffnete Ausgabe (Nummer) oder null */
  function pdfView() {
    view = 'p'; ED = null; var rc = recipe(S), at = location.hash;
    paint('pvs', hdr('PDF'), '', '', false);
    document.body.className = 'pv';
    $('#pdf').innerHTML = '<div class="rd-wait">Profile der Unternehmen werden geladen …</div>';
    V.loadProfiles(rc).then(function () { if (location.hash !== at || view !== 'p') return; R = V.pdf(rc); reader(rc, V.stand(R.rows), true); });
  }
  function edView(k) {
    var e = editions()[k]; if (!e) return nav('#/meine');
    view = 'p'; ED = k; S = null;
    paint('pvs', hdr('PDF'), '', '', false);
    $('#pdf').innerHTML = e.h; V.number();
    document.body.className = 'pv';
    reader({ t: e.t }, e.st || V.dateDe(e.a), false);
  }
  function reader(rc, asOf, canKeep) {
    var box = $('#pdf'), sh = $('#pdf .sheets'); if (!sh) return;
    var pages = [].slice.call(sh.querySelectorAll('.page')), n = pages.length;
    var track = document.createElement('div'); track.className = 'rd-track'; track.id = 'rdtrack';
    pages.forEach(function (pg) { var slot = document.createElement('div'), zm = document.createElement('div'); slot.className = 'rd-slot'; zm.className = 'rd-zm'; zm.appendChild(pg); slot.appendChild(zm); track.appendChild(slot); });
    sh.innerHTML = ''; sh.appendChild(track);
    var fs = document.fullscreenEnabled || document.webkitFullscreenEnabled;
    box.insertAdjacentHTML('afterbegin',
      '<div class="rd-top"><button class="rd-b" id="rdx" aria-label="PDF schließen">' + sv(I.x, 20) + '</button>' +
      '<div class="rd-t"><b>' + esc(rc.t) + '</b><span>' + (canKeep ? 'Report' : 'Ausgabe') + ' · Stand ' + esc(asOf) + '</span></div>' +
      (canKeep ? '<button class="rd-b" id="rdkeep" aria-label="Ausgabe ablegen" title="Ausgabe ablegen">' + sv(I.shelf, 19) + '</button>' : '') +
      (fs ? '<button class="rd-b" id="rdfs" aria-label="Ganzer Bildschirm">' + sv(I.full, 19) + '</button>' : '<span class="rd-sp"></span>') + '</div>' +
      '<button class="rd-nav prev" id="rdp" aria-label="Vorherige Seite">' + sv(I.prev, 22, 2.4) + '</button>' +
      '<button class="rd-nav next" id="rdn" aria-label="Nächste Seite">' + sv(I.chev, 22, 2.4) + '</button>' +
      '<div class="rd-bot"><span class="rd-c" id="rdc">1 / ' + n + '</span><span class="rd-dots">' + pages.map(function (_, i) { return '<i' + (i ? '' : ' class="on"') + '></i>'; }).join('') + '</span><span class="rd-h">' + (matchMedia('(hover:hover)').matches ? 'Doppelklick zum Vergrößern · Pfeiltasten blättern' : 'Doppelt tippen zum Vergrößern') + '</span></div>');
    box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'PDF: ' + rc.t);
    RD = { track: track, slots: [].slice.call(track.children), z: pages.map(function () { return 1; }), at: 0, n: n };
    track.addEventListener('scroll', function () { if (!RD) return; var i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== RD.at) { unzoom(RD.at); RD.at = i; rdCount(); } }, { passive: true });
    RD.slots.forEach(function (slot, i) { pinch(slot, i); });
    rlay(); rdCount();
  }
  function rdCount() {
    if (!RD) return; $('#rdc').textContent = (RD.at + 1) + ' / ' + RD.n;
    [].forEach.call(document.querySelectorAll('#pdf .rd-dots i'), function (e, i) { e.className = i === RD.at ? 'on' : ''; });
    $('#rdp').disabled = RD.at === 0; $('#rdn').disabled = RD.at === RD.n - 1;
  }
  /* Seite einpassen: ganze Seite sichtbar (wie im Heft-Leser), Leisten bleiben frei */
  function rbase(slot) {
    var pg = slot.querySelector('.page'), cs = getComputedStyle($('#pdf'));
    var top = parseFloat(cs.getPropertyValue('--rd-top')) || 64, bot = parseFloat(cs.getPropertyValue('--rd-bot')) || 54;
    return Math.min((slot.clientWidth - 16) / pg.offsetWidth, (slot.clientHeight - top - bot - 8) / pg.offsetHeight);
  }
  function zset(i, z, cx, cy) {
    var slot = RD.slots[i], zm = slot.firstChild, pg = zm.firstChild;
    var old = RD.z[i], b = rbase(slot), k = b * z, ok = b * old;
    var ax = cx == null ? slot.clientWidth / 2 : cx, ay = cy == null ? slot.clientHeight / 2 : cy;
    var px = (slot.scrollLeft + ax - zm.offsetLeft) / ok, py = (slot.scrollTop + ay - zm.offsetTop) / ok;
    RD.z[i] = z;
    zm.style.width = pg.offsetWidth * k + 'px'; zm.style.height = pg.offsetHeight * k + 'px';
    pg.style.transform = 'scale(' + k + ')';
    slot.classList.toggle('zoom', z > 1.01); $('#pdf').classList.toggle('zoomed', RD.z.some(function (v) { return v > 1.01; }));
    if (z > 1.01) { slot.scrollLeft = px * k + zm.offsetLeft - ax; slot.scrollTop = py * k + zm.offsetTop - ay; }
  }
  function unzoom(i) { if (RD && RD.z[i] > 1.01) zset(i, 1); }
  function rlay() { if (!RD) return; RD.slots.forEach(function (_, i) { zset(i, RD.z[i]); }); RD.track.scrollLeft = RD.at * RD.track.clientWidth; }
  function rgo(i) { if (!RD) return; i = Math.max(0, Math.min(RD.n - 1, i)); unzoom(RD.at); RD.track.scrollTo({ left: i * RD.track.clientWidth, behavior: 'smooth' }); }
  /* Zwei Finger vergrößern, doppelt tippen wechselt zwischen ganzer Seite und 2,5-fach, einfach tippen blendet die Leisten aus */
  function pinch(slot, i) {
    var g = null, tap = 0, tx = 0, ty = 0, single = null;
    var dist = function (t) { return Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY); };
    var rel = function (x, y) { var r = slot.getBoundingClientRect(); return [x - r.left, y - r.top]; };
    slot.addEventListener('touchstart', function (e) { if (e.touches.length === 2) { var m = rel((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2); g = { d: dist(e.touches), z: RD.z[i], x: m[0], y: m[1] }; } }, { passive: true });
    slot.addEventListener('touchmove', function (e) { if (!g || e.touches.length !== 2) return; e.preventDefault(); zset(i, Math.max(1, Math.min(4, g.z * dist(e.touches) / g.d)), g.x, g.y); }, { passive: false });
    slot.addEventListener('touchend', function (e) { if (e.touches.length < 2) g = null; });
    slot.addEventListener('click', function (e) {
      if (e.target.closest('a')) return;
      var now = Date.now(), p = rel(e.clientX, e.clientY);
      if (now - tap < 320 && Math.abs(e.clientX - tx) < 30 && Math.abs(e.clientY - ty) < 30) { clearTimeout(single); tap = 0; return zset(i, RD.z[i] > 1.01 ? 1 : 2.5, p[0], p[1]); }
      tap = now; tx = e.clientX; ty = e.clientY;
      single = setTimeout(function () { $('#pdf').classList.toggle('calm'); }, 320);
    });
  }
  function closeReader() {
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen(); else if (document.webkitFullscreenElement && document.webkitExitFullscreen) document.webkitExitFullscreen();
    nav(ED != null || !S ? '#/ausgaben' : link('r', S));
  }
  function leaveReader() {
    if (!RD) return; RD = null; var box = $('#pdf');
    box.className = ''; box.removeAttribute('role'); box.setAttribute('aria-label', 'PDF'); box.innerHTML = '';
  }
  window.addEventListener('resize', function () { if (RD) setTimeout(rlay, 60); });
  document.addEventListener('gesturestart', function (e) { if (RD) e.preventDefault(); });
  document.addEventListener('contextmenu', function (e) { if (e.target.closest('#pdf')) e.preventDefault(); });
  document.addEventListener('dragstart', function (e) { if (e.target.closest('#pdf')) e.preventDefault(); });
  function develop(s) { var d = $('#dev'); d.classList.add('on'); buzz(20); setTimeout(function () { d.classList.remove('on'); nav(link('p', s)); }, 1100); }

  /* ---------- Überrasch mich: zufälliger Ort und zwei bis drei Bedingungen mit 5 bis 60 Treffern ---------- */
  function dice() {
    var keys = Object.keys(LENS), best = null;
    for (var t = 0; t < 60 && !best; t++) {
      var s = fresh(['all', 'all', 'all', 'SP500', 'NDX'][Math.random() * 5 | 0]), k = 2 + (Math.random() * 2 | 0);
      while (lensIds(s).length < k) s.L[keys[Math.random() * keys.length | 0]] = Math.random() * 3 | 0;
      if ((s.L.hi != null && s.L.lo != null) || (s.L.big != null && s.L.small != null) || (s.L.up != null && s.L.dn != null) || (s.L.rsl != null && s.L.rsh != null)) continue;
      var n = count(s); if (n >= 5 && n <= 60) best = s;
    }
    if (!best) return toast('Kein Wurf gefunden. Noch einmal?');
    buzz(25); nav(link('b', best));
  }

  /* ---------- Bedienung ---------- */
  function nav(h) { location.hash = h; }
  function mark(h) { history.replaceState(null, '', h); }
  function setS(s, v) { S = s; mark(link(v || view, S)); if ((v || view) === 'b') build(true); else report(true); }
  document.addEventListener('click', function (e) {
    var t = e.target.closest('button,[data-wo],[data-lens]'); if (e.target.id === 'sheetbg') return closeSheet(); if (!t) return;
    var d = t.dataset;
    if (t.id === 'dice' || t.id === 'dice2') return dice();
    if (t.id === 'rdx') return closeReader();
    if (t.id === 'rdkeep') return keepEdition(recipe(S).t);
    if (d.edel != null) { var ea = editions(); ea.splice(+d.edel, 1); store.set('vu-rs-ed', ea); return home(true); }
    if (t.id === 'rdp') return rgo(RD.at - 1);
    if (t.id === 'rdn') return rgo(RD.at + 1);
    if (t.id === 'rdfs') { var fe = $('#pdf'); if (document.fullscreenElement || document.webkitFullscreenElement) { if (document.exitFullscreen) document.exitFullscreen(); else document.webkitExitFullscreen(); } else if (fe.requestFullscreen) fe.requestFullscreen().catch(function () {}); else if (fe.webkitRequestFullscreen) fe.webkitRequestFullscreen(); return; }
    if (t.id === 'keep') { var sh = store.get('vu-rs-shelf', []), en = V.enc(S), at = -1; sh.forEach(function (s, k) { if (V.enc(s) === en) at = k; }); if (at >= 0) { sh.splice(at, 1); toast('Entfernt'); } else { var c = clone(S); c.t = recipe(S).t; sh.unshift(c); toast('Gemerkt unter „Meine Reports“'); buzz(20); } store.set('vu-rs-shelf', sh.slice(0, 24)); t.classList.toggle('on', at < 0); return; }
    if (d.go) { var sec = document.getElementById(d.go); if (sec) sec.scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
    if (d.del != null) { var a = store.get('vu-rs-shelf', []); a.splice(+d.del, 1); store.set('vu-rs-shelf', a); return home(); }
    if (d.sheet === 'wo') return sheetWo(); if (d.sheet === 'add') return sheetAdd(); if (d.sheet === 'lens') return sheetLens(d.id);
    if (d.wo) { var s1 = clone(S); s1.wo = d.wo; s1.t = ''; closeSheet(); return setS(s1); }
    if (d.lens) { var s2 = clone(S); if (s2.L[d.lens] != null) delete s2.L[d.lens]; else s2.L[d.lens] = 1; s2.t = ''; s2.bw = null; closeSheet(); return setS(s2); }
    if (d.lv != null) { var s3 = clone(S); s3.L[d.id] = +d.lv; closeSheet(); return setS(s3); }
    if (d.rm) { var s4 = clone(S); delete s4.L[d.rm]; s4.t = ''; closeSheet(); return setS(s4); }
    if (d.cycle) { var s5 = clone(S); s5.L[d.cycle] = (s5.L[d.cycle] + 1) % 3; return setS(s5); }
    if (d.bw) { var s6 = clone(S); s6.bw = d.bw; return setS(s6); }
    if (d.n) { var s7 = clone(S); s7.n = +d.n; return setS(s7); }
  });
  document.addEventListener('click', function (e) { var a = e.target.closest('a[href^="#/"]'); if (!a) return; var h = a.getAttribute('href'); if (h.indexOf('#/p/') === 0 && view !== 'p') { e.preventDefault(); return develop(V.dec(h.slice(4))); } });
  document.addEventListener('focusout', function (e) { if (e.target.id !== 'title' || !S) return; var t = e.target.textContent.trim(); if (t && t !== recipe(S).t) { S.t = t.slice(0, 70); mark(link('r', S)); V.pdf(recipe(S)); } });
  document.addEventListener('keydown', function (e) { if (e.target.id === 'title' && e.key === 'Enter') { e.preventDefault(); e.target.blur(); } if (RD) { if (e.key === 'ArrowRight' || e.key === 'PageDown') { e.preventDefault(); rgo(RD.at + 1); } else if (e.key === 'ArrowLeft' || e.key === 'PageUp') { e.preventDefault(); rgo(RD.at - 1); } else if (e.key === 'Escape' && !document.fullscreenElement) closeReader(); return; } if (e.key === 'Escape') closeSheet(); });
  /* Drucken ist nicht vorgesehen: Strg+P zeigt nur einen Hinweis (app.css, @media print) */
  document.addEventListener('keydown', function (e) { if ((e.ctrlKey || e.metaKey) && (e.key === 'p' || e.key === 's')) { e.preventDefault(); toast('Reports liest du hier in der App'); } });

  function route() {
    closeSheet(); leaveReader();
    if (window.VUNavigation && window.VUNavigation.dock) window.VUNavigation.dock({}); /* Dock ist Opt-in des Rahmens */
    if (location.hash === '#/alle-themen') { S = null; return allThemes(); }
    var me = location.hash.match(/^#\/e\/(\d+)$/); if (me) return edView(+me[1]);
    var m = location.hash.match(/^#\/([rbp])\/(.+)$/), s = m && V.dec(m[2]);
    if (!s || !s.L) { S = null; home(); var sec = { '#/themen': 'sec-themen', '#/meine': 'sec-meine', '#/ausgaben': 'sec-ausgaben', '#/beliebt': 'sec-beliebt', '#/quant': 'sec-quant', '#/woche': 'sec-woche', '#/discover': 'sec-discover', '#/rueckblick': 'sec-rueck', '#/dividende': 'sec-div', '#/sektoren': 'sec-sektoren' }[location.hash], el = sec && document.getElementById(sec); if (el) el.scrollIntoView({ block: 'start' }); return; }
    S = s; if (m[1] === 'b') { last = view === 'b' ? last : 0; build(false); } else if (m[1] === 'p') pdfView(); else report(false);
  }
  window.addEventListener('hashchange', route);
  window.VUR.state = { enc: V.enc, fresh: fresh };
  route();
})();
