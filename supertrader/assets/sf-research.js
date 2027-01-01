/* Vision Universe® — Supertrader: quellentreue Research-Kandidaten (Supertrader 8.0)
   Wird von supertrader.js bei Bedarf nachgeladen (Start, Methoden, Aktienseite). Liest ausschließlich
   /supertrader/data/sf-candidates/ (summary.json, strategy/<Cxx>.json, ticker/<shard>.json) und für den Chart die
   kanonischen Kursartefakte über STChart. Der Browser rechnet keine Stufe und keinen Plan nach: er zeigt, was im
   Datensatz steht. Stufen: Chart-Kandidat, bestätigtes Research-Setup, modellierter Handelsablauf. Die höchste Stufe
   ist für alle 13 Methoden gesperrt. Keine Empfehlungen, keine Orders.
   Die Kandidatenliste einer Methode (?sf=Cxx, mountStrategy) folgt dem „App-Konzept 2“ (Owner-Freigabe 14.11.2026):
   Kacheln und Fenster aus assets/vu-ui.js und st-redesign.js (STRedesign.kit); Start, Methodenliste und Aktienseite
   dieses Moduls sind nur noch der Rückfall, wenn st-redesign.js nicht lädt. */
(function () {
  'use strict';
  var DATA = '/supertrader/data/sf-candidates/';
  var STAGES = ['CHART_CANDIDATE', 'CONFIRMED_RESEARCH_SETUP', 'MODELED_TRADE_PLAN'];
  /* Stufen als Urteil (C08) mit den Alltagsnamen der Folie ST-Z (gleich STAGE_TXT in st-redesign.js). */
  var VERDICT_OF = { CHART_CANDIDATE: ['none', 'Muster erkannt'], CONFIRMED_RESEARCH_SETUP: ['mid', 'Regel erfüllt'], MODELED_TRADE_PLAN: ['strong', 'Plan fertig'] };
  var STAGE_TXT = {
    CHART_CANDIDATE: ['Muster erkannt', 'chart', 'Ein Chartmuster der Methode ist erkannt. Ein vollständiges Setup ist damit nicht bestätigt.', 1],
    CONFIRMED_RESEARCH_SETUP: ['Regel erfüllt', 'setup', 'Alle mechanischen Setup-Regeln der Methode sind am Stichtag erfüllt. Ermessensfragen bleiben offen.', 2],
    MODELED_TRADE_PLAN: ['Plan fertig', 'model', 'Ein Forschungsmodell legt zusätzlich die Zone und die Ungültig-Marke laut Methode fest. Keine Order, kein Rat.', 3],
  };
  var LOCKED = ['Geprüfte Handelsfreigabe', 'Für alle 13 Methoden gesperrt: keine Zertifizierung, keine Freigabe, kein Live-Betrieb.', 4];
  /* Stufennamen kommen aus den Daten (catalog.mjs#STAGE_LABELS, Owner-Entscheidung O-3); die Werte oben sind nur Rückfall */
  function adoptStageLabels(sum) {
    var L = sum && sum.stageLabels; if (!L) return;
    /* Die Namen sind die Wörter der einen Ablauf-Leiste (Folie K1, st-flow.js); Kurztext und Schritt kommen aus den Daten. */
    STAGES.forEach(function (k) { if (L[k]) { STAGE_TXT[k][2] = L[k].short; STAGE_TXT[k][3] = L[k].step; } STAGE_TXT[k][0] = VERDICT_OF[k][1]; });
    if (L.VALIDATED_TRADE_SIGNAL) LOCKED = [L.VALIDATED_TRADE_SIGNAL.name, L.VALIDATED_TRADE_SIGNAL.short, L.VALIDATED_TRADE_SIGNAL.step];
  }
  var DISCLAIMER = 'Research-Ergebnisse regelbasierter Modelle. Keine Anlageberatung, keine Kauf- oder Verkaufsempfehlung, keine Aussage zur Handelbarkeit.';
  var WHY_TXT = {
    STRATEGY_CEILING: 'Die Methode ist derzeit höchstens bis zu dieser Stufe freigegeben',
    SETUP_RULE_NOT_MET: 'Mechanische Regel nicht erfüllt',
    PLAN_NOT_MODELLED: 'Kein modellierter Ablauf',
    NO_MECHANICAL_SETUP_RULE_IN_CONTRACT: 'Die Methode hat keine mechanische Setup-Regel – nur Chart-Kandidaten',
    DATA_QUARANTINE_V4_D1: 'Auffällige Kurssprünge im Rückblick (Quarantäne)',
    DATA_QUARANTINE_LOOKBACK_COVERAGE: 'Rückblick der Kursdaten nicht vollständig prüfbar',
    DATA_SESSIONS: 'Fehlende Handelstage in der Kursreihe',
    DATA_LIQUIDITY_RESEARCH_UNIVERSE: 'Unter der Liquiditätsgrenze des Forschungsuniversums',
    DATA_IDENTITY_INSTRUMENT_TYPE: 'Instrument nicht im Security Master bestätigt',
    DATA_IDENTITY_SEC_BLANK_CHECK: 'Mantelgesellschaft laut SIC-Branchencode: Kursmuster ohne Aussagekraft',
    DATA_IDENTITY_LISTING_CONTINUITY: 'Reihe nach Listing-Unterbrechung neu begonnen',
    DATA_ADJUSTMENT: 'Abgleich der Corporate Actions unbekannt',
    DATA_IDENTITY_ACTIVE: 'Listing-Status nicht bestätigt',
    DATA_CALENDAR_COVERAGE: 'Handelskalender deckt den Zeitraum nicht ab',
    RULE_READING_PENDING_OWNER_DECISION: 'Lesart einer Regel noch nicht freigegeben',
  };
  var BLOCK_TXT = {
    QUARANTINE_SESSION_IN_LOOKBACK: 'Kurssprung im Rückblick (Quarantäne)', DATA_BLOCKED_SETUP_RULE: 'Setup-Regel ohne Daten nicht prüfbar', DATA_BLOCKED_EXECUTION_RULE: 'Regel für Ungültig-Marke oder Abgabe ohne Daten',
    PRIMARY_STATE_BLOCKED: 'Methode in der Quelle unvollständig', LIFECYCLE_INCOMPLETE: 'Handelsablauf der Quelle unvollständig', NOT_MEASURABLE: 'historisch nicht messbar',
    EXECUTION_NOT_PIT: 'Ausführung nicht zeitpunktgenau belegt', NOT_REPRODUCIBLE: 'nicht reproduzierbar belegt', OPEN_DISCRETIONARY_RULE: 'Ermessensregeln offen',
    CERTIFICATION_CRITERION_FAILED: 'Zertifizierungskriterien offen', NOT_CERTIFICATION_CANDIDATE: 'kein Zertifizierungskandidat', OWNER_APPROVAL_MISSING: 'keine Freigabe des Eigentümers',
    PAPER_VALIDATION_NOT_EVALUATED: 'Vorwärtstest nicht ausgewertet', LIVE_NOT_APPROVED: 'nicht für den Live-Betrieb freigegeben', CONTRACT_LOCK: 'oberste Stufe im Vertrag gesperrt',
  };
  var PLAN_BLOCK_TXT = {
    TURTLE_ENTRY_IS_INTRADAY_ON_ASOF_NOT_MODELLED_FOR_NEXT_SESSION: 'Die Zone der Quelle liegt intraday am Stichtag; für die Folgesitzung ist kein Ablauf freigegeben.',
    NO_SETUP_PROXY_BREAKOUT_AT_ASOF: 'Kein Ausbruch aus der Konsolidierung am Stichtag.',
    MANUAL_REVIEW_SETUP: 'Korrektur über 10 %: VCP-Charakter muss geprüft werden.',
    CONTEXT_PROXY_MA50_NOT_MET: 'Schluss vor dem Gap nicht über der 50-Tage-Linie.',
    NOT_ALL_TIME_HIGH_LONG_HISTORY: 'Kein Allzeithoch in der langen Kurshistorie.',
    ALREADY_ABOVE_PIVOT: 'Schluss bereits über dem Pivot.',
    PLANNED_LOSS_ABOVE_10PCT: 'Abstand zur Ungültig-Marke laut Methode über 10 %.',
    OUTSIDE_RESEARCH_UNIVERSE: 'Außerhalb des Forschungsuniversums.',
    VOLUME_BELOW_STANDARD_EXCEPTION_REVIEW: 'Volumen unter dem 1,5-fachen Durchschnitt.',
    KK_MOMENTUM_BELOW_P98_INTERPRETATION: 'Momentum unter dem 98. Perzentil (Modell-Interpretation, keine Originalregel); deshalb kein modellierter Ablauf.',
    GAP_VOLUME_WINDOW_UNAVAILABLE_REVIEW: 'Volumen rund um das Gap nicht vollständig prüfbar.',
    ATH_NOT_VERIFIABLE_WITHOUT_LONG_DAILY_HIGHS: 'Allzeithoch ohne lange Tageshochs nicht belegbar.',
  };
  var DQ_TXT = {
    QUARANTINE_V4_D1: 'Kurssprung im Rückblick', QUARANTINE_LOOKBACK_COVERAGE: 'Rückblick unvollständig', SESSIONS: 'Handelstage fehlen',
    LIQUIDITY_RESEARCH_UNIVERSE: 'geringe Liquidität', IDENTITY_SEC_BLANK_CHECK: 'Mantelgesellschaft (Pflichtmeldungen)', IDENTITY_SPAC_NAME_HINT: 'Name deutet auf Mantelgesellschaft (unsicher)', IDENTITY_ADR_LISTING: 'ADR-Listing',
    IDENTITY_INSTRUMENT_TYPE: 'Identität offen', IDENTITY_LISTING_CONTINUITY: 'Listing-Unterbrechung', ADJUSTMENT: 'Adjustierung offen',
  };

  /* ------------------------------------------------------------ Helfer */
  function h(tag, attrs, kids) {
    var e = document.createElement(tag);
    if (attrs) for (var k in attrs) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === 'text') e.textContent = v;
      else if (k === 'html') e.innerHTML = v;
      else if (k.slice(0, 2) === 'on') e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? '' : v);
    }
    (kids || []).forEach(function (c) { if (c === null || c === undefined || c === false) return; e.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return e;
  }
  // Chartstruktur unterhalb des modellierten Ablaufs (records.mjs#STRUCTURE_MARK): beschreibende Marken, nie Einstieg oder Stop
  var STRUCT_TXT = { BOX_TOP: 'Box-Obergrenze', CONSOLIDATION_10_LEVEL: 'Konsolidierungshoch (10 Tage)', GAP_DAY_LOW: 'Gap-Tief' };
  // nur belegte Strukturarten; die Engine-Marke eines modellierten Ablaufs (Einstieg) ist keine Chartstruktur
  function structOf(p) { return p && fin(p.level) && STRUCT_TXT[p.kind] ? p : null; }
  var cache = {};
  /* Wortwahl (Konzept „Das Rezept eines Profis“, Folie SX08) für Erläuterungen aus dem Datenstand (Felder short, plain, note).
     Regeltexte (Schlüssel = Regel-ID) sind Zitate der Methode und bleiben wörtlich. */
  var WORDING = [[/hypothetische Einstiegs- und Stop-Marken/g, 'die Zone und die Ungültig-Marke laut Methode'], [/keine Empfehlung/g, 'kein Rat'], [/kein bestätigter Stop/g, 'keine bestätigte Ungültig-Marke'],
    [/Kein Stop in der Quelle/g, 'Keine Ungültig-Marke in der Quelle'], [/Leihbarkeit oder Einstieg/g, 'Leihbarkeit oder Aufnahme'], [/Einstiegsmarke/g, 'Zone laut Methode'], [/Einstieg der Quelle/g, 'Zone der Quelle'],
    [/\bEinstieg\b/g, 'Aufnahme'], [/\bAusstieg\b/g, 'Abgabe'], [/\bStop\b/g, 'Ungültig-Marke']];
  var WORDED = { short: 1, plain: 1, note: 1, statusPlain: 1, reason: 1, text: 1, limits: 1, recognises: 1 };
  function worded(o, k) {
    if (typeof o === 'string') { if (!WORDED[k]) return o; var x = o; WORDING.forEach(function (w) { x = x.replace(w[0], w[1]); }); return x; }
    if (Array.isArray(o)) return o.map(function (v) { return worded(v, k); });
    if (o && typeof o === 'object') { var r = {}; Object.keys(o).forEach(function (j) { r[j] = worded(o[j], j); }); return r; }
    return o;
  }
  function getJSON(rel) { if (!cache[rel]) cache[rel] = fetch(DATA + rel, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }).then(function (j) { return worded(j, ''); }); return cache[rel]; }
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function num(v, d) { if (!fin(v)) return '–'; return Number(v).toLocaleString('de-DE', { minimumFractionDigits: d === undefined ? 2 : d, maximumFractionDigits: d === undefined ? 2 : d }); }
  function usd(v) { return fin(v) ? num(v) + ' $' : '–'; }
  function pct(v, d, signed) { if (!fin(v)) return '–'; var s = num(v * 100, d === undefined ? 1 : d) + ' %'; return signed && v > 0 ? '+' + s : s; }
  function times(v) { return fin(v) ? num(v, 1) + '×' : '–'; }
  function dateDe(d) { if (!d) return '–'; var p = String(d).slice(0, 10).split('-'); return p[2] + '.' + p[1] + '.' + p[0]; }
  function icon(path) { var i = h('span', { class: 'st-ic', 'aria-hidden': 'true' }); i.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + path + '</svg>'; return i; }
  var IC = { check: '<path d="M5 12l5 5 9-10"/>', x: '<path d="M6 6l12 12M18 6L6 18"/>', open: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l2.5 2"/>', lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>', arrow: '<path d="M9 6l6 6-6 6"/>', alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>' };
  function stageBadge(st) { var t = STAGE_TXT[st] || [st, 'chart']; return h('span', { class: 'sf-stage', 'data-s': t[1], text: t[0] }); }
  function stockUrl(sym) { return '/supertrader/stock/?s=' + encodeURIComponent(sym) + '#sf'; }
  function stratUrl(cid) { return '/supertrader/strategies/?sf=' + encodeURIComponent(cid); }
  function ruleText(L, id) { return (L && L[id]) || 'Regel der Methode'; }
  function sec(title, kids, opts) {
    opts = opts || {};
    return h('section', { class: 'st-sec vu-sec sf-sec', id: opts.id || null }, [h('div', { class: 'st-sec-h vu-sec-head' }, [h('div', null, [opts.kicker ? h('div', { class: 'st-kick vu-eyebrow', text: opts.kicker }) : null, h('h2', { class: 'vu-sec-title', text: title })]), opts.more || null])].concat(kids));
  }
  function moreBox(summary, kids) { return h('details', { class: 'vu-more st-vmore sf-more' }, [h('summary', { text: summary }), h('div', { class: 'vu-more-body' }, kids)]); }
  function kpis(list) { return h('ul', { class: 'vu-kpis st-vkpis sf-kpis' }, list.map(function (k) { return h('li', { class: 'vu-kpi' }, [h('span', { class: 'vu-kpi-label', text: k[1] }), h('strong', { class: 'vu-kpi-value', text: k[0] }), k[2] ? h('span', { class: 'vu-kpi-sub', text: k[2] }) : null]); })); }
  function empty(title, text) { return h('div', { class: 'st-emptybox sf-empty' }, [h('strong', { text: title }), h('p', { text: text })]); }
  function unavailable() {
    return empty('Research-Kandidaten folgen', 'Für die quellentreuen Methoden liegt noch kein veröffentlichter Datenlauf vor. Sobald er vorliegt, erscheinen hier die erkannten Aktien mit ihrem Datenstand.');
  }
  function stagesLegend() {
    return h('ul', { class: 'sf-legend' }, STAGES.map(function (s) { return h('li', null, [h('span', { class: 'sf-step', text: String(STAGE_TXT[s][3]) }), h('div', null, [stageBadge(s), h('span', { text: STAGE_TXT[s][2] })])]); })
      .concat([h('li', null, [h('span', { class: 'sf-step', 'data-s': 'locked', text: String(LOCKED[2]) }), h('div', null, [h('span', { class: 'sf-stage', 'data-s': 'locked' }, [icon(IC.lock), LOCKED[0]]), h('span', { text: LOCKED[1] })])])]));
  }
  /* Grenzen der Methode (O-4): bei Chart-Modellen und übersetzten Quellen deutlich, sonst dezent */
  var STRONG_LIMITS = { C09: true, C10: true };
  /* Live: alle 13 Methoden (Owner 28.11.2026); bis dahin V1 = Top 5, die übrigen „in Forschung“ */
  var V1_TOP5 = { C01: true, C02: true, C03: true, C04: true, C05: true, C06: true, C07: true, C08: true, C09: true, C10: true, C11: true, C12: true, C13: true };
  /* Strang H: catalog.mjs kann historicalTest {status:'TESTED', label} je Methode liefern; dann „Getestet · <label>“, sonst wie bisher. */
  function tested(s) { var t = s && s.historicalTest; return t && t.status === 'TESTED' ? t : null; }
  function v1Tag(s) {
    var t = tested(s);
    if (t) return h('span', { class: 'st-tag', 'data-t': 'info', text: 'Getestet · ' + (t.label || 'Forschung, nicht zertifiziert') });
    return V1_TOP5[s.candidateId] ? h('span', { class: 'st-tag', 'data-t': 'info', text: 'Live' }) : h('span', { class: 'st-tag', text: 'In Forschung' });
  }
  function v1First(list) { return list.slice().sort(function (a, b) { return (V1_TOP5[b.candidateId] ? 1 : 0) - (V1_TOP5[a.candidateId] ? 1 : 0); }); }
  function limitsLine(s, force) {
    if (!s || !s.limits || !s.limits.length) return null;
    var strong = force || STRONG_LIMITS[s.candidateId];
    return h('ul', { class: 'sf-limits', 'data-strong': strong ? 'true' : null, 'aria-label': 'Grenzen der Methode' }, s.limits.map(function (t) { return h('li', null, [icon(IC.alert), h('span', { text: t })]); }));
  }
  /* Datenherkunft und Aktualität: woher die Kandidaten stammen, welcher Stand, welche Prüfsumme */
  function provenance(sum) { return moreBox('Datenherkunft und Aktualität', [provRows(sum)]); }
  function provRows(sum) {
    var v = sum.versions || {}, dq = sum.dataQuality || {}, inp = sum.inputs || {};
    var rows = [
      ['Datenstand', dateDe(sum.asOf) + ' (Tagesschluss US) · nächste Sitzung ' + dateDe(sum.nextSession)],
      ['Kurse', 'Kursdatenanbieter (Quellen: /infos/#quellen) · split-adjustierte Tagesschlusskurse der Vision-Universe-Dateninfrastruktur (keine neuen Abrufe)'],
      ['Universum', num(dq.securities, 0) + ' Aktien mit Tagesreihe · ' + num(dq.FAIL, 0) + ' wegen Datenqualität nicht bewertet'],
      ['Regeln', 'Bestehende quellentreue Research-Engines, Referenzkonfiguration; Stufen nach dem Produktvertrag 7.0'],
      ['Prüfsumme der Eingaben', String(inp.inputsSha256 || '').slice(0, 12)],
    ];
    return h('dl', { class: 'sf-prov' }, [].concat.apply([], rows.map(function (r) { return [h('dt', { text: r[0] }), h('dd', { text: r[1] })]; })));
  }
  /* Research-Kennzeichnung mit Datenstand (reguläres Produkt seit der Owner-Freigabe vom 29.10.2026, ohne Beta). Ein älterer Stand darf nie als heutiger Hinweis erscheinen: liegt die auf den
     Stand folgende Sitzung bereits zurück (UTC-Datum nach nextSession), sagt die Zeile ausdrücklich „nicht aktuell“. */
  function stale(sum) { return !!(sum && sum.nextSession && new Date().toISOString().slice(0, 10) > String(sum.nextSession).slice(0, 10)); }
  function previewBanner(sum) {
    var old = stale(sum);
    return h('p', { class: 'sf-preview', role: 'note', 'data-stale': old ? 'true' : null }, [icon(old ? IC.alert : IC.lock),
      'Research, keine Empfehlung' + (sum ? ' · Datenstand ' + dateDe(sum.asOf) + (old ? ' – nicht aktuell, kein Hinweis für heute' : '') : '')]);
  }
  function footnote(sum) {
    return h('p', { class: 'sf-foot', text: (sum ? 'Datenstand ' + dateDe(sum.asOf) + ' (Tagesschluss). ' : '') + DISCLAIMER });
  }
  /* Ein Name je Methode (Folie K3, st-names.js); der Katalogname bleibt in der Methodik. */
  function mName(s) { var N = window.STNames; return s ? (N ? N.name(s.candidateId, s.name.replace(/ \(.*\)$/, '')) : s.name) : ''; }
  function stratName(S, cid) { var s = S[cid]; return s ? mName(s) : 'Methode'; }
  function byCid(sum) { var m = {}; (sum.strategies || []).forEach(function (s) { m[s.candidateId] = s; }); return m; }

  /* ----------------------------------------------- kompakte Kandidatenzeile */
  function row(r, S, opts) {
    opts = opts || {};
    var dist = fin(r.pd) ? h('span', { class: 'sf-num', title: 'Abstand des Schlusskurses zur Chartmarke', text: pct(r.pd, 1, true) + ' zur Marke' }) : null;
    return h('a', { class: 'sf-row', href: stockUrl(r.t), 'data-stage': r.s }, [
      h('div', { class: 'sf-row-main' }, [h('strong', { class: 'sf-sym', text: r.t }), h('span', { class: 'sf-nm', text: r.n || '' })]),
      h('div', { class: 'sf-row-meta' }, [opts.hideStrategy ? null : h('span', { class: 'sf-meth', text: stratName(S, r.c) }), stageBadge(r.s)]),
      h('div', { class: 'sf-row-num' }, [dist, fin(r.v) ? h('span', { class: 'sf-num sf-dim', title: 'Volumen ggü. 50-Tage-Schnitt', text: times(r.v) + ' Vol.' }) : null, icon(IC.arrow)]),
    ]);
  }

  /* ================================================== START: Übersicht */
  function mountHome(main) {
    var host = h('div', { class: 'sf-host', id: 'sf' });
    var hero = main.querySelector('.st-hero');
    if (hero && hero.nextSibling) main.insertBefore(host, hero.nextSibling); else main.appendChild(host);
    getJSON('summary.json').then(function (sum) {
      adoptStageLabels(sum);
      var S = byCid(sum), c = sum.counts.byStage, filter = { stage: null, cid: null };
      var list = h('div', { class: 'sf-rows' });
      function draw() {
        var rows = [];
        Object.keys(sum.top).forEach(function (cid) { if (!filter.cid || filter.cid === cid) rows = rows.concat(sum.top[cid]); });
        rows = rows.filter(function (r) { return !filter.stage || r.s === filter.stage; });
        rows.sort(function (a, b) { return STAGES.indexOf(b.s) - STAGES.indexOf(a.s) || a.r - b.r || (a.c < b.c ? -1 : 1); });
        list.replaceChildren.apply(list, rows.length ? rows.slice(0, filter.cid ? 5 : 6).map(function (r) { return row(r, S, { hideStrategy: !!filter.cid }); }) : [empty('Keine Kandidaten', 'Für diese Auswahl erkennt am Stichtag keine Methode eine Aktie.')]);
      }
      var stageChips = chipRow([[null, 'Alle', sum.counts.candidates]].concat(STAGES.slice().reverse().map(function (s) { return [s, STAGE_TXT[s][0], c[s]]; })), function (v) { filter.stage = v; draw(); });
      var stratChips = chipRow([[null, 'Alle Methoden', null]].concat(sum.strategies.map(function (s) { return [s.candidateId, mName(s), s.counts.published]; })), function (v) { filter.cid = v; draw(); });
      draw();
      host.appendChild(sec('Erkannte Aktien', [
        previewBanner(sum),
        kpis([[num(sum.counts.candidates, 0), 'Kandidaten', '13 Methoden'], [num(c.MODELED_TRADE_PLAN, 0), 'Modellierte Abläufe'], [num(c.CONFIRMED_RESEARCH_SETUP, 0), 'Bestätigte Setups'], [dateDe(sum.asOf), 'Datenstand', 'Tagesschluss']]),
        stageChips, stratChips, list,
        h('p', null, [h('a', { class: 'st-more', href: '/supertrader/strategies/#sf' }, ['Alle 13 Methoden', icon(IC.arrow)])]),
        moreBox('Was bedeuten die Stufen?', [stagesLegend(), h('p', { class: 'st-hint', text: 'Je Methode zählt eine eigene Reihenfolge (Stufe, Datenqualität, dann Abstand zur Chartmarke, Volumen oder Momentum). Die Methoden werden nicht miteinander verrechnet.' })]),
        provenance(sum), footnote(sum),
      ], { kicker: 'Quellentreue Methoden · Research', id: 'sf-home' }));
    }).catch(function () { host.appendChild(sec('Erkannte Aktien', [unavailable(), stagesLegend()], { kicker: 'Quellentreue Methoden · Research', id: 'sf-home' })); });
  }
  function chipRow(items, onPick, on) {
    var wrap = h('div', { class: 'st-chips sf-chips', role: 'group' });
    items.forEach(function (it, i) {
      var b = h('button', { type: 'button', 'aria-pressed': (on ? it[0] === on : i === 0) ? 'true' : 'false', onclick: function () { Array.prototype.forEach.call(wrap.children, function (x) { x.setAttribute('aria-pressed', 'false'); }); b.setAttribute('aria-pressed', 'true'); onPick(it[0]); } }, [it[1], fin(it[2]) ? h('span', { class: 'n', text: num(it[2], 0) }) : null, it[3] ? stageBadge(it[3]) : null]);
      wrap.appendChild(b);
    });
    return wrap;
  }

  /* ======================================== METHODEN: Liste und Ansicht */
  function mountStrategies(main) {
    var cid = new URLSearchParams(location.search).get('sf');
    if (cid) return mountStrategy(main, cid);
    var host = h('div', { class: 'sf-host', id: 'sf' });
    var foot = main.querySelector('.st-foot');
    main.insertBefore(host, foot || null);
    getJSON('summary.json').then(function (sum) {
      adoptStageLabels(sum);
      host.appendChild(sec('Quellentreue Methoden (13)', [
        previewBanner(sum),
        h('p', { class: 'st-hint', text: 'Regeln nach den Originalquellen, getrennt von den Modellbeobachtungen oben. Jede Methode erkennt heutige Kandidaten auf Tagesschlusskursen.' }),
        (function () {
          var n = sum.strategies.filter(tested).length;
          return h('p', { class: 'st-hint', text: n
            ? n + ' von ' + sum.strategies.length + ' Methoden sind historisch getestet (Forschung, nicht zertifiziert)' + (n < sum.strategies.length ? '; die übrigen sind in Forschung.' : '.')
            : 'Alle 13 Methoden erkennen täglich Kandidaten nach ihren Regeln (Forschung, nicht zertifiziert).' });
        })(),
        h('div', { class: 'st-list sf-strats' }, v1First(sum.strategies).map(function (s) { return stratCard(s); })),
        moreBox('Was bedeuten die Stufen?', [stagesLegend()]), provenance(sum), footnote(sum),
      ], { kicker: 'Research · alle nicht für den Live-Betrieb freigegeben' }));
    }).catch(function () { host.appendChild(sec('Quellentreue Methoden (13)', [unavailable()], { kicker: 'Research' })); });
  }
  function stratCard(s) {
    var b = s.counts.byStage;
    return h('a', { class: 'sf-strat', href: stratUrl(s.candidateId) }, [
      h('div', { class: 'top' }, [h('div', null, [h('h3', { text: mName(s) }), h('div', { class: 'who', text: s.author + ' · ' + s.family + ' · ' + s.timeframe })]), h('div', { class: 'cnt' }, [h('strong', { text: num(s.counts.published, 0) }), h('span', { text: 'am Stichtag' })])]),
      h('div', { class: 'sf-strat-st' }, [v1Tag(s), h('span', { class: 'sf-cap', text: 'höchstens' }), stageBadge(s.ceiling), b.MODELED_TRADE_PLAN ? h('span', { class: 'sf-mini', text: num(b.MODELED_TRADE_PLAN, 0) + ' modelliert' }) : null, s.direction === 'SHORT_RESEARCH_ONLY' ? h('span', { class: 'st-tag', 'data-t': 'warn', text: 'Short · nur Forschung' }) : null]),
      h('p', { class: 'sf-strat-why', text: s.short }),
      limitsLine(s),
    ]);
  }

  function mountStrategy(main, cid) {
    // eigene Ansicht der Methode: der Inhalt der Methodenliste wird ersetzt, Kopf, Produktzeile und Dock bleiben
    var keep = main.querySelector('.st-productline'), foot = main.querySelector('.st-foot');
    main.replaceChildren.apply(main, [keep].filter(Boolean));
    var host = h('div', { class: 'sf-host sf-view', id: 'sf' });
    main.appendChild(host); if (foot) main.appendChild(foot);
    // erst die Übersicht: ohne veröffentlichten Stand keine Anfrage der Strategiedatei
    getJSON('summary.json').then(function (sum) { return getJSON('strategy/' + cid + '.json').then(function (data) { return [sum, data]; }); }).then(function (res) {
      var sum = res[0], data = res[1], S = byCid(sum), s = S[cid];
      if (!s) throw new Error('unbekannt');
      adoptStageLabels(sum);
      document.title = mName(s) + ' – Supertrader';
      var L = sum.ruleLabels, views = data.views, state = { stage: new URLSearchParams(location.search).get('stufe') === 'plan' && data.views.some(function (v) { return v.stage === 'MODELED_TRADE_PLAN'; }) ? 'MODELED_TRADE_PLAN' : null, q: '', sort: 'default', limit: 30 };
      var byS = s.counts.byStage, kit = KIT = kitOk(), into = host, banner = previewBanner(sum);
      if (kit) {
        /* App-Konzept 2 (14.11.2026): Kopfzeile, dunkle Kopfkachel (Urheber, ein Satz, höchste Stufe, Grenzen, Research-Zeile), Stufen als Zahlenkacheln. */
        var U1 = window.VUUI, capK = VERDICT_OF[s.ceiling] || ['none', s.ceiling];
        var parts = STAGES.map(function (k, i) { return [byS[k] || 0, VERDICT_OF[k][1], ['k', 'm', 'l'][i]]; });
        into = kit.page(host); into.classList.add('sf-k');
        into.insertAdjacentHTML('beforeend', '<header class="st-k-top"><a class="st-k-back sf-r-back" href="/supertrader/strategies/" aria-label="Zurück zu den Methoden">' + U1.glyph('back', 18) + '</a><div class="st-k-top-t"><p class="vu-ltag">' + U1.esc(s.author + ' · Stand ' + dateDe(data.asOf)) + '</p><h1 class="vu-lt st-k-h1">' + U1.esc(mName(s)) + '</h1></div>' +
          '<button type="button" class="st-k-i" aria-haspopup="dialog" data-sheet="sf-s-stufen" aria-label="Erklärung: Stufen">i</button></header>' +
          '<section class="st-k-hero sf-r-head sf-k-hero"><div class="sf-k-id">' + kit.monoHtml(kit.methodMeta(s).trader) + '<p class="st-k-hero-p">' + U1.esc(s.short) + '</p></div>' +
          '<p class="sf-r-cap"><span class="vu-xs vu-mu"><b>Höchstens</b></span> ' + U1.verdict(capK[0], capK[1]) + '</p></section>');
        var hero = into.querySelector('.sf-k-hero'), lim = limitsLine(s, true);
        hero.querySelector('.sf-r-cap').prepend(v1Tag(s));
        if (lim) hero.appendChild(lim);
        hero.insertAdjacentHTML('beforeend', kit.segs(parts, 'Stufen'));
        hero.appendChild(banner);
      } else if (window.VUUI) {
        /* ST02 (Redesign 2027): Kopf wie die Methodenseiten (ST03) – Zurück, Kicker, Titel, ein Satz, höchste Stufe als Urteil, drei Kacheln. */
        var U0 = window.VUUI, cap = VERDICT_OF[s.ceiling] || ['none', s.ceiling];
        var hd = h('header', { class: 'sf-r-head' });
        /* App-Konzept 2 (14.11.2026): Zurück, Urheber · Stand und Titel in einer Zeile statt in drei. */
        hd.innerHTML = '<div class="st-k-top"><a class="st-k-back sf-r-back" href="/supertrader/strategies/" aria-label="Zurück zu den Methoden">' + U0.glyph('back', 18) + '</a><div class="st-k-top-t"><p class="vu-ltag">' + U0.esc(s.author + ' · Stand ' + dateDe(data.asOf)) + '</p><h1 class="vu-lt st-k-h1">' + U0.esc(mName(s)) + '</h1></div></div><p class="vu-lead">' + U0.esc(s.short) + '</p>' +
          '<p class="sf-r-cap"><span class="vu-xs vu-mu"><b>Höchstens</b></span> ' + U0.verdict(cap[0], cap[1]) + '</p>';
        hd.querySelector('.sf-r-cap').prepend(v1Tag(s));
        hd.appendChild(limitsLine(s, true));
        host.appendChild(hd);
        var tl = h('div', { class: 'vu-grid sf-r-tiles' }); tl.style.setProperty('--vu-cols', '3');
        tl.innerHTML = U0.tile('Treffer', num(views.length, 0), 'am ' + dateDe(data.asOf)) + U0.tile('Plan fertig', num(byS.MODELED_TRADE_PLAN || 0, 0), 'Zone und Ungültig-Marke stehen') + U0.tile('Regel erfüllt', num(byS.CONFIRMED_RESEARCH_SETUP || 0, 0), 'alle prüfbaren Regeln');
        host.appendChild(tl);
      } else {
        host.appendChild(h('header', { class: 'st-hero sm sf-hero' }, [h('div', { class: 'st-kick', text: s.author + ' · quellentreu · Stand ' + dateDe(data.asOf) }), h('h1', { text: mName(s) }), h('p', { class: 'st-lead', text: s.short }), h('div', { class: 'sf-strat-st' }, [v1Tag(s), h('span', { class: 'sf-cap', text: 'höchstens' }), stageBadge(s.ceiling)]), limitsLine(s, true)]));
        host.appendChild(kpis([[num(views.length, 0), 'Kandidaten', s.recognises], [num(byS.MODELED_TRADE_PLAN || 0, 0), 'Modelliert'], [num(byS.CONFIRMED_RESEARCH_SETUP || 0, 0), 'Bestätigt']]));
      }
      if (!kit) host.insertBefore(banner, host.querySelector('.sf-r-tiles, .sf-kpis'));
      var list = h('div', { class: kit ? 'sf-cards st-k-list' : 'sf-cards' });
      var sorts = [['default', 'Methodenreihenfolge']].concat(Object.keys(sum.sortKeys).filter(function (k) { return k !== 'stage' && (k !== 'momentum' || cid === 'C08') && (k !== 'streak' || cid === 'C10') && (k !== 'setupState' || cid === 'C06') && (k !== 'pivot' || views.some(function (v) { return v.sortKeys && v.sortKeys.pivot !== null && v.sortKeys.pivot !== undefined; })); }).map(function (k) { return [k, sum.sortKeys[k].label]; }));
      var sel = h('select', { class: 'sf-select', 'aria-label': 'Sortierung', onchange: function () { state.sort = sel.value; state.limit = 30; draw(); } }, sorts.map(function (o) { return h('option', { value: o[0], text: o[1] }); }));
      var search = h('input', { class: 'sf-search', type: 'search', placeholder: 'Ticker oder Name', 'aria-label': 'Kandidaten durchsuchen', oninput: function () { state.q = search.value.trim().toLowerCase(); state.limit = 30; draw(); } });
      var counts = {}; views.forEach(function (v) { counts[v.stage] = (counts[v.stage] || 0) + 1; });
      function pickStage(v) { state.stage = v; state.limit = 30; draw(); }
      var chips = kit ? stageTiles([[null, 'Treffer', views.length]].concat(STAGES.slice().reverse().map(function (x) { return [x, VERDICT_OF[x][1], counts[x] || 0]; })), pickStage, state.stage)
        : chipRow([[null, 'Alle', views.length]].concat(STAGES.slice().reverse().filter(function (x) { return counts[x]; }).map(function (x) { return [x, window.VUUI && VERDICT_OF[x] ? VERDICT_OF[x][1] : STAGE_TXT[x][0], counts[x]]; })), pickStage, state.stage);
      function keyOf(v, k) { var x = v.sortKeys ? v.sortKeys[k] : null; return x === undefined ? null : x; }
      function draw() {
        var vs = views.filter(function (v) { return (!state.stage || v.stage === state.stage) && (!state.q || v.ticker.toLowerCase().indexOf(state.q) >= 0 || String(v.companyName || '').toLowerCase().indexOf(state.q) >= 0); });
        if (state.sort !== 'default') { var dir = sum.sortKeys[state.sort].dir === 'asc' ? 1 : -1; vs = vs.slice().sort(function (a, b) { var x = keyOf(a, state.sort), y = keyOf(b, state.sort); if (x === y) return a.rank - b.rank; if (x === null) return 1; if (y === null) return -1; return (x < y ? -1 : 1) * dir; }); }
        var shown = vs.slice(0, state.limit);
        var kids = shown.length ? shown.map(function (v) { return kit ? tileRow(v, views.indexOf(v)) : card(v, s, L, { compact: true }); }) : [empty('Keine Kandidaten', views.length ? 'Kein Kandidat passt zur Auswahl.' : 'Am Stichtag erkennt die Methode keine Aktie. Das ist ein gültiges Ergebnis, kein Fehler.')];
        if (vs.length > shown.length) kids.push(h('button', { type: 'button', class: kit ? 'sf-moreBtn vu-btn vu-btn--line vu-btn--block' : 'sf-moreBtn', onclick: function () { state.limit += 30; draw(); }, text: 'Weitere ' + Math.min(30, vs.length - shown.length) + ' von ' + (vs.length - shown.length) + ' anzeigen' }));
        list.replaceChildren.apply(list, kids);
      }
      var ownKey = s.sortOrder.some(function (k) { return k !== 'stage' && k !== 'dataQuality' && k !== 'ticker'; });
      sorts[0][1] = 'Methodenreihenfolge (' + s.sortOrder.filter(function (k) { return k !== 'ticker' || !ownKey; }).map(function (k) { return (sum.sortKeys[k] || {}).label || k; }).join(', ') + ')';
      sel.options[0].textContent = sorts[0][1];
      if (kit) {
        into.appendChild(chips);
        into.insertAdjacentHTML('beforeend', kit.sh('Kandidaten', { right: 'Rangliste' }));
        into.appendChild(h('div', { class: 'sf-tools' }, [search, sel]));
        into.appendChild(list);
        /* Antippen öffnet die Angaben des Kandidaten im Fenster; mit Zusatztaste bleibt die Kachel ein Link zur Aktie. */
        kit.onTap(list, 'data-sf-cand', function (ix) { var v = views[+ix]; if (v) candSheet(v, s, L); });
      } else host.appendChild(sec('Kandidaten', [h('div', { class: 'sf-tools' }, [search, sel]), chips, list], { kicker: 'Rangliste' }));
      draw();
      /* Methode und Grenzen: [Kennung, Titel, Inhalt, Unterzeile, Symbol]; bisher Aufklappzeilen, im App-Konzept 2 je eine Kachel mit Fenster. */
      var about = [
        ['pruef', 'Was die Erkennung prüft', [ruleList(s.rules.mechanicalSetupRules, L, 'check'), h('p', { class: 'st-hint', text: 'Datenbedarf: ' + s.dataNeeds.why + '.' })], 'Mechanische Regeln und Datenbedarf', 'check'],
        s.rules.discretionaryRules.length ? ['offen', 'Offen für die eigene Prüfung (' + s.rules.discretionaryRules.length + ')', [ruleList(s.rules.discretionaryRules, L, 'open'), h('p', { class: 'st-hint', text: 'Diese Regeln verlangen nach der Quelle ein Urteil. Die Erkennung entscheidet sie nicht.' })], 'Regeln, die ein Urteil verlangen', 'person'] : null,
        s.rules.dataBlockedRules.length ? ['daten', 'Ohne Daten nicht prüfbar (' + s.rules.dataBlockedRules.length + ')', [ruleList(s.rules.dataBlockedRules, L, 'lock'), h('p', { class: 'st-hint', text: 'Ein Ersatzwert hebt diese Sperre nicht auf.' })], 'Regeln ohne Datengrundlage', 'filter'] : null,
        s.readings.length ? ['lesart', 'Gewählte Lesarten mehrdeutiger Regeln', [ruleList(s.readings.map(function (r) { return r.ruleId; }), L, 'open')], null, 'book'] : null,
        ['stufen', 'Stufen', (kit ? [h('p', { class: 'st-k-fine sf-k-caps', text: 'Treffer: am ' + dateDe(data.asOf) + ' · Plan fertig: Zone und Ungültig-Marke stehen · Regel erfüllt: alle prüfbaren Regeln' })] : []).concat([stagesLegend()], kit ? [h('p', { class: 'st-hint', text: 'Balken der Kacheln: Trend von −100 % bis +100 %, Volumen von 0 bis zum Doppelten des 50-Tage-Schnitts (die Marke ist der Schnitt), Abstand zur Chartstruktur von −10 % bis +10 %. Größere Werte füllen den Balken ganz.' })] : []), 'Muster erkannt · Regel erfüllt · Plan fertig', 'bars'],
        ['herkunft', 'Datenherkunft und Aktualität', [provRows(sum)], 'Datenstand ' + dateDe(sum.asOf), 'list'],
      ].filter(Boolean);
      if (kit) {
        into.insertAdjacentHTML('beforeend', kit.sh('Methode und Grenzen'));
        kit.chapters(into, about.map(function (x) { return { id: 'sf-s-' + x[0], title: x[1], sub: x[3], glyph: x[4], node: h('div', { class: 'sf-s' }, x[2]) }; }));
        about.forEach(function (x) { var el = document.getElementById('sf-s-' + x[0]); if (el) el.classList.add('sf-sheet'); });
      } else host.appendChild(sec('Methode und Grenzen', about.map(function (x) { return moreBox(x[1], x[2]); }), { kicker: 'Aufklappbar' }));
      if (window.VUUI && window.VUUI.next) into.insertAdjacentHTML('beforeend', window.VUUI.next({ title: 'Treffer', sub: 'Wo steht welche Aktie im Ablauf?', href: '/supertrader/treffer/' }));
      into.appendChild(footnote(sum));
    }).catch(function () { host.appendChild(empty('Methode nicht verfügbar', 'Für diese Methode liegen keine Research-Kandidaten vor.')); host.appendChild(unavailable()); });
  }
  function ruleList(ids, L, kind) {
    return h('ul', { class: 'sf-rules' }, ids.map(function (id) { return h('li', { 'data-k': kind }, [icon(IC[kind] || IC.check), h('span', { text: ruleText(L, id) })]); }));
  }

  /* ------------------------- App-Konzept 2 (Owner-Freigabe 14.11.2026): Kandidatenliste als Kacheln
     Gleiche Daten wie die Karte (card): je Kandidat eine Kachel mit Logo, Stufe als Urteil und Balken zu denselben Zahlen;
     Antippen öffnet die Angaben im Fenster. Bausteine aus assets/vu-ui.js (VUUI) und st-redesign.js (STRedesign.kit).
     Fehlt einer davon (älterer Stand im Zwischenspeicher), bleibt die vorige Oberfläche. Der Browser rechnet nichts nach. */
  var KIT = null;
  function kitOk() {
    var U = window.VUUI, R = window.STRedesign, K = R && R.kit;
    return U && K && U.popup && U.tap && U.next && U.logo && U.verdict && U.glyph && K.page && K.sh && K.segs && K.zoneBar && K.chapters && K.onTap && K.monoHtml && K.methodMeta ? K : null;
  }
  /* Balken um die Nulllinie auf fester Skala (± cap): Zeichnung des Werts, der daneben steht. */
  function zeroBar(v, cap) { return '<span class="st-k-zero" aria-hidden="true"><i class="' + (v >= 0 ? 'is-up' : 'is-down') + '" style="width:' + Math.max(2, Math.min(50, Math.abs(v) / cap * 50)).toFixed(1) + '%"></i></span>'; }
  /* Volumen als Vielfaches des 50-Tage-Schnitts: Skala 0 bis 2, die Marke in der Mitte ist der Schnitt (1,0×). */
  function volBar(x) { return '<span class="sf-t-vol" aria-hidden="true"><i style="width:' + Math.max(2, Math.min(100, x / 2 * 100)).toFixed(1) + '%"></i></span>'; }
  function cell(value, bar, label) { var e = window.VUUI.esc; return '<span class="sf-t-c"><b class="vu-num">' + e(value) + '</b>' + bar + '<small>' + e(label) + '</small></span>'; }
  /* Die Zahlen eines Kandidaten mit je einem Balken: Trend (Skala ± 100 %), Volumen, Abstand zur Chartstruktur (Skala ± 10 %). */
  function cells(v) {
    var p = structOf(v.pivot), t = v.trend || {};
    return '<span class="sf-t-g">' + cell(pct(t.ret63, 0, true), fin(t.ret63) ? zeroBar(t.ret63, 1) : '', 'Trend · 63 Tage') +
      (fin(t.volumeVs50d) ? cell(times(t.volumeVs50d), volBar(t.volumeVs50d), 'Volumen · 50-Tage-Schnitt') : '') +
      (p ? cell(pct(p.distance, 1, true), fin(p.distance) ? zeroBar(p.distance, 0.1) : '', STRUCT_TXT[p.kind]) : '') + '</span>';
  }
  function tileRow(v, ix) {
    var U = window.VUUI, e = U.esc, sv = VERDICT_OF[v.stage] || ['none', (STAGE_TXT[v.stage] || [v.stage])[0]];
    var tmp = document.createElement('template');
    tmp.innerHTML = '<a class="vu-tap sf-r sf-t" href="' + e(stockUrl(v.ticker)) + '" aria-haspopup="dialog" data-stage="' + e(v.stage) + '" data-sf-cand="' + ix + '"><span class="sf-t-h">' + U.logo(v.ticker) +
      '<span class="st-k-nm st-k-nm--wrap"><b>' + e(v.companyName || v.ticker) + '</b><span>' + e(v.ticker + ' · Schluss ' + usd(v.close)) + '</span></span>' + U.verdict(sv[0], sv[1]) + '</span>' + cells(v) + '</a>';
    return tmp.content.firstChild;
  }
  /* Stufen als Zahlenkacheln: filtern die Liste wie zuvor die Chips. items [[Stufe | null, Wort, Anzahl]] */
  function stageTiles(items, onPick, on) {
    var wrap = h('div', { class: 'st-k-steps sf-k-steps', role: 'group', 'aria-label': 'Stufe' });
    items.forEach(function (it, i) {
      var b = h('button', { type: 'button', class: 'st-k-step', 'aria-pressed': it[0] === (on || null) ? 'true' : 'false', onclick: function () { Array.prototype.forEach.call(wrap.children, function (x) { x.setAttribute('aria-pressed', 'false'); }); b.setAttribute('aria-pressed', 'true'); onPick(it[0]); } }, [h('b', { class: 'vu-num st-x-cn', text: num(it[2], 0) }), h('span', { text: it[1] })]);
      wrap.appendChild(b);
    });
    return wrap;
  }
  /* Ein Kandidat im Fenster: Stufe auf der Leiste „Erkennen“, die Zahlen der Kachel, warum erkannt und warum diese Stufe,
     der modellierte Ablauf (nur Stufe „Plan fertig“), offene Prüfung, Datenhinweis; Wege zur Aktie und zur Methode. */
  function candSheet(v, s, L) {
    var U = window.VUUI, e = U.esc, F = window.STFlow, N = window.STNames, x = card(v, s, L, { parts: true });
    var sv = VERDICT_OF[v.stage] || ['none', (STAGE_TXT[v.stage] || [v.stage])[0]], step = STAGES.indexOf(v.stage), own = N && s ? N.href(s.candidateId) : null;
    var box = h('div', { class: 'sf-s', 'data-stage': v.stage });
    box.innerHTML = '<div class="st-k-mh">' + U.logo(v.ticker, { xl: true }) + '<div><b>' + e(s ? mName(s) : 'Methode') + '</b><span>' + e(v.ticker + ' · Schluss ' + usd(v.close)) + '</span></div>' + U.verdict(sv[0], sv[1]) + '</div>' +
      '<div class="st-k-box st-k-gap">' + (F && step >= 0 ? F.erk(step) : '') + cells(v) + '</div>';
    x.body.slice(1).forEach(function (n) { if (n) box.appendChild(n); });
    box.insertAdjacentHTML('beforeend', '<div class="st-k-btns"><a class="vu-btn vu-btn--block" href="' + e(stockUrl(v.ticker)) + '">Aktie öffnen</a>' +
      (s && own && own !== stratUrl(s.candidateId) ? '<a class="vu-btn vu-btn--line vu-btn--block" href="' + e(own) + '">Methode öffnen</a>' : '') + '</div><p class="st-k-fine">' + e(DISCLAIMER) + '</p>');
    var el = U.popup({ id: 'sf-k-cand', title: v.companyName || v.ticker, body: box, cls: 'st-k-sheet', back: true });
    if (el) el.classList.add('sf-sheet');
  }

  /* ----------------------------------------------- Kandidatenkarte */
  function card(v, s, L, opts) {
    opts = opts || {};
    var p = structOf(v.pivot), t = v.trend || {};
    var head = h('div', { class: 'sf-card-h' }, [
      h('div', { class: 'sf-card-id' }, opts.compact ? [h('a', { class: 'sf-sym', href: stockUrl(v.ticker), text: v.ticker }), h('span', { class: 'sf-nm', text: v.companyName || '' })] : [h('strong', { class: 'sf-meth', text: s ? s.name : 'Methode' })]),
      stageBadge(v.stage),
    ]);
    var nums = h('dl', { class: 'sf-nums' }, [
      pair('Schluss', usd(v.close)),
      p ? pair('Chartstruktur', usd(p.level), STRUCT_TXT[p.kind] + ' · ' + pct(p.distance, 1, true)) : null,
      pair('Volumen', times(t.volumeVs50d), '50-Tage-Schnitt'),
      pair('Trend', pct(t.ret63, 0, true), '63 Tage'),
    ]);
    var met = (v.met || []).map(function (id) { return h('li', { 'data-k': 'check' }, [icon(IC.check), h('span', { text: ruleText(L, id) })]); });
    var notMet = (v.notMet || []).map(function (id) { return h('li', { 'data-k': 'x' }, [icon(IC.x), h('span', { text: ruleText(L, id) })]); });
    var why = (v.why || []).filter(function (w) { return w.code !== 'STAGE' && w.code !== 'SETUP_RULE_NOT_MET'; }).map(function (w) {
      var txt = w.code === 'PLAN_NOT_MODELLED' ? (PLAN_BLOCK_TXT[w.detail] || 'Für diese Aktie entsteht kein modellierter Ablauf.') : WHY_TXT[w.code] || 'Begrenzung der Stufe';
      return h('li', { 'data-k': 'lock' }, [icon(IC.lock), h('span', { text: txt + (w.stage && w.code === 'STRATEGY_CEILING' ? ': ' + STAGE_TXT[w.stage][0] : '') })]);
    });
    var dq = (v.dataQuality.notPass || []).map(function (d) { return DQ_TXT[d.id] || null; }).filter(Boolean);
    // O-6: die Lesart steht unter "Warum erkannt" nur, wenn sie erfüllt ist; sonst als Begründung der Stufe
    var interpMet = [], interpOpen = [];
    (v.interpretations || []).forEach(function (p) {
      var ok = (v.met || []).indexOf(p.ruleId) >= 0;
      (ok ? interpMet : interpOpen).push(h('li', { 'data-k': 'open' }, [icon(IC.open), h('span', { text: 'Modell-Interpretation, keine Originalregel: ' + ruleText(L, p.ruleId) + (ok ? ' ab dem 98. Perzentil erfüllt' : ' unter dem 98. Perzentil') })]));
    });
    var pending = (v.pending || []).map(function (p) { return h('li', { 'data-k': 'open' }, [icon(IC.open), h('span', { text: ruleText(L, p.ruleId) + ' – Lesart wartet auf Freigabe' })]); });
    var openRules = s && s.rules ? s.rules.discretionaryRules.map(function (id) { return h('li', { 'data-k': 'open' }, [icon(IC.open), h('span', { text: ruleText(L, id) })]); }) : [];
    var blocks = (v.blockReasons || []).filter(function (c) { return BLOCK_TXT[c]; }).map(function (c) { return h('li', { 'data-k': 'lock' }, [icon(IC.lock), h('span', { text: BLOCK_TXT[c] })]); });
    var body = [
      nums,
      h('div', { class: 'sf-why' }, [h('h4', { text: 'Warum erkannt' }), h('ul', { class: 'sf-rules' }, (met.length ? met : [h('li', { 'data-k': 'check' }, [icon(IC.check), h('span', { text: 'Chartmuster der Methode am Stichtag' })])]).concat(interpMet))]),
      notMet.length || why.length || pending.length || interpOpen.length ? h('div', { class: 'sf-why' }, [h('h4', { text: 'Warum diese Stufe' }), h('ul', { class: 'sf-rules' }, notMet.concat(interpOpen, pending, why))]) : null,
      v.plan ? planBlock(v, L) : null,
      openRules.length || blocks.length ? moreBox('Offene Prüfung und gesperrte Stufen', [
        openRules.length ? h('div', { class: 'sf-why' }, [h('h4', { text: 'Offen für die eigene Prüfung' }), h('ul', { class: 'sf-rules' }, openRules)]) : null,
        blocks.length ? h('div', { class: 'sf-why' }, [h('h4', { text: 'Höhere Stufen gesperrt, weil' }), h('ul', { class: 'sf-rules' }, blocks)]) : null,
      ].filter(Boolean)) : null,
      dq.length ? h('p', { class: 'sf-dq' }, [icon(IC.alert), 'Datenhinweis: ' + dq.join(' · ')]) : null,
    ];
    /* App-Konzept 2: das Fenster eines Kandidaten (candSheet) setzt dieselben Teile zusammen */
    if (opts.parts) return { body: body, p: p, t: t };
    // in der Kandidatenliste stehen die Grenzen der Methode schon im Kopf der Seite; die Karte wiederholt sie nicht (V5)
    var lim = !opts.compact && s && STRONG_LIMITS[s.candidateId] ? limitsLine(s) : null;
    /* ST02 (Redesign 2027): in der Kandidatenliste eine kompakte Zeile – Logo, Kürzel, Name, Stufe als Urteil (Namen nach ST-Z),
       eine Zeile Zahlen; Warum erkannt / warum diese Stufe aufklappbar. Gleiche Daten wie die Karte davor. */
    if (opts.compact && window.VUUI) {
      var U = window.VUUI, sv = VERDICT_OF[v.stage] || ['none', (STAGE_TXT[v.stage] || [v.stage])[0]];
      var top = h('a', { class: 'sf-r-top', href: stockUrl(v.ticker) });
      top.innerHTML = U.logo(v.ticker);
      top.appendChild(h('span', { class: 'sf-r-id' }, [h('b', { text: v.ticker }), h('span', { text: v.companyName || '' })]));
      top.insertAdjacentHTML('beforeend', U.verdict(sv[0], sv[1]));
      var line = h('p', { class: 'sf-r-line', text: ['Schluss ' + usd(v.close), p ? STRUCT_TXT[p.kind] + ' ' + pct(p.distance, 1, true) : null, 'Trend ' + pct(t.ret63, 0, true) + ' (63 Tage)', fin(t.volumeVs50d) ? 'Volumen ' + times(t.volumeVs50d) : null].filter(Boolean).join(' · ') });
      return h('article', { class: 'vu-box sf-r', 'data-stage': v.stage }, [top, line, moreBox('Warum erkannt, warum diese Stufe', body.slice(1))]);
    }
    return h('article', { class: 'sf-card', 'data-stage': v.stage }, opts.compact ? [head, nums, lim, moreBox('Warum erkannt, warum diese Stufe', body.slice(1))] : [head, lim].concat(body, [limitsLine(s)].filter(function () { return !lim; })));
  }
  function pair(k, v, sub) { return h('div', null, [h('dt', { text: k }), h('dd', null, [h('strong', { text: v }), sub ? h('small', { text: sub }) : null])]); }
  function planBlock(v, L) {
    var p = v.plan, onOpen = /OPEN/.test(p.entryType), zb = null;
    /* App-Konzept 2: die Marken als Leiste mit denselben Werten und Bezeichnungen wie die Zahlenreihe der vorigen Karte */
    var bar = KIT ? KIT.zoneBar([{ v: p.stop, label: 'Ungültig-Marke laut Methode' }, { v: v.close, label: 'Schluss', cls: 'me' }, { v: p.trigger, label: onOpen ? 'Referenz (Schluss)' : 'Zone laut Methode', cls: 'z' }]) : '';
    if (bar) {
      zb = h('div', { class: 'sf-plan-zb' }); zb.innerHTML = bar;
      zb.appendChild(h('p', { class: 'st-k-fine', text: (onOpen ? 'Zone zur Eröffnung ' : 'Zone laut Methode ab ') + dateDe(p.earliestSession) + ' · ' + pct(p.plannedRiskPct, p.plannedRiskPct < 0.01 ? 2 : 1) + ' Abstand zur Ungültig-Marke' + (fin(p.limit) ? ' · Limit ' + usd(p.limit) : '') }));
    }
    return h('div', { class: 'sf-plan' }, [
      h('h4', null, [icon(IC.open), 'Modellierter Ablauf (hypothetisch)']),
      zb || h('dl', { class: 'sf-nums' }, [onOpen ? pair('Referenz (Schluss)', usd(p.trigger), 'Zone zur Eröffnung ' + dateDe(p.earliestSession)) : pair('Zone laut Methode', usd(p.trigger), 'ab ' + dateDe(p.earliestSession)), pair('Ungültig-Marke laut Methode', usd(p.stop), pct(p.plannedRiskPct, p.plannedRiskPct < 0.01 ? 2 : 1) + ' Abstand'), fin(p.limit) ? pair('Limit', usd(p.limit)) : null]),
      // Ausführungsfenster der Referenzregel (höchster geplanter Verlust): nur sichtbar machen, nie verändern
      p.fillWindow ? h('p', { class: 'sf-dq', 'data-fill': p.referenceInFillWindow ? 'in' : 'out' }, [icon(p.referenceInFillWindow ? IC.check : IC.alert), p.referenceInFillWindow
        ? 'Laut Modell nur bei einer Eröffnung über der Ungültig-Marke und höchstens ' + usd(p.fillWindow.upTo) + '.'
        : 'Zum Schlusskurs nicht erreichbar: Das Modell verlangt eine Eröffnung über der Ungültig-Marke und höchstens ' + usd(p.fillWindow.upTo) + ', sonst entfällt die Aufnahme.']) : null,
      p.modelAssumptions && p.modelAssumptions.length ? h('div', null, [h('h4', { text: 'Durch Modellannahmen ersetzt' }), h('ul', { class: 'sf-rules' }, p.modelAssumptions.map(function (id) { return h('li', { 'data-k': 'open' }, [icon(IC.open), h('span', { text: ruleText(L, id) })]); }))]) : null,
      h('p', { class: 'st-hint', text: 'Werte eines Forschungsmodells mit benannten Modellannahmen. Keine Order, keine Empfehlung, keine Aussage zur Handelbarkeit.' }),
    ]);
  }

  /* ================================================ AKTIENSEITE: Analyse */
  function mountStock(main, sym) {
    if (!sym) return;
    var host = h('div', { class: 'sf-host', id: 'sf' });
    var foot = main.querySelector('.st-foot');
    main.insertBefore(host, foot || null);
    // Shard ausschliesslich ueber core/identity.js (ADR-001); wird bei Bedarf nachgeladen
    var identity = window.VUCore && window.VUCore.Identity ? Promise.resolve(window.VUCore.Identity) : new Promise(function (ok, no) { var sc = document.createElement('script'); sc.src = '/core/identity.js'; sc.onload = function () { ok(window.VUCore && window.VUCore.Identity); }; sc.onerror = no; document.head.appendChild(sc); });
    var shard = null;
    identity.then(function (I) { if (!I) throw new Error('identity'); shard = I.shardKey(sym); return getJSON('summary.json'); }).then(function (sum) {
      // nur Shards mit Kandidaten anfragen (summary.tickerShards); sonst erkennt keine Methode die Aktie
      return ((sum.tickerShards || []).indexOf(shard) >= 0 ? getJSON('ticker/' + shard + '.json') : Promise.resolve({ views: [] })).then(function (t) { return [sum, t]; });
    }).then(function (res) {
      var sum = res[0], S = byCid(sum), L = sum.ruleLabels;
      adoptStageLabels(sum);
      var vs = (res[1].views || []).filter(function (v) { return v.ticker === sym; });
      vs.sort(function (a, b) { return STAGES.indexOf(b.stage) - STAGES.indexOf(a.stage) || (a.candidateId < b.candidateId ? -1 : 1); });
      if (!vs.length) { host.appendChild(sec('Quellentreue Methoden', [previewBanner(sum), empty('Keine quellentreue Methode erkennt ' + sym, 'Am Stichtag ' + dateDe(sum.asOf) + ' passt die Aktie zu keinem Muster der 13 Methoden. Das ist ein gültiges Ergebnis.')], { kicker: 'Research', id: 'sf-stock' })); return; }
      var chartHost = h('div', { class: 'sf-chart' }), cards = h('div', { class: 'sf-cards' });
      var pick = chipRow(vs.map(function (v) { return [v.candidateId, stratName(S, v.candidateId), null, v.stage]; }), function (cid) { var v = vs.filter(function (x) { return x.candidateId === cid; })[0]; show(v); });
      function show(v) { cards.replaceChildren(card(v, S[v.candidateId], L, {})); drawChart(chartHost, v, S[v.candidateId]); }
      host.appendChild(sec(vs.length === 1 ? '1 quellentreue Methode erkennt ' + sym : vs.length + ' quellentreue Methoden erkennen ' + sym, [
        previewBanner(sum), pick, chartHost, cards,
        moreBox('Was bedeuten die Stufen?', [stagesLegend()]), provenance(sum), footnote(sum),
      ], { kicker: 'Research · Stand ' + dateDe(sum.asOf), id: 'sf-stock' }));
      show(vs[0]);
      if (location.hash === '#sf') host.scrollIntoView({ block: 'start' });
    }).catch(function () { host.appendChild(sec('Quellentreue Methoden', [unavailable()], { kicker: 'Research', id: 'sf-stock' })); });
  }
  function drawChart(host, v, s) {
    if (!window.STChart) { host.replaceChildren(); return; }
    host.replaceChildren(h('div', { class: 'st-hint', text: 'Chart wird geladen …' }));
    var weekly = s && s.timeframe === 'Woche';
    STChart.loadBars(v.shard, v.ticker).then(function (bars) {
      var box = h('div', { class: 'st-chartbox' }); host.replaceChildren(box);
      var lv = v.levels || {}, levels = [], boxes = [], overlays = [];
      [[10, 'var(--ma10)', ['C08', 'C10', 'C11']], [20, 'var(--ma20)', ['C08', 'C13']], [50, 'var(--ma50)', null], [200, 'var(--ma200)', ['C06']]].forEach(function (m) { overlays.push({ id: 'ma' + m[0], label: m[0] + '-Tage-Linie', color: m[1], values: STChart.sma(bars.close, m[0]), on: m[2] ? m[2].indexOf(v.candidateId) >= 0 : true }); });
      if (weekly) overlays.push({ id: 'ma150', label: '30-Wochen-Linie (≈150 Tage)', color: 'var(--ma30w)', values: STChart.sma(bars.close, 150) });
      // Einstiegs- und Stop-Marken nur im modellierten Ablauf; sonst nur die Chartstruktur der Methode (Review M2, Owner 28.10.2026)
      if (structOf(v.pivot)) levels.push({ id: 'pivot', label: 'Chartstruktur: ' + STRUCT_TXT[v.pivot.kind], value: v.pivot.level, color: 'var(--chart-box-base)', dash: '6 4' });
      if (v.plan) { levels.push({ id: 'entry', label: /OPEN/.test(v.plan.entryType) ? 'Referenz (Schluss)' : 'Zone laut Methode', value: v.plan.trigger, color: 'var(--chart-entry)', dash: '2 3' }); levels.push({ id: 'stop', label: 'Ungültig-Marke', value: v.plan.stop, color: 'var(--chart-stop)' }); }
      if (lv.box && fin(lv.box.top)) boxes.push({ from: lv.box.from, to: null, top: lv.box.top, bottom: lv.box.bottom, color: 'var(--chart-box-darvas)', label: 'Box laut Methode' });
      STChart.render(box, { bars: bars, mode: 'candles', window: weekly ? 180 : 120, overlays: overlays, levels: levels, boxes: boxes, markers: [], showVolume: true, title: v.ticker, status: 'Marken der Methode ' + (s ? s.name : '') + '. Kurse bis ' + dateDe(bars.date[bars.date.length - 1]) + '.' });
    }).catch(function () { host.replaceChildren(empty('Chart nicht verfügbar', 'Die Kursdaten für diesen Titel konnten nicht geladen werden. Es wird kein Ersatzchart gezeichnet.')); });
  }

  /* ================================================================ API */
  function mount(page, main, ctx) {
    ctx = ctx || {};
    try {
      if (page === 'home') mountHome(main);
      else if (page === 'strategies') mountStrategies(main);
      else if (page === 'stock') mountStock(main, ctx.symbol);
    } catch (e) { /* die bestehende Seite bleibt unberührt */ }
  }
  window.STResearch = { mount: mount, version: 'sf8-frontend-1.0.0' };
})();
