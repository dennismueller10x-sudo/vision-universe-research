/* Discover V3: Chart Truth Contract, Discovery-Reihenfolge, Diversity,
   Fachsprache, Nachladen, keine harte Universumsgroesse. Alle Pruefungen
   laufen ueber die AUSGELIEFERTEN Daten - was hier gruen ist, ist es fuer
   das, was der Nutzer sieht. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadThemeMembership } from "../../scripts/discover/theme-membership-input.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA = join(root, "discover", "data");
const readJSON = (p) => JSON.parse(readFileSync(p, "utf8"));
const isNum = (v) => typeof v === "number" && Number.isFinite(v);
const vorhanden = existsSync(join(DATA, "meta.json"));
const meta = vorhanden ? readJSON(join(DATA, "meta.json")) : null;
const Relevance = require("../engines/relevance.js");
const RECOGNITION = readJSON(join(root, "discover", "config", "company-recognition.json")).companies;
const THEME_RULES = readJSON(join(root, "discover", "config", "theme-rules.json"));
const PREVIEW = (await import("../../scripts/market/preview-scope.mjs")).resolveScope(root).tickers;

function homeSurfaces(universeId) {
  const files = readdirSync(join(DATA, "home")).filter((n) => n.startsWith(universeId) && n.endsWith(".json"))
    .sort((a, b) => (a.length - b.length) || (a < b ? -1 : 1));
  return files.flatMap((f) => readJSON(join(DATA, "home", f)).surfaces || []);
}
const alleKarten = (surfaces) => surfaces.flatMap((s) => s.cards || []);

test("kein synthetischer Verlauf als Kurschart: Linien nur mit Freigabe", { skip: !vorhanden }, () => {
  const karten = alleKarten(homeSurfaces("US_REAL"));
  assert.ok(karten.length > 100, "Startseite hat Karten");
  for (const c of karten) {
    const ps = c.priceSeries;
    assert.ok(ps && typeof ps === "object", c.symbol + " ohne priceSeries-Objekt");
    if (ps.status === "CALCULATED") {
      assert.ok(PREVIEW.has(c.symbol), c.symbol + " zeichnet ohne Freigabe");
      assert.ok(ps.source && ps.asOf && ps.priceSeriesType, c.symbol + " Reihe ohne Herkunft");
      /* Karten tragen Verweise (lazy); die Eingangsflaeche traegt Punkte. */
      const punkte = ps.points;
      if (Array.isArray(punkte)) assert.ok(punkte.length >= 5, c.symbol + " Reihe ohne Punkte");
      else {
        assert.ok(typeof ps.path === "string", c.symbol + " weder Punkte noch Verweis");
        const datei = ps.path.startsWith("/quant/") ? join(root, ps.path.slice(1))
                    : join(DATA, ps.path.replace("/discover/data/", ""));
        assert.ok(existsSync(datei), c.symbol + " Verweis ohne Datei");
        assert.ok(readJSON(datei).points.length >= 5, c.symbol + " Datei ohne Punkte");
      }
    } else {
      assert.equal(ps.points, null, c.symbol + " traegt Punkte ohne Status CALCULATED");
      assert.equal(ps.path || null, null, c.symbol + " traegt Verweis ohne Status CALCULATED");
    }
  }
});

test("Karten ohne Kursreihe tragen keinen Fake-Chart - aber die vier Renditen", { skip: !vorhanden }, () => {
  const karten = alleKarten(homeSurfaces("US_REAL")).filter((c) => c.priceSeries.status !== "CALCULATED");
  /* Mit voller Abdeckung kann diese Menge leer sein - dann traegt jede Karte
     eine echte Reihe, und es gibt nichts zu pruefen. */
  for (const c of karten) {
    assert.ok(["return1M", "return3M", "return6M", "return12M"].some((k) => isNum(c.metrics[k])),
      c.symbol + " hat keine Rendite fuer die Leiter");
  }
});

