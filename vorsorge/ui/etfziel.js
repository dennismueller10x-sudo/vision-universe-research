/* =========================================================================
   VISION UNIVERSE® VORSORGE — ui/etfziel.js     Ziel-Regler und Rangliste

   Prototyp (19.12.2026): statt Fachfragen ein Regler von „Ruhig“ bis „Vollgas“
   und ein Screener als Rangliste, ein Fonds je Zeile, Varianten aufklappbar.

   Rechtlich: Der Regler fragt nicht nach der Person (Alter, Vermögen,
   Risikoneigung), sondern ist ein Filter auf Eigenschaften der Produkte
   (Anlageklasse, Region, Thema, Risikoklasse laut Basisinformationsblatt).
   Die Nutzerin wählt selbst, was sie sehen will (docs/legal/EINORDNUNG.md).
   Die Rangliste ordnet nach einer gewählten Kennzahl, ohne Wertung.

   Routen (über VS.ETFW.route):
     #/etfs/ziel?z=1..5&re=usa,welt         Ziel-Regler mit Vorschau
     #/etfs/screen?z=…&re=…&sort=…&q=…      Rangliste (Screener)
   ========================================================================= */
(function (global) {
  "use strict";
  var VS = global.VS, U = global.VUUI, W = VS && VS.ETFW, TX = global.UcitsTaxonomy;
  if (!VS || !W) return;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };
  var F = W.fmt, nf = F.nf, ter = F.ter, vol = F.vol;
  var chg = function (v) { return U ? U.chg(isNum(v) ? v : null, { digits: 1 }) : F.pct(v); };
  var THEMEN = (TX && TX.LABELS.themen) || {};

  /* ------------------------------------------------------------ Stufen */
  var STUFEN = [
    { z: 1, t: "Ruhig", k: "Schwankt kaum", s: "Geldmarkt und sehr sichere Anleihen. Bringt wenig, fällt aber auch kaum.", bs: "Geldmarkt, kurze Staatsanleihen", amp: 0.06, f: 1.2 },
    { z: 2, t: "Stabil", k: "Schwankt wenig", s: "Anleihen und Mischfonds mit wenig Aktien. Ruhiger als Aktien, auf Dauer meist weniger Ertrag.", bs: "Anleihen, vorsichtige Mischfonds", amp: 0.16, f: 1.6 },
    { z: 3, t: "Ausgewogen", k: "Schwankt mittel", s: "Mischfonds und Aktien-ETFs, die auf ruhigere Firmen setzen, etwa mit hoher Dividende.", bs: "Mischfonds, Dividenden- und Qualitäts-ETFs", amp: 0.3, f: 2.1 },
    { z: 4, t: "Wachstum", k: "Schwankt deutlich", s: "Breite Aktien-ETFs auf die Welt, die USA oder Europa. Der Klassiker für lange Sparpläne.", bs: "MSCI World, S&P 500, FTSE All-World", amp: 0.5, f: 2.7 },
    { z: 5, t: "Vollgas", k: "Schwankt stark", s: "Themen, Technologie, Schwellenländer und kleine Firmen. Große Chancen, große Ausschläge.", bs: "Technologie, KI, Schwellenländer, Nebenwerte", amp: 0.82, f: 3.6 }
  ];
  /* Stufe eines ETFs aus Eigenschaften des Produkts (Risikoklasse geht vor, sonst Anlageklasse, Region, Thema, Stil). */
  var BRANCHE = /\b(information technology|industrials|financials|health ?care|energy|utilities|materials|consumer (discretionary|staples)|communication|real estate|semiconductor|sector)\b/i;
  function stufe(r) {
    var sti = r.sti || [], th = r.th || [];
    if (isNum(r.s) && r.s >= 6) return 5;
    if (r.kl === "Geldmarkt") return 1;
    if (r.kl === "Anleihen") return isNum(r.s) && r.s <= 1 ? 1 : isNum(r.s) && r.s >= 4 ? 3 : 2;
    if (r.kl === "Multi-Asset") return isNum(r.s) && r.s <= 3 ? 2 : 3;
    if (r.kl === "Krypto") return 5;
    if (r.kl === "Immobilien" || r.kl === "Rohstoffe") return 4;
    if (BRANCHE.test(r.n || "") || th.length || sti.indexOf("smallcap") >= 0 || ["em", "china", "indien", "asien"].indexOf(r.re) >= 0 || /\b(2x|3x|leveraged|inverse|short)\b/i.test(r.n || "")) return 5;
    if (sti.indexOf("dividende") >= 0 || sti.indexOf("minvol") >= 0 || sti.indexOf("quality") >= 0 || sti.indexOf("value") >= 0) return 3;
    return 4;
  }
  W.stufe = stufe;
  var KORB = {
    welt: { t: "Die ganze Welt", ix: ["msci-world", "msci-acwi", "ftse-allworld"] },
    usa: { t: "Amerika", ix: ["sp500", "msci-usa"] },
    tech: { t: "Technologie-Riesen", ix: ["nasdaq100"] },
    europa: { t: "Europa", ix: ["stoxx600", "msci-europe", "eurostoxx50", "msci-emu"] },
    em: { t: "Schwellenländer", ix: ["msci-em"], ok: function (r) { return /emerging|\bEM\b/i.test(r.n || "") && !/latin|asia|europe|eastern|poland|china|india|korea|taiwan|brazil|gulf|arabia/i.test(r.n || ""); } },
    de: { t: "Deutschland", ix: ["dax", "mdax"] },
    ruhig: { t: "Ruhiger Baustein", ix: ["euro-geldmarkt", "euro-govt", "global-agg"], ok: function (r) { return r.kl === "Anleihen" || r.kl === "Geldmarkt"; } }
  };
  var REG = [["welt", "Welt"], ["usa", "USA"], ["europa", "Europa"], ["deutschland", "Deutschland"], ["em", "Schwellenländer"], ["asien", "Asien"], ["japan", "Japan"]];
  var SORT = [["t", "Kosten"], ["1J", "1 Jahr"], ["3J", "3 Jahre"], ["5J", "5 Jahre"], ["10J", "10 Jahre"], ["v", "Größe"]];
  var PERF = { "1J": "1 Jahr", "3J": "3 Jahre", "5J": "5 Jahre", "10J": "10 Jahre" };

  function wave(amp, f, w, h) {
    var pts = [], n = 120, seed = 7;
    function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280 - 0.5; }
    for (var i = 0; i <= n; i++) {
      var x = i / n, y = 0.5 - 0.18 * x * (amp > 0.1 ? 1 : 0.3) + amp * 0.42 * (Math.sin(x * f * Math.PI * 2) * 0.55 + Math.sin(x * f * 5.3) * 0.3 + rnd() * amp * 0.9);
      pts.push((i ? "L" : "M") + (x * w).toFixed(1) + " " + (Math.max(0.04, Math.min(0.96, y)) * h).toFixed(1));
    }
    return pts.join(" ");
  }
  function waveSvg(st) {
    var w = 600, h = 160, d = wave(st.amp, st.f, w, h);
    return '<svg class="ez-wave" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="ezg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".38"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z" fill="url(#ezg)"/><path class="ez-wave__l" d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/></svg>';
  }
  function meter(z) { var s = ""; for (var i = 1; i <= 5; i++) s += '<i' + (i <= z ? ' class="on"' : "") + '></i>'; return '<span class="ez-meter" title="Stufe ' + z + ' von 5" aria-label="Schwankung Stufe ' + z + ' von 5">' + s + '</span>'; }
  function median(a) { a = a.filter(isNum).sort(function (x, y) { return x - y; }); return a.length ? a[Math.floor(a.length / 2)] : null; }
  function parseQ(q) {
    q = q || {};
    return { k: q.k || "", z: +q.z || 0, re: (q.re || "").split(",").filter(Boolean), sort: q.sort || "t", q: q.q || "", th: q.th || "", ev: q.ev || "", bau: q.bau || "", av: q.av !== "0", limit: 25 };
  }
  function qs(st) {
    var p = [];
    if (st.k) p.push("k=" + st.k); if (st.z) p.push("z=" + st.z); if (st.re.length) p.push("re=" + st.re.join(",")); if (st.sort !== "t") p.push("sort=" + st.sort);
    if (st.q) p.push("q=" + encodeURIComponent(st.q)); if (st.th) p.push("th=" + st.th); if (st.ev) p.push("ev=" + st.ev); if (st.bau) p.push("bau=" + st.bau); if (!st.av) p.push("av=0");
    return p.join("&");
  }
  function pass(r, st, terms) {
    if (r.us) return false;
    if (st.av && r.av !== true) return false;
    if (st.z && stufe(r) !== st.z) return false;
    if (st.k && KORB[st.k] && KORB[st.k].ix.indexOf(String(r.ix || "").split(":")[0]) < 0) return false;
    if (st.re.length && st.re.indexOf(r.re) < 0) return false;
    if (st.th && (r.th || []).indexOf(st.th) < 0) return false;
    if (st.ev && r.ev !== st.ev) return false;
    if (st.bau) { var sw = W.repl(r) === "Synthetisch (Swap)"; if ((st.bau === "swap") !== sw) return false; }
    if (terms && terms.length) { var hay = (r.n + " " + r.i + " " + (r.wkn || "") + " " + (r.el || "")).toLowerCase(); for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false; }
    return true;
  }
  function famKey(r) {
    return (r.e || "") + "|" + String(r.ix || "").split(":")[0] + "|" + String(r.n || "").toLowerCase().replace(/\[.*?\]|\(.*?\)/g, " ")
      .replace(/\bucits?\b( e(tf?)?)?|\betfs?\b/g, " ").replace(/\b(acc|dist|dis|inc|accumulating|distributing|usd|eur|gbp|chf|mxn|jpy|class|shares?|cmn|b|c|d|h|\d[cd]|hdg|hedged?|currency|hedge|h?eur|h?gbp|h?chf|h?usd)\b/g, " ")
      .replace(/[^a-z0-9&+]+/g, " ").trim();
  }
  function familien(rows) {
    var by = {}, order = [];
    rows.forEach(function (r) { var k = famKey(r); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
    return order.map(function (k) {
      var m = by[k].slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0) || hedged(a) - hedged(b); });
      var ts = m.map(function (r) { return r.t; }).filter(ok), aus = m.map(function (r) { return r.au; }).filter(Boolean).sort();
      return { k: k, rep: m.filter(function (r) { return !hedged(r); })[0] || m[0], m: m, t: ts.length ? Math.min.apply(null, ts) : null, v: Math.max.apply(null, m.map(function (r) { return r.v || 0; })) || null, au: aus[0] || null };
    });
  }
  function hedged(r) { return (r.sti || []).indexOf("hedged") >= 0 ? 1 : 0; }
  function ok(t) { return isNum(t) && t > 0; }
  /* Rangplatz nur für eingeführte Fonds: mindestens 100 Mio. € groß und ein Jahr am Markt. Die übrigen stehen darunter, ohne Platz. */
  var JAHR = Date.now() - 365 * 864e5;
  function etabliert(f) { return isNum(f.v) && f.v >= 100 && !!f.au && Date.parse(f.au) <= JAHR && ok(f.t); }
  function metric(r, k) { return PERF[k] ? r.p && r.p[k] : k === "v" ? r.v : ok(r.t) ? r.t : null; }
  /* Ein Fonds je Zeile: Varianten (Dividenden, Währung, Absicherung) gebündelt; Kennzahl der stärksten Variante. */
  function ranked(rows, k) {
    var asc = k === "t";
    var fams = familien(rows).map(function (f) {
      var best = null;
      f.m.forEach(function (r) { var x = metric(r, k); if (!isNum(x)) return; if (!best || (asc ? x < metric(best, k) : x > metric(best, k))) best = r; });
      return { f: f, r: best || f.rep, x: best ? metric(best, k) : null, e: etabliert(f) };
    });
    return fams.sort(function (a, b) {
      if (a.e !== b.e) return a.e ? -1 : 1;
      if (!isNum(a.x) && !isNum(b.x)) return (b.f.v || 0) - (a.f.v || 0); if (!isNum(a.x)) return 1; if (!isNum(b.x)) return -1;
      return asc ? a.x - b.x || (b.f.v || 0) - (a.f.v || 0) : b.x - a.x;
    });
  }
  function mark(list) { var seen = false; list.forEach(function (it) { it.first = !it.e && !seen; if (!it.e) seen = true; }); return list; }
  function span(list) { var xs = list.filter(function (x) { return x.e; }).map(function (x) { return x.x; }).filter(isNum); return [Math.min.apply(null, xs), Math.max.apply(null, xs)]; }
  function famTitle(f) { return W.shortName(f.rep.n).replace(/^X\(IE\)\s*-\s*/i, "Xtrackers ").replace(/^Xtr\.(\S*)\s*/i, "Xtrackers ").replace(/\b(GBP|CHF|EUR|USD)?\s*(Hdg|Hedged)\b/gi, "").replace(/\s*\b(Acc|Dist|Accumulating|Distributing|USD|EUR)\b/g, "").replace(/\s+/g, " ").trim(); }
  function divTxt(ev) { return ev === "T" ? "legt Dividenden wieder an" : ev === "A" ? "zahlt Dividenden aus" : "Dividenden: Angabe fehlt"; }
  function hedgeTxt(r) { return (r.sti || []).indexOf("hedged") >= 0 ? " · gegen Währung abgesichert" : ""; }
  function valTxt(x, k) { return k === "t" ? '<b class="ez-big">' + ter(x) + '</b><small>Kosten im Jahr</small>' : k === "v" ? '<b class="ez-big">' + vol(x) + '</b><small>Fondsgröße</small>' : '<b class="ez-big">' + chg(x) + '</b><small>' + PERF[k] + '</small>'; }
  function bar(x, lo, hi, k) {
    if (!isNum(x) || !isNum(lo) || !isNum(hi) || hi === lo) return "";
    var p = k === "t" ? 1 - (x - lo) / (hi - lo) : (x - lo) / (hi - lo);
    return '<span class="ez-bar"><i style="width:' + Math.max(4, Math.round(p * 100)) + '%"></i></span>';
  }
  function rankRow(it, i, k, lo, hi) {
    var f = it.f, r = it.r, z = stufe(r), nVar = f.m.length;
    var facts = (r.el || "Anbieter offen") + (f.au ? " · seit " + String(f.au).slice(0, 4) : "") + (k !== "t" ? " · " + ter(f.t) : "") + (k !== "v" && isNum(f.v) ? " · " + vol(f.v) : "");
    var vars = nVar > 1 ? '<details class="ez-var"><summary>' + nVar + ' Varianten dieses Fonds</summary>' + f.m.slice().sort(function (a, b) { return (isNum(a.t) ? a.t : 9) - (isNum(b.t) ? b.t : 9); }).map(function (v) {
      return '<a class="ez-vrow" href="#/etf/' + esc(v.i) + '"><span><b>' + esc(v.wkn || v.i) + '</b> ' + esc(divTxt(v.ev)) + esc(hedgeTxt(v)) + '<small>' + (v.au ? "seit " + String(v.au).slice(0, 4) + " · " : "") + ter(v.t) + ' Kosten</small></span><span class="ez-vrow__v">' + (PERF[k] ? chg(v.p && v.p[k]) : ter(v.t)) + '</span></a>';
    }).join("") + '</details>' : '<span class="ez-one">' + esc(divTxt(r.ev)) + esc(hedgeTxt(r)) + '</span>';
    return (it.first ? '<li class="ez-sep"><b>Noch ohne Rangplatz</b>Kleiner als 100 Mio. € oder jünger als ein Jahr. Wir zeigen sie trotzdem, nur ohne Platz.</li>' : "") + '<li class="ez-r' + (it.e ? "" : " ez-r--neu") + '"><a class="ez-r__a" href="#/etf/' + esc(r.i) + '"><span class="ez-r__n" aria-hidden="true">' + (it.e ? i + 1 : "·") + '</span><span class="ez-r__m"><b>' + esc(famTitle(f)) + '</b><span>' + esc(facts) + '</span></span>' +
      '<span class="ez-r__v">' + valTxt(it.x, k) + bar(it.x, lo, hi, k) + '</span></a><div class="ez-r__f">' + meter(z) + vars + '</div></li>';
  }
  function render(html, asOf) { return VS.render('<div class="ew ez">' + html + '</div>', { dm: [], asOf: asOf }); }

  /* ------------------------------------------------------------ Ziel-Regler */
  W.ziel = function (rt) {
    var st = parseQ(rt.query); if (!st.z) st.z = 4;
    var root = render('<div class="ew-load" role="status">Wird geladen …</div>');
    W.liste().then(function (L) {
      var base = L.rows.filter(function (r) { return !r.us && r.av === true; });
      var html = '<section class="ez-top"><p class="ew-eb">Altersvorsorgedepot 2027</p><h1 class="ez-h1">Welche ETFs willst du sehen?</h1>' +
        '<p class="ew-lead">Schieb den Regler. Wir zeigen sofort, welche ETFs zu dieser Schwankung passen, nach Kosten oder Wertentwicklung geordnet.</p></section>' +
                '<div class="ez-dial"><input type="range" min="1" max="5" step="1" value="' + st.z + '" id="ez-z" aria-label="Schwankung von ruhig bis Vollgas"><div class="ez-dial__l">' + STUFEN.map(function (s) { return '<button type="button" data-z="' + s.z + '">' + s.t + '</button>'; }).join("") + '</div></div>' +
        '<section class="ez-stage" id="ez-stage"></section>' +
'<section class="ez-reg"><p class="ez-lab">Wo sollen die Firmen sitzen? <span>Mehrere möglich</span></p><div class="ew-chips ez-chips" id="ez-re">' + REG.map(function (g) { return '<button type="button" class="ew-chip" data-re="' + g[0] + '" aria-pressed="' + (st.re.indexOf(g[0]) >= 0) + '">' + g[1] + '</button>'; }).join("") + '</div></section>' +
        '<section class="ez-prev"><div class="ez-prev__h"><h2>Rangliste</h2><div class="ez-seg" id="ez-sort">' + [["t", "Kosten"], ["5J", "5 Jahre"], ["1J", "1 Jahr"]].map(function (s) { return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (st.sort === s[0]) + '">' + s[1] + '</button>'; }).join("") + '</div></div><ol class="ez-list" id="ez-list"></ol><a class="ew-btn ez-cta" id="ez-cta" href="#/etfs/screen">Alle ansehen</a></section>' +
        '<p class="ew-note">Die Stufe ergibt sich aus Eigenschaften der ETFs: Risikoklasse laut Basisinformationsblatt, Anlageklasse, Region und Thema. Keine Anlageberatung und keine Empfehlung; frühere Wertentwicklung sagt nichts über die Zukunft.</p>';
      root.querySelector(".ew").innerHTML = html;
      var slider = root.querySelector("#ez-z");
      function paint() {
        var S = STUFEN[st.z - 1];
        var hits = base.filter(function (r) { return pass(r, { z: st.z, re: st.re, av: true }); });
        var fams = familien(hits).filter(etabliert), m5 = median(hits.map(function (r) { return r.p && r.p["5J"]; }));
        var cnt = {}; hits.forEach(function (r) { if (isNum(r.s)) cnt[r.s] = (cnt[r.s] || 0) + 1; }); var sr = Object.keys(cnt).sort(function (a, b) { return cnt[b] - cnt[a]; })[0] || "–";
        root.querySelector("#ez-stage").innerHTML = '<div class="ez-stage__w" style="--amp:' + S.amp + '">' + waveSvg(S) + '</div><div class="ez-stage__b"><span class="ew-pill">' + esc(S.k) + '</span><h2>' + esc(S.t) + '</h2><p>' + esc(S.s) + '</p>' +
          '<div class="ez-kpi"><span><b>' + nf(fams.length) + '</b>Fonds</span><span><b>' + (fams.length ? ter(Math.min.apply(null, fams.map(function (f) { return f.t; }))) : "–") + '</b>Kosten ab</span><span><b>' + (isNum(m5) ? F.pct(m5, 0) : "–") + '</b>5 Jahre, Mitte</span><span><b>' + sr + ' von 7</b>Risikoklasse meist</span></div></div>';
        [].forEach.call(root.querySelectorAll(".ez-dial__l button"), function (b) { b.setAttribute("aria-pressed", +b.getAttribute("data-z") === st.z); });
        slider.style.setProperty("--p", ((st.z - 1) / 4 * 100) + "%");
        var list = mark(ranked(hits, st.sort)), top = list.slice(0, 5), sp = span(list);
        root.querySelector("#ez-list").innerHTML = top.length ? top.map(function (it, i) { return rankRow(it, i, st.sort, sp[0], sp[1]); }).join("") : '<li class="ez-empty">Für diese Auswahl gibt es keine ETFs. Nimm eine Region weg.</li>';
        var cta = root.querySelector("#ez-cta"); cta.textContent = "Ganze Rangliste ansehen"; cta.href = "#/etfs/screen?" + qs(st);
        var h = "#/etfs/ziel?" + qs(st); if (location.hash !== h) history.replaceState(null, "", h);
      }
      slider.addEventListener("input", function () { st.z = +slider.value; paint(); });
      root.querySelector(".ez-dial__l").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.z = +b.getAttribute("data-z"); slider.value = st.z; paint(); });
      root.querySelector("#ez-re").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; var k = b.getAttribute("data-re"), i = st.re.indexOf(k); if (i >= 0) st.re.splice(i, 1); else st.re.push(k); b.setAttribute("aria-pressed", i < 0); paint(); });
      root.querySelector("#ez-sort").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.sort = b.getAttribute("data-s"); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); paint(); });
      paint();
      VS.dm([], L.meta.generatedAt);
    });
  };

  /* ------------------------------------------------------------ Charts (Top 10 je Korb, Netflix-Reihen) */
  var CH = [
    { k: "t", t: "Günstigste", s: "Wenigste Kosten pro Jahr" },
    { k: "5J", t: "Stärkste", s: "Wertentwicklung über 5 Jahre" },
    { k: "v", t: "Größte", s: "Wo am meisten Geld liegt" }
  ];
  var HEBEL = /\b(2x|3x|leveraged|inverse|short|daily)\b/i;
  var SEKTOR = /\b(banks?|oil|gas|insurance|telecom\w*|utilit\w*|chemicals?|automobiles?|autos?|media|retail|technology|health ?care|food|beverage|basic resources|construction|industrial\w*|personal|household|travel|leisure|real estate|financial\w*|mining|energy)\b/i;
  function topOf(L, korb, k) {
    var rows = L.rows.filter(function (r) { return !r.us && r.av === true && (r.sti || []).indexOf("aktiv") < 0 && !HEBEL.test(r.n || "") && !SEKTOR.test(r.n || "") && !BRANCHE.test(r.n || "") && KORB[korb].ix.indexOf(String(r.ix || "").split(":")[0]) >= 0 && (!KORB[korb].ok || KORB[korb].ok(r)); });
    return ranked(rows, k).filter(function (x) { return x.e && isNum(x.x); }).slice(0, 10);
  }
  function short(x, k) { return k === "t" ? ter(x) : k === "v" ? vol(x).replace(" Mrd. €", " Mrd.").replace(" Mio. €", " Mio.") : F.pct(x, 0); }
  function mono2(r) { var t = String(r.el || r.e || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2); return '<span class="ez-mono" aria-hidden="true">' + esc(t) + '</span>'; }
  function cTitle(f) { return famTitle(f).replace(/\b(UCITS|ETF|Fund)\b/gi, "").replace(/\s+/g, " ").trim(); }
  function poster2(it, i, k) {
    return '<a class="ez-t10" href="#/etf/' + esc(it.r.i) + '"><span class="ez-t10__n" aria-hidden="true">' + (i + 1) + '</span><span class="ez-pc">' + mono2(it.r) +
      '<b class="ez-pc__n">' + esc(cTitle(it.f)) + '</b><span class="ez-pc__v' + (k === "5J" ? (it.x >= 0 ? " up" : " dn") : "") + '">' + short(it.x, k) + '</span></span></a>';
  }
  W.charts = function (rt) {
    var q = rt.query || {}, k = ["t", "5J", "v"].indexOf(q.m) >= 0 ? q.m : "t";
    var root = render('<div class="ew-load" role="status">Wird geladen …</div>');
    W.liste().then(function (L) {
      function paint() {
        var C = CH.filter(function (c) { return c.k === k; })[0];
        var hero = topOf(L, "welt", k)[0];
        var html = '<section class="ez-ch"><p class="ew-eb">ETF-Charts · Altersvorsorgedepot</p><h1 class="ez-h1">Die Top 10</h1>' +
          '<div class="ez-tabs" role="tablist">' + CH.map(function (c) { return '<button type="button" role="tab" data-m="' + c.k + '" aria-selected="' + (c.k === k) + '">' + c.t + '</button>'; }).join("") + '</div>' +
          '<p class="ez-tabsub">' + esc(C.s) + '. Nur Index-ETFs fürs Altersvorsorgedepot, ab 100 Mio. € und einem Jahr am Markt.</p></section>';
        if (hero) html += '<a class="ez-hero" href="#/etf/' + esc(hero.r.i) + '"><span class="ez-hero__n" aria-hidden="true">1</span><span class="ez-hero__b"><span class="ew-pill">Platz 1 · Die ganze Welt</span><b>' + esc(cTitle(hero.f)) + '</b><span class="ez-hero__v">' + short(hero.x, k) + '<small>' + esc(C.s) + '</small></span></span></a>';
        Object.keys(KORB).forEach(function (kk) {
          var top = topOf(L, kk, k); if (!top.length) return;
          html += '<section class="ez-rowsec"><div class="ez-rowh"><h2>' + esc(KORB[kk].t) + '</h2><a href="#/etfs/screen?k=' + kk + (k === "t" ? "" : "&sort=" + k) + '">Alle ›</a></div><div class="ez-rail" role="list">' + top.map(function (it, i) { return poster2(it, i, k); }).join("") + '</div></section>';
        });
        html += '<a class="ez-scr" href="#/etfs/screen"><span><b>ETF-Screener</b>Alle ' + nf(L.rows.length) + ' ETFs durchsuchen, filtern und ordnen</span><i aria-hidden="true">›</i></a>' +
          '<p class="ew-note">Geordnet nach einer Kennzahl, ohne Wertung. Keine Anlageberatung und keine Empfehlung; frühere Wertentwicklung sagt nichts über die Zukunft.</p>';
        root.querySelector(".ew").innerHTML = html;
        root.querySelector(".ez-tabs").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; k = b.getAttribute("data-m"); history.replaceState(null, "", "#/etfs/charts" + (k === "t" ? "" : "?m=" + k)); paint(); });
      }
      paint();
      VS.dm([], L.meta.generatedAt);
    });
  };

  /* ------------------------------------------------------------ Rangliste (Screener) */
  W.screen = function (rt) {
    var st = parseQ(rt.query);
    var root = render('<section class="ez-shead"><a class="ew-back" href="#/etfs/charts">‹ Charts</a><h1 class="ez-h1">' + (st.k && KORB[st.k] ? esc(KORB[st.k].t) : "ETF-Screener") + '</h1>' +
      '<form class="ew-search" role="search" onsubmit="return false"><span aria-hidden="true">' + (U ? U.glyph("search", 18) : "⌕") + '</span><input id="ez-q" type="search" autocomplete="off" value="' + esc(st.q) + '" placeholder="Name, WKN, ISIN oder Anbieter" aria-label="ETFs durchsuchen"></form></section>' +
      '<div class="ez-sticky"><div class="ez-seg ez-seg--sort" id="ez-sort" role="group" aria-label="Ordnen nach">' + SORT.map(function (s) { return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (st.sort === s[0]) + '">' + s[1] + '</button>'; }).join("") + '</div>' +
      '<div class="ew-chips ez-chips" id="ez-zrow">' + [[0, "Alle"]].concat(STUFEN.map(function (s) { return [s.z, s.t]; })).map(function (s) { return '<button type="button" class="ew-chip ez-zc" data-z="' + s[0] + '" aria-pressed="' + (st.z === s[0]) + '">' + (s[0] ? meter(s[0]) : "") + s[1] + '</button>'; }).join("") + '</div>' +
      '<div class="ew-chips ez-chips" id="ez-re"><button type="button" class="ew-chip ez-fbtn" id="ez-more">' + VS.glyph("bars", 14) + 'Mehr<i id="ez-fn"></i></button>' + REG.map(function (g) { return '<button type="button" class="ew-chip" data-re="' + g[0] + '" aria-pressed="' + (st.re.indexOf(g[0]) >= 0) + '">' + g[1] + '</button>'; }).join("") + '</div></div>' +
      '<p class="ez-count" id="ez-count" aria-live="polite"></p><ol class="ez-list" id="ez-list"><li class="ew-load">Wird geladen …</li></ol><div id="ez-moreb"></div>' +
      '<p class="ew-note">Ein Fonds je Zeile. Gibt es ihn in mehreren Varianten (Dividenden wieder anlegen oder auszahlen, andere Währung), stehen sie aufklappbar darunter; die Zeile zeigt die Variante mit dem besten Wert. Keine Empfehlung; frühere Wertentwicklung sagt nichts über die Zukunft.</p>');
    var input = root.querySelector("#ez-q");
    W.liste().then(function (L) {
      function paint() {
        var terms = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        var hits = L.rows.filter(function (r) { return pass(r, st, terms); });
        var list = mark(ranked(hits, st.sort)), sp = span(list), lo = sp[0], hi = sp[1], nE = list.filter(function (x) { return x.e; }).length;
        root.querySelector("#ez-count").innerHTML = '<b>' + nf(nE) + ' Fonds mit Rangplatz</b> · ' + nf(list.length - nE) + ' kleine oder neue darunter' + (st.av ? ' · fürs Altersvorsorgedepot zugelassen' : "");
        root.querySelector("#ez-list").innerHTML = list.length ? list.slice(0, st.limit).map(function (it, i) { return rankRow(it, i, st.sort, lo, hi); }).join("") : '<li class="ez-empty">Keine ETFs für diese Auswahl.</li>';
        root.querySelector("#ez-moreb").innerHTML = list.length > st.limit ? '<button type="button" class="ew-morebtn">Weitere ' + Math.min(25, list.length - st.limit) + ' von ' + nf(list.length - st.limit) + '</button>' : "";
        var n = (st.th ? 1 : 0) + (st.ev ? 1 : 0) + (st.bau ? 1 : 0) + (st.av ? 0 : 1);
        root.querySelector("#ez-fn").textContent = n ? " " + n : "";
        var h = "#/etfs/screen" + (qs(st) ? "?" + qs(st) : ""); if (location.hash !== h) history.replaceState(null, "", h);
      }
      var t = 0;
      input.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { st.q = input.value.trim(); st.limit = 25; paint(); }, 120); });
      root.querySelector("#ez-sort").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.sort = b.getAttribute("data-s"); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); st.limit = 25; paint(); });
      root.querySelector("#ez-zrow").addEventListener("click", function (e) { var b = e.target.closest("button"); if (!b) return; st.z = +b.getAttribute("data-z"); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); st.limit = 25; paint(); });
      root.querySelector("#ez-re").addEventListener("click", function (e) {
        var b = e.target.closest("button"); if (!b) return;
        if (b.id === "ez-more") return more(L, st, paint);
        var k = b.getAttribute("data-re"), i = st.re.indexOf(k); if (i >= 0) st.re.splice(i, 1); else st.re.push(k); b.setAttribute("aria-pressed", i < 0); st.limit = 25; paint();
      });
      root.querySelector("#ez-moreb").addEventListener("click", function (e) { if (e.target.closest("button")) { st.limit += 25; paint(); } });
      paint();
      VS.dm([], L.meta.generatedAt);
    });
  };
  function more(L, st, paint) {
    var th = {}; L.rows.forEach(function (r) { (r.th || []).forEach(function (k) { th[k] = (th[k] || 0) + 1; }); });
    var grp = function (id, label, opts, val, help) {
      return '<div class="ez-fg"><p class="ez-lab">' + esc(label) + (help ? ' <button type="button" class="ew-q" data-gl="' + help + '"><i>?</i></button>' : "") + '</p><div class="ez-fo" data-k="' + id + '">' + opts.map(function (o) { return '<button type="button" class="ew-chip" data-v="' + esc(o[0]) + '" aria-pressed="' + (String(val) === String(o[0])) + '">' + esc(o[1]) + '</button>'; }).join("") + '</div></div>';
    };
    var body = '<div class="ez-filter">' +
      grp("ev", "Was passiert mit den Dividenden?", [["", "Egal"], ["T", "Wieder anlegen"], ["A", "Aufs Konto"]], st.ev, "ev") +
      grp("bau", "Wie hält der ETF die Firmen?", [["", "Egal"], ["phys", "Kauft die Aktien selbst"], ["swap", "Tauschgeschäft mit einer Bank"]], st.bau, "repl") +
      grp("th", "Thema", [["", "Alle"]].concat(Object.keys(THEMEN).filter(function (k) { return th[k] >= 3; }).map(function (k) { return [k, THEMEN[k]]; })), st.th) +
      grp("av", "Altersvorsorgedepot", [["1", "Nur zugelassene"], ["0", "Alle zeigen"]], st.av ? "1" : "0") +
      '<div class="ew-filter__act"><button type="button" class="ew-btn ew-btn--line" data-reset>Zurücksetzen</button><button type="button" class="ew-btn" data-apply>Anzeigen</button></div></div>';
    var el = VS.sheet("ez-sheet", "Mehr Auswahl", body); if (!el) return;
    var tmp = { ev: st.ev, bau: st.bau, th: st.th, av: st.av ? "1" : "0" };
    el.addEventListener("click", function (e) {
      var q = e.target.closest("[data-gl]"); if (q) { W.glossar(q.getAttribute("data-gl")); return; }
      var b = e.target.closest("button"); if (!b) return;
      var g = b.closest(".ez-fo");
      if (g) { tmp[g.getAttribute("data-k")] = b.getAttribute("data-v"); [].forEach.call(g.children, function (x) { x.setAttribute("aria-pressed", x === b); }); return; }
      if (b.hasAttribute("data-reset")) { tmp = { ev: "", bau: "", th: "", av: "1" }; [].forEach.call(el.querySelectorAll(".ez-fo"), function (g2) { var k = g2.getAttribute("data-k"); [].forEach.call(g2.children, function (x) { x.setAttribute("aria-pressed", x.getAttribute("data-v") === tmp[k]); }); }); }
      if (b.hasAttribute("data-apply")) { st.ev = tmp.ev; st.bau = tmp.bau; st.th = tmp.th; st.av = tmp.av !== "0"; st.limit = 25; U.closeSheet(el); paint(); }
    });
  }
})(typeof window !== "undefined" ? window : globalThis);
