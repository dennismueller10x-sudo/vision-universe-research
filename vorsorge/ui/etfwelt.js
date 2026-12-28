/* =========================================================================
   VISION UNIVERSE® VORSORGE — ui/etfwelt.js     „ETF-Welt“

   Alle in Deutschland handelbaren ETFs (ESMA-Register, Anbieterdaten, Kurse der
   LS Exchange) im Muster von Discover: Bühne, Reihen zum Wischen, Top 10,
   Themen, „Gleicher Index, viele Anbieter“, dazu Liste mit Filtern,
   ETF-Seite, Vergleich und Depot-Röntgen.

   Routen (VS.views.etfs / VS.views.etf delegieren hierher):
     #/etfs                    Startseite mit Reihen
     #/etfs?q=…&kl=…&…         Liste mit Suche und Filtern
     #/etfs/index/<schluessel> gleicher Index, alle Anbieter nebeneinander
     #/etfs/thema/<schluessel> Themen-ETFs
     #/etfs/vergleich?i=A,B    zwei bis vier ETFs vergleichen, Überschneidung
     #/etfs/roentgen           Depot-Röntgen über mehrere ETFs
     #/etf/<ISIN>              ETF-Seite

   Daten: /vorsorge/data/ucits/ (products/vorsorge/producer/build-ucits.mjs).
   Wortwahl: Vergleich und Kennzahlen, keine Empfehlung (assets/legal-notices.json).
   ========================================================================= */