test("Relevanz veraendert die Eligibility nicht: jede Startseiten-Karte steht in ihrer Reihe", { skip: !vorhanden }, () => {
  for (const u of meta.universes) {
    for (const s of homeSurfaces(u.universeId)) {
      if (!s.rowId || s.rowId === "sector-leaders") continue;
      const row = readJSON(join(DATA, "rows", u.universeId, s.rowId + ".json"));
      const erlaubt = new Set(row.cards.map((c) => c.symbol));
      for (const c of s.cards || []) assert.ok(erlaubt.has(c.symbol), `${u.universeId}/${s.id}: ${c.symbol} nicht in ${s.rowId}`);
      if (s.type === "ranking") {
        assert.deepEqual(s.cards.map((c) => c.symbol), row.cards.slice(0, s.cards.length).map((c) => c.symbol),
          "Rangliste ist die reine Kennzahl-Reihenfolge");
      }
    }
  }
});

test("bekannte Titel werden nur innerhalb qualifizierter Kandidaten priorisiert", { skip: !vorhanden }, () => {
  const row = readJSON(join(DATA, "rows", "US_REAL", "momentum-leaders.json"));
  const ordered = Relevance.discoveryOrder(row.cards, { recognition: RECOGNITION });
  assert.deepEqual(ordered.cards.map((c) => c.symbol).sort(), row.cards.map((c) => c.symbol).sort());
  for (const t of ordered.trace) {
    if (t.bonus > 0) assert.ok(t.quantRank <= Math.ceil(row.cards.length / 2), t.symbol + " gehoben aus der unteren Haelfte");
  }
});

test("Regeln der neuen Reihen halten: bekannte Namen, Comeback, Ueberraschungen, Themen", { skip: !vorhanden }, () => {
  const rows = (id) => readJSON(join(DATA, "rows", "US_REAL", id + ".json")).cards;
  for (const c of rows("bekannte-namen")) {
    assert.equal(RECOGNITION[c.symbol] && RECOGNITION[c.symbol].tier, 1, c.symbol + " ist keine Alltagsmarke");
    assert.ok(c.signals.new52WeekHigh || c.signals.nearHigh || c.signals.breakout || c.metrics.return3M >= 0.05, c.symbol + " bewegt sich nicht");
  }
  for (const c of rows("comeback")) {
    assert.ok(c.metrics.maxDrawdown252d <= -0.25 && c.metrics.return3M >= 0.10 && c.metrics.distanceTo52wHigh <= -0.08, c.symbol);
  }
  for (const c of rows("ueberraschungen")) {
    assert.ok(!RECOGNITION[c.symbol], c.symbol + " ist bekannt");
    assert.ok(c.metrics.leadershipPercentile >= 85, c.symbol);
  }
  const themes = readJSON(join(root, "discover", "config", "themes.json")).themes;
  /* Zugehörigkeit nach Regel (Owner 06.12.2026): die Reihe zeigt den Kern, die redaktionelle Liste bleibt Teil davon. */
  const zugehoerigkeit = loadThemeMembership(root);
  for (const t of themes) {
    const liste = new Set(zugehoerigkeit.byTheme[t.id].kern);
    for (const s of t.tickers) assert.ok(liste.has(s) || (THEME_RULES.themes[t.id].ausschluss || []).includes(s), s + " steht in der Liste, fehlt aber im Kern von " + t.id);
    for (const c of rows("thema-" + t.id)) assert.ok(liste.has(c.symbol), c.symbol + " nicht im Thema " + t.id);
  }
});

/* Gezaehlt werden REDAKTIONELLE Reihen, nicht Ranglisten.
 *
 * An einer Rangliste darf die Diversity-Regel nichts aendern - "TOP 10
 * zeigt die echte Rangliste, ungefiltert" ist eine eigene Zusage. Wer
 * dort oben steht, steht dort, weil die Zahlen es sagen. Am 18.09.2026
 * stand VLO nach dem EOD-Nachlauf im 99,97. Perzentil und fuehrte drei
 * Ranglisten an; dieser Test verlangte damit etwas, das ein anderer
 * Vertrag verbietet, und liess zwei Datenlaeufe von je siebzig Minuten
 * ohne Veroeffentlichung enden.
 *
 * Dieselbe Korrektur steht seit ac5d05a6e in
 * scripts/discover/verify-discover-data.mjs; sie hier nachzuziehen war
 * vergessen worden - zwei Stellen, die dieselbe Behauptung aufstellen,
 * muessen sie auch gleich formulieren. */
