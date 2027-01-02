/* =========================================================================
   VISION UNIVERSE — assets/vu-stock-sheet.js     Aktien-Vorschau (App-Konzept 2)

   Prototyp „App-Konzept 2“ (Owner-Freigabe 14./15.11.2026), Fenster sh-stock
   und sh-vergleich: Ein Tipp auf eine Aktie öffnet von unten eine Vorschau –
   Logo, Name, Kürzel, Herz, Chart über die volle Breite, drei Urteile
   (Geschäft · Chart · Bewertung), „In diesen Modulen“, „Ganz öffnen“ und
   „Vergleichen“. Aussehen 1:1 nach dem Prototyp (assets/vu-stock-sheet.css).

   Nur Darstellung, keine eigene Rechnung. Quellen (fehlt eine, entfällt ihr Teil):
     Discover-Aktiendatei   /discover/data/stocks/US_REAL/<T>.json   Name, Geschäft, Bewertung, Ähnliche
     Kursreihe (ADR-002)    /quant/data/market/discover-series/<securityId>.json (core/identity.js#securityIdForTicker)
     Watchlist-Übersicht    /core/data/watchlist-summary-v1/ über core/watchlist-view.js (Kurs, Quant-Eigenschaften,
                            Trend, 52-Wochen-Hoch, Supertrader-Methoden, Fonds, Elliott – mit den Freigaben dieser Ansicht)

   VUStockSheet.open(ticker, {name, trigger})  öffnet die Vorschau (VUUI.popup); liefert Promise<boolean>
                                               Europa (Phase 1, Owner 20.12.2026): ticker = securityId (ref_SAP_DE_XETR) bzw.
                                               data-vu-stock-region="EUROPE" am Auslöser – Vorschau aus der Discover-Kursreihe
                                               /discover/data/europe/series/<securityId>.json, „Ganz öffnen“ = Aktienseite /aktie/
   VUStockSheet.bind(root)                     Klick-Delegation auf [data-vu-stock] (für eigene Seiten)
   VUStockSheet.model / .draw / .data          geteilt mit der Aktienseite /aktie/ (aktie/app.js)

   Browser: globalThis.VUStockSheet; Node (Tests): module.exports.
   ========================================================================= */