(function (global) {
  "use strict";
  var VS = global.VS, U = global.VUUI, C = global.VUChart, TX = global.UcitsTaxonomy, SERIE = global.VUEtfSerie;
  if (!VS) return;
  var BASE = "/vorsorge/data/ucits/";
  var SHARDS = 128;
  var esc = function (s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); };
  var isNum = function (v) { return typeof v === "number" && isFinite(v); };
  var W = VS.ETFW = {};

  /* ------------------------------------------------------------ Daten */
  var cache = {};
  function get(p) {
    if (!cache[p]) cache[p] = fetch(BASE + p, { cache: "default" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); });
    return cache[p];
  }
  W.shardOf = function (isin) { var h = 0; for (var i = 0; i < isin.length; i++) h = (h * 31 + isin.charCodeAt(i)) >>> 0; return String(h % SHARDS).padStart(3, "0"); };
  W.start = function () { return get("start.json"); };
  var listeP = null;
  W.liste = function () {
    if (!listeP) listeP = get("liste.json").then(function (L) {
      var rows = L.rows.map(function (r) { var o = {}; L.fields.forEach(function (k, i) { o[k] = r[i]; }); if (o.s == null && o.sx != null) { o.s = o.sx; o.sEst = o.sq || "kurs"; } return o; });
      var by = {}; rows.forEach(function (r) { by[r.i] = r; });
      // Nur vollstaendige ETFs zeigen (Owner 21.12.2026); "by" behaelt alle, damit gespeicherte Mixe und Links nicht brechen.
      if (L.fields.indexOf("vz") >= 0) rows = rows.filter(function (r) { return r.vz === 1; });
      return { meta: L, rows: rows, by: by };
    });
    return listeP;
  };
  /* Jede Reihe laeuft durch den Waechter (engines/etf-serie.js): d.serie ist geprueft und in Euro, d.serieFw nur der Verlauf
     in Fondswaehrung (nie mit Euro-Betrag), sonst fehlt die Reihe. Kurse der LS Exchange (ps = kurs) sind immer in Euro. */
  W.detail = function (isin) {
    return Promise.all([get("d/" + W.shardOf(isin) + ".json"), W.liste().catch(function () { return null; })]).then(function (x) {
      var d = x[0][isin], r = x[1] && x[1].by[isin]; if (!d) return null;
      if (!d._geprueft) { var g = SERIE ? SERIE.pruefe(d.serie, d.perf, r && r.ps === "kurs" ? "EUR" : r && r.w) : { serie: null, fw: null }; d.serie = g.serie; d.serieFw = g.fw; d._geprueft = true; }
      return d;
    });
  };
  /** Datum des letzten Kurses in Worten; aeltere als die Frische-Grenze des Baus (drei Handelstage) werden so benannt. */
  W.standText = function (stand, frische) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(stand || "")) return "";
    var alt = frische && frische.grenze && stand < frische.grenze;
    return (alt ? ". Kein aktueller Kurs, letzter Stand " : ". Stand ") + stand.split("-").reverse().join(".");
  };
  W.gruppen = function () { return get("gruppen.json"); };
  W.firmen = function () { return get("firmen.json"); };

  /* ------------------------------------------------------------ Format */
  var nf = function (v, d) { return isNum(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }) : "–"; };
  var pctTxt = function (v, d) { return isNum(v) ? (v > 0 ? "+" : "") + nf(v, d == null ? 1 : d) + " %" : "–"; };
  var ter = function (v) { return isNum(v) ? nf(v, 2) + " %" : "–"; };
  var vol = function (m) { return !isNum(m) ? "–" : m >= 1000 ? nf(m / 1000, 1) + " Mrd. €" : nf(m, 0) + " Mio. €"; };
  var chg = function (v, big) { return U ? U.chg(isNum(v) ? v : null, { digits: 1, big: !!big }) : pctTxt(v); };
  W.fmt = { nf: nf, pct: pctTxt, ter: ter, vol: vol };
  var MONO = { ishares: "iS", xtrackers: "XT", vanguard: "VG", amundi: "AM", spdr: "SP", invesco: "IV", vaneck: "VE", wisdomtree: "WT", ubs: "UB", hsbc: "HS", jpmorgan: "JP", bnp: "BN", deka: "DK", franklin: "FT", fidelity: "FI", globalx: "GX", hanetf: "HA", lg: "LG", firsttrust: "1T", pimco: "PI", robeco: "RO", ark: "AR", goldman: "GS", janus: "JH", ossiam: "OS" };
  function mono(e, label, big) { var t = MONO[e] || (label || e || "?").replace(/[^A-Za-z0-9]/g, "").slice(0, 2); return '<span class="ew-mono' + (big ? " ew-mono--xl" : "") + '" aria-hidden="true">' + esc(t) + '</span>'; }
  function shortName(n) {
    return String(n || "").replace(/[®™]/g, "").replace(/\bUCITS\s*ETF\b/gi, "").replace(/\bETFS?\b/g, "").replace(/\s+UCITS?(\s+E(TF?)?)?\s*$/i, "").replace(/\((USD|EUR|GBP|CHF)\)/g, "")
      .replace(/\b(Acc|Dist|Accumulating|Distributing)\b/gi, "").replace(/\s*\[.*?\]/g, "").replace(/\(\s*\)/g, "").replace(/\s+\d[CD]\b/g, "").replace(/\s*[[(][^\])]*$/, "").replace(/\s*[-–]\s*$/, "").replace(/\s+/g, " ").trim();
  }
  W.shortName = shortName;
  var THEME_ICON = { ki: "kuenstliche-intelligenz", halbleiter: "halbleiter-chips", cyber: "cybersecurity", cloud: "rechenzentren-cloud", tech: "software-it", ruestung: "defense-aerospace", raumfahrt: "raumfahrt", clean: "erneuerbare-energien", uran: "kernenergie-uran", wasser: "infrastruktur", gesundheit: "gesundheit", finanzen: "banken-fintech", fintech: "banken-fintech", emob: "elektromobilitaet", infra: "infrastruktur", immobilien: "immobilien-reits", rohstoffe: "rohstoffe-bergbau", gaming: "streaming-gaming", konsum: "konsum-marken", energie: "oel-gas", landwirt: "landwirtschaft-agtech" };
  var REGION = { welt: "Welt", usa: "USA", europa: "Europa", deutschland: "Deutschland", em: "Schwellenländer", japan: "Japan", china: "China", indien: "Indien", asien: "Asien-Pazifik", uk: "Großbritannien", kanada: "Kanada", schweiz: "Schweiz" };
  var KLASSEN = ["Aktien", "Anleihen", "Geldmarkt", "Immobilien", "Rohstoffe", "Multi-Asset", "Krypto"];
  var STIL = (TX && TX.LABELS.stil) || {};
  var THEMEN = (TX && TX.LABELS.themen) || {};

  /* ------------------------------------------------------------ Merkliste und Vergleich (nur im Browser) */
  var STORE = "vu-vorsorge-etfwelt-v1";
  function store() { try { return JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { return {}; } }
  function save(s) { try { localStorage.setItem(STORE, JSON.stringify(s)); } catch (e) { /* privat */ } }
  W.merk = function () { return store().merk || []; };
  W.toggleMerk = function (isin) { var s = store(), m = s.merk || []; var i = m.indexOf(isin); if (i >= 0) m.splice(i, 1); else m.unshift(isin); s.merk = m.slice(0, 60); save(s); return i < 0; };
  W.depot = function () { return store().depot || []; };
  W.setDepot = function (d) { var s = store(); s.depot = d; save(s); };

  /* ------------------------------------------------------------ Bausteine */
  function spark(values, w, h, p1) { if (SERIE) values = SERIE.mini(values, p1); return C && values && values.length > 2 ? C.sparkline(values, { width: w || 104, height: h || 38 }) : ""; }
  // Mini-Datensatz aus start.json: [isin, name, anbieter, ter, 1J, quant, spark, volumen, sri, tr, sc, avd]
  function poster(m, o) {
    o = o || {};
    var e = (m[2] || "").toLowerCase().replace(/[^a-z]/g, "");
    var badge = o.quant && isNum(m[5]) ? '<span class="ew-qb">Quant ' + nf(m[5], 0) + '</span>' : "";
    return '<div class="ew-poster" role="listitem">' + badge + '<a class="ew-poster__a" href="#/etf/' + esc(m[0]) + '">' +
      '<span class="ew-poster__top">' + mono(Object.keys(MONO).filter(function (k) { return MONO[k] && (m[2] || "").toLowerCase().indexOf(k.slice(0, 4)) === 0; })[0] || e, m[2]) + (m[9] ? '<i class="ew-dot" title="bei Trade Republic handelbar">TR</i>' : "") + '</span>' +
      '<b class="ew-poster__n">' + esc(m[1]) + '</b><span class="ew-poster__t">' + esc(m[2] || "") + (isNum(m[3]) ? " · " + ter(m[3]) : "") + '</span>' +
      '<span class="ew-poster__ch">' + spark(m[6], 0, 0, m[4]) + '</span><span class="ew-poster__v">' + chg(m[4]) + '<small>1 Jahr</small></span></a></div>';
  }
  function head(title, o) {
    o = o || {};
    return '<div class="ew-head"><div class="ew-head__t"><h2>' + esc(title) + '</h2>' + (o.tag ? '<span class="ew-tag">' + esc(o.tag) + '</span>' : "") +
      (o.href ? '<a href="' + esc(o.href) + '">' + esc(o.link || "Alle") + ' ›</a>' : "") + '</div>' + (o.sub ? '<p>' + esc(o.sub) + '</p>' : "") + '</div>';
  }
  function railSec(r, o) {
    return '<section class="ew-sec">' + head(r.titel, { sub: r.sub, href: r.link, link: "Alle", tag: o && o.tag }) +
      '<div class="ew-rail" role="list" aria-label="' + esc(r.titel) + '">' + r.etfs.map(function (m) { return poster(m, o); }).join("") + '</div></section>';
  }
  function top10(r) {
    return '<section class="ew-sec ew-sec--top">' + head(r.titel, { sub: r.sub, href: r.link }) + '<div class="ew-rail ew-rail--top" role="list" aria-label="' + esc(r.titel) + '">' +
      r.etfs.map(function (m, i) { return '<div class="ew-t10" role="listitem"><span class="ew-t10__n" aria-hidden="true">' + (i + 1) + '</span>' + poster(m).replace('role="listitem"', "") + '</div>'; }).join("") + '</div></section>';
  }
  function bigChart(values, w, h) {
    if (!values || values.length < 3) return "";
    var lo = Math.min.apply(null, values), hi = Math.max.apply(null, values); if (lo === hi) { lo -= 1; hi += 1; }
    var X = function (i) { return (i * w / (values.length - 1)).toFixed(1); }, Y = function (v) { return (8 + (h - 16) * (1 - (v - lo) / (hi - lo))).toFixed(1); };
    var d = values.map(function (v, i) { return (i ? "L" : "M") + X(i) + " " + Y(v); }).join(" ");
    var id = "ewg" + Math.random().toString(36).slice(2, 8);
    return '<svg class="ew-big" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true"><defs><linearGradient id="' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".45"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + ' L' + w + ' ' + h + ' L0 ' + h + 'Z" fill="url(#' + id + ')"/><path class="ew-big__l" d="' + d + '" fill="none" vector-effect="non-scaling-stroke"/></svg>';
  }
  function dots(n) { var s = ""; for (var i = 0; i < n; i++) s += '<i' + (i ? "" : ' class="on"') + '></i>'; return '<div class="ew-hero__dots">' + s + '</div>'; }
  function bindTrack(root) {
    var track = root.querySelector(".ew-hero__track"), d = root.querySelectorAll(".ew-hero__dots i");
    if (!track || !d.length) return;
    var raf = 0;
    track.addEventListener("scroll", function () { if (raf) return; raf = requestAnimationFrame(function () { raf = 0; var i = Math.round(track.scrollLeft / track.clientWidth); [].forEach.call(d, function (x, k) { x.classList.toggle("on", k === i); }); }); }, { passive: true });
  }
  function chips(list, active) {
    return '<div class="ew-chips" role="list">' + list.map(function (c) { return '<a role="listitem" class="ew-chip" href="' + esc(c[1]) + '"' + (c[0] === active ? ' aria-current="true"' : "") + '>' + esc(c[0]) + '</a>'; }).join("") + '</div>';
  }
  var QUICK = [["Alle ETFs", "#/etfs?alle=1"], ["Trade Republic", "#/etfs?tr=1"], ["Scalable", "#/etfs?sc=1"], ["AV-Depot-fähig", "#/etfs?av=1"], ["Welt", "#/etfs?re=welt&kl=Aktien"], ["USA", "#/etfs?re=usa&kl=Aktien"], ["Themen", "#/etfs?th=*"], ["Anleihen", "#/etfs?kl=Anleihen"], ["Thesaurierend", "#/etfs?ev=T"], ["Merkliste", "#/etfs?merk=1"]];
  function find(placeholder, href) { return '<a class="ew-find" href="' + esc(href || "#/etfs?alle=1&fokus=1") + '">' + (U ? U.glyph("search", 20) : "⌕") + '<span>' + esc(placeholder || "Name, ISIN, WKN, Index oder Thema") + '</span></a>'; }
  function loading(t) { return '<div class="ew-load" role="status">' + esc(t || "Wird geladen …") + '</div>'; }
  function render(html, dm, asOf) { var r = VS.render('<div class="ew">' + html + '</div>', { dm: dm, asOf: asOf }); return r; }
  var DM_BASE = [
    ["Universum", "ESMA-Register FIRDS: alle börsengehandelten Fonds mit einem deutschen Handelsplatz. Trade Republic handelt über die LS Exchange, Scalable über gettex und Xetra."],
    ["Fondsdaten", "Kosten, Risikoklasse und Bestände direkt von den Anbietern (Webseite und Basisinformationsblatt)."],
    ["Wertentwicklung", "Anbieter-Reihe (NAV) wo vorhanden, sonst Kurs an der LS Exchange in Euro (ohne Ausschüttungen), bei einigen Anbietern fortgesetzt mit dem täglichen Anteilswert. Vergangene Entwicklung ist kein verlässlicher Indikator für die Zukunft."],
    ["Quant-Gesamtwert", "Gewichteter Mittelwert des Quant-Gesamtwerts der Aktien im ETF. Ausgewiesen nur, wenn mindestens 50 % des Fonds einen Quant-Wert haben; Aktien ohne Wert zählen nicht mit."],
    ["Einordnung", "Vergleich und Kennzahlen, keine Empfehlung und keine Anlageberatung."]
  ].map(function (x) { return [x[0], esc(x[1])]; });

  /* ------------------------------------------------------------ Startseite */
  /* ------------------------------------------------------------ Einsteiger (19.12.2026)
     Anfänger wählen zuerst, was sie besitzen wollen (ein „Korb“ = Index), dann einen ETF darauf.
     Gleiche Anteilsklassen desselben Fonds werden gefaltet; Fachwissen liegt unter „Ausführlich“. */
  var KOERBE = [
    { k: "welt", t: "Die ganze Welt", s: "Tausende Firmen aus vielen Ländern in einem ETF. Am breitesten gestreut.", ix: ["ftse-allworld", "msci-acwi", "msci-world"] },
    { k: "usa", t: "Amerika", s: "Die großen US-Firmen, von Apple bis Walmart.", ix: ["sp500", "msci-usa"] },
    { k: "tech", t: "Technologie-Riesen", s: "Die 100 größten Firmen der Nasdaq, viel Technik, wenig Banken.", ix: ["nasdaq100"] },
    { k: "europa", t: "Europa", s: "Große Firmen aus Europa, von Nestlé bis SAP.", ix: ["stoxx600", "msci-europe", "eurostoxx50"] },
    { k: "de", t: "Deutschland", s: "Die 40 größten deutschen Börsenfirmen.", ix: ["dax"] },
    { k: "em", t: "Schwellenländer", s: "Firmen aus China, Indien, Taiwan, Brasilien und weiteren aufstrebenden Ländern.", ix: ["msci-em"] },
    { k: "sicher", t: "Ruhiger Baustein", s: "Anleihen und Geldmarkt: schwanken weniger als Aktien, bringen meist auch weniger.", ix: ["euro-geldmarkt", "euro-govt", "global-agg"] }
  ];
  /* Ein Satz je Index, in Alltagssprache. Zahlen gerundet („rund“), Stand der Indexanbieter. */
  var IDX_TXT = {
    "ftse-allworld": ["Rund 4.000 Firmen", "aus rund 50 Industrie- und Schwellenländern"],
    "msci-acwi": ["Rund 2.400 Firmen", "aus 47 Industrie- und Schwellenländern"],
    "msci-world": ["Rund 1.250 Firmen", "aus 23 Industrieländern, ohne Schwellenländer"],
    "sp500": ["Rund 500 Firmen", "die größten der USA"],
    "msci-usa": ["Rund 600 Firmen", "große und mittlere Firmen der USA"],
    "nasdaq100": ["100 Firmen", "die größten an der Nasdaq, ohne Banken"],
    "stoxx600": ["600 Firmen", "aus 17 Ländern Europas"],
    "msci-europe": ["Rund 400 Firmen", "aus 15 Industrieländern Europas"],
    "eurostoxx50": ["50 Firmen", "die größten der Eurozone"],
    "dax": ["40 Firmen", "die größten Deutschlands"],
    "msci-em": ["Rund 1.200 Firmen", "aus 24 Schwellenländern"],
    "euro-geldmarkt": ["Geldmarkt", "kurzfristige Zinsanlagen in Euro, nah am Tagesgeld"],
    "euro-govt": ["Staatsanleihen", "Schuldscheine von Euro-Staaten"],
    "global-agg": ["Anleihen weltweit", "Staats- und Unternehmensanleihen"]
  };
  var GLOSSAR = {
    index: ["Index", "Eine Liste von Firmen nach festen Regeln, zum Beispiel die 500 größten der USA. Ein ETF kauft genau diese Firmen nach. Mehrere ETFs auf denselben Index enthalten deshalb fast dieselben Aktien."],
    ter: ["Kosten pro Jahr (TER)", "Was der Anbieter jedes Jahr für den ETF behält. 0,20 % heißt: Von 10.000 € sind das 20 € im Jahr. Die Kosten werden automatisch abgezogen, du zahlst sie nicht extra."],
    ev: ["Thesaurierend oder ausschüttend", "Thesaurierend: Dividenden der Firmen werden automatisch wieder angelegt. Ausschüttend: Sie werden dir aufs Konto gezahlt. Der Inhalt des ETFs ist gleich."],
    sri: ["Risikoklasse 1 bis 7", "Die Anbieter müssen jeden ETF auf einer Skala von 1 (schwankt kaum) bis 7 (schwankt sehr stark) einordnen. Aktien-ETFs liegen meist bei 4 oder 5. Fürs Altersvorsorgedepot sind nach heutigem Gesetzesstand Klassen bis 5 zugelassen."],
    repl: ["Physisch oder Swap", "Physisch: Der ETF kauft die Aktien wirklich. Swap (synthetisch): Er hält andere Wertpapiere und tauscht deren Ertrag mit einer Bank gegen den Ertrag des Index. Beides ist reguliert, die Wertentwicklung liegt meist sehr nah beieinander."],
    vol: ["Fondsgröße", "Wie viel Geld insgesamt in diesem ETF steckt. Große ETFs werden selten geschlossen und sind meist günstig zu handeln."],
    avd: ["Altersvorsorgedepot", "Ab 2027 legt der Staat für Sparer etwas dazu, wenn sie in ein Altersvorsorgedepot einzahlen. Zugelassen sind laut Altersvorsorgereformgesetz Fonds mit Basisinformationsblatt und Risikoklasse bis 5."],
    varianten: ["Varianten eines ETFs", "Viele ETFs gibt es in mehreren Varianten: thesaurierend oder ausschüttend, in Dollar oder Euro. Sie stecken im selben Fonds und kaufen dieselben Aktien. Wir zeigen sie deshalb zusammen."]
  };
  function gl(key, txt) { return '<button type="button" class="ew-q" data-gl="' + key + '" aria-label="' + esc((GLOSSAR[key] || [""])[0]) + ' erklärt">' + (txt ? esc(txt) + " " : "") + '<i>?</i></button>'; }
  W.glossar = function (key) { var g = GLOSSAR[key]; if (g) VS.sheet("ew-gl-sheet", g[0], '<p class="ew-gltxt">' + esc(g[1]) + '</p>'); };
  if (typeof document !== "undefined" && !W._glBound) {
    W._glBound = true;
    document.addEventListener("click", function (ev) { var b = ev.target.closest && ev.target.closest("[data-gl]"); if (b) { ev.preventDefault(); W.glossar(b.getAttribute("data-gl")); } });
  }
  /* Anteilsklassen eines Fonds: gleicher Anbieter, gleicher Name ohne Klasse, Währung, Ertragsverwendung. Währungsgesichert bleibt eigen. */
  function famKey(r) {
    return (r.e || "") + "|" + String(r.n || "").toLowerCase().replace(/\[.*?\]|\(.*?\)/g, " ")
      .replace(/\bucits?\b( e(tf?)?)?|\betfs?\b/g, " ").replace(/\b(acc|dist|dis|inc|accumulating|distributing|thesaurierend|ausschüttend|usd|eur|gbp|chf|mxn|jpy|class|shares?|cmn|b|c|d|\d[cd])\b/g, " ")
      .replace(/[^a-z0-9&+]+/g, " ").trim();
  }
  W.familien = function (list) {
    var by = {}, order = [];
    list.forEach(function (r) { var k = famKey(r); if (!by[k]) { by[k] = []; order.push(k); } by[k].push(r); });
    return order.map(function (k) {
      var m = by[k].slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0) || (isNum(a.t) ? 0 : 1) - (isNum(b.t) ? 0 : 1) || (b.ps ? 1 : 0) - (a.ps ? 1 : 0); });
      var ts = m.map(function (r) { return r.t; }).filter(isNum), aus = m.map(function (r) { return r.au; }).filter(Boolean).sort();
      return { k: k, rep: m[0], m: m, t: ts.length ? Math.min.apply(null, ts) : null, v: Math.max.apply(null, m.map(function (r) { return r.v || 0; })) || null, au: aus[0] || null,
        tr: m.some(function (r) { return r.tr; }), sc: m.some(function (r) { return r.sc; }), av: m.some(function (r) { return r.av === true; }), evs: m.map(function (r) { return r.ev; }) };
    });
  };
  function famName(f) { return shortName(f.rep.n).replace(/\s*\b(Acc|Dist|Accumulating|Distributing|USD|EUR)\b/g, "").replace(/\s+/g, " ").trim(); }
  function evWords(evs) { var a = evs.indexOf("A") >= 0, t = evs.indexOf("T") >= 0; return a && t ? "thesaurierend oder ausschüttend" : t ? "thesaurierend" : a ? "ausschüttend" : ""; }
  function euro10k(t) { return isNum(t) ? nf(t * 100, 0) + " €" : "–"; }
  function ausLand(l) { return ({ "Vereinigte Staaten": "den USA", "USA": "den USA", "Vereinigtes Königreich": "Großbritannien", "Niederlande": "den Niederlanden", "Schweiz": "der Schweiz", "Türkei": "der Türkei" })[l] || l; }
  function maxDrawdown(serie) {
    if (!serie || !serie.w || serie.w.length < 20) return null;
    var peak = serie.w[0], mdd = 0, at = 0;
    serie.w.forEach(function (v, i) { if (v > peak) peak = v; var d = v / peak - 1; if (d < mdd) { mdd = d; at = i; } });
    var start = Date.parse(serie.von + "T00:00:00Z");
    return { mdd: mdd * 100, jahr: new Date(start + at * 7 * 864e5).getUTCFullYear(), seit: new Date(start).getUTCFullYear() };
  }

  function famCount(g, L) {
    if (!g || !g.isins || !L) return null;
    return W.familien(g.isins.map(function (i) { return L.by[i]; }).filter(Boolean)).length;
  }
  function korbCard(K, G, L) {
    var gs = K.ix.map(function (k) { return G[k]; }).filter(Boolean);
    if (!gs.length) return "";
    var n = 0, ts = []; gs.forEach(function (g) { n += famCount(g, L) || 0; g.isins.forEach(function (i) { var r = L.by[i]; if (r && isNum(r.t)) ts.push(r.t); }); });
    var labels = gs.map(function (g) { return g.label; }).join(" · ");
    return '<a class="ew-korb" href="#/etfs/korb/' + K.k + '"><span class="ew-korb__t"><b>' + esc(K.t) + '</b><span>' + esc(K.s) + '</span><small>' + n + ' ETFs · ab ' + ter(ts.length ? Math.min.apply(null, ts) : null) + ' im Jahr · ' + esc(labels) + '</small></span><i aria-hidden="true">›</i></a>';
  }
  function steps(on) {
    var S = [["1", "Korb wählen", "Was willst du besitzen?"], ["2", "ETF wählen", "Gleicher Inhalt, andere Kosten"], ["3", "Förderung rechnen", "Was der Staat dazulegt"]];
    return '<ol class="ew-steps">' + S.map(function (s, i) { return '<li class="' + (i + 1 === on ? "on" : i + 1 < on ? "done" : "") + '"><b>' + s[0] + '</b><span>' + esc(s[1]) + '</span></li>'; }).join("") + '</ol>';
  }
  function glossRail() {
    return '<section class="ew-sec">' + head("In 30 Sekunden erklärt") + '<div class="ew-glr">' + ["index", "ter", "ev", "sri", "repl", "avd"].map(function (k) {
      return '<button type="button" class="ew-glc" data-gl="' + k + '"><b>' + esc(GLOSSAR[k][0]) + '</b><span>' + esc(GLOSSAR[k][1].split(". ")[0]) + '.</span></button>'; }).join("") + '</div></section>';
  }

  /* Korb: ein oder mehrere Indizes, jeweils in einfachen Worten, dann zum Index. */
  W.korb = function (key) {
    var K = KOERBE.filter(function (x) { return x.k === key; })[0];
    if (!K) return W.home();
    var root = render(loading(), DM_BASE);
    Promise.all([W.liste(), W.gruppen()]).then(function (res) {
      var L = res[0], G = {}; res[1].index.forEach(function (g) { G[g.k] = g; });
      var cards = K.ix.map(function (k) {
        var g = G[k]; if (!g) return "";
        var fam = W.familien(g.isins.map(function (i) { return L.by[i]; }).filter(Boolean));
        var ts = fam.map(function (f) { return f.t; }).filter(isNum), tx = IDX_TXT[k] || ["", ""];
        return '<a class="ew-idxc" href="#/etfs/index/' + esc(k) + '"><p class="ew-eb">' + esc(g.label) + '</p><b>' + esc(tx[0]) + '</b><span>' + esc(tx[1]) + '</span>' +
          '<small>' + fam.length + ' ETFs von ' + new Set(fam.map(function (f) { return f.rep.e; })).size + ' Anbietern · Kosten ' + ter(ts.length ? Math.min.apply(null, ts) : null) + ' bis ' + ter(ts.length ? Math.max.apply(null, ts) : null) + '</small><i aria-hidden="true">ETFs ansehen ›</i></a>';
      }).join("");
      var hint = K.ix.length > 1 ? '<p class="ew-note">' + esc(K.t) + ' gibt es als mehrere Indizes. Sie unterscheiden sich darin, wie viele Firmen und Länder dazugehören.</p>' : "";
      root.querySelector(".ew").innerHTML = '<section class="ew-ghero"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a>' + steps(2) + '<h1 class="ew-lt">' + esc(K.t) + '</h1><p class="ew-lead">' + esc(K.s) + '</p></section>' + hint + '<div class="ew-idxl">' + cards + '</div>';
      VS.dm([], L.meta.generatedAt);
    }).catch(fail);
  };

  /* Index: erst die einfache Wahrheit, dann drei Fakten-Karten, dann alle Fonds (Klassen gefaltet). */
  W.index = function (key) {
    var root = render(loading(), DM_BASE);
    Promise.all([W.liste(), W.gruppen()]).then(function (res) {
      var L = res[0], g = res[1].index.filter(function (x) { return x.k === key; })[0];
      if (!g) { root.querySelector(".ew").innerHTML = U.blank("Diese Indexgruppe gibt es nicht."); return; }
      var all = W.familien(g.isins.map(function (i) { return L.by[i]; }).filter(Boolean));
      var korb = KOERBE.filter(function (K) { return K.ix.indexOf(key) >= 0; })[0];
      var tx = IDX_TXT[key];
      var st = { wo: "", ev: "", av: false, sort: "t" };
      var ts = all.map(function (f) { return f.t; }).filter(isNum), tmin = ts.length ? Math.min.apply(null, ts) : null, tmax = ts.length ? Math.max.apply(null, ts) : null;
      var seg = function (id, label, opts) { return '<div class="ew-segw"><span>' + label + '</span><div class="ew-seg" role="group" data-k="' + id + '">' + opts.map(function (o, i) { return '<button type="button" data-v="' + o[0] + '" aria-pressed="' + (i === 0) + '">' + esc(o[1]) + '</button>'; }).join("") + '</div></div>'; };
      var html = '<section class="ew-ghero"><a class="ew-back" href="' + (korb ? "#/etfs/korb/" + korb.k : "#/etfs") + '">‹ ' + esc(korb ? korb.t : "ETF-Welt") + '</a>' + steps(2) +
        '<p class="ew-eb">Index ' + gl("index") + '</p><h1 class="ew-lt">' + esc(g.label) + '</h1>' +
        '<p class="ew-lead">' + (tx ? esc(tx[0] + ", " + tx[1] + ". ") : "") + all.length + ' ETFs von ' + new Set(all.map(function (f) { return f.rep.e; })).size + ' Anbietern bilden diesen Index nach.</p></section>' +
        '<section class="ew-truth"><b>Gut zu wissen</b><p>Alle diese ETFs kaufen dieselben Firmen. Der Unterschied liegt vor allem in den Kosten: ' + ter(tmin) + ' bis ' + ter(tmax) + ' im Jahr. Bei 10.000 € sind das ' + euro10k(tmin) + ' bis ' + euro10k(tmax) + ' im Jahr.</p></section>' +
        '<section class="ew-sec ew-pickf">' + seg("wo", "Wo kaufst du?", [["", "Egal"], ["tr", "Trade Republic"], ["sc", "Scalable"]]) +
        seg("ev", "Was soll mit Dividenden passieren? " + gl("ev"), [["", "Egal"], ["T", "Wieder anlegen"], ["A", "Auszahlen"]]) +
        '<label class="ew-chk"><input type="checkbox" id="ew-avf"><span>Nur fürs Altersvorsorgedepot zugelassene ' + gl("avd") + '</span></label></section>' +
        '<section class="ew-sec">' + head("Nach Fakten sortiert", { sub: "Drei Blickwinkel auf dieselbe Auswahl. Keine Empfehlung." }) + '<div class="ew-picks" id="ew-picks"></div></section>' +
        '<section class="ew-sec">' + head("Alle ETFs auf diesen Index", { sub: "Varianten desselben Fonds stehen zusammen" }) + gl("varianten", "Was sind Varianten") +
        '<div class="ew-sort" role="group" aria-label="Sortierung">' + [["t", "Kosten"], ["v", "Größe"], ["1J", "1 Jahr"]].map(function (s) { return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (s[0] === st.sort) + '">' + s[1] + '</button>'; }).join("") + '</div>' +
        '<div class="ew-list" id="ew-fams"></div></section>' +
        '<details class="ew-more"><summary>Ausführlich: Wertentwicklung der fünf größten im Vergleich</summary><div class="ew-card ew-chart"><div class="ew-mline" id="ew-mline">' + loading() + '</div></div></details>';
      root.querySelector(".ew").innerHTML = html;
      function pool() {
        return all.filter(function (f) {
          if (st.wo === "tr" && !f.tr) return false; if (st.wo === "sc" && !f.sc) return false;
          if (st.ev && f.evs.indexOf(st.ev) < 0) return false; if (st.av && !f.av) return false; return true;
        });
      }
      function pickCard(label, f, fact) {
        if (!f) return "";
        return '<a class="ew-pick" href="#/etf/' + esc(f.rep.i) + '"><p class="ew-eb">' + esc(label) + '</p><span class="ew-pick__id">' + mono(f.rep.e, f.rep.el) + '<span><b>' + esc(famName(f)) + '</b><small>' + esc(f.rep.el || "") + (f.m.length > 1 ? " · " + f.m.length + " Varianten" : "") + '</small></span></span>' +
          '<span class="ew-pick__f">' + fact + '</span>' +
          '<span class="ew-pick__k"><span><small>Kosten</small><b>' + ter(f.t) + '</b></span><span><small>Größe</small><b>' + vol(f.v) + '</b></span><span><small>Seit</small><b>' + (f.au ? f.au.slice(0, 4) : "–") + '</b></span></span></a>';
      }
      function paint() {
        var P = pool(), withT = P.filter(function (f) { return isNum(f.t); });
        var cheap = withT.slice().sort(function (a, b) { return a.t - b.t || (b.v || 0) - (a.v || 0); })[0];
        var big = P.filter(function (f) { return f.v; }).sort(function (a, b) { return b.v - a.v; })[0];
        var old = P.filter(function (f) { return f.au; }).sort(function (a, b) { return a.au < b.au ? -1 : 1; })[0];
        root.querySelector("#ew-picks").innerHTML = P.length ? pickCard("Niedrigste Kosten", cheap, cheap ? "Bei 10.000 € kostet er " + euro10k(cheap.t) + " im Jahr." : "") +
          pickCard("Größter Fonds", big, big ? vol(big.v) + " stecken darin." : "") +
          pickCard("Am längsten am Markt", old, old ? "Gibt es seit " + old.au.slice(0, 4) + "." : "") : '<p class="ew-note">Mit dieser Auswahl gibt es keinen ETF auf diesen Index. Lockere einen Filter.</p>';
        var sorted = P.slice().sort(function (a, b) {
          if (st.sort === "v") return (b.v || 0) - (a.v || 0);
          if (st.sort === "1J") { var x = a.rep.p && a.rep.p["1J"], y = b.rep.p && b.rep.p["1J"]; return (isNum(y) ? y : -1e9) - (isNum(x) ? x : -1e9); }
          return (isNum(a.t) ? a.t : 99) - (isNum(b.t) ? b.t : 99) || (b.v || 0) - (a.v || 0);
        });
        root.querySelector("#ew-fams").innerHTML = sorted.map(function (f) {
          return '<a class="ew-fam" href="#/etf/' + esc(f.rep.i) + '">' + mono(f.rep.e, f.rep.el) + '<span class="ew-fam__b"><b>' + esc(famName(f)) + '</b><small>' + esc(f.rep.el || "") + (isNum(f.v) ? ' · ' + vol(f.v) : '') + (evWords(f.evs) ? " · " + esc(evWords(f.evs)) : "") + '</small>' +
            '<span class="ew-badges">' + (f.tr ? "<i>TR</i>" : "") + (f.sc ? "<i>SC</i>" : "") + (f.av ? '<i class="l">AV</i>' : "") + (f.m.length > 1 ? "<i>" + f.m.length + " Varianten</i>" : "") + '</span></span>' +
            '<span class="ew-fam__r"><b>' + ter(f.t) + '</b><small>' + (st.sort === "1J" ? pctTxt(f.rep.p && f.rep.p["1J"]) + " 1 J." : "im Jahr") + '</small></span></a>';
        }).join("");
      }
      root.querySelector(".ew-pickf").addEventListener("click", function (ev) {
        var b = ev.target.closest(".ew-seg button"); if (!b) return; var grp = b.parentNode;
        st[grp.getAttribute("data-k")] = b.getAttribute("data-v"); [].forEach.call(grp.children, function (x) { x.setAttribute("aria-pressed", x === b); }); paint();
      });
      root.querySelector("#ew-avf").addEventListener("change", function () { st.av = this.checked; paint(); });
      root.querySelector(".ew-sort").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; st.sort = b.getAttribute("data-s"); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); paint(); });
      paint();
      root.querySelector(".ew-more").addEventListener("toggle", function () {
        if (!this.open || this._drawn) return; this._drawn = true;
        var top = all.slice().sort(function (a, b) { return (b.v || 0) - (a.v || 0); }).slice(0, 10).map(function (f) { return f.rep; });
        Promise.all(top.map(function (r) { return W.detail(r.i); })).then(function (ds) {
          root.querySelector("#ew-mline").innerHTML = multiLine(ds.map(function (d, i) { var w = d && SERIE && SERIE.zeitraum(d.serie, 53); return w ? { r: top[i], w: w } : null; }).filter(Boolean).slice(0, 5));
        });
      });
      VS.dm([], L.meta.generatedAt);
    }).catch(fail);
  };

  /* ETF-Seite, einfacher Teil (Owner 27.12.2026: „weniger Text, mehr Icons und Grafiken“): Kacheln statt Sätze. */
  function ico(g) { return '<span class="ew-ti__ico" aria-hidden="true">' + (U ? U.glyph(g, 17) : "") + '</span>'; }
  function tile(cls, g, label, key, body) {
    return '<div class="ew-ti ' + cls + '"><div class="ew-ti__h">' + ico(g) + '<span>' + esc(label) + '</span>' + (key ? gl(key) : "") + '</div>' + body + '</div>';
  }
  var LAND_FARBE = ["#c8f531", "var(--ew-ink)", "var(--ew-mute)"];
  function landBar(la) {
    var top = la.slice(0, 3).filter(function (x) { return x[1] >= 1; }), rest = Math.max(0, 100 - top.reduce(function (s, x) { return s + x[1]; }, 0));
    var seg = top.map(function (x, i) { return '<i style="width:' + x[1] + '%;background:' + LAND_FARBE[i] + '"></i>'; }).join("") + (rest > 0.5 ? '<i style="width:' + rest + '%" class="rest"></i>' : "");
    var leg = top.map(function (x, i) { return '<span><em style="background:' + LAND_FARBE[i] + '"></em>' + esc(x[0]) + ' ' + nf(x[1], 0) + ' %</span>'; }).join("") + (rest > 0.5 ? '<span><em class="rest"></em>Rest ' + nf(rest, 0) + ' %</span>' : "");
    return '<div class="ew-land"><div class="ew-land__bar">' + seg + '</div><div class="ew-land__leg">' + leg + '</div></div>';
  }
  function glance(r, d, A, H, L) {
    var tx = r.ix && IDX_TXT[r.ix];
    var same = r.ix ? W.familien(L.rows.filter(function (x) { return x.ix === r.ix && !x.us; })) : [];
    var tmin = same.map(function (f) { return f.t; }).filter(isNum), tlow = tmin.length > 1 ? Math.min.apply(null, tmin) : null;
    var dd = maxDrawdown(d.serie), out = [];
    var top = (H || []).slice(0, 3), mx = top.length ? top[0][1] : 1;
    out.push(tile("is-wide", "pie", "Was du besitzt", r.ix ? "index" : null,
      (isNum(r.hn) ? '<b class="ew-ti__big">' + nf(r.hn) + '</b><small>Wertpapiere' + (tx ? " · " + esc(tx[1]) : "") + '</small>'
        : '<b class="ew-ti__mid">' + esc(tx ? tx[0] : "Keine Bestandsliste") + '</b>' + (tx ? '<small>' + esc(tx[1]) + '</small>' : "")) +
      (top.length ? '<div class="ew-top3">' + top.map(function (p) { return '<div><span>' + esc(p[0]) + '</span><i><em style="width:' + Math.max(4, p[1] / mx * 100) + '%"></em></i><b>' + nf(p[1] / 100, 1) + ' %</b></div>'; }).join("") + '</div>' : "") +
      (A && A.la && A.la.length ? landBar(A.la) : "")));
    var guenstig = isNum(r.t) && isNum(tlow) && r.t <= tlow + 1e-9;
    var kosten = tile(r.ev ? "" : "is-wide", "target", "Kosten", "ter", isNum(r.t)
      ? '<b class="ew-ti__big">' + ter(r.t) + '</b><small>pro Jahr · ' + euro10k(r.t) + ' bei 10.000 €</small>' +
        (isNum(tlow) ? (guenstig ? '<span class="ew-badge">Günstigster seines Index</span>' : '<span class="ew-badge is-mute">Gleicher Index ab ' + ter(tlow) + '</span>') : "")
      : '<b class="ew-ti__mid">Nicht geliefert</b><small>steht im Basisinformationsblatt</small>');
    out.push(kosten);
    if (r.ev) out.push(tile("", r.ev === "T" ? "pulse" : "bars", "Dividenden", "ev", r.ev === "T"
      ? '<b class="ew-ti__mid">Wieder angelegt</b><small>thesaurierend, Erträge bleiben im ETF</small>'
      : '<b class="ew-ti__mid">Ausgezahlt</b><small>ausschüttend, Erträge aufs Konto</small>'));
    var scale = ""; for (var i = 1; i <= 7; i++) scale += '<i' + (i === r.s ? ' class="on"' : i < (r.s || 0) ? ' class="in"' : "") + '>' + i + '</i>';
    out.push(tile("is-wide", "wave", "Schwankung", "sri",
      '<div class="ew-risk">' + (isNum(r.s) ? '<div class="ew-risk__sri"><div class="ew-sri ew-sri--sm">' + scale + '</div><small>Risikoklasse ' + r.s + ' von 7' + (r.sEst ? " (berechnet)" : "") + '</small></div>' : "") +
      (dd ? '<div class="ew-risk__dd"><b class="ew-ti__big is-neg">' + nf(dd.mdd, 0) + ' %</b><small>größter Rückgang seit ' + dd.seit + ' · Tiefpunkt ' + dd.jahr + '</small></div>' : "") + '</div>'));
    if (r.v) {
      var rank = same.length > 1 ? same.filter(function (f) { return (f.v || 0) > r.v; }).length + 1 : 0;
      out.push(tile("", "bars", "Größe", "vol", '<b class="ew-ti__big is-sm">' + vol(r.v) + '</b>' + (rank ? '<small>Platz ' + rank + ' von ' + same.length + ' auf diesen Index</small>' : '<small>Fondsvolumen</small>')));
    }
    var ok = function (on, n, alt) { return '<span class="ew-buy' + (on ? " is-on" : "") + '">' + (U ? U.glyph(on ? "check" : "x", 14) : "") + esc(n) + (alt ? '<small>' + esc(alt) + '</small>' : "") + '</span>'; };
    out.push(tile(r.v ? "" : "is-wide", "check", "Wo kaufen", "avd", '<div class="ew-buys">' + ok(r.tr, "Trade Republic") + ok(r.sc, "Scalable") +
      ok(r.av === true, "AV-Depot", r.av === false ? "nicht zugelassen" : r.av === true ? "" : "offen") + '</div>'));
    return '<section class="ew-sec">' + head("Auf einen Blick") + '<div class="ew-tiles">' + out.join("") + '</div></section>';
  }
  /* Detailteil: je Thema ein eigenes Aufklapp-Element mit Icon und Kurzfassung statt eines langen Blocks. */
  function acc(g, title, sub, body, nohead) {
    if (!body) return "";
    return '<details class="ew-acc' + (nohead ? " ew-acc--nohead" : "") + '"><summary>' + ico(g) + '<span class="ew-acc__t"><b>' + esc(title) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : "") + '</span></summary><div class="ew-acc__b">' + body + '</div></details>';
  }
  function details(r, d, A, H, F) {
    var nVen = [r.tr, r.sc, r.xe, r.tg].filter(Boolean).length;
    var q = quantBlock(r, A, F) + valBlock(A);
    return '<section class="ew-sec">' + head("Im Detail") + '<div class="ew-accs">' +
      acc("spark", "Quant und Bewertung", isNum(r.q) ? "Quant-Gesamtwert " + nf(r.q, 0) + " von 100" : "Qualität der Aktien im ETF", q, false) +
      acc("list", "Alle Positionen", H && H.length ? (isNum(r.hn) ? nf(r.hn) + " Wertpapiere" : "") + (A && isNum(A.top10) ? " · Top 10 = " + nf(A.top10, 0) + " %" : "") : "noch keine Bestandsliste", holdBlock(r, H, A, F), false) +
      acc("grid", "Länder und Branchen", A && A.la && A.la[0] ? A.la[0][0] + " " + nf(A.la[0][1], 0) + " %" + (A.se && A.se[0] ? " · " + A.se[0][0] + " " + nf(A.se[0][1], 0) + " %" : "") : "", mixBlock(A), false) +
      acc("target", "Kosten und Aufbau", [isNum(r.t) ? ter(r.t) + " im Jahr" : "", repl(r)].filter(Boolean).join(" · "), costBlock(r, d), true) +
      acc("wave", "Risiko", isNum(r.s) ? "Risikoklasse " + r.s + " von 7" + (d.ri ? " · Schwankung " + nf(d.ri.vol, 0) + " % im Jahr" : "") : "", riskBlock(r, d), true) +
      acc("check", "Wo handelbar", nVen + " von 4 Handelsplätzen", tradeBlock(r), true) + '</div></section>';
  }
  function variants(r, L) {
    if (!r.ix && !r.e) return "";
    var fam = W.familien(L.rows.filter(function (x) { return x.e === r.e && x.ix === r.ix && !x.us; })).filter(function (f) { return f.m.some(function (x) { return x.i === r.i; }); })[0];
    if (!fam || fam.m.length < 2) return "";
    return '<section class="ew-sec">' + head("Varianten dieses ETFs", { sub: "Gleicher Fonds, gleiche Aktien" }) + gl("varianten", "Was sind Varianten") + '<div class="ew-vars">' + fam.m.map(function (x) {
      var cur = /\bEUR\b/.test(x.n) ? "Euro" : /\bUSD\b/.test(x.n) ? "Dollar" : x.w === "EUR" ? "Euro" : x.w === "USD" ? "Dollar" : (x.w || "");
      return '<a class="ew-var' + (x.i === r.i ? " on" : "") + '" href="#/etf/' + esc(x.i) + '"><b>' + (x.ev === "T" ? "Thesaurierend" : x.ev === "A" ? "Ausschüttend" : "Variante") + '</b><small>' + esc(cur) + ' · ' + ter(x.t) + (x.au ? " · seit " + x.au.slice(0, 4) : "") + (x.tr ? " · TR" : "") + (x.sc ? " · SC" : "") + '</small></a>'; }).join("") + '</div></section>';
  }
  function cheaperAlt(r, L) {
    if (!r.ix) return "";
    var fam = W.familien(L.rows.filter(function (x) { return x.ix === r.ix && !x.us; })).filter(function (f) { return !f.m.some(function (x) { return x.i === r.i; }); });
    var alt = fam.filter(function (f) { return isNum(f.t); }).sort(function (a, b) { return a.t - b.t || (b.v || 0) - (a.v || 0); }).slice(0, 3);
    if (!alt.length) return "";
    return '<section class="ew-sec">' + head("Gleicher Index, andere Anbieter", { sub: "nach Kosten sortiert", href: "#/etfs/index/" + r.ix, link: "Alle" }) + '<div class="ew-list">' + alt.map(function (f) {
      return '<a class="ew-fam" href="#/etf/' + esc(f.rep.i) + '">' + mono(f.rep.e, f.rep.el) + '<span class="ew-fam__b"><b>' + esc(famName(f)) + '</b><small>' + esc(f.rep.el || "") + (isNum(f.v) ? ' · ' + vol(f.v) : '') + '</small><span class="ew-badges">' + (f.tr ? "<i>TR</i>" : "") + (f.sc ? "<i>SC</i>" : "") + (f.av ? '<i class="l">AV</i>' : "") + '</span></span><span class="ew-fam__r"><b>' + ter(f.t) + '</b><small>im Jahr</small></span></a>'; }).join("") + '</div></section>';
  }

  W.home = function () {
    var root = render('<section class="ew-hero ew-hero--wait">' + loading("Die ETF-Welt wird geladen …") + '</section>', DM_BASE);
    Promise.all([W.start(), W.liste(), W.gruppen()]).then(function (res) {
      var S = res[0], L0 = res[1], G0 = {}; res[2].index.forEach(function (g) { G0[g.k] = g; });
      var A = S.anzahl;
      var start = '<section class="ew-intro ew-intro--start"><p class="ew-eb">ETF-Welt · Altersvorsorgedepot 2027</p><h1 class="ew-lt">Dein Weg zum Altersvorsorgedepot</h1>' +
        '<p class="ew-lead">Ab 2027 legt der Staat bis zu 540 € im Jahr dazu, plus bis zu 300 € je Kind. In wenigen Minuten zu deinem ETF.</p></section>' +
        '<a class="ew-fhero" href="#/etfs/finder"><span class="ew-fhero__top"><span class="vu-hud" style="--vu-hud:48px">' + VS.glyph("check", 24) + '</span><span class="ew-fhero__tag">Start hier</span></span><b>ETF-Finder</b><span>4 Fragen in Alltagssprache, mehrere Antworten möglich. Danach siehst du alle passenden ETFs, sortiert nach Kosten oder Wertentwicklung.</span></a>' +
        '<div class="ew-hub">' + VS.navcard({ href: "#/etfs?alle=1&av=1&sort=t", glyph: "list", title: "ETF-Screener", sub: "Alle " + nf(A.alle) + " ETFs filtern und sortieren" }) +
        VS.navcard({ href: "#/foerderung", glyph: "star", title: "Förderrechner", sub: "Was der Staat dazulegt" }) +
        VS.navcard({ href: "#/rechner", glyph: "line", title: "Was wird daraus?", sub: "Dein Sparplan bis zur Rente" }) +
        VS.navcard({ href: "#/etfs/vergleich", glyph: "bars", title: "ETF-Vergleich", sub: "Bis zu vier ETFs nebeneinander" }) + '</div>' +
        '<section class="ew-sec">' + head("Oder direkt nach Korb stöbern", { sub: "Was willst du besitzen?" }) + '</section><section class="ew-korbl">' + KOERBE.map(function (K) { return korbCard(K, G0, L0); }).join("") + '</section>';
      var intro = '<section class="ew-intro ew-intro--all"><p class="ew-eb">Für alle, die schon wissen, was sie suchen</p><h2 class="ew-mt2">Alle ' + nf(A.alle) + ' ETFs entdecken</h2>' +
        '<p class="ew-lead">' + nf(A.tradeRepublic) + ' bei Trade Republic, ' + nf(A.scalable) + ' bei Scalable, ' + nf(A.avd) + ' nach heutigem Stand fürs Altersvorsorgedepot zugelassen.</p>' + find() + chips(QUICK) + '</section>';
      var R = {}; S.reihen.forEach(function (r) { R[r.id] = r; });
      var groups = '<section class="ew-sec">' + head("Gleicher Index, viele Anbieter", { sub: "Derselbe Index, unterschiedliche Kosten, Größe und Wertentwicklung", href: "#/etfs/indizes", link: "Alle" }) +
        '<div class="ew-grid2">' + S.gruppen.slice(0, 16).map(function (g) { return groupTile(g, famCount(G0[g.k], L0)); }).join("") + '</div></section>';
      var themes = '<section class="ew-sec">' + head("Themen", { sub: "Median der Wertentwicklung über 1 Jahr, Anteil im Plus", href: "#/etfs?th=*" }) + '<div class="ew-rail" role="list" aria-label="Themen">' +
        S.themen.map(themeTile).join("") + '</div></section>';
      var order = ["re-welt", "re-usa", "quant", "kosten", "re-europa", "re-deutschland", "re-em", "dividende", "esg", "anleihen", "geldmarkt", "re-japan", "re-asien", "re-china", "re-indien", "immo", "neu", "nurtr"];
      var tools = '<section class="ew-sec ew-tools">' + head("Werkzeuge") + '<div class="ew-grid2">' +
        tool("#/etfs/roentgen", "Depot-Röntgen", "Was steckt in mehreren ETFs zusammen? Doppelte Aktien, Länder, Quant") +
        tool("#/etfs/vergleich", "ETF-Vergleich", "Zwei bis vier ETFs nebeneinander, mit Überschneidung") +
        tool("#/foerderung", "Förderrechner", "Was der Staat ab 2027 im Altersvorsorgedepot dazulegt") +
        tool("#/etfs?merk=1", "Merkliste", "Deine gemerkten ETFs auf diesem Gerät") + '</div></section>';
      var html = start + glossRail() + intro + (R.top10 ? top10(R.top10) : "") + groups;
      order.forEach(function (id, i) { if (R[id]) html += railSec(R[id], id === "quant" ? { quant: true, tag: "Quant" } : null); if (i === 2) html += themes; });
      html += browse(S) + tools;
      root.querySelector(".ew").innerHTML = html;
      VS.dm([], S.generatedAt);
    }).catch(fail);
  };
  function tool(href, t, s) { return '<a class="ew-tool" href="' + href + '"><b>' + esc(t) + '</b><span>' + esc(s) + '</span><i aria-hidden="true">›</i></a>'; }
  function groupTile(g, nf0) {
    return '<a class="ew-gt" href="#/etfs/index/' + esc(g.k) + '"><span class="ew-gt__t"><b>' + esc(g.label) + '</b><small>' + (nf0 || g.n) + ' ETFs · ' + g.anbieter + ' Anbieter · ab ' + ter(g.tMin) + '</small></span><span class="ew-gt__s">' + spark(g.spark, 64, 30, g.groesster && g.groesster[4]) + '</span></a>';
  }
  function themeTile(t) {
    var share = t.mitP ? Math.round(t.plus / t.mitP * 100) : 0;
    return '<a class="ew-theme" role="listitem" href="#/etfs/thema/' + esc(t.k) + '">' + (U ? U.themeHud(THEME_ICON[t.k] || "unternehmen", 58) : "") +
      '<span class="ew-theme__c"><b>' + esc(t.label) + '</b><span class="ew-theme__m">' + chg(t.median) + '</span><span class="ew-bar"><i style="width:' + share + '%"></i></span><small>' + t.plus + ' von ' + t.mitP + ' im Plus · ' + t.n + ' ETFs</small></span></a>';
  }
  function browse(S) {
    var kl = KLASSEN.map(function (k) { return [k, "#/etfs?kl=" + encodeURIComponent(k)]; });
    var re = Object.keys(REGION).map(function (k) { return [REGION[k], "#/etfs?re=" + k]; });
    var st = Object.keys(STIL).map(function (k) { return [STIL[k], "#/etfs?sti=" + k]; });
    return '<section class="ew-sec ew-browse">' + head("Stöbern") + '<p class="ew-eb">Anlageklasse</p>' + chips(kl) + '<p class="ew-eb">Region</p>' + chips(re) + '<p class="ew-eb">Strategie</p>' + chips(st) + '</section>';
  }
  function fail(e) {
    /* Vor dem ersten Lauf des Erzeugers (Datenzweig, pendingFirstRun) fehlt die ETF-Welt: dann die bisherige Ansicht. */
    if (e && /HTTP 404/.test(e.message || "") && !W.missing) { W.missing = true; if (VS.go) return VS.go(location.hash); }
    var el = document.querySelector(".ew"); if (el) el.innerHTML = U ? U.blank("Die ETF-Daten sind gerade nicht erreichbar. Bitte später erneut versuchen.") : "Nicht erreichbar";
    if (global.console) console.error(e);
  }

  /* ------------------------------------------------------------ ETF-Finder (19.12.2026)
     Vier Fragen nach Eigenschaften des ETFs (nie nach der Person), je mehrere Antworten möglich.
     Das Ergebnis blendet nichts aus: Was passt, steht oben; der Rest darunter mit dem Grund. Keine Empfehlung. */
  var FQ = [
    { k: "korb", t: "Was willst du besitzen?", lead: "Wähle einen oder mehrere Körbe. Welchen ETF du nimmst, kommt danach.", o: KOERBE.map(function (K) { return [K.k, K.t, K.s]; }) },
    { k: "div", t: "Was soll mit den Dividenden passieren?", lead: "Firmen zahlen einen Teil ihres Gewinns aus. Der ETF kann das Geld für dich wieder anlegen oder dir auszahlen.", o: [
      ["T", "Automatisch wieder anlegen", "Das Geld bleibt im ETF und wächst mit. Im Namen steht dann oft „Acc“ (thesaurierend)."],
      ["A", "Aufs Konto zahlen", "Ein paar Mal im Jahr kommt Geld auf dein Verrechnungskonto. Im Namen steht dann oft „Dist“ (ausschüttend)."]] },
    { k: "depot", t: "Wo willst du kaufen?", lead: "Kreuze alle Broker an, die für dich infrage kommen.", o: [
      ["tr", "Trade Republic", ""], ["sc", "Scalable Capital", ""]] },
    { k: "bau", t: "Wie soll der ETF die Firmen halten?", lead: "Beide Wege sind in der EU streng geregelt. Der Unterschied ist klein.", o: [
      ["phys", "Er kauft die Aktien selbst", "Der Fonds besitzt die Firmen wirklich. Am einfachsten zu verstehen (physisch)."],
      ["swap", "Über ein Tauschgeschäft mit einer Bank", "Eine Bank zahlt dem Fonds die Entwicklung des Index. Oft etwas günstiger, dafür ein kleines Risiko, falls die Bank ausfällt. Im Namen steht dann „Swap“."]] }];
  var FSORT = [["t", "Kosten"], ["1J", "1 Jahr"], ["3J", "3 Jahre"], ["5J", "5 Jahre"], ["10J", "10 Jahre"], ["v", "Größe"]];
  function fAns() { var a = store().finder || {}; FQ.forEach(function (q) { if (!Array.isArray(a[q.k])) a[q.k] = []; }); return a; }
  function fSave(a) { var s = store(); s.finder = a; save(s); }
  function fMiss(r, a) {
    var m = [], sw = repl(r) === "Synthetisch (Swap)";
    if (r.av !== true) m.push("nicht fürs Altersvorsorgedepot zugelassen");
    if (a.div.length && a.div.indexOf(r.ev) < 0) m.push(r.ev === "A" ? "zahlt Dividenden aus" : r.ev === "T" ? "legt Dividenden wieder an" : "Angabe zu Dividenden fehlt noch");
    if (a.depot.length && !a.depot.some(function (d) { return r[d]; })) m.push("nicht bei " + a.depot.map(function (d) { return d === "tr" ? "Trade Republic" : "Scalable"; }).join(" oder "));
    if (a.bau.length && a.bau.indexOf(sw ? "swap" : "phys") < 0) m.push(sw ? "Tauschgeschäft mit einer Bank" : "kauft die Aktien selbst");
    return m;
  }
  W.finder = function (r) {
    var q = r.query || {}, a = fAns(), step = Math.max(1, Math.min(5, +(q.s || 1) || 1));
    if (step <= 4) {
      var Q = FQ[step - 1];
      var root = render('<section class="ew-finder"><div class="ew-fnav"><a class="vu-round" href="' + (step === 1 ? "#/etfs" : "#/etfs/finder?s=" + (step - 1)) + '" aria-label="Zurück">' + VS.glyph("back", 17) + '</a><b>Frage ' + step + ' von 4</b><a class="vu-round" href="#/etfs" aria-label="Schließen">' + VS.glyph("x", 17) + '</a></div>' +
        '<div class="ew-fbars">' + [1, 2, 3, 4].map(function (i) { return '<i class="' + (i <= step ? "on" : "") + '"></i>'; }).join("") + '</div>' +
        '<h1 class="ew-lt">' + esc(Q.t) + '</h1><p class="ew-lead">' + esc(Q.lead) + '</p><p class="ew-fmulti">Mehrere Antworten möglich. Nichts angekreuzt heißt: alles zeigen.</p>' +
        '<div class="ew-fopts" role="group" aria-label="' + esc(Q.t) + '">' + Q.o.map(function (o) { var on = a[Q.k].indexOf(o[0]) >= 0; return '<button type="button" class="ew-fopt" data-v="' + o[0] + '" aria-pressed="' + on + '"><span class="ew-fbox" aria-hidden="true">' + VS.glyph("check", 16) + '</span><span><b>' + esc(o[1]) + '</b>' + (o[2] ? '<small>' + esc(o[2]) + '</small>' : "") + '</span></button>'; }).join("") + '</div>' +
        '<a class="ew-btn ew-fnext" href="#/etfs/finder?s=' + (step + 1) + '">' + (step === 4 ? "Ergebnis zeigen" : "Weiter") + '</a>' +
        '<p class="ew-note ew-center">Wir fragen nur nach Eigenschaften des ETFs, nicht nach dir.</p></section>', DM_BASE);
      root.querySelector(".ew-fopts").addEventListener("click", function (ev) {
        var b = ev.target.closest("button"); if (!b) return; var v = b.getAttribute("data-v"), i = a[Q.k].indexOf(v);
        if (i >= 0) a[Q.k].splice(i, 1); else a[Q.k].push(v); b.setAttribute("aria-pressed", i < 0); fSave(a);
      });
      return;
    }
    var sort = FSORT.some(function (x) { return x[0] === q.sort; }) ? q.sort : "t";
    var root2 = render(loading("Dein Ergebnis wird zusammengestellt …"), DM_BASE);
    Promise.all([W.liste(), W.gruppen()]).then(function (res) {
      var L = res[0], G = {}; res[1].index.forEach(function (g) { G[g.k] = g; });
      var ks = a.korb.length ? KOERBE.filter(function (K) { return a.korb.indexOf(K.k) >= 0; }) : KOERBE;
      var label = function (k, v) { var Q = FQ.filter(function (x) { return x.k === k; })[0]; var o = Q.o.filter(function (x) { return x[0] === v; })[0]; return o ? o[1] : v; };
      var chipsA = [].concat(a.korb.map(function (v) { return label("korb", v); }), a.div.map(function (v) { return label("div", v); }), a.depot.map(function (v) { return label("depot", v); }), a.bau.map(function (v) { return label("bau", v); }));
      var right = function (x) { return sort === "t" ? '<b class="ew-num">' + ter(x.t) + '</b><small>pro Jahr</small>' : sort === "v" ? '<b class="ew-num">' + vol(x.v) + '</b><small>im Fonds</small>' : chg(x.p && x.p[sort]) + '<small>' + PERF[sort] + '</small>'; };
      var nPass = 0;
      var secs = ks.map(function (K) {
        return K.ix.map(function (k) {
          var g = G[k]; if (!g) return "";
          var rows = W.sortRows(g.isins.map(function (i) { return L.by[i]; }).filter(Boolean), sort);
          var pass = rows.filter(function (x) { return !fMiss(x, a).length; }), rest = rows.filter(function (x) { return fMiss(x, a).length; });
          nPass += pass.length;
          var tx = IDX_TXT[k];
          return '<section class="ew-sec ew-fres">' + head(g.label, { sub: (tx ? tx[0] + ", " + tx[1] + ". " : "") + pass.length + " von " + rows.length + " ETFs passen zu deinen Antworten.", href: "#/etfs/index/" + k, link: "Index" }) +
            (pass.length ? '<div class="ew-list">' + pass.slice(0, 8).map(function (x) { return row(x, { right: right }); }).join("") + '</div>' : '<p class="ew-note">Kein ETF auf diesen Index passt zu allen Antworten. Darunter siehst du, woran es liegt.</p>') +
            (pass.length > 8 ? '<details class="ew-more"><summary>Weitere ' + (pass.length - 8) + ' passende ETFs</summary><div class="ew-list">' + pass.slice(8).map(function (x) { return row(x, { right: right }); }).join("") + '</div></details>' : "") +
            (rest.length ? '<details class="ew-more"><summary>' + rest.length + ' passen nicht ganz, mit Grund</summary><div class="ew-list">' + rest.map(function (x) { return row(x, { right: right, note: fMiss(x, a).join(" · ") }); }).join("") + '</div></details>' : "") + '</section>';
        }).join("");
      }).join("");
      root2.querySelector(".ew").innerHTML = '<section class="ew-finder"><a class="ew-back" href="#/etfs/finder?s=1">‹ Antworten ändern</a>' +
        '<div class="ew-fchips">' + (chipsA.length ? chipsA.map(function (t) { return '<span>' + esc(t) + '</span>'; }).join("") : '<span>Keine Einschränkung</span>') + '</div>' +
        '<h1 class="ew-lt">' + nPass + ' ETFs passen zu deinen Antworten</h1><p class="ew-lead">Wir blenden nichts aus. Unter jedem Index steht, welche ETFs nicht ganz passen und warum. Alle ETFs auf einen Index kaufen dieselben Firmen; sie unterscheiden sich vor allem in Kosten und Wertentwicklung.</p>' +
        '<div class="ew-fsort" role="group" aria-label="Sortieren nach">' + FSORT.map(function (x) { return '<a href="#/etfs/finder?s=5&sort=' + x[0] + '" aria-pressed="' + (x[0] === sort) + '">' + esc(x[1]) + '</a>'; }).join("") + '</div>' +
        '<p class="ew-legend">Gleicher Name, zwei Einträge? Das sind Varianten desselben Fonds mit eigener WKN. ' + gl("varianten", "Varianten") + gl("ev", "Dividenden") + gl("repl", "Bauart") + '</p></section>' +
        secs + '<p class="ew-note">Sortiert nach Fakten aus den Basisinformationsblättern und Kursdaten. Vergangene Wertentwicklung ist kein verlässlicher Hinweis auf künftige. Keine Empfehlung und keine Anlageberatung.</p>';
      VS.dm([], L.meta.generatedAt);
    }).catch(fail);
  };

  /* ------------------------------------------------------------ Liste mit Filtern */
  var SORTS = [["v", "Größe"], ["t", "Kosten"], ["1J", "1 Jahr"], ["3J", "3 Jahre"], ["5J", "5 Jahre"], ["10J", "10 Jahre"], ["q", "Quant"], ["n", "Name"]];
  var PERF = { "1J": "1 Jahr", "3J": "3 Jahre", "5J": "5 Jahre", "10J": "10 Jahre" };
  function matches(r, st, terms) {
    if (st.tr && st.sc) { if (!r.tr && !r.sc) return false; } else { if (st.tr && !r.tr) return false; if (st.sc && !r.sc) return false; } if (st.av && r.av !== true) return false;
    if (st.xe === "0" && r.xe) return false;
    if (st.kl && r.kl !== st.kl) return false; if (st.re && r.re !== st.re) return false;
    if (st.th === "*" && !(r.th && r.th.length)) return false; if (st.th && st.th !== "*" && (r.th || []).indexOf(st.th) < 0) return false;
    if (st.sti && (r.sti || []).indexOf(st.sti) < 0) return false;
    if (st.e && r.e !== st.e) return false; if (st.ev && r.ev !== st.ev) return false;
    if (st.ix && r.ix !== st.ix) return false;
    if (st.us !== "1" && r.us) return false;
    if (st.maxt && !(isNum(r.t) && r.t <= +st.maxt)) return false;
    if (st.sri && !(isNum(r.s) && r.s <= +st.sri)) return false;
    if (st.merk && W.merk().indexOf(r.i) < 0) return false;
    if (terms.length) { var hay = (r.n + " " + r.i + " " + (r.wkn || "") + " " + (r.el || "") + " " + (r.ix ? (TX.LABELS.index[r.ix.split(":")[0]] || "") : "") + " " + (r.th || []).map(function (t) { return THEMEN[t]; }).join(" ")).toLowerCase(); for (var i = 0; i < terms.length; i++) if (hay.indexOf(terms[i]) < 0) return false; }
    return true;
  }
  function sortVal(r, k) { return PERF[k] ? r.p && r.p[k] : k === "v" ? r.v : k === "t" ? r.t : k === "pa5" ? r.pa5 : k === "q" ? r.q : r.n; }
  W.sortRows = function (rows, k) {
    var asc = k === "t" || k === "n";
    return rows.slice().sort(function (a, b) {
      var x = sortVal(a, k), y = sortVal(b, k);
      if (k === "n") return String(x).localeCompare(String(y), "de");
      if (!isNum(x) && !isNum(y)) return (b.v || 0) - (a.v || 0); if (!isNum(x)) return 1; if (!isNum(y)) return -1;
      return asc ? x - y || (b.v || 0) - (a.v || 0) : y - x;
    });
  };
  function repl(r) {
    if (r.sw) return "Synthetisch (Swap)";
    var t = String(r.rp || "");
    return /swap|synth/i.test(t) ? "Synthetisch (Swap)" : /sampl|optimi|stichprob/i.test(t) ? "Physisch (Auswahl)" : /phys|direct|direkt|voll/i.test(t) ? "Physisch" : t || "";
  }
  W.repl = repl;
  /* Klartext statt Acc/Dist/Swap: was mit den Dividenden passiert und wie der ETF die Firmen hält. */
  function plainKind(r) {
    var d = r.ev === "T" ? "Dividenden werden wieder angelegt" : r.ev === "A" ? "Dividenden kommen aufs Konto" : "Dividenden: Angabe fehlt noch";
    return d + " · " + (repl(r) === "Synthetisch (Swap)" ? "Tauschgeschäft mit einer Bank" : "kauft die Aktien selbst");
  }
  W.plainKind = plainKind;
  function row(r, o) {
    o = o || {};
    var badges = (r.tr ? '<i class="ew-b">TR</i>' : "") + (r.sc ? '<i class="ew-b">SC</i>' : "") + (r.av ? '<i class="ew-b ew-b--l">AV</i>' : "");
    var right = o.right ? o.right(r) : chg(r.p && r.p["1J"]) + '<small>1 Jahr</small>';
    return '<a class="ew-row" href="#/etf/' + esc(r.i) + '">' + mono(r.e, r.el) + '<span class="ew-row__n"><b>' + esc(shortName(r.n)) + '</b><span>' + esc(r.el || "Anbieter offen") + (r.au ? ' · seit ' + String(r.au).slice(0, 4) : "") + ' · ' + ter(r.t) + ' Kosten' + (isNum(r.v) ? ' · ' + vol(r.v) : "") + '</span><span class="ew-row__p">' + esc(plainKind(r)) + '</span>' + (o.note ? '<span class="ew-row__x">' + esc(o.note) + '</span>' : "") + '<span class="ew-row__b">' + badges + '</span></span>' +
      '<span class="ew-row__v">' + right + '</span></a>';
  }
  W.list = function (r) {
    var q = r.query || {};
    var st = { q: q.q || "", tr: q.tr === "1", sc: q.sc === "1", av: q.av === "1", xe: q.xe || "", kl: q.kl || "", re: q.re || "", th: q.th || "", sti: q.sti || "", e: q.e || "", ev: q.ev || "", ix: q.ix || "", us: q.us || "", maxt: q.maxt || "", sri: q.sri || "", merk: q.merk === "1", sort: q.sort || "v", limit: 40 };
    var title = st.merk ? "Merkliste" : st.th && st.th !== "*" ? THEMEN[st.th] || "Thema" : st.th === "*" ? "Themen-ETFs" : st.re ? (REGION[st.re] || st.re) + (st.kl ? " · " + st.kl : "") : st.kl ? st.kl : st.tr ? "Bei Trade Republic" : st.sc ? "Bei Scalable" : st.av ? "AV-Depot-fähig" : "Alle ETFs";
    var root = render('<section class="ew-listhead"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a><h1 class="ew-lt">' + esc(title) + '</h1>' +
      '<form class="ew-search" role="search" onsubmit="return false"><span aria-hidden="true">' + (U ? U.glyph("search", 18) : "⌕") + '</span><input id="ew-q" type="search" autocomplete="off" value="' + esc(st.q) + '" placeholder="Name, ISIN, WKN, Index, Thema" aria-label="ETFs durchsuchen"></form>' +
      '<div class="ew-fbar"><button type="button" class="ew-fbtn" id="ew-filter">' + VS.glyph("bars", 16) + 'Filter<i id="ew-fn"></i></button>' +
      '<div class="ew-chips ew-chips--tog" id="ew-tog">' + [["tr", "Trade Republic"], ["sc", "Scalable"], ["av", "AV-Depot-fähig"]].map(function (t) { return '<button type="button" class="ew-chip" data-k="' + t[0] + '" aria-pressed="' + !!st[t[0]] + '">' + t[1] + '</button>'; }).join("") + '</div></div>' +
      '<div class="ew-sort" role="group" aria-label="Sortierung">' + SORTS.map(function (s) { return '<button type="button" data-s="' + s[0] + '" aria-pressed="' + (st.sort === s[0]) + '">' + s[1] + '</button>'; }).join("") + '</div>' +
      '<p class="ew-count" id="ew-count" aria-live="polite"></p><p class="ew-legend">Gleicher Name, zwei Einträge? Das sind Varianten desselben Fonds mit eigener WKN. Sie unterscheiden sich im Auflagejahr, in den Kosten und darin, was mit den Dividenden passiert. ' + gl("varianten", "Varianten") + gl("ev", "Dividenden") + gl("repl", "Bauart") + '</p></section><div class="ew-list" id="ew-list">' + loading() + '</div><div id="ew-more"></div>', DM_BASE);
    var input = root.querySelector("#ew-q");
    if (q.fokus === "1") setTimeout(function () { input.focus(); }, 60);
    W.liste().then(function (L) {
      function paint() {
        var terms = st.q.toLowerCase().split(/\s+/).filter(Boolean);
        var hits = W.sortRows(L.rows.filter(function (x) { return matches(x, st, terms); }), st.sort);
        root.querySelector("#ew-count").textContent = nf(hits.length) + (hits.length === 1 ? " ETF" : " ETFs");
        var nFilter = ["kl", "re", "th", "sti", "e", "ev", "maxt", "sri"].filter(function (k) { return st[k]; }).length;
        root.querySelector("#ew-fn").textContent = nFilter ? " " + nFilter : "";
        var sk = st.sort;
        var right = sk === "t" ? function (x) { return '<b class="ew-num">' + ter(x.t) + '</b><small>pro Jahr</small>'; } : sk === "v" ? null : sk === "q" ? function (x) { return '<b class="ew-qv">' + (isNum(x.q) ? nf(x.q, 0) : "–") + '</b><small>Quant</small>'; } : sk === "pa5" ? function (x) { return chg(x.pa5) + '<small>5 J. p. a.</small>'; } : PERF[sk] ? function (x) { return chg(x.p && x.p[sk]) + '<small>' + PERF[sk] + '</small>'; } : null;
        root.querySelector("#ew-list").innerHTML = hits.length ? hits.slice(0, st.limit).map(function (x) { return row(x, { right: right }); }).join("") : (U ? U.blank(st.merk ? "Noch keine ETFs gemerkt. Auf einer ETF-Seite mit dem Herz merken." : "Keine ETFs für diese Auswahl.") : "");
        root.querySelector("#ew-more").innerHTML = hits.length > st.limit ? '<button type="button" class="ew-morebtn">Weitere ' + Math.min(40, hits.length - st.limit) + ' von ' + nf(hits.length - st.limit) + '</button>' : "";
        syncHash();
      }
      function syncHash() {
        var keys = ["q", "kl", "re", "th", "sti", "e", "ev", "ix", "maxt", "sri", "xe", "us"], parts = [];
        keys.forEach(function (k) { if (st[k]) parts.push(k + "=" + encodeURIComponent(st[k])); });
        ["tr", "sc", "av", "merk"].forEach(function (k) { if (st[k]) parts.push(k + "=1"); });
        if (st.sort !== "v") parts.push("sort=" + st.sort);
        if (!parts.length) parts.push("alle=1");
        var h = "#/etfs?" + parts.join("&");
        if (location.hash !== h) history.replaceState(null, "", h);
      }
      var t = 0;
      input.addEventListener("input", function () { clearTimeout(t); t = setTimeout(function () { st.q = input.value.trim(); st.limit = 40; paint(); }, 120); });
      root.querySelector("#ew-tog").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; var k = b.getAttribute("data-k"); st[k] = !st[k]; b.setAttribute("aria-pressed", st[k]); st.limit = 40; paint(); });
      root.querySelector(".ew-sort").addEventListener("click", function (ev) { var b = ev.target.closest("button"); if (!b) return; st.sort = b.getAttribute("data-s"); [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); }); st.limit = 40; paint(); });
      root.querySelector("#ew-more").addEventListener("click", function (ev) { if (ev.target.closest("button")) { st.limit += 40; paint(); } });
      root.querySelector("#ew-filter").addEventListener("click", function () { openFilter(L, st, paint); });
      paint();
      VS.dm([], L.meta.generatedAt);
    }).catch(fail);
  };
  function openFilter(L, st, paint) {
    var issuers = {}; L.rows.forEach(function (r) { if (r.el) issuers[r.e] = r.el; });
    var sel = function (id, label, opts, val) { return '<label class="ew-sel"><span>' + esc(label) + '</span><select id="ewf-' + id + '"><option value="">Alle</option>' + opts.map(function (o) { return '<option value="' + esc(o[0]) + '"' + (String(val) === String(o[0]) ? " selected" : "") + '>' + esc(o[1]) + '</option>'; }).join("") + '</select></label>'; };
    var body = '<div class="ew-filter">' +
      sel("kl", "Anlageklasse", KLASSEN.map(function (k) { return [k, k]; }), st.kl) +
      sel("re", "Region", Object.keys(REGION).map(function (k) { return [k, REGION[k]]; }), st.re) +
      sel("th", "Thema", [["*", "Alle Themen-ETFs"]].concat(Object.keys(THEMEN).map(function (k) { return [k, THEMEN[k]]; })), st.th) +
      sel("sti", "Strategie", Object.keys(STIL).map(function (k) { return [k, STIL[k]]; }), st.sti) +
      sel("e", "Anbieter", Object.keys(issuers).sort(function (a, b) { return issuers[a].localeCompare(issuers[b]); }).map(function (k) { return [k, issuers[k]]; }), st.e) +
      sel("ev", "Ertragsverwendung", [["T", "Thesaurierend"], ["A", "Ausschüttend"]], st.ev) +
      sel("maxt", "Kosten (TER) höchstens", [["0.1", "0,10 %"], ["0.2", "0,20 %"], ["0.3", "0,30 %"], ["0.5", "0,50 %"]], st.maxt) +
      sel("sri", "Risikoklasse höchstens", [["2", "2 von 7"], ["3", "3 von 7"], ["4", "4 von 7"], ["5", "5 von 7 (AV-Depot-Grenze)"]], st.sri) +
      '<label class="ew-sel ew-sel--chk"><input type="checkbox" id="ewf-us"' + (st.us === "1" ? " checked" : "") + '><span>Auch außerhalb Europas aufgelegte ETFs zeigen (USA, Kanada und andere; ohne Basisinformationsblatt, für Privatanleger in der EU meist nicht kaufbar)</span></label>' +
      '<div class="ew-filter__act"><button type="button" class="ew-btn ew-btn--line" data-reset>Zurücksetzen</button><button type="button" class="ew-btn" data-apply>Anzeigen</button></div></div>';
    var el = VS.sheet("ew-filter-sheet", "Filter", body); if (!el) return;
    el.addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return;
      if (b.hasAttribute("data-reset")) ["kl", "re", "th", "sti", "e", "ev", "maxt", "sri"].forEach(function (k) { el.querySelector("#ewf-" + k).value = ""; });
      if (b.hasAttribute("data-apply")) { ["kl", "re", "th", "sti", "e", "ev", "maxt", "sri"].forEach(function (k) { st[k] = el.querySelector("#ewf-" + k).value; }); st.us = el.querySelector("#ewf-us").checked ? "1" : ""; st.limit = 40; U.closeSheet(el); paint(); }
    });
  }

  /* ------------------------------------------------------------ Gleicher Index */
  function multiLine(series) {
    if (!series.length) return '<p class="ew-note">Für diese ETFs liegen noch keine Kursreihen vor.</p>';
    var w = 340, h = 150, all = [];
    var norm = series.map(function (s) { var b = s.w[0]; var v = s.w.map(function (x) { return (x / b - 1) * 100; }); all = all.concat(v); return v; });
    var lo = Math.min.apply(null, all), hi = Math.max.apply(null, all); if (lo === hi) { lo -= 1; hi += 1; }
    var Y = function (v) { return (6 + (h - 12) * (1 - (v - lo) / (hi - lo))).toFixed(1); };
    var paths = norm.map(function (v, k) { var X = function (i) { return (i * w / (v.length - 1)).toFixed(1); }; return '<path class="ew-ml' + (k === 0 ? " is-1" : "") + '" d="' + v.map(function (x, i) { return (i ? "L" : "M") + X(i) + " " + Y(x); }).join(" ") + '"/>'; }).join("");
    var zero = '<line class="ew-ml0" x1="0" x2="' + w + '" y1="' + Y(0) + '" y2="' + Y(0) + '"/>';
    return '<svg viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" class="ew-mlsvg" role="img" aria-label="Wertentwicklung über ein Jahr">' + zero + paths + '</svg>' +
      '<ol class="ew-mleg">' + series.map(function (s, k) { var v = norm[k]; return '<li class="' + (k === 0 ? "is-1" : "") + '"><i></i><span>' + esc(shortName(s.r.n)) + '</span><b>' + pctTxt(v[v.length - 1]) + '</b></li>'; }).join("") + '</ol>';
  }
  function stat(v, l) { return '<div class="ew-stat"><b>' + esc(v) + '</b><span>' + esc(l) + '</span></div>'; }

  W.indizes = function () {
    var root = render(loading(), DM_BASE);
    Promise.all([W.start(), W.liste(), W.gruppen()]).then(function (res) {
      var S = res[0], L0 = res[1], G0 = {}; res[2].index.forEach(function (g) { G0[g.k] = g; });
      root.querySelector(".ew").innerHTML = '<section class="ew-listhead"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a><h1 class="ew-lt">Gleicher Index, viele Anbieter</h1><p class="ew-lead">Alle Indizes, die mehrere Anbieter abbilden.</p></section><div class="ew-grid2">' + S.gruppen.map(function (g) { return groupTile(g, famCount(G0[g.k], L0)); }).join("") + '</div>';
    }).catch(fail);
  };

  W.thema = function (key) {
    var root = render(loading(), DM_BASE);
    W.start().then(function (S) {
      var t = S.themen.filter(function (x) { return x.k === key; })[0];
      if (!t) { location.replace("#/etfs?th=" + encodeURIComponent(key)); return; }
      root.querySelector(".ew").innerHTML = '<section class="ew-thead"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a>' + (U ? U.themeHud(THEME_ICON[t.k] || "unternehmen", 74) : "") + '<p class="ew-eb">Thema</p><h1 class="ew-lt">' + esc(t.label) + '</h1>' +
        '<div class="ew-stats">' + stat(String(t.n), "ETFs") + stat(pctTxt(t.median), "Median 1 Jahr") + stat(t.plus + " von " + t.mitP, "im Plus") + '</div></section>' +
        railSec({ titel: "Größte ETFs im Thema", sub: "nach Fondsvolumen", link: "#/etfs?th=" + t.k, etfs: t.top }) +
        '<section class="ew-sec">' + head("Alle " + t.n + " ETFs", { href: "#/etfs?th=" + t.k, link: "Liste" }) + '<div class="ew-list" id="ew-tl">' + loading() + '</div></section>';
      W.liste().then(function (L) { root.querySelector("#ew-tl").innerHTML = W.sortRows(L.rows.filter(function (r) { return !r.us && (r.th || []).indexOf(key) >= 0; }), "v").map(function (r) { return row(r); }).join(""); });
    }).catch(fail);
  };

  /* ------------------------------------------------------------ ETF-Seite */
  var PERIODS = [["1M", "1 M", 5], ["6M", "6 M", 27], ["1J", "1 J", 53], ["3J", "3 J", 157], ["5J", "5 J", 261], ["10J", "10 J", 522]];
  W.etf = function (isin) {
    var root = render('<section class="ew-dhero ew-hero--wait">' + loading(isin + " wird geladen …") + '</section>', DM_BASE);
    Promise.all([W.liste(), W.detail(isin)]).then(function (res) {
      var L = res[0], r = L.by[isin], d = res[1] || {};
      if (!r) { root.querySelector(".ew").innerHTML = '<a class="ew-back" href="#/etfs">‹ ETF-Welt</a>' + U.blank("Diesen ETF führen wir nicht. Prüfe die ISIN oder suche in der ETF-Welt."); return; }
      var hsrc = d.hsrc ? W.detail(d.hsrc) : Promise.resolve(null);
      return Promise.all([hsrc, W.firmen().catch(function () { return null; })]).then(function (x) { page(root, L, r, d, x[0], x[1]); });
    }).catch(fail);
  };
  function page(root, L, r, d, sib, F) {
    var H = d.h || (sib && sib.h) || null;
    var A = d.h ? d : sib || d;
    var serie = d.serie || d.serieFw;
    var period = "1J";
    var merk = W.merk().indexOf(r.i) >= 0;
    var srcTxt = r.ps === "nav" ? "Wertentwicklung laut Anbieter" + (d.phinweis ? ", ohne Ausschüttungen" : "") : r.ps === "kurs" ? "Kurs an der LS Exchange" + (d.pab ? ", seit " + d.pab.split("-").reverse().join(".") + " Anteilswert des Anbieters" : "") + ", ohne Ausschüttungen" : "Keine Kursreihe";
    srcTxt += W.standText(d.pstand, L.meta.frische);
    if (!d.serie && d.serieFw) srcTxt += ". Prozent in Euro, Linie in Fondswährung" + (r.w ? " (" + r.w + ")" : "");
    var tags = (r.av ? '<span class="ew-pill ew-pill--sm">AV-Depot-fähig' + (r.sEst ? " (berechnet)" : "") + '</span>' : r.av === false ? '<span class="ew-pill ew-pill--sm ew-pill--bk">Nicht AV-Depot-fähig' + (r.sEst ? " (berechnet)" : "") + '</span>' : "") +
      (r.tr ? '<span class="ew-pill ew-pill--sm ew-pill--bk">Trade Republic</span>' : "") + (r.sc ? '<span class="ew-pill ew-pill--sm ew-pill--bk">Scalable</span>' : "");
    var hero = '<section class="ew-dhero"><div class="ew-dhero__chart" id="ew-dchart"></div><div class="ew-hero__shade"></div><div class="ew-dhero__body">' +
      '<a class="ew-back ew-back--on" href="#/etfs">‹ ETF-Welt</a><div class="ew-hero__tags">' + tags + '</div>' +
      '<div class="ew-dhero__id">' + mono(r.e, r.el, true) + '<div><h1>' + esc(shortName(r.n)) + '</h1><p>' + esc(r.el || "Anbieter") + ' · ' + esc(r.i) + (r.wkn ? " · WKN " + esc(r.wkn) : "") + '</p></div></div>' +
      '<div class="ew-dhero__big"><span id="ew-pchg">' + chg(r.p && r.p[period], true) + '</span><div><b id="ew-plab">1 Jahr</b><span>' + esc(srcTxt) + '</span></div></div>' +
      '<div class="ew-periods" role="group" aria-label="Zeitraum">' + PERIODS.filter(function (p) { return isNum(r.p && r.p[p[0]]); }).map(function (p) { return '<button type="button" data-p="' + p[0] + '" aria-pressed="' + (p[0] === period) + '">' + p[1] + '</button>'; }).join("") + '</div>' +
      '<div class="ew-hero__act"><a class="ew-btn" href="#/etfs/vergleich?i=' + esc(r.i) + '">Vergleichen</a><button type="button" class="ew-rnd" id="ew-merk" aria-pressed="' + merk + '" aria-label="Merken">' + (U ? U.glyph("heart", 18) : "♥") + '</button><a class="ew-rnd" href="#/etfs/mix?add=' + esc(r.i) + '" aria-label="Zu Mein Mix hinzufügen">+</a></div></div></section>';
    /* ETF-Reel (Owner 23.12.2026): gleicher Player wie bei Aktien, Szenen aus vorsorge/ui/etf-reel.js. */
    var ER = globalThis.VUEtfReel, reel = ER && globalThis.VUReel ? ER.compose(r, d, sib, L.rows, F) : null;
    var html = hero + (reel ? ER.teaser(reel) : "") + glance(r, d, A, H, L) + variants(r, L) + cheaperAlt(r, L) + avdBlock(r) +
      details(r, d, A, H, F);
    root.querySelector(".ew").innerHTML = html;
    function drawChart() {
      var el = root.querySelector("#ew-dchart"); if (!serie) { el.innerHTML = ""; return; }
      var n = (PERIODS.filter(function (p) { return p[0] === period; })[0] || [0, 0, 53])[2];
      el.innerHTML = bigChart(SERIE.zeitraum(serie, n), 400, 220);
    }
    drawChart();
    root.querySelector(".ew-periods").addEventListener("click", function (ev) {
      var b = ev.target.closest("button"); if (!b) return; period = b.getAttribute("data-p");
      [].forEach.call(this.children, function (x) { x.setAttribute("aria-pressed", x === b); });
      root.querySelector("#ew-pchg").innerHTML = chg(r.p[period], true);
      root.querySelector("#ew-plab").textContent = (PERIODS.filter(function (p) { return p[0] === period; })[0] || [])[1].replace("J", "Jahr").replace("M", "Monat") + (/^[35]|10/.test(period) ? "e" : "");
      drawChart();
    });
    root.querySelector("#ew-merk").addEventListener("click", function () { var on = W.toggleMerk(r.i); this.setAttribute("aria-pressed", on); });
    root.addEventListener("click", function (ev) { var b = ev.target.closest("[data-allpos]"); if (b) allPositions(r, H, F); });
    var openReel = function () {
      if (!reel) return;
      /* Zurück schließt das Reel statt die ETF-Seite zu verlassen (28.12.2026): ein Eintrag mit derselben Adresse; der Direktlink …/reel bleibt. */
      var direct = location.hash.slice(-5) === "/reel";
      if (!direct && !(history.state && history.state.vuReel)) history.pushState({ vuReel: 1 }, "");
      var popped = function () { if (!(history.state && history.state.vuReel)) open.close(); };
      globalThis.addEventListener("popstate", popped);
      var open = globalThis.VUReel.open(reel, { onClose: function () {
        globalThis.removeEventListener("popstate", popped);
        if (history.state && history.state.vuReel) history.back();
        else if (direct && location.hash.slice(-5) === "/reel") history.replaceState(history.state, "", location.pathname + location.search + "#/etf/" + r.i);
        var slot = root.querySelector(".er-slot"); if (slot) slot.outerHTML = globalThis.VUEtfReel.teaser(reel);
      } });
    };
    root.addEventListener("click", function (ev) { if (ev.target.closest("[data-er-reel]")) openReel(); });
    if (reel && /\/reel$/.test(location.hash)) openReel();
    var dm = DM_BASE.concat([["Stand", esc((r.ps === "kurs" && !d.pab ? "Kurs " : "Anteilswert ") + (d.pstand || "–") + ", Bestände " + (A && A.hstand || "–") + ", Register ESMA " + (L.meta.esmaStand || "–"))]]);
    if (d.hsrc) dm.push(["Bestände", esc(d.hart === "index" ? "Der ETF bildet den Index per Swap nach; sein Trägerkorb sagt über den Index wenig. Gezeigt werden die Indexbestände des größten physischen ETF desselben Index (" + d.hsrc + ")." : d.hart === "indexnah" ? "Der Anbieter stellt keine frei abrufbare Positionsliste bereit. Gezeigt werden die Bestände des größten physischen ETF auf denselben Index (" + d.hsrc + "); die Gewichte dieses ETF können leicht abweichen." : "Von der Schwester-Anteilsklasse " + d.hsrc + " desselben Fonds übernommen.")]);
    VS.dm(dm, L.meta.generatedAt);
    document.title = shortName(r.n) + " · ETF — Vision Universe®";
  }
  function quantBlock(r, A, F) {
    var cover = '<div class="ew-cover">' + coverBar("Mit Quant-Wert", r.qc) + coverBar("Mit Geschäftszahlen", Math.max(r.fc || 0, r.qc || 0)) + '</div>';
    var note = '<p class="ew-note">Quant-Werte und Geschäftszahlen gibt es für US-Aktien. Europäische, japanische und chinesische Aktien sowie Anleihen zählen nicht mit.</p>';
    if (!isNum(r.qc) || r.kl !== "Aktien" && !(r.qc > 0)) return "";
    var fx = A && A.fx;
    if (isNum(r.q)) {
      var prof = fx && U && U.profileFull ? U.profileFull({ quality: fx[0], growth: fx[1], momentum: fx[2], value: fx[3], profitability: fx[4], revisions: fx[5], risk: fx[6] }, { noStage: false }) : "";
      return '<section class="ew-sec">' + head("Quant-Gesamtwert", { tag: "Quant" }) + '<div class="ew-card ew-quant"><div class="ew-quant__top">' + (U ? U.ring(r.q, { size: 92, stroke: 9, text: nf(r.q, 0), label: "Quant-Gesamtwert" }) : nf(r.q, 0)) +
        '<div><b>Gewichteter Quant-Gesamtwert der Aktien</b><span>gemessen an ' + nf(r.qc, 0) + ' % des Fonds; Aktien ohne Quant-Wert zählen nicht mit.</span></div></div>' + prof + cover + note + '</div></section>';
    }
    return '<section class="ew-sec">' + head("Quant-Gesamtwert") + '<div class="ew-card"><p class="ew-big0">Nicht ausgewiesen</p><p>Nur ' + nf(r.qc, 0) + ' % des Fonds haben einen Quant-Wert. Wir zeigen den Gesamtwert ab 50 %.</p>' + cover + note + '</div></section>';
  }
  function coverBar(l, v) { var p = isNum(v) ? Math.max(0, Math.min(100, v)) : 0; return '<div class="ew-cb"><span>' + esc(l) + '</span><span class="ew-bar"><i style="width:' + p + '%"></i></span><b>' + (isNum(v) ? nf(v, 0) + " %" : "–") + '</b></div>'; }
  function valBlock(A) {
    var m = A && A.mu; if (!m || !isNum(m.kgv)) return "";
    var t = function (v, l, s) { return '<div class="ew-stat"><b>' + v + '</b><span>' + esc(l) + '</span>' + (s ? '<small>' + esc(s) + '</small>' : "") + '</div>'; };
    return '<section class="ew-sec">' + head("Bewertung der Aktien im ETF", { sub: "gewichtet, gemessen an " + nf(m.abd, 0) + " % des Fonds" }) + '<div class="ew-stats ew-stats--5">' +
      t(nf(m.kgv, 1), "KGV") + t(isNum(m.evs) ? nf(m.evs, 1) : "–", "EV/Umsatz") + t(isNum(m.eve) ? nf(m.eve, 1) : "–", "EV/EBITDA") + t(isNum(m.kbv) ? nf(m.kbv, 1) : "–", "KBV") + t(isNum(m.fcf) ? nf(m.fcf, 1) + " %" : "–", "FCF-Rendite") + '</div></section>';
  }
  function posRow(p, F, i) {
    var f = p[2] && F && F.firmen ? F.firmen[p[2]] : null;
    var name = esc(p[0]), href = p[2] ? "/aktie/#/" + encodeURIComponent(p[2]) : p[5] ? "/discover/" + p[5] : null;
    var right = f && isNum(f.q) ? '<span class="ew-qchip">' + nf(f.q, 0) + '</span>' : '<span class="ew-qchip is-na">–</span>';
    var sub = [p[3], p[4]].filter(Boolean).join(" · ") + (f && isNum(f.kgv) ? " · KGV " + nf(f.kgv, 1) : "");
    return '<' + (href ? 'a href="' + esc(href) + '"' : "div") + ' class="ew-pos"><span class="ew-pos__i">' + (i + 1) + '</span><span class="ew-pos__n"><b>' + name + '</b><small>' + esc(sub) + '</small></span><span class="ew-pos__w">' + nf(p[1] / 100, 2) + ' %</span>' + right + '</' + (href ? "a" : "div") + '>';
  }
  function holdBlock(r, H, A, F) {
    if (!H || !H.length) return '<section class="ew-sec">' + head("Positionen") + '<div class="ew-card"><p class="ew-note">Für diesen ETF liegen noch keine Bestände vor. Grundlage ist dann nur das ESMA-Register und der Kurs an der LS Exchange.</p></div></section>';
    return '<section class="ew-sec">' + head("Größte Positionen", { sub: "Top 10 = " + nf(A.top10, 1) + " % des Fonds · Spalte rechts: Quant-Gesamtwert" }) + '<div class="ew-card ew-poslist">' + H.slice(0, 10).map(function (p, i) { return posRow(p, F, i); }).join("") +
      (H.length > 10 ? '<button type="button" class="ew-morebtn" data-allpos>Alle ' + nf(r.hn || H.length) + ' Positionen</button>' : "") + '</div></section>';
  }
  function allPositions(r, H, F) {
    VS.sheet("ew-pos-sheet", "Alle Positionen", '<div class="ew-poslist">' + H.map(function (p, i) { return posRow(p, F, i); }).join("") + '</div>' + (H.length < (r.hn || 0) ? '<p class="ew-note">Gezeigt sind die ' + H.length + ' größten von ' + nf(r.hn) + ' Positionen.</p>' : ""));
  }
  function barsList(list) { var mx = Math.max.apply(null, list.map(function (x) { return x[1]; }).concat([1])); return list.map(function (x, i) { return '<div class="ew-hb"><span>' + esc(x[0]) + '</span><span class="ew-bar"><i' + (i ? "" : ' class="l"') + ' style="width:' + Math.max(1, x[1] / mx * 100) + '%"></i></span><b>' + nf(x[1], 1) + ' %</b></div>'; }).join(""); }
  function mixBlock(A) {
    if (!A || !A.la) return "";
    return '<section class="ew-sec ew-two">' + '<div>' + head("Länder") + '<div class="ew-card">' + barsList(A.la) + '</div></div><div>' + head("Branchen") + '<div class="ew-card">' + barsList(A.se) + '</div></div></section>';
  }
  function kv(k, v) { return '<div class="ew-kv"><span>' + esc(k) + '</span><b>' + v + '</b></div>'; }
  function costBlock(r, d) {
    return '<section class="ew-sec">' + head("Kosten und Aufbau") + '<div class="ew-card">' +
      kv("Laufende Kosten (TER)", ter(r.t)) + kv("Transaktionskosten", ter(r.tk)) + kv("Ertragsverwendung", r.ev === "T" ? "Thesaurierend" : r.ev === "A" ? "Ausschüttend" : "–") +
      kv("Nachbildung", esc(repl(r) || "–")) + kv("Fondswährung", esc(r.w || "–")) + kv("Aufgelegt", r.au ? VS.fmt.date(r.au) : "–") + kv("Empfohlene Haltedauer", isNum(d.halte) ? d.halte + " Jahre" : "–") +
      (d.idx ? kv("Index laut Anbieter", esc(d.idx)) : "") +
      (d.kid ? '<a class="ew-link" href="' + esc(d.kid) + '" target="_blank" rel="noopener">Basisinformationsblatt des Anbieters ›</a>' : "") + '</div></section>';
  }
  function riskBlock(r, d) {
    var scale = ""; for (var i = 1; i <= 7; i++) scale += '<i' + (i === r.s ? ' class="on"' : i < (r.s || 0) ? ' class="in"' : "") + '>' + i + '</i>';
    return '<section class="ew-sec">' + head("Risiko") + '<div class="ew-card"><p class="ew-eb">' + esc(sriHerkunft(r)) + '</p><div class="ew-sri">' + scale + '</div>' + (r.sEst ? '<p class="ew-note">' + esc(sriErklaerung(r)) + '</p>' : "") +
      (d.ri ? kv("Schwankung pro Jahr (3 Jahre)", nf(d.ri.vol, 1) + " %") + kv("Größter Verlust (3 Jahre)", nf(d.ri.mdd, 1) + " %") : "") + '</div></section>';
  }
  function tradeBlock(r) {
    var v = function (on, n, s) { return '<div class="ew-venue' + (on ? " is-on" : "") + '"><b>' + esc(n) + '</b><span>' + esc(on ? s : "nicht gelistet") + '</span></div>'; };
    return '<section class="ew-sec">' + head("Wo handelbar") + '<div class="ew-grid2">' + v(r.tr, "Trade Republic", "über die LS Exchange") + v(r.sc, "Scalable", "über gettex oder Xetra") + v(r.xe, "Xetra", "Börse Frankfurt") + v(r.tg, "Tradegate", "Börse Berlin") + '</div>' +
      '<p class="ew-note">Handelbar heißt: an diesem Platz gelistet. Ob es einen Sparplan oder das Altersvorsorgedepot dafür gibt, legt jeder Broker selbst fest.</p></section>';
  }
  /* Herkunft der Risikoklasse (Owner 21.12.2026): offiziell aus dem Basisinformationsblatt, sonst klar gekennzeichnet. */
  function sriHerkunft(r) {
    var q = String(r.sEst || "");
    return !q ? "Risikoklasse laut Basisinformationsblatt" : q === "klasse" ? "Risikoklasse einer anderen Anteilsklasse desselben Fonds" : q === "index" ? "Risikoklasse geschätzt: üblich für ETFs auf diesen Index" : "Risikoklasse berechnet nach der EU-Methode (PRIIPs)";
  }
  function sriErklaerung(r) {
    var q = String(r.sEst || ""), v = q.indexOf("kurs:") === 0 ? Number(q.slice(5)) : null;
    return q === "klasse" ? "Für diese Anteilsklasse liegt uns kein Basisinformationsblatt vor. Die Klasse stammt aus dem Blatt einer anderen Anteilsklasse desselben Fonds (andere Währung oder Ertragsverwendung)."
      : q === "index" ? "Für diesen ETF liegt uns kein Basisinformationsblatt vor und der Kursverlauf ist zu kurz. Angezeigt ist die Klasse, die andere ETFs auf denselben Index laut ihrem Basisinformationsblatt haben."
      : "Für diesen ETF liegt uns kein Basisinformationsblatt vor. Wir haben die Klasse wie im EU-Verfahren aus der Schwankung des Kursverlaufs berechnet" + (isNum(v) ? " (" + nf(v, 1) + " % pro Jahr)" : "") + ". Maßgeblich ist das Basisinformationsblatt des Anbieters.";
  }
  function avdBlock(r) {
    if (r.sEst && r.av != null) {
      var te = r.av ? "Nach unserer " + (r.sEst === "klasse" ? "übernommenen" : "berechneten") + " Risikoklasse " + r.s + " liegt dieser ETF innerhalb der Grenze fürs Altersvorsorgedepot (bis 5). Bitte im Basisinformationsblatt des Anbieters bestätigen." : /^CH/.test(r.i) ? "Fondssitz Schweiz: kein OGAW, deshalb im Altersvorsorgedepot nicht zugelassen." : "Nach unserer berechneten Risikoklasse " + r.s + " liegt dieser ETF über der Grenze fürs Altersvorsorgedepot (bis 5).";
      return '<section class="ew-sec"><a class="ew-avd" href="#/foerderung"><span class="ew-eb">Altersvorsorgedepot 2027</span><b>' + esc(te) + '</b><span>Förderung ausrechnen ›</span></a></section>';
    }
    if (/^CH/.test(r.i)) return '<section class="ew-sec"><a class="ew-avd" href="#/foerderung"><span class="ew-eb">Altersvorsorgedepot 2027</span><b>Fondssitz Schweiz: kein OGAW, deshalb im Altersvorsorgedepot nicht zugelassen.</b><span>Förderung ausrechnen ›</span></a></section>';
    var t = r.av === true ? "Nach den Daten des Basisinformationsblatts erfüllt dieser ETF die Grenze fürs Altersvorsorgedepot ab 2027 (Risikoklasse bis 5)." : r.av === false ? "Risikoklasse über 5: im Altersvorsorgedepot nach heutigem Gesetzesstand nicht zugelassen." : "Ohne Basisinformationsblatt-Daten können wir die Zulassung fürs Altersvorsorgedepot nicht prüfen.";
    return '<section class="ew-sec"><a class="ew-avd" href="#/foerderung"><span class="ew-eb">Altersvorsorgedepot 2027</span><b>' + esc(t) + '</b><span>Förderung ausrechnen ›</span></a></section>';
  }

  /* ------------------------------------------------------------ Vergleich (2–4 ETFs) */
  W.vergleich = function (r) {
    var isins = String((r.query || {}).i || "").split(",").filter(Boolean).slice(0, 4);
    var root = render(loading(), DM_BASE);
    W.liste().then(function (L) {
      var list = isins.map(function (i) { return L.by[i]; }).filter(Boolean);
      var picker = '<form class="ew-search" onsubmit="return false"><span aria-hidden="true">+</span><input id="ew-add" type="search" autocomplete="off" placeholder="ETF hinzufügen: Name, ISIN, WKN" aria-label="ETF hinzufügen"></form><div class="ew-sugg" id="ew-sugg"></div>';
      var html = '<section class="ew-listhead"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a><h1 class="ew-lt">ETF-Vergleich</h1><p class="ew-lead">Bis zu vier ETFs nebeneinander, mit der Überschneidung ihrer Positionen.</p>' + picker + '</section>';
      if (list.length) {
        var cols = list.map(function (x) { return '<th scope="col"><a href="#/etf/' + esc(x.i) + '">' + esc(shortName(x.n)) + '</a><button type="button" class="ew-x" data-rm="' + esc(x.i) + '" aria-label="Entfernen">×</button></th>'; }).join("");
        var line = function (l, f) { return '<tr><th scope="row">' + esc(l) + '</th>' + list.map(function (x) { return '<td>' + f(x) + '</td>'; }).join("") + '</tr>'; };
        html += '<div class="ew-tablewrap"><table class="ew-table"><thead><tr><th></th>' + cols + '</tr></thead><tbody>' +
          line("Anbieter", function (x) { return esc(x.el || "–"); }) + line("Kosten (TER)", function (x) { return ter(x.t); }) + line("Risikoklasse", function (x) { return isNum(x.s) ? x.s : "–"; }) +
          line("Volumen", function (x) { return vol(x.v); }) + line("Ertrag", function (x) { return x.ev === "T" ? "Thesaurierend" : x.ev === "A" ? "Ausschüttend" : "–"; }) +
          line("1 Jahr", function (x) { return chg(x.p && x.p["1J"]); }) + line("3 Jahre", function (x) { return chg(x.p && x.p["3J"]); }) + line("5 J. p. a.", function (x) { return pctTxt(x.pa5); }) +
          line("Quant-Gesamtwert", function (x) { return isNum(x.q) ? '<span class="ew-qchip">' + nf(x.q, 0) + '</span>' : "–"; }) + line("KGV", function (x) { return isNum(x.kgv) ? nf(x.kgv, 1) : "–"; }) +
          line("Positionen", function (x) { return isNum(x.hn) ? nf(x.hn) : "–"; }) + line("Trade Republic", function (x) { return x.tr ? "Ja" : "–"; }) + line("Scalable", function (x) { return x.sc ? "Ja" : "–"; }) + line("AV-Depot", function (x) { return (x.av ? "Ja" : x.av === false ? "Nein" : "offen") + (x.av != null && x.sEst ? " (berechnet)" : ""); }) +
          '</tbody></table></div><div id="ew-ov"></div>';
      } else html += U.blank("Füge oben zwei bis vier ETFs hinzu.");
      root.querySelector(".ew").innerHTML = html;
      bindPicker(root, L, function (isin) { if (isins.indexOf(isin) < 0) isins.push(isin); location.hash = "#/etfs/vergleich?i=" + isins.slice(-4).join(","); });
      root.addEventListener("click", function (ev) { var b = ev.target.closest("[data-rm]"); if (b) { isins = isins.filter(function (x) { return x !== b.getAttribute("data-rm"); }); location.hash = "#/etfs/vergleich?i=" + isins.join(","); } });
      if (list.length >= 2) overlap(root, list);
    }).catch(fail);
  };
  function holdingsOf(isin) { return W.detail(isin).then(function (d) { if (!d) return null; if (d.h) return d.h; return d.hsrc ? W.detail(d.hsrc).then(function (s) { return s && s.h; }) : null; }); }
  function posKey(p) { return p[2] ? "T:" + p[2] : "N:" + String(p[0]).toUpperCase().replace(/\b(INC|CORP|CORPORATION|LTD|PLC|AG|SA|NV|CLASS [A-C]|REG|-REG)\b/g, "").replace(/[^A-Z0-9]/g, "").slice(0, 18); }
  function overlap(root, list) {
    Promise.all(list.map(function (x) { return holdingsOf(x.i); })).then(function (hs) {
      var a = hs[0], b = hs[1]; if (!a || !b) { root.querySelector("#ew-ov").innerHTML = '<p class="ew-note">Für die Überschneidung fehlen Bestände bei mindestens einem ETF.</p>'; return; }
      var ma = {}, mb = {}; a.forEach(function (p) { ma[posKey(p)] = p; }); b.forEach(function (p) { mb[posKey(p)] = p; });
      var common = Object.keys(ma).filter(function (k) { return mb[k]; }).map(function (k) { return [ma[k][0], ma[k][1] / 100, mb[k][1] / 100]; });
      var ov = common.reduce(function (s, x) { return s + Math.min(x[1], x[2]); }, 0);
      common.sort(function (x, y) { return Math.min(y[1], y[2]) - Math.min(x[1], x[2]); });
      root.querySelector("#ew-ov").innerHTML = '<section class="ew-sec"><div class="ew-card ew-card--lime"><p class="ew-eb">Überschneidung ' + esc(shortName(list[0].n)) + ' und ' + esc(shortName(list[1].n)) + '</p><b class="ew-huge">' + nf(ov, 0) + ' %</b><p>' + common.length + ' gemeinsame Positionen, gemessen am kleineren Gewicht je Aktie.</p></div>' +
        '<div class="ew-card"><div class="ew-kv ew-kv--h"><span>Gemeinsam</span><b>A</b><b>B</b></div>' + common.slice(0, 15).map(function (x) { return '<div class="ew-kv"><span>' + esc(x[0]) + '</span><b>' + nf(x[1], 2) + ' %</b><b>' + nf(x[2], 2) + ' %</b></div>'; }).join("") + '</div></section>';
    });
  }
  function bindPicker(root, L, onPick) {
    var inp = root.querySelector("#ew-add"), box = root.querySelector("#ew-sugg"); if (!inp) return;
    inp.addEventListener("input", function () {
      var t = inp.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
      if (!t.length) { box.innerHTML = ""; return; }
      var hits = W.sortRows(L.rows.filter(function (x) { return !x.us && matches(x, { us: "" }, t); }), "v").slice(0, 8);
      box.innerHTML = hits.map(function (x) { return '<button type="button" data-i="' + esc(x.i) + '">' + mono(x.e, x.el) + '<span><b>' + esc(shortName(x.n)) + '</b><small>' + esc(x.el || "") + ' · ' + esc(x.i) + ' · ' + ter(x.t) + '</small></span></button>'; }).join("");
    });
    box.addEventListener("click", function (ev) { var b = ev.target.closest("button[data-i]"); if (b) { box.innerHTML = ""; inp.value = ""; onPick(b.getAttribute("data-i")); } });
  }

  /* ------------------------------------------------------------ Depot-Röntgen */
  W.roentgen = function (r) {
    var add = (r.query || {}).add;
    var depot = W.depot();
    if (!depot.length && !add) depot = [["IE00B5BMR087", 10000], ["IE00B53SZB19", 5000]];
    if (add && !depot.some(function (x) { return x[0] === add; })) depot.push([add, 5000]);
    W.setDepot(depot);
    if (add) { history.replaceState(null, "", "#/etfs/roentgen"); }
    var root = render(loading(), DM_BASE);
    Promise.all([W.liste(), W.firmen().catch(function () { return null; })]).then(function (res) {
      var L = res[0], F = res[1];
      function draw() {
        depot = depot.filter(function (x) { return L.by[x[0]]; });
        var html = '<section class="ew-listhead"><a class="ew-back" href="#/etfs">‹ ETF-Welt</a><p class="ew-eb">Depot-Röntgen</p><h1 class="ew-lt">Was steckt wirklich in deinen ETFs?</h1><p class="ew-lead">Die Positionen aller ETFs zusammengerechnet: Wer S&amp;P 500 und Nasdaq-100 kombiniert, hält Nvidia, Apple und Microsoft doppelt.</p></section>' +
          '<div class="ew-depot">' + depot.map(function (x) { var e = L.by[x[0]]; return '<div class="ew-dl">' + mono(e.e, e.el) + '<span><b>' + esc(shortName(e.n)) + '</b><small>' + esc(e.el || "") + ' · ' + ter(e.t) + '</small></span><input type="number" inputmode="decimal" min="0" step="100" value="' + x[1] + '" data-i="' + esc(x[0]) + '" aria-label="Betrag in Euro"><button type="button" class="ew-x" data-rm="' + esc(x[0]) + '" aria-label="Entfernen">×</button></div>'; }).join("") + '</div>' +
          '<form class="ew-search" onsubmit="return false"><span aria-hidden="true">+</span><input id="ew-add" type="search" autocomplete="off" placeholder="ETF hinzufügen: Name, ISIN, WKN" aria-label="ETF hinzufügen"></form><div class="ew-sugg" id="ew-sugg"></div><div id="ew-xr">' + loading("Positionen werden zusammengerechnet …") + '</div>';
        root.querySelector(".ew").innerHTML = html;
        bindPicker(root, L, function (isin) { if (!depot.some(function (x) { return x[0] === isin; })) depot.push([isin, 5000]); W.setDepot(depot); draw(); });
        root.querySelector(".ew-depot").addEventListener("change", function (ev) { var i = ev.target.getAttribute("data-i"); if (!i) return; depot.forEach(function (x) { if (x[0] === i) x[1] = Math.max(0, +ev.target.value || 0); }); W.setDepot(depot); calc(); });
        root.querySelector(".ew-depot").addEventListener("click", function (ev) { var b = ev.target.closest("[data-rm]"); if (!b) return; depot = depot.filter(function (x) { return x[0] !== b.getAttribute("data-rm"); }); W.setDepot(depot); draw(); });
        calc();
      }
      function calc() {
        var total = depot.reduce(function (s, x) { return s + x[1]; }, 0);
        if (!total) { root.querySelector("#ew-xr").innerHTML = U.blank("Trage Beträge ein."); return; }
        Promise.all(depot.map(function (x) { return Promise.all([holdingsOf(x[0]), W.detail(x[0])]); })).then(function (res) {
          var agg = {}, cnt = {}, covered = 0, qs = 0, qw = 0, cost = 0, land = {}, sek = {}, fx = [0, 0, 0, 0, 0, 0, 0], fxn = [0, 0, 0, 0, 0, 0, 0], fxw = 0;
          res.forEach(function (rr, k) {
            var h = rr[0], share = depot[k][1] / total, e = L.by[depot[k][0]];
            if (isNum(e.t)) cost += depot[k][1] * e.t / 100;
            if (!h) return;
            var sum = h.reduce(function (s, p) { return s + p[1]; }, 0) / 100;
            covered += share * 100;
            h.forEach(function (p) {
              var w = p[1] / 100 / 100 * share * 100, key = posKey(p);
              if (!agg[key]) agg[key] = { n: p[0], t: p[2], w: 0, from: {} }; agg[key].w += w; agg[key].from[k] = 1;
              var f = p[2] && F && F.firmen[p[2]]; if (f && isNum(f.q)) { qs += f.q * w; qw += w; if (f.fx) { f.fx.forEach(function (v, j) { if (isNum(v)) { fx[j] += v * w; fxn[j] += w; } }); fxw += w; } }
              land[p[3] || "Ohne Angabe"] = (land[p[3] || "Ohne Angabe"] || 0) + w; sek[p[4] || "Ohne Angabe"] = (sek[p[4] || "Ohne Angabe"] || 0) + w;
            });
            cnt[k] = sum;
          });
          var avgF = function (j) { return fxn[j] ? fx[j] / fxn[j] : null; };
          var all = Object.keys(agg).map(function (k) { return agg[k]; }).sort(function (a, b) { return b.w - a.w; });
          var multi = all.filter(function (x) { return Object.keys(x.from).length > 1; });
          var dbl = multi.reduce(function (s, x) { return s + x.w; }, 0);
          var top10 = all.slice(0, 10).reduce(function (s, x) { return s + x.w; }, 0);
          var mx = all.length ? all[0].w : 1;
          var topList = all.slice(0, 15).map(function (x) { var f = x.t && F && F.firmen[x.t]; return '<' + (x.t ? 'a href="/aktie/#/' + esc(x.t) + '"' : "div") + ' class="ew-hb"><span>' + esc(x.n) + (Object.keys(x.from).length > 1 ? ' <i class="ew-b ew-b--l">' + Object.keys(x.from).length + '×</i>' : "") + '</span><span class="ew-bar"><i style="width:' + (x.w / mx * 100) + '%"></i></span><b>' + nf(x.w, 2) + ' %</b>' + (f && isNum(f.q) ? '<span class="ew-qchip">' + nf(f.q, 0) + '</span>' : '<span class="ew-qchip is-na">–</span>') + '</' + (x.t ? "a" : "div") + '>'; }).join("");
          var tl = function (o) { return Object.keys(o).map(function (k) { return [k, o[k]]; }).sort(function (a, b) { return b[1] - a[1]; }).slice(0, 8); };
          var qShare = covered ? qw / covered * 100 : 0;
          var qTxt = qw && qShare >= 50 ? nf(qs / qw, 0) : "–";
          root.querySelector("#ew-xr").innerHTML = '<div class="ew-stats ew-stats--4">' +
            '<div class="ew-stat ew-stat--lime"><b>' + qTxt + '</b><span>Quant-Gesamtwert des Depots (gemessen an ' + nf(qShare, 0) + ' %)</span></div>' + stat(nf(dbl, 1) + " %", "Gewicht in Aktien, die in mehreren ETFs stecken") + stat(nf(top10, 1) + " %", "Anteil der 10 größten Positionen") + stat(nf(cost, 0) + " €", "Kosten pro Jahr (TER)") + '</div>' +
            '<section class="ew-sec">' + head("Größte Positionen im Gesamtdepot", { sub: "Zahl rechts: Quant-Gesamtwert · 2× = steckt in zwei ETFs" }) + '<div class="ew-card">' + topList + '</div></section>' +
            (fxw && qShare >= 50 && U && U.profileFull ? '<section class="ew-sec">' + head("Faktor-Profil des Depots", { sub: "gewichtet über die Aktien mit Quant-Wert" }) + '<div class="ew-card">' + U.profileFull({ quality: avgF(0), growth: avgF(1), momentum: avgF(2), value: avgF(3), profitability: avgF(4), revisions: avgF(5), risk: avgF(6) }) + '</div></section>' : "") +
            '<section class="ew-sec ew-two"><div>' + head("Länder") + '<div class="ew-card">' + barsList(tl(land)) + '</div></div><div>' + head("Branchen") + '<div class="ew-card">' + barsList(tl(sek)) + '</div></div></section>' +
            (covered < 99.5 ? '<p class="ew-note">Bestände liegen für ' + nf(covered, 0) + ' % des Depots vor.</p>' : "");
        });
      }
      draw();
    }).catch(fail);
  };

  /* ------------------------------------------------------------ Weiche */
  W.route = function (r) {
    var a = r.args || [];
    if (a[0] === "index" && a[1]) return W.index(decodeURIComponent(a[1]));
    if (a[0] === "indizes") return W.indizes();
    if (a[0] === "finder") return W.finder(r);
    if (a[0] === "ziel" && W.ziel) return W.ziel(r);
    if (a[0] === "screen" && W.screen) return W.screen(r);
    if (a[0] === "charts" && W.charts) return W.charts(r);
    if (a[0] === "abfrage" && W.abfrage) return W.abfrage(r);
    if (a[0] === "mix" && W.mix) return W.mix(r);
    if (a[0] === "entdecken") return W.home();
    if (a[0] === "korb" && a[1]) return W.korb(decodeURIComponent(a[1]));
    if (a[0] === "thema" && a[1]) return W.thema(decodeURIComponent(a[1]));
    if (a[0] === "vergleich") return W.vergleich(r);
    if (a[0] === "roentgen") return W.roentgen(r);
    var q = r.query || {};
    var keys = Object.keys(q).filter(function (k) { return k !== "keepScroll" && k !== "tab"; });
    if (keys.length) return W.list(r);
    return W.charts ? W.charts(r) : W.home();
  };
  W.isIsin = function (s) { return /^[A-Z]{2}[A-Z0-9]{9}\d$/.test(String(s || "").toUpperCase()); };
})(typeof window !== "undefined" ? window : globalThis);