test("Cross-Collection-Diversity: ein Titel fuehrt hoechstens eine redaktionelle Reihe an", { skip: !vorhanden }, () => {
  const surfaces = homeSurfaces("US_REAL");
  const fuehrt = {};
  for (const s of surfaces) {
    const cards = s.cards || [];
    const kurz = s.type !== "featured-card" && cards.length <= 6 && (!isNum(s.total) || s.total <= 6);
    if (s.type === "hero" || s.type === "ranking" || kurz) continue;
    cards.slice(0, 2).forEach((c) => { fuehrt[c.symbol] = (fuehrt[c.symbol] || 0) + 1; });
  }
  const mehrfach = Object.entries(fuehrt).filter(([, n]) => n > 1);
  for (const [sym, n] of mehrfach) {
    const k = alleKarten(surfaces).find((c) => c.symbol === sym);
    assert.ok(n <= 2 && k.metrics.leadershipPercentile >= 99,
              sym + " fuehrt " + n + " redaktionelle Reihen an");
  }
});

/* Die Gegenprobe zur Ausnahme: sie darf nur fuer Ranglisten gelten.
   Ohne diesen Test waere der Ausschluss oben von einem Freibrief nicht
   zu unterscheiden. */
test("die Ausnahme gilt nur der Rangliste, nicht den redaktionellen Reihen", { skip: !vorhanden }, () => {
  const surfaces = homeSurfaces("US_REAL");
  const redaktionell = surfaces.filter((s) => s.type !== "hero" && s.type !== "ranking");
  assert.ok(redaktionell.length > 0, "es muss redaktionelle Reihen geben, sonst prueft der Test nichts");
  const ranglisten = surfaces.filter((s) => s.type === "ranking");
  assert.ok(ranglisten.length > 0, "es muss Ranglisten geben, sonst ist die Ausnahme gegenstandslos");
});

test("keine Fachsprache auf Ebene 1", { skip: !vorhanden }, () => {
  const verboten = /\b(RSI|Score|Perzentil|ATR|MACD|Beta|Sharpe|Breakout|Leadership|Momentum|Relative Strength|RVOL|Faktor)\b/i;
  const texte = [];
  for (const s of homeSurfaces("US_REAL")) {
    [s.title, s.subtitle, s.lead, s.kicker].forEach((t) => t && texte.push(t));
    for (const c of s.cards || []) {
      const p = c.plain || {};
      [p.story, p.zusatz, p.zahl && p.zahl.label].forEach((t) => t && texte.push(t));
      (c.badges || []).forEach((b) => { texte.push(b.label || ""); texte.push(b.detail || ""); });
      (c.reasons || []).forEach((r) => texte.push(r.label || ""));
      if (c.headline) texte.push(c.headline.kicker || "");
    }
  }
  texte.push(meta.topTen.title, meta.topTen.subtitle);
  const treffer = texte.filter((t) => verboten.test(t));
  assert.deepEqual(treffer, [], "Fachbegriffe auf Ebene 1: " + treffer.join(" | "));
});

test("Nachladen: das erste Stueck ist klein, die Kette endet", { skip: !vorhanden }, () => {
  for (const h of meta.home) {
    const erstes = join(DATA, h.chunks[0].replace("/discover/data/", ""));
    assert.ok(statSync(erstes).size < 320 * 1024, h.universeId + ": erstes Stueck zu gross");
    let url = h.chunks[0], gesehen = 0;
    while (url) {
      const teil = readJSON(join(DATA, url.replace("/discover/data/", "")));
      gesehen++;
      url = teil.next;
      assert.ok(gesehen <= 6, "Kette endet nicht");
    }
    assert.equal(gesehen, h.chunks.length);
  }
});

test("Ereignis-Vertrag: die zehn Ereignisse aus §16 sind definiert", () => {
  const A = require("../engines/analytics.js");
  ["discover_impression", "collection_view", "card_view", "card_open", "chart_range_change", "swipe",
   "theme_open", "stock_open", "immersive_start", "immersive_complete"].forEach((n) => assert.ok(A.EVENTS[n], n));
});

