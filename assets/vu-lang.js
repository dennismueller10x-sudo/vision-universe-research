/* Sprache der Oberfläche, Deutsch oder Englisch (Owner 01./02.01.2027). Die Seiten bleiben deutsch geschrieben; auf Englisch
   übersetzt dieses Skript, was auf dem Bildschirm steht: Texte, aria-label/title/placeholder/alt, Canvas-Schrift, Rückfragen, auch
   in den Shadow Roots des Menüs. Geladen wird es nur auf Englisch, von assets/site-navigation.js.
   Wörterbuch: assets/lang/en.js (gemeinsam, Aktienseite) und je Modul assets/lang/en/<modul>.js, Firmentexte aktie/en/<KÜRZEL>.json.
   Überall { Deutsch: Englisch }. Schlüssel dürfen {x} enthalten (beliebiger Teil), der Wert setzt die Teile der Reihe nach ({x}) oder
   nach Nummer ({2}) ein. "hide" nennt Selektoren, die es auf Englisch nicht gibt (deutsche Artikel).
   Fehlt ein Text, bleibt er deutsch und steht in VULang.missing(). Zahlen werden nur umgeschrieben (1.234,5 -> 1,234.5), nie gerechnet.
   Pflege: scripts/lang/README.md. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api; else root.VULang = Object.assign(api, { stub: false });
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  var KEY = "vu-lang-v1", MON = { Jan: "Jan", Feb: "Feb", "Mär": "Mar", Mrz: "Mar", Apr: "Apr", Mai: "May", Jun: "Jun", Jul: "Jul", Aug: "Aug", Sep: "Sep", Okt: "Oct", Nov: "Nov", Dez: "Dec" };
  var LONG = { Januar: "January", Februar: "February", "März": "March", April: "April", Mai: "May", Juni: "June", Juli: "July", August: "August", September: "September", Oktober: "October", November: "November", Dezember: "December" };
  var EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var N = "\\d{1,3}(?:\\.\\d{3})+(?:,\\d+)?|\\d+(?:,\\d+)?", UNIT = { "Bio.": "T", "Mrd.": "B", "Mio.": "M", "Tsd.": "K" };
  var mons = Object.keys(LONG).concat(Object.keys(MON)).join("|");
  var R = {
    date: /(^|[^\d.,])(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})(?![\d.,]*\d)/g,
    day: /(^|[^\d.,])(\d{1,2})\.(\d{1,2})\.(?!\d)/g,
    dMon: new RegExp("(\\d{1,2})\\. (" + mons + ")\\.?(?: (\\d{4}))?(?![\\p{L}])", "gu"),
    mon: new RegExp("(^|[^\\p{L}])(" + mons + ")\\.?(?= \\d|$)", "gu"),
    money: new RegExp("(" + N + ")(?: ?(Bio\\.|Mrd\\.|Mio\\.|Tsd\\.))? ?([$€£])", "g"),
    big: new RegExp("(" + N + ") ?(Bio\\.|Mrd\\.|Mio\\.|Tsd\\.)", "g"),
    pct: new RegExp("(" + N + ") %", "g"),
    num: new RegExp("(^|[^\\d.,\\p{L}])(" + N + ")(?![\\d]|[.,]\\d)", "gu")
  };
  function n(s) { return s.replace(/[.,]/g, function (c) { return c === "." ? "," : "."; }); }
  function year(y) { return y.length === 2 ? (y > "49" ? "19" : "20") + y : y; }
  /** Schreibweise von Zahlen, Geld und Datum; ändert keinen Wert. */
  function numbers(s) {
    var keep = [];
    function hold(t) { keep.push(t); return "\u0002" + String.fromCharCode(0xE000 + keep.length - 1); }
    s = s.replace(R.date, function (m, a, d, mo, y) { return mo > 0 && mo < 13 && d < 32 ? a + hold(EN[mo - 1] + " " + +d + ", " + year(y)) : m; })
      .replace(R.dMon, function (m, d, mo, y) { return hold((LONG[mo] || MON[mo]) + " " + d + (y ? ", " + y : "")); })
      .replace(R.day, function (m, a, d, mo) { return mo > 0 && mo < 13 && d > 0 && d < 32 ? a + hold(EN[mo - 1] + " " + +d) : m; })
      .replace(R.mon, function (m, a, mo) { return a + (LONG[mo] || MON[mo]); })
      .replace(R.money, function (m, v, u, c) { return hold(c + n(v) + (u ? UNIT[u] : "")); })
      .replace(R.big, function (m, v, u) { return hold(n(v) + UNIT[u]); })
      .replace(R.pct, function (m, v) { return hold(n(v) + "%"); })
      .replace(R.num, function (m, a, v) { return a + n(v); });
    return s.replace(/\u0002([\uE000-\uF8FF])/g, function (m, c) { return keep[c.charCodeAt(0) - 0xE000]; });
  }
  function norm(s) { return String(s).replace(/\u00AD/g, "").replace(/[\s\u00A0\u202F]+/g, " ").trim(); }
  var GERMAN = /[äöüß]|(^|[^\p{L}])(der|die|das|den|dem|des|diese|dieser|dieses|und|oder|ist|sind|war|nicht|kein|keine|ein|eine|einer|einem|einen|mit|von|vom|für|bei|beim|im|am|auf|aus|seit|zum|zur|als|nach|über|unter|bis|je|pro|Jahr|Jahre|Monat|Monate|Monaten|Umsatz|Gewinn|Kurs|Stand|heute|sehr|wie|was|wer|sich)(?![\p{L}]|\.\p{L}{1,2}(?![\p{L}]))/iu;

  /** Übersetzer aus einem oder mehreren Wörterbüchern. say(text) liefert Englisch oder null, wenn etwas fehlt. */
  function translator() {
    var exact = Object.create(null), low = Object.create(null), rules = [], cache = new Map(), miss = new Set(), loose = new Set();
    /* Kleingeschriebene Wörter, die nur in deutschen Schlüsseln vorkommen: bleibt eines davon übrig, ist der Text nicht übersetzt. */
    var de = new Set(), en = new Set(), WORD = /(?<![\p{L}\d.\-])\p{Ll}{3,}(?![\p{L}\d])/gu;
    function german(t) { return GERMAN.test(t) || (t.match(WORD) || []).some(function (w) { return de.has(w) && !en.has(w); }); }
    function add(dict) {
      Object.keys(dict).forEach(function (k) {
        var key = norm(k);
        (key.match(WORD) || []).forEach(function (w) { de.add(w); });
        (dict[k].match(WORD) || []).forEach(function (w) { en.add(w); });
        if (key.indexOf("{x}") < 0) { exact[key] = dict[k]; low[key.toLowerCase()] = dict[k]; return; }
        var lit = key.split("{x}");
        rules.push({ head: lit[0], re: new RegExp("^" + lit.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("(.+?)") + "$"), lit: lit.filter(function (p) { return p.trim(); }), to: dict[k], list: /: \{x\}\.$/.test(key), dot: /\{x\}\.$/.test(key) && /\{x\}\.$/.test(dict[k]), w: lit.join("").length });
      });
      rules.sort(function (a, b) { return b.w - a.w; });
      cache.clear(); miss.clear(); loose.clear();
    }
    /* Ein Teil einer Regel reicht nie über einen Satz oder einen Mittelpunkt hinweg; solche Texte werden erst zerlegt. */
    var WIDE = / · |\p{L}{4,}[.!?]\s+\p{Lu}/u, SENT = /\p{L}{4,}[.!?]\s+\p{Lu}/u; // Aufzählung nach einem Doppelpunkt darf Mittelpunkte enthalten („Turtle · 20 Tage“)
    function part(s, d) { // Teil einer Regel: bekannt, Zahl oder Eigenname; deutscher Rest lässt die Regel scheitern
      var t = norm(s);
      if (!t) return "";
      var r = look(t, d + 1);
      if (r != null) return r;
      r = numbers(t);
      return german(r) ? null : r;
    }
    function join(list, sep, d) { var out = []; for (var i = 0; i < list.length; i++) { var r = part(list[i], d); if (r == null) return null; out.push(r); } return out.join(sep); }
    function look(s, d) {
      if (s in exact) return exact[s];
      if (s.toLowerCase() in low) return s === s.toUpperCase() && /\p{L}{3}/u.test(s) ? low[s.toLowerCase()].toUpperCase() : low[s.toLowerCase()];
      if (!/\p{L}/u.test(s)) return numbers(s);
      if (/\d\.\d{3} .*\b(?:Notes|Preferred|Pfd|PRF)\b|\bCom Par \d/i.test(s)) return s; // Name einer Anleihe oder Vorzugsaktie: 9.875 ist dort schon englisch
      if (d > 4) return null;
      var m, r, i;
      if ((m = /^([▲▼●◆★✓✦↗]\s*)(.+)$/u.exec(s))) return (r = look(m[2], d + 1)) == null ? null : m[1] + r;
      if (/^(?:[+\-−±]?\s?[\d.,]+\s?(?:%|Bio\.|Mrd\.|Mio\.|Tsd\.)?\s?[$€£]?|[\d.,]+\s?(?:Bio\.|Mrd\.|Mio\.|Tsd\.))$/.test(s)) return numbers(s);
      for (i = 0; i < rules.length; i++) {
        var q = rules[i], hit = true;
        if (q.head && !s.startsWith(q.head)) continue;
        for (var j = 0; j < q.lit.length; j++) if (s.indexOf(q.lit[j]) < 0) { hit = false; break; }
        if (!hit || !(m = q.re.exec(s))) continue;
        var caps = m.slice(1).map(function (c, x, a) { return (q.list && x === a.length - 1 ? SENT : WIDE).test(c) ? null : part(c, d); });
        if (caps.indexOf(null) >= 0) continue;
        var k = 0, last = m[m.length - 1], dot = q.dot && /^(?:\d{1,2}\.\d{1,2}|.*\d (?:Bio|Mrd|Mio|Tsd))$/.test(last);
        if (dot) caps[caps.length - 1] = part(last + ".", d); // „Stand 31.12.“: der Punkt gehört zum Datum
        return (dot ? q.to.slice(0, -1) : q.to).replace(/\{(x|\d)\}/g, function (a, b) { return b === "x" ? caps[k++] : caps[b - 1]; });
      }
      if (s.indexOf(" · ") > 0 && (r = join(s.split(" · "), " · ", d)) != null) return r;
      var sent = s.split(/(?<=[.!?…])\s+(?=[\p{Lu}„*\d])/u);
      if (sent.length > 1 && (r = join(sent, " ", d)) != null) return r;
      if ((m = /^([^\p{L}\d]+)(.+)$/u.exec(s)) && (r = look(norm(m[2]), d + 1)) != null) return m[1].replace("„", "“") + r;
      /* Der Punkt in „31.12.“ und „2 Mrd.“ gehört zur Zahl, nicht zum Satz. */
      if ((m = /^(.*?[\p{L}\d)%$€])(\s?[^\p{L}\d)%$€]+)$/u.exec(s)) && !(m[2] === "." && /(?:(?:^|[^\d.])\d{1,2}\.\d{1,2}|\d (?:Bio|Mrd|Mio|Tsd))$/.test(m[1])) && (r = look(m[1], d + 1)) != null) return r + m[2];
      if ((i = s.indexOf(": ")) > 0 && (r = join([s.slice(0, i), s.slice(i + 2)], ": ", d)) != null) return r;
      if (s.indexOf(", ") > 0 && (r = join(s.split(", "), ", ", d)) != null) return r;
      return null;
    }
    function say(text) {
      var s = norm(text);
      if (!s) return null;
      if (cache.has(s)) return cache.get(s);
      var r = look(s, 0);
      if (r == null) { r = numbers(s); loose.add(s); if (german(r)) { miss.add(s); r = null; } }
      cache.set(s, r);
      return r;
    }
    return { add: add, say: say, missing: function (all) { return Array.from(all ? loose : miss); } };
  }

  var api = { KEY: KEY, numbers: numbers, translator: translator, get: function () { return "de"; } };
  if (typeof document === "undefined") return api;

  /* Erster Teil der Adresse -> Wörterbuch des Moduls. Ohne Eintrag: Inhalt nur auf Deutsch, das Menü wechselt trotzdem. */
  var MODULE = { "": "home", "index.html": "home", discover: "discover", quant: "quant", technical: "technical", elliott: "elliott", screener: "screener", supertrader: "supertrader", fundamental: "fundamental", hedgefonds: "hedgefonds", portfolios: "portfolios", markt: "markt", reels: "reels", ask: "ask", analysten: "analysten", reports: "reports", academy: "academy", "mein-dashboard": "konto", willkommen: "konto", konto: "konto", preise: "konto", aktie: null, "offline.html": null, "404.html": null };
  var GERMAN_ONLY = /^\/(?:konto\/(?:admin|abo|kuendigen)|reports\/xpeng|discover\/konzept)(?:\/|$)/;
  var HIDE = ['a[href^="/insights/"]', 'a[href^="/news/"]', 'a[href^="/magazin/"]', 'a[href^="/vorsorge/"]', '.bs-vi', '.ak .k-sh:has(> a[href="/insights/"])', '.ak .k-sh:has(> a[href="/insights/"]) + .k-rail'];
  var place = root.location.pathname.split("/")[1], german = !(place in MODULE) || GERMAN_ONLY.test(root.location.pathname);
  var html = document.documentElement, T = translator(), ready = false, roots = [], watch = null;
  var texts = new WeakMap(), attrs = new WeakMap(), ATTR = ["aria-label", "title", "placeholder", "alt"];
  function store(v) { try { if (v == null) return root.localStorage.getItem(KEY); root.localStorage.setItem(KEY, v); } catch (e) { return null; } return v; }
  var ask = /[?&]lang=(de|en)(?:&|$)/.exec(root.location.search), lang = ask ? ask[1] : store() === "en" ? "en" : "de";
  if (ask) store(lang);

  function text(node) {
    var p = node.parentNode, v = node.nodeValue, old = texts.get(node);
    if (!v || !/\S/.test(v) || (p && /^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT)$/i.test(p.nodeName)) || (old && old.en === v)) return;
    if (p && p.closest && p.closest("body [lang=en],blockquote,[translate=no]")) return; // Originalzitate bleiben, wie sie sind
    var r = own(node, v) || T.say(v);
    if (r == null) return;
    r = (/^[.,;:!?]/.test(r) ? "" : /^\s*/.exec(v)[0]) + r + /\s*$/.exec(v)[0]; // „ ist.“ wird „.“: kein Leerzeichen davor
    if (r !== v && p && p.nodeName === "OPTION" && !p.hasAttribute("value")) p.setAttribute("value", norm(v)); // der Wert bleibt deutsch
    if (r !== v) { texts.set(node, { de: v, en: r }); node.nodeValue = r; }
  }
  function attr(el, a) {
    if (el.closest("body [translate=no]")) return;
    var v = el.getAttribute(a), all = attrs.get(el) || {};
    if (!v || (all[a] && all[a].en === v) || (a === "aria-label" && el.classList.contains("lang"))) return;
    var r = T.say(v);
    if (r != null && r !== v) { all[a] = { de: v, en: r }; attrs.set(el, all); el.setAttribute(a, r); }
  }
  function each(node, onText, onEl) {
    if (node.nodeType === 3) return onText(node);
    if (node.nodeType === 1) onEl(node);
    for (var c = node.firstChild; c; c = c.nextSibling) each(c, onText, onEl);
  }
  function put(node) { each(node, text, function (el) { ATTR.forEach(function (a) { if (el.hasAttribute(a)) attr(el, a); }); if (el.nodeName === "IMG") shot(el); }); }
  function back(node) {
    each(node, function (t) { var o = texts.get(t); if (o && t.nodeValue === o.en) t.nodeValue = o.de; texts.delete(t); }, function (el) {
      var o = attrs.get(el); if (o) Object.keys(o).forEach(function (a) { if (el.getAttribute(a) === o[a].en) el.setAttribute(a, o[a].de); }); attrs.delete(el); if (el.nodeName === "IMG" && el.hasAttribute("data-vu-de")) { el.setAttribute("src", el.getAttribute("data-vu-de")); el.removeAttribute("data-vu-de"); }
    });
  }
  function observe(node) { watch.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR }); }
  function start() {
    watch = new root.MutationObserver(function (list) {
      list.forEach(function (m) { if (m.type === "attributes") attr(m.target, m.attributeName); else if (m.type === "characterData") text(m.target); else m.addedNodes.forEach(put); });
    });
    all().forEach(function (r) { observe(r); put(r); });
  }
  /* Bildschirmfotos der App gibt es auch mit englischer Oberfläche (scripts/lang/bilder.mjs); fehlt eines, bleibt das deutsche. */
  function shot(img) {
    var m = /^\/assets\/(einstieg|bereich)\/([a-z0-9-]+\.webp)$/.exec(img.getAttribute("src") || "");
    if (!m || /^(?:erde|vorsorge|insights)/.test(m[2]) || img.hasAttribute("data-vu-de")) return;
    img.setAttribute("data-vu-de", m[0]);
    img.addEventListener("error", function () { if (/\/assets\/en\//.test(img.getAttribute("src"))) img.setAttribute("src", m[0]); });
    img.setAttribute("src", "/assets/en/" + m[1] + "/" + m[2].replace(/^plan/, "fundamental"));
  }
  /* Nur-deutsche Seiten: Menü englisch, Inhalt unverändert. */
  function all() { return german ? roots : [html].concat(roots); }
  function stop() { if (watch) watch.disconnect(); watch = null; all().forEach(back); }
  /* Das Menü und die Leiste zeichnen in Shadow Roots; der Beobachter des Dokuments sieht sie nicht. */
  var attach = root.Element.prototype.attachShadow;
  function adopt(s) { if (roots.indexOf(s) < 0) { roots.push(s); if (watch) { observe(s); put(s); hide(); } } return s; }
  root.Element.prototype.attachShadow = function (o) { return adopt(attach.call(this, o)); };
  document.querySelectorAll("vu-navigation,#vu-dock").forEach(function (el) { if (el.shadowRoot) adopt(el.shadowRoot); });

  /* Canvas-Schrift und Rückfragen des Browsers. */
  var C = root.CanvasRenderingContext2D && root.CanvasRenderingContext2D.prototype;
  if (C) ["fillText", "strokeText", "measureText"].forEach(function (f) {
    var was = C[f];
    C[f] = function (t) { var a = Array.prototype.slice.call(arguments), r = watch && !german ? T.say(String(t)) : null; if (r != null) a[0] = r; return was.apply(this, a); };
  });
  ["alert", "confirm", "prompt"].forEach(function (f) { var was = root[f]; if (was) root[f] = function (t) { var a = Array.prototype.slice.call(arguments), r = watch ? T.say(String(t)) : null; if (r != null) a[0] = r; return was.apply(root, a); }; });

  /* Was es auf Englisch nicht gibt, steht auch nicht da. */
  function hide() {
    var css = HIDE.join(",") + "{display:none!important}";
    (german ? roots : [document.head].concat(roots)).forEach(function (r) {
      var el = r.querySelector("style[data-vu-lang-hide]");
      if (lang !== "en") { if (el) el.remove(); return; }
      if (!el) { el = document.createElement("style"); el.setAttribute("data-vu-lang-hide", ""); r.appendChild(el); }
      if (el.textContent !== css) el.textContent = css;
    });
    var note = document.getElementById("vu-lang-note");
    if (note && (lang !== "en" || !german)) note.remove();
    if (!note && lang === "en" && german && document.body) {
      note = document.createElement("p"); note.id = "vu-lang-note"; note.lang = "en"; note.textContent = "This page is only available in German.";
      note.style.cssText = "margin:12px 16px;padding:12px 16px;border-radius:14px;background:#c8f531;color:#101318;font:700 14px/1.4 Inter,sans-serif;text-align:center";
      var nav = document.querySelector("vu-navigation"); if (nav) nav.after(note); else document.body.prepend(note);
    }
  }

  /* Firmentexte: Liste der übersetzten Kürzel im Wörterbuch; die Inhaltsdateien einer Aktie warten auf ihre Übersetzung. */
  var packs = {}, seen = Object.create(null), twice = Object.create(null);
  /* Auf /reels/ liegen mehrere Firmen auf einer Seite: dasselbe deutsche Wort kann je Firma anders übersetzt sein. Dann entscheidet der Satz daneben. */
  function learn(d) { Object.keys(d).forEach(function (k) { if (k in seen && seen[k][k] !== d[k]) (twice[k] = twice[k] || [seen[k]]).push(d); else seen[k] = d; }); }
  function own(node, v) {
    var k = norm(v), list = twice[k], el = node.parentNode;
    if (!list) return null;
    for (var up = 0; el && up < 4; up++, el = el.parentNode) {
      var near = []; each(el, function (t) { var o = texts.get(t); if (t !== node) near.push(norm(o ? o.de : t.nodeValue)); }, function () {});
      for (var i = 0; i < list.length; i++) if (near.some(function (n) { return n.length > 3 && n in list[i] && !(n in twice); })) return list[i][k];
    }
    return null;
  }
  function pack(t) {
    var list = root.VULangData && root.VULangData.firms || [];
    if (list.indexOf(t) < 0) return Promise.resolve();
    return packs[t] || (packs[t] = plain.call(root, "/aktie/en/" + encodeURIComponent(t) + ".json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d && d.texts) { learn(d.texts); T.add(d.texts); if (watch) all().forEach(put); } }).catch(function () { delete packs[t]; }));
  }
  var plain = root.fetch;
  if (plain) root.fetch = function (u) {
    var me = this, a = arguments, p = plain.apply(me === undefined ? root : me, a);
    if (lang !== "en") return p;
    var m = /\/aktie\/(?:reel-content(?:\/europa)?|berichte|netz)\/([^/?]+)\.json|\/discover\/data\/stocks\/[^/]+\/([^/?]+)\.json/.exec(String(u && u.url || u));
    return m ? Promise.all([p, pack(decodeURIComponent(m[1] || m[2]))]).then(function (r) { return r[0]; }) : p;
  };

  function begin() {
    if (ready) return; ready = true; T.add(root.VULangData.texts);
    (root.VULangMore || []).forEach(function (m) { m.added = true; T.add(m.texts || {}); HIDE = HIDE.concat(m.hide || []); });
  }
  function apply() {
    html.lang = lang; html.setAttribute("data-vu-lang", lang);
    if (watch) stop();
    if (lang === "en") begin();
    hide();
    if (lang === "en") {
      start();
      var h = /^#\/([^/?]+)/.exec(root.location.hash); if (h && /^\/aktie\//.test(root.location.pathname)) pack(decodeURIComponent(h[1]).toUpperCase());
    }
    html.style.visibility = "";
    document.dispatchEvent(new root.Event("vu-lang-change"));
    try { root.dispatchEvent(new root.Event("resize")); } catch (e) { /* Canvas-Diagramme zeichnen neu */ }
  }
  var SRC = ["/assets/lang/en.js"]; if (!german && MODULE[place]) SRC.push("/assets/lang/en/" + MODULE[place] + ".js");
  function script(src) { return new Promise(function (ok, no) { var s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = no; document.head.appendChild(s); }); }
  function set(v) {
    if (v !== "de" && v !== "en" || v === lang) return Promise.resolve(lang);
    return (v === "de" || root.VULangData ? Promise.resolve() : Promise.all([script(SRC[0])].concat(SRC.slice(1).map(function (u) { return script(u).catch(function () {}); }))))
      .then(function () { lang = v; store(v); apply(); return v; });
  }
  api.get = function () { return lang; };
  /* Die Aktienseite zeigt in ihren Fenstern Kapitel der Module (aktie/fenster.js): deren Wörterbuch kommt erst, wenn ein Fenster aufgeht. */
  var more = {}, WITH = { fundamental: ["fundamental", "screener"] };
  api.need = function (id) {
    if (lang !== "en" || german || !ready) return Promise.resolve();
    return Promise.all((WITH[id] || [id]).map(function (m) {
      if (m === MODULE[place]) return null;
      return more[m] || (more[m] = script("/assets/lang/en/" + m + ".js").catch(function () { delete more[m]; }));
    })).then(function () {
      var list = (root.VULangMore || []).filter(function (m) { return !m.added; });
      list.forEach(function (m) { m.added = true; T.add(m.texts || {}); });
      if (list.length && watch) { stop(); start(); }
    });
  };
  api.set = set;
  /* Suche auf Englisch: also(text) hängt die Übersetzung an, damit beide Sprachen treffen; ask(text) macht aus einem englischen Suchsatz einen deutschen. */
  api.say = function (s) { return lang === "en" && ready ? T.say(s) : null; };
  api.also = function (s) { var r = lang === "en" && ready ? T.say(s) : null; return r && r !== s ? s + " " + r : s; };
  api.ask = function (s) {
    if (lang !== "en") return s;
    (root.VULangMore || []).forEach(function (m) { (m.ask || []).forEach(function (r) { s = s.replace(new RegExp("(^|[^\\p{L}\\d])(?:" + r[0] + ")(?![\\p{L}\\d])", "giu"), function () { var a = arguments; return a[1] + r[1].replace(/\$(\d)/g, function (x, i) { return a[+i + 1] || ""; }); }); }); });
    return s;
  };
  api.missing = function (all) { return T.missing(all); }; // all: auch Texte, die Namen sein können
  api._go = apply;
  if (lang === "en" && document.readyState === "loading") {
    /* Wörterbuch vor dem ersten Bild: vom Parser eingefügt, damit kein deutscher Text aufblitzt. */
    document.write(SRC.map(function (u) { return '<script src="' + u + '"><\/script>'; }).join("") + '<script>window.VULangData?VULang._go():document.documentElement.style.visibility=""<\/script>');
  } else { lang = "de"; html.setAttribute("data-vu-lang", "de"); }
  return api;
});
