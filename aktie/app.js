/* =========================================================================
   VISION UNIVERSE — aktie/app.js            Die gemeinsame Aktienseite /aktie/#/<T>

   Prototyp „App-Konzept 2“ (Owner 14./15.11.2026), Bildschirm #v-aktie, 1:1:
   Kopf (Logo, Name, was die Firma macht, Herz) · Kurs groß mit Tagesbewegung ·
   Chart über die volle Breite · Zeiträume als Pillen · „In drei Sätzen“ ·
   „Analyse aus N Modulen“ (Kachel je Modul, Tipp öffnet ein Fenster mit dem
   Wichtigsten und dem Weg ins Modul) · „Das Geschäft“ · „Aus den News“ ·
   „Mehr wie …“ · „Vergleichen“ · „Daten & Hinweise“. Unter dem Chart: der Einstieg
   ins Unternehmens-Reel (aktie/reel.js, /aktie/#/<T>/reel).

   Nur Darstellung. Modell, Grafiken und Daten: assets/vu-stock-sheet.js
   (VUStockSheet.model/.draw/.data). Die Aktienseiten der Module bleiben
   bestehen; jedes Fenster führt hinein.

   Klickentwurf „Modul-Aktienseiten“ (Owner 17.11.2026): Kachel, Fenster, „In drei
   Sätzen“ und Modulseite sagen dasselbe (Lesarten in VUStockSheet.model). Modul-
   Kontext in der Adresse: /aktie/#/<T>/<modul> (quant, technical, fundamental,
   hedgefonds, elliott, supertrader, discover) öffnet nach dem Laden das Fenster
   dieses Moduls über der Aktienseite; Schließen (X, daneben tippen, Griff nach
   unten, Esc) führt auf /aktie/#/<T>. /aktie/#/<T> bleibt gültig.
   ========================================================================= */
