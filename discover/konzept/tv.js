/* Konzeptstudie „Discover 2027“, Fassung 3 (Entwurf): Bildsprache im Stil einer Streaming-Startseite auf dem
   bestehenden Discover-Gerüst. Ändert nur die Darstellung: Karten als farbige Bildflächen (Farbe aus dem Logo),
   zwei Kartenformate, Reihe „Als Nächstes“, Nahaufnahmen zwischen den Reihen. Keine Fachlogik, keine neuen Daten. */
(function () {
  "use strict";
  var W = window, D = document, R = D.documentElement;
  R.classList.add("ek-tv");

  /* Stilproben: Umschalter nur in der Studie */
  var STIL = [["kino", "Kino"], ["schein", "Farbschein"], ["farbig", "Farbig"]], stil = "kino";
  try { var sv = localStorage.getItem("vu-discover-konzept-stil"); if (sv && STIL.some(function (x) { return x[0] === sv; })) stil = sv; } catch (e) { /* ohne Speicher */ }
  function setStil(v) {
    stil = v; STIL.forEach(function (x) { R.classList.toggle("tv-" + x[0], x[0] === v); });
    try { localStorage.setItem("vu-discover-konzept-stil", v); } catch (e) { /* ohne Speicher */ }
    D.querySelectorAll(".tv-stil button").forEach(function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-v") === v)); });
  }
  setStil(stil);
  function switcher() {
    if (!D.body || D.querySelector(".tv-stil")) return;
    var n = D.createElement("div"); n.className = "tv-stil"; n.setAttribute("role", "group"); n.setAttribute("aria-label", "Stilprobe");
    n.innerHTML = "<span>Stil</span>" + STIL.map(function (x) { return '<button type="button" data-v="' + x[0] + '" aria-pressed="' + (x[0] === stil) + '">' + x[1] + "</button>"; }).join("");
    n.addEventListener("click", function (e) { var b = e.target.closest("button"); if (b) setStil(b.getAttribute("data-v")); });
    D.body.appendChild(n);
  }

  var WIDE = { "new-52-week-highs": 1, "breakout-watch": 1, "momentum-leaders": 1, "ueberraschungen": 1, "bekannte-namen": 1 };
  var SPOT = ["langfristige-compounder", "fallen-angels", "comeback"];

  function getJSON(u) { return W.__ekData ? W.__ekData(u) : fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function logoSrc(s) { return (W.__ekLogo && W.__ekLogo(s)) || "/discover/logos/files/" + encodeURIComponent(s) + ".png"; }
  var seriesCache = {};
  function series(sym) {
    if (!seriesCache[sym]) seriesCache[sym] = getJSON("/quant/data/market/discover-series/ref_" + sym + ".json").then(function (s) { return s.points || []; }).catch(function () { return []; });
    return seriesCache[sym];
  }

  /* ---- Farbe aus dem Logo: kräftigster Farbton, sonst neutral ---- */
  var colCache = {};
  function pick(img) {
    try {
      var c = D.createElement("canvas"); c.width = c.height = 24;
      var x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(img, 0, 0, 24, 24);
      var d = x.getImageData(0, 0, 24, 24).data, b = [], i, best = null;
      for (i = 0; i < d.length; i += 4) {
        if (d[i + 3] < 128) continue;
        var r = d[i], g = d[i + 1], bl = d[i + 2], mx = Math.max(r, g, bl), mn = Math.min(r, g, bl);
        if (mn > 232 || mx < 28) continue;
        var sat = (mx - mn) / mx; if (sat < 0.25) continue;
        var h = mx === r ? ((g - bl) / (mx - mn)) % 6 : mx === g ? (bl - r) / (mx - mn) + 2 : (r - g) / (mx - mn) + 4;
        h = (h * 60 + 360) % 360;
        var k = Math.floor(h / 30), w = sat * sat, o = b[k] || (b[k] = { w: 0, x: 0, y: 0, s: 0 });
        o.w += w; o.x += Math.cos(h * Math.PI / 180) * w; o.y += Math.sin(h * Math.PI / 180) * w; o.s += sat * w;
      }
      b.forEach(function (o) { if (o && (!best || o.w > best.w)) best = o; });
      if (!best || best.w < 2) return null;
      return [Math.round((Math.atan2(best.y, best.x) * 180 / Math.PI + 360) % 360), Math.round(best.s / best.w * 100)];
    } catch (e) { return null; }
  }
  function paint(el, c, key) {
    if (!c) { var h = 0, i; for (i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 360; c = [h, 30]; }
    var s = c[1] === 30 ? 30 : Math.max(42, Math.min(72, c[1]));
    el.style.setProperty("--tv-a", "hsl(" + c[0] + " " + s + "% 36%)");
    el.style.setProperty("--tv-b", "hsl(" + c[0] + " " + Math.round(s * 0.8) + "% 13%)");
    el.style.setProperty("--tv-g", "hsl(" + c[0] + " " + s + "% 46%)");
  }
  function tint(img, el) {
    function run() { var k = img.currentSrc || img.src; if (!(k in colCache)) colCache[k] = pick(img); paint(el, colCache[k], (k.match(/([A-Z0-9.\-]+)\.png/) || [0, k.slice(-40)])[1]); }
    if (img.complete && img.naturalWidth) run(); else img.addEventListener("load", run, { once: true });
  }

  /* ---- Kursverlauf als Fläche ---- */
  function chart(pts, w, h, cls) {
    if (!pts || pts.length < 2) return "";
    var v = pts.map(function (p) { return p[1]; }), mn = Math.min.apply(null, v), mx = Math.max.apply(null, v), sp = mx - mn || 1, n = v.length - 1;
    var line = v.map(function (y, i) { return (i ? "L" : "M") + (i / n * w).toFixed(1) + " " + (h - 4 - (y - mn) / sp * (h - 10)).toFixed(1); }).join(" ");
    return '<svg class="' + cls + '" viewBox="0 0 ' + w + " " + h + '" preserveAspectRatio="none" aria-hidden="true" focusable="false"><path class="f" d="' + line + " L" + w + " " + h + " L0 " + h + ' Z"/><path class="l" d="' + line + '"/></svg>';
  }

  /* ---- Karten: Logo, Verlauf und Veränderung werden zur Bildfläche, Name und Begründung stehen darunter ---- */
  function art(p) {
    var a = p.querySelector(".dr-poster__a"); if (!a) return;
    var s = a.querySelector(".tv-art");
    if (!s) {
      var logo = a.querySelector(".vu-logo-tile"), n = a.querySelector(".dr-poster__n"); if (!logo || !n) return;
      s = D.createElement("span"); s.className = "tv-art"; a.insertBefore(s, a.firstChild);
      s.appendChild(logo);
      var ch = a.querySelector(".dr-poster__ch"), v = a.querySelector(".dr-poster__v");
      if (ch) s.appendChild(ch); if (v) s.appendChild(v);
      var img = logo.querySelector("img"); if (img) tint(img, p);
    }
    var svg = s.querySelector("svg.vu-spark"); if (svg && !svg.hasAttribute("preserveAspectRatio")) svg.setAttribute("preserveAspectRatio", "none");
    var pr = s.querySelector(".ek-proof"); if (pr) a.appendChild(pr);
  }
  function paddles(sec) {
    var rail = sec.querySelector(".dr-rail"); if (!rail || sec.querySelector(".tv-pad")) return;
    [-1, 1].forEach(function (d) {
      var b = D.createElement("button"); b.type = "button"; b.className = "tv-pad tv-pad--" + (d < 0 ? "l" : "r"); b.setAttribute("aria-label", d < 0 ? "Zurück blättern" : "Weiter blättern"); b.textContent = d < 0 ? "‹" : "›";
      b.addEventListener("click", function () { rail.scrollBy({ left: d * rail.clientWidth * 0.8, behavior: "smooth" }); });
      sec.appendChild(b);
    });
  }

  /* ---- Nahaufnahme: Platz 1 einer Reihe als breite Bühne vor der Reihe ---- */
  function spot(home, id) {
    var sec = home.querySelector('.dr-sec[data-row="' + id + '"]'); if (!sec || sec.__tvSpot) return;
    sec.__tvSpot = 1;
    getJSON("/discover/data/rows/US_REAL/" + id + ".json").then(function (r) {
      var c = (r.cards || [])[0]; if (!c || !sec.isConnected) return;
      var h2 = sec.querySelector("h2"), title = h2 ? h2.firstChild.textContent.trim() : r.title;
      return series(c.symbol).then(function (pts) {
        var el = D.createElement("section"); el.className = "dr-sec tv-spot"; el.setAttribute("data-tv-spot", id);
        el.innerHTML = '<a class="tv-spot__a" href="/aktie/#/' + esc(c.symbol) + '" data-vu-stock="' + esc(c.symbol) + '" data-vu-stock-name="' + esc(c.companyName) + '">' +
          '<span class="tv-spot__chart">' + chart(pts.slice(-250), 600, 260, "tv-chart") + "</span>" +
          '<span class="tv-spot__body"><span class="tv-spot__k">Nahaufnahme · Platz 1 in „' + esc(title) + "“</span>" +
          '<span class="tv-spot__id"><span class="vu-logo-tile vu-logo-tile--xl" aria-hidden="true"><img alt="" width="42" height="42" src="' + logoSrc(c.symbol) + '" onerror="this.remove()"></span><b>' + esc(c.companyName) + "</b></span>" +
          (c.plain && c.plain.story ? '<span class="tv-spot__s">' + esc(c.plain.story) + "</span>" : "") +
          (c.plain && c.plain.zusatz ? '<span class="tv-spot__z">' + esc(c.plain.zusatz) + "</span>" : "") +
          '<span class="dp-btn tv-spot__btn">Ansehen</span></span></a>';
        sec.insertAdjacentElement("beforebegin", el);
        var img = el.querySelector("img"); if (img) tint(img, el);
      });
    }).catch(function () { /* ohne Reihendaten keine Nahaufnahme */ });
  }

  /* ---- „Als Nächstes“: Tagesrunde, Gemerktes, Neues – direkt unter der Bühne ---- */
  var nextSig = "";
  function upNext(home) {
    var round = home.querySelector(".ek-round__b"), hero = home.querySelector(".dp-hero"); if (!round || !hero) return;
    var mine = Array.prototype.slice.call(home.querySelectorAll(".ek-mine .dp-dv__r"), 0, 4), neu = Array.prototype.slice.call(home.querySelectorAll(".ek-neu__t"), 0, 6);
    var sig = mine.map(function (m) { return m.getAttribute("data-vu-stock") + m.querySelector(".dp-dv__v").textContent; }).join("|") + "#" + neu.length;
    var sec = home.querySelector(".tv-next");
    if (sec && sig === nextSig) return;
    nextSig = sig;
    if (!sec) { sec = D.createElement("section"); sec.className = "dr-sec tv-next"; hero.insertAdjacentElement("afterend", sec); }
    var html = '<div class="dr-head dp-sh"><div class="dr-head__t"><h2>Als Nächstes</h2></div></div><div class="dr-rail" role="list" aria-label="Als Nächstes">' +
      '<button type="button" class="tv-up tv-up--round" role="listitem" data-tv-round><span class="tv-up__art"><span class="tv-up__big">7</span><span class="tv-up__play" aria-hidden="true">▶</span></span><b>Deine Tagesrunde</b><small>7 Aktien aus 7 Reihen · etwa 2 Minuten</small></button>';
    mine.forEach(function (m) {
      var s = m.getAttribute("data-vu-stock"), n = m.getAttribute("data-vu-stock-name"), v = m.querySelector(".dp-dv__v"), sm = m.querySelector("small");
      html += '<a class="tv-up" role="listitem" href="/aktie/#/' + esc(s) + '" data-vu-stock="' + esc(s) + '" data-vu-stock-name="' + esc(n) + '" data-tv-sym="' + esc(s) + '"><span class="tv-up__art"><span class="vu-logo-tile" aria-hidden="true"><img alt="" width="42" height="42" src="' + logoSrc(s) + '" onerror="this.remove()"></span><span class="tv-up__v ' + esc(v.className.replace("dp-dv__v", "")) + '">' + esc(v.textContent) + '</span><span class="tv-up__ch"></span></span><b>' + esc(n) + "</b><small>" + esc(sm ? sm.textContent : "gemerkt") + "</small></a>";
    });
    neu.forEach(function (t, i) {
      html += '<button type="button" class="tv-up tv-up--neu" role="listitem" data-tv-neu="' + i + '"><span class="tv-up__art"><span class="dp-pill dp-pill--sm">' + esc(t.querySelector(".dp-pill").textContent) + '</span><span class="tv-up__logos" data-tv-logos="' + esc(t.getAttribute("data-ek-row")) + '"></span><span class="tv-up__t">' + esc(t.querySelector("b").textContent) + "</span></span><b>Neu in der Reihe</b><small>" + esc(t.querySelector("small").textContent) + "</small></button>";
    });
    sec.innerHTML = html + "</div>";
    sec.querySelector("[data-tv-round]").addEventListener("click", function () { round.click(); });
    sec.querySelectorAll("[data-tv-neu]").forEach(function (b) { b.addEventListener("click", function () { var t = neu[+b.getAttribute("data-tv-neu")]; if (t) t.click(); }); });
    sec.querySelectorAll("[data-tv-sym]").forEach(function (a) {
      var img = a.querySelector("img"); if (img) tint(img, a);
      series(a.getAttribute("data-tv-sym")).then(function (pts) { a.querySelector(".tv-up__ch").innerHTML = chart(pts.slice(-120), 280, 90, "tv-chart"); });
    });
    paddles(sec);
    fillLogos(home);
  }
  function fillLogos(home) {
    home.querySelectorAll(".tv-up__logos:empty").forEach(function (box) {
      var imgs = Array.prototype.slice.call(home.querySelectorAll('.dr-sec[data-row="' + box.getAttribute("data-tv-logos") + '"] .dr-poster .vu-logo-tile img'), 0, 4);
      if (!imgs.length) return;
      imgs.forEach(function (i) { var t = D.createElement("span"); t.className = "vu-logo-tile"; var c = i.cloneNode(); c.removeAttribute("loading"); t.appendChild(c); box.appendChild(t); });
      tint(box.querySelector("img"), box.closest(".tv-up"));
    });
  }

  /* ---- Durchlauf ---- */
  var queued = false;
  function pass() {
    queued = false;
    switcher();
    var sheet = D.getElementById("vsk-stock");
    if (sheet && !sheet.__tv) { var li = sheet.querySelector(".vsk img"); if (li) { sheet.__tv = 1; tint(li, sheet); } }
    var home = D.querySelector(".dp-home"); if (!home) return;
    home.querySelectorAll(".dp-hero__slide").forEach(function (sl) { if (sl.__tv) return; var i = sl.querySelector(".vu-logo-tile img"); if (i) { sl.__tv = 1; tint(i, sl); } });
    home.querySelectorAll(".dr-sec[data-row]").forEach(function (sec) {
      var id = sec.getAttribute("data-row");
      if (!sec.classList.contains("tv-wide") && !sec.classList.contains("tv-tall") && sec.querySelector(".dr-poster")) sec.classList.add(WIDE[id] ? "tv-wide" : "tv-tall");
      sec.querySelectorAll(".dr-poster").forEach(art);
      paddles(sec);
    });
    home.querySelectorAll(".dr-sec--themes").forEach(paddles);
    SPOT.forEach(function (id) { spot(home, id); });
    upNext(home); fillLogos(home);
  }
  function queue() { if (!queued) { queued = true; setTimeout(pass, 90); } }
  new MutationObserver(queue).observe(R, { childList: true, subtree: true });
  queue();
})();