(function (root, factory) {
  "use strict";
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUStockSheet = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var VERSION = "vu-stock-sheet-2.1.0";
  var SPRITE = "/assets/product-icons.svg#";
  var US_TICKER = /^[A-Z0-9][A-Z0-9-]{0,11}$/;
  /* Europa-Listing: ref_<SYM>_<SUFFIX>_<MIC> (core/stock-context.js#EU_SECURITY_ID); nie aus einem Kürzel gebildet. */
  var EU_SECURITY_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;
  var WATCH_KEY = "vu-discover-watchlist-v1"; /* dieselbe lokale Liste wie Discover (discover/app.js) */

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, d) { return isNum(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d == null ? 1 : d, maximumFractionDigits: d == null ? 1 : d }).replace(/^-/, "−") : "–"; }
  function pct(v, d) { return isNum(v) ? (v > 0 ? "+" : v < 0 ? "−" : "") + num(Math.abs(v), d) + " %" : "–"; }
  var CUR = { USD: "$", EUR: "€", GBP: "£", CHF: "CHF" };
  function money(v, cur) { return isNum(v) ? num(v, Math.abs(v) >= 1000 ? 0 : 2) + " " + (CUR[cur] || cur || "$") : "–"; }
  /** Große Beträge kurz: 215,9 Mrd. $ */
  function compact(v, cur) {
    if (!isNum(v)) return "–";
    var a = Math.abs(v), c = CUR[cur] || cur || "$";
    var t = a >= 1e12 ? [1e12, "Bio."] : a >= 1e9 ? [1e9, "Mrd."] : a >= 1e6 ? [1e6, "Mio."] : null;
    return t ? num(v / t[0], 1) + " " + t[1] + " " + c : num(v, 0) + " " + c;
  }
  function dateShort(iso) { return /^\d{4}-\d{2}-\d{2}/.test(String(iso || "")) ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." : ""; }

  /* ------------------------------------------------------------- Grafiken
     Dieselben Zeichnungen wie im Prototyp (mock/kit.js: line, bars, ring; p1.js: radar), aber nur aus übergebenen Werten. */
  var gseq = 0;
  /** Kurslinie. values: Zahlen (mind. 2). o: fill, base (Startlinie), sw, dot, zones [{lo,hi,tone:"up"|"down"}]. */
  function line(values, w, h, o) {
    var v = (values || []).filter(isNum), opt = o || {};
    if (v.length < 2) return "";
    var zs = (opt.zones || []).filter(function (z) { return z && isNum(z.lo) && isNum(z.hi); });
    var mn = Math.min.apply(null, v), mx = Math.max.apply(null, v);
    if (opt.fit) zs.forEach(function (z) { mn = Math.min(mn, z.lo); mx = Math.max(mx, z.hi); });
    var Y = function (p) { return h - 4 - ((p - mn) / (mx - mn || 1)) * (h - 8); };
    var xy = v.map(function (p, i) { return [(i / (v.length - 1)) * w, Y(p)]; });
    var d = xy.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join("");
    var last = xy[xy.length - 1], id = "vsk-g" + (++gseq);
    var zones = zs.map(function (z) {
      var y1 = Math.max(0, Math.min(h, Y(z.hi))), y2 = Math.max(0, Math.min(h, Y(z.lo)));
      return y2 - y1 < 1 ? "" : '<rect class="k-zone k-zone--' + (z.tone === "up" ? "up" : "down") + '" x="0" y="' + y1.toFixed(1) + '" width="' + w + '" height="' + Math.max(3, y2 - y1).toFixed(1) + '"/>';
    }).join("");
    return '<svg class="k-line" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" style="display:block" aria-hidden="true" focusable="false">' +
      (opt.fill ? '<defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".38"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs><path d="' + d + "L" + w + " " + h + "L0 " + h + 'Z" fill="url(#' + id + ')"/>' : "") +
      (opt.base ? '<path class="k-line-base" d="M0 ' + xy[0][1].toFixed(1) + "H" + w + '" stroke-dasharray="3 4"/>' : "") + zones +
      '<path class="k-line-p" d="' + d + '" fill="none" stroke-width="' + (opt.sw || 2) + '" stroke-linejoin="round" stroke-linecap="round"/>' +
      (opt.dot === false ? "" : '<circle class="k-line-dot" cx="' + (last[0] - 1).toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="4"/>') + "</svg>";
  }
  /** Säulen, letzte neongrün. */
  function bars(vals, w, h) {
    var v = (vals || []).filter(isNum);
    if (v.length < 2) return "";
    var mx = Math.max.apply(null, v.map(function (x) { return Math.max(0, x); })) || 1, bw = w / v.length;
    return '<svg class="k-bars" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + " " + h + '" aria-hidden="true" focusable="false">' + v.map(function (x, i) {
      var bh = Math.max(2, Math.max(0, x) / mx * h);
      return '<rect' + (i === v.length - 1 ? ' class="is-last"' : "") + ' x="' + (i * bw + bw * 0.14).toFixed(1) + '" y="' + (h - bh).toFixed(1) + '" width="' + (bw * 0.72).toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3"/>';
    }).join("") + "</svg>";
  }
  /** Netz aus sechs Werten 0–100 (fehlender Wert = Mitte). */
  function radar(values, s) {
    var v = values || [], n = v.length;
    if (n < 3) return "";
    var c = s / 2, R = s / 2 - 8;
    var pt = function (i, r) { return [c + r * Math.sin(i * 2 * Math.PI / n), c - r * Math.cos(i * 2 * Math.PI / n)].map(function (x) { return x.toFixed(1); }).join(","); };
    var poly = function (r) { return v.map(function (_, i) { return pt(i, r); }).join(" "); };
    return '<svg class="k-radar" width="' + s + '" height="' + s + '" viewBox="0 0 ' + s + " " + s + '" aria-hidden="true" focusable="false"><polygon class="k-radar-g1" points="' + poly(R) + '"/><polygon class="k-radar-g" points="' + poly(R * 0.66) + '"/><polygon class="k-radar-g" points="' + poly(R * 0.33) + '"/>' +
      '<polygon class="k-radar-a" points="' + v.map(function (x, i) { return pt(i, R * (isNum(x) ? Math.max(0, Math.min(100, x)) : 0) / 100); }).join(" ") + '"/></svg>';
  }
  /** Ring mit Beschriftung in der Mitte. */
  function ring(p, size, sw, label) {
    var r = (size - sw) / 2, c = 2 * Math.PI * r, q = isNum(p) ? Math.max(0, Math.min(100, p)) : 0;
    return '<div class="k-ring" style="width:' + size + "px;height:" + size + 'px"><svg width="' + size + '" height="' + size + '" style="transform:rotate(-90deg)" aria-hidden="true"><circle class="k-ring-bg" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke-width="' + sw + '"/>' +
      '<circle class="k-ring-on" cx="' + size / 2 + '" cy="' + size / 2 + '" r="' + r + '" fill="none" stroke-width="' + sw + '" stroke-linecap="round" stroke-dasharray="' + c.toFixed(2) + '" stroke-dashoffset="' + (c * (1 - q / 100)).toFixed(2) + '"/></svg>' +
      '<div class="k-ring-l" style="font-size:' + Math.round(size * 0.27) + 'px">' + esc(label == null ? "" : label) + "</div></div>";
  }
  /** Tagesbewegung als Pille. Owner 15.11.2026: rot bei Minus, neongrün bei Plus (wie assets/stock-navigator.css). */
  function move(changePct, big) {
    if (!isNum(changePct)) return "";
    var dir = changePct > 0 ? "up" : changePct < 0 ? "down" : "flat";
    return '<span class="k-pill k-move k-move--' + dir + (big ? " k-move--big" : "") + '" role="img" aria-label="' + (changePct > 0 ? "Plus " : changePct < 0 ? "Minus " : "Unverändert ") + num(Math.abs(changePct), Math.abs(changePct) >= 100 ? 0 : 2) + ' Prozent"><span aria-hidden="true">' + (dir === "up" ? "▲" : dir === "down" ? "▼" : "◆") + " " + esc(pct(changePct, Math.abs(changePct) >= 100 ? 0 : 2)) + "</span></span>";
  }
  function icon(id, s) { return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><use href="' + SPRITE + esc(id) + '"/></svg>'; }
  var HEART = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.3-9.4C1.4 8 3.6 4.5 7 4.5c2 0 3.7 1.1 5 3 1.3-1.900 3-3 5-3 3.400 0 5.600 3.500 4.300 7.100C19.500 16.400 12 21 12 21z"/></svg>';
  var CHEV = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  /* Breite Schriftzüge (Coca-Cola, 6:1) und weiße Logos (01.01.2027): Im Quadrat schrumpft ein breiter Schriftzug
     zum unlesbaren Strich, ein weißes Logo verschwindet auf der weißen Kachel. Wie discover/ui/logos.js bekommen
     große Kacheln (b, x) die breite Fassung files/wide/<T>.png in einer gleich hohen, breiteren Kachel; Logos der
     Liste „dark“ eine dunkle Kachel. Seitenverhältnisse: wide.min.json (Release) bzw. index.json (Quelle). */
  var LOGO = "/discover/logos/", logoWide = null, logoDark = null, logoInfo = null;
  function logoLoad() {
    if (logoInfo || typeof root.fetch !== "function" || !root.document) return;
    var get = function (p) { return root.fetch(LOGO + p, { cache: "default" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; }); };
    var idx = root.__vuLogoIndex || get("index.json");
    logoInfo = Promise.all([get("wide.min.json"), idx]).then(function (r) {
      var w = r[0] && r[0].w, i = r[1] || {};
      logoWide = w || i.wide || {};
      logoDark = {}; (i.d || i.dark || []).forEach(function (s) { logoDark[s] = true; });
      logoScan(root.document);
      if (typeof root.MutationObserver === "function") new root.MutationObserver(function (ms) { ms.forEach(function (m) { Array.prototype.forEach.call(m.addedNodes, function (n) { if (n.nodeType === 1) logoScan(n); }); }); }).observe(root.document.documentElement, { childList: true, subtree: true });
    });
  }
  function logoRatio(t) { var r = logoWide && +logoWide[t]; return r >= 1.6 ? Math.min(2.4, Math.pow(r, 0.55)) : 0; }
  function logoFix(el) {
    var t = el.getAttribute("data-lw"), r = logoRatio(t), img = el.querySelector("img");
    el.removeAttribute("data-lw");
    if (logoDark && logoDark[t]) el.classList.add("k-lg--dark");
    if (r && img) { el.classList.add("k-lg--w"); el.style.setProperty("--lw", r.toFixed(2)); img.src = LOGO + "files/wide/" + encodeURIComponent(t) + ".png"; }
  }
  function logoScan(n) {
    if (n.matches && n.matches(".k-lg[data-lw]")) logoFix(n);
    if (n.querySelectorAll) Array.prototype.forEach.call(n.querySelectorAll(".k-lg[data-lw]"), logoFix);
  }
  function logo(ticker, cls) {
    var t = String(ticker || ""), gross = cls === "b" || cls === "x", r = gross && logoRatio(t), dark = logoDark && logoDark[t];
    if (gross) logoLoad();
    var pfad = r ? "files/wide/" : "files/";
    return '<span class="k-lg' + (cls ? " " + cls : "") + (r ? " k-lg--w" : "") + (dark ? " k-lg--dark" : "") + '" data-mono="' + esc(t.slice(0, 4)) + '"' + (r ? ' style="--lw:' + r.toFixed(2) + '"' : "") + (gross && !logoWide && t ? ' data-lw="' + esc(t) + '"' : "") + '><img src="' + LOGO + pfad + encodeURIComponent(t) + '.png" alt="" loading="lazy" decoding="async" onerror="this.remove()"></span>';
  }

  /* --------------------------------------------------------------- Modell
     Wählt aus den Quellen die Aussagen der Vorschau und der Aktienseite. Jede Aussage nennt nur, was die Quelle trägt. */
  /* Stufen der Fundamentaldaten (discover/ui/overview.js#GRADE) und Trendwörter (konto/watchlist.js#TREND). */
  var GRADE = { "Sehr stark": "strong", "Stark": "strong", "Sehr solide": "strong", "Solide": "mid", "Mittel": "mid", "Flach": "weak", "Schwach": "weak", "Rückläufig": "weak", "Angespannt": "weak", "Knapp": "weak", "Negativ": "weak" };
  var TREND = { BULLISH: ["Aufwärtstrend", "strong"], BEARISH: ["Abwärtstrend", "weak"], MIXED: ["Gemischt", "mid"], RANGE: ["Seitwärts", "mid"] };
  var PROFILE_KEYS = ["profitability", "growth", "quality", "momentum", "value", "risk"];
  /* Wörter der sechs Eigenschaften: assets/vu-ui.js#PROFILE_LABEL (Test hält sie gleich). */
  var PROFILE_LABEL = { profitability: "Verdient gut", growth: "Ist gewachsen", quality: "Solide Bilanz & Gewinne", momentum: "Kurs lief gut", value: "Preis im Branchenvergleich", risk: "Ruhig für die Branche" };
  var STRONG = 75; /* Rang-Grenze der Stufe „Stark“ (quant/engines/factor-evidence.js BANDS, wie assets/vu-ui.js#profileStrong): nur für den Erklärsatz */
  /* „Stark“ zählt nach der Stufe der Engine (Rang unter den bewerteten Aktien derselben Eigenschaft), wie die Quant-Aktienseite –
     nicht nach dem Wert selbst (Owner 30.11.2026: Kachel „2 von 6 stark“ gegen „3 Stärken“ auf der Quant-Seite). Die Stufe steht je
     Eigenschaft in der Watchlist-Übersicht (core/watchlist-view.js, band aus FactorEvidence.bandForPosition). */
  var STRONG_BANDS = ["VERY_STRONG", "STRONG"];
  /* Wörter der Stufen: quant/engines/factor-evidence.js#BANDS (Test hält sie gleich). */
  var BAND_LABEL = { VERY_STRONG: "Sehr stark", STRONG: "Stark", NEUTRAL: "Durchschnittlich", WEAK: "Schwach", VERY_WEAK: "Sehr schwach" };
  /* Stufen der Short-Quote: products/aktie/producer/short-data.mjs#LEVELS (Test hält sie gleich). Nur Einordnung der Höhe. */
  var SHORT_LEVEL = { LOW: "Gering", ELEVATED: "Erhöht", HIGH: "Hoch", VERY_HIGH: "Sehr hoch" };
  /* Short-Druck (short-data-1.1.0, products/aktie/producer/short-data.mjs#addPressure): Rang 0–99 unter den US-Aktien mit Short-Daten. */
  var PRESSURE = { LOW: "Niedrig", MID: "Mittel", HIGH: "Hoch", VERY_HIGH: "Sehr hoch" };
  var TRACKS = [["revenue", "Umsatz"], ["net_income", "Gewinn"], ["free_cash_flow", "Cashflow"]];

  /* ---------------------------------------------- Lesarten der Module (Klickentwurf 17.11.2026)
     Kachel, Fenster, „In drei Sätzen“ und Modulseite sagen dasselbe: jede Aussage kommt aus derselben Quelle und mit
     derselben Regel wie auf der Modulseite. Die Tabellen sind Abschriften; products/aktie/tests/stock-sheet.test.mjs
     liest die Regeln aus den Moduldateien und hält sie gleich. */
  /* Fundamental: „Das Geschäft in einem Satz“ (fundamental/app.js#business) – zwei Stufen der Discover-Fundamentaldaten
     (Wachstum, Profitabilität), es zählt die schwächere. */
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
  /* Technical: Urteil der Aktienseite /technical/#/chart/<T> (technical/app.js#chartSummary): Kurs über SMA 50 und 200.
     Gelesen aus dem Technical-Stand je Aktie (technical/data/stock/<Schlüssel>.json, Felder trend[0] = aboveSma50,
     trend[1] = aboveSma200; technical/engine/stock-summary.js#TREND). Steht der Kurs still (frozenSince), keine Aussage. */
  function chartSummary(aboveSma50, aboveSma200) {
    if (typeof aboveSma50 !== "boolean" || typeof aboveSma200 !== "boolean") return ["Keine Aussage zum Trend", "none"];
    if (aboveSma200 && aboveSma50) return ["Aufwärtstrend intakt", "strong"];
    if (aboveSma200) return ["Rücksetzer im Aufwärtstrend", "mid"];
    if (aboveSma50) return ["Erholung im Abwärtstrend", "mid"];
    return ["Abwärtstrend", "weak"];
  }
  function techVerdict(t) {
    if (!t || !Array.isArray(t.trend)) return null;
    if (t.frozenSince) return ["Keine Aussage zum Trend", "none"];
    return chartSummary(t.trend[0], t.trend[1]);
  }
  /* Supertrader: „Supertrader in drei Sätzen“ der Aktienseite (supertrader/assets/st-redesign.js#stock) aus
     sf-candidates/ticker/<Schlüssel>.json – je Methode die höchste Stufe; Namen aus supertrader/assets/st-names.js. */
  var ST_STAGES = ["CHART_CANDIDATE", "CONFIRMED_RESEARCH_SETUP", "MODELED_TRADE_PLAN"];
  var ST_STAGE_TXT = { CHART_CANDIDATE: "Muster erkannt", CONFIRMED_RESEARCH_SETUP: "Regel erfüllt", MODELED_TRADE_PLAN: "Plan fertig" };
  function supertraderOf(sf, names, ticker) {
    if (!sf || !Array.isArray(sf.views)) return null;
    var hit = {}, views = {};
    sf.views.forEach(function (v) { if (!v || v.ticker !== ticker || !v.candidateId) return; if (!hit[v.candidateId] || ST_STAGES.indexOf(v.stage) > ST_STAGES.indexOf(hit[v.candidateId])) { hit[v.candidateId] = v.stage; views[v.candidateId] = v; } });
    var total = names && Array.isArray(names.ORDER) ? names.ORDER.length : null;
    var ids = Object.keys(hit).sort(function (a, b) { return ST_STAGES.indexOf(hit[b]) - ST_STAGES.indexOf(hit[a]) || (names && names.ORDER ? names.ORDER.indexOf(a) - names.ORDER.indexOf(b) : a < b ? -1 : 1); });
    return { count: ids.length, total: total, asOf: sf.asOf || null,
      entries: ids.map(function (c) { return { id: c, name: names && names.name ? names.name(c, c) : c, stage: hit[c], stageText: ST_STAGE_TXT[hit[c]] || "", met: views[c].met || [], notMet: views[c].notMet || [], pending: views[c].pending || [] }; }) };
  }
  /* Elliott: „Zählbar“ wie die Aktienseite /elliott/#/<T> (quant/app/page-chartbild.js#ewCountable) – dieselbe Einstufung
     wie „Heute anwendbar“ im Wellen-Index (elliott-home.json, applicable.rows). Ohne Eintrag: „Keine Zählung“. */
  function elliottOf(ew, ticker, model) {
    var a = model && model.applicableOf ? model.applicableOf(ew) : ew && ew.applicable;   // Richtung und Marke nur aus der Zählung (home-model.js#applicableOf)
    if (!a || !Array.isArray(a.rows)) return null;
    var row = a.rows.filter(function (r) { return r && r.t === ticker; })[0] || null, share = { count: a.count, n: a.n, asOf: a.asOf || null };
    if (!row) return { countable: false, word: "Keine Zählung", share: share };
    var parts = String(row.el || "").split(":"), done = parts[1] === "done";
    var pattern = model && model.patternDe ? model.patternDe(row.el) : parts[0];
    return { countable: true, wave: done ? null : parts[1] || null, done: done, pattern: pattern, line: model && model.countLine ? model.countLine(row) : pattern,
      direction: row.dir === "BULLISH" ? "UP" : row.dir === "BEARISH" ? "DOWN" : null, invalid: model && model.invalidLine ? model.invalidLine(row) : null,
      word: done ? pattern + " abgeschlossen" : "Welle " + (parts[1] || "–"), share: share };
  }
  /* Kurzname der Überschrift (nur Darstellung) – dieselbe Regel wie der Modul-Aktienkopf (assets/stock-navigator.js#shortName): Rechtsform, Aktiengattung und allgemeine Zusätze am Ende fallen weg, solange ein Wort bleibt. */
  var LEGAL = /,?\s+(Inc\.?|Incorporated|Corp\.?|Corporation|Co\.?|Company|Ltd\.?|Limited|plc|PLC|N\.V\.|S\.A\.|SE|AG|LP|L\.P\.|Holdings?|Group|Class [A-Z]|Cl [A-Z]|Ordinary Shares?|Common Stock|ADR|\(The\)|The)$/i;
  var GENERIC = /\s+(Interactive|Software|Technologies|Technology|Platforms|Systems|International|Enterprises|Industries)$/i;
  function stripLegal(name) { var s = String(name || "").replace(/\s+/g, " ").trim(), prev; do { prev = s; s = s.replace(LEGAL, "").replace(/[\s,&-]+$/, ""); } while (s !== prev && s); return s; }
  function shortName(name) {
    var s = stripLegal(name), prev;
    do { prev = s; if (s.indexOf(" ") > 0) s = s.replace(GENERIC, "").trim(); } while (s !== prev && s.indexOf(" ") > 0);
    return s || String(name || "").trim();
  }
  /** Rest des vollen Namens nach dem Kurznamen („Interactive Software“), leer, wenn nichts bleibt. */
  function nameRest(name, short) { var f = stripLegal(name); return f && f !== short ? (f.indexOf(short + " ") === 0 ? f.slice(short.length + 1) : f) : ""; }
  /** Zustand eines Moduls im Verfügbarkeits-Ausschnitt (core/stock-context.js#moduleState) oder null ohne Ausschnitt. */
  function availState(avail, product, ticker) {
    var SC = root.VUCore && root.VUCore.StockContext;
    if (!avail || !SC) return null;
    try { return SC.moduleState(SC.fromUs(ticker), product, avail).state; } catch (e) { return null; }
  }

  /* Währung eines Berichtsbetrags: die Einheit der Reihe (fundamentals.units), sonst die gemeldete Berichtswährung, sonst Dollar.
     Börsenwert und Kurs stehen in der Kurswährung und laufen nicht hierüber. */
  function reportCur(d, metric) {
    var u = d && d.fundamentals && d.fundamentals.units, g = d && d.geschaeftszahlen, eu = g && /^[a-z]{3}_m$/.test(g.einheit || "") && g.einheit !== "usd_m" ? g.einheit.slice(0, 3).toUpperCase() : null;
    var c = (u && (u[metric || "revenue"] || u.revenue)) || eu || (g && g.berichtswaehrung);
    return /^[A-Z]{3}$/.test(c || "") ? c : "USD";
  }
  /**
   * Umsatzwachstum der jüngsten Periode (Verhältnis) oder null, wenn es nichts über das Geschäft sagt. Zwei belegbare Fälle:
   * – Der Umsatz der letzten fünf Geschäftsjahre war einmal null oder negativ: dann enthält er Bewertungsgewinne (Beteiligungs-
   *   firmen, Versicherer mit Kapitalanlageergebnis) und schwankt mit der Börse (Investor +112 %, Aviva +88 %).
   * – Die zwölf Monate davor wären kleiner als ein Drittel des kleinsten der letzten beiden Geschäftsjahre: dann fehlen der
   *   Vergleichsperiode Quartale (Mutares +7.142 %).
   */
  function recentGrowth(d) {
    var g = d && d.geschaeftszahlen, rev = track(d, "revenue").slice(-5);
    if (!g || !isNum(g.umsatzWachstum)) return null;
    if (rev.some(function (x) { return x.v <= 0; })) return null;
    var two = rev.slice(-2).map(function (x) { return x.v; });
    if (g.basis !== "FY" && two.length === 2 && isNum(g.umsatzTTM) && g.umsatzWachstum > -1 && g.umsatzTTM * 1e6 / (1 + g.umsatzWachstum) < Math.min(two[0], two[1]) / 3) return null;
    return g.umsatzWachstum;
  }
  /** Zeitraum der jüngsten Zahlen: „in zwölf Monaten“ nur, wenn es zwölf Monate sind, sonst das Geschäftsjahr. */
  function periodText(g) { var fy = g && g.zeitraum && g.zeitraum.fy; return g && g.basis === "FY" ? "im Geschäftsjahr" + (fy ? " " + fy : "") : "in zwölf Monaten"; }
  function revenueLabel(g) { var fy = g && g.zeitraum && g.zeitraum.fy; return g && g.basis === "FY" ? "Umsatz Geschäftsjahr" + (fy ? " " + fy : "") : "Umsatz 12 Monate"; }
  /** Beleg zum Geschäftsurteil: das Wort stammt aus dem Schnitt über mehrere Jahre, die jüngste Veränderung steht getrennt daneben. */
  function growthSentence(d) {
    var f = (d && d.fundamentals) || {}, h = f.health && f.health.available ? f.health : null, y = h && h.horizon && h.horizon.years;
    var c = h && (h.categories || []).filter(function (x) { return x.id === "growth"; })[0], r = recentGrowth(d), g = d && d.geschaeftszahlen;
    var lang = c && isNum(c.value) && isNum(y) && y > 1 ? "Umsatz " + pct(c.value * 100, 0) + " pro Jahr über " + y + " Jahre" : "";
    var neu = isNum(r) ? pct(r * 100, 0) + " " + periodText(g) : "";
    return lang && neu ? " " + lang + ", zuletzt " + neu + "." : lang ? " " + lang + "." : neu ? " Umsatz " + neu + "." : "";
  }
  /** Die dem Kurs nächste Zone (Unterstützung unter, Widerstand über dem Kurs) in Worten; liegt der Kurs in einer Zone, diese. */
  function nearestZone(m, p) {
    if (!m || !isNum(p) || p <= 0) return null;
    var s = m.support, r = m.resistance, c = [], within = function (z) { return z && p >= z.lo && p <= z.hi; };
    if (within(s)) return { inside: "Unterstützung", zone: s };
    if (within(r)) return { inside: "Widerstand", zone: r };
    if (s && p > s.hi) c.push({ word: "Unterstützung", pct: (p - s.hi) / p * 100, zone: s });
    if (r && p < r.lo) c.push({ word: "Widerstand", pct: (r.lo - p) / p * 100, zone: r });
    return c.sort(function (a, b) { return a.pct - b.pct; })[0] || null;
  }
  /** Beschriftung des Zeitraums: eine Reihe, die erst später beginnt (junger Börsengang), trägt nur ihren echten Beginn. */
  function rangeLabel(id, r, first, last) {
    if (!r || !DAYS[id] || !first || !last || !r.since || (Date.parse(last) - Date.parse(first)) / 864e5 >= DAYS[id] * 0.9 - 4) return r;
    return Object.assign({}, r, { label: r.since.charAt(0).toUpperCase() + r.since.slice(1) });
  }

  /** Bewertung gegen den Marktmedian (discover/ui/overview.js#bewertungsUrteil; Regel in valuation.context.rule). */
  function valuationWord(v) {
    var r = v && v.relative;
    if (!r || !r.stufe) return null;
    if (r.stufe === "hoch") return ["Teurer als der Markt", "weak"];
    if (r.stufe === "niedrig" || r.stufe === "guenstig") return ["Günstiger als der Markt", "strong"];
    return ["Wie der Markt", "mid"];
  }
  /** Fonds-Bewegung (hedgefonds/app.js#balanceVerdict: ab 60 % Käufe „Mehr Käufer“, bis 40 % „Mehr Verkäufer“). */
  function balance(b, s) {
    var n = (b || 0) + (s || 0);
    if (!isNum(b) || !isNum(s) || !n) return null;
    var r = b / n;
    return r >= 0.6 ? ["Mehr Käufer", "strong"] : r <= 0.4 ? ["Mehr Verkäufer", "weak"] : ["Ausgeglichen", "mid"];
  }
  function track(detail, id) {
    var t = detail && detail.fundamentals && detail.fundamentals.journey && detail.fundamentals.journey.available && detail.fundamentals.journey.tracks;
    return ((t && t[id]) || []).filter(function (x) { return x && isNum(x.v); });
  }
  /* Quant Score (vu-quant-score-1.0.0, freigegeben 19.12.2026): US aus factor-evidence-v1/<Schlüssel>.json.gz (weighted), Europa aus
     europe-quant-v1.json (quantScore). Immer mit Platz; fehlt er, bleibt es bei der Zählung der Stärken (Owner 01.01.2027). */
  function scoreOf(w) {
    if (!w || (w.state && w.state !== "AVAILABLE") || !isNum(w.value)) return null;
    return { value: Math.round(w.value), place: isNum(w.place) && isNum(w.of) ? w.place : null, of: isNum(w.of) ? w.of : null };
  }
  function profileOf(watch) {
    var q = watch && watch.quant;
    if (!q || q.state !== "AVAILABLE") return null;
    var out = {}, any = false;
    (q.factors || []).forEach(function (f) { if (PROFILE_KEYS.indexOf(f.id) >= 0) { out[f.id] = f.state === "AVAILABLE" && isNum(f.score) ? Math.round(f.score) : null; if (out[f.id] != null) any = true; } });
    return any ? out : null;
  }
  function applyScore(q, sc) { if (q && sc) { q.score = sc; q.word = sc.place ? "Platz " + num(sc.place, 0) : sc.value + " von 100"; } return q; }
  /** Je Eigenschaft: trägt sie die Stufe „Stark“ oder „Sehr stark“? (Stufe der Übersicht; ohne Stufe: nein) */
  function strongOf(watch) {
    var q = watch && watch.quant, out = {};
    if (q && q.state === "AVAILABLE") (q.factors || []).forEach(function (f) { if (PROFILE_KEYS.indexOf(f.id) >= 0 && f.state === "AVAILABLE" && isNum(f.score)) out[f.id] = STRONG_BANDS.indexOf(f.band) >= 0; });
    return out;
  }

  /**
   * Short-Daten einer Aktie (Zeile aus quant/data/market/short/rows/<Schlüssel>.json, products/aktie/producer/short-data.mjs).
   * Nur, was die Quelle trägt: Quote nur mit geprüfter Aktienbasis, Reg-SHO-Stand nur für Börsen mit gelesener Liste.
   */
  function shortOf(row) {
    if (!row || (!row.si && !row.vol)) return null;
    var si = row.si || null, vol = row.vol || null;
    return {
      pct: si && isNum(si.pct) ? si.pct * 100 : null, level: row.lvl && SHORT_LEVEL[row.lvl] ? { id: row.lvl, word: SHORT_LEVEL[row.lvl] } : null,
      shares: si && isNum(si.sh) ? si.sh : null, change: si && isNum(si.chg) ? si.chg * 100 : null, daysToCover: si && isNum(si.dtc) ? si.dtc : null,
      siDate: si ? si.d : null, sharesBase: si && si.base ? si.base : null, quoteReason: si && si.pctReason || null,
      history: si && Array.isArray(si.hist) ? si.hist.filter(function (p) { return p && isNum(p[1]); }) : [],
      volume: vol && isNum(vol.r) ? { ratio: vol.r * 100, avg5: isNum(vol.r5) ? vol.r5 * 100 : null, avg20: isNum(vol.r20) ? vol.r20 * 100 : null, days: vol.n || null, date: vol.d } : null,
      threshold: row.sho ? { on: !!row.sho.on, days: row.sho.days || 0, date: row.sho.d || null } : null,
      pressure: row.sp && isNum(row.sp.s) && PRESSURE[row.sp.b] ? { score: row.sp.s, id: row.sp.b, word: PRESSURE[row.sp.b], parts: row.sp.c || {} } : null
    };
  }
  /**
   * Stufenverlauf der sechs Eigenschaften (Zeile aus core/data/factor-moves-v1/<Schlüssel>.json). Je Eigenschaft nur, wenn die
   * Stufe des Verlaufs der Stufe der Übersicht entspricht (sonst zeigt die Seite eine Stufe und der Verlauf eine andere).
   */
  function movesOf(src, watch) {
    var row = src && src.row, q = watch && watch.quant;
    if (!row || !row.f || !q || q.state !== "AVAILABLE") return null;
    var live = {};
    (q.factors || []).forEach(function (f) { if (f && f.state === "AVAILABLE" && f.band) live[f.id] = f.band; });
    var items = PROFILE_KEYS.filter(function (k) { return row.f[k] && BAND_LABEL[row.f[k].b] && live[k] === row.f[k].b; }).map(function (k) {
      var x = row.f[k];
      return { key: k, label: PROFILE_LABEL[k], band: x.b, word: BAND_LABEL[x.b], since: x.s, sinceStart: x.s === src.firstDay, prev: x.p && BAND_LABEL[x.p] ? BAND_LABEL[x.p] : null, strong: STRONG_BANDS.indexOf(x.b) >= 0 };
    });
    var events = (row.ev || []).filter(function (e) { return e && PROFILE_LABEL[e[1]] && BAND_LABEL[e[2]] && BAND_LABEL[e[3]]; }).map(function (e) {
      var up = Object.keys(BAND_LABEL).indexOf(e[3]) < Object.keys(BAND_LABEL).indexOf(e[2]);
      return { date: e[0], key: e[1], label: PROFILE_LABEL[e[1]], from: BAND_LABEL[e[2]], to: BAND_LABEL[e[3]], up: up };
    });
    return items.length ? { items: items, events: events, firstDay: src.firstDay || null, asOf: src.asOf || null } : null;
  }

  /**
   * Ansicht einer Aktie. src: {ticker, name?, detail (Discover-Aktiendatei), watch (WatchlistView.view),
   * tech (Eintrag aus technical/data/stock/<Schlüssel>.json), sf (supertrader/data/sf-candidates/ticker/<Schlüssel>.json), stNames (STNames),
   * ew (quant/data/technical-intelligence/v3/elliott-home.json), ewModel (VUElliottHome), avail (core/data/stock-availability/<Schlüssel>.json),
   * hedge (Eintrag aus hedgefonds/data/stocks), articles (insights/artikel.json#artikel),
   * short (Zeile aus quant/data/market/short/rows/<Schlüssel>.json), moves ({row, firstDay, asOf} aus core/data/factor-moves-v1/<Schlüssel>.json)}.
   */
  function summarize(src) {
    var s = src || {}, d = s.detail || null, w = s.watch || null, t = String(s.ticker || (d && d.symbol) || "").toUpperCase();
    var f = (d && d.fundamentals) || {}, m = (d && d.metrics) || {};
    var out = { ticker: t, name: (d && d.companyName) || (w && w.name) || s.name || t, what: (d && d.was) || "", asOf: {} };
    /* Sektor und Branche (Discover-Aktiendatei: kuratiert, sonst SEC-SIC). */
    out.sector = (d && (d.sectorLabel || d.sector)) || ""; out.industry = (d && d.industry) || "";
    var enc = encodeURIComponent(t);
    out.money = reportCur(d);
    out.short = shortName(out.name); out.rest = nameRest(out.name, out.short);
    out.href = "/aktie/#/" + enc;

    /* Kurs: veröffentlichter Schluss der Übersicht (published-close.js, ADR-002); sonst der Kurs der Discover-Datei. */
    if (w && w.price && w.price.state === "AVAILABLE" && isNum(w.price.close)) out.price = { value: w.price.close, currency: w.price.currency || "USD", changePct: isNum(w.price.change) ? w.price.change * 100 : null, date: w.price.date || null };
    else if (d && d.price && isNum(d.price.value)) out.price = { value: d.price.value, currency: "USD", changePct: d.changePercent && isNum(d.changePercent.value) ? d.changePercent.value : null, date: d.asOf || null };
    if (out.price && out.price.date) out.asOf.kurs = out.price.date;

    /* Urteil Geschäft */
    /* Urteil Geschäft = Urteil der Fundamental-Seite (businessVerdict), Satz dazu wie dort („Wächst und macht Verlust.“). */
    var bz = businessVerdict(d), rev = track(d, "revenue"), g = (d && d.geschaeftszahlen) || {};
    if (bz) {
      out.business = { word: bz.label, tone: bz.kind, text: bz.text, series: rev.slice(-10).map(function (x) { return x.v; }),
        sentence: bz.text + "." + growthSentence(d) };
      if (f.asOf) out.asOf.zahlen = f.asOf;
    }
    /* Urteil Chart/Kurs: Trend aus der Technik-Übersicht; sonst die Marktstruktur der Discover-Datei (dieselbe Technik-Quelle). */
    /* Urteil Kurs = Urteil der Technical-Seite (techVerdict aus dem Technical-Stand je Aktie). */
    var ti = d && d.technicalIntelligence && d.technicalIntelligence.available && d.technicalIntelligence.layers || {};
    var tv = techVerdict(s.tech), js = d && d.jahresspanne;
    if (tv) {
      var dist = isNum(m.distanceTo52wHigh) ? m.distanceTo52wHigh : w && w.high52 && isNum(w.high52.distance) ? w.high52.distance : null;
      out.chart = { word: tv[0], tone: tv[1],
        sentence: w && w.high52 && w.high52.signal === "NEW_HIGH" ? "Neues Hoch der letzten zwölf Monate." : isNum(dist) ? num(Math.abs(dist) * 100, 0) + " % unter dem Jahreshoch." : js && js.satz ? js.satz : "" };
    }
    /* Urteil Bewertung */
    var vw = valuationWord(f.valuation);
    if (vw && f.valuation.pe && isNum(f.valuation.pe.value)) {
      var med = f.valuation.relative.peMedian;
      out.valuation = { word: vw[0], tone: vw[1], pe: f.valuation.pe.value, median: isNum(med) ? med : null,
        sentence: "KGV " + num(f.valuation.pe.value, 1) + (isNum(med) ? ", Markt " + num(med, 1) + "." : ".") };
    }

    /* Module. Eine Kachel nur, wenn die Quelle der Modulseite vorliegt; das Wort ist das Urteil der Modulseite. */
    var mod = out.modules = {};
    if (bz || (f.health && f.health.available) || rev.length) mod.fundamental = { word: bz ? bz.label : "Kein Urteil", tone: bz ? bz.kind : "none", text: bz ? bz.text : null, series: rev.slice(-10).map(function (x) { return x.v; }), href: "/fundamental/#/" + enc };
    var profile = profileOf(w);
    if (profile) {
      var isStrong = strongOf(w), have = PROFILE_KEYS.filter(function (k) { return profile[k] != null; }), strong = have.filter(function (k) { return isStrong[k] === true; }).length;
      mod.quant = { profile: profile, strongKeys: isStrong, strong: strong, of: have.length, word: strong + " von " + have.length + " stark", score: null, href: "/quant/#/aktie/" + enc, moves: movesOf(s.moves, w) };
      if (w.quant.asOf) out.asOf.quant = w.quant.asOf;
      applyScore(mod.quant, scoreOf(s.factors && s.factors.weighted));
    }
    /* Leerverkäufe (Angaben Dritter: FINRA, Börsen) */
    out.shortData = shortOf(s.short);
    if (out.shortData) out.asOf.short = out.shortData.siDate || (out.shortData.volume && out.shortData.volume.date) || null;
    if (tv) {
      var sr = ti.supportResistance && ti.supportResistance.status === "available" ? ti.supportResistance : null, zone = function (z, tone) { return z && isNum(z.zoneLow) && isNum(z.zoneHigh) ? { lo: z.zoneLow, hi: z.zoneHigh, tone: tone } : null; };
      mod.technical = { word: tv[0], tone: tv[1], support: zone(sr && sr.nearestSupport, "up"), resistance: zone(sr && sr.nearestResistance, "down"),
        sma200: d && d.rawValues && isNum(d.rawValues.distanceToSMA200) ? d.rawValues.distanceToSMA200 : null, rsi: w && w.trend && isNum(w.trend.rsi14) ? w.trend.rsi14 : null,
        high: w && w.high52 && w.high52.state === "AVAILABLE" ? w.high52.signal : null, zonesAsOf: sr && d.technicalIntelligence.asOf || null, asOf: s.tech && s.tech.asOf || null, href: "/technical/#/chart/" + enc };
    }
    /* Supertrader: die 13 Methoden der Aktienseite; eine Kachel bei Treffern oder belegter Seite (auch „Keine der 13“). */
    var stv = supertraderOf(s.sf, s.stNames, t), stState = availState(s.avail, "supertrader", t);
    if (stv && (stv.count > 0 || stState === "available")) {
      var tot = stv.total;
      mod.supertrader = { count: stv.count, total: tot, entries: stv.entries, asOf: stv.asOf,
        word: stv.count ? stv.count + (tot ? " von " + tot : "") + (stv.count === 1 && !tot ? " Methode" : " Methoden") : tot ? "Keine der " + tot : "Keine Methode",
        href: stState === "available" ? "/supertrader/stock/" + enc + "/" : "/supertrader/stock/?s=" + enc };
      if (stv.asOf) out.asOf.supertrader = stv.asOf;
    }
    var h = s.hedge || null, funds = w && w.funds13f && w.funds13f.state === "AVAILABLE" ? w.funds13f : null;
    if (h || funds) {
      var bal = h ? balance(h.buyers, h.sellersCount) : null;
      mod.hedgefonds = { funds: h && isNum(h.fundCount) ? h.fundCount : funds ? funds.holders : null, stars: h && isNum(h.starCount) ? h.starCount : null,
        buyers: h && isNum(h.buyers) ? h.buyers : null, sellers: h && isNum(h.sellersCount) ? h.sellersCount : null, fresh: funds ? funds.newPositions.length : null,
        word: bal ? bal[0] : null, tone: bal ? bal[1] : "mid", period: funds ? funds.period : null, href: "/hedgefonds/#/aktie/" + enc };
      if (mod.hedgefonds.funds == null) delete mod.hedgefonds;
      else if (funds && funds.period) out.asOf.fonds = funds.period;
    }
    /* Elliott: „Zählbar“ wie die Aktienseite; „Keine Zählung“ nur für Aktien, die das Wellenbild führt. */
    var ev = elliottOf(s.ew, t, s.ewModel), ewState = availState(s.avail, "technik", t);
    if (ev && (ev.countable || ewState === "available")) { ev.href = "/elliott/#/" + enc; mod.elliott = ev; }
    var ranks = ((d && d.memberships) || []).filter(function (x) { return isNum(x.rank) && isNum(x.of) && x.rowId !== "sector-leaders"; }).sort(function (a, b) { return a.rank - b.rank || a.rank / a.of - b.rank / b.of; });
    if (d) {
      /* Discover-Fenster: die Story der Discover-Seite. „Geschäft“ ist wie dort (discover/ui/overview.js#businessVerdict) das
         Fundamental-Urteil, „Kurs“ bleibt Discovers hochUrteil. */
      var dg = f.health && f.health.available && (f.health.categories || []).filter(function (c) { return c.id === "growth"; })[0], dst = f.story && f.story.available && (f.story.statements || [])[0];
      var bz0 = businessVerdict(d);
      var dk = isNum(m.distanceTo52wHigh) ? (m.distanceTo52wHigh <= -0.20 ? ["weak", "Schwächer"] : m.distanceTo52wHigh >= -0.05 ? ["strong", "Nah am Hoch"] : ["mid", "Dazwischen"]) : null;
      mod.discover = { rows: ranks.length, best: ranks[0] ? { rank: ranks[0].rank, title: ranks[0].title } : null, ranks: ranks.slice(0, 4).map(function (x) { return { rank: x.rank, of: x.of, title: x.title }; }),
        story: { business: (bz0 || (dg && dst && dst.text)) ? { word: bz0 ? bz0.label : dg.grade, tone: bz0 ? bz0.kind : null, text: [bz0 ? bz0.text + "." : "", (dst && dst.text) || ""].filter(Boolean).join(" ") } : null, price: dk && js && js.zumHoch ? { word: dk[1], text: "Der Kurs liegt " + String(js.zumHoch).replace(/^[−-]/, "") + " unter dem Hoch der letzten 12 Monate." } : null },
        href: "/discover/#/s/US_REAL/" + enc };
    }

    /* Pillen „In diesen Modulen“: nur, was es für die Aktie gibt. */
    var pills = out.pills = [];
    if (mod.quant) pills.push({ icon: "quant", text: mod.quant.score ? "Score " + mod.quant.score.value : mod.quant.word, href: mod.quant.href });
    if (mod.supertrader && mod.supertrader.count > 0) pills.push({ icon: "supertrader", text: mod.supertrader.word, href: mod.supertrader.href });
    if (mod.technical && mod.technical.high === "NEW_HIGH") pills.push({ icon: "technical", text: "Jahreshoch", href: mod.technical.href });
    else if (mod.technical && mod.technical.high === "NEAR_HIGH") pills.push({ icon: "technical", text: "Nah am Jahreshoch", href: mod.technical.href });
    if (mod.hedgefonds) pills.push({ icon: "hedgefonds", text: mod.hedgefonds.buyers != null ? num(mod.hedgefonds.buyers, 0) + " Käufe" : mod.hedgefonds.fresh ? mod.hedgefonds.fresh + (mod.hedgefonds.fresh === 1 ? " neue Position" : " neue Positionen") : num(mod.hedgefonds.funds, 0) + " Fonds", href: mod.hedgefonds.href });
    if (mod.elliott && mod.elliott.countable) pills.push({ icon: "elliott", text: mod.elliott.word, href: mod.elliott.href });

    /* Das Geschäft: Umsatz, Gewinn, Cashflow je Geschäftsjahr */
    out.tracks = TRACKS.map(function (tr) {
      var p = track(d, tr[0]).slice(-10);
      if (p.length < 2) return null;
      var a = p[p.length - 2], b = p[p.length - 1];
      return { id: tr[0], label: tr[1], value: b.v, money: reportCur(d, tr[0]), fy: b.fy, from: p[0].fy, growthPct: a.v > 0 ? (b.v / a.v - 1) * 100 : null, points: p.map(function (x) { return { fy: x.fy, v: x.v }; }) };
    }).filter(Boolean);
    /* Kennzahlen des Fensters Fundamental */
    out.facts = [];
    if (g.status === "CALCULATED" && isNum(g.umsatzTTM) && g.einheit === "usd_m") out.facts.push({ label: revenueLabel(g), value: compact(g.umsatzTTM * 1e6, out.money), grade: "", tone: "mid" });
    ((f.health && f.health.available && f.health.categories) || []).forEach(function (c) {
      var yrs = f.health.horizon && f.health.horizon.years, label = { growth: "Umsatzwachstum pro Jahr" + (yrs ? " (" + yrs + " Jahre)" : ""), profitability: "Nettomarge", cashflow: "Free-Cashflow-Marge", balance: "Bilanz" }[c.id] || c.label;
      out.facts.push({ label: label, value: isNum(c.value) && c.id !== "balance" ? (c.id === "growth" ? pct(c.value * 100, 1) : num(c.value * 100, 1) + " %") : "", grade: c.grade, tone: F_GRADE[c.grade] || GRADE[c.grade] || "mid" });
    });
    if (out.valuation) out.facts.push({ label: "KGV", value: num(out.valuation.pe, 1), grade: out.valuation.word, tone: out.valuation.tone });
    if (f.valuation && f.valuation.ps && isNum(f.valuation.ps.value)) out.facts.push({ label: "KUV", value: num(f.valuation.ps.value, 1), grade: "", tone: "mid" });
    out.fiscalYear = f.latestFiscalYear || null;

    /* Mehr wie … (Discover: ähnliche Aktien) */
    var sim = d && d.discoverNext && d.discoverNext.similar && d.discoverNext.similar.cards || [];
    out.similar = sim.filter(function (c) { return c && US_TICKER.test(String(c.symbol || "")); }).slice(0, 8).map(function (c) {
      return { ticker: c.symbol, name: c.companyName || c.symbol, path: (c.performancePath || []).map(function (p) { return p.value; }).filter(isNum), return12M: c.metrics && isNum(c.metrics.return12M) ? c.metrics.return12M * 100 : null };
    });
    /* Aus den News: Artikel, die das Kürzel führen */
    out.news = (s.articles || []).filter(function (a) { return a && Array.isArray(a.ticker) && a.ticker.indexOf(t) >= 0 && a.href && a.titel; }).slice(0, 6)
      .map(function (a) { return { title: a.titel, tag: a.rubrik || "", image: a.bild || null, href: a.href }; });
    return out;
  }

  /** Vergleich zweier Profile: je Eigenschaft beide Werte und wer vorn liegt. Nur Eigenschaften, die beide tragen. */
  function compare(a, b) {
    if (!a || !b) return null;
    var rows = PROFILE_KEYS.filter(function (k) { return isNum(a[k]) && isNum(b[k]); }).map(function (k) { return { key: k, label: PROFILE_LABEL[k], a: a[k], b: b[k] }; });
    if (!rows.length) return null;
    return { rows: rows, aWins: rows.filter(function (r) { return r.a > r.b; }).length, bWins: rows.filter(function (r) { return r.b > r.a; }).length, of: rows.length };
  }

  /* ------------------------------------------------------------- Markup */
  function previewHtml(v, o) {
    var opt = o || {}, cards = [];
    if (v.business) cards.push(["Geschäft", v.business]);
    if (v.chart) cards.push(["Chart", v.chart]);
    if (v.valuation) cards.push(["Bewertung", v.valuation]);
    if (v.shortData && isNum(v.shortData.pct)) cards.push(["Short-Quote", { word: num(v.shortData.pct, 1) + " %", tone: "mid" }]);
    return '<div class="k-fl k-g12">' + logo(v.ticker, "b") + '<div class="k-f1"><h2 class="k-h2" style="font-size:20px">' + esc(v.name) + '</h2><div class="k-sm k-mut">' + esc(v.ticker) + "</div></div>" +
      '<button type="button" class="k-rnd k-tap k-heart" data-vsk-heart="' + esc(v.ticker) + '" aria-pressed="' + (opt.saved ? "true" : "false") + '" aria-label="' + esc(v.ticker) + ' merken" style="width:44px;height:44px">' + HEART + "</button></div>" +
      /* Owner 18.11.2026: Kurs mit Pille über dem Chart; die Pille folgt dem Zeitraum der Leiste darunter. */
      (v.price && isNum(v.price.value) ? '<div class="k-fl k-g8 k-mt12" style="align-items:center;flex-wrap:wrap"><span class="k-num" style="font-size:21px" data-vsk-price>' + esc(money(v.price.value, v.price.currency)) + '</span><span data-vsk-move>' + move(v.price.changePct) + '</span></div><div class="k-xs k-mut k-b7 k-mt4" data-vsk-since hidden></div>' : "") +
      '<div data-vsk-chart style="margin-top:8px">' + (opt.values ? line(opt.values, opt.width || 430, 130, { fill: true, base: true, sw: 2.2 }) : "") + "</div>" +
      (cards.length ? '<div class="k-fl k-g6 k-mt12" style="align-items:stretch">' + cards.map(function (c) {
        return '<div class="k-f1 k-card" style="padding:10px;border-radius:16px"><div class="k-xs k-mut k-b7">' + c[0] + '</div><div class="k-sm k-b8 k-mt4' + (c[1].tone === "strong" ? " k-lc" : "") + '" style="line-height:1.1">' + esc(c[1].word) + "</div></div>";
      }).join("") + "</div>" : "") +
      (v.pills.length ? '<div class="k-eb k-mt16">In diesen Modulen</div><div class="k-fl k-g6 k-wr k-mt8">' + v.pills.map(function (p) {
        return '<a class="k-pill dk k-tap" style="height:32px" href="' + esc(p.href) + '">' + icon(p.icon, 15) + " " + esc(p.text) + "</a>";
      }).join("") + "</div>" : "") +
      '<div class="k-fl k-g8 k-mt16"><a class="k-btn k-f1 k-tap" href="' + esc(v.href) + '" data-vsk-open>Ganz öffnen</a>' +
      (opt.compare ? '<button type="button" class="k-btn ol k-f1 k-tap" data-vsk-compare>Vergleichen</button>' : "") + "</div>" +
      (v.price && v.price.date ? '<p class="k-xs k-mut k-mt8" style="text-align:center">Schluss ' + esc(dateShort(v.price.date)) + " · keine Empfehlung</p>" : "");
  }
  function compareHtml(a, b, c) {
    return '<div class="k-fl k-sb" style="align-items:flex-start"><div class="k-col k-g6" style="align-items:center;width:120px">' + logo(a.ticker, "b") + '<b style="text-align:center">' + esc(a.name) + '</b></div><div class="k-num k-mut" style="font-size:19px;margin-top:18px">VS</div><div class="k-col k-g6" style="align-items:center;width:120px">' + logo(b.ticker, "b") + '<b style="text-align:center">' + esc(b.name) + "</b></div></div>" +
      c.rows.map(function (r) {
        return '<div style="padding:7px 0"><div class="k-fl k-sb k-xs k-b7 k-mut"><span class="' + (r.a > r.b ? "k-lc" : "") + '">' + r.a + "</span><span>" + esc(r.label) + '</span><span class="' + (r.b > r.a ? "k-lc" : "") + '">' + r.b + "</span></div>" +
          '<div class="k-fl k-g4 k-mt4"><div class="k-bar ' + (r.a > r.b ? "l " : "") + 'k-f1" style="transform:scaleX(-1)"><i style="width:' + r.a + '%"></i></div><div class="k-bar ' + (r.b > r.a ? "l " : "") + 'k-f1"><i style="width:' + r.b + '%"></i></div></div></div>';
      }).join("") +
      '<div class="k-fl k-sb k-mt8 k-g6"><span class="k-pill" style="min-width:0;flex:0 1 auto;overflow:hidden">' + esc(a.ticker) + " vorn: " + c.aWins + " von " + c.of + '</span><span class="k-pill dk" style="min-width:0;flex:0 1 auto;overflow:hidden">' + esc(b.ticker) + " vorn: " + c.bWins + " von " + c.of + "</span></div>" +
      '<a class="k-btn ol k-mt16 k-tap" href="/quant/#/vergleich/' + encodeURIComponent(a.ticker) + "," + encodeURIComponent(b.ticker) + '">Mehr vergleichen in Quant</a>' +
      '<p class="k-xs k-mut k-mt8">Werte 0–100: Rang unter den bewerteten US-Aktien. Vergleich von Eigenschaften, keine Empfehlung.</p>';
  }

  /* ---------------------------------------------------------------- Daten */
  var cache = {};
  function getJSON(path) {
    if (!cache[path]) {
      cache[path] = root.fetch(path, { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
      cache[path].then(function (v) { if (!v) delete cache[path]; });
    }
    return cache[path];
  }
  var scripts = {};
  function script(src) {
    var doc = root.document;
    if (!scripts[src]) scripts[src] = new Promise(function (done) {
      var s = doc.createElement("script"); s.src = src; s.async = false;
      s.onload = function () { done(true); }; s.onerror = function () { done(false); };
      doc.head.appendChild(s);
    });
    return scripts[src];
  }
  function css(href) {
    var doc = root.document;
    if (doc.querySelector('link[rel=stylesheet][href^="' + href + '"]')) return;
    var l = doc.createElement("link"); l.rel = "stylesheet"; l.href = href; doc.head.appendChild(l);
  }
  /** Lädt, was fehlt (die Vorschau wird vom Rahmen bei Bedarf nachgeladen und bringt ihre Abhängigkeiten selbst mit). */
  function ready() {
    css("/assets/vu-ui.css"); css("/assets/vu-stock-sheet.css");
    var C = function () { return root.VUCore || {}; };
    return (C().Identity ? Promise.resolve() : script("/core/identity.js"))
      .then(function () { return C().StockContext ? null : script("/core/stock-context.js"); })
      .then(function () { return Promise.all([C().WatchlistView ? null : script("/core/watchlist-view.js"), root.VUUI ? null : script("/assets/vu-ui.js")]); });
  }
  function ident() { return root.VUCore && root.VUCore.Identity; }
  var watchMeta = null;
  /** Ansicht der Watchlist-Übersicht für ein Kürzel: {view, strategies} oder null (Übersicht nicht ausgeliefert, Kürzel unbekannt). */
  function loadWatch(ticker) {
    var WV = root.VUCore && root.VUCore.WatchlistView, Id = ident();
    if (!WV || !Id) return Promise.resolve(null);
    var fetchJson = function (p) { return getJSON(p).then(function (j) { if (!j) throw new Error("MISSING"); return j; }); };
    return WV.load(fetchJson, [Id.shardKey(ticker)], watchMeta).then(function (r) {
      watchMeta = r.meta;
      var ix = WV.index(r.doc), id = ix.resolveTicker(ticker);
      if (!id) return null;
      var st = r.meta.sources && r.meta.sources.supertrader && r.meta.sources.supertrader.strategies;
      return { view: WV.view(ix, { instrumentId: id }), strategies: st ? Object.keys(st).length : null, meta: r.meta };
    }).catch(function () { return null; });
  }
  function seriesPath(ticker, long, kurz) { return "/quant/data/market/discover-series" + (long ? "-long" : kurz ? "-kurz" : "") + "/" + ident().securityIdForTicker(ticker) + ".json"; }
  function seriesPoints(s) {
    return s && s.status === "CALCULATED" && Array.isArray(s.points) ? s.points.filter(function (p) { return p && typeof p[0] === "string" && isNum(p[1]); }) : [];
  }
  /** Punkte [[Datum, Schluss]] der kanonischen Reihe (ein Jahr Tagesschlüsse; long: Wochenschlüsse seit Beginn).
      Neu an der Börse (Owner 15.12.2026, ANT): unter 30 Schlusskursen gibt es discover-series noch nicht; dann gilt die
      veröffentlichte Kurzreihe discover-series-kurz (dieselbe Tagesreihe, ADR-002, ab dem ersten Handelstag). */
  function loadSeries(ticker, long) {
    return getJSON(seriesPath(ticker, long)).then(function (s) {
      var pts = seriesPoints(s);
      if (pts.length || long || s) return pts;
      return getJSON(seriesPath(ticker, false, true)).then(function (k) { return k && k.short === true ? seriesPoints(k) : []; });
    });
  }
  /* ------------------------------------------------------------- Kurschart
     Owner 18.11.2026: überall dieselbe Leiste 1T 1W 1M 6M 1J 3J 5J Max (assets/vu-chart.js, fullBar), mit Zeit- und
     Kursachse; die Pille neben dem Kurs folgt dem Zeitraum (onRange -> VUChart.rangeChange). Quellen wie die Module:
     Tagesschlüsse discover-series (ein Jahr), Wochenschlüsse discover-series-long (seit Beginn, am Ende um die jüngeren
     Tagesschlüsse ergänzt) und der Tagesverlauf aus quant/data/market/intraday (nur auf Wunsch geladen). */
  var INTRADAY_INDEX = "/quant/data/market/intraday/index.json", RANGE_KEY = "vu-chart-range-v1";
  var DAYS = { "1W": 7, "1M": 31, "6M": 183, "1J": 366, "3J": 1096, "5J": 1827 };
  function windowOf(points, days) {
    if (!days || !points.length) return points;
    var from = new Date(Date.parse(points[points.length - 1][0]) - days * 864e5).toISOString().slice(0, 10);
    return points.filter(function (p) { return p[0] >= from; });
  }
  function coversDays(points, days) { return points.length > 1 && (Date.parse(points[points.length - 1][0]) - Date.parse(points[0][0])) / 864e5 >= days * 0.95; }
  function loadIntraday(ticker) {
    var I = ident();
    return getJSON(INTRADAY_INDEX).then(function (ix) {
      if (!ix || !I) return null;
      var e = ix.entries && ix.entries[ticker], path = e && e.path;
      if (!path && ix.available) {
        var dates = Object.keys(ix.available).sort();
        for (var i = dates.length - 1; i >= 0 && !path; i--) if ((ix.available[dates[i]] || []).indexOf(ticker) >= 0)
          path = String(ix.pathPattern || "/quant/data/market/intraday/<sessionDate>/<securityId>.json").replace("<sessionDate>", dates[i]).replace("<securityId>", I.securityIdForTicker(ticker));
      }
      return path ? getJSON(path) : null;
    }).then(function (snap) {
      if (!snap || !Array.isArray(snap.points)) return null;
      /* Owner 10.12.2026: Uhrzeiten in deutscher Zeit (MEZ/MESZ). Die Punkte kommen in Berliner Wandzeit an den Chart
         (VUCore.ChartStandard.berlinSession, je Datum über Intl, nie fest +6 h); Snapshot, Handelstag und Sitzung bleiben
         New York. Ohne Chartstandard die New-Yorker Zeit wie bisher. */
      var CS = root.VUCore && root.VUCore.ChartStandard, b = CS && CS.berlinSession ? CS.berlinSession(snap) : null;
      var base = isNum(snap.previousClose) ? snap.previousClose : undefined;
      if (b && b.points.length > 1) return { points: b.points, base: base, sessionEnd: b.close.iso, zone: b.zone };
      var day = String(snap.sessionDate || "").slice(0, 10), iso = function (hm) { return day + "T" + String(hm).slice(0, 5) + ":00"; };
      var pts = snap.points.filter(function (p) { return p && isNum(p[1]); }).map(function (p) { return [iso(p[0]), p[1]]; });
      return pts.length > 1 ? { points: pts, base: base, sessionEnd: snap.sessionCloseLocal ? iso(snap.sessionCloseLocal) : undefined } : null;
    }).catch(function () { return null; });
  }
  /* ------------------------------------------------ Vorläufiger Tageskurs im Kopf
     Owner-Lesart 11.12.2026: Während der Hauptsitzung und bis zum amtlichen Schluss zeigt der Kopf den letzten Kurs der
     Hauptsitzung aus dem Tagesverlauf, „vorläufig · Stand HH:MM Uhr MEZ“, gegen den Vortagesschluss (core/session-quote.js,
     eine Regel für alle Köpfe). Nur Anzeige; price bleibt der veröffentlichte Schluss (Bezug für Nachbörse und Reihen). */
  function sessionQuote(ticker, price) {
    if (!price || !isNum(price.value) || !price.date) return Promise.resolve(null);
    var SQ = function () { return root.VUCore && root.VUCore.SessionQuote; };
    return (SQ() ? Promise.resolve(true) : script("/core/session-quote.js")).then(function () {
      return SQ() ? SQ().load(ticker, { value: price.value, date: String(price.date).slice(0, 10) }, { getJSON: getJSON, identity: ident() }) : null;
    }).catch(function () { return null; });
  }
  /* ---------------------------------------------- 1T „Variante G“ (Owner 12.12.2026)
     Der 1-Tages-Chart und die Box „Vorbörse“/„Nachbörse“ unter dem Kurs kommen aus assets/vu-day-chart.js (Regel
     core/day-view.js), in allen Welten gleich: Achse 07:30–23:00 Uhr deutsche Zeit, eine Linie, live nachgeführt.
     Der frühere gestrichelte Kasten „Vor-/Nachbörse, Nachthandel“ unter dem Chart entfällt. Nur Anzeige (ADR-002). */
  function dayReady() {
    return Promise.all([root.VUCore && root.VUCore.DayView ? true : script("/core/day-view.js"),
      root.VURealtime && root.VURealtime.MarketHours ? true : script("/quant/engines/realtime/market-hours.js")])
      .then(function () { return root.VUDayChart ? true : script("/assets/vu-day-chart.js"); }).then(function () { return root.VUDayChart || null; });
  }
  /** Box unter dem Kurs und Kopf-Modus (sitzung/ruhe) für einen Kursblock `row` (Element mit Kurs und Pille). */
  function dayHead(row, ticker, price) {
    return dayReady().then(function (DC) {
      if (!DC || !row || !row.isConnected) return null;
      return DC.headBox({ symbol: ticker, after: row, head: row, currency: (price && price.currency) || "USD",
        official: price && isNum(price.value) && price.date ? { value: price.value, date: String(price.date).slice(0, 10) } : null });
    }).catch(function () { return null; });
  }
  /* Kopf tickt mit (Steuerung 14.12.2026): In der Hauptsitzung meldet dayLive den letzten Punkt desselben 1T-Takts wie das
     Chartende (assets/vu-day-chart.js#feed: Tagesverlauf und Live-Punkte), Prozent gegen den veröffentlichten Vortagesschluss -
     wie die Live-Köpfe von Quant, Technical und Discover. Nach Sitzungsende bleibt der letzte Wert, bis der Tag wechselt (dann null).
     Form wie core/session-quote.js#provisional ({value, changePct, base, label}), damit rangePct gleich rechnet. Nur Anzeige (ADR-002).
     Liefert eine Funktion zum Abmelden. */
  function dayLive(ticker, price, fn) {
    var DC = root.VUDayChart, F = DC && DC.feed ? DC.feed(ticker) : null, DV = root.VUCore && root.VUCore.DayView, live = null;
    if (!F || !F.sub || !DV || !price || !isNum(price.value) || price.value <= 0 || !price.date) return function () {};
    var off = String(price.date).slice(0, 10);
    return F.sub(function () {
      var fs = F.st;
      if (!fs) return;
      if (live && live.day !== fs.day) { live = null; fn(null); }
      /* Ist der amtliche Schluss schon vom gezeigten Tag, gilt er selbst. */
      if (!fs.regular || off >= fs.day) return;
      var m = F.model(), pts = m && m.points ? m.points.filter(function (x) { return x[0] >= fs.session.open && x[0] <= fs.session.close; }) : [];
      var last = pts[pts.length - 1];
      if (!last || !isNum(last[1]) || (live && live.at === last[0] && live.value === last[1])) return;
      var stand = "Stand " + DV.berlinHm(last[0]) + " Uhr";
      live = { value: last[1], changePct: (last[1] / price.value - 1) * 100, base: price.value, at: last[0], day: fs.day, stand: stand, label: "live · " + stand };
      fn(live);
    });
  }
  function whenText(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}:\d{2}))?/.exec(String(iso || "")); return m ? m[3] + "." + m[2] + "." + m[1] + (m[4] ? ", " + m[4] + " Uhr" : "") : ""; }
  /**
   * Kurschart mit der einen Zeitleiste in host. opt: {onRange({id, pct, label}), height, label}.
   * @returns {Promise<{dispose:function}|null>}
   */
  function mountChart(host, ticker, opt) {
    var o = opt || {};
    /* o.points (europäische Aktie, aktie/europa.js): die ganze Tagesreihe liegt schon vor, in o.currency. Ohne Tagesverlauf:
       1T zeichnet o.day(el, size) den letzten Handelstag, 1W sind o.week (fünf Handelstage und der Schluss davor). */
    var given = Array.isArray(o.points) ? o.points : null;
    return Promise.all([root.VUChart ? true : script("/assets/vu-chart.js"), root.VUCore && root.VUCore.ChartStandard ? true : script("/core/chart-standard.js"), given || loadSeries(ticker), given ? null : dayReady()]).then(function (r) {
      var C = root.VUChart, daily = r[2], DC = r[3];
      if (!C || !host.isConnected) return null;
      var longP = given ? Promise.resolve(given) : null;
      function long() {
        if (!longP) longP = loadSeries(ticker, true).then(function (lp) {
          if (!lp.length) return daily;
          var last = lp[lp.length - 1][0];
          return lp.concat(daily.filter(function (p) { return p[0] > last; }));
        });
        return longP;
      }
      /* 1T zeichnet sich selbst (Variante G); ohne Baustein der bisherige Tagesverlauf. */
      var ranges = given ? (o.day ? [{ id: "1T", custom: o.day }] : []) : [DC ? { id: "1T", custom: function (el) {
        var ref = o.extendedReference ? o.extendedReference() : null;
        return DC.mount(el, { symbol: ticker, currency: "USD", stage: o.stage, height: o.stage ? o.height : undefined, onUpdate: o.onDay, official: ref ? { value: ref.price, date: ref.date } : null,
          onScrub: o.onScrub ? function (p, geo, m) { o.onScrub(p, { base: m.base, when: p ? p.label : "", last: geo.lastX == null ? null : { x: geo.lastX, y: geo.lastY } }); } : null });
      } } : { id: "1T", load: function () { var me = this; return loadIntraday(ticker).then(function (d) { if (!d) return []; me.base = d.base; me.sessionEnd = d.sessionEnd; return d.points; }); } }];
      ["1W", "1M", "6M", "1J", "3J", "5J"].forEach(function (id) {
        if (id === "1W" && given && Array.isArray(o.week)) { ranges.push({ id: id, load: function () { return Promise.resolve(o.week); } }); return; }
        ranges.push({ id: id, load: function () {
          return coversDays(daily, DAYS[id]) ? Promise.resolve(windowOf(daily, DAYS[id])) : long().then(function (lp) { return windowOf(lp, DAYS[id]); });
        } });
      });
      ranges.push({ id: "Max", load: function () { return long(); } });
      ranges.forEach(function (x) { var f = x.load; x.load = function () { return f.call(x); }; });
      var initial = "1J";
      try { var mem = root.localStorage.getItem(RANGE_KEY); if (mem) initial = C.canonRange(mem === "MAX" ? "Max" : mem); } catch (e) { /* ohne Gedächtnis */ }
      if (C.RANGES.indexOf(initial) < 0 || (given && initial === "1T" && !o.day)) initial = "1J";
      var chart = C.mount(host, { ranges: ranges, initial: initial, fullBar: true, bleed: o.bleed, currency: o.currency || "USD", label: o.label || ticker, height: o.height, axis: o.axis,
        /* o.onScrub (Bühne der Aktienseite): berührter Punkt mit Bezug des Zeitraums und Datum; der Aufrufer zeigt ihn im Kopf. */
        onScrub: o.onScrub ? function (p, g) { o.onScrub(p, { base: g.first, when: p ? whenText(p.t) : "", last: g.pts[g.pts.length - 1] }); } : null,
        onSelect: function (id) { try { root.localStorage.setItem(RANGE_KEY, id === "Max" ? "MAX" : id); } catch (e) { /* ohne Gedächtnis */ } },
        onRange: function (id, g) { if (o.onRange) o.onRange(Object.assign({ id: id, values: g && g.pts ? g.pts.map(function (p) { return p.v; }) : null }, rangeLabel(id, C.rangeChange(id, g), g && g.pts && g.pts[0] && g.pts[0].t, g && g.pts && g.pts.length && g.pts[g.pts.length - 1].t))); } });
      return chart;
    });
  }
  function loadDetail(ticker) { return getJSON("/discover/data/stocks/US_REAL/" + encodeURIComponent(ticker) + ".json"); }
  /* Quellen der Modulseiten (dieselben Dateien, die die Module lesen; je Aktie ein kleiner Ausschnitt, der Wellen-Index einmal). */
  var EW_INDEX = "/quant/data/technical-intelligence/v3/elliott-home.json";
  function shard(ticker) { var I = ident(); return I ? I.shardKey(ticker) : String(ticker).slice(0, 2); }
  function loadTech(ticker) { return getJSON("/technical/data/stock/" + shard(ticker) + ".json").then(function (j) { var x = j && j.stocks && j.stocks[ticker]; return x || null; }); }
  /* Ein Ausschnitt ohne Treffer hat keine Datei (z. B. NV). Die Liste der Ausschnitte steht in summary.json (tickerShards) – wie auf
     der Supertrader-Seite; steht der Schlüssel dort nicht, ist das „Keine der 13“ und kein Ladefehler (02.01.2027). */
  function loadSf(ticker) {
    return Promise.all([getJSON("/supertrader/data/sf-candidates/ticker/" + shard(ticker) + ".json"), root.STNames ? null : script("/supertrader/assets/st-names.js")]).then(function (r) {
      var j = r[0];
      if (j) return { views: (j.views || []).filter(function (v) { return v && v.ticker === ticker; }), asOf: j.asOf || null };
      return getJSON("/supertrader/data/sf-candidates/summary.json").then(function (sum) { return sum && Array.isArray(sum.tickerShards) && sum.tickerShards.indexOf(shard(ticker)) < 0 ? { views: [], asOf: sum.asOf || null } : null; });
    });
  }
  /* Faktordaten je Aktie (19 KB, gzip): Quant Score, Platz und die Einzelwerte für das Fenster Quant. Ohne DecompressionStream: null. */
  function getGz(path) {
    if (!root.DecompressionStream || !root.Response) return Promise.resolve(null);
    if (!cache["gz:" + path]) cache["gz:" + path] = root.fetch(path, { credentials: "omit" }).then(function (r) { return r.ok ? r.arrayBuffer() : null; }).then(function (b) {
      if (!b) return null;
      var u = new Uint8Array(b);
      if (u[0] !== 0x1f || u[1] !== 0x8b) return JSON.parse(new TextDecoder().decode(u));
      return new root.Response(new root.Blob([b]).stream().pipeThrough(new root.DecompressionStream("gzip"))).json();
    }).catch(function () { return null; });
    return cache["gz:" + path];
  }
  function loadFactors(ticker) { return getGz("/quant/data/product/factor-evidence-v1/" + shard(ticker) + ".json.gz").then(function (j) { var r = j && j.securities && j.securities[ticker]; return r ? Object.assign({ doc: j }, r) : null; }); }
  function loadEw() { return Promise.all([getJSON(EW_INDEX), root.VUElliottHome ? null : script("/elliott/engine/home-model.js")]).then(function (r) { return r[0]; }); }
  function loadShort(ticker) { return getJSON("/quant/data/market/short/rows/" + shard(ticker) + ".json").then(function (j) { return (j && j.rows && j.rows[ticker]) || null; }); }
  function loadMoves(ticker) { return getJSON("/core/data/factor-moves-v1/" + shard(ticker) + ".json").then(function (j) { var r = j && j.rows && j.rows[ticker]; return r ? { row: r, firstDay: j.firstDay || null, asOf: j.asOf || null } : null; }); }
  function loadAvail(ticker) { var SC = root.VUCore && root.VUCore.StockContext; try { return SC ? getJSON(SC.availabilityUrl(SC.fromUs(ticker))) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  /** Alles für die Vorschau und die Aktienseite. */
  function load(ticker, o) {
    return ready().then(function () {
      return Promise.all([loadDetail(ticker), loadWatch(ticker), loadTech(ticker), loadSf(ticker), loadEw(), loadAvail(ticker), loadShort(ticker), loadMoves(ticker), loadFactors(ticker)]);
    }).then(function (r) {
      return { ticker: ticker, name: o && o.name, detail: r[0], watch: r[1] && r[1].view, strategies: r[1] && r[1].strategies, meta: r[1] && r[1].meta,
        tech: r[2], sf: r[3], stNames: root.STNames || null, ew: r[4], ewModel: root.VUElliottHome || null, avail: r[5], short: r[6], moves: r[7], factors: r[8] };
    });
  }

  /* ------------------------------------------------------------ Merkliste
     Wie Discover: lokale Liste, angemeldet gekoppelt an die Konto-Watchlist (assets/watchlist-button.js#couple). */
  function localList() { try { var a = JSON.parse(root.localStorage.getItem(WATCH_KEY) || "[]"); return Array.isArray(a) ? a.filter(function (s) { return /^[A-Z0-9.\-]{1,24}$/.test(s); }).slice(0, 100) : []; } catch (e) { return []; } }
  var localWatch = {
    has: function (t) { return localList().indexOf(t) >= 0; },
    toggle: function (t) { var l = localList(), i = l.indexOf(t); if (i < 0) l.unshift(t); else l.splice(i, 1); try { root.localStorage.setItem(WATCH_KEY, JSON.stringify(l)); } catch (e) { /* nur diese Sitzung */ } return i < 0; }
  };
  function watchStore() { var W = root.VUWatchButton; return W && W.couple ? W.couple(localWatch) : localWatch; }
  function toast(text) {
    var doc = root.document, t = doc.querySelector(".vsk-toast");
    if (!t) { t = doc.createElement("div"); t.className = "vsk-toast"; t.setAttribute("role", "status"); doc.body.appendChild(t); }
    t.textContent = text; t.classList.add("on");
    clearTimeout(toast.t); toast.t = setTimeout(function () { t.classList.remove("on"); }, 1800);
  }
  /** Herz-Knöpfe [data-vsk-heart] in scope bedienen. */
  function bindHearts(scope) {
    Array.prototype.forEach.call(scope.querySelectorAll("[data-vsk-heart]"), function (b) {
      if (b.__vsk) return; b.__vsk = true;
      var t = b.getAttribute("data-vsk-heart"), paint = function () { var on = watchStore().has(t); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", t + (on ? " von der Watchlist entfernen" : " auf die Watchlist")); };
      b.addEventListener("click", function () { var on = watchStore().toggle(t); paint(); toast(on ? "Auf der Watchlist" : "Entfernt"); });
      paint();
      ["vu-watchlist-ready", "vu-watchlist-change"].forEach(function (e) { root.addEventListener(e, function () { if (b.isConnected) paint(); }); });
    });
  }

  /* -------------------------------------------------------------- Fenster */
  function popup(id, body, label) {
    var el = root.VUUI.popup({ id: id, title: "", label: label, body: '<div class="vsk">' + body + "</div>", cls: "vsk-sheet" });
    return el;
  }
  /** Chart der Vorschau in der Breite des Fensters zeichnen (Prototyp: über die volle Breite). */
  function drawPreviewChart(el, points) {
    var host = el.querySelector("[data-vsk-chart]"), panel = el.querySelector(".vu-sheet-ui") || el;
    if (!host || points.length < 2) return;
    host.innerHTML = line(points.map(function (p) { return p[1]; }), Math.round(panel.clientWidth || 390), 130, { fill: true, base: true, sw: 2.2 });
  }
  function openCompare(a, partnerTicker, partnerName) {
    return loadWatch(partnerTicker).then(function (w) {
      var b = summarize({ ticker: partnerTicker, name: partnerName, watch: w && w.view });
      var c = compare(a.modules.quant && a.modules.quant.profile, b.modules.quant && b.modules.quant.profile);
      if (!c) { toast("Für " + (partnerName || partnerTicker) + " liegt kein Profil vor"); return null; }
      return popup("vsk-compare", compareHtml(a, b, c), "Vergleich " + (a.name || a.ticker || "") + " und " + (partnerName || partnerTicker));
    });
  }
  /** Erster ähnlicher Titel mit Profil (für „Vergleichen“). */
  function comparePartner(v) { return v.modules.quant && v.similar.length ? v.similar[0] : null; }

  /* Modul-Kontext (Klickentwurf 17.11.2026): wird die Vorschau in einem Modul geöffnet, führt „Ganz öffnen“ auf
     /aktie/#/<T>/<modul> – die Aktienseite öffnet dann gleich das Fenster dieses Moduls. Das Modul kommt aus der Zuordnung
     des Rahmens (VUNavigation.product, dieselbe wie Menü und Reiter); Home, Discover, Suche, News, Ich und KI geben keinen
     Kontext (Discover ist der Einstieg der Aktienseite und hat kein eigenes Fenster-Ziel). */
  var CONTEXT_MODULES = ["quant", "technical", "fundamental", "hedgefonds", "elliott", "supertrader"];
  function moduleContext() {
    var N = root.VUNavigation, id = null;
    try { id = N && typeof N.product === "function" ? N.product() : null; } catch (e) { id = null; }
    return CONTEXT_MODULES.indexOf(id) >= 0 ? id : null;
  }
  /** Adresse der Aktienseite, mit Modul-Kontext: /aktie/#/<T> bzw. /aktie/#/<T>/<modul>. */
  function aktieHref(ticker, mod) { return "/aktie/#/" + encodeURIComponent(String(ticker).toUpperCase()) + (CONTEXT_MODULES.indexOf(mod) >= 0 ? "/" + mod : ""); }

  /**
   * Vorschau öffnen. Liefert Promise<boolean>: false, wenn das Kürzel keine US-Aktie ist oder nichts vorliegt
   * (der Aufrufer folgt dann seinem Link).
   */
  function open(ticker, o) {
    if (root.document && isEurope(String(ticker || "").trim(), o)) return openEurope(String(ticker).trim(), o);
    var t = String(ticker || "").trim().toUpperCase(), opt = o || {};
    if (!US_TICKER.test(t) || !root.document) return Promise.resolve(false);
    return load(t, opt).then(function (src) {
      if (!src.detail && !src.watch) return false;
      var v = summarize(src), partner = comparePartner(v);
      var el = popup("vsk-stock", previewHtml(v, { saved: watchStore().has(t), compare: !!partner }), "Aktien-Vorschau " + (v.name || t));
      if (!el) return false;
      el.setAttribute("data-vsk-ticker", t);
      bindHearts(el);
      var chartHost = el.querySelector("[data-vsk-chart]"), quoteSQ = null, lastRange = null;
      /* Kopf: vorläufiger Sitzungskurs, solange der amtliche Schluss dieser Sitzung fehlt (sessionQuote). */
      function paintHead(r) {
        var mv = el.querySelector("[data-vsk-move]"), since = el.querySelector("[data-vsk-since]"), px = el.querySelector("[data-vsk-price]"), quote = live || quoteSQ;
        if (px && quote) px.textContent = money(quote.value, v.price.currency);
        var day = !r || r.id === "1T";
        var SQ = root.VUCore && root.VUCore.SessionQuote;
        var pct = day ? (quote ? quote.changePct : v.price && isNum(v.price.changePct) ? v.price.changePct : r && r.pct) : quote && SQ ? SQ.rangePct(r, quote) : r.pct;
        if (mv && isNum(pct)) mv.innerHTML = move(pct);
        /* Variante G: im 1T keine Zeile unter dem Kurs; die Box „Vorbörse“/„Nachbörse“ steht direkt darunter. */
        if (since) { since.hidden = day; since.textContent = day ? "" : quote ? r.label + " · Kurs " + quote.label : r.label; }
        if (dh) dh.setRange(day ? "1T" : r.id);
      }
      var dh = null, row = el.querySelector("[data-vsk-price]");
      var live = null, liveStop = null;
      dayHead(row && row.parentNode, t, v.price).then(function (h) {
        if (!h) return; if (!el.isConnected) { h.dispose(); return; } dh = h; paintHead(lastRange);
        liveStop = dayLive(t, v.price, function (x) { if (!el.isConnected) { if (liveStop) liveStop(); return; } live = x; paintHead(lastRange); });
      });
      sessionQuote(t, v.price).then(function (q) { if (!q || !el.isConnected) return; quoteSQ = q; paintHead(lastRange); });
      if (chartHost) mountChart(chartHost, t, { height: 170, bleed: false,
        extendedReference: function () { return v.price && isNum(v.price.value) && v.price.date ? { price: v.price.value, date: String(v.price.date).slice(0, 10) } : null; },
        onRange: function (r) { lastRange = r; paintHead(r); } }).then(function (c) { if (!c) loadSeries(t).then(function (p) { if (el.isConnected) drawPreviewChart(el, p); }); });
      var cmp = el.querySelector("[data-vsk-compare]");
      if (cmp) cmp.addEventListener("click", function () { openCompare(v, partner.ticker, partner.name); });
      /* „Ganz öffnen“ mit Modul-Kontext; auf der Aktienseite derselben Aktie: nur schließen. */
      var go = el.querySelector("[data-vsk-open]"), ctxMod = moduleContext();
      if (go && ctxMod) go.setAttribute("href", aktieHref(t, ctxMod));
      if (go) go.addEventListener("click", function () { if (root.VUUI) root.VUUI.closeSheet(el); });
      return true;
    });
  }
  /* ------------------------------------------------------------ Europa
     Europa-Phase 1 (Owner 20.12.2026: „nahtlos in das gesamte Universum“; Design wie bei Nvidia, Owner 19.12.2026): dieselbe
     Vorschau, nur was die Discover-Europa-Seite trägt – Logo, Name, Kürzel und Börse, Schlusskurs in Landeswährung (Euro bei
     Euro-Titeln; der Dollar-Schalter rechnet Europa-Kurse nicht um), Veränderung über zwölf Monate aus derselben Regel wie die
     Discover-Seite (discover/engines/europe-detail.js#metricsFromCloses: keine Rendite über einen ungeklärten Kurssprung),
     Kurslinie eines Jahres und „Ganz öffnen“ = Aktienseite /aktie/#/<Kürzel> (StockContext.page, Europa-Phase 2, aktie/europa.js). Keine Urteile. Modul-Pillen nur aus
     dem Verfügbarkeits-Manifest (/core/data/stock-availability/<shard>.json, wie der Navigator): Quant Europa, Technical,
     Chartbild, Elliott und Fundamental, wenn sie den Titel nachweislich führen; Supertrader führt Europa nicht (nur
     Schattenlauf, StockContext.ROUTABLE). Kein Tageswert: Discover zeigt für
     Europa keine Tagesveränderung ohne belegte Sitzungsfolge (core/europe-market-data.js#getLatestPrice). */
  var EU_HORIZONS = [["return12M", "12 Monate"], ["return6M", "6 Monate"], ["return3M", "3 Monate"], ["return1M", "1 Monat"]];
  function europeSeriesPath(id) { return "/discover/data/europe/series/" + encodeURIComponent(id) + ".json"; }
  function europeFundamentalsPath(id) { return "/discover/data/europe/fundamentals/" + encodeURIComponent(id) + ".json"; }
  /**
   * Ansicht eines Europa-Listings. src: {securityId, name?, ticker?, logoKey?, series (discover/data/europe/series/<id>.json),
   * fundamentals (discover/data/europe/fundamentals/<id>.json, optional), detail (VUDiscover.EuropeDetail), exchanges (VUCore.Exchanges), page (href)}.
   */
  function summarizeEurope(src) {
    var s = src || {}, ser = s.series || {}, fd = s.fundamentals || {};
    var pts = (Array.isArray(ser.points) ? ser.points : []).filter(function (p) { return Array.isArray(p) && typeof p[0] === "string" && isNum(p[1]) && p[1] > 0; });
    var mic = String(s.securityId || "").slice(String(s.securityId || "").lastIndexOf("_") + 1);
    var name = s.name || fd.name || s.securityId, ticker = s.ticker || fd.ticker || null, last = pts[pts.length - 1] || null;
    var out = { region: "EUROPE", securityId: s.securityId, ticker: ticker, name: name, short: shortName(name), logoKey: s.logoKey || null,
      exchange: s.exchanges && s.exchanges.label ? s.exchanges.label(mic) : mic, mic: mic, points: pts, href: s.page || "/aktie/#/" + encodeURIComponent(s.securityId || "") };
    if (last) out.price = { value: last[1], currency: ser.currency || null, date: last[0] };
    var m = s.detail && s.detail.metricsFromCloses ? s.detail.metricsFromCloses(pts) : null;
    if (m) for (var i = 0; i < EU_HORIZONS.length; i++) {
      var k = EU_HORIZONS[i][0];
      if (m.metricStatus[k] === "CALCULATED" && isNum(m.metrics[k])) { out.change = { pct: m.metrics[k] * 100, label: EU_HORIZONS[i][1] }; break; }
    }
    return out;
  }
  /* Modul-Pillen eines Europa-Listings aus dem Ausschnitt des Verfügbarkeits-Manifests (nur Zustand "available"). */
  var EU_PILLS = [["quant", "quant", "Quant Europa"], ["technical", "technical", "Technical"], ["technik", "chartbild", "Chartbild"], ["elliott", "elliott", "Elliott"], ["fundamental", "fundamental", "Fundamental"]];
  function europePills(id, manifest) {
    var SC = root.VUCore && root.VUCore.StockContext, ctx = null;
    try { ctx = SC ? SC.fromEurope({ securityId: id }) : null; } catch (e) { ctx = null; }
    if (!ctx || !manifest) return [];
    return EU_PILLS.map(function (p) { var m = SC.moduleState(ctx, p[0], manifest); return m.state === "available" && m.href ? { icon: p[1], text: p[2], href: m.href, module: p[0] } : null; }).filter(Boolean);
  }
  function loadEuropeAvail(id) { var SC = root.VUCore && root.VUCore.StockContext; try { return SC ? getJSON(SC.availabilityUrl(SC.fromEurope({ securityId: id }))) : Promise.resolve(null); } catch (e) { return Promise.resolve(null); } }
  function europeHtml(v) {
    var sub = [v.ticker, v.exchange, v.price && v.price.currency].filter(Boolean).join(" · ");
    return '<div class="k-fl k-g12">' + logo(v.logoKey || v.short || "", "b") + '<div class="k-f1"><h2 class="k-h2" style="font-size:20px">' + esc(v.name) + '</h2><div class="k-sm k-mut">' + esc(sub) + "</div></div></div>" +
      (v.price && isNum(v.price.value) ? '<div class="k-fl k-g8 k-mt12" style="align-items:center;flex-wrap:wrap"><span class="k-num" style="font-size:21px" data-vsk-price>' + esc(money(v.price.value, v.price.currency)) + '</span><span data-vsk-move>' + (v.change ? move(v.change.pct) : "") + "</span></div>" +
        (v.change ? '<div class="k-xs k-mut k-b7 k-mt4" data-vsk-since>' + esc(v.change.label) + "</div>" : "") : "") +
      '<div data-vsk-chart style="margin-top:8px">' + (v.points.length > 1 ? line(v.points.map(function (p) { return p[1]; }), 430, 130, { fill: true, base: true, sw: 2.2 }) : "") + "</div>" +
      (v.pills && v.pills.length ? '<div class="k-eb k-mt16">In diesen Modulen</div><div class="k-fl k-g6 k-wr k-mt8" data-vsk-modules>' + v.pills.map(function (p) {
        return '<a class="k-pill dk k-tap" style="height:32px" href="' + esc(p.href) + '" data-module="' + esc(p.module) + '">' + icon(p.icon, 15) + " " + esc(p.text) + "</a>";
      }).join("") + "</div>" : "") +
      '<div class="k-fl k-g8 k-mt16"><a class="k-btn k-f1 k-tap" href="' + esc(v.href) + '" data-vsk-open>Ganz öffnen</a></div>' +
      (v.price && v.price.date ? '<p class="k-xs k-mut k-mt8" style="text-align:center">Schluss ' + esc(dateShort(v.price.date)) + " · Europa · keine Empfehlung</p>" : "");
  }
  function europePage(id) {
    var SC = root.VUCore && root.VUCore.StockContext;
    try { return SC && SC.page ? SC.page(SC.fromEurope({ securityId: id })) : null; } catch (e) { return null; }
  }
  /** Europa-Vorschau öffnen. Liegt keine Kursreihe vor, führt der Tipp auf die Discover-Seite (liefert dann ebenfalls true). */
  function openEurope(id, o) {
    var opt = o || {}, tr = opt.trigger && opt.trigger.getAttribute ? opt.trigger : null;
    return ready().then(function () {
      return Promise.all([getJSON(europeSeriesPath(id)), getJSON(europeFundamentalsPath(id)),
        root.VUDiscover && root.VUDiscover.EuropeDetail ? true : script("/discover/engines/europe-detail.js"),
        root.VUCore && root.VUCore.Exchanges ? true : script("/core/exchanges.js"), loadEuropeAvail(id)]);
    }).then(function (r) {
      var page = europePage(id) || "/aktie/#/" + encodeURIComponent(id);
      if (!r[0] || !Array.isArray(r[0].points) || r[0].securityId !== id) { root.location.assign(page); return true; }
      var v = summarizeEurope({ securityId: id, name: opt.name || (tr && tr.getAttribute("data-vu-stock-name")) || null, ticker: tr && tr.getAttribute("data-vu-stock-ticker"),
        logoKey: opt.logoKey || (tr && tr.getAttribute("data-vu-stock-logo")) || null, series: r[0], fundamentals: r[1],
        detail: root.VUDiscover && root.VUDiscover.EuropeDetail, exchanges: root.VUCore && root.VUCore.Exchanges, page: page });
      v.pills = europePills(id, r[4]);
      var el = popup("vsk-stock", europeHtml(v), "Aktien-Vorschau " + (v.name || id));
      if (!el) { root.location.assign(page); return true; }
      el.setAttribute("data-vsk-security", id);
      drawPreviewChart(el, v.points);
      var go = el.querySelector("[data-vsk-open]");
      if (go) go.addEventListener("click", function () { if (root.VUUI) root.VUUI.closeSheet(el); });
      return true;
    });
  }
  function isEurope(id, o) {
    var tr = o && o.trigger && o.trigger.getAttribute ? o.trigger : null;
    return EU_SECURITY_ID.test(String(id || "")) && (!tr || !tr.getAttribute("data-vu-stock-region") || tr.getAttribute("data-vu-stock-region") === "EUROPE");
  }

  /** Klick-Delegation: ein Tipp auf [data-vu-stock] öffnet die Vorschau (Name aus data-vu-stock-name). Einmal je Bereich. */
  function bind(scope) {
    var host = scope || root.document;
    if (!host || host.__vskBound) return;
    host.__vskBound = true;
    host.addEventListener("click", function (e) {
      var n = e.target.closest && e.target.closest("[data-vu-stock]");
      if (!n || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
      if (e.target.closest("[data-vsk-heart]") || n.tagName === "HEADER") return;
      var t = n.getAttribute("data-vu-stock");
      if (!US_TICKER.test(String(t || "").toUpperCase()) && !isEurope(t, { trigger: n })) return;
      e.preventDefault();
      open(t, { name: n.getAttribute("data-vu-stock-name") || "", trigger: n }).then(function (ok) { if (!ok && n.href) root.location.assign(n.href); });
    });
  }

  return Object.freeze({
    VERSION: VERSION, open: open, bind: bind, moduleContext: moduleContext, aktieHref: aktieHref, CONTEXT_MODULES: CONTEXT_MODULES,
    model: Object.freeze({ scoreOf: scoreOf, applyScore: applyScore, summarize: summarize, summarizeEurope: summarizeEurope, europePills: europePills, EU_HORIZONS: EU_HORIZONS, shortName: shortName, nameRest: nameRest, reportCur: reportCur, recentGrowth: recentGrowth, periodText: periodText, revenueLabel: revenueLabel, rangeLabel: rangeLabel, nearestZone: nearestZone, compare: compare, balance: balance, valuationWord: valuationWord, businessVerdict: businessVerdict, shortOf: shortOf, movesOf: movesOf, chartSummary: chartSummary, techVerdict: techVerdict, supertraderOf: supertraderOf, elliottOf: elliottOf,
      PROFILE_KEYS: PROFILE_KEYS, PROFILE_LABEL: PROFILE_LABEL, BAND_LABEL: BAND_LABEL, SHORT_LEVEL: SHORT_LEVEL, PRESSURE: PRESSURE, STRONG: STRONG, STRONG_BANDS: STRONG_BANDS, GRADE: GRADE, TREND: TREND, F_GRADE: F_GRADE, F_GROW: F_GROW, F_PROF: F_PROF, ST_STAGES: ST_STAGES, ST_STAGE_TXT: ST_STAGE_TXT }),
    draw: Object.freeze({ line: line, bars: bars, radar: radar, ring: ring, move: move, icon: icon, logo: logo, HEART: HEART, CHEV: CHEV }),
    fmt: Object.freeze({ num: num, pct: pct, money: money, compact: compact, dateShort: dateShort, esc: esc }),
    html: Object.freeze({ preview: previewHtml, compare: compareHtml, europe: europeHtml }),
    data: Object.freeze({ ready: ready, getJSON: getJSON, getGz: getGz, load: load, loadWatch: loadWatch, loadSeries: loadSeries, loadIntraday: loadIntraday, loadDetail: loadDetail, seriesPath: seriesPath, script: script, sessionQuote: sessionQuote, dayReady: dayReady }),
    chart: Object.freeze({ mount: mountChart, dayHead: dayHead, dayLive: dayLive }),
    ui: Object.freeze({ popup: popup, bindHearts: bindHearts, toast: toast, watchStore: watchStore, openCompare: openCompare, comparePartner: comparePartner })
  });
});
