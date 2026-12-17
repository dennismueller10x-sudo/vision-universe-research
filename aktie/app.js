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
  var SHEET_IDS = ["fundamental", "quant", "technical", "supertrader", "hedgefonds", "elliott", "discover"];
  /** Adresse #/<T> oder #/<T>/<modul> → {ticker, mod}; ein unbekanntes Modul zählt nicht (die Aktie öffnet ohne Fenster). */
  function routeOfHash() {
    /* Eine Schreibweise (Owner 29.11.2026): #/brk.b, #/BRK.B und #/BRK%20B meinen BRK-B (VUCore.StockAddress.normalizeTicker). */
    var hash = root.location.hash || "";
    try { hash = decodeURIComponent(hash); } catch (e) { /* bleibt roh */ }
    var m = /^#\/([A-Za-z0-9][A-Za-z0-9. _-]{0,11})(?:\/([a-z]{1,16}))?\/?$/.exec(hash), A = root.VUCore && root.VUCore.StockAddress;
    var t = m ? (A && A.normalizeTicker ? A.normalizeTicker(m[1]) : m[1].toUpperCase()) : null;
    if (t && m[1] !== t && US_TICKER.test(t) && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + t + (m[2] ? "/" + m[2] : ""));
    return t && US_TICKER.test(t) ? { ticker: t, mod: m[2] && (SHEET_IDS.indexOf(m[2]) >= 0 || m[2] === "reel" || m[2] === "analyse") ? m[2] : null } : null;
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
    S.chart.mount(host, st.ticker, { label: st.view.name,
      extendedReference: function () { var p = st.view && st.view.price; return p && isNum(p.value) && p.date ? { price: p.value, date: String(p.date).slice(0, 10) } : null; },
      onRange: function (r) { if (state !== st) return; st.lastRange = r; paintHead(); } }).then(function (c) { if (state === st) st.chart = c; else if (c) c.dispose(); });
  }

  /* Kopf: Kurs, Pille und Bezugszeile. 1T: die Tagesveränderung zum Vortagesschluss - amtlich, oder solange der amtliche
     Schluss der laufenden bzw. eben beendeten Hauptsitzung fehlt, der vorläufige Sitzungskurs (Owner-Lesart 11.12.2026,
     core/session-quote.js: „vorläufig · Stand HH:MM Uhr MEZ“; nie Vor-/Nachbörse). Andere Zeiträume: Bewegung des Charts. */
  function paintHead() {
    var st = state, v = st && st.view, r = st && st.lastRange, q = st && (st.live || st.quote);
    if (!v || !v.price) return;
    var px = doc.getElementById("ak-price"), mv = doc.getElementById("ak-move"), since = doc.getElementById("ak-since"), note = doc.getElementById("ak-chart-note");
    if (px) px.textContent = F.money(q ? q.value : v.price.value, v.price.currency);
    var day = !r || r.id === "1T";
    /* Zeigt der Kopf den vorläufigen Kurs, rechnet jede Spanne gegen genau diesen Kurs (core/session-quote.js#rangePct). */
    var SQ = root.VUCore && root.VUCore.SessionQuote;
    var pct = day ? (q ? q.changePct : isNum(v.price.changePct) ? v.price.changePct : r && r.pct) : q && SQ ? SQ.rangePct(r, q) : r.pct;
    if (mv && isNum(pct)) mv.innerHTML = D.move(pct, true);
    /* 1T: Uhrzeiten der Achse in deutscher Zeit (assets/vu-stock-sheet.js#loadIntraday) - die Zone steht dabei. */
    var CS = root.VUCore && root.VUCore.ChartStandard, zone = r && r.id === "1T" && !q && CS && CS.berlinFromIso ? (CS.berlinFromIso(new Date().toISOString()) || {}).zone : null;
    var label = r ? r.label : "1 Tag · zum Vortag";
    /* Variante G (Owner 12.12.2026): im 1T keine Zeile unter dem Kurs, die Box „Vorbörse“/„Nachbörse“ steht direkt darunter. */
    void zone;
    if (since) { since.hidden = day; since.textContent = day ? "" : q ? label + " · Kurs " + q.label : label; }
    if (st.dayHead) st.dayHead.setRange(day ? "1T" : r.id);
    if (note && isNum(pct) && r) note.textContent = F.pct(pct, 1) + " · " + (day ? "zum Vortag" : r.label);
  }

  /* ------------------------------------------------------------- Kacheln */
  function mtile(id, name, pill, graphic) {
    return '<button type="button" class="k-tile k-tap" data-ak-sheet="' + id + '" aria-haspopup="dialog" style="padding:13px;min-height:158px;display:flex;flex-direction:column"><div class="k-fl k-g8"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + D.icon(id, 17) + '</div><b class="k-sm">' + name + '</b></div><div class="k-f1 k-fl" style="justify-content:center;padding:6px 0">' + graphic + "</div>" + pill + "</button>";
  }
  function seg2(m, h) {
    var n = m.buyers + m.sellers, a = n ? Math.round(m.buyers / n * 100) : 50;
    return '<div class="k-seg2"' + (h ? ' style="height:' + h + 'px"' : "") + '><i style="width:' + a + '%"></i><i style="width:' + (100 - a) + '%"></i></div>';
  }
  function modulesHtml(v) {
    var m = v.modules, t = [];
    if (analyseReady()) t.push(analyseTile());
    if (m.fundamental) t.push(mtile("fundamental", "Fundamental", tonePill(m.fundamental.word, m.fundamental.tone), D.bars(m.fundamental.series, 130, 62)));
    if (m.quant) t.push(mtile("quant", "Quant", tonePill(m.quant.word, "mid"), D.radar(S.model.PROFILE_KEYS.map(function (k) { return m.quant.profile[k]; }), 96)));
    if (m.technical) t.push(mtile("technical", "Technical", tonePill(m.technical.word, m.technical.tone),
      state.daily && state.daily.length > 1 ? D.line(state.daily.map(function (p) { return p[1]; }), 130, 62, { sw: 2.2, zones: [m.technical.support, m.technical.resistance] }) : ""));
    if (m.supertrader) t.push(mtile("supertrader", "Supertrader", tonePill(m.supertrader.word, "none"), D.ring(m.supertrader.total ? m.supertrader.count / m.supertrader.total * 100 : 0, 66, 8, m.supertrader.total ? m.supertrader.count + "/" + m.supertrader.total : String(m.supertrader.count))));
    if (m.hedgefonds) t.push(mtile("hedgefonds", "Hedgefonds", tonePill(m.hedgefonds.word || num(m.hedgefonds.funds, 0) + " Fonds", m.hedgefonds.word ? m.hedgefonds.tone : "none"),
      m.hedgefonds.buyers != null && m.hedgefonds.sellers != null ? '<div style="width:100%">' + seg2(m.hedgefonds) + '<div class="k-fl k-sb k-xs k-b7 k-mt8"><span class="k-lc">' + num(m.hedgefonds.buyers, 0) + " auf</span><span>" + num(m.hedgefonds.sellers, 0) + " ab</span></div></div>"
        : '<div class="k-num" style="font-size:34px">' + num(m.hedgefonds.funds, 0) + "</div>"));
    if (m.elliott) t.push(mtile("elliott", "Elliott", tonePill(m.elliott.word, m.elliott.countable ? "mid" : "none"),
      m.elliott.countable ? '<div style="text-align:center"><div class="k-num k-lc" style="font-size:40px">' + esc(m.elliott.wave || "✓") + '</div><div class="k-xs k-mut k-b7 k-mt4">' + esc(m.elliott.pattern) + "</div></div>"
        : '<svg width="120" height="54" aria-hidden="true"><path class="ak-ew-none" d="M4 44 28 20 44 32 70 8 86 24 116 14" fill="none" stroke-width="2.2" stroke-dasharray="4 5" stroke-linejoin="round"/></svg>'));
    return t.join("");
  }
  function moduleCount(v) { return Object.keys(v.modules).length + (analyseReady() ? 1 : 0); }
  function moduleNote(v) {
    var tones = ["fundamental", "technical", "hedgefonds"].map(function (k) { return v.modules[k] && v.modules[k].word ? v.modules[k].tone : null; });
    var s = tones.filter(function (x) { return x === "strong"; }).length, w = tones.filter(function (x) { return x === "weak"; }).length;
    return [s ? s + " stark" : "", w ? w + " schwach" : ""].filter(Boolean).join(" · ");
  }
  function titleCase(s) { return String(s || "").toLocaleLowerCase("de-DE").replace(/(^|[\s+\-/])(\p{L})/gu, function (m, a, b) { return a + b.toLocaleUpperCase("de-DE"); }).replace(/\b(Im|In|Und|Mit|Von|Der|Die|Das|Für|Am|An|Auf|Zum|Zur)\b/g, function (x, w, i) { return i ? x.toLowerCase() : x; }); }

  /* --------------------------------------------------------------- Fenster
     Klickentwurf (Fenster m-*): Modul-Symbol, „<Name> in“, Modulname, Urteil als Pille, X; unten „Im Modul … öffnen“. */
  var XICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  function xbtn() { return '<button type="button" class="k-rnd k-x k-tap" data-ak-close aria-label="Schließen">' + XICON + "</button>"; }
  function mhead(v, id, name, word, tone) {
    return '<div class="k-fl k-g10"><div class="k-hud">' + D.icon(id, 22) + '</div><div style="flex:none"><div class="k-xs k-mut k-b7">' + esc(v.short) + ' in</div><h2 style="font-size:24px;white-space:nowrap">' + name + "</h2></div>" +
      (word ? tonePill(word, tone, ";align-self:center;flex:0 1 auto;margin-left:auto;min-width:0;white-space:normal;height:auto;min-height:26px;padding-block:4px;line-height:1.15") : "") + xbtn() + "</div>";
  }
  function mfoot(href, name) { return '<a class="k-btn k-mt16 k-tap" style="width:100%" href="' + esc(href) + '">Im Modul ' + name + " öffnen</a>"; }
  function dateDe(iso) { return iso ? F.dateShort(iso) + String(iso).slice(0, 4) : ""; }
  function mio(x) { return x >= 1e9 ? num(x / 1e9, 2) + " Mrd." : x >= 1e6 ? num(x / 1e6, 1) + " Mio." : num(x, 0); }
  /* Leerverkäufe: Zeilen des Abschnitts und des Fensters (dieselben Aussagen, im Fenster mit Erklärung). */
  function shortRows(sd, explain) {
    var r = [];
    if (sd.shares != null) r.push(["Leer verkaufte Aktien", mio(sd.shares) + (sd.change != null ? " · " + F.pct(sd.change, 1) + " zum Stichtag davor" : ""),
      "Offene Short-Position zum Stichtag " + dateDe(sd.siDate) + " (FINRA, zweimal im Monat)."]);
    if (sd.daysToCover != null) r.push(["Days to Cover", num(sd.daysToCover, 1) + (sd.daysToCover === 1 ? " Tag" : " Tage"),
      "So viele Handelstage bräuchte es, die offene Short-Position mit dem durchschnittlichen Tagesumsatz zurückzukaufen (FINRA, mindestens 1)."]);
    if (sd.volume) r.push(["Short-Anteil am Umsatz", num(sd.volume.ratio, 0) + " %" + (sd.volume.avg20 != null && sd.volume.days > 1 ? " · Ø " + sd.volume.days + " Tage " + num(sd.volume.avg20, 0) + " %" : ""),
      "Anteil der als Leerverkauf gemeldeten Umsätze an den FINRA-Meldestellen am " + dateDe(sd.volume.date) + ". Enthält Geschäfte von Market Makern; 40–50 % sind üblich und für sich keine Aussage."]);
    if (sd.threshold) r.push(["Reg-SHO-Liste", sd.threshold.on ? "Ja, seit " + sd.threshold.days + (sd.threshold.days === 1 ? " Handelstag" : " Handelstagen") : "Nein",
      "Liste der Börse für Aktien mit anhaltenden Lieferausfällen bei Leerverkäufen (Stand " + dateDe(sd.threshold.date) + ")."]);
    return r.map(function (x) { return '<div class="k-row" style="align-items:flex-start;flex-direction:column;gap:2px"><div class="k-fl k-g8" style="width:100%"><b class="k-sm k-f1">' + x[0] + '</b><span class="k-sm k-b7" style="text-align:right">' + esc(x[1]) + "</span></div>" + (explain ? '<p class="k-xs k-mut">' + esc(x[2]) + "</p>" : "") + "</div>"; }).join("");
  }
  /* Short-Druck: ein Wert 0–99 (Rang), mit Balken; im Fenster mit den vier Bausteinen. */
  var SP_PARTS = [["q", "Short-Quote"], ["d", "Days to Cover"], ["g", "Veränderung zum Stichtag davor"], ["v", "Short-Anteil am Umsatz (Ø 20 Tage)"]];
  function pressureHtml(sd, explain) {
    var p = sd.pressure;
    if (!p) return "";
    return '<div class="k-mt12" id="ak-short-pressure"><div class="k-fl k-g8" style="align-items:center"><b class="k-sm k-f1">Short-Druck</b><span class="k-num" style="font-size:22px">' + p.score + '</span><span class="k-xs k-mut k-b7">von 100</span>' + tonePill(p.word, "mid", ";align-self:center") + '</div><div class="k-bar l k-mt4" style="height:8px"><i style="width:' + Math.max(2, p.score) + '%"></i></div>' +
      (explain ? '<p class="k-xs k-mut k-mt4">Höher als rund ' + p.score + ' % der US-Aktien mit Short-Daten. Bausteine als Rang 0–100:</p>' + SP_PARTS.filter(function (x) { return isNum(p.parts[x[0]]); }).map(function (x) {
        var v = Math.round(p.parts[x[0]] * 100);
        return '<div class="k-fl k-g8 k-mt4 k-sm"><span class="k-f1">' + x[1] + '</span><span class="k-b7" style="width:32px;text-align:right">' + v + '</span><div class="k-bar" style="height:6px;width:90px;align-self:center"><i style="width:' + Math.max(2, v) + '%"></i></div></div>';
      }).join("") : "") + "</div>";
  }
  function shortHead(sd) {
    return sd.pct != null
      ? '<div class="k-fl k-g10 k-mt4" style="align-items:center;flex-wrap:wrap"><span class="k-num" style="font-size:38px">' + num(sd.pct, 1) + " %</span>" + (sd.level ? tonePill(sd.level.word, "mid") : "") + '</div><div class="k-xs k-mut k-b7">der ausstehenden Aktien · Stichtag ' + esc(dateDe(sd.siDate)) + "</div>"
      : '<p class="k-sm k-sec k-mt4">Short-Quote nicht berechnet: ' + (sd.quoteReason === "SPLIT_AFTER_SHARE_COUNT" ? "Nach dem Stichtag der gemeldeten Aktienzahl gab es einen Split." : "Keine geprüfte Zahl ausstehender Aktien.") + "</p>";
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
  var SHEETS = {
    fundamental: function (v) {
      var m = v.modules.fundamental, tr = v.tracks[0];
      return mhead(v, "fundamental", "Fundamental", m.word, m.tone) +
        (m.text ? '<p class="k-md k-b8 k-mt12">' + esc(m.text) + ".</p>" : '<p class="k-md k-sec k-mt12">Für ' + esc(v.short) + " fehlen Wachstum oder Marge über mehrere Jahre. Die Zahlen gelten trotzdem.</p>") +
        (tr ? '<div class="k-fl k-g10 k-mt8" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:40px">' + esc(F.compact(tr.value, "USD")) + "</span>" + chg(tr.growthPct, 1) + '</div><div class="k-xs k-mut k-b7">Umsatz GJ ' + tr.fy + '</div><div class="k-mt8 ak-bars">' + D.bars(tr.points.map(function (p) { return p.v; }), 358, 110) + "</div>" : "") +
        v.facts.map(function (f) { return '<div class="k-fl k-g8 k-mt8"><span class="k-sm k-f1">' + esc(f.label) + '</span><b class="k-sm" style="text-align:right">' + esc(f.value) + "</b>" + (f.grade ? '<span class="k-pill sm ' + (f.tone === "strong" ? "" : f.tone === "weak" ? "wh" : "dk") + '" style="text-transform:none;letter-spacing:0">' + esc(f.grade) + "</span>" : "") + "</div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">' + (tr ? "Umsatz je Geschäftsjahr " + tr.from + " bis " + tr.fy + ". " : "") + "Urteil wie im Modul: die schwächere Stufe aus Umsatzwachstum und Nettomarge. Quelle: Pflichtmeldungen" + (v.asOf.zahlen ? ", Stand " + dateDe(v.asOf.zahlen) : "") + ".</p>" + mfoot(m.href, "Fundamental");
    },
    quant: function (v) {
      var m = v.modules.quant, K = S.model.PROFILE_KEYS, L = S.model.PROFILE_LABEL;
      var rows = K.filter(function (k) { return m.profile[k] != null; }).sort(function (a, b) { return m.profile[b] - m.profile[a]; });
      return mhead(v, "quant", "Quant", m.word, "mid") + '<div class="k-fl k-g12 k-mt12">' + D.radar(K.map(function (k) { return m.profile[k]; }), 140) + '<div class="k-f1" style="min-width:0">' + rows.map(function (k) {
        var x = m.profile[k];
        return '<div class="k-mt4"><div class="k-fl k-sb k-xs k-b7 k-g6"><span>' + esc(L[k]) + "</span><span>" + x + '</span></div><div class="k-bar ' + (m.strongKeys && m.strongKeys[k] ? "l" : "") + '" style="height:6px;margin-top:2px"><i style="width:' + x + '%"></i></div></div>';
      }).join("") + '</div></div><p class="k-xs k-mut k-mt12">Werte 0–100 je Eigenschaft. Stark heißt: höher als ' + S.model.STRONG + " % der bewerteten US-Aktien bei dieser Eigenschaft (Rang, nicht der Wert selbst). Eine Gesamtnote gibt es bewusst nicht.</p>" + movesHtml(m.moves) + mfoot(m.href, "Quant");
    },
    technical: function (v) {
      var m = v.modules.technical, vals = (state.daily || []).map(function (p) { return p[1]; }), p = v.price && v.price.value, rows = [];
      var zl = function (z) { return num(z.lo, 0) + "–" + num(z.hi, 0) + " $"; };
      if (isNum(m.sma200)) rows.push(["Trend", num(Math.abs(m.sma200) * 100, 1) + " % " + (m.sma200 >= 0 ? "über" : "unter") + " der 200-Tage-Linie"]);
      if (isNum(m.rsi)) rows.push(["Schwung", "RSI " + num(m.rsi, 1) + " (Skala 0 bis 100)"]);
      if (m.support && isNum(p) && p > m.support.hi) rows.push(["Nächste Zone", "Unterstützung, " + num((p - m.support.hi) / p * 100, 0) + " % entfernt"]);
      else if (m.resistance && isNum(p) && p < m.resistance.lo) rows.push(["Nächste Zone", "Widerstand, " + num((m.resistance.lo - p) / p * 100, 0) + " % entfernt"]);
      else if (m.support && isNum(p)) rows.push(["Nächste Zone", "Kurs liegt in der Unterstützung " + zl(m.support)]);
      var w = Math.round((doc.querySelector("#vsk-m .vu-sheet-ui") || main).clientWidth || 390);
      return mhead(v, "technical", "Technical", m.word, m.tone) +
        (vals.length > 1 ? '<div class="k-bleed" style="margin-top:12px;position:relative">' + D.line(vals, w, 170, { sw: 2.2, zones: [m.support, m.resistance], fit: true }) + "</div>" : "") +
        '<div class="k-fl k-g6 k-wr k-mt8">' + (m.resistance ? '<span class="k-pill sm wh">Widerstand ' + zl(m.resistance) + "</span>" : "") + (m.support ? '<span class="k-pill sm">Unterstützung ' + zl(m.support) + "</span>" : "") + "</div>" +
        rows.map(function (r) { return '<div class="k-row"><b style="width:104px">' + r[0] + '</b><span class="k-sm k-sec k-f1">' + esc(r[1]) + "</span></div>"; }).join("") +
        '<p class="k-xs k-mut k-mt8">Urteil wie im Modul: Kurs über oder unter der 50- und der 200-Tage-Linie' + (m.asOf ? ", Stand " + dateDe(m.asOf) : "") + ". Keine Prognose.</p>" + mfoot(m.href, "Technical");
    },
    supertrader: function (v) {
      var m = v.modules.supertrader, names = m.entries.map(function (e) { return e.name; }), ST = root.STNames;
      var today = m.count ? m.count + (m.total ? " von " + m.total : "") + " Methoden " + (m.count === 1 ? "erkennt " : "erkennen ") + v.short + ": " + (names.length <= 2 ? names.join(" und ") : names.slice(0, 2).join(", ") + " und " + (names.length - 2) + " weitere") + "."
        : "Keine der " + (m.total ? m.total + " " : "") + "Methoden erkennt " + v.short + " gerade.";
      return mhead(v, "supertrader", "Supertrader", m.total ? m.count + " von " + m.total : String(m.count), "none") +
        '<p class="k-sm k-sec k-mt12">' + esc(today) + "</p>" +
        m.entries.map(function (e) {
          var mt = ST && ST.method ? ST.method(e.id) : null;
          return '<div class="k-card k-mt8" style="border-radius:18px"><div class="k-fl k-sb k-g8"><b class="k-f1">' + esc(e.name) + '</b><span class="k-pill dk" style="font-size:11px">Regel erfüllt laut Methode</span></div>' +
            (e.stageText ? '<div class="k-xs k-mut k-b7 k-mt4">Stand im Ablauf: ' + esc(e.stageText) + "</div>" : "") +
            (mt && mt.plain ? '<div class="k-sm k-sec k-mt4">' + esc(mt.plain) + "</div>" : "") +
            (e.met.length ? '<div class="k-xs k-mut k-b7 k-mt4">' + e.met.length + (e.met.length === 1 ? " Regel" : " Regeln") + " erfüllt" + (e.notMet.length ? ", " + e.notMet.length + " nicht" : "") + (e.pending.length ? ", " + e.pending.length + " offen" : "") + "</div>" : "") + "</div>";
        }).join("") +
        '<p class="k-xs k-mut k-mt8">Forschung, nicht zertifiziert. Methoden beschreiben Regel-Ereignisse, keine Empfehlung.' + (m.asOf ? " Schlusskurse vom " + dateDe(m.asOf) + "." : "") + "</p>" + mfoot(m.href, "Supertrader");
    },
    hedgefonds: function (v) {
      var m = v.modules.hedgefonds, q = m.period ? "Q" + Math.ceil(+m.period.slice(5, 7) / 3) + " " + m.period.slice(0, 4) : "";
      return mhead(v, "hedgefonds", "Hedgefonds", m.word || num(m.funds, 0) + " Fonds", m.word ? m.tone : "none") +
        '<div class="k-num k-mt12" style="font-size:44px">' + num(m.funds, 0) + ' Fonds</div><p class="k-sm k-mut k-b7">halten ' + esc(v.short) + (m.stars != null ? ", darunter " + num(m.stars, 0) + " Star-Investoren" : "") + "</p>" +
        (m.buyers != null && m.sellers != null ? '<div class="k-mt12">' + seg2(m, 20) + '</div><div class="k-fl k-sb k-sm k-b8 k-mt8"><span class="k-lc">' + num(m.buyers, 0) + " aufgestockt</span><span>" + num(m.sellers, 0) + " verkauft</span></div>" : "") +
        (m.fresh ? '<div class="k-row"><b class="k-f1">Neue Positionen großer Fonds</b><span class="k-sm k-b8 k-lc">' + m.fresh + "</span></div>" : "") +
        '<p class="k-xs k-mut k-mt8">' + (q ? "Stand " + q + ". " : "") + "Angabe Dritter aus Pflichtmeldungen (13F).</p>" + mfoot(m.href, "Hedgefonds");
    },
    elliott: function (v) {
      var m = v.modules.elliott, DIR = { UP: "nach oben", DOWN: "nach unten" }, sh = m.share;
      return mhead(v, "elliott", "Elliott", m.word, m.countable ? "mid" : "none") +
        (m.countable ? '<p class="k-md k-sec k-mt12">Das Modell zählt bei ' + esc(v.short) + " gerade eine Struktur" + (DIR[m.direction] ? " " + DIR[m.direction] : "") + '.</p><div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:44px">' + esc(m.wave || "✓") + '</span><b class="k-sm">' + esc(m.line) + ". Experimentelles Strukturmodell.</b></div>" +
            (m.invalid ? '<p class="k-sm k-sec k-mt8">Die Lesart ist ' + esc(m.invalid) + " (Wochenschluss).</p>" : "")
          : '<p class="k-md k-sec k-mt12">Bei ' + esc(v.short) + " lassen sich gerade keine Wellen sauber zählen. Der Chart verläuft zu unruhig für eine belastbare Lesart.</p>" +
            (sh && isNum(sh.count) && isNum(sh.n) ? '<div class="k-card k-mt12 k-fl k-g12" style="border-radius:18px"><span class="k-num k-lc" style="font-size:44px">' + num(sh.count, 0) + '</span><b class="k-sm">von ' + num(sh.n, 0) + " Aktien sind heute zählbar. Das ist der Normalfall.</b></div>" : "")) +
        mfoot(m.href, "Elliott");
    },
    discover: function (v) {
      var m = v.modules.discover, st = m.story || {}, best = m.best;
      var col = function (eb, x) { return x ? '<div class="k-f1" style="min-width:0"><div class="k-eb">' + eb + '</div><div class="k-num k-mt4" style="font-size:26px">' + esc(x.word) + '</div><p class="k-xs k-sec k-mt4">' + esc(x.text) + "</p></div>" : ""; };
      return mhead(v, "discover", "Discover", best ? "Platz " + best.rank : "", "plain") +
        (st.business || st.price ? '<div class="k-fl k-g12 k-mt12" style="align-items:flex-start">' + col("Geschäft", st.business) + col("Kurs", st.price) + "</div>" : "") +
        (m.ranks.length ? '<div class="k-eb k-mt16">Steht in ' + (m.rows === 1 ? "einer Reihe" : m.rows + " Reihen") + "</div>" + m.ranks.map(function (r) {
          return '<div class="k-fl k-g10 k-mt8"><span class="k-num k-lc" style="font-size:28px;width:56px">' + r.rank + '.</span><div class="k-f1" style="min-width:0"><b class="k-sm">' + esc(titleCase(r.title)) + '</b><div class="k-bar l k-mt4" style="height:6px"><i style="width:' + Math.max(3, Math.round((1 - (r.rank - 1) / r.of) * 100)) + '%"></i></div></div><span class="k-xs k-mut">von ' + num(r.of, 0) + "</span></div>";
        }).join("") + '<p class="k-xs k-mut k-mt12">Platz nach der Regel der Reihe. Die Wörter oben sind Discovers Story. Keine Empfehlung.</p>' : '<p class="k-sm k-sec k-mt12">Anlass, Kurs und Unternehmen im Überblick.</p>') + mfoot(m.href, "Discover");
    },
    short: function (v) {
      var sd = v.shortData;
      return '<div class="k-fl k-g10"><h2 class="k-f1" style="font-size:24px">Leerverkäufe</h2>' + xbtn() + "</div>" + shortHead(sd) + pressureHtml(sd, true) +
        (sd.history.length > 1 ? '<div class="k-mt12 ak-bars">' + D.bars(sd.history.map(function (p) { return p[1]; }), 358, 90) + '</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>' + esc(F.dateShort(sd.history[0][0])) + "</span><span>" + esc(F.dateShort(sd.history[sd.history.length - 1][0])) + "</span></div>" : "") +
        '<div class="k-mt8">' + shortRows(sd, true) + "</div>" +
        '<p class="k-xs k-mut k-mt12">Short-Quote: offene Short-Position geteilt durch die ausstehenden Aktien' + (sd.sharesBase ? " (" + mio(sd.sharesBase.sh) + " laut Bericht zum " + esc(dateDe(sd.sharesBase.end)) + ")" : "") +
        ". Einordnung der Höhe: unter 5 % gering, ab 5 % erhöht, ab 10 % hoch, ab 20 % sehr hoch." + (sd.pressure ? " Short-Druck: gewichtete Bausteine (Quote 40 %, Days to Cover 30 %, Veränderung 20 %, Umsatzanteil 10 %), als Rang unter allen US-Aktien mit Quote und Days to Cover; ab 75 hoch, ab 90 sehr hoch. Er ist kein Quant-Faktor und fließt in keinen Gesamtwert ein." : "") + " Angaben Dritter (FINRA, Nasdaq, NYSE). Beschreibung, keine Empfehlung.</p>";
    },
    hinweise: function (v) {
      var rows = [["Kurse", v.asOf.kurs ? "Schluss " + F.dateShort(v.asOf.kurs) + v.asOf.kurs.slice(0, 4) : null], ["Geschäftszahlen", v.asOf.zahlen ? "Pflichtmeldungen bis " + F.dateShort(v.asOf.zahlen) : null],
        ["Eigenschaften (Quant)", v.asOf.quant ? F.dateShort(v.asOf.quant) + v.asOf.quant.slice(0, 4) : null], ["Leerverkäufe (FINRA)", v.asOf.short ? "Stichtag " + F.dateShort(v.asOf.short) + v.asOf.short.slice(0, 4) : null], ["Methoden", v.asOf.supertrader ? F.dateShort(v.asOf.supertrader) + v.asOf.supertrader.slice(0, 4) : null], ["Investoren", v.asOf.fonds ? "Depots zum " + F.dateShort(v.asOf.fonds) + v.asOf.fonds.slice(0, 4) : null]];
      var N = root.VUUI && root.VUUI.legalNotice && root.VUUI.legalNotice("stock");
      return '<div class="k-fl k-g10"><h2 class="k-f1" style="font-size:24px">Daten &amp; Hinweise</h2>' + xbtn() + "</div>" + (N ? '<p class="k-sm k-sec k-mt8">' + esc(N.text) + "</p>" : "") +
        rows.filter(function (r) { return r[1]; }).map(function (r) { return '<div class="k-row"><div style="width:8px;height:8px;border-radius:9px;background:#c8f531;flex:none"></div><b class="k-f1">' + r[0] + '</b><span class="k-sm k-mut">' + esc(r[1]) + "</span></div>"; }).join("") +
        [["Quellen und Methodik", "/infos/#quellen"], ["Rechtliches und Infos", "/infos/"]].map(function (l) { return '<a class="k-row k-tap" style="width:100%" href="' + l[1] + '"><b class="k-f1">' + l[0] + '</b><span class="k-mut">' + D.CHEV + "</span></a>"; }).join("");
    }
  };
  /** Fenster eines Moduls öffnen (nur mit Daten zur Aktie). Schließt es sich und nennt die Adresse ein Modul (Modul-Kontext),
      kehrt die Adresse auf /aktie/#/<T> zurück – ohne neuen Eintrag im Verlauf und ohne Neuladen. */
  function openSheet(id) {
    var v = state && state.view;
    if (!v || !SHEETS[id] || (id === "short" ? !v.shortData : id !== "hinweise" && !v.modules[id])) return null;
    /* Erst das leere Fenster, dann der Inhalt: die Grafik des Technical-Fensters richtet sich nach seiner Breite. */
    var el = S.ui.popup("vsk-m", "");
    if (!el) return null;
    el.setAttribute("data-ak-open", id);
    el.querySelector(".vsk").innerHTML = SHEETS[id](v);
    el.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("[data-ak-close]") && root.VUUI) root.VUUI.closeSheet(el); });
    el.addEventListener("vu-sheet-close", function () { clearContext(v.ticker); });
    return el;
  }
  function clearContext(ticker) {
    var r = routeOfHash();
    if (r && r.mod && r.ticker === ticker && root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + ticker);
  }
  /* Modul-Kontext: das Fenster öffnet, sobald das Modul Daten hat; liegen alle Quellen vor und das Modul hat keine, bleibt die Seite. */
  function openPending() {
    var st = state, mod = st && st.pending;
    if (!mod || !st.view) return;
    /* Das Reel (/aktie/#/<T>/reel) wartet nur auf seine Inhaltsdatei, nicht auf die Module. */
    if (mod === "reel") { if (st.reelReady) { st.pending = null; if (!openReel()) clearContext(st.ticker); } return; }
    if (st.view.modules[mod]) { st.pending = null; openSheet(mod); }
    else if (st.settled) { st.pending = null; clearContext(st.ticker); }
  }

  /* ----------------------------------------------------------------- Reel
     Das Unternehmens-Reel (aktie/reel.js, Owner 06.12.2026): Szenen aus der Aktiendatei, vertieft durch die recherchierte
     Inhaltsdatei aktie/reel-content/<T>.json, wenn es sie gibt (Verzeichnis: reel-content/index.json). */
  var R = root.VUReel;
  function reelOf(st) { return R && st && st.src && st.src.detail ? R.compose(st.src.detail, st.reelContent || null) : null; }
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
  function openReel() {
    var st = state, reel = reelOf(st);
    if (!reel) return null;
    if (root.history && root.history.replaceState) root.history.replaceState(root.history.state, "", root.location.pathname + root.location.search + "#/" + st.ticker + "/reel");
    return R.open(reel, { onClose: function () { clearContext(st.ticker); if (state === st) reelTeaser(); } });
  }
  function loadReelContent(st) {
    if (!R) { st.reelReady = true; return; }
    S.data.getJSON("/aktie/reel-content/index.json").then(function (ix) {
      return ix && ix.tickers && ix.tickers[st.ticker] ? S.data.getJSON("/aktie/reel-content/" + encodeURIComponent(st.ticker) + ".json") : null;
    }).then(function (c) {
      if (state !== st) return;
      st.reelContent = c && !R.validateContent(c).length && c.ticker === st.ticker ? c : null;
      st.reelReady = true; if (st.mode === "analyse") fillAnalyse(); else { reelTeaser(); refreshModules(); } openPending();
    });
  }

  /* --------------------------------------------------------- Aktienanalyse
     Owner 11.–13.12.2026: eigener Bereich unter /aktie/#/<T>/analyse, erreichbar über die Kachel „Aktienanalyse“ in
     „Analyse aus N Modulen“. Entwurf 2 („ein Lexikon für Aktien“): oben groß das Reel, darunter ein Satz, drei Zahlen,
     Steckbrief; dann Kapitel mit Nummer, einer Aussage als Überschrift und genau einer Grafik: Geschäft (Sparten),
     Geldfluss, Stärken und Risiken, Was gerade passiert, Berichte und Quellen. Kein Wort doppelt. Die Company
     Intelligence (Meldungen, Termine, Berichte) lebt nur noch hier (aktie/unternehmen.js). */
  var U = root.VUUnternehmen, CI = root.VUCompanyIntelligence, CIR = root.VUCompanyIntelligenceRollout;
  function analyseReady() { return !!(state && state.src && state.src.detail); }
  function analyseTile() {
    var st = state, parts = (reelOf(st) ? ["Reel"] : []).concat(st.flow ? ["Geldfluss"] : []);
    if (parts.length < 2) parts.push("Steckbrief");
    var g = '<svg class="ak-an-reelart" aria-hidden="true" width="120" height="76" viewBox="0 0 120 76">' +
      '<rect class="ak-an-ra3" x="14" y="10" width="36" height="58" rx="8" transform="rotate(-10 32 39)"/>' +
      '<rect class="ak-an-ra3" x="70" y="10" width="36" height="58" rx="8" transform="rotate(10 88 39)"/>' +
      '<rect class="ak-an-ra1" x="38" y="2" width="44" height="72" rx="9"/>' +
      '<circle class="ak-an-ra2" cx="60" cy="34" r="12"/><path class="ak-an-ra4" d="M56 28.5v11l9-5.5z"/>' +
      '<rect class="ak-an-ra5" x="44" y="64" width="32" height="3" rx="1.5"/><rect class="ak-an-ra2" x="44" y="64" width="13" height="3" rx="1.5"/></svg>';
    return '<a class="k-tile k-tap ak-an-tile" href="#/' + encodeURIComponent(st.ticker) + '/analyse" style="padding:13px;min-height:158px;display:flex;flex-direction:column;text-decoration:none;color:inherit">' +
      '<div class="k-fl k-g8"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + (R ? R.svg("play", 17) : D.icon("fundamental", 17)) + '</div><b class="k-sm">Aktienanalyse</b></div>' +
      '<div class="k-f1 k-fl" style="justify-content:center;padding:6px 0">' + g + "</div>" + tonePill(parts.join(" · "), "plain") + "</a>";
  }
  /* Aktien nur aus dem Stamm (kein Discover-Detail): die Aktienanalyse zeigt dann allein die Company-Intelligence-Kapitel,
     sofern die Auslieferung sie freigibt; der Name kommt aus dem geprüften Profil. */
  function masterView(ticker, name) { return { ticker: ticker, name: name || ticker, short: name || ticker, what: "", news: [], similar: [] }; }
  /* Unternehmensdaten (Company Intelligence) nur in der Aktienanalyse laden; Freigabe je Aktie und Teil aus der
     Auslieferung (company-intelligence/config/rollout.js), Prüfung der Lieferung in company-intelligence/api/contract.js. */
  function loadCompany(st) {
    if (st.ciAsked) return;
    st.ciAsked = true;
    if (!U || !CI || !CIR || !CIR.enabled(st.ticker, {})) return;
    var ex = CIR.eligibility ? CIR.eligibility[st.ticker] : null;
    st.ci = { state: "LOADING" };
    /* Höchstens 10 s (wie zuvor die Discover-Anzeige): danach „nicht verfügbar“ statt endlos laden. Ein Wechsel der Aktie bricht
       die Anfrage nicht ab; eine späte Antwort ändert die neue Seite nicht (state !== st). */
    var ctl = typeof AbortController === "function" ? new AbortController() : null, deadline = ctl ? root.setTimeout(function () { ctl.abort(); }, 10000) : 0;
    function done(ci) { if (deadline) root.clearTimeout(deadline); deadline = 0; if (state !== st) return; st.ci = ci; if (st.mode === "analyse") fillAnalyse(); }
    CI.load(st.ticker, { enabled: true, base: CIR.base, expectedGeneration: CIR.stage === 1 ? CIR.expectedGeneration : undefined, signal: ctl ? ctl.signal : undefined }).then(function (p) {
      if (!p || p.state !== "AVAILABLE" || (ex && p.companyId !== ex.companyId)) return done({ state: "UNAVAILABLE", reason: p && p.reason });
      st.company = U.build(p, { modules: ex ? ex.modules : null });
      if (st.masterOnly && st.company.name) st.view = masterView(st.ticker, st.company.name);
      done({ state: "AVAILABLE", companyId: p.companyId, generatedAt: p.generatedAt });
    }, function () { done({ state: "UNAVAILABLE" }); });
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
      '<span class="ak-an-play"><span class="ak-an-pb"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span><span><b>' + (sf ? "Die Antwort steht im Reel" : "Reel starten") + "</b><small>" + (n >= 8 ? "2 Min" : "1 Min") + " · " + n + " Szenen · mit Quiz" + (card ? " · ✓ gesammelt" : "") + "</small></span></span></button>";
  }
  function anFacts(d) {
    var z = d && d.geschaeftszahlen;
    if (!z || z.status !== "CALCULATED" || !isNum(z.umsatzTTM)) return "";
    var f = [[F.compact(z.umsatzTTM * 1e6, "USD"), "Umsatz, 12 Monate"]];
    if (isNum(z.umsatzWachstum)) f.push([F.pct(z.umsatzWachstum * 100, 0), "Wachstum"]);
    if (isNum(z.marge)) f.push([num(z.marge * 100, 0) + " %", "Nettomarge"]);
    return '<div class="ak-an-facts k-px"><div>' + f.map(function (x) { return "<p><b>" + esc(x[0]).replace(/ (Mrd\.|Mio\.|Bio\.) /, " $1 ") + "</b><span>" + esc(x[1]) + "</span></p>"; }).join("") + "</div></div>";
  }
  function anRow(label, html) { return html ? '<div class="ak-an-row"><dt>' + esc(label) + "</dt><dd>" + html + "</dd></div>" : ""; }
  function anBox(st, v) {
    var d = st.src.detail || {}, co = st.company, idx = (d.indexMemberships || []).map(function (x) { return x.shortLabel || x.indexName; }).filter(Boolean);
    var themes = (d.themes || []).filter(function (t) { return t && t.title && t.rowId; }).map(function (t) { return '<a class="ak-an-theme k-tap" href="/discover/#/c/US_REAL/' + encodeURIComponent(t.rowId) + '">' + esc(titleCase(t.title)) + "</a>"; }).join("");
    var rows = anRow("Branche", esc([v.sector, v.industry].filter(Boolean).join(" · "))) + anRow("Börse", esc(d.exchange || "")) + anRow("Indizes", esc(idx.join(" · "))) +
      anRow("Themen", themes ? '<span class="ak-an-themes">' + themes + "</span>" : "") +
      anRow("Website", co && co.profile && co.profile.website ? '<a class="ak-an-link" href="' + esc(co.profile.website) + '" target="_blank" rel="noopener noreferrer">' + esc(co.profile.website.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")) + " ↗</a>" : "");
    return rows ? '<dl class="ak-an-box k-px">' + rows + "</dl>" : "";
  }
  /* Zahlen aus der Lieferung nur, wo die SEC-Kennzahlen oben fehlen (sonst stünde dasselbe zweimal). */
  function anFigures(co, st) {
    if (!co || !co.figures.length || anFacts(st.src.detail)) return "";
    return '<div class="ak-an-figs"><div class="ak-an-lab k-px"><span>Zuletzt berichtet' + (co.figuresPeriod ? " · " + esc(co.figuresPeriod) : "") + (co.figuresStale ? " · nicht mehr aktuell" : "") + '</span></div><div class="ak-an-facts k-px"><div>' +
      co.figures.slice(0, 3).map(function (x) { return '<p class="ci-kpi"><b>' + esc(x.value) + "</b><span>" + esc(x.label) + "</span></p>"; }).join("") + "</div></div></div>";
  }
  function anSec(id, no, label, h2, body) {
    return '<section id="' + id + '" class="ak-an-s k-px"><div class="ak-an-no">' + no + " · " + esc(label) + "</div>" + (h2 ? '<h2 class="ak-an-h2">' + h2 + "</h2>" : "") + body + "</section>";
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
    var body = '<div class="ak-an-lab"><span>Umsatz ' + esc(s.gj || "") + "</span><span>" + esc(num(su, su >= 100 ? 0 : 1) + " " + unit) + "</span></div>" + bar("umsatz", su) +
      (prof ? '<div class="ak-an-lab"><span>Gewinn der Sparten</span><span>' + esc(num(sg, sg >= 100 ? 0 : 1) + " " + unit) + "</span></div>" + bar("gewinn", sg) : "") +
      '<div class="ak-an-leg">' + it.map(function (x, i) { return '<span><i style="background:' + AN_COL[i % AN_COL.length] + '"></i>' + esc(x.name) + "</span>"; }).join("") + "</div>";
    return anSec("ak-an-gesch", "01", "Geschäft", h, body);
  }
  function anList(items, cls, sign) {
    return items.map(function (x) { return '<div class="ak-an-it"><i class="' + cls + '" aria-hidden="true">' + sign + "</i><div><b>" + esc(x.titel) + "</b>" + (x.kurz ? "<span>" + esc(x.kurz) + "</span>" : "") + "</div></div>"; }).join("");
  }
  function anFall(c, v) {
    var s = (c && c.staerken) || [], r = (c && c.risiken) || [];
    if (!s.length && !r.length) return "";
    return anSec("ak-an-sr", "03", "Stärken und Risiken", "Was " + esc(v.short) + " stark macht – <mark>und was bremst.</mark>", '<div class="ak-an-list">' + anList(s.slice(0, 4), "p", "+") + anList(r.slice(0, 4), "m", "−") + "</div>");
  }
  function anNews(co) {
    if (!co || (!co.next && !co.news.length && !co.changes.length)) return "";
    var D2 = U.day, body = "";
    if (co.next) body += '<div class="ak-an-next ci-event"><span>Als Nächstes' + (co.next.estimated ? ' <em class="ci-pill">Geschätzt</em>' : "") + "</span><b>" + esc(co.next.kind) + (co.next.period ? " " + esc(co.next.period) : "") + "</b><small>" + esc(co.next.date) + (co.next.estimated ? " · nach dem bisherigen Rhythmus geschätzt" : "") + "</small></div>";
    body += co.news.slice(0, 4).map(function (n) {
      return '<a class="ak-an-news ci-story k-tap" data-intelligence-type="' + esc(n.eventType || "NEWS") + '" href="' + esc(n.url) + '" target="_blank" rel="noopener noreferrer"><span class="ak-an-meta">' + esc(D2(n.date)) + " · " + esc(n.type) + (n.source ? " · " + esc(n.source) : "") + '</span><b lang="' + esc(n.lang) + '">' + esc(n.title) + " ↗</b></a>";
    }).join("");
    if (co.changes.length) body += '<div class="ak-an-chg"><div class="ak-an-lab"><span>Was sich verändert hat' + (co.period ? " · " + esc(co.period) : "") + "</span></div>" + co.changes.map(function (c) {
      return '<div class="ak-an-cr ci-change"><span>' + esc(c.label) + "</span><span>" + esc(c.from) + " → <b>" + esc(c.to) + '</b></span><span class="' + (c.up ? "u" : "d") + '">' + esc(c.word) + "</span></div>";
    }).join("") + "</div>";
    return anSec("ak-an-news", "04", "Aktuell", "Was gerade <mark>passiert.</mark>", body);
  }
  function anDocs(st) {
    var co = st.company, d = st.src.detail || {}, c = st.reelContent, rows = [];
    if (co) {
      co.docs.forEach(function (x) { rows.push([x.badge, x.title, x.date ? U.day(x.date) : "", x.url]); });
      co.calls.forEach(function (x) { rows.push(["Call", x.title, x.date ? U.day(x.date) : "", x.url]); });
    }
    /* Aktien nur aus dem Stamm (masterOnly) haben keine Discover-Fundamentaldaten: die CIK steht dann in der geprüften
       Firmenkennung der Lieferung (iss_cik_<CIK>). So hat das Kapitel auch ohne Meldungen und Unterlagen eine Quelle. */
    var cik = d.fundamentals && d.fundamentals.cik;
    if (!cik && st.ci && st.ci.state === "AVAILABLE") cik = (/^iss_cik_(\d{1,10})$/.exec(String(st.ci.companyId || "")) || [])[1];
    var edgar = U && cik && U.edgarUrl(cik);
    if (edgar) rows.push(["SEC", "Alle Berichte bei der SEC", "EDGAR", edgar]);
    var bel = (c && c.belege || []).filter(function (b) { return b && b.url && /^https:\/\//.test(b.url); });
    if (!rows.length && !bel.length) return "";
    var body = rows.map(function (r) { return '<a class="ak-an-doc ci-doc k-tap" href="' + esc(r[3]) + '" target="_blank" rel="noopener noreferrer"><em>' + esc(r[0]) + "</em><b>" + esc(r[1]) + "</b><span>" + esc(r[2]) + " ↗</span></a>"; }).join("") +
      (bel.length ? '<details class="ak-an-bel"><summary>Quellen des Reels · ' + bel.length + "</summary>" + bel.map(function (b) { return '<a href="' + esc(b.url) + '" target="_blank" rel="noopener noreferrer">' + esc(b.titel || b.url) + " ↗</a>"; }).join("") + "</details>" : "");
    return anSec("ak-an-docs", "05", "Quellen", "Berichte und <mark>Quellen.</mark>", body);
  }
  function analyseHtml(v) {
    var st = state, c = st.reelContent, t = encodeURIComponent(v.ticker), co = st.company;
    var lead = (c && c.satz) || v.what || "", hero = anHero(st, v);
    var more = co && co.profile && co.profile.text ? '<details class="ak-an-more k-px"><summary>Mehr zum Unternehmen</summary><p class="ci-profile" lang="de">' + esc(co.profile.text) + "</p></details>" : "";
    var geld = st.flow ? '<section id="ak-an-geld" class="ak-an-s"><div class="ak-an-no k-px">02 · Geldfluss</div><div id="ak-gf-slot" hidden></div></section>' : "";
    var secs = [anSparten(st, v), geld, anFall(c, v), anNews(co), anDocs(st)], ci = st.ci;
    var NAV = [["ak-an-gesch", "Geschäft"], ["ak-an-geld", "Geld"], ["ak-an-sr", "Stärken"], ["ak-an-news", "Aktuell"], ["ak-an-docs", "Quellen"]];
    var nav = NAV.filter(function (x, i) { return secs[i]; }).map(function (x) { return '<a class="k-tap" href="#' + x[0] + '" data-ak-an-go="' + x[0] + '">' + x[1] + "</a>"; }).join("");
    return '<div class="ak-an">' +
      '<div class="k-px ak-an-top"><a class="ak-an-back k-tap" href="' + (st.masterOnly ? '/discover/#/suche">‹ Suche' : '#/' + t + '">‹ ' + esc(v.short)) + '</a><span class="ak-an-tk">' + esc(v.ticker) + "</span></div>" +
      (hero ? '<div class="ak-an-hw"><h1 class="ak-sr">Aktienanalyse ' + esc(v.name) + "</h1>" + hero + "</div>" : '<h1 class="ak-an-h k-px">' + esc(v.name) + "</h1>") +
      (lead ? '<p class="ak-an-lead k-px">' + esc(lead) + "</p>" : "") + more + anFacts(st.src.detail) + anBox(st, v) +
      (nav ? '<nav class="ak-an-nav" aria-label="Kapitel der Aktienanalyse"><div>' + nav + "</div></nav>" : "") +
      secs.slice(0, 3).join("") +
      /* Marke für die Live-Prüfung der Auslieferung (scripts/company_intelligence/*-qa.mjs): nur wenn die Auslieferung die
         Unternehmensdaten für diese Aktie freigibt; Zustand, Firma und Datenstand wie bisher am Kapitel. */
      (ci ? '<div class="ci-company-intelligence" data-experience="aktie" data-state="' + esc(ci.state) + '"' + (ci.companyId ? ' data-company-id="' + esc(ci.companyId) + '" data-generated-at="' + esc(ci.generatedAt) + '"' : "") + ' aria-busy="' + (ci.state === "LOADING") + '">' +
        (ci.state === "UNAVAILABLE" ? '<p class="ak-an-ft k-px">Unternehmensmeldungen sind derzeit nicht verfügbar. Bitte später erneut versuchen.</p>' : "") +
        /* Freigegeben, aber ohne Meldungen, Unterlagen und SEC-Kennung: das Kapitel bleibt sichtbar statt leer (0 px). */
        anFigures(co, st) + (ci.state === "AVAILABLE" && !secs[3] && !secs[4] ? '<p class="ak-an-ft k-px ci-empty">Aus den letzten 90 Tagen liegen zu diesem Unternehmen keine neuen Unternehmensmeldungen vor.</p>' : "") + secs[3] + secs[4] + "</div>" : secs[3] + secs[4]) +
      '<p class="ak-an-ft k-px">' + (st.masterOnly ? "Angaben" : "Zahlen") + ' aus den Berichten des Unternehmens an die SEC' + (co && co.generatedAt ? ", Meldungen Stand " + esc(U.day(co.generatedAt)) : "") + ". Keine Empfehlung.</p></div>";
  }
  function fillAnalyse() {
    var st = state, v = st.view, y = root.scrollY;
    main.innerHTML = analyseHtml(v);
    main.setAttribute("aria-busy", "false");
    doc.title = "Aktienanalyse " + v.name + " (" + v.ticker + ") — Vision Universe®";
    flowSection();
    if (y) root.scrollTo(0, y);
    loadCompany(st);
  }

  /* ---------------------------------------------------------------- Seite */
  function storyHtml(v) {
    var t = [];
    if (v.business) t.push('<div class="k-tile' + (v.business.tone === "strong" ? " ak-lime" : "") + '" style="width:250px"><div class="k-eb">Geschäft</div><div class="k-num k-mt4" style="font-size:30px">' + esc(v.business.word) + '</div><div class="k-mt8">' + D.bars(v.business.series, 220, 64) + '</div><p class="k-sm k-b7 k-mt8">' + esc(v.business.sentence) + "</p></div>");
    if (v.chart) t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Kurs</div><div class="k-num k-mt4" style="font-size:30px">' + esc(v.chart.word) + '</div><div class="k-mt8" id="ak-story-line"></div><p class="k-sm k-sec k-b7 k-mt8">' + esc(v.chart.sentence) + "</p></div>");
    if (v.valuation) {
      var mx = Math.max(v.valuation.pe, v.valuation.median || 0) || 1, row = function (label, x, me) {
        return '<div class="k-fl k-g8 k-sm k-b8' + (me ? "" : " k-mt8") + '"><span style="width:60px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap"' + (me ? "" : ' class="k-mut"') + ">" + esc(label) + '</span><div class="k-bar ' + (me ? "l " : "") + 'k-f1" style="height:14px"><i style="width:' + Math.max(3, Math.round(x / mx * 100)) + "%" + (me ? "" : ";background:#55595f") + '"></i></div><span' + (me ? "" : ' class="k-mut"') + ">" + num(x, 1) + "</span></div>";
      };
      t.push('<div class="k-tile" style="width:250px"><div class="k-eb">Bewertung</div><div class="k-num k-mt4" style="font-size:30px">' + esc(v.valuation.word.replace(" als der Markt", "")) + '</div><div class="k-mt12">' + row(v.ticker, v.valuation.pe, true) + (v.valuation.median != null ? row("Markt", v.valuation.median, false) : "") + '</div><p class="k-sm k-sec k-b7 k-mt8">' + esc(v.valuation.sentence) + "</p></div>");
    }
    return t.length ? sh("In " + (t.length === 3 ? "drei" : t.length === 2 ? "zwei" : "einem") + (t.length === 1 ? " Satz" : " Sätzen")) + '<div class="k-rail" role="group" tabindex="0" aria-label="Kennzahlen in Sätzen">' + t.join("") + "</div>" : "";
  }
  function businessHtml(v) {
    if (!v.tracks.length) return "";
    return sh("Das Geschäft", v.modules.fundamental ? "Alle Kennzahlen" : "", 'data-ak-sheet="fundamental"') + '<div class="k-px"><div class="k-tile" id="ak-biz"><div class="k-fl k-g6">' + v.tracks.map(function (tr, i) {
      return '<button type="button" class="k-tab" data-ak-track="' + tr.id + '" aria-pressed="' + (i === 0) + '" style="height:32px' + (i ? ";background:var(--k-dk)" : "") + '">' + tr.label + "</button>";
    }).join("") + "</div>" + v.tracks.map(function (tr, i) {
      var p = tr.points, mid = p[Math.floor((p.length - 1) / 3)], mid2 = p[Math.floor((p.length - 1) * 2 / 3)];
      return '<div data-ak-pane="' + tr.id + '"' + (i ? " hidden" : "") + '><div class="k-fl k-g10 k-mt12" style="align-items:flex-end"><span class="k-num" style="font-size:38px">' + esc(F.compact(tr.value, "USD")) + "</span>" + chg(tr.growthPct) + '</div><div class="k-mt12 ak-bars">' + D.bars(p.map(function (x) { return x.v; }), 374, 130) + '</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>' + p[0].fy + "</span>" + (p.length > 3 ? "<span>" + mid.fy + "</span><span>" + mid2.fy + "</span>" : "") + "<span>" + tr.fy + "</span></div></div>";
    }).join("") + "</div></div>";
  }
  function shortHtml(v) {
    var sd = v.shortData;
    if (!sd) return "";
    return sh("Leerverkäufe", "Erklärung", 'data-ak-sheet="short"') + '<div class="k-px"><button type="button" class="k-tile k-tap" data-ak-sheet="short" aria-haspopup="dialog" style="width:100%;text-align:left;display:block" id="ak-short"><div class="k-eb">Short-Quote</div>' + shortHead(sd) + pressureHtml(sd, false) +
      (sd.history.length > 1 ? '<div class="k-mt8 ak-bars">' + D.bars(sd.history.map(function (p) { return p[1]; }), 374, 70) + "</div>" : "") + '<div class="k-mt8">' + shortRows(sd, false) + '</div><p class="k-xs k-mut k-mt8">Angaben Dritter (FINRA, Börsen). Keine Empfehlung.</p></button></div>';
  }
  function poster(c) {
    var up = isNum(c.return12M) ? c.return12M >= 0 : true;
    return '<a class="k-tile k-tap" style="width:128px;padding:12px" href="/aktie/#/' + encodeURIComponent(c.ticker) + '" data-vu-stock="' + esc(c.ticker) + '" data-vu-stock-name="' + esc(c.name) + '">' + D.logo(c.ticker) + '<div class="k-b8 k-mt8" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + esc(c.name) + '</div><div class="k-mt8" style="height:38px" data-ak-spark="' + esc(c.ticker) + '" data-up="' + up + '">' + D.line(c.path, 104, 38, { dot: false, sw: 2, fill: up }) + '</div><div class="k-mt8">' + chg(c.return12M) + "</div></a>";
  }
  function pageHtml(v) {
    var n = moduleCount(v), note = moduleNote(v), partner = S.ui.comparePartner(v), d = v.modules.discover;
    return '<header class="k-px k-fl k-g12" data-vu-stock="' + esc(v.ticker) + '" data-vu-stock-name="' + esc(v.name) + '">' + D.logo(v.ticker, "x") + '<div class="k-f1" style="min-width:0"><h1 style="margin:0;font-size:34px;line-height:1.02;overflow-wrap:anywhere">' + esc(v.short) + '</h1><div class="k-sm k-mut k-mt4">' + esc([v.what || v.rest, v.ticker].filter(Boolean).join(" · ")) + "</div>" + (v.sector || v.industry ? '<div class="k-sm k-mut k-mt4" id="ak-branche">' + esc([v.sector, v.industry].filter(Boolean).join(" · ")) + "</div>" : "") + "</div>" +
      '<button type="button" class="k-rnd k-tap k-heart" data-vsk-heart="' + esc(v.ticker) + '" aria-pressed="false" style="width:46px;height:46px">' + D.HEART + "</button></header>" +
      (v.price ? '<div class="k-px k-fl k-g10 k-mt12" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:52px" id="ak-price">' + esc(F.money(v.price.value, v.price.currency)) + '</span><div style="padding-bottom:4px" id="ak-move">' + D.move(v.price.changePct, true) + "</div></div>" +
        '<div class="k-px k-xs k-b7 k-mut k-mt4" id="ak-since" hidden></div>' : "") +
      '<div id="ak-chart" class="k-px" style="margin-top:6px;position:relative;min-height:230px"></div><span id="ak-chart-note" class="ak-sr" aria-live="polite"></span>' +
      storyHtml(v) +
      (n ? sh("Analyse aus " + n + " Modulen", "") .replace("</h2>", "</h2>" + (note ? "<span>" + esc(note) + "</span>" : "")) + '<div class="k-px" id="ak-mods" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">' + modulesHtml(v) + "</div>" : "") +
      (d ? '<div class="k-px k-mt8"><button type="button" class="k-tile k-tap k-fl k-g10" data-ak-sheet="discover" aria-haspopup="dialog" style="padding:12px 14px;text-align:left"><div class="k-hud" style="width:30px;height:30px;border-radius:9px">' + D.icon("discover", 17) + '</div><div class="k-f1"><b class="k-sm">Discover</b><div class="k-xs k-mut" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + (d.best ? "Platz " + d.best.rank + " · " + esc(titleCase(d.best.title)) : "Anlass, Kurs und Unternehmen im Überblick") + "</div></div>" + (d.rows ? '<span class="k-pill">' + d.rows + (d.rows === 1 ? " Reihe" : " Reihen") + "</span>" : "") + "</button></div>" : "") +
      businessHtml(v) + shortHtml(v) +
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
    paintHead(); drawChart(); storyLine(); sparks(); reelTeaser(); flowSection(); erweitert();
  }
  /* ------------------------------------------------------- Vorbörse / Nachbörse
     Variante G (Owner 12.12.2026): genau eine Box direkt unter dem Kurs, „Vorbörse“ bzw. „Nachbörse“ mit Kurs und
     Prozent (assets/vu-day-chart.js#headBox, Regel core/day-view.js); in der Hauptsitzung keine. Nur Anzeige (ADR-002):
     Kurs groß, Pille und alle Module bleiben auf der Hauptsitzung. */
  function erweitert() {
    var st = state, row = doc.getElementById("ak-price");
    if (!st || !st.view || !st.view.price || !row || st.dayHeadP) return;
    if (st.dayHead) { if (st.dayHead.el.isConnected) return; st.dayHead.dispose(); st.dayHead = null; }
    st.dayHeadP = S.chart.dayHead(row.parentNode, st.ticker, st.view.price).then(function (h) {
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
  function loadFlow(st) {
    var I = root.VUCore && root.VUCore.Identity;
    if (!G || !I) return;
    G.load(st.ticker, I.shardKey(st.ticker), S.data.getJSON).then(function (r) { if (state !== st || !r) return; st.flow = r; if (st.mode === "analyse") fillAnalyse(); else refreshModules(); });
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
    if (host && st.daily && st.daily.length > 1) host.innerHTML = D.line(st.daily.map(function (p) { return p[1]; }), 220, 64, { sw: 2.2 });
  }
  function refreshModules() {
    var st = state, host = doc.getElementById("ak-mods");
    if (host) host.innerHTML = modulesHtml(st.view);
  }
  function blank(title, text) {
    main.setAttribute("aria-busy", "false");
    main.innerHTML = '<div class="k-px" style="padding-top:40px"><h1 style="font-size:28px">' + esc(title) + '</h1><p class="k-md k-mut k-mt8">' + esc(text) + '</p><a class="k-btn k-mt16 k-tap" href="/discover/#/suche">Aktie suchen</a></div>';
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
  function show(ticker, mod) {
    if (state && state.dayHead) state.dayHead.dispose();
    if (state && state.liveStop) { state.liveStop(); state.liveStop = null; }
    var st = state = { ticker: ticker, range: "1J", daily: null, long: null, src: null, view: null, mode: mod === "analyse" ? "analyse" : "page", pending: mod && mod !== "analyse" ? mod : null, settled: false };
    main.setAttribute("aria-busy", "true");
    root.scrollTo(0, 0);
    S.data.load(ticker).then(function (src) {
      if (state !== st) return;
      if (!src.detail && !src.watch) {
        st.pending = null;
        if (U && CI && CIR && CIR.enabled(ticker, {})) { st.masterOnly = true; st.mode = "analyse"; st.src = { detail: null }; st.view = masterView(ticker); fillAnalyse(); return; }
        clearContext(ticker); blank("Keine Daten zu " + ticker, "Für dieses Kürzel liegt keine Aktie vor."); return;
      }
      st.src = src; st.view = S.model.summarize(src);
      fill();
      if (S.data.sessionQuote) S.data.sessionQuote(ticker, st.view.price).then(function (q) { if (state !== st || !q) return; st.quote = q; paintHead(); });
      loadReelContent(st);
      loadFlow(st);
      var hedge = hedgeOf(ticker).then(function (h) { if (state !== st || !h) return; st.src.hedge = h; st.view = S.model.summarize(st.src); refreshModules(); });
      /* Das Technical-Fenster zeichnet die Kurslinie: im Modul-Kontext erst öffnen, wenn sie da ist. */
      var series = S.data.loadSeries(ticker).then(function (p) { if (state !== st) return; st.daily = p; drawChart(); storyLine(); refreshModules(); });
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
    var r = routeOfHash();
    if (r) {
      doc.documentElement.setAttribute("data-state", "PAGE");
      /* Dieselbe Aktie (z. B. nach dem Schließen des Fensters oder #/<T> → #/<T>/<modul>): nicht neu laden, nur das Fenster. */
      if (state && state.ticker === r.ticker && state.view) {
        var mode = r.mod === "analyse" || state.masterOnly ? "analyse" : "page";
        if (mode !== state.mode) { state.mode = mode; root.scrollTo(0, 0); fill(); }
        if (r.mod && r.mod !== "analyse") { state.pending = r.mod; openPending(); }
        return;
      }
      show(r.ticker, r.mod);
    }
    else if (root.location.hash.length > 2) blank("Welche Aktie willst du sehen?", "Diese Adresse nennt kein gültiges Kürzel. Suche die Aktie in Discover.");
  }

  main.addEventListener("click", function (e) {
    var go = e.target.closest("[data-ak-an-go]");
    if (go) { e.preventDefault(); var to = doc.getElementById(go.getAttribute("data-ak-an-go")); if (to) to.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
    var n = e.target.closest("[data-ak-sheet],[data-ak-track],[data-ak-compare],[data-ak-reel]");
    if (!n || !state || !state.view) return;
    if (n.hasAttribute("data-ak-reel")) return openReel();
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
  S.bind(main);
  root.addEventListener("hashchange", route);
  S.data.ready().then(route);
})(typeof globalThis !== "undefined" ? globalThis : this);
