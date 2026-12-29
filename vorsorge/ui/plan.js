/* =========================================================================
   VISION UNIVERSE® VORSORGE — ui/plan.js
   Home, Vorsorgeplaner, Vorsorgeluecke, Kostenanalyse, Vorsorge-Monitor.
   ========================================================================= */
(function (global) {
  "use strict";
  var VS = global.VS, V = global.VUVorsorge, M = V.Math, F = VS.fmt, esc = VS.esc;

  function scenarios(plan) {
    var r = plan.returns || {};
    return [{ id: "konservativ", label: "Konservativ", annualReturn: r.konservativ }, { id: "basis", label: "Basis", annualReturn: r.basis }, { id: "optimistisch", label: "Optimistisch", annualReturn: r.optimistisch }];
  }
  /** Kontext fuer Plan-Schnappschuesse: Datenstand, Regelversionen, Portfolio-Schwankung. */
  VS.snapshotContext = function () {
    return Promise.all([VS.master().catch(function () { return null; }), VS.rules().catch(function () { return []; }),
      VS.seriesFor(VS.state.portfolio.map(function (p) { return p.symbol; })).catch(function () { return null; })]).then(function (r) {
      var m = r[0], rules = r[1], s = r[2], vol = null;
      if (m && s) { var x = V.XRay.portfolioXRay(VS.state.portfolio, m._bySymbol, s.series, {}); vol = x.risk ? x.risk.volatility.value : null; }
      var rv = {}; (rules || []).forEach(function (x) { rv[x.ruleId] = x.ruleVersion; });
      return { dataAsOf: m ? m.asOf : null, ruleVersions: rv, portfolioVol: vol };
    });
  };
  VS.currentPlan = function () { return M.plan(VS.state.plan, scenarios(VS.state.plan)); };

  /* ================================================================ HOME */
  var ROUTE_HINTS = [
    [/spar|rente|ruhestand|plan|wie viel|lücke|luecke|ziel/i, "#/plan", "Vorsorgeplaner: Wie viel muss ich sparen?"],
    [/kost|ter|gebühr|gebuehr/i, "#/kosten", "Kostenanalyse: Was kosten mich Gebühren langfristig?"],
    [/förder|foerder|zulage|altersvorsorgedepot|staat/i, "#/foerderung", "Förderrechner: Altersvorsorgedepot & Zulagen"],
    [/riester/i, "#/riester", "Riester-Analyse: Behalten oder neu ausrichten?"],
    [/kind|frühstart|fruehstart|baby/i, "#/fruehstart", "Frühstart: Vorsorge für Kinder"],
    [/anbieter|depot|broker/i, "#/anbieter", "Anbieter-Vergleich"],
    [/overlap|überschneid|ueberschneid|x-ray|xray/i, "#/portfolio", "Portfolio-X-Ray: Überschneidungen & Konzentration"],
    [/vergleich/i, "#/vergleich", "ETF-Vergleich"],
    [/was ist|erklär|erklaer|lernen|wissen/i, "#/wissen", "Wissen: Begriffe einfach erklärt"]
  ];

  /** master: Index-Objekt oder Funktion, die ein Promise darauf liefert (Startseite: erst bei Fokus/Eingabe laden). */
  function attachSearch(root, master) {
    var input = root.querySelector("#vs-q"), box = root.querySelector("#vs-suggest");
    if (!input) return;
    var get = typeof master === "function" ? master : function () { return Promise.resolve(master); };
    var timer = null;
    function show(master) {
      var q = input.value.trim();
      if (!q) { box.innerHTML = ""; return; }
      var items = [];
      if (/^[A-Za-z]{2}[A-Za-z0-9]{9}\d$/.test(q)) items.push('<li><a href="#/europa/' + esc(q.toUpperCase()) + '"><span>ISIN ' + esc(q.toUpperCase()) + ' im EU-Register öffnen</span><span class="vs-sub">Europa →</span></a></li>');
      ROUTE_HINTS.forEach(function (h) { if (h[0].test(q)) items.push('<li><a href="' + h[1] + '"><span>' + esc(h[2]) + '</span><span class="vs-sub">Öffnen →</span></a></li>'); });
      V.Master.search(master.etfs.filter(function (e) { return e.layer !== "REVIEW"; }), q, 6).forEach(function (e) {
        items.push('<li><a href="' + VS.etfHref(e) + '"><span><b>' + esc(e.symbol) + '</b> · ' + esc(e.name) + '</span><span class="vs-sub">' + esc(e.category) + '</span></a></li>');
      });
      if (!items.length) items.push('<li><a href="#/etfs?q=' + encodeURIComponent(q) + '"><span>Keine direkte Übereinstimmung – im ETF-Screener suchen</span><span>→</span></a></li>');
      box.innerHTML = '<ul role="listbox">' + items.slice(0, 9).join("") + '</ul>';
      clearTimeout(timer);
      timer = setTimeout(function () { VS.analytics.track("etf_search", { query: q.slice(0, 40) }); }, 800);
    }
    input.addEventListener("focus", function () { get().catch(function () { /* Fehler zeigt die Eingabe */ }); });
    input.addEventListener("input", function () { get().then(show, function () { /* ETF-Verzeichnis nicht erreichbar */ }); });
    root.querySelector("#vs-search-form").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var q = input.value.trim(); if (!q) return;
      var hint = ROUTE_HINTS.filter(function (h) { return h[0].test(q); })[0];
      get().then(function (m) { return m.find(q); }, function () { return null; }).then(function (exact) {
        VS.go(exact ? VS.etfHref(exact) : hint ? hint[1] : "#/etfs?q=" + encodeURIComponent(q));
      });
    });
    document.addEventListener("click", function (ev) { if (!box.contains(ev.target) && ev.target !== input) box.innerHTML = ""; });
  }
  VS.attachSearch = attachSearch;

  var CORE = ["URTH","SPY","EEM","QQQ","FEZ","IWM"];
  var CORE_TITLE = { URTH: "Aktien Welt", SPY: "Aktien USA", EEM: "Schwellenländer", QQQ: "USA Technik", FEZ: "Aktien Europa", IWM: "US-Nebenwerte" };
  VS.CORE_TITLE = CORE_TITLE;
  /* Konzept EHV (VX02): ein Weg in drei Schritten statt acht Einstiegen. Vergleichen, Förderung, Veränderungen und Wissen
     bleiben erreichbar und gehören je zu einem Schritt (VS.WAY, auch am Ende jeder Ansicht). Planer, Beispielrechnung
     und Förderung bleiben inhaltlich unverändert; die großen Indizes nennen den US-Fonds als Marktabbild. */
  var BIG = [["URTH", "Aktien Welt"], ["SPY", "Aktien USA"], ["EEM", "Schwellenländer"]];
  /* App-Konzept 2 (Owner 16.11.2026: Vorsorge „genau in diesem gleichen Design des Prototyps“): der Prototyp hat für Vorsorge
     keinen eigenen Bildschirm; der Start setzt sich aus seinen Bausteinen zusammen (#quant: Kopfkachel mit Bogen und
     Verlaufsfläche, Kacheln mit Zahl und Säulen; #quant/#supertrader: Schiene; #ich: Zeilenliste und neongrüne Kachel; Weiter).
     Inhalte wie bisher: Beispielrechnung (Planer-Engine), Weg in drei Schritten, 10-Euro-Sparplan, Förderung (Regelwerk), Indizes. */
  /* Kopfkachel (Owner 20.12.2026: „52 % sind nichtssagend“): oben steht die Antwort auf „Wie viel muss ich sparen?“,
     also die nötige Sparrate für den Wunsch, daneben was du heute sparst, und was davon im Altersvorsorgedepot die Zulage trägt.
     Gerechnet nur mit Planer-Engine (requiredMonthly, mittleres Szenario) und Förder-Engine. */
  var heroRule = null;
  function eurN(v) { return F.eur(v).replace(/ €/, "\u00a0€"); }
  /* Eigenanteil im AV-Depot: Förder-Engine (ownShare), mit dem Höchstbetrag, der im Jahr eingezahlt werden darf. */
  function ownWithZulage(req) {
    return heroRule && V.Funding && req > 0 ? V.Funding.ownShare(heroRule, req) : null;
  }
  VS.needHero = function (p, base) {
    var pl = VS.state.plan, gap = Math.max(0, (pl.desiredIncome || 0) - (pl.existingIncome || 0));
    var req = base.requiredMonthly, cur = pl.monthly || 0;
    var foot = '<span class="vsp-xs vsp-mut vsp-b7 vs-nh-f">Bei ' + F.pct(base.annualReturn, 0) + ' pro Jahr · ' + p.input.age + ' → ' + p.input.targetAge + ' Jahre · Wunsch ' + eurN(pl.desiredIncome) + ' im Monat in heutiger Kaufkraft</span>';
    if (!gap) return '<span class="vsp-num vs-nh-n">0\u00a0€</span><h1 class="vsp-lage vs-nh-h">musst du extra sparen</h1><span class="vsp-sm vsp-mut vsp-b7">Rente und Einkünfte (' + eurN(pl.existingIncome) + ') decken deinen Wunsch schon.</span>' + foot;
    if (!(req >= 0) || !isFinite(req)) return '<h1 class="vsp-lage vs-nh-h">Zu wenig Zeit bis zur Rente</h1><span class="vsp-sm vsp-mut vsp-b7">Setze das Rentenalter später, dann rechnen wir die Sparrate.</span>' + foot;
    req = Math.ceil(req / 5) * 5;
    var mx = Math.max(req, cur, 1), ok = cur >= req;
    var own = ownWithZulage(req);
    var bar = function (lbl, v, hi) { return '<span class="vs-nh-b"><span class="vs-nh-bl"><span>' + lbl + '</span><b class="num">' + eurN(v) + '</b></span><span class="vs-nh-bt"><i class="' + (hi ? "is-hi" : "") + '" style="width:' + Math.max(2, v / mx * 100).toFixed(1) + '%"></i></span></span>'; };
    return '<span class="vsp-num vs-nh-n">' + eurN(req) + '</span>' +
      '<h1 class="vsp-lage vs-nh-h">im Monat für deinen Wunsch</h1>' +
      '<span class="vs-nh-bars">' + bar("Nötig", req, true) + bar("Du sparst", cur, false) + '</span>' +
      '<span class="vsp-sm vsp-b7 vs-nh-s">' + (ok ? "Deine Sparrate reicht, " + eurN(cur - req) + " Puffer im Monat." : "Es fehlen " + eurN(req - cur) + " im Monat.") + '</span>' +
      (own && own.monthly === null ? '<span class="vs-nh-z"><b>Ins Altersvorsorgedepot passen höchstens ' + eurN(own.maxMonthly) + ' im Monat je Vertrag</b><span>Den Rest musst du außerhalb sparen, ohne Zulage</span></span>' :
        own && own.monthly < req ? '<span class="vs-nh-z"><b>Im Altersvorsorgedepot: ' + eurN(own.monthly) + ' Eigenanteil</b><span>den Rest legt der Staat als Zulage dazu</span></span>' : "") +
      foot;
  };
  VS.startHero = function (rule) {
    var pl = VS.state.plan, m = pl.monthly || 0, start = "2027-01-01", today = new Date().toISOString().slice(0, 10);
    var days = Math.ceil((Date.parse(start) - Date.parse(today)) / 864e5);
    var pill = days > 1 ? "Startet in " + days + " Tagen · 1. Januar 2027" : days === 1 ? "Startet morgen · 1. Januar 2027" : "Seit 1. Januar 2027";
    var z = rule && V.Funding ? V.Funding.altersvorsorgedepot(rule, { ownContribution: m * 12 }) : null, mf = (rule && rule.maximumFunding) || {};
    var req = VS.currentPlan().scenarios[1].requiredMonthly;
    return '<span class="vs-st-pill">' + pill + '</span>' +
      '<span class="vsp-num vs-nh-n">' + (z ? eurN(z.total) : "…") + '</span>' +
      '<h1 class="vsp-lage vs-nh-h">Zulage vom Staat im Jahr</h1>' +
      '<span class="vsp-sm vsp-mut vsp-b7">bei ' + eurN(m) + ' eigener Sparrate im Monat' + (mf.childAllowancePerChildPerYear ? ', plus bis zu ' + eurN(mf.childAllowancePerChildPerYear) + ' je Kind' : "") + '</span>' +
      '<span class="vs-st-go"><a class="vs-st-a" href="#/plan"><small>Wie viel muss ich sparen?</small><b>' + (isFinite(req) && req > 0 ? eurN(Math.ceil(req / 5) * 5) + ' im Monat' : "Planer") + ' ›</b></a>' +
      '<a class="vs-st-a" href="#/etfs"><small>Welche ETFs gibt es?</small><b>ETF-Charts ›</b></a></span>';
  };
  VS.heroRules = function () {
    if (heroRule) return Promise.resolve(heroRule);
    return VS.rules().then(function (rs) { heroRule = V.Funding.selectRule(rs, "DE-ALTERSVORSORGEDEPOT", "2027-01-01") || null; return heroRule; }).catch(function () { return null; });
  };
  VS.views.home = function (r) {
    var U = VS.U, pl = VS.state.plan, done = VS.state.planDone;
    var p = VS.currentPlan(), base = p.scenarios[1], cur = done ? 2 : 1;
    var path = []; for (var y = 0; y <= p.years; y++) path.push(M.inflationAdjustedValue(M.futureValue({ start: pl.start, lumpSum: pl.lumpSum, monthly: pl.monthly, years: y, annualReturn: base.annualReturn, annualCost: pl.cost }).nominal, y, pl.inflation));
    var att = base.goalAttainment;
    /* Start eigene Kopfkachel (Owner 20.12.2026: „Start und Planer sehen gleich aus“): der Start zeigt das Altersvorsorgedepot
       (Starttermin, Zulage zur eigenen Sparrate) und führt in Planer und ETFs; die nötige Sparrate steht nur im Planer. */
    var head = '<header class="vs-intro vsp-head"><div class="vsp-tile vsp-markt vs-st">' +
      '<span class="vsp-eb">Altersvorsorgedepot</span>' +
      '<span class="vs-st-in" id="vs-home-nh">' + VS.startHero(null) + '</span>' +
      '<span class="vsp-mline">' + VS.area(path, 402, 38) + '</span></div>' +
      '<p class="vsp-cap">' + VS.bsp("Beispielrechnung") + ' <span>Rechnen, verstehen, anfangen. Ohne Produktverkauf, mit amtlichen Regeln.</span></p></header>';
    /* Beispielrechnung: drei Kacheln wie „Heute im Markt“ (Zahl 34 px, Säulen; die Basis neongrün). */
    var reals = p.scenarios.map(function (s) { return s.real; });
    var calc = VS.sh(done ? "Dein Plan" : "Beispielrechnung", "#/plan", "Selbst rechnen") +
      '<div class="vsp-px vsp-today">' + p.scenarios.map(function (s, i) {
        return '<a class="vsp-tile vsp-tap vsp-stat" href="#/plan"><span class="vsp-num' + (s.id === "basis" ? " vsp-lc" : "") + '" style="font-size:23px">' + F.eurK(s.real).replace(" Tsd. €", "").replace(" Mio. €", " Mio.").replace(" €", "") + '</span>' +
          '<span class="vsp-xs vsp-mut vsp-b7">' + (/Mio/.test(F.eurK(s.real)) ? "Mio. €" : /Tsd/.test(F.eurK(s.real)) ? "Tsd. €" : "€") + ' bei ' + F.pct(s.annualReturn, 0) + ' pro Jahr</span><span class="vsp-stat-b">' + VS.colBars(reals, 86, 34, i) + '</span></a>';
      }).join("") + '</div>' +
      '<p class="vsp-px vsp-xs vsp-mut vsp-b7 vsp-mt8">' + F.eur(pl.monthly) + ' im Monat · ' + p.input.age + ' → ' + p.input.targetAge + ' Jahre · Vermögen in heutiger Kaufkraft' + (done ? "" : " · Standardannahmen") + '</p>' +
      (done ? '<div class="vsp-px vsp-mt8">' + VS.trackVerdict(V.Monitor.onTrack(base.goalAttainment)) + '</div>' : "");
    /* Der Weg: Schiene aus drei Kacheln (Prototyp stil(): Zahl 46 px neongrün, Titel, Satz, Bereiche als Pillen). */
    var way = '<nav aria-label="Dein Weg in drei Schritten">' + VS.sh("Dein Weg in drei Schritten") + '<div class="vsp-rail">' + VS.WAY.map(function (w, i) {
      return '<a class="vsp-tile vsp-tap vsp-step' + (i + 1 === cur ? " is-on" : "") + '" href="' + w[1] + '"' + (i + 1 === cur ? ' aria-current="step"' : "") + '><span class="vsp-num vsp-lc" style="font-size:31.5px">' + (i + 1) + '</span><b class="vsp-b8">' + VS.esc(w[0]) + '</b><span class="vsp-xs vsp-mut">' + VS.esc(w[2]) + '</span>' +
        '<span class="vsp-pills">' + w[3].map(function (n) { return '<span class="vsp-pill vsp-pill--dk">' + VS.esc(n[2]) + '</span>'; }).join("") + '</span></a>';
    }).join("") + '</div></nav>';
    /* 10-Euro-Sparplan: neongrüne Kachel mit schwarzem Knopf (Prototyp #ich „Deine Woche“). */
    var hero = '<div class="vsp-px vsp-sect"><a class="vsp-tile vsp-tap vsp-lime" href="#/start"><span class="vsp-eb">Neu hier?</span><span class="vsp-num vsp-limet">Mit 10&nbsp;€ im Monat anfangen</span><span class="vsp-sm vsp-b7">6 Fragen, 3 Minuten. Mit Beispielrechnung, ETF und Förderung.</span><span class="vsp-btn vsp-btn--bk">Los geht’s</span></a></div>';
    var funding = '<section id="vs-home-fd">' + VS.sh("Was der Staat ab 2027 dazulegt", "#/foerderung", "Förderung") + '<div class="vsp-px vsp-today"><div class="vsp-tile vsp-stat"><span class="vsp-num">…</span></div><div class="vsp-tile vsp-stat"><span class="vsp-num">…</span></div><div class="vsp-tile vsp-stat"><span class="vsp-num">…</span></div></div></section>';
    var etfs = '<section id="vs-home-world">' + VS.sh("Die großen Indizes", "#/etfs", "Alle ETFs") + '<div class="vsp-px"><div class="vsp-tile vsp-list"><div class="vs-loading">ETF-Verzeichnis wird geladen …</div></div></div></section>';
    VS.heroRules().then(function (rl) { var el = document.getElementById("vs-home-nh"); if (rl && el) el.innerHTML = VS.startHero(rl); });
    var root = VS.render(head + calc + way + hero + funding + etfs,
      { dm: [["Beispielrechnung", "Planer-Formel mit " + (done ? "deinen gespeicherten Angaben" : "Standardannahmen") + ": " + F.eur(pl.monthly) + " im Monat, " + F.eur(pl.start) + " Startvermögen, Kosten " + F.pct(pl.cost, 2) + ", Inflation " + F.pct(pl.inflation, 1) + ", Szenarien 3 / 5 / 7 % pro Jahr vor Kosten. Heutige Kaufkraft: was das Geld nach Inflation heute wert wäre. Der Bogen zeigt, welchen Teil der Lücke zwischen Rente und Wunsch das Vermögen im mittleren Szenario deckt; die Fläche den Verlauf bis zum Rentenbeginn. Keine Prognose."]] });

    VS.rules().then(function (rules) {
      var avd = rules.filter(function (x) { return x.ruleId === "DE-ALTERSVORSORGEDEPOT"; })[0] || rules[0], mf = avd.maximumFunding || {};
      var kt = function (v, l, lime) { return '<a class="vsp-tile vsp-tap vsp-stat" href="#/foerderung"><span class="vsp-num' + (lime ? " vsp-lc" : "") + '" style="font-size:23px">' + VS.esc(F.eur(v).replace(" €", "")) + '</span><span class="vsp-xs vsp-mut vsp-b7">€ ' + VS.esc(l) + '</span></a>'; };
      root.querySelector("#vs-home-fd").innerHTML = VS.sh("Was der Staat ab 2027 dazulegt", "#/foerderung", "Förderung") + '<div class="vsp-px vsp-today vs-kt3--fd">' + kt(mf.basicAllowancePerYear, "Grundzulage im Jahr", true) +
        kt(mf.childAllowancePerChildPerYear, "je Kind im Jahr") + kt(mf.careerStarterOneTime, "einmalig unter 25") + '</div>';
    }).catch(function () { root.querySelector("#vs-home-fd").innerHTML = VS.sh("Was der Staat ab 2027 dazulegt") + '<div class="vsp-px">' + U.blank("Die Förderregeln konnten nicht geladen werden.") + '</div>'; });

    VS.masterFor(BIG.map(function (b) { return b[0]; })).then(function (m) {
      var world = root.querySelector("#vs-home-world");
      var rows = BIG.map(function (b) { var e = m._bySymbol[b[0]]; return e ? [b, e] : null; }).filter(Boolean);
      var last = rows.reduce(function (d, x) { var pd = (x[1].m && x[1].m.priceDate) || ""; return pd > d ? pd : d; }, "");
      /* Zeilenliste wie die Watchlist im Prototyp (#ich): Logo, Name, Index, Mini-Verlauf (53 Wochen), Pille 12 Monate. */
      world.innerHTML = VS.sh("Die großen Indizes", "#/etfs", "Alle ETFs") + '<div class="vsp-px"><div class="vsp-tile vsp-list vs-bigidx">' + rows.map(function (x) {
        var e = x[1], v = e.m && e.m.p ? e.m.p["1Y"] : null;
        return '<a class="vsp-row vsp-tap" href="' + (VS.indexHref ? VS.indexHref(e) : VS.etfHref(e)) + '" data-sym="' + VS.esc(e.symbol) + '">' + VS.logo(e.symbol) + '<span class="vsp-f1"><b class="vsp-b8">' + VS.esc(x[0][1]) + '</b><span class="vsp-xs vsp-mut">' + VS.esc(e.index || "") + '</span></span>' +
          '<span class="vsp-spark" aria-hidden="true"></span><span class="vsp-chgc"><small class="vsp-xs vsp-mut vsp-b7">12 Monate</small>' + VS.chg(v) + '</span></a>';
      }).join("") + '</div>' +
        '<p class="vsp-xs vsp-mut vsp-b7 vsp-mt8">' + VS.esc("Gemessen an US-Fonds als Marktabbild" + (last ? ", Kurse bis " + F.date(last) : "") + ". Kaufbar in der EU sind UCITS-ETFs auf denselben Index." + " Veränderung in US-Dollar, ohne Ausschüttungen.") + '</p></div>';
      if (global.VUChart) [].forEach.call(world.querySelectorAll(".vsp-row[data-sym] .vsp-spark"), function (el) {
        VS.weekly(el.parentNode.getAttribute("data-sym")).then(function (w) { if (w && w.length > 2) el.innerHTML = global.VUChart.sparkline(w.slice(-53).map(function (q) { return q[1]; }), { width: 64, height: 30 }); });
      });
      VS.dm([["Die großen Indizes", "12-Monats-Veränderung der US-Fonds " + rows.map(function (x) { return VS.esc(x[1].symbol); }).join(", ") + " als Marktabbild" + (last ? ", letzter Kurs " + F.date(last) : "") + ". Mini-Verlauf: die letzten 53 Wochenkurse."]], m.asOf);
    }).catch(function () { root.querySelector("#vs-home-world").innerHTML = VS.sh("Die großen Indizes") + '<div class="vsp-px">' + U.blank("Das ETF-Verzeichnis ist nicht erreichbar. Planer und Rechner funktionieren weiter.") + '</div>'; });
  };


  /* ============================================================== PLANER */
  var started = false;
  /* V02 (Redesign 2027): Regler oben, ein Ergebnis mit Urteil, der eine Chart (Basis als Linie, Szenarien
     gestrichelt), Stellschrauben, Kosten, Annahmen im Sheet, Profi-Tabelle. Gerechnet wird nur in der Engine. */
  var SLIDERS = [["age", "Dein Alter", "Jahre", 18, 70, 1], ["targetAge", "Rente ab", "Jahre", 55, 75, 1], ["monthly", "Sparrate", "€ / Monat", 0, 2000, 10],
    ["start", "Schon gespart", "€", 0, 200000, 1000], ["desiredIncome", "Wunsch im Alter", "€ / Monat", 500, 6000, 50]];
  var SC_LBL = { konservativ: "vorsichtig", basis: "mittel", optimistisch: "gut" };
  function fill(inp) { inp.style.setProperty("--p", ((inp.value - inp.min) / (inp.max - inp.min) * 100).toFixed(1) + "%"); }
  VS.views.plan = function (r) {
    var pl = VS.state.plan, sp = VS.state.sparplan;
    var nf = function (v) { return Number(v).toLocaleString("de-DE"); };
    /* App-Konzept 2: Kopfkachel wie der Start (Bogen = Zielerreichung im mittleren Szenario, Fläche = Vermögensverlauf),
       darunter die Angaben als Regler in einer Kachel; alles Weitere in den Bausteinen des Prototyps. */
    var root = VS.render('<header class="vs-intro vsp-head"><div class="vsp-tile vsp-markt" id="vs-plan-head"><span class="vsp-eb">Wie viel muss ich sparen?</span>' +
      '<span class="vs-nh" id="vs-plan-g"></span><span class="vsp-mline" id="vs-plan-gl"></span></div>' +
      '<p class="vsp-cap">' + VS.bsp("Beispielrechnung") + ' <span>Fünf Angaben, drei Beispiele. In heutiger Kaufkraft gerechnet.</span></p></header>' +
      (sp && !VS.state.planDone ? '<div class="vu-box vu-box--line vs-row-sb" style="margin-top:14px"><span class="vu-sm">Dein Sparplan aus dem 10-Euro-Ablauf: <b>' + F.eur(sp.amount) + ' im Monat</b>, ' + esc(sp.index) + '.</span><button type="button" class="vu-btn vu-btn--sm" id="vs-take-sp">Als Sparrate nehmen</button></div>' : "") +
      VS.sh("Deine Angaben") + '<form class="vu-box vs-sliders" id="vs-plan-form" novalidate>' + SLIDERS.map(function (s) { return VS.slider(s[0], s[1], pl[s[0]], { unit: s[2], min: s[3], max: s[4], step: s[5], fmt: nf }); }).join("") + '</form>' +
      '<p class="vu-xs vu-mu" style="margin-top:6px">Gesetzliche Rente und andere Einkünfte: <b>' + F.eur(pl.existingIncome) + ' / Monat</b> · <button type="button" class="vs-link" data-open="annahmen">ändern</button></p>' +
      '<div id="vs-plan-zl"></div><div id="vs-plan-out"></div>' +
      '<details class="vu-more" id="vs-luecke"' + (r.args[0] === "luecke" ? " open" : "") + '><summary>Vorsorgelücke und was Warten kostet</summary><div class="vu-more-body" id="vs-gap-out"></div></details>',
      { dm: [["Annahmen", "Szenarien " + F.pct(pl.returns.konservativ, 0) + " / " + F.pct(pl.returns.basis, 0) + " / " + F.pct(pl.returns.optimistisch, 0) + " pro Jahr vor Kosten, Kosten " + F.pct(pl.cost, 2) + ", Inflation " + F.pct(pl.inflation, 1) + ", Auszahldauer " + pl.payoutYears + " Jahre. Gespeichert wird nur in diesem Browser."]] });
    var form = root.querySelector("#vs-plan-form");
    form.querySelectorAll("input[type=range]").forEach(fill);
    function read() {
      SLIDERS.forEach(function (s) { var el = form.querySelector("#" + s[0]); VS.state.plan[s[0]] = Number(el.value); root.querySelector("#" + s[0] + "-out").textContent = nf(el.value); fill(el); });
      if (VS.state.plan.targetAge <= VS.state.plan.age) {
        /* Regler gekoppelt (Prüfung 29.11.2026): Rentenalter mindestens Alter + 1, und der Regler zeigt, womit gerechnet wird. */
        VS.state.plan.targetAge = VS.state.plan.age + 1;
        var ta = form.querySelector("#targetAge");
        ta.value = String(VS.state.plan.targetAge); root.querySelector("#targetAge-out").textContent = nf(ta.value); fill(ta);
      }
      VS.save();
    }
    function draw() { drawZulage(root.querySelector("#vs-plan-zl")); drawPlan(root.querySelector("#vs-plan-out")); drawGap(root.querySelector("#vs-gap-out")); }
    root.querySelector("#vs-plan-zl").addEventListener("click", function (ev) {
      var k = ev.target.closest && ev.target.closest("[data-kids],[data-ky]"); if (!k) return;
      if (k.hasAttribute("data-ky")) VS.state.plan.kidYears = Number(k.getAttribute("data-ky")); else VS.state.plan.kids = Number(k.getAttribute("data-kids")); VS.save(); drawZulage(root.querySelector("#vs-plan-zl"));
    });
    form.addEventListener("input", function () { if (!started) { VS.analytics.track("planner_start", {}); started = true; } read(); draw(); });
    var take = root.querySelector("#vs-take-sp");
    if (take) take.onclick = function () { form.querySelector("#monthly").value = sp.amount; read(); draw(); take.closest(".vu-box").remove(); };
    root.addEventListener("click", function (ev) {
      var b = ev.target.closest && ev.target.closest("[data-open],[data-save]");
      if (!b) return;
      if (b.hasAttribute("data-save")) return save(b);
      assumptions();
    });
    function save(b) {
      var p = VS.currentPlan();
      VS.state.planDone = true; VS.state.snapshot = V.Monitor.snapshotPlan(p, VS.state.portfolio, new Date().toISOString().slice(0, 10)); VS.save();
      VS.snapshotContext().then(function (ctx) { VS.state.snapshot = V.Monitor.snapshotPlan(p, VS.state.portfolio, VS.state.snapshot.at, ctx); VS.save(); });
      VS.analytics.track("planner_complete", { years: p.years });
      b.textContent = "Gespeichert"; setTimeout(function () { b.textContent = "Plan speichern"; }, 2500);
    }
    function assumptions() {
      var x = VS.state.plan;
      var el = VS.sheet("vs-ann", "Annahmen", '<div class="vs-row-sb">' + VS.bsp("Beispiel") + '</div><p class="vu-sm vu-mu" style="margin-top:6px">So rechnen wir. Alles änderbar, nichts davon ist versprochen.</p>' +
        '<form id="vs-ann-form" class="vs-form" style="margin-top:12px">' +
        VS.field("existingIncome", "Rente und andere Einkünfte", x.existingIncome, { min: 0, max: 100000, unit: "€ / Monat, heutige Kaufkraft" }) +
        VS.field("rk", "Rendite vorsichtig", (x.returns.konservativ * 100).toFixed(1), { min: -20, max: 20, step: 0.5, unit: "% pro Jahr vor Kosten" }) + VS.field("rb", "Rendite mittel", (x.returns.basis * 100).toFixed(1), { min: -20, max: 20, step: 0.5, unit: "% pro Jahr" }) +
        VS.field("ro", "Rendite gut", (x.returns.optimistisch * 100).toFixed(1), { min: -20, max: 20, step: 0.5, unit: "% pro Jahr" }) + VS.field("cost", "Laufende Kosten (ETF + Depot)", (x.cost * 100).toFixed(2), { min: 0, max: 5, step: 0.05, unit: "% pro Jahr" }) +
        VS.field("inflation", "Inflation", (x.inflation * 100).toFixed(1), { min: -2, max: 10, step: 0.1, unit: "% pro Jahr" }) + VS.field("lumpSum", "Einmalanlage", x.lumpSum, { min: 0, max: 10000000, unit: "€ heute" }) +
        VS.field("payoutYears", "Auszahldauer", x.payoutYears, { min: 1, max: 50, unit: "Jahre" }) + '</form>' +
        VS.help("Rendite: wie stark das Geld im Jahr im Schnitt wächst. Auch Jahre mit Verlust sind möglich.") +
        '<button type="button" class="vu-btn vu-btn--block" id="vs-ann-ok" style="margin-top:14px">Übernehmen</button>');
      el.querySelector("#vs-ann-ok").onclick = function () {
        var f = el.querySelector("#vs-ann-form"), n = function (id, d, s) { return VS.readNum(f, id, d, s); };
        Object.assign(VS.state.plan, { existingIncome: n("existingIncome", 0), cost: n("cost", 0.3, 0.01), inflation: n("inflation", 2, 0.01), lumpSum: n("lumpSum", 0), payoutYears: Math.round(n("payoutYears", 25)),
          returns: { konservativ: n("rk", 3, 0.01), basis: n("rb", 5, 0.01), optimistisch: n("ro", 7, 0.01) } });
        VS.save(); VS.U.closeSheet(el); VS.views.plan(r);
      };
    }
    draw();
  };

  /* Zulage im Altersvorsorgedepot zur Sparrate (Owner 20.12.2026: „wenn ich 150 € Sparrate habe, wie sich die Zulage ändert“).
     Gerechnet nur mit der Förder-Engine und dem amtlichen Regelwerk. */
  var zlRule = null;
  function drawZulage(el) {
    if (!el) return;
    var Fd = V.Funding;
    if (!zlRule) {
      el.innerHTML = '<div class="vs-loading">Zulage wird berechnet …</div>';
      return VS.rules().then(function (rs) { zlRule = Fd.selectRule(rs, "DE-ALTERSVORSORGEDEPOT", "2027-01-01") || false; drawZulage(el); }).catch(function () { el.innerHTML = ""; });
    }
    if (zlRule === false) { el.innerHTML = ""; return; }
    var pl = VS.state.plan, p = VS.currentPlan(), base = p.scenarios[1], kids = Math.max(0, Math.min(3, pl.kids || 0));
    var calc = function (m) { return Fd.altersvorsorgedepot(zlRule, { ownContribution: m * 12, children: Array.from({ length: kids }, function () { return { hasChildBenefit: true }; }) }); };
    var ky = pl.kidYears || Fd.DEFAULT_CHILD_YEARS, split = Fd.contractSplit(zlRule, pl.monthly);
    var z = calc(pl.monthly), cr = zlRule.contributionRules || {}, capM = cr.maximumSubsidizedOwnContribution ? cr.maximumSubsidizedOwnContribution / 12 : null;
    var sched = Fd.allowanceSchedule(zlRule, { ownContribution: pl.monthly * 12, children: Array.from({ length: kids }, function () { return { hasChildBenefit: true, years: ky }; }) }, p.years);
    var extra = M.inflationAdjustedValue(M.futureValueVarying({ years: p.years, annualReturn: base.annualReturn, annualCost: pl.cost }, sched.perYear).nominal, p.years, pl.inflation);
    var steps = [25, 50, 100, 150, 200, 300].filter(function (m) { return m !== pl.monthly; }).concat([pl.monthly]).sort(function (a, b) { return a - b; });
    var row = function (m) { var x = calc(m), on = m === pl.monthly;
      return '<div class="vs-zl-r' + (on ? " is-on" : "") + '"><span>' + F.eur(m) + ' im Monat</span><span class="num">' + (x.eligible ? F.eur(x.total) : "–") + '</span><span class="num vsp-mut">' + (x.eligible ? "+" + F.pct(x.fundingRate, 0) : "zu wenig") + '</span></div>'; };
    el.innerHTML = VS.sh("Staatliche Zulage", "#/foerderung", "Förderung") +
      '<div class="vsp-tile vs-zl">' +
      '<div class="vs-zl-top"><span class="vsp-num vsp-lc" style="font-size:28.5px">' + F.eur(z.total) + '</span><span class="vsp-sm vsp-b7">Zulage im Jahr bei ' + F.eur(pl.monthly) + ' im Monat</span></div>' +
      (z.eligible ? '<div class="vs-zl-kv"><span>Grundzulage</span><b class="num">' + F.eur(z.basicAllowance) + '</b></div>' + (kids ? '<div class="vs-zl-kv"><span>Kinderzulage (' + kids + (kids === 1 ? " Kind" : " Kinder") + ')</span><b class="num">' + F.eur(z.childAllowance) + '</b></div>' : "") +
        '<div class="vs-zl-kv"><span>Auf jeden eigenen Euro</span><b class="num">+' + F.pct(z.fundingRate, 0) + '</b></div>' +
        '<div class="vs-zl-kv"><span>Mehr Vermögen mit ' + p.input.targetAge + '</span><b class="num">+' + F.eurK(extra) + '</b></div>'
        : '<p class="vsp-sm vsp-mut">' + esc(z.reason || "Keine Zulage.") + '</p>') +
      '<div class="vs-zl-kids"><span class="vsp-xs vsp-mut vsp-b7">Kinder mit Kindergeld</span><span class="vs-zl-seg">' + [0, 1, 2, 3].map(function (k) { return '<button type="button" data-kids="' + k + '"' + (k === kids ? ' class="is-on" aria-pressed="true"' : ' aria-pressed="false"') + '>' + (k === 3 ? "3+" : k) + '</button>'; }).join("") + '</span></div>' +
      (kids ? '<div class="vs-zl-kids"><span class="vsp-xs vsp-mut vsp-b7">Kindergeld läuft noch (Annahme)</span><span class="vs-zl-seg"><button type="button" data-ky="' + Math.max(1, ky - 1) + '" aria-label="Ein Jahr weniger">−</button><span class="vs-zl-yr">' + ky + (ky === 1 ? " Jahr" : " Jahre") + '</span><button type="button" data-ky="' + Math.min(25, ky + 1) + '" aria-label="Ein Jahr mehr">+</button></span></div>' : "") +
      (split.outside > 0 ? '<p class="vsp-sm vsp-b7" data-split>Je Vertrag passen höchstens ' + F.eur(split.maxMonthly) + ' im Monat (' + F.eur(split.maxMonthly * 12) + ' im Jahr) ins Altersvorsorgedepot. ' + F.eur(split.outside) + ' von deinen ' + F.eur(pl.monthly) + ' liegen daneben im freien Depot, ohne Zulage.</p>' : "") +
      '<div class="vsp-xs vsp-mut vsp-b7 vsp-mt8">So ändert sich die Zulage mit der Sparrate</div><div class="vs-zl-tbl">' + steps.map(row).join("") + '</div>' +
      '<p class="vsp-xs vsp-mut vsp-mt8">Altersvorsorgedepot ab 2027. ' + (capM ? 'Gefördert wird der Eigenbeitrag bis ' + F.eur(capM) + ' im Monat; darüber steigt die Zulage nicht. ' : "") +
      'Mehr Vermögen: Zulage jedes Jahr mit angelegt' + (kids ? ', Kinderzulage nur solange Kindergeld läuft (' + ky + (ky === 1 ? ' Jahr' : ' Jahre') + ' angenommen)' : '') + ', ' + F.pct(base.annualReturn, 0) + ' pro Jahr, heutige Kaufkraft. Beispielrechnung, ohne Steuern.</p></div>';
  }

  function drawPlan(out) {
    var p = VS.currentPlan(), pl = VS.state.plan, base = p.scenarios[1], U = VS.U;
    var track = V.Monitor.onTrack(base.goalAttainment);
    var order = [p.scenarios[1], p.scenarios[0], p.scenarios[2]];
    var paths = order.map(function (s) {
      var pts = [];
      for (var y = 0; y <= p.years; y++) {
        var fv = M.futureValue({ start: pl.start, lumpSum: pl.lumpSum, monthly: pl.monthly, years: y, annualReturn: s.annualReturn, annualCost: pl.cost }).nominal;
        pts.push([p.input.age + y, M.inflationAdjustedValue(fv, y, pl.inflation)]);
      }
      return { label: F.pct(s.annualReturn, 0) + " · " + (SC_LBL[s.id] || s.label), points: pts };
    });
    var levers = M.leverAnalysis(pl, pl.returns.basis).levers;
    var fee = M.feeImpact({ start: pl.start, lumpSum: pl.lumpSum, inflation: pl.inflation, monthly: pl.monthly, years: p.years, annualReturn: pl.returns.basis, costA: 0.002, costB: 0.015 });
    var prob = M.goalProbability({ start: pl.start, lumpSum: pl.lumpSum, monthly: pl.monthly, years: p.years, annualReturn: pl.returns.basis, annualCost: pl.cost, volatility: 0.15,
      target: M.inflate(base.requiredCapitalReal, p.years, pl.inflation), paths: 1500 });
    var kT = function (v) { return F.eurK(v).replace(" €", ""); };
    var unit = function (v) { var t = F.eurK(v); return /Mio/.test(t) ? "Mio. €" : /Tsd/.test(t) ? "Tsd. €" : "€"; };
    var num = function (v) { return F.eurK(v).replace(" Tsd. €", "").replace(" Mio. €", "").replace(" €", ""); };
    var head = document.getElementById("vs-plan-head");
    if (head) {
      head.querySelector("#vs-plan-g").innerHTML = VS.needHero(p, base);
      if (!heroRule) VS.heroRules().then(function (rl) { if (rl && document.getElementById("vs-plan-g")) document.getElementById("vs-plan-g").innerHTML = VS.needHero(VS.currentPlan(), VS.currentPlan().scenarios[1]); });
      head.querySelector("#vs-plan-gl").innerHTML = VS.area(paths[0].points.map(function (q) { return q[1]; }), 402, 38);
    }
    /* Ergebnis: Urteil und zwei Kacheln mit Zahl (Prototyp „Heute im Markt“). */
    out.innerHTML =
      '<div class="vs-result">' + VS.sh("Dein Ergebnis") + '<div class="vsp-cap" style="margin:0 0 10px">' + VS.trackVerdict(track) + ' <span>' + F.pct(base.goalAttainment, 0) + ' deines Ziels erreichst du bei ' + F.pct(base.annualReturn, 0) + ' pro Jahr.</span></div>' +
      '<div class="vsp-today"><div class="vsp-tile vsp-stat"><span class="vsp-num" style="font-size:25px">' + num(base.gapMonthlyReal).replace(/^0$/, "0") + '</span><span class="vsp-xs vsp-mut vsp-b7">' + unit(base.gapMonthlyReal) + ' Lücke im Monat</span></div>' +
      '<div class="vsp-tile vsp-stat"><span class="vsp-num vsp-lc" style="font-size:25px">' + num(base.real) + '</span><span class="vsp-xs vsp-mut vsp-b7">' + unit(base.real) + ' Vermögen mit ' + p.input.targetAge + '</span></div></div></div>' +
      VS.sect("Dein Vermögen bis " + p.input.targetAge) +
      '<div class="vs-chipline">' + VS.bsp("Beispiel") + '<span class="vu-chip">Linie: ' + F.pct(base.annualReturn, 0) + '</span><span class="vu-chip">gestrichelt: ' + F.pct(p.scenarios[0].annualReturn, 0) + ' und ' + F.pct(p.scenarios[2].annualReturn, 0) + '</span></div>' +
      '<div class="vsp-tile" id="vs-plan-chart"></div>' +
      '<div class="vsp-today vsp-mt8">' + p.scenarios.map(function (s, i) {
        return '<div class="vsp-tile vsp-stat"><span class="vsp-num' + (s.id === "basis" ? " vsp-lc" : "") + '" style="font-size:23px">' + num(s.real) + '</span><span class="vsp-xs vsp-mut vsp-b7 vs-sc-l"><span>' + unit(s.real) + ' · ' + F.pct(s.annualReturn, 0) + '</span><span>' + F.pct(s.goalAttainment, 0) + ' gedeckt</span></span><span class="vsp-stat-b">' + VS.colBars(p.scenarios.map(function (x) { return x.real; }), 86, 34, i) + '</span></div>';
      }).join("") + '</div>' +
      VS.help(F.pct(base.goalAttainment, 0) + " gedeckt: So viel der Lücke zwischen Rente und Wunsch deckt dein Vermögen für " + p.input.payoutYears + " Jahre. In heutiger Kaufkraft.") +
      VS.sect("Was am meisten bewirkt") + '<div class="vsp-tile vs-kvbox"><div class="vsp-xs vsp-mut vsp-b7">Veränderung der Zielerreichung, in Prozentpunkten</div><div class="vsp-mt8' + (levers.every(function (l) { return l.delta >= 0; }) ? " vs-fb-pos" : "") + '">' + (function () {
        var mx = Math.max.apply(null, levers.map(function (l) { return Math.abs(l.delta); }).concat([0.0001]));
        return levers.map(function (l, i) {
          var v = Math.round(l.delta * 100), w = Math.abs(l.delta) / mx * 100;
          return '<div class="vsp-fb"><span class="vsp-sm vsp-b7">' + (i + 1) + '. ' + esc(l.label).replace(/ ([€%])/g, "\u00a0$1").replace(/%-Punkte/, "%\u2011Pkt.") + '</span><span class="vsp-fb-t"><span class="vsp-fb-n">' + (v < 0 ? '<i style="width:' + w.toFixed(1) + '%"></i>' : "") + '</span><span class="vsp-fb-z"></span><span class="vsp-fb-p">' + (v > 0 ? '<i style="width:' + w.toFixed(1) + '%"></i>' : "") + '</span></span>' +
            '<span class="vsp-sm vsp-b8' + (v > 0 ? " vsp-lc" : "") + '">' + (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v) + '</span></div>';
        }).join("");
      })() + '</div></div>' +
      '<p class="vu-xs vu-mu" style="margin-top:6px">Veränderung der Zielerreichung im Beispiel mit ' + F.pct(pl.returns.basis, 0) + '.</p>' +
      VS.sect("Kosten über " + (p.years === 1 ? "ein Jahr" : p.years + " Jahre")) + '<div class="vu-box"><p class="vsp-num" style="font-size:25px;margin-top:0">' + F.eurK(fee.real.difference) + '</p><p class="vu-sm vu-mu">Unterschied zwischen 0,2 % und 1,5 % laufenden Kosten, in heutiger Kaufkraft bei ' + F.pct(base.annualReturn, 0) + ' pro Jahr</p>' +
      '<div class="vs-wbars">' + VS.wbar("0,2 % Kosten", F.eurK(fee.real.a), 100, true) + VS.wbar("1,5 % Kosten", F.eurK(fee.real.b), fee.real.b / Math.max(1, fee.real.a) * 100) + '</div>' +
      '<a class="vu-xs vs-link" href="#/kosten">Kosten selbst durchrechnen</a></div>' +
      '<div class="vs-btnrow vsp-btnrow"><button type="button" class="vsp-btn" data-save>Plan speichern</button><button type="button" class="vsp-btn vsp-btn--ol" data-open="annahmen">Annahmen</button></div>' +
      '<details class="vu-more"><summary>Profi: alle Kennzahlen je Szenario</summary><div class="vu-more-body">' +
      '<div class="vs-tbl"><span></span>' + p.scenarios.map(function (s) { return '<span>' + F.pct(s.annualReturn, 0) + '</span>'; }).join("") + '</div>' +
      [["Vermögen nominal", function (s) { return kT(s.nominal); }], ["in Kaufkraft", function (s) { return kT(s.real); }], ["davon eingezahlt", function (s) { return kT(s.invested); }],
        ["Entnahme / Monat", function (s) { return F.eur(s.monthlyIncomeReal); }], ["Zielerreichung", function (s) { return F.pct(s.goalAttainment, 0); }], ["Lücke / Monat", function (s) { return F.eur(s.gapMonthlyReal); }],
        ["Nötige Sparrate", function (s) { return s.requiredMonthly === null ? "–" : F.eur(s.requiredMonthly); }]].map(function (rw) {
        return '<div class="vs-tbl"><b>' + esc(rw[0]) + '</b>' + p.scenarios.map(function (s) { return '<span class="num' + (s.id === "basis" ? " is-hi" : "") + '">' + rw[1](s) + '</span>'; }).join("") + '</div>'; }).join("") +
      '<p class="vu-xs vu-mu" style="margin-top:6px">Vermögen in Tsd. € mit ' + p.input.targetAge + ' · nötige Sparrate für 100 % Ziel · Beispielrechnung</p>' +
      '<h3 class="vu-mt" style="font-size:15px;margin-top:16px">Welche Annahmen bestimmen das Ziel?</h3><div class="vs-row-sb" style="margin-top:8px;justify-content:flex-start">' + VS.verdict("none") + '<span class="vu-sm">Wir rechnen feste Szenarien, keine Wahrscheinlichkeiten.</span></div>' +
      '<p class="vu-xs vu-mu" style="margin-top:8px">Zur Einordnung der Schwankung: In ' + prob.paths.toLocaleString("de-DE") + ' simulierten Verläufen mit 15 % Schwankung lag das Endvermögen (nominal) zwischen ' + F.eurK(prob.percentiles ? prob.percentiles.p10 : null) + ' und ' + F.eurK(prob.percentiles ? prob.percentiles.p90 : null) + ' (10.–90. Perzentil, feste Saat). Das ist eine Spanne, keine Wahrscheinlichkeit für dein Ziel.</p>' +
      '<h3 class="vu-mt" style="font-size:15px;margin-top:16px">Formel</h3><div class="vu-box vs-mono" style="margin-top:8px">V(t+1) = V(t) · (1 + r − k) + 12 · Rate<br>Kaufkraft = V / (1 + i)^t</div>' +
      '<p class="vu-xs vu-mu" style="margin-top:8px">Monatliche Verzinsung, Sparrate am Monatsende, Kosten als laufender Abzug. Entnahme mit gleichbleibender Kaufkraft über ' + p.input.payoutYears + ' Jahre; modellierte Entnahme, keine garantierte Rente. Steuern und Sozialabgaben nicht berücksichtigt.</p></div></details>';
    VS.lineChart(out.querySelector("#vs-plan-chart"), paths, { height: 180, padL: 64, label: "Vermögensverlauf je Szenario in heutiger Kaufkraft", zero: true, fmtY: function (v) { return F.eurK(v); }, fmtX: function (v) { return Math.round(v) + " J."; }, fmtTipX: function (v) { return "Alter " + Math.round(v); } });
  }
  function row(label, cells) { return '<tr><td>' + esc(label) + '</td>' + cells.map(function (c) { return '<td class="num">' + c + '</td>'; }).join("") + '</tr>'; }
  VS.row = row;

  function drawGap(out) {
    var pl = VS.state.plan;
    var g = M.retirementGap(Object.assign({}, pl, { annualReturn: pl.returns.basis }));
    out.innerHTML = '<div class="vs-card"><p class="vs-label">Vorsorgelücke</p><div class="vs-grid g3" style="margin-top:10px">' +
      '<div><p class="vs-sub">Wunscheinkommen − erwartete Einkünfte</p><p class="vs-kpi">' + F.eur(g.gapMonthlyReal) + '</p><p class="vs-fine">pro Monat, heutige Kaufkraft · zum Rentenbeginn nominal ' + F.eur(g.gapMonthlyNominalAtRetirement) + '</p></div>' +
      '<div><p class="vs-sub">Benötigtes Kapital</p><p class="vs-kpi">' + F.eurK(g.requiredCapitalReal) + '</p><p class="vs-fine">heutige Kaufkraft · nominal ' + F.eurK(g.requiredCapitalNominal) + '</p></div>' +
      '<div><p class="vs-sub">Benötigte Sparrate ab heute</p><p class="vs-kpi">' + (g.starts[0].monthly === null ? "–" : F.eur(g.starts[0].monthly)) + '</p><p class="vs-fine">pro Monat bei ' + F.pct(g.annualReturn, 1) + ' p.a. vor Kosten</p></div></div>' +
      '<h3 style="margin-top:22px">Was kostet Warten?</h3><div class="vs-grid g3" style="margin-top:10px">' + g.starts.map(function (s, i) {
        return '<div class="vs-card ' + (i === 0 ? "app" : "soft") + '"><p class="vs-label">' + (s.delayYears === 0 ? "Start heute" : "Start in " + s.delayYears + " Jahren") + '</p><p class="vs-kpi small">' + (s.possible ? F.eur(s.monthly) + ' <span class="vs-sub">/ Monat</span>' : "nicht möglich") + '</p>' +
          '<p class="vs-fine">' + (s.possible ? (s.years === 1 ? "1 Jahr" : s.years + " Jahre") + " Sparzeit · insgesamt " + F.eurK(s.totalPaid) + " eingezahlt" : "Start läge nach dem Rentenbeginn.") + '</p></div>';
      }).join("") + '</div>' +
      (g.delayCost ? '<div class="vs-note" style="margin-top:14px">Fünf Jahre später anfangen heißt: <b>' + F.eur(g.delayCost) + ' mehr pro Monat</b> für dasselbe Ziel.</div>' : "") +
      '<p class="vs-fine" style="margin-top:12px">Die gesetzliche Rente und andere Einkünfte gibst du selbst ein (z. B. aus deiner Renteninformation). Vision Universe schätzt sie nicht.</p></div>';
  }

  /* ============================================================== KOSTEN */
  VS.views.kosten = function (r) {
    var pl = VS.state.plan;
    // Kostenquote aus ETF-Detail oder Portfolio uebernehmen (?ter=0.07 in Prozent) - nur laufende Produktkosten.
    var terQ = r && r.query && r.query.ter && isFinite(Number(r.query.ter)) ? Number(r.query.ter) : null;
    var root = VS.render('<section class="vs-hero"><p class="vs-eyebrow">Kostenanalyse</p><h1>Was kosten mich Gebühren wirklich?</h1><p class="vs-lead">Ein Prozentpunkt klingt nach wenig. Über Jahrzehnte frisst er durch den Zinseszins einen großen Teil des Vermögens.</p></section>' +
      '<section class="vs-section"><div class="vs-grid side"><form class="vs-card app" id="vs-fee-form"><p class="vs-label">Annahmen</p><div class="vs-form" style="margin-top:12px">' +
      VS.field("start", "Startkapital", pl.start, { min: 0, max: 10000000, unit: "€" }) + VS.field("monthly", "Sparrate", pl.monthly, { min: 0, max: 100000, unit: "€ / Monat" }) +
      VS.field("years", "Laufzeit", Math.max(1, pl.targetAge - pl.age), { min: 1, max: 70, unit: "Jahre" }) + VS.field("ret", "Rendite vor Kosten", (pl.returns.basis * 100).toFixed(1), { min: -20, max: 20, step: 0.5, unit: "% p.a." }) +
      VS.field("ca", terQ !== null ? "Kosten A (übernommen)" : "Kosten A", terQ !== null ? terQ.toFixed(2) : "0.20", { step: 0.01, min: 0, max: 10, unit: terQ !== null ? "% p.a. laufende Produktkosten (Prospekt)" : "% p.a. (z. B. ETF)" }) + VS.field("cb", "Kosten B", "1.50", { step: 0.05, min: 0, max: 10, unit: "% p.a. (z. B. aktiver Fonds, Versicherung)" }) +
      '</div></form><div id="vs-fee-out"></div></div></section>');
    var form = root.querySelector("#vs-fee-form"), sent = false;
    function draw() {
      var n = function (id, f, s) { return VS.readNum(form, id, f, s); };
      var inp = { start: n("start", 0), monthly: n("monthly", 0), years: Math.round(n("years", 30)), annualReturn: n("ret", 5, 0.01), costA: n("ca", 0.2, 0.01), costB: n("cb", 1.5, 0.01) };
      var r = M.feeImpact(inp);
      if (!sent) { VS.analytics.track("cost_simulation", { years: inp.years }); sent = true; }
      var pts = function (c) { var a = []; for (var y = 0; y <= inp.years; y++) a.push([y, M.futureValue({ start: inp.start, monthly: inp.monthly, years: y, annualReturn: inp.annualReturn, annualCost: c }).nominal]); return a; };
      var out = root.querySelector("#vs-fee-out");
      out.innerHTML = '<div class="vs-card"><div class="vs-grid g2">' + [["A", r.a], ["B", r.b]].map(function (x) {
        return '<div class="vs-card soft"><p class="vs-label">Kosten ' + x[0] + ' · ' + F.pct(x[1].annualCost, 2) + '</p><p class="vs-kpi">' + F.eurK(x[1].endValue) + '</p>' +
          '<div class="vs-row"><span>Kosten absolut</span><span class="num">' + F.eur(x[1].costsAbsolute) + '</span></div>' +
          '<div class="vs-row"><span>Kosten relativ zum kostenfreien Vermögen</span><span class="num">' + F.pct(x[1].costsRelative, 1) + '</span></div>' +
          '<div class="vs-row"><span>direkt gezahlte Gebühren</span><span class="num">' + F.eur(x[1].directFees) + '</span></div>' +
          '<div class="vs-row"><span>entgangener Zinseszins</span><span class="num">' + F.eur(x[1].lostCompounding) + '</span></div></div>';
      }).join("") + '</div><div class="vs-note" style="margin-top:14px">Unterschied nach ' + (inp.years === 1 ? "einem Jahr" : inp.years + " Jahren") + ': <b>' + F.eur(Math.abs(r.difference)) + '</b>. Ohne jede Kosten wären es ' + F.eur(r.withoutCosts) + '.</div>' +
        '<div id="vs-fee-chart" style="margin-top:14px"></div><p class="vs-fine" style="margin-top:10px">Kosten werden monatlich anteilig vom Vermögen abgezogen. "Entgangener Zinseszins" ist die Rendite, die die gezahlten Gebühren selbst noch erwirtschaftet hätten.</p></div>';
      VS.lineChart(out.querySelector("#vs-fee-chart"), [{ label: "Kosten A", points: pts(inp.costA) }, { label: "Kosten B", points: pts(inp.costB) }],
        { label: "Vermögen mit Kosten A und B", zero: true, fmtY: function (v) { return F.eurK(v); }, fmtX: function (v) { return "J. " + Math.round(v); }, fmtTipX: function (v) { return "Jahr " + Math.round(v); } });
    }
    form.addEventListener("input", draw); draw();
  };

  /* ============================================================= MONITOR */
  /* V08 (Redesign 2027): oben das eine Urteil „auf Kurs?“, die stärkste Stellschraube, danach Portfolio,
     Bestandsänderungen und Kostenänderungen als Zeilen mit Urteil. Ohne Plan: ehrlicher Leerzustand. */
  /** Richtung einer Änderungszeile aus ihrem Text: „a % → b %“ oder „(±x Prozentpunkte)“. */
  VS.changeDirection = function (text) {
    var t = String(text || ""), m = t.match(/(-?\d+(?:\.\d{3})*(?:,\d+)?)\s*%\s*→\s*(-?\d+(?:\.\d{3})*(?:,\d+)?)\s*%/);
    var n = function (x) { return Number(x.replace(/\./g, "").replace(",", ".")); };
    if (m) { var a = n(m[1]), b = n(m[2]); return b > a ? 1 : b < a ? -1 : 0; }
    if (/neu unter|aufgenommen|neu im/i.test(t)) return 1;
    if (/nicht mehr unter|entfernt|verkauft/i.test(t)) return -1;
    return 0;
  };
  function changeRow(f, kindUp, kindDown) {
    var d = VS.changeDirection(f.text), txt = String(f.text || "").replace(/\s*\([^)]*Prozentpunkte\)\.?$/, "").replace(/^[A-Z0-9.]+ · /, "").replace(/\s*\(Prospekt[^)]*\)\.?$/, "");
    var v = d > 0 ? VS.verdict(kindUp[0], kindUp[1]) : d < 0 ? VS.verdict(kindDown[0], kindDown[1]) : VS.verdict("mid", "geändert");
    return '<a class="vs-kv vs-chrow" href="#/etf/' + encodeURIComponent(f.symbol) + '?tab=aenderungen">' + VS.logo(f.symbol) + '<span class="vu-sm"><b>' + esc(txt) + '</b></span>' + v + '</a>';
  }
  VS.views.monitor = function () {
    var U = VS.U, p = VS.currentPlan(), base = p.scenarios[1], snap = VS.state.snapshot, sp = VS.state.sparplan, done = VS.state.planDone;
    var track = V.Monitor.onTrack(done ? base.goalAttainment : null);
    var lever = M.leverAnalysis(VS.state.plan, VS.state.plan.returns.basis).levers[0];
    /* App-Konzept 2: gespeicherter Plan als Kachel mit Bogen (wie Start und Planer). */
    var top = done ? '<div class="vsp-tile vsp-markt vs-result"><span class="vsp-eb">Dein Plan · gespeichert ' + F.date(snap && snap.at) + '</span>' +
        '<span class="vsp-gwrap">' + VS.gauge(Math.min(100, base.goalAttainment * 100), 260) + '<span class="vsp-gnum vsp-num">' + F.pct(base.goalAttainment, 0) + '</span></span>' +
        '<span class="vsp-sm vsp-mut vsp-b7 vsp-mt8">deines Ziels bei ' + F.pct(base.annualReturn, 0) + ' pro Jahr (Beispielrechnung)</span><span class="vsp-mt8">' + VS.trackVerdict(track) + '</span></div>' +
        VS.sect("Stärkste Stellschraube") + '<a class="vu-box vu-box--lime vs-row-sb" href="#/plan" style="text-decoration:none;flex-wrap:nowrap"><span><b>' + esc(lever.label) + '</b><span class="vu-sm" style="display:block">bringt dich ' + Math.round(lever.delta * 100) + ' %-Punkte näher ans Ziel</span></span>' + U.glyph("next", 18) + '</a>'
      : '<div class="vu-box vs-noplan"><div>' + VS.verdict("none", "Noch kein Plan") + '</div><h2 class="vu-mt" style="margin-top:12px">Ohne Plan kein Kurs.</h2><p class="vu-sm vu-mu" style="margin-top:8px">Speichere einen Plan im Planer. Dann zeigen wir hier, ob du auf Kurs bist und was sich ändert.</p>' +
        '<a class="vu-btn vu-btn--block" href="#/start" style="margin-top:14px">10-Euro-Sparplan starten</a><a class="vu-btn vu-btn--line vu-btn--block" href="#/plan" style="margin-top:8px">Zum Planer</a></div>';
    var spCard = sp ? VS.sect("Dein Sparplan") + '<a class="vu-box vs-kvbox" href="#/start/6" style="display:block;text-decoration:none;color:inherit">' + [["Sparrate", F.eur(sp.amount) + " im Monat"], ["Index", sp.index], ["Form", sp.form === "avd" ? "Altersvorsorgedepot" : "Freier Sparplan"], ["Angelegt", F.date(sp.saved)]].map(function (x) {
        return '<span class="vs-kv"><span class="vu-sm"><b>' + esc(x[0]) + '</b></span><span class="vu-sm">' + esc(x[1]) + '</span></span>'; }).join("") + '</a>' : "";
    var root = VS.render(VS.intro("Bin ich auf Kurs?", "Was sich seit deinem letzten Stand verändert hat.") + '<div style="margin-top:14px">' + top + '</div>' + spCard +
      (done ? '<section id="vs-mon-portfolio">' + VS.sect("Dein Portfolio", "#/portfolio", "X-Ray") + '<div class="vs-loading">…</div></section>' : "") +
      '<section id="vs-mon-holdings">' + VS.sect(done ? "In deinen ETFs" : "Bis dahin: Änderungen bei Kern-ETFs") + '<div class="vs-loading">…</div></section>' +
      '<section id="vs-mon-changes">' + VS.sect("Kosten von Produkten") + '<div class="vs-loading">…</div></section>' +
      VS.sect("Bei Änderungen benachrichtigen") + '<div class="vu-box" id="vs-mon-push"><p class="vu-sm vu-mu">Benachrichtigungen kommen über die App.</p></div>' +
      '<details class="vu-more" id="vs-mon-plan"><summary>Was hat sich bei dir verändert?</summary><div class="vu-more-body"><div class="vs-loading">…</div></div></details>' +
      '<details class="vu-more" id="vs-mon-more"><summary>Datenmeldungen und was nicht überwacht wird</summary><div class="vu-more-body"></div></details>');
    /* Z4: Schalter im Konto, zugestellt nur über die App (konto/push-settings.js, erst hier geladen). ETF-Änderungen
       sind noch keine Ereignisart: der Schalter bleibt gesperrt und sagt es; die Änderungen stehen auf dieser Seite. */
    var pp = global.__vuPushP || (global.__vuPushP = global.VUPush ? Promise.resolve() : new Promise(function (done) {
      var s = document.createElement("script"); s.src = "/konto/push-settings.js"; s.onload = s.onerror = function () { done(); }; document.head.appendChild(s); }));
    pp.then(function () { if (global.VUPush) global.VUPush.mount(root.querySelector("#vs-mon-push"), { keys: ["VORSORGE_CHANGE"], more: true }); });
    function evRow(e) { return '<div class="vs-kv"><span class="vu-sm">' + esc(e.text) + '</span></div>'; }
    VS.snapshotContext().then(function (ctx) {
      var d = snap ? V.Monitor.diffPlan(snap, V.Monitor.snapshotPlan(p, VS.state.portfolio, null, ctx)) : [];
      root.querySelector("#vs-mon-plan .vu-more-body").innerHTML = snap ? (d.length ? d.map(evRow).join("") : '<p class="vu-sm">Keine Veränderung gegenüber deinem gespeicherten Stand.</p>') : '<p class="vu-sm">Speichere einen Plan, dann vergleicht der Monitor Plan, Portfolio, Regelversionen und Datenstand.</p>';
    });
    Promise.all([VS.getJSON("/vorsorge/data/changes.json"), VS.master().catch(function () { return null; })]).then(function (res) {
      var c = res[0], mineSym = {};
      VS.state.watchlist.concat(VS.state.portfolio.map(function (x) { return x.symbol; })).forEach(function (s) { mineSym[String(s).toUpperCase()] = 1; });
      var cost = c.events.filter(function (e) { return e.type === "COST_CHANGE" && e.symbol; }).sort(function (a, b) { return (mineSym[b.symbol] ? 1 : 0) - (mineSym[a.symbol] ? 1 : 0); });
      var other = c.events.filter(function (e) { return e.type !== "COST_CHANGE" || !e.symbol; });
      root.querySelector("#vs-mon-changes").innerHTML = VS.sect("Kosten von Produkten") + (cost.length ? '<div class="vu-box vs-kvbox">' + cost.slice(0, 6).map(function (e) {
        var dir = VS.changeDirection(e.text), m = String(e.text).match(/(\d+(?:,\d+)?\s*%\s*→\s*\d+(?:,\d+)?\s*%)/);
        return '<a class="vs-kv" href="#/etf/' + encodeURIComponent(e.symbol) + '?tab=kosten"><span class="vu-sm"><b>' + esc(e.symbol) + '</b> ' + esc(m ? m[1] : e.text) + (mineSym[e.symbol] ? ' · dein ETF' : "") + '</span>' + (dir > 0 ? VS.verdict("weak", "teurer") : dir < 0 ? VS.verdict("strong", "günstiger") : VS.verdict("mid", "geändert")) + '</a>';
      }).join("") + '</div>' : U.blank("Keine Kostenänderungen gegenüber dem vorherigen Datenstand.")) +
        VS.help("Kostenquote laut Prospekt, brutto. Stand " + F.date(c.asOf) + ". Neue Prospekte prüfen wir automatisch.");
      root.querySelector("#vs-mon-more .vu-more-body").innerHTML = (other.length ? other.map(evRow).join("") : '<p class="vu-sm">Keine weiteren Meldungen.</p>') +
        '<p class="vu-ltag" style="margin-top:12px">Noch nicht überwacht</p>' + (V.Monitor.UNMONITORED || c.unmonitored || []).map(function (u) { return '<div class="vs-kv"><span class="vu-sm"><b>' + esc(u.label) + '</b></span><span class="vu-xs vu-mu" style="text-align:right">' + esc(u.reason) + '</span></div>'; }).join("");
    }).catch(function () { root.querySelector("#vs-mon-changes").innerHTML = VS.sect("Kosten von Produkten") + U.blank("Die Änderungsliste konnte nicht geladen werden."); });
    VS.holdingsFeed().then(function (hi) {
      var mine = {}; (done ? VS.state.watchlist.concat(VS.state.portfolio.map(function (x) { return x.symbol; })) : ["URTH", "EEM", "SPY"]).forEach(function (s) { mine[String(s).toUpperCase()] = 1; });
      var list = (hi.feed || []).filter(function (f) { return mine[f.symbol]; });
      root.querySelector("#vs-mon-holdings").innerHTML = VS.sect(done ? "In deinen ETFs" : "Bis dahin: Änderungen bei Kern-ETFs") +
        (list.length ? '<div class="vs-chrows">' + list.slice(0, 8).map(function (f) { return changeRow(f, ["mid", "gestiegen"], ["mid", "gesunken"]); }).join("") + '</div>' : U.blank("Keine relevanten Bestandsänderungen bei diesen ETFs.")) +
        '<p class="vu-xs vu-mu" style="margin-top:6px">Bestände laut Quartalsmeldungen, Quartale ' + esc((hi.quarters || []).join(", ")) + '</p>';
    }).catch(function () { root.querySelector("#vs-mon-holdings").innerHTML = VS.sect("In deinen ETFs") + U.blank("Die Bestandsänderungen konnten nicht geladen werden."); });
    if (done) Promise.all([VS.master(), VS.seriesFor(VS.state.portfolio.map(function (x) { return x.symbol; }))]).then(function (res) {
      var m = res[0], x = V.XRay.portfolioXRay(VS.state.portfolio, m._bySymbol, res[1].series, { regionLabels: VS.REGION });
      var y1 = x.performance && x.performance.windows["1Y"].value;
      root.querySelector("#vs-mon-portfolio").innerHTML = VS.sect("Dein Portfolio", "#/portfolio", "X-Ray") + '<div class="vu-box vs-kvbox">' +
        [["Schwankung", F.pct(x.risk && x.risk.volatility.value)], ["Größter Rückgang", F.spct(x.risk && x.risk.maxDrawdown.value)], ["Letzte 12 Monate", VS.chg(y1, 1)], ["Nicht in Euro", F.pct(x.fxExposure.share, 0)]].map(function (k) {
          return '<div class="vs-kv"><span class="vu-sm"><b>' + k[0] + '</b></span><b class="num">' + k[1] + '</b></div>'; }).join("") + '</div>' +
        '<p class="vu-xs vu-mu" style="margin-top:6px">' + VS.state.portfolio.map(function (q) { return esc(q.symbol) + " " + F.pct(q.weight, 0); }).join(" · ") + '</p>';
    }).catch(function () { root.querySelector("#vs-mon-portfolio").innerHTML = VS.sect("Dein Portfolio") + U.blank("ETF-Daten nicht erreichbar."); });
  };


})(window);
