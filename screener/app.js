/* =========================================================================
   VISION UNIVERSE SCREENER — app.js

   Eigenstaendiges Vision-Universe-Produkt unter /screener/.
   Discover = Ideen finden · Screener = nach eigenen Regeln filtern.

   Zustand lebt in der URL (?view=…&f=…&sort=…), damit jeder Screen
   teilbar, reproduzierbar und mit Browser-Zurueck bedienbar ist. Bottom
   Sheets legen einen eigenen History-Eintrag an: "Zurueck" schliesst
   zuerst das Sheet, dann die Ansicht.
   ========================================================================= */
(function () {
  'use strict';
  /* Auf Englisch trifft die Suche auch die Übersetzung (assets/vu-lang.js). */
  function beide(s) { var L = window.VULang; return L && L.also ? L.also(s) : s; }
  var F = window.VUScreenerFields, Q = window.VUScreenerQuery, E = window.VUScreenerEngine,
    A = window.VUScreenerAdapters, St = window.VUScreenerStore, C = window.VUScreenerCharts;

  function safeStorage() { try { var k = '__sc'; localStorage.setItem(k, '1'); localStorage.removeItem(k); return localStorage; } catch (e) { return null; } }
  var storage = safeStorage();
  var store = St.create(storage);
  /* Z3: gespeicherte Screens im Konto (konto/saved-searches.js); ohne Anmeldung nur auf dem Gerät. */
  var SS = window.VUSavedSearches || null, acctState = null, acctSynced = false;
  var acct = { world: 'screener', list: function () { return store.screens().map(function (s) { return { id: s.id, name: s.name, query: s.query, acct: s.acct || null }; }); },
    link: store.link, unlink: store.unlink, add: store.addRemote };
  function acctMirror(sid) { if (SS) SS.saved(acct, sid).then(function (r) { if (r && r.ok === false && r.message) toast(r.message); }); }
  var adapter = A.create({});

  // Vision-Universe-Farbschema (dieselbe Einstellung wie Discover)
  var VD = window.VUDiscover = window.VUDiscover || {};
  if (VD.Theme && !VD.theme) {
    VD.theme = VD.Theme.create({ storage: storage, document: document });
    VD.theme.onChange(function () { document.dispatchEvent(new Event('vu-theme-change')); });
  }

  var PAGE = 25; /* Treffer in 25er-Schritten (Konzept FX05) */
  var state = { query: Q.empty(), view: 'start', tab: 'screens', screenId: null, stock: null, cmp: [], select: false, selected: [], shown: PAGE, error: null, loaded: false, preview: null, invalidLink: null, targetGroup: null };
  var cache = { key: null, result: null };
  var mqDesk = window.matchMedia('(min-width:1024px)');
  var root = document.getElementById('sc-root');

  // ------------------------------------------------------------ DOM-Helfer
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') e.className = v;
      else if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.slice(0, 2) === 'on' && typeof v === 'function') e.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') { for (var sk in v) { if (sk.slice(0, 2) === '--' && e.style.setProperty) e.style.setProperty(sk, v[sk]); else e.style[sk] = v[sk]; } }
      else e.setAttribute(k, v === true ? '' : v);
    }
    (Array.isArray(kids) ? kids : kids === undefined || kids === null ? [] : [kids]).forEach(function (c) {
      if (c === null || c === undefined || c === false) return;
      e.appendChild(typeof c === 'string' || typeof c === 'number' ? document.createTextNode(String(c)) : c);
    });
    return e;
  }
  var IC = {
    search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/>', globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>', chevdown: '<path d="m6 9 6 6 6-6"/>', plus: '<path d="M12 5v14M5 12h14"/>', x: '<path d="M6 6l12 12M18 6 6 18"/>',
    back: '<path d="m15 5-7 7 7 7"/>', next: '<path d="m9 5 7 7-7 7"/>', check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>', minus: '<path d="M6 12h12"/>',
    bookmark: '<path d="M7 4h10v17l-5-4-5 4z"/>', bookmarked: '<path d="M7 4h10v17l-5-4-5 4z" fill="currentColor"/>',
    share: '<path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>', sort: '<path d="M7 4v16M3 16l4 4 4-4M17 20V4M13 8l4-4 4 4"/>',
    cards: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="13" width="16" height="7" rx="2"/>', list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M9 4v16"/>', bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.8.8 1 1.5 1 2.5h6c0-1 .2-1.7 1-2.5A6 6 0 0 0 12 3z"/>',
    compare: '<rect x="3" y="5" width="8" height="14" rx="2"/><rect x="13" y="5" width="8" height="14" rx="2"/>', bell: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4zM10 21h4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>', filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z"/>',
    screen: '<path d="M4 5h16M7 12h10M10 19h4"/>', saved: '<path d="M5 4h14v16l-7-4-7 4z"/>', heart: '<path d="M20.8 8.5c0 4-4.4 7.6-8.8 11-4.4-3.4-8.8-7-8.8-11a5 5 0 0 1 8.8-3.1 5 5 0 0 1 8.8 3.1z"/>',
    hits: '<rect x="4" y="4" width="7" height="7" rx="1.5"/><rect x="13" y="4" width="7" height="7" rx="1.5"/><rect x="4" y="13" width="7" height="7" rx="1.5"/><rect x="13" y="13" width="7" height="7" rx="1.5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', reset: '<path d="M4 12a8 8 0 1 0 2.3-5.7M4 4v4h4"/>',
    building: '<path d="M4 21V5l8-2v18M12 8h8v13M8 8h.01M8 12h.01M8 16h.01M16 12h.01M16 16h.01M3 21h18"/>', size: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
    growth: '<path d="m3 17 6-6 4 4 8-8M15 7h6v6"/>', quality: '<path d="m12 3 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8-4.3-4.1 5.9-.9z"/>',
    balance: '<path d="M12 4v16M5 20h14M4 9l3-5 3 5a3 3 0 0 1-6 0zM14 9l3-5 3 5a3 3 0 0 1-6 0zM7 4h10"/>', valuation: '<path d="M12 2v20M17 6H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>',
    momentum: '<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>', dividend: '<circle cx="12" cy="12" r="9"/><path d="M12 7v10M15 9.5c-.5-1-1.6-1.5-3-1.5-1.7 0-3 .8-3 2s1.3 1.7 3 2 3 .8 3 2-1.3 2-3 2c-1.4 0-2.5-.5-3-1.5"/>', technical: '<path d="M3 3v18h18M7 15l4-4 3 3 6-6"/>', analysts: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0M17 11l2 2 4-4"/>',
    vu: '<circle cx="12" cy="12" r="9"/><path d="M8 9l4 7 4-7"/>', gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>', open: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>'
  };
  function icon(name, cls) { var s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'sc-i' + (cls ? ' ' + cls : '')); s.setAttribute('aria-hidden', 'true'); s.innerHTML = IC[name] || ''; return s; }
  function iconBtn(name, label, onclick, extra) { return h('button', Object.assign({ type: 'button', class: 'sc-icon-btn', 'aria-label': label, title: label, onclick: onclick }, extra || {}), icon(name)); }
  function nf(n) { return Number(n).toLocaleString('de-DE'); }
  function dateDe(iso) { if (!iso) return '–'; var d = new Date(iso.length === 10 ? iso + 'T12:00:00Z' : iso); return d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit', year: 'numeric' }); }
  function toast(msg) {
    var t = document.querySelector('.sc-toast') || document.body.appendChild(h('div', { class: 'sc-toast', role: 'status', 'aria-live': 'polite' }));
    t.textContent = msg; t.classList.add('is-on'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('is-on'); }, 2200);
  }
  /* Firmenlogo ueber den gemeinsamen Baustein (assets/vu-ui.js): Kuerzel, bis die Logo-Liste das Bild einsetzt. */
  function logo(sym, lg) {
    if (window.VUUI && window.VUUI.logo) { var t = document.createElement('template'); t.innerHTML = window.VUUI.logo(sym, { xl: !!lg }); return t.content.firstChild; }
    return h('span', { class: 'vu-logo-tile' + (lg ? ' vu-logo-tile--xl' : ''), 'aria-hidden': 'true' }, sym.replace(/[^A-Z0-9.]/g, '').slice(0, 5));
  }
  function signCls(v) { return v > 0 ? 'sc-up' : v < 0 ? 'sc-down' : 'sc-muted'; }
  function ds() { return adapter.dataset(); }
  /* Europa im Haupt-Screener (Owner 20.12.2026, screener/engine/adapters.js#mergeEurope): Zeilen mit rg = EUROPE führen zur
     Europa-Aktienseite (/discover/#/s/EUROPE/<securityId>), zeigen den Kurs in Euro (cur) mit „umgerechnet aus CHF“ (ou) und
     merken in der Europa-Liste von Discover (securityId; angemeldet zugleich im Konto über die instrumentId des Katalogs).
     US-Zeilen bleiben unverändert. */
  function euRowAt(i) { var d = ds(); return !!(d && d.cols.rg && d.cols.rg[i] === 'EUROPE'); }
  function euRow(sym) { var d = ds(), i = d && d.cols.rg ? d.indexOf(sym) : -1; return i >= 0 && d.cols.rg[i] === 'EUROPE' ? i : -1; }
  function stockHref(sym) { var i = euRow(sym); return i >= 0 ? '/discover/#/s/EUROPE/' + encodeURIComponent(ds().cols.eu[i]) : '/aktie/#/' + encodeURIComponent(sym); }
  /* Hinweis für Geldfilter, wenn europäische Aktien im Universum sind (adapters.js#mergeEurope, europe.compare). */
  function moneyCompareHint(eu) {
    var c = eu && eu.compare, rate = c && c.perUnit && c.perUnit.EUR;
    if (!(rate > 0)) return 'Europäische Aktien (Beträge in Euro) nehmen an diesem Filter nicht teil: kein Wechselkurs für den Vergleich in US-Dollar.';
    return 'Vergleich in US-Dollar: Beträge europäischer Aktien (Euro) werden dafür mit dem EZB-Referenzkurs' + (c.asOf ? ' vom ' + dateDe(c.asOf) : '') +
      ' umgerechnet (1 € = ' + rate.toLocaleString('de-DE', { minimumFractionDigits: 4, maximumFractionDigits: 4 }) + ' $). Angezeigt bleibt der Euro-Betrag.';
  }
  function priceText(i) { var d = ds(), t = F.format('price', d.value('price', i)); var c = d.cols.cur && d.cols.cur[i]; return !c || c === 'USD' ? t : t.replace(/\$$/, c === 'EUR' ? '€' : c); }
  function fxHint(i) { var d = ds(), o = d.cols.ou && d.cols.ou[i]; return o ? 'umgerechnet aus ' + (o === 'GBX' ? 'GBP' : o) : ''; }
  function euSub(i) { var d = ds(); return [d.value('exchange', i), fxHint(i)].filter(Boolean).join(' · '); }
  var EU_WATCH = 'vu.core.europe.watchlist.v1';
  var euWatch = {
    ids: function () { try { var v = JSON.parse(storage ? storage.getItem(EU_WATCH) || 'null' : 'null'); return v && v.region === 'EUROPE' && Array.isArray(v.securityIds) ? v.securityIds.slice() : []; } catch (e) { return []; } },
    has: function (id) { var W = window.VUWatchButton, i = ds().cols.eu.indexOf(id); return euWatch.ids().indexOf(id) >= 0 || !!(W && W.inAccount && i >= 0 && W.inAccount(ds().cols.ei[i])); },
    toggle: function (id) {
      var want = !euWatch.has(id), list = euWatch.ids().filter(function (x) { return x !== id; }), d = ds(), i = d.cols.eu.indexOf(id), W = window.VUWatchButton;
      if (want) list.unshift(id);
      /* Dasselbe Format wie core/europe-market-data.js#createWatchlist (save). */
      try { storage.setItem(EU_WATCH, JSON.stringify({ version: 'core-europe-contract-1.0.0', region: 'EUROPE', securityIds: list.slice(0, 500) })); } catch (e) { /* nur diese Sitzung */ }
      if (W && W.followListing && i >= 0) W.followListing({ instrumentId: d.cols.ei[i], ticker: d.symbol(i) }, want);
      return want;
    }
  };
  /* Vor dem vollen Universum traegt state.preview die Kopfdaten (adapter.loadMeta),
     damit die Startansicht sofort steht. Danach gilt allein adapter.info(). */
  function info() { return adapter.info() || state.preview; }
  /** Erste Bildansicht ohne Spalten: nur die Startansicht ohne Link-Zustand. */
  function previewing() { return !state.loaded && !!state.preview && state.view === 'start' && !state.stock && !state.invalidLink; }
  /** Aktionen, die Spalten brauchen, warten in der Vorschau auf das Universum
      (wie bisher: ohne Daten ist nichts davon bedienbar). Nur die letzte
      wartende Aktion laeuft. */
  var pendingAction = null;
  function needsData(fn) {
    return function () {
      if (ds()) return fn.apply(this, arguments);
      var self = this, args = arguments, act = function () { fn.apply(self, args); };
      pendingAction = act;
      adapter.load().then(function () { if (pendingAction === act) { pendingAction = null; if (ds() && !state.error) act(); } }, function () { if (pendingAction === act) pendingAction = null; });
    };
  }
  function fieldName(id) { var f = F.field(id); return f ? f.short || f.label : id; }

  // ------------------------------------------------------------ Bausteine (Redesign 2027, Klassen aus /assets/vu-ui.css)
  /* Die Bausteine werden hier mit h() gebaut (statt HTML-Text aus VUUI), damit
     Klicks direkt an den Knoten haengen und der Erstbild-Test ohne Browser laeuft. */
  function worldHud(id, size) {
    var s = h('span', { class: 'vu-hud sc-hud', style: { '--vu-hud': (size || 40) + 'px' }, 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24"><use href="/assets/product-icons.svg#' + id + '"></use></svg>';
    return s;
  }
  function glyphHud(name, size) { return h('span', { class: 'vu-hud sc-hud', style: { '--vu-hud': (size || 40) + 'px' }, 'aria-hidden': 'true' }, icon(name)); }
  function helpLine(text) { return h('div', { class: 'vu-help' }, [h('i', { 'aria-hidden': 'true', text: '?' }), h('span', { text: text })]); }
  var VERDICT_MARK = { strong: '▲', mid: '◆', weak: '▼', none: '○' };
  function verdictEl(kind, text) { return h('span', { class: 'vu-verdict vu-verdict--' + kind, 'data-verdict': kind }, [h('span', { 'aria-hidden': 'true', text: VERDICT_MARK[kind] }), ' ' + text]); }
  /** C07 Kursbewegung: Plus neongruene Pille ▲, Minus schwarze Pille ▼. */
  function chgEl(v, big) {
    if (v === null || v === undefined || !isFinite(v)) return h('span', { class: 'vu-chg vu-chg--flat' + (big ? ' vu-chg--big' : ''), text: '–' });
    var t = F.format('perf1d', Math.abs(v)).replace(/^[+−-]/, '');
    return h('span', { class: 'vu-chg' + (v < 0 ? ' vu-chg--down' : v === 0 ? ' vu-chg--flat' : '') + (big ? ' vu-chg--big' : '') }, [h('span', { 'aria-hidden': 'true', text: v > 0 ? '▲' : v < 0 ? '▼' : '◆' }), ' ' + t]);
  }
  function sectEl(title, link, onLink, help) {
    return h('div', { class: 'vu-sect' }, [h('h2', {}, [title, help ? helpBtn(title, help) : null]), link ? h('button', { class: 'sc-sect-link', type: 'button', onclick: onLink }, link) : null]);
  }
  /* App-Konzept 2 (Owner-Freigabe 14.11.2026): keine Modi. Tiefe öffnet sich per Tipp im Fenster; Gruppen, ODER und
     Ranking stehen auf der Seite, sobald ein Screen sie benutzt. „flach“ = eine UND-Liste, also der Satz. */
  function isFlat(q) { return q.groups.length === 1 && q.groups[0].op !== 'OR' && q.logic !== 'OR'; }
  /** „?“ (Baustein vu-q): Erklärsätze stehen einen Tipp entfernt im Fenster statt als Zeilen auf der Seite. */
  function helpBtn(title, lines) {
    return h('button', { class: 'vu-q sc-q', type: 'button', 'aria-label': 'Erklärung: ' + title, onclick: function (e) {
      e.stopPropagation(); e.preventDefault();
      var s = openSheet({ title: title }); s.body.append(h('div', { class: 'sc-helps' }, lines.map(helpLine)));
    } }, '?');
  }
  /** „Weiter“-Karte am Seitenende (Baustein vu-next), hier mit h() gebaut, damit der Klick am Knoten hängt. */
  function nextCard(o) {
    var a = h('a', Object.assign({ class: 'vu-next', href: o.href, onclick: o.onclick || null }, o.attrs || {}), [
      h('span', { class: 'vu-next__t' }, [h('span', { class: 'vu-ltag', text: o.eyebrow || 'Weiter' }), h('b', { text: o.title }), o.sub ? h('span', { text: o.sub }) : null]),
      h('i', { 'aria-hidden': 'true' }, icon('next'))]);
    return a;
  }
  function vuLogo(sym) { return h('span', { class: 'vu-logo-tile', 'aria-hidden': 'true', text: sym.replace(/[^A-Z0-9.]/g, '').slice(0, 5) }); }
  /** Live-Zahl, die erst mit dem vollen Universum feststeht (Vorschau: „…“). */
  function liveN(fn) {
    var v = null;
    if (ds()) { try { v = fn(); } catch (e) { v = null; } }
    return h('span', { class: 'sc-n sc-num', text: v === null || v === undefined ? '…' : nf(v) });
  }
  function countOf(q) { return adapter.screenSync(q, { limit: 0 }).total; }
  function queryOf(filters, mode) { var q = Q.empty({ mode: mode || 'simple' }); filters.forEach(function (f) { q = Q.addFilter(q, f).query; }); return q; }

  /* Sechs Perspektiven – dieselben Blickwinkel wie auf jeder Aktienseite. Die alten Gruppen
     (fields.js GROUPS) bleiben als Unterueberschriften. Zaehlung aus der Filterbibliothek. */
  var METHOD_IDS = ['stMethods', 'stV1', 'stStage', 'chartPattern', 'chartPatternOpen', 'chartPatternConfirmed', 'tiOutlook', 'tiStructure', 'tiElliottApplicable'];
  var PERSP = [
    { id: 'basis', label: 'Basis', sub: 'Branche, Land, Börse, Größe', glyph: 'globe', groups: ['company', 'size'] },
    { id: 'zahlen', label: 'Zahlen', sub: 'Wachstum, Marge, Bilanz, Dividende, Bewertung', world: 'fundamental', groups: ['growth', 'quality', 'balance', 'dividend', 'valuation'] },
    { id: 'faktoren', label: 'Faktoren', sub: 'Qualität, Momentum, Risiko je 0–100', world: 'quant', groups: ['vu'] },
    { id: 'chart', label: 'Chart', sub: 'Trend, 200-Tage-Linie, RSI, Kursstärke', world: 'technical', groups: ['momentum', 'technical', 'technicalWorld'] },
    { id: 'methoden', label: 'Methoden', pro: true, sub: 'Chartformationen, Chartbild, Wellen', world: 'supertrader', ids: METHOD_IDS },
    { id: 'investoren', label: 'Investoren', pro: true, sub: 'Analysten-Einstufungen, Profi-Käufe', world: 'hedgefonds', groups: ['analysts'],
      soon: [['Profi-Käufe (13F)', 'Käufe großer Fonds laut Quartalsmeldung']] }
  ];
  function perspOf(f) {
    if (METHOD_IDS.indexOf(f.id) >= 0) return PERSP[4];
    return PERSP.filter(function (p) { return p.groups && p.groups.indexOf(f.group) >= 0; })[0] || PERSP[0];
  }
  function perspById(id) { return PERSP.filter(function (p) { return p.id === id; })[0] || null; }
  function perspFields(p, mode) {
    var list = F.list(mode ? { mode: mode } : {}).filter(function (f) { return perspOf(f) === p; });
    var gi = function (f) { return p.groups ? p.groups.indexOf(f.group) : 0; };
    return list.map(function (f, k) { return [f, k]; }).sort(function (a, b) { return gi(a[0]) - gi(b[0]) || a[1] - b[1]; }).map(function (x) { return x[0]; });
  }
  function perspIcon(p, size) { return p.world ? worldHud(p.world, size) : glyphHud(p.glyph, size); }
  function perspRow(p, opts) {
    opts = opts || {};
    var n = perspFields(p).length;
    return h('button', { class: 'sc-prow', type: 'button', onclick: function () { if (opts.onPick) opts.onPick(p); else openLibrary({ persp: p.id }); } }, [perspIcon(p, 40),
      h('span', { class: 'sc-prow-main' }, [h('b', { text: p.label }), h('span', { text: p.sub })]),
      h('span', { class: 'sc-prow-n sc-num', text: String(n) }), icon('next')]);
  }
  /** Perspektiven als Leiste bis an den Rand: Symbol, Name, Zahl der Kriterien; hell markiert, wenn Regeln daraus aktiv sind.
      Davor die Suche über alle Kriterien, in „Screen bauen“ zusätzlich „+ Filter“. Jeder Tipp öffnet das Kriterien-Fenster. */
  function perspRail(opts) {
    opts = opts || {};
    var on = {};
    Q.filters(state.query).forEach(function (f) { var p = perspOf(F.field(f.field)); on[p.id] = (on[p.id] || 0) + 1; });
    var kids = [];
    if (opts.add) kids.push(h('button', { class: 'sc-ppill sc-addfilter', type: 'button', 'aria-label': 'Filter hinzufügen', onclick: function () { openLibrary(); } }, [icon('plus'), h('span', { text: 'Filter' })]));
    kids.push(h('button', { class: 'sc-ppill sc-pfind', type: 'button', 'aria-label': 'Kriterium suchen, z. B. ROIC, RSI, KGV …', title: 'Kriterium suchen', onclick: function () { openLibrary({ focus: true }); } }, icon('search')));
    PERSP.forEach(function (p) {
      var n = perspFields(p).length;
      kids.push(h('button', { class: 'sc-prow sc-ppill' + (on[p.id] ? ' is-on' : ''), type: 'button', 'data-persp': p.id, title: p.label + ': ' + n + ' Kriterien' + (on[p.id] ? ', ' + on[p.id] + ' aktiv' : ''),
        onclick: function () { openLibrary({ persp: p.id }); } }, [perspIcon(p, 26), h('b', { text: p.label }), h('small', { class: 'sc-num', text: on[p.id] ? on[p.id] + '/' + n : String(n) })]));
    });
    return h('div', { class: 'sc-plist sc-prail', role: 'group', 'aria-label': 'Kriterien nach Perspektive' }, kids);
  }

  /* Eigenschaften (Satz-Bauer) und fertige Ideen: eine Quelle, ein Wort = eine Regel (screener/engine/vocab.js). */
  var V = window.VUScreenerVocab, PROPS = V.PROPS, IDEAS = V.IDEAS, sameFilter = V.sameFilter, propOf = V.propOf;
  function ruleText(f) { var p = propOf(f); return p ? p.word : F.describeFilter(f, ds() ? ds().meta.dict : null); }
  /** Satz-Bauer: „Zeig mir Aktien, die …, … und ….“ mit neongruenen Luecken und „+ Bedingung“ (Prototyp #screener). */
  function sentence(q, opts) {
    opts = opts || {};
    var fs = Q.filters(q), kids = ['Zeig mir Aktien, die '];
    fs.forEach(function (f, k) {
      if (k) kids.push(k === fs.length - 1 ? ' und ' : ', ');
      kids.push(h('button', { class: 'sc-gap', type: 'button', 'aria-label': ruleText(f) + ' bearbeiten', onclick: needsData(function () { openDetail(f.field, { filter: f }); }) }, ruleText(f)));
    });
    if (fs.length) kids.push('.');
    else kids.push(h('button', { class: 'sc-gap is-empty', type: 'button', 'aria-label': 'Erste Bedingung wählen', onclick: function () { openLibrary(); } }, '…'));
    /* „+ Bedingung“ öffnet überall das Kriterien-Fenster (App-Konzept 2: Tiefe per Tipp). */
    kids.push(' ', h('button', { class: 'sc-gap is-add', type: 'button', 'aria-label': 'Bedingung hinzufügen', onclick: function () { openLibrary(); } }, '+ Bedingung'));
    return h('p', { class: 'sc-sentence' + (opts.small ? ' is-small' : '') + (opts.start ? ' sc-ak-sent' : '') + (fs.length > 3 ? ' is-long' : '') }, kids);
  }

  // ------------------------------------------------------------ URL-Zustand
  var VIEWS = ['start', 'build', 'results', 'saved', 'changes', 'compare', 'watchlist'];
  function readURL() {
    var p = new URLSearchParams(location.search);
    state.invalidLink = null;
    try { state.query = Q.fromParams(p); }
    catch (e) { state.query = Q.empty(); state.invalidLink = String(e.message || e); }
    var v = p.get('view');
    if (v === 'results' && p.get('ansicht') === 'tabelle') state.query.view = 'table';
    state.view = VIEWS.indexOf(v) >= 0 ? v : (Q.count(state.query) || state.query.mode === 'pro' ? 'build' : 'start');
    state.tab = p.get('tab') === 'watchlist' || state.view === 'watchlist' ? 'watchlist' : 'screens';
    if (state.view === 'watchlist') state.view = 'saved';
    state.screenId = p.get('screen') || null;
    state.stock = /^[A-Z0-9.\-]{1,12}$/.test(p.get('stock') || '') ? p.get('stock') : null;
    state.cmp = (p.get('cmp') || '').split(',').filter(function (s) { return /^[A-Z0-9.\-]{1,12}$/.test(s); }).slice(0, 4);
    /* Einstiege aus Quant (?p=faktoren) und Technical (?p=chart): Perspektive vorgewaehlt (Entscheidung 1). */
    state.persp = perspById(p.get('p') || '') ? p.get('p') : null;
  }
  function buildURL(over) {
    over = over || {};
    var q = over.query || state.query, view = over.view || state.view;
    var p = Q.toParams(q);
    if (view !== (Q.count(q) || q.mode === 'pro' ? 'build' : 'start')) p.set('view', view);
    if (view === 'results' && q.view === 'table') p.set('ansicht', 'tabelle'); /* view nennt die Seite, nicht die Darstellung der Treffer */
    var sid = over.screenId !== undefined ? over.screenId : state.screenId;
    if (sid) p.set('screen', sid);
    var cmp = over.cmp || state.cmp;
    var tab = over.tab || (over.view && over.view !== 'saved' ? 'screens' : state.tab);
    if (view === 'saved' && tab === 'watchlist') p.set('tab', 'watchlist');
    if (view === 'compare' && cmp.length) p.set('cmp', cmp.join(','));
    var s = p.toString();
    return location.pathname + (s ? '?' + s.replace(/%3A/g, ':').replace(/%2C/g, ',').replace(/%7E/g, '~') : '');
  }
  /** Zustand aendern, URL schreiben, neu zeichnen. */
  function go(over, opts) {
    opts = opts || {};
    closeAllSheets().then(function () {
      /* Kein Modus-Schalter mehr: „mode=pro“ in der Adresse beschreibt nur noch, dass der Screen Gruppen, ODER, Ranking oder
         ein Profi-Kriterium benutzt (Q.hasProOnly). Alte Links mit mode=pro öffnen weiter „Screen bauen“. */
      if (over.query) { state.query = over.query; state.query.mode = Q.hasProOnly(state.query) ? 'pro' : 'simple'; }
      if (over.view) state.view = over.view;
      if (over.screenId !== undefined) state.screenId = over.screenId;
      if (over.cmp) state.cmp = over.cmp;
      if (over.tab) state.tab = over.tab; else if (over.view && over.view !== 'saved') state.tab = 'screens';
      if (over.view || over.query) state.shown = PAGE;
      var url = buildURL();
      if (url !== location.pathname + location.search) history[opts.replace ? 'replaceState' : 'pushState']({ sc: 1 }, '', url);
      render({ keepScroll: opts.keepScroll });
    });
  }

  // ------------------------------------------------------------ Auswertung
  function result() {
    var d = ds(); if (!d) return null;
    var key = Q.key(state.query) + '|' + state.query.sort.field + state.query.sort.dir;
    if (cache.key === key) return cache.result;
    cache.key = key; cache.result = adapter.screenSync(state.query);
    return cache.result;
  }
  function screenLabel(q) {
    var fs = Q.filters(q);
    if (!fs.length) return 'Gesamtes Universum';
    return fs.slice(0, 3).map(function (f) { return F.describeFilter(f); }).join(' · ') + (fs.length > 3 ? ' +' + (fs.length - 3) : '');
  }
  function rememberRun(r) {
    if (!Q.count(state.query)) return;
    clearTimeout(rememberRun._t);
    rememberRun._t = setTimeout(function () {
      store.remember({ key: Q.key(state.query), params: Q.toParams(state.query).toString(), label: screenLabel(state.query), count: r.total, filters: Q.count(state.query), screenId: state.screenId });
      var s = state.screenId && store.get(state.screenId);
      if (s && Q.key(s.query) === Q.key(state.query)) store.recordRun(s.id, { asOf: info().asOf, count: r.total, symbols: r.order.map(function (i) { return ds().symbol(i); }) });
    }, 600);
  }

  // ------------------------------------------------------------ Sheets
  var sheets = [], ignorePop = 0, popWaiters = [];
  function openSheet(opts) {
    var scrim = h('div', { class: 'sc-scrim', onclick: function () { closeTop(); } });
    var titleId = 'sc-sh-' + Date.now().toString(36);
    var sheet = h('div', { class: 'sc-sheet' + (opts.full ? ' is-full' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' });
    var head = h('div', { class: 'sc-sheet-head' }, [opts.back ? iconBtn('back', 'Zurück', function () { closeTop(); }) : null, h('h2', { id: titleId, text: opts.title || '' }), opts.headExtra || null, iconBtn('x', 'Schließen', function () { closeTop(); })]);
    var body = h('div', { class: 'sc-sheet-body' });
    sheet.append(h('div', { class: 'sc-sheet-grab', 'aria-hidden': 'true' }), head, body);
    var foot = null;
    if (opts.foot) { foot = h('div', { class: 'sc-sheet-foot' }); sheet.append(foot); }
    document.body.append(scrim, sheet);
    document.body.classList.add('sc-locked');
    var entry = { sheet: sheet, scrim: scrim, body: body, foot: foot, head: head, prevFocus: document.activeElement, onClose: opts.onClose };
    sheets.push(entry);
    history.pushState({ sc: 1, sheet: sheets.length }, '', location.href);
    requestAnimationFrame(function () { scrim.classList.add('is-open'); sheet.classList.add('is-open'); });
    sheet.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { e.stopPropagation(); closeTop(); }
      if (e.key === 'Tab') {
        var nodes = [].slice.call(sheet.querySelectorAll('button:not([disabled]),a[href],input,select,textarea,[tabindex="0"]')).filter(function (n) { return n.offsetParent !== null; });
        if (!nodes.length) return;
        if (e.shiftKey && document.activeElement === nodes[0]) { e.preventDefault(); nodes[nodes.length - 1].focus(); }
        else if (!e.shiftKey && document.activeElement === nodes[nodes.length - 1]) { e.preventDefault(); nodes[0].focus(); }
      }
    });
    // Wischen nach unten schliesst (Griff und Kopf)
    var y0 = null;
    [head, sheet.firstChild].forEach(function (n) {
      n.addEventListener('touchstart', function (e) { y0 = e.touches[0].clientY; }, { passive: true });
      n.addEventListener('touchmove', function (e) { if (y0 === null) return; var dy = e.touches[0].clientY - y0; if (dy > 0) sheet.style.transform = (window.innerWidth >= 761 ? '' : 'translateY(' + dy + 'px)'); }, { passive: true });
      n.addEventListener('touchend', function (e) { var dy = (e.changedTouches[0].clientY - (y0 || 0)); sheet.style.transform = ''; y0 = null; if (dy > 90) closeTop(); });
    });
    setTimeout(function () { (opts.focus ? sheet.querySelector(opts.focus) : sheet).focus({ preventScroll: true }); }, 60);
    return entry;
  }
  function removeSheet(entry) {
    entry.sheet.classList.remove('is-open'); entry.scrim.classList.remove('is-open');
    setTimeout(function () { entry.sheet.remove(); entry.scrim.remove(); }, 320);
    if (!sheets.length) document.body.classList.remove('sc-locked');
    if (entry.onClose) entry.onClose();
    if (entry.prevFocus && entry.prevFocus.focus && document.contains(entry.prevFocus)) entry.prevFocus.focus({ preventScroll: true });
  }
  function closeTop() { if (!sheets.length) return Promise.resolve(); return backN(1); }
  function closeAllSheets() { return sheets.length ? backN(sheets.length) : Promise.resolve(); }
  function backN(n) {
    for (var i = 0; i < n; i++) removeSheet(sheets.pop());
    return new Promise(function (resolve) {
      ignorePop++;
      var done = false, fin = function () { if (!done) { done = true; resolve(); } };
      popWaiters.push(fin);
      history.go(-n);
      setTimeout(function () { if (!done) { ignorePop = Math.max(0, ignorePop - 1); popWaiters = popWaiters.filter(function (w) { return w !== fin; }); fin(); } }, 400);
    });
  }
  window.addEventListener('popstate', function (e) {
    if (ignorePop) { ignorePop--; var w = popWaiters.shift(); if (w) w(); return; }
    var depth = (e.state && e.state.sheet) || 0;
    if (sheets.length > depth) { while (sheets.length > depth) removeSheet(sheets.pop()); return; }
    readURL(); render();
  });

  // ------------------------------------------------------------ Rahmen
  /* Navigation: die gemeinsame Produkt-Leiste der Vision-Universe-Shell
     (Screener | Filter | Treffer | Gespeichert | ☰, Redesign 11/2026: die Watchlist ist ein
     Reiter unter Gespeichert). Der Screener meldet
     ihr den aktiven Bereich, die Trefferzahl und Ziele, die den Screen in
     der URL behalten; Klicks auf die Leiste bleiben In-App-Navigation. */
  var DOCK_VIEW = { screener: 'start', filter: 'build', treffer: 'results', gespeichert: 'saved' };
  function dockView(id) { return DOCK_VIEW[id]; }
  function syncDock() {
    if (!window.VUNavigation) return;
    var r = ds() ? result() : null;
    var cur = { start: 'screener', build: 'filter', results: 'treffer', compare: 'treffer', saved: 'gespeichert', changes: 'gespeichert', watchlist: 'gespeichert' }[state.view] || null;
    var hrefs = {};
    Object.keys(DOCK_VIEW).forEach(function (id) { hrefs[id] = buildURL({ view: dockView(id) }); });
    window.VUNavigation.dock({ active: cur, hrefs: hrefs, badges: { treffer: r && Q.count(state.query) ? r.total : null } });
  }
  document.addEventListener('vu-dock-navigate', function (e) {
    if (!e.detail || e.detail.product !== 'screener' || !DOCK_VIEW[e.detail.id]) return;
    e.preventDefault(); go({ view: dockView(e.detail.id) }); window.scrollTo(0, 0);
  });
  function subHead(title, back) {
    return h('div', { class: 'sc-subhead' }, [h('button', { class: 'vu-round', type: 'button', 'aria-label': 'Zurück', title: 'Zurück', onclick: back }, icon('back')), h('h1', { text: title })]);
  }

  // ------------------------------------------------------------ Render
  function render(opts) {
    opts = opts || {};
    var y = window.scrollY;
    var main = h('main', { id: 'sc-main', class: 'sc-app', tabindex: '-1' });
    var frag = [main];
    tabsMode(state.view === 'start');
    if (!state.loaded && !previewing()) { main.append(loadingView()); root.replaceChildren.apply(root, frag); return; }
    if (state.error) { main.append(errorView()); root.replaceChildren.apply(root, frag); return; }
    document.title = ({ start: 'Screener', build: 'Screen bauen', results: 'Treffer', saved: 'Gespeicherte Screens', changes: 'Veränderungen', compare: 'Vergleich', watchlist: 'Watchlist' })[state.view] + ' — Vision Universe® Screener';
    var views = { start: viewStart, build: viewBuild, results: viewResults, saved: viewSaved, changes: viewChanges, compare: viewCompare, watchlist: viewSaved };
    if (mqDesk.matches && (state.view === 'build' || state.view === 'results')) viewDesktopWorkspace(main);
    else views[state.view](main);
    main.append(footer());
    if (state.view === 'build' && !mqDesk.matches) frag.push(stickyCta());
    if (state.select && state.selected.length) frag.push(compareBar());
    root.replaceChildren.apply(root, frag);
    syncDock();
    if (opts.keepScroll) window.scrollTo(0, y);
    if (state.stock && !sheets.some(function (s) { return s.stock; })) setTimeout(function () { openQuick(state.stock, { fromUrl: true }); }, 0);
  }
  /** „Suchen“ trägt seine Reiter im Inhalt (<html data-vu-tabs="inhalt">); die übrigen Ansichten zeigen die Reiter des Rahmens. */
  function tabsMode(on) { var hd = document.documentElement; if (!hd || !hd.setAttribute) return; if (on) hd.setAttribute('data-vu-tabs', 'inhalt'); else if (hd.getAttribute('data-vu-tabs') === 'inhalt') hd.removeAttribute('data-vu-tabs'); }
  mqDesk.addEventListener('change', function () { render({ keepScroll: true }); });
  document.addEventListener('vu-theme-change', function () { /* Farben haengen an CSS-Tokens */ });

  function loadingView() {
    return h('div', {}, [h('h1', { class: 'sc-sr', text: 'Screener' }), h('div', { class: 'sc-hero2 sc-hero2--skel' }, [h('div', { class: 'sc-skel', style: { height: '12px', width: '140px' } }), h('div', { class: 'sc-skel', style: { height: '64px', width: '86%', margin: '14px 0' } }), h('div', { class: 'sc-skel', style: { height: '84px' } })]), h('p', { class: 'sc-sr', role: 'status', text: 'Aktienuniversum wird geladen …' })]);
  }
  function errorView() {
    return h('div', {}, [h('h1', { class: 'sc-sr', text: 'Screener' }), h('div', { class: 'sc-state sc-card', style: { marginTop: '14px' } }, [h('h3', { text: 'Screener-Daten nicht verfügbar' }),
      h('p', { text: 'Das Aktienuniversum konnte nicht geladen werden. Es werden keine Ersatzdaten gezeigt. ' + (state.error === 'HTTP_404' ? 'Der aktuelle Datenstand wurde noch nicht veröffentlicht.' : 'Bitte prüfe deine Verbindung.') }),
      h('button', { class: 'sc-btn sc-btn-primary', type: 'button', onclick: boot }, 'Erneut versuchen')])]);
  }
  function footer() {
    var i = info(); if (!i) return null;
    /* VU3: Universum, Datenstand und Quellen gebuendelt in „Daten & Methodik“; sichtbar bleibt nur die Einordnung. */
    return h('footer', { class: 'sc-foot' }, [
      window.VUNavigation && window.VUNavigation.openHinweise ? h('p', { class: 'sc-ak-end' }, h('button', { class: 'sc-ak-lk', type: 'button', onclick: function () { window.VUNavigation.openHinweise(); } }, 'Daten & Hinweise')) : null,
      h('details', { class: 'vu-dm sc-dm' }, [h('summary', {}, ['Daten & Methodik ', h('small', { text: 'Stand ' + dateDe(i.asOf) })]),
        h('p', { text: 'Universum: ' + nf(i.count) + ' ' + i.universeLabel + ' · Kurse Stand ' + dateDe(i.asOf) + ' · Fundamentaldaten Unternehmensmeldungen bis ' + dateDe(i.fundamentalsAsOf) + '.' + (i.europe ? ' Dazu ' + nf(i.europe.count) + ' europäische Aktien aus Discover Europa (Kurse Stand ' + dateDe(i.europe.asOf) + ', in Euro umgerechnet). Für europäische Aktien gelten auch die Quant-Faktoren, die Technik-Kennzahlen auf Schlusskursen (RSI, gleitende Durchschnitte, MACD, Bollinger), relative Stärke gegen den DAX sowie Chartbild-Ausblick, Kursstruktur und Elliott-Klarheit; Kennzahlen aus Volumen oder Tageshoch und -tief sowie Supertrader führen Europa nicht.' : '') }),
        h('p', { text: 'Branchen aus SIC-Codes (kein GICS). Fehlt ein Wert, erfüllt die Aktie das Kriterium nicht. Match = gewichteter Durchschnitt der Perzentile im Gesamtuniversum.' }),
        h('button', { class: 'sc-link', type: 'button', onclick: function () { openUniverseInfo(); } }, 'Universum und Plausibilitätsprüfung')]),
      h('p', { class: 'sc-legal', text: 'Filter und Übereinstimmung beschreiben Kennzahlen – kein Anlageurteil und keine Kaufempfehlung.' })]);
  }

  // ------------------------------------------------------------ START (App-Konzept 2, Prototyp #screener)
  /* Bildschirm „Suchen“ wie im freigegebenen Prototyp (Owner 14./15.11.2026): Reiter im Inhalt, Satz-Kachel mit
     neongrünen Lücken, Modul-Reiter, Trefferzahl groß mit „Melden“/„Speichern“, die ersten fünf Treffer, „Treffer swipen“ /
     „Als Tabelle“, Schiene „Fertige Suchen“, „Daten & Hinweise“. Alle Zahlen aus der Engine (adapter.screenSync). */
  var START_PERSP = ['zahlen', 'chart', 'investoren', 'faktoren', 'methoden', 'basis'];
  var WORLD_LABEL = { fundamental: 'Fundamental', technical: 'Technical', quant: 'Quant', supertrader: 'Supertrader', hedgefonds: 'Hedgefonds', discover: 'Discover' };
  /** Reiter im Inhalt (Prototyp tabs2): Suchen · Fertige Suchen · Gespeichert · Vergleichen. */
  function startTabs() {
    var nav = h('nav', { class: 'sc-ak-tabs', 'aria-label': 'Screener-Bereiche' });
    [['Suchen', null], ['Fertige Suchen', 'fertig'], ['Gespeichert', 'saved'], ['Vergleichen', 'compare']].forEach(function (t, k) {
      var href = t[1] === 'fertig' ? '#sc-f' : t[1] ? buildURL({ view: t[1], query: Q.empty(), screenId: null }) : buildURL({ view: 'start' });
      nav.append(h('a', { class: 'sc-ak-tab' + (k ? '' : ' is-on'), href: href, 'aria-current': k ? null : 'page', onclick: function (e) {
        e.preventDefault();
        if (t[1] === 'fertig') { var n = document.getElementById('sc-f'); if (n) window.scrollTo({ top: Math.max(0, n.getBoundingClientRect().top + window.scrollY - nav.getBoundingClientRect().bottom - 4), behavior: 'smooth' }); return; }
        if (t[1]) { go({ view: t[1] }); window.scrollTo(0, 0); } else window.scrollTo({ top: 0, behavior: 'smooth' });
      } }, t[0]));
    });
    return nav;
  }
  /** Modul-Reiter unter dem Satz: je Perspektive Symbol, Name und Zahl aktiver Bedingungen („Zahlen · 1“). */
  function startPersp() {
    var on = {};
    Q.filters(state.query).forEach(function (f) { var d = F.field(f.field); if (!d) return; var p = perspOf(d); on[p.id] = (on[p.id] || 0) + 1; });
    return h('div', { class: 'sc-plist sc-ak-mods', role: 'group', 'aria-label': 'Bedingungen nach Modul' }, START_PERSP.map(function (id) {
      var p = perspById(id), n = perspFields(p).length;
      return h('button', { class: 'sc-prow sc-ak-mod' + (on[id] ? ' is-on' : ''), type: 'button', 'data-persp': id, title: p.label + ': ' + n + ' Kriterien' + (on[id] ? ', ' + on[id] + ' aktiv' : ''),
        onclick: function () { openLibrary({ persp: id }); } }, [p.world ? worldIcon(p.world) : icon(p.glyph), h('b', { text: p.label }), on[id] ? ' · ' + on[id] : null]);
    }));
  }
  function worldIcon(id) {
    var s = h('span', { class: 'sc-ak-ic', 'aria-hidden': 'true' });
    s.innerHTML = '<svg viewBox="0 0 24 24"><use href="/assets/product-icons.svg#' + id + '"></use></svg>';
    return s;
  }
  /** Zweite Zeile eines Treffers: die gesuchten Kennzahlen mit ihrem Wert („Nettomarge 23,1 % · KGV 18,2“), sonst was die Firma macht. */
  function hitSub(i) {
    var d = ds(), parts = [];
    Q.filters(state.query).forEach(function (f) {
      var def = F.field(f.field); if (!def || def.kind !== 'number' || parts.length >= 3) return;
      parts.push((euRowAt(i) ? shortField(def.id).replace('$', '€') : shortField(def.id)) + ' ' + (def.unit === 'usd' && euRowAt(i) ? d.text(def.id, i) : F.format(def, d.value(def.id, i))));
    });
    return parts.length ? parts.join(' · ') : subLine(i);
  }
  /** Eine Trefferzeile (Prototyp .row): Logo, Name, Kennzahlen, Tagesbewegung als Pille. Öffnet die Aktien-Vorschau des Rahmens. */
  function akRow(i) {
    var d = ds(), sym = d.symbol(i), nm = shortName(d.name(i));
    var eu = euRow(sym) >= 0;
    return h('a', { class: 'sc-ak-row sc-ak-hit', href: stockHref(sym), 'data-vu-stock': eu ? d.cols.eu[i] : sym, 'data-vu-stock-name': nm, 'data-vu-stock-region': eu ? 'EUROPE' : null, 'data-vu-stock-logo': eu ? sym : null }, [logo(sym),
      h('span', { class: 'sc-ak-rowt' }, [h('b', { text: nm }), h('span', { text: hitSub(i) })]), chgEl(d.value('perf1d', i))]);
  }
  /** Fertige Suche als Kachel (Prototyp: Symbol, Trefferzahl groß, Titel, Modul · Art). */
  function fsTile(it) {
    var q = queryOf(it.fs);
    return h('button', { class: 'sc-ak-fs', type: 'button', 'data-idea': it.id, onclick: needsData(function () { go({ query: queryOf(it.fs), view: 'start', screenId: null }); window.scrollTo(0, 0); }) }, [
      h('span', { class: 'sc-ak-hud', 'aria-hidden': 'true' }, it.world ? worldIcon(it.world) : icon(it.glyph)),
      h('span', { class: 'sc-ak-fsn' }, liveN(function () { return countOf(q); })),
      h('b', { text: it.title }), h('small', { text: (WORLD_LABEL[it.world] ? WORLD_LABEL[it.world] + ' · ' : '') + it.sub })]);
  }
  var asTable = needsData(function () { var nq = Q.clone(state.query); nq.view = 'table'; go({ query: nq, view: 'results' }); window.scrollTo(0, 0); });
  /** Verbindung zum Strategie-Labor: Themen der aktiven Filter als Faktoren, nur wenn der Filter in die Richtung des Faktors
      zeigt (KGV höchstens, ROE mindestens). Grenzwerte gehen nicht mit; das sagt die Zielseite. */
  var LAB = { growth: 'growth', quality: 'quality', valuation: 'value', momentum: 'momentum', dividend: 'dividend' };
  var LAB_SHORT = { perf1d: 1, perf1w: 1, perf1m: 1 };
  var LAB_PROFIT = { netMargin: 1, fcfMargin: 1, operatingMargin: 1 };
  function labHref(q) {
    var on = [];
    Q.filters(q).forEach(function (f) {
      var d = F.field(f.field), to = d && (LAB_PROFIT[d.id] ? 'profitability' : LAB[d.group]), up = f.op === 'gt' || f.op === 'gte', down = f.op === 'lt' || f.op === 'lte';
      if (!to || LAB_SHORT[d.id] || d.kind !== 'number' || !d.better || (d.better > 0 ? !up : !down)) return;
      if (on.indexOf(to) < 0) on.push(to);
    });
    return on.length ? '/quant/labor/#f=' + on.join('.') + '&von=screener' : null;
  }
  function viewStart(main) {
    var i = info(), q = state.query, fs = Q.filters(q), saved = state.screenId && store.get(state.screenId);
    main.classList.add('sc-ak');
    main.append(h('h1', { class: 'sc-sr', text: 'Screener' + (saved ? ': ' + saved.name : '') }), startTabs());
    if (state.invalidLink) main.append(h('div', { class: 'sc-ak-px' }, invalidNotice()));
    /* Satz-Kachel: „In einem Satz · N Kriterien“, der Satz mit Lücken und „+ Bedingung“; ohne Bedingung die fünf häufigsten Ergänzungen mit Trefferzahl. */
    var tile = h('section', { class: 'sc-ak-tile sc-ak-senttile', 'aria-label': 'Was suchst du?' }, [h('p', { class: 'sc-ak-eb', text: 'In einem Satz · ' + F.FIELDS.length + ' Kriterien' }), sentence(q, { start: true })]);
    if (!fs.length) tile.append(h('div', { class: 'sc-satz-c', role: 'list', 'aria-label': 'Ergänzungen' }, PROPS.slice(0, 5).map(function (p) {
      return h('button', { class: 'sc-satz-o', type: 'button', role: 'listitem', 'data-prop': p.id, onclick: needsData(function () { openDetail(p.f.field, { draft: p.f, toResults: true }); }) }, [p.word, ' ', liveN(function () { return countOf(queryOf([p.f])); })]);
    })));
    main.append(h('div', { class: 'sc-ak-px' }, tile), startPersp());
    /* Trefferzahl groß; ohne Bedingung das ganze Universum (aus der Kopfdatei, steht sofort). */
    var count = fs.length ? h('p', { class: 'sc-ak-n' }, [liveN(function () { return result().total; }), ' ', h('b', { text: 'Treffer' })])
      : h('p', { class: 'sc-ak-n sc-universe' }, [h('strong', { class: 'sc-num', text: nf(i.count) }), ' ', h('b', { text: 'US-Aktien' })]);
    /* Europa (adapters.js#mergeEurope): eigene kleine Zeile unter der großen Zahl, damit sie auf schmalen Bildschirmen nicht überläuft. */
    if (!fs.length && i.europe) count = h('div', {}, [count, h('p', { class: 'sc-note sc-universe-eu', text: '+ ' + nf(i.europe.count) + ' europäische Aktien (Kurse in Euro)' })]);
    main.append(h('div', { class: 'sc-ak-px sc-ak-counthead' }, [count, fs.length ? h('div', { class: 'sc-ak-pills' }, [
      h('button', { class: 'sc-ak-pill', type: 'button', 'aria-haspopup': 'dialog', onclick: needsData(function () { var sv = state.screenId && store.get(state.screenId); if (!sv) { openSave(); toast('Erst speichern, dann melden'); return; } var sh = openSheet({ title: sv.name }); sh.body.append(notifyCard(sv)); }) }, [icon('bell'), 'Melden']),
      h('button', { class: 'sc-ak-pill sc-save', type: 'button', 'aria-haspopup': 'dialog', onclick: needsData(openSave) }, saved ? 'Gespeichert' : 'Speichern')]) : null]));
    /* Die ersten fünf Treffer (Reihenfolge der Engine, ohne Sortierung nach Börsenwert). Bis das volle Universum da ist, bleibt der Block leer. */
    var list = h('div', { class: 'sc-ak-px sc-ak-live' });
    if (ds()) {
      var r = result();
      /* Zwei Aktiengattungen derselben Firma (z. B. GOOGL/GOOG) zeigt die Kurzliste nur einmal; die Trefferzahl bleibt unverändert. */
      var seen = {}, top = [];
      for (var k = 0; k < r.order.length && top.length < 5; k++) { var nm = shortName(ds().name(r.order[k])); if (!seen[nm]) { seen[nm] = 1; top.push(r.order[k]); } }
      if (r.total) list.append(h('div', { class: 'sc-ak-tile sc-ak-list' }, top.map(akRow)));
      else list.append(h('div', { class: 'sc-ak-tile sc-ak-none' }, [h('b', { text: 'Keine Treffer' }), h('span', { text: 'Diese Mischung hat heute keine Aktie. Tippe eine Lücke an, um sie zu ändern.' })]));
    }
    main.append(list);
    var lab = fs.length ? labHref(q) : null;
    main.append(h('div', { class: 'sc-ak-px sc-ak-acts' }, [
      h('button', { class: 'sc-ak-btn', type: 'button', onclick: needsData(function () { var r = result(); if (r.total) openPeek(ds().symbol(r.order[0]), { swipe: true }); else toast('Keine Treffer'); }) }, 'Treffer swipen'),
      h('a', { class: 'sc-ak-btn is-ol', href: buildURL({ view: 'results', query: Object.assign(Q.clone(q), { view: 'table' }) }), onclick: function (e) { e.preventDefault(); asTable(); } }, 'Als Tabelle')]));
    if (lab) main.append(h('div', { class: 'sc-ak-px' }, h('div', { class: 'sc-ak-tile sc-ak-list sc-ak-more' }, h('a', { class: 'sc-ak-row', href: lab, 'data-lab-link': '' }, [h('span', { class: 'sc-ak-hud', 'aria-hidden': 'true' }, icon('filter')),
      h('span', { class: 'sc-ak-rowt' }, [h('b', { text: 'Im Labor testen' }), h('span', { text: 'Themen deiner Suche gewichten und als Rangliste sehen' })]), icon('next')]))));
    main.append(h('div', { class: 'sc-ak-sh', id: 'sc-f' }, [h('h2', { text: 'Fertige Suchen' }), h('span', { text: 'aus allen Modulen ›' })]),
      h('div', { class: 'sc-ak-rail', role: 'list', 'aria-label': 'Fertige Suchen' }, IDEAS.map(function (it) { var b = fsTile(it); b.setAttribute('role', 'listitem'); return b; })));
    /* Was die frühere Startseite zusätzlich zeigte: eigener Screen (Gruppen, Gewichte, Ranking) und Europa – als Zeilen im Design des Prototyps. */
    main.append(h('div', { class: 'sc-ak-sh' }, [h('h2', { text: 'Mehr im Screener' })]),
      h('div', { class: 'sc-ak-px' }, h('div', { class: 'sc-ak-tile sc-ak-list sc-ak-more' }, [
        h('a', { class: 'sc-ak-row sc-ak-build', href: buildURL({ view: 'build' }), onclick: function (e) { e.preventDefault(); go({ view: 'build' }); window.scrollTo(0, 0); } }, [h('span', { class: 'sc-ak-hud', 'aria-hidden': 'true' }, icon('filter')),
          h('span', { class: 'sc-ak-rowt' }, [h('b', { text: 'Screen bauen' }), h('span', { text: 'Gruppen, Verknüpfung, Ranking, alle Kriterien' })]), icon('next')]),
        h('a', { class: 'sc-ak-row', href: '/screener/europa/', 'data-europe-link': '' }, [h('span', { class: 'sc-ak-hud', 'aria-hidden': 'true' }, icon('globe')),
          h('span', { class: 'sc-ak-rowt' }, [h('b', { text: 'Europäische Aktien' }), h('span', { text: 'Kursveränderung, 52-Wochen-Hoch, 50-Tage-Linie' })]), icon('next')])])));
  }
  /** Eine fertige Idee als Kachel: Symbol, Trefferzahl gross (live), Titel, Regel, Logos der ersten Treffer. */
  function ideaTile(it) {
    var q = queryOf(it.fs);
    /* Logos der ersten Treffer: Kacheln ohne Text (das Bild setzt assets/vu-ui.js ein), damit die Vorschau aus der Kopfdatei
       und die Ansicht mit dem vollen Universum denselben Text tragen (screener/tests/first-paint.test.mjs). */
    var logos = h('span', { class: 'sc-idea-logos', 'aria-hidden': 'true' });
    if (ds()) { try { adapter.screenSync(q, { limit: 4 }).order.slice(0, 4).forEach(function (i) { var t = ds().symbol(i); if (window.VUUI && window.VUUI.logo) window.VUUI.logo(t); logos.append(h('span', { class: 'vu-logo-tile', 'data-t': t })); }); } catch (e) { /* ohne Logos */ } }
    return h('button', { class: 'sc-idea sc-idc' + (it.lime ? ' is-lime' : ''), type: 'button', 'data-idea': it.id, onclick: needsData(function () { go({ query: queryOf(it.fs), view: 'results', screenId: null }); window.scrollTo(0, 0); }) }, [
      it.world ? worldHud(it.world, 36) : glyphHud(it.glyph, 36),
      h('span', { class: 'sc-idea-n' }, [liveN(function () { return countOf(q); }), h('small', { text: ' Treffer' })]),
      h('b', { text: it.title }), h('small', { text: it.sub }), logos]);
  }
  function ideasGrid(list) { return h('div', { class: 'sc-rail is-all sc-ideas' }, list.map(ideaTile)); }
  /** Aktive Regeln als neongruene Chips (Tippen bearbeitet, × entfernt). */
  function ruleChips(fs, opts) {
    opts = opts || {};
    var dict = ds() ? ds().meta.dict : null;
    var kids = fs.map(function (f) {
      var def = F.field(f.field), label = def && def.kind === 'number' ? shortField(f.field) + ' ' + condText(f) : F.describeFilter(f, dict);
      return h('span', { class: 'sc-rchip', role: 'listitem' }, [h('button', { class: 'sc-mini-chip', type: 'button', onclick: needsData(function () { openDetail(f.field, { filter: f }); }) }, label),
        opts.remove === false ? null : h('button', { class: 'sc-rchip-x', type: 'button', 'aria-label': F.describeFilter(f) + ' entfernen', onclick: function () { go({ query: Q.removeFilter(state.query, f.id) }, { keepScroll: true }); toast('Regel entfernt'); } }, '×')]);
    });
    if (opts.add) kids.push(h('span', { class: 'sc-rchip-add', role: 'listitem' }, h('button', { class: 'sc-mini-chip is-add', type: 'button', onclick: function () { openLibrary(); }, 'aria-label': 'Filter hinzufügen' }, '+ Filter')));
    return h('div', { class: 'sc-filterline', role: 'list', 'aria-label': 'Aktive Filter' }, kids);
  }
  function lockShort(f) { return f.id === 'quantScore' ? 'hier noch kein Filter' : f.source === 'estimates' ? 'keine lizenzierte Quelle' : f.source === 'factor' ? 'keine Methodik' : 'Daten folgen'; }
  function lockedCard() {
    var ids = ['quantScore', 'analystConsensus', 'forwardPe'];
    return h('div', { class: 'vu-box sc-locked-card' }, ids.map(function (id) { var f = F.field(id); return h('div', { class: 'sc-kvrow' }, [h('b', { text: f.label }), verdictEl('none', lockShort(f))]); }));
  }
  /** Filterauswahl nach Bereich: Start, „Screen bauen“ ohne Filter und Desktop-Arbeitsbereich. */
  function criteriaSection(title, opts) {
    opts = opts || {};
    return h('section', { class: 'sc-section sc-criteria' + (opts.focus ? ' is-focus' : ''), 'aria-label': title }, [h('div', { class: 'sc-section-head' }, [h('h2', { text: title }), opts.side || null]),
      h('div', { class: 'sc-plist' }, PERSP.map(function (p) { return perspRow(p); }))]);
  }
  var openUniverseInfo = needsData(function () {
    var i = info(), m = ds().meta, s = openSheet({ title: 'Das Universum' });
    var withheld = (m.sanitized && (m.sanitized.FOREIGN_FILER || 0) + (m.sanitized.NON_USD_REPORTING || 0) + (m.sanitized.IMPLAUSIBLE_SHARE_BASIS || 0)) || 0;
    s.body.append(h('p', { class: 'sc-field-desc', text: nf(i.count) + ' US-Stammaktien an ihrer Primärbörse. ETFs, separate Aktiengattungen und Titel in Prüfung sind nicht enthalten.' }),
      kv([['Kurse', 'Tagesschluss ' + dateDe(i.asOf)], ['Fundamentaldaten', 'Unternehmensmeldungen bis ' + dateDe(i.fundamentalsAsOf)], ['Branchen', 'SIC-Code (kein GICS)'], ['Quant-Faktoren', 'Faktorevidenz V2, Einzelfaktoren']]),
      h('p', { class: 'sc-label', text: 'Plausibilitätsprüfung' }),
      h('p', { class: 'sc-note', text: 'Bei ' + nf(withheld) + ' Aktien werden Marktkapitalisierung und Bewertungskennzahlen nicht gezeigt, weil die gemeldete Aktienzahl oder Währung nicht zum gehandelten Papier passt (z. B. ADRs ausländischer Unternehmen). Margen und Wachstum bleiben filterbar.' }),
      h('p', { class: 'sc-note', text: 'Fehlt ein Wert, erfüllt die Aktie das Kriterium nicht. Der Filter-Impact zeigt, wie viele Aktien dadurch herausfallen.' }));
  });
  function invalidNotice() {
    return h('div', { class: 'sc-card', role: 'alert', style: { padding: '14px 16px', margin: '12px 0', borderColor: 'var(--sc-warn)' } }, [h('b', { text: 'Dieser Link enthält ungültige Kriterien.' }),
      h('p', { class: 'sc-note', style: { margin: '4px 0 0' }, text: 'Es wurden keine Ersatzregeln angewendet. (' + state.invalidLink.replace('INVALID_QUERY:', '') + ')' })]);
  }
  function recentSection(max) {
    var hist = store.history().slice(0, max);
    var sec = h('section', { class: 'sc-section' }, h('div', { class: 'sc-section-head' }, [h('h2', { text: 'Zuletzt verwendet' }), hist.length ? h('button', { class: 'sc-link', type: 'button', onclick: function () { store.clearHistory(); render({ keepScroll: true }); } }, 'Leeren') : null]));
    if (!hist.length) { sec.append(h('p', { class: 'sc-note', text: 'Noch keine Screens. Deine zuletzt verwendeten Screens erscheinen hier.' })); return sec; }
    var lastDay = null, list = h('div', { class: 'sc-list' });
    hist.forEach(function (x) {
      var day = St.relativeDay(x.at);
      if (day !== lastDay) { list.append(h('p', { class: 'sc-when', text: day })); lastDay = day; }
      var s = x.screenId && store.get(x.screenId);
      list.append(h('a', { class: 'sc-row', href: location.pathname + '?' + x.params + '&view=results' + (s ? '&screen=' + s.id : ''), onclick: function (e) { e.preventDefault(); openParams(x.params, s ? s.id : null); } }, [
        h('div', { class: 'sc-row-main' }, [h('b', { text: s ? s.name : x.label }), h('span', { text: (s ? x.label + ' · ' : '') + x.filters + ' Filter' })]),
        h('div', { class: 'sc-row-side sc-num', text: nf(x.count) + ' Treffer' })]));
    });
    sec.append(list); return sec;
  }
  function openParams(params, screenId) {
    try { var q = Q.fromParams(params); go({ query: q, view: 'results', screenId: screenId || null }); window.scrollTo(0, 0); }
    catch (e) { toast('Dieser Screen enthält ungültige Kriterien.'); }
  }
  // ------------------------------------------------------------ BUILD
  /** Trefferzahl gross mit Anteilsbalken (C17). */
  function counter(r, opts) {
    opts = opts || {};
    var i = info(), share = r.universe ? r.total / r.universe * 100 : 0;
    var el = h('div', { class: 'sc-counter', 'aria-live': 'polite' }, [h('div', { class: 'sc-counter-row' }, [h('strong', { class: 'sc-num', text: nf(r.total) }),
      h('span', { text: opts.short ? (r.total === 1 ? 'Treffer' : 'Treffer') : 'von ' + nf(r.universe || i.count) + ' Aktien' }), opts.right ? h('span', { class: 'sc-counter-r', text: opts.right }) : null]),
      opts.short ? null : h('div', { class: 'vu-meter vu-meter--lime sc-counter-bar', role: 'img', 'aria-label': 'Anteil am Universum ' + share.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %' }, h('i', { style: { '--v': String(Math.max(share, r.total ? 1 : 0)) } }))]);
    if (counter._last !== undefined && counter._last !== r.total) el.classList.add('is-pulse');
    counter._last = r.total;
    return el;
  }
  function chip(f, r) {
    var def = F.field(f.field), g = F.group(def.group), pf = r && r.perFilter[f.id];
    return h('div', { class: 'sc-chip' }, [
      h('span', { class: 'sc-chip-cat', 'aria-hidden': 'true' }, icon(g.icon)),
      h('button', { class: 'sc-chip-body', type: 'button', 'aria-label': F.describeFilter(f) + ' bearbeiten', onclick: function () { openDetail(def.id, { filter: f }); } }, [
        h('b', { text: F.describeFilter(f, ds().meta.dict) }),
        h('span', { class: 'sc-num', text: pf ? nf(pf.pass) + ' Aktien erfüllen allein' + (pf.missing ? ' · ' + nf(pf.missing) + ' ohne Daten' : '') : def.label })]),
      iconBtn('x', F.describeFilter(f) + ' entfernen', function () { go({ query: Q.removeFilter(state.query, f.id) }, { keepScroll: true }); toast('Filter entfernt'); })]);
  }
  function stack(r, only) {
    var q = state.query, wrap = h('div', { class: 'sc-stack' });
    if (isFlat(q)) {
      var fs = only || Q.filters(q);
      fs.forEach(function (f) { wrap.append(chip(f, r)); });
      wrap.append(h('button', { class: 'sc-btn sc-btn-secondary sc-btn-block sc-addfilter', type: 'button', onclick: function () { openLibrary(); } }, [icon('plus'), 'Filter hinzufügen']));
      return wrap;
    }
    q.groups.forEach(function (g, gi) {
      if (gi) wrap.append(h('div', { class: 'sc-joiner' }, opToggle(q.logic, 'Verknüpfung zwischen Gruppen', function (op) { var n = Q.clone(q); n.logic = op; go({ query: n }, { replace: true, keepScroll: true }); })));
      var box = h('div', { class: 'sc-group' });
      var name = h('input', { type: 'text', value: g.name, placeholder: 'Gruppe ' + (gi + 1), 'aria-label': 'Name der Gruppe ' + (gi + 1), maxlength: '40',
        onchange: function () { var n = Q.clone(state.query); n.groups[gi].name = this.value.trim(); go({ query: n }, { replace: true, keepScroll: true }); } });
      box.append(h('div', { class: 'sc-group-head' }, [name, opToggle(g.op, 'Verknüpfung in Gruppe ' + (gi + 1), function (op) { var n = Q.clone(q); n.groups[gi].op = op; go({ query: n }, { replace: true, keepScroll: true }); }),
        q.groups.length > 1 ? iconBtn('trash', 'Gruppe ' + (gi + 1) + ' entfernen (Filter wandern in Gruppe 1)', function () { go({ query: Q.removeGroup(q, g.id) }, { keepScroll: true }); }) : null]));
      if (!g.filters.length) box.append(h('div', { class: 'sc-empty-filters', text: 'Leere Gruppe' }));
      g.filters.forEach(function (f) { box.append(chip(f, r)); });
      box.append(h('button', { class: 'sc-btn sc-btn-quiet sc-btn-sm', type: 'button', onclick: function () { openLibrary({ group: null, target: g.id }); } }, [icon('plus'), 'Kriterium hinzufügen']));
      if (r && r.groups && r.groups[g.id] !== undefined) box.append(h('p', { class: 'sc-note', style: { margin: 0 }, text: nf(r.groups[g.id]) + ' Aktien erfüllen diese Gruppe' }));
      wrap.append(box);
    });
    if (q.groups.length < 6) wrap.append(h('button', { class: 'sc-btn sc-btn-secondary sc-btn-block', type: 'button', onclick: function () { go({ query: Q.addGroup(q) }, { keepScroll: true }); } }, [icon('plus'), 'Gruppe hinzufügen']));
    return wrap;
  }
  function opToggle(op, label, set) {
    return h('div', { class: 'sc-op', role: 'group', 'aria-label': label }, ['AND', 'OR'].map(function (o) {
      return h('button', { type: 'button', 'aria-pressed': String(op === o), onclick: function () { if (op !== o) set(o); } }, o === 'AND' ? 'UND' : 'ODER');
    }));
  }
  /** Trichter: alle → Regel 1 → Regel 2 … mit echter Zaehlung je Stufe (S02 Profi). */
  function impact(r) {
    var card = h('div', { class: 'sc-funnel', role: 'group', 'aria-label': 'Trichter: Treffer nach jeder Regel' });
    var fs = Q.filters(state.query);
    r.funnel.forEach(function (st, i) {
      var last = i === r.funnel.length - 1 && i > 0, share = r.universe ? st.count / r.universe * 100 : 0;
      var f = st.filterId ? fs.filter(function (x) { return x.id === st.filterId; })[0] : null, def = f ? F.field(f.field) : null;
      var label = st.kind === 'start' ? (adapter.info() && adapter.info().europe ? 'Alle Aktien (USA und Europa)' : 'Alle US-Aktien') : st.label;
      var sub = def ? perspOf(def).label + ' · ' + F.group(def.group).label : st.kind === 'group' ? (st.standalone ? 'unabhängig von den anderen Gruppen' : 'Gruppe') : null;
      var meta = st.kind !== 'start' && st.lost ? '−' + nf(st.lost) + (st.missing ? ' · davon ' + nf(st.missing) + ' ohne Angabe' : '') : null;
      var pf = f ? r.perFilter[f.id] : null;
      var row = h('div', { class: 'sc-tl' + (last ? ' is-final' : '') + (st.kind === 'start' ? ' is-start' : '') }, [
        h('div', { class: 'sc-tl-top' }, [h('div', { class: 'sc-tl-main' }, [h('span', { class: 'sc-tl-label' }, [st.kind === 'start' ? null : h('span', { class: 'sc-muted', text: st.kind === 'union' ? '' : 'und ' }), label]),
          sub ? h('small', { text: sub + (meta ? ' · ' + meta : '') }) : meta ? h('small', { text: meta }) : null,
          pf ? h('small', { class: 'sc-tl-alone sc-num', text: nf(pf.pass) + ' Aktien erfüllen allein' + (pf.missing ? ' · ' + nf(pf.missing) + ' ohne Daten' : '') }) : null]), h('b', { class: 'sc-num', text: nf(st.count) })]),
        h('div', { class: 'vu-meter sc-tl-bar' + (last ? ' vu-meter--lime' : '') }, h('i', { style: { '--v': String(Math.max(1.5, share)) } }))]);
      if (f) { row.setAttribute('tabindex', '0'); row.setAttribute('role', 'button'); row.setAttribute('aria-label', label + ' bearbeiten'); row.addEventListener('click', function () { openDetail(f.field, { filter: f }); }); row.addEventListener('keydown', function (e) { if (e.key === 'Enter') openDetail(f.field, { filter: f }); }); }
      card.append(row);
    });
    return h('section', { class: 'sc-section' }, [sectEl('Deine Regeln', '+ Regel', function () { openLibrary(); }, ['Der Trichter zeigt, welche Regel am meisten aussortiert. So siehst du sofort, wo du lockern kannst.']), h('div', { class: 'vu-box sc-funnelbox' }, card)]);
  }
  /** Sechs Eigenschaften in Alltagssprache als Kacheln: Zielzahl groß („→ N“ = Treffer, wenn hinzugefügt), Balken = Anteil der heutigen Treffer. */
  function propsList(r) {
    var q = state.query, fs = Q.filters(q);
    var box = h('div', { class: 'sc-props' });
    PROPS.forEach(function (p) {
      var on = fs.filter(function (f) { return sameFilter(f, p.f); })[0] || null;
      var n;
      if (on) n = r.perFilter[on.id] ? r.perFilter[on.id].pass : null;
      else { try { n = countOf(Q.addFilter(q, p.f, q.groups[q.groups.length - 1].id).query); } catch (e) { n = null; } }
      box.append(h('button', { class: 'sc-prop' + (on ? ' is-on' : ''), type: 'button', 'aria-pressed': String(!!on),
        onclick: function () { if (on) go({ query: Q.removeFilter(state.query, on.id) }, { keepScroll: true }); else go({ query: Q.addFilter(state.query, p.f, state.query.groups[state.query.groups.length - 1].id).query }, { keepScroll: true }); } }, [
        h('span', { class: 'sc-prop-top' }, [h('span', { class: 'sc-prop-n sc-num', title: on ? 'erfüllen diese Eigenschaft allein' : 'Treffer, wenn hinzugefügt', text: n === null ? '–' : (on ? '' : '→ ') + nf(n) }),
          h('span', { class: 'sc-prop-check', 'aria-hidden': 'true' }, on ? icon('check') : null)]),
        h('span', { class: 'sc-prop-main' }, [h('b', { text: p.word }), h('small', { text: p.sub })]),
        !on && n !== null && r.total ? h('span', { class: 'vu-meter sc-prop-bar', 'aria-hidden': 'true' }, h('i', { style: { '--v': String(Math.max(n ? 2 : 0, n / r.total * 100)) } })) : null]));
    });
    return box;
  }
  var PROPS_HELP = ['Nettomarge: wie viel von 100 $ Umsatz am Ende als Gewinn bleibt. 15 % heißt 15 $.', 'KGV: wie viele Jahresgewinne du für die Aktie zahlst. Kleiner heißt günstiger.', '„→ 80“ heißt: Mit dieser Eigenschaft blieben 80 Treffer übrig.'];
  function propsSection(r) { return h('section', { class: 'sc-section' }, [sectEl('Was ist dir noch wichtig?', null, null, PROPS_HELP), propsList(r)]); }
  function stackHead() {
    var n = Q.count(state.query);
    if (!n) return null;
    return h('div', { class: 'sc-section-head', style: { margin: '18px 0 10px' } }, [h('h2', {}, ['Aktive Filter ', h('span', { class: 'sc-count-badge sc-num', text: String(n) })]),
      h('button', { class: 'sc-link', type: 'button', onclick: function () { go({ query: Q.empty(), screenId: null }); toast('Alle Filter entfernt'); } }, 'Alle löschen')]);
  }
  function ranking(bare) {
    var q = state.query, card = h('div', { class: 'sc-card sc-weights' });
    var sw = h('input', { type: 'checkbox', class: 'sc-switch', role: 'switch', checked: q.ranking.enabled ? true : null, 'aria-label': 'Gewichtetes Ranking aktivieren',
      onchange: function () { var n = Q.clone(state.query); n.ranking.enabled = this.checked; n.sort = this.checked ? { field: 'match', dir: 'desc' } : { field: 'marketCap', dir: 'desc' }; go({ query: n }, { replace: true, keepScroll: true }); } });
    card.append(h('label', { class: 'sc-toggle' }, [h('span', {}, ['Nach Übereinstimmung sortieren', h('small', { text: 'Du legst fest, was dir wichtiger ist. Kein Anlageurteil.' })]), sw]));
    if (q.ranking.enabled) {
      var W = Object.assign({}, q.ranking.weights), outs = {}, ranges = {};
      var commit = debounce(function () { var n = Q.clone(state.query); n.ranking.weights = W; go({ query: n }, { replace: true, keepScroll: true }); }, 250);
      var sumEl = h('output', { class: 'sc-num' });
      var paint = function () { Q.FAMILIES.forEach(function (k) { outs[k].textContent = W[k] + ' %'; ranges[k].value = W[k]; ranges[k].style.setProperty('--p', W[k] + '%'); }); var s = Q.FAMILIES.reduce(function (a, k) { return a + W[k]; }, 0); sumEl.textContent = s + ' %'; sumEl.className = 'sc-num ' + (s === 100 ? 'sc-up' : 'sc-down'); };
      Q.FAMILIES.forEach(function (k) {
        outs[k] = h('output', { class: 'sc-num' });
        ranges[k] = h('input', { type: 'range', class: 'sc-range', min: '0', max: '100', step: '5', 'aria-label': E.FAMILY_LABELS[k] + ' Gewicht',
          oninput: function () { rebalance(W, k, Number(this.value)); paint(); commit(); } });
        card.append(h('div', { class: 'sc-weight' }, [h('div', { class: 'sc-weight-head' }, [h('span', {}, [E.FAMILY_LABELS[k]]), outs[k]]), ranges[k],
          h('small', { text: E.FAMILY_COMPONENTS[k].map(function (c) { return fieldName(c[0]) + (c[1] < 0 ? ' (niedriger besser)' : ''); }).join(' · ') })]));
      });
      card.append(h('div', { class: 'sc-sum' }, [h('span', { text: 'Gesamt' }), sumEl]));
      card.append(h('p', { class: 'sc-note', text: 'Match = gewichteter Durchschnitt der Perzentile (0–100) im Gesamtuniversum. Fehlt ein Bereich, zählt er nicht mit; die Karte weist das aus.' }));
      paint();
    }
    return bare ? card : h('section', { class: 'sc-section' }, [h('div', { class: 'sc-section-head' }, h('h2', { text: 'Ranking' })), card]);
  }
  /** Ein Regler aendert sich, die anderen tragen den Rest anteilig: Summe bleibt 100. */
  function rebalance(W, key, v) {
    var others = Q.FAMILIES.filter(function (k) { return k !== key; });
    var rest = 100 - v, cur = others.reduce(function (a, k) { return a + W[k]; }, 0);
    W[key] = v;
    others.forEach(function (k) { W[k] = cur ? Math.round((W[k] / cur) * rest / 5) * 5 : Math.round(rest / others.length / 5) * 5; });
    var diff = 100 - Q.FAMILIES.reduce(function (a, k) { return a + W[k]; }, 0);
    if (diff) { var t = others.slice().sort(function (a, b) { return W[b] - W[a]; })[0]; W[t] = Math.max(0, W[t] + diff); }
  }
  function buildActions() {
    var q = state.query, saved = state.screenId && store.get(state.screenId);
    return h('section', { class: 'sc-section sc-buildact' }, [
      h('button', { class: 'vu-btn vu-btn--line vu-btn--block', type: 'button', onclick: openSave }, [icon('saved'), saved ? 'Änderungen speichern' : 'Screen speichern']),
      saved ? h('p', { class: 'sc-sub', text: 'Gespeichert als „' + saved.name + '“ auf diesem Gerät' }) : null,
      Q.count(q) ? h('button', { class: 'sc-sect-link sc-reset', type: 'button', onclick: function () { go({ query: Q.empty(), screenId: null }); toast('Alle Regeln entfernt'); } }, [icon('reset'), 'Alle Regeln löschen']) : null]);
  }
  /** Verknüpfung einer einzelnen Gruppe und „+ Gruppe“ (bisher nur im Profi-Modus sichtbar). */
  function linkRow() {
    return h('div', { class: 'sc-onegroup' }, [h('span', { text: 'Regeln verknüpft mit' }), opToggle(state.query.groups[0].op, 'Verknüpfung der Regeln', function (op) { var n = Q.clone(state.query); n.groups[0].op = op; go({ query: n }, { replace: true, keepScroll: true }); }),
      h('button', { class: 'vu-btn vu-btn--line vu-btn--sm', type: 'button', onclick: function () { go({ query: Q.addGroup(state.query) }, { keepScroll: true }); } }, [icon('plus'), 'Gruppe'])]);
  }
  /** Werkzeuge, die der Screen noch nicht benutzt, als Kacheln: ein Tipp öffnet das Fenster. Benutzte stehen auf der Seite. */
  function tools() {
    var q = state.query, kids = [];
    function tile(label, value, open) { return h('button', { class: 'vu-tap sc-tooltile', type: 'button', 'aria-haspopup': 'dialog', onclick: open }, [h('span', { class: 'vu-ltag', text: label }), h('b', { text: value }), icon('next')]); }
    if (isFlat(q)) kids.push(tile('Gruppen und Verknüpfung', 'UND', function () { var s = openSheet({ title: 'Gruppen und Verknüpfung' }); s.body.append(linkRow()); }));
    if (!q.ranking.enabled) kids.push(tile('Ranking', 'Aus', function () { var s = openSheet({ title: 'Ranking' }); s.body.append(ranking(true)); }));
    return kids.length ? h('section', { class: 'sc-section sc-tools', 'aria-label': 'Gruppen, Verknüpfung und Ranking' }, kids) : null;
  }
  function groupsSection(r) {
    var q = state.query;
    return h('section', { class: 'sc-section' }, [h('div', { class: 'vu-sect' }, [h('h2', { text: 'Gruppen und Verknüpfung' }),
      h('span', { class: 'sc-sect-note', text: q.groups.length > 1 ? (q.logic === 'OR' ? 'ODER' : 'UND') + ' zwischen Gruppen' : (q.groups[0].op === 'OR' ? 'ODER' : 'UND') + '-Verknüpfung' })]),
      q.groups.length > 1 ? stack(r) : linkRow()]);
  }
  function viewBuild(main) {
    var r = result(), q = state.query, saved = state.screenId && store.get(state.screenId), fs = Q.filters(q), flat = isFlat(q);
    if (state.invalidLink) main.append(invalidNotice());
    /* Eine dunkle Kachel: der Satz (eine UND-Liste) oder die Regeln als Chips (Gruppen/ODER), darunter die Trefferzahl mit Anteilsbalken. */
    main.append(h('section', { class: 'vu-night sc-hero2 sc-buildhero', 'aria-label': 'Dein Screen' }, [
      h('div', { class: 'sc-hero2-top' }, h('h1', { class: 'vu-ltag', text: 'Screen bauen' + (saved ? ' · ' + saved.name : '') })),
      flat ? sentence(q, { small: true }) : ruleChips(fs, { remove: false }),
      counter(r)]));
    main.append(perspRail({ add: true }));
    if (!fs.length) main.append(h('div', { class: 'vu-blank sc-gap-m' }, [verdictEl('none', 'Keine Regel'), h('span', { text: 'Wähle unten ein Kriterium. Jede Regel zeigt sofort, wie viele Aktien übrig bleiben.' })]));
    main.append(propsSection(r));
    if (fs.length) main.append(impact(r));
    if (!flat) main.append(groupsSection(r));
    if (q.ranking.enabled) main.append(ranking());
    var t = tools(); if (t) main.append(t);
    main.append(buildActions());
    rememberRun(r);
  }
  function stickyCta() {
    var r = result();
    return h('div', { class: 'sc-cta' }, h('div', {}, h('button', { class: 'vu-btn vu-btn--block', type: 'button', onclick: function () { go({ view: 'results' }); window.scrollTo(0, 0); } },
      r.total ? nf(r.total) + ' Treffer zeigen' : 'Keine Treffer – Regel lockern')));
  }
  function debounce(fn, ms) { var t; return function () { var a = arguments, s = this; clearTimeout(t); t = setTimeout(function () { fn.apply(s, a); }, ms); }; }

  // ------------------------------------------------------------ DESKTOP
  function viewDesktopWorkspace(main) {
    var r = result(), q = state.query;
    main.append(h('h1', { class: 'sc-sr', text: 'Screener' }));
    if (state.invalidLink) main.append(invalidNotice());
    var building = state.view === 'build';
    var side = h('aside', { class: 'sc-side' + (building ? ' is-active' : ''), 'aria-label': 'Filter' }, [counter(r), stackHead() || h('div', { style: { height: '12px' } }), stack(r)]);
    if (building) side.append(propsSection(r));
    if (Q.count(q)) side.append(impact(r));
    if (q.ranking.enabled) side.append(ranking());
    var t = tools(); if (t) side.append(t);
    side.append(buildActions());
    var mainCol = h('div', { class: 'sc-maincol' });
    if (building) mainCol.append(criteriaSection('Filter auswählen', { focus: true, side: h('button', { class: 'sc-link', type: 'button', onclick: function () { go({ view: 'results' }); window.scrollTo(0, 0); } }, 'Nur Treffer zeigen →') }),
      h('h2', { class: 'sc-preview-title', text: 'Vorschau der Treffer' }));
    else mainCol.append(h('h2', { class: 'sc-preview-title sc-results-title', text: 'Treffer' }));
    resultsBody(mainCol, r);
    main.append(h('div', { class: 'sc-layout' }, [side, mainCol]));
    rememberRun(r);
  }

  // ------------------------------------------------------------ RESULTS
  function viewResults(main) {
    var r = result();
    if (state.invalidLink) main.append(invalidNotice());
    resultsBody(main, r);
    rememberRun(r);
  }
  var SORTS = [['match', 'Übereinstimmung'], ['marketCap', 'Börsenwert'], ['price', 'Kurs'], ['revenueGrowth', 'Umsatzwachstum'], ['epsGrowth', 'EPS-Wachstum'], ['roic', 'ROIC'],
    ['distance52wHigh', 'Abstand zum 52W-Hoch'], ['perf1d', 'Performance 1 Tag'], ['perf6m', 'Performance 6 Monate'], ['perf1y', 'Performance 1 Jahr'], ['pe', 'KGV'], ['grossMargin', 'Bruttomarge'], ['relativeStrengthPct', 'Relative Stärke (Perzentil)'], ['name', 'Name']];
  function sortLabel() { var s = SORTS.filter(function (x) { return x[0] === state.query.sort.field; })[0]; return (s ? s[1] : fieldName(state.query.sort.field)) + (state.query.sort.dir === 'asc' ? ' ↑' : ' ↓'); }
  function resultsBody(main, r) {
    var q = state.query, d = ds(), fs = Q.filters(q);
    var desk = mqDesk.matches, saved = state.screenId && store.get(state.screenId);
    var head = desk ? null : h('div', { class: 'sc-hero2-top' }, h('h1', { class: 'vu-ltag', text: 'Treffer' + (saved ? ' · ' + saved.name : '') }));
    if (!fs.length && !desk && q.view !== 'table') {
      /* Ohne Regel keine ungefilterte Liste aller Aktien: „Treffer“ fuehrt zum Satz-Bauer. Ausnahme: „Als Tabelle“ auf dem Start (dort stehen dieselben Aktien schon als Liste). */
      main.append(h('section', { class: 'vu-night sc-hero2 sc-reshead' }, [head, sentence(q, { small: true }), h('p', { class: 'sc-reshead-n' }, [h('span', { class: 'sc-count sc-num', text: '0 Regeln' })])]),
        h('div', { class: 'vu-blank sc-gap-m' }, [verdictEl('none', 'Noch keine Regel'), h('span', { text: 'Sag zuerst, was dir wichtig ist. Dann zeigen wir die passenden Aktien.' })]),
        h('button', { class: 'vu-btn vu-btn--block sc-gap-m', type: 'button', onclick: function () { go({ view: 'build' }); window.scrollTo(0, 0); } }, [icon('plus'), 'Satz bauen']),
        sectEl('Oder eine fertige Idee'), ideasGrid(IDEAS));
      return;
    }
    /* Dunkle Kachel wie in „Screen bauen“: Satz, Trefferzahl groß mit Anteilsbalken, darunter Speichern · Teilen · Benachrichtigen. */
    var share = r.universe ? r.total / r.universe * 100 : 0;
    main.append(h('section', { class: 'vu-night sc-hero2 sc-reshead' }, [head, desk ? null : sentence(q, { small: true }),
      h('p', { class: 'sc-reshead-n' }, [h('strong', { class: 'sc-count sc-num' }, [nf(r.total), h('small', { text: ' von ' + nf(r.universe) + ' Aktien' })])]),
      h('div', { class: 'vu-meter vu-meter--lime sc-counter-bar', role: 'img', 'aria-label': 'Anteil am Universum ' + share.toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' %' }, h('i', { style: { '--v': String(Math.max(share, r.total ? 1 : 0)) } })),
      !desk && state.view === 'results' ? h('div', { class: 'sc-heroact' }, [
        h('button', { class: 'sc-heropill sc-save', type: 'button', onclick: openSave }, [icon(saved ? 'bookmarked' : 'bookmark'), 'Speichern']),
        h('button', { class: 'sc-heropill', type: 'button', 'aria-label': 'Link zu diesem Screen teilen', onclick: share_ }, [icon('share'), 'Teilen']),
        labHref(q) ? h('a', { class: 'sc-heropill', href: labHref(q), 'data-lab-link': '' }, [icon('filter'), 'Im Labor testen']) : null,
        saved ? h('button', { class: 'sc-heropill', type: 'button', 'aria-haspopup': 'dialog', onclick: function () { var sh = openSheet({ title: saved.name }); sh.body.append(notifyCard(store.get(saved.id) || saved)); } }, [icon('bell'), 'Benachrichtigen']) : null]) : null]));
    if (fs.length) main.append(ruleChips(fs, { add: true }));
    var euOnly = europeOnlyNote(fs.map(function (f) { return f.field; })); if (euOnly) main.append(euOnly);
    /* Ansicht (Liste/Karten), Vergleich und Sortierung in einer Zeile; die Sortierung steht im Knopf. */
    main.append(h('div', { class: 'sc-toolbar' }, [
      desk ? null : h('div', { class: 'sc-viewtog', role: 'group', 'aria-label': 'Ansicht' }, [['cards', 'list', 'Liste'], ['grid', 'hits', 'Karten']].map(function (v) {
        return h('button', { type: 'button', 'aria-pressed': String(q.view === v[0] || (v[0] === 'cards' && q.view !== 'grid')), 'aria-label': v[2], onclick: function () { var nq = Q.clone(state.query); nq.view = v[0]; go({ query: nq }, { replace: true, keepScroll: true }); } }, icon(v[1]));
      })),
      h('button', { class: 'vu-chip sc-tool', type: 'button', 'aria-pressed': String(state.select), 'aria-label': state.select ? 'Vergleich beenden' : 'Aktien vergleichen', onclick: function () { state.select = !state.select; if (!state.select) state.selected = []; render({ keepScroll: true }); } }, [icon('compare'), state.select ? 'Fertig' : null]),
      h('button', { class: 'vu-chip sc-tool sc-sortbtn', type: 'button', onclick: openSort, 'aria-label': 'Sortieren und Ansicht: ' + sortLabel() }, [icon('sort'), h('span', { class: 'sc-sortlabel', text: 'Nach ' + sortLabel().replace(/ [↑↓]$/, '') + (q.sort.dir === 'asc' ? ' (aufsteigend)' : '') })])]));
    if (!r.total) { main.append(emptyResults(r)); return; }
    var grid = q.view === 'grid';
    var metrics = grid ? rowMetrics(q) : E.cardMetrics(q, q.view === 'table' ? 7 : 4);
    if (fs.length && grid && !state.select) main.append(whyBox(r.order[0]));
    var list = r.order.slice(0, state.shown);
    var holder;
    if (q.view === 'table') holder = tableView(list, metrics);
    else if (q.view === 'compact') { holder = h('div', { class: 'sc-compact' }); list.forEach(function (i) { holder.append(compactRow(i, metrics)); }); }
    else if (grid) { holder = h('div', { class: 'sc-cards' }); list.forEach(function (i) { holder.append(resultCard(i, metrics)); }); }
    else { holder = h('div', { class: 'sc-hits' }); list.forEach(function (i) { holder.append(hitRow(i)); }); }
    main.append(holder);
    /* 25 je Schritt, auf Knopfdruck – nichts springt (Regel K3). */
    if (r.order.length > state.shown) main.append(h('div', { class: 'sc-more' }, h('button', { class: 'vu-btn vu-btn--line vu-btn--block', type: 'button', onclick: loadMore }, 'Weitere ' + nf(Math.min(PAGE, r.order.length - state.shown)) + ' laden')));
    if (!desk && state.view === 'results') {
      var table = q.view === 'table';
      main.append(h('div', { class: 'sc-resact' }, [h('button', { class: 'vu-btn sc-swipe', type: 'button', onclick: function () { openPeek(d.symbol(r.order[0]), { swipe: true }); } }, [icon('cards'), 'Treffer swipen']),
        h('button', { class: 'vu-btn vu-btn--line sc-astable', type: 'button', onclick: function () { var nq = Q.clone(state.query); nq.view = table ? 'cards' : 'table'; go({ query: nq }, { replace: true, keepScroll: true }); } }, [icon(table ? 'list' : 'table'), table ? 'Als Liste' : 'Als Tabelle'])]),
        nextCard({ href: '/quant/#/stile', title: 'Anlagestile in Quant', sub: 'Feste Regeln, die Quant jeden Tag prüft. Dein Screen wird nicht übernommen.' }));
    }
    lazySparks(main);
  }
  function isMove(f) { return f.group === 'growth' || f.group === 'momentum' || f.id === 'dividendGrowth' || /^roc\d/.test(f.id); }
  /** Gesuchte Zahl als Pille: Prozentwerte mit Richtung (Plus neongruen, Minus schwarz), sonst die Zahl. */
  function valuePill(fieldId, i) {
    var f = F.field(fieldId), v = ds().value(fieldId, i);
    if (v === null || v === undefined) return h('span', { class: 'sc-vpill is-none', text: '–' });
    /* Pfeil nur bei Veränderungen; eine Nettomarge von 33 % ist ein Bestandswert und keine Bewegung. */
    if (f && f.unit === 'pct' && typeof v === 'number' && isMove(f)) return h('span', { class: 'vu-chg' + (v < 0 ? ' vu-chg--down' : '') }, [h('span', { 'aria-hidden': 'true', text: v < 0 ? '▼' : '▲' }), ' ' + F.format(f, Math.abs(v), { signed: false }).replace(/,0 %$/, ' %')]);
    return h('span', { class: 'sc-vpill', text: fieldId === 'price' ? priceText(i) : f && f.unit === 'usd' ? ds().text(fieldId, i) : F.format(f, v) });
  }
  /** Trefferzeile (FX05): Logo, Name, was die Firma macht, die gesuchte Zahl als Pille. */
  function hitRow(i) {
    var d = ds(), sym = d.symbol(i), fs = Q.filters(state.query), key = fs.length && F.field(fs[0].field) && F.field(fs[0].field).kind === 'number' ? fs[0].field : 'marketCap';
    /* Europa-Zeile ohne Börsenwert (keine Geschäftszahlen aus Fiscal.ai): die Sortierkennzahl oder der Kurs in Euro. */
    if (key === 'marketCap' && d.cols.rg && d.cols.rg[i] === 'EUROPE' && d.value('marketCap', i) == null) { var sf = F.field(state.query.sort.field); key = sf && sf.kind === 'number' && sf.id !== 'marketCap' ? sf.id : 'price'; }
    var open = function () { if (state.select) toggleSelect(sym); else openPeek(sym); };
    return h('article', { class: 'sc-hr', tabindex: '0', role: 'button', 'aria-label': d.name(i) + ', ' + sym + ': Vorschau öffnen', onclick: open, onkeydown: function (e) { if (e.key === 'Enter' && e.target === this) open(); } }, [
      state.select ? selectToggle(sym) : logo(sym),
      h('div', { class: 'sc-hr-id' }, [h('b', { text: shortName(d.name(i)) }), h('span', { text: d.cols.was && d.cols.was[i] ? d.cols.was[i] : d.cols.rg && d.cols.rg[i] === 'EUROPE' ? sym + ' · ' + euSub(i) : sym })]),
      h('div', { class: 'sc-hr-r' }, [valuePill(key, i), h('small', { text: euRowAt(i) ? shortField(key).replace('$', '€') : shortField(key) })])]);
  }
  /** Vorschau eines Treffers als Sheet (FX06): „Erfüllt deinen Filter“, Kurs 1 Jahr, drei Zahlen, Aktie öffnen · Merken · Nächster. */
  function openPeek(sym, opts) {
    opts = opts || {};
    var d = ds(), r = result(), s = openSheet({ title: opts.swipe ? 'Treffer' : 'Vorschau', foot: false });
    s.sheet.classList.add('sc-peek');
    function paint(cur) {
      var i = d.indexOf(cur), pos = r ? r.order.indexOf(i) : -1;
      if (i < 0) { s.body.replaceChildren(h('p', { text: cur + ' ist nicht im Screener-Universum.' })); return; }
      var items = Q.count(state.query) ? [].concat.apply([], E.why(d, state.query, i).map(function (g) { return g.items; })) : [];
      var chart = h('div', { class: 'sc-peek-chart sc-skel', style: { height: '120px' } });
      var next = pos >= 0 && pos < r.order.length - 1 ? d.symbol(r.order[pos + 1]) : null, prev = pos > 0 ? d.symbol(r.order[pos - 1]) : null;
      var nm = d.value('netMargin', i);
      s.body.replaceChildren.apply(s.body, [
        h('div', { class: 'sc-peek-head' }, [logo(cur, true), h('div', { class: 'sc-peek-id' }, [h('b', { text: shortName(d.name(i)) }), h('span', { text: cur + (d.cols.was && d.cols.was[i] ? ' · ' + d.cols.was[i] : '') })]),
          h('div', { class: 'sc-peek-px' }, [h('b', { class: 'sc-num', text: priceText(i) }), chgEl(d.value('perf1d', i))])]),
        items.length ? h('section', { class: 'sc-peek-why', 'aria-label': 'Erfüllt deinen Filter' }, [h('p', { class: 'vu-ltag', text: 'Erfüllt deinen Filter' + (pos >= 0 ? ' · Treffer ' + nf(pos + 1) + ' von ' + nf(r.total) : '') })].concat(items.map(function (x) {
          return h('div', { class: 'sc-kvrow' }, [h('b', { text: shortField(x.field.id) + ' ' + x.shown }), h('span', { class: 'sc-peek-want', text: 'gesucht: ' + condText(x.filter) }),
            x.pass === true ? h('span', { class: 'sc-visually-hidden', 'data-verdict': 'strong', text: 'erfüllt' }) : x.pass === false ? verdictEl('weak', 'nicht erfüllt') : verdictEl('none', 'ohne Angabe')]);
        }))) : null,
        chart,
        h('div', { class: 'sc-peek-nums' }, [['Börsenwert', euRowAt(i) ? d.text('marketCap', i) : F.format('marketCap', d.value('marketCap', i)), ''], ['KGV', d.text('pe', i), ''], ['Nettomarge', F.format('netMargin', nm), 'GJ']].map(function (x) {
          return h('div', { class: 'sc-peek-num' }, [h('small', { text: x[0] }), h('b', { class: 'sc-num', text: x[1] }), x[2] ? h('span', { text: x[2] }) : null]);
        })),
        h('div', { class: 'sc-peek-act' }, [h('a', { class: 'vu-btn vu-btn--ink sc-peek-open', href: euRow(cur) >= 0 ? stockHref(cur) : '/aktie/?t=' + encodeURIComponent(cur) }, 'Aktie öffnen'), watchBtn(cur),
          h('button', { class: 'vu-round sc-peek-next', type: 'button', disabled: next ? null : true, 'aria-label': next ? 'Nächster Treffer: ' + next : 'Kein weiterer Treffer', onclick: function () { if (next) paint(next); } }, icon('next'))]),
        h('button', { class: 'sc-link sc-peek-more', type: 'button', onclick: function () { closeTop().then(function () { openQuick(cur); }); } }, 'Alle Zahlen und Kennzahlen im Überblick')].filter(Boolean)); /* natives replaceChildren schreibt null als Wort „null“ */
      s.body.dataset.prev = prev || ''; s.body.dataset.next = next || '';
      adapter.sparkSeries(cur).then(function (pts) {
        if (!pts || pts.length < 2 || !window.VUChart) { chart.remove(); return; }
        var v = pts.slice(-252);
        chart.classList.remove('sc-skel'); chart.style.height = '';
        chart.innerHTML = window.VUChart.sparkline(v.map(function (p) { return p[1]; }), { width: 340, height: 120 });
        chart.append(h('div', { class: 'sc-peek-dates' }, [h('span', { text: dateDe(v[0][0]) }), h('span', { text: dateDe(v[v.length - 1][0]) })]));
      }, function () { chart.remove(); });
    }
    /* Treffer swipen: nach links naechster, nach rechts voriger (wie Discover). */
    var x0 = null;
    s.sheet.addEventListener('touchstart', function (e) { x0 = e.touches[0].clientX; }, { passive: true });
    s.sheet.addEventListener('touchend', function (e) {
      if (x0 === null) return; var dx = e.changedTouches[0].clientX - x0; x0 = null;
      var to = dx < -60 ? s.body.dataset.next : dx > 60 ? s.body.dataset.prev : '';
      if (to) paint(to);
    });
    paint(sym);
  }
  /** Kennzahlen-Leiste der Trefferzeile: zuerst die Filterkennzahlen, dann Börsenwert und KGV. */
  function rowMetrics(q) {
    var out = [];
    Q.filters(q).forEach(function (f) { var d = F.field(f.field); if (d.kind === 'number' && d.id !== 'ipoYear' && out.indexOf(d.id) < 0 && out.length < 2) out.push(d.id); });
    E.cardMetrics(q, 8).concat(['marketCap', 'pe', 'perf6m']).forEach(function (id) { if (out.indexOf(id) < 0 && out.length < 2) out.push(id); });
    ['marketCap', 'pe', 'perf6m', 'revenueGrowth'].forEach(function (id) { if (out.indexOf(id) < 0 && out.length < (q.ranking.enabled ? 3 : 4)) out.push(id); });
    return out;
  }
  /** „Erfüllt deinen Filter“ – je Regel ein Urteil (C08) fuer den ersten Treffer. */
  function whyBox(i) {
    var d = ds(), items = [].concat.apply([], E.why(d, state.query, i).map(function (g) { return g.items; }));
    return h('section', { class: 'vu-box sc-whybox', 'aria-label': shortName(d.name(i)) + ' erfüllt deinen Filter' }, [h('p', { class: 'vu-ltag', text: 'Erfüllt deinen Filter · ' + shortName(d.name(i)) })].concat(items.slice(0, 4).map(whyRow)).concat(items.length > 4 ? [h('button', { class: 'sc-sect-link', type: 'button', onclick: function () { openWhy(d.symbol(i)); } }, 'Alle ' + items.length + ' Regeln')] : []));
  }
  var SHORT = { revenueGrowth: 'Umsatz', netMargin: 'Nettomarge', marketCap: 'Wert in $', pe: 'KGV', priceVsSma200: 'Kurs vs. SMA 200', volatility: 'Schwankung', netCash: 'Netto-Cash', perf6m: 'Kurs 6 M.' };
  function shortField(id) { return SHORT[id] || fieldName(id); }
  /** Bedingung ohne Feldnamen: „über 20 %“, „unter 30“. */
  function condText(f) {
    var def = F.field(f.field), fmt = function (v) { return F.format(def, v, { signed: false }); };
    if (def.kind !== 'number') return F.describeFilter(f, ds() ? ds().meta.dict : null);
    if (f.op === 'gt' || f.op === 'gte') return 'über ' + fmt(f.value);
    if (f.op === 'lt' || f.op === 'lte') return 'unter ' + fmt(f.value);
    if (f.op === 'between') return fmt(f.value) + ' bis ' + fmt(f.value2);
    return F.describeFilter(f);
  }
  function whyRow(x) {
    return h('div', { class: 'sc-kvrow' }, [h('span', {}, [h('b', { text: shortField(x.field.id) + ' ' + x.shown }), h('span', { class: 'sc-muted', text: ' (gesucht: ' + condText(x.filter) + ')' })]),
      x.pass === true ? verdictEl('strong', 'erfüllt') : x.pass === false ? verdictEl('weak', 'nicht erfüllt') : verdictEl('none', 'ohne Angabe')]);
  }
  function shortName(n) { return String(n || '').replace(/,? (Inc|Corp|Corporation|Ltd|Limited|Co|Holdings|plc|N\.V\.|S\.A\.|Incorporated)\.?$/i, '').replace(/\s+(Class [A-Z]|Cl [A-Z])$/i, ''); }
  function loadMore() {
    var r = result(); if (state.shown >= r.order.length) return;
    state.shown += PAGE; render({ keepScroll: true });
  }
  /** Leerzustand (S03): 0 Treffer + je Regel „ohne diese Regel: N Treffer“. */
  /** Kriterien, die es heute nur für europäische Aktien gibt (fields.js europeOnly): sichtbarer Hinweis statt stiller Lücke. */
  function europeOnlyNote(ids) {
    var names = ids.map(function (id) { return F.field(id); }).filter(function (f, k, a) { return f && f.europeOnly && a.indexOf(f) === k; }).map(function (f) { return f.label; });
    return names.length ? h('p', { class: 'sc-note sc-eu-only', 'data-europe-only': '', text: names.join(', ') + ': im Screener heute nur für europäische Aktien. US-Aktien haben hier keinen Wert und fallen heraus.' }) : null;
  }
  function emptyResults(r) {
    var q = state.query, fs = Q.filters(q);
    var loose = fs.map(function (f) { var n; try { n = countOf(Q.removeFilter(q, f.id)); } catch (e) { n = null; } return { f: f, n: n }; })
      .filter(function (x) { return x.n !== null; }).sort(function (a, b) { return b.n - a.n; });
    var box = h('div', { class: 'sc-empty' }, [h('div', { class: 'vu-blank' }, [verdictEl('none', 'Keine Treffer'), h('span', { text: 'Diese Mischung hat heute keine Aktie.' })])]);
    if (loose.length) {
      box.append(sectEl('Lockere eine Regel'));
      loose.slice(0, 4).forEach(function (x) {
        box.append(h('button', { class: 'vu-box sc-loose', type: 'button', onclick: function () { go({ query: Q.removeFilter(state.query, x.f.id) }, { keepScroll: true }); toast('Regel entfernt'); } }, [
          h('span', { class: 'sc-loose-t' }, [h('small', { text: 'Ohne' }), h('b', { text: '„' + ruleText(x.f) + '“' })]), h('span', { class: 'sc-loose-n' }, [h('b', { class: 'sc-num', text: nf(x.n) }), h('small', { text: ' Treffer' })]), icon('next')]));
      });
      box.append(h('div', { class: 'sc-gap-s' }, helpLine('Wir rechnen für jede Regel aus, wie viele Aktien ohne sie passen würden.')));
    }
    box.append(h('button', { class: 'vu-btn vu-btn--line vu-btn--block sc-gap-m', type: 'button', onclick: function () { go({ view: 'build' }); window.scrollTo(0, 0); } }, 'Alle Regeln ansehen'));
    return box;
  }
  function metricEl(fieldId, i, on) {
    var v = ds().value(fieldId, i), f = F.field(fieldId);
    return h('div', { class: 'sc-metric' + (on ? ' is-on' : '') }, [h('span', { text: shortField(fieldId) }), h('b', { class: 'sc-num', text: ds().text(fieldId, i) })]);
  }
  function selectToggle(sym) {
    var on = state.selected.indexOf(sym) >= 0;
    return h('button', { class: 'sc-check', type: 'button', role: 'checkbox', 'aria-checked': String(on), 'aria-label': sym + ' zum Vergleich auswählen',
      onclick: function (e) { e.stopPropagation(); toggleSelect(sym); } }, on ? icon('check') : null);
  }
  function toggleSelect(sym) {
    var i = state.selected.indexOf(sym), max = mqDesk.matches ? 4 : 3;
    if (i >= 0) state.selected.splice(i, 1);
    else if (state.selected.length >= max) { toast('Höchstens ' + max + ' Aktien vergleichen'); return; }
    else state.selected.push(sym);
    render({ keepScroll: true });
  }
  function watchBtn(sym, cls) {
    var eu = euRow(sym) >= 0 ? ds().cols.eu[euRow(sym)] : null;
    var on = eu ? euWatch.has(eu) : store.isWatched(sym);
    return h('button', { class: 'vu-round sc-watch' + (cls ? ' ' + cls : ''), type: 'button', 'aria-pressed': String(on), 'aria-label': sym + (on ? ' von der Watchlist entfernen' : ' zur Watchlist hinzufügen'),
      onclick: function (e) { e.stopPropagation(); var now = eu ? euWatch.toggle(eu) : store.toggleWatch(sym); this.setAttribute('aria-pressed', String(now)); this.setAttribute('aria-label', sym + (now ? ' von der Watchlist entfernen' : ' zur Watchlist hinzufügen')); toast(now ? sym + ' auf der Watchlist' : sym + ' entfernt'); } }, icon('heart'));
  }
  function secLine(i) {
    var d = ds(), sec = d.value('sector', i), ind = d.value('industry', i);
    var parts = [d.symbol(i)];
    if (sec) parts.push(F.enumLabel('sector', sec, d.meta.dict));
    if (ind && mqDesk.matches) parts.push(F.enumLabel('industry', ind, d.meta.dict));
    return parts.join(' · ');
  }
  /** Was macht das Unternehmen – redaktioneller Einzeiler, sonst Sektor. */
  function subLine(i) {
    var d = ds(), was = d.cols.was && d.cols.was[i];
    if (d.cols.rg && d.cols.rg[i] === 'EUROPE') return euSub(i);
    if (was) return was;
    var sec = d.value('sector', i);
    return sec ? F.enumLabel('sector', sec, d.meta.dict) : d.symbol(i);
  }
  /** Trefferzeile: Aktienzeile (C10) + Leiste mit 4 Kennzahlen, die Filterkennzahlen neongruen. */
  function resultCard(i, metrics) {
    var d = ds(), sym = d.symbol(i), q = state.query;
    var used = {}; Q.filters(q).forEach(function (f) { used[f.field] = 1; });
    var open = function () { if (state.select) toggleSelect(sym); else openQuick(sym); };
    var cols = [];
    if (q.ranking.enabled) {
      var m = E.match(d, q, i);
      cols.push(h('div', { class: 'sc-metric', title: m.families + ' von ' + m.of + ' Bereichen bewertbar' }, [h('span', { text: 'Match' }), h('b', { class: 'sc-num', text: m.score === null ? '–' : Math.round(m.score) + (m.families < m.of ? '*' : '') })]));
    }
    metrics.slice(0, 4 - cols.length).forEach(function (id) { cols.push(metricEl(id, i, used[id])); });
    return h('article', { class: 'sc-rc', tabindex: '0', 'aria-label': d.name(i) + ', ' + sym, onclick: open, onkeydown: function (e) { if (e.key === 'Enter' && e.target === this) open(); } }, [
      h('div', { class: 'sc-rc-head' }, [state.select ? selectToggle(sym) : vuLogo(sym),
        h('div', { class: 'sc-rc-id' }, [h('b', { text: d.name(i) }), h('span', { text: subLine(i) })]),
        h('span', { class: 'sc-spark-slot sc-rc-spark', 'data-sym': sym }),
        h('div', { class: 'sc-rc-price' }, [h('span', { class: 'sc-num', text: priceText(i) }), chgEl(d.value('perf1d', i))])]),
      h('div', { class: 'sc-metrics is-row', style: { gridTemplateColumns: 'repeat(' + cols.length + ',minmax(min-content,1fr))' } }, cols)]);
  }
  function compactRow(i, metrics) {
    var d = ds(), sym = d.symbol(i);
    void metrics;
    return h('div', { class: 'sc-cr', role: 'button', tabindex: '0', onclick: function () { if (state.select) toggleSelect(sym); else openQuick(sym); }, onkeydown: function (e) { if (e.key === 'Enter') this.click(); } }, [
      state.select ? selectToggle(sym) : vuLogo(sym),
      h('div', { class: 'sc-cr-main' }, [h('b', { text: d.name(i) }), h('span', { text: subLine(i) })]),
      h('span', { class: 'sc-spark-slot sc-cr-spark', 'data-sym': sym }),
      h('div', { class: 'sc-cr-side sc-num' }, [h('b', { text: priceText(i) }), chgEl(d.value('perf1d', i))])]);
  }
  function tableView(list, metrics) {
    var d = ds(), q = state.query;
    var cols = ['price', 'perf1d', 'marketCap'].concat(metrics.filter(function (m) { return ['price', 'perf1d', 'marketCap'].indexOf(m) < 0; })).slice(0, mqDesk.matches ? 9 : 7);
    function th(id, label) {
      var sorted = q.sort.field === id;
      return h('th', { scope: 'col', 'aria-sort': sorted ? (q.sort.dir === 'asc' ? 'ascending' : 'descending') : null }, h('button', { type: 'button', onclick: function () {
        var n = Q.clone(state.query); n.sort = { field: id, dir: sorted && q.sort.dir === 'desc' ? 'asc' : 'desc' }; try { Q.validate(n); go({ query: n }, { replace: true, keepScroll: true }); } catch (e) { toast('Nach dieser Spalte kann nicht sortiert werden'); }
      } }, [label, sorted ? (q.sort.dir === 'asc' ? ' ↑' : ' ↓') : '']));
    }
    var head = h('tr', {}, [th('name', 'Aktie')].concat(q.ranking.enabled ? [th('match', 'Match')] : []).concat(cols.map(function (c) { return th(c, fieldName(c)); })));
    var body = h('tbody', {}, list.map(function (i) {
      var sym = d.symbol(i);
      return h('tr', { tabindex: '0', onclick: function () { if (state.select) toggleSelect(sym); else openQuick(sym); }, onkeydown: function (e) { if (e.key === 'Enter') this.click(); } },
        [h('td', {}, [h('b', { text: (state.select && state.selected.indexOf(sym) >= 0 ? '✓ ' : '') + sym }), h('span', { text: d.name(i) })])]
          .concat(q.ranking.enabled ? [h('td', { text: (function () { var m = E.match(d, q, i).score; return m === null ? '–' : Math.round(m) + ' %'; })() })] : [])
          .concat(cols.map(function (c) { var v = d.value(c, i); return h('td', { class: c === 'perf1d' ? signCls(v) : null, text: d.text(c, i) }); })));
    }));
    return h('div', { class: 'sc-tablewrap', role: 'region', 'aria-label': 'Ergebnistabelle, horizontal scrollbar', tabindex: '0' }, h('table', { class: 'sc-table' }, [h('thead', {}, head), body]));
  }
  function lazySparks(scope) {
    var slots = scope.querySelectorAll('.sc-spark-slot');
    if (!slots.length) return;
    var load = function (slot) {
      var sym = slot.getAttribute('data-sym');
      adapter.sparkSeries(sym).then(function (pts) {
        if (!pts || pts.length < 2) return;
        /* C06 klein: der eine Chart (assets/vu-chart.js), Tagesschluss 1 Jahr */
        var vals = pts.slice(-252).map(function (p) { return p[1]; });
        if (window.VUChart && window.VUChart.sparkline) { slot.innerHTML = window.VUChart.sparkline(vals, { width: 74, height: 30 }); slot.classList.add('is-on'); slot.setAttribute('role', 'img'); slot.setAttribute('aria-label', 'Kursverlauf 1 Jahr ' + sym); }
        else slot.replaceWith(C.sparkline(pts, { label: 'Kursverlauf 1 Jahr ' + sym }));
      });
    };
    if (!('IntersectionObserver' in window)) { [].forEach.call(slots, load); return; }
    var io = new IntersectionObserver(function (en) { en.forEach(function (x) { if (x.isIntersecting) { io.unobserve(x.target); load(x.target); } }); }, { rootMargin: '200px' });
    [].forEach.call(slots, function (s) { io.observe(s); });
  }
  function compareBar() {
    var n = state.selected.length;
    return h('div', { class: 'sc-comparebar', role: 'region', 'aria-label': 'Vergleichsauswahl' }, [h('span', { text: n + (n === 1 ? ' Aktie' : ' Aktien') + ' ausgewählt' }),
      h('button', { class: 'sc-btn', type: 'button', disabled: n < 2 ? true : null, onclick: function () { var c = state.selected.slice(); state.select = false; state.selected = []; go({ view: 'compare', cmp: c }); window.scrollTo(0, 0); } }, n < 2 ? 'Mind. 2 wählen' : 'Vergleichen')]);
  }

  // ------------------------------------------------------------ SORT
  function openSort() {
    var q = state.query, s = openSheet({ title: 'Sortieren & Ansicht', foot: true });
    var dir = q.sort.dir, field = q.sort.field, view = q.view;
    var tiles = h('div', { class: 'sc-viewtiles', role: 'radiogroup', 'aria-label': 'Ansicht' });
    var paintTiles = function () { tiles.replaceChildren.apply(tiles, [['cards', 'Liste', 'list'], ['grid', 'Karten', 'cards'], ['compact', 'Kompakt', 'screen'], ['table', 'Tabelle', 'table']].map(function (v) {
      return h('button', { type: 'button', role: 'radio', 'aria-checked': String(view === v[0]), onclick: function () { view = v[0]; paintTiles(); } }, [icon(v[2]), v[1]]); })); };
    paintTiles();
    s.body.append(h('p', { class: 'sc-label', style: { marginTop: '4px' }, text: 'Ansicht' }), tiles, h('p', { class: 'sc-label', text: 'Sortieren nach' }));
    var dirSeg = h('div', { class: 'sc-seg', role: 'group', 'aria-label': 'Richtung' });
    var paintDir = function () { dirSeg.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(dir === 'desc'), onclick: function () { dir = 'desc'; paintDir(); } }, [icon('sort'), 'Absteigend']), h('button', { type: 'button', 'aria-pressed': String(dir === 'asc'), onclick: function () { dir = 'asc'; paintDir(); } }, [icon('sort'), 'Aufsteigend'])); };
    paintDir();
    var list = h('div', { class: 'sc-enum', role: 'radiogroup', 'aria-label': 'Sortieren nach' });
    SORTS.forEach(function (x) {
      if (x[0] === 'match' && !q.ranking.enabled) return;
      var cov = x[0] === 'match' || x[0] === 'name' ? null : ds().coverage(x[0]);
      list.append(h('label', {}, [h('input', { type: 'radio', name: 'sc-sort', value: x[0], checked: field === x[0] ? true : null, onchange: function () { field = x[0]; } }), h('span', { text: x[1] }), cov !== null ? h('small', { text: nf(cov) + ' Werte' }) : null]));
    });
    s.body.append(list, h('p', { class: 'sc-label', text: 'Reihenfolge' }), dirSeg, h('p', { class: 'sc-note', text: 'Aktien ohne Wert stehen immer am Ende. Nach dem Quant Score sortiert die Quant-Rangliste, der Screener noch nicht. „Übereinstimmung“ erscheint, sobald du in „Screen bauen“ ein Ranking aktivierst.' }));
    s.foot.append(h('button', { class: 'sc-btn sc-btn-primary', type: 'button', onclick: function () { var n = Q.clone(state.query); n.sort = { field: field, dir: dir }; n.view = view; go({ query: n }, { replace: true }); } }, 'Übernehmen'));
  }

  // ------------------------------------------------------------ LIBRARY
  var openLibrary = needsData(function (opts) {
    opts = opts || {};
    state.targetGroup = opts.target || null;
    var s = openSheet({ title: 'Filter hinzufügen', full: true, focus: opts.focus ? 'input[type=search]' : null });
    var input = h('input', { type: 'search', placeholder: 'Filter suchen – z. B. ROIC, 200, Umsatz', 'aria-label': 'Kriterien durchsuchen', autocomplete: 'off', enterkeyhint: 'search' });
    var results = h('div', {});
    s.body.append(h('div', { class: 'sc-search' }, h('label', {}, [icon('search'), input])), results);
    var active = {}; Q.filters(state.query).forEach(function (f) { active[f.field] = f; });
    var group = opts.persp ? 'p:' + opts.persp : opts.group || null; // null = Perspektiven, 'all' = alle Filter, 'p:<id>' = Perspektive
    var titleEl = s.head.querySelector('h2');
    function item(f) {
      var cov = f.available ? ds().coverage(f.id) : 0, usable = f.available && cov > 0;
      var g = F.group(f.group);
      return h('button', { class: 'sc-libitem' + (usable ? '' : ' is-off') + (active[f.id] ? ' is-active' : ''), type: 'button', onclick: function () { openDetail(f.id, { filter: active[f.id] || null, fromLibrary: true }); } }, [
        h('span', { class: 'sc-libicon', 'aria-hidden': 'true' }, icon(g.icon)),
        h('div', {}, [h('b', { text: f.label }), h('span', { text: usable ? (f.europeOnly ? 'Nur europäische Aktien · ' : '') + f.sub : (f.available ? 'Aktuell keine Werte im Universum' : f.reason || 'Daten folgen') })]),
        usable ? null : verdictEl('none', f.available ? 'keine Werte' : lockShort(f)),
        h('span', { class: 'sc-libadd', 'aria-hidden': 'true' }, icon(active[f.id] ? 'edit' : 'plus'))]);
    }
    function paint() {
      var term = input.value.trim();
      results.replaceChildren();
      var all = F.list({});
      if (term) {
        titleEl.textContent = 'Filter hinzufügen';
        var found = F.search(term, {});
        results.append(h('p', { class: 'sc-when', style: { marginTop: '0' }, text: found.length + (found.length === 1 ? ' Ergebnis' : ' Ergebnisse') }));
        if (!found.length) results.append(h('div', { class: 'sc-state' }, [h('h3', { text: 'Kein Kriterium gefunden' }), h('p', { text: 'Versuche einen anderen Begriff.' })]));
        else results.append(h('div', { class: 'sc-libitems' }, found.map(item)));
        return;
      }
      if (!group) {
        titleEl.textContent = 'Filter hinzufügen';
        var cats = h('div', { class: 'sc-plist sc-cats' });
        var availN = function (list) { return list.filter(function (f) { return f.available; }).length; };
        PERSP.forEach(function (p) {
          cats.append(perspRow(p, { onPick: function () { group = 'p:' + p.id; paint(); s.body.scrollTo(0, 0); } }));
        });
        cats.append(h('button', { class: 'sc-prow', type: 'button', onclick: function () { group = 'all'; paint(); s.body.scrollTo(0, 0); } },
          [glyphHud('hits', 40), h('span', { class: 'sc-prow-main' }, [h('b', { text: 'Alle Filter' }), h('span', { text: 'Alphabetisch nach Bereich' })]), h('span', { class: 'sc-prow-n sc-num', text: String(availN(all)) }), icon('next')]));
        results.append(cats);
        /* Bisher auf der Startseite: der Satz zu den Perspektiven und die gesperrten Kriterien mit ihrem Grund. */
        results.append(h('div', { class: 'sc-gap-m' }, helpLine('Dieselben Blickwinkel wie auf jeder Aktienseite.')), lockedCard(), h('div', { class: 'sc-gap-s' }, helpLine('Kriterien ohne echte Datenquelle bleiben sichtbar, aber gesperrt. Wir simulieren nichts.')));
        return;
      }
      var pdef = group.indexOf('p:') === 0 ? perspById(group.slice(2)) : null;
      var gdef = group === 'all' || pdef ? null : F.group(group);
      var fields = group === 'all' ? all : pdef ? all.filter(function (f) { return perspOf(f) === pdef; }) : all.filter(function (f) { return f.group === group; });
      titleEl.textContent = pdef ? pdef.label : gdef ? gdef.label : 'Alle Filter';
      results.append(h('div', { class: 'sc-libback' }, [h('button', { class: 'sc-link', type: 'button', onclick: function () { group = null; paint(); } }, [icon('back'), 'Perspektiven']),
        h('span', { class: 'sc-note', text: fields.filter(function (f) { return f.available; }).length + ' Filter' })]));
      if (pdef && pdef.groups && pdef.groups.length > 1) {
        pdef.groups.forEach(function (gid) {
          var sub = fields.filter(function (f) { return f.group === gid; });
          if (!sub.length) return;
          results.append(h('p', { class: 'sc-when', text: F.group(gid).label }), h('div', { class: 'sc-libitems' }, sub.map(item)));
        });
      } else results.append(h('div', { class: 'sc-libitems' }, fields.map(item)));
      if (pdef) (pdef.soon || []).forEach(function (x) { results.append(h('div', { class: 'sc-libitem is-off is-soon' }, [h('span', { class: 'sc-libicon', 'aria-hidden': 'true' }, icon('plus')), h('div', {}, [h('b', { text: x[0] }), h('span', { text: x[1] })]), verdictEl('none', 'bald')])); });
    }
    input.addEventListener('input', debounce(paint, 80));
    paint();
  });

  // ------------------------------------------------------------ DETAIL
  /** Runde Skalenwerte fuer den Slider: 1-2-2,5-5-Raster bzw. Zehnerpotenzen. */
  function niceTicks(lo, hi, log) {
    var out = [];
    if (log) { for (var e = Math.ceil(Math.log10(lo)); e <= Math.floor(Math.log10(hi)); e++) out.push(Math.pow(10, e)); }
    else {
      var raw = (hi - lo) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw))), step = [1, 2, 2.5, 5, 10].map(function (m) { return m * mag; }).filter(function (x) { return x >= raw; })[0] || raw;
      for (var v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Number(v.toPrecision(10)));
    }
    if (out.length > 6) out = out.filter(function (_, i) { return i % 2 === 0; });
    return out;
  }
  function niceRound(v) { if (!isFinite(v) || v === 0) return v; var p = Math.pow(10, Math.floor(Math.log10(Math.abs(v))) - 1); return Math.round(v / p) * p; }
  function openDetail(fieldId, opts) {
    opts = opts || {};
    var f = F.field(fieldId), d = ds();
    var editing = opts.filter || null;
    var s = openSheet({ title: 'Kriterium', full: f.kind === 'enum', back: !!opts.fromLibrary, foot: true });
    var meta = h('div', { class: 'sc-meta' }, [h('span', { class: 'sc-pill', text: F.group(f.group).label }), f.timeframe ? h('span', { class: 'sc-pill', text: f.timeframe }) : null,
      h('span', { class: 'sc-pill', text: { fundamentals: 'Fundamentaldaten', price: 'Kursdaten', technical: 'Tagesschlusskurse', master: 'Wertpapierstamm', classification: 'SIC', factor: 'Quant V2 Faktorevidenz', estimates: 'Schätzungen', technicalIntelligence: 'Chartbild (Wochenchart, Szenario)', supertrader: 'Supertrader-Kandidaten', technicalWorld: 'Technical (Tages-OHLCV)' }[f.source] || f.source })]);
    var pp = perspOf(f);
    var TF = { TTM: '12 Monate', FY: 'Geschäftsjahr', '1D': '1 Tag', '1W': '1 Woche', '1M': '1 Monat', '3M': '3 Monate', '6M': '6 Monate', '1Y': '1 Jahr', YTD: 'seit Jahresbeginn', '3Y': '3 Jahre', '10Y': '10 Jahre' };
    s.body.append(h('div', { class: 'sc-dhead' }, [h('div', {}, [h('p', { class: 'vu-ltag', text: pp.label + ' · ' + F.group(f.group).label }), h('h3', { text: f.timeframe ? f.label.replace(/ \((TTM|FY|1J|YTD)\)$/, '') : f.label })]), f.timeframe ? h('span', { class: 'sc-dhead-tf', text: TF[f.timeframe] || f.timeframe }) : null]));
    if (f.kind !== 'number') s.body.append(h('div', { class: 'sc-dbox' }, helpLine(f.desc || f.reason || f.question || '')), meta);
    if (!f.available || !E.isAvailable(d, f.id)) {
      s.body.append(h('div', { class: 'sc-card sc-state' }, [h('h3', { text: 'Keine Daten verfügbar' }), h('p', { text: f.reason || 'Für dieses Kriterium liegen im aktuellen Universum keine Werte vor.' })]));
      s.foot.append(h('button', { class: 'sc-btn sc-btn-secondary', type: 'button', onclick: closeTop }, 'Schließen'));
      return;
    }
    var draft = editing ? Q.clone(editing) : opts.draft ? Q.clone(opts.draft) : null;
    var live = h('div', { class: 'sc-live', 'aria-live': 'polite' });
    var apply = h('button', { class: 'sc-btn sc-btn-primary', type: 'button' });
    function draftQuery() {
      var base = editing ? Q.removeFilter(state.query, editing.id) : state.query;
      try { return Q.addFilter(base, draft, editing ? groupOf(editing.id) : state.targetGroup); } catch (e) { return null; }
    }
    var updateLive = debounce(function () {
      var dq = draftQuery();
      if (!dq) { live.replaceChildren(h('span', { text: 'Bitte einen gültigen Wert eingeben' })); apply.disabled = true; return; }
      apply.disabled = false;
      var r = adapter.screenSync(dq.query, { limit: 0 }), alone = r.perFilter[dq.filter.id];
      live.replaceChildren.apply(live, [h('div', {}, [h('b', { class: 'sc-num', text: nf(r.total) }), h('span', { text: Q.count(state.query) - (editing ? 1 : 0) > 0 ? ' Treffer zusammen mit deinen anderen Filtern' : ' Treffer' })]), f.kind === 'number' ? null : h('span', { class: 'sc-num', text: alone ? nf(alone.pass) + ' erfüllen allein' : '' })].filter(Boolean));
      apply.textContent = opts.toResults ? nf(r.total) + ' Treffer zeigen' : (editing ? 'Regel ändern' : 'Regel übernehmen') + ' · ' + nf(r.total) + ' Treffer';
      if (repaintViz) repaintViz();
    }, 90);
    var repaintViz = null;

    if (f.kind === 'enum') {
      var opt = E.enumOptions(d, f.id);
      var chosen = new Set(draft ? draft.value : []);
      draft = { field: f.id, op: 'in', value: Array.from(chosen) };
      var filterInput = opt.length > 8 ? h('input', { type: 'search', placeholder: 'Werte filtern', 'aria-label': 'Werte filtern' }) : null;
      var box = h('div', { class: 'sc-enum', role: 'group', 'aria-label': f.label });
      var paintEnum = function () {
        var t = filterInput ? filterInput.value.trim().toLowerCase() : '';
        box.replaceChildren.apply(box, opt.filter(function (o) { return !t || beide(o.label).toLowerCase().indexOf(t) >= 0 || o.value.toLowerCase().indexOf(t) >= 0; }).map(function (o) {
          return h('label', {}, [h('input', { type: 'checkbox', checked: chosen.has(o.value) ? true : null, onchange: function () { if (this.checked) chosen.add(o.value); else chosen.delete(o.value); draft.value = Array.from(chosen); updateLive(); } }), h('span', { text: o.label }), h('small', { class: 'sc-num', text: nf(o.count) })]);
        }));
      };
      if (filterInput) { filterInput.addEventListener('input', paintEnum); s.body.append(h('div', { class: 'sc-search' }, h('label', {}, [icon('search'), filterInput]))); }
      paintEnum();
      var missing = d.size - opt.reduce(function (a, o) { return f.multi ? a : a + o.count; }, 0);
      s.body.append(h('p', { class: 'sc-label', text: 'Auswahl (mehrere möglich)' }), box, !f.multi && missing ? h('p', { class: 'sc-note', text: nf(missing) + ' Aktien ohne Zuordnung werden durch diesen Filter ausgeschlossen.' }) : '');
      if (f.id === 'country' || f.id === 'region' || f.id === 'companyType') s.body.append(h('p', { class: 'sc-note', text: 'Das aktuelle Universum umfasst US-Stammaktien an ihrer Primärbörse. Weitere Länder und Wertpapierarten folgen mit neuen Datenquellen.' }));
    } else if (f.kind === 'bool') {
      draft = draft || { field: f.id, op: 'is', value: true };
      var seg = h('div', { class: 'sc-seg', role: 'group', 'aria-label': f.label });
      var paintBool = function () { seg.replaceChildren(h('button', { type: 'button', 'aria-pressed': String(draft.value === true), onclick: function () { draft.value = true; paintBool(); updateLive(); } }, 'Ja'), h('button', { type: 'button', 'aria-pressed': String(draft.value === false), onclick: function () { draft.value = false; paintBool(); updateLive(); } }, 'Nein')); };
      paintBool();
      s.body.append(h('p', { class: 'sc-label', text: 'Bedingung' }), seg);
    } else {
      var hist = E.histogram(d, f.id, 30);
      var dom = f.domain ? [f.domain[0], f.domain[1]] : [hist.lo, hist.hi];
      var isLog = hist.log && !f.domain;
      if (!draft) {
        var pre = f.presets && f.presets[0];
        draft = pre ? { field: f.id, op: pre[1], value: pre[2], value2: pre[3] } : { field: f.id, op: 'gt', value: niceRound(hist.median) };
        if (draft.op === 'gte') draft.op = 'gt';
        if (draft.op === 'lte') draft.op = 'lt';
      }
      if (draft.op === 'between' && (draft.value2 === null || draft.value2 === undefined)) draft.value2 = niceRound(hist.p90);
      var ops = h('div', { class: 'sc-ops', role: 'group', 'aria-label': 'Bedingung' });
      var inputs = h('div', {});
      var readout = h('div', { class: 'sc-readout sc-num', 'aria-live': 'polite' });
      var ticks = h('div', { class: 'sc-ticks sc-num', 'aria-hidden': 'true' });
      var isTech = f.tech === 'sma' || f.tech === 'ema' || f.tech === 'cross';
      var techRef = f.tech === 'cross' ? 'SMA 200' : (f.tech === 'ema' ? 'EMA ' : 'SMA ') + f.period;
      var fmtV = function (v) { return F.format(f, v, { signed: false }); };
      var paintReadout = function () {
        var t;
        if (isTech && draft.value === 0 && (draft.op === 'gt' || draft.op === 'gte')) t = 'Über ' + techRef;
        else if (isTech && draft.value === 0 && (draft.op === 'lt' || draft.op === 'lte')) t = 'Unter ' + techRef;
        else if (draft.op === 'between') t = fmtV(draft.value) + ' – ' + fmtV(draft.value2);
        else t = ({ gt: 'über ', gte: 'ab ', lt: 'unter ', lte: 'bis ', eq: '= ' })[draft.op] + fmtV(draft.value);
        /* Grosse Schwelle (FX05): „über +20 %“ */
        var m = /^(über|ab|unter|bis|=) (.*)$/.exec(t);
        readout.replaceChildren.apply(readout, m ? [h('small', { text: m[1] }), h('b', { text: (f.unit === 'pct' && draft.value > 0 && /^\d/.test(m[2]) ? '+' : '') + m[2] })] : [h('b', { text: t })]);
      };
      var presets = h('div', { class: 'sc-presets' });
      var toPos = function (v) { if (isLog) { var a = Math.log10(dom[0]), b = Math.log10(dom[1]); return Math.round(((Math.log10(Math.max(v, dom[0])) - a) / (b - a)) * 1000); } return Math.round(((v - dom[0]) / (dom[1] - dom[0])) * 1000); };
      var fromPos = function (p) { var t = Math.max(0, Math.min(1000, p)) / 1000; if (isLog) return niceRound(Math.pow(10, Math.log10(dom[0]) + t * (Math.log10(dom[1]) - Math.log10(dom[0])))); var v = dom[0] + t * (dom[1] - dom[0]); var st = f.domain ? f.domain[2] : niceRound((dom[1] - dom[0]) / 100) || 1; return Number((Math.round(v / st) * st).toPrecision(8)); };
      var numInput = function (key) {
        var unit = F.inputUnit(f, draft[key]);
        var inp = h('input', { type: 'text', inputmode: 'decimal', value: F.toInput(f, draft[key]).replace('.', ','), 'aria-label': key === 'value' ? (draft.op === 'between' ? 'Von' : 'Wert') : 'Bis' });
        var unitEl;
        if (f.unit === 'usd' && f.id !== 'price' && f.id !== 'eps') {
          unitEl = h('select', { 'aria-label': 'Einheit' }, ['Mio. $', 'Mrd. $'].map(function (u) { return h('option', { value: u, selected: u === unit ? true : null }, u); }));
          unitEl.addEventListener('change', function () { var v = F.fromInput(f, inp.value, unitEl.value); if (v !== null) { draft[key] = v; syncSliders(); updateLive(); } });
        } else unitEl = unit ? h('em', { text: unit }) : null;
        inp.addEventListener('input', function () { var v = F.fromInput(f, inp.value, unitEl && unitEl.value); if (v === null) { apply.disabled = true; return; } draft[key] = v; syncSliders(); updateLive(); paintPresets(); });
        return { el: h('label', { class: 'sc-input' }, [inp, unitEl]), inp: inp, unitEl: unitEl };
      };
      var sliderWrap = h('div', {}), fields = {}, sliders = {};
      var syncSliders = function () {
        paintReadout();
        ['value', 'value2'].forEach(function (k) { if (sliders[k]) { sliders[k].value = toPos(draft[k]); } });
        if (draft.op === 'between' && sliders.track) { var a = toPos(draft.value) / 10, b = toPos(draft.value2) / 10; sliders.track.style.left = a + '%'; sliders.track.style.width = Math.max(0, b - a) + '%'; }
        else if (sliders.value) { var p = toPos(draft.value) / 10, on = 'var(--sc-accent)', off = 'var(--sc-surface-3)'; sliders.value.style.setProperty('--track', draft.op === 'lt' || draft.op === 'lte' ? 'linear-gradient(90deg,' + on + ' 0 ' + p + '%,' + off + ' ' + p + '%)' : draft.op === 'eq' ? off : 'linear-gradient(90deg,' + off + ' 0 ' + p + '%,' + on + ' ' + p + '%)'); }
      };
      var setFromSlider = function (k, pos) {
        draft[k] = fromPos(pos);
        if (draft.op === 'between' && draft.value > draft.value2) { var t = draft.value; draft.value = draft.value2; draft.value2 = t; }
        if (fields[k]) { fields[k].inp.value = F.toInput(f, draft[k]).replace('.', ','); if (fields[k].unitEl && fields[k].unitEl.tagName === 'SELECT') fields[k].unitEl.value = F.inputUnit(f, draft[k]); }
        syncSliders(); updateLive(); paintPresets();
      };
      var paintInputs = function () {
        fields = {}; sliders = {};
        fields.value = numInput('value');
        var row = h('div', { class: 'sc-inputs' }, [fields.value.el]);
        if (draft.op === 'between') { fields.value2 = numInput('value2'); row.append(h('span', { class: 'sc-muted', text: 'bis' }), fields.value2.el); }
        inputs.replaceChildren(row);
        if (draft.op === 'between') {
          sliders.track = h('i');
          sliders.value = h('input', { type: 'range', class: 'sc-range', min: '0', max: '1000', step: '1', 'aria-label': 'Untere Grenze', oninput: function () { setFromSlider('value', Number(this.value)); } });
          sliders.value2 = h('input', { type: 'range', class: 'sc-range', min: '0', max: '1000', step: '1', 'aria-label': 'Obere Grenze', oninput: function () { setFromSlider('value2', Number(this.value)); } });
          sliderWrap.replaceChildren(h('div', { class: 'sc-dual' }, [h('div', { class: 'sc-dual-track' }, sliders.track), sliders.value, sliders.value2]));
        } else {
          sliders.value = h('input', { type: 'range', class: 'sc-range', min: '0', max: '1000', step: '1', 'aria-label': f.label + ' Schwelle', oninput: function () { setFromSlider('value', Number(this.value)); } });
          sliderWrap.replaceChildren(sliders.value);
        }
        sliderWrap.append(ticks);
        ticks.replaceChildren.apply(ticks, niceTicks(dom[0], dom[1], isLog).map(function (v) { return h('span', { style: { left: toPos(v) / 10 + '%' }, text: F.format(f, v, { signed: false }).replace(/\u00a0(Mrd|Mio|Bio|Tsd)\.\u00a0\$/, '\u00a0$1.') }); }));
        syncSliders();
      };
      var paintOps = function () {
        ops.replaceChildren.apply(ops, (isTech ? [['gt', 'Über (>)'], ['lt', 'Unter (<)'], ['between', 'Bereich'], ['eq', 'Gleich']] : [['gt', 'Größer als'], ['lt', 'Kleiner als'], ['between', 'Bereich'], ['eq', 'Gleich']]).map(function (o) {
          var on = draft.op === o[0] || (o[0] === 'gt' && draft.op === 'gte') || (o[0] === 'lt' && draft.op === 'lte');
          return h('button', { type: 'button', 'aria-pressed': String(on), onclick: function () {
            draft.op = o[0];
            if (o[0] === 'between') { if (draft.value2 === null || draft.value2 === undefined || draft.value2 <= draft.value) draft.value2 = niceRound(Math.max(draft.value, hist.p90)); if (draft.value2 <= draft.value) draft.value2 = niceRound(draft.value * 2 || 1); }
            paintOps(); paintInputs(); updateLive(); paintPresets();
          } }, o[1]);
        }));
      };
      var presetN = {};
      var presetCount = function (p) {
        var k = p.join('|'); if (presetN[k] !== undefined) return presetN[k];
        try { var base = editing ? Q.removeFilter(state.query, editing.id) : state.query; presetN[k] = adapter.screenSync(Q.addFilter(base, { field: f.id, op: p[1], value: p[2], value2: p[3] }).query, { limit: 0 }).total; } catch (e) { presetN[k] = null; }
        return presetN[k];
      };
      var paintPresets = function () {
        presets.replaceChildren.apply(presets, (f.presets || []).map(function (p) {
          var on = draft.op === p[1] && draft.value === p[2] && (p[1] !== 'between' || draft.value2 === p[3]), n = presetCount(p);
          return h('button', { class: 'sc-preset', type: 'button', 'aria-pressed': String(on), 'data-n': n === null ? null : nf(n), onclick: function () { draft.op = p[1]; draft.value = p[2]; draft.value2 = p[3] === undefined ? null : p[3]; paintOps(); paintInputs(); updateLive(); paintPresets(); } }, String(p[0]).replace(/^>\s?/, 'über ').replace(/^<\s?/, 'unter '));
        }));
      };
      paintOps(); paintInputs(); paintPresets();
      var histSlot = h('div', {}), vizSlot = h('div', {});
      repaintViz = function () {
        var test = E.compile(d, { field: f.id, op: draft.op, value: draft.value, value2: draft.value2 });
        var inRange = function (b) { var mid = hist.log ? Math.sqrt(b.lo * b.hi) : (b.lo + b.hi) / 2; var t = { gt: mid > draft.value, gte: mid >= draft.value, lt: mid < draft.value, lte: mid <= draft.value, between: mid >= draft.value && mid <= draft.value2, eq: b.lo <= draft.value && b.hi >= draft.value }; return t[draft.op]; };
        histSlot.replaceChildren(C.histogram(hist, { inRange: inRange, markers: draft.op === 'between' ? [draft.value, draft.value2] : [draft.value], markerLabel: fmtV, fmt: fmtV, label: 'Verteilung von ' + f.label + ' im Universum' }));
        var pass = 0; for (var j = 0; j < d.size; j++) if (test(j) === true) pass++;
        var share = hist.total ? pass / hist.total * 100 : 0;
        hintSlot.replaceChildren(h('div', { class: 'sc-kvlist' }, [h('div', { class: 'sc-kvrow' }, [h('b', { text: 'Passen zur Regel' }), h('b', { class: 'sc-num', text: nf(pass) })]),
          h('div', { class: 'sc-kvrow' }, [h('b', { text: 'Ohne Angabe (fallen raus)' }), h('b', { class: 'sc-num', text: nf(d.size - hist.total) })]),
          h('p', { class: 'sc-note', text: share.toLocaleString('de-DE', { maximumFractionDigits: share < 10 ? 1 : 0 }) + ' % der Aktien mit Wert erfüllen diese Bedingung allein. Median im Universum: ' + fmtV(hist.median) + '.' })]));
        if (f.tech === 'sma' || f.tech === 'ema' || f.tech === 'cross') {
          var above = (draft.op === 'gt' || draft.op === 'gte' || draft.op === 'between') && draft.value >= 0;
          var ref = f.tech === 'cross' ? 'SMA200' : (f.tech === 'ema' ? 'EMA' : 'SMA') + f.period, subj = f.tech === 'cross' ? 'SMA50' : 'Kurs';
          var n = 0; for (var i = 0; i < d.size; i++) if (test(i) === true) n++;
          vizSlot.replaceChildren(h('div', { class: 'sc-techviz' }, [h('div', { class: 'sc-legend', style: { marginTop: 0, marginBottom: '6px' } }, [h('span', { style: { color: 'var(--sc-accent)' } }, [h('i'), subj]), h('span', { style: { color: 'var(--sc-dim)' } }, [h('i'), ref]), h('span', { text: 'Schema, keine echte Kurve' })]), C.techSchema(f.tech, above)]),
            h('div', { class: 'sc-status' }, [h('span', { class: 'sc-okdot' }, icon('check')), h('p', { text: subj + ' ' + (above ? 'über ' : 'unter ') + ref + ': trifft aktuell auf ' + nf(n) + ' von ' + nf(hist.total) + ' Aktien zu.' })]));
        }
      };
      var hintSlot = h('div', {});
      /* Konzept FX05: grosse Schwelle, Verteilung des Universums mit Regler direkt darunter, Stufen mit Trefferzahl.
         Bedingung, Eingabefeld, Zahlen und Herkunft stehen zugeklappt unter „Genau einstellen“. */
      var euNote = europeOnlyNote([f.id]); if (euNote) s.body.append(euNote);
      s.body.append(h('div', { class: 'sc-bigthr' }, readout), histSlot, sliderWrap);
      if (f.presets && f.presets.length) s.body.append(presets);
      s.body.append(h('div', { class: 'sc-gap-s' }, helpLine('Jede Säule: wie viele der ' + nf(d.size) + ' Aktien diesen Wert haben. Neongrün: deine Auswahl.')));
      /* Geldfilter mit Europa (engine.js#compareColumn): Schwelle in US-Dollar, Euro-Beträge nur für den Vergleich umgerechnet. */
      var euCmp = f.unit === 'usd' && info().europe ? moneyCompareHint(info().europe) : null;
      if (euCmp) s.body.append(h('p', { class: 'sc-note sc-fx-hint', 'data-fx-compare': '', text: euCmp }));
      var fine = h('details', { class: 'sc-fine' }, [h('summary', {}, ['Genau einstellen', icon('chevdown')]), h('div', {}, [ops, inputs, hintSlot])]);
      if (isTech) fine.lastChild.append(h('p', { class: 'sc-label', text: 'So sieht das aus' }), vizSlot);
      if (f.formula && info().formulas && info().formulas[f.formula]) fine.lastChild.append(h('div', { class: 'sc-formula', text: 'Berechnung: ' + info().formulas[f.formula] }));
      fine.lastChild.append(h('div', { class: 'sc-dbox' }, helpLine(f.desc || f.reason || f.question || '')), meta);
      s.body.append(fine);
      repaintViz();
    }
    s.body.append(live);
    if (opts.toResults) live.style.display = 'none'; /* Die Trefferzahl steht im Hauptknopf (FX05). */
    if (state.query.groups.length > 1) {
      var gsel = h('select', { 'aria-label': 'Gruppe' }, state.query.groups.map(function (g, gi) { return h('option', { value: g.id, selected: (editing ? groupOf(editing.id) : state.targetGroup || state.query.groups[state.query.groups.length - 1].id) === g.id ? true : null }, g.name || 'Gruppe ' + (gi + 1)); }));
      gsel.addEventListener('change', function () { state.targetGroup = gsel.value; });
      s.body.append(h('label', { class: 'sc-field', style: { marginTop: '14px' } }, [h('span', { text: 'Gruppe' }), gsel]));
      state.targetGroup = gsel.value;
    }
    if (editing) s.foot.append(h('button', { class: 'sc-btn sc-btn-danger', type: 'button', onclick: function () { go({ query: Q.removeFilter(state.query, editing.id) }, { keepScroll: true }); toast('Filter entfernt'); } }, 'Entfernen'));
    apply.addEventListener('click', function () {
      var dq;
      try {
        if (editing) {
          var tgt = state.targetGroup && groupOf(editing.id) !== state.targetGroup ? state.targetGroup : null;
          dq = Q.updateFilter(state.query, editing.id, draft);
          if (tgt) dq = Q.moveFilter(dq, editing.id, tgt);
        } else dq = Q.addFilter(state.query, draft, state.targetGroup).query;
      } catch (e) { toast('Bitte einen gültigen Wert eingeben'); return; }
      /* App-Konzept 2: auf „Suchen“ bleibt eine neue Bedingung im Satz, Trefferzahl und Liste stehen direkt darunter. */
      if (opts.toResults && state.view !== 'start') go({ query: dq, view: 'results' });
      else go({ query: dq }, { keepScroll: true });
      toast(editing ? 'Regel geändert' : 'Regel hinzugefügt');
    });
    s.foot.append(apply);
    updateLive();
  }
  function groupOf(filterId) { var g = state.query.groups.filter(function (x) { return x.filters.some(function (f) { return f.id === filterId; }); })[0]; return g ? g.id : null; }

  // ------------------------------------------------------------ WHY
  function openWhy(sym) {
    var d = ds(), i = d.indexOf(sym);
    var s = openSheet({ title: 'Erfüllt deinen Filter', foot: true });
    if (i < 0) { s.body.append(h('p', { text: 'Diese Aktie ist nicht im Screener-Universum.' })); return; }
    s.body.append(h('div', { class: 'sc-qr-head' }, [logo(sym), h('div', {}, [h('b', { text: d.name(i) }), h('span', { text: sym + ' · ' + (d.value('sector', i) ? F.enumLabel('sector', d.value('sector', i), d.meta.dict) : 'ohne Sektor') })])]));
    whyList(s.body, sym, true);
    s.foot.append(h('button', { class: 'sc-btn sc-btn-secondary', type: 'button', onclick: function () { closeTop().then(function () { openQuick(sym); }); } }, 'Quick Research'),
      h('a', { class: 'sc-btn sc-btn-primary', href: stockHref(sym) }, 'Aktie öffnen'));
  }
  function whyList(container, sym, withCharts) {
    var d = ds(), i = d.indexOf(sym), q = state.query;
    var groups = E.why(d, q, i);
    if (!groups.length) { container.append(h('p', { class: 'sc-note', text: 'Es sind keine Filter aktiv – jede Aktie des Universums ist ein Treffer.' })); return; }
    container.append(h('p', { class: 'sc-field-desc', text: 'So erfüllt diese Aktie deine Kriterien – mit dem gemessenen Wert.' }));
    var all = [].concat.apply([], groups.map(function (g) { return g.items; }));
    var tally = [[true, '✓', 'erfüllt', 'is-ok'], [false, '✕', 'nicht erfüllt', 'is-no'], [null, '–', 'ohne Daten', 'is-na']].map(function (t) { return { n: all.filter(function (x) { return x.pass === t[0]; }).length, t: t }; });
    container.append(h('p', { class: 'sc-why-tally', role: 'img', 'aria-label': tally.map(function (x) { return x.n + ' ' + x.t[2]; }).join(', ') }, tally.map(function (x) {
      return h('span', { class: x.t[3] + (x.n ? '' : ' is-zero') }, [h('i', { text: x.t[1] }), h('b', { class: 'sc-num', text: String(x.n) }), ' ' + x.t[2]]);
    })));
    groups.forEach(function (g, gi) {
      var passG = g.op === 'OR' ? g.items.some(function (x) { return x.pass === true; }) : g.items.every(function (x) { return x.pass === true; });
      if (groups.length > 1 || g.op === 'OR') container.append(h('p', { class: 'sc-label', text: (g.name || 'Gruppe ' + (gi + 1)) + (g.op === 'OR' ? ' · mindestens ein Kriterium (ODER)' : '') + (passG ? ' ✓' : ' ✗') }));
      var list = h('div', { class: 'sc-why-list' });
      g.items.forEach(function (x) {
        var dot = h('span', { class: 'sc-okdot' + (x.pass === true ? '' : x.pass === null ? ' is-na' : ' is-no'), 'aria-label': x.pass === true ? 'erfüllt' : x.pass === null ? 'keine Daten' : 'nicht erfüllt' }, icon(x.pass === true ? 'check' : x.pass === null ? 'minus' : 'x'));
        var row = h('div', { class: 'sc-why-item' }, [dot, h('div', { style: { minWidth: 0 } }, [h('b', { text: x.label }), h('span', { text: x.pass === true ? 'erfüllt' : x.pass === null ? 'keine Daten verfügbar' : 'nicht erfüllt' })]), h('span', { class: 'sc-v sc-num', text: x.shown })]);
        list.append(row);
        if (withCharts && (x.field.tech === 'sma' && x.field.period >= 50 || x.field.tech === 'cross')) {
          var slot = h('div', { class: 'sc-techviz', style: { marginTop: '-2px' } }, h('div', { class: 'sc-skel', style: { height: '110px' } }));
          list.append(slot);
          adapter.series(sym).then(function (pts) {
            if (!pts) { slot.replaceChildren(h('p', { class: 'sc-note', text: 'Kursreihe nicht verfügbar.' })); return; }
            var pc = C.priceChart(pts.slice(-260), { label: 'Kurs mit SMA50 und SMA200' });
            if (!pc.svg) { slot.remove(); return; }
            var ref = x.field.tech === 'cross' ? 'SMA50 liegt ' + (pc.sma50 > pc.sma200 ? 'über' : 'unter') + ' SMA200' : 'Kurs liegt aktuell ' + (x.value > 0 ? 'über' : 'unter') + ' SMA' + x.field.period + ' (' + F.format(x.field, x.value, { signed: true }) + ')';
            slot.replaceChildren(pc.svg, h('div', { class: 'sc-legend' }, [h('span', {}, [h('i', { style: { background: 'var(--sc-text)' } }), 'Kurs']), h('span', { style: { color: 'var(--sc-accent)' } }, [h('i'), 'SMA50']), h('span', { style: { color: 'var(--sc-warn)' } }, [h('i'), 'SMA200'])]), h('p', { text: ref }));
          });
        }
      });
      container.append(list);
    });
    var r = result(), inResult = r.order.indexOf(i) >= 0;
    container.append(inResult ? h('div', { class: 'sc-allgood' }, [h('b', { text: 'Alle Kriterien erfüllt' }), h('span', { text: 'Diese Aktie erfüllt deinen Filter. Das ist kein Anlageurteil.' })])
      : h('div', { class: 'sc-allgood', style: { background: 'var(--sc-down-soft)' } }, [h('b', { style: { color: 'var(--sc-down)' }, text: 'Nicht im aktuellen Ergebnis' }), h('span', { text: 'Mindestens ein Kriterium ist nicht erfüllt oder es fehlen Daten.' })]));
  }

  // ------------------------------------------------------------ QUICK RESEARCH
  function openQuick(sym, opts) {
    opts = opts || {};
    /* Europa: keine Screener-Aktiendatei (Kennzahlen, Chart, Perspektiven) – die Europa-Aktienseite ist das Ziel. */
    if (euRow(sym) >= 0) { location.assign(stockHref(sym)); return; }
    var d = ds(), i = d.indexOf(sym);
    var s = openSheet({ title: 'Aktie', full: true, foot: true, onClose: function () { if (state.stock) { state.stock = null; } } });
    s.stock = true;
    if (i < 0) { s.body.append(h('div', { class: 'sc-state' }, [h('h3', { text: 'Nicht im Screener-Universum' }), h('p', { text: sym + ' gehört nicht zum aktuellen Universum (z. B. ETF oder separate Aktiengattung).' })])); s.foot.append(h('a', { class: 'sc-btn sc-btn-primary', href: stockHref(sym) }, 'Aktie öffnen')); return; }
    var chg = d.value('perf1d', i), r0 = Q.count(state.query) ? result() : null, pos = r0 ? r0.order.indexOf(i) : -1, navEl = null;
    s.body.append(h('div', { class: 'sc-qr-head vu-stockhead' }, [h('div', { class: 'vu-stockhead__top' }, [vuLogo(sym),
      h('div', { class: 'vu-stockhead__name' }, [h('b', { text: d.name(i) }), h('span', { text: sym + ' · ' + subLine(i) })]), watchBtn(sym)]),
      h('div', { class: 'vu-stockhead__price' }, [h('b', { text: priceText(i) }), chgEl(chg, true), h('span', { class: 'vu-stockhead__meta', text: 'Schluss ' + dateDe(info().asOf) })])]));
    /* C05: eine Aktienseite, Perspektive passend zur meistgenutzten Filtergruppe */
    if (window.VUUI && window.VUUI.persp) {
      var pw = h('div', { class: 'sc-qr-persp' });
      pw.innerHTML = window.VUUI.persp(sym, { active: topWorld() });
      s.body.append(pw);
    }
    if (pos >= 0) {
      var items = [].concat.apply([], E.why(d, state.query, i).map(function (g) { return g.items; }));
      s.body.append(h('section', { class: 'vu-box vu-box--ink sc-fromscreen' }, [h('p', { class: 'vu-ltag', text: 'Aus deinem Screen · Treffer ' + nf(pos + 1) + ' von ' + nf(r0.total) }),
        h('div', { class: 'sc-fromscreen-rows' }, items.map(function (x) {
          return h('div', { class: 'sc-kvrow' }, [h('b', { text: shortField(x.field.id) + ' ' + x.shown }), x.pass === true ? verdictEl('strong', condText(x.filter)) : x.pass === false ? verdictEl('weak', 'nicht erfüllt') : verdictEl('none', 'ohne Angabe')]);
        }))]));
      var prev = pos > 0 ? d.symbol(r0.order[pos - 1]) : null, next = pos < r0.order.length - 1 ? d.symbol(r0.order[pos + 1]) : null;
      /* S03 (s03-b): Vor/Zurück durch die Treffer steht unter dem Inhalt der Perspektive. */
      navEl = (h('div', { class: 'sc-qr-nav' }, [
        h('button', { class: 'vu-btn vu-btn--line vu-btn--sm', type: 'button', disabled: prev ? null : true, onclick: function () { closeTop().then(function () { openQuick(prev); }); } }, [icon('back'), prev ? shortName(d.name(r0.order[pos - 1])) : 'Treffer']),
        h('button', { class: 'vu-btn vu-btn--ink vu-btn--sm', type: 'button', disabled: next ? null : true, onclick: function () { closeTop().then(function () { openQuick(next); }); } }, [next ? shortName(d.name(r0.order[pos + 1])) : 'Ende', icon('next')])]));
    }
    var tabs = [['overview', 'Übersicht'], ['numbers', 'Kennzahlen'], ['chart', 'Chart']];
    /* C05: der erste Reiter folgt der Perspektive der meistgenutzten Filter (Zahlen → Kennzahlen, Chart → Chart). */
    var tw = r0 ? topWorld() : 'discover';
    var cur = tw === 'fundamental' ? 'numbers' : tw === 'technical' ? 'chart' : 'overview', panel = h('div', { role: 'tabpanel' });
    var tabEl = h('div', { class: 'sc-tabs', role: 'tablist' });
    function paintTabs() {
      tabEl.replaceChildren.apply(tabEl, tabs.map(function (t) { return h('button', { type: 'button', role: 'tab', 'aria-selected': String(cur === t[0]), onclick: function () { cur = t[0]; paintTabs(); paintPanel(); } }, t[1]); }));
    }
    var research = null, series = null, failed = false;
    function paintPanel() {
      panel.replaceChildren();
      if (cur === 'overview') overview(panel, sym, i, research, failed);
      else if (cur === 'numbers') numbers(panel, research, failed);
      else chartTab(panel, sym, i, series);
    }
    paintTabs(); paintPanel();
    s.body.append(tabEl, panel);
    if (navEl) s.body.append(navEl);
    adapter.research(sym).then(function (r) { research = r; paintPanel(); }).catch(function () { failed = true; paintPanel(); });
    adapter.series(sym).then(function (p) { series = p || []; if (cur === 'chart') paintPanel(); });
    s.foot.append(state.select ? null : h('button', { class: 'sc-btn sc-btn-secondary', type: 'button', onclick: function () { var c = state.cmp.indexOf(sym) >= 0 ? state.cmp : state.cmp.concat([sym]).slice(-3); go({ view: 'compare', cmp: c }); } }, [icon('compare'), 'Vergleich']),
      h('a', { class: 'sc-btn sc-btn-primary', href: stockHref(sym) }, 'Aktie vollständig öffnen'));
  }
  /** Welt der meistgenutzten Filter-Perspektive (fuer die Perspektiven-Leiste C05). */
  function topWorld() {
    var n = {};
    Q.filters(state.query).forEach(function (f) { var p = perspOf(F.field(f.field)); n[p.id] = (n[p.id] || 0) + 1; });
    var best = Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })[0];
    return ({ basis: 'discover', zahlen: 'fundamental', faktoren: 'quant', chart: 'technical', methoden: 'supertrader', investoren: 'hedgefonds' })[best] || 'discover';
  }
  function kv(pairs) { return h('div', { class: 'sc-kv' }, pairs.map(function (p) { return h('div', {}, [h('span', { text: p[0] }), h('b', { class: 'sc-num ' + (p[2] || ''), text: p[1] })]); })); }
  function overview(panel, sym, i, research, failed) {
    var d = ds(), q = state.query;
    if (Q.count(q) && result().order.indexOf(i) < 0) { panel.append(h('p', { class: 'sc-label', text: 'Erfüllt deinen Filter?' })); whyList(panel, sym, false); }
    var metrics = E.cardMetrics(q, 4);
    var base = ['marketCap', 'pe', 'ps', 'evEbitda', 'revenueGrowth', 'grossMargin', 'roic', 'fcfYield', 'beta', 'distance52wHigh', 'perf1y', 'volatility'];
    var ids = metrics.concat(base.filter(function (b) { return metrics.indexOf(b) < 0; })).slice(0, 12);
    var VQ = { FOREIGN_FILER: 'Ausländischer Emittent ohne US-Quartalsberichte: Das Verhältnis des US-Papiers (ADR) zur Stammaktie ist unbekannt.', NON_USD_REPORTING: 'Die Geschäftszahlen sind nicht in US-Dollar berichtet; Kurs und Gewinn je Aktie wären vermischt.', IMPLAUSIBLE_SHARE_BASIS: 'Die gemeldete Aktienzahl passt nicht zum gehandelten Papier.' };
    if (d.cols.vq && d.cols.vq[i] && d.cols.vq[i] !== 'OK') panel.append(h('div', { class: 'sc-card', style: { padding: '12px 14px', margin: '14px 0 0', borderColor: 'var(--sc-warn)' } }, [h('b', { text: 'Bewertung zurückgehalten' }), h('p', { class: 'sc-note', style: { margin: '2px 0 0' }, text: (VQ[d.cols.vq[i]] || '') + ' Marktkapitalisierung, KGV und weitere Bewertungskennzahlen werden deshalb nicht gezeigt. Margen und Wachstum bleiben gültig.' })]));
    panel.append(h('p', { class: 'sc-label', text: 'Wichtige Kennzahlen' }), kv(ids.map(function (id) { var v = d.value(id, i); return [fieldName(id), d.text(id, i), F.field(id).unit === 'pct' && F.field(id).group !== 'quality' && F.field(id).group !== 'valuation' ? signCls(v) : '']; })));
    // Faktorevidenz
    var fac = [['qualityFactor', 'Qualität'], ['growthFactor', 'Wachstum'], ['momentumFactor', 'Momentum'], ['valueFactor', 'Bewertung'], ['profitabilityFactor', 'Profitabilität'], ['riskFactor', 'Risiko']];
    var facBox = h('div', { class: 'sc-card', style: { padding: '8px 14px' } });
    var any = false;
    fac.forEach(function (x) {
      var v = d.value(x[0], i);
      if (v !== null) any = true;
      facBox.append(h('div', { class: 'sc-weight', style: { padding: '8px 0' } }, [h('div', { class: 'sc-weight-head' }, [h('span', { text: x[1] }), h('output', { class: 'sc-num', text: v === null ? '–' : Math.round(v) })]),
        h('div', { class: 'sc-step-bar', style: { marginTop: '6px' } }, h('i', { style: { width: (v || 0) + '%', background: 'var(--sc-accent)' } }))]));
    });
    panel.append(h('p', { class: 'sc-label', text: 'Quant V2 · Faktorevidenz' }), any ? facBox : h('p', { class: 'sc-note', text: 'Für diese Aktie liegt keine Faktorevidenz vor.' }),
      h('p', { class: 'sc-note', text: 'Einzelfaktoren 0–100 im Branchenvergleich. Den Quant Score zeigen die Aktienseite in Quant und die Quant-Rangliste.' }));
    // Unternehmen
    var was = d.cols.was[i];
    panel.append(h('p', { class: 'sc-label', text: 'Unternehmen' }),
      h('p', { style: { margin: '0 0 10px' }, text: was || 'Keine Unternehmensbeschreibung verfügbar.' , class: was ? null : 'sc-note' }),
      kv([['Sektor (aus SIC)', d.value('sector', i) ? F.enumLabel('sector', d.value('sector', i), d.meta.dict) : '–'], ['Branche (SIC)', d.value('industry', i) ? F.enumLabel('industry', d.value('industry', i), d.meta.dict) : '–'],
        ['Börse', d.value('exchange', i) || '–'], ['Erster Handelstag', d.cols.ipo[i] ? dateDe(d.cols.ipo[i]) : '–'], ['Index', (d.cols.idx[i] || []).map(function (x) { return F.enumLabel('index', x); }).join(', ') || '–'], ['Umsatz (TTM)', F.format('revenue', d.value('revenue', i))]]));
    panel.append(h('div', { class: 'sc-actions' }, [
      h('a', { class: 'sc-row', href: '/vu2/?view=stock&ticker=' + encodeURIComponent(sym) }, [icon('vu'), h('div', { class: 'sc-row-main' }, [h('b', { text: 'Quant-Analyse' }), h('span', { text: 'Faktoren, Technik und Fundamentaldaten in Vision Universe Quant' })]), icon('next')]),
      h('a', { class: 'sc-row', href: stockHref(sym) }, [icon('open'), h('div', { class: 'sc-row-main' }, [h('b', { text: 'Aktienanalyse' }), h('span', { text: 'Vollständige Aktienseite mit Chart und Einordnung' })]), icon('next')])]));
    if (failed) panel.append(h('p', { class: 'sc-note', text: 'Detaildaten konnten nicht geladen werden.' }));
  }
  function numbers(panel, r, failed) {
    if (failed) { panel.append(h('div', { class: 'sc-state' }, [h('h3', { text: 'Kennzahlen nicht verfügbar' }), h('p', { text: 'Die Detaildaten dieser Aktie konnten nicht geladen werden.' })])); return; }
    if (!r) { panel.append(h('div', { class: 'sc-kpis' }, [0, 1, 2, 3].map(function () { return h('div', { class: 'sc-skel', style: { height: '110px' } }); }))); return; }
    var f = r.fundamentals;
    if (!f || !f.available || !f.journey || !f.journey.available) { panel.append(h('div', { class: 'sc-state' }, [h('h3', { text: 'Keine Fundamentaldaten' }), h('p', { text: 'Für diese Aktie liegen keine Jahreszahlen vor.' })])); return; }
    var t = f.journey.tracks;
    function last(arr, n) { return (arr || []).filter(function (p) { return p && p.v !== null && isFinite(p.v); }).slice(-(n || 5)); }
    var items = [
      ['Umsatz', last(t.revenue), 'usd', 'var(--sc-accent)'],
      ['Bruttomarge', last(t.margins && t.margins.gross), 'margin', 'var(--sc-accent)'],
      ['Free Cashflow', last(t.free_cash_flow), 'usd', 'var(--sc-accent)'],
      ['EPS (verwässert)', last(t.eps_diluted), 'eps', 'var(--sc-accent)'],
      ['Nettomarge', last(t.margins && t.margins.net), 'margin', 'var(--sc-accent)'],
      ['Jahresüberschuss', last(t.net_income), 'usd', 'var(--sc-accent)']];
    var grid = h('div', { class: 'sc-kpis' });
    items.forEach(function (it) {
      var s = it[1];
      if (!s.length) return;
      var lastV = s[s.length - 1].v, prev = s.length > 1 ? s[s.length - 2].v : null;
      var val = it[2] === 'usd' ? F.format('revenue', lastV) : it[2] === 'eps' ? F.format('eps', lastV) : F.format('grossMargin', lastV);
      var ch = null, chCls = '';
      if (prev !== null) {
        if (it[2] === 'margin') { var pp = (lastV - prev) * 100; ch = (pp > 0 ? '+' : pp < 0 ? '−' : '') + Math.abs(pp).toLocaleString('de-DE', { maximumFractionDigits: 1 }) + ' Pp.'; chCls = signCls(pp); }
        else if (prev > 0) { var g = lastV / prev - 1; ch = F.format('revenueGrowth', g); chCls = signCls(g); }
      }
      var chart = C.bars(s.map(function (p) { return { fy: p.fy, v: it[2] === 'margin' ? p.v * 100 : p.v }; }), { label: it[0] + ' je Geschäftsjahr' });
      chart.style.setProperty('--kc', it[3]);
      grid.append(h('div', { class: 'sc-kpi' }, [h('span', { text: it[0] }), h('div', {}, [h('b', { class: 'sc-num', text: val }), ch ? h('em', { class: 'sc-num ' + chCls, text: ch }) : null]), chart, h('small', { text: 'GJ ' + s[s.length - 1].fy + (ch ? ' ggü. Vorjahr' : '') })]));
    });
    panel.append(grid, h('p', { class: 'sc-note', text: 'Quelle: Unternehmensmeldungen (Companyfacts), Geschäftsjahre · Stand ' + dateDe(f.asOf) + '. TTM-Werte bis ' + (f.ttmThrough || '–') + ' stehen in den Kennzahlen der Übersicht.' }));
  }
  function chartTab(panel, sym, i, series) {
    if (!series) { panel.append(h('div', { class: 'sc-skel', style: { height: '170px' } })); return; }
    if (!series.length) { panel.append(h('div', { class: 'sc-state' }, [h('h3', { text: 'Kein Kursverlauf' }), h('p', { text: 'Für diese Aktie liegt keine Tagesreihe vor.' })])); return; }
    var pc = C.priceChart(series, { label: 'Kursverlauf 1 Jahr mit SMA50 und SMA200' });
    var d = ds();
    panel.append(pc.svg, h('div', { class: 'sc-legend' }, [h('span', {}, [h('i', { style: { background: 'var(--sc-text)' } }), 'Kurs']), h('span', { style: { color: 'var(--sc-accent)' } }, [h('i'), 'SMA50']), h('span', { style: { color: 'var(--sc-warn)' } }, [h('i'), 'SMA200 (ab 200 Tagen)'])]),
      h('p', { class: 'sc-label', text: 'Technik' }),
      kv([['Kurs vs. SMA50', F.format('priceVsSma50', d.value('priceVsSma50', i)), signCls(d.value('priceVsSma50', i))], ['Kurs vs. SMA200', F.format('priceVsSma200', d.value('priceVsSma200', i)), signCls(d.value('priceVsSma200', i))],
        ['Abstand 52W-Hoch', F.format('distance52wHigh', d.value('distance52wHigh', i))], ['RSI (14)', F.format('rsi', d.value('rsi', i))], ['Performance 6 M.', F.format('perf6m', d.value('perf6m', i)), signCls(d.value('perf6m', i))], ['Volatilität', F.format('volatility', d.value('volatility', i))]]),
      h('p', { class: 'sc-note', text: 'Tagesschlusskurse (split-bereinigt), ' + series[0][0] + ' bis ' + series[series.length - 1][0] + '.' }));
  }

  // ------------------------------------------------------------ SAVE / SHARE
  function openSave() {
    var existing = state.screenId && store.get(state.screenId);
    var s = openSheet({ title: existing ? 'Screen speichern' : 'Neuen Screen speichern', foot: true, focus: 'input' });
    var name = h('input', { type: 'text', maxlength: '60', value: existing ? existing.name : '', placeholder: 'z. B. Tech Small Caps', required: true });
    var desc = h('textarea', { rows: '3', maxlength: '280', placeholder: 'Wofür ist dieser Screen? (optional)' }, existing ? existing.description : '');
    s.body.append(h('label', { class: 'sc-field' }, [h('span', { text: 'Name' }), name]), h('label', { class: 'sc-field' }, [h('span', { text: 'Beschreibung' }), desc]),
      h('p', { class: 'sc-note', text: 'Gespeichert werden Filter, Gruppen, Verknüpfungen, Sortierung, Ranking und Ansicht – auf diesem Gerät. Ergebnisse werden bei jedem Öffnen mit dem dann aktuellen Datenstand neu berechnet.' }));
    function save(asNew) {
      try {
        var sc = store.save({ id: asNew ? null : existing && existing.id, name: name.value, description: desc.value, query: state.query });
        var r = result();
        store.recordRun(sc.id, { asOf: info().asOf, count: r.total, symbols: r.order.map(function (i) { return ds().symbol(i); }) });
        go({ screenId: sc.id }, { replace: true, keepScroll: true });
        toast('„' + sc.name + '“ gespeichert');
        acctMirror(sc.id);
      } catch (e) { toast(e.message === 'NAME_REQUIRED' ? 'Bitte einen Namen eingeben' : e.message === 'TOO_MANY_SCREENS' ? 'Höchstens 50 Screens' : 'Speichern nicht möglich'); name.focus(); }
    }
    if (existing) s.foot.append(h('button', { class: 'sc-btn sc-btn-secondary', type: 'button', onclick: function () { save(true); } }, 'Als neu'));
    s.foot.append(h('button', { class: 'sc-btn sc-btn-primary', type: 'button', onclick: function () { save(false); } }, 'Speichern'));
    name.addEventListener('keydown', function (e) { if (e.key === 'Enter') save(false); });
  }
  function share_() {
    var url = location.origin + buildURL({ screenId: null });
    if (navigator.share && !mqDesk.matches) { navigator.share({ title: 'Vision Universe Screener', text: screenLabel(state.query), url: url }).catch(function () {}); return; }
    if (navigator.clipboard) navigator.clipboard.writeText(url).then(function () { toast('Link kopiert'); }, function () { toast('Link: ' + url); });
    else toast(url);
  }

  // ------------------------------------------------------------ SAVED
  function viewSaved(main) {
    var wl = state.tab === 'watchlist';
    main.append(h('h1', { class: 'sc-sr', text: 'Gespeichert' }));
    main.append(h('div', { class: 'vu-seg sc-modeseg is-wide', role: 'tablist', 'aria-label': 'Gespeichert' }, [['screens', 'Screens'], ['watchlist', 'Watchlist']].map(function (t) {
      return h('button', { type: 'button', role: 'tab', 'aria-selected': String(state.tab === t[0]), onclick: function () { if (state.tab !== t[0]) go({ view: 'saved', tab: t[0] }, { replace: true }); } }, t[1]);
    })));
    if (wl) { watchlistTab(main); return; }
    var list = store.screens();
    if (!list.length) {
      main.append(h('div', { class: 'vu-box sc-emptycard' }, [worldHud('screener', 56), h('h3', { text: 'Noch keine Screens' }),
        h('p', { text: 'Bau einen Satz, speichere ihn. Nach jedem Datenlauf siehst du, welche Aktien neu dazukommen.' }),
        h('button', { class: 'vu-btn vu-btn--block', type: 'button', onclick: function () { go({ view: 'build' }); window.scrollTo(0, 0); } }, 'Ersten Screen bauen')]));
      main.append(sectEl('Oder eine fertige Idee'), h('div', { class: 'sc-stack-s' }, [IDEAS[3], IDEAS[2]].map(function (it) {
        return h('button', { class: 'vu-navcard sc-ideanav', type: 'button', onclick: function () { go({ query: queryOf(it.fs), view: 'results', screenId: null }); window.scrollTo(0, 0); } }, [it.world ? worldHud(it.world, 42) : glyphHud(it.glyph, 42),
          h('span', { class: 'vu-navcard__text' }, [h('b', { text: it.title }), h('span', {}, [liveN(function () { return countOf(queryOf(it.fs)); }), ' Treffer'])]), icon('next')]);
      })));
      main.append(h('div', { class: 'sc-gap-m' }, acctBox()));
    } else {
      var firstNew = null;
      main.append(h('div', { class: 'sc-stack-s' }, list.map(function (s) {
        var runs = s.runs || [], dd = runs.length >= 2 ? E.diff(runs[runs.length - 2].symbols, runs[runs.length - 1].symbols) : null;
        var n = null; try { n = countOf(s.query); } catch (e) { n = null; }
        if (dd && dd.added.length && !firstNew) firstNew = { s: s, syms: dd.added };
        var sw = h('input', { type: 'checkbox', class: 'vu-switch', role: 'switch', checked: s.notify && s.notify.newMatches ? true : null, 'aria-label': s.name + ': benachrichtigen',
          onclick: function (e) { e.stopPropagation(); }, onchange: function () { store.setNotify(s.id, { newMatches: this.checked }); toast(this.checked ? 'Vorgemerkt' : 'Benachrichtigung aus'); } });
        return h('div', { class: 'vu-box sc-card sc-scard' }, [
          h('div', { class: 'sc-scard-top' }, [h('button', { class: 'sc-scard-open', type: 'button', onclick: function () { openParams(Q.toParams(s.query).toString(), s.id); } }, [
            h('b', { text: s.name }),
            h('span', { class: 'sc-scard-rules', text: Q.filters(s.query).map(function (f) { return F.describeFilter(f); }).join(' · ') || 'Gesamtes Universum' })]), sw]),
          h('div', { class: 'sc-scard-bottom' }, [h('span', { class: 'sc-scard-n' }, [h('strong', { class: 'sc-num', text: n === null ? '–' : nf(n) }), h('small', { text: ' Treffer' })]),
            dd ? h('span', { class: 'vu-chg' + (dd.added.length ? '' : ' vu-chg--flat') + ' sc-num', text: '+' + dd.added.length + ' neu · −' + dd.removed.length + ' raus' }) : verdictEl('none', 'noch kein Vergleich')]),
          h('div', { class: 'sc-scard-act' }, [h('button', { class: 'sc-btn sc-btn-sm sc-btn-quiet', type: 'button', onclick: function () { go({ view: 'changes', screenId: s.id }); window.scrollTo(0, 0); } }, 'Veränderungen'),
            iconBtn('trash', s.name + ' löschen', function () { confirmDelete(s); })])]);
      })));
      main.append(h('div', { class: 'sc-gap-s' }, helpLine('Schalter an: Wir merken uns, dass du bei neuen oder herausgefallenen Aktien Bescheid bekommen willst. Die Zustellung startet, sobald der Benachrichtigungsdienst bereitsteht.')));
      main.append(h('div', { class: 'sc-gap-s' }, helpLine('„Neu“ und „raus“ vergleichen die letzten zwei Datenläufe, in denen du den Screen geöffnet hast.')));
      if (firstNew) {
        main.append(sectEl('Neu in „' + firstNew.s.name + '“'));
        main.append(stockList(firstNew.syms.slice(0, 5), function () { return 'neu im Screen'; }));
      }
      main.append(h('div', { class: 'sc-gap-s' }, acctBox()));
    }
    if (store.history().length) main.append(recentSection(5));
  }
  /** „Im Konto speichern“ (Z3): Stand im Konto, Knopf für Screens, die nur auf dem Gerät liegen. Gleicht beim ersten Öffnen ab. */
  function acctBox() {
    var box = h('div', { class: 'sc-stack-s sc-acct' });
    function paint(st) {
      box.textContent = '';
      box.append(helpLine(SS ? SS.line(st) : 'Screens liegen auf diesem Gerät.'));
      if (st && st.signedIn && st.pending) box.append(h('button', { class: 'vu-btn vu-btn--line vu-btn--block', type: 'button', onclick: function () {
        this.disabled = true;
        SS.pushPending(acct).then(function (r) { toast(r.state === 'OK' ? (r.saved === 1 ? '1 Screen im Konto gespeichert' : r.saved + ' Screens im Konto gespeichert') : r.message || 'Speichern im Konto nicht möglich'); acctSynced = false; render(); });
      } }, [icon('saved'), 'Im Konto speichern']));
      else if (!st || st.signedIn === false) box.append(h('a', { class: 'vu-btn vu-btn--line vu-btn--block', href: '/konto/anmelden/?next=' + encodeURIComponent(location.pathname + location.search) }, 'Anmelden und im Konto speichern'));
    }
    paint(acctState);
    if (SS && !acctSynced) {
      acctSynced = true;
      var before = store.screens().length;
      SS.sync(acct).then(function (st) { acctState = st; if (store.screens().length !== before) render(); else paint(st); });
    }
    return box;
  }
  /** Aktienzeilen (C10) mit Mini-Chart, Kurs und Tagesbewegung. */
  function stockList(syms, subFn) {
    var d = ds(), box = h('div', { class: 'sc-lrows' });
    syms.forEach(function (sym) {
      var i = d.indexOf(sym);
      box.append(h('div', { class: 'vu-lrow sc-lrow', role: 'button', tabindex: '0', onclick: function () { openQuick(sym); }, onkeydown: function (e) { if (e.key === 'Enter') this.click(); } }, [vuLogo(sym),
        h('div', { class: 'vu-lrow__name' }, [h('b', { text: i >= 0 ? d.name(i) : sym }), h('span', { text: subFn(sym, i) })]),
        i >= 0 ? h('span', { class: 'vu-lrow__mini sc-spark-slot', 'data-sym': sym }) : h('span'),
        i >= 0 ? h('div', { class: 'vu-lrow__price' }, [h('span', { text: priceText(i) }), chgEl(d.value('perf1d', i))]) : h('span', { class: 'sc-muted', text: '–' })]));
    });
    setTimeout(function () { lazySparks(box); }, 0);
    return box;
  }
  function confirmDelete(s) {
    var sh = openSheet({ title: 'Screen löschen?', foot: true });
    sh.body.append(h('p', { class: 'sc-field-desc', text: '„' + s.name + '“ und sein Verlauf werden entfernt' + (s.acct ? ', auch aus dem Konto.' : ' (von diesem Gerät).') }));
    sh.foot.append(h('button', { class: 'sc-btn sc-btn-secondary', type: 'button', onclick: closeTop }, 'Abbrechen'), h('button', { class: 'sc-btn sc-btn-danger', type: 'button', onclick: function () { var gone = store.remove(s.id); if (SS && gone && gone.acct) SS.removed(gone.acct); go({ screenId: state.screenId === s.id ? null : state.screenId }, { replace: true }); toast('Gelöscht'); } }, 'Löschen'));
  }

  // ------------------------------------------------------------ CHANGES
  function viewChanges(main) {
    var s = state.screenId && store.get(state.screenId);
    main.append(subHead('Veränderungen', function () { go({ view: 'saved' }); }));
    if (!s) { main.append(h('div', { class: 'sc-card sc-state' }, [h('h3', { text: 'Screen nicht gefunden' }), h('p', { text: 'Dieser Screen ist auf diesem Gerät nicht gespeichert.' })])); return; }
    // aktuellen Lauf sicherstellen
    var d = ds(), cur = adapter.screenSync(s.query);
    store.recordRun(s.id, { asOf: info().asOf, count: cur.total, symbols: cur.order.map(function (i) { return d.symbol(i); }) });
    s = store.get(s.id);
    var runs = s.runs, a = runs[0], b = runs[runs.length - 1];
    main.append(h('section', { class: 'vu-night sc-hero2 sc-chghero', 'aria-label': s.name }, [h('p', { class: 'vu-ltag', text: 'Gespeicherter Screen' }), h('h2', { class: 'sc-chg-name', text: s.name }), h('p', { class: 'sc-sent-desc', text: screenLabel(s.query) }),
      h('p', { class: 'sc-reshead-n' }, h('strong', { class: 'sc-count sc-num' }, [nf(b.count), h('small', { text: ' Aktien · Datenstand ' + dateDe(b.asOf) })])),
      h('button', { class: 'vu-btn vu-btn--sm sc-chg-open', type: 'button', onclick: function () { openParams(Q.toParams(s.query).toString(), s.id); } }, 'Treffer öffnen')]));
    if (runs.length < 2) {
      main.append(h('div', { class: 'sc-card sc-state' }, [h('h3', { text: 'Noch kein Vergleich möglich' }), h('p', { text: 'Erster Lauf am ' + dateDe(a.asOf) + ' mit ' + nf(a.count) + ' Aktien. Sobald ein neuer Datenstand vorliegt, siehst du hier neue, entfernte und unveränderte Aktien.' })]));
    } else {
      var dd = E.diff(a.symbols, b.symbols);
      main.append(h('p', { class: 'sc-note', text: 'Seit dem letzten Lauf: Datenstand ' + dateDe(a.asOf) + ' → ' + dateDe(b.asOf) + (a.truncated || b.truncated ? ' (Vergleich auf die ersten 2.000 Treffer begrenzt)' : '') }));
      /* Drei Zahlen und derselbe Anteil als geteilter Balken: neu neongrün, entfernt schwarz, unverändert grau. */
      var tot = dd.added.length + dd.removed.length + dd.unchanged.length;
      main.append(h('div', { class: 'vu-box sc-chgbox' }, [h('div', { class: 'sc-kpirow' }, [h('div', { class: 'is-new' }, [h('b', { class: 'sc-up sc-num', text: '+' + dd.added.length }), h('span', { text: 'neu' })]), h('div', { class: 'is-gone' }, [h('b', { class: 'sc-down sc-num', text: '−' + dd.removed.length }), h('span', { text: 'entfernt' })]), h('div', { class: 'is-same' }, [h('b', { class: 'sc-num', text: nf(dd.unchanged.length) }), h('span', { text: 'unverändert' })])]),
        tot ? h('div', { class: 'sc-split', 'aria-hidden': 'true' }, [['is-new', dd.added.length], ['is-gone', dd.removed.length], ['is-same', dd.unchanged.length]].map(function (x) { return x[1] ? h('i', { class: x[0], style: { flexGrow: String(x[1]) } }) : null; })) : null]));
      changeList(main, 'Neue Aktien', dd.added, false, s);
      changeList(main, 'Entfernte Aktien', dd.removed, true, s);
      var det = h('details', { class: 'sc-section' }, [h('summary', { style: { cursor: 'pointer', minHeight: '44px', fontWeight: 650 } }, 'Unveränderte Aktien (' + nf(dd.unchanged.length) + ')')]);
      var ul = h('div', { class: 'sc-card sc-compact' }); dd.unchanged.slice(0, 200).forEach(function (sym) { ul.append(symRow(sym)); }); det.append(ul);
      main.append(det);
    }
    main.append(notifyCard(s));
  }
  function changeList(main, title, syms, removed, s) {
    var sec = h('section', { class: 'sc-section' }, h('div', { class: 'sc-section-head' }, h('h2', { text: title + ' (' + syms.length + ')' })));
    if (!syms.length) { sec.append(h('p', { class: 'sc-note', text: 'Keine.' })); main.append(sec); return; }
    var box = h('div', { class: 'sc-card sc-compact' });
    syms.slice(0, 100).forEach(function (sym) {
      var note = null;
      if (removed) {
        var i = ds().indexOf(sym);
        if (i < 0) note = 'nicht mehr im Universum';
        else { var fails = [].concat.apply([], E.why(ds(), s.query, i).map(function (g) { return g.items; })).filter(function (x) { return x.pass !== true; }); note = fails.length ? 'erfüllt nicht mehr: ' + fails.map(function (x) { return x.label; }).join(', ') : null; }
      }
      box.append(symRow(sym, note));
    });
    sec.append(box); main.append(sec);
  }
  function symRow(sym, note) {
    var d = ds(), i = d.indexOf(sym);
    var chg = i >= 0 ? d.value('perf1d', i) : null;
    return h('div', { class: 'sc-cr', role: 'button', tabindex: '0', onclick: function () { openQuick(sym); }, onkeydown: function (e) { if (e.key === 'Enter') this.click(); } }, [logo(sym),
      h('div', { class: 'sc-cr-main' }, [h('b', { text: i >= 0 ? d.name(i) : sym }), h('span', { text: sym + (note ? ' · ' + note : '') })]),
      h('div', { class: 'sc-cr-side sc-num' }, i >= 0 ? [h('b', { text: priceText(i) }), h('span', { class: signCls(chg), text: F.format('perf1d', chg) })] : [])]);
  }
  function notifyCard(s) {
    var n = s.notify || {};
    var card = h('div', { class: 'sc-card', style: { padding: '4px 16px 14px' } });
    [['newMatches', 'Neue Aktien erfüllen den Screen'], ['removed', 'Aktien erfüllen den Screen nicht mehr'], ['bigChanges', 'Größere Veränderungen', 'z. B. mehr als 10 % der Treffer ändern sich'], ['weekly', 'Wöchentliche Zusammenfassung']].forEach(function (x) {
      card.append(h('label', { class: 'sc-toggle' }, [h('span', {}, [x[1], x[2] ? h('small', { text: x[2] }) : null]), h('input', { type: 'checkbox', class: 'sc-switch', role: 'switch', checked: n[x[0]] ? true : null,
        onchange: function () { var p = {}; p[x[0]] = this.checked; store.setNotify(s.id, p); toast('Einstellung gespeichert'); } })]));
    });
    card.append(h('p', { class: 'sc-note', style: { margin: '12px 0 0' }, text: 'Die Zustellung von Benachrichtigungen wird aktiviert, sobald der Vision-Universe-Benachrichtigungsdienst bereitsteht. Deine Auswahl ist gespeichert; bis dahin zeigt diese Seite die Veränderungen bei jedem Öffnen.' }));
    return h('section', { class: 'sc-section' }, [h('div', { class: 'sc-section-head' }, h('h2', { text: 'Benachrichtige mich, wenn …' })), card]);
  }

  // ------------------------------------------------------------ COMPARE
  var CMP_ROWS = [['marketCap', 'Börsenwert'], ['price', 'Kurs'], ['perf1d', '1 Tag'], ['pe', 'KGV'], ['revenueGrowth', 'Umsatzwachstum'], ['grossMargin', 'Bruttomarge'], ['freeCashFlow', 'Free Cashflow'], ['fcfMargin', 'FCF-Marge'],
    ['eps', 'EPS (verw.)'], ['roic', 'ROIC'], ['distance52wHigh', '52W-Hoch Abstand'], ['perf6m', 'Performance 6M'], ['qualityFactor', 'Faktor Qualität'], ['momentumFactor', 'Faktor Momentum'], ['quantScore', 'Quant Score']];
  function viewCompare(main) {
    var d = ds();
    main.append(subHead('Vergleich', function () { history.length > 1 ? history.back() : go({ view: 'results' }); }));
    var syms = state.cmp.filter(function (s) { return d.indexOf(s) >= 0; });
    var max = mqDesk.matches ? 4 : 3;
    if (!syms.length) {
      main.append(h('div', { class: 'sc-card sc-state', style: { marginTop: '16px' } }, [h('h3', { text: 'Aktien vergleichen' }), h('p', { text: 'Wähle in den Treffern „Vergleichen“ und markiere 2–3 Aktien – oder füge hier eine Aktie hinzu.' }), h('button', { class: 'sc-btn sc-btn-primary', type: 'button', onclick: function () { openStockSearch(function (sym) { go({ cmp: [sym] }, { replace: true }); }); } }, [icon('plus'), 'Aktie hinzufügen'])]));
      return;
    }
    var head = h('tr', {}, [h('th', {}, '')].concat(syms.map(function (sym) {
      var i = d.indexOf(sym), chg = d.value('perf1d', i);
      return h('th', { scope: 'col' }, h('div', { class: 'sc-cmp-head' }, [iconBtn('x', sym + ' entfernen', function () { go({ cmp: state.cmp.filter(function (x) { return x !== sym; }) }, { replace: true }); }), logo(sym), h('b', { text: sym }), h('span', { text: d.name(i) })]));
    })));
    var body = h('tbody', {}, CMP_ROWS.map(function (row) {
      var f = F.field(row[0]);
      if (!f.available) return h('tr', {}, [h('td', {}, [row[1], h('div', { style: { fontSize: '10.5px' }, text: 'steht in Quant auf der Aktienseite' })])].concat(syms.map(function () { return h('td', { class: 'sc-muted', text: '–' }); })));
      var vals = syms.map(function (s) { return d.value(row[0], d.indexOf(s)); });
      var best = null;
      if (f.better && syms.length > 1) { var cand = vals.filter(function (v) { return v !== null && (f.id !== 'pe' || v > 0); }); if (cand.length > 1) best = f.better > 0 ? Math.max.apply(null, cand) : Math.min.apply(null, cand); }
      return h('tr', {}, [h('td', { text: row[1] })].concat(vals.map(function (v, k) { return h('td', { class: 'sc-num ' + (v !== null && v === best ? 'sc-best' : row[0] === 'perf1d' || row[0] === 'perf6m' ? signCls(v) : ''), text: d.text(row[0], d.indexOf(syms[k])) }); })));
    }));
    main.append(h('div', { class: 'sc-cmp', style: { marginTop: '12px' } }, h('table', {}, [h('thead', {}, head), body])));
    main.append(h('p', { class: 'sc-note', text: 'Grün markiert den jeweils günstigeren Wert, wo eine Richtung eindeutig ist. Keine Gesamtwertung.' }));
    if (syms.length < max) main.append(h('button', { class: 'sc-btn sc-btn-secondary sc-btn-block', type: 'button', style: { marginTop: '8px' }, onclick: function () { openStockSearch(function (sym) { if (state.cmp.indexOf(sym) < 0) go({ cmp: state.cmp.concat([sym]) }, { replace: true }); else closeTop(); }); } }, [icon('plus'), 'Weitere Aktie hinzufügen']));
    main.append(h('div', { class: 'sc-list', style: { marginTop: '16px' } }, syms.map(function (sym) { return h('button', { class: 'sc-row', type: 'button', onclick: function () { openQuick(sym); } }, [logo(sym), h('div', { class: 'sc-row-main' }, [h('b', { text: 'Quick Research: ' + sym }), h('span', { text: d.name(d.indexOf(sym)) })]), icon('next')]); })));
  }
  function stockSearchFields(i) { var d = ds(); return { name: d.name(i), ticker: d.symbol(i) }; }
  function openStockSearch(onPick) {
    var d = ds(), s = openSheet({ title: 'Aktie suchen', full: true, focus: 'input' });
    var input = h('input', { type: 'search', placeholder: 'Name oder Kürzel', 'aria-label': 'Aktie suchen', autocomplete: 'off' });
    var list = h('div', { class: 'sc-card sc-compact' });
    s.body.append(h('div', { class: 'sc-search' }, h('label', {}, [icon('search'), input])), list);
    /* Gemeinsame Suchlogik (core/search.js): Rangfolge und Tippfehler wie in der globalen Suche; bei gleichem Rang der größere Börsenwert. */
    var rows = d._stockSearchRows; if (!rows) { rows = []; for (var k = 0; k < d.size; k++) rows.push(k); d._stockSearchRows = rows; }
    function paint() {
      var t = input.value.trim();
      var out = t ? window.VUCore.Search.find(rows, t, { get: stockSearchFields, order: function (a, b) { return (d.cols.mcap[b] || 0) - (d.cols.mcap[a] || 0) || a - b; }, limit: 40 }).hits.map(function (x) { return x.item; }) : [];
      list.replaceChildren.apply(list, out.length ? out.map(function (i) { var sy = d.symbol(i); return h('div', { class: 'sc-cr', role: 'button', tabindex: '0', onclick: function () { onPick(sy); }, onkeydown: function (e) { if (e.key === 'Enter') onPick(sy); } }, [logo(sy), h('div', { class: 'sc-cr-main' }, [h('b', { text: d.name(i) }), h('span', { text: sy })]), h('div', { class: 'sc-cr-side sc-num' }, h('b', { text: F.format('marketCap', d.value('marketCap', i)) }))]); })
        : [h('p', { class: 'sc-note', style: { padding: '14px' }, text: t ? 'Keine Aktie gefunden.' : 'Tippe einen Namen oder ein Kürzel.' })]);
    }
    input.addEventListener('input', debounce(paint, 60)); paint();
  }

  // ------------------------------------------------------------ WATCHLIST (Reiter unter Gespeichert)
  function watchlistTab(main) {
    var d = ds(), syms = store.watchlist();
    main.append(h('div', { class: 'vu-box sc-wlnote' }, [icon('heart'), h('span', {}, [h('b', { text: 'Eine Watchlist für alle Welten.' }), ' Dieselbe Liste wie in Discover und Mein Bereich.'])]));
    if (!syms.length) {
      main.append(h('div', { class: 'vu-box sc-emptycard' }, [glyphHud('heart', 56), h('h3', { text: 'Noch keine Aktien gemerkt' }),
        h('p', { text: 'Tippe auf einer Aktie oben rechts auf das Herz. Die Aktie erscheint hier und in jeder Welt.' })]));
      var last = store.history()[0];
      if (last) {
        var lr = null; try { lr = adapter.screenSync(Q.fromParams(last.params), { limit: 0 }); } catch (e) { lr = null; }
        if (lr && lr.order.length) {
          main.append(sectEl('Aus deinem letzten Screen'));
          main.append(stockList(lr.order.slice(0, 3).map(function (i) { return d.symbol(i); }), function (sym, i) { return subLine(i); }));
        }
      }
      return;
    }
    /* Abgleich mit den gespeicherten Screens: in welchen Screens passt die Aktie heute? */
    var screens = store.screens().map(function (s) { var set = {}; try { adapter.screenSync(s.query).order.forEach(function (i) { set[d.symbol(i)] = 1; }); } catch (e) { /* ungueltig */ } return { s: s, set: set }; });
    function inScreens(sym) { return screens.filter(function (x) { return x.set[sym]; }); }
    main.append(stockList(syms, function (sym, i) {
      if (i < 0) return 'nicht im Screener-Universum';
      var n = inScreens(sym).length;
      return n === 0 ? 'in keinem Screen' : n === 1 ? 'in 1 Screen: ' + inScreens(sym)[0].s.name : 'in ' + n + ' Screens';
    }));
    main.append(h('div', { class: 'sc-gap-s' }, helpLine('„In 1 Screen“: Die Aktie erfüllt heute einen deiner gespeicherten Screens. Tippen öffnet die Aktie.')));
    main.append(h('div', { class: 'sc-resact' }, [h('button', { class: 'vu-btn vu-btn--ink sc-soonbtn', type: 'button', disabled: true, 'aria-label': 'Als Screen filtern – bald' }, ['Als Screen filtern', h('small', { class: 'sc-soon', text: 'bald' })]),
      h('a', { class: 'vu-btn vu-btn--line', href: '/discover/#/watchlist' }, 'Bearbeiten')]));
  }
  // ------------------------------------------------------------ Start
  var kriterium = new URLSearchParams(location.search).get('kriterium'); // vor dem ersten Zeichnen lesen: die Adresse wird danach auf den Abfragezustand gekürzt
  function boot() {
    state.error = null; state.loaded = false; state.preview = null; readURL(); render();
    /* Startansicht ohne Link-Zustand: zuerst die Kopfdatei (wenige KB) zeichnen.
       Das volle Universum laedt unmittelbar parallel weiter; jede Ansicht und
       Aktion, die Spalten braucht, wartet darauf wie bisher. Fehlt die
       Kopfdatei, bleibt es beim Platzhalter bis zum vollen Universum. */
    if (!location.search && adapter.loadMeta) adapter.loadMeta().then(function (i) {
      if (!i || state.loaded || state.preview) return;
      state.preview = i;
      if (previewing()) render();
    });
    adapter.load().then(function () { var keep = previewing(); state.loaded = true; readURL(); history.replaceState({ sc: 1 }, '', location.href); render({ keepScroll: keep }); if (state.persp) openLibrary({ persp: state.persp });
      /* Einstieg aus der Suche (Gruppe „Begriffe“): ?kriterium=<id> öffnet das Kriterium mit seiner Erklärung. */
      if (kriterium && F.field(kriterium)) { openDetail(kriterium, {}); kriterium = null; } })
      .catch(function (e) { state.loaded = true; state.error = String(e && e.message || e); render(); });
  }
  boot();
})();