(function (root) {
  "use strict";
  var S = root.VUStockSheet, doc = root.document;
  if (!S || !doc) return;
  var D = S.draw, F = S.fmt, esc = F.esc, num = F.num;
  var main = doc.getElementById("ak-main");
  var US_TICKER = /^[A-Z0-9][A-Z0-9-]{0,11}$/;
  var HEDGE_SHARDS = 32; /* hedgefonds/app.js#STOCK_SHARDS */
  var state = null;

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  var SHEET_IDS = ["fundamental", "quant", "technical", "supertrader", "hedgefonds", "elliott", "discover", "short", "analysten"];
  /** Adresse #/<T> oder #/<T>/<modul> → {ticker, mod}; ein unbekanntes Modul zählt nicht (die Aktie öffnet ohne Fenster). */
  function routeOfHash() {
    /* Eine Schreibweise (Owner 29.11.2026): #/brk.b, #/BRK.B und #/BRK%20B meinen BRK-B (VUCore.StockAddress.normalizeTicker). */
    var hash = root.location.hash || "";
    try { hash = decodeURIComponent(hash); } catch (e) { /* bleibt roh */ }
    if (euRoute()) return null; /* Europa (SAP.DE, VOD.L, ref_SAP_DE_XETR): Daten über aktie/europa.js, nie zu einem US-Kürzel umgeschrieben */
    var m = /^#\/([A-Za-z0-9][A-Za-z0-9. _-]{0,11})(?:\/([a-z]{1,16}))?\/?$/.exec(hash), A = root.VUCore && root.VUCore.StockAddress;
    var t = m ? (A && A.normalizeTicker ? A.normalizeTicker(m[1]) : m[1].toUpperCase()) : null;
    if (t && m[1] !== t && US_TICKER.test(t) && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + t + (m[2] ? "/" + m[2] : ""));
    return t && US_TICKER.test(t) ? { ticker: t, mod: m[2] && (SHEET_IDS.indexOf(m[2]) >= 0 || m[2] === "reel" || m[2] === "analyse" || m[2] === "bericht" || m[2] === "score" || m[2] === "netz") ? m[2] : null } : null;
  }
  /* Europa (Owner 21.12.2026: „eine weitere Aktie im bestehenden Modul“): /aktie/#/SAP.DE, /aktie/#/ref_SAP_DE_XETR und
     /aktie/#/SAP.DE/<modul> zeigt dieselbe Seite; nur die Daten kommen über aktie/europa.js (VUAktieEuropa.load). */
  function euRoute() {
    var E = root.VUAktieEuropa, hash = root.location.hash || "";
    if (!E) return null;
    try { hash = decodeURIComponent(hash); } catch (e) { /* bleibt roh */ }
    var m = /^#\/([A-Za-z0-9][A-Za-z0-9._-]{0,31})(?:\/([a-z]{1,16}))?\/?$/.exec(hash), r = m ? E.resolve(m[1]) : null;
    return r ? { raw: m[1], securityId: r.securityId, mod: m[2] && (SHEET_IDS.indexOf(m[2]) >= 0 || m[2] === "reel" || m[2] === "analyse" || m[2] === "bericht" || m[2] === "score" || m[2] === "netz") ? m[2] : null } : null;
  }
  function sh(title, more, attr) { return '<div class="k-sh"><h2>' + esc(title) + "</h2>" + (more ? "<button type=\"button\" class=\"k-tap\" " + (attr || "") + "><span>" + esc(more) + " ›</span></button>" : "") + "</div>"; }
  var MARK = { strong: "▲", weak: "▼", mid: "●" };
  function tonePill(word, tone, extra) { return '<span class="k-pill ' + (tone === "strong" || tone === "plain" ? "" : tone === "weak" ? "wh" : tone === "mid" ? "dk" : "ol") + '" style="align-self:flex-start' + (extra || "") + '">' + (MARK[tone] ? MARK[tone] + "\u00a0" : "") + esc(word) + "</span>"; }
  /* Bewegung über einen Zeitraum (kein Tageswert): Pille wie im Prototyp, Plus neongrün, Minus weiß. */
  function chg(v, digits) { return isNum(v) ? '<span class="k-pill ' + (v < 0 ? "wh" : "") + '">' + (v < 0 ? "▼" : "▲") + " " + esc(F.pct(v, digits == null ? 0 : digits)) + "</span>" : ""; }

  /* ---------------------------------------------------------------- Chart */
  /* Owner 18.11.2026: derselbe Kurschart wie in der Vorschau und den Modulen (VUStockSheet.chart.mount): Leiste
     1T 1W 1M 6M 1J 3J 5J Max, Zeit- und Kursachse; die Pille neben dem Kurs folgt dem gewählten Zeitraum. */
  function drawChart() {
    var host = doc.getElementById("ak-chart"), st = state;
    if (!host || !st || !st.view || host.getAttribute("data-mounted") === st.ticker) return;
    host.setAttribute("data-mounted", st.ticker);
    if (st.chart) st.chart.dispose();
    S.chart.mount(host, st.ticker, { label: st.view.name, height: (host.clientWidth || root.innerWidth) < 560 ? 190 : 260, axis: "x", stage: true, points: st.eu ? st.eu.points : undefined, currency: st.eu ? "EUR" : undefined, week: st.eu ? st.eu.week : undefined,
      day: st.eu && st.eu.session && root.VUAktieEuropa ? function (el, size) { st.dayPts = null; return root.VUAktieEuropa.drawDay(el, st.eu.session, size); } : undefined,
      extendedReference: function () { var p = st.view && st.view.price; return p && isNum(p.value) && p.date ? { price: p.value, date: String(p.date).slice(0, 10) } : null; },
      onDay: function (m) { if (state !== st) return; st.dayPts = m.points.map(function (p) { return p[1]; }); if (!st.scrub) paintTrack(); },
      onScrub: function (p, info) { if (state !== st) return; st.scrub = p ? { p: p, base: info.base, when: info.when } : null; moveDot(p || info.last); paintHead(); },
      onRange: function (r) { if (state !== st) return; st.scrub = null; st.lastRange = r; paintHead(); } }).then(function (c) {
      if (state !== st) { if (c) c.dispose(); return; }
      st.chart = c;
      /* Die Spur Tief–Hoch steht zwischen Zeichnung und Zeitleiste (Entwurf „Bühne“). */
      var bar = c && c.el && c.el.querySelector(".vu-ranges"), tr = doc.getElementById("ak-track");
      if (bar && tr) { bar.parentNode.insertBefore(tr, bar); paintTrack(); }
    });
  }
  /* Beim Wischen wandert der Punkt des Charts mit dem Finger; losgelassen sitzt er wieder am letzten Kurs. */
  function moveDot(p) {
    var d = p && doc.querySelector("#ak-chart .vu-chart-dot, #ak-chart .vu-day-dot");
    if (!d) return;
    if (d.tagName === "g" || d.classList.contains("vu-day-dot")) d.setAttribute("transform", "translate(" + p.x.toFixed(1) + " " + p.y.toFixed(1) + ")");
    else { d.setAttribute("cx", p.x.toFixed(1)); d.setAttribute("cy", p.y.toFixed(1)); }
  }
  /* Spur Tief–Hoch: kleinster und größter Kurs der gezeigten Linie, der Punkt ist der aktuelle Kurs. */
  function paintTrack() {
    var st = state, el = doc.getElementById("ak-track"), v = st && st.view, r = st && st.lastRange, q = st && (st.live || st.quote);
    if (!el || !v || !v.price) return;
    var day = !r || r.id === "1T", s = day && st.eu && st.eu.session, now = q ? q.value : v.price.value;
    /* Die Tagesspanne Europas zeigt Tief und Hoch schon selbst. */
    var vals = day ? (s ? [] : st.dayPts || []) : r.values || [];
    vals = vals.concat(vals.length ? [now] : []).filter(isNum);
    var lo = Math.min.apply(null, vals), hi = Math.max.apply(null, vals);
    el.hidden = !(vals.length > 1 && hi > lo);
    if (el.hidden) return;
    el.querySelector("i").style.left = Math.max(2, Math.min(98, (now - lo) / (hi - lo) * 100)).toFixed(1) + "%";
    el.querySelector("[data-lo]").textContent = "Tief " + F.money(lo, v.price.currency);
    el.querySelector("[data-hi]").textContent = "Hoch " + F.money(hi, v.price.currency);
  }
  /* Kurs groß, Währung klein hochgestellt. Die Schrift passt sich der Länge an (66 px bei „134,85 $“, kleiner bei „1.262.400 $“). */
  function priceHtml(text) {
    var m = /^(.*\d)[\s\u00a0]?(\D+)$/.exec(String(text)), n = m ? m[1].length + m[2].trim().length * 0.6 : 6;
    return m ? '<span class="ak-b-n" style="--n:' + n.toFixed(1) + '">' + esc(m[1]) + '<span class="ak-b-c">\u00a0' + esc(m[2].trim()) + "</span></span>" : esc(text);
  }

  /* Kopf: Kurs, Pille und Bezugszeile. 1T: die Tagesveränderung zum Vortagesschluss - amtlich, oder solange der amtliche
     Schluss der laufenden bzw. eben beendeten Hauptsitzung fehlt, der vorläufige Sitzungskurs (Owner-Lesart 11.12.2026,
     core/session-quote.js: „vorläufig · Stand HH:MM Uhr MEZ“; nie Vor-/Nachbörse). Andere Zeiträume: Bewegung des Charts.
     Bühne (Owner 01./02.01.2027): die Richtung des gewählten Zeitraums färbt den ganzen Kopf (data-dir: Plus neongrün, Minus
     neonrot); beim Wischen zeigt der Kopf den berührten Kurs, der letzte Kurs bleibt in der kleinen Pille beim Scrollen. */
  function paintHead() {
    var st = state, v = st && st.view, r = st && st.lastRange, q = st && (st.live || st.quote), sc = st && st.scrub;
    if (!v || !v.price) return;
    var px = doc.getElementById("ak-price"), mv = doc.getElementById("ak-move"), since = doc.getElementById("ak-since"), note = doc.getElementById("ak-chart-note"), head = doc.getElementById("ak-kopf");
    var text = F.money(q ? q.value : v.price.value, v.price.currency);
    if (px) px.innerHTML = priceHtml(sc ? F.money(sc.p.v, v.price.currency) : text);
    var day = !r || r.id === "1T";
    /* Zeigt der Kopf den vorläufigen Kurs, rechnet jede Spanne gegen genau diesen Kurs (core/session-quote.js#rangePct). */
    var SQ = root.VUCore && root.VUCore.SessionQuote;
    var pct = day ? (q ? q.changePct : isNum(v.price.changePct) ? v.price.changePct : r && r.pct) : q && SQ ? SQ.rangePct(r, q) : r.pct;
    var shown = sc ? (isNum(sc.base) && sc.base > 0 ? (sc.p.v / sc.base - 1) * 100 : null) : pct;
    if (mv && (sc || isNum(pct))) mv.innerHTML = D.move(shown, true);
    if (head && isNum(pct)) head.setAttribute("data-dir", pct < 0 ? "down" : "up");
    var label = r ? r.label : "1 Tag · zum Vortag";
    if (since) {
      since.hidden = false;
      since.textContent = sc ? sc.when : day ? (q ? q.label : "1 Tag") : (q ? label + " · Kurs " + q.label : label) + (v.eu && v.eu.note ? " · " + v.eu.note : "");
    }
    if (sc) return;
    if (st.dayHead) st.dayHead.setRange(day ? "1T" : r.id);
    if (note && isNum(pct) && r) note.textContent = F.pct(pct, 1) + " · " + (day ? "zum Vortag" : r.label);
    var mini = doc.getElementById("ak-mini");
    if (mini) mini.innerHTML = "<b>" + esc(text) + "</b>" + (isNum(pct) ? '<span data-dir="' + (pct < 0 ? "down" : "up") + '">' + esc(F.pct(pct, Math.abs(pct) >= 100 ? 0 : 2)) + "</span>" : "");
    paintTrack();
  }
  /* Kleine Pille mit Kurs und Prozent, sobald der große Kurs aus dem Bild gescrollt ist. */
  var miniIo = null;
  function watchMini() {
    var px = doc.getElementById("ak-price"), mini = doc.getElementById("ak-mini");
    if (miniIo) { miniIo.disconnect(); miniIo = null; }
    if (!px || !mini || !root.IntersectionObserver) return;
    miniIo = new root.IntersectionObserver(function (es) { var e = es[es.length - 1]; mini.classList.toggle("is-on", !e.isIntersecting && e.boundingClientRect.top < 80); }, { rootMargin: "-64px 0px 0px 0px" });
    miniIo.observe(px);
  }
  /* Hell/Dunkel neben dem Namen: derselbe Schalter wie im Menü (assets/site-navigation.js, VUTheme). */
  function isDark() { return doc.documentElement.getAttribute("data-theme") === "dark"; }
  function paintTheme() {
    var b = doc.getElementById("ak-hell");
    if (b) { b.setAttribute("aria-label", isDark() ? "Helle Ansicht einschalten" : "Dunkle Ansicht einschalten"); b.innerHTML = isDark() ? SUN : MOON; }
  }
  var MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.5 14.6A8.5 8.5 0 0 1 9.4 3.5a8.500 8.500 0 1 0 11.100 11.100z"/></svg>';
  var SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4.200" fill="currentColor"/><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400"/></svg>';
  doc.addEventListener("vu-theme-change", paintTheme);

  /* ------------------------------------------------------------- Kacheln */
  /* Leerverkäufe: kein Produkt, darum kein Symbol im Sprite; Kurve nach unten mit Pfeil, gleiche Strichstärke. */
  var SHORT_ICON = '<path d="M3 6.5l6 6 4-4 7.5 7.5"/><path d="M20.5 10.5v5.5H15"/>';
  /* Analysten-Rating (Benzinga, aktie/analysten.js), eigenes Symbol (Owner 24.12.2026): Pfeil im Ziel, rechts unten drei
     gedimmte Stufen-Balken; Strich 1.7 und gedimmte Teile wie die Modul-Symbole in assets/product-icons.svg. */
  var AN_ICON = '<circle cx="14" cy="10" r="7"/><circle cx="14" cy="10" r="3"/><circle fill="currentColor" stroke="none" cx="14" cy="10" r="1.1"/>' +
    '<path d="M3 21 12.4 11.6"/><path d="M5.1 21.2 5.5 18.5 2.8 18.9M6.6 19.7 7 17 4.3 17.4"/><path opacity=".45" d="M17 21.5v-2M19.5 21.5v-3.5M22 21.5v-2.5"/>';
  function icon(id, s) { if (id === "analysten") return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + AN_ICON + "</svg>";
    return id === "short" ? '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + SHORT_ICON + "</svg>" : D.icon(id, s); }
  function mtile(id, name, pill, graphic) {
    return '<button type="button" class="k-tile k-tap" data-ak-sheet="' + id + '" aria-haspopup="dialog" style="padding:13px;min-height:128px;display:flex;flex-direction:column"><div class="k-fl k-g8"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + icon(id, 17) + '</div><b class="k-sm">' + name + '</b></div><div class="k-f1 k-fl" style="justify-content:center;padding:2px 0">' + graphic + "</div>" + pill + "</button>";
  }
  function seg2(m, h) {
    var n = m.buyers + m.sellers, a = n ? Math.round(m.buyers / n * 100) : 50;
    return '<div class="k-seg2"' + (h ? ' style="height:' + h + 'px"' : "") + '><i style="width:' + a + '%"></i><i style="width:' + (100 - a) + '%"></i></div>';
  }
  function modulesHtml(v) {
    var m = v.modules, t = [];
    if (analyseReady()) t.push(analyseTile());
    if (m.fundamental) t.push(mtile("fundamental", "Fundamental", tonePill(m.fundamental.word, m.fundamental.tone), D.bars(m.fundamental.series, 130, 50)));
    if (m.quant) t.push(mtile("quant", "Quant", tonePill(m.quant.word, "mid"), m.quant.score ? '<div class="k-fl k-g8">' + D.radar(S.model.PROFILE_KEYS.map(function (k) { return m.quant.profile[k]; }), 52) + '<b class="k-num" style="font-size:36px">' + m.quant.score.value + "</b></div>" : D.radar(S.model.PROFILE_KEYS.map(function (k) { return m.quant.profile[k]; }), 80)));
    if (m.technical) t.push(mtile("technical", "Technical", tonePill(m.technical.word, m.technical.tone),
      state.daily && state.daily.length > 1 ? D.line(state.daily.map(function (p) { return p[1]; }), 130, 50, { sw: 2.2, zones: [m.technical.support, m.technical.resistance] }) : ""));
    if (m.supertrader) t.push(mtile("supertrader", "Supertrader", tonePill(m.supertrader.word, "none"), D.ring(m.supertrader.total ? m.supertrader.count / m.supertrader.total * 100 : 0, 54, 7, m.supertrader.total ? m.supertrader.count + "/" + m.supertrader.total : String(m.supertrader.count))));
    if (m.hedgefonds) t.push(mtile("hedgefonds", "Hedgefonds", tonePill(m.hedgefonds.word || num(m.hedgefonds.funds, 0) + " Fonds", m.hedgefonds.word ? m.hedgefonds.tone : "none"),
      m.hedgefonds.buyers != null && m.hedgefonds.sellers != null ? '<div style="width:100%">' + seg2(m.hedgefonds) + '<div class="k-fl k-sb k-xs k-b7 k-mt8"><span class="k-lc">' + num(m.hedgefonds.buyers, 0) + " auf</span><span>" + num(m.hedgefonds.sellers, 0) + " ab</span></div></div>"
        : '<div class="k-num" style="font-size:25px">' + num(m.hedgefonds.funds, 0) + "</div>"));
    if (v.shortData) t.push(shortTile(v.shortData));
    if (m.elliott) t.push(mtile("elliott", "Elliott", tonePill(m.elliott.word, m.elliott.countable ? "mid" : "none"),
      m.elliott.countable ? '<div style="text-align:center"><div class="k-num k-lc" style="font-size:28.5px">' + esc(m.elliott.wave || "✓") + '</div><div class="k-xs k-mut k-b7 k-mt4">' + esc(m.elliott.pattern) + "</div></div>"
        : '<svg width="120" height="54" aria-hidden="true"><path class="ak-ew-none" d="M4 44 28 20 44 32 70 8 86 24 116 14" fill="none" stroke-width="2.2" stroke-dasharray="4 5" stroke-linejoin="round"/></svg>'));
    var an = analystTile(v);
    if (an) t.push(an);
    /* Die Frage „Warum …?“ steht als Zeile direkt unter der Kachel „Aktienanalyse“ (volle Breite nach der ersten Kachelreihe). */
    if (analyseReady()) t.splice(Math.min(2, t.length), 0, warumZeile(reelOf(state)));
    return t.join("");
  }
  function moduleCount(v) { return Object.keys(v.modules).length + (analyseReady() ? 1 : 0) + (v.shortData ? 1 : 0) + (analystOn(v) ? 1 : 0); }
  function moduleNote(v) {
    var tones = ["fundamental", "technical", "hedgefonds"].map(function (k) { return v.modules[k] && v.modules[k].word ? v.modules[k].tone : null; });
    var s = tones.filter(function (x) { return x === "strong"; }).length, w = tones.filter(function (x) { return x === "weak"; }).length;
    return [s ? s + " stark" : "", w ? w + " schwach" : ""].filter(Boolean).join(" · ");
  }
  function titleCase(s) { return String(s || "").toLocaleLowerCase("de-DE").replace(/(^|[\s+\-/])(\p{L})/gu, function (m, a, b) { return a + b.toLocaleUpperCase("de-DE"); }).replace(/\b(Im|In|Und|Mit|Von|Der|Die|Das|Für|Am|An|Auf|Zum|Zur)\b/g, function (x, w, i) { return i ? x.toLowerCase() : x; }).replace(/S&p\b/g, "S&P").replace(/\b(Nasdaq|Ki|Etf|Us|Usa|It|Ai)\b/g, function (x) { return x.toUpperCase(); }); }

  /* --------------------------------------------------------------- Fenster
     Klickentwurf (Fenster m-*): Modul-Symbol, „<Name> in“, Modulname, Urteil als Pille, X; unten „Im Modul … öffnen“. */
  var XICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function xbtn() { return '<button type="button" class="k-rnd k-x k-tap" data-ak-close aria-label="Schließen">' + XICON + "</button>"; }
  function mhead(v, id, name, word, tone) {
    return '<div class="k-fl k-g10"><div class="k-hud">' + icon(id, 22) + '</div><div style="flex:none"><div class="k-xs k-mut k-b7" style="max-width:118px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(v.short) + ' in</div><h2 style="font-size:20px;white-space:nowrap">' + name + "</h2></div>" +
      (word ? tonePill(word, tone, ";align-self:center;flex:0 1 auto;margin-left:auto;min-width:0;white-space:normal;height:auto;min-height:26px;padding-block:4px;line-height:1.15") : '<span class="k-f1"></span>') + xbtn() + "</div>";
  }
  function mfoot(href, name) { if (!href) return ""; return '<a class="k-btn k-mt16 k-tap" style="width:100%" href="' + esc(href) + '">Im Modul ' + name + " öffnen</a>"; }
  /* Am Ende des Fensters geht es mit derselben Aktie weiter zum nächsten Modul (Entwurf „Ein Design für alles“). */
  var NEXT = ["quant", "fundamental", "technical", "supertrader", "hedgefonds", "elliott"], NAME = { fundamental: "Fundamental", quant: "Quant", technical: "Technical", supertrader: "Supertrader", hedgefonds: "Hedgefonds", elliott: "Elliott" };
  function nextBtn(v, id) {
    for (var i = 1; i < NEXT.length; i++) { var n = NEXT[(NEXT.indexOf(id) + i) % NEXT.length]; if (v.modules[n]) return '<button type="button" class="ak-org k-tap k-mt16" data-ak-next="' + n + '"><span class="ak-org-i">' + icon(n, 20) + '</span><span class="k-f1"><b>Weiter zu ' + NAME[n] + "</b><small>" + esc(v.short) + "</small></span>" + D.CHEV + "</button>"; }
    return "";
  }
  function dateDe(iso) { return iso ? F.dateShort(iso) + String(iso).slice(0, 4) : ""; }
  function mio(x) { return x >= 1e9 ? num(x / 1e9, 2) + " Mrd." : x >= 1e6 ? num(x / 1e6, 1) + " Mio." : num(x, 0); }
  /* Leerverkäufe (Owner 17.12.2026): Kachel im Modul-Raster und ein knappes Fenster mit großen Bildern statt Text.
     Die Skala zeigt die Stufen der Short-Quote (products/aktie/producer/short-data.mjs#LEVELS: 5, 10, 20 %). */
  var SQ_STEPS = [[0, 5, "Gering"], [5, 10, "Erhöht"], [10, 20, "Hoch"], [20, 1 / 0, "Sehr hoch"]];
  function quoteScale(pct, labels) {
    var at = SQ_STEPS.findIndex(function (x) { return pct < x[1]; });
    return '<div class="k-fl" style="gap:4px;width:100%" role="img" aria-label="Stufe ' + esc(SQ_STEPS[at][2]) + '">' + SQ_STEPS.map(function (x, i) {
      return '<div class="k-f1"><div style="height:' + (labels ? 12 : 8) + 'px;border-radius:9px;background:var(' + (i === at ? "--k-lime" : i < at ? "--k-line" : "--k-track") + ')"></div>' +
        (labels ? '<div class="k-xs k-b7 k-mt4' + (i === at ? "" : " k-mut") + '" style="text-align:center">' + x[2] + "</div>" : "") + "</div>";
    }).join("") + "</div>";
  }
  function shortTile(sd) {
    var p = sd.pressure;
    return mtile("short", "Leerverkäufe", sd.pct != null && sd.level ? tonePill(sd.level.word, "mid") : p ? tonePill("Druck " + p.word, "mid") : tonePill("Ohne Quote", "none"),
      sd.pct != null ? '<div style="width:100%"><div class="k-num" style="font-size:25px">' + num(sd.pct, 1) + ' %</div><div class="k-mt8">' + quoteScale(sd.pct, false) + "</div></div>"
        : '<div style="text-align:center"><div class="k-num" style="font-size:25px">' + (sd.daysToCover != null ? num(sd.daysToCover, 1) : "–") + '</div><div class="k-xs k-mut k-b7 k-mt4">Days to Cover</div></div>');
  }
  function stat(label, value, sub) {
    return '<div class="k-card" style="border-radius:16px;padding:12px 10px;text-align:center"><div class="k-num" style="font-size:20px">' + esc(value) + '</div><div class="k-xs k-b7 k-mt4">' + label + "</div>" + (sub ? '<div class="k-xs k-mut">' + esc(sub) + "</div>" : "") + "</div>";
  }
  function shortSheet(v) {
    var sd = v.shortData, p = sd.pressure, stats = [];
    if (sd.daysToCover != null) stats.push(stat("Days to Cover", num(sd.daysToCover, 1), sd.daysToCover === 1 ? "Tag" : "Tage"));
    if (sd.change != null) stats.push(stat("Veränderung", F.pct(sd.change, 0), "zum Stichtag davor"));
    if (sd.volume) stats.push(stat("Umsatzanteil", num(sd.volume.avg20 != null && sd.volume.days > 1 ? sd.volume.avg20 : sd.volume.ratio, 0) + " %", "üblich 40–50 %"));
    return mhead(v, "short", "Leerverkäufe", sd.pct != null && sd.level ? sd.level.word : "", "mid") +
      (sd.pct != null
        ? '<div class="k-num k-mt12" style="font-size:35px">' + num(sd.pct, 1) + ' %</div><p class="k-sm k-mut k-b7">der Aktien sind leer verkauft</p><div class="k-mt12">' + quoteScale(sd.pct, true) + "</div>"
        : '<p class="k-md k-sec k-mt12">Keine Short-Quote: ' + (sd.quoteReason === "SPLIT_AFTER_SHARE_COUNT" ? "Split nach der gemeldeten Aktienzahl." : "keine geprüfte Aktienzahl.") + "</p>") +
      (p ? '<div class="k-card k-mt16" style="border-radius:18px"><div class="k-fl k-g8" style="align-items:center"><b class="k-sm k-f1">Short-Druck</b>' + tonePill(p.word, "mid", ";align-self:center") + '</div><div class="k-fl k-g10 k-mt4" style="align-items:center"><span class="k-num" style="font-size:28.5px">' + p.score + '</span><div class="k-f1"><div class="k-bar l" style="height:10px"><i style="width:' + Math.max(2, p.score) + '%"></i></div><div class="k-xs k-mut k-mt4">höher als bei ' + p.score + " % der US-Aktien</div></div></div></div>" : "") +
      (stats.length ? '<div class="k-mt12" style="display:grid;grid-template-columns:repeat(' + stats.length + ',1fr);gap:8px">' + stats.join("") + "</div>" : "") +
      (sd.history.length > 1 ? '<div class="k-eb k-mt16">Leer verkaufte Aktien</div><div class="k-mt8 ak-bars">' + D.bars(sd.history.map(function (x) { return x[1]; }), 358, 100) + '</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>' + esc(F.dateShort(sd.history[0][0])) + "</span><span>" + (sd.shares != null ? esc(mio(sd.shares)) + " · " : "") + esc(F.dateShort(sd.history[sd.history.length - 1][0])) + "</span></div>" : "") +
      (sd.threshold && sd.threshold.on ? '<div class="k-mt12">' + tonePill("Auf der Reg-SHO-Liste seit " + sd.threshold.days + (sd.threshold.days === 1 ? " Tag" : " Tagen"), "weak") + "</div>" : "") +
      '<p class="k-xs k-mut k-mt16">Stichtag ' + esc(dateDe(sd.siDate)) + " · FINRA, zweimal im Monat. Angaben Dritter, keine Empfehlung.</p>";
  }
  /* Stufen im Verlauf (core/data/factor-moves-v1): seit wann jede Stufe gilt, und die bestätigten Wechsel. */
  function movesHtml(mv) {
    if (!mv) return "";
    return '<div class="k-eb k-mt16">Stufen im Verlauf</div>' + mv.items.map(function (x) {
      return '<div class="k-row" style="gap:8px"><span class="k-sm k-f1" style="min-width:0">' + esc(x.label) + '</span><span class="k-pill sm ' + (x.strong ? "" : "dk") + '" style="text-transform:none;letter-spacing:0">' + esc(x.word) + '</span><span class="k-xs k-mut" style="width:92px;text-align:right">' + (x.sinceStart ? "seit mind. " : "seit ") + esc(F.dateShort(x.since)) + (x.prev && !x.sinceStart ? "<br>vorher " + esc(x.prev) : "") + "</span></div>";
    }).join("") +
      (mv.events.length ? '<div class="k-eb k-mt12">Wechsel</div>' + mv.events.map(function (e) {
        return '<div class="k-fl k-g8 k-mt4 k-sm"><span class="k-mut" style="width:48px">' + esc(F.dateShort(e.date)) + '</span><span class="k-f1">' + esc(e.label) + '</span><span class="k-b7' + (e.up ? " k-lc" : "") + '">' + esc(e.from) + " → " + esc(e.to) + "</span></div>";
      }).join("") : "") +
      '<p class="k-xs k-mut k-mt8">Verlauf ab ' + esc(dateDe(mv.firstDay)) + '. Ein Wechsel zählt, wenn eine Aktie drei Tagesstände in Folge in einer anderen Stufe liegt; kurzes Pendeln an einer Grenze zählt nicht. Beschreibung, keine Empfehlung.</p>';
  }
  var GB = root.VUGeschaeftsbericht, NW = root.VUFirmennetz, BS = root.VUBerichtsScore;
  var SHEETS = {
    fundamental: function (v) {
      var m = v.modules.fundamental, tr = v.tracks[0];
      return mhead(v, "fundamental", "Fundamental", m.word, m.tone) +
        '<div data-akf-nav></div><div data-akf-kurz>' +
        (m.text ? '<p class="k-md k-b8 k-mt12">' + esc(m.text) + ".</p>" : '<p class="k-md k-sec k-mt12">Für ' + esc(v.short) + " fehlen Wachstum oder Marge über mehrere Jahre. Die Zahlen gelten trotzdem.</p>") +
        (tr ? '<div class="k-fl k-g10 k-mt8" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:28.5px">' + esc(F.compact(tr.value, tr.money || v.money || "USD")) + "</span>" + chg(tr.growthPct, 1) + '</div><div class="k-xs k-mut k-b7">Umsatz GJ ' + tr.fy + '</div><div class="k-mt8 ak-bars">' + D.bars(tr.points.map(function (p) { return p.v; }), 358, 110) + "</div>" : "") +
        v.facts.map(function (f) { return '<div class="k-fl k-g8 k-mt8"><span class="k-sm k-f1">' + esc(f.label) + '</span><b class="k-sm" style="text-align:right">' + esc(f.value) + "</b>" + (f.grade ? '<span class="k-pill sm ' + (f.tone === "strong" ? "" : f.tone === "weak" ? "wh" : "dk") + '" style="text-transform:none;letter-spacing:0">' + esc(f.grade) + "</span>" : "") + "</div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">' + (tr ? "Umsatz je Geschäftsjahr " + tr.from + " bis " + tr.fy + ". " : "") + "Urteil wie im Modul: die schwächere Stufe aus Umsatzwachstum und Nettomarge. Quelle: Pflichtmeldungen" + (v.asOf.zahlen ? ", Stand " + dateDe(v.asOf.zahlen) : "") + ".</p>" + '</div><div data-akf></div>' + nextBtn(v, "fundamental") + mfoot(m.href, "Fundamental");
    },
    quant: function (v) {
      var m = v.modules.quant, K = S.model.PROFILE_KEYS, L = S.model.PROFILE_LABEL;
      var rows = K.filter(function (k) { return m.profile[k] != null; }).sort(function (a, b) { return m.profile[b] - m.profile[a]; });
      return mhead(v, "quant", "Quant", m.score ? "" : m.word, "mid") + (m.score ? scoreCard(v, m) : "") + '<div data-akf-nav></div><div data-akf-kurz><div class="k-fl k-g12 k-mt12">' + D.radar(K.map(function (k) { return m.profile[k]; }), 140) + '<div class="k-f1" style="min-width:0">' + rows.map(function (k) {
        var x = m.profile[k];
        return '<div class="k-mt4"><div class="k-fl k-sb k-xs k-b7 k-g6"><span>' + esc(L[k]) + "</span><span>" + x + '</span></div><div class="k-bar ' + (m.strongKeys && m.strongKeys[k] ? "l" : "") + '" style="height:6px;margin-top:2px"><i style="width:' + x + '%"></i></div></div>';
      }).join("") + '</div></div><p class="k-xs k-mut k-mt12">Werte 0–100 je Eigenschaft. Stark heißt: höher als ' + S.model.STRONG + " % der bewerteten " + (v.quantUniverse || "US-Aktien") + " bei dieser Eigenschaft (Rang, nicht der Wert selbst). " + (m.score ? "Der Quant Score ist ihr gewichteter Durchschnitt; am stärksten zählen „Kurs lief gut“ und „Verdient gut“. " : "") + "Keine Empfehlung.</p>" + movesHtml(m.moves) + '</div><div data-akf></div>' + nextBtn(v, "quant") + mfoot(m.href, "Quant");
    },
    technical: function (v, own) {
      /* own: Zonen aus der Rechnung des Moduls (aktie/fenster.js), sobald sie da sind; dann nennt das Fenster nur noch diese. */
      var m = own ? Object.assign({}, v.modules.technical, { support: own.support, resistance: own.resistance, zonesAsOf: null }) : v.modules.technical, vals = (state.daily || []).map(function (p) { return p[1]; }), p = v.price && v.price.value, rows = [];
      var zl = function (z) { var d = z.hi < 20 ? 2 : 0, a = num(z.lo, d), b = num(z.hi, d); return (a === b ? a : a + "–" + b) + (v.eu ? " €" : " $"); };
      if (isNum(m.sma200)) rows.push(["Trend", num(Math.abs(m.sma200) * 100, 1) + " % " + (m.sma200 >= 0 ? "über" : "unter") + " der 200-Tage-Linie"]);
      if (isNum(m.rsi)) rows.push(["Schwung", "RSI " + num(m.rsi, 1) + " (Skala 0 bis 100)"]);
      var nz = S.model.nearestZone(m, p);
      if (nz) rows.push(["Nächste Zone", nz.inside ? "Kurs liegt in der Zone " + nz.inside + " " + zl(nz.zone) : nz.word + ", " + num(nz.pct, nz.pct < 10 ? 1 : 0) + " % entfernt"]);
      var w = Math.round((doc.querySelector("#vsk-m .vu-sheet-ui") || main).clientWidth || 390);
      return mhead(v, "technical", "Technical", m.word, m.tone) + '<div data-akf-nav></div><div data-akf-kurz>' +
        (vals.length > 1 ? '<div class="k-bleed" style="margin-top:12px;position:relative">' + D.line(vals, w, 170, { sw: 2.2, zones: [m.support, m.resistance], fit: true }) + "</div>" : "") +
        '<div class="k-fl k-g6 k-wr k-mt8">' + (m.resistance ? '<span class="k-pill sm wh">Widerstand ' + zl(m.resistance) + "</span>" : "") + (m.support ? '<span class="k-pill sm">Unterstützung ' + zl(m.support) + "</span>" : "") + "</div>" +
        rows.map(function (r) { return '<div class="k-row"><b style="width:104px">' + r[0] + '</b><span class="k-sm k-sec k-f1">' + esc(r[1]) + "</span></div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">Trend-Urteil wie im Modul: Kurs über oder unter der 50- und der 200-Tage-Linie' + (m.asOf ? ", Stand " + dateDe(m.asOf) : "") + ". " + (own ? "" : m.support || m.resistance ? "Zonen aus der Strukturanalyse von Discover" + (m.zonesAsOf ? ", Stand " + dateDe(m.zonesAsOf) : "") + "; das Modul berechnet eigene. " : "") + "Keine Prognose.</p></div>" + '<div data-akf></div>' + nextBtn(v, "technical") + mfoot(m.href, "Technical");
    },
    supertrader: function (v) {
      var m = v.modules.supertrader, names = m.entries.map(function (e) { return e.name; }), ST = root.STNames;
      var today = m.count ? m.count + (m.total ? " von " + m.total : "") + " Methoden " + (m.count === 1 ? "erkennt " : "erkennen ") + v.short + ": " + (names.length <= 2 ? names.join(" und ") : names.slice(0, 2).join(", ") + " und " + (names.length - 2) + " weitere") + "."
        : "Keine der " + (m.total ? m.total + " " : "") + "Methoden erkennt " + v.short + " gerade.";
      return mhead(v, "supertrader", "Supertrader", m.total ? m.count + " von " + m.total : String(m.count), "none") +
        '<div data-akf-nav></div><div data-akf-kurz><p class="k-sm k-sec k-mt12">' + esc(today) + "</p>" +
        m.entries.map(function (e) {
          var mt = ST && ST.method ? ST.method(e.id) : null;
          return '<div class="k-card k-mt8" style="border-radius:18px"><div class="k-fl k-sb k-g8"><b class="k-f1">' + esc(e.name) + '</b><span class="k-pill dk" style="font-size:11px">Regel erfüllt laut Methode</span></div>' +
            (e.stageText ? '<div class="k-xs k-mut k-b7 k-mt4">Stand im Ablauf: ' + esc(e.stageText) + "</div>" : "") +
            (mt && mt.plain ? '<div class="k-sm k-sec k-mt4">' + esc(mt.plain) + "</div>" : "") +
            (e.met.length ? '<div class="k-xs k-mut k-b7 k-mt4">' + e.met.length + (e.met.length === 1 ? " Regel" : " Regeln") + " erfüllt" + (e.notMet.length ? ", " + e.notMet.length + " nicht" : "") + (e.pending.length ? ", " + e.pending.length + " offen" : "") + "</div>" : "") + "</div>";
        }).join("") +
        '<p class="k-xs k-mut k-mt8">Regel-Ergebnis, keine Prognose. Keine Empfehlung.' + (m.asOf ? " Schlusskurse vom " + dateDe(m.asOf) + "." : "") + "</p></div>" + '<div data-akf></div>' + nextBtn(v, "supertrader") + mfoot(m.href, "Supertrader");
    },
    hedgefonds: function (v) {
      var m = v.modules.hedgefonds, q = m.period ? "Q" + Math.ceil(+m.period.slice(5, 7) / 3) + " " + m.period.slice(0, 4) : "";
      return mhead(v, "hedgefonds", "Hedgefonds", m.word || num(m.funds, 0) + " Fonds", m.word ? m.tone : "none") +
        '<div data-akf-nav></div><div data-akf-kurz><div class="k-num k-mt12" style="font-size:30.5px">' + num(m.funds, 0) + ' Fonds</div><p class="k-sm k-mut k-b7">' + (m.funds === 1 ? "der beobachteten Fonds hält " : "der beobachteten Fonds halten ") + esc(v.short) + (m.stars ? ", darunter " + num(m.stars, 0) + (m.stars === 1 ? " Star-Investor" : " Star-Investoren") : "") + "</p>" +
        (m.buyers != null && m.sellers != null ? '<div class="k-mt12">' + seg2(m, 20) + '</div><div class="k-fl k-sb k-sm k-b8 k-mt8"><span class="k-lc">' + num(m.buyers, 0) + " aufgestockt</span><span>" + num(m.sellers, 0) + " verkauft</span></div>" : "") +
        (m.fresh ? '<div class="k-row"><b class="k-f1">Neue Positionen großer Fonds</b><span class="k-sm k-b8 k-lc">' + m.fresh + "</span></div>" : "") +
        '<p class="k-xs k-mut k-mt8">' + (q ? "Stand " + q + ". " : "") + "Angabe Dritter aus Pflichtmeldungen (13F).</p></div>" + '<div data-akf></div>' + nextBtn(v, "hedgefonds") + mfoot(m.href, "Hedgefonds");
    },
    elliott: function (v) {
      var m = v.modules.elliott, DIR = { UP: "nach oben", DOWN: "nach unten" }, sh = m.share;
      return mhead(v, "elliott", "Elliott", m.word, m.countable ? "mid" : "none") + '<div data-akf-nav></div><div data-akf-kurz>' +
        (m.countable ? '<p class="k-md k-sec k-mt12">Das Modell zählt bei ' + esc(v.short) + " gerade eine Struktur" + (DIR[m.direction] ? " " + DIR[m.direction] : "") + '.</p><div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:30.5px">' + esc(m.wave || "✓") + '</span><b class="k-sm">' + esc(m.line) + ". Experimentelles Strukturmodell.</b></div>" +
            (m.invalid ? '<p class="k-sm k-sec k-mt8">Die Lesart ist ' + esc(m.invalid) + " (Wochenschluss).</p>" : "")
          : '<p class="k-md k-sec k-mt12">Bei ' + esc(v.short) + " lassen sich gerade keine Wellen sauber zählen. Der Chart verläuft zu unruhig für eine belastbare Lesart.</p>" +
            (sh && isNum(sh.count) && isNum(sh.n) ? '<div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:30.5px">' + num(sh.count, 0) + '</span><b class="k-sm">von ' + num(sh.n, 0) + " Aktien sind heute zählbar. Das ist der Normalfall.</b></div>" : "")) +
        '</div><div data-akf></div>' + nextBtn(v, "elliott") + mfoot(m.href, "Elliott");
    },
    discover: function (v) {
      var m = v.modules.discover, st = m.story || {}, best = m.best;
      var col = function (eb, x) { return x ? '<div class="k-f1" style="min-width:0"><div class="k-eb">' + eb + '</div><div class="k-num k-mt4" style="font-size:21px">' + esc(x.word) + '</div><p class="k-xs k-sec k-mt4">' + esc(x.text) + "</p></div>" : ""; };
      return mhead(v, "discover", "Discover", best ? "Platz " + best.rank : "", "plain") +
        (st.business || st.price ? '<div class="k-fl k-g12 k-mt12" style="align-items:flex-start">' + col("Geschäft", st.business) + col("Kurs", st.price) + "</div>" : "") +
        (m.ranks.length ? '<div class="k-eb k-mt16">Steht in ' + (m.rows === 1 ? "einer Reihe" : m.rows + " Reihen") + "</div>" + m.ranks.map(function (r) {
          return '<div class="k-fl k-g10 k-mt8"><span class="k-num k-lc" style="font-size:22px;width:56px">' + r.rank + '.</span><div class="k-f1" style="min-width:0"><b class="k-sm">' + esc(titleCase(r.title)) + '</b><div class="k-bar l k-mt4" style="height:6px"><i style="width:' + Math.max(3, Math.round((1 - (r.rank - 1) / r.of) * 100)) + '%"></i></div></div><span class="k-xs k-mut">von ' + num(r.of, 0) + "</span></div>";
        }).join("") + '<p class="k-xs k-mut k-mt12">Platz nach der Regel der Reihe. Die Wörter oben sind Discovers Story. Keine Empfehlung.</p>' : '<p class="k-sm k-sec k-mt12">Anlass, Kurs und Unternehmen im Überblick.</p>') + nextBtn(v, "discover") + mfoot(m.href, "Discover");
    },
    short: function (v) { return shortSheet(v); },
    analysten: function (v) { return root.VUAktieAnalysten.sheet(v, analystState(v), anKit()); },
    hinweise: function (v) {
      var rows = [["Kurse", v.asOf.kurs ? "Schluss " + F.dateShort(v.asOf.kurs) + v.asOf.kurs.slice(0, 4) : null], ["Geschäftszahlen", v.asOf.zahlen ? "Pflichtmeldungen bis " + F.dateShort(v.asOf.zahlen) : null],
        ["Eigenschaften (Quant)", v.asOf.quant ? F.dateShort(v.asOf.quant) + v.asOf.quant.slice(0, 4) : null], ["Leerverkäufe (FINRA)", v.asOf.short ? "Stichtag " + F.dateShort(v.asOf.short) + v.asOf.short.slice(0, 4) : null], ["Methoden", v.asOf.supertrader ? F.dateShort(v.asOf.supertrader) + v.asOf.supertrader.slice(0, 4) : null], ["Investoren", v.asOf.fonds ? "Depots zum " + F.dateShort(v.asOf.fonds) + v.asOf.fonds.slice(0, 4) : null]];
      var N = root.VUUI && root.VUUI.legalNotice && root.VUUI.legalNotice("stock");
      return '<div class="k-fl k-g10"><h2 class="k-f1" style="font-size:20px">Daten &amp; Hinweise</h2>' + xbtn() + "</div>" + (N ? '<p class="k-sm k-sec k-mt8">' + esc(N.text) + "</p>" : "") +
        rows.filter(function (r) { return r[1]; }).map(function (r) { return '<div class="k-row"><div style="width:8px;height:8px;border-radius:9px;background:#c8f531;flex:none"></div><b class="k-f1">' + r[0] + '</b><span class="k-sm k-mut">' + esc(r[1]) + "</span></div>"; }).join("") +
        [["Quellen und Methodik", "/infos/#quellen"], ["Rechtliches und Infos", "/infos/"]].map(function (l) { return '<a class="k-row k-tap" style="width:100%" href="' + l[1] + '"><b class="k-f1">' + l[0] + '</b><span class="k-mut">' + D.CHEV + "</span></a>"; }).join("");
    }
  };
  /** Fenster eines Moduls öffnen (nur mit Daten zur Aktie). Schließt es sich und nennt die Adresse ein Modul (Modul-Kontext),
      kehrt die Adresse auf /aktie/#/<T> zurück – ohne neuen Eintrag im Verlauf und ohne Neuladen. */
  /* Inhalt des Fensters: zuerst die kurze Fassung, dann die Kapitel der Modulseite (aktie/fenster.js), sobald ihre Daten da sind.
     Europäische Aktien bekommen dieselben Kapitel aus den Europa-Quellen der Module (ctx.eu = securityId). */
  function fillSheet(el, id, v) {
    var box = el.querySelector(".vsk"), W = root.VUAktieFenster, st = state;
    el.setAttribute("data-ak-open", id);
    box.innerHTML = SHEETS[id](v);
    var sc = box.closest(".vu-sheet-ui"); if (sc) sc.scrollTop = 0;
    if (!W || !W.has(id)) return;
    W.load(id, { ticker: v.ticker, eu: v.eu ? v.eu.securityId : null, view: v, getJSON: S.data.getJSON, getGz: S.data.getGz, script: S.data.script, moves: id === "quant" && v.modules.quant.moves ? movesHtml(v.modules.quant.moves) : "", radar: id === "quant" ? D.radar(S.model.PROFILE_KEYS.map(function (k) { return v.modules.quant.profile[k]; }), 190) : "" }).then(function (r) {
      if (!r || state !== st || !el.isConnected || el.getAttribute("data-ak-open") !== id) return;
      var k = box.querySelector("[data-akf-kurz]");
      if (k && id === "quant") k.remove();
      if (k && id === "technical" && r.zones) { var tmp = doc.createElement("div"); tmp.innerHTML = SHEETS.technical(v, r.zones); k.innerHTML = tmp.querySelector("[data-akf-kurz]").innerHTML; }
      if (k && r.kurz) k.innerHTML = r.kurz;
      if (k && (id === "fundamental" || id === "supertrader")) Array.prototype.slice.call(k.children).forEach(function (c, i) { if (i) c.remove(); });
      W.mount(box, r.sections);
    });
  }
  function openSheet(id) {
    var v = state && state.view;
    if (!v || !SHEETS[id] || (id === "short" ? !v.shortData : id === "analysten" ? !analystOpenable(v) : id !== "hinweise" && !v.modules[id])) return null;
    /* Erst das leere Fenster, dann der Inhalt: die Grafik des Technical-Fensters richtet sich nach seiner Breite. */
    var el = S.ui.popup("vsk-m", "");
    if (!el) return null;
    fillSheet(el, id, v);
    el.addEventListener("click", function (e) { var n = e.target.closest && e.target.closest("[data-ak-next]"); if (n) { var to = n.getAttribute("data-ak-next"), S0 = root.history && root.history.state; fillSheet(el, to, v); if (S0 && S0.akSheet) root.history.replaceState({ akSheet: to }, ""); else if ((euRoute() || routeOfHash() || {}).mod) root.history.replaceState(S0, "", root.location.hash.replace(/\/[^\/]*$/, "/" + to)); var x = el.querySelector("[data-ak-close]"); if (x) x.focus({ preventScroll: true }); return; } if (e.target.closest && e.target.closest("[data-ak-close]") && root.VUUI) root.VUUI.closeSheet(el); });
    /* Zurück schließt das Fenster statt der Seite: ein Verlaufseintrag je Fenster, mit derselben Adresse. Nennt die Adresse das Modul
       schon (Direktlink), bleibt es bei ihr. Kommt man über Zurück aus dem Modul wieder, trägt der Eintrag das Fenster (start()). */
    var H = root.history, r0 = euRoute() || routeOfHash();
    if (H && H.pushState && !(r0 && r0.mod) && !(H.state && H.state.akSheet)) H.pushState({ akSheet: id }, "");
    el.addEventListener("vu-sheet-close", function () {
      if (H && H.state && H.state.akSheet) H.back(); else clearContext(v.ticker);
    });
    return el;
  }
  root.addEventListener("popstate", function (e) {
    var el = doc.querySelector("#vsk-m[data-ak-open]"), want = e.state && e.state.akSheet;
    if (want !== "bericht" && GB && GB.isOpen() && (euRoute() || routeOfHash() || {}).mod !== "bericht") GB.close(true);
    if (want !== "score" && BS && BS.isOpen() && (euRoute() || routeOfHash() || {}).mod !== "score") BS.close(true);
    if (want !== "reel" && reelRef && reelRef.el.isConnected && (euRoute() || routeOfHash() || {}).mod !== "reel") reelRef.close();
    if (want !== "netz" && NW && NW.isOpen() && (euRoute() || routeOfHash() || {}).mod !== "netz") NW.close(true);
    if (!want && el && root.VUUI && !(euRoute() || routeOfHash() || {}).mod) root.VUUI.closeSheet(el);
    else if (want && !el && !(want === "bericht" && GB && GB.isOpen()) && !(want === "score" && BS && BS.isOpen()) && !(want === "netz" && NW && NW.isOpen()) && state && state.view) { state.pending = want; openPending(); }
  });
  function clearContext(ticker) {
    var eu = euRoute();
    if (eu) { if (eu.mod && state && state.eu && state.eu.securityId === eu.securityId && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + state.ticker); return; }
    var r = routeOfHash();
    if (r && r.mod && r.ticker === ticker && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + ticker);
  }
  /* Modul-Kontext: das Fenster öffnet, sobald das Modul Daten hat; liegen alle Quellen vor und das Modul hat keine, bleibt die Seite. */
  function openPending() {
    var st = state, mod = st && st.pending;
    if (!mod || !st.view) return;
    /* Das Reel (/aktie/#/<T>/reel) wartet nur auf seine Inhaltsdatei, nicht auf die Module. */
    if (mod === "reel") { if (st.reelReady) { st.pending = null; if (!openReel()) clearContext(st.ticker); } return; }
    if (mod === "bericht") { if (st.report) { st.pending = null; openReport(); } else if (st.reportReady || st.eu) { st.pending = null; clearContext(st.ticker); } return; }
    if (mod === "score") { if (st.report && st.report.score) { st.pending = null; openScore(); } else if (st.reportReady || st.eu) { st.pending = null; clearContext(st.ticker); } return; }
    if (mod === "netz") { if (st.netz) { st.pending = null; openNetz(); } else if (st.netzReady || st.eu) { st.pending = null; clearContext(st.ticker); } return; }
    /* Hedgefonds und Technical brauchen Dateien, die nach der Aktiendatei kommen (Käufe/Verkäufe, Kurslinie): erst mit allen Quellen. */
    if (!st.settled && (mod === "hedgefonds" || mod === "technical")) return;
    if (st.view.modules[mod] || (mod === "short" && st.view.shortData) || (mod === "analysten" && analystOpenable(st.view))) { st.pending = null; openSheet(mod); }
    else if (st.settled && !(mod === "analysten" && (analystState(st.view) || {}).status === "loading")) { st.pending = null; clearContext(st.ticker); }
  }

  /* ----------------------------------------------------------------- Reel
     Das Unternehmens-Reel (aktie/reel.js, Owner 06.12.2026): Szenen aus der Aktiendatei, vertieft durch die recherchierte
     Inhaltsdatei aktie/reel-content/<T>.json, wenn es sie gibt (Verzeichnis: reel-content/index.json). */
  var R = root.VUReel;
  /* „Warum …?“ (Owner 23.12.2026): kleine Zeile unter dem Reel mit der ersten Frage der Szene „Warum?“; ein Tipp öffnet das Reel dort. */
  function warumZeile(reel) {
    var w = reel && reel.scenes.filter(function (s) { return s.kind === "warum"; })[0];
    return w ? '<button type="button" class="ak-warum k-tap" data-ak-reel="warum" aria-haspopup="dialog"><span class="ak-warum-ic" aria-hidden="true">' + R.svg(w.items[0].icon, 18) + '</span><span class="ak-warum-t"><b>' + esc(w.items[0].frage) + "</b><small>Zahlen bis " + esc(w.bis) + " · Antwort im Reel</small></span><span aria-hidden=\"true\">›</span></button>" : "";
  }
  function reelOf(st) { return R && st && st.src && st.src.detail ? R.compose(st.src.detail, st.reelContent || null, null, st.reelKurse || null) : null; }
  /* Kurs-Szenen im Reel (Owner 24.12.2026): Wochenschlüsse seit Beginn (discover-series-long) und die jüngeren Tagesschlüsse
     dahinter, wie der Max-Bereich des Kurscharts; Europa: die Euro-Reihe der Seite. Fehlt die Reihe, bleibt das Reel ohne sie. */
  function loadReelKurse(st) {
    if (st.eu) return Promise.resolve(st.eu.points && st.eu.points.length > 1 ? { points: st.eu.points, cur: "€" } : null);
    if (!S.data.loadSeries) return Promise.resolve(null);
    return Promise.all([S.data.loadSeries(st.ticker, true), S.data.loadSeries(st.ticker)]).then(function (r) {
      var lp = r[0] || [], daily = r[1] || [], last = lp.length ? lp[lp.length - 1][0] : "";
      var pts = lp.concat(daily.filter(function (p) { return p[0] > last; }));
      return pts.length > 1 ? { points: pts, cur: "$" } : null;
    }, function () { return null; });
  }
  function reelTeaser() {
    var st = state, slot = doc.getElementById("ak-reel-slot"), reel = reelOf(st);
    if (!slot) return;
    if (!reel) { slot.innerHTML = ""; slot.hidden = true; return; }
    var card = R.cardOf(reel.ticker), n = reel.scenes.length;
    slot.hidden = false;
    /* Große Reel-Karte (Owner 07.12.2026: „geht komplett unter“): Titelbild wie im Reel, Hook, Ablauf und Abspielknopf. */
    var c = st.reelContent, q = c && c.geldquellen ? c.geldquellen.items.slice().sort(function (a, b) { return b.anteil - a.anteil; }) : [];
    var icons = (q.length >= 3 ? q.slice(0, 3).map(function (x) { return x.icon; }) : ["chart", "dollar", "star"]);
    var hook = c && c.hook ? esc(c.hook).replace(/\*([^*]{2,40})\*/g, "<mark>$1</mark>") : esc(reel.short) + " in " + (n >= 8 ? "2 Minuten" : "einer Minute") + " verstehen";
    slot.innerHTML = '<button type="button" class="ak-rx k-tap" data-ak-reel aria-haspopup="dialog">' +
      '<span class="ak-rx-tiles" aria-hidden="true">' + icons.map(function (ic, i) { return '<span class="ak-rx-t ak-rx-t' + i + '">' + R.svg(ic, 26) + "</span>"; }).join("") + "</span>" +
      '<span class="ak-rx-kick"><span class="ak-rx-dot"></span>' + "Reel" + "</span>" +
      '<span class="ak-rx-hook">' + hook + "</span>" +
      '<span class="ak-rx-meta">' + esc(reel.short) + " in " + (n >= 8 ? "2 Minuten" : "einer Minute") + " · " + n + " Szenen · Quiz und Firmenkarte</span>" +
      '<span class="ak-rx-row"><span class="ak-rx-play"><svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span><span class="ak-rx-cta">Reel starten</span>' +
      (card ? '<span class="ak-rx-badge">✓ Gesammelt · ' + card.p + " Punkte</span>" : "") + "</span></button>";
  }
  var cameForReel = (function () {
    var r = routeOfHash();
    if (!r || r.mod !== "reel" || !root.history || root.history.length < 2) return false;
    try { var ref = new URL(doc.referrer); return ref.origin === root.location.origin && ref.pathname !== root.location.pathname; } catch (err) { return false; }
  })();
  var reelRef = null;
  function openReel(szene) {
    var st = state, reel = reelOf(st), H = root.history, r0 = euRoute() || routeOfHash();
    if (!reel) return null;
    if (reelRef && reelRef.el.isConnected) return reelRef;
    /* Zurück schließt das Reel statt die Aktie zu verlassen (28.12.2026): ein Verlaufseintrag wie bei Bericht, Score und Netz. */
    if (H && H.pushState && !(r0 && r0.mod === "reel") && !(H.state && H.state.akSheet)) H.pushState({ akSheet: "reel" }, "");
    if (root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + st.ticker + "/reel");
    /* Owner 19.12.2026: Kam man direkt aus einer anderen Seite ins Reel (z. B. „Reel des Tages“ in Discover), führt das X
       dorthin zurück, nicht auf die Aktienseite. Danach (Reel von der Aktienseite aus geöffnet) bleibt man auf der Seite. */
    var back = cameForReel; cameForReel = false;
    var ab = szene ? reel.scenes.map(function (s) { return s.kind; }).indexOf(szene) : 0;
    return reelRef = R.open(reel, { start: Math.max(0, ab), onClose: function () {
      if (back) { root.history.back(); return; }
      /* Nur die Reel-Adresse kürzen; aus der Aktienanalyse geöffnet, bleibt …/analyse stehen. */
      if (H && H.state && H.state.akSheet) H.back(); else if ((euRoute() || routeOfHash() || {}).mod === "reel") clearContext(st.ticker);
      if (state === st) reelTeaser();
    } });
  }
  function loadReelContent(st) {
    if (!R) { st.reelReady = true; return; }
    /* Europa: eigene Ablage reel-content/europa/<Kürzel>.json (Erzeuger products/aktie/producer/reel-europa.mjs), sonst gleich. */
    var dir = st.eu ? "/aktie/reel-content/europa/" : "/aktie/reel-content/";
    var kursP = loadReelKurse(st);
    S.data.getJSON(dir + "index.json").then(function (ix) {
      return ix && ix.tickers && ix.tickers[st.ticker] ? S.data.getJSON(dir + encodeURIComponent(st.ticker) + ".json") : null;
    }).then(function (c) { return kursP.then(function (k) { st.reelKurse = k; return c; }); }).then(function (c) {
      if (state !== st) return;
      st.reelContent = c && !R.validateContent(c).length && c.ticker === st.ticker && (!st.eu || !c.securityId || c.securityId === st.eu.securityId) ? c : null;
      st.reelReady = true; if (st.mode === "analyse") fillAnalyse(); else { reelTeaser(); refreshModules(); } openPending();
    });
  }

  /* --------------------------------------------------------- Aktienanalyse
     Owner 11.–13.12.2026: eigener Bereich unter /aktie/#/<T>/analyse, erreichbar über die Kachel „Aktienanalyse“ in
     „Analyse aus N Modulen“. Entwurf 2 („ein Lexikon für Aktien“): oben groß das Reel, darunter ein Satz, drei Zahlen,
     Steckbrief; dann Kapitel mit Nummer, einer Aussage als Überschrift und genau einer Grafik: Geschäft (Sparten),
     Geldfluss, Stärken und Risiken, Berichte und Quellen. Kein Wort doppelt. Owner 17.12.2026: Company Intelligence ist
     abgeschaltet; „Was gerade passiert“ entfällt, „Berichte und Quellen“ zeigt nur noch die SEC-Berichte aus den Daten der
     Seite (aktie/unternehmen.js). */
  var U = root.VUUnternehmen;
  function analyseReady() { return !!(state && state.src && state.src.detail); }
  function analyseTile() {
    var st = state, parts = (reelOf(st) ? ["Reel"] : []).concat(st.flow ? ["Geldfluss"] : []);
    if (parts.length < 2) parts.push("Steckbrief");
    var g = '<svg class="ak-an-reelart" aria-hidden="true" width="88" height="56" viewBox="0 0 120 76">' +
      '<rect class="ak-an-ra3" x="14" y="10" width="36" height="58" rx="8" transform="rotate(-10 32 39)"/>' +
      '<rect class="ak-an-ra3" x="70" y="10" width="36" height="58" rx="8" transform="rotate(10 88 39)"/>' +
      '<rect class="ak-an-ra1" x="38" y="2" width="44" height="72" rx="9"/>' +
      '<circle class="ak-an-ra2" cx="60" cy="34" r="12"/><path class="ak-an-ra4" d="M56 28.5v11l9-5.5z"/>' +
      '<rect class="ak-an-ra5" x="44" y="64" width="32" height="3" rx="1.5"/><rect class="ak-an-ra2" x="44" y="64" width="13" height="3" rx="1.5"/></svg>';
    return '<a class="k-tile k-tap ak-an-tile" href="#/' + encodeURIComponent(st.ticker) + '/analyse" style="padding:13px;min-height:128px;display:flex;flex-direction:column;text-decoration:none;color:inherit">' +
      '<div class="k-fl k-g8"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + (R ? R.svg("play", 17) : D.icon("fundamental", 17)) + '</div><b class="k-sm">Aktienanalyse</b></div>' +
      '<div class="k-f1 k-fl" style="justify-content:center;padding:2px 0">' + g + "</div>" + tonePill(parts.join(" · "), "plain") + "</a>";
  }
  function anMark(s) { return esc(s).replace(/\*([^*]{2,60})\*/g, "<mark>$1</mark>"); }
  /* Held: das Reel. Titel ist die Schätzfrage des Reels (die Frage in Grün), sonst der Hook. */
  function anHero(st, v) {
    var reel = reelOf(st);
    if (!reel) return "";
    var c = st.reelContent || {}, n = reel.scenes.length, card = R.cardOf(reel.ticker);
    var q = c.geldquellen && c.geldquellen.items ? c.geldquellen.items.slice().sort(function (a, b) { return b.anteil - a.anteil; }) : [];
    var icons = q.length >= 3 ? q.slice(0, 3).map(function (x) { return x.icon; }) : c.bausteine && c.bausteine.length >= 3 ? c.bausteine.slice(0, 3).map(function (x) { return x.icon; }) : ["chart", "dollar", "star"];
    var sf = c.schaetzfrage && c.schaetzfrage.frage ? String(c.schaetzfrage.frage) : "", title, plain;
    if (sf) { var i = sf.slice(0, -1).search(/[.:]\s[^.:]*$/); plain = sf; title = i > 0 ? esc(sf.slice(0, i + 1)) + " <mark>" + esc(sf.slice(i + 2)) + "</mark>" : "<mark>" + esc(sf) + "</mark>"; }
    else { plain = c.hook || v.short + " in " + (n >= 8 ? "2 Minuten" : "einer Minute"); title = c.hook ? anMark(c.hook) : esc(plain); }
    var size = plain.length > 80 ? 25 : plain.length > 58 ? 28 : plain.length > 36 ? 32 : 37;
    return '<button type="button" class="ak-an-hero2 k-tap" data-ak-reel aria-haspopup="dialog" aria-label="Reel starten: ' + esc(plain) + '">' +
      '<span class="ak-an-seg" aria-hidden="true">' + new Array(Math.min(n, 16) + 1).join("<i></i>") + "</span>" +
      '<span class="ak-an-kick">Reel</span>' +
      '<span class="ak-an-ic" aria-hidden="true">' + icons.map(function (ic, k) { return '<span class="ak-an-i' + k + '">' + R.svg(ic, 28) + "</span>"; }).join("") + "</span>" +
      '<span class="ak-an-ht" style="font-size:' + size + 'px">' + title + "</span>" +
      '<span class="ak-an-play"><span class="ak-an-pb"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span><span><b>' + (sf ? "Die Antwort steht im Reel" : "Reel starten") + "</b><small>" + (n >= 8 ? "2 Min" : "1 Min") + " · " + n + " Szenen · mit Quiz" + (card ? " · ✓ gesammelt" : "") + "</small></span></span></button>" + warumZeile(reel);
  }
  function anFacts(d) {
    var z = d && d.geschaeftszahlen;
    if (!z || z.status !== "CALCULATED" || !isNum(z.umsatzTTM)) return "";
    /* Berichtswährung (assets/vu-stock-sheet.js#reportCur): „usd_m“ heißt in der US-Aktiendatei nur „in Millionen“. */
    var cur = S.model.reportCur(d);
    var f = [[F.compact(z.umsatzTTM * 1e6, cur), S.model.revenueLabel(z).replace("Umsatz 12 Monate", "Umsatz, 12 Monate")]], gr = S.model.recentGrowth(d);
    if (isNum(gr)) f.push([F.pct(gr * 100, 0), "Wachstum"]);
    if (isNum(z.marge)) f.push([num(z.marge * 100, 0) + " %", "Nettomarge"]);
    return '<div class="ak-an-facts k-px"><div>' + f.map(function (x) { return "<p><b>" + esc(x[0]).replace(/ (Mrd\.|Mio\.|Bio\.) /, " $1 ") + "</b><span>" + esc(x[1]) + "</span></p>"; }).join("") + "</div></div>";
  }
  function anRow(label, html) { return html ? '<div class="ak-an-row"><dt>' + esc(label) + "</dt><dd>" + html + "</dd></div>" : ""; }
  function anBox(st, v) {
    var d = st.src.detail || {}, idx = (d.indexMemberships || []).map(function (x) { return x.shortLabel || x.indexName; }).filter(Boolean);
    var themes = (d.themes || []).filter(function (t) { return t && t.title && t.rowId; }).map(function (t) { return '<a class="ak-an-theme k-tap" href="/discover/#/c/US_REAL/' + encodeURIComponent(t.rowId) + '">' + esc(titleCase(t.title)) + "</a>"; }).join("");
    var rows = anRow("Branche", esc([v.sector, v.industry].filter(Boolean).join(" · "))) + anRow("Börse", esc(d.exchange || "")) + anRow("Indizes", esc(idx.join(" · "))) +
      anRow("Nächste Zahlen", d.nextReport && d.nextReport.text ? esc(d.nextReport.text) : "") +
      anRow("Themen", themes ? '<span class="ak-an-themes">' + themes + "</span>" : "");
    return rows ? '<dl class="ak-an-box k-px">' + rows + "</dl>" : "";
  }
  /* Die Nummer („01 · “) setzt analyseHtml durchlaufend: fehlt ein Kapitel, springt die Zählung nicht. */
  function anSec(id, label, h2, body) {
    return '<section id="' + id + '" class="ak-an-s k-px"><div class="ak-an-no">' + "%NR% · " + esc(label) + "</div>" + (h2 ? '<h2 class="ak-an-h2">' + h2 + "</h2>" : "") + body + "</section>";
  }
  var AN_COL = ["#7cc4f4", "#a9b6ff", "#c8f531", "#f0abfc", "#fdba74", "#5eead4"];
  function anSparten(st, v) {
    var s = st.reelContent && st.reelContent.segmente, it = (s && s.items || []).filter(function (x) { return isNum(x.umsatz) && x.umsatz > 0; }).slice().sort(function (a, b) { return b.umsatz - a.umsatz; });
    if (it.length < 2) return "";
    if (it.length > 6) { var rest = it.slice(5), gs = rest.every(function (x) { return isNum(x.gewinn); }); it = it.slice(0, 5).concat([{ name: "Weitere", umsatz: rest.reduce(function (a, x) { return a + x.umsatz; }, 0), gewinn: gs ? rest.reduce(function (a, x) { return a + x.gewinn; }, 0) : null }]); }
    var su = it.reduce(function (a, x) { return a + x.umsatz; }, 0), prof = it.every(function (x) { return isNum(x.gewinn) && x.gewinn >= 0; }), sg = prof ? it.reduce(function (a, x) { return a + x.gewinn; }, 0) : 0;
    if (!(sg > 0)) prof = false;
    var tu = it[0], tg = prof ? it.slice().sort(function (a, b) { return b.gewinn - a.gewinn; })[0] : null;
    var h = tg && tg !== tu ? esc(tu.name) + " bringt den meisten Umsatz, <mark>" + esc(tg.name) + " den meisten Gewinn.</mark>" : tg ? esc(tu.name) + " bringt den meisten Umsatz <mark>und den meisten Gewinn.</mark>" : "Woher der Umsatz von " + esc(v.short) + " <mark>kommt.</mark>";
    function bar(key, sum) {
      return '<div class="ak-an-bar">' + it.map(function (x, i) { var p = x[key] / sum; return '<span style="flex:' + Math.max(p, 0.004).toFixed(4) + ";background:" + AN_COL[i % AN_COL.length] + '">' + (p >= 0.1 ? Math.round(p * 100) + " %" : "") + "</span>"; }).join("") + "</div>";
    }
    var unit = s.einheit || "";
    /* Versicherer nennen je Sparte oft das Geschäftsvolumen (Beiträge und Erlöse), nicht den Umsatz: dann heißt es auch so. */
    var volumen = /Geschäftsvolumen/.test(String(s.ohneSummenabgleich || "")), praemien = !volumen && /Bruttoprämien/.test(String(s.ohneSummenabgleich || ""));
    var wort = volumen ? "Geschäftsvolumen" : praemien ? "Gebuchte Prämien" : "Umsatz";
    if (volumen || praemien) h = h.replace("den meisten Umsatz", volumen ? "das meiste Geschäftsvolumen" : "die meisten Prämien").replace("Woher der Umsatz von", volumen ? "Woher das Geschäft von" : "Woher die Prämien von").replace(/^(Woher die Prämien .*)kommt\./, "$1kommen.");
    var body = '<div class="ak-an-lab"><span>' + wort + " " + esc(s.gj || "") + "</span><span>" + esc(num(su, su >= 100 ? 0 : 1) + " " + unit) + "</span></div>" + bar("umsatz", su) +
      (prof ? '<div class="ak-an-lab"><span>Gewinn der Sparten</span><span>' + esc(num(sg, sg >= 100 ? 0 : 1) + " " + unit) + "</span></div>" + bar("gewinn", sg) : "") +
      '<div class="ak-an-leg">' + it.map(function (x, i) { return '<span><i style="background:' + AN_COL[i % AN_COL.length] + '"></i>' + esc(x.name) + "</span>"; }).join("") + "</div>";
    return anSec("ak-an-gesch", "Geschäft", h, body);
  }
  function anList(items, cls, sign) {
    return items.map(function (x) { return '<div class="ak-an-it"><i class="' + cls + '" aria-hidden="true">' + sign + "</i><div><b>" + esc(x.titel) + "</b>" + (x.kurz ? "<span>" + esc(x.kurz) + "</span>" : "") + "</div></div>"; }).join("");
  }
  function anFall(c, v) {
    var s = (c && c.staerken) || [], r = (c && c.risiken) || [];
    if (!s.length && !r.length) return "";
    return anSec("ak-an-sr", "Stärken und Risiken", "Was " + esc(v.short) + " stark macht – <mark>und was bremst.</mark>", '<div class="ak-an-list">' + anList(s.slice(0, 4), "p", "+") + anList(r.slice(0, 4), "m", "−") + "</div>");
  }
  /* Berichte und Quellen (Owner 17.12.2026, ohne Company Intelligence): letzter Jahres- und Quartalsbericht aus den
     Geldfluss-Zeilen (Accession, Datum, Formular), alle Meldungen bei der SEC, dazu die Quellen des Reels. */
  function anDocs(st) {
    var d = st.src.detail || {}, c = st.reelContent, rows = [];
    if (U) U.reports(st.flow, st.filings).forEach(function (r) { rows.push([r.form, r.kind === "annual" ? "Letzter Jahresbericht" : "Letzter Quartalsbericht", U.day(r.filed), r.url]); });
    var cik = (d.fundamentals && d.fundamentals.cik) || (st.flow && st.flow.cik) || (st.filings && st.filings.cik);
    var edgar = U && cik && U.edgarUrl(cik);
    if (edgar) rows.push(["SEC", "Alle Meldungen bei der SEC", "EDGAR", edgar]);
    var bel = (c && c.belege || []).filter(function (b) { return b && b.url && /^https:\/\//.test(b.url); });
    if (!rows.length && !bel.length) return "";
    var body = rows.map(function (r) { return '<a class="ak-an-doc k-tap" href="' + esc(r[3]) + '" target="_blank" rel="noopener noreferrer"><em>' + esc(r[0]) + "</em><b>" + esc(r[1]) + "</b><span>" + esc(r[2]) + " ↗</span></a>"; }).join("") +
      (bel.length ? '<details class="ak-an-bel"><summary>Quellen des Reels · ' + bel.length + "</summary>" + bel.map(function (b) { return '<a href="' + esc(b.url) + '" target="_blank" rel="noopener noreferrer">' + esc(b.titel || b.url) + " ↗</a>"; }).join("") + "</details>" : "");
    return anSec("ak-an-docs", "Quellen", "Berichte und <mark>Quellen.</mark>", body);
  }
  function analyseHtml(v) {
    var st = state, c = st.reelContent, t = encodeURIComponent(v.ticker);
    var lead = (c && c.satz) || v.what || "", hero = anHero(st, v);
    var geld = st.flow ? '<section id="ak-an-geld" class="ak-an-s"><div class="ak-an-no k-px">%NR% · Geldfluss</div><div id="ak-gf-slot" hidden></div></section>' : "";
    var secs = [anSparten(st, v), geld, anFall(c, v), anDocs(st)], nr = 0;
    secs = secs.map(function (x) { return x ? x.replace("%NR%", "0" + (++nr)) : x; });
    var NAV = [["ak-an-gesch", "Geschäft"], ["ak-an-geld", "Geld"], ["ak-an-sr", "Stärken"], ["ak-an-docs", "Quellen"]];
    var nav = NAV.filter(function (x, i) { return secs[i]; }).map(function (x) { return '<a class="k-tap" href="#' + x[0] + '" data-ak-an-go="' + x[0] + '">' + x[1] + "</a>"; }).join("");
    return '<div class="ak-an">' +
      '<div class="k-px ak-an-top"><a class="ak-an-back k-tap" href="#/' + t + '">‹ ' + esc(v.short) + '</a><span class="ak-an-tk">' + esc(v.ticker) + "</span></div>" +
      (hero ? '<div class="ak-an-hw"><h1 class="ak-sr">Aktienanalyse ' + esc(v.name) + "</h1>" + hero + "</div>" : '<h1 class="ak-an-h k-px">' + esc(v.name) + "</h1>") +
      (lead ? '<p class="ak-an-lead k-px">' + esc(lead) + "</p>" : "") + anFacts(st.src.detail) + anBox(st, v) +
      (nav ? '<nav class="ak-an-nav" aria-label="Kapitel der Aktienanalyse"><div>' + nav + "</div></nav>" : "") +
      secs.join("") +
      '<p class="ak-an-ft k-px">Zahlen aus den Berichten des Unternehmens' + (v.eu ? "" : " an die SEC") + ". Keine Empfehlung.</p></div>";
  }
  function fillAnalyse() {
    var st = state, v = st.view, y = root.scrollY;
    main.innerHTML = analyseHtml(v);
    main.setAttribute("aria-busy", "false");
    doc.title = "Aktienanalyse " + v.name + " (" + v.ticker + ") — Vision Universe®";
    flowSection();
    if (y) root.scrollTo(0, y);
  }

  /* ---------------------------------------------------------------- Seite */
  function storyHtml(v) {
    var t = [];
    if (v.business) t.push('<div class="k-tile' + (v.business.tone === "strong" ? " ak-lime" : "") + '" style="width:250px"><div class="k-eb">Geschäft</div><div class="k-num k-mt4" style="font-size:23px">' + esc(v.business.word) + '</div><div class="k-mt8">' + D.bars(v.business.series, 220, 44) + '</div><p class="k-sm k-b7 k-mt8">' + esc(v.business.sentence) + "</p></div>");
    if (v.chart) t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Kurs</div><div class="k-num k-mt4" style="font-size:23px">' + esc(v.chart.word) + '</div><div class="k-mt8" id="ak-story-line"></div><p class="k-sm k-sec k-b7 k-mt8">' + esc(v.chart.sentence) + "</p></div>");
    if (v.valuation) {
      var mx = Math.max(v.valuation.pe, v.valuation.median || 0) || 1, row = function (label, x, me) {
        return '<div class="k-fl k-g8 k-sm k-b8' + (me ? "" : " k-mt8") + '"><span style="width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"' + (me ? "" : ' class="k-mut"') + ">" + esc(label) + '</span><div class="k-bar ' + (me ? "l " : "") + 'k-f1" style="height:14px"><i style="width:' + Math.max(3, Math.round(x / mx * 100)) + "%" + (me ? "" : ";background:#55595f") + '"></i></div><span' + (me ? "" : ' class="k-mut"') + ">" + num(x, 1) + "</span></div>";
      };
      t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Bewertung</div><div class="k-num k-mt4" style="font-size:23px">' + esc(v.valuation.word.replace(" als der Markt", "")) + '</div><div class="k-mt12">' + row(v.ticker, v.valuation.pe, true) + (v.valuation.median != null ? row("Markt", v.valuation.median, false) : "") + '</div><p class="k-sm k-sec k-b7 k-mt8">' + esc(v.valuation.sentence) + "</p></div>");
    }
    return t.length ? sh("In " + (t.length === 3 ? "drei" : t.length === 2 ? "zwei" : "einem") + (t.length === 1 ? " Satz" : " Sätzen")) + '<div class="k-rail" role="group" tabindex="0" aria-label="Kennzahlen in Sätzen">' + t.join("") + "</div>" : "";
  }
  function businessHtml(v) {
    if (!v.tracks.length) return "";
    return sh("Das Geschäft", v.modules.fundamental ? "Alle Kennzahlen" : "", 'data-ak-sheet="fundamental"') + '<div class="k-px"><div class="k-tile" id="ak-biz"><div class="k-fl k-g6">' + v.tracks.map(function (tr, i) {
      return '<button type="button" class="k-tab" data-ak-track="' + tr.id + '" aria-pressed="' + (i === 0) + '" style="height:32px' + (i ? ";background:var(--k-dk)" : "") + '">' + tr.label + "</button>";
    }).join("") + "</div>" + v.tracks.map(function (tr, i) {
      var p = tr.points, mid = p[Math.floor((p.length - 1) / 3)], mid2 = p[Math.floor((p.length - 1) * 2 / 3)];
      return '<div data-ak-pane="' + tr.id + '"' + (i ? " hidden" : "") + '><div class="k-fl k-g10 k-mt12" style="align-items:flex-end"><span class="k-num" style="font-size:' + (F.compact(tr.value, tr.money || v.money || "USD").length > 12 ? 28 : 38) + 'px">' + esc(F.compact(tr.value, tr.money || v.money || "USD")) + "</span>" + chg(tr.growthPct) + '</div><div class="k-mt12 ak-bars">' + D.bars(p.map(function (x) { return x.v; }), 374, 130) + '</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>' + p[0].fy + "</span>" + (p.length > 3 ? "<span>" + mid.fy + "</span><span>" + mid2.fy + "</span>" : "") + "<span>" + tr.fy + "</span></div></div>";
    }).join("") + "</div></div>";
  }
  function poster(c) {
    var up = isNum(c.return12M) ? c.return12M >= 0 : true;
    return '<a class="k-tile k-tap" style="width:128px;padding:12px" href="/aktie/#/' + encodeURIComponent(c.ticker) + '"' + (c.eu ? "" : ' data-vu-stock="' + esc(c.ticker) + '" data-vu-stock-name="' + esc(c.name) + '"') + ">" + D.logo(c.ticker) + '<div class="k-b8 k-mt8" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(c.name) + '</div><div class="k-mt8" style="height:38px"' + (c.eu ? "" : ' data-ak-spark="' + esc(c.ticker) + '"') + ' data-up="' + up + '">' + D.line(c.path, 104, 38, { dot: false, sw: 2, fill: up }) + '</div><div class="k-mt8">' + chg(c.return12M) + "</div></a>";
  }
  /* Firmenname im Kopf: 34 px, bei langen Woertern kleiner, damit kein Wort mitten durchbricht ("Semiconduct|or" auf dem Handy,
     17.12.2026). Breite eines Worts ~0,56 x Schriftgroesse (mit Luft 0,6) je Zeichen; neben Logo, Hell/Dunkel und Merken bleiben 100vw - 218 px (Bühne 02.01.2027: 22 px). */
  function nameSize(name) {
    var longest = String(name || "").split(/\s+/).reduce(function (m, w) { return Math.max(m, w.length); }, 0);
    return longest < 9 ? "22px" : "clamp(15px,calc((100vw - 218px) / " + (0.6 * longest).toFixed(2) + "),22px)";
  }
  /* Analysten-Rating (Benzinga, nur angemeldet): Zustand aus assets/vu-analysten.js, Darstellung aus aktie/analysten.js.
     Kachel im Modul-Raster für jede Aktie (USA und Europa); kommen die Daten nach dem Zeichnen, wird nur sie ersetzt.
     Europa: keine Anfrage beim Worker (Benzinga nur US-Börsen), angemeldet „Keine Meldungen“, abgemeldet „Anmelden“.
     Schalter: VUAnalysten.active() (LIVE oder Vorschau ?analysten=an). */
  function analystOn(v) { return !!(v && root.VUAnalysten && root.VUAktieAnalysten && root.VUAnalysten.active()); }
  function analystOpt(v) { return v.eu ? { eu: true } : undefined; }
  function analystState(v) {
    if (!analystOn(v)) return null;
    var st = root.VUAnalysten.peek(v.ticker, analystOpt(v));
    if (!st) root.VUAnalysten.load(v.ticker, analystOpt(v)).then(function () {
      var box = doc.getElementById("ak-rat"), cur = state && state.view;
      if (box && cur && cur.ticker === v.ticker) box.outerHTML = analystTile(cur) || "<span hidden></span>";
      if (state && state.pending === "analysten") openPending();
    });
    return st || { status: "loading" };
  }
  function analystOpenable(v) { var st = analystState(v); return !!st && st.status !== "loading" && st.status !== "off"; }
  function anKit() { return { esc: esc, money: F.money, pct: F.pct, dateDe: dateDe, mhead: mhead, icon: icon, mtile: mtile, tonePill: tonePill, daily: state && state.daily }; }
  /* Kommt die Kursreihe erst nach dem Öffnen (Direktlink #/<T>/analysten), zeichnet das offene Fenster die Kurslinie nach. */
  function refreshAnalystSheet() {
    var el = doc.querySelector('[data-ak-open="analysten"]'), v = state && state.view, box = el && !el.hidden && el.querySelector(".vsk");
    if (!box || !v) return;
    var panel = el.querySelector(".vu-sheet-ui") || el, top = panel.scrollTop;
    box.innerHTML = SHEETS.analysten(v); panel.scrollTop = top;
  }
  function analystTile(v) { var st = analystState(v); return st ? root.VUAktieAnalysten.tile(v, st, anKit()) : ""; }
  /* Herkunft (Entwurf „Ein Design für alles“): Wer aus einem Modul kommt (?von=quant), sieht direkt unter dem Chart dessen Urteil
     und öffnet mit einem Tipp genau dieses Fenster. Ohne Herkunft gibt es den Knopf nicht. */
  function originId() { var m = /[?&]von=([a-z]+)/.exec(root.location.search || ""); return m ? m[1] : null; }
  function originHtml(v) {
    var id = originId(), m = id && SHEETS[id] && v.modules[id];
    if (!m) return "";
    var name = NAME[id] || "Discover";
    var sc = id === "quant" && m.score, line = sc ? "Quant Score " + sc.value + " von 100" : name + (m.word ? ": " + m.word : "");
    return '<div class="k-px k-mt12"><button type="button" class="ak-org k-tap" data-ak-sheet="' + id + '" aria-haspopup="dialog"><span class="ak-org-i">' + icon(id, 20) + '</span><span class="k-f1"><b>' + esc(line) + "</b>" + (sc && sc.place ? "<small>" + esc(placeText(sc)) + "</small>" : "") + "</span>" + D.CHEV + "</button></div>";
  }
  /* Oben im Fenster Quant: der Score groß, daneben immer sein Platz. */
  function scoreCard(v, m) {
    return '<div class="ak-sc k-mt12"><div class="k-eb">Quant Score</div><div class="k-fl k-sb k-g10" style="align-items:flex-end"><div class="k-num ak-sc-n">' + m.score.value + '<span> von 100</span></div>' + (m.score.place ? '<div class="ak-sc-p"><b>Platz ' + num(m.score.place, 0) + "</b>von " + num(m.score.of, 0) + " " + (v.eu ? "europäischen Aktien" : "US-Aktien") + "</div>" : "") + "</div></div>";
  }
  function placeText(sc) { return "Platz " + num(sc.place, 0) + " von " + num(sc.of, 0); }
  function pageHtml(v) {
    var n = moduleCount(v), note = moduleNote(v), partner = v.eu ? null : S.ui.comparePartner(v), d = v.modules.discover;
    return '<header class="ak-b" id="ak-kopf" data-dir="' + (v.price && v.price.changePct < 0 ? "down" : "up") + '"' + (v.eu ? "" : ' data-vu-stock="' + esc(v.ticker) + '" data-vu-stock-name="' + esc(v.name) + '"') + '><div class="ak-b-id">' + D.logo(v.ticker, "b") + '<div class="k-f1" style="min-width:0"><h1 style="font-size:' + nameSize(v.short) + '">' + esc(v.short) + '</h1><div class="ak-b-s">' + esc([v.ticker, v.what || v.rest || v.industry || v.sector].filter(Boolean).join(" · ")) + "</div></div>" +
      '<button type="button" class="k-rnd k-tap ak-b-k" id="ak-hell" data-ak-theme></button>' +
      '<button type="button" class="k-rnd k-tap k-heart ak-b-k" ' + (v.eu ? "data-ak-euheart" : 'data-vsk-heart="' + esc(v.ticker) + '"') + ' aria-pressed="false">' + D.HEART + "</button></div>" +
      (v.price ? '<div class="ak-b-p" id="ak-price">' + priceHtml(F.money(v.price.value, v.price.currency)) + '</div><div class="ak-b-d"><span id="ak-move">' + D.move(v.price.changePct, true) + '</span><span class="ak-b-w" id="ak-since"></span></div>' : "") +
      '<div id="ak-chart"></div><div class="ak-b-t" id="ak-track" hidden><div class="t"><i></i></div><div class="l"><span data-lo></span><span data-hi></span></div></div><span id="ak-chart-note" class="ak-sr" aria-live="polite"></span></header>' +
      (v.price ? '<div class="ak-mini" id="ak-mini" aria-hidden="true"></div>' : "") +
      originHtml(v) +
      storyHtml(v) +
      '<section class="ak-hs" id="ak-hs" hidden><h2>Was hinter ' + esc(v.short) + ' steckt</h2><div id="ak-bs-slot" hidden></div><div id="ak-gb-slot" hidden></div><div id="ak-nw-slot" hidden></div></section>' +
      (n ? sh("Analyse aus " + n + " Modulen", "") .replace("</h2>", "</h2>" + (note ? '<span style="flex:none;margin-left:10px;white-space:nowrap">' + esc(note) + "</span>" : "")) + '<div class="k-px" id="ak-mods" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' + modulesHtml(v) + "</div>" : "") +
      (d ? '<div class="k-px k-mt8"><button type="button" class="k-tile k-tap k-fl k-g10" data-ak-sheet="discover" aria-haspopup="dialog" style="padding:12px 14px;text-align:left"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + D.icon("discover", 17) + '</div><div class="k-f1"><b class="k-sm">Discover</b><div class="k-xs k-mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (d.best ? "Platz " + d.best.rank + " · " + esc(titleCase(d.best.title)) : "Anlass, Kurs und Unternehmen im Überblick") + "</div></div>" + (d.rows ? '<span class="k-pill">' + d.rows + (d.rows === 1 ? " Reihe" : " Reihen") + "</span>" : "") + "</button></div>" : "") +
      businessHtml(v) +
      (v.news.length ? '<div class="k-sh"><h2>Aus den News</h2><a class="k-tap" href="/insights/"><span>Alle ›</span></a></div><div class="k-rail">' + v.news.map(function (a) {
        return '<a class="k-cover k-tap" href="' + esc(a.href) + '" style="width:270px;height:170px">' + (a.image ? '<img data-src="' + esc(a.image) + '" alt="" decoding="async">' : "") + '<div class="sc"></div><div class="ct2">' + (a.tag ? '<span class="k-pill sm">' + esc(a.tag) + "</span>" : "") + '<div class="k-b8 k-mt4" style="line-height:1.1">' + esc(a.title) + "</div></div></a>";
      }).join("") + "</div>" : "") +
      (v.similar.length ? sh("Mehr wie " + v.short) + '<div class="k-rail">' + v.similar.map(poster).join("") + "</div>" : "") +
      /* Owner 22.11.2026: die Seite endet mit ihrem letzten Knopf; „Daten & Hinweise“ steht im Menü (Rechtliches & Infos). */
      (partner ? '<div class="k-px k-fl k-g8" style="margin-top:22px"><button type="button" class="k-btn k-f1 k-tap" data-ak-compare>Vergleichen</button></div>' : "");
  }
  /* Titelbilder der News erst laden, wenn sie (fast) im Bild sind: Chrome-eigenes loading=lazy holt sie auf dem Handy
     weit vor dem Sichtbereich (3 Bilder, ca. 640 KB, beim Öffnen der Aktie). Ohne IntersectionObserver sofort laden. */
  function lazyCovers(root) {
    var imgs = root.querySelectorAll("img[data-src]");
    if (!imgs.length) return;
    function load(img) { img.src = img.getAttribute("data-src"); img.removeAttribute("data-src"); }
    if (!("IntersectionObserver" in window)) { Array.prototype.forEach.call(imgs, load); return; }
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); load(e.target); } });
    }, { rootMargin: "0px 120px 200px 120px" });
    Array.prototype.forEach.call(imgs, function (img) { io.observe(img); });
  }
  function fill() {
    var st = state, v = st.view;
    if (st.mode === "analyse") return fillAnalyse();
    main.innerHTML = pageHtml(v);
    lazyCovers(main);
    main.setAttribute("aria-busy", "false");
    doc.title = v.name + " (" + v.ticker + ") · Aktie — Vision Universe®";
    S.ui.bindHearts(main);
    if (st.eu && root.VUAktieEuropa) root.VUAktieEuropa.bindHeart(main.querySelector("[data-ak-euheart]"), st.eu);
    paintTheme(); paintHead(); watchMini(); drawChart(); storyLine(); sparks(); reelTeaser(); flowSection(); reportSection(); netzSection(); erweitert();
  }
  /* ------------------------------------------------------- Vorbörse / Nachbörse
     Variante G (Owner 12.12.2026): genau eine Box direkt unter dem Kurs, „Vorbörse“ bzw. „Nachbörse“ mit Kurs und
     Prozent (assets/vu-day-chart.js#headBox, Regel core/day-view.js); in der Hauptsitzung keine. Nur Anzeige (ADR-002):
     Kurs groß, Pille und alle Module bleiben auf der Hauptsitzung. */
  function erweitert() {
    var st = state, row = doc.getElementById("ak-price");
    if (!st || st.eu || !st.view || !st.view.price || !row || st.dayHeadP) return; /* Europa: Schlusskurse, kein Tagesverlauf */
    if (st.dayHead) { if (st.dayHead.el.isConnected) return; st.dayHead.dispose(); st.dayHead = null; }
    st.dayHeadP = S.chart.dayHead(main.querySelector(".ak-b-d"), st.ticker, st.view.price).then(function (h) {
      st.dayHeadP = null;
      if (!h) return;
      if (state !== st) { h.dispose(); return; }
      st.dayHead = h; paintHead();
      liveKopf(st);
    });
  }
  /* Kopf tickt mit (Steuerung 14.12.2026): in der Hauptsitzung der Wert am Chartende (assets/vu-stock-sheet.js#dayLive). */
  function liveKopf(st) {
    if (st.liveStop || !S.chart.dayLive) return;
    st.liveStop = S.chart.dayLive(st.ticker, st.view.price, function (x) {
      if (state !== st) { if (st.liveStop) { st.liveStop(); st.liveStop = null; } return; }
      st.live = x; paintHead();
    });
  }
  /* ------------------------------------------------------------- Geldfluss
     Woher das Geld kommt, wohin es geht (aktie/geldfluss.js, Owner 09.12.2026), aus den SEC-Berichten
     (quant/data/product/geldfluss, Erzeuger products/aktie/producer/build-geldfluss.py). Ohne Zeile bleibt der Abschnitt weg. */
  var G = root.VUGeldfluss, gfHandle = null;
  function flowSection() {
    var st = state, slot = doc.getElementById("ak-gf-slot");
    if (gfHandle) { gfHandle.destroy(); gfHandle = null; }
    if (!slot) return;
    if (!G || !st || !st.flow) { slot.hidden = true; slot.innerHTML = ""; return; }
    slot.hidden = false;
    slot.innerHTML = '<div class="k-px"><div class="k-tile" style="padding:16px" id="ak-gf"></div></div>';
    gfHandle = G.mount(doc.getElementById("ak-gf"), st.flow);
  }
  /* Geschäftsbericht (aktie/bericht.js, Owner 27.12.2026): eine Bildkachel nach „In drei Sätzen“, nur für Aktien mit gelesenem
     SEC-Jahresbericht (aktie/berichte/index.json). Sie öffnet das Fenster mit den Karten, Adresse #/<T>/bericht; Zurück schließt es. */
  /* „Was hinter … steckt“ (Owner 28.12.2026, Vorschlag A): Bericht und Netz als zwei Bildkacheln nebeneinander; eine allein füllt die Breite. */
  function backstage(id, html) {
    var slot = doc.getElementById(id), box = doc.getElementById("ak-hs");
    if (!slot || !box) return;
    slot.innerHTML = html; slot.hidden = !html;
    box.hidden = !box.querySelector("button");
  }
  function reportSection() { backstage("ak-gb-slot", GB && state && state.report ? GB.tile(state.report) : ""); backstage("ak-bs-slot", BS && state && state.report && state.report.score ? BS.tile(state.report.score) : ""); }
  /* Bilanz-Score (aktie/score.js): eigene Kachel über Bericht und Netz, eigene Seite unter #/<T>/score. */
  function openScore() {
    var st = state, H = root.history, r0 = routeOfHash();
    if (!BS || !st || !st.report || !st.report.score) return null;
    if (H && H.pushState && !(r0 && r0.mod) && !(H.state && H.state.akSheet)) H.pushState({ akSheet: "score" }, "");
    return BS.open(st.ticker, st.report.score, st.view.short, { getJSON: S.data.getJSON, kurse: loadReelKurse(st), onClose: function () { if (H && H.state && H.state.akSheet) H.back(); else clearContext(st.ticker); } });
  }
  function openReport() {
    var st = state, H = root.history, r0 = routeOfHash();
    if (!GB || !st || !st.report) return null;
    if (H && H.pushState && !(r0 && r0.mod) && !(H.state && H.state.akSheet)) H.pushState({ akSheet: "bericht" }, "");
    return GB.open(st.report, st.view.short, { onClose: function () { if (H && H.state && H.state.akSheet) H.back(); else clearContext(st.ticker); } });
  }
  function loadReport(st) {
    if (!GB) { st.reportReady = true; return; }
    GB.load(st.ticker, S.data.getJSON).then(function (r) { if (state !== st) return; st.report = r; st.reportReady = true; if (r && st.mode !== "analyse") reportSection(); openPending(); });
  }
  /* Firmennetz (aktie/netz.js): eine Bildkachel neben dem Geschäftsbericht, nur für Firmen mit belegten Verbindungen (aktie/netz/index.json);
     Fenster unter #/<T>/netz, Zurück schließt es. */
  function netzSection() { backstage("ak-nw-slot", NW && state && state.netz ? NW.tile(state.netz) : ""); }
  function openNetz() {
    var st = state, H = root.history, r0 = routeOfHash();
    if (!NW || !st || !st.netz) return null;
    if (H && H.pushState && !(r0 && r0.mod) && !(H.state && H.state.akSheet)) H.pushState({ akSheet: "netz" }, "");
    return NW.open(st.netz, { getJSON: S.data.getJSON, onClose: function () { if (H && H.state && H.state.akSheet) H.back(); else clearContext(st.ticker); } });
  }
  function loadNetz(st) {
    if (!NW) { st.netzReady = true; return; }
    NW.load(st.ticker, S.data.getJSON).then(function (r) { if (state !== st) return; st.netz = r; st.netzReady = true; if (r && st.mode !== "analyse") netzSection(); openPending(); });
  }
  function loadFlow(st) {
    var I = root.VUCore && root.VUCore.Identity;
    if (!G || !I) return;
    G.load(st.ticker, I.shardKey(st.ticker), S.data.getJSON).then(function (r) { if (state !== st || !r) return; st.flow = r; if (st.mode === "analyse") fillAnalyse(); else refreshModules(); });
    /* Letzte Berichte (latestFilings, auch ohne Geldfluss-Zeile) für das Kapitel „Berichte und Quellen“ der Aktienanalyse. */
    if (G.filings) G.filings(st.ticker, I.shardKey(st.ticker), S.data.getJSON).then(function (f) { if (state !== st || !f) return; st.filings = f; if (st.mode === "analyse") fillAnalyse(); });
  }
  /* „Mehr wie …“: die Kurslinie jeder Karte aus ihrer kanonischen Jahresreihe (bis sie da ist: der Verlauf der Discover-Karte). */
  function sparks() {
    var st = state;
    Array.prototype.forEach.call(main.querySelectorAll("[data-ak-spark]"), function (host) {
      S.data.loadSeries(host.getAttribute("data-ak-spark")).then(function (p) {
        if (state === st && host.isConnected && p.length > 1) host.innerHTML = D.line(p.map(function (x) { return x[1]; }), 104, 38, { dot: false, sw: 2, fill: host.getAttribute("data-up") === "true" });
      });
    });
  }
  function storyLine() {
    var host = doc.getElementById("ak-story-line"), st = state;
    if (host && st.daily && st.daily.length > 1) host.innerHTML = D.line(st.daily.map(function (p) { return p[1]; }), 220, 44, { sw: 2.2 });
  }
  function refreshModules() {
    var st = state, host = doc.getElementById("ak-mods");
    if (host) host.innerHTML = modulesHtml(st.view);
  }
  function blank(title, text) {
    main.setAttribute("aria-busy", "false");
    main.innerHTML = '<div class="k-px" style="padding-top:40px"><h1 style="font-size:22px">' + esc(title) + '</h1><p class="k-md k-mut k-mt8">' + esc(text) + '</p><a class="k-btn k-mt16 k-tap" href="/markt/#/suche">Aktie suchen</a></div>';
  }
  function hedgeOf(ticker) {
    return S.data.getJSON("/hedgefonds/data/stocks/index.json").then(function (ix) {
      var row = ((ix && ix.rows) || []).filter(function (r) { return r[1] === ticker; })[0];
      if (!row) return null;
      var cusip = String(row[0]), n = 0;
      for (var i = 0; i < cusip.length; i++) n += cusip.charCodeAt(i);
      return S.data.getJSON("/hedgefonds/data/stocks/" + (n % HEDGE_SHARDS) + ".json").then(function (part) { var x = part && part[cusip]; return x && x.ticker === ticker ? x : null; });
    });
  }
  /* Europäische Aktie: dieselbe Seite; Quellen aus aktie/europa.js in der Form der US-Aktie. Kein Tagesverlauf, keine
     Hedgefonds- und Geldfluss-Dateien (es gibt sie für Europa nicht); die Kacheln fehlen dann wie bei jeder Aktie ohne Daten. */
  function showEurope(raw, mod) {
    var st = start(raw, mod);
    root.VUAktieEuropa.load(raw).then(function (res) {
      if (state !== st) return;
      if (!res) { st.pending = null; blank("Keine Daten zu " + raw, "Für dieses Kürzel liegt keine Aktie vor."); return; }
      /* Nicht freigegeben (manifest.publication.blocked): Name und Grund wie in der Europa-Liste, kein Kurs, kein Chart. */
      if (res.blocked) { st.pending = null; blank(res.blocked.name, res.blocked.message + " " + res.blocked.reason); return; }
      st.ticker = res.ticker; st.eu = res; st.src = res.src; st.view = res.view; st.daily = res.points.length > 1 ? res.points.slice(-253) : null; st.settled = true;
      if (root.history && root.history.replaceState && raw !== res.ticker) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + res.ticker + (mod ? "/" + mod : ""));
      fill();
      loadReelContent(st);
      openPending();
      S.data.getJSON("/insights/artikel.json").then(function (a) {
        if (state !== st || !a || !Array.isArray(a.artikel)) return;
        /* Nur die News nachziehen: die übrigen Felder hat aktie/europa.js schon angepasst. */
        st.src.articles = a.artikel; var news = S.model.summarize(st.src).news;
        if (news.length !== st.view.news.length) { st.view.news = news; fill(); }
      });
    }, function () { if (state === st) blank("Aktie gerade nicht verfügbar", "Die Daten dieser Aktie konnten nicht geladen werden."); });
  }
  function start(ticker, mod) {
    if (GB) GB.close(true);
    if (NW) NW.close(true);
    if (BS) BS.close(true);
    if (state && state.dayHead) state.dayHead.dispose();
    if (state && state.liveStop) { state.liveStop(); state.liveStop = null; }
    if (state && state.chart) { state.chart.dispose(); state.chart = null; }
    var st = state = { ticker: ticker, range: "1J", daily: null, long: null, src: null, view: null, mode: mod === "analyse" ? "analyse" : "page", pending: mod && mod !== "analyse" ? mod : !mod && root.history && root.history.state && root.history.state.akSheet || null, settled: false };
    main.setAttribute("aria-busy", "true");
    root.scrollTo(0, 0);
    return st;
  }
  function show(ticker, mod) {
    var st = start(ticker, mod);
    S.data.load(ticker).then(function (src) {
      if (state !== st) return;
      if (!src.detail && !src.watch) {
        st.pending = null;
        clearContext(ticker); blank("Keine Daten zu " + ticker, "Für dieses Kürzel liegt keine Aktie vor.");
        /* Vorzugsaktien u. Ä. führt nur Technical: dann dessen Chart statt einer leeren Seite. */
        var ID = root.VUCore && root.VUCore.Identity;
        if (ID) S.data.getJSON("/technical/data/stock/" + ID.shardKey(ticker) + ".json").then(function (d) { if (state === st && d && d.stocks && d.stocks[ticker]) root.location.replace("/technical/#/chart/" + encodeURIComponent(ticker)); });
        return;
      }
      st.src = src; st.view = S.model.summarize(src);
      fill();
      if (S.data.sessionQuote) S.data.sessionQuote(ticker, st.view.price).then(function (q) { if (state !== st || !q) return; st.quote = q; paintHead(); });
      loadReelContent(st);
      loadFlow(st);
      loadReport(st);
      loadNetz(st);
      var hedge = hedgeOf(ticker).then(function (h) { if (state !== st || !h) return; st.src.hedge = h; st.view = S.model.summarize(st.src); refreshModules(); });
      /* Das Technical-Fenster zeichnet die Kurslinie: im Modul-Kontext erst öffnen, wenn sie da ist. */
      var series = S.data.loadSeries(ticker).then(function (p) { if (state !== st) return; st.daily = p; drawChart(); storyLine(); refreshModules(); refreshAnalystSheet(); });
      if (st.pending && st.pending !== "technical" && st.pending !== "hedgefonds" && st.pending !== "reel") openPending();
      Promise.all([hedge, series]).then(function () { if (state !== st) return; st.settled = true; openPending(); }, function () { if (state === st) { st.settled = true; openPending(); } });
      S.data.getJSON("/insights/artikel.json").then(function (a) {
        if (state !== st || !a || !Array.isArray(a.artikel)) return;
        st.src.articles = a.artikel; var had = st.view.news.length; st.view = S.model.summarize(st.src);
        if (st.view.news.length !== had) fill();
      });
    });
  }
  function route() {
    var eu = euRoute();
    var r = eu ? { ticker: null, mod: eu.mod } : routeOfHash();
    if (r) {
      doc.documentElement.setAttribute("data-state", "PAGE");
      if (eu && state && state.eu && state.eu.securityId === eu.securityId) r.ticker = state.ticker;
      /* Dieselbe Aktie (z. B. nach dem Schließen des Fensters oder #/<T> → #/<T>/<modul>): nicht neu laden, nur das Fenster. */
      if (state && state.ticker === r.ticker && state.view) {
        var mode = r.mod === "analyse" ? "analyse" : "page";
        if (mode !== state.mode) { state.mode = mode; root.scrollTo(0, 0); fill(); }
        if (r.mod && r.mod !== "analyse") { state.pending = r.mod; openPending(); }
        return;
      }
      if (eu) showEurope(eu.raw, eu.mod); else show(r.ticker, r.mod);
    }
    else if (root.location.hash.length > 2) blank("Welche Aktie willst du sehen?", "Diese Adresse nennt kein gültiges Kürzel. Suche die Aktie in Discover.");
  }

  main.addEventListener("click", function (e) {
    if (e.target.closest("[data-ak-theme]")) { var T = root.VUTheme; if (T) T.set(isDark() ? "light" : "dark"); paintTheme(); return; }
    var go = e.target.closest("[data-ak-an-go]");
    if (go) { e.preventDefault(); var to = doc.getElementById(go.getAttribute("data-ak-an-go")); if (to) to.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    var n = e.target.closest("[data-ak-sheet],[data-ak-track],[data-ak-compare],[data-ak-reel],[data-ak-bericht],[data-ak-score],[data-ak-netz]");
    if (!n || !state || !state.view) return;
    if (n.hasAttribute("data-ak-reel")) return openReel(n.getAttribute("data-ak-reel"));
    if (n.hasAttribute("data-ak-bericht")) return openReport();
    if (n.hasAttribute("data-ak-score")) return openScore();
    if (n.hasAttribute("data-ak-netz")) return openNetz();
    if (n.hasAttribute("data-ak-sheet")) return openSheet(n.getAttribute("data-ak-sheet"));
    if (n.hasAttribute("data-ak-track")) {
      var id = n.getAttribute("data-ak-track"), box = doc.getElementById("ak-biz");
      Array.prototype.forEach.call(box.querySelectorAll("[data-ak-track]"), function (b) { var on = b === n; b.setAttribute("aria-pressed", String(on)); b.style.background = on ? "" : "var(--k-dk)"; });
      Array.prototype.forEach.call(box.querySelectorAll("[data-ak-pane]"), function (p) { p.hidden = p.getAttribute("data-ak-pane") !== id; });
      return;
    }
    var p = S.ui.comparePartner(state.view);
    if (p) S.ui.openCompare(state.view, p.ticker, p.name);
  });
  root.addEventListener("hashchange", route);
  S.data.ready().then(route);
})(typeof globalThis !== "undefined" ? globalThis : this);
