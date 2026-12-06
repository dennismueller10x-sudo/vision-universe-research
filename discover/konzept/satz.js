/* Konzeptstudie „Discover 2027“, Fassung 5 (Entwurf): Überblick in Sätzen. Jede Reihe der bestehenden Startseite zeigt
   statt der Kartenleiste eine kurze Liste: Logo, Name, ein Satz aus den vorhandenen Klartext-Feldern (plain.story,
   plain.zusatz) und die Zahl der Reihe. Nur Darstellung, keine neuen Daten, keine Fachlogik. */
(function () {
  "use strict";
  var W = window, D = document, R = D.documentElement;
  R.classList.add("ek-satz");
  function getJSON(u) { return W.__ekData ? W.__ekData(u) : fetch(u, { cache: "no-cache" }).then(function (r) { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); }); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function logoSrc(s) { return (W.__ekLogo && W.__ekLogo(s)) || "/discover/logos/files/" + encodeURIComponent(s) + ".png"; }
  var N = 6;
  function build(sec) {
    if (sec.__sz) return; var rail = sec.querySelector(".dr-rail"); if (!rail || !rail.querySelector(".dr-poster")) return;
    sec.__sz = 1;
    var id = sec.getAttribute("data-row");
    getJSON("/discover/data/rows/US_REAL/" + id + ".json").then(function (r) {
      var by = {}; (r.cards || []).forEach(function (c) { by[c.symbol] = c; });
      var posters = Array.prototype.slice.call(rail.querySelectorAll(".dr-poster[data-symbol]"), 0, N), html = "";
      posters.forEach(function (p, i) {
        var s = p.getAttribute("data-symbol"), c = by[s], a = p.querySelector("[data-vu-stock-name]"), name = a ? a.getAttribute("data-vu-stock-name") : s; if (!c) return;
        var pl = c.plain || {}, pill = p.querySelector(".vu-chg"), sm = p.querySelector(".dr-poster__v small:not(.ek-proof)"), hid = /Pille: ([^)]+)\)/.exec(p.textContent || ""), label = sm ? sm.textContent.trim() : hid ? hid[1].replace("Mon.", "Monate") : "";
        html += '<a class="sz-r" role="listitem" href="/aktie/#/' + esc(s) + '" data-vu-stock="' + esc(s) + '" data-vu-stock-name="' + esc(name) + '">' +
          (id === "im-blick" ? '<span class="sz-n" aria-hidden="true">' + (i + 1) + "</span>" : "") +
          '<span class="vu-logo-tile" aria-hidden="true"><img alt="" width="42" height="42" loading="lazy" src="' + logoSrc(s) + '" onerror="this.remove()"></span>' +
          '<span class="sz-t"><b>' + esc(name) + "</b><span>" + esc([pl.story, pl.zusatz].filter(Boolean).join(" · ")) + "</span></span>" +
          '<span class="sz-v">' + (pill ? pill.outerHTML : "") + (label ? "<small>" + esc(label) + "</small>" : "") + "</span></a>";
      });
      if (!html || !sec.isConnected) return;
      var box = D.createElement("div"); box.className = "dp-tile sz-list"; box.setAttribute("role", "list"); box.setAttribute("aria-label", rail.getAttribute("aria-label") || ""); box.innerHTML = html;
      rail.insertAdjacentElement("afterend", box); sec.classList.add("sz-on");
    }).catch(function () { sec.__sz = 0; });
  }
  var queued = false;
  function pass() { queued = false; var home = D.querySelector(".dp-home"); if (home) home.querySelectorAll(".dr-sec[data-row]").forEach(build); }
  function queue() { if (!queued) { queued = true; setTimeout(pass, 120); } }
  new MutationObserver(queue).observe(R, { childList: true, subtree: true });
  queue();
})();
