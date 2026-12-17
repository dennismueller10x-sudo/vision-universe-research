/* Vision Universe® — Supertrader (Oberfläche, Runde 4)
   Eigenständiges Produkt. Liest ausschließlich die Supertrader-Artefakte
   (supertrader/data/*.json) und — für Charts — die kanonischen Kursartefakte
   über st-chart.js. Signale, Zustände, Teilprüfungen und Backtests entstehen
   deterministisch im Build; der Browser rechnet nichts davon nach. */
(function () {
  'use strict';
  var BASE = '/supertrader/';
  var DATA = BASE + 'data/';
  var body = document.body;
  var page = body.getAttribute('data-page');
  var main = document.getElementById('st-main');
  /* Aktienseite (Klickentwurf, Owner 17.11.2026): ohne Reiterzeile des Rahmens; die übrigen Seiten behalten sie. */
  if (page === 'stock') { if (window.VUNavigation && window.VUNavigation.rahmen) window.VUNavigation.rahmen({ tabs: 'inhalt' }); else document.documentElement.setAttribute('data-vu-tabs', 'inhalt'); }

  /* ------------------------------------------------------------ Helfer */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k === 'style' && typeof v === 'object') for (var s in v) e.style.setProperty(s, v[s]);
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c === null || c === undefined || c === false) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  var JSON_P = {}, JSON_AT = {};
  function getJSON(name) {
    if (JSON_P[name] && (JSON_AT[name] === undefined || Date.now() - JSON_AT[name] < 30000)) return JSON_P[name];
    delete JSON_AT[name];
    var E = typeof window !== 'undefined' ? window.__stEarly : null, early = E && E[name] || null;
    if (early) delete E[name];
    var pending = (early || fetch(DATA + name, { cache: 'no-cache' })).then(function (r) { if (!r.ok) throw new Error(name + ' HTTP ' + r.status); return r.json(); }).then(function (value) {
      if (JSON_P[name] === pending) JSON_AT[name] = Date.now();
      return value;
    }).catch(function (e) { if (JSON_P[name] === pending) { delete JSON_P[name]; delete JSON_AT[name]; } throw e; });
    return JSON_P[name] = pending;
  }
  function num(v, d) { if (v === null || v === undefined || !isFinite(v)) return '–'; return Number(v).toLocaleString('de-DE', { minimumFractionDigits: d === undefined ? 2 : d, maximumFractionDigits: d === undefined ? 2 : d }); }
  /* Kursmarke des Plans (Trigger, Stop, Einstieg, Schluss) mit Waehrung: Signale rechnen in USD; angezeigt wird
     wie im Kurschart in der gewaehlten Waehrung (Chartstandard, Vorgabe EUR) mit dem juengsten EZB-Kurs.
     Ohne FX-Schicht oder mit USD gewaehlt: der Originalwert in USD. pxOrig nennt das Original, wenn umgerechnet. */
  function pxShown(v) {
    var CS = window.VUCore && window.VUCore.ChartStandard;
    return CS && window.VUFx && window.VUFx.layer && isFinite(v) ? CS.displayLevel(v, 'USD') : null;
  }
  function px(v) {
    if (v === null || v === undefined || !isFinite(v)) return '–';
    var d = pxShown(v);
    return d && d.converted ? num(d.value) + ' ' + (d.currency === 'EUR' ? '€' : d.currency) : num(v) + ' $';
  }
  function pxOrig(v) { var d = pxShown(v); return d && d.converted ? num(v) + ' USD' : ''; }
  function pct(v, d, signed) { if (v === null || v === undefined || !isFinite(v)) return '–'; var s = num(v * 100, d === undefined ? 1 : d) + ' %'; return signed && v > 0 ? '+' + s : s; }
  function dateDe(d) { if (!d) return '–'; var p = String(d).slice(0, 10).split('-'); return p[2] + '.' + p[1] + '.' + p[0]; }
  function dateShort(d) { if (!d) return '–'; var p = String(d).slice(0, 10).split('-'); return p[2] + '.' + p[1] + '.'; }
  function byId(list, key) { var m = {}; (list || []).forEach(function (x) { m[x[key]] = x; }); return m; }
  function worldVars(s) { return s && s.theme ? { '--w': s.theme.accent, '--w2': s.theme.accent2 } : null; }
  function setWorld(s) { if (!s || !s.theme) return; document.documentElement.style.setProperty('--world', s.theme.accent); document.documentElement.style.setProperty('--world-2', s.theme.accent2); }
  function stratUrl(s) { return BASE + 'strategies/' + s.slug + '/'; }
  function stockUrl(sym) { return BASE + 'stock/' + encodeURIComponent(sym) + '/'; }
  function icon(path, cls) { var i = h('span', { class: 'st-ic' + (cls ? ' ' + cls : ''), 'aria-hidden': 'true' }); i.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>'; return i; }
  var IC = { check: '<path d="M5 12l5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', dash: '<path d="M6 12h12"/>', info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>', arrow: '<path d="M9 6l6 6-6 6"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', filter: '<path d="M4 5h16l-6 8v5l-4 2v-7z"/>', search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4.5 4.5"/>' };

  /* ------------------------------------------- Produktsprache (Kunde) */
  // Phasen: strikt getrennt. „Nahe am Trigger“ ist Vorbereitung, kein Einstieg.
  var PHASE = {
    DISCOVERED: ['cand', 'Entdeckt'], WATCH: ['cand', 'Auf Beobachtung'],
    SETUP: ['prep', 'Wartet'], ENTRY_READY: ['prep', 'Plan fertig'],
    TRIGGERED: ['conf', 'Aufgenommen'], ACTIVE: ['pos', 'Im Musterdepot'], WARNING: ['warn', 'Warnzeichen laut Methode'],
    EXIT: ['exit', 'Abgegeben'], CLOSED: ['closed', 'Abgegeben'], INVALIDATED: ['inv', 'Muster zerfallen'],
    PARTIAL: ['partial', 'Teiltreffer'], RETIRED: ['inv', 'Durch neue Regel ersetzt'], REASSESSED: ['inv', 'Nach Regeländerung neu bewertet'],
  };
  // Wörter der einen Ablauf-Leiste (Folie K1, st-flow.js; gleich STATE in st-redesign.js); der Code-Zustand bleibt.
  var PHASE_FILTERS = [['', 'Alle aktuellen'], ['prep', 'Wartet'], ['watch', 'Beobachtung'], ['conf', 'Aufgenommen'], ['pos', 'Im Musterdepot'], ['exit', 'Abgegeben'], ['obs', 'Forschung'], ['cand', 'Entdeckt'], ['partial', 'Teiltreffer'], ['closed', 'Abgegeben'], ['inv', 'Muster zerfallen']];
  var PHASE_ORDER = ['conf', 'pos', 'warn', 'exit', 'prep', 'partial', 'watch', 'obs', 'cand', 'closed', 'inv'];
  function phaseOfState(st) { return (PHASE[st] || ['cand'])[0]; }
  function phaseBadge(st) { var p = PHASE[st] || [st, st]; return h('span', { class: 'st-phase', 'data-p': p[0], text: p[1] }); }
  // Methoden, deren wartende Setups eine breite Beobachtungsliste sind (Registry:
  // pending_semantics = WATCHLIST) - nie als „vorbereiteter Einstieg“ gezaehlt.
  var WATCH = {};
  function isWatch(s) { return !!(s && WATCH[s.strategyId] && !s.entry && (s.state === 'SETUP' || s.state === 'ENTRY_READY')); }
  function isObs(s) { return !!(s && isResearchId(s.strategyId) && !s.entry && s.state !== 'TRIGGERED' && (s.state === 'SETUP' || s.state === 'ENTRY_READY')); }
  function phaseKey(s) { return isObs(s) ? 'obs' : isWatch(s) ? 'watch' : phaseOfState(s.state || s.stage); }
  function badgeFor(s) {
    if (isObs(s)) return h('span', { class: 'st-phase', 'data-p': 'obs', text: 'Modellbeobachtung' });
    return isWatch(s) ? h('span', { class: 'st-phase', 'data-p': 'watch', text: WATCH[s.strategyId] }) : phaseBadge(s.state || s.stage);
  }
  // Regelcodes bleiben im Protokoll (title), sichtbar ist Kundensprache.
  function ruleText(id) {
    if (!id) return '';
    var lc = { 'LC-SETUP': 'Setup erkannt', 'LC-NEAR-TRIGGER': 'nahe an der Zone', 'LC-AWAY-FROM-TRIGGER': 'weiter von der Zone entfernt', 'LC-MODEL-ENTRY': 'Aufnahme zur Eröffnung', 'LC-SETUP-LOST': 'Setup-Bedingungen verloren', 'LC-VERSION-RETIRED': 'Regelwechsel – neu bewertet', 'LC-OPEN-BELOW-STOP': 'Eröffnung unter der Ungültig-Marke – keine Aufnahme', 'LC-ACTIVE': 'Position läuft', 'LC-WARN': 'Warnzeichen laut Methode', 'LC-DATA-GAP': 'Kursdaten fehlen' };
    if (lc[id]) return lc[id];
    if (/-ENTRY-|-CONF/.test(id)) return 'Schluss über der Zone laut Methode';
    if (/-STOP-/.test(id)) return 'Ungültig-Marke erreicht';
    if (/-EXIT-/.test(id)) return 'Abgaberegel';
    if (/-INV-/.test(id)) return 'Setup ungültig';
    if (/-WARN-/.test(id)) return 'Warnzeichen laut Methode';
    return 'Regel';
  }
  var MODE = { LIVE: ['Läuft live', 'good'], MODEL: ['Modelldepot · monatlich', 'good'], PARTIAL_CHECK: ['Teilprüfung', 'warn'], DATA_PENDING: ['Daten fehlen', 'bad'], RESEARCH: ['In Vorbereitung', 'mute'] };
  var SOURCE_SHORT = {
    ORIGINAL_PRINCIPLES_VU_EXECUTION: ['Original + VU-Umsetzung', 'good'], PRIMARY_RULES_VU_TRANSFER: ['Originalregeln + VU-Übertragung', 'good'],
    SECONDARY_SOURCES_VU_THRESHOLDS: ['Sekundärquellen + VU-Schwellen', 'warn'], SECONDARY_SOURCES_VU_BOX_DEFINITION: ['Sekundärquellen + VU-Boxen', 'warn'],
    EXIT_NOT_SOURCE_BACKED: ['Abgabe nicht belegt', 'bad'], OFFICIAL_SITE_AND_REPLICATIONS: ['Offizielle Quelle', 'good'],
    SECONDARY_SOURCES_VU_PROXIES: ['Sekundärquellen + Ersatzgrößen', 'warn'], PRIMARY_SIGNALS_PARTIAL_DATA: ['Primärquelle, Daten lückenhaft', 'warn'],
  };
  function card0(s) { return (s.rule_cards || [])[0] || null; }
  function modeOf(s) { return MODE[s.mode] || MODE.RESEARCH; }
  // Migration Phase 1: Produktklasse (VU Adaptation / VU Native) im Namen und als Kennzeichen; Herkunftsklassen kommen aus registry.provenanceClasses.
  var PROVLAB = {};
  var PRODUCT_TONE = { REPLICATION: 'good', VU_ADAPTATION: 'info', VU_NATIVE: 'info' };
  function prod(s) { return (s && s.product) || null; }
  /* Ein Name je Methode (Folie K3, st-names.js); Modelle ohne quellentreue Methode behalten ihren Namen. */
  function stName(s) { var N = window.STNames; return s ? (N ? N.ofStrategy(s) : s.world_name) : ''; }
  function stNameId(S, id) { var N = window.STNames; return S[id] ? stName(S[id]) : (N ? N.name(id, id) : id); }
  function niceName(s) { var p = prod(s), N = window.STNames; return N && N.methodOfDepot(s.strategy_id) ? N.ofStrategy(s) : p ? p.display_name : stName(s); }
  function productTag(s) { var p = prod(s); return p ? h('span', { class: 'st-tag', 'data-t': PRODUCT_TONE[p.product_class] || 'info', text: p.product_class_label }) : null; }
  // Evidenz je Strategieversion (registry.evidence): Stufe, Quellen- und
  // Datenqualitaet getrennt; presentation entscheidet ueber Hervorhebung.
  function ev(s) { return (s && s.evidence) || { level: 'NOT_TESTED', levelLabel: 'Noch nicht geprüft', levelTone: 'mute', presentation: 'CURRENT', source: { label: 'Noch nicht erfasst', tone: 'mute' }, data: { label: '–', tone: 'mute' } }; }
  function isResearchS(s) { return ev(s).presentation === 'RESEARCH'; }
  var RESEARCH = {}, HAS_CURRENT = true;
  function isResearchId(id) { return !!RESEARCH[id]; }
  function historyOf(s) { var e = ev(s); return [e.levelLabel, e.levelTone]; }
  function sourceOf(s) { var e = ev(s); return [e.source.label, e.source.tone]; }
  function dataOf(s) { var e = ev(s); return [e.data.label, e.data.tone]; }
  function pill(label, val) { return h('span', { class: 'st-pill', 'data-t': val[1] }, [h('span', { class: 'k', text: label }), h('span', { class: 'v', text: val[0] })]); }
  var FSTAT = { SOURCE_FAITHFUL: ['Quellentreu', 'good'], VU_VARIANT: ['VU-Variante', 'warn'], PARTIAL_CHECK: ['Teilprüfung', 'warn'], RESEARCH: ['Forschung', 'mute'] };
  function fidelityOf(s) { var f = s.fidelity; return f && FSTAT[f.status] ? FSTAT[f.status] : sourceOf(s); }
  function threeStatus(s) { var p = prod(s); return h('div', { class: 'st-three' }, [p ? pill('Produkt', [p.product_class_label, PRODUCT_TONE[p.product_class] || 'info']) : null, pill('Regel', modeOf(s)), pill('Methodentreue', fidelityOf(s)), pill('Daten', dataOf(s)), pill('Evidenz', historyOf(s))]); }
  function evidenceTag(s) { var e = ev(s); return h('span', { class: 'st-tag', 'data-t': e.levelTone, text: e.levelLabel }); }
  function researchTag() { return h('span', { class: 'st-note-tag research', text: 'Forschung' }); }

  /* -------------------------------------------------- Datenstand */
  function tradingDaysBetween(a, b) {
    if (!a || !b || b <= a) return 0;
    var d = new Date(a + 'T12:00:00Z'), end = new Date(b + 'T12:00:00Z'), n = 0;
    while (d < end) { d.setUTCDate(d.getUTCDate() + 1); var w = d.getUTCDay(); if (w !== 0 && w !== 6) n++; }
    return n;
  }
  function staleness(D) { return tradingDaysBetween(D.signals.asOf, D.market.session && D.market.session.lastCompletedSession); }
  /* VU3: Datenstand als eine kurze Zeile. Sie nennt die Schlusskurse, auf denen die Signale beruhen
     (nicht das Alter eines angezeigten Kurses). Ab zwei Handelstagen Rueckstand bleibt eine sichtbare Warnung (.vu-alert). */
  function freshness(D) {
    var asOf = D.signals.asOf, last = D.market.session && D.market.session.lastCompletedSession;
    var lag = tradingDaysBetween(asOf, last);
    var head = 'Erkennung auf Schlusskursen vom ' + dateShort(asOf);
    if (lag >= 2) return h('div', { class: 'st-fresh stale vu-alert', role: 'status' }, [h('span', null, [h('strong', { text: head + ' – ' + lag + ' Handelstage alt. ' }), 'Letzter abgeschlossener Handelstag: ' + dateDe(last) + '. Die Tageskurse sind noch nicht nachgezogen.'])]);
    return h('p', { class: 'st-fresh st-asof' + (lag ? ' stale' : '') }, [icon(IC.clock), head + (lag ? ' · 1 Handelstag alt' : '')]);
  }

  /* -------------------------------------------- Setup-Leiste (visuell) */
  // Invalidation (links) — aktueller Kurs — Trigger (rechts). Bei Positionen:
  // Stop — Einstieg — aktueller Kurs.
  function setupBar(s) {
    var p = s.plan || {}, lv = s.levels || {};
    var last = p.lastPrice ? p.lastPrice.value : s.lastPrice;
    if (s.entry && isFinite(s.stop)) {
      var lo = Math.min(s.stop, last, s.entry.price), hi = Math.max(s.stop, last, s.entry.price) * 1.02;
      var pos = function (v) { return Math.max(0, Math.min(100, (v - lo) / (hi - lo) * 100)); };
      return h('div', { class: 'st-bar2 pos', role: 'img', 'aria-label': 'Ungültig-Marke ' + px(s.stop) + ', Aufnahme ' + px(s.entry.price) + ', Schlusskurs ' + px(last) }, [
        h('div', { class: 'track' }, [h('i', { class: 'm stop', style: { left: pos(s.stop) + '%' } }), h('i', { class: 'm entry', style: { left: pos(s.entry.price) + '%' } }), h('i', { class: 'm now', style: { left: pos(last) + '%' } })]),
        h('div', { class: 'lbl' }, [h('span', { class: 'bad', text: 'Ungültig ' + px(s.stop) }), h('span', { text: 'Aufnahme ' + px(s.entry.price) }), h('span', { class: 'now', text: 'Schluss ' + px(last) })]),
        riskRow(last, s.stop, s.entry.price),
      ]);
    }
    var trig = lv.trigger, inv = lv.invalidation;
    if (!isFinite(trig) || !isFinite(inv) || !isFinite(last)) return null;
    var lo2 = Math.min(inv, last), hi2 = Math.max(trig, last);
    var span = hi2 - lo2 || 1;
    var at = Math.max(0, Math.min(100, (last - lo2) / span * 100));
    var toTrig = trig / last - 1, toInv = inv / last - 1;
    return h('div', { class: 'st-bar2', role: 'img', 'aria-label': 'Schlusskurs ' + px(last) + ', Zone ' + px(trig) + ' (' + pct(toTrig, 1, true) + '), Ungültig unter ' + px(inv) }, [
      h('div', { class: 'track' }, [h('i', { class: 'fill', style: { width: at + '%' } }), h('i', { class: 'm now', style: { left: at + '%' } })]),
      h('div', { class: 'lbl' }, [h('span', { class: 'bad', text: 'Ungültig ' + px(inv) }), h('span', { class: 'now', text: s.state === 'TRIGGERED' ? 'Aufnahme zur nächsten Eröffnung' : toTrig < 0.0005 ? 'an der Zone' : pct(toTrig, 1, true) + ' bis zur Zone' }), h('span', { class: 'trig', text: 'Zone ' + px(trig) })]),
    ]);
  }

  // Visual First (VU3): Risiko einer offenen Modellposition als Zahl - Abstand des Kurses zum Stop und Veraenderung seit dem
  // Modelleinstieg, aus denselben drei Kursen wie die Leiste darueber (wie "x % bis Trigger"). ▲/▼ = hoeher/tiefer als der Einstieg.
  function riskRow(last, stop, entry) {
    if (!isFinite(last) || !isFinite(stop) || !isFinite(entry) || !last || !entry) return null;
    var buf = last / stop - 1, since = last / entry - 1;
    return h('div', { class: 'st-risk' }, [
      h('span', { class: 'b' + (buf <= 0 ? ' under' : '') }, [h('strong', { text: buf <= 0 ? 'unter der Ungültig-Marke' : pct(buf, 1) }), buf <= 0 ? null : ' über der Ungültig-Marke']),
      h('span', { class: 's ' + (since >= 0 ? 'up' : 'down') }, [h('i', { 'aria-hidden': 'true', text: since >= 0 ? '▲' : '▼' }), h('strong', { text: pct(since, 1, true) }), ' seit Aufnahme'])]);
  }
  // Lange Hinweise zwei Zeilen hoch mit "Mehr lesen"; der Knopf erscheint nur, wenn der Text wirklich gekuerzt ist.
  var CLAMP_N = 0;
  function clamp(box, p) {
    var id = 'st-cl-' + (++CLAMP_N);
    p.id = id; p.classList.add('st-clamp');
    var btn = h('button', { type: 'button', class: 'st-readmore', 'aria-expanded': 'false', 'aria-controls': id, text: 'Mehr lesen' });
    btn.addEventListener('click', function () { var o = p.classList.toggle('is-open'); btn.setAttribute('aria-expanded', String(o)); btn.textContent = o ? 'Weniger' : 'Mehr lesen'; });
    function fit() { if (!p.classList.contains('is-open')) btn.hidden = p.scrollHeight <= p.clientHeight + 1; }
    if (window.ResizeObserver) new ResizeObserver(fit).observe(p); else if (window.requestAnimationFrame) requestAnimationFrame(fit);
    return h('div', { class: 'st-clamp-wrap' }, [box, btn]);
  }

  /* ------------------------------------------------------- Karten */
  function shortWhy(s) {
    var f = s.facts || {}, lv = s.levels || {};
    switch (s.strategyId) {
      case 'MOMENTUM_BREAKOUT': return f.baseLength ? 'Top-Momentum (Perzentil ' + num(f.momentumPercentile, 0) + '), ' + f.baseLength + ' Tage enge Basis nach ' + pct(f.priorRun, 0, true) : 'Top-Momentum (Perzentil ' + num(f.momentumPercentile, 0) + ')';
      case 'MINERVINI_VCP': return 'Trend Template erfüllt, RS ' + num(f.rsPercentile, 0) + (f.contractions ? ', ' + f.contractions.length + ' Kontraktionen' : '');
      case 'DARVAS_BOX': return lv.boxBottom ? 'Box ' + num(lv.boxBottom) + '–' + num(lv.boxTop) + ' (' + pct(f.boxHeight, 0) + ' hoch) nahe dem Jahreshoch' : 'Nahe dem 52-Wochen-Hoch';
      case 'WEINSTEIN_STAGE': return 'Stage-1-Basis' + (f.baseWeeks ? ' seit ' + f.baseWeeks + ' Wochen' : '') + ', relative Stärke ' + pct(f.rsChange13w, 0, true);
      case 'DONCHIAN_TURTLE': return (f.distanceToTrigger < 0.0005 ? 'Schluss am 20-Tage-Hoch (noch nicht darüber)' : pct(f.distanceToTrigger, 1) + ' unter dem 20-Tage-Hoch') + ' · Tagesspanne N ' + pct(f.atr20Pct, 1);
      default: return '';
    }
  }
  var QLABEL = { A_CANDIDATE: 'A-Kandidat', B_SETUP: 'B-Setup', A_ENTRY: 'A-Aufnahme', B_ENTRY: 'B-Aufnahme' };
  function stockCard(s, strat) {
    var st = s.state || s.stage;
    var q = s.quality ? h('span', { class: 'st-q', 'data-q': s.quality.tier, text: QLABEL[s.quality.label] || s.quality.tier }) : null;
    var re = s.discovery && s.discovery.kind === 'RULE_VERSION_REASSESSMENT' ? h('span', { class: 'st-note-tag', text: 'Neubewertung' }) : null;
    var res = st === 'CLOSED' && s.result ? h('div', { class: 'st-res' + (s.result.returnPct >= 0 ? ' up' : ' down') }, [h('strong', { text: pct(s.result.returnPct, 1, true) }), ' Modellergebnis · ' + (s.result.sessionsHeld || 0) + ' Sitzungen']) : null;
    return h('a', { class: 'st-card2', href: stockUrl(s.symbol), style: worldVars(strat) }, [
      h('div', { class: 'r1' }, [h('span', { class: 'sym', text: s.symbol }), badgeFor(s)]),
      h('div', { class: 'r2' }, [h('span', { class: 'meth', text: stName(strat) }), isResearchS(strat) ? researchTag() : null, q, re, h('span', { class: 'nm', text: s.companyName && s.companyName !== s.symbol ? s.companyName : '' })]),
      res || setupBar(s),
      h('div', { class: 'why', text: shortWhy(s) }),
    ]);
  }
  var CRIT_STATUS = { PASS: ['ok', '✓'], FAIL: ['no', '✕'], NO_DATA: ['nd', '?'], NOT_AVAILABLE: ['na', '–'], DISPLAY_ONLY: ['info', 'i'] };
  function critDots(criteria, order) {
    return h('div', { class: 'st-dots' }, order.map(function (k) { var c = criteria[k] || { status: 'NO_DATA' }; var m = CRIT_STATUS[c.status] || CRIT_STATUS.NO_DATA; return h('span', { class: 'd ' + m[0], title: k + ': ' + c.status }, [h('b', { text: k }), h('i', { text: m[1] })]); }));
  }
  function partialCard(row, strat, kind) {
    var isCS = kind === 'CANSLIM';
    var line = isCS
      ? 'Quartalsgewinn ' + pct(row.criteria.C.value, 0, true) + ' · 3-J.-Wachstum ' + pct(row.criteria.A.value, 0) + ' p. a. · RS ' + (row.criteria.L.value != null ? row.criteria.L.value : '–')
      : 'Teil-Score ' + row.partialScore + ' von 8 · Buch/Markt ' + num(row.bookToMarket, 2) + ' · GJ bis ' + dateShort(row.fiscalYearEnd);
    return h('a', { class: 'st-card2 partial', href: stockUrl(row.symbol), style: worldVars(strat) }, [
      h('div', { class: 'r1' }, [h('span', { class: 'sym', text: row.symbol }), phaseBadge('PARTIAL')]),
      h('div', { class: 'r2' }, [h('span', { class: 'meth', text: stName(strat) }), h('span', { class: 'nm', text: row.name || '' })]),
      isCS ? critDots(row.criteria, ['C', 'A', 'N', 'S', 'L', 'I', 'M']) : critDots(row.signals, ['ROA', 'CFO', 'DROA', 'ACCRUAL', 'DLEVER', 'DLIQUID', 'EQ_OFFER', 'DMARGIN', 'DTURN']),
      h('div', { class: 'why', text: line }),
    ]);
  }

  /* -------------------------------------------- Mini-Liniendiagramm */
  function lineChart(series, opts) {
    opts = opts || {};
    var W = 340, H = opts.height || 170, pl = 6, pr = 44, pt = 10, pb = 22;
    var all = [];
    series.forEach(function (s) { s.points.forEach(function (p) { if (p[1] > 0) all.push(p); }); });
    if (!all.length) return null;
    var dates = all.map(function (p) { return p[0]; }).sort();
    var d0 = new Date(dates[0]).getTime(), d1 = new Date(dates[dates.length - 1]).getTime();
    var vals = all.map(function (p) { return Math.log(p[1]); });
    var v0 = Math.min.apply(null, vals), v1 = Math.max.apply(null, vals);
    var x = function (d) { return pl + (new Date(d).getTime() - d0) / (d1 - d0) * (W - pl - pr); };
    var y = function (v) { return pt + (1 - (Math.log(v) - v0) / (v1 - v0 || 1)) * (H - pt - pb); };
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + (opts.label || 'Verlauf') + '">';
    [0.25, 0.5, 1, 2, 4, 8, 16].forEach(function (g) { var lv = Math.log(g); if (lv < v0 || lv > v1) return; var yy = y(g); svg += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + yy + '" y2="' + yy + '" class="grid"/><text x="' + (W - pr + 4) + '" y="' + (yy + 3) + '" class="ax">' + (g >= 1 ? g + '×' : num(g, 2) + '×') + '</text>'; });
    var years = {}; dates.forEach(function (d) { years[d.slice(0, 4)] = d; });
    Object.keys(years).forEach(function (yr) { if (+yr % 5 !== 0) return; var xx = x(yr + '-01-01'); if (xx < pl || xx > W - pr) return; svg += '<text x="' + xx + '" y="' + (H - 6) + '" class="ax" text-anchor="middle">' + yr + '</text>'; });
    // Linienfarbe als style (nicht als Attribut), damit CSS-Variablen beim
    // Wechsel des Farbschemas ohne Neuzeichnen greifen.
    series.forEach(function (s) {
      var d = ''; s.points.forEach(function (p, i) { if (!(p[1] > 0)) return; d += (d ? 'L' : 'M') + x(p[0]).toFixed(1) + ' ' + y(p[1]).toFixed(1); });
      svg += '<path d="' + d + '" fill="none" style="stroke:' + s.color + '" stroke-width="' + (s.width || 2) + '" stroke-linejoin="round"' + (s.dash ? ' stroke-dasharray="' + s.dash + '"' : '') + '/>';
    });
    svg += '</svg>';
    var box = h('div', { class: 'st-line' }); box.innerHTML = svg;
    return h('figure', { class: 'st-fig' }, [box, h('figcaption', { class: 'st-legend' }, series.map(function (s) { return h('span', null, [h('i', { style: { background: s.color } }), s.label]); }))]);
  }

  /* ------------------------------------------------ Grundbausteine */
  function sec(title, kids, opts) {
    opts = opts || {};
    return h('section', { class: 'st-sec vu-sec', id: opts.id || null }, [h('div', { class: 'st-sec-h vu-sec-head' }, [h('div', null, [opts.kicker ? h('div', { class: 'st-kick vu-eyebrow', text: opts.kicker }) : null, h('h2', { class: 'vu-sec-title', text: title })]), opts.more || null])].concat(kids));
  }
  function more(href, text) { return h('a', { class: 'st-more', href: href }, [text, icon(IC.arrow)]); }
  /* Link zur Discover-Aktienseite nur, wenn der Build sie nicht als fehlend
     ausweist (signals.discoverAvailability). Sonst ein Hinweis statt eines toten
     Links - das Signal selbst bleibt sichtbar. */
  var DISCOVER_UNAVAILABLE_TEXT = 'Aktienansicht vorübergehend nicht verfügbar – Daten werden geprüft.';
  function discoverLink(sym, sig, label) {
    var av = sig && sig.discoverAvailability;
    if (av && (av.unavailable || []).indexOf(sym) >= 0) return h('p', { class: 'st-hint', 'data-discover': 'unavailable', text: DISCOVER_UNAVAILABLE_TEXT });
    /* App-Konzept 2 (Owner 16.11.2026): öffnet die Aktien-Vorschau des Rahmens (data-vu-stock), „Ganz öffnen“ /aktie/#/<T>. */
    return h('p', null, [h('a', { class: 'st-more', href: '/aktie/#/' + encodeURIComponent(sym), 'data-vu-stock': sym, 'data-vu-stock-name': sym }, [label, icon(IC.arrow)])]);
  }
  function emptyBox(title, text) { return h('div', { class: 'st-emptybox' }, [h('strong', { text: title }), h('p', { text: text })]); }
  function details(summary, kids, open) { var d = h('details', { class: 'st-det' }, [h('summary', { text: summary })].concat(kids)); if (open) d.open = true; return d; }
  /* VU3: Erklaerungen hinter eine einheitliche Aufklappzeile (.vu-more). */
  function moreBox(summary, kids, open) {
    var d = h('details', { class: 'vu-more st-vmore' }, [h('summary', { text: summary }), h('div', { class: 'vu-more-body' }, kids)]);
    if (open) d.open = true;
    return d;
  }
  /* Kennzahlen ohne Kaesten (.vu-kpis). k: [Wert, Bezeichnung, Zusatz?, Ton?] */
  function kpiList(list, cls) {
    return h('ul', { class: 'vu-kpis st-vkpis' + (cls ? ' ' + cls : '') }, list.filter(Boolean).map(function (k) {
      return h('li', { class: 'vu-kpi' }, [h('span', { class: 'vu-kpi-label', text: k[1] }), h('strong', { class: 'vu-kpi-value' + (k[3] ? ' ' + k[3] : ''), text: k[0] }), k[2] ? h('span', { class: 'vu-kpi-sub', text: k[2] }) : null]);
    }));
  }
  /* Interne Lauf-/Rundennamen („Runde 11“) gehoeren nicht in die Kundenansicht; der Inhalt der Notiz bleibt. */
  function noRun(t) {
    return String(t || '').replace(/\s*\((?:[^()]*?\s)?(?:in )?Runde \d+\)/g, '').replace(/\s+in Runde \d+/g, '').replace(/\bRunde \d+:?\s*/g, '').replace(/\s{2,}/g, ' ').trim();
  }
  function vstatus(text, tone) { return h('span', { class: 'vu-status', 'data-tone': tone || null, text: text }); }
  var TONE = { good: 'good', warn: 'warn', bad: 'bad', info: 'accent', mute: null };
  /* Daten & Methodik: einmal je Seite, am Ende. Seiten melden zusaetzliche Zeilen ueber dmAdd. */
  var DM = [];
  function dmAdd(k, v) { for (var i = 0; i < DM.length; i++) if (DM[i][0] === k) { DM[i][1] = v; return; } DM.push([k, v]); }
  var APP = null;
  /* Wortwahl (docs/legal/WORTWAHL.md, Konzept „Das Rezept eines Profis“ Entscheidung 4): der Hinweistext im Datenstand
     spricht noch von „Modellsignalen“; angezeigt wird das Regel-Ergebnis. Der Datenstand bleibt unverändert. */
  var WORDING = [[/Modellsignale/g, 'Regel-Ergebnisse'], [/Modellsignal/g, 'Regel-Ergebnis'], [/kein vollständiges Signal/g, 'kein vollständiges Regel-Ergebnis'], [/kein aktuelles Signal/g, 'kein aktueller Treffer'],
    [/Signalprotokoll/g, 'Protokoll'], [/Stop-Buy\/Stop-Loss/g, 'Aufnahme an der Zone, Abgabe an der Ungültig-Marke'], [/Ausstiegsart/g, 'Abgabeart'],
    [/Einstieg zur nächsten Eröffnung → Stop → Ausstieg/g, 'Aufnahme zur nächsten Eröffnung → Ungültig-Marke → Abgabe'], [/Kauf beim Ausbruch, Stop an der Kiste/g, 'Aufnahme beim Ausbruch, Ungültig-Marke an der Kiste']];
  function wording(t) { var x = String(t == null ? '' : t); WORDING.forEach(function (w) { x = x.replace(w[0], w[1]); }); return x; }
  /* Dieselbe Wortwahl für Erläuterungstexte aus dem Datenstand (Beispiel, Prüfstand, Einstufung). Regeltexte und Quellen
     sind Zitate der Methode und bleiben wörtlich. */
  function wordingDeep(o) {
    if (typeof o === 'string') return wording(o);
    if (Array.isArray(o)) return o.map(wordingDeep);
    if (o && typeof o === 'object') { var r = {}; Object.keys(o).forEach(function (k) { r[k] = wordingDeep(o[k]); }); return r; }
    return o;
  }
  function disclaimer(sig) {
    var m = (APP && APP.market) || {}, asOf = sig && sig.asOf, last = m.session && m.session.lastCompletedSession;
    var rows = [['Datenstand', 'Erkennung auf Tagesschlusskursen vom ' + dateDe(asOf) + (last && last !== asOf ? ' · letzter abgeschlossener Handelstag ' + dateDe(last) : '') + '.']]
      .concat(DM)
      .concat([
        ['Kursdaten', 'Tagesschlusskurse, split-bereinigt (Anbieter: Datenquellen & Methodik im Menü).'],
        ['Modellpositionen', 'Simulationen nach festen Regeln – keine realen Orders.'],
        ['Methodik', h('a', { href: BASE + 'sources/', text: 'Quellen der Regeln' })],
      ]);
    var dm = h('details', { class: 'vu-dm st-dm' }, [h('summary', null, ['Daten & Methodik', h('small', { text: asOf ? 'Stand ' + dateShort(asOf) : '' })]),
      h('dl', null, [].concat.apply([], rows.map(function (r) { return [h('dt', { text: r[0] }), h('dd', null, [r[1]])]; })))]);
    return h('footer', { class: 'st-foot' }, [dm, h('p', { class: 'st-legal', text: wording((sig && sig.disclaimer) || 'Regel-Ergebnisse einer regelbasierten Strategie-Nachbildung. Keine Anlageberatung, keine Kauf- oder Verkaufsempfehlung.') })]);
  }

  /* --------------------------------------------- Kopf & Navigation
     Kopf und Produkt-Leiste kommen aus der gemeinsamen Vision-Universe-Shell
     (assets/site-navigation.js): Supertrader | Methoden | Signale |
     Backtests | ☰. Supertrader traegt nur noch seine Produktzeile im
     Inhalt: Name, Kursstand und der Weg zu den Quellen. */
  function chrome() {
    var line = h('div', { class: 'st-productline' }, [
      h('a', { class: 'st-logo', href: BASE, 'aria-label': 'Supertrader Start' }, [h('i'), 'Supertrader']),
      h('a', { class: 'st-productlink', href: BASE + 'sources/', 'aria-current': page === 'sources' ? 'page' : null, text: 'Quellen' }),
    ]);
    /* Aktienseite: Kopf und Aktien-Navigator tragen den Kontext; der Datenstand steht am Kurs bzw. in „Daten & Methodik“. */
    if (page !== 'home' && page !== 'stock') main.insertBefore(line, main.firstChild);
    /* Produkt-Leiste der gemeinsamen Shell anfordern. Der aktive Eintrag kommt aus dem Pfad -
       ausser auf der Aktienseite: sie gehoert zu keinem Dock-Eintrag (sonst stuende dort faelschlich „Signale“). */
    if (window.VUNavigation) window.VUNavigation.dock(page === 'stock' ? { active: null } : {});
  }

  /* ============================================== Datenaufbereitung */
  function stratMap(reg) { return byId(reg.strategies, 'strategy_id'); }
  function openSignals(sig) { var out = []; Object.keys(sig.strategies).forEach(function (id) { sig.strategies[id].open.forEach(function (s) { out.push(s); }); }); return out; }
  function isB(s) { return !!(s.quality && s.quality.tier === 'B' && (s.state === 'SETUP' || s.state === 'ENTRY_READY')); }
  function dist(s) { return s.facts && isFinite(s.facts.distanceToTrigger) ? s.facts.distanceToTrigger : (s.levels && s.lastPrice ? s.levels.trigger / s.lastPrice - 1 : 9); }
  function sortSignals(a, b) { return PHASE_ORDER.indexOf(phaseKey(a)) - PHASE_ORDER.indexOf(phaseKey(b)) || dist(a) - dist(b); }

  /* ============================================================ START */
  /* Zahl geschlossener Trades: signals-core.json traegt das Protokoll closed nicht mehr, nur closedTotal
     (scripts/supertrader/build.mjs#HISTORY_LISTS). Alte Datenstaende ohne closedTotal zaehlen die Liste. */
  function closedCount(st) { return st && typeof st.closedTotal === 'number' ? st.closedTotal : ((st && st.closed) || []).length; }

  function renderHome(D) {
    var reg = D.registry, sig = D.signals, S = stratMap(reg);
    var live = reg.strategies.filter(function (s) { return s.mode === 'LIVE'; });
    var current = live.filter(function (s) { return !isResearchS(s); });
    var research = live.filter(isResearchS);
    var partial = reg.strategies.filter(function (s) { return s.mode === 'PARTIAL_CHECK'; });
    var pending = reg.strategies.filter(function (s) { return s.mode === 'DATA_PENDING' || s.mode === 'RESEARCH'; });
    var all = openSignals(sig);
    var open = all.filter(function (s) { return !isResearchId(s.strategyId); });
    var resOpen = all.filter(function (s) { return isResearchId(s.strategyId); });
    var positions = open.filter(function (s) { return s.entry; });
    var confirmed = open.filter(function (s) { return s.state === 'TRIGGERED'; });
    var closed = 0; Object.keys(sig.strategies).forEach(function (k) { if (!isResearchId(k)) closed += closedCount(sig.strategies[k]); });
    var stale = staleness(D) >= 2;

    main.appendChild(h('header', { class: 'st-hero st-home-hero vu-product-hero vu-hero-fidelity', 'data-product': 'supertrader' }, [
      h('div', { class: 'vu-hero-scene', 'aria-hidden': 'true' }),
      h('span', { class: 'vu-product-icon vu-product-icon--hero', 'aria-hidden': 'true', html: '<svg viewBox="0 0 24 24"><use href="/assets/product-icons.svg#supertrader"></use></svg>' }),
      h('div', { class: 'vu-hero-name', text: 'Supertrader' }),
      h('h1', { class: 'vu-product-title vu-hero-headline', text: 'Methoden. Setups. Klare Regeln.' }),
      h('p', { class: 'st-lead vu-product-lead vu-hero-description', text: 'Welche Aktien regelbasierte Methoden heute beobachten – und wie belastbar jede Methode ist.' }),
      h('div', { class: 'vu-product-hero__actions' }, [
        h('a', { class: 'vu-product-action', href: BASE + 'strategies/' }, ['Methoden entdecken', icon(IC.arrow)]),
        h('a', { class: 'vu-product-action vu-product-action--secondary', href: BASE + 'treffer/', text: 'Treffer ansehen' }),
      ]),
    ]));
    main.appendChild(freshness(D));

    if (!current.length) { renderObservationHome(D, research, partial, pending, S); return; }
    // Status auf einen Blick (nur Methoden mit aktuellen Setups)
    var prepList = open.filter(function (s) { return !s.entry && s.state !== 'TRIGGERED' && !isB(s) && !isWatch(s); });
    var byM = {}; prepList.forEach(function (s) { byM[s.strategyId] = (byM[s.strategyId] || 0) + 1; });
    var prepSub = Object.keys(byM).sort(function (a, b) { return byM[b] - byM[a]; }).map(function (k) { return byM[k] + ' ' + (stNameId(S, k)); }).join(' · ');
    var tiles = [
      [String(prepList.length), 'Wartet auf Aufnahme', 'prep', stale ? 'Kurse veraltet – nicht hervorgehoben' : (prepSub || 'keine')],
      [String(confirmed.length) + ' / ' + String(positions.length), 'Bestätigt / Positionen', 'conf', 'Aufnahmen per Schlusskurs'],
      [String(closed), 'Geschlossene Trades', 'closed'],
    ];
    if (research.length) tiles.push([String(resOpen.filter(function (s) { return s.entry; }).length), 'Forschung · Modellpositionen', 'obs', research.map(function (s) { return stName(s); }).join(' · ') + ' – weiter protokolliert']);
    main.appendChild(h('div', { class: 'st-kpis' }, tiles.map(function (t) { return h('a', { class: 'st-kpi', 'data-p': t[2], href: t[2] === 'obs' ? stratUrl(research[0]) : BASE + 'treffer/?phase=' + t[2] }, [h('strong', { text: t[0] }), h('span', { text: t[1] }), t[3] ? h('em', { text: t[3] }) : null]); })));
    if (D.replay) main.appendChild(replayTeaser(D.replay));

    // Methoden mit aktuellen Setups
    main.appendChild(sec('Methoden', [
      h('div', { class: 'st-rail' }, current.concat(reg.strategies.filter(function (x) { return x.mode === 'MODEL'; }), partial).map(function (s) { return methodTile(s, D); })),
      pending.length ? h('p', { class: 'st-hint' }, ['In Vorbereitung (keine Treffer): ' + pending.map(function (s) { return stName(s); }).join(' · ') + '. ', h('a', { href: BASE + 'strategies/#vorbereitung', text: 'Warum?' })]) : null,
    ], { kicker: current.length + ' mit aktuellen Setups · ' + partial.length + ' Teilprüfung', more: more(BASE + 'strategies/', 'Vergleichen') }));

    // Nahe am Einstieg - nur Methoden mit aktuellen Setups, nie auf veralteten Kursen
    var near = open.filter(function (s) { return (s.state === 'ENTRY_READY' || s.state === 'TRIGGERED') && !isB(s) && !isWatch(s); }).sort(sortSignals);
    var perMethod = {}, pick = [];
    near.forEach(function (s) { perMethod[s.strategyId] = (perMethod[s.strategyId] || 0) + 1; if (perMethod[s.strategyId] <= 2) pick.push(s); });
    main.appendChild(sec('Am nächsten an der Zone', [
      stale ? emptyBox('Kurse noch nicht aktuell', 'Die Tageskurse sind älter als ein Handelstag. Supertrader hebt auf veralteten Kursen nichts hervor; die Setups bleiben unter Treffer einsehbar.')
        : pick.length ? h('div', { class: 'st-list' }, pick.slice(0, 8).map(function (s) { return stockCard(s, S[s.strategyId]); })) : emptyBox('Kein Setup nahe an der Zone', 'Keine Methode mit aktuellen Setups sieht heute ein Setup innerhalb von 3 % vor der Zone laut Methode.'),
    ], { kicker: 'Wartet heißt: noch keine Aufnahme', more: more(BASE + 'treffer/?phase=prep', 'Alle') }));

    // Laufende Modellpositionen (simuliert, keine Orders)
    if (positions.length) {
      var posSorted = positions.slice().sort(function (a, b) { return (b.entry.date || '').localeCompare(a.entry.date || '') || a.symbol.localeCompare(b.symbol); });
      main.appendChild(sec('Modellpositionen', [
        h('div', { class: 'st-list' }, posSorted.slice(0, 3).map(function (x) { return stockCard(x, S[x.strategyId]); })),
        moreBox('Wie das Musterdepot aufnimmt', [h('p', { text: 'Aufnahme nach der Regel der jeweiligen Version: Momentum, Weinstein, Darvas und Turtle, sobald der Kurs im Tagesverlauf die Zone laut Methode erreicht, Minervini nach einem Schlusskurs über dem Pivot zur nächsten Eröffnung. Das ist die Umsetzung von Vision Universe auf Tageskursen, nicht überall wörtlich die Regel des Traders. Simulation, keine Orders.' })]),
      ], { kicker: 'Live seit ' + dateDe(firstLive(sig)), more: more(BASE + 'treffer/?phase=pos', 'Alle ' + positions.length) }));
    }

    // Forschung: auffindbar, nicht hervorgehoben
    if (research.length) main.appendChild(sec('Forschung · Modellbeobachtung', research.map(function (s) {
      var st = sig.strategies[s.strategy_id] || { open: [], closed: [] };
      var pos = st.open.filter(function (x) { return x.entry; }).length, obs = st.open.filter(function (x) { return !x.entry; }).length;
      return h('a', { class: 'st-research', href: stratUrl(s), style: worldVars(s) }, [
        h('div', { class: 'r1' }, [h('strong', { text: stName(s) }), evidenceTag(s)]),
        h('p', { text: pos + ' Modellpositionen · ' + obs + ' Setups in Beobachtung' }),
      ]);
    }), { kicker: 'Weiter protokolliert, nicht hervorgehoben' }));

    // Teiltreffer CAN SLIM
    var cs = sig.partialChecks && sig.partialChecks.CANSLIM;
    if (cs && S.CANSLIM) main.appendChild(sec('CAN SLIM — Teiltreffer', [
      h('p', { class: 'st-hint', text: cs.counts.partialMatch + ' Aktien erfüllen alle 5 prüfbaren Kriterien. „I“ (Institutionen) ist nicht prüfbar — deshalb Teiltreffer, kein CAN-SLIM-Treffer.' }),
      h('div', { class: 'st-list' }, cs.candidates.slice(0, 3).map(function (r) { return partialCard(r, S.CANSLIM, 'CANSLIM'); })),
    ], { kicker: 'Teilprüfung', more: more(stratUrl(S.CANSLIM), 'Alle ' + cs.counts.partialMatch) }));

    // Evidenz je Methode
    main.appendChild(sec('Wie belastbar ist welche Methode?', [evidenceList(reg.strategies.filter(function (s) { return s.mode !== 'RESEARCH'; })), h('p', { class: 'st-hint', text: (reg.evidenceScale && reg.evidenceScale.noPromise) || '' })], { kicker: 'Evidenz je Regelversion', more: more(BASE + 'forschung/', 'Details') }));
    main.appendChild(disclaimer(sig));
  }
  // Startseite, wenn keine Regelversion einen belegten Vorteil hat: alle laufenden
  // Methoden sind Modellbeobachtung. Kein Einstieg wird als Chance hervorgehoben.
  function renderObservationHome(D, research, partial, pending, S) {
    var reg = D.registry, sig = D.signals, stale = staleness(D) >= 2;
    var per = research.map(function (s) {
      var st = sig.strategies[s.strategy_id] || { open: [], closed: [] };
      return { s: s, prep: st.open.filter(function (x) { return !x.entry && x.state !== 'TRIGGERED'; }).length, conf: st.open.filter(function (x) { return x.state === 'TRIGGERED'; }).length, pos: st.open.filter(function (x) { return x.entry; }).length, done: closedCount(st) };
    });
    var sum = function (k) { return per.reduce(function (a, x) { return a + x[k]; }, 0); };
    // VU3: Ergebnis zuerst - was die Modelle heute protokollieren, dann der Status der Evidenz in einer Zeile.
    main.appendChild(h('section', { class: 'st-sec vu-sec st-today' }, [
      h('div', { class: 'st-sec-h vu-sec-head' }, [h('div', null, [h('div', { class: 'st-kick vu-eyebrow', text: stale ? 'Kurse veraltet – Stand ' + dateDe(sig.asOf) : 'Modellbeobachtung · ' + research.length + ' Methoden' }), h('h2', { class: 'vu-sec-title', text: 'Heute im Protokoll' })]), more(BASE + 'treffer/', 'Alle Treffer')]),
      kpiList([[String(sum('prep')), 'In Vorbereitung'], [String(sum('conf')), 'Aufgenommen'], [String(sum('pos')), 'Modellpositionen'], [String(sum('done')), 'Geschlossen']]),
      h('div', { class: 'st-evline' }, [vstatus('Alle Methoden in Prüfung', 'warn'), h('span', { text: 'Kein belegter Vorteil – Beobachtung, keine Empfehlung.' })]),
      moreBox('Was heißt „in Prüfung“?', [
        h('p', { text: 'Für keine laufende Regelversion ist bisher ein Vorteil belegt. Alle Methoden laufen deshalb als Modellbeobachtung: Setups, Aufnahmen, Positionen und Abgaben im Musterdepot werden nach festen Regeln protokolliert – als Forschung, nicht als Rat.' }),
        h('p', { text: (reg.evidenceScale && reg.evidenceScale.noPromise) || '' }),
      ]),
    ]));
    main.appendChild(sec('Je Methode', per.map(function (x) {
      var s = x.s;
      return h('a', { class: 'st-research st-mrow', href: stratUrl(s), style: worldVars(s) }, [
        h('div', { class: 'r1' }, [h('strong', { text: stName(s) }), evidenceTag(s)]),
        h('div', { class: 'st-obsnums' }, [obsNum(x.prep, 'vorbereitet'), obsNum(x.conf, 'bestätigt'), obsNum(x.pos, 'Positionen'), obsNum(x.done, 'geschlossen')]),
      ]);
    }), { kicker: 'Regeln, Setups und Protokoll je Methode' }));
    var models = reg.strategies.filter(function (x) { return x.mode === 'MODEL'; });
    if (models.length) main.appendChild(sec('Modelldepots', [h('div', { class: 'st-rail' }, models.map(function (x) { return methodTile(x, D); }))], { kicker: 'Monatliche Umschichtung' }));
    if (partial.length) main.appendChild(sec('Teilprüfung', [h('div', { class: 'st-rail' }, partial.map(function (s) { return methodTile(s, D); })),
      pending.length ? h('p', { class: 'st-hint' }, ['In Vorbereitung: ' + pending.map(function (s) { return stName(s); }).join(' · ') + '. ', h('a', { href: BASE + 'strategies/#vorbereitung', text: 'Warum?' })]) : null], { kicker: 'Kandidaten ohne Musterdepot' }));
    if (D.replay) main.appendChild(sec('Beispiel', [replayTeaser(D.replay)], { kicker: 'Historisch · kein aktueller Treffer' }));
    main.appendChild(sec('Wie belastbar ist welche Methode?', [evidenceList(reg.strategies.filter(function (s) { return s.mode !== 'RESEARCH'; }))], { kicker: 'Evidenz je Regelversion', more: more(BASE + 'forschung/', 'Details') }));
    main.appendChild(disclaimer(sig));
  }
  function obsNum(n, label) { return h('span', null, [h('strong', { text: String(n) }), label]); }
  function evidenceList(list) {
    return h('div', { class: 'st-evlist' }, list.map(function (s) {
      return h('a', { class: 'st-evrow', href: stratUrl(s), style: worldVars(s) }, [h('span', { class: 'n', text: stName(s) + ' v' + (ev(s).version || s.strategy_version) }), evidenceTag(s)]);
    }));
  }
  function firstLive(sig) { var d = null; Object.keys(sig.strategies).forEach(function (k) { var l = sig.strategies[k].liveSince; if (l && (!d || l < d)) d = l; }); return d; }

  function countFor(s, D) {
    var sig = D.signals;
    if (s.mode === 'MODEL') { var t = D.trend52; if (!t) return [null, '']; return t.portfolio.used ? [t.portfolio.used, 'im Modelldepot'] : [t.prepared.candidates.length, 'Kandidaten']; }
    if (s.mode === 'PARTIAL_CHECK') { var pc = sig.partialChecks && sig.partialChecks[s.strategy_id]; return pc ? [pc.counts.partialMatch != null ? pc.counts.partialMatch : pc.counts.candidates, 'Teiltreffer'] : [0, 'Teiltreffer']; }
    var st = sig.strategies[s.strategy_id];
    if (!st) return [null, ''];
    if (isResearchS(s)) return [st.open.filter(function (x) { return x.entry; }).length, 'Modellpositionen'];
    if (WATCH[s.strategy_id]) return [st.open.filter(isWatch).length, 'in Beobachtung'];
    var prep = st.open.filter(function (x) { return !x.entry && x.state !== 'TRIGGERED' && !isB(x); }).length;
    return [prep, 'vorbereitet'];
  }
  function methodTile(s, D) {
    var c = countFor(s, D), m = modeOf(s);
    return h('a', { class: 'st-mtile', href: stratUrl(s), style: worldVars(s) }, [
      h('div', { class: 'top' }, [h('span', { class: 'mode', 'data-t': m[1], text: m[0] }), c[0] !== null ? h('span', { class: 'cnt' }, [h('strong', { text: String(c[0]) }), ' ' + c[1]]) : null]),
      h('h3', { text: niceName(s) }),
      h('p', { text: s.tagline }),
      h('div', { class: 'ev' }, [productTag(s), evidenceTag(s)]),
    ]);
  }

  /* ======================================================== METHODEN */
  function renderStrategies(D) {
    var reg = D.registry;
    var live = reg.strategies.filter(function (s) { return s.mode === 'LIVE' || s.mode === 'MODEL'; }).length, pc = reg.strategies.filter(function (s) { return s.mode === 'PARTIAL_CHECK'; }).length;
    var validated = reg.strategies.filter(function (s) { return ev(s).level === 'CRITERIA_MET'; }).length;
    main.appendChild(h('header', { class: 'st-hero sm' }, [h('div', { class: 'st-kick', text: 'Methoden' }), h('h1', { text: 'Was sucht welche Methode?' })]));
    main.appendChild(kpiList([[String(live), 'Laufen nach festen Regeln'], [String(pc), 'Teilprüfung'], [String(validated), 'Historische Kriterien erfüllt']]));
    main.appendChild(moreBox('Wie liest man diese Seite?', [h('p', { text: 'Jede Methode zeigt getrennte Aussagen: ob ihre Regeln laufen, wie gut ihre Quellen sind und ob sie historisch geprüft ist. Die Zahl rechts zählt, was die Methode heute sieht.' })]));
    main.appendChild(sec('Eigene Strategie', [h('div', { class: 'st-list' }, [houseCard()])]));
    var groups = [['LIVE', 'Aktuelle Setups'], ['LIVE_RESEARCH', 'Modellbeobachtung'], ['MODEL', 'Modelldepots'], ['PARTIAL_CHECK', 'Teilprüfung'], ['DATA_PENDING', 'Daten fehlen'], ['RESEARCH', 'In Vorbereitung']];
    groups.forEach(function (g) {
      var list = reg.strategies.filter(function (s) { return g[0] === 'LIVE' ? s.mode === 'LIVE' && !isResearchS(s) : g[0] === 'LIVE_RESEARCH' ? s.mode === 'LIVE' && isResearchS(s) : s.mode === g[0]; });
      if (!list.length) return;
      var KICK = { LIVE: 'Mit Musterdepot', LIVE_RESEARCH: 'Weiter protokolliert, nicht hervorgehoben', MODEL: 'Monatliche Umschichtung mit Begründung', PARTIAL_CHECK: 'Teilprüfung ohne Musterdepot', DATA_PENDING: 'Regeln beschrieben', RESEARCH: 'Noch keine Regeln' };
      main.appendChild(sec(g[1] + ' (' + list.length + ')', [h('div', { class: 'st-list' }, list.map(function (s) { return g[0] === 'RESEARCH' ? researchRow(s) : compareCard(s, D); }))], { kicker: KICK[g[0]], id: g[0] === 'RESEARCH' || g[0] === 'DATA_PENDING' ? 'vorbereitung' : null }));
    });
    main.appendChild(disclaimer(D.signals));
  }
  function sectionText(card, id) { var x = card && (card.sections || []).filter(function (q) { return q.id === id; })[0]; return x ? x.text : null; }
  /* VU3: je Methode Zahl, Regelstatus, Evidenz und ein Satz. Regeln, Daten und Ausstieg stehen auf der Methodenseite. */
  function compareCard(s, D) {
    var cnt = countFor(s, D), m = modeOf(s), e = ev(s);
    return h('a', { class: 'st-cmp', href: stratUrl(s), style: worldVars(s) }, [
      h('div', { class: 'top' }, [h('div', null, [h('h3', { text: niceName(s) }), h('div', { class: 'who', text: s.originator })]), cnt[0] !== null ? h('div', { class: 'cnt' }, [h('strong', { text: String(cnt[0]) }), h('span', { text: cnt[1] })]) : null]),
      h('div', { class: 'st-cmp-st' }, [vstatus(m[0], TONE[m[1]]), h('span', { class: 'st-tag', 'data-t': e.levelTone, text: e.levelLabel })]),
      s.tagline ? h('p', { class: 'st-cmp-why', text: s.tagline }) : null,
    ]);
  }
  function researchRow(s) {
    return h('a', { class: 'st-rrow', href: stratUrl(s) }, [h('div', null, [h('strong', { text: stName(s) }), h('span', { text: s.tagline })]), icon(IC.arrow)]);
  }

  /* =================================================== METHODE (Detail) */
  function renderStrategy(D) {
    var id = body.getAttribute('data-strategy');
    var reg = D.registry, sig = D.signals, S = stratMap(reg), s = S[id];
    if (!s) { main.appendChild(emptyBox('Methode nicht gefunden', 'Diese Methode ist nicht in der Registry.')); return; }
    setWorld(s);
    PROVLAB = (D.registry && D.registry.provenanceClasses) || {};
    var c = card0(s);
    main.appendChild(h('header', { class: 'st-hero sm world' }, [
      h('div', { class: 'st-kick', text: s.originator }),
      h('h1', { text: niceName(s) }),
      h('p', { class: 'st-lead', text: s.tagline }),
      threeStatus(s),
    ]));
    // VU3: Status in je einer Zeile (Evidenz, Produktklasse, Methodentreue), Begruendung auf Klick.
    if (s.mode !== 'RESEARCH') main.appendChild(evidenceBanner(s, D));
    if (prod(s)) main.appendChild(productBlock(s, D));
    if (s.fidelity && s.fidelity.rules && s.fidelity.rules.length) main.appendChild(fidelityBanner(s));

    if (s.mode === 'RESEARCH') {
      main.appendChild(sec('Noch keine Strategie — nur eine Namenskarte', [h('p', { class: 'st-p', text: s.story }), h('p', { class: 'st-hint', text: 'Es gibt keine Regeln, keine Kandidaten und keine Treffer. Supertrader stellt diese Methode nicht als fertige Strategiewelt dar.' })]));
      main.appendChild(disclaimer(sig)); return;
    }

    // Ergebnisse zuerst: was die Methode heute sieht, Modellportfolio, Protokoll.
    if (s.mode === 'LIVE') { renderLiveMethod(D, s, c); var mp = D.portfolio && D.portfolio.strategies[s.strategy_id]; if (mp) main.appendChild(portfolioSection(mp, s, D)); }
    else if (s.mode === 'MODEL') renderModelMethod(D, s, c);
    else if (s.mode === 'PARTIAL_CHECK') renderPartialMethod(D, s, c);
    else main.appendChild(sec('Warum heute keine Kandidaten?', [emptyBox('Pflichtdaten fehlen', (c && c.activationCondition) || 'Die Methode braucht Daten, die noch nicht vorliegen.'), c ? gapList(c) : null]));

    // Methode im Detail: alles Erklaerende hinter Aufklappzeilen.
    var PCL = { DOCUMENTED_VARIANT: ['dokumentierte Variante', 'info'], OPERATIONALIZATION: ['umgesetzt', 'info'], VU_EXTENSION: ['VU-Annahme', 'warn'], MISSING: ['fehlt', 'mute'] };
    main.appendChild(sec('Die Methode im Detail', [
      moreBox('So denkt die Methode', [h('p', { class: 'st-p', text: s.story }), s.mode === 'LIVE' ? steps(s, c) : null]),
      c ? moreBox('Was ist belegt? Regel, Quellen, Daten, Evidenz', [assessments(s, c, D)]) : null,
      s.fidelity && s.fidelity.rules && s.fidelity.rules.length ? moreBox('Was stammt vom Trader, was von Vision Universe?', [fidelityList(s, D)]) : null,
      s.processChain ? moreBox('Vom Kandidaten bis zur Portfoliorendite', [h('ol', { class: 'st-chain' }, s.processChain.steps.map(function (x) { var pl = PROVLAB[x.cls], cc = pl ? [pl.label + (x.cls === 'FOREIGN_RULE' && x.from ? ': ' + x.from : ''), pl.tone] : (PCL[x.cls] || [x.cls, 'mute']); return h('li', null, [h('div', { class: 'h' }, [h('strong', { text: x.step }), h('span', { class: 'st-tag', 'data-t': cc[1], text: cc[0] })]), h('p', { text: x.rule }), h('p', { class: 'st-hint', text: 'Quelle: ' + x.source })]); })),
        s.processChain.finding ? h('p', { class: 'st-p', text: s.processChain.finding }) : null]) : null,
      s.research_versions && s.research_versions.length ? moreBox('Geprüft, aber nicht live', [h('ul', { class: 'st-ul' }, s.research_versions.map(function (x) { return h('li', { text: 'Version ' + x.version + ' (' + (x.status === 'WITHDRAWN' ? 'zurückgenommen' : 'Forschung') + '): ' + noRun(x.note) }); })),
        h('p', { class: 'st-hint', text: 'Live läuft Version ' + s.strategy_version + '. Offene Setups und Positionen älterer Versionen laufen unter ihrer ursprünglichen Regelversion weiter.' })]) : null,
      c ? moreBox('Regelkarte (' + c.sections.length + ' Abschnitte, v' + c.rule_version + ')', [ruleCardList(c)]) : null,
      c && c.edge_cases && c.edge_cases.length ? moreBox('Lücken, fehlende Daten, Konflikte', [ruleCardList({ sections: c.edge_cases })]) : null,
      moreBox('Alle Regeln der Version ' + s.strategy_version, [rulesBlock(s, D)]),
      s.prohibited_interpretations && s.prohibited_interpretations.length ? moreBox('Was diese Methode nicht ist', [h('ul', { class: 'st-ul' }, s.prohibited_interpretations.map(function (p) { return h('li', { text: p }); }))]) : null,
      moreBox('Quellen (' + (s.sources || []).length + ')', [h('ul', { class: 'st-ul' }, (s.sources || []).map(function (sid) { var x = D.srcMap[sid]; return h('li', null, [x && x.url ? h('a', { href: x.url, rel: 'noopener', target: '_blank', text: x.title }) : (x ? x.title : sid), x ? ' — ' + x.author : '']); }))]),
    ], { kicker: s.strategy_family }));
    if (s.track_record_note) dmAdd('Bilanz des Traders', s.track_record_note);
    main.appendChild(disclaimer(sig));
  }
  // Methodentreue (registry.fidelity): Produktstatus und Einordnung je Regel.
  var FCLS = { ORIGINAL: 'good', DOCUMENTED_VARIANT: 'info', OPERATIONALIZATION: 'info', VU_EXTENSION: 'warn', UNBACKED: 'bad', MISSING: 'mute' };
  function fidelityBanner(s) {
    var f = s.fidelity, n = f.counts || {};
    var parts = [['ORIGINAL', 'Original'], ['DOCUMENTED_VARIANT', 'dokumentierte Variante'], ['OPERATIONALIZATION', 'umgesetzt'], ['VU_EXTENSION', 'VU-eigen'], ['UNBACKED', 'unbelegt'], ['MISSING', 'fehlt']].filter(function (x) { return n[x[0]]; });
    return h('div', { class: 'st-fidban', 'data-s': f.status }, [
      h('div', { class: 'h' }, [h('span', { class: 'k', text: 'Methodentreue' }), h('strong', { text: f.statusLabel })]),
      h('div', { class: 'st-fidcount' }, parts.map(function (x) { return h('span', { class: 'st-tag', 'data-t': FCLS[x[0]], text: n[x[0]] + ' ' + x[1] }); })),
      f.statusPlain || f.mechanizableNote ? moreBox('Was heißt das?', [f.statusPlain ? h('p', { text: f.statusPlain }) : null, f.mechanizableNote ? h('p', { class: 'mech', text: f.mechanizableNote }) : null]) : null,
    ]);
  }
  function fidelityList(s, D) {
    var f = s.fidelity, scale = (D.registry.fidelityScale || {});
    var rows = f.rules.map(function (r) {
      return h('li', { 'data-c': r.cls }, [
        h('div', { class: 'h' }, [h('strong', { text: r.area }), h('span', { class: 'st-tag', 'data-t': FCLS[r.cls], text: r.clsLabel })]),
        h('p', { class: 'src' }, [h('span', { class: 'k', text: 'Quelle: ' }), r.source + ' '], ),
        h('p', { class: 'code' }, [h('span', { class: 'k', text: 'Im Modell: ' }), r.code]),
        h('span', { class: 'acc', text: r.accessLabel + (r.note ? ' · ' + r.note : '') }),
      ]);
    });
    var chain = f.chain && f.chain.length ? h('ol', { class: 'st-chain' }, f.chain.map(function (c) { return h('li', null, [h('span', { class: 'k', text: c.step }), h('p', { text: c.text })]); })) : null;
    return h('div', null, [
      chain ? h('div', { class: 'st-chainbox' }, [h('span', { class: 'k', text: 'Von der Quelle zum Modell' }), chain]) : null,
      h('ul', { class: 'st-fidlist' }, rows),
      f.missing && f.missing.length ? h('div', { class: 'st-fidmiss' }, [h('span', { class: 'k', text: 'Fehlt im laufenden Modell' }), h('ul', { class: 'st-ul' }, f.missing.map(function (m) { return h('li', { text: m }); }))]) : null,
      f.data ? h('p', { class: 'st-hint', text: 'Daten · historisch: ' + f.data.historical + ' · live: ' + f.data.live + (f.data.gaps ? ' · Lücken: ' + f.data.gaps : '') + '.' }) : null,
      f.examples && f.examples.length ? h('div', { class: 'st-chainbox' }, [h('span', { class: 'k', text: 'Prüfung an den Beispielen des Traders' }), h('ul', { class: 'st-exlist' }, f.examples.map(function (x) { return h('li', null, [h('strong', { text: x.case }), h('span', { class: 'r', text: x.role }), h('p', { text: x.result })]); }))]) : null,
      f.sourcesRead && f.sourcesRead.length ? details('Im Volltext gelesen (' + f.sourcesRead.length + ')', [h('ul', { class: 'st-ul' }, f.sourcesRead.map(function (m) { return h('li', { text: m }); }))]) : null,
      f.failedAttempts && f.failedAttempts.length ? details('Erfolglose Quellenversuche', [h('ul', { class: 'st-ul' }, f.failedAttempts.map(function (m) { return h('li', { text: m }); }))]) : null,
      f.neededMaterial && f.neededMaterial.length ? details('Benötigtes Originalmaterial', [h('ul', { class: 'st-ul' }, f.neededMaterial.map(function (m) { return h('li', { text: m }); }))]) : null,
      scale.accessNote ? h('p', { class: 'st-hint', text: scale.accessNote }) : null,
    ]);
  }
  // Laufendes Modellportfolio (portfolio.json): Zusammensetzung, Cash, Stops.
  function portfolioSection(mp, s, D) {
    var c = mp.config || {};
    var head = h('div', { class: 'st-mphead' }, [
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Investiert' }), h('strong', { text: pct(mp.investedPct || 0, 0) })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Cash' }), h('strong', { text: pct(mp.cashPct == null ? 1 : mp.cashPct, 0) })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Positionen' }), h('strong', { text: (mp.openCount || 0) + ' / ' + (c.maxPositions || 10) })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Anteil je Aufnahme' }), h('strong', { text: pct(c.riskPerTrade || 0, 2) })]),
    ]);
    var rules = h('p', { class: 'st-hint', text: 'Regeln: Start 100.000 USD am ' + (mp.startDate ? dateDe(mp.startDate) : '–') + '; Positionsgröße = ' + pct(c.riskPerTrade || 0, 2) + ' des Kapitals ÷ Abstand zur Ungültig-Marke, höchstens ' + pct(c.maxPositionPct || 0, 0) + ' je Position und ' + (c.maxPositions || 10) + ' Positionen' + (c.progressive ? '; nach netto negativen letzten ' + c.progressive.lookback + ' Trades halbes Risiko' : '') + '. Gleichzeitige Aufnahmen ' + (c.simultaneousEntries || '') + '. ' + (c.source || '') });
    var kids = [head];
    if (!mp.positions || !mp.positions.length) kids.push(h('p', { class: 'st-p', text: mp.note || 'Derzeit keine Modellposition – das Kapital liegt in Cash.' }));
    else kids.push(h('ul', { class: 'st-mplist' }, mp.positions.map(function (p) {
      return h('li', null, [h('a', { href: stockUrl(p.symbol) }, [
        h('div', { class: 'r1' }, [h('strong', { text: p.symbol }), h('span', { class: 'w', text: pct(p.weightPct, 1) })]),
        h('div', { class: 'r2', text: 'Aufnahme ' + dateShort(p.entryDate) + ' zu ' + num(p.entryPrice) + ' · Ungültig-Marke ' + num(p.stop) + ' · Abstand zur Ungültig-Marke ' + pct(p.riskToStopPct || 0, 2) + (p.version !== s.strategy_version ? ' · Regel v' + p.version : '') }),
      ])]);
    })));
    if (mp.notTaken && mp.notTaken.length) kids.push(details('Nicht übernommen (' + mp.notTaken.length + ')', [h('p', { class: 'st-hint', text: 'Diese Aufnahmen stehen im Protokoll, bekamen im Modellportfolio aber keinen Platz.' }), h('ul', { class: 'st-ul' }, mp.notTaken.slice(0, 60).map(function (x) { return h('li', { text: x.symbol + ' · ' + dateShort(x.entryDate) + ' · ' + ({ MAX_POSITIONS: 'alle Plätze belegt', NO_CASH: 'kein Kapital frei', NO_RISK: 'Ungültig-Marke nicht unter der Aufnahme', MARKET_FILTER: 'Marktampel rot – keine neue Position' }[x.reason] || x.reason) }); }))]));
    if (mp.closed && mp.closed.length) kids.push(details('Abgeschlossen (' + mp.closed.length + ')', [h('ul', { class: 'st-ul' }, mp.closed.map(function (x) { return h('li', { text: x.symbol + ' · ' + dateShort(x.entryDate) + ' → ' + dateShort(x.exitDate) + ' · ' + ruleText(x.exitRuleId) + ' · ' + pct(x.returnPct, 1, true) }); }))]));
    kids.push(moreBox('Regeln des Modellportfolios', [rules, mp.publication ? h('p', { class: 'st-hint', text: mp.publication }) : null]));
    return sec('Modellportfolio', kids, { kicker: 'Laufend · alle Aufnahmen und Abgaben nach Regel' });
  }

  /* ============================================== MODELLDEPOT (Runde 12) */
  function t52Rule(id, t) { return (t && t.text) || ({ 'TR52-SELL-STALE': 'kein neues 52-Wochen-Hoch in 65 Handelstagen', 'TR52-SELL-PERF': 'weniger als 100 % über dem 52-Wochen-Tief', 'TR52-SELL-WEIGHT': 'Gewicht unter 3 %', 'TR52-TRIM': 'auf 15 % reduziert', 'TR52-CAP-MARKET': 'Marktampel rot: auf 5 % reduziert', DELISTED: 'Notierung beendet', NO_SLOT: 'kein freier Platz', MARKET_FILTER: 'Marktampel rot', NO_CASH: 'zu wenig Bargeld' }[id] || id); }
  function renderModelMethod(D, s, c) {
    var t = D.trend52;
    if (!t) { main.appendChild(emptyBox('Modelldepot noch nicht berechnet', 'Die Daten des Modelldepots liegen noch nicht vor.')); return; }
    var mk = t.market || {};
    main.appendChild(sec('Marktampel und Termine', [
      h('div', { class: 'st-mphead' }, [
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Marktampel' }), h('strong', { text: mk.green === true ? 'Grün' : mk.green === false ? 'Rot' : '–' })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Nächste Entscheidung' }), h('strong', { text: dateDe(t.schedule.nextDecision) })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Ausführung' }), h('strong', { text: dateDe(t.schedule.nextExecution) })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Plätze belegt' }), h('strong', { text: t.portfolio.used + ' / ' + t.portfolio.slots })]),
      ]),
      h('p', { class: 'st-p', text: mk.text || '' }),
      h('p', { class: 'st-hint', text: t.schedule.note }),
    ], { kicker: 'Stand ' + dateDe(t.asOf) + ' · live seit ' + dateDe(t.liveSince) }));
    // Offene Positionen
    var pk = [h('div', { class: 'st-mphead' }, [
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Investiert' }), h('strong', { text: pct(t.portfolio.investedPct || 0, 0) })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Cash' }), h('strong', { text: pct(t.portfolio.cashPct == null ? 1 : t.portfolio.cashPct, 0) })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Positionen' }), h('strong', { text: t.portfolio.used + ' / ' + t.portfolio.slots })]),
      h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Zielgewicht' }), h('strong', { text: '10 %' })]),
    ])];
    if (!t.portfolio.positions.length) pk.push(h('p', { class: 'st-p', text: 'Noch keine Position. Die erste Monatsentscheidung fällt am ' + dateDe(t.schedule.nextDecision) + ' nach Handelsschluss; aufgenommen wird zur Eröffnung am ' + dateDe(t.schedule.nextExecution) + '. Bis dahin liegt das Modellkapital (100.000 USD) in Cash.' }));
    else pk.push(h('ul', { class: 'st-mplist' }, t.portfolio.positions.map(function (p) {
      var hold = p.holdChecks ? (p.holdChecks.perf && p.holdChecks.freshHigh ? 'Halteregeln erfüllt' : 'Abgabe aus dem Musterdepot am Monatsende droht: ' + (!p.holdChecks.perf ? 'unter 100 % seit Tief' : 'kein neues Hoch in 65 Tagen')) : '';
      return h('li', null, [h('a', { href: stockUrl(p.symbol) }, [
        h('div', { class: 'r1' }, [h('strong', { text: p.symbol }), h('span', { class: 'w', text: pct(p.weight, 1) })]),
        h('div', { class: 'r2', text: 'Aufnahme (Musterdepot) ' + dateShort(p.entryDate) + ' zu ' + num(p.entryPrice) + ' (Rang ' + (p.rankAtEntry || '–') + ') · ' + pct(p.perfSinceLow, 0) + ' über 52-W-Tief · ' + hold }),
      ])]);
    })));
    pk.push(h('p', { class: 'st-hint', text: t.publication }));
    main.appendChild(sec('Modelldepot', pk, { kicker: 'Offene Positionen · ohne Ungültig-Marke, Prüfung zum Monatsende' }));
    // Ausgeloeste Modellorders
    if (t.orders && (t.orders.buys.length || t.orders.sells.length)) main.appendChild(sec('Ausgelöste Modellorders', [
      h('p', { class: 'st-p', text: 'Am ' + dateDe(t.orders.decidedOn) + ' beschlossen, Ausführung zur ' + t.orders.executesAt + '.' }),
      h('ul', { class: 'st-ul' }, t.orders.sells.map(function (x) { return h('li', { text: 'Abgabe (Musterdepot) ' + x.symbol + (x.target ? ' auf ' + pct(x.target, 0) : '') + ' · ' + t52Rule(x.ruleId, x) }); }).concat(t.orders.buys.map(function (x) { return h('li', { text: 'Aufnahme (Musterdepot) ' + x.symbol + ' · Rang ' + x.rank + ' · 10 %' }); }))),
    ], { kicker: 'Beschlossen, noch nicht ausgeführt' }));
    // Vorbereitete Einstiege
    var pr = t.prepared || { candidates: [] };
    main.appendChild(sec('Wartet auf Aufnahme', [
      h('p', { class: 'st-p', text: pr.green === false ? 'Marktampel rot: Am Monatsende würde nichts aufgenommen.' : pr.free + ' freie Plätze. Diese Aktien erfüllen heute alle Aufnahmeregeln, sortiert nach Gleichmäßigkeit des Aufwärtstrends.' }),
      pr.candidates.length ? h('ul', { class: 'st-mplist' }, pr.candidates.map(function (x) {
        return h('li', null, [h('a', { href: stockUrl(x.symbol) }, [
          h('div', { class: 'r1' }, [h('strong', { text: x.rank + '. ' + x.symbol }), h('span', { class: 'w', text: x.wouldGetSlot ? 'bekäme Platz' : 'kein Platz' })]),
          h('div', { class: 'r2', text: pct(x.perfSinceLow, 0) + ' über 52-Wochen-Tief · Trendmaß ' + num(x.score, 2) + (x.wouldGetSlot ? '' : ' · ' + (pr.green === false ? 'Marktampel rot' : 'alle freien Plätze an höhere Ränge')) }),
        ])]);
      })) : emptyBox('Heute kein Kandidat', 'Keine Aktie erfüllt alle Kaufregeln.'),
      (pr.sellsIfToday || []).length ? h('p', { class: 'st-hint', text: 'Wäre heute Monatsende: ' + pr.sellsIfToday.map(function (x) { return x.symbol + ' (' + t52Rule(x.ruleId, x) + ')'; }).join(' · ') }) : null,
      h('p', { class: 'st-hint', text: pr.note }),
    ], { kicker: 'Rangliste mit dem Schlusskurs vom ' + dateDe(pr.asOf) }));
    if (t.nearMisses && t.nearMisses.length) main.appendChild(sec('Knapp nicht aufgenommen', [
      h('p', { class: 'st-p', text: 'Starke Aktien, denen genau eine Kaufregel fehlt — deshalb nicht in der Rangliste.' }),
      h('ul', { class: 'st-ul' }, t.nearMisses.map(function (x) { return h('li', null, [h('a', { href: stockUrl(x.symbol), text: x.symbol }), ' · ' + pct(x.perfSinceLow, 0) + ' über Tief · fehlt: ' + x.text]); })),
    ], { kicker: 'Interessant, aber regelwidrig' }));
    var hist = [];
    if (t.closed && t.closed.length) hist.push(details('Geschlossene Trades (' + t.closed.length + ')', [h('ul', { class: 'st-ul' }, t.closed.map(function (x) { return h('li', { text: x.symbol + ' · ' + dateShort(x.entryDate) + ' → ' + dateShort(x.exitDate) + ' · ' + t52Rule(x.exitRuleId, { text: x.exitText }) + ' · ' + pct(x.returnPct, 1, true) }); }))]));
    if (t.notTaken && t.notTaken.length) hist.push(details('Nicht übernommen (' + t.notTaken.length + ')', [h('ul', { class: 'st-ul' }, t.notTaken.map(function (x) { return h('li', { text: dateShort(x.date) + ' · ' + x.symbol + ' · ' + t52Rule(x.reason, x) }); }))]));
    if (t.executions && t.executions.length) hist.push(details('Ausführungen (' + t.executions.length + ')', [h('ul', { class: 'st-ul' }, t.executions.map(function (x) { return h('li', { text: dateShort(x.date) + ' · ' + (x.side === 'BUY' ? 'Aufnahme (Musterdepot) ' : 'Abgabe (Musterdepot) ') + x.symbol + ' zu ' + num(x.price) + (x.text ? ' · ' + x.text : '') }); }))]));
    if (t.decisions && t.decisions.length) hist.push(details('Monatsentscheidungen (' + t.decisions.length + ')', [h('ul', { class: 'st-ul' }, t.decisions.map(function (d) { return h('li', { text: dateShort(d.date) + ' · Ampel ' + (d.green ? 'grün' : 'rot') + ' · ' + d.candidates + ' Kandidaten · Aufnahme: ' + (d.buys.join(', ') || '–') + ' · Abgabe: ' + (d.sells.map(function (x) { return x.symbol; }).join(', ') || '–') }); }))]));
    if (!hist.length) hist.push(h('p', { class: 'st-hint', text: 'Noch keine Monatsentscheidung im Protokoll — das Ledger beginnt am ' + dateDe(t.liveSince) + ' und rechnet nicht zurück.' }));
    main.appendChild(sec('Protokoll', hist, { kicker: 'Jede Entscheidung mit Regel' }));
  }
  function trend52For(D, sym) {
    var t = D.trend52; if (!t) return null;
    var p = t.portfolio.positions.filter(function (x) { return x.symbol === sym; })[0];
    if (p) return ['Im Modelldepot', 'good', 'Gewicht ' + pct(p.weight, 1) + ' · Aufnahme (Musterdepot) ' + dateShort(p.entryDate) + ' zu ' + num(p.entryPrice) + ' · ' + pct(p.perfSinceLow, 0) + ' über 52-Wochen-Tief'];
    var c = (t.prepared.candidates || []).filter(function (x) { return x.symbol === sym; })[0];
    if (c) return ['Kandidat · Rang ' + c.rank, 'warn', c.wouldGetSlot ? 'Würde am Monatsende einen Platz bekommen (Entscheidung ' + dateDe(t.schedule.nextDecision) + ').' : 'Erfüllt alle Kaufregeln, aber kein freier Platz.'];
    var n = (t.nearMisses || []).filter(function (x) { return x.symbol === sym; })[0];
    if (n) return ['Knapp nicht aufgenommen', 'mute', 'Fehlt: ' + n.text + '.'];
    var x = (t.closed || []).filter(function (q) { return q.symbol === sym; })[0];
    if (x) return ['Abgegeben (Musterdepot)', 'mute', dateShort(x.exitDate) + ' · ' + t52Rule(x.exitRuleId, { text: x.exitText })];
    return null;
  }
  function portfolioCell(D, s) {
    var mp = D.portfolio && D.portfolio.strategies[s.strategyId];
    if (!mp || !s.entry) return null;
    var p = (mp.positions || []).filter(function (x) { return x.signalId === s.id; })[0];
    if (p) return ['Positionsgröße', pct(p.weightPct, 1), 'Modellportfolio · Risiko ' + pct(p.initialRiskPct || 0, 2)];
    var n = (mp.notTaken || []).filter(function (x) { return x.signalId === s.id; })[0];
    if (n) return n.reason === 'MARKET_FILTER' ? ['Positionsgröße', 'nicht übernommen', 'Marktampel rot (SPY unter dem 200-Tage-Durchschnitt)'] : ['Positionsgröße', 'kein Platz', 'Modellportfolio voll (' + (mp.config.maxPositions || 10) + ' Positionen)'];
    return null;
  }
  function evidenceBanner(s, D) {
    var e = ev(s);
    var kids = [h('div', { class: 'h' }, [h('span', { class: 'k', text: 'Evidenz · Version ' + (e.version || s.strategy_version) }), evidenceTag(s)])];
    if (e.presentation === 'RESEARCH') kids.push(h('p', { class: 'res', text: 'Modellbeobachtung: Neue Setups sind Beobachtungen.' }));
    kids.push(moreBox('Was bedeutet die Einstufung?', [
      e.levelPlain ? h('p', { text: e.levelPlain }) : null,
      e.presentation === 'RESEARCH' ? h('p', { text: 'Diese Methode läuft als Forschung und Modellbeobachtung weiter. Laufende Modellpositionen werden nach der Regelversion geführt, unter der sie eröffnet wurden, und bis zur Abgabe protokolliert. Die Einstufung ist eine Produktentscheidung, keine Aussage über den Markt.' }) : null,
      e.note ? h('p', { class: 'note', text: noRun(e.note) }) : null,
      e.noPromise ? h('p', { class: 'np', text: e.noPromise }) : null]));
    return h('div', { class: 'st-evbanner', 'data-t': e.levelTone }, kids);
  }
  function steps(s, c) {
    if (!c) return null;
    var ids = s.mode === 'LIVE' ? [['candidate', 'Kandidat'], ['prepared', 'Vorbereitet'], ['confirmation', 'Bestätigt'], ['exit', 'Abgabe']] : (c.sections || []).slice(0, 4).map(function (x) { return [x.id, x.title]; });
    return h('ol', { class: 'st-steps' }, ids.map(function (p, i) { var t = sectionText(c, p[0]); return t ? h('li', null, [h('span', { class: 'n', text: String(i + 1) }), h('div', null, [h('strong', { text: p[1] }), h('p', { text: t })])]) : null; }));
  }
  function gapList(c) {
    return h('ul', { class: 'st-gaps' }, (c.executable && c.executable.gaps || []).map(function (g) { return h('li', null, [icon(IC.x, 'bad'), g]); }));
  }
  function assessments(s, c, D) {
    var hv = c.historical_validation || {}, sb = c.source_basis || {}, ex = c.executable || {};
    var hist = historyOf(s);
    var row = function (title, val, text) { return h('div', { class: 'st-assess', 'data-t': val[1] }, [h('div', { class: 'h' }, [h('span', { class: 'k', text: title }), h('strong', { text: val[0] })]), h('p', { text: text })]); };
    return h('div', { class: 'st-assessments' }, [
      row('Regel', modeOf(s), (ex.note || '') + (ex.gaps && ex.gaps.length ? ' Offen: ' + ex.gaps.join('; ') + '.' : '')),
      row('Quellen', sourceOf(s), (sb.note || '') + (sb.ruleCounts ? ' ' + ruleCountText(sb.ruleCounts, s) : '') + (s.fidelity && s.fidelity.statusLabel ? ' Methodentreue: ' + s.fidelity.statusLabel + '.' : '')),
      row('Daten', dataOf(s), ev(s).data.plain || ''),
      row('Evidenz', hist, (ev(s).levelPlain || '') + (ev(s).note ? ' ' + ev(s).note : '')),
    ]);
  }
  // Herkunft eines Abschnitts: strengste Klasse der aktiven Regeln (registry.provenanceClasses); ältere Werte bleiben lesbar.
  var PROV_OLD = { ORIGINAL: ['Original', 'good'], VU: ['VU', 'info'], MIXED: ['Original + VU', 'warn'], NONE: ['—', 'mute'] };
  function provTag(key, from) {
    var pl = PROVLAB[key], p = pl ? [pl.label + (key === 'FOREIGN_RULE' && from && from.length ? ': ' + from.join(', ') : ''), pl.tone] : (PROV_OLD[key] || PROV_OLD.NONE);
    return h('span', { class: 'st-tag', 'data-t': p[1], title: pl ? pl.plain : '', text: p[0] });
  }
  function mixText(mix) { var o = []; Object.keys(mix || {}).forEach(function (k) { var pl = PROVLAB[k]; o.push(mix[k] + ' ' + (pl ? pl.label : k)); }); return o.length > 1 ? 'Enthält: ' + o.join(' · ') : ''; }
  function ruleCardList(c) {
    return h('div', { class: 'st-rcl' }, c.sections.map(function (x) { return h('div', { class: 'row' }, [h('div', { class: 'h' }, [h('strong', { text: x.title }), provTag(x.provenance, x.foreign_from)]), h('p', { text: x.text }), x.provenance_mix && mixText(x.provenance_mix) ? h('p', { class: 'st-hint', text: mixText(x.provenance_mix) }) : null, x.rules && x.rules.length ? h('code', { text: x.rules.join(' · ') }) : null]); }));
  }
  function ruleCountText(n, s) {
    if (n.original_interpretation === undefined) return 'Regeln: ' + n.original + ' Original, ' + n.vu + ' VU.';
    var o = [n.original + ' Original', n.original_interpretation + ' Original mit VU-Lesart', n.vu_formalization + ' VU-Formalisierung', n.vu_own + ' VU-eigen'];
    if (n.foreign) o.push(n.foreign + ' Fremdregel' + (n.foreign === 1 ? '' : 'n'));
    if (n.unresolved) o.push(n.unresolved + ' mit ungeklärter Herkunft');
    return 'Aktive Regeln der Version ' + s.strategy_version + ' (' + n.active + '): ' + o.join(', ') + '.' + (n.retired ? ' ' + n.retired + ' Regeln früherer Versionen sind ausgenommen.' : '');
  }
  var EV = { PRIMARY_EXPLICIT: ['Original', 'good'], PRIMARY_INFERRED: ['Original, abgeleitet', 'good'], MULTI_SOURCE_CONFIRMED: ['Mehrfach belegt', 'good'], SECONDARY_ONLY: ['Sekundärquelle', 'warn'], DISPUTED: ['Umstritten', 'bad'], VU_FORMALIZATION: ['VU-Formalisierung', 'info'], VU_EXTENSION: ['VU-Erweiterung', 'info'], NOT_VERIFIABLE: ['Nicht belegbar', 'mute'] };
  var CONF = { HIGH: 'Belegstärke hoch', MEDIUM: 'Belegstärke mittel', LOW: 'nur Sekundärquelle' };
  function ruleRow(r, D) {
    var e = EV[r.evidence_status] || [r.evidence_status, 'mute'];
    var tags = r.provenance_class ? [provTag(r.provenance_class, r.foreign_from ? [r.foreign_from] : null), r.source_confidence && r.source_confidence !== 'NONE' && r.provenance_class !== 'VU_OWN' ? h('span', { class: 'st-tag', 'data-t': 'mute', text: CONF[r.source_confidence] }) : null] : [h('span', { class: 'st-tag', 'data-t': e[1], text: e[0] })];
    return h('div', { class: 'row' }, [h('div', { class: 'h' }, [h('code', { text: r.rule_id }), h('span', { class: 'tags' }, tags)]), h('p', { text: r.plain_language_explanation }), r.provenance_note ? h('p', { class: 'st-hint', text: r.provenance_note }) : null, h('code', { class: 'm', text: r.machine_readable_definition })]);
  }
  // Version-zu-Regel-Zuordnung: nur Regeln der laufenden Version erscheinen als aktiv.
  function rulesBlock(s, D) {
    var rules = s.rules || [], st = function (r) { return r.status || 'ACTIVE'; };
    var act = rules.filter(function (r) { return st(r) === 'ACTIVE'; }), ref = rules.filter(function (r) { return st(r) === 'NOT_IMPLEMENTED'; }), old = rules.filter(function (r) { return st(r) === 'LEGACY'; });
    var kids = [];
    if (s.rule_versioning) kids.push(h('p', { class: 'st-hint', text: s.rule_versioning.note }));
    kids.push(details('Aktive Regeln der Version ' + s.strategy_version + ' (' + act.length + ')', [h('div', { class: 'st-rules' }, act.map(function (r) { return ruleRow(r, D); }))]));
    if (ref.length) kids.push(details('Regeln des Traders, die diese Version nicht umsetzt (' + ref.length + ')', [h('div', { class: 'st-rules' }, ref.map(function (r) { return ruleRow(r, D); }))]));
    if (old.length) kids.push(details('Nicht mehr aktiv – Regeln früherer Versionen (' + old.length + ')', [h('p', { class: 'st-hint', text: 'Diese Regeln gelten nicht für Version ' + s.strategy_version + '. Sie bleiben lesbar, weil offene Positionen und Protokolleinträge älterer Versionen darauf verweisen.' }), h('div', { class: 'st-rules' }, old.map(function (r) { return h('div', { class: 'row legacy' }, [h('div', { class: 'h' }, [h('code', { text: r.rule_id }), h('span', { class: 'st-tag', 'data-t': 'mute', text: 'zuletzt gültig in v' + (r.last_active_version || r.legacy_only || '?') })]), h('p', { text: r.plain_language_explanation }), r.status_reason ? h('p', { class: 'st-hint', text: r.status_reason }) : null]); }))]));
    return h('div', null, kids);
  }
  // Produktklasse und Methodentreue je Bereich (intern; Datenbasis: registry.product).
  var FID_LABEL = { HIGH: 'hoch', MEDIUM: 'mittel', LOW: 'niedrig', UNKNOWN: 'unbekannt' };
  function productBlock(s, D) {
    var p = prod(s), pc = ((D.registry && D.registry.productClasses) || {})[p.product_class] || {};
    var required = (p.hard_gate && p.hard_gate.required) || [];
    var AREAS = [['Aufnahme', 'entry_fidelity', 'entry'], ['Abgabe', 'exit_fidelity', 'exit'], ['Positionsgröße', 'position_sizing_fidelity', 'sizing'], ['Portfolio', 'portfolio_fidelity', 'portfolio'], ['Fundamentalauswahl', 'fundamental_fidelity', 'fundamental'], ['Marktumfeld', 'market_fidelity', null]];
    return h('div', { class: 'st-fidban', 'data-s': p.product_class }, [
      h('div', { class: 'h' }, [h('span', { class: 'k', text: 'Produktklasse' }), h('strong', { text: p.product_class_label })]),
      moreBox('Was heißt das?', [h('p', { text: pc.plain || '' }),
      h('p', { class: 'mech', text: p.replication_claim_allowed ? 'Die Bezeichnung „Replication“ ist für diese Version zulässig.' : 'Keine Replikation: Die Bezeichnung „Replication“ ist für diese Version nicht zulässig, weil mindestens ein Kernbereich (Aufnahme, Abgabe, Positionsgröße, Portfolio, Risiko) nicht der Originalmethode entspricht.' }),
      h('p', { class: 'k', text: 'Methodentreue je Bereich' }), h('div', null, [h('ul', { class: 'st-ul' }, AREAS.map(function (a) { var v = p[a[1]], na = a[2] === 'fundamental' && required.indexOf('fundamental') < 0; return h('li', { text: a[0] + ': ' + (na ? 'nicht Teil der Methode' : (FID_LABEL[v] || v)) }); }).concat([h('li', { text: 'Replikationsanspruch zulässig: ' + (p.replication_claim_allowed ? 'ja' : 'nein') })]))])]),
    ]);
  }

  function renderLiveMethod(D, s, c) {
    var sig = D.signals, st = sig.strategies[s.strategy_id];
    if (!st) return;
    var open = st.open.slice().sort(sortSignals);
    var hasQ = !!s.quality_tiers;
    var main1 = hasQ ? open.filter(function (x) { return !isB(x); }) : isResearchS(s) ? open.filter(function (x) { return !x.entry; }) : open;
    var bList = hasQ ? open.filter(isB) : [];
    var kids = [];
    if (hasQ && st.quality) kids.push(h('div', { class: 'st-qsplit' }, [
      qTile(st.quality.byLabel ? st.quality.byLabel.A_ENTRY : 0, 'A-Aufnahmen'), qTile(st.quality.byLabel ? st.quality.byLabel.A_CANDIDATE : 0, 'A-Kandidaten'),
      qTile(st.quality.B, 'B-Setups', (st.quality.bBreakdown ? st.quality.bBreakdown.blockedOnlyByRegime + ' nur wegen Regime-Sperre (VU)' : '')),
    ]));
    kids.push(main1.length ? h('div', { class: 'st-list' }, main1.slice(0, 12).map(function (x) { return stockCard(x, s); })) : emptyBox(hasQ ? 'Heute kein A-Setup' : 'Heute kein Setup', hasQ ? 'Alle ' + bList.length + ' gültigen Boxen verfehlen mindestens ein Qualitätskriterium.' : 'Die Regeln sind heute für keinen Titel erfüllt. Supertrader erfindet keinen Treffer.'));
    if (main1.length > 12 || bList.length) kids.push(more(BASE + 'treffer/?method=' + s.strategy_id, 'Alle ' + open.length + ' Setups' + (bList.length ? ' (inkl. ' + bList.length + ' B)' : '')));
    if (WATCH[s.strategy_id] && !isResearchS(s)) kids.push(moreBox('Warum eine Beobachtungsliste?', [h('p', { text: 'Die Turtle-Regeln handeln jeden Ausbruch über das 20-Tage-Hoch. Das Modell nimmt Aktien erst auf, wenn sie höchstens 6 % darunter stehen (ab 3 % „vorbereitet“) – diese Abstände sind VU-Regeln, keine Turtle-Regeln, und Ausbrüche aus größerer Entfernung können dadurch verloren gehen. Die Liste ist eine Beobachtungsliste, keine vorbereitete Aufnahme. Steigt der Kurs im Tagesverlauf über den Ausbruchspunkt, nimmt das Musterdepot die Aktie auf; nach einem Gewinner-Ausbruch gilt das 55-Tage-Hoch.' })]));
    if (isResearchS(s)) {
      kids.push(moreBox('Warum Modellbeobachtung?', [h('p', { text: 'Die Regeln laufen unverändert weiter, damit die Beobachtung nicht rückwirkend geschönt wird. Die Liste ist keine Auswahl für ein echtes Depot.' })]));
      var pos = open.filter(function (x) { return x.entry; });
      if (pos.length) main.appendChild(sec('Laufende Modellpositionen (' + pos.length + ')', [h('p', { class: 'st-hint', text: 'Abgabe und Ungültig-Marke gelten nach der Regelversion, unter der die Position eröffnet wurde.' }), h('div', { class: 'st-list' }, pos.slice(0, 12).map(function (x) { return stockCard(x, s); })), pos.length > 12 ? more(BASE + 'treffer/?method=' + s.strategy_id + '&phase=pos', 'Alle ' + pos.length) : null], { kicker: 'Forschung · weiter geführt' }));
    }
    main.appendChild(sec(isResearchS(s) ? 'Modellbeobachtung: aktuelle Setups' : WATCH[s.strategy_id] ? 'Beobachtungsliste: nahe dem 20-Tage-Hoch' : 'Aktien, die die Regeln heute erfüllen', kids, { kicker: 'Live seit ' + dateDe(st.liveSince) }));
    // Chart des besten Setups
    var pickS = main1[0] || open[0];
    if (pickS) { var host = h('div'); main.appendChild(sec(pickS.symbol + ' im Chart', [host], { kicker: isResearchS(s) ? 'Beispiel aus der Beobachtung' : 'Bestes Setup', more: more(stockUrl(pickS.symbol), 'Zur Aktie') })); mountSignalChart(host, pickS, s); }
    // Protokoll
    main.appendChild(sec('Protokoll', [h('div', { class: 'st-kpis small' }, [
      h('div', { class: 'st-kpi' }, [h('strong', { text: String(closedCount(st)) }), h('span', { text: 'geschlossen' })]),
      h('div', { class: 'st-kpi' }, [h('strong', { text: String(st.invalidatedTotal) }), h('span', { text: 'ungültig geworden' })]),
      h('div', { class: 'st-kpi' }, [h('strong', { text: String(st.retiredTotal || 0) }), h('span', { text: 'Regelwechsel' })]),
    ])], { kicker: 'Seit ' + dateDe(st.liveSince) }));
    dmAdd('Protokoll', h('span', null, ['Jeder Zustandswechsel wird mit Regel, Datum und Kurs protokolliert; nichts wird gelöscht. ', h('a', { href: st.ledgerPath, text: 'Protokoll als Datei (JSON)' })]));
  }
  function qTile(n, label, sub) { return h('div', { class: 'st-kpi' }, [h('strong', { text: String(n || 0) }), h('span', { text: label }), sub ? h('em', { text: sub }) : null]); }

  function renderPartialMethod(D, s, c) {
    var pc = D.signals.partialChecks && D.signals.partialChecks[s.strategy_id];
    if (!pc) return;
    var isCS = s.strategy_id === 'CANSLIM';
    var defs = isCS ? pc.criteria : pc.signals;
    var counts = isCS ? pc.counts.byCriterion : pc.counts.bySignal;
    // Kriterienübersicht: was ist prüfbar, wie viele erfüllen es
    var grid = h('div', { class: 'st-crit' }, defs.map(function (d) {
      var k = d.id, ct = counts[k] || {}, tot = (ct.PASS || 0) + (ct.FAIL || 0);
      var na = (isCS && (k === 'I')) || (!isCS && k === 'DLIQUID'), info = isCS && k === 'S', mkt = isCS && k === 'M';
      var stt = na ? 'na' : info ? 'info' : 'ok';
      if (mkt) return h('div', { class: 'c', 'data-s': 'ok' }, [h('div', { class: 'h' }, [h('b', { text: k }), h('strong', { text: d.label })]), h('p', { text: d.short }), h('span', { class: 'v mkt ' + (pc.market.status === 'PASS' ? 'ok' : 'no'), text: 'Gesamtmarkt heute: ' + (pc.market.status === 'PASS' ? 'erfüllt' : 'nicht erfüllt') + ' (SPY ' + pct(pc.market.value, 1, true) + ' zur 200-Tage-Linie)' })]);
      return h('div', { class: 'c', 'data-s': stt }, [
        h('div', { class: 'h' }, [h('b', { text: isCS ? k : '' }), h('strong', { text: d.label })]),
        h('p', { text: d.short }),
        na ? h('span', { class: 'v', text: 'nicht prüfbar' }) : info ? h('span', { class: 'v', text: 'nur angezeigt' }) : h('div', { class: 'meter' }, [h('i', { style: { width: (tot ? (ct.PASS / tot * 100) : 0) + '%' } }), h('span', { text: (ct.PASS || 0) + ' von ' + tot + ' erfüllt' + (ct.NO_DATA ? ' · ' + ct.NO_DATA + ' ohne Daten' : '') })]),
      ]);
    }));
    var head = isCS
      ? 'Geprüft wurden ' + pc.counts.evaluated + ' handelbare US-Aktien. ' + pc.counts.partialMatch + ' erfüllen alle fünf prüfbaren Kriterien. Marktrichtung (M) heute: ' + (pc.market.status === 'PASS' ? 'steigend' : 'nicht bestätigt') + '.'
      : 'Geprüft wurden ' + pc.counts.evaluated + ' Aktien mit Jahresabschlüssen; ' + pc.counts.valueUniverse + ' gehören zum günstigsten Fünftel, ' + pc.counts.candidates + ' davon erreichen mindestens 7 von 8 prüfbaren Kriterien.';
    dmAdd('Fundamentaldaten', pc.fundamentalsBasis + '. Kurse vom ' + dateDe(pc.asOf) + '.');
    main.appendChild(sec(isCS ? 'Die sieben Kriterien' : 'Die neun Kriterien', [h('p', { class: 'st-hint', text: head }), moreBox(isCS ? 'Kriterien und Trefferquote' : 'Kriterien und Trefferquote', [grid])], { kicker: 'Was prüfbar ist' }));
    var list = pc.candidates;
    main.appendChild(sec(isCS ? 'Teiltreffer' : 'Kandidaten der Teilprüfung', [
      h('div', { class: 'st-warnbox' }, [icon(IC.info), h('span', { text: isCS ? 'Teiltreffer erfüllen alle prüfbaren Kriterien. Weil „I“ fehlt und kein Basisausbruch gerechnet wird, gibt es kein Musterdepot — und keinen CAN-SLIM-Treffer.' : 'Ein Teil-Score ist kein F-Score: das Liquiditätskriterium fehlt. Piotroski bildete einmal jährlich ein Portfolio; daraus entsteht hier kein Musterdepot.' })]),
      list.length ? h('div', { class: 'st-list' }, list.slice(0, 30).map(function (r) { return partialCard(r, s, s.strategy_id); })) : emptyBox('Heute kein Teiltreffer', 'Keine Aktie erfüllt alle prüfbaren Kriterien.'),
    ], { kicker: list.length + ' Aktien' }));
    if (isCS && pc.near && pc.near.length) main.appendChild(sec('Fast-Treffer: ein Kriterium verfehlt', [details(pc.counts.near + ' Aktien anzeigen', [h('div', { class: 'st-list' }, pc.near.slice(0, 20).map(function (r) { return partialCard(r, s, 'CANSLIM'); }))])]));
    if (c) main.appendChild(sec('Was fehlt für die vollständige Methode?', [gapList(c)]));
  }

  /* ========================================================= SIGNALE */
  function renderSignals(D) {
    var reg = D.registry, sig = D.signals, S = stratMap(reg);
    var params = new URLSearchParams(location.search);
    var f = { method: params.get('method') || '', phase: params.get('phase') || '', quality: params.get('quality') || '', division: params.get('division') || '', q: params.get('q') || '' };
    var rows = [];
    Object.keys(sig.strategies).forEach(function (id) {
      var st = sig.strategies[id];
      st.open.forEach(function (x) { rows.push({ kind: 'sig', s: x, id: id, phase: phaseKey(x) }); });
      (st.closed || []).forEach(function (x) { rows.push({ kind: 'sig', s: x, id: id, phase: 'closed' }); });
      (st.invalidated || []).forEach(function (x) { rows.push({ kind: 'sig', s: x, id: id, phase: 'inv' }); });
      ((st.scanner && st.scanner.top) || []).forEach(function (x) { rows.push({ kind: 'sig', s: Object.assign({ strategyId: id, state: x.stage }, x), id: id, phase: 'cand' }); });
    });
    ['CANSLIM', 'PIOTROSKI_F'].forEach(function (id) { var pc = sig.partialChecks && sig.partialChecks[id]; if (pc) pc.candidates.forEach(function (r) { rows.push({ kind: 'partial', s: r, id: id, phase: 'partial' }); }); });

    main.appendChild(h('header', { class: 'st-hero sm' }, [h('div', { class: 'st-kick', text: 'Treffer' }), h('h1', { text: 'Setups finden' })]));
    main.appendChild(freshness(D));

    var methods = reg.strategies.filter(function (s) { return s.mode === 'LIVE' || s.mode === 'PARTIAL_CHECK'; });
    var search = h('input', { type: 'search', class: 'st-search', placeholder: 'Aktie suchen (z. B. NVDA)', value: f.q, 'aria-label': 'Aktie suchen', oninput: function () { f.q = search.value.trim().toUpperCase(); update(); } });
    var methodRow = h('div', { class: 'st-chips', role: 'group', 'aria-label': 'Methode' });
    var phaseRow = h('div', { class: 'st-chips', role: 'group', 'aria-label': 'Phase' });
    var moreBtn = h('button', { type: 'button', class: 'st-morebtn', 'aria-expanded': 'false' }, [icon(IC.filter), 'Mehr Filter']);
    var divisions = {}; rows.forEach(function (r) { if (r.s.sicDivision) divisions[r.s.sicDivision] = r.s.sicDivisionName || r.s.sicDivision; });
    var qSel = h('select', { 'aria-label': 'Qualität', onchange: function () { f.quality = qSel.value; update(); } }, [h('option', { value: '', text: 'Qualität: Standard (Darvas nur A)' }), h('option', { value: 'A', text: 'Nur A (Darvas)' }), h('option', { value: 'B', text: 'Inklusive B-Setups' })]);
    qSel.value = f.quality;
    var dSel = h('select', { 'aria-label': 'Branche', onchange: function () { f.division = dSel.value; update(); } }, [h('option', { value: '', text: 'Branche: alle' })].concat(Object.keys(divisions).sort().map(function (k) { return h('option', { value: k, text: divisions[k] }); })));
    dSel.value = f.division;
    var extra = h('div', { class: 'st-extra', hidden: true }, [qSel, dSel, h('p', { class: 'st-hint', text: 'Markt: USA.' })]);
    moreBtn.addEventListener('click', function () { extra.hidden = !extra.hidden; moreBtn.setAttribute('aria-expanded', String(!extra.hidden)); });
    var countLine = h('p', { class: 'st-count' });
    var list = h('div', { class: 'st-list' });
    var limit = 30;
    var showMore = h('button', { type: 'button', class: 'st-loadmore', onclick: function () { limit += 30; render(); } }, ['Mehr anzeigen']);

    main.appendChild(h('div', { class: 'st-filters2' }, [search, methodRow, phaseRow, h('div', { class: 'st-frow' }, [moreBtn]), extra]));
    main.appendChild(moreBox('Was bedeuten die Phasen?', [h('p', { text: 'Wartet heißt: noch keine Aufnahme. Aufgenommen heißt: die Zone laut Methode wurde erreicht, das Musterdepot nimmt die Aktie nach seiner Regel auf. Im Musterdepot heißt: simulierte Modellposition, keine reale Order. Forschung heißt: Modellbeobachtung einer Methode in Prüfung.' })]));
    main.appendChild(countLine); main.appendChild(list); main.appendChild(showMore);

    function filtered(ignore) {
      return rows.filter(function (r) {
        if (ignore !== 'method' && f.method && r.id !== f.method) return false;
        // Forschung: nur bei gewaehlter Methode oder im Filter „Forschung“ sichtbar.
        if (HAS_CURRENT && isResearchId(r.id) && f.method !== r.id && f.phase !== 'obs') return false;
        if (f.q && r.s.symbol.indexOf(f.q) !== 0) return false;
        if (f.division && r.s.sicDivision !== f.division) return false;
        if (ignore !== 'phase') {
          if (f.phase) { if (r.phase !== f.phase && !(f.phase === 'pos' && r.phase === 'warn')) return false; }
          else if (['closed', 'inv', 'cand'].indexOf(r.phase) >= 0) return false;
        }
        if (r.kind === 'sig' && isB(r.s) && f.quality !== 'B' && f.method !== 'DARVAS_BOX') return false;
        if (f.quality === 'A' && r.id === 'DARVAS_BOX' && !(r.s.quality && r.s.quality.tier === 'A')) return false;
        return true;
      });
    }
    var shown = [];
    function update() {
      methodRow.innerHTML = '';
      var base = filtered('method');
      [{ strategy_id: '', world_name: 'Alle Methoden' }].concat(methods).forEach(function (m) {
        var n = m.strategy_id ? (isResearchId(m.strategy_id) ? rows.filter(function (r) { return r.id === m.strategy_id && ['closed', 'inv', 'cand'].indexOf(r.phase) < 0; }).length : base.filter(function (r) { return r.id === m.strategy_id; }).length) : base.length;
        methodRow.appendChild(h('button', { type: 'button', 'data-research': isResearchId(m.strategy_id) ? 'true' : null, 'aria-pressed': String(f.method === m.strategy_id), onclick: function () { f.method = m.strategy_id; update(); } }, [stName(m) + (isResearchId(m.strategy_id) ? ' · Forschung' : ''), h('span', { class: 'n', text: String(n) })]));
      });
      phaseRow.innerHTML = '';
      var pbase = filtered('phase');
      PHASE_FILTERS.forEach(function (p) {
        var n = p[0] === 'obs' && HAS_CURRENT ? rows.filter(function (r) { return r.phase === 'obs' && (!f.method || r.id === f.method); }).length : p[0] ? pbase.filter(function (r) { return r.phase === p[0] || (p[0] === 'pos' && r.phase === 'warn'); }).length : pbase.filter(function (r) { return ['closed', 'inv', 'cand'].indexOf(r.phase) < 0; }).length;
        if (!n && p[0] && f.phase !== p[0] && ['closed', 'inv', 'cand'].indexOf(p[0]) < 0) return; // leere Phasen nicht anbieten
        phaseRow.appendChild(h('button', { type: 'button', 'data-p': p[0] || 'all', 'aria-pressed': String(f.phase === p[0]), onclick: function () { f.phase = p[0]; update(); } }, [p[1], h('span', { class: 'n', text: String(n) })]));
      });
      shown = filtered().sort(function (a, b) { return sortSignals(a.s, b.s); });
      limit = 30;
      var hiddenB = rows.filter(function (r) { return r.kind === 'sig' && isB(r.s); }).length;
      countLine.textContent = shown.length + ' Einträge' + (f.quality !== 'B' && f.method !== 'DARVAS_BOX' && hiddenB ? ' · ' + hiddenB + ' Darvas-B-Setups ausgeblendet' : '');
      var resIds = HAS_CURRENT ? Object.keys(RESEARCH).filter(function (id) { return f.method !== id && f.phase !== 'obs'; }) : [];
      if (resIds.length) countLine.appendChild(h('span', null, [' · Forschung ausgeblendet (' + resIds.map(function (id) { return stNameId(S, id); }).join(', ') + ') ', h('button', { type: 'button', class: 'st-linkbtn', onclick: function () { f.method = resIds[0]; f.phase = ''; update(); }, text: 'anzeigen' })]));
      render();
      var q = new URLSearchParams(); Object.keys(f).forEach(function (k) { if (f[k]) q.set(k, f[k]); });
      history.replaceState(null, '', location.pathname + (q.toString() ? '?' + q : ''));
    }
    function render() {
      list.innerHTML = '';
      if (!shown.length) list.appendChild(f.phase === 'closed' || f.phase === 'pos' || f.phase === 'conf' ? emptyBox('Noch keine Einträge', 'Seit Beginn des Live-Protokolls (' + dateDe(firstLive(sig)) + ') wurde keine Aufnahme per Schlusskurs bestätigt. Ergebnisse werden nicht rückwirkend erzeugt.') : emptyBox('Keine Treffer', 'Für diese Filter gibt es heute keinen Eintrag.'));
      shown.slice(0, limit).forEach(function (r) { list.appendChild(r.kind === 'partial' ? partialCard(r.s, S[r.id], r.id) : stockCard(r.s, S[r.id])); });
      showMore.hidden = shown.length <= limit;
    }
    update();
    main.appendChild(disclaimer(sig));
  }

  /* ====================================================== STRATEGY LENS */
  /* VU3: einheitlicher Aktienkopf (assets/stock-navigator.js) und Kurschart (assets/vu-chart.js).
     Die Aktienseiten sind generiert (scripts/supertrader/build.mjs#writeStockPages); Kopf, Navigator
     und Chart werden deshalb hier zur Laufzeit nachgeladen statt in jede Seite geschrieben. */
  /* Eine Kennung für die eigenen Module und Stylesheets (supertrader/assets/*): loadScript und loadCss hängen sie als ?v= an.
     So gehören Skript und Stylesheet, die diese Datei nachlädt, immer zum selben Stand – nach einer Veröffentlichung trifft
     kein neues Modul auf ein altes Stylesheet aus dem Zwischenspeicher (bis zu zehn Minuten). Bei jeder Änderung an
     st-redesign.*, sf-research.*, st-names.js, st-flow.js oder st-follow.js erhöhen (Test asset-marker.test.mjs prüft die Form).
     Seiten, die st-redesign.js im <head> ohne Kennung ankündigen (Start und Aktienseiten, erzeugt von
     scripts/supertrader/build.mjs), laden das Paar st-redesign.js/.css weiter ohne Kennung: der Preload bleibt genutzt,
     beide Dateien stammen aus derselben Anfrage, und keine erzeugte Seite ändert sich. */
  var ASSET_V = 'st-2026.12.06-1';
  var PAIR_BARE = !!document.querySelector('link[rel="preload"][as="script"][href="' + BASE + 'assets/st-redesign.js"]');
  function stamped(src) {
    if (src.indexOf(BASE + 'assets/') !== 0 || src.indexOf('?') >= 0) return src;
    if (PAIR_BARE && /\/st-redesign\.(?:js|css)$/.test(src)) return src;
    return src + '?v=' + ASSET_V;
  }
  var SCRIPT_P = {};
  function loadScript(src) {
    if (!SCRIPT_P[src]) SCRIPT_P[src] = new Promise(function (ok, no) { var s = document.createElement('script'), pre = document.querySelector('link[rel="preload"][as="script"][href="' + src + '"]') || document.querySelector('link[rel="preload"][as="script"][href^="' + src.split('?')[0] + '?"]'); s.src = pre ? pre.href : stamped(src); s.onload = ok; s.onerror = function () { no(new Error(src)); }; document.head.appendChild(s); });
    return SCRIPT_P[src];
  }
  var CSS_P = {};
  function loadCss(href) {
    return CSS_P[href] || (CSS_P[href] = new Promise(function (ok, no) {
      var link = document.querySelector('link[href="' + href + '"]') || document.querySelector('link[rel="stylesheet"][href^="' + href.split('?')[0] + '?"]');
      if (link && link.sheet) { ok(); return; }
      var fresh = !link; if (fresh) link = h('link', { rel: 'stylesheet', href: stamped(href) });
      link.addEventListener('load', ok, { once: true });
      link.addEventListener('error', function () { delete CSS_P[href]; no(new Error(href)); }, { once: true });
      if (fresh) document.head.appendChild(link);
    }));
  }
  function stockKit() {
    var style = loadCss('/assets/stock-navigator.css');
    var core = window.VUStockNavigator ? Promise.resolve() : loadScript('/core/identity.js').then(function () { return loadScript('/core/stock-context.js'); }).then(function () { return loadScript('/assets/stock-navigator.js'); });
    /* Lesezeichen der persoenlichen Watchlist (docs/accounts/WATCHLIST.md): haengt sich selbst an den Aktienkopf; ohne
       freigeschaltete Konten zeigt es nichts und fragt die Konto-API nicht an. Blockiert den Kopf nicht. */
    core.then(function () { if (!window.VUWatchButton) loadScript('/assets/watchlist-button.js').catch(function () {}); });
    var chart = window.VUChart ? Promise.resolve() : loadScript('/assets/vu-chart.js');
    return Promise.all([core, chart, style]);
  }
  /* Chartstandard (core/chart-standard.js, docs/charts/CHART_STANDARD.md): Zeitraeume, Start 1T,
     Intraday-Aufloesung und Anzeige in der gewaehlten Waehrung (Vorgabe EUR) ueber die vorhandene
     FX-Schicht - dieselben Bausteine wie Discover und Quant. Signale rechnen weiter in USD. */
  var STD_P = null;
  function chartStandard() {
    if (!STD_P) STD_P = loadScript('/core/chart-standard.js').then(function () {
      var CS = window.VUCore && VUCore.ChartStandard;
      return CS ? CS.ensureDisplay(['/quant/engines/series-sampling.js']).then(function () { return CS; }) : null;
    }).catch(function () { return null; });
    return STD_P;
  }
  function companyName(sym, list) {
    var n = '';
    list.forEach(function (x) { var c = x.s.companyName; if (!n && c && c !== sym) n = c; });
    list.forEach(function (x) { if (!n && x.s.name && x.s.name !== sym) n = x.s.name; });
    return n;
  }
  /* Kurs fuer den Kopf: EIN Kurs mit Art und Zeitbezug. Solange der amtliche Schluss der juengsten Sitzung fehlt, der
     letzte Kurs der Hauptsitzung, „vorläufig · Stand HH:MM Uhr MEZ“ gegen den Vortagesschluss (Owner-Lesart 11.12.2026,
     eine Regel fuer alle Koepfe: core/session-quote.js; nie Vor-/Nachboerse). Sonst der Schlusskurs. Keine Zahl ohne Datengrundlage. */
  function headPrice(bars, snap, CS) {
    var n = bars ? bars.close.length : 0, last = n ? { d: bars.date[n - 1], c: bars.close[n - 1], p: n > 1 ? bars.close[n - 2] : null, pd: n > 1 ? bars.date[n - 2] : null } : null;
    if (!last) return null;
    var SQ = window.VUCore && VUCore.SessionQuote, q = SQ ? SQ.provisional({ value: last.c, date: last.d }, snap) : null;
    if (q) {
      // Anzeige in der gewaehlten Waehrung (Chartstandard): derselbe Punkt des Tagesverlaufs, mit dem Kurs seines Tages umgerechnet.
      var ds = CS ? CS.displaySnapshot(snap, 'USD') : { snap: snap, currency: 'USD' }, dv = q.value;
      (ds.snap.points || []).forEach(function (p) { if (p && String(p[0]).slice(0, 5) === q.nyTime && isFinite(p[1])) dv = p[1]; });
      return { value: dv, currency: ds.currency, changePct: q.changePct, changeLabel: 'zum Vortag', kind: q.label, at: '' };
    }
    var two = last.p ? [[last.pd, last.p], [last.d, last.c]] : [[last.d, last.c], [last.d, last.c]];
    var dc = CS ? CS.displaySeries(two, 'USD') : { points: two, currency: 'USD' }, dv = dc.points[dc.points.length - 1][1], dp0 = dc.points[0][1];
    return { value: dv, currency: dc.currency, changePct: last.p && dc.points.length === 2 && dp0 > 0 ? (dv / dp0 - 1) * 100 : null, changeLabel: 'zum Vortag', kind: 'close', at: dateShort(last.d) };
  }
  /* 1T „Variante G“ (Owner 12.12.2026): Phasen, Regel und Zeichnung des 1-Tages-Charts samt Box unter dem Kurs. */
  var extendedLoad = null;
  function loadExtended() {
    if (!extendedLoad) extendedLoad = ['/quant/engines/realtime/market-hours.js', '/core/day-view.js', '/assets/vu-day-chart.js'].reduce(function (p, src) {
      return p.then(function () {
        if (src.indexOf('market-hours') >= 0 && window.VURealtime && window.VURealtime.MarketHours) return null;
        return new Promise(function (done) { var t = document.createElement('script'); t.src = src; t.async = false; t.onload = t.onerror = function () { done(); }; document.head.appendChild(t); });
      });
    }, Promise.resolve());
    return extendedLoad;
  }
  function intradaySnap(sym) {
    return fetch('/quant/data/market/intraday/index.json', { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); }).then(function (idx) {
      // Live-Umfang zuerst, sonst die juengste Sitzung aus available (dieselbe Regel wie Discover).
      var CS = window.VUCore && VUCore.ChartStandard;
      var e = CS ? CS.intradayEntry(idx, sym) : idx.entries && idx.entries[sym];
      if (!e || !e.path) return null;
      return fetch(e.path, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); });
    }).catch(function () { return null; });
  }
  /* Kursmarken des gewaehlten Setups (Trigger, Einstieg, Stop/Ungueltig) - nur, was das Signal traegt. */
  function levelsOf(e) {
    if (!e || e.kind !== 'sig') return [];
    var s = e.s, lv = s.levels || {}, out = [];
    if (isFinite(lv.trigger) && !s.entry) out.push(['trig', 'Zone', lv.trigger]);
    if (s.entry && isFinite(s.entry.price)) out.push(['entry', 'Aufnahme', s.entry.price]);
    if (isFinite(s.stop)) out.push(['stop', 'Ungültig', s.stop]);
    else if (isFinite(lv.invalidation) && !s.entry) out.push(['stop', 'Ungültig unter', lv.invalidation]);
    return out;
  }
  function drawLevels(svg, g, levels) {
    if (!svg || !g) return;
    Array.prototype.slice.call(svg.querySelectorAll('.st-lvl')).forEach(function (n) { n.remove(); });
    var tr = g.log ? Math.log : function (v) { return v; };
    var span = tr(g.hi) - tr(g.lo), yLo = tr(g.lo) - span * 0.06, yHi = tr(g.hi) + span * 0.06;
    var top = 14, bottom = g.h - g.padBottom, NS = 'http://www.w3.org/2000/svg';
    levels.forEach(function (l) {
      if (!(l[2] > 0)) return;
      var y = bottom - ((tr(l[2]) - yLo) / (yHi - yLo)) * (bottom - top);
      if (y < top - 2 || y > bottom + 2) return;
      var gEl = document.createElementNS(NS, 'g'); gEl.setAttribute('class', 'st-lvl'); gEl.setAttribute('data-k', l[0]);
      var ln = document.createElementNS(NS, 'line');
      ln.setAttribute('x1', 2); ln.setAttribute('x2', g.w - g.padR); ln.setAttribute('y1', y.toFixed(1)); ln.setAttribute('y2', y.toFixed(1));
      var tx = document.createElementNS(NS, 'text'); tx.setAttribute('x', 6); tx.setAttribute('y', (y - 5).toFixed(1)); tx.textContent = l[1] + ' ' + num(l[2]);
      gEl.appendChild(ln); gEl.appendChild(tx); svg.appendChild(gEl);
    });
  }
  /* Kursmarken (USD, wie das Signal sie traegt) in der Anzeigewaehrung des Charts: mit dem juengsten Kurs,
     der Originalwert steht daneben. [klasse, name, anzeigewert, original|null] */
  function displayLevels(lv, CS, cur) {
    return lv.map(function (l) {
      if (!CS || cur === 'USD') return [l[0], l[1], l[2], null];
      var d = CS.displayLevel(l[2], 'USD');
      return d.converted && d.currency === cur ? [l[0], l[1], d.value, l[2]] : null;
    }).filter(Boolean);
  }
  function priceChart(host, legend, bars, snap, weekly, CS) {
    var n = bars ? bars.close.length : 0;
    var all = []; for (var i = 0; i < n; i++) if (isFinite(bars.close[i])) all.push([bars.date[i], bars.close[i]]);
    if (all.length < 2) { host.replaceChildren(h('p', { class: 'vu-empty', text: 'Für diese Aktie liegen keine Tageskurse vor. Es wird kein Ersatzchart gezeichnet.' })); return null; }
    var lastDay = all[all.length - 1][0], SS = window.VUQuant && VUQuant.SeriesSampling, sym = snap && snap.symbol ? String(snap.symbol).toUpperCase() : (typeof SYM === 'string' ? SYM : null);
    // Lange Zeitraeume: Wochenreihe vor dem ersten Tagesschluss, wie Discover und Quant (series-sampling.js).
    var long = weekly && weekly.date && SS && SS.mergeWeeklyWithDaily ? SS.mergeWeeklyWithDaily(weekly.date.map(function (d, k) { return [d, weekly.close[k]]; }), all) : null;
    if (!long || long.length < 2 || long[0][0] >= all[0][0]) long = null;
    var pts = (snap && snap.points) || [], hasDay = pts.length > 1 && snap.sessionDate >= lastDay;
    var state = { levels: [], geo: null }, cur = 'USD';
    var ranges;
    if (!CS) {
      ranges = [{ id: '1J', label: '1J', points: all.slice(-253) }];
    } else {
      // Ein Waehrungsentscheid fuer den ganzen Chart: gelingt die Umrechnung der Tagesreihe nicht, bleibt alles in USD.
      var dAll = CS.displaySeries(all, 'USD'); cur = dAll.currency;
      var conv = function (p) { if (cur === 'USD') return p; var r = CS.displaySeries(p, 'USD'); return r.currency === cur ? r.points : null; };
      var dLong = long ? conv(long) : null;
      var day = null, dayReason = 'Für diese Aktie liegt kein Tagesverlauf vor.';
      if (pts.length > 1 && !hasDay) dayReason = 'Der letzte Tagesverlauf (' + dateShort(snap.sessionDate) + ') ist älter als der letzte Schlusskurs.';
      if (hasDay) {
        var dSnap = cur === 'USD' ? { snap: snap, currency: 'USD' } : CS.displaySnapshot(snap, 'USD');
        if (dSnap.currency === cur) day = dSnap.snap; else dayReason = 'Für diese Sitzung liegt kein EZB-Referenzkurs vor.';
      }
      var ids = CS.order(CS.PRIMARY.concat(['3M', '6M']));
      ranges = ids.map(function (id) {
        if (id === '1T') {
          /* 1T „Variante G“ (Owner 12.12.2026): der gemeinsame 1-Tages-Chart aus assets/vu-day-chart.js, wie in allen Welten. */
          if (window.VUDayChart && window.VUDayChart.mount && sym) return { id: id, label: id, custom: function (el) { return window.VUDayChart.mount(el, { symbol: sym, currency: 'USD', official: { value: all[all.length - 1][1], date: String(lastDay).slice(0, 10) } }); } };
          if (!day) return { id: id, label: id, disabled: true, reason: dayReason };
          /* Achse in deutscher Zeit (CS.berlinSession, je Datum; Snapshot bleibt New York), sonst wie bisher New York. */
          var bs = CS.berlinSession ? CS.berlinSession({ sessionDate: snap.sessionDate, sessionOpenLocal: snap.sessionOpenLocal, sessionCloseLocal: snap.sessionCloseLocal, points: day.points }) : null;
          if (bs && bs.points.length > 1) return { id: id, label: id, points: bs.points, base: isFinite(day.previousClose) ? day.previousClose : undefined, sessionEnd: bs.close.iso };
          return { id: id, label: id, points: day.points.map(function (p) { return [snap.sessionDate + 'T' + p[0], p[1]]; }), base: isFinite(day.previousClose) ? day.previousClose : undefined, sessionEnd: snap.sessionDate + 'T' + (snap.sessionCloseLocal || '16:00') };
        }
        var src = CS.covers(dAll.points, id) || !dLong ? dAll.points : dLong;
        if (!CS.covers(src, id)) return { id: id, label: id, disabled: true, reason: 'Die Kurshistorie dieser Aktie reicht für ' + id + ' nicht aus.' };
        return { id: id, label: id, points: CS.slice(src, id) };
      });
    }
    var usable = function (id) { return ranges.some(function (r) { return r.id === id && !r.disabled; }); };
    /* Der frühere Kasten Vor-/Nachbörse unter dem Chart entfällt (Variante G): die Box steht unter dem Kurs im Kopf. */
    var api = window.VUChart.mount(host, { currency: cur, initial: CS ? CS.startRange(usable) : '1J', ranges: ranges, label: 'Kursverlauf',
      onSelect: function (id) { if (CS) CS.rememberRange(id); },
      onRange: function (id, g) { state.geo = g; if (g) drawLevels(host.querySelector('.vu-chart svg'), g, state.levels); } });
    return { api: api, setLevels: function (lv) {
      state.levels = displayLevels(lv, CS, cur);
      // Marken bleiben in jedem Zeitraum im Bild, auch in 1T (VUChart zeichnet neu und ruft onRange).
      if (api.setExtent) api.setExtent(state.levels.map(function (l) { return l[2]; }));
      else drawLevels(host.querySelector('.vu-chart svg'), state.geo, state.levels);
      legend.replaceChildren.apply(legend, state.levels.map(function (l) { return h('span', { 'data-k': l[0] }, [h('i', { 'aria-hidden': 'true' }), l[1] + ' ' + num(l[2]) + (cur === 'EUR' ? ' €' : cur === 'USD' ? ' $' : ' ' + cur) + (l[3] ? ' (' + num(l[3]) + ' USD)' : '')]); }));
      legend.hidden = !state.levels.length;
    } };
  }

  function renderStock(D) {
    var reg = D.registry, sig = D.signals, S = stratMap(reg);
    var sym = (body.getAttribute('data-symbol') || new URLSearchParams(location.search).get('s') || '').toUpperCase();
    var entries = [], history = [];
    Object.keys(sig.strategies).forEach(function (id) {
      var st = sig.strategies[id];
      st.open.forEach(function (x) { if (x.symbol === sym) entries.push({ kind: 'sig', s: x, id: id }); });
      st.closed.concat(st.invalidated, st.retired || []).forEach(function (x) { if (x.symbol === sym) history.push({ s: x, id: id }); });
      st.scanner.top.forEach(function (x) { if (x.symbol === sym) entries.push({ kind: 'sig', s: Object.assign({ strategyId: id, state: x.stage }, x), id: id }); });
    });
    ['CANSLIM', 'PIOTROSKI_F'].forEach(function (id) { var pc = sig.partialChecks && sig.partialChecks[id]; if (!pc) return; (pc.candidates.concat(pc.near || [])).forEach(function (r) { if (r.symbol === sym) entries.push({ kind: 'partial', s: r, id: id }); }); });
    entries.forEach(function (e) { e.s.strategyId = e.s.strategyId || e.id; });
    var ph = function (e) { return e.kind === 'partial' ? 'partial' : phaseKey(e.s); };
    // Aktuelle Methoden vor Forschung, dann Phase und Abstand zum Trigger.
    // Teilpruefungen (kein Signal) stehen hinter vollstaendigen Modellen, auch hinter Forschung.
    var rank = function (e) { return e.kind === 'partial' ? 2 : isResearchId(e.id) ? 1 : 0; };
    entries.sort(function (a, b) { return rank(a) - rank(b) || PHASE_ORDER.indexOf(ph(a)) - PHASE_ORDER.indexOf(ph(b)) || dist(a.s) - dist(b.s); });
    var name = companyName(sym, entries.concat(history));

    // Kopf: zuerst schlicht (Name, Kuerzel), dann der einheitliche Aktienkopf mit Kurs und Navigator.
    var headHost = h('div', { class: 'st-shead' }, [h('header', { class: 'vu-shead' }, [h('h1', { class: 'vu-shead-name', text: name || sym || '–' }), h('p', { class: 'vu-shead-meta', text: sym })])]);
    main.appendChild(headHost);
    var chartRef = null; entries.concat(history).forEach(function (x) { if (!chartRef && x.s.chart) chartRef = x.s.chart; });
    var kit = sym ? stockKit() : Promise.reject(new Error('kein Symbol'));
    var headApi = kit.then(function () {
      var ctx; try { ctx = window.VUCore.StockContext.fromUs(sym); } catch (e) { return null; }
      return window.VUStockNavigator.head(headHost, { ctx: ctx, current: 'supertrader', name: name || sym });
    }).catch(function () { return null; });
    var shard = function () { return chartRef ? chartRef.shard : window.VUCore && window.VUCore.Identity ? window.VUCore.Identity.shardKey(sym) : sym.slice(0, 2); };

    var t52 = trend52For(D, sym), t52s = (reg.strategies.filter(function (x) { return x.strategy_id === 'VU_TREND_52W'; })[0]);
    var t52Node = t52 && t52s ? h('a', { class: 'st-research', href: stratUrl(t52s), style: worldVars(t52s) }, [h('div', { class: 'r1' }, [h('strong', { text: stName(t52s) }), h('span', { class: 'st-tag', 'data-t': t52[1], text: t52[0] })]), h('p', { text: t52[2] })]) : null;
    if (!sym || (!entries.length && !history.length && !t52)) {
      main.appendChild(emptyBox('Kein Supertrader-Modell erkennt ' + (sym || 'diesen Titel'), 'Heute sieht keine Methode ein Setup, einen Kandidaten oder einen Teiltreffer.'));
      if (sym) main.appendChild(discoverLink(sym, sig, 'Aktie öffnen'));
      if (sym) mountTechnical(main, sym, kit, sig);
      main.appendChild(disclaimer(sig)); return;
    }
    // Kurse erst laden, wenn ein Modell die Aktie fuehrt (sonst keine vergebliche Anfrage).
    var prices = kit.catch(function () {}).then(function () {
      return chartStandard().then(function (CS) {
        var wp = chartRef && chartRef.weeklyPath || (window.VUCore && VUCore.Identity ? '/quant/data/market/discover-series-long/' + VUCore.Identity.securityIdForTicker(sym) + '.json' : null);
        return Promise.all([window.STChart ? STChart.loadBars(shard(), sym).catch(function () { return null; }) : null, loadScript('/core/session-quote.js').catch(function () { return null; }).then(function () { return intradaySnap(sym); }),
          wp && window.STChart ? STChart.loadWeekly(wp).catch(function () { return null; }) : null, CS, loadExtended()]);
      });
    });
    prices.then(function (r) { var p = headPrice(r[0], r[1], r[3]); return headApi.then(function (hd) {
      if (hd && p) hd.setPrice(p);
      /* Variante G: Box Vorbörse/Nachbörse unter dem Kurs, Kopf-Modus; Bezug ist der letzte Tagesschluss. */
      var b = r[0], n = b && b.close ? b.close.length : 0;
      if (hd && n && window.VUDayChart && window.VUDayChart.attachHead) window.VUDayChart.attachHead(hd, sym, { value: b.close[n - 1], date: String(b.date[n - 1]).slice(0, 10) }, null, { range: '1T' });
    }); });
    // Visual First (VU3): mit Setups steht die Hausstrategie hinter dem Planblock - Ein-/Ausstieg bleibt im ersten Bildschirm.
    if (t52Node && !entries.length) main.appendChild(t52Node);
    var tabs = h('div', { class: 'st-chips lens', role: 'tablist', 'aria-label': 'Methoden für ' + sym });
    var panel = h('div', { class: 'st-lens-panel' });
    var chartHost = h('div', { class: 'st-pchart' }), legend = h('p', { class: 'st-lvlkey', hidden: true });
    var methodChart = h('div'), methodMore = moreBox('Chartbild der Methode: Kerzen, Linien und Marken', [methodChart]);
    var current = null, chart = null;
    function show(e) {
      var s = S[e.id]; setWorld(s); current = e;
      Array.prototype.forEach.call(tabs.children, function (b) { b.setAttribute('aria-selected', String(b._e === e)); });
      panel.innerHTML = ''; methodChart.innerHTML = '';
      if (chart) chart.setLevels(levelsOf(e));
      if (e.kind === 'partial') { panel.appendChild(partialLens(e.s, s, e.id, D)); methodMore.hidden = true; return; }
      panel.appendChild(lensBlock(e.s, s, D));
      methodMore.hidden = !e.s.chart;
      if (methodMore.open) mountSignalChart(methodChart, e.s, s);
    }
    methodMore.addEventListener('toggle', function () { if (methodMore.open && current && current.kind === 'sig' && !methodChart.firstChild) mountSignalChart(methodChart, current.s, S[current.id]); });
    entries.forEach(function (e) {
      var s = S[e.id];
      var b = h('button', { type: 'button', role: 'tab', style: worldVars(s), onclick: function () { show(e); } }, [stName(s)]);
      b._e = e; tabs.appendChild(b);
    });
    if (entries.length) { main.appendChild(tabs); main.appendChild(panel); }
    main.appendChild(freshness(D));
    // Kursverlauf: dieselben Tageskurse wie Discover und Quant (technische Materialisierung), dazu der Tagesverlauf.
    main.appendChild(sec('Kursverlauf', [chartHost, legend, methodMore]));
    chartHost.appendChild(h('div', { class: 'vu-chart-empty', text: 'Kurse werden geladen …' }));
    // Anzeigewaehrung waehlen: der vorhandene Umschalter der FX-Schicht (VUFx.Switch, wie in Discover), unter "Daten & Methodik".
    var fxHost = h('span', { class: 'st-fx', text: 'Börsenwährung USD' });
    function drawPrices(r) {
      chart = priceChart(chartHost, legend, r[0], r[1], r[2], r[3]);
      if (chart && current) chart.setLevels(levelsOf(current));
      // Die FX-Schicht steht jetzt: der Plan zeigt seine Kursmarken in derselben Waehrung wie der Chart.
      if (r[3] && current && current.kind === 'sig') panel.replaceChildren(lensBlock(current.s, S[current.id], D));
    }
    prices.then(function (r) {
      if (!window.VUChart) { chartHost.replaceChildren(h('p', { class: 'vu-empty', text: 'Der Kurschart ist gerade nicht verfügbar.' })); return; }
      drawPrices(r);
      var F = window.VUFx;
      if (!r[3] || !F || !F.layer) return;
      (F.Switch ? Promise.resolve() : loadScript('/quant/engines/fx/currency-switch.js')).then(function () {
        if (F.Switch) fxHost.replaceChildren(F.Switch.create({ layer: F.layer }));
      }).catch(function () { /* ohne Umschalter bleibt die gewaehlte Waehrung */ });
      // Wechsel: Chart, Plan und Kurs im Kopf neu - alles in derselben Waehrung.
      F.layer.onDisplayCurrencyChange(function () {
        drawPrices(r);
        var p = headPrice(r[0], r[1], r[3]);
        headApi.then(function (hd) { if (hd && p) hd.setPrice(p); });
      });
    });
    if (entries.length) { if (t52Node) main.appendChild(t52Node); show(entries[0]); }
    var hist = history.concat(entries.filter(function (e) { return e.kind === 'sig' && e.s.transitions; }));
    if (hist.length) {
      // Die juengsten Eintraege sichtbar, aeltere hinter einer Aufklappzeile - vollstaendig, nichts geloescht.
      var tl = timeline(hist, S), older = Array.prototype.slice.call(tl.children, 5);
      var rest = older.length > 1 ? moreBox('Ältere Einträge (' + older.length + ')', [h('ol', { class: 'st-tl' }, older)]) : null;
      main.appendChild(sec('Protokoll', [tl, rest], { kicker: 'Jeder Zustandswechsel mit Regel und Kurs' }));
    }
    entries.forEach(function (e) { if (e.kind === 'partial') { var pc = sig.partialChecks[e.id]; dmAdd(stName(S[e.id]), 'Teilprüfung auf Basis von ' + pc.fundamentalsBasis + '. Kurse vom ' + dateDe(pc.asOf) + '.'); } });
    dmAdd('Anzeigewährung', fxHost);
    dmAdd('Kurs im Kopf', 'Während der Handelszeit der letzte Kurs der Börse IEX (über Tiingo, verzögert), sonst der Tagesschluss. Er dient nur der Anzeige; Erkennung, Zonen und Ungültig-Marken rechnen auf Tagesschlusskursen.');
    mountTechnical(main, sym, kit, sig);
    main.appendChild(disclaimer(sig));
  }
  /* Technical-Stand derselben Aktie (assets/st-technical.js): nur lesen, als Technical gekennzeichnet, Link nach Chart
     Studio ueber core/stock-context.js. Der Platzhalter steht sofort an seiner Stelle; ein Fehler laesst die Seite unberuehrt. */
  function mountTechnical(host, sym, kit, sig) {
    var slot = h('div', { class: 'st-tech-slot' });
    host.appendChild(slot);
    dmAdd('Technischer Zustand', 'Veröffentlichter Stand der Produktwelt Technical (Vorlagen, Analyseziele, Formationen, Trend, Datenqualität) mit eigenem Stichtag. Supertrader zeigt ihn nur an und rechnet daraus nichts; er ändert kein Modell und keinen Treffer.');
    kit.catch(function () {}).then(function () {
      return window.STTechnical ? null : loadScript(BASE + 'assets/st-technical.js');
    }).then(function () {
      if (!window.STTechnical) return;
      var SC = window.VUCore && window.VUCore.StockContext;
      var chartHref = function (t) { try { return SC.href(SC.fromUs(t), 'technical'); } catch (e) { return null; } };
      return window.STTechnical.mount(slot, sym, { chartHref: chartHref, supertraderAsOf: sig && sig.asOf });
    }).catch(function () { slot.remove(); });
  }
  function lensBlock(s, strat, D) {
    var p = s.plan;
    var st = s.state || s.stage;
    var re = s.discovery && s.discovery.kind === 'RULE_VERSION_REASSESSMENT' ? s.discovery.reassessment : null;
    var kids = [h('div', { class: 'r1' }, [badgeFor(s), p && p.since ? h('span', { class: 'since', text: 'seit ' + dateShort(p.since) }) : null])];
    if (isResearchS(strat)) kids[0].appendChild(h('span', { class: 'st-note-tag research', title: 'Forschung · Modellbeobachtung (' + ev(strat).levelLabel + '). ' + (s.entry ? 'Abgabe nach Regelversion ' + (s.version || '') + '.' : 'Nur Beobachtung.'), text: 'Forschung · ' + ev(strat).levelLabel }));
    if (re) kids[0].appendChild(h('span', { class: 'st-note-tag', title: 'Neubewertung nach Regelwechsel v' + re.previousVersion + ' → v' + s.version + ' auf Kursstand ' + dateShort(re.priceDataAsOf) + ' — kein neues Marktereignis. Vorgänger ' + re.previousSignalId, text: 'Regelwechsel v' + re.previousVersion + ' → v' + s.version }));
    kids.push(setupBar(s));
    if (p) {
      var cells = [
        ['Zone', px(p.trigger.value), p.trigger.basis === 'INTRADAY_BUY_STOP' ? 'geplant · im Tagesverlauf darüber' : 'geplant · ' + ({ DAILY_CLOSE: 'Schluss', WEEKLY_CLOSE: 'Wochenschluss' }[p.trigger.basis] || '') + ' darüber', p.trigger.value],
        p.stop ? ['Ungültig', px(p.stop.value), 'aktuelle Ungültig-Marke', p.stop.value] : ['Ungültig', px(p.invalidation.value), 'geplant · ' + (p.invalidation.basis === 'LOW' ? 'Tagestief' : 'Schluss') + ' darunter', p.invalidation.value],
        p.entry ? ['Aufnahme', px(p.entry.price), dateShort(p.entry.date) + (p.entry.basis === 'BUY_STOP' ? (p.entry.gappedAboveTrigger ? ' · Eröffnung über der Zone' : ' · im Tagesverlauf') + (p.entry.evidence === 'INTRADAY_1MIN' ? ' · IEX-Minuten geprüft' : ' · angenommen') : ' zur Eröffnung'), p.entry.price] : ['Aufnahme', 'keine', p.trigger.basis === 'INTRADAY_BUY_STOP' ? 'sobald der Kurs die Zone übersteigt' : p.phase === 'CONFIRMED' ? 'folgt zur Eröffnung' : 'erst nach Bestätigung'],
      ];
      var pc = D && portfolioCell(D, s); if (pc) cells.push(pc);
      kids.push(h('div', { class: 'st-cells' + (cells.length > 3 ? ' four' : '') }, cells.map(function (c, i) { return h('div', { class: 'c' + (i === 1 ? ' bad' : '') }, [h('span', { class: 'k', text: c[0] }), h('strong', { text: c[1] }), h('span', { class: 'd', text: c[2] + (pxOrig(c[3]) ? ' · ' + pxOrig(c[3]) : '') })]); })));
      // Visual First (VU3): der Ausfuehrungshinweis steht unter dem naechsten Schritt - der Plan bleibt im ersten Bildschirm.
      var en = evidenceNote(p, strat);
      var nxt = p.phase === 'PREPARED' && p.trigger.basis !== 'INTRADAY_BUY_STOP' ? 'Wartet auf ' + ({ DAILY_CLOSE: 'Tagesschluss', WEEKLY_CLOSE: 'Wochenschluss' }[p.trigger.basis] || 'Schluss') + ' über ' + px(p.trigger.value) + ' — dann Aufnahme zur nächsten Eröffnung.' : p.nextAction.text;
      kids.push(h('div', { class: 'st-next', title: p.nextAction.text }, [h('span', { class: 'k', text: 'Nächster Schritt des Modells' }), h('p', { text: nxt }), h('span', { class: 'r', title: p.nextAction.ruleId, text: 'Kursdaten vom ' + dateDe(p.nextAction.dataAsOf) })]));
      if (en) kids.push(en);
    } else {
      kids.push(h('p', { class: 'st-hint', text: 'Kandidat: Die Grundbedingungen sind erfüllt, ein Setup mit Zone gibt es noch nicht. Kandidaten werden nicht protokolliert.' }));
    }
    kids.push(h('div', { class: 'why2' }, [h('span', { class: 'k', text: 'Warum diese Aktie?' }), h('p', { text: shortWhy(s) })]));
    if (s.quality) kids.push(qualityRow(s, strat));
    return h('div', { class: 'st-lensblock', style: worldVars(strat) }, kids);
  }
  // Runde 9: Belegart einer Kauf-Stop-Ausfuehrung. Tagesbalken zeigen, DASS der Trigger
  // erreicht wurde, nicht WANN; die Reihenfolge von Kauf und Tagestief kann offen sein.
  function evidenceNote(p, strat) {
    if (!p.entry || p.entry.basis !== 'BUY_STOP') return null;
    var sameDay = (p.exits || []).filter(function (x) { return x.date === p.entry.date; })[0];
    var txt;
    if (sameDay && sameDay.basis === 'SAME_DAY_CERTAIN' && p.entry.evidence !== 'INTRADAY_1MIN') txt = 'Abgabe am Aufnahmetag sicher: Der Tag schloss unter der Ungültig-Marke – nach der Aufnahme muss der Kurs sie durchschritten haben.';
    else if (p.entry.sameDayOrder === 'AMBIGUOUS') {
      var fnd = strat && strat.fidelity && strat.fidelity.sameDayFinding;
      txt = 'Reihenfolge am Aufnahmetag offen: Das Tagestief lag unter der Aufnahme. Ob es vor oder nach der Aufnahme entstand, zeigen Tageskurse nicht. Das Modell nimmt an: vorher – die Position läuft weiter. Liegt es danach, hätte das Musterdepot sie am selben Tag an der Ungültig-Marke abgegeben.'
        + (fnd === 'MOSTLY_EXIT' ? ' Eine interne Prüfung mit Minutenkursen der Börse IEX zeigt: Bei dieser Methode endeten solche Tage häufiger mit Verkauf am selben Tag – die Annahme des Modells ist hier eher zu günstig.' : fnd === 'MOSTLY_HOLD' ? ' Eine interne Prüfung mit Minutenkursen der Börse IEX zeigt: Bei dieser Methode lief die Position an solchen Tagen häufiger weiter, ein Teil endete aber am selben Tag.' : '');
    }
    else if (p.entry.evidence === 'INTRADAY_1MIN') txt = (sameDay ? 'Abgabe am Aufnahmetag: ' : 'Aufnahmetag geprüft: ') + 'Die Reihenfolge von Aufnahme und Tagestief wurde mit Minutenkursen der Börse IEX bestimmt' + (sameDay ? ' – die Ungültig-Marke wurde nach der Aufnahme erreicht.' : ' – die Ungültig-Marke hielt bis zum Schluss.') + ' IEX ist ein einzelner Handelsplatz ohne Eröffnungsauktion; geprüft wird nur, ob Tageshoch und -tief eng zum Tageskurs aller Börsen passen. Einzelne Kurse anderer Börsen können fehlen.';
    else txt = p.entry.gappedAboveTrigger ? 'Ausführung angenommen: Der Kurs eröffnete über der Zone, das Musterdepot nimmt zur Eröffnung auf.' : 'Ausführung angenommen: Das Tageshoch erreichte die Zone. Zu welcher Uhrzeit aufgenommen worden wäre, zeigen Tageskurse nicht.';
    var t = h('span', { text: txt });
    return clamp(h('p', { class: 'st-evid', 'data-k': p.entry.sameDayOrder === 'AMBIGUOUS' ? 'open' : 'assumed' }, [t]), t);
  }
  function qualityRow(s, strat) {
    var q = s.quality, labels = (strat.quality_tiers && strat.quality_tiers.labels) || {};
    return h('div', { class: 'st-qrow2' }, [h('span', { class: 'k', text: (QLABEL[q.label] || q.tier) + ' — VU-Qualitätsstufe, nicht validiert' }), h('div', { class: 'st-dots wide' }, Object.keys(q.criteria).map(function (k) { var v = q.criteria[k]; var m = v === true ? ['ok', '✓'] : v === false ? ['no', '✕'] : ['nd', '…']; return h('span', { class: 'd ' + m[0] }, [h('i', { text: m[1] }), h('b', { text: labels[k] || k })]); }))]);
  }
  /* Teilpruefung in der Lens (VU3): Ergebnis zuerst (Erfuellt-Zaehler), dann eine flache Haekchen-Liste.
     CAN SLIM „N“ heisst in Supertrader nicht „neues Hoch“: die VU-Regel prueft, ob der Kurs hoechstens
     15 % unter dem 52-Wochen-Hoch liegt (registry: CS-N-VU). Deshalb „Nahe am 52-Wochen-Hoch“ mit Abstand und Grenze. */
  function partialLens(r, strat, id, D) {
    var isCS = id === 'CANSLIM', pc = D.signals.partialChecks[id];
    var defs = isCS ? pc.criteria : pc.signals, crit = isCS ? r.criteria : r.signals;
    var STX = { PASS: 'erfüllt', FAIL: 'nicht erfüllt', NO_DATA: 'keine Daten', NOT_AVAILABLE: 'nicht prüfbar', DISPLAY_ONLY: 'nur angezeigt' };
    var limit = function (d) { var m = /(\d+)\s?%/.exec(d.short || ''); return m ? m[1] + ' %' : null; };
    var label = function (d) { return isCS && d.id === 'N' ? 'Nahe am 52-Wochen-Hoch' : d.label; };
    var val = function (d, c) {
      var k = d.id;
      if (c.value === null || c.value === undefined) return c.note || '';
      if (isCS && (k === 'C' || k === 'A')) return pct(c.value, 0, true) + (c.periodEnd ? ' · bis ' + dateShort(c.periodEnd) : '');
      if (isCS && k === 'N') return (c.value < 0 ? pct(-c.value, 1) + ' unter dem Hoch' : 'am Hoch') + (limit(d) ? ' · erlaubt bis ' + limit(d) : '');
      if (isCS && k === 'L') return 'Relative Stärke ' + c.value;
      if (isCS && k === 'S') return 'Volumen 20/50 Tage: ' + num(c.value, 2) + '×';
      if (isCS && k === 'M') return c.note || '';
      return '';
    };
    var checkable = (pc.checkable || []).length || (isCS ? 5 : 8);
    var passed = isCS ? r.passed.length : r.partialScore;
    return h('div', { class: 'st-lensblock st-partial', style: worldVars(strat) }, [
      h('div', { class: 'r1' }, [phaseBadge('PARTIAL'), h('span', { class: 'since', text: isCS ? 'Kein CAN-SLIM-Treffer' : 'Teil-Score, kein F-Score' })]),
      h('div', { class: 'st-score' }, [h('strong', null, [String(passed), h('small', { text: ' / ' + checkable })]), h('span', { text: 'prüfbare Kriterien erfüllt' })]),
      h('div', { class: 'vu-bar', 'data-tone': 'good', style: { '--v': Math.round(passed / checkable * 100) }, role: 'img', 'aria-label': passed + ' von ' + checkable + ' erfüllt' }, [h('i')]),
      h('p', { class: 'st-pnote', text: isCS ? 'Teilprüfung: kein Musterdepot. „I“ (Institutionen) ist nicht prüfbar.' : 'Das Liquiditätskriterium fehlt. Kein Musterdepot.' }),
      h('ul', { class: 'st-critlist' }, defs.map(function (d) {
        var c = crit[d.id] || { status: 'NO_DATA' }, m = CRIT_STATUS[c.status] || CRIT_STATUS.NO_DATA, v = val(d, c);
        return h('li', { 'data-s': m[0], title: d.short || '' }, [h('span', { class: 'i', 'aria-hidden': 'true', text: m[1] }), h('div', null, [h('strong', { text: (isCS ? d.id + ' · ' : '') + label(d) }), h('span', { text: STX[c.status] + (v ? ' · ' + v : '') })])]);
      })),
    ]);
  }
  function timeline(items, S) {
    var ev = [];
    // Regelwechsel ist kein Marktereignis: Das abgeloeste Setup und seine
    // Neubewertung erscheinen als EIN Eintrag "Regelwechsel", nicht als zweites
    // "Vorbereitet" am selben Kurstag.
    var hasSuccessor = {}, predecessorOf = {};
    items.forEach(function (it) { if (it.s.retiredBy && it.s.retiredBy.successorId) { hasSuccessor[it.s.id] = true; predecessorOf[it.s.retiredBy.successorId] = it.s; } });
    items.forEach(function (it) {
      (it.s.transitions || []).forEach(function (t, i) {
        if (t.ruleId === 'LC-VERSION-RETIRED' && hasSuccessor[it.s.id]) return;
        ev.push({ t: t, s: it.s, i: i, strat: S[it.id || it.s.strategyId] });
      });
    });
    ev.sort(function (a, b) { return (b.t.date || '').localeCompare(a.t.date || '') || (a.s === b.s ? b.i - a.i : 0); });
    return h('ol', { class: 'st-tl' }, ev.map(function (e) {
      // Aeltere Protokolle tragen nur origin; Vorgaengerversion dann aus dem abgeloesten Signal.
      var re = e.t.origin === 'RULE_VERSION_REASSESSMENT' ? ((e.s.discovery && e.s.discovery.reassessment) || { previousVersion: predecessorOf[e.s.id] ? (predecessorOf[e.s.id].version || '1.0.0') : '?', priceDataAsOf: e.t.date }) : null;
      var st = re ? 'REASSESSED' : e.t.state === 'INVALIDATED' && e.t.ruleId === 'LC-VERSION-RETIRED' ? 'RETIRED' : e.t.state;
      var txt = re ? 'Regel v' + re.previousVersion + ' → v' + e.s.version + ' · Setup auf Kursstand ' + dateShort(re.priceDataAsOf) + ' neu bewertet (' + (PHASE[e.t.state] || [0, e.t.state])[1] + ') — kein neues Marktereignis'
        : ruleText(e.t.ruleId) + (isFinite(e.t.price) ? ' · Kurs ' + num(e.t.price) : '');
      return h('li', { 'data-kind': re ? 'reassessed' : null }, [h('span', { class: 'dt', text: dateShort(e.t.date) }), h('div', null, [h('div', { class: 'r1' }, [phaseBadge(st), h('span', { class: 'm', text: e.strat ? stName(e.strat) : '' })]), h('span', { class: 'rule', title: e.t.ruleId + ' · v' + (e.t.ruleVersion || e.s.version), text: txt })])]);
    }));
  }
  /* ---------------------------------------------------- Signal-Chart */
  function mountSignalChart(host, s, strat) {
    if (!s.chart || !window.STChart) return;
    host.innerHTML = '';
    host.appendChild(h('div', { class: 'st-hint', text: 'Chart wird geladen …' }));
    var weekly = s.strategyId === 'WEINSTEIN_STAGE';
    var p = weekly ? STChart.loadWeekly(s.chart.weeklyPath) : STChart.loadBars(s.chart.shard, s.symbol);
    p.then(function (bars) {
      host.innerHTML = '';
      var box = h('div', { class: 'st-chartbox' });
      host.appendChild(box);
      var lv = s.levels || {};
      var overlays = [], levels = [], boxes = [], markers = [];
      if (weekly) overlays.push({ id: 'ma30w', label: '30-Wochen-Linie', color: 'var(--ma30w)', values: STChart.sma(bars.close, 30) });
      else {
        var mas = s.strategyId === 'MINERVINI_VCP' ? [[50, 'var(--ma50)', true], [200, 'var(--ma200)', true]] : s.strategyId === 'MOMENTUM_BREAKOUT' ? [[10, 'var(--ma10)', true], [20, 'var(--ma20)', true]] : [[50, 'var(--ma50)', false]];
        mas.forEach(function (m) { overlays.push({ id: 'ma' + m[0], label: m[0] + '-Tage-Linie', color: m[1], values: STChart.sma(bars.close, m[0]), on: m[2] }); });
      }
      var asOf = s.plan ? ' · geplant, Stand ' + dateShort(s.plan.trigger.dataAsOf) : ' · geplant';
      if (isFinite(lv.trigger)) levels.push({ id: 'trigger', label: 'Zone' + asOf, value: lv.trigger, color: 'var(--chart-trigger)' });
      if (s.entry) levels.push({ id: 'entry', label: 'Aufnahme ' + dateShort(s.entry.date), value: s.entry.price, color: 'var(--chart-entry)', dash: '2 3' });
      if (isFinite(s.stop)) levels.push({ id: 'stop', label: 'Ungültig', value: s.stop, color: 'var(--chart-stop)' });
      else if (isFinite(lv.invalidation)) levels.push({ id: 'inv', label: 'Ungültig unter' + asOf, value: lv.invalidation, color: 'var(--chart-stop)' });
      if (s.strategyId === 'DARVAS_BOX' && isFinite(lv.boxBottom)) boxes.push({ from: lv.boxTopDate, to: null, top: lv.boxTop, bottom: lv.boxBottom, color: 'var(--chart-box-darvas)', label: 'Box laut Methode' });
      if (s.strategyId === 'MOMENTUM_BREAKOUT' && lv.baseStartDate) boxes.push({ from: lv.baseStartDate, to: null, top: lv.baseHigh, bottom: lv.baseLow, color: 'var(--chart-box-base)', label: 'Basis (VU)' });
      if (s.confirmation) markers.push({ date: s.confirmation.date, price: s.confirmation.close, kind: 'confirm' });
      if (s.entry) markers.push({ date: s.entry.date, price: s.entry.price, kind: 'entry' });
      (s.exits || []).forEach(function (x, i, arr) { markers.push({ date: x.date, price: x.price, kind: i < arr.length - 1 || x.fraction < 1 ? 'partial' : 'exit' }); });
      STChart.render(box, { bars: bars, mode: weekly ? 'line' : 'candles', window: weekly ? 104 : 90, overlays: overlays, levels: levels, boxes: boxes, markers: markers, showVolume: !weekly, title: s.symbol,
        status: (s.entry ? 'Aufnahme ▲ zur Eröffnung am ' + dateDe(s.entry.date) + '. ' : 'Noch keine Aufnahme — Linien sind geplante Schwellen. ') + 'Kurse bis ' + dateDe(bars.date[bars.date.length - 1]) + '.' });
    }).catch(function () { host.innerHTML = ''; host.appendChild(emptyBox('Chart nicht verfügbar', 'Die Kursdaten für diesen Titel konnten nicht geladen werden. Es wird kein Ersatzchart gezeichnet.')); });
  }

  /* ======================================================== BACKTESTS */
  function pilotTeaser(pl) {
    var sm = pl.strategy.metrics.full, ew = pl.comparison.equalWeightUniverse.full, spy = pl.comparison.spy.full;
    return h('a', { class: 'st-pilot-t', href: BASE + 'forschung/' }, [
      h('div', { class: 'r1' }, [h('span', { class: 'st-tag', 'data-t': 'warn', text: 'Explorativ' }), h('span', { class: 'm', text: pl.method.label })]),
      h('div', { class: 'st-trio' }, [trio(pct(sm.cagr, 1, true), 'Regel p. a.'), trio(pct(ew.cagr, 1, true), 'Gleiche Aktien, gleich gewichtet'), trio(pct(spy.cagr, 1, true), 'SPY')]),
      h('p', { text: 'Explorativ, nicht validiert: nur heute gelistete Aktien (' + pl.period.from.slice(0, 4) + '–' + pl.period.to.slice(0, 4) + '). Die übrigen Methoden sind noch nicht historisch geprüft.' }),
    ]);
  }
  function trio(v, k) { return h('div', null, [h('strong', { text: v }), h('span', { text: k })]); }
  var BLOCKS = [['HISTORY', 'Historische Kurse'], ['SURVIVORSHIP', 'Delistete Titel'], ['UNIVERSE_PIT', 'Damaliges Universum'], ['CORPORATE_ACTIONS', 'Kapitalmaßnahmen'], ['PIT_FUNDAMENTALS', 'Fundamentaldaten zum Stichtag'], ['INTRADAY_HISTORY', 'Intraday-Historie'], ['EXECUTION_MODEL', 'Ausführungskosten'], ['USAGE_RIGHTS', 'Nutzungsrechte']];
  // Bausteine, die heute fuer JEDE Methode fehlen - einmal genannt statt je Methode wiederholt.
  var COMMON_GATES = ['SURVIVORSHIP', 'UNIVERSE_PIT', 'CORPORATE_ACTIONS', 'USAGE_RIGHTS'];
  function renderBacktests(D) {
    var bt = D.backtests, pl = D.pilot, reg = D.registry;
    var sc = reg.evidenceScale || {};
    var core = reg.strategies.filter(function (s) { return s.mode !== 'RESEARCH'; });
    main.appendChild(h('header', { class: 'st-hero sm' }, [h('div', { class: 'st-kick', text: 'Backtests' }), h('h1', { text: 'Wie belastbar ist welche Methode?' })]));
    // VU3: Ergebnis zuerst - wie viele Regelversionen auf welcher Evidenzstufe stehen.
    if (sc.levels) main.appendChild(kpiList(Object.keys(sc.levels).map(function (k) { var n = core.filter(function (s) { return ev(s).level === k; }).length; return [String(n), sc.levels[k].label]; })));
    main.appendChild(moreBox('Was wird geprüft?', [h('p', { text: 'Jeder Test prüft unsere VU-Version einer Methode – die im Code umgesetzte Lesart der Quellen –, nicht den Trader selbst und nicht seine Wettbewerbsergebnisse. Jede Regelversion trägt eine eigene Evidenzstufe, getrennt von der Qualität ihrer Quellen und ihrer Daten.' }), sc.noPromise ? h('p', { text: sc.noPromise }) : null,
      sc.levels ? h('div', { class: 'st-scale' }, Object.keys(sc.levels).map(function (k) { var l = sc.levels[k]; return h('div', { class: 'lv', 'data-t': l.tone }, [h('strong', { text: l.label }), h('span', { text: l.plain })]); })) : null, sc.publicationNote ? h('p', { class: 'st-hint', text: sc.publicationNote }) : null]));
    // Je Strategieversion
    main.appendChild(sec('Je Strategieversion', [h('div', { class: 'st-list' }, core.map(function (s) {
      var e = ev(s);
      return h('div', { class: 'st-btrow', style: worldVars(s) }, [
        h('div', { class: 'h' }, [h('a', { href: stratUrl(s), text: stName(s) + ' v' + (e.version || s.strategy_version) }), evidenceTag(s)]),
        h('div', { class: 'st-three' }, [pill('Methodentreue', fidelityOf(s)), pill('Daten', dataOf(s)), pill('Darstellung', [e.presentationLabel || '–', e.presentation === 'RESEARCH' ? 'warn' : 'mute'])]),
        e.note ? moreBox('Was der Test zeigte', [h('p', { text: noRun(e.note) })]) : null,
      ]);
    }))], { kicker: 'Stufe · Quellen · Daten' }));
    main.appendChild(sec('Wie geprüft wird', [moreBox('Fünf Grundsätze jedes Tests', [h('ul', { class: 'st-need' }, [
      h('li', null, [h('b', { text: 'Vorab festgelegt' }), ' – Universum, Zeitraum, Regeln, Kosten, Vergleich und Erfolgskriterien werden vor dem Test eingefroren.']),
      h('li', null, [h('b', { text: 'Damaliges Universum' }), ' – alle an jedem Tag gelisteten US-Aktien, einschließlich später delisteter Titel; neu vergebene Kürzel werden getrennt.']),
      h('li', null, [h('b', { text: 'Delistings ohne Schönrechnen' }), ' – drei vorab festgelegte Annahmen für den letzten Kurs; ein Ergebnis, das an dieser Annahme hängt, gilt nicht als belegt.']),
      h('li', null, [h('b', { text: 'Gleiche Regeln wie live' }), ' – derselbe Rechenkern erzeugt die tägliche Erkennung und die historischen Durchgänge.']),
      h('li', null, [h('b', { text: 'Keine Nachoptimierung' }), ' – eine neue Parametervariante ist eine neue Hypothese und braucht eine spätere, unabhängige Prüfung.']),
    ])]), (bt.nextSteps || []).length ? moreBox('Nächste Schritte', [h('ol', { class: 'st-plan2' }, (bt.nextSteps || []).map(function (x) { return h('li', null, [h('strong', { text: x[0] }), h('span', { text: x[1] })]); }))]) : null], { kicker: 'Methode' }));
    if (pl) {
      var sm = pl.strategy.metrics, cmp = pl.comparison, au = pl.audit || {}, prev = (pl.history || [])[0];
      main.appendChild(sec('Älterer explorativer Pilot', [details(pl.method.label + ' – nur heute gelistete Aktien, Wochenbasis', [
        h('div', { class: 'st-trio big' }, [trio(pct(sm.full.cagr, 1, true), 'Regel p. a.'), trio(pct(cmp.equalWeightUniverse.full.cagr, 1, true), 'Gleiche Aktien, gleich gewichtet'), trio(pct(cmp.spy.full.cagr, 1, true), 'SPY')]),
        h('p', { class: 'st-hint', text: 'Explorativ, nicht validiert: Getestet wurde nur auf heute noch gelisteten Aktien (' + pl.period.from.slice(0, 4) + '–' + pl.period.to.slice(0, 4) + ').' }),
        lineChart([{ label: 'Regel (nach Kosten)', color: 'var(--lc-strategy)', width: 2.4, points: pl.curves.strategy }, { label: 'Gleich gewichtet', color: 'var(--lc-ew)', points: pl.curves.equalWeightUniverse }, { label: 'SPY', color: 'var(--lc-spy)', dash: '4 3', points: pl.curves.spy }], { label: 'Wertentwicklung, logarithmisch' }),
        h('div', { class: 'st-mgrid' }, [
          mcell('Max. Rückgang', pct(sm.full.maxDrawdown, 0), 'Vergleich ' + pct(cmp.equalWeightUniverse.full.maxDrawdown, 0)),
          mcell('Schwankung p. a.', pct(sm.full.volatility, 0), 'Vergleich ' + pct(cmp.equalWeightUniverse.full.volatility, 0)),
          mcell('Trades', num(pl.strategy.trades.trades, 0), 'Trefferquote ' + pct(pl.strategy.trades.hitRate, 0)),
          mcell('Ø Gewinn / Verlust', pct(pl.strategy.trades.avgWin, 0, true) + ' / ' + pct(pl.strategy.trades.avgLoss, 0), 'Ø ' + num(pl.strategy.trades.avgWeeksHeld, 0) + ' Wochen gehalten'),
          mcell('2000–2015', pct(sm.inSample.cagr, 1, true) + ' p. a.', 'Vergleich ' + pct(cmp.equalWeightUniverse.inSample.cagr, 1, true)),
          mcell('2016–heute', pct(sm.outOfSample.cagr, 1, true) + ' p. a.', 'Vergleich ' + pct(cmp.equalWeightUniverse.outOfSample.cagr, 1, true)),
        ]),
        au.reconciliation ? h('div', { class: 'st-audit' }, [
          h('strong', { text: 'Nachgeprüft' }),
          h('ul', null, [
            h('li', { text: 'Rechnung stimmt: Endwert ' + num(au.reconciliation.finalEquity, 3) + ' = Start 1 + alle gebuchten Trades ' + num(au.reconciliation.closedPnl, 3) + ' + offene Positionen ' + num(au.reconciliation.openPnl, 3) + '. Stichprobe von ' + (au.tradeSample || []).length + ' Trades vom Rohkurs bis zur Rendite nachgerechnet.' }),
            prev ? h('li', { text: 'Zwei Buchungsfehler korrigiert: Positionen über Datenlücken eingefroren (bis zu 496 Wochen) und Kurssprünge ungleich behandelt. Vorher ' + pct(prev.metrics.cagr, 1, true) + ' p. a., jetzt ' + pct(sm.full.cagr, 1, true) + '. Regeln und Parameter unverändert.' }) : null,
            au.topContributors && au.topContributors[0] ? h('li', { text: 'Ergebnis hängt an wenigen Trades: Der größte (' + au.topContributors[0].symbol + ' ' + au.topContributors[0].entryWeek.slice(0, 4) + ') brachte ' + pct(au.topContributors[0].ret, 0, true) + ' – damals eine Penny-Aktie, die erst durch spätere Reverse-Splits über 5 USD erscheint. ' + (au.adjustedPriceArtifacts ? au.adjustedPriceArtifacts.trades + ' Trades dieser Art.' : '') }) : null,
            au.pnlByEntryPrice && au.pnlByEntryPrice['ab 50 USD'] ? h('li', { text: 'Verluste kamen vor allem aus teureren Aktien (Aufnahme ab 10 USD), nicht aus Kleinstwerten.' }) : null,
          ]),
        ]) : null,
        details('Verzerrungen und Annahmen (' + pl.biases.length + ')', [h('div', { class: 'st-biases' }, pl.biases.map(function (b) { return h('div', { class: 'b' }, [icon(IC.info), h('div', null, [h('b', { text: b.label }), h('span', { text: b.effect })])]); })),
          h('div', { class: 'st-facts' }, [
            fact('Universum', pl.universe.series.toLocaleString('de-DE') + ' heute gelistete US-Aktien; ' + pl.universe.rule),
            fact('Regeln', 'Kauf bei Wochenschluss über dem 20-Wochen-Hoch, Verkauf unter dem 10-Wochen-Tief; Ausführung zum Schluss der Folgewoche; max. 20 Positionen'),
            fact('Kosten', '0,25 % je Seite; Kursrendite ohne Dividenden'),
            fact('Festlegung', au.runHistory || ''),
          ])]),
      ])], { kicker: 'Abgelöst durch die interne Prüfung · Version ' + (pl.spec.version || '1.0.0') }));
    }
    main.appendChild(disclaimer(D.signals));
  }
  function mcell(k, v, d) { return h('div', { class: 'mc' }, [h('span', { class: 'k', text: k }), h('strong', { text: v }), h('span', { class: 'd', text: d })]); }
  function fact(k, v) { return h('div', { class: 'f' }, [h('span', { class: 'k', text: k }), h('span', { text: v })]); }

  /* ====================================================== BEISPIEL (REPLAY) */
  function replayTeaser(rp) {
    var e = rp && rp.examples && rp.examples[0];
    if (!e) return null;
    return h('a', { class: 'st-replay-t', href: BASE + 'beispiel/' }, [
      h('div', { class: 'r1' }, [h('span', { class: 'st-tag', 'data-t': 'mute', text: 'Historisches Beispiel' }), h('span', { class: 'm', text: e.symbol + ' · ' + dateShort(e.result.entry.date) + e.result.entry.date.slice(0, 4) })]),
      h('p', { text: 'So lief ein Zyklus unter der älteren Turtle-Regelversion ' + (rp.engine.version || '') + ' ab: Wartet → Bestätigung per Schlusskurs → Aufnahme zur nächsten Eröffnung → Ungültig-Marke → Abgabe. Die laufende Version nimmt im Tagesverlauf an der Zone auf. Echte Kurse, kein aktueller Treffer.' }),
    ]);
  }
  var KIND_LABEL = { CHANNEL_EXIT: 'Abgabe über die Kanalregel', STOP: 'Abgabe an der Ungültig-Marke' };
  function renderReplay(D) {
    var rp = D.replay, S = stratMap(D.registry);
    main.appendChild(h('header', { class: 'st-hero sm' }, [h('div', { class: 'st-kick', text: 'Historisches Beispiel' }), h('h1', { text: 'So läuft ein Modell-Zyklus ab' }), h('p', { class: 'st-lead', text: 'Ein vergangenes Beispiel, an echten Kursen nachgespielt – Schritt für Schritt. Es folgt der älteren Turtle-Regelversion ' + ((rp && rp.engine && rp.engine.version) || '') + ' (Bestätigung per Schlusskurs); die laufende Version nimmt im Tagesverlauf an der Zone auf und unterscheidet sich bei Aufnahme und Abgabe.' })]));
    if (!rp || !rp.examples || !rp.examples.length) { main.appendChild(emptyBox('Kein Beispiel verfügbar', 'Im vorhandenen Kurszeitraum gibt es keinen vollständig abgeschlossenen Zyklus.')); main.appendChild(disclaimer(D.signals)); return; }
    var strat = S[rp.engine.strategyId]; setWorld(strat);
    main.appendChild(h('div', { class: 'st-demo-banner' }, [icon(IC.info), h('div', null, [h('strong', { text: rp.labelText }), h('span', { text: 'Nicht im Protokoll der Musterdepots, in keiner Kennzahl, kein Rat. Auswahl nach fester Regel, nicht nach Ergebnis: ' + rp.selection })])]));
    var tabs = h('div', { class: 'st-chips lens', role: 'tablist' });
    var panel = h('div');
    function show(ex) {
      Array.prototype.forEach.call(tabs.children, function (b) { b.setAttribute('aria-selected', String(b._e === ex)); });
      panel.innerHTML = '';
      var sg = ex.signal, tr = sg.transitions || [];
      var first = tr[0], conf = tr.filter(function (t) { return t.state === 'TRIGGERED'; })[0], ent = tr.filter(function (t) { return t.state === 'ACTIVE' && t.ruleId === 'LC-MODEL-ENTRY'; })[0];
      var ex1 = ex.result.exit, r = ex.result;
      var steps = [
        [first.date, 'Vorbereitet', 'Liquide Aktie nahe dem 20-Tage-Hoch. Geplante Zone ' + num(first.trigger || ex.checks.triggerAtConfirmation) + ', ungültig unter ' + num(first.invalidation) + '.'],
        conf ? [conf.date, 'Zone erreicht', 'Tagesschluss ' + num(ex.checks.confirmationClose) + ' über der Zone ' + num(ex.checks.triggerAtConfirmation) + '. Aufgenommen wird erst am nächsten Morgen.'] : null,
        ent ? [ent.date, 'Aufnahme zur Eröffnung', 'Eröffnung ' + num(ex.checks.entryRawOpen) + ' + ' + num((r.entry.price / ex.checks.entryRawOpen - 1) * 100, 2) + ' % Ausführungsannahme = ' + num(r.entry.price) + '. Ungültig-Marke ' + num(sg.initialStop) + ' (2 × Tagesspanne N darunter).'] : null,
        [ex1.date, KIND_LABEL[ex.kind] || 'Abgabe', (ex.kind === 'STOP' ? (ex.checks.exitBasis === 'OPEN_BELOW_STOP' ? 'Eröffnung unter der Ungültig-Marke – Abgabe zum Eröffnungskurs ' + num(ex1.price) + ' (Gap-Regel).' : 'Ungültig-Marke unterschritten – Abgabe zu ' + num(ex1.price) + '.') : 'Schluss unter dem 10-Tage-Tief → Abgabe zur nächsten Eröffnung ' + num(ex1.price) + '.')],
      ].filter(Boolean);
      panel.appendChild(h('div', { class: 'st-lensblock', style: worldVars(strat) }, [
        h('div', { class: 'r1' }, [phaseBadge('CLOSED'), h('span', { class: 'since', text: KIND_LABEL[ex.kind] })]),
        h('div', { class: 'st-cells' }, [
          h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Aufnahme' }), h('strong', { text: num(r.entry.price) }), h('span', { class: 'd', text: dateShort(r.entry.date) + ' Eröffnung' })]),
          h('div', { class: 'c bad' }, [h('span', { class: 'k', text: 'Ungültig-Marke' }), h('strong', { text: num(sg.initialStop) }), h('span', { class: 'd', text: '2N unter der Aufnahme' })]),
          h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Abgabe' }), h('strong', { text: num(ex1.price) }), h('span', { class: 'd', text: dateShort(ex1.date) })]),
        ]),
        h('div', { class: 'st-next' }, [h('span', { class: 'k', text: 'Ergebnis dieses Beispiels' }), h('p', { text: pct(r.returnBeforeCosts, 1, true) + ' vor Kosten nach ' + r.sessionsHeld + ' Handelstag' + (r.sessionsHeld === 1 ? '' : 'en') + '.' }), h('span', { class: 'r', text: 'Ein Einzelfall – keine Aussage über die Methode.' })]),
      ]));
      panel.appendChild(sec('Ablauf', [h('ol', { class: 'st-flow' }, steps.map(function (x) { return h('li', null, [h('span', { class: 'dt', text: dateDe(x[0]) }), h('div', null, [h('strong', { text: x[1] }), h('span', { text: x[2] })])]); }))]));
      var host = h('div'); panel.appendChild(sec(ex.symbol + ' im Chart', [host], { kicker: 'Echte Tageskurse' }));
      if (window.STChart) STChart.loadBars(ex.chart.shard, ex.symbol).then(function (bars) {
        var a = bars.date.indexOf(ex.window.from), b = bars.date.indexOf(ex.window.to);
        if (a < 0) a = 0; if (b < 0) b = bars.date.length - 1;
        var cut = {}; Object.keys(bars).forEach(function (k) { cut[k] = Array.isArray(bars[k]) ? bars[k].slice(a, b + 1) : bars[k]; });
        var box = h('div', { class: 'st-chartbox' }); host.appendChild(box);
        var markers = [];
        if (sg.confirmation) markers.push({ date: sg.confirmation.date, price: sg.confirmation.close, kind: 'confirm' });
        markers.push({ date: r.entry.date, price: r.entry.price, kind: 'entry' });
        markers.push({ date: ex1.date, price: ex1.price, kind: 'exit' });
        STChart.render(box, { bars: cut, mode: 'candles', window: cut.date.length, overlays: [], levels: [{ id: 'trig', label: 'Zone', value: ex.checks.triggerAtConfirmation, color: 'var(--chart-trigger)' }, { id: 'stop', label: 'Ungültig', value: sg.initialStop, color: 'var(--chart-stop)' }], boxes: [], markers: markers, showVolume: true, title: ex.symbol, status: 'Historisch: ' + dateDe(ex.window.from) + ' – ' + dateDe(ex.window.to) + '. Kein aktueller Treffer.' });
      }).catch(function () { host.appendChild(emptyBox('Chart nicht verfügbar', 'Die Kursdaten konnten nicht geladen werden.')); });
      panel.appendChild(sec('Protokoll', [timeline([{ s: sg, id: rp.engine.strategyId }], S)], { kicker: 'Jeder Zustandswechsel mit Regel und Kurs' }));
    }
    rp.examples.forEach(function (ex) { var b = h('button', { type: 'button', role: 'tab', style: worldVars(strat), onclick: function () { show(ex); } }, [ex.symbol + ' · ' + (ex.kind === 'STOP' ? 'Ungültig-Marke' : 'Kanalregel')]); b._e = ex; tabs.appendChild(b); });
    main.appendChild(tabs); main.appendChild(panel); show(rp.examples[0]);
    main.appendChild(disclaimer(D.signals));
  }

  /* ========================================================== QUELLEN */
  /* VU3: Zahlen zuerst (wie viele Quellen, wie viele von VU im Volltext gelesen), dann je Methode aufklappbar.
     Abrufhinweise und Quellenpolitik stehen in „Daten & Methodik“ - ohne interne Pruefbegriffe. */
  function renderSources(D) {
    var src = D.sources.sources, reg = D.registry;
    main.appendChild(h('header', { class: 'st-hero sm' }, [h('div', { class: 'st-kick', text: 'Quellen' }), h('h1', { text: 'Woher die Regeln stammen' })]));
    var read = src.filter(function (x) { return x.content_retrieved_by_vu; }).length, withUrl = src.filter(function (x) { return x.url; }).length;
    main.appendChild(kpiList([[String(src.length), 'Quellen'], [String(withUrl), 'mit Adresse'], [String(read), 'von Vision Universe im Volltext gelesen']]));
    main.appendChild(sec('Je Methode', reg.strategies.filter(function (s) { return s.sources && s.sources.length; }).map(function (s) {
      return details(stName(s) + ' (' + s.sources.length + ')', [h('ul', { class: 'st-ul' }, s.sources.map(function (sid) { var x = D.srcMap[sid]; if (!x) return h('li', { text: sid }); return h('li', null, [x.url ? h('a', { href: x.url, rel: 'noopener', target: '_blank', text: x.title }) : x.title, ' — ' + x.author + (x.url_verification === 'NO_URL_FOUND' ? ' (ohne Adresse)' : '') + (x.content_retrieved_by_vu ? '' : ' · Inhalt nicht von VU geprüft')]); }))]);
    })));
    var m = /(\d{4}-\d{2}-\d{2})/.exec(D.sources.retrievalNote || '');
    dmAdd('Abruf', (m ? 'Adressen am ' + dateDe(m[1]) + ' über Suchergebnisse mit exaktem Titel bestätigt. ' : '') + 'Ob Vision Universe den Inhalt selbst gelesen hat, steht je Quelle dabei.');
    if (D.sources.policy) dmAdd('Quellenpolitik', D.sources.policy);
    main.appendChild(disclaimer(D.signals));
  }

  /* ================================================ VU HAUSSTRATEGIE */
  var HOUSE_HISTORY = [
    ['Breite Faktor-Depots (HS1)', '12 gleichgewichtete Varianten aus Momentum, Gewinnüberraschung, 52-Wochen-Hoch und niedriger Schwankung, 2016–2021 mit delisteten Titeln und Kosten. Ergebnis: kein Vorteil gegenüber dem S&P 500.'],
    ['Indexnahe Faktorneigung (HS2, HS3)', 'Gewichtung nach Größe mit leichter Faktorneigung, zuletzt nach echter Marktkapitalisierung aus Pflichtmeldungen. Eine Datenprüfung fand vorher drei Datenfehler. Ergebnis im versiegelten Testzeitraum 2022–2026: praktisch gleichauf mit dem Index.'],
    ['Volumenprofil, konzentriert (HS4)', '20 Titel aus den 500 größten US-Firmen mit Aufwärtstrend, Akkumulation im Volumen und starken Quartalszahlen. Das Volumen verbesserte die Auswahl gegenüber derselben Regel ohne Volumen. Der Vorsprung gegenüber dem Index entstand aber vor allem 2024–2026 und ist statistisch nicht belastbar.'],
    ['Gegenprobe 2008–2015', 'Die eingefrorene HS4-Regel lief einmal auf einem Zeitraum, den sie nie gesehen hatte. Ergebnis: nicht bestätigt. Ab dem ersten investierten Monat lag sie hinter dem Index, und dieselbe Regel ohne Volumen schnitt besser ab.'],
    ['Deshalb jetzt: Vorwärtslauf', 'Die Regeln von HS4 sind eingefroren. Ab dem Start wird jede Monatsentscheidung vor der Umsetzung mit Zeitstempel veröffentlicht. Erst dieser Verlauf zeigt, wie die Regel im Vergleich zum S&P 500 läuft.'],
  ];
  function renderHouse(D) {
    var L = D.house;
    main.appendChild(h('header', { class: 'st-hero sm' }, [
      h('div', { class: 'st-kick', text: 'Vision Universe · eigene Strategie' }),
      h('h1', { text: 'VU Hausstrategie' }),
      h('p', { class: 'st-lead', text: 'Unsere eigene Strategie aus Kursen, Volumenprofil und Quartalszahlen. Die Regeln sind eingefroren; jede Entscheidung wird vor der Umsetzung mit Zeitstempel festgehalten.' }),
    ]));
    main.appendChild(h('div', { class: 'st-evbanner', 'data-t': 'warn' }, [
      h('div', { class: 'h' }, [h('span', { class: 'k', text: 'Stand der Evidenz' }), h('span', { class: 'st-tag', 'data-t': 'warn', text: 'Beobachtungsdepot' })]),
      h('p', { class: 'res', text: 'Historisch ist kein belastbarer Vorteil gegenüber dem S&P 500 belegt. Das Depot läuft als Vorwärtsbeobachtung: Es zeigt ab dem Start, was die Regeln tatsächlich tun – ohne Rückrechnung und ohne nachträgliche Anpassung.' }),
      h('p', { class: 'np', text: 'Regelbasierte Modellbeobachtung. Keine Anlageberatung, keine Kauf- oder Verkaufsempfehlung.' }),
    ]));
    if (!L || !L.decisions || !L.decisions.length) {
      main.appendChild(sec('Modelldepot', [emptyBox('Start steht bevor', 'Die erste Entscheidung wird gerade festgeschrieben. Danach erscheinen hier die 20 Titel des Depots.')], { kicker: 'Vorwärtslauf' }));
    } else {
      var cur = L.current || {}, last = L.decisions[L.decisions.length - 1];
      var kids = [h('div', { class: 'st-mphead' }, [
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Titel' }), h('strong', { text: String((cur.holdings || []).length) })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Gewicht je Titel' }), h('strong', { text: cur.holdings && cur.holdings.length ? pct(1 / cur.holdings.length, 0) : '–' })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Entschieden am' }), h('strong', { text: dateDe(cur.date) })]),
        h('div', { class: 'c' }, [h('span', { class: 'k', text: 'Nächste Entscheidung' }), h('strong', { text: dateDe(L.nextDecision) })]),
      ])];
      kids.push(h('ul', { class: 'st-mplist st-grid3' }, (cur.holdings || []).map(function (x) {
        return h('li', null, [h('a', { href: '/aktie/#/' + encodeURIComponent(x.ticker), 'data-vu-stock': x.ticker, 'data-vu-stock-name': x.ticker }, [
          h('div', { class: 'r1' }, [h('strong', { text: x.ticker }), h('span', { class: 'w', text: pct(x.weight, 1) })]),
          h('div', { class: 'r2', text: (last.buys || []).indexOf(x.ticker) >= 0 ? 'neu aufgenommen am ' + dateDe(last.date) : 'gehalten' }),
        ])]);
      })));
      kids.push(h('p', { class: 'st-hint', text: 'Umsetzung zur Eröffnung am ' + (last.executeOn ? dateDe(last.executeOn) : 'nächsten Handelstag') + '. Live seit ' + dateDe(L.liveSince) + '. Veröffentlicht werden Titel und Zielgewichte, keine Kurse und keine Renditen.' }));
      main.appendChild(sec('Modelldepot', kids, { kicker: 'Aktuelle Zusammensetzung' }));
      main.appendChild(sec('Protokoll', [h('ul', { class: 'st-ul' }, L.decisions.slice().reverse().map(function (d) {
        return h('li', { text: dateDe(d.date) + (d.kind === 'START' ? ' · Start' : ' · Monatsende') + ' · Aufnahme (Musterdepot): ' + ((d.buys || []).join(', ') || '–') + ' · Abgabe (Musterdepot): ' + ((d.sells || []).join(', ') || '–') + ' · festgeschrieben ' + dateDe(d.decidedAt) });
      }))], { kicker: 'Jede Entscheidung mit Zeitstempel' }));
    }
    main.appendChild(sec('Regeln', [h('ol', { class: 'st-chain' }, ((L && L.rules) || []).map(function (r) { return h('li', null, [h('p', { text: r })]); })),
      h('p', { class: 'st-hint', text: 'Die Regeln sind mit Prüfsummen eingefroren. Jede Änderung wäre eine neue Strategie mit neuem Start.' })], { kicker: 'Fest und vollständig' }));
    main.appendChild(sec('Wie wir hierhin gekommen sind', [h('ol', { class: 'st-chain' }, HOUSE_HISTORY.map(function (x) { return h('li', null, [h('div', { class: 'h' }, [h('strong', { text: x[0] })]), h('p', { text: x[1] })]); })),
      h('p', { class: 'st-hint', text: 'Alle Tests mit echten Kursen inklusive später delisteter Aktien, Dividenden und Handelskosten; jede Versuchsreihe vor dem Lauf festgelegt. Kennzahlen werden erst veröffentlicht, wenn die Rechte an abgeleiteten Kennzahlen geklärt sind.' })], { kicker: 'Ehrliche Prüfgeschichte' }));
    main.appendChild(disclaimer(D.signals));
  }
  function houseCard() {
    return h('a', { class: 'st-cmp', href: BASE + 'hausstrategie/', style: { '--w': 'var(--st-accent)' } }, [
      h('div', { class: 'top' }, [h('div', null, [h('h3', { text: 'VU Hausstrategie' }), h('div', { class: 'who', text: 'Vision Universe · eigene Strategie' })])]),
      h('dl', null, [h('dt', { text: 'Sucht' }), h('dd', { text: 'Große US-Firmen im Aufwärtstrend mit Kaufdruck im Volumen und starken Quartalszahlen.' }),
        h('dt', { text: 'Evidenz' }), h('dd', { text: 'Beobachtungsdepot – historisch kein belegter Vorteil, Nachweis per Vorwärtslauf.' })]),
    ]);
  }

  /* Supertrader 8.0: quellentreue Research-Kandidaten (Start, Methoden, Aktienseite). Modul und Styles werden erst hier
     nachgeladen; ein Fehler darin laesst die bestehende Seite unberuehrt. regulär seit der Owner-Freigabe vom 29.10.2026 (zuvor Beta)
     (kontrollierter Livegang der Oberflaeche): fuer alle sichtbar, ohne Vorschau-Schalter. Kandidaten erscheinen nur,
     wenn der freigegebene Datenlauf sie unter supertrader/data/sf-candidates/ veroeffentlicht hat; sonst zeigt das
     Modul einen gekennzeichneten Leerzustand. */
  function mountResearch() {
    if (['home', 'strategies', 'stock'].indexOf(page) < 0) return;
    loadCss(BASE + 'assets/sf-research.css').catch(function () {});
    (window.STResearch ? Promise.resolve() : loadScript(BASE + 'assets/sf-research.js')).then(function () {
      if (window.STResearch) window.STResearch.mount(page, main, { symbol: SYM });
    }).catch(function () {});
  }

  /* ============================================================= BOOT */
  var NEED = { home: ['registry', 'signals', 'market', 'pilot', 'replay', 'trend52'], strategies: ['registry', 'signals', 'market', 'pilot', 'trend52'], strategy: ['registry', 'signals', 'market', 'pilot', 'sources', 'backtests', 'portfolio', 'trend52'], signals: ['registry', 'signals', 'market'], stock: ['registry', 'signals', 'market', 'trend52'], backtests: ['registry', 'signals', 'market', 'backtests', 'pilot'], replay: ['registry', 'signals', 'market', 'replay'], sources: ['registry', 'signals', 'market', 'sources'], house: ['registry', 'signals', 'market', 'house'] };
  var FILE = { registry: 'registry.json', signals: 'signals.json', market: 'market.json', backtests: 'backtests.json', pilot: 'pilot-backtest.json', replay: 'replay.json', sources: 'sources.json', portfolio: 'portfolio.json', trend52: 'trend52.json', house: 'ledger/VU_HOUSE_HS4_V03.json' };
  var need = NEED[page] || NEED.home;
  /* Signale nur so weit laden, wie die Seite sie braucht (vorher 3,3 MB auf
     jeder Seite): Aktienseite ihren Ausschnitt, Signalliste alles, der Rest
     signals-core.json. Welche Ausschnitte existieren, sagt build.json
     (slices); ohne diese Angabe (alter Datenstand) oder fuer ein Symbol ohne
     Ausschnitt laedt die Seite direkt die vollstaendige Datei - ohne
     vergebliche Anfrage. */
  var SYM = (body.getAttribute('data-symbol') || new URLSearchParams(location.search).get('s') || '').toUpperCase();
  var BUILD = null;
  function build() { return BUILD || (BUILD = getJSON('build.json').catch(function () { return null; })); }
  function load(k) {
    /* Regeltexte braucht nur die Strategie-Detailseite. */
    if (k === 'registry') return build().then(function (b) { return page !== 'strategy' && b && b.slices && b.slices.registry
      ? getJSON('registry-core.json').catch(function () { return getJSON(FILE.registry); }) : getJSON(FILE.registry); });
    /* Treffer (page signals): die neue Ansicht liest nur open, partialChecks, counts und asOf - alles in signals-core.json
       (126 KB statt 1,1 MB uebers Netz, 15 MB roh; 17.12.2026). Nur die bisherige Ansicht laedt die volle Datei nach. */
    if (k !== 'signals') return getJSON(FILE[k]);
    return build().then(function (b) {
      var sl = b && b.slices, part = null;
      if (sl && page === 'stock') part = (sl.stock || []).indexOf(SYM) >= 0 ? 'stock/' + SYM + '.json' : null;
      else if (sl) part = 'signals-core.json';
      if (!part) return getJSON(FILE.signals);
      return getJSON(part).then(function (s) {
        if (page === 'stock') { s.asOf = b.asOf; s.inputsGeneratedAt = b.inputsGeneratedAt; }
        return s;
      }).catch(function () { return getJSON(FILE.signals); });
    });
  }
  /* Redesign 2027: gemeinsame Bausteine (assets/vu-ui.*, assets/vu-chart.js) und das Seitenmodul st-redesign.js.
     Laedt parallel zu den Daten; ein Fehler laesst die bisherige Oberflaeche stehen. */
  var UI = Promise.all([loadCss('/assets/vu-ui.css?v=vu-ui-1.4.0'), loadCss(BASE + 'assets/st-redesign.css'), loadScript('/assets/vu-ui.js?v=vu-ui-1.4.0'), loadScript('/assets/vu-chart.js')]).then(function () {
    if (window.VUUI && window.VUUI.bindIntent) window.VUUI.bindIntent(function (url) { if (url.origin !== location.origin) return null; var m = /^\/supertrader\/stock\/([A-Z0-9.-]{1,12})\/$/.exec(url.pathname); return m && m[1]; }, function (ticker) { return build().then(function (b) { return b && b.slices && (b.slices.stock || []).indexOf(ticker) >= 0 ? getJSON('stock/' + ticker + '.json') : null; }); });
    /* Ein Name je Methode und die eine Ablauf-Leiste (Konzept „Das Rezept eines Profis“, Folien K1/K3) vor dem Seitenmodul. */
    return Promise.all([loadScript(BASE + 'assets/st-names.js'), loadScript(BASE + 'assets/st-flow.js')]).catch(function () {}).then(function () { return loadScript(BASE + 'assets/st-redesign.js'); });
  }).catch(function () { return null; });
  /* Helfer der bisherigen Oberflaeche fuer das Redesign-Modul. legacy(host, D) zeichnet die bisherige Ansicht der Seite in host. */
  function redesignContext() {
    PROVLAB = (APP && APP.registry && APP.registry.provenanceClasses) || {};
    return { main: main, page: page, SYM: SYM, BASE: BASE, getJSON: getJSON, loadScript: loadScript, loadCss: loadCss, disclaimer: disclaimer, dmAdd: dmAdd,
      ruleText: ruleText, closedCount: closedCount, stratMap: stratMap, rulesBlock: rulesBlock, fidelityList: fidelityList, assessments: assessments, ruleCardList: ruleCardList,
      trend52For: trend52For, noRun: noRun, dist: dist, sortSignals: sortSignals, shortWhy: shortWhy, stockKit: stockKit, stratUrl: stratUrl, HOUSE_HISTORY: HOUSE_HISTORY,
      legacy: function (host, D) {
        var keep = main; main = host;
        try { PROVLAB = (D.registry && D.registry.provenanceClasses) || {}; ({ strategy: renderStrategy }[page] || renderHome)(D); } finally { main = keep; }
      } };
  }
  function fullPageData() {
    return Promise.all(need.map(function (k) { return load(k).catch(function (e) { if (k === 'pilot' || k === 'replay' || k === 'portfolio' || k === 'trend52' || k === 'house') return null; throw e; }); }));
  }
  function homePageData() {
    return UI.then(function () {
      if (!(window.STRedesign && window.STRedesign.render.home) || !document.querySelector('meta[name="vu-st-home-view"]')) return fullPageData();
      // ST01 consumes the existing header/count fields, never per-signal rows.
      // Old/raw releases retain their canonical full-data fallback.
      return Promise.all([getJSON('home-view.json').then(function (view) {
        if (!view || view.deliveryView !== 'st-home-view-1' || !view.counts) throw new Error('HOME_VIEW_CONTRACT');
        return view;
      }).catch(function () { return load('signals'); }), load('market')]).then(function (values) {
        return {compact: {signals: values[0], market: values[1]}};
      });
    });
  }
  (page === 'home' ? homePageData() : fullPageData()).then(function (res) {
    var D = res.compact || {}; if (!res.compact) need.forEach(function (k, i) { D[k] = res[i]; });
    D.srcMap = D.sources ? byId(D.sources.sources, 'source_id') : {};
    if (D.registry) D.registry.strategies.forEach(function (x) { if (x.pending_semantics === 'WATCHLIST' && !isResearchS(x)) WATCH[x.strategy_id] = x.watchlist_label || 'Beobachtung'; if (isResearchS(x)) RESEARCH[x.strategy_id] = true; }); if (D.registry) HAS_CURRENT = D.registry.strategies.some(function (x) { return x.mode === 'LIVE' && !isResearchS(x); });
    APP = D;
    return UI.then(function () {
      /* Owner-Entscheidung 07.11.2026: Anbieternamen (z. B. TraderFox) nur auf der Quellenseite; sonst neutral dargestellt. */
      if (page !== 'sources' && window.VUUI && window.VUUI.neutralSources) { Object.keys(D).forEach(function (k) { D[k] = window.VUUI.neutralSources(D[k]); }); D.srcMap = D.sources ? byId(D.sources.sources, 'source_id') : {}; }
      /* Konzept „Das Rezept eines Profis“, Folie SX08: Wortwahl auch in Erläuterungen aus dem Datenstand. */
      ['replay', 'backtests'].forEach(function (k) { if (D[k]) D[k] = wordingDeep(D[k]); });
      if (D.registry) D.registry.strategies.forEach(function (x) { if (x.evidence) x.evidence = wordingDeep(x.evidence); if (x.tagline) x.tagline = wording(x.tagline); if (x.fidelity && x.fidelity.statusPlain) x.fidelity.statusPlain = wording(x.fidelity.statusPlain); });
      main.innerHTML = '';
      /* Redesign 2027 (ST01–ST08) und App-Konzept 2: neue Oberflaeche, sofern ihr Modul geladen ist (auch das historische
         Beispiel, render.replay). Die Kandidatenliste einer Methode (?sf=) zeichnet sf-research.js mit denselben Bausteinen
         (STRedesign.kit); fehlt das Modul, bleibt jeweils die bisherige Oberflaeche. */
      var R = window.STRedesign && window.STRedesign.render[page];
      if (R && !(page === 'strategies' && new URLSearchParams(location.search).get('sf'))) {
        if (window.VUNavigation) window.VUNavigation.dock(page === 'stock' ? { active: null } : {});
        R(D, redesignContext());
        return;
      }
      /* Aktienseite: die neue Ansicht braucht portfolio.json nicht (194 KB, kostete den Kurs im Kopf Zeit); nur die
         bisherige Ansicht (lensBlock/portfolioCell) liest es und laedt es deshalb erst hier nach. */
      return (page === 'stock' && !('portfolio' in D) ? load('portfolio').catch(function () { return null; }).then(function (p) {
        D.portfolio = p && window.VUUI && window.VUUI.neutralSources ? window.VUUI.neutralSources(p) : p;
      }) : page === 'signals' && D.signals && D.signals.slice === 'core' ? getJSON(FILE.signals).then(function (full) {
        D.signals = window.VUUI && window.VUUI.neutralSources ? window.VUUI.neutralSources(full) : full;
      }).catch(function () { return null; }) : Promise.resolve()).then(function () {
        chrome();
        ({ home: renderHome, strategies: renderStrategies, strategy: renderStrategy, signals: renderSignals, stock: renderStock, backtests: renderBacktests, replay: renderReplay, sources: renderSources, house: renderHouse }[page] || renderHome)(D);
        mountResearch();
      });
    });
  }).catch(function (e) {
    main.innerHTML = '';
    main.appendChild(emptyBox('Supertrader konnte nicht geladen werden', 'Die Daten sind gerade nicht erreichbar (' + (e && e.message) + '). Bitte später erneut versuchen.'));
  });
})();
