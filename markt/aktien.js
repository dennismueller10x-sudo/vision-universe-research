/* Seite „Aktien“ (/markt/, Owner-Freigabe 01.01.2027): Suche, Kursboxen, Aktien-, ETF- und Marktlisten in einem Knopf der Leiste.
   Aktien: markt/data/aktien.json (Erzeuger products/markt/producer/build-verzeichnis.mjs), ETFs: Liste der ETF-Welt (/vorsorge/data/ucits/),
   Märkte und laufende Kurse: markt.js. Suchtechnik: core/search.js, dieselbe wie überall. Kein Modell, keine Bewertung. */
(function (global) {
  'use strict';
  var MAG7 = ['NVDA', 'AAPL', 'MSFT', 'GOOGL', 'AMZN', 'META', 'TSLA'], TOP = 500, PAGE = 40, MORE = 60;
  var SEC = { tech: 'Technologie', comm: 'Kommunikation', health: 'Gesundheit', fin: 'Finanzen', discretionary: 'Zyklischer Konsum', staples: 'Basiskonsum', industry: 'Industrie', materials: 'Grundstoffe', energy: 'Energie', util: 'Versorger', estate: 'Immobilien', other: 'Sonstige' };
  /* US-Zeilen kennen nur den Börsenplatz (auch TSMC ist dort notiert), Europa-Zeilen das Land der Firma. */
  var CO = { US: 'US-Börsen', DE: 'Deutschland', FR: 'Frankreich', GB: 'Großbritannien', IT: 'Italien', ES: 'Spanien', NL: 'Niederlande', CH: 'Schweiz', SE: 'Schweden', DK: 'Dänemark', FI: 'Finnland', NO: 'Norwegen', AT: 'Österreich', BE: 'Belgien', PT: 'Portugal', LU: 'Luxemburg', IE: 'Irland', JE: 'Jersey' };
  var IX = { SP500: 'S&P 500', NDX: 'Nasdaq-100', DJIA: 'Dow Jones', FTSEMIB: 'FTSE MIB' };
  /* Themen der Aktien: [Name, weitere Suchwörter]. IDs wie discover/config/theme-rules.json. */
  var TH = {
    ki: ['Künstliche Intelligenz', 'ki ai artificial intelligence'], 'halbleiter-chips': ['Chips', 'halbleiter chip chiphersteller'], 'rechenzentren-cloud': ['Rechenzentren & Cloud', 'datacenter'], cybersecurity: ['Cybersecurity', 'it-sicherheit datensicherheit cybersicherheit'],
    'defense-aerospace': ['Rüstung & Luftfahrt', 'verteidigung militär waffen flugzeugbau defense'], raumfahrt: ['Raumfahrt', 'weltraum rakete space'], 'satelliten-konnektivitaet': ['Satelliten', 'satellit'], 'drohnen-autonome-systeme': ['Drohnen', 'drohne uav'],
    'kernenergie-uran': ['Kernenergie & Uran', 'atomkraft atomenergie kernkraft nuklear reaktor'], 'erneuerbare-energien': ['Erneuerbare Energien', 'solar windkraft photovoltaik ökostrom'], wasserstoff: ['Wasserstoff', 'elektrolyse'], 'stromnetze-elektrifizierung': ['Stromnetze', 'strom netz elektrifizierung'], 'oel-gas-versorger': ['Öl, Gas & Versorger', 'erdöl erdgas ölkonzern'],
    'luxus-premium': ['Luxus', 'mode premium'], 'konsum-marken': ['Marken', 'konsum'], 'lebensmittel-getraenke': ['Essen & Trinken', 'lebensmittel getränke bier'], 'handel-einzelhandel': ['Handel', 'einzelhandel supermarkt'], 'e-commerce': ['Online-Handel', 'e-commerce internet'], 'textil-bekleidung': ['Mode & Bekleidung', 'textil kleidung'],
    mobilitaet: ['Autos', 'auto elektroauto e-auto mobilität autobauer'], 'autonomes-fahren': ['Autonomes Fahren', 'robotaxi'], 'batterien-energiespeicher': ['Batterien', 'akku speicher'], 'reisen-tourismus': ['Reisen', 'tourismus hotel airline fluggesellschaft'], 'freizeit-entertainment': ['Freizeit', 'unterhaltung'], 'streaming-gaming': ['Streaming & Gaming', 'spiele video'], 'medien-werbung': ['Medien & Werbung', 'verlag'],
    'banken-fintech': ['Banken & Fintech', 'bank finanzwerte'], versicherungen: ['Versicherungen', 'versicherer rückversicherer'], 'finanzdienstleistungen-vermoegen': ['Finanzdienste & Börsen', 'broker beteiligung vermögensverwalter'], 'immobilien-reits': ['Immobilien', 'reit wohnungen'],
    biotechnologie: ['Biotechnologie', 'biotech'], 'pharma-wirkstoffforschung': ['Pharma', 'medikamente arznei'], medizintechnik: ['Medizintechnik', 'diagnostik'], 'genomik-gentherapie': ['Genomik', 'gentherapie crispr dna'], 'longevity-praezisionsmedizin': ['Langlebigkeit', 'longevity abnehmspritze'], gesundheitsdienstleister: ['Kliniken & Gesundheit', 'krankenhaus'],
    robotik: ['Robotik', 'roboter automation'], 'humanoide-robotik': ['Humanoide Roboter', 'roboter'], quantencomputing: ['Quantencomputer', 'quanten'], 'software-it-dienstleistungen': ['Software & IT', 'it-dienstleister'], 'telekommunikation-netze': ['Telekommunikation', 'mobilfunk netz'],
    'industrie-maschinenbau': ['Maschinenbau', 'maschinen anlagenbau'], 'industrie-fertigung': ['Industrie & Fertigung', 'fabrik'], 'logistik-automation': ['Lager & Logistik', 'gabelstapler'], 'transport-spedition': ['Transport', 'schifffahrt reederei spedition post'], infrastruktur: ['Infrastruktur', 'straßen flughafen'], 'bau-baustoffe': ['Bau & Baustoffe', 'zement'],
    'rohstoffe-bergbau': ['Rohstoffe & Minen', 'gold kupfer bergbau mine'], 'chemie-werkstoffe': ['Chemie', 'werkstoffe'], 'metallverarbeitung-stahl': ['Stahl & Metall', 'aluminium'], 'papier-verpackung-forst': ['Papier & Verpackung', 'holz'], 'landwirtschaft-agtech': ['Landwirtschaft', 'agrar dünger saatgut'], 'grosshandel-distribution': ['Großhandel', 'distribution'], 'dienstleistungen-bildung-personal': ['Dienstleistungen', 'personal bildung prüfung']
  };
  var KINDS = {
    akt: { name: 'Aktien', one: 'Aktie', f: [['th', 'Thema'], ['sec', 'Branche'], ['co', 'Land'], ['ix', 'Index']], sorts: [['w', 'Wichtigkeit'], ['up', 'Stärkste'], ['dn', 'Schwächste'], ['m', 'Börsenwert'], ['az', 'Name A–Z']],
      quick: [['m7', '1'], ['th', 'ki'], ['th', 'halbleiter-chips'], ['ix', 'DAX'], ['co', 'DE'], ['th', 'luxus-premium'], ['th', 'lebensmittel-getraenke'], ['th', 'defense-aerospace'], ['th', 'cybersecurity'], ['th', 'raumfahrt'], ['th', 'kernenergie-uran'], ['th', 'banken-fintech']] },
    etf: { name: 'ETFs', one: 'ETF', f: [['eth', 'Thema'], ['re', 'Region'], ['kl', 'Anlageklasse'], ['an', 'Anbieter'], ['au', 'Erträge'], ['sti', 'Art']], sorts: [['w', 'Größte'], ['ter', 'Günstigste'], ['up', 'Stärkste'], ['dn', 'Schwächste'], ['az', 'Name A–Z']],
      quick: [['re', 'welt'], ['re', 'usa'], ['sti', 'dividende'], ['eth', 'ki'], ['eth', 'halbleiter'], ['eth', 'ruestung'], ['re', 'em'], ['re', 'deutschland'], ['eth', 'clean'], ['eth', 'uran'], ['kl', 'Anleihen']] }
  };
  function num(v) { return typeof v === 'number' && isFinite(v); }

  /* ---- Aktien: Spaltenzeilen -> Einträge. l = nicht live, z = Zweitnotiz (nur Suche). */
  function readStocks(d) {
    if (!d || d.schema !== 'vu-aktien-verzeichnis-1' || !Array.isArray(d.rows)) throw new Error('VERZEICHNIS_SCHEMA');
    return d.rows.map(function (r, n) { var a = { w: n }; d.fields.forEach(function (f, i) { a[f] = r[i]; }); a.eu = /^ref_/.test(a.k); a.aliases = [a.k]; a.isin = a.i; return a; });
  }
  /* ---- ETFs: nur vollständige Fonds der ETF-Welt; eine Zeile je Fonds und Ertragsart, große und breite zuerst (reine Sortierung).
     Vanguard nennt kein Fondsvolumen: feste Größenordnung nur für die Reihenfolge, nie angezeigt. */
  var SIZE = { 'ftse-allworld': 42000, sp500: 36000, 'ftse-allworld-div': 9000 };
  function etfName(n, provider) {
    n = String(n || '').replace(/[®™]|\bUCITS\b|\bETFS?\b|\((?:USD|EUR|GBP|CHF|Acc|Dist)\)/gi, '').replace(/\b(?:Acc|Dist|Accumulating|Distributing|\d[CD]|USD|EUR|GBP|CHF|JPY)\b/g, '').replace(/\s+/g, ' ').replace(/^[\s–-]+|[\s–-]+$/g, '');
    return provider && n.toLowerCase().indexOf(provider.toLowerCase()) === 0 ? n.slice(provider.length).replace(/^[\s–-]+/, '') || n : n;
  }
  function etfWeight(r) {
    var s = r.sti || [], size = r.v || (r.e === 'vanguard' ? SIZE[r.ix] || 0 : 0);
    return size * (r.ev === 'T' ? 1.01 : 1) * (r.tr ? 1 : 0.2) * (s.indexOf('hedged') >= 0 || /Hdg|Hedged/.test(r.n) ? 0.3 : 1) * (r.kl === 'Aktien' ? 1 : 0.25) * (r.kl === 'Geldmarkt' || !r.ix ? 0.12 : 1);
  }
  function readEtfs(d, labels) {
    if (!d || !Array.isArray(d.fields) || !Array.isArray(d.rows)) throw new Error('ETF_SCHEMA');
    var seen = {}, out = [];
    d.rows.map(function (r) { var o = {}; d.fields.forEach(function (f, i) { o[f] = r[i]; }); o.g = o.vz === 1 && o.kl ? etfWeight(o) : -1; return o; })
      .filter(function (r) { return r.g >= 0; }).sort(function (a, b) { return b.g - a.g || (a.i < b.i ? -1 : 1); }).forEach(function (r) {
        var n = etfName(r.n, r.el), key = (r.el + '|' + n + '|' + r.ev).toLowerCase(); if (seen[key]) return; seen[key] = 1;
        var ix = String(r.ix || '').split(':')[0], p = r.p || {};
        out.push({ etf: true, k: r.i, n: n, an: r.el || 'Anbieter offen', t: r.wkn, full: (r.el || '') + ' ' + n, ix: ix, kl: r.kl, re: r.re, eth: r.th || [], sti: r.sti || [], au: { T: 'Thesaurierend', A: 'Ausschüttend' }[r.ev] || '', ter: num(r.t) && r.t > 0 ? r.t : null, d: num(p['1T']) ? p['1T'] : null, st: r.st, isin: r.i, aliases: [labels && labels.index && labels.index[ix] || ix], w: out.length });
      });
    return out;
  }
  function values(a, g) {
    if (g === 'm7') return MAG7.indexOf(a.k) >= 0 ? ['1'] : [];
    var v = a[g]; return Array.isArray(v) ? v : v ? [v] : [];
  }
  function matches(a, f) { return Object.keys(f).every(function (g) { return values(a, g).indexOf(f[g]) >= 0; }); }
  /** Liste nach Filter und Sortierung. Stärkste/Schwächste ohne Filter nur aus den 500 wichtigsten Aktien: sonst stehen dort winzige Titel. */
  function select(all, f, sort) {
    var l = all.filter(function (a) { return !a.z && matches(a, f); }), by = function (k, s) { return l.filter(function (a) { return num(a[k]); }).sort(function (a, b) { return s * (a[k] - b[k]) || a.w - b.w; }); };
    if (sort === 'up' || sort === 'dn') { if (!Object.keys(f).length && l.length && !l[0].etf) l = l.slice(0, TOP); return by('d', sort === 'up' ? -1 : 1); }
    if (sort === 'm') return by('m', -1);
    if (sort === 'ter') return by('ter', 1);
    if (sort === 'az') return l.slice().sort(function (a, b) { return a.n.localeCompare(b.n, 'de'); });
    return l;
  }
  /* ---- Adresse: #/aktien?th=ki&s=up, #/etfs?re=usa, #/maerkte, #/suche?q=… */
  var TABS = { aktien: 'akt', etfs: 'etf', maerkte: 'maerkte', suche: 'suche' };
  function parse(hash) {
    var m = /^#\/?([a-z]*)(?:\?(.*))?$/.exec(hash || '') || [], tab = TABS[m[1]] || 'jetzt', q = new URLSearchParams(m[2] || ''), K = KINDS[tab], f = {}, s = 'w';
    if (K) { K.f.map(function (x) { return x[0]; }).concat(tab === 'akt' ? ['m7'] : []).forEach(function (g) { if (q.get(g)) f[g] = q.get(g); }); if (K.sorts.some(function (x) { return x[0] === q.get('s'); })) s = q.get('s'); }
    return { tab: tab, f: f, s: s, q: q.get('q') || '' };
  }
  function address(st) {
    var q = new URLSearchParams(); if (KINDS[st.tab]) { Object.keys(st.f).forEach(function (g) { q.set(g, st.f[g]); }); if (st.s !== 'w') q.set('s', st.s); }
    var name = Object.keys(TABS).filter(function (k) { return TABS[k] === st.tab; })[0], x = q.toString(); return '#/' + (name || '') + (x ? '?' + x : '');
  }
  /* „Zuletzt gesucht“ teilt sich den Speicher mit der bisherigen Suche (gleiches Format, Adressen relativ zu /discover/). */
  function stockHash(a) { return a.eu ? '#/s/EUROPE/' + a.k : '#/s/US_REAL/' + a.k; }
  function fromHash(href) {
    var m = /^#\/s\/(?:US_REAL\/([A-Za-z0-9.-]{1,12})|EUROPE\/(ref_[A-Z0-9_]+))(?:$|\?)/.exec(href || '');
    return m ? '/aktie/#/' + (m[1] || m[2]) : /^\//.test(href || '') && !/^\/\//.test(href) ? href : '/discover/' + href;
  }
  function themeHits(q, labels) {
    var s = q.toLowerCase().trim(), ok = function (name, words) { return name.toLowerCase().indexOf(s) >= 0 || (s.length > 1 && words.split(' ').some(function (w) { return w && (s.length < 4 ? w === s : w.indexOf(s) === 0); })); };
    var out = Object.keys(TH).filter(function (k) { return ok(TH[k][0], TH[k][1]); }).map(function (k) { return ['akt', 'th', k, TH[k][0], 'Aktien']; });
    [['eth', 'themen'], ['re', 'region']].forEach(function (x) { var l = labels && labels[x[1]] || {}; Object.keys(l).forEach(function (k) { if (ok(l[k], '')) out.push(['etf', x[0], k, l[k], 'ETFs']); }); });
    return out.slice(0, 6);
  }
  /* Kachelfarbe: Plus immer grün, Minus immer rot, kräftiger bei größerer Bewegung (Owner 01.01.2027). */
  function shade(p) { var r = p == null ? 0 : Number(p.toFixed(2)); return !r ? 'z' : r > 0 ? (r < 0.5 ? 'u1' : r < 1.5 ? 'u2' : 'u3') : r > -0.5 ? 'd1' : r > -1.5 ? 'd2' : r > -3 ? 'd3' : 'd4'; }

  var api = { TH: TH, KINDS: KINDS, readStocks: readStocks, readEtfs: readEtfs, etfName: etfName, select: select, parse: parse, address: address, fromHash: fromHash, stockHash: stockHash, themeHits: themeHits, shade: shade, matches: matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!global.document) return;

  var doc = global.document, $ = function (id) { return doc.getElementById(id); }, M = global.VUMarkt, U = global.VUUI, S = global.VUCore.Search, Mem = global.VUDiscover.Memory.create();
  var body = $('ak'), input = $('ak-q'), off = $('ak-off'), sheet = $('ak-sheet'), cards = $('ml-list'), stand = $('ml-stand'), phase = $('ml-phase');
  var RECENT = 'vu-discover-recent-search-v1', WATCH = 'vu-discover-watchlist-v1';
  var stocks = [], byKey = {}, byTicker = {}, strategies = [], asOf = {}, etfs = null, labels = {}, etfState = '', terms = null, minis = {}, failed = false, st = parse(global.location.hash), shownRows = PAGE, searching = false;
  var KNOWN = ['NVDA', 'AAPL', 'TSLA', 'MSFT'], FIRST = ['ki', 'kernenergie-uran', 'raumfahrt', 'cybersecurity'], ASK = ['Was heißt KGV?', 'Welche Aktien stehen auf dem Jahreshoch?', 'Was macht ein Marktbarometer?'];
  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function store(key) { try { var x = JSON.parse(global.localStorage.getItem(key) || '[]'); return Array.isArray(x) ? x : []; } catch (_) { return []; } }
  function recent() { return store(RECENT).filter(function (r) { return r && r.n && /^(#\/|\/(?!\/))/.test(r.href || ''); }).slice(0, 6); }
  function remember(n, href) { try { global.localStorage.setItem(RECENT, JSON.stringify([{ n: n, href: href }].concat(recent().filter(function (r) { return r.href !== href; })).slice(0, 6))); } catch (_) { /* ohne Speicher keine Liste */ } }
  function day(iso) { return iso ? iso.slice(8, 10) + '.' + iso.slice(5, 7) + '.' : ''; }
  function label(g, v) { return g === 'm7' ? 'Magnificent 7' : g === 'th' ? (TH[v] || [v])[0] : g === 'sec' ? SEC[v] || v : g === 'co' ? CO[v] || v : g === 'ix' ? IX[v] || v : g === 'eth' ? (labels.themen || {})[v] || v : g === 're' ? (labels.region || {})[v] || v : g === 'sti' ? (labels.stil || {})[v] || v : v; }
  /* Kurs einer Aktie: in der Hauptsitzung der laufende Kurs, sonst der letzte Schluss (Regel: stockQuote in markt.js). Europa: immer der Schluss. fix: Ranglisten bleiben beim Schlusskurs, nach dem sie sortiert sind. */
  function quote(a, fix) { return !fix && !a.eu && M.quote(a.k, { date: asOf.us, value: a.p, pct: a.d }) || { value: a.p, pct: a.d }; }
  function price(a, fix) { var v = quote(a, fix).value; return num(v) ? M.number(v, v < 1 ? 4 : 2) + (a.eu ? ' €' : ' $') : '–'; }
  function href(a) { return a.etf ? '/vorsorge/#/etf/' + encodeURIComponent(a.k) : '/aktie/#/' + encodeURIComponent(a.k); }
  function live(a, fix) { return fix ? '' : ' data-live="' + esc(a.k) + '"'; }
  function icon(n) { return U.glyph(n, 18); }
  function spark(a) { var v = minis[a.k]; return v && v.length > 4 ? global.VUChart.sparkline(v, { width: 64, height: 30 }) : ''; }
  function line(a, fix) {
    return '<a class="ak-row ak-row--s" href="' + href(a) + '" data-a="' + esc(a.k) + '">' + U.logo(a.t) + '<span><b>' + esc(a.n) + '</b>' + (a.z ? '<small>' + (a.eu ? 'Heimatbörse' : 'US-Notierung') + ' · ' + esc(a.t) + '</small>' : '') + '</span><span class="ak-mini" aria-hidden="true" data-mini="' + esc(a.k) + '">' + spark(a) + '</span><span' + live(a, fix) + '><i>' + price(a, fix) + '</i>' + M.pill(quote(a, fix).pct) + '</span></a>';
  }
  function short(a, fix) { return '<a class="ak-row" href="' + href(a) + '" data-a="' + esc(a.k) + '">' + U.logo(a.t) + '<span><b>' + esc(a.n) + '</b></span><span' + live(a, fix) + '>' + M.pill(quote(a, fix).pct) + '</span></a>'; }
  function tile(a) { return '<a class="ak-tile" href="' + href(a) + '" data-a="' + esc(a.k) + '">' + U.logo(a.t) + '<b>' + esc(a.n) + '</b><span' + live(a) + '>' + M.pill(quote(a).pct) + '</span></a>'; }
  var MONO = { 'msci-world': 'MSCI', sp500: 'S&P', nasdaq100: 'NDX', 'ftse-allworld': 'FTSE', dax: 'DAX' };
  function eline(a) {
    var m = MONO[a.ix] || (/^msci/.test(a.ix) ? 'MSCI' : /^ftse/.test(a.ix) ? 'FTSE' : /stoxx/.test(a.ix) ? 'STOXX' : /^sp500/.test(a.ix) ? 'S&P' : a.an.slice(0, 2).toUpperCase());
    return '<a class="ak-row" href="' + href(a) + '" data-e="' + esc(a.k) + '"><span class="ak-mono" aria-hidden="true">' + esc(m) + '</span><span><b>' + esc(a.n) + '</b><small>' + esc(a.an) + (a.au ? ' · ' + a.au : '') + '</small></span><span>' + M.pill(a.d) + (a.ter == null ? '' : '<small>' + M.number(a.ter, 2) + ' % Kosten</small>') + '</span></a>';
  }
  function mline(m) { var r = M.row(m); return '<button type="button" class="ak-row" data-m="' + esc(M.keyOf(m)) + '"><span class="ak-mono ak-mono--m" aria-hidden="true">' + esc(m.name.replace(/^(USA|Deutschland) (\d+).*/, '$2J').slice(0, 2)) + '</span><span><b>' + esc(m.name) + '</b>' + (r.fresh.short ? '<small>' + esc(r.fresh.short) + '</small>' : '') + '</span><span data-market="' + esc(M.keyOf(m)) + '">' + mval(m, r) + '</span></button>'; }
  function mval(m, r) { return '<i>' + (r.value ? M.number(r.value, m.digits) + (m.unit || '') : '–') + '</i>' + M.pill(r.pct, m.rate ? ' Pkt.' : ' %'); }
  function head(t, tab, sub, extra) { return '<h2><a class="ak-more" href="' + address({ tab: tab, f: {}, s: extra || 'w' }) + '">' + t + ' <i aria-hidden="true">›</i></a>' + (sub ? '<small>' + sub + '</small>' : '') + '</h2>'; }
  function wide(t, tab) { return '<a class="ak-wide" href="' + address({ tab: tab, f: {}, s: 'w' }) + '">' + t + '</a>'; }
  function box(g) {
    var rows = g.rows.map(function (m) { return byKey[M.keyOf(m)] || { k: M.keyOf(m), t: m.stock || m.logo, n: m.name, eu: !!m.de, p: null, d: null }; }), n = rows.length, big = n % 3 === 1 ? 4 : n % 3 === 2 ? 2 : 0;
    return '<section class="ak-map"><h2>' + esc(g.name) + '</h2><div>' + rows.map(function (a, i) { var p = quote(a).pct; return '<a class="ak-box ' + shade(p) + (i < big ? ' g' : '') + '" href="' + href(a) + '" data-a="' + esc(a.k) + '" data-box="' + esc(a.k) + '"><b>' + esc(g.rows[i].name) + '</b><span>' + pct(p) + '</span></a>'; }).join('') + '</div></section>';
  }
  function pct(p) { return p == null ? '–' : Number(p.toFixed(2)) === 0 ? '0,00 %' : (p < 0 ? '▼ −' : '▲ +') + M.number(Math.abs(p), 2) + ' %'; }
  var ALL = M.GROUPS, BOXES = ALL.filter(function (g) { return g.rows.every(function (m) { return m.stock || m.de; }); }), MARKETS = ALL.filter(function (g) { return BOXES.indexOf(g) < 0; }).reduce(function (a, g) { return a.concat(g.rows); }, []);
  BOXES.forEach(function (g) { cards.querySelector('[data-g="' + g.id + '"]').hidden = true; });
  function market(key) { return MARKETS.filter(function (m) { return M.keyOf(m) === key; })[0]; }
  function strip() {
    var l = ALL[0].rows.concat([market('xyz:GOLD'), market('BTC')]).filter(function (m) { return M.row(m).value; });
    return l.map(function (m) { var r = M.row(m); return '<button type="button" class="ak-idx" data-m="' + esc(M.keyOf(m)) + '"><small>' + esc(m.name) + (r.fresh.kind === 'DAILY' ? ' · ' + esc(r.fresh.short.replace('Schluss ', '')) : '') + '</small>' + mval(m, r) + '</button>'; }).join('');
  }
  function tabs() { return '<nav class="ak-x ak-tabs" aria-label="Listen">' + [['jetzt', 'Jetzt'], ['akt', 'Aktien'], ['etf', 'ETFs'], ['maerkte', 'Märkte']].map(function (t) { return '<a href="' + address({ tab: t[0], f: {}, s: 'w' }) + '"' + (st.tab === t[0] ? ' aria-current="page"' : '') + '>' + t[1] + '</a>'; }).join('') + '</nav>'; }
  function find(key) { return byKey[key] || byTicker[key]; }
  function unique(l) { return l.filter(function (a, i) { return a && l.indexOf(a) === i; }); }
  function viewed() { return unique(Mem.recent().map(function (e) { return find(e.symbol); })).slice(0, 8); }
  function watched() { return unique(store(WATCH).map(find)).slice(0, 20); }
  function wait(what) { return '<p class="ak-none" role="status">' + what + '</p>'; }
  function etfBlock() { return etfs ? etfs.slice(0, 6).map(eline).join('') + wide('Alle ' + etfs.length.toLocaleString('de-DE') + ' ETFs', 'etf') : wait(etfState === 'ERR' ? 'Die ETF-Liste lädt gerade nicht. Bitte später noch einmal öffnen.' : 'ETFs werden geladen …'); }
  function now() {
    var seen = viewed(), list = watched(), up = select(stocks, {}, 'up').slice(0, 4), dn = select(stocks, {}, 'dn').slice(0, 4), count = stocks.filter(function (a) { return !a.z; }).length;
    var close = asOf.us === asOf.europe ? day(asOf.us) : 'USA ' + day(asOf.us) + ', Europa ' + day(asOf.europe);
    return '<div class="ak-x" id="ak-strip">' + strip() + '</div>' + tabs() +
      (seen.length ? '<section><h2>Zuletzt angesehen</h2><div class="ak-x">' + seen.map(tile).join('') + '</div></section>' : '') +
      '<section><h2><a class="ak-more" href="/discover/#/watchlist">Meine Watchlist <i aria-hidden="true">›</i></a></h2>' + (list.length ? '<div class="ak-x">' + list.map(tile).join('') + '</div>' : '<p class="ak-none">Noch leer. Tippe auf einer Aktienseite auf das Lesezeichen, dann steht die Aktie hier.</p>') + '</section>' +
      '<div class="ak-x">' + BOXES.map(box).join('') + '</div>' +
      '<section>' + head('Aktien', 'akt', 'nach Wichtigkeit') + select(stocks, {}, 'w').slice(0, 8).map(function (a) { return line(a); }).join('') + wide('Alle ' + count.toLocaleString('de-DE') + ' Aktien', 'akt') + '</section>' +
      '<section>' + head('ETFs', 'etf', 'die größten') + '<div id="ak-etf">' + etfBlock() + '</div></section>' +
      '<section><div class="ak-x">' + [['Stärkste', 'up', up], ['Schwächste', 'dn', dn]].map(function (x) { return '<div class="ak-mv">' + head(x[0], 'akt', '', x[1]) + x[2].map(function (a) { return short(a, true); }).join('') + '</div>'; }).join('') + '</div><p class="ak-none">Aus den 500 wichtigsten Aktien, Schlusskurse vom ' + close + '</p></section>';
  }
  function pool() { return st.tab === 'akt' ? stocks : etfs || []; }
  function searchIn(list, q, limit, accept) { return S.find(list, q, { get: function (a) { return { name: a.etf ? a.full : a.n, ticker: a.t, ids: a.aliases.concat(a.isin || []), wkn: S.wknFromIsin(a.isin) }; }, order: function (a, b) { return a.w - b.w; }, limit: limit, accept: accept }); }
  function listing() {
    var K = KINDS[st.tab], q = input.value.trim(), all = pool(), l = select(all, st.f, st.s), fix = st.s === 'up' || st.s === 'dn', active = Object.keys(st.f).length || st.s !== 'w';
    if (q) { var ok = new Set(l); l = searchIn(all, q, 400, function (a) { return ok.has(a); }).hits.map(function (h) { return h.item; }); }
    var body = st.tab === 'etf' && !etfs ? etfBlock() : l.slice(0, shownRows).map(st.tab === 'akt' ? function (a) { return line(a, fix); } : eline).join('') || wait('Dafür gibt es keinen Treffer. Nimm einen Filter heraus.');
    return tabs() + '<div class="ak-x ak-quick">' + K.quick.filter(function (x) { return st.tab === 'akt' || etfs; }).map(function (x) { return '<button type="button" data-quick="' + x[0] + '|' + x[1] + '" aria-pressed="' + (st.f[x[0]] === x[1]) + '">' + esc(label(x[0], x[1])) + '</button>'; }).join('') + '</div>' +
      '<div class="ak-x ak-filter">' + (active ? '<button type="button" data-reset aria-label="Filter zurücksetzen">✕</button>' : '') + K.f.map(function (x) { return '<button type="button" data-sheet="' + x[0] + '" aria-haspopup="dialog"' + (st.f[x[0]] ? ' class="on"' : '') + '>' + esc(st.f[x[0]] ? label(x[0], st.f[x[0]]) : x[1]) + ' <i aria-hidden="true">⌄</i></button>'; }).join('') + '</div>' +
      '<section><div class="ak-cnt"><h2>' + l.length.toLocaleString('de-DE') + ' ' + (l.length === 1 ? K.one : K.name) + (fix && st.tab === 'akt' ? ' <small>Schluss ' + day(asOf.us) + '</small>' : '') + '</h2><button type="button" data-sheet="sort" aria-haspopup="dialog">' + K.sorts.filter(function (x) { return x[0] === st.s; })[0][1] + ' <i aria-hidden="true">⌄</i></button></div>' + body + (l.length > shownRows ? '<button type="button" class="ak-wide" data-more>Mehr anzeigen</button>' : '') + '</section>';
  }
  function chips(l) { return '<div class="ak-chips">' + l.join('') + '</div>'; }
  function ask(t, q) { return '<a class="ak-ki" href="/ask/?q=' + encodeURIComponent(q) + '"><i aria-hidden="true">✦</i><span>' + t + '</span></a>'; }
  function search() {
    var q = input.value.trim();
    if (!q) {
      var last = recent();
      return (last.length ? '<section><div class="ak-cnt"><h2>Zuletzt gesucht</h2><button type="button" data-forget>Löschen</button></div>' + chips(last.map(function (r) { return '<a href="' + esc(fromHash(r.href)) + '">' + esc(r.n) + '</a>'; })) + '</section>' : '') +
        '<section><h2>Bekannte Namen</h2>' + KNOWN.map(find).filter(Boolean).map(function (a) { return line(a); }).join('') + '</section>' +
        '<section><h2>Themen</h2>' + chips(FIRST.map(function (t) { return '<a href="' + address({ tab: 'akt', f: { th: t }, s: 'w' }) + '">' + esc(TH[t][0]) + '</a>'; })) + '</section><section class="ak-ask"><h2>Frag die KI</h2>' + ASK.map(function (t) { return ask(t, t); }).join('') + '</section>';
    }
    var A = searchIn(stocks, q, 8), E = etfs ? searchIn(etfs, q, 5) : { hits: [], exact: 0 }, lq = q.toLowerCase(), m = MARKETS.filter(function (x) { return x.name.toLowerCase().indexOf(lq) >= 0; }), th = themeHits(q, labels), sg = strategies.filter(function (s) { return lq.length > 2 && s[1].toLowerCase().indexOf(lq) >= 0; }).slice(0, 3), tm = terms ? S.terms(terms, q, 4) : [];
    var eh = E.exact || !A.exact ? E.hits : [], similar = !A.exact && A.hits.length;
    /* Ähnlich geschriebene Namen nur, wenn sonst nichts genau passt („Rüstung“ ist ein Thema, kein Tippfehler). */
    if (similar && (th.length || m.length || tm.length || sg.length)) { A.hits = []; similar = 0; if (!E.exact) eh = []; }
    var any = m.length + A.hits.length + eh.length + th.length + sg.length + tm.length;
    var stocksBlock = A.hits.length ? '<section><h2>' + (similar ? 'Meintest du?' : 'Aktien') + '</h2>' + A.hits.map(function (h) { return line(h.item); }).join('') + '</section>' : '', etfBlockHtml = eh.length ? '<section><h2>ETFs</h2>' + eh.map(function (h) { return eline(h.item); }).join('') + '</section>' : '';
    return (m.length ? '<section><h2>Märkte</h2>' + m.map(mline).join('') + '</section>' : '') + (similar && E.exact ? etfBlockHtml + stocksBlock : stocksBlock + etfBlockHtml) +
      (th.length ? '<section><h2>Themen</h2>' + chips(th.map(function (t) { var f = {}; f[t[1]] = t[2]; return '<a href="' + address({ tab: t[0], f: f, s: 'w' }) + '">' + esc(t[3]) + ' <small>' + t[4] + '</small></a>'; })) + '</section>' : '') +
      (sg.length ? '<section><h2>Strategien</h2>' + chips(sg.map(function (s) { return '<a href="/discover/#/strategien/' + esc(s[0]) + '" data-r="' + esc(s[1]) + '">' + esc(s[1]) + '</a>'; })) + '</section>' : '') +
      (tm.length ? '<section><h2>Begriffe</h2>' + tm.map(function (t) { return '<a class="ak-term" href="' + esc(t.href) + '"><b>' + esc(t.t) + '</b><small>' + esc(t.g + (t.d ? ' · ' + t.d : '')) + '</small></a>'; }).join('') + '</section>' : '') +
      (any ? '' : wait(etfs ? 'Dazu haben wir nichts gefunden.' : 'Keine Aktie gefunden, ETFs werden noch geladen …')) + '<section class="ak-ask"><h2>Frag die KI</h2>' + ask('„' + esc(q) + '“', q) + '</section>';
  }
  function draw() {
    var list = !!KINDS[st.tab]; searching = !list && (st.tab === 'suche' || doc.activeElement === input || !!input.value.trim());
    off.hidden = !(searching || input.value || doc.activeElement === input);
    input.placeholder = st.tab === 'akt' ? 'In Aktien suchen' : st.tab === 'etf' ? 'In ETFs suchen' : 'Aktie, ETF oder Thema';
    var markets = !searching && st.tab === 'maerkte';
    if (markets && cards.hidden) [].forEach.call(cards.children, function (c) { if (!c.hidden) c.open = true; });
    cards.hidden = !markets; stand.hidden = searching || list; phase.classList.toggle('ak-off', !markets);
    if (failed) { body.innerHTML = tabs() + wait('Die Aktienliste lädt gerade nicht. Bitte die Seite neu laden.'); return; }
    if (!stocks.length && !markets) { body.innerHTML = (searching ? '' : tabs()) + wait('Aktien werden geladen …'); return; }
    var keep = body.dataset.view === st.tab ? [].map.call(body.querySelectorAll('.ak-x'), function (x) { return x.scrollLeft; }) : [];
    body.innerHTML = searching ? search() : markets ? tabs() : list ? listing() : now();
    [].forEach.call(body.querySelectorAll('.ak-x'), function (x, i) { x.scrollLeft = keep[i] || 0; }); body.dataset.view = searching ? 'suche' : st.tab;
    look();
  }
  /* ---- Sichtbares: Minichart und laufender Kurs nur für Zeilen auf dem Schirm. */
  var eye = global.IntersectionObserver ? new IntersectionObserver(function (l) { l.forEach(function (x) { x.target.__in = x.isIntersecting; if (x.isIntersecting) { if (x.target.id === 'ak-etf') loadEtfs(); else mini(x.target.getAttribute('data-mini')); } }); subscribe(); }, { rootMargin: '120px' }) : null;
  function look() { if (!eye) { loadEtfs(); return; } eye.disconnect(); [].forEach.call(body.querySelectorAll('[data-mini],#ak-etf,[data-live],[data-box]'), function (n) { n.__in = false; eye.observe(n); }); }
  var timer = 0;
  function subscribe() { clearTimeout(timer); timer = setTimeout(function () { var s = {}; [].forEach.call(body.querySelectorAll('[data-live],[data-box]'), function (n) { var k = n.getAttribute('data-live') || n.getAttribute('data-box'); if (n.__in && k && !/^ref_/.test(k)) s[k] = 1; }); M.watch(Object.keys(s).slice(0, 20)); }, 250); }
  function thin(v) { var step = Math.max(1, Math.ceil(v.length / 32)); return v.filter(function (_, i) { return (v.length - 1 - i) % step === 0; }); }
  function mini(k) {
    var a = byKey[k]; if (!a || minis[k]) return; minis[k] = [];
    var url = a.eu ? '/discover/data/europe/series/' + k + '.json' : '/quant/data/market/intraday/' + asOf.us + '/' + encodeURIComponent(global.VUCore.Identity.securityIdForTicker(k)) + '.json';
    M.get(url).then(function (d) {
      var p = (d.points || []).map(function (x) { return Number(x[1]); }).filter(function (v) { return v > 0; }); minis[k] = thin(a.eu ? p.slice(-60) : p);
      [].forEach.call(body.querySelectorAll('[data-mini="' + k + '"]'), function (n) { n.innerHTML = spark(a); });
    }, function () { /* ohne Verlauf bleibt der Platz leer */ });
  }
  function loadEtfs() {
    if (etfs || etfState === 'BUSY') return; etfState = 'BUSY';
    Promise.all([M.get('/vorsorge/data/ucits/liste.json'), M.get('/vorsorge/data/ucits/gruppen.json')]).then(function (x) { labels = x[1].labels || {}; etfs = readEtfs(x[0], labels); etfState = ''; }, function () { etfState = 'ERR'; setTimeout(function () { if (etfState === 'ERR') etfState = ''; }, 15000); })
      .then(function () { var b = $('ak-etf'); if (b && !searching) b.innerHTML = etfBlock(); else if (searching || st.tab === 'etf') draw(); });
  }
  /* Neue Kurse an Ort und Stelle eintragen: Fokus, Scrollstand und Auswahl bleiben. */
  M.onPaint(function () {
    [].forEach.call(body.querySelectorAll('[data-live]'), function (n) { var a = byKey[n.getAttribute('data-live')], p = n.querySelector('i'); if (!a || a.eu) return; n.innerHTML = (p ? '<i>' + price(a) + '</i>' : '') + M.pill(quote(a).pct); });
    [].forEach.call(body.querySelectorAll('[data-box]'), function (n) { var a = byKey[n.getAttribute('data-box')]; if (!a || a.eu) return; var p = quote(a).pct; n.className = n.className.replace(/\b(z|[ud]\d)\b/, shade(p)); n.lastChild.textContent = pct(p); });
    [].forEach.call(body.querySelectorAll('[data-market]'), function (n) { var m = market(n.getAttribute('data-market')); if (m) n.innerHTML = mval(m, M.row(m)); });
    var s = $('ak-strip'), f = doc.activeElement; if (s && !(f && s.contains(f))) { var x = s.scrollLeft; s.innerHTML = strip(); s.scrollLeft = x; }
  });
  /* ---- Auswahlfenster für Filter und Sortierung. */
  function openSheet(g) {
    var K = KINDS[st.tab], opts;
    if (g === 'sort') opts = K.sorts.map(function (x) { return [x[0], x[1], null, st.s === x[0]]; });
    else {
      var f = Object.assign({}, st.f), c = {}; delete f[g];
      pool().forEach(function (a) { if (!a.z && matches(a, f)) values(a, g).forEach(function (v) { c[v] = (c[v] || 0) + 1; }); });
      opts = Object.keys(c).filter(function (v) { return g !== 'th' || TH[v]; }).sort(function (a, b) { return c[b] - c[a]; }).map(function (v) { return [v, label(g, v), c[v], st.f[g] === v]; });
    }
    sheet.innerHTML = '<div class="ak-sh"><h2 id="ak-sheet-t">' + (g === 'sort' ? 'Sortieren' : K.f.filter(function (x) { return x[0] === g; })[0][1]) + '</h2><button type="button" data-close aria-label="Schließen">✕</button></div>' + opts.map(function (o) { return '<button type="button" class="ak-opt" data-pick="' + g + '|' + esc(o[0]) + '" aria-pressed="' + o[3] + '"><span>' + esc(o[1]) + '</span>' + (o[2] == null ? '' : '<small>' + o[2].toLocaleString('de-DE') + '</small>') + '</button>'; }).join('');
    sheet.dataset.from = g; sheet.showModal(); sheet.scrollTop = 0;
  }
  function change() { shownRows = PAGE; history.replaceState(history.state, '', address(st)); draw(); }
  function cancel() { input.value = ''; input.blur(); if (st.tab === 'suche') { st = parse('#/'); history.replaceState(null, '', '#/'); } draw(); global.scrollTo(0, 0); }
  function open(key) { M.show(key); }
  function visit(a) { Mem.recordView(a.k, { universeId: a.eu ? 'EUROPE' : 'US_REAL', companyName: a.n, sector: a.sec, themes: (a.th || []).map(function (t) { return 'thema-' + t; }) }); }
  function leave() { try { sessionStorage.setItem('vu-markt-zurueck', JSON.stringify({ h: global.location.hash, y: global.scrollY, n: shownRows, q: input.value })); } catch (_) { /* dann oben beginnen */ } }
  body.addEventListener('mousedown', function (e) { if (doc.activeElement === input) e.preventDefault(); });
  doc.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('#ak a,#ak button,#ak-sheet button,#ak-off'); if (!b) return; var d = b.dataset, x;
    if (b.id === 'ak-off') cancel();
    else if (d.a || d.e) { var a = d.a ? byKey[d.a] : null; if (searching && input.value.trim()) { var hit = a || (etfs || []).filter(function (y) { return y.k === d.e; })[0]; if (hit) remember(hit.n, hit.etf ? href(hit) : stockHash(hit)); } if (a) visit(a); leave(); }
    else if (d.r) { remember(d.r, '#/strategien/' + b.getAttribute('href').split('/').pop()); leave(); }
    else if (d.m) open(d.m);
    else if ('forget' in d) { try { global.localStorage.removeItem(RECENT); } catch (_) {} draw(); }
    else if (d.sheet) openSheet(d.sheet);
    else if ('close' in d) sheet.close();
    else if ('more' in d) { var n = shownRows; shownRows += MORE; draw(); x = body.querySelectorAll('.ak-row')[n]; if (x) x.focus({ preventScroll: true }); }
    else if ('reset' in d) { st.f = {}; st.s = 'w'; change(); }
    else if (d.quick) { x = d.quick.split('|'); var was = st.f[x[0]] === x[1]; st.f = {}; if (!was) st.f[x[0]] = x[1]; change(); var same = body.querySelector('[data-quick="' + d.quick + '"]'); if (same) same.focus({ preventScroll: true }); }
    else if (d.pick) { x = d.pick.indexOf('|'); var g = d.pick.slice(0, x), v = d.pick.slice(x + 1); if (g === 'sort') st.s = v; else if (st.f[g] === v) delete st.f[g]; else st.f[g] = v; sheet.close(); change(); }
  });
  sheet.addEventListener('click', function (e) { if (e.target === sheet) sheet.close(); });
  sheet.addEventListener('close', function () { var b = body.querySelector('[data-sheet="' + sheet.dataset.from + '"]'); if (b) b.focus({ preventScroll: true }); });
  /* Zweites Tippen auf „Aktien“ in der Leiste: erst zurück zum Anfang, dann direkt in die Suche. */
  global.addEventListener('click', function (e) {
    var a = e.composedPath && e.composedPath().filter(function (n) { return n && n.tagName === 'A' && n.dataset && n.dataset.id === 'aktien'; })[0]; if (!a || e.metaKey || e.ctrlKey) return;
    e.preventDefault(); if (st.tab === 'jetzt' && !searching && global.scrollY < 40) { input.focus(); return; } input.value = ''; input.blur(); st = parse('#/'); history.pushState(null, '', '#/'); draw(); global.scrollTo(0, 0);
  }, true);
  input.addEventListener('input', function () { shownRows = PAGE; draw(); });
  input.addEventListener('focus', function () { loadEtfs(); loadTerms(); draw(); global.scrollTo(0, 0); });
  input.addEventListener('blur', function () { setTimeout(function () { if (doc.activeElement !== input && !sheet.open && !input.value) draw(); }, 200); });
  input.addEventListener('keydown', function (e) { if (e.key === 'Enter') { var r = body.querySelector('.ak-row'); e.preventDefault(); if (r && input.value.trim()) r.click(); } else if (e.key === 'Escape') cancel(); });
  doc.addEventListener('keydown', function (e) { if (e.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) { e.preventDefault(); input.focus(); } });
  global.addEventListener('hashchange', function () { st = parse(global.location.hash); shownRows = PAGE; input.value = st.tab === 'suche' ? st.q : ''; input.blur(); enter(); draw(); global.scrollTo(0, 0); });
  function enter() { if (st.tab === 'etf') loadEtfs(); if (st.tab === 'suche') { loadEtfs(); loadTerms(); input.focus(); } }
  function loadTerms() { if (!terms) M.get('/core/search-terms.json').then(function (x) { terms = x.terms || []; if (searching) draw(); }, function () {}); }
  input.value = st.q; draw(); enter();
  M.get('/markt/data/aktien.json').then(function (d) { stocks = readStocks(d); asOf = d.asOf || {}; strategies = d.strategies || []; stocks.forEach(function (a) { byKey[a.k] = a; if (!byTicker[a.t] || byTicker[a.t].z) byTicker[a.t] = a; }); }, function () { failed = true; }).then(function () {
    var back = null, nav = performance.getEntriesByType && performance.getEntriesByType('navigation')[0];
    try { back = JSON.parse(sessionStorage.getItem('vu-markt-zurueck') || 'null'); sessionStorage.removeItem('vu-markt-zurueck'); } catch (_) {}
    if (back && back.h === global.location.hash && nav && nav.type === 'back_forward') { shownRows = back.n; input.value = back.q || ''; draw(); global.scrollTo(0, back.y); } else draw();
    M.closes(asOf.us);
  });
  global.addEventListener('pageshow', function (e) { if (e.persisted && !searching && st.tab === 'jetzt') { Mem = global.VUDiscover.Memory.create(); var y = global.scrollY; draw(); global.scrollTo(0, y); } });
})(typeof globalThis !== 'undefined' ? globalThis : this);
