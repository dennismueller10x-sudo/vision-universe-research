/* =========================================================================
   VISION UNIVERSE DISCOVER — engines/reihen.js     Konzept „Reihe für Reihe“

   Vorlage: docs/design/discover-netflix-2026-11 (HANDOVER.md, deck.js).
   Reine Regeln ohne DOM, damit sie im Test laufen (UMD: globalThis + module.exports):

   - Reihenfolge der Startseite (Screen n-home, Folie U2): oben fest Billboard,
     Markt, Top 10; danach wechseln sich Kurs, Unternehmen, Themen und
     Persoenliches ab. Hoechstens 14 Reihen. Leere Reihen erscheinen nicht.
   - Genres (Folie DX02/DX06): Zuordnung Reihe -> Genre fest im Code.
   - Schaufenster-Regel (Entscheidung 4): auf der Startseite nur Karten mit
     Kursreihe und 12 Monaten ueber -60 %. Die Seite der Reihe zeigt alle.
   ========================================================================= */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUDiscover = root.VUDiscover || {};
  root.VUDiscover.Reihen = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  var MAX_HOME_ROWS = 16;  /* Owner 21.11.2026: drei weitere Reihen als Schiene (Aufwind, Gewinne, Aufwärtstrends) */
  var SHOWCASE_MIN_RETURN_12M = -0.60;

  /* Anzeigenamen (Folie U3, docs/legal/WORTWAHL.md). */
  var TITLES = {
    "im-blick": "Heute im Blick", "new-52-week-highs": "Neue Jahreshochs", "market-leaders": "Die stärksten Aktien",
    "sp500-staerkste": "Stärkste im S&P 500", "ndx-staerkste": "Stärkste im Nasdaq-100", "djia-staerkste": "Stärkste im Dow Jones",
    "momentum-leaders": "Seit Monaten im Aufwind", "breakout-watch": "Gerade in Bewegung", "relative-strength": "Dem Markt voraus",
    "trend-quality": "Stabile Aufwärtstrends", "bekannte-namen": "Bekannte Namen in Bewegung", "comeback": "Comeback?",
    "ueberraschungen": "Überraschungen", "umsatz-waechst-stark": "Umsatz wächst stark", "gewinne-beschleunigen": "Gewinne beschleunigen",
    "margen-werden-staerker": "Margen werden stärker", "cashflow-maschinen": "Cashflow-Maschinen", "qualitaet-wachstum": "Qualität + Wachstum",
    "langfristige-compounder": "Langfristige Compounder", "profitables-wachstum": "Profitables Wachstum",
    "fundamentale-turnarounds": "Fundamentale Turnarounds", "qualitaet-zum-preis": "Qualität zum vernünftigen Preis",
    "starke-bilanz-wachstum": "Starke Bilanz + Wachstum", "sector-leaders": "Die stärksten je Branche",
    "fallen-angels": "Fallen Angels"
  };
  /* Startseiten-Fassung einzelner Reihen: anderer Titel oder Satz als auf der Seite der Reihe. */
  var HOME_COPY = {
    "ueberraschungen": { title: "Kennt kaum jemand", sub: "Stark über Monate, aber ohne bekannten Namen." },
    "fallen-angels": { sub: "Starke Zahlen, aber der Kurs liegt weit unter seinem Hoch." }
  };

  /* Genres (DX02, DX06). „Entdecken“ ist kein Chip, nur eine Gruppe in „Alle Reihen“. */
  var GENRES = [
    { id: "kursbewegung", label: "Kursbewegung", kicker: "Kursbewegung", title: "Aktien in\nBewegung",
      lead: "Reihen aus dem Kursverlauf: Hochs, Trends und Ausbrüche.",
      rows: ["new-52-week-highs", "momentum-leaders", "relative-strength", "trend-quality", "breakout-watch", "comeback", "fallen-angels"] },
    { id: "unternehmen", label: "Unternehmen", kicker: "Unternehmen", title: "Firmen mit\nstarken Zahlen",
      lead: "Reihen aus den Jahresabschlüssen (Pflichtmeldungen), ohne Fachwissen erklärt.",
      rows: ["umsatz-waechst-stark", "fallen-angels", "gewinne-beschleunigen", "fundamentale-turnarounds", "starke-bilanz-wachstum",
        "margen-werden-staerker", "cashflow-maschinen", "qualitaet-wachstum", "profitables-wachstum", "langfristige-compounder", "qualitaet-zum-preis"] },
    { id: "themen", label: "Themen", kicker: "Themen", title: "Themen und\nMegatrends",
      lead: "Von KI bis Kernenergie, je ein Symbol und die Firmen dahinter.", rows: [] },
    { id: "indizes", label: "Indizes", kicker: "Indizes", title: "Die großen\nIndizes",
      lead: "Die stärksten Aktien im S&P 500, Nasdaq-100 und Dow Jones.",
      rows: ["sp500-staerkste", "ndx-staerkste", "djia-staerkste"] }
  ];
  /* Gruppen für „Alle Reihen“ (Screen n-all). Fallen Angels steht in Kursbewegung und Unternehmen; dort nur einmal. */
  var ALL_GROUPS = [
    { id: "kursbewegung", label: "Kursbewegung", rows: ["new-52-week-highs", "momentum-leaders", "relative-strength", "trend-quality", "breakout-watch", "comeback", "fallen-angels"] },
    { id: "unternehmen", label: "Unternehmen", rows: ["umsatz-waechst-stark", "gewinne-beschleunigen", "margen-werden-staerker", "cashflow-maschinen", "qualitaet-wachstum",
      "profitables-wachstum", "langfristige-compounder", "fundamentale-turnarounds", "qualitaet-zum-preis", "starke-bilanz-wachstum"] },
    { id: "indizes", label: "Indizes", rows: ["sp500-staerkste", "ndx-staerkste", "djia-staerkste"] },
    { id: "entdecken", label: "Entdecken", rows: ["im-blick", "bekannte-namen", "ueberraschungen"] }
  ];

  /* Startseite (Screen n-home), von oben nach unten unter Billboard und Markt.
     kind: top10 | rail (eine Reihe) | themes | europe (Verweise auf Europa, ohne Daten) | recent | more | strategies.
     movable: Reihen, die nach Regel 3 (neue Treffer seit dem Vortag) nach oben ruecken duerfen –
     sie tauschen nur untereinander die Plaetze, damit der Wechsel Kurs/Unternehmen/Themen/Persoenlich bleibt. */
  var HOME_PLAN = [
    { kind: "top10", row: "im-blick" },
    { kind: "rail", row: "new-52-week-highs", movable: true },
    { kind: "rail", row: "fallen-angels", movable: true, tag: "NEU", pill: "fromHigh" },
    { kind: "themes" },
    { kind: "europe" },
    { kind: "recent" },
    { kind: "rail", row: "comeback", movable: true },
    { kind: "more" },
    { kind: "rail", row: "langfristige-compounder", movable: true },
    { kind: "rail", row: "momentum-leaders", movable: true },
    { kind: "rail", row: "ueberraschungen", movable: true },
    { kind: "rail", row: "bekannte-namen", movable: true },
    { kind: "rail", row: "gewinne-beschleunigen", movable: true },
    { kind: "strategies", rows: ["umsatz-waechst-stark", "qualitaet-wachstum", "cashflow-maschinen"] },
    { kind: "rail", row: "trend-quality", movable: true },
    { kind: "rail", row: "breakout-watch", movable: true }
  ];
  /* Saetze der breiten Strategie-Karten (Screen n-home, Strategien). */
  var STRATEGY_COPY = {
    "umsatz-waechst-stark": { icon: "bars", line: "3 Jahre je mindestens +15 % Umsatz." },
    "qualitaet-wachstum": { icon: "target", line: "Wächst und verdient gut." },
    "cashflow-maschinen": { icon: "signal", line: "≥ 15 Cent freies Geld je Dollar Umsatz." }
  };

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function title(rowId, fallback) {
    if (TITLES[rowId]) return TITLES[rowId];
    var t = String(fallback || rowId || "").toLowerCase();
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  function homeTitle(rowId, fallback) { return (HOME_COPY[rowId] && HOME_COPY[rowId].title) || title(rowId, fallback); }
  /** Erster Satz des Untertitels ohne den Liquiditaets-Zusatz („ — nur liquide …“). */
  function shortSub(text) {
    var s = String(text || "").replace(/\s+—\s+nur liquide.*$/i, "").trim();
    return s && !/[.?!]$/.test(s) ? s + "." : s;
  }
  function homeSub(rowId, subtitle) { return (HOME_COPY[rowId] && HOME_COPY[rowId].sub) || shortSub(subtitle); }
  function genre(id) { for (var i = 0; i < GENRES.length; i++) if (GENRES[i].id === id) return GENRES[i]; return null; }
  function genreOfRow(rowId) {
    var out = [];
    GENRES.forEach(function (g) { if (g.rows.indexOf(rowId) >= 0) out.push(g.id); });
    return out;
  }

  /** Hat die Karte eine Kursreihe (Punkte oder Pfad zur Reihe)? */
  function hasSeries(card) {
    var ps = card && card.priceSeries;
    if (!ps || ps.status === "MISSING" || ps.status === "WITHHELD") return false;
    return !!(ps.path || (ps.points && ps.points.length >= 2));
  }
  /** Schaufenster-Regel (Entscheidung 4): Kursreihe und 12 Monate ueber -60 %. */
  function showcase(card) {
    if (!card || !hasSeries(card)) return false;
    var r = card.metrics && card.metrics.return12M;
    return isNum(r) && r > SHOWCASE_MIN_RETURN_12M;
  }
  function showcaseCards(cards, k) {
    var out = (cards || []).filter(showcase);
    return isNum(k) ? out.slice(0, k) : out;
  }

  /* Kopf der Top-10-Sektion der Startseite. Laufzeit (ui/reihen.js#top10Section) und Vorschau im Release (scripts/ci/discover-hero-preview.mjs)
     bauen ihn aus dieser einen Funktion: Der Absatz steht schon im statischen HTML und ist wortgleich (LCP 24.11.2026: war er erst nach
     dem Skriptstart da, wurde er bei kurzem Namen der ersten Folie zum LCP-Element). */
  var TOP10 = { title: 'Top 10 heute', row: 'im-blick', href: '#/c/US_REAL/im-blick',
    sub: 'Rang nach der Regel „Heute im Blick“: Ereignisse des letzten Handelstags und Stärke über 12 Monate.' };
  function escHtml(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function top10Head(count, href) {
    return '<div class="dr-head dp-sh"><div class="dr-head__t"><h2>' + escHtml(TOP10.title) + '</h2>' +
      '<a href="' + escHtml(href || TOP10.href) + '" aria-label="Alle ' + count + ' Aktien: Heute im Blick">Alle ' + count + ' ›</a></div>' +
      '<p>' + escHtml(TOP10.sub) + '</p></div>';
  }

  /** Verfuegbare Reihen aus meta.json: { rowId: matched } fuer eine Universe-ID. */
  function available(meta, universeId) {
    var u = ((meta && meta.rows) || []).filter(function (r) { return r.universeId === (universeId || "US_REAL"); })[0];
    var out = {};
    ((u && u.rows) || []).forEach(function (r) { if (r.returned > 0 && r.matched > 0) out[r.rowId] = r.matched; });
    return out;
  }

  /** Rangreihen (z. B. „Seit Monaten im Aufwind“) ordnen den ganzen geprüften Umfang, statt ihn nach einer Regel zu filtern: Ihre
      „Trefferzahl“ ist die Zahl der geprüften Aktien (die größte aller Reihen). Dann steht dort „Rangliste“ und keine Trefferzahl. */
  function ranksAll(avail, n) {
    var max = 0; Object.keys(avail || {}).forEach(function (k) { if (isNum(avail[k]) && avail[k] > max) max = avail[k]; });
    return isNum(n) && max > 0 && n >= max * 0.9;
  }
  function de(n) { return Math.round(n).toLocaleString("de-DE"); }
  function countNoun(n) { return de(n) + (Math.round(n) === 1 ? " Aktie" : " Aktien"); }
  /** Anzahl einer Reihe in Worten: „259 Aktien“, „1 Aktie“ oder „Rangliste“. */
  function countText(avail, rowId) {
    var n = avail && avail[rowId];
    return !isNum(n) ? "" : ranksAll(avail, n) ? "Rangliste" : countNoun(n);
  }
  /** Hinweis zu Titeln ohne nötige Kennzahl. „Heute im Blick“ fragt nach einem Ereignis des Tages: Wer keines hatte, dem fehlt keine Zahl. */
  function coverageNote(rowId, notEvaluable) {
    if (rowId === "im-blick" || !isNum(notEvaluable) || notEvaluable <= 0) return null;
    return notEvaluable === 1 ? "1 Titel ist für diese Reihe nicht entscheidbar (fehlende Kennzahl)."
      : de(notEvaluable) + " Titel sind für diese Reihe nicht entscheidbar (fehlende Kennzahl).";
  }

  /** Plan der Startseite.
      avail: { rowId: matched } (leere oder fehlende Reihen fallen weg),
      o.fresh: Liste/Set der Reihen mit neuen Treffern seit dem Vortag (Regel 3),
      o.personal: { recent: bool, more: bool } – persoenliche Reihen nur, wenn das Geraet etwas weiss,
      o.max: hoechstens so viele Reihen (Standard 14). */
  function homePlan(avail, o) {
    o = o || {};
    var fresh = o.fresh ? (Array.isArray(o.fresh) ? o.fresh : Array.from(o.fresh)) : [];
    var personal = o.personal || {};
    var slots = HOME_PLAN.filter(function (s) {
      if (s.kind === "rail" || s.kind === "top10") return !!(avail && avail[s.row]);
      if (s.kind === "strategies") return s.rows.some(function (id) { return avail && avail[id]; });
      if (s.kind === "recent") return !!personal.recent;
      if (s.kind === "more") return !!personal.more;
      return true;
    }).map(function (s) { return Object.assign({}, s); });
    /* Regel 3: stabile Teilung der beweglichen Reihen, dann zurueck in ihre Plaetze. */
    if (fresh.length) {
      var idx = [], mov = [];
      slots.forEach(function (s, i) { if (s.movable) { idx.push(i); mov.push(s); } });
      var a = mov.filter(function (s) { return fresh.indexOf(s.row) >= 0; }), b = mov.filter(function (s) { return fresh.indexOf(s.row) < 0; });
      a.concat(b).forEach(function (s, k) { slots[idx[k]] = s; });
    }
    return slots.slice(0, isNum(o.max) ? o.max : MAX_HOME_ROWS);
  }
  /** Reihen eines Genres in seiner Reihenfolge; leere fallen weg. Themen: eine Themen-Flaeche. */
  function genrePlan(genreId, avail) {
    var g = genre(genreId);
    if (!g) return [];
    if (g.id === "themen") return [{ kind: "themes", all: true }];
    return g.rows.filter(function (id) { return avail && avail[id]; }).map(function (id) {
      return { kind: "rail", row: id, tag: id === "fallen-angels" ? "NEU" : null, pill: id === "fallen-angels" ? "fromHigh" : null };
    });
  }
  /** Genre aus dem Adress-Zusatz, z. B. „#/?genre=unternehmen“. */
  function genreFromHash(hash) {
    var m = /[?&]genre=([a-z-]+)/.exec(String(hash || ""));
    return m && genre(m[1]) ? m[1] : null;
  }

  /* ---------------------------------------------------------- Persoenliche Reihen (PR 3) */
  /** NEU-Etikett: die Karte steht seit dem letzten Handelstag in der Reihe (firstSeen = asOf der Reihe). */
  /** firstSeen aus der frueheren Fassung uebernehmen. Ein Datum nach dem Stand der neuen Daten gehoert zu einer Sitzung, die es
      nicht mehr gibt (26.12.2026: Feiertags-Bar vom 25.12. aus der Preiswahrheit entfernt, Stand wieder 24.12.): unbekannt, nicht
      neu (null). */
  function carryFirstSeen(previous, asOf) {
    if (previous === null || previous === undefined) return null;
    return asOf && String(previous) > String(asOf) ? null : previous;
  }
  function isNew(card, asOf) { return !!(card && card.firstSeen && asOf && card.firstSeen === asOf); }
  /** Reihen mit neuen Treffern seit dem Vortag (meta.rows[].neu), fuer Regel 3. */
  function freshRows(meta, universeId) {
    var u = ((meta && meta.rows) || []).filter(function (r) { return r.universeId === (universeId || "US_REAL"); })[0];
    return ((u && u.rows) || []).filter(function (r) { return r.neu > 0 && r.matched > 0; }).map(function (r) { return r.rowId; });
  }
  /** „Mehr aus {Thema}“: das Thema, das unter den zuletzt angesehenen Aktien am haeufigsten vorkommt
      (bei Gleichstand das juengste). Liefert die Themenreihe, bis zu zwei Namen fuer den Satz und die
      schon angesehenen Symbole, die die Schiene auslaesst. */
  function moreFrom(recent, avail) {
    var list = (recent || []).slice(0, 8), count = {}, first = {};
    list.forEach(function (e, i) {
      (e.themes || []).forEach(function (t) {
        if (!avail || !avail[t]) return;
        count[t] = (count[t] || 0) + 1;
        if (!(t in first)) first[t] = i;
      });
    });
    var best = Object.keys(count).sort(function (a, b) { return count[b] - count[a] || first[a] - first[b] || (a < b ? -1 : 1); })[0];
    if (!best) return null;
    var names = list.filter(function (e) { return (e.themes || []).indexOf(best) >= 0; }).slice(0, 2).map(function (e) { return e.companyName || e.symbol; });
    return { row: best, names: names, exclude: list.map(function (e) { return e.symbol; }) };
  }
  function moreLine(names) {
    if (!names || !names.length) return "";
    return "Du hast zuletzt " + (names.length > 1 ? names[0] + " und " + names[1] : names[0]) + " angesehen.";
  }

  var SECTOR_DE = { 'Technology': 'Technologie', 'Health Care': 'Gesundheit', 'Healthcare': 'Gesundheit', 'Financials': 'Finanzen', 'Financial Services': 'Finanzen',
    'Consumer Discretionary': 'Zyklischer Konsum', 'Consumer Cyclical': 'Zyklischer Konsum', 'Consumer Staples': 'Basiskonsum', 'Consumer Defensive': 'Basiskonsum',
    'Industrials': 'Industrie', 'Energy': 'Energie', 'Utilities': 'Versorger', 'Real Estate': 'Immobilien', 'Materials': 'Rohstoffe', 'Basic Materials': 'Rohstoffe',
    'Communication Services': 'Kommunikation' };
  /** Was die Firma ist: eigener Satz, sonst Branche auf Deutsch. Eine Quelle fuer Karten (v3.js) und Vorschau. */
  function what(c) { return c.was || SECTOR_DE[c.sector] || c.sector || ""; }
  /** Kurzname wie im Mockup (nm): Rechtsform und Zusaetze am Ende weg. */
  function shortName(c) {
    var x = String((c && (c.displayName || c.companyName)) || (c && c.symbol) || "");
    for (var i = 0; i < 3; i++) x = x.replace(/,?\s+(Class [A-Z]|Inc\.?|Holdings?|Ltd\.?|Limited|Corporation|Corp\.?|Co\.?|Company|plc|N\.V\.|S\.A\.|A\.S\.|AG|SE|- New|\(Cayman\)|Group Holding|Therapeutics|Technology Group|L\.P\.|LP)$/i, "");
    x = x.replace(/\s*&$/, ""); /* "Eli Lilly & Co" -> "Eli Lilly", nicht "Eli Lilly &" */
    return x || (c && c.symbol) || "";
  }
  /** Die bis zu fuenf Aktien des Billboards: erst die der Startseiten-Flaeche, dann die Reihe "im Blick", ohne Doppelte, nur Schaufenster-Karten. */
  function billboardCards(hero, row) {
    var seen = {}, out = [];
    ((hero && hero.cards) || []).concat((row && row.cards) || []).forEach(function (c) {
      if (out.length < 5 && c && !seen[c.symbol] && showcase(c)) { seen[c.symbol] = 1; out.push(c); }
    });
    return out;
  }
  /** Vorschau der ersten Folie (Release-Build und Test): nur Name, Untertitel, Kuerzel - nie Kurs oder Prozent. */
  function heroPreview(hero, row) {
    var c = billboardCards(hero, row)[0];
    if (!c) return null;
    var name = shortName(c);
    return { symbol: c.symbol, name: name, long: name.length > 11, sub: what(c) || c.symbol, top10: showcaseCards(row && row.cards, 10).length };
  }

  return {
    what: what, shortName: shortName, billboardCards: billboardCards, heroPreview: heroPreview, top10Head: top10Head, TOP10: TOP10,
    isNew: isNew, carryFirstSeen: carryFirstSeen, freshRows: freshRows, moreFrom: moreFrom, moreLine: moreLine,
    MAX_HOME_ROWS: MAX_HOME_ROWS, SHOWCASE_MIN_RETURN_12M: SHOWCASE_MIN_RETURN_12M,
    TITLES: TITLES, GENRES: GENRES, ALL_GROUPS: ALL_GROUPS, HOME_PLAN: HOME_PLAN, STRATEGY_COPY: STRATEGY_COPY,
    title: title, homeTitle: homeTitle, homeSub: homeSub, shortSub: shortSub, genre: genre, genreOfRow: genreOfRow,
    hasSeries: hasSeries, showcase: showcase, showcaseCards: showcaseCards,
    available: available, ranksAll: ranksAll, countNoun: countNoun, countText: countText, coverageNote: coverageNote, homePlan: homePlan, genrePlan: genrePlan, genreFromHash: genreFromHash
  };
});
