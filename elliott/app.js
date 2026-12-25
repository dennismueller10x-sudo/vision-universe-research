/* VISION UNIVERSE ELLIOTT — app.js. /elliott/ Start „Wo lassen sich Wellen zählen?“, #/?zaehlbar=1 Liste, #/?neu=1|richtung=…|reihe=<id>
   Lesarten, #/<TICKER> Aktienbild: laedt das Buendel aus /quant/index.html und haengt es ueber QXApp.mountElliott ein. */
(function (global) {
  "use strict";
  var M = global.VUElliottHome;
  var root = document.getElementById("el-main");
  var state = { home: null, status: "idle", names: null, namesPromise: null, shown: 10, view: "home", homeKey: null, homeScroll: 0, rendered: false };

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) return;
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k === "dataset") Object.keys(v).forEach(function (d) { n.dataset[d] = v[d]; });
      else if (k.slice(0, 2) === "on") n.addEventListener(k.slice(2), v);
      else n.setAttribute(k, v === true ? "" : v);
    });
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined && c !== false) n.append(c.nodeType ? c : document.createTextNode(String(c))); });
    return n;
  }
  function fetchRes(path) {
    return fetch(path, { credentials: "same-origin" }).then(function (res) {
      if (!res.ok) { var e = new Error("HTTP " + res.status); e.status = res.status; throw e; }
      return res;
    });
  }
  function loadHome() {
    return fetchRes(M.INDEX_PATH).then(function (r) { return r.json(); }).then(function (home) {
      var v = M.validate(home);
      if (!v.ok) { var e = new Error("INDEX_" + v.reason); e.status = 0; throw e; }
      return home;
    });
  }
  function gunzipJson(res) {
    if (typeof DecompressionStream !== "function") return Promise.reject(new Error("GZIP_UNSUPPORTED"));
    return new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).json();
  }
  function loadNames() {
    if (!state.namesPromise) {
      state.namesPromise = fetchRes("/quant/data/product/universe-names-v1.json.gz").then(gunzipJson)
        .catch(function () { return fetchRes("/quant/data/product/universe-list-v1.json.gz").then(gunzipJson); })
        .then(function (d) { return europeNames().then(function (eu) { state.names = (d.entries || []).filter(function (e) { return e && e.s; }).concat(eu); return state.names; }); })
        .catch(function (e) { state.namesPromise = null; throw e; });
    }
    return state.namesPromise;
  }
  /* Europa-Aktien (Owner 20.12.2026) in der Suche: aus dem Europa-Index der Analyse (v3/europe/index.json), auch Titel ohne Analyse -
     die Detailseite nennt dann den Grund. Eintrag { s: Kuerzel (SAP.DE), n: Name, id: securityId }; ohne Index nur US. */
  function europeNames() {
    return fetchRes("/quant/data/technical-intelligence/v3/europe/index.json").then(function (r) { return r.json(); }).then(function (ix) {
      return (ix.rows || []).concat(ix.skipped || []).filter(function (r) { return r && r.t && r.d && M.isEuropeId(r.t); })
        .map(function (r) { return { s: r.d, n: r.n || r.d, id: r.t }; });
    }).catch(function () { return []; });
  }
  function ensureHome() {
    if (state.status === "ready" || state.status === "loading") return;
    state.status = "loading";
    loadHome().then(function (home) { state.all = state.home = home; state.status = "ready"; if (state.view === "home") render(); })
      .catch(function (e) { if (global.console) console.error("Elliott home", e); state.status = "error"; state.failure = { status: e && e.status, msg: String(e && e.message || ""), at: new Date() }; if (state.view === "home") render(); });
  }

  function failText() { return M.loadFailText(state.failure); }
  var stackPromise = null, stackLinks = [];
  function loadStack() {
    if (!stackPromise) {
      global.QX_HOST = "elliott";     // vor dem Buendel: app.js startet dann keinen eigenen Router
      document.head.append(el("script", { src: "/elliott/aktie.js?v=ek-qa1" }));   // Aktienbild, App-Konzept 2
      stackPromise = fetchRes("/quant/index.html").then(function (r) { return r.text(); }).then(function (html) {
        var gate = new DOMParser().parseFromString(html, "text/html").querySelector("script[data-content]");
        return gate ? fetchRes(gate.getAttribute("data-content")).then(function (r) { return r.text(); }) : html;
      }).then(function (html) {
        var doc = new DOMParser().parseFromString(html, "text/html"), loads = [];
        Array.prototype.slice.call(doc.querySelectorAll('link[rel="stylesheet"]')).concat([{ getAttribute: function () { return "/elliott/wellen.css?v=ek-qa1"; } }]).forEach(function (l) {
          var href = l.getAttribute("href");
          if (!href || /site-navigation\.css/.test(href)) return;
          var link = el("link", { rel: "stylesheet", href: href, media: "not all", dataset: { qxHost: "1" } });
          stackLinks.push(link);
          loads.push(new Promise(function (ok) { link.onload = link.onerror = function () { ok(); }; }));
          document.head.append(link);
        });
        doc.querySelectorAll('style[data-vu-quant-head]').forEach(function (source) {
          var style = el("style", { media: "not all", dataset: { qxHost: "1" } });
          style.textContent = source.textContent; stackLinks.push(style); document.head.append(style);
        });
        doc.querySelectorAll('script[data-vu-quant-head]').forEach(function (source) {
          var script = document.createElement("script"); script.textContent = source.textContent; document.head.append(script);
        });
        doc.querySelectorAll("script[src]").forEach(function (sc) {
          var src = sc.getAttribute("src");
          if (!src || /site-navigation\.js/.test(src)) return;
          var node = document.createElement("script");
          node.src = src; node.async = false;
          loads.push(new Promise(function (ok, fail) { node.onload = function () { ok(); }; node.onerror = function () { fail(new Error("STACK_SCRIPT " + src)); }; }));
          document.head.append(node);
        });
        return Promise.all(loads);
      }).then(function () { if (!global.QXApp || !global.QXApp.mountElliott) throw new Error("STACK_API"); })
        .catch(function (e) { stackPromise = null; throw e; });
    }
    return stackPromise;
  }
  function stackStyles(on) { stackLinks.forEach(function (l) { l.media = on ? "all" : "not all"; }); }
  var detail = null, detailRoot = null;
  function ensureDetailHost() {
    if (detail) return;
    detailRoot = el("div", { id: "qx-app" });
    detail = el("div", { id: "el-detail", class: "el-detail", hidden: true }, [detailRoot]);
    root.after(detail);
  }
  function setBodyMode(mode) {
    var c = document.body.classList;
    if (mode === "detail") { c.remove("el-body"); c.add("dx", "qd", "qx"); } else { c.remove("dx", "qd", "qx"); c.add("el-body"); }
  }
  function warm() { loadStack().catch(function () { /* beim Oeffnen erneut */ }); }
  document.addEventListener("pointerover", function (ev) { if (ev.target.closest && ev.target.closest(".el-card, .el-hit, .el-cr")) warm(); }, { passive: true });
  document.addEventListener("focusin", function (ev) { if (ev.target.closest && ev.target.closest(".el-card, .el-hit, .el-cr")) warm(); });
  document.addEventListener("pointerdown", function (ev) { if (ev.pointerType !== "touch" && ev.target.closest && ev.target.closest(".el-card, .el-hit, .el-cr")) warm(); }, { passive: true });

  function showDetail(s) {
    ensureDetailHost();
    if (state.view !== "detail") { state.homeScroll = global.scrollY; }
    /* 17.11.: Aktienbild ohne Reiterzeile, Profi mit */
    state.view = "detail"; tabsMode(!/ansicht=profi/.test(s.detailQuery || ""));
    root.hidden = true; detail.hidden = false;
    var q = new URLSearchParams(s.detailQuery || "");
    var tt = M.isEuropeId(s.ticker) ? "" : s.ticker + " · ";   // Europa: der Name genügt, die Kennung ist kein Kürzel
    document.title = tt + "Elliott · Vision Universe®";
    detailRoot.replaceChildren(el("main", { class: "qx-main", "aria-busy": "true" }, [el("div", { class: "el-skel-row el-skel-detail", "aria-hidden": "true" }), el("p", { class: "el-sr", role: "status", text: "Elliott-Analyse wird geladen …" })]));
    global.scrollTo(0, 0);
    var mine = s.ticker + "?" + s.detailQuery;
    state.detailKey = mine;
    loadStack().then(function () {
      if (state.view !== "detail" || state.detailKey !== mine) return;
      stackStyles(true); setBodyMode("detail");
      return global.QXApp.mountElliott(detailRoot, s.ticker, q);
    }).then(function (m) { if (m && state.detailKey === mine) { var h = m.querySelector("h1"); if (h) { h.setAttribute("tabindex", "-1"); try { h.focus({ preventScroll: true }); } catch (e) { /* ohne Fokus */ } } if (h && h.textContent) document.title = (h.textContent.length < 60 ? h.textContent + " · " : "") + tt + "Elliott · Vision Universe®"; } })
      .catch(function (e) {
        if (global.console) console.error("Elliott detail", e);
        if (state.detailKey !== mine) return;
        detailRoot.replaceChildren(el("main", { class: "qx-main" }, [el("section", { class: "el-empty", role: "alert" }, [el("h2", { text: "Die Elliott-Analyse ist gerade nicht verfügbar" }),
          el("p", { text: "Die Analyse konnte nicht geladen werden." }), el("a", { class: "el-btn", href: M.detailHref(s.ticker), onclick: function (ev) { ev.preventDefault(); showDetail(s); }, text: "Erneut versuchen" }),
          el("a", { class: "el-all", href: "#/", text: "Zur Elliott-Übersicht" })])]));
      });
    if (global.VUNavigation) global.VUNavigation.dock({});
  }
  function leaveDetail() {
    if (state.view !== "detail") return;
    state.view = "home";
    var lastTicker = String(state.detailKey || "").split("?")[0];
    if (global.QXApp && global.QXApp.unmountElliott) global.QXApp.unmountElliott();
    stackStyles(false); setBodyMode("home");
    if (detail) { detail.hidden = true; detailRoot.replaceChildren(); }
    root.hidden = false;
    var back = lastTicker && root.querySelector('a[data-symbol="' + lastTicker.replace(/[^A-Za-z0-9.-]/g, "") + '"]');
    if (back) { try { back.focus({ preventScroll: true }); } catch (e) { /* ohne Fokus */ } }
  }
  document.addEventListener("click", function (ev) {
    var a = ev.target.closest && ev.target.closest("a.el-skip");
    if (!a) return;
    ev.preventDefault();
    var m = state.view === "detail" && detailRoot ? detailRoot.querySelector("main") : document.getElementById("el-main");
    if (m) { m.setAttribute("tabindex", "-1"); m.focus(); }
  });

  var U = global.VUUI, LIST = 25;
  function frag(html) { var t = document.createElement("template"); t.innerHTML = html; return t.content; }
  var ROLE_SHORT = { PRIMARY: "Hauptlesart", ALTERNATIVE: "Alternative", HIGH_UPSIDE: "Alternative", MOTIVE_ALTERNATIVE: "Motiv-Alternative", EXPLORE_HIGHLIGHT: "Explorativ" };
  var TYPE_SHORT = { NEXT_MOVE: "Folgebewegung", REVERSAL: "Gegenbewegung", THRUST: "Ausbruch" };
  var ART = { neu: "NEW", bestaetigt: "CONFIRMED", ueberarbeitet: "REVISED", zone: "ZONE", rolle: "ROLE" };
  var KIND = { NEW: ["Neue Lesart", "erstmals erkannt", "neu"], CONFIRMED: ["Bestätigt", "Struktur steht jetzt", "bestaetigt"], REVISED: ["Überarbeitet", "Zählung angepasst", "ueberarbeitet"], ZONE: ["Zone erreicht", "Kurs in der Zone", "zone"], ROLE: ["Rolle gewechselt", "Hauptlesart oder Alternative getauscht", "rolle"] };
  var PRIO = ["CONFIRMED", "NEW", "ZONE", "REVISED", "ROLE"];
  var EXP = "<b>Experimentell.</b> Eine Lesart beschreibt eine mögliche Struktur mit klarer Grenze. Keine Vorhersage, kein Kursziel, keine Empfehlung.";

  function sparkOf(t, big) {
    var n = el("span", { class: "el-spark", "aria-hidden": "true", dataset: big ? { t: t, w: 220, h: 80 } : { t: t } });
    if (global.VUElliottSpark) global.VUElliottSpark.observe(n);
    return n;
  }
  function card(c, n) {
    var up = c.dir === "UP", inv = c.inv && c.inv.p > 0 ? c.inv : null;
    var spark = sparkOf(c.t);
    return el("a", { class: "el-card", href: M.detailHref(c.t), "aria-label": M.ariaLabel(c), "data-vu-stock": vs(c), "data-vu-stock-name": vs(c) ? c.n || c.t : null, dataset: { id: c.id, symbol: c.t, role: c.role } }, [
      el("div", { class: "el-c-top" }, [n ? el("span", { class: "el-c-n num", text: String(n) }) : null,
        el("span", { class: "el-c-name" }, [el("b", { class: "el-name", text: c.n }), el("span", { class: "el-sub", text: [lab(c), M.price(c), ROLE_SHORT[c.role] || M.roleLabel(c.role)].filter(Boolean).join(" · "), title: M.ROLE_NOTE[c.role] })]), spark]),
      el("div", { class: "el-pills" }, [el("span", { class: "el-pill", text: c.wave ? "Welle " + c.wave : TYPE_SHORT[c.type] || "Lesart" }),
        el("span", { class: "el-pill el-dir " + (up ? "is-up" : "is-down"), text: (up ? "▲ " : "▼ ") + M.DIR_LABEL[c.dir] }),
        el("span", { class: "el-pill el-meta", text: M.STATUS_LABEL[c.st] })]),
      el("div", { class: "el-zg" }, [
        el("span", {}, [el("span", { class: "el-k", text: "Muster" }), el("b", { class: "el-proj-v", text: c.pattern ? M.patternDe(c.pattern) : "–" })]),
        el("span", {}, [el("span", { class: "el-k", text: "Ungültig " + (inv && inv.dir === "above" ? "über" : "unter") }), el("b", { class: "num", text: inv ? U.money(inv.p, c.cur) : "–" })])]),
      c.fr === "DELAYED" ? el("p", { class: "el-delayed", role: "note", text: "Kurs verzögert · " + M.dateDe(c.last) }) : null
    ]);
  }
  function list(cards, num, cls) { return el("ul", { class: "el-list " + (cls || ""), role: "list" }, cards.map(function (c, i) { return el("li", {}, [card(c, num ? i + 1 : 0)]); })); }
  function sect(title, href, link) { return frag(U.sect(title, href ? { href: href, link: link } : null)); }
  function note(html, cls) { return el("div", { class: "vu-box vu-box--line el-note " + (cls || "") }, [frag(U.glyph("book", 18)), el("span", {}, [frag(html)])]); }
  function chip(label, n, href, on) { return el("a", { class: "vu-chip el-chip" + (on ? " is-on" : ""), href: href, "aria-current": on ? "page" : null }, [label, n !== null && n !== undefined ? el("span", { class: "el-chip-n", text: String(n) }) : null]); }
  function count(s) { return M.filterCards(state.home.cards, s).length; }
  function emptyBox(e) {
    return el("section", { class: "el-empty", role: "status" }, [el("h2", { text: e.title }), el("p", { text: e.text }),
      e.kind === "FILTER" ? el("a", { class: "vu-btn vu-btn--sm", href: "#/", text: "Filter zurücksetzen" }) : null]);
  }

  var QUICK = [["welle", "3", "Welle 3"], ["welle", "C", "Welle C"], ["richtung", "auf", "Aufwärts"], ["richtung", "ab", "Abwärts"]];
  function one(k, v) { var x = {}; x[k] = v; return x; }
  function chips(s) {
    var rows = [], shown = {}, row = el("div", { class: "vu-chips el-chips", role: "group", "aria-label": "Lesarten filtern" });
    if (s.welle && !s.reihe && !s.neu) {
      shown.welle = shown.richtung = 1;
      row.append(chip("Alle", count({ welle: s.welle }), M.buildHash({ welle: s.welle }), !s.richtung && !M.isFiltered(Object.assign({}, s, { welle: null }))));
      [["auf", "▲ Aufwärts"], ["ab", "▼ Abwärts"]].forEach(function (o) { row.append(chip(o[1], count({ welle: s.welle, richtung: o[0] }), M.buildHash({ welle: s.welle, richtung: o[0] }), s.richtung === o[0])); });
    } else {
      var only = function (k, v) { return !s.reihe && !s.neu && s[k] === v && M.buildHash(s) === M.buildHash(one(k, v)); };
      row.append(chip("Alle", state.home.cards.length, "#/", !M.isFiltered(s)));
      QUICK.forEach(function (o) {
        if (only(o[0], o[1])) shown[o[0]] = 1;
        var n = count(one(o[0], o[1])); if (n) row.append(chip(o[2], n, M.buildHash(one(o[0], o[1])), only(o[0], o[1])));
      });
    }
    rows.push(row);
    if (s.richtung && !s.welle && !s.reihe && !s.neu) {
      shown.richtung = 1;
      var sub = el("div", { class: "vu-chips el-chips el-chips-sub", role: "group", "aria-label": "Weiter eingrenzen" });
      [["welle", "3", "Welle 3"], ["welle", "C", "Welle C"], ["status", "bestaetigt", "Bestätigt"]].forEach(function (o) {
        var p = {}; p[o[0]] = o[1]; var n = count(Object.assign({}, s, p));
        if (s[o[0]] === o[1]) shown[o[0]] = 1;
        if (n) sub.append(chip(o[2] + " · " + n, null, M.buildHash(M.withChip(s, o[0], o[1])), s[o[0]] === o[1]));
      });
      rows.push(sub);
    }
    var extra = ["welle", "richtung", "status", "rolle"].filter(function (k) { return s[k] && !shown[k]; });
    if (extra.length) rows[0].append.apply(rows[0], extra.map(function (k) { var x = {}; x[k] = s[k]; return chip(M.filterTitle(x) + " ×", null, M.buildHash(M.withChip(s, k, s[k])), true); }));
    return rows;
  }

  /* „Wellen in 3 Minuten“ (elliott/about.js) lädt erst beim Antippen. */
  function openAbout() {
    if (global.VUElliottAbout) return global.VUElliottAbout();
    var sc = document.createElement("script");
    sc.src = "/elliott/about.js?v=ak2-1"; sc.onload = function () { if (global.VUElliottAbout) global.VUElliottAbout(); };
    document.head.append(sc);
  }
  var form = null, closeSearch = function () {}, formFocusOut = null;
  document.addEventListener("click", function (ev) { if (form && !form.contains(ev.target)) closeSearch(); });
  function buildSearch(initialQ, autofocus) {
    var input = el("input", { id: "el-q", class: "el-input", type: "search", placeholder: "Aktie suchen …", autocomplete: "off", autocapitalize: "off", spellcheck: "false", role: "combobox", "aria-expanded": "false", "aria-controls": "el-results", "aria-autocomplete": "list", "aria-label": "Aktie suchen", value: initialQ || "" });
    var list = el("ul", { id: "el-results", class: "el-results", role: "listbox", hidden: true });
    var live = el("p", { class: "el-sr", role: "status", "aria-live": "polite" });
    var active = -1, hits = [];
    function close() { list.hidden = true; input.setAttribute("aria-expanded", "false"); active = -1; input.removeAttribute("aria-activedescendant"); }
    function mark(i) {
      active = i;
      [].forEach.call(list.children, function (li, k) { li.classList.toggle("is-active", k === i); li.setAttribute("aria-selected", String(k === i)); });
      if (i >= 0) input.setAttribute("aria-activedescendant", "el-hit-" + i); else input.removeAttribute("aria-activedescendant");
    }
    function paint(q) {
      list.replaceChildren();
      if (!q) { close(); return; }
      var byT = state.home ? M.cardsByTicker(state.home) : {};
      if (!hits.length) {
        var e = M.emptyState(state.home, {}, q);
        list.append(el("li", { class: "el-hit-none", role: "presentation" }, [el("b", { text: e.title }), el("span", { text: e.text })]));
        live.textContent = e.title;
      } else {
        hits.forEach(function (h, i) {
          var cards = byT[h.s];
          list.append(el("li", { id: "el-hit-" + i, role: "option", "aria-selected": "false", class: "el-hit" }, [
            el("a", { href: M.detailHref(h.id || h.s), tabindex: "-1" }, [el("b", { text: h.n || h.s }), el("span", { class: "el-hit-t", text: h.s }), el("span", { class: "el-hit-h" + (cards ? " has" : ""), text: M.searchHint(cards) })])
          ]));
        });
        live.textContent = hits.length + (hits.length === 1 ? " Treffer" : " Treffer");
      }
      list.hidden = false; input.setAttribute("aria-expanded", "true");
    }
    var seq = 0;
    function run() {
      var q = input.value.trim(), mine = ++seq;
      if (!q) { hits = []; paint(""); return; }
      loadNames().then(function (names) { if (mine !== seq) return; hits = M.searchEntries(names, q, 8); paint(q); })
        .catch(function () {
          if (mine !== seq) return;
          hits = []; list.replaceChildren(el("li", { class: "el-hit-none", role: "presentation" }, [el("b", { text: "Suche gerade nicht verfügbar" }), el("span", { text: "Die Aktienliste konnte nicht geladen werden. Du kannst ein Kürzel direkt öffnen: Enter." })]));
          list.hidden = false; input.setAttribute("aria-expanded", "true");
        });
    }
    input.addEventListener("input", run);
    formFocusOut = function (ev) { if (form && !form.contains(ev.relatedTarget)) close(); };
    input.addEventListener("focus", function () { loadNames().catch(function () { /* beim Tippen erneut */ }); if (input.value.trim()) run(); });
    input.addEventListener("keydown", function (ev) {
      if (ev.key === "ArrowDown") { ev.preventDefault(); if (!list.hidden && hits.length) mark((active + 1) % hits.length); }
      else if (ev.key === "ArrowUp") { ev.preventDefault(); if (!list.hidden && hits.length) mark((active - 1 + hits.length) % hits.length); }
      else if (ev.key === "Escape") { if (!list.hidden) { ev.preventDefault(); close(); } }
      else if (ev.key === "Enter") {
        ev.preventDefault();
        var pick = hits[active >= 0 ? active : 0], raw = input.value.trim().toUpperCase();
        var known = !pick && state.names ? state.names.filter(function (e) { return String(e.s).toUpperCase() === raw; })[0] : null;
        if (pick || (known && known.id)) global.location.hash = (pick || known).id ? "#/EUROPE/" + encodeURIComponent((pick || known).id) : "#/" + encodeURIComponent(pick.s);
        else if (/^[A-Z0-9.-]{1,12}$/.test(raw) && (!state.names || known)) global.location.hash = "#/" + encodeURIComponent(raw);   // Namensliste nicht geladen: Kuerzel direkt oeffnen; geladen: nur bekannte Kuerzel
      }
    });
    closeSearch = close;
    form = el("form", { class: "el-search", role: "search", onsubmit: function (e) { e.preventDefault(); } }, [
      el("label", { class: "el-sr", for: "el-q", text: "Aktie suchen" }), input,
      el("button", { class: "el-clear", type: "button", "aria-label": "Eingabe löschen", text: "×", onclick: function () { input.value = ""; hits = []; paint(""); input.focus(); } }),
      list, live
    ]);
    form.addEventListener("focusout", formFocusOut);
    if (autofocus) global.requestAnimationFrame(function () { input.focus(); });
    if (initialQ) run();
    return form;
  }
  var de = document.documentElement;
  document.addEventListener("keydown", function (ev) { if (ev.key === "Tab") de.setAttribute("data-kbd", ""); });
  document.addEventListener("pointerdown", function () { de.removeAttribute("data-kbd"); });
  document.addEventListener("keydown", function (ev) {
    if (state.view !== "home" || ev.key !== "/" || ev.ctrlKey || ev.metaKey || ev.altKey) return;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || "")) return;
    var i = document.getElementById("el-q"); if (i) { ev.preventDefault(); i.focus(); }
  });

  function artOf() { var h = String(global.location.hash), i = h.indexOf("?"); var a = i >= 0 ? new URLSearchParams(h.slice(i + 1)).get("art") : null; return ART[a] ? a : null; }
  function head(title, lead, kids) {
    return el("header", { class: "el-hero" }, [kids || null, el("h1", { class: "vu-lt el-title", text: title }), lead ? el("p", { class: "vu-lead el-lead", text: lead }) : null]);
  }
  /* Start (Konzept EHV, EX02): Frage, ein Satz, wie selten Wellen zaehlbar sind, die zaehlbaren Aktien. */
  function weekday(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || ""); if (!m) return "";
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    return ["So.", "Mo.", "Di.", "Mi.", "Do.", "Fr.", "Sa."][d.getUTCDay()] + " " + m[3] + "." + m[2] + ".";
  }
  function asOfOf(home) { var a = M.applicableOf(home); return (a && a.asOf) || (home && home.dataAsOf) || null; }
  /* Suche (#/?suche=1): Frage als Titel, das Suchfeld. */
  function hero(s) {
    var out = [head("Wo lassen sich Wellen zählen?", "Elliott ist ein experimentelles Strukturmodell. Jede Aktie bekommt die beste regelkonforme Wellen-Lesart mit Klarheit A bis D; klar zählbar ist nur ein kleiner Teil.", el("p", { class: "el-tag" }, [el("span", { class: "vu-ltag", text: "Elliott" })])), buildSearch(s.q, s.suche)];
    out.push(el("p", { class: "el-suche-hint" }, ["Name oder Kürzel eingeben – jede abgedeckte Aktie öffnet ihr Elliott-Bild. ", el("a", { href: "#/", text: "Zur Übersicht" })]));
    return out;
  }
  function countList(rows) { return el("ul", { class: "el-clist vu-box", role: "list" }, rows.map(function (r) {
    var d = M.dirOf(r), inv = M.invalidLine(r);
    return el("li", {}, [el("a", { class: "el-cr el-hit", href: M.detailHref(r.t), "data-vu-stock": vs(r), "data-vu-stock-name": vs(r) ? M.shortName(r.n, r.t) : null, dataset: { symbol: r.t }, "aria-label": [r.n + " (" + lab(r) + ")", M.countLine(r), DIRW[d] || "Richtung offen", inv].filter(Boolean).join(", ") }, [
      frag(U.logo(lab(r))), el("span", { class: "el-cr-t" }, [el("b", { text: M.shortName(r.n, lab(r)), title: r.n }), el("span", { text: M.countLine(r) })]),
      el("span", { class: "el-cr-r" }, [frag(d === "up" ? U.verdict("strong", "nach oben") : d === "down" ? U.verdict("weak", "nach unten") : U.verdict("none", "Richtung offen")), inv ? el("small", { class: "el-cr-inv num", text: inv }) : null])])]);
  })); }
  var INV_HELP = "Ungültig: Schließt die Woche jenseits dieser Marke, gilt die Zählung nicht mehr. Eine Lesart ist keine Vorhersage und kein Kursziel.";
  var EXP_LINE = "Experimentell. Eine Projektion ist keine Wahrscheinlichkeit. Keine Anlageempfehlung.";
  var DIRW = { up: "nach oben", down: "nach unten" }, DIR = { UP: "aufwärts", DOWN: "abwärts" }, NOTE = { text: "" };
  function noCountBox(a) {
    return el("p", { class: "el-gap", role: "status", text: a ? "Heute ist bei keiner Aktie eine Wellenzählung anwendbar (Wellen-Index, Stand " + M.dateDe(a.asOf) + "). Das kommt vor: die Engine enthält sich, wenn keine Zählung verlässlich ist." :
      "Die Liste der zählbaren Aktien fehlt im aktuellen Datenstand (Stand " + M.dateDe(state.home && state.home.dataAsOf) + "). Die Suche oben öffnet jede Aktie direkt." });
  }
  function kindNav(by, kinds, href, cls) {
    return el("nav", { class: cls, "aria-label": "Arten der Änderung" }, kinds.map(function (k) { var a = el("a", { class: "el-tile", href: href(k) }); a.append(frag(U.tile(KIND[k][0], String(by[k].length), KIND[k][1]))); return a; }));
  }

  /* ------------------------------------------------ App-Konzept 2, Elliott-Start (Owner 16.11.2026: „genau in diesem gleichen Design
     des Prototyps“). Der Prototyp hat keinen Elliott-Bildschirm; der Start besteht aus seinen Bausteinen (#technical, #quant, #supertrader):
     Reiter im Inhalt · Kopfkachel · Schiene „Heute neu“ · Kacheln „Was sich geändert hat“ · Wellenlagen mit Schema · Schiene „Zählbar heute“
     · Suche · Lernen · „Weiter“-Karte · „Daten & Hinweise“. Jede Zahl aus elliott-home.json, Tagesbewegung aus published-close.js. */
  var TABS = [["Heute", ""], ["Wellenlagen", "ek-lagen"], ["Zählbar", M.ZAEHLBAR_HASH], ["Neu", "#/?neu=1"], ["Suche", "#/?suche=1"], 0, ["Aufwärts", "#/?richtung=auf"], ["Abwärts", "#/?richtung=ab"]];
  function tabsMode(on) { var h = document.documentElement; if (on) h.setAttribute("data-vu-tabs", "inhalt"); else if (h.getAttribute("data-vu-tabs") === "inhalt") h.removeAttribute("data-vu-tabs"); }
  function tabs() {
    var nav = el("nav", { class: "ek-tabs", "aria-label": "Elliott-Bereiche" });
    TABS.forEach(function (t, i) {
      if (!t) return nav.append(el("span", { class: "ek-tabs-sep", "aria-hidden": "true" }));
      if (t[1].charAt(0) === "#") return nav.append(el("a", { class: "ek-tab", href: t[1], text: t[0] }));
      /* Heute und Wellenlagen springen auf dieser Seite (Prototyp data-tabg); die Adresse bleibt. */
      var b = el("button", { type: "button", class: "ek-tab" + (i ? "" : " is-on"), "aria-current": i ? null : "true", text: t[0], onclick: function () {
        [].forEach.call(nav.querySelectorAll("button.ek-tab"), function (x) { x.classList.toggle("is-on", x === b); if (x === b) x.setAttribute("aria-current", "true"); else x.removeAttribute("aria-current"); });
        var g = t[1] && document.getElementById(t[1]);
        global.scrollTo({ top: g ? Math.max(0, g.getBoundingClientRect().top + global.scrollY - nav.getBoundingClientRect().bottom + 4) : 0, behavior: "smooth" });
      } });
      nav.append(b);
    });
    return nav;
  }
  function sh(title, href, more, id) { return el("div", { class: "ek-sh", id: id || null }, [el("h2", { text: title }), href ? el("a", { class: "ek-more", href: href }, [more, " ›"]) : null]); }
  /* Fenster (Prototyp .sheet) aus Knoten; ein offenes desselben Namens wird ersetzt. */
  function pop(id, title, kids) {
    var old = document.getElementById(id); if (old) old.remove();
    var n = frag(U.sheet(id, title, "")).firstChild; n.classList.add("ek-pop");
    var body = n.querySelector(".vu-sheet-body"); kids.forEach(function (k) { if (k) body.append(k); });
    body.append(el("button", { class: "vu-btn vu-btn--block ek-ok", type: "button", text: "Verstanden", onclick: function () { U.closeSheet(n); } }));
    document.body.append(n); U.openSheet(n);
    return n;
  }
  /* Kopfkachel (Prototyp #technical): Frage als Dachzeile (h1), zählbare Aktien als große Zahl, Anteil daneben, Richtung als geteilter Balken. */
  function kopf() {
    var home = state.home, a = M.applicableOf(home), asOf = asOfOf(home);
    var tile = el("section", { class: "ek-tile ek-kopf", "aria-label": "Heute anwendbar" }, [el("div", { class: "ek-kopf-h" }, [el("h1", { class: "el-title ek-eb" }, ["Elliott-Wellen", a ? " · " + a.n.toLocaleString("de-DE") + " Aktien" : ""]), el("span", { class: "ek-pill ek-pill--ol", text: "Experimentell" })])]);
    if (!a) tile.append(el("p", { class: "ek-sm ek-sec ek-lead", text: "Elliott ist ein experimentelles Strukturmodell. Jede Aktie bekommt die beste regelkonforme Wellen-Lesart mit Klarheit A bis D; klar zählbar ist nur ein kleiner Teil." }), state.status === "ready" ? noCountBox(a) : null);
    var up = 0, dn = 0;
    if (a) {
      up = a.rows.filter(function (r) { return M.dirOf(r) === "up"; }).length; dn = a.rows.filter(function (r) { return M.dirOf(r) === "down"; }).length;
      var open = a.rows.length === a.count ? a.count - up - dn : null, w = function (x) { return (x / a.count * 100).toFixed(1) + "%"; };
      /* Elliott-Neustart (Owner 22.11.2026): jede Aktie mit Lesart zählt; die Klarheit A–C ist die Auswahl darunter, kein Anteil „aller Aktien“. */
      var counted = typeof a.counted === "number" ? a.counted : null;
      tile.append(el("div", { class: "ek-kopf-n" }, [el("div", { class: "ek-f1" }, [el("span", { class: "ek-num ek-lc ek-big", text: (counted !== null ? counted : a.count).toLocaleString("de-DE") }), el("b", { text: counted !== null ? "Aktien mit Wellen-Lesart" : "zählbar heute" })]),
        counted !== null ? el("div", { class: "ek-f1" }, [el("span", { class: "ek-num ek-big", text: a.count.toLocaleString("de-DE") }), el("b", { class: "ek-mut", text: "mit klarer Struktur (A–C)" })]) : null]));
      if (open !== null && a.count) tile.append(el("div", { class: "ek-seg2", "aria-hidden": "true" }, [el("i", { class: "is-up", style: "width:" + w(up) }), open ? el("i", { class: "is-mid", style: "width:" + w(open) }) : null, el("i", { class: "is-dn", style: "width:" + w(dn) })]),
        el("p", { class: "ek-kopf-l ek-xs ek-b7" }, [el("span", { text: "▲ " + up + " nach oben" }), open ? el("span", { class: "ek-mut", text: "◆ " + open + " offen" }) : null, el("span", { text: "▼ " + dn + " nach unten" })]));
    }
    tile.append(el("button", { type: "button", class: "ek-cover", "aria-haspopup": "dialog", "aria-label": (a ? a.count + " von " + a.n + " Aktien zählbar, " + up + " nach oben, " + dn + " nach unten. " : "") + "Erklärung öffnen", onclick: function () {
      pop("ek-kopf-pop", "Wo lassen sich Wellen zählen?", [el("p", { class: "el-tag" }, [el("span", { class: "vu-ltag", text: "Elliott" }), frag(U.pro()), asOf ? el("span", { class: "vu-ltag", text: "Wochencharts " + weekday(asOf) }) : null]),
        el("p", { class: "el-sheet-p", text: "Elliott ist ein experimentelles Strukturmodell. Jede Aktie bekommt die beste regelkonforme Wellen-Lesart mit Klarheit A bis D; klar zählbar ist nur ein kleiner Teil." }),
        a ? el("p", { class: "el-sheet-p", text: (typeof a.counted === "number" ? "Eine Wellen-Lesart haben " + a.counted.toLocaleString("de-DE") + " von " + a.n.toLocaleString("de-DE") + " Aktien. " : "") + "Klare Struktur (Klarheit A–C, Stammaktien ab 5 $): " + a.count.toLocaleString("de-DE") + ", davon sehr klar: " + a.high + ". Alle anderen Lesarten tragen Klarheit D: der Chart lässt mehrere Zählungen zu." }) : null,
        frag(U.help(INV_HELP)), global.VUInfo ? global.VUInfo.node("elliott") : null, el("p", { class: "vu-mu vu-xs el-exp", text: EXP_LINE }),
        el("button", { class: "vu-btn vu-btn--line vu-btn--block ek-ok", type: "button", text: "Wellen in 3 Minuten", onclick: function () { var p = document.getElementById("ek-kopf-pop"); if (p) U.closeSheet(p); openAbout(); } })]);
    } }));
    return tile;
  }
  /* Tagesbewegung (Pille) und Kursverlauf einer Aktie, beide erst geladen, wenn die Kachel sichtbar wird (spark.js). */
  /* Europaeische Aktien (Owner 21.12.2026) stehen gemischt zwischen US-Aktien: Anzeige mit ihrem Boersenkuerzel (SAP.DE), Ziel ist die
     Aktienseite bzw. ihr Elliott-Bild; die Aktien-Vorschau des Rahmens (data-vu-stock) kennt nur US-Kuerzel und bleibt ihnen vorbehalten. */
  function lab(x) { return (x && x.d) || (x && x.t) || ""; }
  function vs(x) { return x && !M.isEuropeId(x.t) ? x.t : null; }
  function moveOf(t) { var n = el("span", { class: "ek-chg", dataset: { t: t } }); if (global.VUElliottSpark && global.VUElliottSpark.move) global.VUElliottSpark.move(n); return n; }
  function invOf(c) { return c.inv && c.inv.p > 0 ? "ungültig " + (c.inv.dir === "above" ? "über " : "unter ") + U.money(c.inv.p, c.cur) : null; }
  function lageOf(c) { return (c.wave ? "Welle " + c.wave : TYPE_SHORT[c.type] || "Lesart") + " " + (c.dir === "UP" ? "aufwärts" : "abwärts"); }
  /* Karte „Heute neu“ (Prototyp #technical „Heute neu im Chart“): Logo, Name, Art der Änderung, Kursverlauf, Tagesbewegung. Ein Tipp
     öffnet die Aktien-Vorschau des Rahmens (data-vu-stock); sie führt mit „Elliott“ auf die Lesart. */
  function newTile(c) {
    var name = M.shortName(c.n, lab(c)), inv = invOf(c);
    return el("a", { class: "ek-tile ek-tap ek-nc", role: "listitem", href: "/aktie/#/" + encodeURIComponent(lab(c)), "data-vu-stock": vs(c), "data-vu-stock-name": vs(c) ? name : null, "aria-label": name + " (" + lab(c) + "): " + KIND[c.chg.k][0] + ", " + lageOf(c) + (inv ? ", " + inv : "") }, [
      el("span", { class: "ek-nc-h" }, [frag(U.logo(lab(c))), el("span", { class: "ek-f1" }, [el("b", { class: "ek-b8", text: name }), el("span", { class: "ek-xs ek-mut", text: KIND[c.chg.k][0] + " · " + (c.wave ? "Welle " + c.wave : TYPE_SHORT[c.type] || "Lesart") })])]),
      sparkOf(c.t, 1), el("span", { class: "ek-nc-f" }, [moveOf(c.t), el("span", { class: "ek-xs ek-b7", text: (c.dir === "UP" ? "▲ " : "▼ ") + DIR[c.dir] })]), inv ? el("span", { class: "ek-xs ek-mut ek-nc-i", text: inv }) : null]);
  }
  /* Karte „Zählbar heute“: ein Tipp öffnet wie „Heute neu“ die Aktien-Vorschau des Rahmens (App-Konzept 2, Owner 16.11.2026: jeder Tipp
     auf eine Aktie); das Ziel bleibt das Elliott-Bild der Aktie (/elliott/#/<T>) für Strg/Cmd-Klick und Aktien ohne Vorschau. */
  function countTile(r) {
    var d = M.dirOf(r), inv = M.invalidLine(r), name = M.shortName(r.n, lab(r)), g = inv ? M.gapOfRow(r) : null;
    return el("a", { class: "el-cr ek-tile ek-tap ek-nc", role: "listitem", href: M.detailHref(r.t), "data-vu-stock": vs(r), "data-vu-stock-name": vs(r) ? name : null, dataset: { symbol: r.t }, "aria-label": [r.n + " (" + lab(r) + ")", M.countLine(r), DIRW[d] || "Richtung offen", inv, g ? g.short : null].filter(Boolean).join(", ") }, [
      el("span", { class: "ek-nc-h" }, [frag(U.logo(lab(r))), el("span", { class: "ek-f1" }, [el("b", { class: "ek-b8", text: name, title: r.n }), el("span", { class: "ek-xs ek-mut", text: M.countLine(r) })])]),
      sparkOf(r.t, 1), el("span", { class: "ek-nc-f" }, [moveOf(r.t), el("span", { class: "ek-xs ek-b7", text: (d === "up" ? "▲ " : d === "down" ? "▼ " : "◆ ") + (DIRW[d] || "Richtung offen") })]), inv ? el("span", { class: "ek-xs ek-mut ek-nc-i", text: inv }) : null,
      g ? gapBar(g) : null, g ? el("span", { class: "ek-xs ek-mut ek-nc-i ek-gap-t", text: g.short }) : null]);
  }
  /* Kurs gegen Ungültig-Marke (wie im Elliott-Bild, klein): Wochenschluss und Marke aus der Zeile des Wellen-Index, nichts nachgeladen.
     Fehlt eine Zahl, entsteht kein Balken (M.gapOfRow liefert null). */
  function gapBar(g) {
    return el("span", { class: "ek-gap is-" + g.side, style: "--p:" + (g.pos * 100).toFixed(1), "aria-hidden": "true" }, [el("span", { class: "ek-gap-tr" }, [el("i", { class: "ek-gap-fill" })]), el("i", { class: "ek-gap-mk" }), el("i", { class: "ek-gap-dot" })]);
  }
  /* Wellenlagen (Prototyp #technical „Muster im Markt“): je Lage ein Schema (keine echten Kurse), Zahl der Lesarten, Richtung als Pille.
     Punkte im Feld 122 × 56 für „aufwärts“; „abwärts“ ist dasselbe Bild gespiegelt. Der zuletzt laufende Abschnitt ist hervorgehoben. */
  var LAGE = { "3": [[4, 48, ""], [30, 26, "1"], [46, 38, "2"], [96, 6, "3"]], "5": [[4, 50, ""], [22, 36, "1"], [30, 42, "2"], [62, 14, "3"], [74, 24, "4"], [108, 4, "5"]],
    C: [[4, 6, ""], [34, 50, ""], [58, 28, "A"], [74, 40, "B"], [112, 10, "C"]], all: [[4, 50, ""], [28, 32, ""], [42, 40, ""], [72, 18, ""], [84, 26, ""], [116, 6, ""]] };
  function schema(key, up) {
    var p = LAGE[key].map(function (q) { return [q[0], up ? q[1] : 56 - q[1], q[2]]; }), n = p.length, line = function (a) { return "M" + a.map(function (q) { return q[0] + " " + q[1]; }).join(" L"); };
    var lab = p.map(function (q, i) {
      if (!q[2]) return "";
      var x = q[0], y = q[1] < p[i - 1][1] ? q[1] - 4 : q[1] + 11;
      if (y < 8 || y > 55) { x += x > 100 ? -9 : 9; y = q[1] + 4; }
      return '<text x="' + x + '" y="' + y + '" text-anchor="middle">' + q[2] + "</text>";
    }).join("");
    return '<svg class="ek-form-ic" width="122" height="56" viewBox="0 0 122 56" aria-hidden="true" focusable="false">' + (key === "all" ? '<path class="is-on" d="' + line(p) + '"/>' :
      '<path d="' + line(p.slice(0, n - 1)) + '"/><path class="is-on" d="' + line(p.slice(n - 2)) + '"/>' + lab) + "</svg>";
  }
  function lagen() {
    var out = [];
    ["3", "5", "C", "all"].forEach(function (w) {
      [["auf", 1], ["ab", 0]].forEach(function (d) {
        var f = w === "all" ? { richtung: d[0] } : { welle: w, richtung: d[0] }, n = count(f), name = w === "all" ? "Alle Lesarten" : "Welle " + w;
        if (n) out.push(el("a", { class: "ek-tile ek-tap ek-form" + (d[1] ? " is-up" : ""), role: "listitem", href: M.buildHash(f), "aria-label": name + " " + (d[1] ? "aufwärts" : "abwärts") + ": " + n + (n === 1 ? " Lesart" : " Lesarten") + ". Bild: Schema, keine echten Kurse" }, [
          frag(schema(w, d[1])), el("b", { class: "ek-b8 ek-form-n", text: name }), el("span", { class: "ek-form-f", "aria-hidden": "true" }, [el("span", { class: "ek-num", text: n.toLocaleString("de-DE") }), el("span", { class: "ek-pill ek-pill--sm" + (d[1] ? "" : " ek-pill--wh"), text: d[1] ? "▲ auf" : "▼ ab" })])]));
      });
    });
    return out;
  }
  /* Leitmärkte (Elliott-Neustart Schritt 2, Owner 22.11.2026): Indizes über ETFs, Krypto, Edelmetalle, Energie – je Markt Lesart, Klarheit A–D und Ungültig-Marke. */
  var GRADE_TXT = { A: "Klarheit A", B: "Klarheit B", C: "Klarheit C", D: "Klarheit D" };
  function marketTile(r) {
    var d = M.dirOf(r), inv = M.invalidLine(r);
    return el("a", { class: "el-cr ek-tile ek-tap ek-nc ek-mk", role: "listitem", href: M.detailHref(r.t), dataset: { symbol: r.t }, "aria-label": [r.n, r.via, M.countLine(r), GRADE_TXT[r.grade], DIRW[d] || "Richtung offen", inv].filter(Boolean).join(", ") }, [
      el("span", { class: "ek-nc-h" }, [el("span", { class: "ek-f1" }, [el("b", { class: "ek-b8", text: r.n }), el("span", { class: "ek-xs ek-mut", text: M.countLine(r) })]), el("span", { class: "ek-pill ek-pill--sm" + (r.grade === "D" ? " ek-pill--wh" : ""), text: GRADE_TXT[r.grade] || "–" })]),
      el("span", { class: "ek-nc-f" }, [el("span", { class: "ek-xs ek-b7", text: (d === "up" ? "▲ " : d === "down" ? "▼ " : "◆ ") + (DIRW[d] || "Richtung offen") })]), inv ? el("span", { class: "ek-xs ek-mut ek-nc-i", text: inv }) : null,
      el("span", { class: "ek-xs ek-mut ek-nc-i", text: r.via })]);
  }
  /* Regionsfilter (Owner 21.12.2026): nur eine Option, Standard „Alle“ (alle Regionen gemischt). Er bleibt beim Wechsel der Liste erhalten. */
  function rgh(h) { return state.rg ? h + (h.indexOf("?") >= 0 ? "&" : "?") + "region=" + state.rg : h; }
  function regionChips() {
    var cur = global.location.hash;
    return el("div", { class: "vu-chips el-chips el-regions", role: "group", "aria-label": "Region filtern" }, M.REGIONS.map(function (r) { return chip(r[1], null, M.withRegion(cur, r[0]), (state.rg || null) === r[0]); }));
  }
  function startBody(host) {
    var mk = M.marketsOf(state.home);
    host.append(regionChips());
    if (global.VUElliottRadar) global.VUElliottRadar(host, { M: M, el: el, sh: sh, home: state.home });
    if (mk) host.append(sh("Märkte"), el("p", { class: "ek-sub ek-sm ek-mut", text: "Indizes über ETFs, Krypto, Edelmetalle und Energie. Wochenschluss, gleiche Analyse wie bei Aktien." }), el("div", { class: "ek-rail", role: "list", "aria-label": "Märkte" }, mk.map(marketTile)));
    var a = M.applicableOf(state.home), neu = M.filterCards(state.home.cards, { neu: true }), by = {}, seen = {};
    neu.forEach(function (c) { (by[c.chg.k] = by[c.chg.k] || []).push(c); });
    var fresh = [];
    PRIO.forEach(function (k) { (by[k] || []).forEach(function (c) { if (!seen[c.t] && fresh.length < 8) { seen[c.t] = 1; fresh.push(c); } }); });
    if (fresh.length) host.append(sh("Heute neu", rgh("#/?neu=1"), "Alle " + neu.length), el("div", { class: "ek-rail", role: "list", "aria-label": "Heute neu" }, fresh.map(newTile)),
      sh("Was sich geändert hat"), el("div", { class: "ek-rail", role: "list", "aria-label": "Arten der Änderung" }, PRIO.filter(function (k) { return by[k]; }).map(function (k) {
        return el("a", { class: "ek-tile ek-tap ek-stat", role: "listitem", href: rgh("#/?neu=1&art=" + KIND[k][2]) }, [el("span", { class: "ek-num ek-lc", text: String(by[k].length) }), el("b", { class: "ek-xs", text: KIND[k][0] }), el("span", { class: "ek-xs ek-mut", text: KIND[k][1] })]); })));
    var lg = lagen();
    if (lg.length) host.append(sh("Wellenlagen", null, null, "ek-lagen"), el("p", { class: "ek-sub ek-sm ek-mut", text: "Bilder: Schema je Lage, keine echten Kurse." }), el("div", { class: "ek-rail", role: "list", "aria-label": "Wellenlagen" }, lg));
    host.append(sh("Klar zählbar", a && a.count ? rgh(M.ZAEHLBAR_HASH) : null, a ? "Alle " + a.count : null), el("p", { class: "ek-sub ek-sm ek-mut", text: "Ungültig: Schließt die Woche jenseits der Marke, gilt die Zählung nicht mehr." }),
      !a || !a.rows.length ? noCountBox(a) : el("div", { class: "ek-rail", role: "list", "aria-label": "Klar zählbar" }, a.rows.slice(0, 8).map(countTile)));
    host.append(el("div", { class: "ek-find" }, [buildSearch("", false)]), sh("Lernen"),
      el("button", { class: "ek-tile ek-tap ek-row1 el-about", type: "button", "aria-haspopup": "dialog", onclick: openAbout }, [el("span", { class: "vu-hud", style: "--vu-hud:40px" }, [frag(U.glyph("book", 20))]),
        el("span", { class: "ek-f1" }, [el("b", { class: "ek-b8", text: "Wellen in 3 Minuten" }), el("span", { class: "ek-xs ek-mut", text: "Impuls, Korrektur, warum Zählungen oft wechseln" })]), frag(U.glyph("next", 18))]),
      M.bilanzOf(state.home) ? el("a", { class: "ek-tile ek-tap ek-row1", href: "#/?bilanz=1" }, [el("span", { class: "vu-hud", style: "--vu-hud:40px" }, [frag(U.glyph("book", 20))]),
        el("span", { class: "ek-f1" }, [el("b", { class: "ek-b8", text: "Prognose-Tagebuch" }), el("span", { class: "ek-xs ek-mut", text: M.bilanzOf(state.home).events.toLocaleString("de-DE") + " Lesarten eingefroren, Abrechnung ab " + M.dateDe((M.bilanzOf(state.home).horizons[0] || {}).firstEvaluableWeek) })]), frag(U.glyph("next", 18))]) : null,
      el("a", { class: "ek-tile ek-tap ek-gl ek-next", href: "/technical/#/" }, [el("span", { class: "ek-f1" }, [el("span", { class: "ek-eb ek-eb--l", text: "Weiter" }), el("b", { class: "ek-next-t", text: "Technical: Was zeigt der Chart?" })]), el("span", { class: "ek-rnd", "aria-hidden": "true" }, [frag(U.glyph("next", 18))])]),
      el("div", { class: "ek-end" }, [el("button", { type: "button", class: "ek-lk", "aria-haspopup": "dialog", text: "Daten & Hinweise", onclick: function () {
        var N = global.VUNavigation, asOf = asOfOf(state.home);
        NOTE.text = EXP_LINE + " " + INV_HELP + (asOf ? " Wochencharts, Stand " + M.dateDe(asOf) + "." : "");
        if (N && N.openHinweise && N.hinweis) { N.hinweis("ranking"); N.hinweis(NOTE); N.openHinweise(); } else pop("ek-hinweise-pop", "Daten & Hinweise", [el("p", { class: "el-sheet-p", text: NOTE.text })]);
      } })]));
  }
  /* Prognose-Tagebuch (Elliott-Neustart Schritt 4): elliott/bilanz.js lädt erst mit der Adresse #/?bilanz=1. */
  function bilanzView(host) {
    if (global.VUElliottBilanz) { global.VUElliottBilanz(host, { M: M, el: el, head: head, sh: sh, home: state.home }); return; }
    host.append(el("div", { class: "el-skel-row", "aria-hidden": "true" }));
    if (document.querySelector('script[src^="/elliott/bilanz.js"]')) return;
    var sc = document.createElement("script"); sc.src = "/elliott/bilanz.js?v=ek4-1"; sc.onload = function () { render(); }; document.head.append(sc);
  }
  function zaehlbarView(host) {
    var a = M.applicableOf(state.home);
    host.append(head("Klar zählbar", a ? a.count + " Stammaktien ab 5 $" + (a.rows.some(function (r) { return r.rg === "EU"; }) ? " (Europa ab 5 €)" : "") + " mit Klarheit A–C, bei denen sich die Wellen laut Engine sauber zählen lassen. Wochencharts, Stand " + M.dateDe(a.asOf) + "." : null));
    host.append(regionChips());
    if (!a || !a.rows.length) { host.append(noCountBox(a)); return; }
    var shown = Math.min(a.rows.length, state.shown);
    host.append(countList(a.rows.slice(0, shown)));
    if (a.rows.length > shown) host.append(el("button", { class: "vu-btn vu-btn--line vu-btn--block el-more", type: "button", text: "Weitere " + Math.min(a.rows.length - shown, LIST) + " laden", onclick: function () { state.shown += LIST; render(); var g = root.querySelectorAll(".el-cr"); if (g[shown]) g[shown].focus(); } }));
    host.append(el("div", { class: "el-inv-help" }, [frag(U.help(INV_HELP + " Reihenfolge: gut anwendbar vor anwendbar, klare Zählung vor unklarer, dann Kürzel."))]));
  }
  function leadFor(s, n, rows) {
    var L = n + (n === 1 ? " Lesart" : " Lesarten");
    if (s.reihe) { var r = (rows || []).filter(function (x) { return x.id === s.reihe; })[0]; return L + (r ? ". " + r.rule : ""); }
    if (s.welle === "3") return L + ", in denen gerade die stärkste Welle laufen könnte.";
    if (s.welle) return L + ", in denen eine Welle " + s.welle + " laufen könnte.";
    if (s.richtung) return L + ", die " + (s.richtung === "auf" ? "steigende" : "fallende") + " Kurse beschreiben.";
    return L + " in dieser Auswahl.";
  }
  function ordered(s, cards) {
    var r = s.welle && !s.reihe ? (state.home.rows || []).filter(function (x) { return x.id === "wave" + s.welle; })[0] : null, pos = {};
    if (!r) return cards;
    r.ids.forEach(function (id, i) { pos[id] = i; });
    return cards.map(function (c, i) { return { c: c, k: pos[c.id] !== undefined ? pos[c.id] : 1e6 + i }; }).sort(function (a, b) { return a.k - b.k; }).map(function (x) { return x.c; });
  }
  function more(host, total, shown) {
    if (total > shown) host.append(el("button", { class: "vu-btn vu-btn--line vu-btn--block el-more", type: "button", text: "Weitere " + Math.min(total - shown, LIST) + " laden", onclick: function () { state.shown += LIST; render(); var g = root.querySelectorAll(".el-grid .el-card"); if (g[shown]) g[shown].focus(); } }));
  }
  function newsView(host, s) {
    var art = artOf(), base = M.filterCards(state.home.cards, s), by = {};
    base.forEach(function (c) { (by[c.chg.k] = by[c.chg.k] || []).push(c); });
    var dates = {}; base.forEach(function (c) { dates[c.chg.d] = 1; });
    host.append(head("Neu und verändert", "Was sich " + (Object.keys(dates).length === 1 ? "am letzten Handelstag" : "in den letzten " + (Object.keys(dates).length || 2) + " Handelstagen") + " getan hat."));
    var kinds = PRIO.filter(function (k) { return by[k]; }).sort(function (a, b) { return ["NEW", "CONFIRMED", "REVISED", "ZONE", "ROLE"].indexOf(a) - ["NEW", "CONFIRMED", "REVISED", "ZONE", "ROLE"].indexOf(b); });
    var hrefArt = function (k) { return M.buildHash(s) + (k ? "&art=" + KIND[k][2] : ""); };
    host.append(kindNav(by, kinds, hrefArt, "vu-grid el-tiles"));
    var row = el("div", { class: "vu-chips el-chips", role: "group", "aria-label": "Art der Änderung" }, [chip("Alle", base.length, hrefArt(null), !art)]);
    kinds.forEach(function (k) { row.append(chip(k === "NEW" ? "Neu" : KIND[k][0], by[k].length, hrefArt(k), art === KIND[k][2])); });
    host.append(row);
    if (!base.length) { host.append(emptyBox(M.emptyState(state.home, s, null, 0) || { title: "Keine Änderung", text: "In den letzten Handelstagen hat sich keine Lesart geändert." })); return; }
    var groups = [], ds = Object.keys(dates).sort().reverse();
    PRIO.forEach(function (k) {
      if (!by[k] || (art && ART[art] !== k)) return;
      if (!art) return groups.push([k, by[k][0].chg.d, by[k].filter(function (c) { return c.chg.d === by[k][0].chg.d; }).slice(0, 3)]);
      ds.forEach(function (d) { var cs = by[k].filter(function (c) { return c.chg.d === d; }); if (cs.length) groups.push([k, d, cs]); });
    });
    groups.forEach(function (g) {
      var all = by[g[0]].length;
      host.append(el("section", { class: "el-row", dataset: { row: "chg-" + g[0] } }, [sect(KIND[g[0]][0] + " · " + M.dateDe(g[1]).slice(0, 6), !art && all > 3 ? hrefArt(g[0]) : null, "Alle " + all), list(g[2], false, "el-grid")]));
    });
    host.append(frag(U.help("Zone erreicht: Der Kurs ist in den Bereich gelaufen, den die Lesart beschrieben hat. Danach kann sie enden.")));
    /* Z4: echte Schalter im Konto, zugestellt nur über die App (konto/push-settings.js, erst hier geladen).
       Elliott-Lesarten sind noch keine Ereignisart: der Schalter bleibt gesperrt und sagt es. */
    var bell = el("div", { class: "vu-box vu-box--lime", style: "margin-top:12px" }, [el("b", { text: "Bei Änderungen an meinen Aktien melden" }), el("p", { class: "vu-xs", text: "Benachrichtigungen kommen über die App." })]);
    host.append(bell);
    var pp = global.__vuPushP || (global.__vuPushP = global.VUPush ? Promise.resolve() : new Promise(function (done) {
      var s = document.createElement("script"); s.src = "/konto/push-settings.js"; s.onload = s.onerror = function () { done(); }; document.head.appendChild(s); }));
    pp.then(function () { if (global.VUPush) global.VUPush.mount(bell, { keys: ["ELLIOTT_CHANGE"], more: true }); });
  }

  function content(s) {
    var home = state.home, host = el("div", { class: "el-content", id: "el-content" });
    if (state.status === "loading" || state.status === "idle") { host.append(el("div", { class: "el-skel-row", "aria-hidden": "true" }), el("p", { class: "el-sr", role: "status", text: "Elliott wird geladen …" })); return host; }
    if (state.status === "error") {
      /* Leerzustand (Konzept EHV, Entscheidung 5): ein Satz mit Grund und Stand, kein grauer Kasten. */
      host.append(el("p", { class: "el-gap el-load-fail", role: "alert" }, [failText(), " ",
        el("button", { class: "el-link", type: "button", text: "Erneut versuchen", onclick: function () { state.status = "idle"; ensureHome(); render(); } })]));
      return host;
    }
    if (s.bilanz && !s.suche) { bilanzView(host); return host; }
    if (s.zaehlbar && !s.suche) { zaehlbarView(host); host.append(el("p", { class: "vu-mu vu-xs el-exp", text: EXP_LINE })); return host; }
    if (s.neu && !s.reihe) { newsView(host, s); host.append(note(EXP)); return host; }
    if (!M.isFiltered(s)) { startBody(host); return host; }
    var list0 = ordered(s, M.filterCards(home.cards, s, home.rows));
    host.append(head(M.filterTitle(s, home.rows), leadFor(s, list0.length, home.rows)), regionChips());
    if (!s.reihe) chips(s).forEach(function (r) { host.append(r); });
    var empty = M.emptyState(home, s, null, list0.length);
    if (empty) { host.append(emptyBox(empty)); return host; }
    {
      if (s.welle) host.append(note("Reihenfolge: bestätigt vor im Aufbau, dann Trend, Rang und relative Stärke. <b>Nie nach Größe der Zone.</b>", "el-order"));
      var shown = Math.min(list0.length, state.shown);
      host.append(list(list0.slice(0, shown), true, "el-grid"));
      more(host, list0.length, shown);
      host.append(frag(U.help(s.welle ? "Motiv-Alternative: eine zweite Zählung, die nach den Regeln ebenfalls passt." : "Hauptlesart: die Zählung, die die Engine bevorzugt. Alternative: eine zweite mögliche Zählung derselben Aktie.")));
      host.append(note(EXP));
    }
    return host;
  }

  var focusHref = null;
  document.addEventListener("click", function (ev) { var a = ev.target.closest && ev.target.closest(".el-chip, .el-tile, .vu-sect a"); focusHref = a ? a.getAttribute("href") : null; });
  function restoreFocus() {
    if (!focusHref) return;
    var target = [].filter.call(root.querySelectorAll(".el-chip, .el-tile, .vu-sect a"), function (a) { return a.getAttribute("href") === focusHref; })[0] || root.querySelector(".el-title, .el-chip.is-on");
    focusHref = null;
    if (target) { if (!target.matches("a,button")) target.setAttribute("tabindex", "-1"); target.focus({ preventScroll: true }); }
  }

  function render() {
    var to = M.redirectOf(global.location.hash);
    if (to) { try { history.replaceState(null, "", global.location.pathname + global.location.search + to); } catch (e) { global.location.replace(to); return; } }
    var s = M.parseHash(global.location.hash);
    if (state.all) state.home = s.ticker ? state.all : M.forRegion(state.all, s.rg);
    state.rg = s.ticker ? null : s.rg || null;
    if (s.ticker) { showDetail(s); return; }
    var returning = state.view === "detail";
    leaveDetail();
    ensureHome();
    var key = M.buildHash(Object.assign({}, s, { suche: false, q: "" })) + "|" + artOf();
    var same = key === state.homeKey && state.rendered && state.status === state.renderedStatus;
    /* Start: Reiter im Inhalt und Kopfkachel (App-Konzept 2); jede andere Ansicht zeigt die Reiterzeile des Rahmens. */
    var start = !M.isFiltered(s) && !s.zaehlbar && !s.bilanz && !s.suche;
    tabsMode(start);
    if (returning && same) {
      document.title = (M.isFiltered(s) ? M.filterTitle(s, state.home && state.home.rows) + " · " : "") + "Elliott · Vision Universe®";
      var y = state.homeScroll; global.requestAnimationFrame(function () { global.scrollTo(0, y); });
      if (global.VUNavigation) global.VUNavigation.dock({});
      return;
    }
    if (key !== state.homeKey) { state.shown = LIST; state.homeKey = key; }
    var searchHadFocus = document.activeElement && document.activeElement.id === "el-q", q = searchHadFocus ? document.activeElement.value : s.q;
    root.setAttribute("aria-busy", "true");
    root.classList.toggle("is-suche", !!s.suche);
    root.classList.toggle("ek", start || !!s.bilanz);
    root.replaceChildren.apply(root, start ? [tabs(), kopf(), content(s)] : ((M.isFiltered(s) || s.zaehlbar || s.bilanz) && !s.suche ? [] : hero(Object.assign({}, s, { q: q }))).concat(s.suche ? [] : [content(s)]));
    if (s.suche) global.scrollTo(0, 0);
    if (searchHadFocus) { var i = document.getElementById("el-q"); if (i) { i.focus(); try { i.setSelectionRange(i.value.length, i.value.length); } catch (e) { /* type=search */ } } }
    restoreFocus();
    root.querySelectorAll(".el-chips .is-on").forEach(function (c) { var p = c.parentNode; if (c.offsetLeft + c.offsetWidth > p.clientWidth) p.scrollLeft = c.offsetLeft - 16; });
    document.title = (s.bilanz ? "Prognose-Tagebuch · " : s.zaehlbar ? "Zählbar · " : M.isFiltered(s) ? M.filterTitle(s, state.home && state.home.rows) + " · " : "") + "Elliott · Vision Universe®";
    root.setAttribute("aria-busy", "false"); root.dataset.ready = state.status === "ready" || state.status === "error" ? "true" : "false"; root.dataset.state = state.status;
    state.rendered = true; state.renderedStatus = state.status;
    if (returning) global.scrollTo(0, 0);
    if (global.VUNavigation) global.VUNavigation.dock({});
  }

  var SCROLL_KEY = "vu-elliott-scroll-v1";
  function rememberScroll() { try { sessionStorage.setItem(SCROLL_KEY, JSON.stringify({ h: global.location.hash, y: Math.round(state.view === "home" ? global.scrollY : state.homeScroll) })); } catch (e) { /* nur dieser Tab */ } }
  function restoreScroll() {
    var nav = performance.getEntriesByType && performance.getEntriesByType("navigation")[0];
    if (!nav || nav.type !== "back_forward") return;
    try {
      var m = JSON.parse(sessionStorage.getItem(SCROLL_KEY) || "null");
      if (!m || m.h !== global.location.hash || !(m.y > 0)) return;
      var t0 = Date.now(), touched = false, stop = function () { touched = true; };
      global.addEventListener("wheel", stop, { once: true, passive: true }); global.addEventListener("touchstart", stop, { once: true, passive: true });
      (function step() {
        if (touched || Date.now() - t0 > 2500) return;
        global.scrollTo(0, m.y);
        if (Math.abs(global.scrollY - m.y) > 2) global.setTimeout(step, 80);
      })();
    } catch (e) { /* ohne Speicher: oben */ }
  }
  global.addEventListener("pagehide", rememberScroll);

  function start() {
    render();
    if (state.view === "home") { var tries = 0, done = function () { if (state.status === "ready") restoreScroll(); else if (state.status !== "error" && ++tries < 50) global.setTimeout(done, 100); }; done(); }
  }
  global.addEventListener("hashchange", function () { if (global.location.pathname.indexOf("/elliott/") === 0) render(); });
  global.VUElliottApp = { state: state, render: render, start: start, loadStack: loadStack };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})(window);
