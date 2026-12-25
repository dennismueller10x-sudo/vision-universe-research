/* =========================================================================
   Geldfluss der Aktienseite (/aktie/#/<T>): woher das Geld kommt, wohin es geht.
   Daten: quant/data/product/geldfluss/rows/<shardKey>.json (Erzeuger products/aktie/producer/build-geldfluss.py,
   aus den SEC-Berichten). Zwei gleich hohe Säulen: links die Einnahmen (Bereiche, Zinsen, …), rechts, wohin sie
   gehen (Kosten, Steuern, Gewinn). Schieberegler über die Geschäftsjahre und die letzten zwölf Monate; die
   Kategorien bleiben dieselben. Tipp auf einen Block: Vorjahr und Quelle. Hell und dunkel.
   Keine Wertung, keine Empfehlung: nur die Zahlen der Berichte, umgeordnet.
   UMD: globalThis.VUGeldfluss und module.exports (Tests: products/aktie/tests/geldfluss.test.mjs).
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUGeldfluss = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var PATH = "/quant/data/product/geldfluss/rows/";
  /* Farben je Farbschema: Einnahmen kühl, Kosten warm, Gewinn neongrün, Verlust rot schraffiert. */
  var PAL = {
    dark: { seg: ["#7dd3fc", "#a5b4fc", "#5eead4", "#f0abfc", "#fde68a", "#cbd5e1"], in: "#e5e7eb", cost0: "#ff6b6b", cost: ["#ff9b85", "#ffbe7a", "#ffdf8c", "#f6a5c0", "#e7c2b0"], costX: "#d6b4a7", tax: "#94a3b8", ni: "#c8f531", loss: "#ff6b6b" },
    light: { seg: ["#38bdf8", "#818cf8", "#2dd4bf", "#e879f9", "#facc15", "#94a3b8"], in: "#cbd5e1", cost0: "#f87171", cost: ["#fb8f73", "#fdab5c", "#f9cf5c", "#f08bb0", "#d8a891"], costX: "#c9a092", tax: "#64748b", ni: "#a3d40f", loss: "#ef4444" }
  };

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function nf(v, d) { return Number(v).toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }); }
  /** Betrag in Mrd./Mio./Bio. $ (Berichtswährung USD). */
  function money(v) {
    if (v == null || !isFinite(v)) return "–";
    var a = Math.abs(v), s = v < 0 ? "−" : "";
    if (a >= 1e12) return s + nf(a / 1e12, 2) + " Bio. $";
    if (a >= 1e9) return s + nf(a / 1e9, 1) + " Mrd. $";
    if (a >= 1e6) return s + nf(a / 1e6, a >= 1e8 ? 0 : 1) + " Mio. $";
    return s + nf(a / 1e3, 0) + " Tsd. $";
  }
  function pct(v, d, sign) { return v == null || !isFinite(v) ? "–" : (v < 0 ? "−" : sign && v > 0 ? "+" : "") + nf(Math.abs(v) * 100, d == null ? 1 : d) + " %"; }
  function share(v, rev) { return v / rev < 0.005 ? "<1 %" : pct(v / rev, 0); }
  function date(iso) { var p = String(iso || "").split("-"); return p.length === 3 ? p[2] + "." + p[1] + "." + p[0] : ""; }
  function edgar(cik, accn) { return "https://www.sec.gov/Archives/edgar/data/" + (+cik) + "/" + String(accn).replace(/-/g, "") + "/"; }

  function isTtm(p) { return String(p.k).indexOf("ttm") === 0; }
  function periodLabel(p) {
    var e = String(p.end).split("-"), y = e[0], m = e[1];
    if (isTtm(p)) return "12 Monate bis " + m + "/" + y;
    return m === "12" ? "Jahr " + y : "Geschäftsjahr bis " + m + "/" + y;
  }
  /** Zeiträume des Schiebereglers (alt → neu, zuletzt die zwölf Monate); je Geschäftsjahr das Vorjahr für den Vergleich. */
  function periods(row) {
    var ps = (row && row.periods) || [];
    return ps.map(function (p, i) {
      var prev = null;
      if (!isTtm(p)) for (var j = i - 1; j >= 0; j--) if (!isTtm(ps[j]) && +ps[j].end.slice(0, 4) === +p.end.slice(0, 4) - 1) { prev = ps[j]; break; }
      return { key: p.k, label: periodLabel(p), ttm: isTtm(p), d: p, prev: prev };
    });
  }
  /** Start: das letzte volle Geschäftsjahr (die zwölf Monate sind eine Stelle weiter rechts). */
  function startIndex(ps) { for (var i = ps.length - 1; i >= 0; i--) if (!ps[i].ttm) return i; return Math.max(0, ps.length - 1); }

  function isSeg(id) { return id.indexOf("seg:") === 0 || (/Revenue|Sales/.test(id) && !/Cost/.test(id)); }
  function isTax(id) { return /IncomeTax/.test(id); }
  function name(row, id) {
    if (id === "ni") return "Nettogewinn";
    if (id === "loss") return "Verlust";
    var L = (row.labels || {})[id] || {};
    return L.de || L.en || id;
  }
  /** Farben stehen mit dem letzten Geschäftsjahr fest, damit ein Bereich beim Blättern seine Farbe behält. */
  function colors(row, theme) {
    var pal = PAL[theme] || PAL.light, ps = row.periods || [], last = null, m = {}, si = 0, ui = 0;
    for (var i = ps.length - 1; i >= 0 && !last; i--) if (!isTtm(ps[i])) last = ps[i];
    last = last || ps[ps.length - 1];
    if (!last) return m;
    last.S.forEach(function (x) { if (isSeg(x[0])) m[x[0]] = pal.seg[si++ % pal.seg.length]; });
    last.U.forEach(function (x) { if (x[0] !== "ni" && !isTax(x[0])) { m[x[0]] = ui === 0 ? pal.cost0 : pal.cost[(ui - 1) % pal.cost.length]; ui++; } });
    return m;
  }
  /** Die beiden Säulen eines Zeitraums: S (woher) und U (wohin) mit Bezeichnung, Betrag, Art und Farbe; rev = Bezugsgröße. */
  function split(row, d, theme) {
    var pal = PAL[theme] || PAL.light, m = colors(row, theme);
    var S = d.S.map(function (x) { var id = x[0]; return { id: id, l: name(row, id), v: x[1], c: id === "loss" ? "loss" : isSeg(id) ? "seg" : "in", col: id === "loss" ? pal.loss : isSeg(id) ? m[id] || pal.seg[5] : pal.in }; });
    var U = d.U.map(function (x) { var id = x[0]; return { id: id, l: name(row, id), v: x[1], c: id === "ni" ? "ni" : isTax(id) ? "tax" : "opex", col: id === "ni" ? pal.ni : isTax(id) ? pal.tax : m[id] || pal.costX }; });
    var rev = d.rev || S.filter(function (x) { return x.c !== "loss"; }).reduce(function (s, x) { return s + x.v; }, 0);
    return { S: S, U: U, rev: rev };
  }
  /** Kopfsatz: „Von jedem Dollar Umsatz blieben 11 Cent als Gewinn.“ (Banken und Versicherer: Ertrag). */
  function headline(row, d) {
    var rev = split(row, d, "dark").rev, word = row.fin ? "Ertrag" : "Umsatz";
    if (!rev) return { text: "", tone: "" };
    var c = Math.round(Math.abs(d.ni) / rev * 100), cc = c < 1 ? "weniger als 1" : String(c);
    return d.ni >= 0
      ? { pre: "Von jedem Dollar " + word + " " + (c === 1 ? "blieb" : "blieben") + " ", strong: cc + " Cent", post: " als Gewinn.", tone: "up" }
      : { pre: "Auf jeden Dollar " + word + " " + (c <= 1 ? "kam" : "kamen") + " ", strong: cc + " Cent", post: " Verlust.", tone: "dn" };
  }
  function prevValue(P, id) {
    if (!P.prev) return null;
    var all = P.prev.S.concat(P.prev.U);
    for (var i = 0; i < all.length; i++) if (all[i][0] === id) return all[i][1];
    return null;
  }
  function explain(id) {
    return id === "misc" ? "Kleinere Posten unter 1,5 % des Umsatzes, zusammengefasst und miteinander verrechnet."
      : id === "loss" ? "Die Kosten waren höher als die Einnahmen. Die Lücke ist der Verlust."
      : id === "seg:weitere" ? "Kleinere Bereiche unter 2 % des Umsatzes, zusammengefasst." : "";
  }
  function sourceText(P) {
    var s = P.d.src;
    if (!s) return "";
    return P.ttm ? "Jahresbericht und Quartalsbericht vom " + date(s[1]) + ", zwölf Monate daraus gerechnet"
      : (s[2] === "10-K" ? "Jahresbericht (Form 10-K)" : "Bericht (" + s[2] + ")") + " vom " + date(s[1]);
  }

  /* --------------------------------------------------------------- Zeichnen */
  function themeOf(doc) { return doc && doc.documentElement && doc.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light"; }

  /* Zwei Säulen aus Blöcken (HTML), Beschriftungen außen mit Verbindungslinien (SVG). Beschriftungen werden gemessen und
     so verteilt, dass sie sich nie überlappen; reicht die Höhe nicht, wächst die Grafik. Wiederverwendete Blöcke gleiten. */
  function drawColumns(box, row, P, theme, sel, onPick) {
    var doc = box.ownerDocument, W = box.clientWidth;
    if (!W) return;
    var sp = split(row, P.d, theme), S = sp.S, U = sp.U, rev = sp.rev;
    var small = W < 560, bw = small ? 40 : 72, mid = 6, lw = (W - 2 * bw - mid) / 2, pad = small ? 6 : 4, gap = 3;
    var wrap = box.querySelector(".gf-su");
    if (!wrap || box.getAttribute("data-t") !== row.t) {
      box.setAttribute("data-t", row.t || "");
      box.innerHTML = '<div class="gf-suh" aria-hidden="true"><span>Woher es kommt</span><span>Wohin es geht</span></div><div class="gf-su"><svg class="gf-sul" aria-hidden="true"></svg></div>';
      wrap = box.querySelector(".gf-su");
      wrap.addEventListener("click", function (e) { var t = e.target.closest && e.target.closest("[data-id]"); if (t) box._pick(t.getAttribute("data-id")); });
    }
    box._pick = onPick;
    var seen = {}, lines = "";
    function q(attr, id) { var all = wrap.querySelectorAll("[" + attr + "]"); for (var i = 0; i < all.length; i++) if (all[i].getAttribute(attr) === id) return all[i]; return null; }
    function labels(arr, side) {
      return arr.map(function (it) {
        var id = side + it.id, e = q("data-l", id);
        seen["L" + id] = 1;
        if (!e) { e = doc.createElement("button"); e.type = "button"; e.className = "gf-lab " + (side === "S" ? "l" : "r"); e.setAttribute("data-l", id); e.setAttribute("data-id", it.id); e.setAttribute("data-fresh", "1"); wrap.appendChild(e); }
        e.removeAttribute("data-dead");
        e.innerHTML = "<span>" + esc(it.l) + "</span><b>" + esc(money(it.v)) + " <small>" + share(it.v, rev) + "</small></b>";
        e.style.width = (lw - 16) + "px"; e.style.left = (side === "S" ? 0 : lw + 2 * bw + mid + 16) + "px";
        e.classList.toggle("dim", !!sel && sel !== it.id);
        return { it: it, e: e, hh: e.offsetHeight + pad };
      });
    }
    var LS = labels(S, "S"), LU = labels(U, "U");
    function need(L) { return L.reduce(function (s, l) { return s + l.hh; }, 0) + 8; }
    var H = Math.max(small ? 560 : 600, need(LS), need(LU));
    wrap.style.height = H + "px";
    function sum(a) { return a.reduce(function (s, x) { return s + x.v; }, 0); }
    var tot = Math.max(sum(S), sum(U)), k = Math.min((H - (S.length - 1) * gap) / tot, (H - (U.length - 1) * gap) / tot);
    function place(arr, labs, side) {
      var y = 0;
      arr.forEach(function (it, i) { it.h = Math.max(it.v * k, 2); it.y = y; y += it.h + gap; labs[i].want = it.y + it.h / 2; });
      var prev = null, i;
      labs.forEach(function (l) { l.y = prev ? Math.max(l.want, prev.y + (prev.hh + l.hh) / 2) : Math.max(l.want, l.hh / 2); prev = l; });
      var nx = null;
      for (i = labs.length - 1; i >= 0; i--) { var l = labs[i]; l.y = Math.min(l.y, nx ? nx.y - (nx.hh + l.hh) / 2 : H - l.hh / 2); nx = l; }
      prev = null;
      labs.forEach(function (l) { l.y = Math.max(l.y, prev ? prev.y + (prev.hh + l.hh) / 2 : l.hh / 2); prev = l; });
      var bx0 = side === "S" ? lw : lw + bw + mid;
      arr.forEach(function (it) {
        var id = side + it.id, b = q("data-b", id);
        seen[id] = 1;
        if (!b) { b = doc.createElement("button"); b.type = "button"; b.className = "gf-blk"; b.setAttribute("data-b", id); b.setAttribute("data-id", it.id); b.style.top = (it.y + it.h / 2) + "px"; b.style.height = "0px"; wrap.appendChild(b); }
        b.removeAttribute("data-dead");
        b.style.left = bx0 + "px"; b.style.width = bw + "px"; b.style.backgroundColor = it.col;
        b.classList.toggle("glow", it.c === "ni"); b.classList.toggle("hatch", it.c === "loss"); b.classList.toggle("dim", !!sel && sel !== it.id);
        b.setAttribute("aria-label", it.l + ": " + money(it.v));
        raf(function () { b.style.top = it.y + "px"; b.style.height = it.h + "px"; b.style.opacity = ""; });
      });
      labs.forEach(function (l) {
        var it = l.it, e = l.e;
        if (e.getAttribute("data-fresh")) { e.style.top = l.y + "px"; e.removeAttribute("data-fresh"); }
        raf(function () { e.style.top = l.y + "px"; e.style.opacity = ""; });
        var bx = side === "S" ? lw : lw + 2 * bw + mid, lx = side === "S" ? lw - 12 : lw + 2 * bw + mid + 12, cy = it.y + it.h / 2;
        lines += '<path d="M' + bx + "," + cy + " C" + (bx + lx) / 2 + "," + cy + " " + (bx + lx) / 2 + "," + l.y + " " + lx + "," + l.y + '"/>';
      });
    }
    place(S, LS, "S"); place(U, LU, "U");
    Array.prototype.forEach.call(wrap.querySelectorAll("[data-b],[data-l]"), function (x) {
      var id = x.getAttribute("data-b") || "L" + x.getAttribute("data-l");
      if (seen[id]) return;
      x.style.opacity = "0"; if (x.getAttribute("data-b")) x.style.height = "0px";
      x.setAttribute("data-dead", "1");
      setTimeout(function () { if (x.getAttribute("data-dead")) x.remove(); }, 450);
    });
    var svg = wrap.querySelector(".gf-sul");
    svg.style.transition = "none"; svg.style.opacity = "0"; svg.innerHTML = lines;
    setTimeout(function () { svg.style.transition = "opacity .3s"; svg.style.opacity = "1"; }, 560);
  }
  function raf(f) { (typeof requestAnimationFrame === "function" ? requestAnimationFrame : setTimeout)(f); }

  function tableHtml(row, P, theme, sel) {
    var sp = split(row, P.d, theme);
    function line(it) {
      var pv = prevValue(P, it.id), c = pv ? it.v / pv - 1 : null;
      return '<button type="button" class="gf-tr' + (sel === it.id ? " on" : "") + '" data-id="' + esc(it.id) + '"><i style="background:' + it.col + '"></i><span>' + esc(it.l) + "</span><b>" + esc(money(it.v)) + "</b><small>" + share(it.v, sp.rev) + '</small><em class="' + (c == null ? "" : c >= 0 ? "up" : "dn") + '">' + (c == null ? "" : pct(c, 0, true)) + "</em></button>";
    }
    return '<div class="gf-tb"><div class="gf-kick">Woher es kommt</div>' + sp.S.map(line).join("") + '<div class="gf-kick" style="margin-top:14px">Wohin es geht</div>' + sp.U.map(line).join("") +
      '<p class="gf-note">Prozent: Anteil am ' + (row.fin ? "Ertrag" : "Umsatz") + ". Rechts: Veränderung zum Vorjahr.</p></div>";
  }
  function infoHtml(row, P, id, theme) {
    var sp = split(row, P.d, theme), all = sp.S.concat(sp.U), it = null;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) it = all[i];
    if (!it) return "";
    var prev = "", pv = prevValue(P, id);
    if (pv) { var c = it.v / pv - 1; prev = " · Vorjahr " + esc(money(pv)) + ' (<span class="' + (c >= 0 ? "up" : "dn") + '">' + pct(c, 1, true) + "</span>)"; }
    var L = (row.labels || {})[id] || {}, txt = explain(id), s = P.d.src, src = sourceText(P);
    return '<div class="gf-ih">' + esc(it.l) + ": " + esc(money(it.v)) + '</div><div class="gf-kick">' + pct(it.v / sp.rev) + " vom " + (row.fin ? "Ertrag" : "Umsatz") + prev + "</div>" +
      (txt ? '<p class="gf-p">' + esc(txt) + "</p>" : "") +
      (L.de && L.en && L.de !== L.en && id.indexOf("seg:weitere") !== 0 ? '<p class="gf-note">Im Bericht: „' + esc(L.en) + "“</p>" : "") +
      (src ? '<div class="gf-src">' + esc(P.label) + ". Quelle: " + esc(src) + ' · <a href="' + esc(edgar(row.cik, s[0])) + '" target="_blank" rel="noopener">Bericht öffnen ↗</a></div>' : "");
  }

  /** Den Abschnitt in host aufbauen. row: Zeile aus rows/<shardKey>.json (mit t). Liefert {destroy}. */
  function mount(host, row, opts) {
    opts = opts || {};
    var doc = host.ownerDocument, win = doc.defaultView, ps = periods(row);
    if (!ps.length) { host.innerHTML = ""; return { destroy: function () {} }; }
    var idx = startIndex(ps), mode = "grafik", sel = null, uid = "gf" + Math.random().toString(36).slice(2, 7);
    host.innerHTML = '<div class="gf">' +
      '<p class="gf-h" id="' + uid + '-h"></p>' +
      '<div class="gf-ctl"><div class="gf-chips" role="group" aria-label="Darstellung"><button type="button" data-gf-m="grafik" aria-pressed="true">Grafik</button><button type="button" data-gf-m="zahlen" aria-pressed="false">Zahlen</button></div>' +
      '<label class="gf-range"><span class="gf-kick" id="' + uid + '-o"></span><input type="range" min="0" max="' + (ps.length - 1) + '" value="' + idx + '" aria-labelledby="' + uid + '-o"' + (ps.length < 2 ? " disabled" : "") + "></label></div>" +
      '<div class="gf-v"></div><div class="gf-i" aria-live="polite"></div>' +
      '<p class="gf-note">Beide Säulen sind gleich hoch: Alles, was hereinkommt, geht irgendwohin. Aus den SEC-Berichten des Unternehmens, umgeordnet. Keine Empfehlung.</p></div>';
    var v = host.querySelector(".gf-v"), info = host.querySelector(".gf-i"), range = host.querySelector("input[type=range]");
    function draw() {
      var P = ps[idx], theme = themeOf(doc), h = headline(row, P.d);
      doc.getElementById(uid + "-o").textContent = P.label;
      doc.getElementById(uid + "-h").innerHTML = h.pre ? esc(h.pre) + '<b class="' + h.tone + '">' + esc(h.strong) + "</b>" + esc(h.post) : "";
      if (mode === "zahlen") v.innerHTML = tableHtml(row, P, theme, sel);
      else drawColumns(v, row, P, theme, sel, function (id) { sel = sel === id ? null : id; draw(); });
      var has = sel && P.d.S.concat(P.d.U).some(function (z) { return z[0] === sel; });
      info.innerHTML = infoHtml(row, P, has ? sel : P.d.ni >= 0 ? "ni" : "loss", theme);
    }
    v.addEventListener("click", function (e) { var t = mode === "zahlen" && e.target.closest && e.target.closest("[data-id]"); if (t) { sel = t.getAttribute("data-id"); draw(); } });
    range.addEventListener("input", function () { idx = +range.value; draw(); });
    Array.prototype.forEach.call(host.querySelectorAll("[data-gf-m]"), function (b) {
      b.addEventListener("click", function () {
        mode = b.getAttribute("data-gf-m"); v.innerHTML = "";
        Array.prototype.forEach.call(host.querySelectorAll("[data-gf-m]"), function (x) { x.setAttribute("aria-pressed", String(x === b)); });
        draw();
      });
    });
    /* Neu zeichnen bei anderer Breite und beim Wechsel hell/dunkel. */
    var lastW = host.clientWidth, ro = null, mo = null, lastTheme = themeOf(doc);
    if (win && win.ResizeObserver) { ro = new win.ResizeObserver(function () { var w = host.clientWidth; if (w && Math.abs(w - lastW) > 4) { lastW = w; v.innerHTML = ""; draw(); } }); ro.observe(host); }
    if (win && win.MutationObserver) { mo = new win.MutationObserver(function () { var t = themeOf(doc); if (t !== lastTheme) { lastTheme = t; draw(); } }); mo.observe(doc.documentElement, { attributes: true, attributeFilter: ["data-theme"] }); }
    draw();
    return { destroy: function () { if (ro) ro.disconnect(); if (mo) mo.disconnect(); } };
  }

  /** Zeile einer Aktie laden (getJSON: Funktion url → Promise). null, wenn es keinen Geldfluss gibt. */
  /** Vorschau für die Kachel „Aktienanalyse“: beide Säulen des letzten Geschäftsjahres als kleine Blöcke (SVG). */
  function mini(row, theme) {
    var ps = periods(row);
    if (!ps.length) return "";
    var P = ps[startIndex(ps)], sp = split(row, P.d, theme || "light"), W = 120, H = 64, w = 50, gap = 3;
    function col(items, x) {
      var tot = items.reduce(function (s, it) { return s + it.v; }, 0) || 1, y = 0, n = items.length;
      return items.map(function (it) {
        var h = Math.max(1.5, (H - gap * (n - 1)) * it.v / tot), r = '<rect x="' + x + '" y="' + y.toFixed(1) + '" width="' + w + '" height="' + h.toFixed(1) + '" rx="3" fill="' + it.col + '"/>';
        y += h + gap; return r;
      }).join("");
    }
    return '<svg class="gf-mini" width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + " " + H + '" aria-hidden="true">' + col(sp.S, 6) + col(sp.U, W - 6 - w) + "</svg>";
  }

  function load(ticker, shardKey, getJSON) {
    return Promise.resolve(getJSON(PATH + shardKey + ".json")).then(function (d) {
      var r = d && d.rows && d.rows[ticker];
      if (!r || !r.periods || !r.periods.length) return null;
      r.t = ticker;
      return r;
    }, function () { return null; });
  }

  /** Letzte Berichte einer Aktie (latestFilings der Scherbe, Erzeuger ab Schema 1.1.0): {cik, annual?, quarter?} oder null.
      Steht auch für Aktien ohne Geldfluss-Zeile; dieselbe Datei wie load (getJSON der Aktienseite hält sie im Speicher). */
  function filings(ticker, shardKey, getJSON) {
    return Promise.resolve(getJSON(PATH + shardKey + ".json")).then(function (d) {
      var f = d && d.latestFilings && d.latestFilings[ticker];
      return f && (f.annual || f.quarter) ? f : null;
    }, function () { return null; });
  }

  return { PATH: PATH, money: money, periods: periods, startIndex: startIndex, split: split, colors: colors, headline: headline, prevValue: prevValue, periodLabel: periodLabel, sourceText: sourceText, tableHtml: tableHtml, infoHtml: infoHtml, mount: mount, mini: mini, load: load, filings: filings };
});
