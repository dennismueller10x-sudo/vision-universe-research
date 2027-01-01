/* =========================================================================
   VISION UNIVERSE — discover/ui/overview.js       Aktienseite „Überblick“ (D09)

   Redesign 2027 (docs/design/redesign-2027, Folie D09, Mockup d09-a):
   unter Kopf und Chart die Abschnitte in dieser Reihenfolge –
   In einem Satz · Zeitachse · Jahresspanne · Auf einen Blick (drei Urteile) ·
   Was macht <Firma>? · Wie sich das Geschäft entwickelt hat · Wie gesund ist
   die Firma? · Ist <Firma> teuer? · Was dafür spricht, was dagegen ·
   In welchen Indizes? · Platz in Ranglisten · Ähnliche Aktien · Gleiches
   Thema · Günstiger bewertet · Mehr in anderen Welten.

   Nur Darstellung: alle Werte kommen aus der Detaildatei der Aktie
   (discover/data/stocks/<U>/<T>.json) und den Einordnungs-Engines. Fehlt
   ein Wert, entfällt der Abschnitt oder sagt, was fehlt (Regel 7).
   Bausteine: assets/vu-ui.js (VUUI), Chart C06: assets/vu-chart.js.
   ========================================================================= */
(function (global) {
  "use strict";
  var D = global.VUDiscover = global.VUDiscover || {};

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return isNum(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }) : "–"; }
  function pct(v, d) { return isNum(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), d) + " %" : "–"; }
  /** Beträge in Dollar wie die SEC-Quelle (D09 „Entfällt“), formatiert über den zentralen Formatter
      (quant/engines/fx/money-format.js); ohne ihn nur die Zahl, nie ein fest verdrahtetes Zeichen. */
  function usd(v, cur) {
    if (!isNum(v)) return "–";
    var F = global.VUFx && global.VUFx.Format;
    return F && F.formatCompact ? F.formatCompact(v, cur || "USD", { numberLocale: "de-DE" }) : num(v, 0);
  }
  /* Europa (Owner 19.12.2026): Beträge in der Berichtswährung der Fundamentaldaten, sonst in der Börsenwährung. Auch US-gelistete
     Firmen berichten in anderer Währung (TSMC TWD, Novo Nordisk DKK): die Einheit der Umsatzreihe; Kurs und Börsenwert bleiben in Dollar. */
  function cur(d) {
    var f = (d && d.fundamentals) || {}, g = (d && d.geschaeftszahlen) || {};
    return d && d.region === "EUROPE" ? f.currency || d.currency || "EUR" : (f.units && f.units.revenue) || g.berichtswaehrung || "USD";
  }
  /* „in 12 Monaten“ nur, wenn es zwölf Monate sind; bei Jahreswerten das Geschäftsjahr. */
  function zeitraum(g) { return g.basis === "FY" ? " im GJ" + (g.zeitraum && g.zeitraum.fy ? " " + g.zeitraum.fy : "") : " in 12 Monaten"; }
  function kursCur(d) { return d && d.region === "EUROPE" ? cur(d) : "USD"; }
  /* Börsenwert (Europa 20.12.2026): steht in der Kurswährung (marketCap.currency, z. B. GBP bei AstraZeneca mit Bericht in USD),
     angezeigt in Euro, wenn der Kurs des Stichtags vorliegt; sonst in der Kurswährung. US: wie bisher. */
  function boersenwert(mc, d) {
    var L = global.VUFx && global.VUFx.layer, from = mc.currency || kursCur(d), when = (d.fundamentals && d.fundamentals.asOf) || d.asOf || null;
    if (d && d.region === "EUROPE" && L && L.money && when && from !== "EUR") {
      var m = L.money(mc.value, from, when, "MARKET_PRICE", { displayCurrency: "EUR" });
      if (m && m.conversionAvailable && m.display && isNum(m.display.value)) return usd(m.display.value, "EUR");
    }
    return usd(mc.value, from);
  }
  /* Zeichen der Währung aus dem zentralen Formatter (kein fest verdrahtetes Symbol); ohne ihn der Code. */
  function sym(d, kurs) {
    var c = kurs ? kursCur(d) : cur(d), F = global.VUFx && global.VUFx.Format;
    var t = F && F.formatPrice ? String(F.formatPrice(1, c, { numberLocale: "de-DE" }) || "").replace(/[\d.,\s\u00a0-]/g, "") : "";
    return t || c;
  }
  function U() { return global.VUUI; }
  function frag(html) { var t = document.createElement("template"); t.innerHTML = html; return t.content; }
  function section(id, title, inner, link) {
    return '<section class="dv3-sec" data-sec="' + id + '">' + U().sect(title, link ? { href: link.href, link: link.text } : null) + inner + "</section>";
  }
  var KLEIN = { im: 1, in: 1, und: 1, mit: 1, von: 1, der: 1, die: 1, das: 1, "für": 1, am: 1, an: 1, auf: 1, zum: 1, zur: 1 };
  var GROSS = { nasdaq: "NASDAQ", ki: "KI", etf: "ETF", us: "US", usa: "USA", "s&p": "S&P", it: "IT", ai: "AI" };
  /** Titel der Reihen (in Daten GROSS) lesbar: „STÄRKSTE AKTIEN IM NASDAQ-100“ → „Stärkste Aktien im NASDAQ-100“. */
  function titleCase(s) {
    return String(s || "").toLocaleLowerCase("de-DE").split(/(\s+)/).map(function (w, i) {
      if (/^\s+$/.test(w)) return w;
      var core = w.replace(/[^\p{L}&]+.*$/u, "");
      if (GROSS[core]) return GROSS[core] + w.slice(core.length);
      if (i && KLEIN[w]) return w;
      return w.charAt(0).toLocaleUpperCase("de-DE") + w.slice(1);
    }).join("");
  }
  function pctFromRatio(r, d) { return isNum(r) ? pct(r * 100, d) : "–"; }

  /* ------------------------------------------------------------ Abschnitte */
  /** In einem Satz: plain.story + Klartext-Zahl + plain.zusatz */
  function satz(d) {
    var p = d.plain;
    if (!p || !p.story) return "";
    var z = p.zahl || {}, roh = isNum(z.roh) ? z.roh : null;
    var big = z.wert ? '<span class="dv3-big' + (roh != null && roh < 0 ? " is-down" : roh === 0 ? " is-flat" : "") + '"><span aria-hidden="true">' + (roh != null && roh < 0 ? "▼" : roh === 0 ? "◆" : "▲") + "</span> " + esc(z.wert) + "</span>" : "";
    return '<div class="vu-box dv3-satz"><div class="vu-ltag">In einem Satz</div><p class="dv3-satz-t">' + esc(p.story) + "</p>" +
      (big ? '<div class="dv3-satz-z">' + big + '<span class="vu-mu vu-sm">' + esc([z.label, p.zusatz].filter(Boolean).join(" · ")) + "</span></div>" : "") + "</div>";
  }
  /** Zeitachse 1M/3M/6M/12M als Pillen */
  function zeitachse(d) {
    var z = (d.zeitachse || []).filter(function (x) { return x && isNum(x.roh); });
    if (!z.length) return "";
    return section("zeitachse", "Zeitachse", '<div class="vu-grid">' + z.map(function (x) {
      return '<div class="vu-box dv3-zeit"><span class="vu-sm"><b>' + esc(x.label) + "</b></span>" + U().chg(x.roh * 100, { digits: 1 }) + "</div>";
    }).join("") + "</div>" + (d.region === "EUROPE" ? '<p class="vu-xs vu-mu" data-zeitachse-def style="margin-top:8px">Letzter Schluss' + standBis(d) + " gegen den Schluss einen, drei, sechs und zwölf Kalendermonate davor; liegt am Stichtag eine Datenlücke, zählt der nächste echte Schluss innerhalb von 7 Tagen. Nichts wird aufgefüllt.</p>" : '<p class="vu-xs vu-mu" data-zeitachse-def style="margin-top:8px">Feste Fenster in Handelstagen (21, 63, 126 und 252)' + standBis(d) +
      ". Der Kurschart oben misst „1 Jahr“ ab dem Kalendertag vor einem Jahr; die beiden Jahreswerte können deshalb leicht voneinander abweichen.</p>"));
  }
  /* Prüfung 29.11.2026: Kopf („1 Jahr · seit …“, Kalenderjahr der Kursreihe) und Kapitel („in 12 Monaten“, Kennzahl return12M über
     252 Handelstage) nannten zwei Jahreswerte ohne Erklärung. Keine Zahl wird neu gerechnet; beide Angaben nennen jetzt ihre Definition. */
  function standBis(d) { var a = String(d.asOf || ""); return /^\d{4}-\d\d-\d\d/.test(a) ? " bis " + a.slice(8, 10) + "." + a.slice(5, 7) + "." : ""; }
  /** Jahresspanne: Balken mit Punkt, Abstand zu Tief und Hoch, Satz */
  function spanne(d) {
    var j = d.jahresspanne, m = d.metrics || {};
    if (!j || !isNum(j.position)) return "";
    var p = Math.max(0, Math.min(1, j.position)) * 100;
    var price = d.price && isNum(d.price.value) ? d.price.value : null;
    return section("spanne", "Jahresspanne", '<div class="vu-box dv3-spanne"><div class="dv3-spanne-bar" role="img" aria-label="Position in der Jahresspanne: ' + num(p, 0) + ' %"><i style="width:' + p.toFixed(1) + '%"></i><b style="left:' + p.toFixed(1) + '%"></b></div>' +
      '<div class="dv3-spanne-l"><span><span class="vu-mu">Tief</span><br><b>' + esc((j.ueberTief || pctFromRatio(m.distanceTo52wLow, 0)) + " darüber") + "</b></span>" +
      '<span style="text-align:center"><span class="vu-mu">Heute</span><br><b>' + (price != null ? esc(U().money(price, "USD")) : "–") + "</b></span>" +
      '<span style="text-align:right"><span class="vu-mu">Hoch</span><br><b>' + esc((j.zumHoch || pctFromRatio(m.distanceTo52wHigh, 1)) + " darunter") + "</b></span></div>" +
      (j.satz ? '<p class="vu-sm" style="margin:10px 0 0">' + esc(j.satz) + "</p>" : "") + "</div>");
  }
  var GRADE = { "Sehr stark": "strong", "Stark": "strong", "Sehr solide": "strong", "Solide": "mid", "Mittel": "mid", "Flach": "weak", "Schwach": "weak", "Rückläufig": "weak", "Angespannt": "weak" };
  function gradeKind(g) { return GRADE[g] || "mid"; }
  /* N6: Erfahrungsstufe aus dem ersten Start bzw. Konto (willkommen/start/prefs.js, localStorage "vu-start-v1".mode). */
  function mode() { try { var o = JSON.parse(localStorage.getItem("vu-start-v1") || "{}"); return o && (o.mode === "pro" || o.mode === "advanced") ? o.mode : "beginner"; } catch (e) { return "beginner"; } }
  /** Bewertung gegen den Marktmedian (fundamentals.valuation.relative.stufe; Regel steht in valuation.context.rule). */
  function bewertungsUrteil(v) {
    var r = v && v.relative;
    if (!r || !r.stufe) return null;
    if (r.stufe === "hoch") return ["weak", "Teurer als der Markt"];
    if (r.stufe === "niedrig" || r.stufe === "guenstig") return ["strong", "Günstiger als der Markt"];
    return ["mid", "Wie der Markt"];
  }
  /** Kurs: Bewegung eines Monats (Darstellungsregel D09: ab +5 % stärker, ab −5 % schwächer, sonst seitwärts). */
  function kursUrteil(r1m) {
    if (!isNum(r1m)) return null;
    if (r1m >= 0.05) return ["strong", "Etwas stärker"];
    if (r1m <= -0.05) return ["weak", "Etwas schwächer"];
    return ["mid", "Seitwärts"];
  }
  /* Urteil „Geschäft“ = Urteil der Fundamental-Seite („Das Geschäft in einem Satz“, fundamental/app.js#business; Abschrift wie
     VUStockSheet.model.businessVerdict): zwei Stufen der Discover-Fundamentaldaten (Wachstum, Profitabilität), es zählt die
     schwächere. Klickentwurf 17.11.2026: Discover-Seite, /aktie und Fundamental sagen dasselbe Wort (TTWO: „Negativ“, nicht
     „Stark“). Nur Lesart der vorhandenen Stufen, kein Modell geändert; discover/tests/overview.test.mjs (OV15) hält die Abschrift gleich. */
  var F_GRADE = { "Sehr stark": "strong", "Stark": "strong", "Sehr solide": "strong", "Solide": "mid", "Flach": "mid", "Knapp": "mid", "Belastet": "mid", "Rückläufig": "weak", "Negativ": "weak", "Angespannt": "weak" };
  var F_GROW = { "Sehr stark": "Wächst stark", "Stark": "Wächst", "Solide": "Wächst langsam", "Flach": "Wächst kaum", "Rückläufig": "Schrumpft" };
  var F_PROF = { "Sehr stark": "verdient sehr gut", "Stark": "verdient gut", "Solide": "verdient solide", "Knapp": "verdient knapp", "Negativ": "macht Verlust" };
  function businessVerdict(d) {
    var h = d && d.fundamentals && d.fundamentals.health;
    if (!h || !h.available || !Array.isArray(h.categories)) return null;
    var by = {}; h.categories.forEach(function (c) { if (c && c.id) by[c.id] = c; });
    var g = by.growth, p = by.profitability;
    if (!g || !p || !F_GROW[g.grade] || !F_PROF[p.grade]) return null;
    var rank = { strong: 2, mid: 1, weak: 0 }, kg = F_GRADE[g.grade], kp = F_GRADE[p.grade], worse = rank[kg] <= rank[kp] ? g : p;
    /* Die Stufe der Marge gilt für das letzte Geschäftsjahr. Haben die jüngsten zwölf Monate das andere Vorzeichen, sagt der Satz beides
       mit Zeitraum („machte im Geschäftsjahr 2025 Verlust, zuletzt mit Gewinn“); die Stufe bleibt. */
    var z = d.geschaeftszahlen, prof = F_PROF[p.grade], jahr = (p.evidence && p.evidence.periodEnd && p.evidence.periodEnd.fy) || d.fundamentals.latestFiscalYear;
    if (z && z.status === "CALCULATED" && z.basis === "TTM" && typeof z.marge === "number" && typeof p.value === "number" && z.marge * p.value < 0)
      prof = prof.replace(/^(?:verdient|macht) /, function (w) { return w.trim() + "e im " + (jahr ? "Geschäftsjahr " + jahr : "letzten Geschäftsjahr") + " "; }) + ", zuletzt mit " + (z.marge > 0 ? "Gewinn" : "Verlust");
    return { text: F_GROW[g.grade] + " und " + prof, kind: F_GRADE[worse.grade], label: worse.grade };
  }
  /* Das Wort („Wächst“) stammt aus dem Schnitt über mehrere Jahre, die jüngste Veränderung steht getrennt daneben. */
  function wachstumsSatz(c, h, g) {
    var y = h && h.years, lang = c && isNum(c.value) && y > 1 ? "Umsatz " + pctFromRatio(c.value, 0) + " pro Jahr über " + y + " Jahre" : "", neu = isNum(g.umsatzWachstum) ? pctFromRatio(g.umsatzWachstum, 0) + zeitraum(g) : "";
    return lang || neu ? " · " + (lang ? lang + (neu ? ", zuletzt " + neu : "") : "Umsatz " + neu) : "";
  }
  /** Auf einen Blick: drei Urteile Geschäft / Bewertung / Kurs (tippbar → Perspektive Zahlen bzw. Chart). */
  function blick(d) {
    var f = d.fundamentals || {}, g = d.geschaeftszahlen || {}, rows = [], t = encodeURIComponent(d.symbol);
    var growth = f.health && (f.health.categories || []).filter(function (c) { return c.id === "growth"; })[0];
    var bz = businessVerdict(d);
    if (bz) rows.push(["fundamental", "Geschäft", bz.kind, bz.label, bz.text + wachstumsSatz(growth, f.health.horizon, g), "/fundamental/#/" + t]);
    else if (growth) rows.push(["fundamental", "Geschäft", gradeKind(growth.grade), growth.grade, isNum(g.umsatzWachstum) ? "Umsatz " + pctFromRatio(g.umsatzWachstum, 0) + zeitraum(g) : growth.detail, "/fundamental/#/" + t]);
    var b = bewertungsUrteil(f.valuation);
    if (b) rows.push(["fundamental", "Bewertung", b[0], b[1], "KGV " + num(f.valuation.pe && f.valuation.pe.value, 1) + " · Markt " + num(f.valuation.relative.peMedian, 1), "/fundamental/#/" + t]);
    var k = kursUrteil(d.metrics && d.metrics.return1M);
    if (k) rows.push(["technical", "Kurs", k[0], k[1], pctFromRatio(d.metrics.return1M, 1) + " in 1 Monat", "/technical/#/chart/" + t]);
    if (!rows.length) return "";
    /* N6 Profi (sys-profi): alle sechs Perspektiven als Kacheln. Urteile nur, wo Discover die Daten schon hat (Zahlen, Chart);
       die übrigen Kacheln führen in ihre Welt, ohne ein Urteil zu erfinden (Discover-Budget: keine Zusatzanfragen). */
    if (mode() === "pro") {
      var byW = {}; rows.forEach(function (r) { if (!byW[r[0]]) byW[r[0]] = r; });
      var o = { universe: "US_REAL" }, P = [["fundamental", "Zahlen"], ["quant", "Faktoren"], ["technical", "Chart"], ["supertrader", "Methoden"], ["elliott", "Wellen"], ["hedgefonds", "Investoren"]];
      return section("blick", "Alle Perspektiven", '<div class="vu-grid dv3-pgrid">' + P.map(function (p) {
        var r = byW[p[0]];
        return '<a class="vu-box dv3-ptile" href="' + esc(U().perspectiveHref(p[0], d.symbol, o)) + '"><span class="dv3-ptile-h">' + U().hud(p[0], 28, 8) + "<b>" + esc(p[1]) + "</b></span>" +
          (r ? U().verdict(r[2], r[3]) + '<span class="vu-xs vu-mu dv3-ptile-s">' + esc(r[4]) + "</span>" : '<span class="vu-xs vu-mu dv3-ptile-s">Perspektive öffnen ›</span>') + "</a>";
      }).join("") + "</div>");
    }
    return section("blick", "Auf einen Blick", '<div class="vu-stack">' + rows.map(function (r) {
      return '<a class="vu-box dv3-blick" href="' + esc(r[5]) + '">' + U().hud(r[0], 36, 10) + '<span class="dv3-blick-t"><b>' + esc(r[1]) + '</b><span class="vu-xs vu-mu">' + esc(r[4]) + "</span></span>" + U().verdict(r[2], r[3]) + "</a>";
    }).join("") + "</div>");
  }
  /** Was macht <Firma>? Ein Satz, Sektor, Börse, Aktienzahl, Themen-Chips */
  function firma(d, universe) {
    var f = d.fundamentals || {}, shares = f.valuation && f.valuation.marketCap && f.valuation.marketCap.shares;
    /* Prüfung 29.11.2026: Börse lesbar (core/exchanges.js#label, „Xetra“ statt „XETR“); ohne Beschreibung sagt die Karte das. */
    var EX = global.VUCore && global.VUCore.Exchanges, exchange = d.exchange && EX && EX.label ? EX.label(d.exchange) : d.exchange;
    var meta = [d.sector, exchange ? (d.sector ? exchange : "Börse: " + exchange) : null, isNum(shares) ? num(shares / 1e9, 1) + " Mrd. Aktien" : null].filter(Boolean).join(" · ");
    var chips = (d.themes || []).slice(0, 8).map(function (th, i) {
      var erw = th.tier === "erweitert"; /* erweiterter Kreis: Bezug in der Geschäftsbeschreibung, nicht tragend */
      return '<a class="vu-chip' + (i || erw ? "" : " vu-chip--lime") + '"' + (erw ? ' title="Erweiterter Kreis: Das Thema steht in der Geschäftsbeschreibung, trägt das Geschäft aber nicht."' : "") + ' href="#/c/' + esc(universe) + "/" + esc(th.rowId) + '">' + esc(titleCase(th.title)) + "</a>";
    }).join("");
    var text = d.description || d.was;
    if (!text && !meta) return "";
    /* Europa ohne Beschreibung, Sektor und Themen: kein grauer Platzhalter, das Kapitel fällt weg (wie US ohne Daten). */
    if (d.region === "EUROPE" && !text && !chips && !d.sector) return "";
    return section("firma", "Was macht " + (d.companyName || d.symbol) + "?", '<div class="vu-box dv3-firma">' + (text ? '<p class="dv3-firma-t">' + esc(text) + "</p>" : chips || d.sector ? "" : '<p class="dv3-firma-t vu-mu" data-keine-beschreibung>Für diesen Titel ist keine Beschreibung hinterlegt.</p>') + (meta ? '<div class="vu-xs vu-mu" style="font-weight:700;margin-top:6px">' + esc(meta) + "</div>" : "") +
      (chips ? '<div class="dv3-chips">' + chips + "</div>" : "") + "</div>");
  }
  /** Wie sich das Geschäft entwickelt hat: Reiter Umsatz/Gewinn/Cashflow, Von → Bis, Balken, Kernsatz, „?“ GJ, Aussagen */
  var TRACKS = [["revenue", "Umsatz"], ["net_income", "Gewinn"], ["free_cash_flow", "Cashflow"]];
  function geschaeft(d) {
    var f = d.fundamentals || {}, j = f.journey;
    if (!j || !j.available || !j.tracks) return "";
    var have = TRACKS.filter(function (t) { return (j.tracks[t[0]] || []).filter(function (x) { return isNum(x.v); }).length >= 2; });
    if (!have.length) return "";
    var st = (f.story && f.story.statements || []).map(function (s) { return s.text; }).filter(Boolean);
    var html = '<div class="dv3-gesch" data-track="' + have[0][0] + '">' + U().seg(have.map(function (t) { return { id: t[0], label: t[1] }; }), have[0][0], { label: "Kennzahl" }) +
      '<div class="dv3-gesch-body"></div>' +
      (st[0] ? '<div class="vu-box vu-box--lime dv3-kern"><b>' + esc(st[0]) + "</b></div>" : "") +
      (st.length > 1 ? '<ul class="dv3-checks">' + st.slice(1, 4).map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") + "</ul>" : "") +
      '<div style="margin-top:10px">' + U().help("GJ = Geschäftsjahr. Es endet je Firma in einem anderen Monat; die Zahlen stammen aus den Geschäftsberichten.") + "</div></div>";
    return section("geschaeft", "Wie sich das Geschäft entwickelt hat", html);
  }
  function geschaeftZeichnen(host, d, track) {
    var pts = ((d.fundamentals.journey.tracks || {})[track] || []).filter(function (x) { return isNum(x.v); }).slice(-12);
    var body = host.querySelector(".dv3-gesch-body");
    if (!body || pts.length < 2) return;
    var a = pts[0], b = pts[pts.length - 1];
    body.innerHTML = '<div class="dv3-vonbis"><div><div class="vu-xs vu-mu"><b>GJ ' + esc(a.fy) + '</b></div><div class="dv3-von">' + esc(usd(a.v, cur(d))) + '</div></div><span aria-hidden="true">›</span><div><div class="vu-xs vu-mu"><b>GJ ' + esc(b.fy) + '</b></div><div class="dv3-bis">' + esc(usd(b.v, cur(d))) + "</div></div></div>" +
      '<div style="margin-top:12px">' + U().bars(pts.map(function (p) { return [String(p.fy), p.v]; }), { height: 130, label: "Werte je Geschäftsjahr" }) + "</div>";
  }
  /** Wie gesund ist die Firma? 4 Kategorien mit Frage, Urteil, Beleg */
  var FRAGE = { growth: "Wächst sie?", profitability: "Verdient sie gut?", cashflow: "Bleibt Geld übrig?", balance: "Ist die Bilanz solide?" };
  var NAME = { growth: "Wachstum", profitability: "Profitabilität", cashflow: "Cashflow", balance: "Bilanz" };
  function gesundheit(d) {
    var h = d.fundamentals && d.fundamentals.health;
    if (!h || !h.available || !(h.categories || []).length) return "";
    var nm = (h.categories || []).filter(function (c) { return c.id === "profitability"; })[0];
    return section("gesund", "Wie gesund ist die Firma?", '<div class="vu-grid">' + h.categories.map(function (c) {
      return '<div class="vu-box dv3-gesund"><div class="vu-xs vu-mu"><b>' + esc(FRAGE[c.id] || c.label) + "</b></div><b>" + esc(NAME[c.id] || c.label) + '</b><div style="margin-top:8px">' + U().verdict(gradeKind(c.grade), c.grade) + '</div><div class="vu-xs" style="margin-top:8px;font-weight:700">' + esc(String(c.detail || "").replace(/Geschaeftsjahr/g, "Geschäftsjahr").replace(/Geschaeftsjahresende/g, "Geschäftsjahresende")) + "</div></div>";
    }).join("") + "</div>" + (nm && isNum(nm.value) ? '<div style="margin-top:10px">' + U().help("Nettomarge " + num(nm.value * 100, 1) + " %: Von 100 " + sym(d) + " Umsatz bleiben " + num(nm.value * 100, 2) + " " + sym(d) + " Gewinn übrig.") + "</div>" : ""));
  }
  /** Ist <Firma> teuer? KGV gegen den Marktmedian, Urteil, „?“, vier Kacheln */
  function teuer(d) {
    var v = d.fundamentals && d.fundamentals.valuation;
    if (!v || !v.available || !v.pe || !isNum(v.pe.value)) return "";
    var pe = v.pe.value, med = v.relative && v.relative.peMedian, u = bewertungsUrteil(v) || ["none", "Keine Aussage"];
    var mx = Math.max(pe, isNum(med) ? med : 0) || 1;
    var ctx = v.context || {};
    var tiles = [
      U().tile("Börsenwert", v.marketCap && isNum(v.marketCap.value) ? boersenwert(v.marketCap, d) : "–", "Kurs × Aktien"),
      U().tile("Kurs-Umsatz (KUV)", v.ps && isNum(v.ps.value) ? num(v.ps.value, 1) : "–", isNum(ctx.psMedian) ? "Markt: " + num(ctx.psMedian, 1) : ""),
      U().tile("Gewinnrendite", pe > 0 ? num(100 / pe, 1) + " %" : "–", "1 / KGV"),
      U().tile("Free-Cashflow-Rendite", v.fcfYield && isNum(v.fcfYield.value) ? num(v.fcfYield.value * 100, 1) + " %" : "–", "Cash je 100 " + sym(d, true) + " Börsenwert")
    ];
    var name = d.companyName || d.symbol;
    return '<section class="dv3-sec dv2-stock-valuation" data-sec="teuer">' + U().sect("Ist " + name + " teuer?") +
      '<div class="vu-box dv3-teuer"><div class="dv3-teuer-h"><b>Kurs-Gewinn-Verhältnis</b>' + U().verdict(u[0], u[1]) + "</div>" +
      '<div class="dv3-kgv"><span>' + esc(name) + '</span><div class="vu-meter"><i style="--v:' + (pe / mx * 100).toFixed(0) + '"></i></div><span class="vu-num">' + num(pe, 1) + "</span>" +
      (isNum(med) ? '<span class="vu-mu">Markt</span><div class="vu-meter dv3-markt"><i style="--v:' + (med / mx * 100).toFixed(0) + '"></i></div><span class="vu-num vu-mu">' + num(med, 1) + "</span>" : "") + "</div>" +
      '<div style="margin-top:12px">' + U().help("KGV " + num(pe, 1) + ": Du zahlst " + num(pe, 2) + " " + sym(d, true) + " für 1 " + sym(d, true) + " Jahresgewinn. Höher heißt: Im Kurs steckt mehr Erwartung.") + "</div></div>" +
      '<div class="vu-grid dv2-valuation-components" style="margin-top:10px">' + tiles.join("") + "</div></section>";
  }
  /** Was dafür spricht, was dagegen (Einordnung, 3 + 2) */
  function waageZeilen(d) {
    if (!D.Einordnung || !D.Einordnung.waage) return null;
    var w = D.Einordnung.waage(d), DF = D.DetailFundamentals;
    if (DF && DF.waageZeilen) {
      var extra = DF.waageZeilen(d), ids = {};
      w.dafuer.concat(w.beachten).forEach(function (e) { ids[e.id] = true; });
      extra.dafuer.forEach(function (e) { if (!ids[e.id]) w.dafuer.push(e); });
      extra.beachten.forEach(function (e) { if (!ids[e.id]) w.beachten.push(e); });
    }
    return { w: w, rows: w.dafuer.slice(0, 3).map(function (e) { return ["+", e]; }).concat(w.beachten.slice(0, 2).map(function (e) { return ["−", e]; })) };
  }
  /** Stärken und Schwächen laut Kennzahlen (Einordnung, 3 + 2; Wortwahl nach docs/legal/WORTWAHL.md) */
  function waage(d) {
    var z = waageZeilen(d); if (!z || !z.rows.length) return "";
    var w = z.w, rows = z.rows;
    return section("waage", "Stärken und Schwächen laut Kennzahlen", '<div class="vu-box dv3-liste">' + rows.map(function (r) {
      return '<div class="dv3-waage"><span class="dv3-mark' + (r[0] === "+" ? "" : " is-minus") + '" aria-label="' + (r[0] === "+" ? "Stärke" : "Schwäche") + '">' + r[0] + "</span><div><b class=\"vu-sm\">" + esc(r[1].text) + "</b>" + (r[1].beleg ? '<span class="vu-xs vu-mu">' + esc(r[1].beleg) + "</span>" : "") + "</div></div>";
    }).join("") + "</div>" + (w.hinweis ? '<p class="vu-xs vu-mu" style="margin:8px 0 0">' + esc(w.hinweis) + "</p>" : ""));
  }
  /** In welchen Indizes? Gewicht als Balken */
  function indizes(d) {
    var ix = d.indexMemberships || [];
    if (!ix.length) return "";
    var mx = Math.max.apply(null, ix.map(function (x) { return isNum(x.weight) ? x.weight : 0; }).concat([1]));
    var sp = ix.filter(function (x) { return isNum(x.weight); })[0];
    return section("indizes", "In welchen Indizes?", '<div class="vu-box dv3-liste">' + ix.map(function (x) {
      return '<div class="dv3-index"><div class="dv3-index-h vu-sm"><b>' + esc(x.indexName || x.shortLabel) + '</b><span class="' + (isNum(x.weight) ? "" : "vu-mu") + '"><b>' + (isNum(x.weight) ? "Gewicht " + num(x.weight, 2) + " %" : "Mitglied") + "</b></span></div>" +
        (isNum(x.weight) ? '<div class="vu-meter vu-meter--lime" style="height:7px;margin-top:7px"><i style="--v:' + (x.weight / mx * 100).toFixed(0) + '"></i></div>' : "") + "</div>";
    }).join("") + "</div>" + (sp ? '<div style="margin-top:10px">' + U().help("Gewicht " + num(sp.weight, 2) + " %: Von 100 € in einem " + (sp.shortLabel || sp.indexName) + "-Fonds stecken " + num(sp.weight, 2) + " € in " + (d.companyName || d.symbol) + ".") + "</div>" : ""));
  }
  /** Platz in Ranglisten (memberships, Rang von N) */
  function ranglisten(d, universe) {
    var m = (d.memberships || []).filter(function (x) { return isNum(x.rank) && isNum(x.of); });
    if (!m.length) return "";
    return section("ranglisten", "Platz in Ranglisten", '<div class="vu-stack" style="gap:6px">' + m.slice(0, 6).map(function (x) {
      return '<a class="dv3-rang" href="#/c/' + esc(universe) + "/" + esc(x.rowId) + '"><span class="vu-num">' + x.rank + '.</span><b class="vu-sm">' + esc(titleCase(x.title)) + '</b><span class="vu-xs vu-mu"><b>von ' + x.of + "</b></span></a>";
    }).join("") + "</div>");
  }
  /** Ähnliche Aktien, Gleiches Thema, Günstiger bewertet (je Regel als Satz) */
  function liste(d, key, title, universe) {
    var n = d.discoverNext && d.discoverNext[key];
    if (!n || !(n.cards || []).length) return "";
    var rows = n.cards.slice(0, 3).map(function (c) {
      var path = (c.performancePath || []).map(function (p) { return p.value; }).filter(isNum);
      return U().stockRow({ ticker: c.symbol, name: c.companyName, sub: c.was || c.sector, chart: path.length > 2 && global.VUChart ? global.VUChart.sparkline(path) : "", price: c.price && c.price.value, currency: "USD", changePct: c.changePercent && c.changePercent.value, href: "#/s/" + universe + "/" + encodeURIComponent(c.symbol) });
    }).join("");
    var t = key === "sameTheme" && n.title ? "Gleiches Thema: " + titleCase(n.title.replace(/^Gleiches Thema · /, "")) : title;
    return section(key, t, '<div class="dv3-rows">' + rows + "</div>" + (n.rule && !/thema-|themenliste/i.test(n.rule) ? '<div style="margin-top:6px">' + U().help(n.rule.charAt(0).toUpperCase() + n.rule.slice(1) + ".") + "</div>" : ""));
  }
  /** Mehr in anderen Welten (sechs Perspektiven) */
  function welten(d) {
    var t = d.symbol, P = [["technical", "Chart", "Trend, Zonen"], ["fundamental", "Zahlen", "Geschäftsberichte"], ["quant", "Faktoren", "6 Eigenschaften"], ["supertrader", "Methoden", "Regeln der Profis"], ["elliott", "Wellen", "Struktur"], ["hedgefonds", "Investoren", "13F-Daten"]];
    if (d.region === "EUROPE") return "";
    return section("welten", "Mehr zu " + (d.companyName || t) + " in anderen Welten", '<div class="vu-grid dv3-welten" style="--vu-cols:3">' + P.map(function (p) {
      return '<a class="vu-box dv3-welt" href="' + esc(U().perspectiveHref(p[0], t)) + '">' + U().hud(p[0], 30, 9) + "<b>" + esc(p[1]) + '</b><span class="vu-xs vu-mu">' + esc(p[2]) + "</span></a>";
    }).join("") + "</div>");
  }


  /* =====================================================================
     Konzept „Reihe für Reihe“, PR 5 (Folien AX01–AX05, Screens a-top, a-full,
     a-chapter, a-next): die Aktie als Titelseite. Unter Kopf und Chart:
     Etiketten · Story in drei Sätzen · 7 Kapitel (je ein Fenster, Inhalt der
     bisherigen Abschnitte unverändert) · Reihen der Aktie · Mehr wie … ·
     Gleiches Thema · Niedrigere Bewertung im Sektor. Kommt man aus einer Reihe
     (#/s/U/T?reihe=…), oben die Reihen-Leiste und am Ende die nächste Aktie.
     Nur für US-Aktien; Europa behält den bisherigen Überblick.
     ===================================================================== */
  /* Owner 15.11.2026: Kapitel öffnen als Fenster von unten (wie Fundamental, Hedgefonds, Elliott) statt an Ort und Stelle
     aufzuklappen. Es ist immer nur ein Kapitel offen; das Gedächtnis „offene Kapitel“ des Geräts entfällt. */
  var OPEN_KEY = "vu-discover-chapters-v1", SHEET_ID = "dv3-kapitel-fenster";
  try { global.localStorage && global.localStorage.removeItem(OPEN_KEY); } catch (e) { /* kein Speicher */ }
  function reiheAusAdresse() { var m = /[?&]reihe=([a-z0-9-]+)/.exec(String(global.location && global.location.hash || "")); return m ? m[1] : null; }
  function R() { return D.Reihen; }
  function rowName(id, fallback) { return R() ? R().title(id, fallback) : titleCase(fallback || id); }
  function rowLink(universe, id) { var T = D.Views && D.Views.Themes, t = T && T.byRow(id); return t ? T.href(t) : "#/c/" + universe + "/" + id; }
  function sortedMemberships(d) {
    return (d.memberships || []).filter(function (x) { return isNum(x.rank) && isNum(x.of) && x.rowId !== "sector-leaders"; })
      .sort(function (a, b) { return a.rank - b.rank || a.rank / a.of - b.rank / b.of; });
  }
  function themeOf(d) {
    var th = (d.themes || [])[0], T = D.Views && D.Views.Themes;
    if (!th) return null;
    var t = T && T.byRow(th.rowId);
    return { rowId: th.rowId, title: t ? t.title : titleCase(th.title), slug: t ? t.slug : null, href: t ? T.href(t) : null };
  }
  /** Platzierung (Klickentwurf 17.11.2026, ersetzt die Etiketten-Zeile): Ring = Lage des besten Platzes in seiner Reihe (Platz 1 = voll,
      dieselbe Rechnung wie die Balken unter „Steht in N Reihen“), Titel „Platz N · Reihe“, darunter Thema (wenn anders als die Reihe),
      Indizes mit Gewicht und „+N Reihen“. Die Karte führt in die Reihe. Ohne Platz bleiben Thema und Indizes als Zeile. */
  function etiketten(d, universe) {
    var m = sortedMemberships(d), th = themeOf(d), out = [], best = m[0];
    var row = best ? (th && th.rowId === best.rowId ? th.title : rowName(best.rowId, best.title)) : "";
    if (th && (!best || th.rowId !== best.rowId)) out.push(esc(th.title));
    (d.indexMemberships || []).forEach(function (x) {
      out.push(esc((x.shortLabel || x.indexName).replace("NASDAQ-100", "Nasdaq-100").replace("Dow Jones Industrial Average", "Dow") + (isNum(x.weight) ? " · " + num(x.weight, 1) + " %" : "")));
    });
    if (m.length > 1) out.push("+" + (m.length - 1) + (m.length === 2 ? " Reihe" : " Reihen"));
    if (!best) return out.length ? '<p class="dv3-platz-sub dv3-platz-solo">' + out.join(" · ") + "</p>" : "";
    var p = Math.max(4, Math.round((1 - (best.rank - 1) / Math.max(1, best.of)) * 100));
    return '<a class="dv3-platz" href="' + esc(rowLink(universe, best.rowId)) + '">' + U().ring(p, { size: 76, stroke: 9, text: best.rank + ".", label: "Platz " + best.rank + " von " + num(best.of, 0) + ", Lage in der Reihe" }) +
      '<span class="dv3-platz-t"><span class="vu-ltag">Platzierung</span><b>Platz ' + best.rank + " · " + esc(row) + "</b>" + (out.length ? '<span class="dv3-platz-sub">' + out.join(" · ") + "</span>" : "") + "</span></a>";
  }
  /** Kurs gegen das Jahreshoch: ab −20 % schwächer, bis −5 % nah am Hoch, dazwischen mittel. */
  function hochUrteil(dist) {
    if (!isNum(dist)) return null;
    if (dist <= -0.20) return ["weak", "Schwächer"];
    if (dist >= -0.05) return ["strong", "Nah am Hoch"];
    return ["mid", "Dazwischen"];
  }
  /* Grafiken der Story-Kacheln (App-Konzept 2): nur Werte, die die Aktiendatei trägt. */
  function grafikUmsatz(d) {
    var r = revenue(d).slice(-10), mx = Math.max.apply(null, r.map(function (x) { return x.v; }).concat([1]));
    return r.length < 2 ? "" : '<span class="dv3-sg dv3-sg--bars" aria-hidden="true">' + r.map(function (x) { return '<i style="height:' + Math.max(4, Math.round(Math.max(0, x.v) / mx * 100)) + '%"></i>'; }).join("") + "</span>";
  }
  function grafikSpanne(d) {
    var j = d.jahresspanne;
    if (!j || !isNum(j.position)) return "";
    var p = Math.round(Math.max(0, Math.min(1, j.position)) * 100);
    return '<span class="dv3-sg dv3-sg--range" aria-hidden="true"><span class="dv3-sg-bar"><i style="width:' + p + '%"></i><b style="left:' + p + '%"></b></span><span class="dv3-sg-l"><span>Tief</span><span>Hoch</span></span></span>';
  }
  function grafikKgv(d) {
    var v = d.fundamentals && d.fundamentals.valuation, pe = v && v.pe && v.pe.value, med = v && v.relative && v.relative.peMedian;
    if (!isNum(pe)) return "";
    var mx = Math.max(pe, isNum(med) ? med : 0) || 1, row = function (l, x, cls) { return '<span class="dv3-sg-row' + cls + '"><span>' + esc(l) + '</span><i><i style="width:' + Math.max(3, Math.round(x / mx * 100)) + '%"></i></i><b>' + num(x, 1) + "</b></span>"; };
    return '<span class="dv3-sg dv3-sg--pe" aria-hidden="true">' + row(d.symbol, pe, "") + (isNum(med) ? row("Markt", med, " is-markt") : "") + "</span>";
  }
  /** Die Story in drei Sätzen: Geschäft, Kurs, Bewertung – je ein Urteil, eine Grafik und ein Satz (ersetzt „In einem Satz“ und
      „Auf einen Blick“). App-Konzept 2 (Owner 14.11.2026): drei Kacheln in einer Schiene statt einer Textliste; ein Tipp
      öffnet das passende Kapitel darunter. */
  function story(d) {
    var f = d.fundamentals || {}, rows = [], m = d.metrics || {};
    var st = f.story && f.story.available && (f.story.statements || [])[0];
    var growth = f.health && (f.health.categories || []).filter(function (c) { return c.id === "growth"; })[0];
    /* Wort und Ton wie Fundamental (businessVerdict), dahinter Discovers Satz zur Umsatzentwicklung; ohne beide Stufen wie bisher die Wachstumsstufe. */
    var bz = businessVerdict(d), gt = [bz ? bz.text + "." : "", st && st.text || ""].filter(Boolean).join(" ");
    if (gt) rows.push(["fundamental", "Geschäft", gt, bz ? [bz.kind, bz.label] : growth ? [gradeKind(growth.grade), growth.grade] : null, "geschaeft", grafikUmsatz(d)]);
    var j = d.jahresspanne, k = hochUrteil(m.distanceTo52wHigh);
    if (j && j.zumHoch && k) rows.push(["technical", "Kurs", "Der Kurs liegt " + j.zumHoch.replace(/^[−-]/, "") + " unter dem Hoch der letzten 12 Monate.", k, "kurs", grafikSpanne(d)]);
    else if (d.plain && d.plain.story) rows.push(["technical", "Kurs", d.plain.story + ".", kursUrteil(m.return1M), "kurs", grafikSpanne(d)]);
    /* Europa: Vergleich mit dem DAX (ETF-Proxy, discover/engines/europe-detail.js#benchmarkComparison); US unverändert. */
    var kursZeile = rows.length && rows[rows.length - 1][1] === "Kurs" ? rows[rows.length - 1] : null;
    if (kursZeile && d.region === "EUROPE" && d.benchmark && isNum(m.relativeStrength12M))
      kursZeile[2] += " Gegenüber dem DAX " + pctFromRatio(Math.exp(m.relativeStrength12M) - 1, 1) + " in 12 Monaten" + (isNum(m.beta1Y) ? ", Beta " + num(m.beta1Y, 2) : "") + ".";
    var v = f.valuation, b = bewertungsUrteil(v);
    if (b && v.pe && isNum(v.pe.value)) {
      var med = v.relative.peMedian, txt = b[1] === "Wie der Markt" ? "etwa wie der Markt" : b[0] === "weak" ? "über dem Markt" : "unter dem Markt";
      rows.push(["quant", "Bewertung", "KGV " + num(v.pe.value, 1) + ", " + txt + (isNum(med) ? " (" + num(med, 1) + ")." : "."), b, "teuer", grafikKgv(d)]);
    }
    if (!rows.length) return "";
    return '<section class="dv3-story" aria-label="Die Story in drei Sätzen">' + U().sect("Die Story in drei Sätzen") + U().rail(rows.map(function (r) {
      return U().tap('<span class="dv3-st-h">' + U().hud(r[0], 26, 8) + '<span class="vu-ltag">' + esc(r[1]) + "</span></span>" +
        (r[3] ? '<b class="dv3-st-w" data-verdict="' + esc(r[3][0]) + '">' + esc(r[3][1]) + "</b>" : "") + r[5] + '<span class="dv3-st-p">' + esc(r[2]) + "</span>",
        { cls: "dv3-story-r", tone: r[3] && r[3][0] === "strong" ? "lime" : "", attrs: { "data-ch": r[4] } });
    }), { label: "Die Story in drei Sätzen", width: 244 }) + "</section>";
  }
  function revenue(d) { var j = d.fundamentals && d.fundamentals.journey; return j && j.tracks ? (j.tracks.revenue || []).filter(function (x) { return isNum(x.v); }) : []; }
  function healthCount(d) { var c = (d.fundamentals && d.fundamentals.health && d.fundamentals.health.categories) || []; return [c.filter(function (x) { return /^Sehr/.test(x.grade); }).length, c.length]; }
  function kapitelListe(d, universe) {
    var name = d.companyName || d.symbol, z = d.zeitachse || [], y = z.filter(function (x) { return x.key === "return12M"; })[0], j = d.jahresspanne;
    var r = revenue(d), last = r[r.length - 1], hc = healthCount(d), v = d.fundamentals && d.fundamentals.valuation, wz = waageZeilen(d);
    var plus = wz ? wz.rows.filter(function (x) { return x[0] === "+"; }).length : 0, minus = wz ? wz.rows.length - plus : 0;
    var ix = d.indexMemberships || [];
    return [
      ["kurs", "Kurs: Zeitachse und Jahresspanne", [y ? y.wert + " in 12 Monaten (" + (d.region === "EUROPE" ? "Schluss vor einem Jahr" : "252 Handelstage") + standBis(d) + ")" : null, j && j.zumHoch ? j.zumHoch.replace(/^[−-]/, "") + " unter dem Hoch" : null].filter(Boolean).join(" · "), null, zeitachse(d) + spanne(d)],
      ["firma", "Was macht " + name + "?", [d.was, (d.themes || []).length ? d.themes.length + (d.themes.length === 1 ? " Thema" : " Themen") : null].filter(Boolean).join(" · "), null, firma(d, universe)],
      ["geschaeft", "Wie sich das Geschäft entwickelt hat", last ? "Umsatz " + usd(last.v, cur(d)) + " im GJ " + last.fy : "", null, geschaeft(d)],
      ["gesund", "Wie gesund ist die Firma?", hc[1] ? hc[0] + " von " + hc[1] + " sehr stark" : "", null, gesundheit(d)],
      ["teuer", "Ist " + name + " teuer?", v && v.pe && isNum(v.pe.value) ? "KGV " + num(v.pe.value, 1) + (v.relative && isNum(v.relative.peMedian) ? " · Markt " + num(v.relative.peMedian, 1) : "") : "", null, teuer(d)],
      ["waage", "Stärken und Schwächen laut Kennzahlen", wz && wz.rows.length ? plus + (plus === 1 ? " Stärke" : " Stärken") + " · " + minus + (minus === 1 ? " Schwäche" : " Schwächen") : "", null, waage(d)],
      ["indizes", "In welchen Indizes?", ix.map(function (x) { return (x.shortLabel || x.indexName).replace("NASDAQ-100", "Nasdaq-100").replace("Dow Jones Industrial Average", "Dow") + (isNum(x.weight) ? " " + num(x.weight, 1) + " %" : ""); }).join(" · "), null, indizes(d)]
    ].filter(function (k) { return k[4]; });
  }
  function kapitel(ks) {
    if (!ks.length) return "";
    /* App-Konzept 2: der erklärende Satz steht hinter dem „?“ (ein Tipp), nicht mehr als Zeile unter der Überschrift. */
    return '<section class="dv3-sec dv3-kapitel" data-sec="kapitel">' + U().sect("Kapitel").replace("</h2>", " <span class=\"dv3-kn\">" + ks.length + "</span></h2>" + U().q(ks.length + " Kapitel, ein Tipp öffnet eines als Fenster. Zusammen das, was die Seite bisher untereinander zeigte.", "Kapitel")) +
      '<div class="dv3-eps">' + ks.map(function (k, i) {
        return '<button type="button" class="dv3-ep" data-ch="' + k[0] + '" aria-haspopup="dialog"><b class="dv3-ep-n">' + (i + 1) + '</b><span class="dv3-ep-t"><b>' + esc(k[1]) + "</b>" + (k[2] ? "<span>" + esc(k[2]) + "</span>" : "") + '</span><span class="dv3-ep-c" aria-hidden="true">' + U().glyph("next", 15) + "</span></button>";
      }).join("") + "</div></section>";
  }
  /** „{Name} steht in N Reihen“: Platz groß, Tipp öffnet die Reihe. */
  function reihen(d, universe) {
    var m = sortedMemberships(d), th = themeOf(d);
    if (!m.length) return "";
    return '<section class="dv3-sec" id="dv3-reihen" data-sec="reihen">' + U().sect("Steht in " + (m.length === 1 ? "einer Reihe" : m.length + " Reihen"), { href: "#/reihen" }) + '<p class="dv3-sub">Platz nach der Regel der Reihe. Tipp öffnet die Reihe.</p><div class="dv3-rail" role="list">' + m.map(function (x) {
      /* Balken: Lage des Platzes in der Reihe (Platz 1 = voll), aus rank und of der Aktiendatei. */
      return '<a class="dv3-rk2" role="listitem" href="' + esc(rowLink(universe, x.rowId)) + '"><span class="vu-num">' + x.rank + ".</span><b>" + esc(th && th.rowId === x.rowId ? th.title : rowName(x.rowId, x.title)) + '</b><span class="vu-xs vu-mu">von ' + num(x.of, 0) + '</span><span class="dv3-rk2-bar" aria-hidden="true"><i style="width:' + Math.max(4, Math.round((1 - (x.rank - 1) / Math.max(1, x.of)) * 100)) + '%"></i></span></a>';
    }).join("") + "</div></section>";
  }
  /** Schienen „Mehr wie …“, „Gleiches Thema“, „Niedrigere Bewertung im Sektor“ (aus discoverNext), Poster wie auf der Startseite. */
  /* Klickentwurf 17.11.2026: „Mehr wie <Kurzname>“ (Kurzname wie im Kopf, VUStockNavigator.shortName), „Gleiches Thema“ mit dem Thema
     in der Unterzeile; die Poster zeigen die Bewegung in 12 Monaten. */
  function kurz(d) { var N = global.VUStockNavigator, n = d.companyName || d.symbol; return N && N.shortName ? N.shortName(n) : n; }
  var NEXT = [["similar", function (d) { return "Mehr wie " + kurz(d); }, function () { return "Ähnlich in Kursverhalten, Wachstum, Marge und Bewertung · 12 Monate"; }],
    ["sameTheme", function () { return "Gleiches Thema"; }, function (d) { var th = themeOf(d); return (th ? th.title + " · " : "") + "12 Monate"; }],
    ["cheaperAlternatives", function () { return "Niedrigere Bewertung im Sektor"; }, null]];
  function schienen(d, universe) {
    return NEXT.map(function (x) {
      var n = d.discoverNext && d.discoverNext[x[0]];
      if (!n || !(n.cards || []).length) return "";
      var sub = x[2] != null ? x[2](d) : "KGV unter 80 % von " + (d.companyName || d.symbol) + ", Nettomarge mindestens 5 %.";
      return '<section class="dv3-sec dv3-next" data-next="' + x[0] + '">' + U().sect(x[1](d), x[0] === "sameTheme" && themeOf(d) ? { href: rowLink(universe, themeOf(d).rowId), link: alleN(themeOf(d).rowId) } : null) + (sub ? '<p class="dv3-sub">' + esc(sub) + "</p>" : "") + '<div class="dv3-rail dv3-posters" role="list"></div></section>';
    }).join("");
  }
  /** „Alle 41“: Trefferzahl der Reihe aus meta.rows (coverage.matched), sonst nur „Alle“. */
  function alleN(rowId) {
    var R = D.Reihen, n = R && R.available ? R.available(global.VUDiscoverMeta, "US_REAL")[rowId] : null;
    return isNum(n) ? "Alle " + num(n, 0) : "Alle";
  }
  function seriesFor(c) {
    var I = global.VUCore && global.VUCore.Identity;
    try { return I ? { status: "CALCULATED", path: "/quant/data/market/discover-series/" + I.securityIdForTicker(c.symbol) + ".json" } : null; } catch (e) { return null; }
  }
  function fillPosters(box, d, universe, ctx) {
    var UI = D.ReihenUI; if (!UI) return;
    box.querySelectorAll(".dv3-next").forEach(function (sec) {
      var n = d.discoverNext[sec.getAttribute("data-next")], rail = sec.querySelector(".dv3-posters");
      n.cards.slice(0, 8).forEach(function (c) { rail.appendChild(UI.poster(Object.assign({ priceSeries: seriesFor(c) }, c), ctx || { universeId: universe })); });
    });
  }
  /* ------------------------------------------------ Aus einer Reihe gekommen (a-next) */
  function herkunft(box, d, universe) {
    var id = reiheAusAdresse(), UI = D.ReihenUI;
    if (!id || !UI || !R()) return;
    UI.loadRow({ universeId: universe }, id).then(function (row) {
      if (!box.isConnected) return;
      var cards = row.cards || [], i = cards.map(function (c) { return c.symbol; }).indexOf(d.symbol), total = (row.coverage && row.coverage.matched) || cards.length;
      var prev = i > 0 ? cards[i - 1] : null, next = cards[i + 1] || (i < 0 ? cards[0] : null), title = R().title(id, row.title);
      var href = function (c) { return "#/s/" + universe + "/" + encodeURIComponent(c.symbol) + "?reihe=" + id; };
      var pos = i >= 0 ? (i + 1) + " von " + num(total, 0) : "";
      var bar = document.createElement("nav"); bar.className = "dv3-rowctx"; bar.setAttribute("aria-label", "Reihe " + title);
      bar.innerHTML = (prev ? '<a href="' + esc(href(prev)) + '" aria-label="Vorige Aktie: ' + esc(prev.companyName || prev.symbol) + '">' + U().glyph("back", 14) + "</a>" : '<span aria-hidden="true"></span>') +
        '<a class="dv3-rowctx-t" href="' + esc(rowLink(universe, id)) + '"><b>' + esc(title) + "</b></a><span class=\"dv3-rowctx-p\">" + esc(pos) + "</span>" +
        (next ? '<a href="' + esc(href(next)) + '" aria-label="Nächste Aktie: ' + esc(next.companyName || next.symbol) + '">' + U().glyph("next", 14) + "</a>" : '<span aria-hidden="true"></span>');
      /* Wie a-next: die Leiste steht über dem Aktienkopf und klebt beim Scrollen oben. */
      var page = box.closest(".dv2-stock") || box.parentNode, head = page && page.querySelector(".dv2-head");
      if (head) head.parentNode.insertBefore(bar, head); else box.insertBefore(bar, box.firstChild);
      if (!next) return;
      var npos = (i >= 0 ? i + 2 : 1) + " von " + num(total, 0);
      var end = document.createElement("section"); end.className = "dv3-endcard"; end.setAttribute("aria-label", "Nächste in der Reihe");
      end.innerHTML = '<p class="vu-ltag">Ende der Seite · Nächste in der Reihe</p><div class="dv3-endcard-b"><div class="dv3-endcard-p"></div><div class="dv3-endcard-t"><b>' + esc(next.companyName || next.symbol) + "</b><p>" + esc((next.hook && next.hook.text) || (next.plain && next.plain.story) || "") + "</p><span>" + esc(title + " · " + npos) + "</span></div></div>" +
        '<div class="dv3-endcard-a"><a class="vu-btn" href="' + esc(href(next)) + '">Nächste Aktie</a><a class="vu-btn vu-btn--line" href="' + esc(rowLink(universe, id)) + '">Zur Reihe</a></div><p class="dv3-endcard-h">Oder seitlich wischen: links zurück, rechts weiter.</p>';
      end.querySelector(".dv3-endcard-p").appendChild(UI.poster(next, { universeId: universe }, { row: id }));
      box.appendChild(end);
      /* Seitlich wischen: links zurück, rechts weiter. Nicht im Chart und nicht in Schienen (dort wischt man anderes). */
      var x0 = null, y0 = null;
      document.addEventListener("touchstart", function (e) { var t = e.target; x0 = (t.closest && t.closest(".dx-chapter--chart,.dv3-rail,.dr-rail,.vu-seg,.dv3-gesch")) ? null : e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
      document.addEventListener("touchend", function (e) {
        if (x0 == null || !box.isConnected) return;
        var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
        if (Math.abs(dx) < 90 || Math.abs(dy) > 50) return;
        if (dx < 0 && next) global.location.hash = href(next); else if (dx > 0 && prev) global.location.hash = href(prev);
      }, { passive: true });
    }).catch(function () {});
  }
  function geschaeftBinden(scope, d) {
    var g = scope.querySelector(".dv3-gesch");
    if (!g) return;
    geschaeftZeichnen(g, d, g.getAttribute("data-track"));
    g.addEventListener("click", function (e) {
      var b = e.target.closest && e.target.closest(".vu-seg button");
      if (!b) return;
      g.querySelectorAll(".vu-seg button").forEach(function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      geschaeftZeichnen(g, d, b.getAttribute("data-id"));
    });
  }
  function fensterZu() {
    var old = document.getElementById(SHEET_ID);
    if (!old) return;
    if (U() && U().closeSheet) U().closeSheet(old);
    old.remove();
  }
  /** Ein Kapitel als Fenster von unten: Titel des Kapitels, darunter der unveränderte Abschnitt. */
  function kapitelFenster(k, d) {
    fensterZu();
    var wrap = document.createElement("div");
    wrap.innerHTML = U().sheet(SHEET_ID, k[1], '<div class="vu-ui dv3-overview dv3-titel dv3-ep-body" data-ch="' + k[0] + '">' + k[4] + "</div>");
    var el = wrap.firstChild, body = el.querySelector(".dv3-ep-body");
    document.body.appendChild(el);
    geschaeftBinden(body, d);
    U().bindHelp(body);
    /* Ein Link im Kapitel (Thema, Index, Kennzahlen) führt weiter: das Fenster geht zu. */
    el.addEventListener("click", function (e) { if (e.target.closest && e.target.closest("a[href]")) fensterZu(); });
    el.addEventListener("vu-sheet-close", function () { el.remove(); });
    U().openSheet(el);
    el.querySelector(".vu-sheet-ui").scrollTop = 0;
    return el;
  }
  if (global.addEventListener) global.addEventListener("hashchange", fensterZu);
  function renderTitel(d, universe, opts) {
    var ks = kapitelListe(d, universe);
    var html = [etiketten(d, universe), story(d), kapitel(ks), reihen(d, universe), schienen(d, universe)].join("");
    var box = document.createElement("div");
    box.className = "vu-ui dv3-overview dv3-titel";
    box.appendChild(frag(html));
    fensterZu();
    /* Tipp auf ein Kapitel oder auf eine Story-Kachel öffnet das Kapitel als Fenster. */
    box.addEventListener("click", function (e) {
      var t = e.target.closest && e.target.closest(".dv3-ep[data-ch], .dv3-story-r[data-ch]");
      var k = t && ks.filter(function (x) { return x[0] === t.getAttribute("data-ch"); })[0];
      if (k) kapitelFenster(k, d);
    });
    /* Poster wie auf der Startseite, mit Herz (Merken), wenn die App einen Merkzettel mitgibt (ctx.watch). */
    fillPosters(box, d, universe, Object.assign({}, opts || {}, { universeId: universe }));
    herkunft(box, d, universe);
    U().bindHelp(box);
    return box;
  }
  /**
   * Abschnitte in root einsetzen (nach dem Chart). Gibt die Knoten zurück, damit detail.js sie einordnet.
   * Ohne VUUI (Skript nicht geladen) entfällt der Überblick; die bisherigen Kapitel bleiben dann sichtbar.
   */
  function render(d, opts) {
    if (!U() || !d) return null;
    var universe = (opts && opts.universeId) || d.universeId || "US_REAL";
    /* Europa (Owner 19.12.2026: „genauso wie NVIDIA, in jedem Bereich“): dieselbe Titelseite, sobald die Aktienseite die US-Form trägt
       (discover/engines/europe-detail.js). Abschnitte ohne Daten fallen weg wie bei US-Titeln ohne Daten. */
    if ((d.region !== "EUROPE" || d.europeDetailVersion) && D.Reihen && D.ReihenUI) return renderTitel(d, universe, opts);
    var html = [satz(d), zeitachse(d), spanne(d), blick(d), firma(d, universe), geschaeft(d), gesundheit(d), teuer(d), waage(d), indizes(d), ranglisten(d, universe),
      liste(d, "similar", "Ähnliche Aktien", universe), liste(d, "sameTheme", "Gleiches Thema", universe), liste(d, "cheaperAlternatives", "Günstiger bewertet", universe), welten(d)].join("");
    var box = document.createElement("div");
    box.className = "vu-ui dv3-overview";
    box.appendChild(frag(html));
    geschaeftBinden(box, d);
    U().bindHelp(box);
    return box;
  }

  D.Overview = Object.freeze({ render: render, kursUrteil: kursUrteil, bewertungsUrteil: bewertungsUrteil, gradeKind: gradeKind, titleCase: titleCase,
    hochUrteil: hochUrteil, businessVerdict: businessVerdict, F_GRADE: F_GRADE, F_GROW: F_GROW, F_PROF: F_PROF, story: story, kapitelListe: kapitelListe, etiketten: etiketten, reiheAusAdresse: reiheAusAdresse, cur: cur, kursCur: kursCur, wachstumsSatz: wachstumsSatz });
  if (typeof module === "object" && module.exports) module.exports = D.Overview;
})(typeof globalThis !== "undefined" ? globalThis : this);
