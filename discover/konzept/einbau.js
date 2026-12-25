/* =========================================================================
   VISION UNIVERSE — discover/konzept/einbau.js
   Konzeptstudie „Discover 2027“, Fassung 2 (Entwurf, nicht im Menü):
   die neuen Module sitzen IN der bestehenden Discover-Startseite. Der Hero
   mit der großen Aktie, die Reihen, die Karten und die Aktien-Vorschau
   bleiben, wie sie sind; dieses Skript ergänzt nur:

     1  Tagesrunde            Kachel unter „Top 10 heute“
     2  Neu in den Reihen     Kacheln mit der Zahl der Neuzugänge je Reihe
     3  Beweis-Zahl           eine Zeile je Karte: die Zahl, die zur Reihe gehört
     4  „Was heißt das?“      Fragezeichen an jeder Reihe: Regel, Forschung, Grenze
     5  Bilanz der Reihe      Kachel am Ende der Reihe (Entwurf, ohne Zahlen)
     6  Schnell-Check         in der bestehenden Aktien-Vorschau: Grund, Lesehilfe,
                              Weiter/Zurück durch die Reihe
     7  Meine Bilanz          Kachel vor „Aktien swipen“

   Nur Darstellung: liest dieselben Reihen-Dateien wie Discover, rechnet keine
   Scores und schreibt nichts außer dem eigenen Merkzettel im Browser.
   ========================================================================= */
