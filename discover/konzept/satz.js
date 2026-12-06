/* Konzeptstudie „Discover 2027“, Fassung 5 (Entwurf): Überblick in Sätzen. Jede Reihe der bestehenden Startseite zeigt
   in der bestehenden Kartenleiste (wischen von links nach rechts) breitere Karten: Logo, Name, ein Satz aus den vorhandenen Klartext-Feldern (plain.story,
   plain.zusatz) und die Zahl der Reihe. Nur Darstellung, keine neuen Daten, keine Fachlogik. */
(function () {
  "use strict";
  var W = window, D = document, R = D.documentElement;
  R.classList.add("ek-satz");
  function getJSON(u) { return W.__ekData ? W.__ekData(u) : fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function logoSrc(s) { return (W.__ekLogo && W.__ekLogo(s)) || "/discover/logos/files/" + encodeURIComponent(s) + ".png"; }
  function build(sec) {
    if (sec.__sz) return; var rail = sec.querySelector(".dr-rail"); if (!rail || !rail.querySelector(".dr-poster")) return;
    sec.__sz = 1;
    getJSON("/discover/data/rows/US_REAL/" + sec.getAttribute("data-row") + ".json").then(function (r) {
      var by = {}; (r.cards || []).forEach(function (c) { by[c.symbol] = c; });
      sec.__szBy = by; sec.classList.add("sz-on"); fill(sec);
    }).catch(function () { sec.__sz = 0; });
  }
  /* Karte bleibt Karte der bestehenden Leiste (wischen von links nach rechts), wird breiter und bekommt den Satz. */
  function fill(sec) {
    var by = sec.__szBy; if (!by) return;
    sec.querySelectorAll(".dr-rail .dr-poster[data-symbol]").forEach(function (p) {
      if (p.querySelector(".sz-s")) return;
      var c = by[p.getAttribute("data-symbol")], a = p.querySelector(".dr-poster__a"), n = a && a.querySelector(".dr-poster__n"); if (!c || !n) return;
      var pl = c.plain || {}, txt = [pl.story, pl.zusatz].filter(Boolean).join(" · "); if (!txt) return;
      var s = D.createElement("span"); s.className = "sz-s"; s.textContent = txt; n.insertAdjacentElement("afterend", s);
      var v = a.querySelector(".dr-poster__v"), hid = /Pille: ([^)]+)\)/.exec(p.textContent || "");
      if (v && hid && !v.querySelector("small:not(.ek-proof)")) { var l = D.createElement("small"); l.className = "sz-l"; l.textContent = hid[1].replace("Mon.", "Monaten").replace(/^(\d)/, "in $1"); v.appendChild(l); }
      p.classList.add("sz-card");
    });
  }
  var queued = false;
  function pass() { queued = false; var home = D.querySelector(".dp-home"); if (home) home.querySelectorAll(".dr-sec[data-row]").forEach(function (sec) { build(sec); fill(sec); }); }
  function queue() { if (!queued) { queued = true; setTimeout(pass, 120); } }
  new MutationObserver(queue).observe(R, { childList: true, subtree: true });
  queue();
})();
