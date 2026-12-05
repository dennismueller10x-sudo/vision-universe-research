/* =========================================================================
   VISION UNIVERSE DISCOVER — Konzeptstudie „Discover 2027“ (Entwurf)

   Eine klickbare Studie, kein Produktcode: sie zeigt, wie der Feed, der
   Schnell-Check, die Tagesrunde und die Bilanz aussehen würden. Sie liest
   ausschließlich veröffentlichte Discover-Artefakte (discover/data/**,
   Kursreihen nach ADR-002) und rechnet kein Fachmodell. Die Lesehilfe im
   Schnell-Check (Stufen je Bereich) ist eine Darstellungsregel dieser
   Studie und als Entwurf beschriftet. Was es noch nicht als Daten gibt
   (Bilanz je Reihe), steht ohne Zahlen da.

   Gemerkt wird nur auf dem Gerät (localStorage, Schlüssel KEY).
   ========================================================================= */
(function () {
  "use strict";

  var ROWS_BASE = "/discover/data/rows/US_REAL/";
  var KEY = "vu-discover-konzept-v1";
  var $ = function (s, r) { return (r || document).querySelector(s); };

  /* ---------- Reihen der Studie: Titel, Beweis-Zahl je Karte, Erklärung ---------- */
  var ROWS = [
    { id: "market-leaders", title: "Leader", sub: "Die stärksten Aktien über Monate", icon: "▲",
      proof: function (c) { var p = c.metrics.leadershipPercentile; return num(p) ? { v: "Top " + fmt(Math.max(0.1, 100 - p), 100 - p < 10 ? 1 : 0) + " %", l: "Kursstärke im Markt" } : null; },
      learn: { was: "Aktien, deren Kurs sich über 3, 6 und 12 Monate stärker entwickelt hat als fast alle anderen.",
               forschung: "Relative Stärke / Momentum: Jegadeesh & Titman (1993).",
               grenze: "Ein Durchschnittseffekt über viele Aktien. In scharfen Marktwenden fällt genau diese Gruppe oft am stärksten (Daniel & Moskowitz 2016)." } },
    { id: "new-52-week-highs", title: "Neue Jahreshochs", sub: "Höchster Stand seit zwölf Monaten", icon: "◆",
      proof: function (c) { var d = c.metrics.distanceTo52wHigh; return num(d) ? { v: d > -0.005 ? "Am Hoch" : fmt(d * 100, 1) + " %", l: d > -0.005 ? "52-Wochen-Hoch" : "unter dem Hoch" } : null; },
      learn: { was: "Der Schlusskurs steht auf oder knapp unter dem höchsten Stand der letzten 52 Wochen.",
               forschung: "52-Wochen-Hoch-Effekt: George & Hwang (2004).",
               grenze: "Ein Hoch sagt nichts über den Preis der Firma. Nach starken Anstiegen sind Rücksetzer normal." } },
    { id: "breakout-watch", title: "Ausbrüche", sub: "Deutlich mehr Handel, und der Kurs zieht an", icon: "↗",
      proof: function (c) { var r = c.metrics.volumeSpikeRatio; return num(r) ? { v: fmt(r, 1) + "×", l: "Handel gegenüber üblich" } : null; },
      learn: { was: "Der Kurs verlässt eine Spanne nach oben, und es wird viel mehr gehandelt als sonst.",
               forschung: "Volumen als Bestätigung ist Lehrbuchwissen der Chartanalyse, die Studienlage dazu ist gemischt.",
               grenze: "Viele Ausbrüche scheitern in den ersten Tagen. Die Reihe zeigt das Ereignis, nicht dessen Ausgang." } },
    { id: "fallen-angels", title: "Fallen Angels", sub: "Starke Zahlen, Kurs weit unter dem Hoch", icon: "↯",
      proof: function (c) { var d = c.metrics.distanceTo52wHigh; return num(d) ? { v: fmt(d * 100, 0) + " %", l: "vom Hoch" } : null; },
      learn: { was: "Firmen, die wachsen und Geld verdienen, deren Kurs aber mindestens 30 % unter dem Jahreshoch liegt.",
               forschung: "Qualität / Profitabilität: Novy-Marx (2013). Zur Kombination mit gefallenen Kursen gibt es keinen gesicherten Effekt.",
               grenze: "Ein tiefer Kurs sagt nichts darüber, wie es weitergeht. Oft gibt es einen Grund, der in den Zahlen noch nicht steht." } },
    { id: "langfristige-compounder", title: "Langfristige Compounder", sub: "Zehn Jahre Wachstum, jedes Jahr Gewinn", icon: "∞",
      proof: function (c) { var g = c.metrics.f_revenueGrowth10y; return num(g) ? { v: "+" + fmt(g * 100, 0) + " %", l: "Umsatz pro Jahr (10 J.)" } : null; },
      learn: { was: "Der Umsatz wuchs zehn Jahre lang um mindestens 10 % pro Jahr, und die Firma war in jedem Jahr profitabel.",
               forschung: "Qualität: Asness, Frazzini & Pedersen (2019), Fama & French (2015).",
               grenze: "Gute Firmen sind häufig hoch bewertet. Vergangenes Wachstum setzt sich nicht automatisch fort." } },
    { id: "trend-quality", title: "Ruhige Aufwärtstrends", sub: "Seit Monaten im Trend, die ruhigsten zuerst", icon: "≈",
      proof: function (c) { var v = c.metrics.volatility252d; return num(v) ? { v: fmt(v * 100, 0) + " %", l: "Schwankung pro Jahr" } : null; },
      learn: { was: "Aktien über ihrem Durchschnittskurs, sortiert nach geringer Schwankung.",
               forschung: "Low Volatility: Ang u. a. (2006), Frazzini & Pedersen (2014).",
               grenze: "Ruhig heißt nicht risikolos. Auch ruhige Aktien verlieren in einem Markteinbruch." } },
    { id: "comeback", title: "Comeback?", sub: "Deutlich gefallen, seit drei Monaten wieder im Plus", icon: "↺",
      proof: function (c) { var r = c.metrics.return3M; return num(r) ? { v: sign(r * 100, 0) + " %", l: "in 3 Monaten" } : null; },
      learn: { was: "Der Kurs war mindestens 25 % gefallen und liegt seit drei Monaten wieder mindestens 10 % im Plus.",
               forschung: "Kein gesicherter Effekt. Die Reihe ist eine Beobachtung, deshalb das Fragezeichen.",
               grenze: "Eine Erholung kann jederzeit enden. Die Reihe nennt keine Ursache." } }
  ];
  var ROUND_SIZE = 7;

  /* ---------- Zustand ---------- */
  var state = { mode: "einfach", filter: "alle", rows: {}, list: [], pos: -1, round: null, meta: null, logos: null, series: {} };
  var store = load();
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ohne Speicher: ohne Gedächtnis */ } }
  if (!store.marks) store.marks = [];
  if (store.mode) state.mode = store.mode;

  /* ---------- Helfer ---------- */
  function num(v) { return typeof v === "number" && isFinite(v); }
  function fmt(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−"); }
  function sign(v, d) { return (v > 0 ? "+" : "") + fmt(v, d); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  /* Beträge über den zentralen Currency Layer (quant/engines/fx/money-format.js), nie von Hand. */
  function money(v) { var F = window.VUFx && window.VUFx.Format; return F ? F.formatPrice(v, "USD", { decimals: 2, numberLocale: "de-DE" }) : fmt(v, 2) + " USD"; }
  function dateDe(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "." + p[1] + "." : ""; }
  function el(tag, cls, html) { var n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; }
  function getJSON(u) { return fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function name(c) { return String(c.companyName || c.symbol).replace(/\s+(Class [A-C]|Common Stock|Inc\.?|Corp\.?|Corporation|Holdings?)$/i, ""); }
  function pill(v, d, unit) {
    if (!num(v)) return '<span class="dk-pill dk-pill--na">–</span>';
    return '<span class="dk-pill ' + (v >= 0 ? "dk-pill--up" : "dk-pill--down") + '"><i>' + (v >= 0 ? "▲" : "▼") + "</i>" + sign(v, d == null ? 0 : d) + " " + (unit || "%") + "</span>";
  }

  /* ---------- Logos: eine Liste, sonst der Anfangsbuchstabe ---------- */
  function logoIndex() {
    return state.logos || (state.logos = getJSON("/discover/logos/index.json").then(function (m) {
      if (m && m.t != null) { var f = {}, x = m.x || {}; String(m.t).split(",").forEach(function (s) { if (s) f[s] = x[s] || "files/" + s + ".png"; }); return f; }
      return (m && m.files) || {};
    }).catch(function () { return {}; }));
  }
  function logo(c) {
    var n = el("span", "dk-logo", esc(name(c).charAt(0)));
    logoIndex().then(function (f) {
      if (!f[c.symbol]) return;
      var img = new Image(); img.alt = ""; img.decoding = "async";
      img.onload = function () { n.textContent = ""; n.appendChild(img); n.classList.add("dk-logo--img"); };
      img.src = "/discover/logos/" + f[c.symbol];
    });
    return n;
  }

  /* ---------- Kursreihe (veröffentlichte Discover-Reihe, ADR-002) ---------- */
  function series(c) {
    var ps = c.priceSeries;
    if (!ps || ps.status !== "CALCULATED" || !ps.path) return Promise.resolve(null);
    return state.series[ps.path] || (state.series[ps.path] = getJSON(ps.path).then(function (s) {
      return s && s.status === "CALCULATED" && s.points && s.points.length > 20 ? s.points : null;
    }).catch(function () { return null; }));
  }
  function path(points, w, h, pad) {
    var lo = Infinity, hi = -Infinity, i;
    for (i = 0; i < points.length; i++) { lo = Math.min(lo, points[i][1]); hi = Math.max(hi, points[i][1]); }
    var sx = (w - 2 * pad) / (points.length - 1), sy = hi > lo ? (h - 2 * pad) / (hi - lo) : 0, d = "";
    for (i = 0; i < points.length; i++) d += (i ? "L" : "M") + (pad + i * sx).toFixed(1) + " " + (h - pad - (points[i][1] - lo) * sy).toFixed(1);
    return { d: d, lo: lo, hi: hi, x: function (k) { return pad + k * sx; }, y: function (v) { return h - pad - (v - lo) * sy; } };
  }
  var sparkObserver = "IntersectionObserver" in window ? new IntersectionObserver(function (entries) {
    entries.forEach(function (e) {
      if (!e.isIntersecting) return;
      sparkObserver.unobserve(e.target);
      var c = e.target.__card;
      series(c).then(function (pts) {
        if (!pts) { e.target.classList.add("dk-spark--none"); return; }
        var p = path(pts, 120, 44, 2), up = pts[pts.length - 1][1] >= pts[0][1];
        e.target.innerHTML = '<svg viewBox="0 0 120 44" preserveAspectRatio="none" aria-hidden="true"><path d="' + p.d + ' L118 44 L2 44 Z" class="dk-spark-fill"/><path d="' + p.d + '" class="dk-spark-line' + (up ? "" : " dk-spark-line--down") + '"/></svg>';
      });
    });
  }, { rootMargin: "200px" }) : null;

  /* ---------- Mein Filter (eigene Einstellung der Nutzerin, kein „für dich“) ---------- */
  var FILTERS = [
    { id: "alle", label: "Alle Aktien", test: function () { return true; } },
    { id: "index", label: "Im S&P 500, Nasdaq-100 oder Dow", test: function (c) { return (c.indexMemberships || []).length > 0; } },
    { id: "gewinn", label: "Nur mit Gewinn", test: function (c) { return num(c.metrics.f_netMargin) && c.metrics.f_netMargin > 0; } },
    { id: "ruhig", label: "Schwankung unter 30 %", test: function (c) { return num(c.metrics.volatility252d) && c.metrics.volatility252d < 0.30; } }
  ];
  function passes(c) { for (var i = 0; i < FILTERS.length; i++) if (FILTERS[i].id === state.filter) return FILTERS[i].test(c); return true; }

  /* ---------- Karte ---------- */
  function card(c, cfg, list, i) {
    var a = el("button", "dk-card"); a.type = "button";
    a.setAttribute("aria-label", name(c) + " im Schnell-Check öffnen");
    var proof = cfg.proof(c) || { v: (c.plain && c.plain.zahl && c.plain.zahl.wert) || "–", l: (c.plain && c.plain.zahl && c.plain.zahl.label) || "" };
    var neu = c.firstSeen && state.meta && c.firstSeen === state.meta.asOf;
    var head = el("span", "dk-card-head"); head.appendChild(logo(c));
    head.appendChild(el("span", "dk-card-name", "<b>" + esc(name(c)) + "</b><small>" + esc(c.symbol) + "</small>"));
    if (neu) head.appendChild(el("span", "dk-new", "Neu"));
    a.appendChild(head);
    var sp = el("span", "dk-spark"); sp.__card = c; a.appendChild(sp); if (sparkObserver) sparkObserver.observe(sp);
    a.appendChild(el("span", "dk-proof", "<b>" + esc(proof.v) + "</b><small>" + esc(proof.l) + "</small>"));
    a.appendChild(el("span", "dk-card-plain", esc((c.plain && c.plain.story) || "")));
    a.appendChild(el("span", "dk-card-pro",
      "<span>1M " + (num(c.metrics.return1M) ? sign(c.metrics.return1M * 100, 0) + " %" : "–") + "</span>" +
      "<span>3M " + (num(c.metrics.return3M) ? sign(c.metrics.return3M * 100, 0) + " %" : "–") + "</span>" +
      "<span>12M " + (num(c.metrics.return12M) ? sign(c.metrics.return12M * 100, 0) + " %" : "–") + "</span>"));
    a.addEventListener("click", function () { open(list, i, cfg, a); });
    return a;
  }

  /* ---------- Profi-Tabelle je Reihe ---------- */
  var COLS = [
    { k: "return1M", l: "1M", p: 1 }, { k: "return3M", l: "3M", p: 1 }, { k: "return12M", l: "12M", p: 1 },
    { k: "distanceTo52wHigh", l: "zum Hoch", p: 1 }, { k: "relativeStrengthPercentile", l: "RS", p: 0 },
    { k: "volumeSpikeRatio", l: "Vol ×", p: 0, d: 1 }, { k: "f_revenueGrowth3y", l: "Umsatz 3J", p: 1 },
    { k: "f_netMargin", l: "Marge", p: 1 }, { k: "f_pe", l: "KGV", p: 0 }
  ];
  function table(cards, cfg) {
    var wrap = el("div", "dk-table-wrap"), t = el("table", "dk-table"), sort = { k: null, dir: -1 };
    function draw() {
      var rows = cards.slice();
      if (sort.k) rows.sort(function (a, b) { var x = a.metrics[sort.k], y = b.metrics[sort.k]; if (!num(x)) return 1; if (!num(y)) return -1; return (x - y) * sort.dir; });
      t.innerHTML = "<thead><tr><th>Aktie</th>" + COLS.map(function (c) { return '<th><button type="button" data-k="' + c.k + '"' + (sort.k === c.k ? ' aria-pressed="true"' : "") + ">" + c.l + (sort.k === c.k ? (sort.dir < 0 ? " ↓" : " ↑") : "") + "</button></th>"; }).join("") + "</tr></thead>";
      var tb = el("tbody");
      rows.forEach(function (c, i) {
        var tr = el("tr"); tr.tabIndex = 0;
        tr.innerHTML = "<td><b>" + esc(name(c)) + "</b> <small>" + esc(c.symbol) + "</small></td>" + COLS.map(function (col) {
          var v = c.metrics[col.k]; if (!num(v)) return "<td>–</td>";
          return "<td" + (col.p && v < 0 ? ' class="dk-neg"' : "") + ">" + (col.p ? sign(v * 100, 0) + " %" : fmt(v, col.d || 0)) + "</td>";
        }).join("");
        var go = function () { open(rows, i, cfg, tr); };
        tr.addEventListener("click", go);
        tr.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
        tb.appendChild(tr);
      });
      t.appendChild(tb);
    }
    t.addEventListener("click", function (e) { var b = e.target.closest("button[data-k]"); if (!b) return; var k = b.getAttribute("data-k"); sort.dir = sort.k === k ? -sort.dir : -1; sort.k = k; draw(); });
    draw(); wrap.appendChild(t); return wrap;
  }

  /* ---------- Reihe ---------- */
  function rail(cfg, data) {
    var sec = $("#dk-row-" + cfg.id);
    var cards = data.cards.filter(passes);
    var body = $(".dk-rail-body", sec); body.textContent = "";
    $(".dk-rail-count", sec).textContent = state.filter === "alle"
      ? fmt(data.coverage.matched, 0) + " Aktien erfüllen die Regel"
      : cards.length + " von " + data.cards.length + " gezeigten passen zu deinem Filter";
    if (!cards.length) { body.appendChild(el("p", "dk-empty", "Keine der gezeigten Aktien passt zu deinem Filter.")); return; }
    if (state.mode === "profi" && sec.getAttribute("data-view") === "table") { body.appendChild(table(cards, cfg)); return; }
    var track = el("div", "dk-track");
    cards.slice(0, 12).forEach(function (c, i) { track.appendChild(card(c, cfg, cards, i)); });
    track.appendChild(bilanzTile(cfg));
    body.appendChild(track);
  }
  /* Bilanz der Reihe: nur die Form. Zahlen gibt es erst mit dem Bilanz-Lauf (Konzept, Backend B2). */
  function bilanzTile(cfg) {
    return el("div", "dk-bilanz",
      '<span class="dk-tag dk-tag--draft">Entwurf · noch ohne Zahlen</span>' +
      "<b>Bilanz dieser Reihe</b>" +
      "<p>Was wurde aus Aktien, die vor 3, 6 und 12 Monaten in „" + esc(cfg.title) + "“ standen?</p>" +
      '<div class="dk-bilanz-bars" aria-hidden="true"><i style="height:38%"></i><i style="height:62%"></i><i style="height:80%"></i><span>3M</span><span>6M</span><span>12M</span></div>' +
      "<small>Median, Anteil im Plus und schwächstes Zehntel neben dem S&amp;P 500. Forschung, nicht zertifiziert.</small>");
  }
  function railShell(cfg) {
    var sec = el("section", "dk-rail"); sec.id = "dk-row-" + cfg.id; sec.setAttribute("data-view", "cards");
    sec.innerHTML =
      '<header class="dk-rail-head"><span class="dk-rail-icon" aria-hidden="true">' + cfg.icon + "</span>" +
      '<div class="dk-rail-title"><h2>' + esc(cfg.title) + "</h2><p>" + esc(cfg.sub) + "</p></div>" +
      '<div class="dk-rail-tools"><button type="button" class="dk-chip dk-view" aria-pressed="false">Tabelle</button>' +
      '<a class="dk-chip" href="/discover/#/c/US_REAL/' + cfg.id + '">Alle</a></div></header>' +
      '<details class="dk-learn"><summary><span class="dk-rail-count">lädt …</span><span class="dk-learn-q">Was heißt das?</span></summary>' +
      '<div class="dk-learn-body"><p><b>Einfach gesagt.</b> ' + esc(cfg.learn.was) + "</p><p><b>Forschung.</b> " + esc(cfg.learn.forschung) + "</p><p><b>Grenze.</b> " + esc(cfg.learn.grenze) + "</p></div></details>" +
      '<div class="dk-rail-body"><div class="dk-track dk-track--wait"><i></i><i></i><i></i></div></div>';
    $(".dk-view", sec).addEventListener("click", function (e) {
      var t = sec.getAttribute("data-view") === "table" ? "cards" : "table";
      sec.setAttribute("data-view", t); e.currentTarget.setAttribute("aria-pressed", t === "table");
      if (state.rows[cfg.id]) rail(cfg, state.rows[cfg.id]);
    });
    return sec;
  }
  function loadRow(cfg) {
    if (state.rows[cfg.id]) return Promise.resolve(state.rows[cfg.id]);
    return getJSON(ROWS_BASE + cfg.id + ".json").then(function (d) { state.rows[cfg.id] = d; rail(cfg, d); return d; })
      .catch(function () { $("#dk-row-" + cfg.id + " .dk-rail-body").innerHTML = '<p class="dk-empty">Diese Reihe ist gerade nicht erreichbar.</p>'; return null; });
  }

  /* ---------- Schnell-Check ---------- */
  /* Lesehilfe der Studie (Entwurf): beschreibt je Bereich die Lage mit einem Wort. Kein Gesamturteil (EINORDNUNG.md L7). */
  function checks(m) {
    function band(v, cuts, words) { for (var i = 0; i < cuts.length; i++) if (v < cuts[i]) return words[i]; return words[cuts.length]; }
    var out = [];
    if (num(m.momentumPercentile)) out.push({ l: "Kursdynamik", fill: m.momentumPercentile, w: band(m.momentumPercentile, [33, 67], ["schwach", "mittel", "stark"]), pro: "Perzentil " + fmt(m.momentumPercentile, 0), top: m.momentumPercentile >= 67 });
    if (num(m.relativeStrengthPercentile)) out.push({ l: "Stärke zum Markt", fill: m.relativeStrengthPercentile, w: band(m.relativeStrengthPercentile, [33, 67], ["schwächer", "ähnlich", "stärker"]), pro: "RS-Perzentil " + fmt(m.relativeStrengthPercentile, 0), top: m.relativeStrengthPercentile >= 67 });
    if (num(m.distanceTo52wHigh)) out.push({ l: "Nähe zum Hoch", fill: Math.max(0, 100 + m.distanceTo52wHigh * 100), w: band(-m.distanceTo52wHigh, [0.05, 0.25], ["am Hoch", "darunter", "weit darunter"]), pro: fmt(m.distanceTo52wHigh * 100, 1) + " %", top: m.distanceTo52wHigh > -0.05 });
    if (num(m.f_revenueGrowth3y)) out.push({ l: "Wachstum", fill: Math.max(0, Math.min(100, m.f_revenueGrowth3y / 0.30 * 100)), w: band(m.f_revenueGrowth3y, [0, 0.05, 0.15], ["schrumpft", "gering", "solide", "stark"]), pro: "Umsatz " + sign(m.f_revenueGrowth3y * 100, 0) + " % p. a. (3 J.)", top: m.f_revenueGrowth3y >= 0.15 });
    if (num(m.f_netMargin)) out.push({ l: "Gewinn", fill: Math.max(0, Math.min(100, m.f_netMargin / 0.30 * 100)), w: band(m.f_netMargin, [0, 0.08, 0.20], ["Verlust", "dünn", "solide", "hoch"]), pro: "Nettomarge " + fmt(m.f_netMargin * 100, 0) + " %", top: m.f_netMargin >= 0.20 });
    if (num(m.f_pe) && m.f_pe > 0) out.push({ l: "Bewertung", fill: Math.min(100, m.f_pe / 60 * 100), w: band(m.f_pe, [15, 30], ["niedriges KGV", "mittleres KGV", "hohes KGV"]), pro: "KGV " + fmt(m.f_pe, 0), neutral: true });
    if (num(m.volatility252d)) out.push({ l: "Schwankung", fill: Math.min(100, m.volatility252d / 0.80 * 100), w: band(m.volatility252d, [0.20, 0.40], ["ruhig", "mittel", "stark"]), pro: fmt(m.volatility252d * 100, 0) + " % pro Jahr", neutral: true });
    return out;
  }
  function chart(node, c) {
    node.innerHTML = '<div class="dk-chart-wait">Kurs wird geladen …</div>';
    series(c).then(function (pts) {
      if (state.list[state.pos] !== c) return;
      if (!pts) { node.innerHTML = '<div class="dk-chart-wait">Für diese Aktie wird keine Kursreihe ausgeliefert.</div>'; return; }
      var W = 400, H = 170, p = path(pts, W, H, 6), last = pts[pts.length - 1], k = -1, i;
      if (c.firstSeen) for (i = 0; i < pts.length; i++) if (pts[i][0] >= c.firstSeen) { k = i; break; }
      var since = k >= 0 && k < pts.length - 1 ? last[1] / pts[k][1] - 1 : null;
      node.innerHTML = '<svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Kursverlauf ' + dateDe(pts[0][0]) + " bis " + dateDe(last[0]) + '">' +
        '<line x1="0" x2="' + W + '" y1="' + p.y(p.hi).toFixed(1) + '" y2="' + p.y(p.hi).toFixed(1) + '" class="dk-chart-high"/>' +
        '<path d="' + p.d + " L" + (W - 6) + " " + H + " L6 " + H + ' Z" class="dk-chart-fill"/><path d="' + p.d + '" class="dk-chart-line"/>' +
        (k >= 0 ? '<circle cx="' + p.x(k).toFixed(1) + '" cy="' + p.y(pts[k][1]).toFixed(1) + '" r="5" class="dk-chart-mark"/>' : "") +
        '<circle cx="' + p.x(pts.length - 1).toFixed(1) + '" cy="' + p.y(last[1]).toFixed(1) + '" r="4" class="dk-chart-dot"/></svg>' +
        '<div class="dk-chart-legend"><span>12 Monate · Hoch ' + money(p.hi) + "</span>" +
        (c.firstSeen ? "<span><i></i>in der Reihe seit " + dateDe(c.firstSeen) + (since != null ? " · seitdem " + sign(since * 100, 1) + " %" : "") + "</span>" : "") + "</div>";
    });
  }
  function marked(sym) { for (var i = 0; i < store.marks.length; i++) if (store.marks[i].s === sym) return i; return -1; }
  function toggleMark(c, cfg) {
    var i = marked(c.symbol);
    if (i >= 0) store.marks.splice(i, 1);
    else store.marks.push({ s: c.symbol, n: name(c), d: new Date().toISOString().slice(0, 10), p: c.price && c.price.value, r: cfg ? cfg.title : "Heute im Blick" });
    save(); bilanz();
  }
  function open(list, i, cfg, from) {
    state.list = list; state.pos = i; state.cfg = cfg; state.from = from || state.from;
    var c = list[i], m = c.metrics, panel = $("#dk-panel"), ck = checks(m), top = ck.filter(function (x) { return x.top; }).length, rated = ck.filter(function (x) { return !x.neutral; }).length;
    panel.hidden = false; document.documentElement.classList.add("dk-open");
    var round = state.round;
    panel.innerHTML =
      '<div class="dk-sheet" role="dialog" aria-modal="false" aria-label="Schnell-Check ' + esc(name(c)) + '">' +
      '<div class="dk-sheet-bar"><span class="dk-tag">' + (round ? "Tagesrunde · " + (i + 1) + " von " + list.length : esc(cfg ? cfg.title : "Heute im Blick") + " · " + (i + 1) + " von " + list.length) + "</span>" +
      '<button type="button" class="dk-round dk-close" aria-label="Schließen">✕</button></div>' +
      (round ? '<div class="dk-progress" aria-hidden="true">' + list.map(function (_, k) { return "<i" + (k <= i ? ' class="on"' : "") + "></i>"; }).join("") + "</div>" : "") +
      '<div class="dk-sheet-head"></div>' +
      '<div class="dk-price"><b>' + (c.price && num(c.price.value) ? money(c.price.value) : "–") + "</b>" + pill(c.changePercent && c.changePercent.value, 1) + "<small>Schluss " + dateDe(c.asOf) + "</small></div>" +
      '<div class="dk-chart"></div>' +
      '<p class="dk-story"><b>' + esc((c.plain && c.plain.story) || "") + ".</b> " + (c.plain && c.plain.zusatz ? esc(c.plain.zusatz) + ". " : "") + (c.hook && c.hook.text ? esc(c.hook.text) : "") + "</p>" +
      '<div class="dk-checks">' + ck.map(function (x) {
        return '<div class="dk-check"><span>' + x.l + '</span><div class="dk-bar' + (x.neutral ? " dk-bar--neutral" : "") + '"><i style="width:' + Math.round(x.fill) + '%"></i></div><b class="dk-w-einfach">' + x.w + '</b><b class="dk-w-profi">' + x.pro + "</b></div>";
      }).join("") + "</div>" +
      '<p class="dk-count">' + (rated ? top + " von " + rated + " Bereichen im oberen Drittel." : "") + ' <span class="dk-tag dk-tag--draft">Lesehilfe · Entwurf</span></p>' +
      '<div class="dk-actions"><button type="button" class="dk-btn dk-prev" aria-label="Vorherige Aktie"' + (i ? "" : " disabled") + ">←</button>" +
      '<button type="button" class="dk-btn dk-mark" aria-pressed="' + (marked(c.symbol) >= 0) + '">♡ <span>' + (marked(c.symbol) >= 0 ? "Gemerkt" : "Merken") + "</span></button>" +
      '<a class="dk-btn dk-btn--ghost" href="/discover/#/s/US_REAL/' + encodeURIComponent(c.symbol) + '">Ganz öffnen</a>' +
      '<button type="button" class="dk-btn dk-btn--lime dk-next">' + (i < list.length - 1 ? "Weiter →" : (round ? "Fertig ✓" : "Schließen")) + "</button></div>" +
      '<p class="dk-legal">Regelbasierte Beschreibung, Stand ' + dateDe(c.asOf) + ". Keine Anlageberatung, keine Empfehlung.</p></div>";
    var head = $(".dk-sheet-head", panel); head.appendChild(logo(c));
    head.appendChild(el("div", "", "<h3>" + esc(name(c)) + "</h3><small>" + esc(c.symbol) + " · " + esc(c.exchange || "") + ((c.indexMemberships || []).length ? " · " + esc(c.indexMemberships.map(function (x) { return x.label || x.name || x.id || x; }).join(", ")) : "") + "</small>"));
    chart($(".dk-chart", panel), c);
    $(".dk-close", panel).onclick = close;
    $(".dk-prev", panel).onclick = function () { step(-1); };
    $(".dk-next", panel).onclick = function () { step(1); };
    $(".dk-mark", panel).onclick = function () { toggleMark(c, cfg); open(list, i, cfg); $(".dk-mark", panel).focus(); };
    document.querySelectorAll(".dk-card[aria-current]").forEach(function (n) { n.removeAttribute("aria-current"); });
    if (from && from.classList && from.classList.contains("dk-card")) from.setAttribute("aria-current", "true");
  }
  function step(d) {
    var n = state.pos + d;
    if (n < 0) return;
    if (n >= state.list.length) { if (state.round) finishRound(); else close(); return; }
    open(state.list, n, state.round ? state.round.cfgs[n] : state.cfg);
  }
  function close() {
    var p = $("#dk-panel"); state.round = null; state.pos = -1;
    document.documentElement.classList.remove("dk-open");
    if (window.matchMedia("(min-width:1100px)").matches) { p.innerHTML = panelIdle(); } else { p.hidden = true; p.textContent = ""; }
    if (state.from && state.from.focus && document.body.contains(state.from)) state.from.focus();
  }
  function panelIdle() {
    return '<div class="dk-sheet dk-sheet--idle"><span class="dk-tag">Schnell-Check</span><h3>Tippe auf eine Aktie.</h3><p>Chart, drei Sätze und sieben Bereiche erscheinen hier, ohne den Feed zu verlassen. Mit ← und → geht es durch die Reihe, mit M wird gemerkt.</p></div>';
  }
  document.addEventListener("keydown", function (e) {
    if (state.pos < 0 || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
    else if (e.key === "Escape") close();
    else if (e.key === "m" || e.key === "M") { var b = $("#dk-panel .dk-mark"); if (b) b.click(); }
  });

  /* ---------- Tagesrunde: endlich, sieben Karten, danach ist Schluss ---------- */
  function today() { return state.meta ? state.meta.asOf : ""; }
  function startRound(from) {
    Promise.all(ROWS.map(loadRow)).then(function (all) {
      var seen = {}, list = [], cfgs = [];
      all.forEach(function (d, k) {
        if (!d) return;
        for (var i = 0; i < d.cards.length; i++) if (!seen[d.cards[i].symbol]) { seen[d.cards[i].symbol] = 1; list.push(d.cards[i]); cfgs.push(ROWS[k]); break; }
      });
      list = list.slice(0, ROUND_SIZE);
      state.round = { cfgs: cfgs };
      open(list, 0, cfgs[0], from);
    });
  }
  function finishRound() {
    store.roundDone = today(); save(); state.round = null; state.pos = -1;
    $("#dk-panel").innerHTML = '<div class="dk-sheet dk-sheet--done"><div class="dk-done-ring">✓</div><h3>Fertig für heute.</h3><p>Du hast die sieben Reihen von heute gesehen. Neue Daten gibt es nach dem nächsten US-Börsenschluss.</p><button type="button" class="dk-btn dk-btn--lime dk-close">Zurück zum Feed</button></div>';
    $("#dk-panel .dk-close").onclick = close;
    roundCard();
  }
  function roundCard() {
    var n = $("#dk-round"), done = store.roundDone && store.roundDone === today();
    n.innerHTML = '<div class="dk-round-ring' + (done ? " done" : "") + '"><b>' + (done ? "✓" : ROUND_SIZE) + "</b></div><div><span class=\"dk-tag\">Tagesrunde</span><h2>" +
      (done ? "Heute erledigt." : "Sieben Aktien, dann bist du fertig.") + "</h2><p>" +
      (done ? "Die nächste Runde kommt mit den Daten des nächsten Handelstags." : "Aus jeder Reihe die erste Aktie, je 10 Sekunden im Schnell-Check. Die Runde hat ein Ende.") +
      '</p></div><button type="button" class="dk-btn dk-btn--ink">' + (done ? "Noch einmal" : "Runde starten") + "</button>";
    $("button", n).onclick = function (e) { startRound(e.currentTarget); };
  }

  /* ---------- Meine Bilanz: gemerkte Aktien seit dem Merken (nur auf diesem Gerät) ---------- */
  function currentPrice(sym) {
    for (var id in state.rows) { var cs = state.rows[id].cards; for (var i = 0; i < cs.length; i++) if (cs[i].symbol === sym && cs[i].price && num(cs[i].price.value)) return cs[i].price.value; }
    return null;
  }
  function bilanz() {
    var n = $("#dk-meine"), ms = store.marks;
    if (!ms.length) {
      n.innerHTML = '<span class="dk-tag">Meine Bilanz</span><h2>Merke eine Aktie, und Discover misst mit.</h2><p>Ab dem Tag des Merkens steht hier, wie sich deine Auswahl entwickelt hat, aus welchen Reihen sie stammt und ob sie sich in einem Thema ballt. Im fertigen Produkt daneben: der S&amp;P 500 über dieselben Tage.</p>' +
        '<div class="dk-mini-list"><div class="dk-mini dk-mini--ghost"><span></span><i></i></div><div class="dk-mini dk-mini--ghost"><span></span><i></i></div></div>';
      return;
    }
    var by = {}, max = 0, maxRow = "", sum = 0, cnt = 0;
    var rows = ms.map(function (m) {
      by[m.r] = (by[m.r] || 0) + 1; if (by[m.r] > max) { max = by[m.r]; maxRow = m.r; }
      var cur = currentPrice(m.s), ch = cur != null && num(m.p) && m.p > 0 ? cur / m.p - 1 : null;
      if (ch != null) { sum += ch; cnt++; }
      return '<div class="dk-mini"><span><b>' + esc(m.n) + "</b><small>gemerkt am " + dateDe(m.d) + " · aus „" + esc(m.r) + "“</small></span>" + pill(ch == null ? null : ch * 100, 1) + "</div>";
    }).join("");
    n.innerHTML = '<span class="dk-tag">Meine Bilanz · nur auf diesem Gerät</span><h2>' + ms.length + (ms.length === 1 ? " gemerkte Aktie" : " gemerkte Aktien") +
      (cnt ? " · im Mittel " + sign(sum / cnt * 100, 1) + " % seit dem Merken" : "") + "</h2>" +
      (ms.length >= 3 && max / ms.length >= 0.67 ? '<p class="dk-hint">' + max + " von " + ms.length + " stammen aus „" + esc(maxRow) + "“. Deine Auswahl hängt stark an einer Regel.</p>" : "<p>Kursveränderung zwischen dem Schluss am Tag des Merkens und dem letzten Schluss. Vergangene Entwicklung, keine Aussage über die Zukunft.</p>") +
      '<div class="dk-mini-list">' + rows + '</div><button type="button" class="dk-chip dk-reset">Liste leeren</button>';
    $(".dk-reset", n).onclick = function () { store.marks = []; save(); bilanz(); };
  }

  /* ---------- Kopf: Heute in 60 Sekunden ---------- */
  function briefing(meta, pulse, im) {
    var rows = (meta.rows[0] && meta.rows[0].rows) || [], byId = {};
    rows.forEach(function (r) { byId[r.rowId] = r; });
    var env = pulse && pulse.environment, facts = [];
    if (env && env.label) facts.push("<b>" + esc(env.label) + "</b><small>Börsenlage · Stufe " + (env.level + 1) + " von " + (env.scale || []).length + "</small>");
    if (byId["new-52-week-highs"]) facts.push("<b>" + fmt(byId["new-52-week-highs"].matched, 0) + "</b><small>neue Jahreshochs</small>");
    if (byId["breakout-watch"]) facts.push("<b>" + fmt(byId["breakout-watch"].matched, 0) + "</b><small>Ausbrüche mit Volumen</small>");
    if (byId["fallen-angels"]) facts.push("<b>" + fmt(byId["fallen-angels"].matched, 0) + "</b><small>Fallen Angels</small>");
    $("#dk-facts").innerHTML = facts.map(function (f) { return "<div>" + f + "</div>"; }).join("");
    $("#dk-date").textContent = "Stand Schluss " + dateDe(meta.rows[0] ? im.asOf : "") + " · " + fmt(im.coverage.universeSize, 0) + " US-Aktien geprüft";
    /* Stories: Reihen mit neuen Aktien seit dem letzten Handelstag */
    var neu = rows.filter(function (r) { return r.neu > 0 && !r.theme; }).sort(function (a, b) { return b.neu - a.neu; }).slice(0, 10);
    var st = $("#dk-stories"); st.textContent = "";
    neu.forEach(function (r) {
      var own = ROWS.filter(function (x) { return x.id === r.rowId; })[0];
      var a = el("a", "dk-storyring", '<span><b>+' + r.neu + "</b></span><small>" + esc(own ? own.title : r.title.toLowerCase().replace(/(^|[\s+-])([a-zäöü])/g, function (_, a, b) { return a + b.toUpperCase(); })) + "</small>");
      a.href = own ? "#dk-row-" + r.rowId : "/discover/#/c/US_REAL/" + r.rowId;
      st.appendChild(a);
    });
    if (!neu.length) st.appendChild(el("p", "dk-empty", "Seit dem letzten Handelstag ist keine Aktie neu in eine Reihe gekommen."));
  }
  function billboard(im) {
    var cfg = { title: "Heute im Blick", proof: function () { return null; } }, list = im.cards.filter(passes), c = list[0], n = $("#dk-hero");
    if (!c) { n.hidden = true; return; }
    n.hidden = false;
    n.innerHTML = '<div class="dk-hero-chart"></div><div class="dk-hero-body"><span class="dk-tag dk-tag--lime">Nr. 1 heute</span><div class="dk-hero-name"></div>' +
      '<p class="dk-hero-story">' + pill(c.metrics.return12M * 100, 0) + " <b>" + esc(c.plain.story) + "</b><small>" + esc(c.plain.zahl.label) + (c.plain.zusatz ? " · " + esc(c.plain.zusatz) : "") + "</small></p>" +
      '<div class="dk-badges">' + (c.badges || []).map(function (b) { return "<span>" + esc(b.label) + (b.detail ? " · " + esc(b.detail) : "") + "</span>"; }).join("") + "</div>" +
      '<button type="button" class="dk-btn dk-btn--lime">Schnell-Check öffnen</button></div>';
    var hn = $(".dk-hero-name", n); hn.appendChild(logo(c)); hn.appendChild(el("h1", "", esc(name(c))));
    $("button", n).onclick = function (e) { open(list, 0, cfg, e.currentTarget); };
    series(c).then(function (pts) {
      if (!pts) return;
      var p = path(pts, 800, 220, 4);
      $(".dk-hero-chart", n).innerHTML = '<svg viewBox="0 0 800 220" preserveAspectRatio="none" aria-hidden="true"><path d="' + p.d + ' L796 220 L4 220 Z" class="dk-chart-fill"/><path d="' + p.d + '" class="dk-chart-line"/></svg>';
    });
    if (window.matchMedia("(min-width:1100px)").matches && state.pos < 0) open(list, 0, cfg);
  }

  /* ---------- Schalter ---------- */
  function applyMode() {
    document.documentElement.setAttribute("data-dk-mode", state.mode);
    document.querySelectorAll("[data-mode]").forEach(function (b) { b.setAttribute("aria-pressed", b.getAttribute("data-mode") === state.mode); });
  }
  function redraw() {
    ROWS.forEach(function (cfg) { if (state.rows[cfg.id]) rail(cfg, state.rows[cfg.id]); });
    if (state.im) billboard(state.im);
  }
  function controls() {
    document.querySelectorAll("[data-mode]").forEach(function (b) {
      b.addEventListener("click", function () { state.mode = b.getAttribute("data-mode"); store.mode = state.mode; save(); applyMode(); redraw(); });
    });
    var f = $("#dk-filter");
    FILTERS.forEach(function (x) {
      var b = el("button", "dk-chip", esc(x.label)); b.type = "button"; b.setAttribute("aria-pressed", x.id === state.filter);
      b.addEventListener("click", function () {
        state.filter = x.id; f.querySelectorAll("button").forEach(function (o) { o.setAttribute("aria-pressed", o === b); });
        redraw();
      });
      f.appendChild(b);
    });
    document.querySelectorAll("[data-tab]").forEach(function (b) {
      b.addEventListener("click", function () {
        var t = b.getAttribute("data-tab");
        document.querySelectorAll("[data-tab]").forEach(function (o) { o.setAttribute("aria-selected", o === b); });
        $("#dk-studie").hidden = t !== "studie"; $("#dk-konzept").hidden = t !== "konzept";
        if (t === "konzept") close();
        window.scrollTo(0, 0);
      });
    });
  }

  /* ---------- Start ---------- */
  function start() {
    applyMode(); controls();
    if (window.VUNavigation && window.VUNavigation.dock) window.VUNavigation.dock({});
    var feed = $("#dk-feed");
    ROWS.forEach(function (cfg) { feed.appendChild(railShell(cfg)); });
    if (window.matchMedia("(min-width:1100px)").matches) { $("#dk-panel").hidden = false; $("#dk-panel").innerHTML = panelIdle(); }
    Promise.all([getJSON("/discover/data/meta.json"), getJSON("/quant/data/market/intelligence/market-pulse.json").catch(function () { return null; }), getJSON(ROWS_BASE + "im-blick.json")])
      .then(function (r) {
        state.meta = { asOf: r[2].asOf, rows: r[0].rows }; state.im = r[2];
        briefing(state.meta, r[1], r[2]); billboard(r[2]); roundCard(); bilanz();
        loadRow(ROWS[0]); loadRow(ROWS[1]);
        if ("IntersectionObserver" in window) {
          var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { io.unobserve(e.target); loadRow(ROWS.filter(function (x) { return "dk-row-" + x.id === e.target.id; })[0]); } }); }, { rootMargin: "500px" });
          ROWS.slice(2).forEach(function (cfg) { io.observe($("#dk-row-" + cfg.id)); });
        } else ROWS.slice(2).forEach(loadRow);
      })
      .catch(function () { $("#dk-date").textContent = "Die Discover-Daten sind gerade nicht erreichbar."; });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
