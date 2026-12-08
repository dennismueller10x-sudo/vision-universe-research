/* Vision Universe · www.visionuniverse.de · Story-Website. Handarbeit. Keine Anfrage an andere Adressen. */
document.documentElement.classList.add("js");
/* Mock-up: Formular sendet nichts. Start-Knopf unten erscheint nach dem Hero und geht, sobald die Anmeldung im Bild ist. */
(function () {
  document.querySelectorAll("form.mail").forEach(function (f) {
    f.addEventListener("submit", function (e) { e.preventDefault(); f.classList.add("sent"); });
  });
  var dock = document.querySelector(".dock"), hero = document.querySelector("[data-hero]"), join = document.getElementById("newsletter");
  if (dock && hero && "IntersectionObserver" in window) {
    var heroIn = true, joinIn = false;
    var upd = function () { dock.classList.toggle("on", !heroIn && !joinIn); };
    new IntersectionObserver(function (es) { heroIn = es[0].isIntersecting; upd(); }).observe(hero);
    if (join) new IntersectionObserver(function (es) { joinIn = es[0].isIntersecting; upd(); }).observe(join);
  }
})();

/* Story: Fortschritt, Handy-Wechsel, Filme-Fächer, Menü, News aus news.json */
(function () {
  var reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* Menü-Blatt am Handy */
  var sheet = document.querySelector(".sheet");
  document.querySelectorAll("[data-menu]").forEach(function (b) {
    b.addEventListener("click", function () { sheet.classList.toggle("on"); b.setAttribute("aria-expanded", sheet.classList.contains("on")); });
  });
  if (sheet) sheet.addEventListener("click", function (e) { if (e.target === sheet || e.target.closest("a")) sheet.classList.remove("on"); });

  /* Fortschritt und Handy */
  var chs = [].slice.call(document.querySelectorAll("[data-ch]"));
  var bars = [].slice.call(document.querySelectorAll(".prog a"));
  var box = document.getElementById("ph"), lbl = document.getElementById("phl"), cur = -1;
  function media(src) {
    return /\.mp4$/.test(src) ? '<video src="' + src + '" autoplay muted loop playsinline></video>' : '<img src="' + src + '" alt="">';
  }
  function set(i) {
    if (i === cur) return; cur = i;
    bars.forEach(function (b, k) { b.classList.toggle("done", k < i); b.classList.toggle("cur", k === i); });
    var c = chs[i], src = c.getAttribute("data-img");
    var im = box && box.querySelector(".scr img");
    if (im && src && box.getAttribute("data-src") !== src) {
      box.setAttribute("data-src", src);
      var key = src.split("/").pop().replace(/\.[a-z]+$/, ""), H = (JSON.parse(document.body.dataset.apph || "{}"))[key] || 788;
      im.style.opacity = 0;
      setTimeout(function () { im.src = src; im.style.setProperty("--H", H); im.style.setProperty("--dur", Math.max(10, Math.round(H / 110)) + "s"); im.style.animation = "none"; void im.offsetWidth; im.style.animation = ""; im.style.opacity = 1; }, reduce ? 0 : 180);
    }
    if (lbl && c.getAttribute("data-lbl")) lbl.textContent = c.getAttribute("data-lbl");
    var jb = document.querySelector(".jbar");
    if (jb) {
      var id = c.id || (c.querySelector("[id]") || {}).id || "", hit = null;
      jb.querySelectorAll("a").forEach(function (a) { var on = a.getAttribute("href") === "#" + id; a.classList.toggle("cur", on); if (on) hit = a; });
      if (hit) { var jin = jb.querySelector(".jin"); jin.scrollTo({ left: hit.offsetLeft - jin.clientWidth / 2 + hit.clientWidth / 2, behavior: reduce ? "auto" : "smooth" }); }
    }
    var stk = document.querySelector(".stick"); if (stk) stk.classList.toggle("hero-on", i === 0);
  }
  bars.forEach(function (b, k) { b.addEventListener("click", function () { chs[k].scrollIntoView({ behavior: reduce ? "auto" : "smooth" }); }); });
  if (chs.length) {
    set(0);
    if ("IntersectionObserver" in window) {
      var io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) set(chs.indexOf(e.target)); }); }, { rootMargin: "-45% 0px -45% 0px" });
      chs.forEach(function (c) { io.observe(c); });
    }
  }

  /* Filme: Fenster mit Ton entsteht erst beim Antippen */
  function openFilm(src, poster) {
    var d = document.createElement("dialog"); d.className = "vbox"; d.setAttribute("aria-label", "Film");
    var v = document.createElement("video"); v.controls = true; v.playsInline = true; v.src = src; if (poster) v.poster = poster;
    var c = document.createElement("button"); c.type = "button"; c.className = "vclose"; c.textContent = "Schließen";
    c.addEventListener("click", function () { d.close(); });
    d.addEventListener("close", function () { v.pause(); d.remove(); });
    d.appendChild(v); d.appendChild(c); document.body.appendChild(d);
    if (d.showModal) d.showModal(); else d.setAttribute("open", "");
    try { v.play(); } catch (e) {}
  }
  document.querySelectorAll(".fan button, .reel9").forEach(function (b) {
    b.addEventListener("click", function () { var im = b.querySelector("img"); openFilm(b.getAttribute("data-vid"), im ? im.src : ""); });
  });

  /* Aktienreport: kippt mit Maus oder Finger, Tippen dreht um */
  document.querySelectorAll(".r3").forEach(function (b) {
    var inner = b.querySelector(".r3in");
    function tilt(e) {
      var r = b.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      inner.style.setProperty("--ry", (x * 26).toFixed(1) + "deg"); inner.style.setProperty("--rx", (-y * 20).toFixed(1) + "deg");
      inner.style.setProperty("--gx", ((x + .5) * 100).toFixed(0) + "%"); inner.style.setProperty("--gy", ((y + .5) * 100).toFixed(0) + "%");
    }
    function reset() { inner.style.setProperty("--ry", "0deg"); inner.style.setProperty("--rx", "0deg"); }
    if (!reduce) { b.addEventListener("pointermove", tilt); b.addEventListener("pointerleave", reset); }
    b.addEventListener("click", function () { b.setAttribute("aria-pressed", String(b.getAttribute("aria-pressed") !== "true")); });
  });

  /* Claim-Vorschläge: index.html#claim-2 usw. zeigt einen anderen Claim im Hero */
  var CLAIMS = {
    "claim-1": ["Die Börse ist laut. Wir bringen Ordnung hinein.", 'Aktien und Finanzen <mark>richtig verstehen.</mark>'],
    "claim-2": ["Aktien und Finanzen richtig verstehen.", 'Die Börse ist laut. Wir bringen <mark>Ordnung</mark> hinein.'],
    "claim-3": ["Die Börse ist laut. Wir bringen Ordnung hinein.", 'Aktien und Börse <mark>richtig verstehen.</mark>'],
    "claim-4": ["Aktien und Finanzen richtig verstehen.", 'Weniger Lärm. <mark>Mehr Durchblick.</mark>'],
    "claim-5": ["Die Börse ist laut. Wir bringen Ordnung hinein.", 'Jede Aktie. Jede Zahl. <mark>Ein Satz.</mark>'],
    "claim-6": ["Aktien und Finanzen richtig verstehen.", 'Sieh, was hinter dem <mark>Kurs</mark> steckt.']
  };
  function claim() { var h = document.getElementById("claim"), l = document.getElementById("claimline"), k = location.hash.slice(1); if (h && CLAIMS[k]) { h.innerHTML = CLAIMS[k][1]; if (l) l.textContent = CLAIMS[k][0]; } }
  claim(); window.addEventListener("hashchange", claim);

  /* Produkte-Menü: schließt bei Klick daneben oder mit Escape */
  var mega = document.querySelector(".mega");
  if (mega) {
    document.addEventListener("click", function (e) { if (mega.open && !mega.contains(e.target)) mega.open = false; });
    document.addEventListener("keydown", function (e) { if (e.key === "Escape") mega.open = false; });
  }

  /* Schnellsuche: Vorschläge filtern, Enter springt zum ersten Treffer */
  var qi = document.getElementById("qsin");
  if (qi) {
    var chips = [].slice.call(document.querySelectorAll(".qschips a"));
    qi.addEventListener("input", function () { var v = qi.value.trim().toLowerCase(); chips.forEach(function (c) { var w = v.split(/\s+/).filter(Boolean); c.hidden = w.length && !w.every(function (x) { return c.dataset.q.indexOf(x) >= 0; }); }); });
    qi.addEventListener("keydown", function (e) { if (e.key === "Enter") { var f = chips.find(function (c) { return !c.hidden; }); if (f) { e.preventDefault(); location.hash = f.getAttribute("href").slice(1); } } });
  }

  /* Grafiken spielen ab, sobald ihr Kapitel im Bild ist */
  if ("IntersectionObserver" in window && !reduce) {
    var po = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add("play"); po.unobserve(e.target); } }); }, { threshold: .2 });
    document.querySelectorAll("[data-ch]").forEach(function (c) { if (c.querySelector(".wd")) po.observe(c); });
  }
  /* Discover: Ranglisten wechseln sich ab */
  var lists = [].slice.call(document.querySelectorAll(".ranks .rank"));
  if (lists.length > 1 && !reduce) {
    var li = 0;
    setInterval(function () { lists[li].hidden = true; li = (li + 1) % lists.length; lists[li].hidden = false; }, 4500);
  }

})();