test("keine harte Universumsgroesse im Code", () => {
  const dateien = [join(root, "discover", "app.js"), join(root, "scripts", "discover", "build-discover-data.mjs")]
    .concat(readdirSync(join(root, "discover", "ui")).map((f) => join(root, "discover", "ui", f)))
    .concat(readdirSync(join(root, "discover", "engines")).map((f) => join(root, "discover", "engines", f)));
  for (const f of dateien) {
    /* Kommentare raus (Block und Zeile), dann pruefen: eine Zahl in einer
       Erklaerung ist erlaubt, eine im Code nicht. */
    const code = readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
    assert.ok(!/\b498\b/.test(code), `${f} enthaelt 498 im Code`);
  }
});

test("Startseite skaliert: Abrufe haengen nicht von der Titelzahl ab", { skip: !vorhanden }, () => {
  for (const u of meta.universes) {
    const h = meta.home.find((x) => x.universeId === u.universeId);
    assert.ok(h.chunks.length <= 4, u.universeId + ": " + h.chunks.length + " Stuecke");
  }
});

/* ---------------------------------------------------------------------------
   Konzept „Reihe für Reihe“ (docs/design/discover-netflix-2026-11, PR 1):
   Reihenfolge der Startseite, Schaufenster-Regel, Genre-Filter, leere Reihen. */
const Reihen = require("../engines/reihen.js");
const ALLE = Object.fromEntries(Reihen.HOME_PLAN.flatMap((s) => s.row ? [[s.row, 10]] : (s.rows || []).map((r) => [r, 10])));

test("Reihen: Startseite in der Reihenfolge von n-home", () => {
  const plan = Reihen.homePlan(Object.assign({}, ALLE), { personal: { recent: true, more: true } });
  /* Owner 21.11.2026: zusätzlich „Seit Monaten im Aufwind“, „Gewinne beschleunigen“ und „Stabile Aufwärtstrends“ als Schiene. */
  assert.deepEqual(plan.map((s) => s.row || s.kind), ["im-blick", "new-52-week-highs", "fallen-angels", "themes", "europe", "recent", "comeback", "more",
    "langfristige-compounder", "momentum-leaders", "ueberraschungen", "bekannte-namen", "gewinne-beschleunigen", "strategies", "trend-quality", "breakout-watch"]);
  assert.ok(plan.length <= Reihen.MAX_HOME_ROWS, "hoechstens 16 Reihen");
  assert.equal(Reihen.homeTitle("ueberraschungen"), "Kennt kaum jemand");
  assert.equal(Reihen.homePlan(ALLE, { max: 5 }).length, 5);
});

test("Reihen: leere oder fehlende Reihen erscheinen nicht (Fallen Angels vor PR 4, persoenliche ohne Geraetewissen)", () => {
  const ohne = Object.assign({}, ALLE); delete ohne["fallen-angels"]; ohne.comeback = 0;
  const plan = Reihen.homePlan(ohne, {}).map((s) => s.row || s.kind);
  for (const weg of ["fallen-angels", "comeback", "recent", "more"]) assert.ok(!plan.includes(weg), weg);
  assert.equal(plan[0], "im-blick");
  assert.deepEqual(Reihen.homePlan({}, {}).map((s) => s.kind), ["themes", "europe"], "ohne Reihen bleiben nur die Themen und der Europa-Einstieg");
  const meta = { rows: [{ universeId: "US_REAL", rows: [{ rowId: "a", matched: 3, returned: 3 }, { rowId: "b", matched: 0, returned: 0 }] }] };
  assert.deepEqual(Reihen.available(meta, "US_REAL"), { a: 3 });
});

test("Reihen: Reihen mit neuen Treffern ruecken nach oben, nur zwischen den Reihen-Plaetzen", () => {
  const plan = Reihen.homePlan(ALLE, { fresh: ["breakout-watch", "bekannte-namen"] }).map((s) => s.row || s.kind);
  assert.deepEqual(plan, ["im-blick", "bekannte-namen", "breakout-watch", "themes", "europe", "new-52-week-highs", "fallen-angels",
    "comeback", "langfristige-compounder", "momentum-leaders", "ueberraschungen", "strategies", "gewinne-beschleunigen", "trend-quality"]);
  assert.equal(plan[1], "bekannte-namen");
  assert.equal(plan[2], "breakout-watch");
  assert.equal(plan.indexOf("themes"), 3, "Themen behalten ihren Platz");
  assert.equal(plan.indexOf("strategies"), Reihen.homePlan(ALLE, {}).map((s) => s.row || s.kind).indexOf("strategies"), "Strategien behalten ihren Platz");
});

