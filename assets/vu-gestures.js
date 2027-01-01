/* App-only navigation and C16 sheets. No data/model dependencies. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUGestures = api;
  if (root.document) api.init();
})(typeof globalThis !== 'undefined' ? globalThis : this, function (w) {
  'use strict';
  function edgeStart(x, primary, button) { return primary !== false && (!button) && x >= 0 && x <= 20; }
  function intent(dx, dy) { return Math.abs(dx) < 8 && Math.abs(dy) < 8 ? 'pending' : dx > 0 && dx > Math.abs(dy) * 1.2 ? 'back' : 'cancel'; }
  function release(dx, width, cancelled) { return !cancelled && width > 0 && dx >= width * 0.35; }
  function sheetTarget(y, height, full, cancelled) {
    if (cancelled) return full ? 'full' : 'half';
    if (y > height * 0.22) return 'close';
    if (y < -height * 0.12) return 'full';
    return full ? 'full' : 'half';
  }
  function duration(reduced) { return reduced ? 0 : 240; }
  var active = null, ready = false, parentOrigin = null, tracker = null, leaveTimer = null, api;
  var PARENTS = ['capacitor://localhost', 'https://localhost', 'http://localhost'];
  // iOS-App ab K1 fuehrt das Randwischen nativ (VUBridgeViewController); dann kein zweites JS-Randwischen.
  function nativeEdge(ua) { return /VUEdge\/1/.test(ua || ''); }
  /** Navigationszustand fuer die native Geste. Schluessel aus der Navigation API (WebKit 26+), sonst die Adresse. */
  function navState(nav, loc, sheetOpen, home) {
    var entry = nav && nav.currentEntry, list = entry && nav.entries ? nav.entries() : [], i = entry ? entry.index : -1;
    var key = entry ? entry.key : (loc ? loc.href : null);
    return {type: 'vu:nav-state', back: !!sheetOpen || !home || !!(nav && nav.canGoBack), forward: !sheetOpen && !!(nav && nav.canGoForward),
      key: sheetOpen ? key + '#sheet' : key, backKey: sheetOpen ? key : (i > 0 && list[i - 1] ? list[i - 1].key : null),
      forwardKey: !sheetOpen && i >= 0 && list[i + 1] ? list[i + 1].key : null};
  }
  /** K5: horizontaler Wisch auf dem Inhalt wechselt zum Nachbar-Tab. Nur deutliche, schnelle, waagrechte Wische. */
  function swipeTab(dx, dy, ms) {
    if (ms > 700 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2.2) return 0;
    return dx < 0 ? 1 : -1;   // nach links wischen = naechster Tab
  }
  function neighbour(items, current, step) {
    var i = items.indexOf(current), j = i + step;
    return i < 0 || j < 0 || j >= items.length ? null : items[j];
  }
  function enabled() {
    return !!(w.Capacitor && w.Capacitor.isNativePlatform && w.Capacitor.isNativePlatform()) || /VUApp\/1/.test(w.navigator.userAgent) || new URLSearchParams(w.location.search).get('vuGestures') === '1';
  }
  /** Verlauf des Rahmens fuer WebKit ohne Navigation API (iOS vor 26.2). history.length sagt dort nichts ueber die Stelle im
      Verlauf; „Zurueck“ lud deshalb nur das eigene Produkt neu (Befund 28.12.2026). Jeder Eintrag bekommt eine Kennung in
      history.state (vuNav), die Reihenfolge steht in sessionStorage. Das Ergebnis hat die Form der Navigation API
      (currentEntry, entries, canGoBack, canGoForward), damit navState() und back() nur einen Weg kennen. */
  function historyTracker(win, store) {
    var KEY = 'vu-nav-v1', h = win.history, own = 0, s = {i: -1, len: 0, list: []};
    try { var old = JSON.parse(store.getItem(KEY)); if (old && Array.isArray(old.list)) s = old; } catch (_) { /* neu beginnen */ }
    var push = h.pushState, replace = h.replaceState;
    function mark(state, key) { var o = {}; if (state && typeof state === 'object') Object.keys(state).forEach(function (k) { o[k] = state[k]; }); o.vuNav = key; return o; }
    function key() { return h.state && typeof h.state === 'object' ? h.state.vuNav || null : null; }
    function fresh() { return Date.now().toString(36) + '-' + (++own) + '-' + s.list.length; }
    function save() { s.len = h.length; try { store.setItem(KEY, JSON.stringify(s)); } catch (_) { /* nur Arbeitsspeicher */ } }
    function find(k) { for (var i = s.list.length - 1; i >= 0; i--) if (s.list[i].key === k) return i; return -1; }
    function add(k) { s.list = s.list.slice(0, s.i + 1).concat({key: k, url: win.location.href}); if (s.list.length > 200) s.list = s.list.slice(-200); s.i = s.list.length - 1; }
    function sync() {
      var k = key(), at = k ? find(k) : -1;
      if (at >= 0) { s.i = at; s.list[at].url = win.location.href; }
      else {
        // Gleiche Laenge am Ende der Liste: der Eintrag wurde ersetzt (location.replace), nicht angehaengt.
        var replaced = s.i >= 0 && s.i === s.list.length - 1 && h.length === s.len && h.length < 50;
        k = k || fresh();
        if (replaced) s.list[s.i] = {key: k, url: win.location.href}; else add(k);
        try { replace.call(h, mark(h.state, k), ''); } catch (_) { /* ohne Kennung: naechster Abgleich */ }
      }
      save();
    }
    h.pushState = function (state, title, url) {
      sync(); var k = fresh();
      if (url === undefined || url === null) push.call(h, mark(state, k), title || ''); else push.call(h, mark(state, k), title || '', url);
      add(k); save();
    };
    h.replaceState = function (state, title, url) {
      var m = mark(state, key() || (s.list[s.i] && s.list[s.i].key) || fresh());
      if (url === undefined || url === null) replace.call(h, m, title || ''); else replace.call(h, m, title || '', url);
      sync();
    };
    sync();
    return {
      sync: sync,
      entries: function () { return s.list.map(function (e, i) { return {key: e.key, url: e.url, index: i}; }); },
      get currentEntry() { return {key: s.list[s.i].key, url: s.list[s.i].url, index: s.i}; },
      get canGoBack() { return s.i > 0; },
      get canGoForward() { return s.i < s.list.length - 1; }
    };
  }
  function nav() { return w.navigation && typeof w.navigation.canGoBack === 'boolean' ? w.navigation : tracker; }
  /** Offene Ueberlagerung ohne eigenen Verlaufseintrag (Menue, Dialoge, Vollbild): „Zurueck“ schliesst sie statt der Seite.
      Fenster mit Verlaufseintrag (history.state der Produkte) schliesst der Verlauf selbst. */
  var OVERLAYS = 'dialog[open],[role=dialog][aria-modal=true],.hf-overlay,.tc-chart-card.is-full';
  function overlay() {
    var menu = w.document.querySelector('vu-navigation[open]');
    if (menu) return menu;
    var s = w.history.state || {};
    if (s.wkFenster || s.sheet || s.akSheet || s.vuSheet || s.vuReel || s.anDetail) return null;
    var list = Array.from(w.document.querySelectorAll(OVERLAYS)).filter(function (n) {
      if (n.closest('[hidden],[inert],[aria-hidden=true]')) return false;
      var r = n.getBoundingClientRect(), c = w.getComputedStyle(n);
      return r.width > 0 && r.height > 0 && c.visibility !== 'hidden' && r.top < w.innerHeight && r.bottom > 0;
    });
    return list[list.length - 1] || null;
  }
  function closeOverlay(el) {
    function esc(target) { target.dispatchEvent(new w.KeyboardEvent('keydown', {key: 'Escape', bubbles: true, cancelable: true, composed: true})); }
    if (el.tagName === 'VU-NAVIGATION') { esc(w.document); return !el.hasAttribute('open'); }
    if (el.tagName === 'DIALOG' && el.open) { el.close(); return true; }
    if (el.classList.contains('is-full')) { var small = el.querySelector('[aria-label="Chart vergrößern"]'); if (small) small.click(); return overlay() !== el; }
    esc(el);
    if (overlay() !== el) return true;
    var x = Array.from(el.querySelectorAll('button')).filter(function (b) { return /schlie(ß|ss)en/i.test((b.getAttribute('aria-label') || '') + ' ' + b.textContent); })[0];
    if (x) x.click();
    return overlay() !== el;
  }
  // Einstieg je Rahmen: /willkommen/ ist der App-Start (Owner 08.11.2026), die Produktstarts bleiben Wurzeln.
  function isHome() { return /^\/(willkommen|discover|quant|technical|supertrader)\/$/.test(w.location.pathname) && (!w.location.hash || /^#\/?$/.test(w.location.hash)); }
  // Navigation API (WebKit 26.2+, Chromium) oder historyTracker: der Rahmen kennt seine eigenen Eintraege; zurueck ist dann
  // immer echter Verlauf, auch ueber Produktgrenzen (Start -> Quant -> Aktie). Der erste Eintrag ist die Grenze (kein about:blank).
  function canBack() { var n = nav(); return !!(n && n.canGoBack); }
  function keep(path) { return path + (new URLSearchParams(w.location.search).get('vuGestures') === '1' ? '?vuGestures=1' : ''); }
  /** Ohne Verlauf eine Ebene hoeher: Unterseite eines Produkts -> dessen Start, sonst Willkommensseite. Immer ersetzend, sonst
      stuende die verlassene Seite wieder hinter dem Ziel und „Zurueck“ liefe im Kreis. */
  function parentPath(pathname) { var p = pathname.split('/')[1]; return /^(discover|quant|technical|supertrader)$/.test(p) ? '/' + p + '/' : '/willkommen/'; }
  function back() {
    if (active) { closeSheet(active.el); return true; }
    var open = overlay();
    if (open && closeOverlay(open)) return true;
    if (canBack()) {
      w.history.back();
      // Nur ohne Navigation API: stimmt die Buchfuehrung einmal nicht, bleibt der Nutzer trotzdem nicht haengen.
      if (tracker) { w.clearTimeout(leaveTimer); leaveTimer = w.setTimeout(function () { w.location.replace(keep('/willkommen/')); }, 3000); }
      return true;
    }
    if (isHome()) return false;
    w.location.replace(keep(parentPath(w.location.pathname)));
    return true;
  }
  /** Randwischen als Ersatz fuer die native Geste: Faellt sie aus, kommt die Beruehrung vollstaendig bei der Seite an (touchend). Greift
      sie, meldet WebKit touchcancel. So loest nie beides zugleich aus. */
  function edgeSwipe(dx, dy, ms, width) { return dx > 0 && dx > Math.abs(dy) * 1.2 && (dx >= width * 0.35 || dx >= width * 0.1 && dx / Math.max(ms, 1) > 0.6); }
  /** Sichtbarer Zurueck-Knopf im Kopf (Owner 29.12.2026: Aktie und News boten in der App nur die Geste). Nicht auf Home. */
  var ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  function backButton() {
    var shell = w.document.querySelector('vu-navigation'), row = shell && shell.shadowRoot && shell.shadowRoot.querySelector('.row');
    var show = !/^\/willkommen\/$/.test(w.location.pathname), kopf = row && w.getComputedStyle(shell.shadowRoot.querySelector('header')).display !== 'none';
    if (!kopf) {   // Seiten ohne Kopf des Rahmens (Startseite, Preise): derselbe Knopf schwebt unten links
      if (!show || w.document.querySelector('.vu-back-float')) return;
      var f = w.document.createElement('button'); f.type = 'button'; f.className = 'vu-back-float' + (w.location.pathname === '/' ? ' is-start' : ''); f.setAttribute('aria-label', 'Zurück');
      f.innerHTML = ARROW; f.addEventListener('click', function () { back(); changedLater(); }); w.document.body.append(f); return;
    }
    var b = row.querySelector('.vu-back');
    if (!b) {
      if (!show) return;
      b = w.document.createElement('button'); b.type = 'button'; b.className = 'hb vu-back'; b.setAttribute('aria-label', 'Zurück');
      b.innerHTML = ARROW;
      b.addEventListener('click', function () { back(); changedLater(); });
      var fit = w.document.createElement('style'); fit.textContent = '@media(max-width:520px){.vu-back~.brand img{width:min(104px,26vw)!important}}@media(max-width:350px){.vu-back~.mod .mi{display:none}.vu-back~.mod{padding-left:12px}}'; shell.shadowRoot.append(fit);
      row.prepend(b); w.document.documentElement.setAttribute('data-vu-back', '');
      w.dispatchEvent(new w.Event('resize'));   // Kopf neu einpassen (site-navigation.js fit)
    }
    b.hidden = !show; b.style.display = show ? '' : 'none';
  }
  function changedLater() { w.setTimeout(function () { api.report(); }, 0); }
  function openSheet(el) {
    if (!ready || !el || active && active.el === el) return;
    if (active) closeSheet(active.el);
    var panel = el.querySelector('.vu-sheet-ui');
    if (!panel) return;
    var focus = w.document.activeElement, overflow = w.document.body.style.overflow;
    var header = w.document.createElement('div'); header.className = 'vu-gesture-head';
    var backBtn = w.document.createElement('button'); backBtn.type = 'button'; backBtn.textContent = '‹ Zurück';
    var expand = w.document.createElement('button'); expand.type = 'button'; expand.textContent = 'Vollbild'; expand.setAttribute('aria-expanded', 'false');
    header.append(backBtn, expand); panel.prepend(header);
    el.classList.add('vu-gesture-sheet'); el.hidden = false;
    w.document.body.style.overflow = 'hidden';
    var state = {el: el, panel: panel, header: header, focus: focus, overflow: overflow, full: false, inert: []}; active = state;
    // Modal siblings are inert, also when an existing C16 sheet lives inside a product host.
    for (var node = el; node.parentElement; node = node.parentElement) {
      Array.from(node.parentElement.children).forEach(function (sibling) { if (sibling !== node) { state.inert.push([sibling, sibling.inert]); sibling.inert = true; } });
      if (node.parentElement === w.document.body) break;
    }
    function full(value) { state.full = value; el.classList.toggle('vu-gesture-full', value); expand.setAttribute('aria-expanded', String(value)); expand.textContent = value ? 'Verkleinern' : 'Vollbild'; }
    backBtn.onclick = function () { closeSheet(el); };
    expand.onclick = function () { full(!state.full); };
    var drag = null;
    header.addEventListener('pointerdown', function (e) { if (!e.isPrimary || e.button) return; drag = {id: e.pointerId, y: e.clientY, delta: 0}; e.target.setPointerCapture(e.pointerId); });
    header.addEventListener('pointermove', function (e) { if (!drag || e.pointerId !== drag.id) return; drag.delta = e.clientY - drag.y; panel.style.transition = 'none'; panel.style.transform = 'translateY(' + Math.max(state.full ? 0 : -w.innerHeight * 0.3, drag.delta) + 'px)'; });
    function end(e) {
      if (!drag || e.pointerId !== drag.id) return;
      var target = sheetTarget(drag.delta, w.innerHeight, state.full, e.type !== 'pointerup');
      drag = null; panel.style.transition = ''; panel.style.transform = '';
      if (target === 'close') closeSheet(el); else full(target === 'full');
    }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (name) { header.addEventListener(name, end); });
    state.key = function (e) {
      if (e.key === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeSheet(el); }
      if (e.key === 'Tab') {
        var nodes = Array.from(panel.querySelectorAll('button,a[href],input,select,textarea,[tabindex="0"]')).filter(function (n) { return n.getClientRects().length && !n.disabled; });
        var first = nodes[0], last = nodes[nodes.length - 1];
        if (e.shiftKey && w.document.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && w.document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    w.document.addEventListener('keydown', state.key, true);
    state.click = function (e) { if (e.target === el) closeSheet(el); };
    el.addEventListener('click', state.click);
    backBtn.focus();
    api.report();
    if (!w.matchMedia('(prefers-reduced-motion: reduce)').matches) panel.animate([{transform: 'translateY(100%)'}, {transform: 'translateY(0)'}], {duration: duration(false), easing: 'ease-out'});
  }
  function closeSheet(el) {
    if (!active || active.el !== el) return;
    var s = active; active = null;
    el.hidden = true; el.classList.remove('vu-gesture-sheet', 'vu-gesture-full'); s.panel.style.transform = ''; s.panel.style.transition = '';
    s.header.remove(); w.document.removeEventListener('keydown', s.key, true); el.removeEventListener('click', s.click);
    w.document.body.style.overflow = s.overflow;
    s.inert.forEach(function (entry) { entry[0].inert = entry[1]; });
    if (s.restore) s.restore();
    if (s.focus && s.focus.isConnected) s.focus.focus();
    // Wie VUUI.closeSheet: Seiten raeumen darauf ihr Fenster und dessen Verlaufseintrag ab (sonst war das naechste „Zurueck“ leer).
    if (typeof w.CustomEvent === 'function') el.dispatchEvent(new w.CustomEvent('vu-sheet-close'));
    api.report();
  }
  function init() {
    if (ready || !enabled()) return;
    if (!w.document.body) { w.document.addEventListener('DOMContentLoaded', init, {once: true}); return; }
    ready = true; w.document.documentElement.setAttribute('data-vu-gestures', '');
    if (new URLSearchParams(w.location.search).get('vuSheet') === '1') {
      w.document.documentElement.setAttribute('data-vu-gesture-document', ''); return;
    }
    if (!nav()) { var memory = null; try { memory = w.sessionStorage; } catch (_) { memory = {getItem: function () { return null; }, setItem: function () {}}; } tracker = historyTracker(w, memory); }
    // Vor allen anderen Hoerern, damit Zustand und Ziel schon stimmen, wenn die Seite reagiert.
    ['hashchange', 'popstate', 'pageshow', 'pagehide'].forEach(function (n) { w.addEventListener(n, function () { w.clearTimeout(leaveTimer); if (tracker && n !== 'pagehide') tracker.sync(); }, true); });
    var native = nativeEdge(w.navigator.userAgent), body = w.document.body;
    var edge = w.document.createElement('div'); edge.className = 'vu-gesture-edge'; edge.setAttribute('aria-hidden', 'true'); if (!native) body.append(edge);
    var drag = null, timer = null;
    function reset() { drag = null; clearTimeout(timer); body.style.transform = ''; body.style.transition = ''; body.classList.remove('vu-gesture-drag'); }
    edge.addEventListener('pointerdown', function (e) {
      if (!edgeStart(e.clientX, e.isPrimary, e.button) || active || !(canBack() || overlay() || !isHome())) return;
      reset(); drag = {id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, mode: 'pending'}; edge.setPointerCapture(e.pointerId);
    });
    edge.addEventListener('pointermove', function (e) {
      if (!drag || drag.id !== e.pointerId) return;
      drag.dx = Math.max(0, Math.min(w.innerWidth, e.clientX - drag.x));
      if (drag.mode === 'pending') drag.mode = intent(e.clientX - drag.x, e.clientY - drag.y);
      if (drag.mode !== 'back') return;
      body.classList.add('vu-gesture-drag'); body.style.transition = 'none'; body.style.transform = 'translateX(' + drag.dx + 'px)';
    });
    function end(e) {
      if (!drag || drag.id !== e.pointerId) return;
      var go = drag.mode === 'back' && release(drag.dx, w.innerWidth, e.type !== 'pointerup'); drag = null;
      var ms = duration(w.matchMedia('(prefers-reduced-motion: reduce)').matches);
      body.style.transition = 'transform ' + ms + 'ms cubic-bezier(.2,.8,.2,1)'; body.style.transform = go ? 'translateX(' + w.innerWidth + 'px)' : 'translateX(0)';
      timer = w.setTimeout(function () { reset(); if (go) back(); }, ms);
    }
    ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(function (n) { edge.addEventListener(n, end); });
    w.addEventListener('blur', reset); w.addEventListener('resize', reset);
    w.document.addEventListener('pointerdown', function (e) { if (!e.isPrimary) reset(); });
    w.addEventListener('pagehide', reset); w.addEventListener('pageshow', reset);
    w.addEventListener('hashchange', function () { reset(); if (active) closeSheet(active.el); });
    // Keep the actual details node (and its listeners/lazy contents), never clone data.
    w.document.addEventListener('click', function (e) {
      var summary = e.target.closest && e.target.closest('summary');
      var stock = /\/quant\//.test(w.location.pathname) && /#\/aktie\//.test(w.location.hash) || w.document.body.dataset.page === 'stock';
      var link = e.target.closest && e.target.closest('a[href]');
      if (stock && link && !active && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !link.target && !link.hasAttribute('download')) {
        var url = new URL(link.href, w.location.href);
        if (url.origin === w.location.origin && (/^\/supertrader\/strategies\//.test(url.pathname) || url.pathname === '/quant/' && /^#\/methodik/.test(url.hash))) {
          e.preventDefault();
          var backdrop = w.document.createElement('div'), box = w.document.createElement('div'), frame = w.document.createElement('iframe');
          backdrop.className = 'vu-sheet-backdrop'; box.className = 'vu-sheet-ui';
          box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', link.textContent.trim());
          // Existing method pages keep their own renderer, listeners and data. Only their shell is hidden.
          url.searchParams.set('vuGestures', '1'); url.searchParams.set('vuSheet', '1');
          frame.title = link.textContent.trim(); frame.className = 'vu-gesture-document';
          box.append(frame); backdrop.append(box); body.append(backdrop);
          frame.contentWindow.location.replace(url.href); openSheet(backdrop);
          active.restore = function () { backdrop.remove(); }; return;
        }
      }
      if (!stock || !summary || active || e.target.closest('a,button,input')) return;
      var details = summary.parentElement;
      e.preventDefault(); details.open = true;
      var marker = w.document.createComment('vu-details'); details.before(marker);
      var el = w.document.createElement('div'), panel = w.document.createElement('div');
      el.className = 'vu-sheet-backdrop'; panel.className = 'vu-sheet-ui'; panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-label', summary.textContent.trim());
      panel.append(details); el.append(panel); body.append(el); openSheet(el);
      active.restore = function () { marker.replaceWith(details); details.open = false; el.remove(); };
    });
    // Zustand an die App-Shell melden: sofort bei jedem Seiten-/Routenwechsel, "settled" nach Ruhe (Vorschaubild).
    var settleTimer = null;
    function report(settled) {
      if (w.parent === w) return;
      var origins = w.location.ancestorOrigins, origin = parentOrigin || (origins && origins.length ? origins[0] : null);
      if (PARENTS.indexOf(origin) < 0) return;
      var msg = navState(nav(), w.location, !!active || !!overlay(), isHome()); msg.settled = !!settled;
      try { w.parent.postMessage(msg, origin); } catch (_) { /* Shell nicht erreichbar */ }
    }
    function changed() { report(false); clearTimeout(settleTimer); settleTimer = w.setTimeout(function () { report(true); }, 450); }
    ['hashchange', 'popstate', 'pageshow'].forEach(function (n) { w.addEventListener(n, changed); });
    w.addEventListener('scroll', function () { clearTimeout(settleTimer); settleTimer = w.setTimeout(function () { report(true); }, 250); }, {passive: true});
    // Menue auf und zu: die native Geste muss auch auf der Startseite wissen, dass es etwas zu schliessen gibt.
    var menu = w.document.querySelector('vu-navigation');
    if (menu && w.MutationObserver) new w.MutationObserver(changed).observe(menu, {attributes: true, attributeFilter: ['open']});
    if (w.navigation && w.navigation.addEventListener) w.navigation.addEventListener('currententrychange', changed);
    api.report = changed;
    // Zurueck-Pfeil der Seite = Zurueck der App: kein neuer Eintrag, wenn die Zielseite direkt davor im Verlauf liegt.
    // Fremde Adressen oeffnen im System-Browser; im Rahmen blockiert sie die CSP der App, und dort gaebe es kein Zurueck.
    w.document.addEventListener('click', function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var link = (e.composedPath ? e.composedPath() : [e.target]).filter(function (n) { return n && n.tagName === 'A' && n.href; })[0];
      if (!link) return;
      if (/^https?:$/.test(link.protocol) && link.origin !== w.location.origin) { if (!link.target) { link.target = '_blank'; link.relList.add('noopener'); } return; }
      // Dateien (Video, Bild, PDF) haben im Rahmen weder Menue noch Geste.
      if (/\.(mp4|webm|pdf|png|jpe?g|webp|svg|csv|json|xml|txt)$/i.test(link.pathname)) { if (!link.target) link.target = '_blank'; return; }
      var name = ((link.getAttribute('aria-label') || '') + ' ' + link.textContent).trim(), n = nav(), at = n && n.currentEntry ? n.currentEntry.index : 0;
      if (at > 0 && /^[‹←<]?\s*Zurück(\s|$)/i.test(name) && n.entries()[at - 1].url === link.href) { e.preventDefault(); e.stopImmediatePropagation(); w.history.back(); return; }
      if (link.classList.contains('vu-shead-back')) { e.preventDefault(); e.stopImmediatePropagation(); back(); }
    }, true);
    // Haptik: Wechsel ueber Leiste oder Untertabs fuehlt sich an wie ein nativer Tab (nur App, Shell entscheidet).
    w.document.addEventListener('click', function (e) {
      // composedPath: die Leiste rendert in einem Shadow Root.
      var path = e.composedPath ? e.composedPath() : [e.target], control = false, bar = false;
      path.forEach(function (n) { if (!n || !n.tagName) return; if (/^(A|BUTTON)$/.test(n.tagName) || n.getAttribute('role') === 'tab') control = true; if (n.id === 'vu-dock' || n.tagName === 'VU-NAVIGATION' || n.getAttribute('role') === 'tablist') bar = true; });
      if (!control || !bar || w.parent === w) return;
      var origins = w.location.ancestorOrigins, origin = parentOrigin || (origins && origins.length ? origins[0] : null);
      if (PARENTS.indexOf(origin) >= 0) try { w.parent.postMessage({type: 'vu:haptic', style: 'selection'}, origin); } catch (_) { /* optional */ }
    }, true);
    // Langes Druecken auf Bedienelemente: kurzer Impuls wie in nativen Apps (Kontextmenue/Vorschau bleiben iOS ueberlassen).
    w.document.addEventListener('contextmenu', function (e) {
      if (w.parent === w || !(e.target.closest && e.target.closest('a,button,[role=tab],summary'))) return;
      var origins = w.location.ancestorOrigins, origin = parentOrigin || (origins && origins.length ? origins[0] : null);
      if (PARENTS.indexOf(origin) >= 0) try { w.parent.postMessage({type: 'vu:haptic', style: 'impact'}, origin); } catch (_) { /* optional */ }
    }, true);
    // K5: zwischen Untertabs wischen. Zuerst ein ARIA-Tabsatz um den Startpunkt, sonst die Reiter des Produkts unter dem Kopf
    // (site-navigation.js, nav.tabs). Das Dock (Home, Discover, News, Ich) wechselt Bereiche der App und ist kein Wischziel.
    // Nie auf Karussells, Charts, Eingaben, Sheets oder Elementen mit data-vu-no-swipe; vertikales Scrollen bleibt frei.
    var swipe = null, swipePrev = false;
    function blocked(el) {
      for (var n = el; n && n !== w.document.body; n = n.parentElement) {
        if (n.matches && n.matches('svg,canvas,input,textarea,select,[contenteditable=true],[data-vu-no-swipe],.vu-sheet-ui,[role=slider],vu-navigation')) return true;
        if (n.scrollWidth > n.clientWidth + 4) { var ox = w.getComputedStyle(n).overflowX; if (ox === 'auto' || ox === 'scroll') return true; }
      }
      return false;
    }
    function tabTarget(start, step) {
      var panel = start.closest && start.closest('[role=tabpanel]');
      var list = panel && panel.id && w.document.querySelector('[role=tablist] [aria-controls="' + panel.id + '"]');
      list = list && list.closest('[role=tablist]');
      if (list) {
        var tabs = Array.from(list.querySelectorAll('[role=tab]'));
        return neighbour(tabs, list.querySelector('[role=tab][aria-selected=true]'), step);
      }
      var shell = w.document.querySelector('vu-navigation'), root = shell && shell.shadowRoot, strip = root && root.querySelector('nav.tabs');
      if (!strip || strip.hidden) return null;
      var links = Array.from(strip.querySelectorAll('a[href]'));
      return neighbour(links, strip.querySelector('a[aria-current=page]'), step);
    }
    // Touch-Ereignisse statt Pointer: beim Wischen uebernimmt der Browser das Scrollen und meldet pointercancel.
    w.document.addEventListener('touchstart', function (e) {
      swipe = null;
      var t = e.touches[0];
      if (e.touches.length !== 1 || active || t.clientX < 24 || t.clientX > w.innerWidth - 24 || blocked(e.target)) return;
      swipe = {x: t.clientX, y: t.clientY, t: Date.now(), el: e.target};
    }, {passive: true});
    w.document.addEventListener('touchcancel', function () { swipe = null; }, {passive: true});
    w.document.addEventListener('touchend', function (e) {
      var s0 = swipe, t = e.changedTouches[0]; swipe = null;
      if (!s0 || !t || active || e.touches.length) return;
      var step = swipeTab(t.clientX - s0.x, t.clientY - s0.y, Date.now() - s0.t);
      if (!step || (w.getSelection && String(w.getSelection()).length)) return;
      var target = tabTarget(s0.el, step);
      if (!target) return;
      swipePrev = step < 0;
      target.click();
    }, {passive: true});
    // Rueckwaerts gewischt: keine Vorwaerts-Gleitanimation (K2) zum vorherigen Tab.
    w.addEventListener('pageswap', function (e) { if (swipePrev && e.viewTransition) e.viewTransition.skipTransition(); swipePrev = false; });
    // Ersatz fuer die native Randgeste (siehe edgeSwipe); window + capture, damit keine Seite das Ereignis vorher anhaelt.
    if (native) {
      var rim = null;
      w.addEventListener('touchstart', function (e) { var t = e.touches[0]; rim = e.touches.length === 1 && edgeStart(t.clientX) ? {x: t.clientX, y: t.clientY, t: Date.now()} : null; }, {passive: true, capture: true});
      w.addEventListener('touchcancel', function () { rim = null; }, {passive: true, capture: true});
      w.addEventListener('touchend', function (e) {
        var r0 = rim, t = e.changedTouches[0]; rim = null;
        if (!r0 || !t || e.touches.length || !edgeSwipe(t.clientX - r0.x, t.clientY - r0.y, Date.now() - r0.t, w.innerWidth)) return;
        if (canBack() || overlay() || active || !isHome()) back();
      }, {passive: true, capture: true});
    }
    backButton();
    changed();
    w.addEventListener('message', function (e) {
      if (e.source !== w.parent || PARENTS.indexOf(e.origin) < 0) return;
      var type = e.data && e.data.type;
      if (type === 'vu:back') { parentOrigin = e.origin; w.parent.postMessage({type: 'vu:back-result', handled: back(), request: e.data.request}, parentOrigin); changed(); }
      if (type === 'vu:forward') { parentOrigin = e.origin; if (!active) w.history.forward(); }
      if (type === 'vu:nav-query') { parentOrigin = e.origin; report(false); }
    });
    var plugin = w.Capacitor && w.Capacitor.Plugins && w.Capacitor.Plugins.App;
    if (w.parent === w && plugin) plugin.addListener('backButton', function () { if (!back()) plugin.minimizeApp(); });
  }
  api = {edgeStart: edgeStart, intent: intent, release: release, sheetTarget: sheetTarget, duration: duration, init: init, openSheet: openSheet, closeSheet: closeSheet, back: back, nativeEdge: nativeEdge, edgeSwipe: edgeSwipe, navState: navState, historyTracker: historyTracker, parentPath: parentPath, swipeTab: swipeTab, neighbour: neighbour, report: function () {}};
  return api;
});
