/* Sprache der Oberfläche, Deutsch oder Englisch (Owner 01.01.2027). Die Seiten bleiben deutsch geschrieben; bei „en“ übersetzt
   dieses Skript, was auf dem Bildschirm steht: Texte, aria-label/title/placeholder/alt, auch in den Shadow Roots des Menüs.
   Wörterbuch: /assets/lang/en.js, Firmentexte je Aktie: /aktie/en/<KÜRZEL>.json (beides { Deutsch: Englisch }). Schlüssel dürfen
   {x} enthalten (beliebiger Teil), der Wert setzt die Teile der Reihe nach ({x}) oder nach Nummer ({2}) ein.
   Fehlt ein Text, bleibt er deutsch und steht in VULang.missing(). Zahlen werden nur umgeschrieben (1.234,5 -> 1,234.5), nie gerechnet.
   Auf Deutsch tut das Skript nichts, außer den Schalter bereitzustellen. Im <head> ohne defer einbinden, vor allen anderen Skripten. */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api; else root.VULang = api;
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
  function year(y) { return y.length === 2 ? "20" + y : y; }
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
  var GERMAN = /[äöüß]|(^|[^\p{L}])(der|die|das|den|dem|des|diese|dieser|dieses|und|oder|ist|sind|war|nicht|kein|keine|ein|eine|einer|einem|einen|mit|von|vom|für|bei|beim|im|am|auf|aus|seit|zum|zur|als|nach|über|unter|bis|je|pro|Jahr|Jahre|Monat|Monate|Monaten|Umsatz|Gewinn|Kurs|Stand|heute|sehr|wie|was|wer|sich)(?![\p{L}])/iu;

  /** Übersetzer aus einem oder mehreren Wörterbüchern. say(text) liefert Englisch oder null, wenn etwas fehlt. */
  function translator() {
    var exact = Object.create(null), low = Object.create(null), rules = [], cache = new Map(), miss = new Set(), loose = new Set();
    function add(dict) {
      Object.keys(dict).forEach(function (k) {
        var key = norm(k);
        if (key.indexOf("{x}") < 0) { exact[key] = dict[k]; low[key.toLowerCase()] = dict[k]; return; }
        var lit = key.split("{x}");
        rules.push({ re: new RegExp("^" + lit.map(function (p) { return p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("(.+?)") + "$"), lit: lit.filter(function (p) { return p.trim(); }), to: dict[k], w: lit.join("").length });
      });
      rules.sort(function (a, b) { return b.w - a.w; });
      cache.clear(); miss.clear(); loose.clear();
    }
    /* Ein Teil einer Regel reicht nie über einen Satz oder einen Mittelpunkt hinweg; solche Texte werden erst zerlegt. */
    var WIDE = / · |\p{L}{4,}[.!?]\s+\p{Lu}/u;
    function part(s, d) { // Teil einer Regel: bekannt, Zahl oder Eigenname; deutscher Rest lässt die Regel scheitern
      var t = norm(s);
      if (!t) return "";
      var r = look(t, d + 1);
      if (r != null) return r;
      r = numbers(t);
      return GERMAN.test(r) ? null : r;
    }
    function join(list, sep, d) { var out = []; for (var i = 0; i < list.length; i++) { var r = part(list[i], d); if (r == null) return null; out.push(r); } return out.join(sep); }
    function look(s, d) {
      if (s in exact) return exact[s];
      if (s.toLowerCase() in low) return s === s.toUpperCase() && /\p{L}{3}/u.test(s) ? low[s.toLowerCase()].toUpperCase() : low[s.toLowerCase()];
      if (!/\p{L}/u.test(s)) return numbers(s);
      if (d > 4) return null;
      var m, r, i;
      if ((m = /^([▲▼●◆★✓✦↗]\s*)(.+)$/u.exec(s))) return (r = look(m[2], d + 1)) == null ? null : m[1] + r;
      if (/^(?:[+\-−±]?\s?[\d.,]+\s?(?:%|Bio\.|Mrd\.|Mio\.|Tsd\.)?\s?[$€£]?|[\d.,]+\s?(?:Bio\.|Mrd\.|Mio\.|Tsd\.))$/.test(s)) return numbers(s);
      for (i = 0; i < rules.length; i++) {
        var q = rules[i], hit = true;
        for (var j = 0; j < q.lit.length; j++) if (s.indexOf(q.lit[j]) < 0) { hit = false; break; }
        if (!hit || !(m = q.re.exec(s))) continue;
        var caps = m.slice(1).map(function (c) { return WIDE.test(c) ? null : part(c, d); });
        if (caps.indexOf(null) >= 0) continue;
        var k = 0;
        return q.to.replace(/\{(x|\d)\}/g, function (a, b) { return b === "x" ? caps[k++] : caps[b - 1]; });
      }
      if (s.indexOf(" · ") > 0 && (r = join(s.split(" · "), " · ", d)) != null) return r;
      var sent = s.split(/(?<=[.!?…])\s+(?=[\p{Lu}„*\d])/u);
      if (sent.length > 1 && (r = join(sent, " ", d)) != null) return r;
      if ((m = /^([^\p{L}\d]+)(.+)$/u.exec(s)) && (r = look(norm(m[2]), d + 1)) != null) return m[1].replace("„", "“") + r;
      if ((m = /^(.*?[\p{L}\d)%$€])(\s?[^\p{L}\d)%$€]+)$/u.exec(s)) && (r = look(m[1], d + 1)) != null) return r + m[2];
      if ((i = s.indexOf(": ")) > 0 && (r = join([s.slice(0, i), s.slice(i + 2)], ": ", d)) != null) return r;
      if (s.indexOf(", ") > 0 && (r = join(s.split(", "), ", ", d)) != null) return r;
      return null;
    }
    function say(text) {
      var s = norm(text);
      if (!s) return null;
      if (cache.has(s)) return cache.get(s);
      var r = look(s, 0);
      if (r == null) { r = numbers(s); loose.add(s); if (GERMAN.test(r)) { miss.add(s); r = null; } }
      cache.set(s, r);
      return r;
    }
    return { add: add, say: say, missing: function (all) { return Array.from(all ? loose : miss); } };
  }

  var api = { KEY: KEY, numbers: numbers, translator: translator, get: function () { return "de"; } };
  if (typeof document === "undefined") return api;

  var html = document.documentElement, T = translator(), ready = false, roots = [], watch = null;
  var texts = new WeakMap(), attrs = new WeakMap(), ATTR = ["aria-label", "title", "placeholder", "alt"];
  function store(v) { try { if (v == null) return root.localStorage.getItem(KEY); root.localStorage.setItem(KEY, v); } catch (e) { return null; } return v; }
  var ask = /[?&]lang=(de|en)(?:&|$)/.exec(root.location.search), lang = ask ? ask[1] : store() === "en" ? "en" : "de";
  if (ask) store(lang);

  function text(node) {
    var p = node.parentNode, v = node.nodeValue, old = texts.get(node);
    if (!v || !/\S/.test(v) || (p && /^(SCRIPT|STYLE|TEXTAREA|NOSCRIPT)$/i.test(p.nodeName)) || (old && old.en === v)) return;
    if (p && p.closest && p.closest("body [lang=en],blockquote,[translate=no]")) return; // Originalzitate bleiben, wie sie sind
    var r = T.say(v);
    if (r == null) return;
    r = /^\s*/.exec(v)[0] + r + /\s*$/.exec(v)[0];
    if (r !== v) { texts.set(node, { de: v, en: r }); node.nodeValue = r; }
  }
  function attr(el, a) {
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
  function put(node) { each(node, text, function (el) { ATTR.forEach(function (a) { if (el.hasAttribute(a)) attr(el, a); }); }); }
  function back(node) {
    each(node, function (t) { var o = texts.get(t); if (o && t.nodeValue === o.en) t.nodeValue = o.de; texts.delete(t); }, function (el) {
      var o = attrs.get(el); if (o) Object.keys(o).forEach(function (a) { if (el.getAttribute(a) === o[a].en) el.setAttribute(a, o[a].de); }); attrs.delete(el);
    });
  }
  function observe(node) { watch.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTR }); }
  function start() {
    watch = new root.MutationObserver(function (list) {
      list.forEach(function (m) { if (m.type === "attributes") attr(m.target, m.attributeName); else if (m.type === "characterData") text(m.target); else m.addedNodes.forEach(put); });
    });
    [html].concat(roots).forEach(function (r) { observe(r); put(r); });
  }
  function stop() { if (watch) watch.disconnect(); watch = null; [html].concat(roots).forEach(back); }
  /* Das Menü und die Leiste zeichnen in Shadow Roots; der Beobachter des Dokuments sieht sie nicht. */
  var attach = root.Element.prototype.attachShadow;
  root.Element.prototype.attachShadow = function (o) { var s = attach.call(this, o); roots.push(s); if (watch) observe(s); return s; };

  /* Firmentexte: Liste der übersetzten Kürzel im Wörterbuch; die Inhaltsdateien einer Aktie warten auf ihre Übersetzung. */
  var packs = {};
  function pack(t) {
    var list = root.VULangData && root.VULangData.firms || [];
    if (list.indexOf(t) < 0) return Promise.resolve();
    return packs[t] || (packs[t] = plain.call(root, "/aktie/en/" + encodeURIComponent(t) + ".json").then(function (r) { return r.ok ? r.json() : null; }).then(function (d) { if (d && d.texts) { T.add(d.texts); if (watch) [html].concat(roots).forEach(put); } }).catch(function () { delete packs[t]; }));
  }
  var plain = root.fetch;
  if (plain) root.fetch = function (u) {
    var me = this, a = arguments, p = plain.apply(me === undefined ? root : me, a);
    if (lang !== "en") return p;
    var m = /\/aktie\/(?:reel-content|berichte|netz)\/([^/?]+)\.json|\/discover\/data\/stocks\/[^/]+\/([^/?]+)\.json/.exec(String(u && u.url || u));
    return m ? Promise.all([p, pack(decodeURIComponent(m[1] || m[2]))]).then(function (r) { return r[0]; }) : p;
  };

  function begin() { if (ready) return; ready = true; T.add(root.VULangData.texts); }
  function apply() {
    html.lang = lang; html.setAttribute("data-vu-lang", lang);
    if (watch) stop();
    if (lang === "en") {
      begin(); start();
      var h = /^#\/([^/?]+)/.exec(root.location.hash); if (h && /^\/aktie\//.test(root.location.pathname)) pack(decodeURIComponent(h[1]).toUpperCase());
    }
    document.dispatchEvent(new root.Event("vu-lang-change"));
  }
  var SRC = "/assets/lang/en.js?v=1";
  function set(v) {
    if (v !== "de" && v !== "en" || v === lang) return Promise.resolve(lang);
    return (v === "de" || root.VULangData ? Promise.resolve() : new Promise(function (ok, no) { var s = document.createElement("script"); s.src = SRC; s.onload = ok; s.onerror = no; document.head.appendChild(s); }))
      .then(function () { lang = v; store(v); apply(); return v; });
  }
  api.get = function () { return lang; };
  api.set = set;
  api.missing = function (all) { return T.missing(all); }; // all: auch Texte, die Namen sein können
  api._go = apply;
  if (lang === "en") {
    html.lang = "en";
    /* Wörterbuch vor dem ersten Bild: vom Parser eingefügt, damit kein deutscher Text aufblitzt. */
    if (document.readyState === "loading") document.write('<script src="' + SRC + '"><\/script><script>window.VULangData?VULang._go():document.documentElement.lang="de"<\/script>');
  } else html.setAttribute("data-vu-lang", "de");
  return api;
});