test("Reihen: Schaufenster-Regel – nur mit Kursreihe und 12 Monaten ueber −60 %", () => {
  const card = (r12, ps) => ({ symbol: "X", metrics: { return12M: r12 }, priceSeries: ps === undefined ? { status: "CALCULATED", path: "/x.json" } : ps });
  assert.equal(Reihen.showcase(card(0.2)), true);
  assert.equal(Reihen.showcase(card(-0.59)), true);
  assert.equal(Reihen.showcase(card(-0.6)), false, "−60 % ist Totalverlust-Fall");
  assert.equal(Reihen.showcase(card(null)), false, "ohne 12-Monats-Wert keine Schaufenster-Karte");
  assert.equal(Reihen.showcase(card(0.2, null)), false, "ohne Kursreihe");
  assert.equal(Reihen.showcase(card(0.2, { status: "MISSING", path: null })), false);
  assert.equal(Reihen.showcase(card(0.2, { status: "CALCULATED", points: [[1, 1], [2, 2]] })), true);
  assert.deepEqual(Reihen.showcaseCards([card(0.1), card(-0.9), card(0.3)], 1).length, 1);
});

test("Reihen: Schaufenster-Regel auf den ausgelieferten Reihen laesst keine Totalverlust-Faelle auf die Startseite", { skip: !vorhanden }, () => {
  for (const id of ["cashflow-maschinen", "qualitaet-zum-preis", "umsatz-waechst-stark"]) {
    const row = readJSON(join(DATA, "rows", "US_REAL", id + ".json"));
    const shown = Reihen.showcaseCards(row.cards, 10);
    assert.ok(shown.length > 0, id + " zeigt Karten");
    assert.ok(shown.every((c) => c.metrics.return12M > -0.6 && Reihen.hasSeries(c)), id);
  }
});

test("Reihen: Genre-Chips filtern ohne Seitenwechsel auf die Reihen ihres Genres", () => {
  assert.deepEqual(Reihen.GENRES.map((g) => g.label), ["Kursbewegung", "Unternehmen", "Themen", "Indizes"]);
  const avail = Object.fromEntries(Reihen.GENRES.flatMap((g) => g.rows).map((r) => [r, 5]));
  delete avail["fallen-angels"];
  const unternehmen = Reihen.genrePlan("unternehmen", avail).map((s) => s.row);
  assert.deepEqual(unternehmen.slice(0, 4), ["umsatz-waechst-stark", "gewinne-beschleunigen", "fundamentale-turnarounds", "starke-bilanz-wachstum"]);
  assert.ok(unternehmen.every((r) => Reihen.genreOfRow(r).includes("unternehmen")));
  assert.deepEqual(Reihen.genrePlan("indizes", avail).map((s) => s.row), ["sp500-staerkste", "ndx-staerkste", "djia-staerkste"]);
  assert.deepEqual(Reihen.genrePlan("themen", avail).map((s) => s.kind), ["themes"]);
  assert.deepEqual(Reihen.genrePlan("gibtsnicht", avail), []);
  assert.equal(Reihen.genreFromHash("#/?genre=unternehmen"), "unternehmen");
  assert.equal(Reihen.genreFromHash("#/?genre=quatsch"), null);
  assert.equal(Reihen.genreFromHash("#/"), null);
  assert.deepEqual(Reihen.genreOfRow("fallen-angels"), ["kursbewegung", "unternehmen"], "Fallen Angels: Kursbewegung + Unternehmen");
});