/* Reels Amazon und Tesla: Tipp auf ein Telefon öffnet das Reel im Vollbild wie in der App.
   Rechts tippen weiter, links zurück, gedrückt halten pausiert, nach unten wischen oder Esc schließt.
   Nach dem letzten Bild geht es mit dem nächsten Reel weiter. Bilder liegen unter web/img/reels/full/.
   Teilen: Teilen-Menü des Geräts, sonst Link in die Zwischenablage. Der Link (#reel-amazon) öffnet das Reel direkt. */
(function () {
  var sec = document.querySelector("[data-reels]");
  if (!sec) return;
  var cfg;
  try { cfg = JSON.parse(sec.getAttribute("data-reels")); } catch (e) { return; }
  var DUR = 6000, ico = {
    pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>',
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M8 5.5v13l10.5-6.5z"/></svg>',
    share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5v11M7.5 8 12 3.5 16.5 8"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v6A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5v-6a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  };
  var dlg, box, bars, img, logo, name, sub, pp, xb, sh, toast, tt = 0, ri = 0, si = 0, el = 0, last = 0, paused = false, held = false, raf = 0, opener = null, down = null;
  function pad(n) { return n < 10 ? "0" + n : "" + n; }
  function src(r, s) { return cfg.base + cfg.reels[r].id + "-" + pad(s + 1) + ".jpg"; }
  function build() {
    dlg = document.createElement("div");
    dlg.className = "rv"; dlg.hidden = true;
    dlg.setAttribute("role", "dialog"); dlg.setAttribute("aria-modal", "true");
    dlg.innerHTML = '<div class="rv-box"><div class="rv-top"><div class="rv-bars"></div><div class="rv-hd"><span class="rv-logo" aria-hidden="true"></span><span class="rv-t"><b></b><small aria-live="polite"></small></span>' +
      '<button type="button" class="rv-btn rv-pp"></button><button type="button" class="rv-btn rv-sh" aria-label="Reel teilen">' + ico.share + '</button><button type="button" class="rv-btn rv-x" aria-label="Reel schließen">' + ico.x + '</button></div></div>' +
      '<div class="rv-scr"><img alt=""><button type="button" class="rv-nav rv-prev" tabindex="-1" aria-label="Vorherige Szene"></button><button type="button" class="rv-nav rv-next" tabindex="-1" aria-label="Nächste Szene"></button><p class="rv-toast" role="status" aria-live="polite"></p></div></div>';
    document.body.appendChild(dlg);
    box = dlg.querySelector(".rv-box"); bars = dlg.querySelector(".rv-bars"); img = dlg.querySelector(".rv-scr img");
    logo = dlg.querySelector(".rv-logo"); name = dlg.querySelector(".rv-t b"); sub = dlg.querySelector(".rv-t small");
    pp = dlg.querySelector(".rv-pp"); xb = dlg.querySelector(".rv-x"); sh = dlg.querySelector(".rv-sh"); toast = dlg.querySelector(".rv-toast");
    sh.addEventListener("click", share);
    /* Ränder neben dem Bild in der Hintergrundfarbe der Szene, damit es randlos wirkt */
    var cv = document.createElement("canvas"); cv.width = cv.height = 1;
    img.addEventListener("load", function () {
      try { var c = cv.getContext("2d", { willReadFrequently: true }); c.drawImage(img, 4, 4, 1, 1, 0, 0, 1, 1); var d = c.getImageData(0, 0, 1, 1).data;
        img.parentNode.style.backgroundColor = "rgb(" + d[0] + "," + d[1] + "," + d[2] + ")"; } catch (e) {}
    });
    pp.addEventListener("click", function () { setPaused(!paused); });
    xb.addEventListener("click", close);
    dlg.addEventListener("click", function (e) { if (e.target === dlg) close(); });
    [["rv-prev", prev], ["rv-next", next]].forEach(function (p) {
      var b = dlg.querySelector("." + p[0]);
      b.addEventListener("click", function () { if (!held) p[1](); held = false; });
    });
    var scr = dlg.querySelector(".rv-scr"), hold = 0;
    scr.addEventListener("pointerdown", function (e) {
      down = { x: e.clientX, y: e.clientY, t: Date.now() }; held = false;
      hold = setTimeout(function () { held = true; paused = true; }, 250);
    });
    function up(e) {
      clearTimeout(hold);
      if (!down) return;
      var dy = e.clientY - down.y, dx = Math.abs(e.clientX - down.x);
      if (dy > 90 && dy > dx) { held = true; close(); }
      else if (held) paused = pp.getAttribute("data-p") === "1";
      down = null;
    }
    scr.addEventListener("pointerup", up);
    scr.addEventListener("pointercancel", up);
    dlg.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); next(); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); prev(); }
      else if (e.key === "Tab") {
        var f = [pp, sh, xb], i = f.indexOf(document.activeElement);
        e.preventDefault(); f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
      }
    });
    document.addEventListener("visibilitychange", function () { if (document.hidden && !dlg.hidden) setPaused(true); });
  }
  function setPaused(p) {
    paused = p; pp.setAttribute("data-p", p ? "1" : "0");
    pp.innerHTML = p ? ico.play : ico.pause;
    pp.setAttribute("aria-label", p ? "Weiter abspielen" : "Pause");
  }
  function show(r, s) {
    var R = cfg.reels[r];
    if (r !== ri || !bars.children.length) {
      bars.innerHTML = "";
      R.scenes.forEach(function () { var i = document.createElement("i"); i.appendChild(document.createElement("b")); bars.appendChild(i); });
      logo.textContent = R.logo; name.textContent = R.name;
      dlg.setAttribute("aria-label", "Reel zu " + R.name);
      mark(r);
    }
    ri = r; si = s; el = 0;
    [].forEach.call(bars.children, function (b, k) { b.firstChild.style.width = k < s ? "100%" : "0"; });
    img.src = src(r, s);
    img.alt = R.name + ", Szene " + (s + 1) + " von " + R.scenes.length + ": " + R.scenes[s];
    sub.textContent = R.scenes[s] + " · " + (s + 1) + "/" + R.scenes.length;
    var nr = s + 1 < R.scenes.length ? r : (r + 1) % cfg.reels.length, ns = nr === r ? s + 1 : 0;
    new Image().src = src(nr, ns);
  }
  function next() {
    if (si + 1 < cfg.reels[ri].scenes.length) show(ri, si + 1);
    else if (ri + 1 < cfg.reels.length) show(ri + 1, 0);
    else close();
  }
  function prev() {
    if (si > 0) show(ri, si - 1);
    else if (ri > 0) show(ri - 1, cfg.reels[ri - 1].scenes.length - 1);
    else show(ri, 0);
  }
  function tick(t) {
    if (dlg.hidden) return;
    if (last && !paused && img.complete) el += t - last;
    last = t;
    var b = bars.children[si];
    if (b) b.firstChild.style.width = Math.min(100, el / DUR * 100) + "%";
    if (el >= DUR) next();
    raf = requestAnimationFrame(tick);
  }
  function url(r) { return location.origin + (cfg.share || location.pathname) + "#reel-" + cfg.reels[r].slug; }
  function say(t) {
    toast.textContent = t; toast.classList.add("on");
    clearTimeout(tt); tt = setTimeout(function () { toast.classList.remove("on"); }, 2200);
  }
  function share() {
    var R = cfg.reels[ri], u = url(ri), was = paused;
    var data = { title: R.name + " als Reel · Vision Universe", text: R.name + " in zwei Minuten erklärt, als Reel von Vision Universe.", url: u };
    setPaused(true);
    function back() { setPaused(was); }
    if (navigator.share) { navigator.share(data).then(back, back); return; }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(u).then(function () { say("Link kopiert"); back(); }, function () { window.prompt("Link zum Reel:", u); back(); });
    } else { window.prompt("Link zum Reel:", u); back(); }
  }
  function mark(r) {
    try { history.replaceState(null, "", r < 0 ? location.pathname + location.search : "#reel-" + cfg.reels[r].slug); } catch (e) {}
  }
  function open(id, btn) {
    if (!dlg) build();
    var r = 0;
    cfg.reels.forEach(function (R, k) { if (R.id === id) r = k; });
    opener = btn; bars.innerHTML = ""; ri = -1;
    dlg.hidden = false; document.documentElement.classList.add("rv-on");
    setPaused(false); show(r, 0); last = 0;
    cancelAnimationFrame(raf); raf = requestAnimationFrame(tick);
    xb.focus();
  }
  function close() {
    if (!dlg || dlg.hidden) return;
    dlg.hidden = true; document.documentElement.classList.remove("rv-on");
    cancelAnimationFrame(raf); img.removeAttribute("src"); mark(-1);
    if (opener) opener.focus();
  }
  [].forEach.call(sec.querySelectorAll("[data-reel]"), function (b) {
    b.addEventListener("click", function () { open(b.getAttribute("data-reel"), b); });
  });
  var m = /^#reel-([a-z0-9-]+)$/.exec(location.hash);
  if (m) cfg.reels.forEach(function (R) {
    if (R.slug === m[1]) { var b = sec.querySelector('[data-reel="' + R.id + '"]'); if (b) b.scrollIntoView({ block: "center" }); open(R.id, b); }
  });
})();