(function () {
  "use strict";
  var W = window, D = document, STORE = "vu-discover-konzept-v2";
  function num(v) { return typeof v === "number" && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function fmt(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  function sign(v, d) { return (v > 0 ? "+" : v < 0 ? "−" : "") + fmt(Math.abs(v), d); }
  function money(v) { return W.VUFx && W.VUFx.Format ? W.VUFx.Format.formatPrice(v, "USD", { decimals: 2, numberLocale: "de-DE" }) : fmt(v, 2); }
  function dateDe(iso) { return iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." : ""; }
  function getJSON(u) { return W.__ekData ? W.__ekData(u) : fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function isHome() { return /^#?\/?(\?.*)?$/.test(location.hash); }

  /* ---- Reihen: Beweis-Zahl und Einordnung ---- */
  var ROWS = {
    "new-52-week-highs": {
      proof: function (m) { var d = m.distanceTo52wHigh; return num(d) ? (d > -0.005 ? "Am Jahreshoch" : fmt(-d * 100, 1) + " % unter Hoch") : null; },
      forschung: "52-Wochen-Hoch-Effekt: George & Hwang (2004).",
      grenze: "Ein Hoch sagt nichts über den Preis der Firma. Nach starken Anstiegen sind Rücksetzer normal." },
    "langfristige-compounder": {
      proof: function (m) { var g = m.f_revenueGrowth10y; return num(g) ? "Umsatz " + sign(g * 100, 0) + " % p. a." : null; },
      forschung: "Qualität: Fama & French (2015), Asness, Frazzini & Pedersen (2019).",
      grenze: "Gute Firmen sind häufig hoch bewertet. Vergangenes Wachstum setzt sich nicht automatisch fort." },
    "fallen-angels": {
      proof: function (m) { return num(m.f_netMargin) ? "Marge " + fmt(m.f_netMargin * 100, 0) + " %" : null; },
      forschung: "Profitabilität: Novy-Marx (2013). Zur Verbindung mit gefallenen Kursen gibt es keinen gesicherten Effekt.",
      grenze: "Ein tiefer Kurs sagt nichts darüber, wie es weitergeht. Oft gibt es einen Grund, der in den Zahlen noch nicht steht." },
    "trend-quality": {
      proof: function (m) { return num(m.volatility252d) ? "Schwankung " + fmt(m.volatility252d * 100, 0) + " %" : null; },
      forschung: "Geringe Schwankung: Ang u. a. (2006), Frazzini & Pedersen (2014).",
      grenze: "Ruhig heißt nicht risikolos. Auch ruhige Aktien verlieren in einem Markteinbruch." },
    "breakout-watch": {
      proof: function (m) { return num(m.volumeSpikeRatio) ? fmt(m.volumeSpikeRatio, 1) + "× Handel" : null; },
      forschung: "Volumen als Bestätigung ist Lehrbuchwissen der Chartanalyse; die Studienlage dazu ist gemischt.",
      grenze: "Viele Ausbrüche scheitern in den ersten Tagen. Die Reihe zeigt das Ereignis, nicht dessen Ausgang." },
    "comeback": {
      proof: function (m) { return num(m.return3M) ? sign(m.return3M * 100, 0) + " % in 3 Mon." : null; },
      forschung: "Kein gesicherter Effekt. Die Reihe ist eine Beobachtung, deshalb das Fragezeichen im Namen.",
      grenze: "Eine Erholung kann jederzeit enden. Die Reihe nennt keine Ursache." },
    "momentum-leaders": {
      proof: function (m) { var p = m.momentumPercentile; return num(p) ? "Stärker als " + fmt(Math.min(99, p), 0) + " %" : null; },
      forschung: "Kursstärke über Monate (Momentum): Jegadeesh & Titman (1993).",
      grenze: "Ein Durchschnittseffekt über viele Aktien. In scharfen Marktwenden fällt genau diese Gruppe oft am stärksten (Daniel & Moskowitz 2016)." },
    "gewinne-beschleunigen": {
      proof: function (m) { return num(m.f_netMargin) ? "Marge " + fmt(m.f_netMargin * 100, 0) + " %" : null; },
      forschung: "Gewinnentwicklung und Kurs: Ball & Brown (1968), Bernard & Thomas (1989).",
      grenze: "Ein Jahr ist kurz. Einmaleffekte können den Gewinn verzerren." },
    "bekannte-namen": { proof: function () { return null; }, forschung: "Keine Studie. Die Reihe sortiert nach Bekanntheit der Marke.", grenze: "Bekannt heißt nicht gut oder günstig." },
    "ueberraschungen": { proof: function () { return null; }, forschung: "Keine Studie. Die Reihe zeigt starke Kurse bei wenig bekannten Firmen.", grenze: "Kleine Firmen schwanken stärker und werden weniger gehandelt." },
    "im-blick": { proof: function () { return null; }, forschung: "Die Reihe verbindet Ereignisse des letzten Handelstags mit der Stärke über 12 Monate.", grenze: "Eine Rangfolge nach Regel. Sie sagt nichts über den weiteren Verlauf." }
  };
  var ROUND = ["im-blick", "new-52-week-highs", "breakout-watch", "fallen-angels", "langfristige-compounder", "trend-quality", "comeback"];
  var rowCache = {};
  function row(id) {
    if (!rowCache[id]) rowCache[id] = getJSON("/discover/data/rows/US_REAL/" + id + ".json").then(function (r) {
      var by = {}; (r.cards || []).forEach(function (c) { by[c.symbol] = c; });
      return { id: id, title: titleOf(id) || r.title, subtitle: r.subtitle, asOf: r.asOf, matched: r.coverage && r.coverage.matched, all: !!(r.coverage && r.qualification && r.coverage.matched >= r.qualification.qualified * 0.9), cards: r.cards || [], by: by };
    }).catch(function () { return null; });
    return rowCache[id];
  }
  function titleOf(id) { var s = D.querySelector('.dr-sec[data-row="' + id + '"] h2'); return s ? s.textContent.trim() : null; }

  /* ---- Merkzettel (nur dieser Browser) ---- */
  var store = { marks: [], seen: {}, mode: "einfach" };
  try { var raw = JSON.parse(localStorage.getItem(STORE) || "null"); if (raw && raw.marks) store = raw; } catch (e) { /* ohne Speicher */ }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ohne Speicher */ } }
  function markIndex(s) { for (var i = 0; i < store.marks.length; i++) if (store.marks[i].s === s) return i; return -1; }

  /* ---- 3 Beweis-Zahl · 4 „Was heißt das?“ · 5 Bilanz der Reihe ---- */
  function decorateRow(sec) {
    var id = sec.getAttribute("data-row"), cfg = ROWS[id];
    if (!cfg || sec.classList.contains("dp-moves")) return;
    var head = sec.querySelector(".dr-head__t"), h2 = head && head.querySelector("h2");
    if (h2 && !head.querySelector(".ek-q")) {
      var q = D.createElement("button");
      q.type = "button"; q.className = "ek-q"; q.textContent = "?";
      q.setAttribute("aria-label", "Was heißt „" + h2.textContent.trim() + "“?"); q.setAttribute("aria-expanded", "false");
      h2.insertAdjacentElement("afterend", q);
      q.addEventListener("click", function () { toggleLearn(sec, id, q); });
    }
    row(id).then(function (r) {
      if (!r) return;
      sec.querySelectorAll(".dr-poster[data-symbol]:not([data-ek])").forEach(function (p) {
        p.setAttribute("data-ek", "1");
        var c = r.by[p.getAttribute("data-symbol")], v = p.querySelector(".dr-poster__v"), t = c && cfg.proof(c.metrics || {});
        if (t && v && !v.querySelector("small")) { var s = D.createElement("small"); s.className = "ek-proof"; s.textContent = t; v.appendChild(s); }
      });
      var rail = sec.querySelector(".dr-rail");
      if (rail && id !== "im-blick" && rail.querySelector(".dr-poster") && !rail.querySelector(".ek-bil")) {
        var b = D.createElement("button");
        b.type = "button"; b.className = "dr-poster dp-poster ek-bil"; b.setAttribute("role", "listitem");
        b.innerHTML = '<span class="dp-pill dp-pill--sm dp-pill--bk">Entwurf</span><b>Bilanz dieser Reihe</b><small>Wie ging es mit früheren Aktien der Reihe weiter? Alle zählen mit, auch die schwachen.</small>';
        rail.appendChild(b);
        b.addEventListener("click", function () { bilanzInfo(r); });
      }
    });
  }
  function toggleLearn(sec, id, q) {
    var box = sec.querySelector(".ek-learn"), cfg = ROWS[id];
    if (box) { box.hidden = !box.hidden; q.setAttribute("aria-expanded", String(!box.hidden)); return; }
    box = D.createElement("div"); box.className = "dp-tile ek-learn";
    box.innerHTML = '<p class="ek-wait">Lädt …</p>';
    sec.querySelector(".dr-head").insertAdjacentElement("afterend", box);
    q.setAttribute("aria-expanded", "true");
    row(id).then(function (r) {
      box.innerHTML =
        "<dl><div><dt>Was die Reihe zeigt</dt><dd>" + esc(r && r.subtitle ? r.subtitle : "Aktien, die die Regel dieser Reihe erfüllen.") + (r && num(r.matched) ? r.all ? " Die Rangliste ordnet " + fmt(r.matched, 0) + " geprüfte Aktien." : r.matched === 1 ? " Heute erfüllt 1 Aktie die Regel." : " Heute erfüllen " + fmt(r.matched, 0) + " Aktien die Regel." : "") + "</dd></div>" +
        "<div><dt>Was die Forschung sagt</dt><dd>" + esc(cfg.forschung) + "</dd></div>" +
        "<div><dt>Wo die Grenze liegt</dt><dd>" + esc(cfg.grenze) + "</dd></div></dl>" +
        '<p class="ek-note">Eine Reihe ist eine Regel, keine Empfehlung.</p>';
    });
  }
  function popup(id, body, label) {
    return W.VUUI && W.VUUI.popup ? W.VUUI.popup({ id: id, title: "", label: label, body: '<div class="vsk ek-pop">' + body + "</div>", cls: "vsk-sheet" }) : null;
  }
  function closePopup(el) { if (el && W.VUUI) W.VUUI.closeSheet(el); }
  function bilanzInfo(r) {
    popup("ek-bilanz",
      '<span class="k-pill sm dk">Entwurf · ohne Zahlen</span>' +
      '<h2 class="k-h2 k-mt12" style="font-size:24px">Bilanz: ' + esc(r.title) + "</h2>" +
      '<p class="k-sm k-mut k-mt8">Hier steht später, wie es mit allen Aktien weiterging, die in dieser Reihe standen: nach 1, 3 und 12 Monaten, verglichen mit dem Gesamtmarkt.</p>' +
      '<div class="ek-bars k-mt16" aria-hidden="true"><i style="height:38%"></i><i style="height:62%"></i><i style="height:46%"></i><i style="height:74%"></i><i style="height:30%"></i><i style="height:55%"></i></div>' +
      '<ul class="ek-list k-mt16"><li>Jede Aktie zählt ab dem Tag, an dem sie in der Reihe stand. Nichts wird nachträglich gestrichen.</li><li>Gewinner und Verlierer stehen nebeneinander, dazu der Anteil im Plus.</li><li>Die Zahlen entstehen erst ab dem Start der Aufzeichnung. Vorher bleibt die Kachel leer.</li></ul>' +
      '<p class="k-xs k-mut k-mt16">Zahlen zur Wertentwicklung erscheinen erst nach Freigabe. Vergangene Verläufe sagen nichts über künftige.</p>',
      "Bilanz der Reihe " + r.title);
  }

  /* ---- 1 Tagesrunde · 2 Neu in den Reihen ---- */
  function addRound(home) {
    if (home.querySelector(".ek-round")) return;
    var after = home.querySelector(".dr-sec--top10");
    if (!after) return;
    var sec = D.createElement("section"); sec.className = "dr-sec ek-round";
    sec.innerHTML = '<button type="button" class="dp-tile dp-row dv3-swipecard ek-round__b"><span class="vu-hud vu-hud--lime ek-round__n" style="--vu-hud:44px;border-radius:13px" aria-hidden="true">7</span><span><b>Deine Tagesrunde</b><small>7 Aktien aus 7 Reihen · etwa 2 Minuten</small></span><span class="dp-chev" aria-hidden="true">›</span></button>';
    after.insertAdjacentElement("afterend", sec);
    sec.querySelector("button").addEventListener("click", startRound);
    getJSON("/discover/data/meta.json").then(function (m) {
      var rows = ((m.rows || [])[0] || {}).rows || [], fresh = rows.filter(function (x) { return x.neu > 0 && ROWS[x.rowId] && x.rowId !== "im-blick"; }).sort(function (a, b) { return b.neu - a.neu; });
      if (!fresh.length || home.querySelector(".ek-neu")) return;
      var n = D.createElement("section"); n.className = "dr-sec ek-neu";
      n.innerHTML = '<div class="dr-head dp-sh"><div class="dr-head__t"><h2>Neu in den Reihen</h2></div><p class="vu-mute">Seit dem letzten Handelstag dazugekommen.</p></div><div class="dr-rail" role="list" aria-label="Neu in den Reihen">' +
        fresh.map(function (x) {
          var t = titleOf(x.rowId) || x.title.charAt(0) + x.title.slice(1).toLowerCase();
          return '<a class="dp-tile ek-neu__t" role="listitem" href="#/c/US_REAL/' + esc(x.rowId) + '" data-ek-row="' + esc(x.rowId) + '"><span class="dp-pill dp-pill--sm">+' + x.neu + " neu</span><b>" + esc(t) + "</b><small>" + fmt(x.matched, 0) + " Aktien in der Reihe</small></a>";
        }).join("") + "</div>";
      sec.insertAdjacentElement("afterend", n);
      n.addEventListener("click", function (e) {
        var a = e.target.closest("[data-ek-row]"), target = a && D.querySelector('.dp-home .dr-sec[data-row="' + a.getAttribute("data-ek-row") + '"]');
        if (target) { e.preventDefault(); target.scrollIntoView({ behavior: "smooth", block: "start" }); }
      });
    }).catch(function () { /* ohne Übersicht keine Kacheln */ });
  }
  function startRound() {
    Promise.all(ROUND.map(row)).then(function (rs) {
      var used = {}, list = [];
      rs.forEach(function (r) {
        if (!r) return;
        var c = r.cards.filter(function (x) { return !used[x.symbol] && !store.seen[x.symbol]; })[0] || r.cards.filter(function (x) { return !used[x.symbol]; })[0];
        if (c) { used[c.symbol] = 1; list.push({ s: c.symbol, name: c.companyName, row: r.id }); }
      });
      if (list.length) openAt({ round: true, list: list, pos: 0, marked: 0 });
    });
  }
  function roundDone(c) {
    var el = popup("ek-done",
      '<span class="k-pill sm">Tagesrunde</span><h2 class="k-h2 k-mt12" style="font-size:26px">Runde fertig</h2>' +
      '<p class="k-sm k-mut k-mt8">' + c.list.length + " Aktien aus " + c.list.length + " Reihen gesehen" + (c.marked ? ", " + c.marked + " gemerkt" : "") + ". Die nächste Runde gibt es nach dem nächsten Handelstag.</p>" +
      '<div class="k-fl k-g8 k-mt16"><button type="button" class="k-btn k-f1 k-tap" data-ek-close>Zurück zu Discover</button></div>' +
      '<p class="k-xs k-mut k-mt8" style="text-align:center">Eine Runde zeigt Regeln, keine Empfehlung.</p>', "Tagesrunde fertig");
    if (el) el.querySelector("[data-ek-close]").addEventListener("click", function () { closePopup(el); });
  }

  /* ---- 6 Schnell-Check in der bestehenden Aktien-Vorschau ---- */
  var ctx = null;
  D.addEventListener("click", function (e) {
    if (!e.target.closest) return;
    var a = e.target.closest(".dp-home [data-vu-stock]");
    if (a && !e.target.closest("#vsk-stock")) {
      var sec = a.closest(".dr-sec[data-row]"), sym = a.getAttribute("data-vu-stock"), rid = sec ? sec.getAttribute("data-row") : a.closest(".dp-hero") ? "im-blick" : null;
      if (!rid) { ctx = null; return; }
      var nodes = sec ? sec.querySelectorAll("[data-vu-stock]") : a.closest(".dp-hero").querySelectorAll(".dp-hero__slide a[data-vu-stock]"), list = [], seenSym = {};
      Array.prototype.forEach.call(nodes, function (n) { var s = n.getAttribute("data-vu-stock"); if (!seenSym[s]) { seenSym[s] = 1; list.push({ s: s, name: n.getAttribute("data-vu-stock-name") || s, row: rid }); } });
      ctx = { list: list, pos: Math.max(0, list.map(function (x) { return x.s; }).indexOf(sym)) };
    }
    var h = e.target.closest("[data-vsk-heart]");
    if (h) setTimeout(function () { noteMark(h.getAttribute("data-vsk-heart"), h.getAttribute("aria-pressed") === "true"); }, 0);
  }, true);
  function openAt(c) {
    ctx = c;
    var it = c.list[c.pos];
    sheetReady().then(function () { if (ctx === c && c.list[c.pos] === it && W.VUStockSheet) W.VUStockSheet.open(it.s, { name: it.name }); });
  }
  /* Die Vorschau wird wie im Rahmen erst beim ersten Bedarf geladen. */
  var sheetLoad = null;
  function sheetReady() {
    if (W.VUStockSheet) return Promise.resolve();
    if (!sheetLoad) sheetLoad = new Promise(function (ok) { var sc = D.createElement("script"); sc.src = "/assets/vu-stock-sheet.js"; sc.onload = ok; sc.onerror = ok; D.head.appendChild(sc); });
    return sheetLoad;
  }
  function step(d) {
    if (!ctx) return;
    var n = ctx.pos + d;
    if (n < 0) return;
    if (n >= ctx.list.length) { var c = ctx; ctx = null; closePopup(D.getElementById("vsk-stock")); if (c.round) roundDone(c); return; }
    ctx.pos = n; openAt(ctx);
  }
  function noteMark(sym, on) {
    var i = markIndex(sym), it = ctx && ctx.list[ctx.pos];
    if (!on) { if (i >= 0) store.marks.splice(i, 1); save(); drawMine(); return; }
    if (i >= 0) return;
    var rid = it && it.s === sym ? it.row : null;
    Promise.all([rid ? row(rid) : null, getJSON("/quant/data/market/discover-series/ref_" + sym + ".json").catch(function () { return null; })]).then(function (res) {
      var r = res[0], c = r && r.by[sym], pts = (res[1] && res[1].points) || [], lp = pts.length ? pts[pts.length - 1] : null;
      if (markIndex(sym) >= 0) return;
      store.marks.unshift({ s: sym, n: c ? c.companyName : (it && it.name) || sym, p: lp ? lp[1] : c && num(c.price) ? c.price : null, d: lp ? lp[0] : (c && c.asOf) || (r && r.asOf) || null, r: r ? r.title : null });
      if (ctx && ctx.round) ctx.marked = (ctx.marked || 0) + 1;
      save(); drawMine();
    });
  }
  function checks(m) {
    function band(v, cuts, words) { for (var i = 0; i < cuts.length; i++) if (v < cuts[i]) return words[i]; return words[cuts.length]; }
    var out = [];
    if (num(m.momentumPercentile)) out.push({ l: "Kursdynamik", fill: m.momentumPercentile, w: band(m.momentumPercentile, [33, 67], ["schwach", "mittel", "stark"]), pro: "Perzentil " + fmt(m.momentumPercentile, 0), top: m.momentumPercentile >= 67 });
    if (num(m.relativeStrengthPercentile)) out.push({ l: "Stärke zum Markt", fill: m.relativeStrengthPercentile, w: band(m.relativeStrengthPercentile, [33, 67], ["schwächer", "ähnlich", "stärker"]), pro: "Perzentil " + fmt(m.relativeStrengthPercentile, 0), top: m.relativeStrengthPercentile >= 67 });
    if (num(m.distanceTo52wHigh)) out.push({ l: "Nähe zum Hoch", fill: Math.max(0, 100 + m.distanceTo52wHigh * 100), w: band(-m.distanceTo52wHigh, [0.05, 0.25], ["am Hoch", "darunter", "weit darunter"]), pro: sign(m.distanceTo52wHigh * 100, 1) + " %", top: m.distanceTo52wHigh > -0.05 });
    if (num(m.f_revenueGrowth3y)) out.push({ l: "Wachstum", fill: Math.max(0, Math.min(100, m.f_revenueGrowth3y / 0.30 * 100)), w: band(m.f_revenueGrowth3y, [0, 0.05, 0.15], ["schrumpft", "gering", "solide", "stark"]), pro: sign(m.f_revenueGrowth3y * 100, 0) + " % p. a.", top: m.f_revenueGrowth3y >= 0.15 });
    if (num(m.f_netMargin)) out.push({ l: "Gewinn", fill: Math.max(0, Math.min(100, m.f_netMargin / 0.30 * 100)), w: band(m.f_netMargin, [0, 0.08, 0.20], ["Verlust", "dünn", "solide", "hoch"]), pro: "Marge " + fmt(m.f_netMargin * 100, 0) + " %", top: m.f_netMargin >= 0.20 });
    if (num(m.f_pe) && m.f_pe > 0) out.push({ l: "Bewertung", fill: Math.min(100, m.f_pe / 60 * 100), w: band(m.f_pe, [15, 30], ["niedriges KGV", "mittleres KGV", "hohes KGV"]), pro: "KGV " + fmt(m.f_pe, 0), neutral: true });
    if (num(m.volatility252d)) out.push({ l: "Schwankung", fill: Math.min(100, m.volatility252d / 0.80 * 100), w: band(m.volatility252d, [0.20, 0.40], ["ruhig", "mittel", "stark"]), pro: fmt(m.volatility252d * 100, 0) + " % im Jahr", neutral: true });
    return out;
  }
  function extendSheet(el) {
    var body = el.querySelector(".vsk"), sym = el.getAttribute("data-vsk-ticker");
    if (!body || body.querySelector(".ek-ctx") || !ctx || !ctx.list[ctx.pos] || ctx.list[ctx.pos].s !== sym) return;
    var c0 = ctx, it = c0.list[c0.pos];
    store.seen[sym] = 1; save();
    row(it.row).then(function (r) {
      if (!el.isConnected || body.querySelector(".ek-ctx") || ctx !== c0 || c0.list[c0.pos] !== it) return;
      var c = r && r.by[sym], cfg = ROWS[it.row] || {}, last = c0.pos === c0.list.length - 1;
      var bar = D.createElement("div"); bar.className = "ek-ctx";
      bar.innerHTML = '<span class="k-pill sm' + (c0.round ? "" : " dk") + '">' + esc(c0.round ? "Tagesrunde" : r ? r.title : "Reihe") + "</span>" +
        '<span class="k-xs k-mut k-b7">' + (c0.round && r ? esc(r.title) + " · " : "") + (c0.pos + 1) + " von " + c0.list.length + "</span>" +
        '<span class="ek-prog" aria-hidden="true">' + c0.list.slice(0, 12).map(function (_, i) { return "<i" + (i <= c0.pos ? ' class="on"' : "") + "></i>"; }).join("") + "</span>";
      body.insertBefore(bar, body.firstChild);
      var open = body.querySelector("[data-vsk-open]"), foot = open && open.parentNode;
      if (c) {
        var m = c.metrics || {}, proof = cfg.proof ? cfg.proof(m) : null, ch = checks(m), top = ch.filter(function (x) { return x.top; }).length, rated = ch.filter(function (x) { return !x.neutral; }).length;
        var box = D.createElement("div"); box.className = "ek-check";
        box.innerHTML =
          '<div class="k-eb k-mt16">Warum in dieser Reihe</div>' +
          '<div class="k-card k-mt8 ek-why">' + (proof ? '<span class="k-pill">' + esc(proof) + "</span>" : "") +
            "<b>" + esc(c.plain && c.plain.story ? c.plain.story : r.subtitle || "") + "</b>" +
            (c.plain && c.plain.zusatz ? "<small>" + esc(c.plain.zusatz) + "</small>" : "") + "</div>" +
          '<div class="ek-chead k-mt16"><span class="k-eb">Schnell-Check</span><span class="ek-seg" role="group" aria-label="Darstellung">' +
            '<button type="button" data-ek-mode="einfach" aria-pressed="' + (store.mode !== "profi") + '">Einfach</button><button type="button" data-ek-mode="profi" aria-pressed="' + (store.mode === "profi") + '">Zahlen</button></span></div>' +
          '<div class="k-card k-mt8 ek-rows" data-mode="' + (store.mode === "profi" ? "profi" : "einfach") + '">' + ch.map(function (x) {
            return '<div class="ek-r' + (x.neutral ? " ek-r--n" : x.top ? " ek-r--t" : "") + '"><span>' + x.l + '</span><span class="ek-bar"><i style="width:' + Math.round(Math.max(4, Math.min(100, x.fill))) + '%"></i></span><b class="ek-w">' + esc(x.w) + '</b><b class="ek-p">' + esc(x.pro) + "</b></div>";
          }).join("") + (rated ? '<p class="ek-sum">' + top + " von " + rated + " Bereichen im oberen Drittel. Bewertung und Schwankung sind Lesehilfen ohne Wertung.</p>" : "") + "</div>";
        if (foot) body.insertBefore(box, foot); else body.appendChild(box);
        box.addEventListener("click", function (e) {
          var b = e.target.closest("[data-ek-mode]"); if (!b) return;
          store.mode = b.getAttribute("data-ek-mode"); save();
          box.querySelector(".ek-rows").setAttribute("data-mode", store.mode);
          box.querySelectorAll("[data-ek-mode]").forEach(function (n) { n.setAttribute("aria-pressed", String(n === b)); });
        });
      }
      if (foot) {
        open.classList.add("ol");
        var prev = D.createElement("button"); prev.type = "button"; prev.className = "k-rnd k-tap ek-prev"; prev.setAttribute("aria-label", "Vorherige Aktie"); prev.textContent = "‹"; prev.disabled = c0.pos === 0;
        var next = D.createElement("button"); next.type = "button"; next.className = "k-btn k-f1 k-tap ek-next"; next.textContent = last ? (c0.round ? "Runde beenden" : "Fertig") : "Weiter ›";
        foot.insertBefore(prev, open); foot.appendChild(next);
        prev.addEventListener("click", function () { step(-1); });
        next.addEventListener("click", function () { step(1); });
      }
    });
  }
  D.addEventListener("keydown", function (e) {
    if (!ctx || !D.getElementById("vsk-stock") || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === "ArrowRight") { e.preventDefault(); step(1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); step(-1); }
  });

  /* ---- 7 Meine Bilanz ---- */
  function drawMine() {
    var home = D.querySelector(".dp-home"), end = home && home.querySelector(".dr-sec--end");
    if (!end) return;
    var sec = home.querySelector(".ek-mine");
    if (!sec) { sec = D.createElement("section"); sec.className = "dr-sec ek-mine"; end.insertAdjacentElement("beforebegin", sec); }
    var head = '<div class="dr-head dp-sh"><div class="dr-head__t"><h2>Meine Bilanz</h2><span class="dv3-asof dp-asof">nur in diesem Browser</span></div><p class="vu-mute">Was du gemerkt hast und wie es seitdem lief.</p></div>';
    if (!store.marks.length) {
      sec.innerHTML = head + '<div class="dp-tile ek-empty"><b>Noch nichts gemerkt</b><small>Tippe in einer Aktien-Vorschau auf das Herz. Hier steht dann, zu welchem Kurs du gemerkt hast und wie es seitdem lief – Gewinner und Verlierer.</small><button type="button" class="ek-demo">Beispiel ansehen</button></div>';
      sec.querySelector(".ek-demo").addEventListener("click", demo);
      return;
    }
    Promise.all(store.marks.slice(0, 8).map(function (mk) {
      return getJSON("/quant/data/market/discover-series/ref_" + mk.s + ".json").then(function (s) { var p = s.points || []; return p.length ? p[p.length - 1][1] : null; }).catch(function () { return null; });
    })).then(function (lastPx) {
      var rows = store.marks.slice(0, 8).map(function (mk, i) {
        var ch = num(mk.p) && num(lastPx[i]) && mk.p > 0 ? (lastPx[i] / mk.p - 1) * 100 : null;
        return { mk: mk, ch: ch };
      }), have = rows.filter(function (x) { return x.ch != null; }), up = have.filter(function (x) { return x.ch > 0; }).length, max = Math.max.apply(null, have.map(function (x) { return Math.abs(x.ch); }).concat([1]));
      sec.innerHTML = head +
        (store.demo ? '<p class="ek-demohint"><span class="dp-pill dp-pill--sm dp-pill--bk">Beispiel</span> Angenommen, du hättest diese Aktien vor einem Monat gemerkt. <button type="button" class="ek-clear">Beispiel entfernen</button></p>' : "") +
        '<div class="dp-tile ek-sumtile"><b>' + store.marks.length + " gemerkt</b>" + (have.length ? "<span>" + up + " im Plus · " + (have.length - up) + " nicht im Plus</span>" : "") + "</div>" +
        '<div class="dp-tile dp-dv" role="list" aria-label="Meine gemerkten Aktien">' + rows.map(function (x) {
          var w = x.ch == null ? 0 : Math.round(Math.abs(x.ch) / max * 100);
          return '<a class="dp-dv__r" role="listitem" href="/aktie/#/' + esc(x.mk.s) + '" data-vu-stock="' + esc(x.mk.s) + '" data-vu-stock-name="' + esc(x.mk.n) + '">' +
            '<span class="vu-logo-tile" aria-hidden="true"><img alt="" width="42" height="42" src="' + logoSrc(x.mk.s) + '" onerror="this.remove()"></span>' +
            "<b>" + esc(x.mk.n) + "<small>" + (x.mk.d ? "gemerkt " + dateDe(x.mk.d) : "gemerkt") + (num(x.mk.p) ? " bei " + money(x.mk.p) : "") + "</small></b>" +
            '<span class="dp-dv__b" aria-hidden="true"><span>' + (x.ch != null && x.ch < 0 ? '<i class="dn" style="width:' + w + '%"></i>' : "") + "</span><em></em><span>" + (x.ch != null && x.ch >= 0 ? '<i style="width:' + w + '%"></i>' : "") + "</span></span>" +
            '<span class="dp-dv__v ' + (x.ch == null ? "" : x.ch >= 0 ? "up" : "down") + '">' + (x.ch == null ? "–" : sign(x.ch, 1) + " %") + "</span></a>";
        }).join("") + "</div>" +
        '<p class="ek-fine">Kursveränderung seit dem Merken, ohne Kosten und Steuern. Vergangene Verläufe sagen nichts über künftige.</p>';
      var clr = sec.querySelector(".ek-clear");
      if (clr) clr.addEventListener("click", function () { store.marks = []; store.demo = false; save(); drawMine(); });
    });
  }
  function logoSrc(s) { return (W.__ekLogo && W.__ekLogo(s)) || "/discover/logos/files/" + encodeURIComponent(s) + ".png"; }
  function demo() {
    Promise.all(["new-52-week-highs", "fallen-angels", "langfristige-compounder", "comeback"].map(row)).then(function (rs) {
      var picks = [];
      rs.forEach(function (r) { if (r && r.cards[1]) picks.push({ c: r.cards[1], r: r }); });
      return Promise.all(picks.map(function (p) {
        return getJSON("/quant/data/market/discover-series/ref_" + p.c.symbol + ".json").then(function (s) {
          var pts = s.points || [], k = pts.length - 22;
          return k >= 0 ? { s: p.c.symbol, n: p.c.companyName, p: pts[k][1], d: pts[k][0], r: p.r.title } : null;
        }).catch(function () { return null; });
      }));
    }).then(function (ms) { store.marks = ms.filter(Boolean); store.demo = true; save(); drawMine(); });
  }

  /* ---- Start: bestehende Startseite beobachten und ergänzen ---- */
  var queued = false;
  function pass() {
    queued = false;
    var sheet = D.getElementById("vsk-stock");
    if (sheet) extendSheet(sheet);
    var home = D.querySelector(".dp-home");
    if (!home || !isHome()) return;
    addRound(home);
    home.querySelectorAll(".dr-sec[data-row]").forEach(decorateRow);
    if (!home.querySelector(".ek-mine") && home.querySelector(".dr-sec--end")) drawMine();
  }
  function queue() { if (!queued) { queued = true; setTimeout(pass, 60); } }
  new MutationObserver(queue).observe(D.documentElement, { childList: true, subtree: true });
  W.addEventListener("hashchange", queue);
  queue();
})();