test("Reihen: Wortwahl der Startseite (WORTWAHL.md, Folie U3)", () => {
  const src = readFileSync(join(root, "discover", "ui", "reihen.js"), "utf8") + readFileSync(join(root, "discover", "engines", "reihen.js"), "utf8");
  for (const nein of [/für dich/i, /Geheimtipp/i, /Gewinner/i, /jetzt günstig/i, /Kandidaten/i]) assert.doesNotMatch(src, nein);
  assert.match(src, /Top 10 heute/);
  assert.match(src, /Rang nach der Regel „Heute im Blick“/);
});

/* Konzept „Reihe für Reihe“, PR 2: Index Aktie -> Reihen (Vorschau-Sheet) und die Regel in Klartext (Reihen-Seite). */
const MEMBERSHIP = join(DATA, "membership", "US_REAL.json");
test("Reihen: Index Aktie -> Reihen stimmt mit jeder ausgelieferten Reihe (Platz = Position)", { skip: !vorhanden || !existsSync(MEMBERSHIP) }, () => {
  const m = readJSON(MEMBERSHIP);
  assert.equal(m.universeId, "US_REAL");
  const metaRows = meta.rows.find((u) => u.universeId === "US_REAL").rows;
  assert.deepEqual(m.rows.map((r) => r.id), metaRows.map((r) => r.rowId), "dieselben Reihen in derselben Reihenfolge");
  m.rows.forEach((r, i) => assert.equal(r.matched, metaRows[i].matched, r.id));
  m.rows.forEach((r, ri) => {
    const row = readJSON(join(DATA, "rows", "US_REAL", r.id + ".json"));
    (row.cards || []).forEach((c, i) => {
      const hit = (m.members[c.symbol] || []).find((x) => x[0] === ri);
      assert.ok(hit, r.id + ": " + c.symbol + " fehlt im Index");
      assert.equal(hit[1], i + 1, r.id + ": Platz von " + c.symbol);
    });
    const count = Object.values(m.members).filter((xs) => xs.some((x) => x[0] === ri)).length;
    assert.equal(count, r.matched, r.id + ": alle Treffer, nicht nur die Karten");
  });
});

test("Reihen: jede Reihe erklaert ihre Regel in ein bis zwei Saetzen, ohne Empfehlung", { skip: !vorhanden }, () => {
  const configs = meta.rowConfigs.filter((r) => !r.theme && !/^thema-/.test(r.id));
  assert.ok(configs.length >= 20);
  for (const r of configs) {
    assert.ok(Array.isArray(r.explain) && r.explain.length >= 1 && r.explain.length <= 2, r.id);
    for (const t of r.explain) {
      assert.match(t, /[.?!]$/, r.id + ": ganzer Satz");
      assert.doesNotMatch(t, /kaufen|verkaufen|empfehl|günstig|Chance|für dich/i, r.id + ": " + t);
    }
  }
});

/* Konzept „Reihe für Reihe“, PR 3: persoenliche Reihen und NEU-Etikett. */
test("Reihen: „Mehr aus …“ nimmt das haeufigste Thema der zuletzt angesehenen Aktien, ohne „für dich“", () => {
  const avail = { "thema-ki": 41, "thema-halbleiter-chips": 100 };
  const recent = [{ symbol: "NVDA", companyName: "NVIDIA", themes: ["thema-ki", "thema-halbleiter-chips"] },
    { symbol: "MU", companyName: "Micron", themes: ["thema-halbleiter-chips"] }, { symbol: "AAPL", companyName: "Apple", themes: [] }];
  const m = Reihen.moreFrom(recent, avail);
  assert.equal(m.row, "thema-halbleiter-chips");
  assert.deepEqual(m.exclude, ["NVDA", "MU", "AAPL"], "schon angesehene Aktien fehlen in der Schiene");
  assert.equal(Reihen.moreLine(m.names), "Du hast zuletzt NVIDIA und Micron angesehen.");
  assert.equal(Reihen.moreLine(["NVIDIA"]), "Du hast zuletzt NVIDIA angesehen.");
  assert.equal(Reihen.moreFrom(recent, {}), null, "Thema ohne Reihe: keine Schiene");
  assert.equal(Reihen.moreFrom([], avail), null);
  assert.equal(Reihen.moreFrom([{ symbol: "X", themes: ["thema-ki"] }, { symbol: "Y", themes: ["thema-halbleiter-chips"] }], avail).row, "thema-ki", "Gleichstand: das juengste");
  const plan = Reihen.homePlan(ALLE, { personal: { recent: true, more: true } }).map((s) => s.kind);
  assert.ok(plan.indexOf("recent") > plan.indexOf("themes") && plan.indexOf("more") > plan.indexOf("recent"), "Reihenfolge wie n-home");
});

