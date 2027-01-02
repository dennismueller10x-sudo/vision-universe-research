/* =========================================================================
   VISION UNIVERSE — aktie/reel.js        Das Unternehmens-Reel der Aktienseite

   Owner 06.12.2026: jede Aktie bekommt ein Reel zum Durchtippen
   (Story-Ablauf wie ein Reel, Icons, Bewegung, Schätzfrage, Firmenkarte).

   Zwei Schichten:
   1. Automatisch, für jede Aktie mit Geschäftszahlen: die Szenen entstehen hier
      im Browser aus der Discover-Aktiendatei (Umsatz, Gewinn, Margen, Verlauf,
      Zahlen-Check, Bewertung). Kein eigenes Datenartefakt.
   2. Recherchiert, je Aktie eine Datei aktie/reel-content/<T>.json (Schema
      vu-reel-content-1, mit Belegen): Hook, Satz, Sparten, Geldquellen,
      Stärken, Risiken, Fragen. Fehlt sie, läuft Schicht 1 allein.

   VUReel.compose(detail, content) ist rein (Node-Tests: products/aktie/tests/
   reel.test.mjs); VUReel.open(...) ist der Player. Beschreibung, keine
   Empfehlung (docs/legal/WORTWAHL.md).
   ========================================================================= */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUReel = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";

  var SCHEMA = "vu-reel-content-1";
  var CARDS_KEY = "vu-reel-karten-v1";

  /* ------------------------------------------------------------------ Icons
     Ein Pfad je Symbol, 24er-Raster, nur Kontur. Inhalte nennen den Namen. */
  var ICONS = {
    cart: "M3 4h2l2.5 11h10L20 7H7M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z",
    cloud: "M7 18a4 4 0 0 1-.5-8A6 6 0 0 1 18 9.5 4.3 4.3 0 0 1 17.5 18z",
    mega: "M4 10v4h3l8 4V6l-8 4zM18 9a4 4 0 0 1 0 6",
    truck: "M2 6h11v10H2zM13 9h5l3 3v4h-8zM6 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM17 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
    store: "M4 9l1-5h14l1 5M5 9v11h14V9M10 20v-6h4v6M4 9h16",
    play: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM10 8.5l6 3.5-6 3.5z",
    basket: "M4 10h16l-2 10H6zM9 10l3-6 3 6",
    dots: "M6 12h.01M12 12h.01M18 12h.01",
    lock: "M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3",
    loop: "M4 12a8 8 0 0 1 14-5l2 2M20 5v4h-4M20 12a8 8 0 0 1-14 5l-2-2M4 19v-4h4",
    scale: "M12 4v16M6 20h12M5 8h14M5 8l-3 6a3 3 0 0 0 6 0zM19 8l-3 6a3 3 0 0 0 6 0z",
    users: "M3 20a5 5 0 0 1 10 0M8 12a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM15 20a5 5 0 0 1 6-4.6M17 12a3 3 0 1 0 0-6",
    pct: "M5 19L19 5M7.5 9a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM16.5 18a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
    cal: "M5 6h14v14H5zM5 10h14M9 4v4M15 4v4",
    dollar: "M12 3v18M16 7.5C16 5.8 14.2 5 12 5S8 6 8 7.8c0 4 8 2 8 6 0 1.8-1.8 2.7-4 2.7s-4-.9-4-2.7",
    globe: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18",
    pin: "M12 21s7-6 7-11a7 7 0 0 0-14 0c0 5 7 11 7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    chip: "M7 7h10v10H7zM10 10h4v4h-4zM9 3v4M15 3v4M9 17v4M15 17v4M3 9h4M3 15h4M17 9h4M17 15h4",
    bolt: "M13 2L4 14h7l-1 8 9-12h-7z",
    health: "M9 3h6v6h6v6h-6v6H9v-6H3V9h6z",
    bank: "M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 21h18",
    factory: "M3 21V10l6 4v-4l6 4V5h6v16z",
    drop: "M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z",
    home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
    phone: "M8 2h8v20H8zM11 18h2",
    car: "M3 16v-4l2-5h14l2 5v4zM3 16v3h3v-3M18 16v3h3v-3M7 13h.01M17 13h.01",
    plane: "M2 16l20-8-8 14-2-6z",
    shield: "M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z",
    chart: "M4 20V10M10 20V4M16 20v-8M22 20H2",
    flask: "M9 3h6M10 3v6l-5 10a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2L14 9V3",
    gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2",
    leaf: "M5 19c0-9 5-14 15-14 0 10-5 15-14 15M5 19l8-8",
    film: "M4 4h16v16H4zM8 4v16M16 4v16M4 9h4M4 15h4M16 9h4M16 15h4",
    game: "M6 8h12a4 4 0 0 1 4 4v2a3 3 0 0 1-5.5 1.5L15 14H9l-1.5 1.5A3 3 0 0 1 2 14v-2a4 4 0 0 1 4-4zM7 11v2M6 12h2M16 12h.01",
    antenna: "M12 12v9M8 21h8M8.5 8.5a5 5 0 0 0 0 7M15.5 8.5a5 5 0 0 1 0 7M5.5 5.5a9.5 9.5 0 0 0 0 13M18.5 5.5a9.5 9.5 0 0 1 0 13",
    coin: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v10M14.5 9.5C14 8.5 13 8 12 8c-1.5 0-2.5.8-2.5 2s1 1.700 2.5 2 2.5.8 2.5 2-1 2-2.5 2c-1 0-2-.5-2.5-1.5",
    box: "M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8",
    heart: "M12 20s-8-5-8-11a4.5 4.5 0 0 1 8-2.5A4.5 4.5 0 0 1 20 9c0 6-8 11-8 11z",
    rocket: "M12 2c4 3 5 8 4 13H8C7 10 8 5 12 2zM8 15l-3 4h4M16 15l3 4h-4M12 9h.01",
    search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM16 16l5 5",
    card: "M3 6h18v12H3zM3 10h18M7 15h3",
    star: "M12 3l2.7 5.8 6.3.7-4.7 4.3 1.3 6.2L12 16.9 6.4 20l1.3-6.2L3 9.5l6.3-.7z",
    up: "M3 17l6-6 4 4 8-8M15 7h6v6",
    down: "M3 7l6 6 4-4 8 8M15 17h6v-6",
    food: "M6 3v8a2 2 0 0 0 4 0V3M8 11v10M16 3c-2 2-2 6 0 9v9",
    building: "M5 21V4h9v17M14 9h5v12M8 8h3M8 12h3M8 16h3M3 21h18",
    gem: "M6 4h12l4 6-10 11L2 10zM2 10h20M9 4l3 6 3-6",
    code: "M8 7l-5 5 5 5M16 7l5 5-5 5M14 4l-4 16",
    eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    brain: "M9 4a3 3 0 0 0-3 3 3 3 0 0 0-2 5 3 3 0 0 0 2 5 3 3 0 0 0 6 0V7a3 3 0 0 0-3-3zM15 4a3 3 0 0 1 3 3 3 3 0 0 1 2 5 3 3 0 0 1-2 5 3 3 0 0 1-6 0",
    key: "M14 10a4 4 0 1 0-3.5 4L12 15.500h2V18h2.500v2.500H20V17l-6.200-6.200z",
    clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
    wallet: "M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H3zM3 7V5h13M16 13.500h2"
  };
  var SECTOR_ICON = [
    [/techn|software|halbleit|information/i, "chip"], [/gesund|pharma|bio|health/i, "health"], [/finanz|bank|versicher|financ/i, "bank"],
    [/zyklisch|discretionary/i, "cart"], [/basiskonsum|staples/i, "basket"], [/industri/i, "factory"], [/energie|energy|öl/i, "drop"],
    [/versorg|utilit/i, "bolt"], [/immobil|real estate/i, "home"], [/grundstoff|rohstoff|material/i, "gem"], [/kommunikation|medien|communication/i, "antenna"]
  ];
  var HEALTH = {
    growth: ["up", "Wachstum"], profitability: ["pct", "Profitabilität"], cashflow: ["dollar", "Cashflow"], balance: ["scale", "Bilanz"]
  };
  var DUR = { cover: 6, satz: 8, geschaeft: 10, stats: 8, guess: 0, karte: 13, verlauf: 11, weg: 12, jahre: 11, sparplan: 11, hundert: 10, quellen: 12, graben: 12, check: 11, list: 11, warum: 13, zitat: 8, zuletzt: 9, bewertung: 9, finale: 0 };
  /* Burggraben (Owner 12.12.2026): je Aktie recherchiert, drei Fälle. Feste Arten, damit nichts frei erfunden wird. */
  var GRABEN_FALL = { klar: "Der Burggraben", nische: "Wo sie sich abheben", keiner: "Worauf es ankommt" };
  var GRABEN_ART = { netzwerk: ["users", "Netzwerkeffekt"], wechselkosten: ["lock", "Wechselkosten"], marke: ["star", "Marke"], kosten: ["coin", "Kostenvorteil"], lizenz: ["key", "Lizenz oder Patent"] };
  /* „Zuletzt passiert“: nur wesentliche Ereignisse aus Pflichtmeldungen; ein Eintrag verschwindet nach 183 Tagen von selbst. */
  var ZULETZT_ART = { uebernahme: "building", verkauf: "wallet", chefwechsel: "users", ergebnis: "chart", zulassung: "health", boerse: "down", sonstiges: "cal" };
  var ZULETZT_TAGE = 183;
  /* Kurs-Szenen (Owner 24.12.2026, wie im ETF-Reel): Zeitreise, Jahr für Jahr, Sparplan aus Schlusskursen. Höchstens die
     letzten 20 Jahre, damit Betrag und Sparplan greifbar bleiben. Die ETF-Reels (vorsorge/ui/etf-reel.js) nutzen dieselben Szenen. */
  var KURS_JAHRE = 20, MON = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
  /* „Warum?“ (Owner 23.12.2026): Gründe hinter den jüngsten Zahlen, so wie die Firma sie nennt. Gehört zum Datenstand der
     Datei oder zu einem jüngeren Quartal (Auslandsfirmen: Quartale stehen nur im 6-K, die Zahlentabelle hat noch den Jahresbericht); ohne neuen Bericht verschwindet die Szene 270 Tage nach dem Periodenende von selbst
     (neun Monate: Firmen mit Halbjahresberichten legen erst Ende März nach). */
  var WARUM_TAGE = 270;

  /* ----------------------------------------------------------------- Helfer */
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  /* Zahl, Mio./Mrd. und Einheit bleiben in einer Zeile. */
  function fest(s) { return String(s).replace(/(\d) (?=(?:Mrd\.|Mio\.|%|[€$£]|Prozent))/g, "$1\u00a0").replace(/(Mrd\.|Mio\.) (?=[€$£])/g, "$1\u00a0"); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function num(v, digits) { return Number(v).toLocaleString("de-DE", { minimumFractionDigits: digits || 0, maximumFractionDigits: digits || 0 }).replace(/^-/, "−"); }
  /** 716924000000 → „717 Mrd. $“; kurze Form für große Zahlen im Bild. */
  function usd(v, cur) {
    var a = Math.abs(v), s = v < 0 ? "−" : "", c = " " + (cur || "$");
    if (a >= 1e12) return s + num(a / 1e12, 2) + " Bio." + c;
    if (a >= 1e9) return s + num(a / 1e9, a >= 1e11 ? 0 : 1) + " Mrd." + c;
    if (a >= 1e6) return s + num(a / 1e6, a >= 1e8 ? 0 : 1) + " Mio." + c;
    if (a >= 1e3) return s + num(a / 1e3, 0) + " Tsd." + c;
    return s + num(a, 0) + c;
  }
  /** Zeichen einer Währung: Beträge aus dem Bericht in der Berichtswährung (fundamentals.units), Börsenwert in der Kurswährung. */
  var ZEICHEN = { USD: "$", EUR: "€", GBP: "£" };
  function zeichen(code) { return ZEICHEN[code] || (/^[A-Z]{3}$/.test(code || "") ? code : "$"); }
  /** Kürzel im Kopf ohne Börsenendung: SAP.DE → SAP, NOVO-B.CO → NOVO-B. */
  function kopfKuerzel(t) { return String(t || "").replace(/\.[A-Z]{1,2}$/, "").slice(0, 6); }
  var SUFFIX = /[\s,]+(inc|corp|corporation|co|company|plc|ltd|limited|holdings?|group|n\.?v|s\.?a|ag|se|lp|llc|trust|class [a-c]|cl [a-c])\.?$/i;
  function shortName(name) {
    var s = String(name || "").replace(/\.com\b/i, "").trim(), prev;
    do { prev = s; s = s.replace(SUFFIX, "").trim(); } while (s !== prev && s.length > 3);
    return s || String(name || "");
  }
  function hash(s) { var h = 7; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; }
  function monat(t) { var d = new Date(t); return MON[d.getUTCMonth()] + " " + d.getUTCFullYear(); }
  /** Geldbetrag in der Währung der Reihe: „12.345 $“, ab einer Million „1,35 Mio. $“. */
  function geld(v, cur) { var c = cur || "€"; return Math.abs(v) >= 1e6 ? num(v / 1e6, 2) + " Mio. " + c : num(Math.round(v)) + " " + c; }
  function proz(v, d) { return num(v, d == null ? (Math.abs(v) < 10 ? 1 : 0) : d) + " %"; }
  /**
   * Kursreihe [[Datum, Schluss]] (split-bereinigt) auf höchstens einen Punkt je Woche und die letzten 20 Jahre verdichten.
   * Liefert {t: [ms], v: [Kurs]} oder null.
   */
  function kursPunkte(points) {
    var p = (points || []).filter(function (q) { return q && typeof q[0] === "string" && isNum(q[1]) && q[1] > 0; }).sort(function (x, y) { return x[0] < y[0] ? -1 : x[0] > y[0] ? 1 : 0; });
    if (p.length < 2) return null;
    var ende = Date.parse(p[p.length - 1][0]), ab = ende - KURS_JAHRE * 365.25 * 864e5, t = [], v = [], last = -Infinity;
    p.forEach(function (q, i) {
      var ms = Date.parse(q[0]);
      if (ms < ab || !isFinite(ms)) return;
      if (ms - last >= 6 * 864e5 || i === p.length - 1) { if (ms - last < 6 * 864e5) { t.pop(); v.pop(); } t.push(ms); v.push(q[1]); last = ms; }
    });
    return t.length >= 2 ? { t: t, v: v } : null;
  }
  /** Die Zeitreise: 10.000 am Anfang, Tiefpunkt (größter Rückgang vom Hoch) und wie lange es bis zum alten Hoch dauerte. */
  function kursWeg(k) {
    if (!k || k.v.length < 26 || k.t[k.t.length - 1] - k.t[0] < 182 * 864e5) return null;
    var w = k.v, peak = 0, best = { dd: 0 }, i, zurueck = null;
    for (i = 1; i < w.length; i++) { if (w[i] > w[peak]) peak = i; var dd = w[i] / w[peak] - 1; if (dd < best.dd) best = { dd: dd, peak: peak, tief: i }; }
    if (best.tief != null) for (i = best.tief; i < w.length; i++) if (w[i] >= w[best.peak]) { zurueck = i; break; }
    return { start: 10000, ende: 10000 * w[w.length - 1] / w[0], von: k.t[0], bis: k.t[k.t.length - 1], punkte: w, zeiten: k.t,
      tief: best.tief != null && best.dd <= -0.05 ? { pct: best.dd * 100, wann: k.t[best.tief], i: best.tief, monate: zurueck == null ? null : Math.max(1, Math.round((k.t[zurueck] - k.t[best.tief]) / (30.44 * 864e5))) } : null };
  }
  /** Jahr für Jahr: Veränderung je Kalenderjahr (Jahresende gegen Vorjahresende; das laufende Jahr bis heute). */
  function kursJahre(k) {
    if (!k) return null;
    var ende = {}, i;
    for (i = 0; i < k.t.length; i++) ende[new Date(k.t[i]).getUTCFullYear()] = k.v[i];
    var ys = Object.keys(ende).map(Number).sort(), rows = [];
    for (i = 1; i < ys.length; i++) rows.push({ y: ys[i], r: (ende[ys[i]] / ende[ys[i - 1]] - 1) * 100 });
    var b = new Date(k.t[k.t.length - 1]), lauf = b.getUTCMonth() < 11 || b.getUTCDate() < 20;
    var voll = lauf ? rows.slice(0, -1) : rows;
    if (voll.length < 3) return null;
    var plus = voll.filter(function (x) { return x.r >= 0; }).length;
    return { rows: rows.slice(-12), lauf: lauf, plus: plus, n: voll.length,
      best: voll.slice().sort(function (x, y) { return y.r - x.r; })[0], worst: voll.slice().sort(function (x, y) { return x.r - y.r; })[0] };
  }
  /** Der Sparplan: am ersten Kurs jedes Monats eine Rate. */
  function kursSparplan(k, rate) {
    if (!k) return null;
    var anteile = 0, ein = 0, mon = -1;
    for (var i = 0; i < k.t.length; i++) { var d = new Date(k.t[i]), m = d.getUTCFullYear() * 12 + d.getUTCMonth(); if (m !== mon) { mon = m; anteile += rate / k.v[i]; ein += rate; } }
    var sp = { rate: rate, ein: ein, wert: anteile * k.v[k.v.length - 1], monate: ein / rate, ab: k.t[0] };
    return sp.monate >= 12 ? sp : null;
  }
  /**
   * Die drei Kurs-Szenen als Liste [kind, name, daten]; cur = Währungszeichen, note = Hinweis unter der Zeitreise.
   * Gemeinsam für Aktien (hier) und ETFs (vorsorge/ui/etf-reel.js).
   */
  function kursSzenen(points, cur, note) {
    var k = kursPunkte(points), W = kursWeg(k), J = W ? kursJahre(k) : null, sp = W ? kursSparplan(k, 100) : null, out = [];
    if (W) out.push(["weg", "Die Zeitreise", { w: W, cur: cur, note: note || "" }]);
    if (J) { J.cur = cur; J.note = note || ""; out.push(["jahre", "Jahr für Jahr", J]); }
    if (sp) out.push(["sparplan", "Der Sparplan", { sp: sp, cur: cur }]);
    return out;
  }
  function val(x) { return x && isNum(x.v) ? x.v : null; }
  function sectorIcon(label) {
    for (var i = 0; i < SECTOR_ICON.length; i++) if (SECTOR_ICON[i][0].test(label || "")) return SECTOR_ICON[i][1];
    return "building";
  }
  /* Jahresreihe; mit Horizont (Story-Satz) genau dessen Jahre von–bis, sonst die letzten zehn.
     Sonst sagt die Überschrift „in 10 Jahren auf das 23-Fache“ (2015–2025) und das Diagramm darunter „×14 seit 2016“. */
  function track(f, id, hz) {
    var t = f.journey && f.journey.available !== false && f.journey.tracks && f.journey.tracks[id];
    if (!Array.isArray(t)) return [];
    t = t.filter(function (p) { return p && isNum(p.v) && p.fy != null; });
    return hz ? t.filter(function (p) { return p.fy >= hz.from && p.fy <= hz.to; }) : t.slice(-10);
  }

  /* ------------------------------------------------------- Inhalte prüfen */
  var BANNED = /(?<!\p{L})(kaufen|verkaufen|kaufempfehlung|kaufsignal|verkaufssignal|kursziel|zielkurs|kurspotenzial|empfehl\p{L}*|unterbewertet|überbewertet|schnäppchen|geheimtipp|top-pick|garantiert|risikolos|todsicher|outperform\p{L}*|chance|chancen|einsteigen|einstieg|für dich|für dein depot)(?!\p{L})/iu;
  function texts(o, out) {
    if (typeof o === "string") out.push(o);
    else if (Array.isArray(o)) o.forEach(function (x) { texts(x, out); });
    else if (o && typeof o === "object") Object.keys(o).forEach(function (k) { if (k !== "belege" && k !== "url" && k !== "original") texts(o[k], out); });
    return out;
  }
  /** Prüft eine Inhaltsdatei; liefert die Liste der Fehler (leer = gültig). */
  function validateContent(c) {
    var e = [], str = function (v, max, path, min) {
      if (typeof v !== "string" || v.trim().length < (min || 2)) e.push(path + ": fehlt");
      else if (v.length > max) e.push(path + ": länger als " + max + " Zeichen (" + v.length + ")");
    }, icon = function (v, path) { if (!ICONS[v]) e.push(path + ": unbekanntes Icon „" + v + "“"); };
    if (!c || typeof c !== "object") return ["kein Objekt"];
    if (c.schema !== SCHEMA) e.push("schema: erwartet " + SCHEMA);
    /* Europa (21.12.2026): Kürzel mit Börsensuffix wie in Insights und der Watchlist (SAP.DE, AIR.PA); Dateien unter reel-content/europa/. */
    if (!/^[A-Z0-9][A-Z0-9-]{0,11}(\.[A-Z]{1,3})?$/.test(c.ticker || "")) e.push("ticker: ungültig");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(c.stand || "")) e.push("stand: Datum JJJJ-MM-TT fehlt");
    // Datenstand (Owner 09.12.2026): Periodenende des jüngsten berücksichtigten Berichts (10-Q/10-K), nicht nach dem Stand.
    if (c.datenstand !== undefined && (!/^\d{4}-\d{2}-\d{2}$/.test(c.datenstand) || c.datenstand > (c.stand || ""))) e.push("datenstand: Datum JJJJ-MM-TT, nicht nach dem Stand");
    str(c.hook, 90, "hook", 12); str(c.satz, 170, "satz", 30); str(c.karte, 40, "karte", 6);
    if (!Array.isArray(c.bausteine) || c.bausteine.length !== 3) e.push("bausteine: genau 3");
    else c.bausteine.forEach(function (b, i) { icon(b.icon, "bausteine[" + i + "].icon"); str(b.name, 14, "bausteine[" + i + "].name"); });
    if (c.segmente) {
      var it = c.segmente.items, withP = 0;
      if (!Array.isArray(it) || it.length < 2 || it.length > 5) e.push("segmente.items: 2 bis 5");
      else it.forEach(function (s, i) {
        var p = "segmente.items[" + i + "]";
        str(s.name, 22, p + ".name"); icon(s.icon, p + ".icon"); str(s.text, 140, p + ".text", 10);
        if (!isNum(s.umsatz) || s.umsatz <= 0) e.push(p + ".umsatz: Zahl > 0");
        if (s.gewinn != null) { withP++; if (!isNum(s.gewinn)) e.push(p + ".gewinn: Zahl"); }
      });
      if (Array.isArray(it) && withP && withP !== it.length) e.push("segmente: gewinn für alle Sparten oder für keine");
      if (!isNum(c.segmente.gj)) e.push("segmente.gj: Geschäftsjahr fehlt");
      str(c.segmente.einheit, 12, "segmente.einheit");
    }
    if (c.geldquellen) {
      var q = c.geldquellen.items, sum = 0;
      if (!Array.isArray(q) || q.length < 3 || q.length > 7) e.push("geldquellen.items: 3 bis 7");
      else {
        q.forEach(function (s, i) {
          var p = "geldquellen.items[" + i + "]";
          str(s.name, 24, p + ".name"); icon(s.icon, p + ".icon"); str(s.text, 120, p + ".text", 10);
          if (!isNum(s.anteil) || s.anteil <= 0) e.push(p + ".anteil: Zahl > 0"); else sum += s.anteil;
        });
        if (sum < 97 || sum > 103) e.push("geldquellen: Anteile ergeben " + sum + " statt 100");
      }
      if (!isNum(c.geldquellen.gj)) e.push("geldquellen.gj: Geschäftsjahr fehlt");
    }
    ["staerken", "risiken"].forEach(function (k) {
      if (!Array.isArray(c[k]) || c[k].length !== 3) { e.push(k + ": genau 3"); return; }
      c[k].forEach(function (s, i) { var p = k + "[" + i + "]"; icon(s.icon, p + ".icon"); str(s.titel, 32, p + ".titel"); str(s.kurz, 44, p + ".kurz"); str(s.text, 190, p + ".text", 20); });
    });
    var belegIdx = function (v, path) {
      if (!Array.isArray(v) || !v.length) { e.push(path + ": Nummer des Belegs fehlt"); return; }
      v.forEach(function (n) { if (!Number.isInteger(n) || !Array.isArray(c.belege) || n < 0 || n >= c.belege.length) e.push(path + ": Beleg " + n + " gibt es nicht"); });
    };
    if (c.geschaeft !== undefined) {
      var gs = c.geschaeft && c.geschaeft.schritte;
      if (!Array.isArray(gs) || gs.length !== 3) e.push("geschaeft.schritte: genau 3");
      else gs.forEach(function (s, i) { var p = "geschaeft.schritte[" + i + "]"; icon(s.icon, p + ".icon"); str(s.titel, 24, p + ".titel"); str(s.text, 100, p + ".text", 10); });
      belegIdx(c.geschaeft && c.geschaeft.beleg, "geschaeft.beleg");
    }
    if (c.burggraben !== undefined) {
      var g = c.burggraben || {}, arten = g.arten || [];
      if (!GRABEN_FALL[g.fall]) e.push("burggraben.fall: klar, nische oder keiner");
      str(g.satz, 170, "burggraben.satz", 30);
      if (!Array.isArray(arten) || arten.length > 2) e.push("burggraben.arten: höchstens 2");
      else arten.forEach(function (x, i) { if (!GRABEN_ART[x]) e.push("burggraben.arten[" + i + "]: netzwerk, wechselkosten, marke, kosten oder lizenz"); });
      if (g.fall === "klar" && !arten.length) e.push("burggraben.arten: bei „klar“ mindestens eine Art");
      if (g.fall === "keiner" && arten.length) e.push("burggraben.arten: bei „keiner“ leer");
      if (g.vergleich !== undefined || g.fall === "klar") {
        if (!Array.isArray(g.vergleich) || g.vergleich.length < (g.fall === "klar" ? 2 : 1) || g.vergleich.length > 3) e.push("burggraben.vergleich: " + (g.fall === "klar" ? "2" : "1") + " bis 3 Wettbewerber");
        else g.vergleich.forEach(function (v, i) { var p = "burggraben.vergleich[" + i + "]"; str(v.name, 28, p + ".name"); str(v.text, 120, p + ".text", 15); });
      }
      if (g.fall === "keiner") {
        if (!Array.isArray(g.worauf) || g.worauf.length < 2 || g.worauf.length > 3) e.push("burggraben.worauf: 2 bis 3 Punkte");
        else g.worauf.forEach(function (w, i) { var p = "burggraben.worauf[" + i + "]"; icon(w.icon, p + ".icon"); str(w.titel, 32, p + ".titel"); str(w.text, 120, p + ".text", 15); });
      } else if (g.worauf !== undefined) e.push("burggraben.worauf: nur bei „keiner“");
      if (g.begruendung !== undefined) str(g.begruendung, 220, "burggraben.begruendung", 30);
      belegIdx(g.beleg, "burggraben.beleg");
    }
    if (c.warum !== undefined) {
      var w0 = c.warum || {}, wz = w0.zitat;
      if (!c.datenstand || !/^\d{4}-\d{2}-\d{2}$/.test(w0.periode || "") || w0.periode < c.datenstand || w0.periode > (c.stand || "")) e.push("warum.periode: muss dem Datenstand entsprechen (" + (c.datenstand || "fehlt") + ") oder jünger sein, höchstens bis zum Stand; neuer Bericht = neue Gründe");
      if (!Array.isArray(w0.punkte) || w0.punkte.length < 1 || w0.punkte.length > 3) e.push("warum.punkte: 1 bis 3");
      else w0.punkte.forEach(function (x, i) {
        var p = "warum.punkte[" + i + "]"; icon(x.icon, p + ".icon"); str(x.frage, 48, p + ".frage", 10); str(x.antwort, 150, p + ".antwort", 25); belegIdx(x.beleg, p + ".beleg");
        if (!/^(Warum|Wieso|Woher|Weshalb) .+\?$/.test(x.frage || "")) e.push(p + ".frage: Frage mit „Warum …?“");
        if (x.original !== undefined) str(x.original, 420, p + ".original", 15);
      });
      if (wz !== undefined) {
        str(wz && wz.text, 160, "warum.zitat.text", 20); str(wz && wz.sprecher, 40, "warum.zitat.sprecher", 3); str(wz && wz.rolle, 40, "warum.zitat.rolle", 3);
        if (wz && wz.original !== undefined) str(wz.original, 260, "warum.zitat.original", 20);
        if (!/^\d{4}-\d{2}-\d{2}$/.test((wz && wz.datum) || "") || wz.datum > (c.stand || "") || wz.datum < (w0.periode || "")) e.push("warum.zitat.datum: Tag der Telefonkonferenz, nach dem Periodenende und nicht nach dem Stand");
        belegIdx(wz && wz.beleg, "warum.zitat.beleg");
      }
    }
    if (c.warumOffen !== undefined) { str(c.warumOffen, 200, "warumOffen", 20); if (c.warum !== undefined) e.push("warumOffen: nur ohne „warum“"); }
    if (c.zuletzt !== undefined) {
      if (!Array.isArray(c.zuletzt) || c.zuletzt.length < 1 || c.zuletzt.length > 3) e.push("zuletzt: 1 bis 3 Ereignisse");
      else c.zuletzt.forEach(function (z, i) {
        var p = "zuletzt[" + i + "]";
        if (!/^\d{4}-\d{2}-\d{2}$/.test(z.datum || "") || z.datum > (c.stand || "")) e.push(p + ".datum: JJJJ-MM-TT, nicht nach dem Stand");
        if (!ZULETZT_ART[z.art]) e.push(p + ".art: " + Object.keys(ZULETZT_ART).join(", "));
        str(z.text, 150, p + ".text", 20); belegIdx(z.beleg, p + ".beleg");
      });
    }
    if (c.schaetzfrage) {
      str(c.schaetzfrage.frage, 110, "schaetzfrage.frage", 12); str(c.schaetzfrage.text, 150, "schaetzfrage.text", 10); str(c.schaetzfrage.einheit, 4, "schaetzfrage.einheit", 1);
      if (!isNum(c.schaetzfrage.antwort) || c.schaetzfrage.antwort < 0 || c.schaetzfrage.antwort > 100) e.push("schaetzfrage.antwort: 0 bis 100");
    }
    if (c.quiz) {
      str(c.quiz.frage, 90, "quiz.frage", 12); str(c.quiz.text, 150, "quiz.text", 10);
      if (!Array.isArray(c.quiz.optionen) || c.quiz.optionen.length !== 3) e.push("quiz.optionen: genau 3");
      else c.quiz.optionen.forEach(function (o, i) { str(o, 28, "quiz.optionen[" + i + "]"); });
      if ([0, 1, 2].indexOf(c.quiz.richtig) < 0) e.push("quiz.richtig: 0, 1 oder 2");
    }
    if (!Array.isArray(c.belege) || c.belege.length < 2) e.push("belege: mindestens 2");
    else c.belege.forEach(function (b, i) {
      str(b.titel, 120, "belege[" + i + "].titel");
      if (!/^https:\/\/[^\s]+$/.test(b.url || "")) e.push("belege[" + i + "].url: https-Adresse");
      if (!/^\d{4}-\d{2}-\d{2}$/.test(b.abgerufen || "")) e.push("belege[" + i + "].abgerufen: Datum");
    });
    texts(c, []).forEach(function (t) { var m = BANNED.exec(t); if (m) e.push("Wortwahl: „" + m[0] + "“ in „" + t.slice(0, 60) + "“"); });
    return e;
  }

  /* --------------------------------------------------------------- Szenen */
  /**
   * Baut die Szenen eines Reels. detail = Discover-Aktiendatei, content = geprüfte Inhaltsdatei oder null.
   * Liefert null, wenn zu wenig Stoff da ist (weniger als drei Inhaltsszenen).
   */
  function compose(detail, content, heute, kurse) {
    var d = detail || {}, c = content && !validateContent(content).length ? content : null;
    var ticker = String(d.symbol || (c && c.ticker) || "").toUpperCase(), name = d.companyName || ticker, short = d.shortName || shortName(name);
    var f = d.fundamentals && d.fundamentals.available !== false ? d.fundamentals : {}, la = (f.latest && f.latest.annual) || {}, fy = f.latest && f.latest.fiscalYear;
    var un = f.units || {}, wRev = un.revenue || "USD", cur = zeichen(wRev), gleich = function (m) { return !un[m] || un[m] === wRev; };
    var rev = val(la.revenue), ni = val(la.net_income), oi = val(la.operating_income), gp = val(la.gross_profit);
    var mCur = zeichen(f.valuation && f.valuation.marketCap && f.valuation.marketCap.currency), niCur = zeichen(un.net_income || wRev);
    var mcap = f.valuation && f.valuation.marketCap && isNum(f.valuation.marketCap.value) ? f.valuation.marketCap.value : null;
    var sector = d.sectorLabel || d.sector || "", industry = d.industry || "", sIcon = sectorIcon(sector + " " + industry);
    var mid = [], S = function (kind, name, o) { o.kind = kind; o.name = name; o.dur = DUR[kind]; mid.push(o); };

    /* In einem Satz */
    var index = (d.indexMemberships || []).map(function (x) { return x.shortLabel; }).filter(Boolean)[0];
    var satz = c ? c.satz : d.was ? short + ": " + d.was + "." : industry ? short + " gehört zur Branche „" + industry + "“" + (sector ? " im Sektor " + sector : "") + "." : "";
    var trio = c ? c.bausteine : [sector && { icon: sIcon, name: sector }, d.exchange && { icon: "pin", name: d.exchange }, index && { icon: "star", name: index }].filter(Boolean);
    if (satz) S("satz", "In einem Satz", { text: satz, trio: trio });

    /* So verdient die Firma ihr Geld (recherchiert): drei Schritte */
    if (c && c.geschaeft) S("geschaeft", "Das Geschäftsmodell", { title: "So verdient " + short + " Geld", steps: c.geschaeft.schritte });

    /* Die Größenordnung */
    var stats = [];
    if (isNum(rev) && rev > 0) stats.push({ icon: "dollar", big: usd(rev, cur), label: "Umsatz im Geschäftsjahr " + fy });
    if (isNum(ni)) stats.push({ icon: ni >= 0 ? "coin" : "down", big: usd(Math.abs(ni), niCur), label: (ni >= 0 ? "Gewinn" : "Verlust") + " im Geschäftsjahr " + fy });
    if (isNum(mcap)) stats.push({ icon: "chart", big: usd(mcap, mCur), label: "Börsenwert (Kurs mal Aktienzahl)" });
    if (stats.length >= 2) S("stats", "Die Größenordnung", { items: stats });

    /* Schätz mal */
    var margin = isNum(rev) && rev > 0 && isNum(ni) && gleich("net_income") ? ni / rev * 100 : null;
    if (c && c.schaetzfrage) S("guess", "Schätz mal", { frage: c.schaetzfrage.frage, antwort: Math.round(c.schaetzfrage.antwort), anzeige: num(c.schaetzfrage.antwort, Math.round(c.schaetzfrage.antwort * 10) === c.schaetzfrage.antwort * 10 ? (Number.isInteger(c.schaetzfrage.antwort) ? 0 : 1) : 2), einheit: c.schaetzfrage.einheit, text: c.schaetzfrage.text });
    else if (isNum(margin) && margin >= 0.5 && margin <= 70)
      S("guess", "Schätz mal", { frage: "Von 100 " + cur + " Umsatz: Wie viel" + (cur === "$" ? "e Dollar bleiben" : cur === "€" ? "e Euro bleiben" : " bleibt") + " bei " + short + " als Gewinn?", antwort: Math.round(margin), einheit: cur,
        text: usd(ni, cur) + " Gewinn bei " + usd(rev, cur) + " Umsatz im Geschäftsjahr " + fy + "." });

    /* Die Geldkarte (recherchiert): Sparten nach Umsatz und Gewinn */
    var segs = null;
    if (c && c.segmente) {
      var it = c.segmente.items, sumU = it.reduce(function (a, s) { return a + s.umsatz; }, 0), hasP = it.every(function (s) { return isNum(s.gewinn); });
      var sumP = hasP ? it.reduce(function (a, s) { return a + Math.max(0, s.gewinn); }, 0) : 0;
      segs = it.map(function (s) {
        return { name: s.name, icon: s.icon, text: s.text, rev: Math.round(s.umsatz / sumU * 100), prof: hasP && sumP > 0 ? Math.round(Math.max(0, s.gewinn) / sumP * 100) : null,
          keep: hasP ? Math.round(s.gewinn / s.umsatz * 100) : null, umsatz: s.umsatz, gewinn: hasP ? s.gewinn : null };
      });
      S("karte", "Die Geldkarte", { items: segs, profit: hasP && sumP > 0, gj: c.segmente.gj, einheit: c.segmente.einheit });
    }

    /* Die Zeitreise: Umsatz und Gewinn je Geschäftsjahr */
    var st0 = f.story && f.story.available !== false && f.story.statements && f.story.statements[0];
    var hz = st0 && f.story.horizon && isNum(f.story.horizon.from) && isNum(f.story.horizon.to) ? f.story.horizon : null;
    var tr = track(f, "revenue", hz), tn = track(f, "net_income", hz);
    /* Passt der Horizont nicht zur Reihe (Satz ohne Anfangs- oder Endjahr im Diagramm), lieber ohne Satz als widersprüchlich. */
    if (hz && (!tr.length || tr[0].fy !== hz.from || tr[tr.length - 1].fy !== hz.to)) { st0 = null; tr = track(f, "revenue"); tn = track(f, "net_income"); }
    if (tr.length >= 3) {
      var tracks = [{ id: "rev", label: "Umsatz", cur: cur, points: tr.map(function (p) { return { fy: p.fy, v: p.v }; }) }];
      if (tn.length >= 3) tracks.push({ id: "ni", label: "Gewinn", cur: niCur, points: tn.map(function (p) { return { fy: p.fy, v: p.v }; }) });
      S("verlauf", "Umsatz und Gewinn", { tracks: tracks, title: (st0 && st0.text) || "Umsatz seit " + tr[0].fy });
    }

    /* Die Aktie im Zeitraffer (Owner 24.12.2026): 10.000 am Anfang, Jahr für Jahr, Sparplan; nur Kurs, ohne Dividenden. */
    var ks = kurse && kurse.points ? kursSzenen(kurse.points, kurse.cur || "$", kurse.cur === "€" ? "In Euro gerechnet, nur Kursentwicklung ohne Dividenden." : "In US-Dollar gerechnet, nur Kursentwicklung ohne Dividenden.") : [];
    ks.forEach(function (x) { S(x[0], x[1], x[2]); });

    /* Von 100 $ bleiben */
    if (segs && segs.every(function (s) { return isNum(s.keep); }))
      S("hundert", "Was hängen bleibt", { cur: cur, title: "Von 100 " + cur + " Umsatz bleiben als Gewinn:", rows: segs.map(function (s) { return { icon: s.icon, name: s.name, keep: s.keep }; }).sort(function (a, b) { return b.keep - a.keep; }).slice(0, 4) });
    else if (isNum(rev) && rev > 0) {
      var rows = [[gp, "box", "nach Herstellkosten", "gross_profit"], [oi, "factory", "nach allen Betriebskosten", "operating_income"], [ni, "coin", "unterm Strich", "net_income"]]
        .filter(function (r) { return isNum(r[0]) && gleich(r[3]) && Math.abs(r[0] / rev) <= 1; }).map(function (r) { return { icon: r[1], name: r[2], keep: Math.round(r[0] / rev * 100) }; });
      if (rows.length >= 2) S("hundert", "Was hängen bleibt", { cur: cur, title: "Von 100 " + cur + " Umsatz bleiben bei " + short + ":", rows: rows });
    }

    /* Warum? (recherchiert): Gründe hinter den jüngsten Zahlen und, falls vorhanden, ein Satz aus der Telefonkonferenz */
    var hd = heute || new Date().toISOString().slice(0, 10), tag = function (x) { return x.slice(8, 10) + "." + x.slice(5, 7) + "." + x.slice(0, 4); };
    if (c && c.warum && c.warum.periode >= new Date(Date.parse(hd) - WARUM_TAGE * 864e5).toISOString().slice(0, 10)) {
      var wq = c.warum.zitat;
      S("warum", "Warum?", { bis: tag(c.warum.periode), items: c.warum.punkte.map(function (x) { return { icon: x.icon, frage: x.frage, antwort: x.antwort }; }) });
      if (wq) S("zitat", "Aus der Telefonkonferenz", { text: wq.text, sprecher: wq.sprecher, rolle: wq.rolle, datum: tag(wq.datum), uebersetzt: !!wq.original, short: short });
    }

    /* Geldquellen (recherchiert) */
    if (c && c.geldquellen) S("quellen", "Die Geldquellen", { gj: c.geldquellen.gj, items: c.geldquellen.items.slice().sort(function (a, b) { return b.anteil - a.anteil; }).map(function (s) { return { name: s.name, icon: s.icon, pct: s.anteil, text: s.text }; }) });

    /* Stärken und Risiken (recherchiert) */
    /* Der Burggraben (recherchiert): klar, Nische oder keiner; der Titel der Stärken folgt dem Fall und behauptet nie mehr. */
    var gb = c && c.burggraben;
    if (gb) S("graben", GRABEN_FALL[gb.fall], { fall: gb.fall, satz: gb.satz, arten: (gb.arten || []).map(function (x) { return { icon: GRABEN_ART[x][0], name: GRABEN_ART[x][1] }; }), vergleich: gb.vergleich || [], worauf: gb.worauf || [], short: short });
    if (c) {
      var sTitel = !gb ? "Worin " + short + " stark ist" : gb.fall === "klar" ? "Was " + short + " schwer angreifbar macht" : gb.fall === "nische" ? "Worin " + short + " sich abhebt" : "Was " + short + " mitbringt";
      S("list", "Die Stärken", { kicker: "Die Stärken", title: sTitel, items: c.staerken });
      S("list", "Die Kehrseite", { kicker: "Die Kehrseite", title: "Was das Geschäft belasten kann", items: c.risiken });
    }

    /* Zuletzt passiert (recherchiert): nur Einträge der letzten 183 Tage, neueste zuerst */
    if (c && c.zuletzt) {
      var h = heute || new Date().toISOString().slice(0, 10), grenze = new Date(Date.parse(h) - ZULETZT_TAGE * 864e5).toISOString().slice(0, 10);
      var zl = c.zuletzt.filter(function (z) { return z.datum >= grenze && z.datum <= h; }).sort(function (x, y) { return x.datum < y.datum ? 1 : -1; });
      if (zl.length) S("zuletzt", "Zuletzt passiert", { items: zl.map(function (z) { return { icon: ZULETZT_ART[z.art], datum: z.datum.slice(8, 10) + "." + z.datum.slice(5, 7) + "." + z.datum.slice(0, 4), text: z.text }; }) });
    }

    /* Zahlen-Check (automatisch) */
    var cats = ((f.health && f.health.available !== false && f.health.categories) || []).filter(function (x) { return HEALTH[x.id] && x.grade; });
    if (cats.length >= 2) S("check", "Der Zahlen-Check", { items: cats.map(function (x) {
      return { icon: HEALTH[x.id][0], titel: HEALTH[x.id][1], kurz: x.grade, text: String(x.detail || "").replace(/Geschaeftsjahr/g, "Geschäftsjahr").replace(/ueber/g, "über") };
    }) });

    /* Bewertung im Vergleich (automatisch) */
    var pe = f.valuation && f.valuation.pe && f.valuation.pe.value, med = f.valuation && f.valuation.relative && f.valuation.relative.peMedian;
    if (isNum(pe) && pe > 0 && pe < 400 && isNum(med) && med > 0) S("bewertung", "Die Bewertung", { pe: pe, median: med, label: (f.valuation.relative && f.valuation.relative.label) || "" });

    if (mid.length < 3) return null;

    /* Abschluss: Frage und Firmenkarte */
    var quiz = null;
    if (c && c.quiz) quiz = { frage: c.quiz.frage, optionen: c.quiz.optionen.slice(), richtig: c.quiz.richtig, text: c.quiz.text };
    else if (isNum(rev) && rev > 0) {
      var order = [[0, 1, 2], [1, 0, 2], [1, 2, 0]][hash(ticker) % 3], opts = [usd(rev, cur), usd(rev / 5, cur), usd(rev * 4, cur)];
      quiz = { frage: "Wie viel Umsatz machte " + short + " im Geschäftsjahr " + fy + "?", optionen: order.map(function (i) { return opts[i]; }), richtig: order.indexOf(0), text: "Im Geschäftsjahr " + fy + " waren es " + usd(rev, cur) + "." };
    }
    var fact = segs && segs[0].prof != null ? null : isNum(margin) ? { wert: num(margin, margin < 10 && margin > -10 ? 1 : 0) + " %", label: "Nettomarge" } : isNum(rev) ? { wert: usd(rev, cur), label: "Umsatz" } : null;
    if (segs && segs[0].prof != null) { var top = segs.slice().sort(function (a, b) { return b.prof - a.prof; })[0]; fact = { wert: top.prof + " %", label: "Gewinn aus " + top.name }; }

    var hook = c ? c.hook : (d.hook && d.hook.text) || (d.was ? d.was + "." : industry ? "Branche: " + industry + "." : "");
    var coverIcons = (c ? c.bausteine.map(function (b) { return b.icon; }) : [sIcon]).concat(["chart", "dollar", "globe", "coin", "users"]).filter(function (x, i, a) { return a.indexOf(x) === i; }).slice(0, 5);
    var scenes = [{ kind: "cover", name: "Reel startet", dur: DUR.cover, title: short, hook: hook, icons: coverIcons, deep: !!c }].concat(mid);
    scenes.push({ kind: "finale", name: "Durchblick-Check", dur: 0, quiz: quiz, card: { title: short, sub: (c && c.karte) || d.was || industry || sector, fact: fact } });

    /* Farbschnitte: Karten und Verläufe auf Schwarz, dazwischen wechseln Neongrün und Weiß; Anfang und Ende dunkel. */
    var n = 0;
    scenes.forEach(function (s, i) {
      s.theme = i === 0 || i === scenes.length - 1 || s.kind === "karte" || s.kind === "quellen" || s.kind === "verlauf" || s.kind === "weg" || s.kind === "graben" ? "dark" : n++ % 2 ? "white" : "lime";
    });

    return { ticker: ticker, name: name, short: short, deep: !!c, fy: fy || null, asOf: f.asOf || d.asOf || null, stand: c ? c.stand : null, belege: c ? c.belege : [], scenes: scenes, kurs: ks.length > 0, quelle: d.geschaeftszahlen && d.geschaeftszahlen.quelle === "FISCAL_AI" ? "Zahlen aus den Geschäftsberichten des Unternehmens" : undefined };
  }

  /* ------------------------------------------------------- Punkte, Sammlung */
  function score(st, reel) {
    var g = reel.scenes.filter(function (s) { return s.kind === "guess"; })[0], q = reel.scenes[reel.scenes.length - 1].quiz;
    var bonus = g && st.revealed ? Math.max(0, 20 - Math.abs(st.guess - g.antwort)) : 0;
    return Object.keys(st.seen).length * 5 + bonus + (q && st.answer === q.richtig ? 20 : 0);
  }
  function cards() { try { return JSON.parse(root.localStorage.getItem(CARDS_KEY)) || {}; } catch (e) { return {}; } }
  /** Firmenkarte merken (höchste Punktzahl bleibt). Liefert {nr, punkte}. */
  function collect(ticker, points) {
    var all = cards(), had = all[ticker];
    if (!had) all[ticker] = { n: Object.keys(all).length + 1, p: points, d: new Date().toISOString().slice(0, 10) };
    else if (points > had.p) had.p = points;
    try { root.localStorage.setItem(CARDS_KEY, JSON.stringify(all)); } catch (e) { /* ohne Speicher gilt die Karte nur in dieser Sitzung */ }
    return { nr: all[ticker].n, punkte: all[ticker].p };
  }
  function cardOf(ticker) { return cards()[ticker] || null; }

  /* ---------------------------------------------------------------- Markup */
  function svg(icon, size) { return '<svg aria-hidden="true" width="' + (size || 24) + '" height="' + (size || 24) + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + (ICONS[icon] || ICONS.dots) + '"/></svg>'; }
  function a(delay, cls) { return ' class="vr-a' + (cls ? " " + cls : "") + '" style="--d:' + delay + 's"'; }
  /** Linie der Zeitreise: x nach Zeit (zeiten) oder, ohne Zeiten, gleichmäßig nach Index; höchstens 140 Stützpunkte. */
  function kursLinie(W, w, h) {
    var p = W.punkte, n = p.length, k = Math.max(1, Math.ceil(n / 140)), pts = [], min = Infinity, max = -Infinity, i, T = W.zeiten;
    for (i = 0; i < n; i += k) pts.push(i); if (pts[pts.length - 1] !== n - 1) pts.push(n - 1);
    if (W.tief && pts.indexOf(W.tief.i) < 0) { pts.push(W.tief.i); pts.sort(function (x, y) { return x - y; }); }
    pts.forEach(function (j) { min = Math.min(min, p[j]); max = Math.max(max, p[j]); });
    var X = function (j) { return (T ? (T[j] - T[0]) / ((T[n - 1] - T[0]) || 1) * w : j / ((n - 1) || 1) * w).toFixed(1); };
    var Y = function (v) { return (h - 8 - (v - min) / (max - min || 1) * (h - 16)).toFixed(1); };
    return { d: pts.map(function (j, m) { return (m ? "L" : "M") + X(j) + " " + Y(p[j]); }).join(""), X: X, Y: Y };
  }
  function mark(text) { return esc(text).replace(/\*([^*]{2,40})\*/g, "<mark>$1</mark>"); }
  function sizeBy(len, steps) { for (var i = 0; i < steps.length; i++) if (len <= steps[i][0]) return steps[i][1]; return steps[steps.length - 1][1]; }
  function circle(icon, cls) { return '<span class="vr-ic ' + (cls || "") + '">' + svg(icon, 28) + "</span>"; }

  var FLOAT = [[2, 4, 112, -8, "acc"], [58, 0, 136, 7, "fg"], [36, 43, 84, -4, "tile"], [6, 64, 88, 10, "fg"], [70, 60, 96, -10, "acc"]];
  var BUBBLE = [[0, 0, 150], [162, 6, 118], [252, 134, 100], [160, 140, 78], [44, 164, 70], [126, 230, 50], [200, 236, 44]];

  var RENDER = {
    cover: function (s) {
      return '<div class="vr-float">' + s.icons.map(function (ic, i) {
        var p = FLOAT[i];
        return '<div class="vr-fl vr-pop" style="left:' + p[0] + "%;top:" + p[1] + "%;--d:" + (0.05 + i * 0.15) + 's"><div class="vr-fl-t vr-c-' + p[4] + '" style="width:' + p[2] + "px;height:" + p[2] + "px;rotate:" + p[3] + "deg;animation-delay:" + (i * 0.4) + 's">' + svg(ic, Math.round(p[2] * 0.46)) + "</div></div>";
      }).join("") + "</div>" +
        "<div" + a(0.5, "vr-kick vr-acc") + ">" + (s.deep ? "Reel" : "Kurzporträt · Reel") + "</div>" +
        '<h2 class="vr-a vr-giant" style="--d:.65s;font-size:' + sizeBy(s.title.length, [[7, 84], [10, 66], [14, 50], [99, 40]]) + 'px">' + esc(s.title) + "</h2>" +
        (s.hook ? '<p class="vr-a vr-hook" style="--d:.9s;font-size:' + sizeBy(s.hook.length, [[50, 27], [75, 23], [999, 20]]) + 'px">' + mark(s.hook) + "</p>" : "");
    },
    satz: function (s) {
      return "<div" + a(0, "vr-kick") + ">In einem Satz</div>" +
        '<p class="vr-a vr-big" style="--d:.15s;font-size:' + sizeBy(s.text.length, [[80, 35], [120, 30], [999, 26]]) + 'px">' + esc(s.text) + "</p>" +
        (s.trio.length ? '<div class="vr-trio">' + s.trio.map(function (t, i) {
          return '<div class="vr-pop" style="--d:' + (0.5 + i * 0.2) + 's"><span class="vr-ic vr-ic-xl">' + svg(t.icon, 42) + "</span><b>" + esc(t.name) + "</b></div>";
        }).join("") + "</div>" : "");
    },
    stats: function (s) {
      return "<div" + a(0, "vr-kick vr-acc") + ">Die Größenordnung</div>" + s.items.map(function (z, i) {
        return '<div class="vr-a vr-stat" style="--d:' + (0.15 + i * 0.3) + 's">' + circle(z.icon, "vr-ic-l vr-pulse") + '<div><div class="vr-num" style="font-size:' + sizeBy(z.big.length, [[9, 50], [11, 42], [99, 34]]) + 'px">' + esc(z.big) + '</div><div class="vr-sub">' + esc(z.label) + "</div></div></div>";
      }).join("");
    },
    guess: function (s, st) {
      return "<div" + a(0) + '><span class="vr-chip">Schätz mal</span></div>' +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(s.frage.length, [[60, 31], [90, 27], [999, 23]]) + 'px">' + esc(s.frage) + "</p>" +
        '<div class="vr-a vr-tile" style="--d:.25s"><div class="vr-num vr-guess" id="vr-g">' + st.guess + "<small> " + esc(s.einheit) + '</small></div><label class="vr-sub" for="vr-range" style="display:block;text-align:center">Schieben zum Schätzen</label>' +
        '<input id="vr-range" type="range" min="0" max="100" step="1" value="' + st.guess + '"' + (st.revealed ? " disabled" : "") + "></div>" +
        (st.revealed ? '<div class="vr-pop vr-reveal"><div class="vr-num">' + (s.anzeige || s.antwort) + "<small> " + esc(s.einheit) + "</small></div><div><b>" + esc(guessVerdict(st.guess, s.antwort)) + '</b><div class="vr-sm">' + esc(s.text) + "</div></div></div>"
          : '<button type="button" class="vr-btn vr-pulse" data-vr="reveal">Auflösen</button>');
    },
    karte: function (s, st) {
      var prof = st.mode === "prof" && s.profit, lead = s.items.slice().sort(function (x, y) { return (y.prof || 0) - (x.prof || 0) || y.rev - x.rev; })[0];
      var big = s.items.slice().sort(function (x, y) { return y.rev - x.rev; })[0], sel = s.items[st.seg] || lead;
      return '<h2 class="vr-a vr-h" style="--d:0s">Die Geldkarte</h2>' +
        (s.profit ? '<div class="vr-toggle"><button type="button" data-vr="mode:rev" aria-pressed="' + !prof + '">Umsatz</button><button type="button" data-vr="mode:prof" aria-pressed="' + prof + '">Gewinn</button></div>' : "") +
        '<div class="vr-map">' + s.items.map(function (x, i) {
          var v = prof ? x.prof : x.rev;
          return '<button type="button" class="vr-seg ' + (x === lead ? "vr-c-acc" : x === big ? "vr-c-fg" : "vr-c-mid") + '" data-vr="seg:' + i + '" aria-pressed="' + (x === sel) + '" style="flex-grow:' + Math.max(v, 0.01) + '">' + svg(x.icon, 26) + "<span>" + esc(x.name) + "</span><b>" + v + " %</b></button>";
        }).join("") + "</div>" +
        '<p class="vr-sm" id="vr-seltext"><b>' + esc(sel.name) + ":</b> " + esc(sel.text) + "</p>";
    },
    verlauf: function (s, st) {
      var t = s.tracks[st.track] || s.tracks[0], p = t.points, max = Math.max.apply(null, p.map(function (x) { return Math.abs(x.v); })) || 1, last = p[p.length - 1], first = p[0];
      var mult = first.v > 0 && last.v > 0 ? last.v / first.v : null;
      return "<div" + a(0, "vr-kick vr-acc") + ">Umsatz und Gewinn · " + first.fy + " bis " + last.fy + "</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(s.title.length, [[45, 31], [70, 26], [999, 22]]) + 'px">' + esc(s.title) + "</p>" +
        (s.tracks.length > 1 ? '<div class="vr-toggle">' + s.tracks.map(function (x, i) { return '<button type="button" data-vr="track:' + i + '" aria-pressed="' + (x === t) + '">' + x.label + "</button>"; }).join("") + "</div>" : "") +
        '<div class="vr-bars" role="img" aria-label="' + esc(t.label + " je Geschäftsjahr von " + first.fy + " bis " + last.fy) + '">' + p.map(function (x, i) {
          return '<i class="' + (x.v < 0 ? "is-neg" : "") + (i === p.length - 1 ? " is-last" : "") + '" style="height:' + Math.max(2, Math.round(Math.abs(x.v) / max * 100)) + "%;animation-delay:" + (0.2 + i * 0.09) + 's"></i>';
        }).join("") + '</div><div class="vr-axis"><span>' + first.fy + "</span><span>" + last.fy + "</span></div>" +
        '<div class="vr-a vr-row2" style="--d:1.1s"><div><div class="vr-num" style="font-size:38px">' + esc(usd(last.v, t.cur)) + '</div><div class="vr-sub">' + t.label + " " + last.fy + (last.v < 0 ? " (Verlust)" : "") + "</div></div>" +
        (mult && mult >= 1.15 ? '<div class="vr-chip vr-chip-acc">×' + num(mult, mult < 10 ? 1 : 0) + " seit " + first.fy + "</div>" : "") + "</div>" +
        (p.some(function (x) { return x.v < 0; }) ? '<p class="vr-xs">Umrandete Balken sind Verlustjahre.</p>' : "");
    },
    hundert: function (s) {
      return "<div" + a(0, "vr-kick") + ">Was hängen bleibt</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(s.title.length, [[40, 33], [60, 28], [999, 24]]) + 'px">' + esc(s.title) + "</p>" + s.rows.map(function (m, i) {
          return '<div class="vr-a" style="--d:' + (0.3 + i * 0.3) + 's"><div class="vr-keep">' + circle(m.icon) + "<span>" + esc(m.name) + '</span><b class="vr-num">' + (m.keep < 0 ? "−" : "") + Math.abs(m.keep) + ' ' + esc(s.cur || "$") + '</b></div><div class="vr-meter"><i style="width:' + Math.max(0, Math.min(100, m.keep)) + "%;animation-delay:" + (0.5 + i * 0.3) + 's"></i></div></div>';
        }).join("") + (s.rows.some(function (m) { return m.keep < 0; }) ? '<p class="vr-xs">Ein Minus heißt: Die Kosten waren höher als der Umsatz.</p>' : "");
    },
    quellen: function (s, st) {
      var top = s.items[0].pct, sel = s.items[st.src] || s.items[0];
      return '<h2 class="vr-a vr-h" style="--d:0s">' + (s.items.length === 7 ? "Sieben" : s.items.length === 6 ? "Sechs" : s.items.length === 5 ? "Fünf" : s.items.length === 4 ? "Vier" : "Drei") + ' Geldquellen</h2><p class="vr-sub">Je größer die Blase, desto mehr Umsatz. Tippe eine an.</p>' +
        '<div class="vr-bub" id="vr-bub">' + s.items.map(function (p, i) {
          var b = BUBBLE[i], size = Math.round(Math.min(b[2], Math.max(44, 150 * Math.sqrt(p.pct / top)))), off = Math.round((b[2] - size) / 2);
          return '<div class="vr-pop" style="left:' + (b[0] + off) + "px;top:" + (b[1] + off) + "px;--d:" + (0.1 + i * 0.12) + 's"><button type="button" class="' + (i === 0 ? "vr-c-fg" : i === 2 ? "vr-c-acc" : i === 3 ? "vr-c-fg" : "vr-c-mid") + '" data-vr="src:' + i + '" aria-label="' + esc(p.name + ", " + p.pct + " Prozent") + '" aria-pressed="' + (p === sel) + '" style="width:' + size + "px;height:" + size + 'px">' + svg(p.icon, Math.round(size * (size >= 70 ? 0.3 : 0.5))) + (size >= 70 ? '<b style="font-size:' + Math.round(size / 5.5) + 'px">' + num(p.pct, 0) + " %</b>" : "") + "</button></div>";
        }).join("") + "</div>" +
        '<div class="vr-tile"><div class="vr-row2"><b style="font-size:17px">' + esc(sel.name) + '</b><b class="vr-acc" style="font-size:17px">' + num(sel.pct, 0) + ' %</b></div><p class="vr-sm" style="margin-top:4px">' + esc(sel.text) + "</p></div>";
    },
    geschaeft: function (s) {
      return "<div" + a(0, "vr-kick") + ">Das Geschäftsmodell</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(s.title.length, [[30, 33], [44, 28], [999, 24]]) + 'px">' + esc(s.title) + "</p>" +
        '<ol class="vr-steps">' + s.steps.map(function (k, i) {
          return '<li class="vr-a" style="--d:' + (0.3 + i * 0.35) + 's">' + circle(k.icon, "vr-ic-l") + "<span><b>" + esc(k.titel) + "</b><span>" + esc(k.text) + "</span></span></li>";
        }).join("") + "</ol>";
    },
    graben: function (s) {
      var head = s.fall === "keiner" ? "Kein dauerhafter Vorsprung erkennbar" : s.fall === "klar" ? "Was " + s.short + " schützt" : "Was " + s.short + " besonders macht";
      var rows = s.fall === "keiner" ? s.worauf.map(function (w) { return { icon: w.icon, titel: w.titel, text: w.text }; })
        : s.vergleich.map(function (v) { return { icon: "search", titel: "Im Vergleich: " + v.name, text: v.text }; });
      return "<div" + a(0, "vr-kick vr-acc") + ">" + esc(GRABEN_FALL[s.fall]) + "</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(head.length, [[30, 31], [44, 27], [999, 23]]) + 'px">' + esc(head) + "</p>" +
        (s.arten.length ? '<div class="vr-a vr-arten" style="--d:.25s">' + s.arten.map(function (x) { return '<span class="vr-chip vr-chip-acc">' + svg(x.icon, 16) + " " + esc(x.name) + "</span>"; }).join("") + "</div>" : "") +
        '<p class="vr-a vr-sm" style="--d:.4s">' + esc(s.satz) + "</p>" +
        rows.map(function (k, i) {
          return '<div class="vr-a vr-li vr-li-static" style="--d:' + (0.6 + i * 0.2) + 's">' + circle(k.icon) + "<span><b>" + esc(k.titel) + "</b><span>" + esc(k.text) + "</span></span></div>";
        }).join("");
    },
    warum: function (s) {
      return "<div" + a(0, "vr-kick") + ">Warum? · Zahlen bis " + esc(s.bis) + '</div><p class="vr-a vr-big" style="--d:.1s;font-size:29px">Was hinter den Zahlen steckt</p>' + s.items.map(function (x, i) {
        return '<div class="vr-a vr-li vr-li-static" style="--d:' + (0.3 + i * 0.25) + 's">' + circle(x.icon, "vr-ic-l") + "<span><b>" + esc(x.frage) + "</b><span>" + esc(fest(x.antwort)) + "</span></span></div>";
      }).join("") + '<p class="vr-xs">Gründe, wie die Firma sie selbst nennt.</p>';
    },
    zitat: function (s) {
      return "<div" + a(0, "vr-kick") + ">Aus der Telefonkonferenz · " + esc(s.datum) + '</div><figure class="vr-a vr-zitat" style="--d:.2s"><blockquote style="font-size:' + sizeBy(s.text.length, [[80, 34], [120, 29], [999, 25]]) + 'px">„' + esc(s.text) + "“</blockquote><figcaption><b>" + esc(s.sprecher) + "</b>" + esc(s.rolle + " von " + s.short) + "</figcaption></figure>" +
        '<p class="vr-xs">Aussage der Firmenleitung' + (s.uebersetzt ? ", aus dem Englischen übersetzt" : "") + ". Keine Einschätzung von Vision Universe.</p>";
    },
    zuletzt: function (s) {
      return "<div" + a(0, "vr-kick") + '>Zuletzt passiert</div><p class="vr-a vr-big" style="--d:.1s;font-size:31px">Was sich zuletzt getan hat</p>' + s.items.map(function (z, i) {
        return '<div class="vr-a vr-li vr-li-static" style="--d:' + (0.3 + i * 0.25) + 's">' + circle(z.icon, "vr-ic-l") + "<span><b>" + esc(z.datum) + "</b><span>" + esc(z.text) + "</span></span></div>";
      }).join("") + '<p class="vr-xs">Aus Pflichtmeldungen der Firma. Einträge verschwinden nach sechs Monaten.</p>';
    },
    list: function (s, st) {
      return "<div" + a(0, "vr-kick") + ">" + esc(s.kicker) + "</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(s.title.length, [[36, 33], [52, 28], [999, 24]]) + 'px">' + esc(s.title) + "</p>" + s.items.map(function (k, i) {
          var open = st.open === i;
          return '<button type="button" class="vr-a vr-li" data-vr="open:' + i + '" aria-expanded="' + open + '" style="--d:' + (0.3 + i * 0.2) + 's">' + circle(k.icon, "vr-ic-l") + "<span><b>" + esc(k.titel) + "</b><span>" + esc(open ? k.text : k.kurz) + "</span></span></button>";
        }).join("") + '<p class="vr-xs">Tippen klappt die Erklärung auf.</p>';
    },
    check: function (s, st) {
      return "<div" + a(0, "vr-kick") + '>Der Zahlen-Check</div><p class="vr-a vr-big" style="--d:.1s;font-size:31px">Was die Geschäftsberichte zeigen</p>' + s.items.map(function (k, i) {
        var open = st.open === i;
        return '<button type="button" class="vr-a vr-li" data-vr="open:' + i + '" aria-expanded="' + open + '" style="--d:' + (0.3 + i * 0.18) + 's">' + circle(k.icon, "vr-ic-l") + "<span><b>" + esc(k.titel) + ": " + esc(k.kurz) + "</b><span>" + esc(open && k.text ? k.text : "Stufe laut Kennzahl") + "</span></span></button>";
      }).join("");
    },
    /* Kurs-Szenen (Owner 24.12.2026), gemeinsam mit dem ETF-Reel. Die Linie steht auf der Zeitachse (Tages- und Wochenkurse gemischt). */
    weg: function (s) {
      var W = s.w, cur = s.cur || "€", L = kursLinie(W, 320, 170), up = W.ende >= W.start, t = W.tief;
      var dot = t ? '<circle class="er-dot" cx="' + L.X(t.i) + '" cy="' + L.Y(W.punkte[t.i]) + '" r="6"/>' : "";
      var note = s.note || (s.ohneAus ? "Kursverlauf ohne Ausschüttungen." : "");
      return "<div" + a(0, "vr-kick vr-acc") + ">Die Zeitreise · seit " + esc(monat(W.von)) + "</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">Aus 10.000 ' + esc(cur) + ' wurden <span class="vr-acc">' + esc(geld(W.ende, cur)) + "</span></p>" +
        '<svg class="er-line" viewBox="0 0 320 170" preserveAspectRatio="none" role="img" aria-label="' + esc("Wert von 10.000 " + cur + " von " + monat(W.von) + " bis " + monat(W.bis)) + '"><path class="er-area" d="' + L.d + 'L320 170L0 170Z"/><path class="er-stroke" pathLength="1" d="' + L.d + '"/>' + dot + "</svg>" +
        '<div class="vr-axis"><span>' + esc(monat(W.von)) + "</span><span>" + esc(monat(W.bis)) + "</span></div>" +
        '<div class="vr-a vr-row2" style="--d:1.6s"><div><div class="vr-num" style="font-size:38px">' + (up ? "+" : "−") + esc(proz(Math.abs((W.ende / W.start - 1) * 100), 0)) + '</div><div class="vr-sub">in ' + esc(num((W.bis - W.von) / (365.25 * 864e5), 1)) + " Jahren</div></div>" +
        (t ? '<div class="er-tief"><b>' + esc(proz(t.pct, 0)) + "</b><span>tiefster Punkt, " + esc(monat(t.wann)) + "</span></div>" : "") + "</div>" +
        (t ? '<p class="vr-a vr-sm" style="--d:2s">' + (t.monate ? "Nach " + t.monate + (t.monate === 1 ? " Monat" : " Monaten") + " war das alte Hoch wieder erreicht." : "Das alte Hoch ist seitdem noch nicht wieder erreicht.") + "</p>" : "") +
        (note ? '<p class="vr-xs">' + esc(note) + "</p>" : "");
    },
    jahre: function (s) {
      var max = Math.max.apply(null, s.rows.map(function (x) { return Math.abs(x.r); })) || 1;
      return "<div" + a(0, "vr-kick") + ">Jahr für Jahr</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:31px">In ' + s.plus + " von " + s.n + " Jahren im Plus</p>" +
        '<div class="er-jahre" role="img" aria-label="' + esc("Veränderung je Kalenderjahr") + '">' + s.rows.map(function (x, i) {
          var h = Math.max(3, Math.round(Math.abs(x.r) / max * 100));
          return '<div class="' + (x.r < 0 ? "is-neg" : "") + '"><span class="er-j-up">' + (x.r >= 0 ? '<i style="height:' + h + "%;animation-delay:" + (0.25 + i * 0.07) + 's"></i>' : "") + '</span><span class="er-j-dn">' + (x.r < 0 ? '<i style="height:' + h + "%;animation-delay:" + (0.25 + i * 0.07) + 's"></i>' : "") + "</span><small>" + String(x.y).slice(2) + (s.lauf && i === s.rows.length - 1 ? "*" : "") + "</small></div>";
        }).join("") + "</div>" +
        '<div class="vr-a vr-row2" style="--d:1.3s"><div><div class="vr-num" style="font-size:30px">' + (s.best.r < 0 ? "−" : "+") + esc(proz(Math.abs(s.best.r), 0)) + '</div><div class="vr-sub">bestes Jahr, ' + s.best.y + "</div></div>" +
        '<div style="text-align:right"><div class="vr-num" style="font-size:30px">' + (s.worst.r < 0 ? "−" : "+") + esc(proz(Math.abs(s.worst.r), 0)) + '</div><div class="vr-sub">schwächstes Jahr, ' + s.worst.y + "</div></div></div>" +
        (s.lauf ? '<p class="vr-xs">* laufendes Jahr bis heute.</p>' : "");
    },
    sparplan: function (s) {
      var p = s.sp, cur = s.cur || "€", gew = p.wert - p.ein, max = Math.max(p.wert, p.ein);
      return "<div" + a(0, "vr-kick") + ">Der Sparplan</div>" +
        '<p class="vr-a vr-big" style="--d:.1s;font-size:30px">' + p.rate + " " + esc(cur) + " jeden Monat seit " + esc(monat(p.ab)) + "</p>" +
        '<div class="er-saeulen">' +
        '<div class="vr-a" style="--d:.4s"><i class="er-s er-s-ein" style="height:' + Math.round(p.ein / max * 100) + '%"></i><b class="vr-num">' + esc(geld(p.ein, cur)) + "</b><span>eingezahlt</span></div>" +
        '<div class="vr-a" style="--d:.8s"><i class="er-s er-s-wert" style="height:' + Math.round(p.wert / max * 100) + '%"></i><b class="vr-num">' + esc(geld(p.wert, cur)) + "</b><span>heute wert</span></div></div>" +
        '<div class="vr-a vr-tile" style="--d:1.3s"><div class="vr-row2"><b style="font-size:17px">' + (gew >= 0 ? "Gewinn" : "Verlust") + '</b><b class="vr-num" style="font-size:26px">' + (gew >= 0 ? "+" : "−") + esc(geld(Math.abs(gew), cur)) + '</b></div><p class="vr-sm" style="margin-top:4px">' + p.monate + " Raten zu je " + p.rate + " " + esc(cur) + ", gekauft jeweils zum ersten Kurs des Monats, ohne Kaufkosten und Steuern.</p></div>";
    },
    bewertung: function (s) {
      var max = Math.max(s.pe, s.median), row = function (label, v, me, d) {
        return '<div class="vr-a" style="--d:' + d + 's"><div class="vr-keep"><span>' + label + '</span><b class="vr-num">' + num(v, 1) + '</b></div><div class="vr-meter' + (me ? "" : " is-dim") + '"><i style="width:' + Math.max(4, Math.round(v / max * 100)) + "%;animation-delay:" + (d + 0.2) + 's"></i></div></div>';
      };
      return "<div" + a(0, "vr-kick") + '>Die Bewertung</div><p class="vr-a vr-big" style="--d:.1s;font-size:31px">So viele Jahresgewinne kostet die Firma an der Börse</p>' +
        row("Diese Aktie (KGV)", s.pe, true, 0.3) + row("Mitte des Markts", s.median, false, 0.6) +
        (s.label ? '<p class="vr-a vr-sm" style="--d:1s"><b>' + esc(s.label) + ".</b> Das KGV teilt den Kurs durch den Gewinn je Aktie der letzten zwölf Monate.</p>" : "");
    },
    finale: function (s, st, reel) {
      var q = s.quiz;
      if (q && st.answer == null)
        return "<div" + a(0) + '><span class="vr-chip vr-chip-acc">Durchblick-Check</span></div><p class="vr-a vr-big" style="--d:.1s;font-size:' + sizeBy(q.frage.length, [[50, 33], [75, 28], [999, 24]]) + 'px">' + esc(q.frage) + "</p>" +
          q.optionen.map(function (o, i) { return '<button type="button" class="vr-a vr-opt" data-vr="pick:' + i + '" style="--d:' + (0.25 + i * 0.15) + 's"><span class="vr-ic">' + "ABC".charAt(i) + "</span>" + esc(o) + "</button>"; }).join("");
      var right = q && st.answer === q.richtig, c = s.card, pts = score(st, reel), got = st.card || { nr: 1, punkte: pts };
      return (q ? '<p class="vr-a vr-big" style="--d:0s;font-size:22px">' + (right ? "Richtig, +20 Punkte! " : "Nicht ganz. ") + esc(q.text) + "</p>" : "") +
        '<div class="vr-card"><div class="vr-burst">' + svg("star", 72) + '</div><div class="vr-kick">' + esc(reel.kartenName || "Firmenkarte") + ' · Nr. ' + got.nr + ' deiner Sammlung</div><div class="vr-card-t" style="font-size:' + sizeBy(c.title.length, [[8, 58], [12, 44], [99, 34]]) + 'px">' + esc(c.title) + "</div>" +
        (c.sub ? '<div class="vr-card-s">' + esc(c.sub) + "</div>" : "") +
        '<div class="vr-card-f"><div><b>' + pts + "</b><span>Punkte</span></div><div><b>" + Object.keys(st.seen).length + "/" + reel.scenes.length + "</b><span>Szenen</span></div>" + (c.fact ? "<div><b>" + esc(c.fact.wert) + "</b><span>" + esc(c.fact.label) + "</span></div>" : "") + "</div></div>" +
        '<button type="button" class="vr-a vr-btn vr-btn-fg" data-vr="restart" style="--d:1s">Reel noch einmal ansehen</button>' +
        /* Owner 09.12.2026: kein Quellen-Knopf mehr am Ende; der Pflichthinweis bleibt als eine Zeile. */
        '<p class="vr-a vr-sm vr-fine" style="--d:1.1s">' + (reel.fine ? esc(reel.fine) : (reel.quelle || "Zahlen aus Pflichtmeldungen an die US-Börsenaufsicht (SEC)") + (reel.fy ? ", Geschäftsjahr " + reel.fy : "") + (reel.kurs ? "; Kurse split-bereinigt. Vergangene Kursentwicklung ist kein verlässlicher Hinweis auf die Zukunft" : "") + ". Beschreibung des Unternehmens, keine Anlageberatung und keine Empfehlung.") + "</p>";
    }
  };
  function guessVerdict(g, a) {
    var d = Math.abs(g - a);
    return d <= 3 ? "Volltreffer! +" + (20 - d) + " Punkte" : d <= 19 ? "Nah dran. +" + (20 - d) + " Punkte" : d + " daneben. Das überrascht viele.";
  }

  /* ---------------------------------------------------------------- Player */
  var X = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
  /**
   * Öffnet das Reel über der Seite. opts: {start (Szenennummer), onClose(state)}. Liefert {close()} oder null.
   */
  function open(reel, opts) {
    var doc = root.document;
    if (!doc || !reel || !reel.scenes || !reel.scenes.length) return null;
    opts = opts || {};
    var calm = root.matchMedia && root.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var st = { cur: 0, seen: {}, paused: false, guess: 30, revealed: false, mode: "rev", touched: false, seg: -1, src: 0, track: 0, open: null, answer: null, card: null };
    var el = doc.createElement("div"), prevFocus = doc.activeElement, flip = null;
    el.className = "vr"; el.tabIndex = -1; el.setAttribute("role", "dialog"); el.setAttribute("aria-modal", "true"); el.setAttribute("aria-label", "Reel: " + reel.name);
    el.innerHTML = '<div class="vr-stage" data-theme="dark"><button type="button" class="vr-zone vr-zone-l" data-vr="prev" aria-label="Vorherige Szene"></button><button type="button" class="vr-zone vr-zone-r" data-vr="next" aria-label="Nächste Szene"></button>' +
      '<div class="vr-top"><div class="vr-prog">' + reel.scenes.map(function () { return "<i><b></b></i>"; }).join("") + '</div><div class="vr-head"><span class="vr-logo">' + esc(reel.logo || kopfKuerzel(reel.ticker)) + '</span><div class="vr-id"><b>' + esc(reel.short) + '</b><span id="vr-scene"></span></div>' +
      '<button type="button" class="vr-rnd" data-vr="pause" id="vr-pause" aria-label="Pausieren"></button><button type="button" class="vr-rnd" data-vr="close" aria-label="Reel schließen">' + X + "</button></div></div>" +
      '<div class="vr-body" id="vr-body"></div><div class="vr-foot"><b id="vr-hint"></b></div></div>';
    var stage = el.firstChild, body = el.querySelector("#vr-body"), bars = el.querySelectorAll(".vr-prog i");
    function $(id) { return el.querySelector("#" + id); }

    function paintChrome() {
      var s = reel.scenes[st.cur], wait = !s.dur || calm;
      stage.setAttribute("data-theme", s.theme);
      stage.classList.toggle("is-paused", st.paused);
      Array.prototype.forEach.call(bars, function (b, i) {
        b.className = i < st.cur ? "is-done" : i === st.cur ? (wait ? "is-done" : "is-run") : "";
        b.firstChild.style.animationDuration = i === st.cur && !wait ? s.dur + "s" : "";
      });
      $("vr-scene").textContent = s.name + " · " + (st.cur + 1) + "/" + reel.scenes.length;
      $("vr-pause").innerHTML = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + (st.paused ? "M8 5l11 7-11 7z" : "M8 5v14M16 5v14") + '"/></svg>';
      $("vr-pause").setAttribute("aria-label", st.paused ? "Weiter abspielen" : "Pausieren");
      $("vr-pause").hidden = wait;
      $("vr-hint").textContent = st.cur === reel.scenes.length - 1 ? "" : s.kind === "guess" && !st.revealed ? "Erst schätzen" : "Tippen für weiter ›";
    }
    /** Szene zeichnen. still = nach einer Eingabe: ohne Einflug-Bewegung. */
    function paint(still) {
      var s = reel.scenes[st.cur];
      body.className = "vr-body vr-k-" + s.kind + (still ? " vr-still" : "");
      body.innerHTML = RENDER[s.kind](s, st, reel);
      /* Der gedrückte Knopf ist mit dem Neuaufbau weg: Fokus im Dialog halten, sonst erreichen ihn die Tasten nicht mehr. */
      if (!el.contains(doc.activeElement)) el.focus();
      var bub = $("vr-bub");
      if (bub) { var k = Math.min(1, (body.clientWidth - 36) / 354); bub.style.transform = "scale(" + k + ")"; bub.style.height = Math.round(300 * k) + "px"; }
      paintChrome();
    }
    function go(i) {
      i = Math.max(0, Math.min(reel.scenes.length - 1, i));
      if (i === st.cur && st.seen[i]) return;
      if (flip) { root.clearTimeout(flip); flip = null; }
      st.cur = i; st.seen[i] = true; st.paused = false; st.open = null;
      var s = reel.scenes[i];
      if (s.kind === "finale" && (!s.quiz || st.answer != null)) st.card = collect(reel.ticker, score(st, reel));
      paint(false);
      /* Die Geldkarte klappt einmal von selbst von Umsatz auf Gewinn um: das ist der Moment des Reels. */
      if (s.kind === "karte" && s.profit && !st.touched && !calm) flip = root.setTimeout(function () { flip = null; if (!st.touched && reel.scenes[st.cur] === s && !st.paused) { st.touched = true; setMode("prof"); } }, 2600);
    }
    /** Umsatz ↔ Gewinn ohne Neuaufbau, damit die Flächen sichtbar wachsen und schrumpfen. */
    function setMode(mode) {
      var s = reel.scenes[st.cur];
      st.mode = mode;
      Array.prototype.forEach.call(body.querySelectorAll(".vr-seg"), function (b, i) {
        var v = mode === "prof" ? s.items[i].prof : s.items[i].rev;
        b.style.flexGrow = Math.max(v, 0.01); b.lastChild.textContent = v + " %";
      });
      Array.prototype.forEach.call(body.querySelectorAll(".vr-toggle button"), function (b) { b.setAttribute("aria-pressed", String(b.getAttribute("data-vr") === "mode:" + mode)); });
    }
    function close() {
      if (!el.isConnected) return;
      if (flip) root.clearTimeout(flip);
      doc.removeEventListener("visibilitychange", onHide);
      doc.documentElement.classList.remove("vr-lock");
      el.remove();
      if (prevFocus && prevFocus.focus) prevFocus.focus();
      if (opts.onClose) opts.onClose({ seen: Object.keys(st.seen).length, points: score(st, reel), card: st.card });
    }
    function onHide() { if (doc.hidden && !st.paused) { st.paused = true; paintChrome(); } }

    el.addEventListener("click", function (e) {
      var n = e.target.closest && e.target.closest("[data-vr]");
      if (!n) return;
      var act = n.getAttribute("data-vr").split(":"), k = act[0], v = +act[1], s = reel.scenes[st.cur];
      if (k === "close") return close();
      if (k === "next") return st.cur === reel.scenes.length - 1 ? null : go(st.cur + 1);
      if (k === "prev") return go(st.cur - 1);
      if (k === "pause") { st.paused = !st.paused; return paintChrome(); }
      if (k === "restart") { st.answer = null; st.revealed = false; st.touched = false; st.mode = "rev"; return go(0); }
      st.paused = true;
      if (k === "mode") { st.touched = true; setMode(act[1]); return paintChrome(); }
      if (k === "seg") {
        st.seg = v; st.touched = true;
        Array.prototype.forEach.call(body.querySelectorAll(".vr-seg"), function (b, i) { b.setAttribute("aria-pressed", String(i === v)); });
        $("vr-seltext").innerHTML = "<b>" + esc(s.items[v].name) + ":</b> " + esc(s.items[v].text);
        return paintChrome();
      }
      if (k === "reveal") st.revealed = true;
      else if (k === "src") st.src = v;
      else if (k === "track") st.track = v;
      else if (k === "open") st.open = st.open === v ? null : v;
      else if (k === "pick") { st.answer = v; st.card = collect(reel.ticker, score(st, reel)); return paint(false); }
      paint(k !== "track");
    });
    el.addEventListener("input", function (e) {
      if (e.target.id !== "vr-range") return;
      st.guess = +e.target.value; st.paused = true;
      $("vr-g").firstChild.nodeValue = String(st.guess);
    });
    el.addEventListener("animationend", function (e) {
      if (e.animationName === "vr-fill" && !st.paused && e.target.parentNode === bars[st.cur]) go(st.cur + 1);
    });
    el.addEventListener("keydown", function (e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.target.tagName === "INPUT") return;
      else if (e.key === "ArrowRight") go(st.cur + 1);
      else if (e.key === "ArrowLeft") go(st.cur - 1);
      else if (e.key === "Tab") {
        /* Fokus bleibt im Dialog. */
        var f = el.querySelectorAll("button:not([hidden]):not([disabled]),a[href],input:not([disabled])"), first = f[0], last = f[f.length - 1];
        if (e.shiftKey && doc.activeElement === first) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && doc.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    });
    doc.addEventListener("visibilitychange", onHide);
    doc.documentElement.classList.add("vr-lock");
    doc.body.appendChild(el);
    go(Math.max(0, Math.min(reel.scenes.length - 1, opts.start || 0)));
    el.querySelector("[data-vr=close]").focus();
    return { close: close, el: el };
  }

  /* RENDER: weitere Szenenarten (ETF-Reel, vorsorge/ui/etf-reel.js) haengen sich hier an. */
  return { SCHEMA: SCHEMA, ICONS: ICONS, RENDER: RENDER, BANNED: BANNED, compose: compose, kursSzenen: kursSzenen, validateContent: validateContent, open: open, cardOf: cardOf, shortName: shortName, usd: usd, svg: svg };
});