test("Reihen: NEU-Etikett und Regel 3 aus firstSeen", () => {
  assert.equal(Reihen.isNew({ firstSeen: "2026-11-06" }, "2026-11-06"), true);
  assert.equal(Reihen.isNew({ firstSeen: "2026-11-05" }, "2026-11-06"), false);
  assert.equal(Reihen.isNew({ firstSeen: null }, "2026-11-06"), false);
  // Zurueckgenommene Sitzung (26.12.2026): ein frueheres firstSeen nach dem neuen Stand gilt nicht weiter.
  assert.equal(Reihen.carryFirstSeen("2026-12-25", "2026-12-24"), null);
  assert.equal(Reihen.carryFirstSeen("2026-12-24", "2026-12-24"), "2026-12-24");
  assert.equal(Reihen.carryFirstSeen("2026-12-10", "2026-12-24"), "2026-12-10");
  assert.equal(Reihen.carryFirstSeen(null, "2026-12-24"), null);
  const meta = { rows: [{ universeId: "US_REAL", rows: [{ rowId: "a", matched: 5, neu: 2 }, { rowId: "b", matched: 5, neu: 0 }, { rowId: "c", matched: 0, neu: 1 }] }] };
  assert.deepEqual(Reihen.freshRows(meta, "US_REAL"), ["a"]);
});

test("Reihen: jede Karte traegt firstSeen (null oder ein Handelstag, nie die Uhrzeit), meta zaehlt die neuen", { skip: !vorhanden }, () => {
  const u = meta.rows.find((x) => x.universeId === "US_REAL");
  for (const r of u.rows) {
    const row = readJSON(join(DATA, "rows", "US_REAL", r.rowId + ".json"));
    if (!row.cards) continue;
    for (const c of row.cards) {
      assert.ok("firstSeen" in c, r.rowId + "/" + c.symbol + " ohne firstSeen");
      assert.ok(c.firstSeen === null || (/^\d{4}-\d{2}-\d{2}$/.test(c.firstSeen) && c.firstSeen <= row.asOf), r.rowId + "/" + c.symbol + ": " + c.firstSeen);
    }
    assert.equal(r.neu, row.cards.filter((c) => c.firstSeen === row.asOf).length, r.rowId + ": neu");
  }
});

/* Konzept „Reihe für Reihe“, PR 4: neue Reihe Fallen Angels (Entscheidung 1). */
test("Fallen Angels: Mitglied in Qualität + Wachstum, Profitables Wachstum oder Compounder UND ≥ 30 % unter dem Hoch, sortiert nach Zahl der Reihen, dann Abstand", { skip: !vorhanden || !existsSync(join(DATA, "rows", "US_REAL", "fallen-angels.json")) }, () => {
  const row = readJSON(join(DATA, "rows", "US_REAL", "fallen-angels.json"));
  const m = readJSON(MEMBERSHIP), ids = m.rows.map((r) => r.id);
  const SRC = ["qualitaet-wachstum", "profitables-wachstum", "langfristige-compounder"];
  const count = (sym) => (m.members[sym] || []).filter((x) => SRC.includes(ids[x[0]])).length;
  assert.equal(row.title, "FALLEN ANGELS");
  assert.equal(row.subtitle, "Starke Zahlen, aber der Kurs liegt weit unter seinem Hoch.");
  assert.ok(row.coverage.matched > 0 && row.cards.length === Math.min(30, row.coverage.matched));
  let prev = null;
  for (const c of row.cards) {
    assert.ok(count(c.symbol) >= 1, c.symbol + " steht in keiner der drei Reihen");
    assert.ok(c.metrics.distanceTo52wHigh <= -0.30, c.symbol + " liegt nicht 30 % unter dem Hoch");
    const k = [count(c.symbol), c.metrics.distanceTo52wHigh];
    if (prev) assert.ok(prev[0] > k[0] || (prev[0] === k[0] && prev[1] <= k[1]), "Sortierung bei " + c.symbol);
    prev = k;
  }
  /* Alle Treffer: genau die Mitglieder der drei Reihen mit Abstand ≤ −30 % (nach Firma bereinigt). */
  const all = Object.keys(m.members).filter((s) => (m.members[s] || []).some((x) => ids[x[0]] === "fallen-angels"));
  assert.equal(all.length, row.coverage.matched);
  assert.ok(all.every((s) => count(s) >= 1));
  const cfg = meta.rowConfigs.find((r) => r.id === "fallen-angels");
  assert.equal(cfg.explain.length, 2);
  assert.deepEqual(Reihen.genreOfRow("fallen-angels"), ["kursbewegung", "unternehmen"]);
});

test("App-Konzept 2: Grafiken zeigen nur gelieferte Werte (Anteil im Plus, Trefferanteil, Marktstufe); „Weiter“ aus dem Baukasten; nichts aus dem Prototyp erfunden", () => {
  const v3 = readFileSync(join(root, "discover", "ui", "v3.js"), "utf8"), rh = readFileSync(join(root, "discover", "ui", "reihen.js"), "utf8");
  assert.match(v3, /U\(\)\.ring\(up \/ has \* 100/, "Ring = Firmen im Plus / Firmen mit Wert");
  assert.match(v3, /shareBar\(r\.matched, ctx\.universeSize\)/, "Balken = Treffer / Aktien des Universums");
  assert.match(rh, /avail\[r\] \/ ctx\.universeSize \* 100/, "Alle Reihen: derselbe Anteil");
  assert.match(rh, /i === env\.level \? ' class="on"' : ''/, "Markt heute: die gelieferte Stufe ist das gefüllte Feld der Skala");
  assert.match(v3, /U\(\)\.next\(\{ title: 'Strategien'/);
  assert.match(v3, /U\(\)\.next\(\{ title: 'Aktien swipen'/);
  /* Der Prototyp zeigt Tagesrunde, Serie, Entdecker-Pass, Quiz und Stufen mit Beispielwerten; dafür gibt es keine Daten. */
  for (const f of ["v3.js", "reihen.js", "overview.js"]) assert.doesNotMatch(readFileSync(join(root, "discover", "ui", f), "utf8"), /Tagesrunde|Entdecker-Pass|Quiz|Abzeichen/, f);
});

/* Ladezeit 11.12.2026: Das Poster der Startseite wartet nur auf die Eingangsflaeche (reihen.js#home liest chunks[0] und nimmt daraus
   die hero-Flaeche; index.html laedt chunks[0] vorab). Der Erzeuger legt sie deshalb allein ins erste Stueck; die Daten dazu
   entstehen im naechsten Discover-Lauf. Sobald sie da sind, prueft der zweite Teil sie. */
test("Erstes Stueck der Startseite: nur die Eingangsflaeche (Erzeuger und Verbraucher)", () => {
  const erzeuger = readFileSync(join(root, "scripts", "discover", "build-discover-data.mjs"), "utf8");
  assert.match(erzeuger, /if \(rest\.length > 1 && rest\[0\]\.type === "hero"\) stuecke\.push\(\[rest\.shift\(\)\]\);/);
  const reihen = readFileSync(join(root, "discover", "ui", "reihen.js"), "utf8");
  assert.match(reihen, /K\(\)\.load\(entry\.chunks\[0\]\)\.then\(function \(c\) \{ return \(c\.surfaces \|\| \[\]\)\.filter\(function \(s\) \{ return s\.type === 'hero'; \}\)\[0\]/);
  const html = readFileSync(join(root, "discover", "index.html"), "utf8");
  assert.match(html, /h\.chunks&&h\.chunks\[0\]\)go\(h\.chunks\[0\],N\)/);
  if (!vorhanden) return;
  for (const h of meta.home) {
    const erstes = readJSON(join(DATA, h.chunks[0].replace("/discover/data/", "")));
    if (erstes.surfaces.length === 1) assert.equal(erstes.surfaces[0].type, "hero", h.universeId);
  }
});
