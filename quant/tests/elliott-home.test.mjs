/* =========================================================================
   ELLIOTT ALS PRODUKT — Startseite, Index, Routen, Navigation

   Die Pruefungen laufen gegen die VEROEFFENTLICHTEN Technical-Intelligence-Daten
   (wo vorhanden) und gegen kleine synthetische Dokumente (fuer jeden Zustand, den die
   echten Daten gerade nicht enthalten). Nichts schreibt in quant/data.
   ========================================================================= */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { gunzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const ROOT = join(import.meta.dirname, "..", "..");
const M = require(join(ROOT, "elliott/engine/home-model.js"));
const H = await import(new URL("../../scripts/technical/elliott-home/home.mjs", import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const V3 = join(ROOT, "quant/data/technical-intelligence/v3");
/* Europaeische Aktien gehoeren zum Produktuniversum wie jede US-Aktie (Owner 21.12.2026): Wellen-Index plus Europa-Index. */
const EU_IX = join(V3, "europe", "index.json");
const euRows = () => (existsSync(EU_IX) ? JSON.parse(readFileSync(EU_IX, "utf8")).rows || [] : []);
const HAVE_DATA = existsSync(join(V3, "index.json.gz")) && existsSync(join(V3, "meta.json"));
const gz = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString("utf8"));

/* ---------------------------------------------------------------- Fixtures */
const NAMES = new Map([["AAA", { n: "Alpha Corp", u: "USD", t: "COMMON_STOCK" }], ["BBB", { n: "Beta Inc", u: "USD", t: "COMMON_STOCK" }], ["CCC", { n: "Gamma Ltd", u: "USD", t: "COMMON_STOCK" }], ["PPP", { n: "Pref Co", u: "USD", t: "PREFERRED" }], ["FFF", { n: "Fund ETF", u: "USD", t: "ETF" }], ["III", { n: "Conflict", u: "USD", t: "COMMON_STOCK", ic: "G" }]]);
const zone = (tier, lo, hi, state = "OPEN") => ({ tier, pctLow: lo, pctHigh: hi, state });
const thesis = (over = {}) => Object.assign({ key: "K|" + Math.random().toString(36).slice(2), type: "WAVE_3", direction: "UP", status: "DEVELOPING", patternName: "Impuls",
  zones: [zone("BASE", 0.2, 0.5), zone("EXTENDED", 0.5, 1.2)], invalidation: { price: 10, direction: "below" } }, over);
const doc = (proj, fr = { state: "FRESH", lastBar: "2026-10-09" }) => ({ asOf: "2026-10-09", price: { close: 20 }, freshness: fr, projection: Object.assign({ close: 20, asOf: "2026-10-09", consumerVisible: false, exploreWithheld: false, context: { trend: { state: "POSITIVE" }, rs: { rank: 0.7, state: "TOP30" }, structure: { vote: 0.4 } }, primary: null, alternative: null, highUpside: null, motiveAlternative: null, exploreHighlights: [] }, proj) });

/* ---------------------------------------------------------------- 1 Index: Auswahl */
test("EH-1 · withheld, STALE and NON_TRADING titles never reach the Elliott home; DELAYED keeps its warning", () => {
  const live = thesis();
  const base = { motiveAlternative: live };
  assert.equal(H.cardsOfDocument("AAA", doc(base), NAMES).length, 1);
  assert.equal(H.cardsOfDocument("AAA", doc(base, { state: "STALE", lastBar: "2026-09-01" }), NAMES).length, 0);
  assert.equal(H.cardsOfDocument("AAA", doc(base, { state: "NON_TRADING", lastBar: "2026-09-01" }), NAMES).length, 0);
  assert.equal(H.cardsOfDocument("AAA", Object.assign(doc(base), { withheld: true }), NAMES).length, 0);
  const delayed = H.cardsOfDocument("AAA", doc(base, { state: "DELAYED", lastBar: "2026-10-02" }), NAMES);
  assert.equal(delayed.length, 1);
  assert.equal(delayed[0].fr, "DELAYED");
  assert.equal(delayed[0].last, "2026-10-02");
});

test("EH-2 · only securities of the product universe appear (no name entry, no card)", () => {
  assert.equal(H.cardsOfDocument("ZZZ", doc({ motiveAlternative: thesis() }), NAMES).length, 0);
});

test("EH-2b · preferreds, ETFs and identity conflicts never appear; only known statuses", () => {
  const live = thesis();
  for (const sym of ["PPP", "FFF", "III"]) assert.equal(H.cardsOfDocument(sym, doc({ motiveAlternative: live }), NAMES).length, 0, sym);
  assert.equal(H.cardsOfDocument("AAA", doc({ motiveAlternative: thesis({ status: "EXHAUSTED" }) }), NAMES).length, 0);
});

test("EH-3 · roles are exact: primary only when consumerVisible, candidate explorer never, highlight stays a highlight", () => {
  const p = thesis({ type: "NEXT_MOVE" }), a = thesis({ type: "THRUST" }), m = thesis(), h = thesis({ type: "WAVE_C" });
  const hidden = H.cardsOfDocument("AAA", doc({ consumerVisible: false, primary: p, alternative: a }), NAMES);
  assert.deepEqual(hidden.map((c) => c.role), [], "primaere und Alternative ohne Kundensichtbarkeit bleiben unsichtbar");
  const all = H.cardsOfDocument("AAA", doc({ consumerVisible: true, primary: p, alternative: a, motiveAlternative: m, exploreHighlights: [h], exploreCandidates: [thesis()] }), NAMES);
  assert.deepEqual(all.map((c) => c.role).sort(), ["ALTERNATIVE", "EXPLORE_HIGHLIGHT", "MOTIVE_ALTERNATIVE", "PRIMARY"], "kein Candidate Explorer");
  assert.equal(all.find((c) => c.role === "EXPLORE_HIGHLIGHT").type, "WAVE_C");
  assert.notEqual(M.roleLabel("EXPLORE_HIGHLIGHT"), M.roleLabel("PRIMARY"));
  assert.match(M.roleLabel("EXPLORE_HIGHLIGHT"), /Highlight/);
  assert.doesNotMatch(M.roleLabel("EXPLORE_HIGHLIGHT"), /prim/i);
  assert.match(M.ROLE_NOTE.EXPLORE_HIGHLIGHT, /nicht als reguläre Alternative/);
});

test("EH-4 · a thesis with every zone passed, or zones against its direction, is no discovery", () => {
  const passed = thesis({ zones: [zone("BASE", 0.2, 0.5, "PASSED"), zone("EXTENDED", 0.5, 1, "PASSED")] });
  assert.equal(H.cardsOfDocument("AAA", doc({ motiveAlternative: passed }), NAMES).length, 0);
  const against = thesis({ direction: "DOWN", zones: [zone("BASE", 0.3, 0.9)] });
  assert.equal(H.cardsOfDocument("AAA", doc({ motiveAlternative: against }), NAMES).length, 0);
  /* Eine Zone, die den Kurs enthaelt, wird auf den Teil in Thesenrichtung gekuerzt: nie ein Rueckgang als Aufwaertsziel */
  const inside = thesis({ direction: "UP", zones: [zone("BASE", -0.3, 0.8, "INSIDE")] });
  assert.deepEqual(H.cardsOfDocument("AAA", doc({ motiveAlternative: inside }), NAMES)[0].tiers.base, [0, 0.8]);
  const insideDown = thesis({ direction: "DOWN", zones: [zone("BASE", -0.6, 1.4, "INSIDE")] });
  assert.deepEqual(H.cardsOfDocument("AAA", doc({ motiveAlternative: insideDown }), NAMES)[0].tiers.base, [-0.6, 0]);
});

test("EH-5 · the same thesis is shown once; weekly projection wins over daily", () => {
  const t = thesis({ key: "SAME" });
  const d = doc({ motiveAlternative: t });
  d.projectionWeekly = JSON.parse(JSON.stringify(d.projection));
  assert.equal(H.cardsOfDocument("AAA", d, NAMES).length, 1);
});

test("EH-6 · order is deterministic, role first, and never by projection size", () => {
  const mk = (id, role, st, up) => ({ id, t: id, role, st, pool: null, agree: 0, tiers: { ext: [0, up] } });
  const cards = [mk("C", "EXPLORE_HIGHLIGHT", "CONFIRMED", 50), mk("B", "PRIMARY", "DEVELOPING", 0.1), mk("A", "PRIMARY", "CONFIRMED", 0.1), mk("D", "MOTIVE_ALTERNATIVE", "CONFIRMED", 9)];
  const order = cards.slice().sort(H.compareCards).map((c) => c.id);
  assert.deepEqual(order, ["A", "B", "D", "C"]);
  /* Groessere Projektion aendert nichts */
  const bigger = cards.map((c) => Object.assign({}, c, { tiers: { ext: [0, 10000] } }));
  assert.deepEqual(bigger.slice().sort(H.compareCards).map((c) => c.id), order);
  assert.deepEqual(cards.slice().reverse().sort(H.compareCards).map((c) => c.id), order, "unabhaengig von der Eingabereihenfolge");
  assert.doesNotMatch(read("scripts/technical/elliott-home/home.mjs"), /Math\.random|Date\.now|new Date\(/, "keine Zufalls- oder Uhrquelle im Index");
});

test("EH-7 · rows are derived from the data, small groups form no row, and no ticker is hard-coded", () => {
  const cards = [];
  for (let i = 0; i < 5; i++) cards.push({ id: "W3" + i, t: "W3" + i, role: "EXPLORE_HIGHLIGHT", wave: "3", dir: "UP", st: "CONFIRMED", pool: null, agree: 0, tiers: {}, fr: "FRESH" });
  cards.push({ id: "W5", t: "W5", role: "EXPLORE_HIGHLIGHT", wave: "5", dir: "DOWN", st: "DEVELOPING", pool: null, agree: 0, tiers: {}, fr: "FRESH" });
  const home = H.assembleHome({ cards, meta: {}, dataAsOf: "2026-10-09" });
  assert.ok(home.rows.some((r) => r.id === "wave3"));
  assert.ok(home.rows.find((r) => r.id === "wave3").total === 5);
  assert.ok(!home.rows.some((r) => r.id === "wave5"), "eine einzelne Karte bildet keine Reihe");
  assert.equal(home.filters.wave["5"], 1, "bleibt aber ueber den Filter erreichbar");
  assert.equal(home.summary.wave5, 1);
  const none = H.assembleHome({ cards: [], meta: {}, dataAsOf: null });
  assert.deepEqual(none.rows, []);
  const src = read("scripts/technical/elliott-home/home.mjs") + read("elliott/app.js") + read("elliott/engine/home-model.js");
  assert.doesNotMatch(src, /["'](NVDA|AAPL|MSFT|SE|OSCR|VTEX|XPEV|CGC)["']/, "keine feste Titelliste");
  assert.equal(H.ROW_CAP <= 24 && H.MIN_ROW >= 2, true);
});

test("EH-8 · build is deterministic and the index is compact", { skip: !HAVE_DATA && "v3-Daten fehlen" }, () => {
  const a = H.buildHomeFromDir(ROOT), b = H.buildHomeFromDir(ROOT);
  assert.equal(JSON.stringify(a), JSON.stringify(b));
  assert.equal(a.schemaVersion, "vu-elliott-home-1.4.0");
  assert.equal(a.version, "elliott-home-1.4.0");
  assert.equal(M.validate(a).ok, true);
  const bytes = gunzipSync ? Buffer.byteLength(JSON.stringify(a)) : 0;
  assert.ok(bytes < 400 * 1024, "kompakter Index: " + bytes + " B");
  assert.ok(a.cards.length < 1000, "kein Universum im Browser");
  assert.ok(a.dataAsOf && a.source.projection && a.source.freshness === "data-freshness-1.0.0");
});

test("EH-9 · against the published data: nothing withheld, only product titles, rows derive from the cards", { skip: !HAVE_DATA && "v3-Daten fehlen" }, () => {
  const home = H.buildHomeFromDir(ROOT), meta = JSON.parse(read("quant/data/technical-intelligence/v3/meta.json"));
  const index = gz(join(V3, "index.json.gz")).rows, product = new Set(index.map((r) => r.t).concat(euRows().map((r) => r.t)));
  const withheld = new Set(index.filter((r) => r.withheld || (r.fr && (r.fr.st === "STALE" || r.fr.st === "NON_TRADING"))).map((r) => r.t));
  assert.equal(withheld.size, ((meta.projection.freshness || {}).withheldTitles || []).length || withheld.size);
  const byId = new Map(home.cards.map((c) => [c.id, c]));
  for (const c of home.cards) {
    assert.ok(product.has(c.t), c.t + " gehoert nicht zum Produktuniversum");
    assert.ok(!withheld.has(c.t), c.t + " ist zurueckgehalten und darf nicht erscheinen");
    assert.ok(c.fr === "FRESH" || c.fr === "DELAYED", c.t + " " + c.fr);
    assert.ok(Object.keys(c.tiers).length > 0, c.t + " ohne offene Zone");
    assert.ok(c.n && c.n !== "", "Name fehlt: " + c.t);
  }
  for (const r of home.rows) {
    assert.ok(r.ids.length > 0 && r.ids.length === r.total && r.cap <= H.ROW_CAP);
    for (const id of r.ids) assert.ok(byId.has(id), r.id + " verweist auf unbekannte Karte " + id);
    const def = H.ROW_DEFS.find((d) => d.id === r.id);
    assert.equal(r.total, home.cards.filter(def.pick).length, r.id + ": Anzahl entspricht den Karten");
    for (const id of r.ids) assert.ok(def.pick(byId.get(id)), r.id + ": " + id + " gehoert nicht in die Reihe");
  }
  /* Die Welle-3-Reihe entsteht aus den Daten: jede kundensichtbare Welle-3-Lesart des Index steht in der Karten-Menge. */
  /* Die Reihe verlangt FRESH (ROW_DEFS.wave3.pick). Sind alle Wochen-Titel DELAYED - Dienstag bis Donnerstag, solange die letzte Wochenbar
     vom Freitag stammt -, bildet die Engine bewusst keine Reihe; der Test folgt derselben Regel statt aller Welle-3-Karten. */
  const wave3Def = H.ROW_DEFS.find((d) => d.id === "wave3");
  const wave3Cards = home.cards.filter(wave3Def.pick);
  const wave3Row = home.rows.find((r) => r.id === "wave3");
  if (wave3Cards.length >= H.MIN_ROW) assert.equal(wave3Row.total, wave3Cards.length);
  else assert.equal(wave3Row, undefined, "unter MIN_ROW frischen Welle-3-Karten gibt es keine Reihe");
  /* Quelle der Wahrheit: Highlights im Shard (frische Titel) == Highlight-Karten */
  let fromShards = 0;
  for (const f of readdirSync(join(V3, "shards"))) {
    const ins = gz(join(V3, "shards", f)).instruments;
    for (const [t, d] of Object.entries(ins)) {
      if (!product.has(t) || withheld.has(t) || d.withheld) continue;
      for (const hl of (d.projection || {}).exploreHighlights || []) if (H.liveTiers(hl) && Object.keys(H.liveTiers(hl)).length) fromShards++;
    }
  }
  for (const r of euRows()) {
    const f = join(V3, "europe", r.t + ".json.gz"); if (!existsSync(f)) continue;
    const d = (gz(f).instruments || {})[r.t]; if (!d || d.withheld) continue;
    for (const hl of (d.projection || {}).exploreHighlights || []) if (H.liveTiers(hl) && Object.keys(H.liveTiers(hl)).length) fromShards++;
  }
  assert.equal(home.cards.filter((c) => c.role === "EXPLORE_HIGHLIGHT").length <= fromShards, true);
  /* Wertpapierart: nur Stammaktien ohne Identitaetskonflikt (Universumsliste) */
  const list = new Map(gz(join(ROOT, "quant/data/product/universe-list-v1.json.gz")).entries.map((e) => [e.s, e]));
  for (const [k, v] of H.europeNames({ rows: euRows() })) if (!list.has(k)) list.set(k, v);
  for (const c of home.cards) { const e = list.get(c.t); assert.equal(e.t, "COMMON_STOCK", c.t + " ist keine Stammaktie"); assert.ok(!e.ic, c.t + " hat einen Identitaetskonflikt"); assert.ok(["CONFIRMED", "DEVELOPING"].includes(c.st)); }
  /* "Alle N" einer Reihe oeffnet genau N Karten */
  for (const r of home.rows) assert.equal(M.filterCards(home.cards, M.parseHash(M.rowHref(r)), home.rows).length, r.total, r.id + ": Alle-Link und Reihe stimmen ueberein");
});

/* ---------------------------------------------------------------- 2 Darstellung: Zahlen und Worte */
test("EH-10 · large projections render safely and stay descriptive", () => {
  assert.equal(M.pct(1.75), "+175 %");
  assert.equal(M.pct(-0.63), "−63 %");
  assert.equal(M.pct(20), "+2.000 %");
  assert.equal(M.pct(1234.5), "+123.450 %");
  assert.equal(M.pct(0), "0 %".replace(" ", " "));
  assert.equal(M.pct(NaN), "–");
  assert.equal(M.pct(Infinity), "–");
  assert.equal(M.range([1.75, 2.87]), "+175 % bis +287 %");
  assert.equal(M.range(null), "–");
  const card = { tiers: { base: [0.5, 1], ext: [8, 20], xtr: [20, 60] } };
  assert.equal(M.headlineTier(card).label, "Erweitert");
  assert.deepEqual(M.otherTiers(card).map((t) => t.label), ["Basis", "Extrem"]);
  assert.equal(M.headlineTier({ tiers: {} }), null);
  /* Wortwahl: keine Wahrscheinlichkeits- oder Erwartungsrenditesprache */
  const words = JSON.stringify([M.ROLE_LABEL, M.ROLE_NOTE, M.STATUS_LABEL, M.CHANGE_LABEL]);
  assert.doesNotMatch(words.replace(/keine Aussage über Wahrscheinlichkeit/, ""), /wahrscheinlich|erwartet|Rendite|Kursziel|Empfehlung|Chance|Potenzial/i);
  const ui = read("elliott/app.js");
  /* Konzept EHV, Entscheidung 4: die Startseite nennt keine Projektionsspannen (kein Zielbereich), nur Muster und Ungueltig-Marke. */
  assert.doesNotMatch(ui, /M\.TIER_LABEL|t\[k\]\[0\]|Projektionszone/, "keine Projektionsspanne auf den Karten");
  assert.doesNotMatch(ui.replace(/keine Wahrscheinlichkeit[^"]*"/g, ""), /Wahrscheinlichkeit|erwartete Rendite/);
});

test("EH-11 · labels and price are correct", () => {
  assert.equal(M.waveLabel({ wave: "3", type: "WAVE_3" }), "Mögliche Welle 3");
  assert.equal(M.waveLabel({ wave: "C", type: "WAVE_C" }), "Mögliche Welle C");
  assert.equal(M.waveLabel({ wave: null, type: "NEXT_MOVE" }), "Mögliche Folgebewegung");
  assert.equal(M.waveLabel({ wave: null, type: "?" }), "Mögliche Elliott-Lesart");
  assert.equal(M.price({ close: 117.4, cur: "USD" }), "117 $");
  assert.equal(M.price({ close: 8.98, cur: "USD" }), "8,98 $");
  assert.equal(M.price({ close: 1234.5, cur: "EUR" }), "1.235 EUR");
  assert.equal(M.price({}), null);
  assert.equal(M.dateDe("2026-10-09"), "09.10.2026");
  assert.equal(M.dateDe(null), "–");
  assert.match(M.ariaLabel({ n: "Alpha", t: "AAA", wave: "3", type: "WAVE_3", dir: "UP", st: "CONFIRMED", role: "EXPLORE_HIGHLIGHT", tiers: { ext: [1, 2] } }), /Alpha \(AAA\), Mögliche Welle 3, Aufwärts, Bestätigt, Explore Highlight, Erweitert \+100/);
});

/* ---------------------------------------------------------------- 3 Filter, Adresse, Suche */
test("EH-12 · URL state round-trips, unknown values are dropped, a ticker is an alias to the detail", () => {
  const s = M.parseHash("#/?welle=3&richtung=ab&status=bestaetigt&rolle=highlight&neu=1");
  assert.deepEqual(JSON.parse(JSON.stringify(s)), { welle: "3", richtung: "ab", status: "bestaetigt", rolle: "highlight", neu: true, reihe: null, suche: false, zaehlbar: false, bilanz: false, q: "", ticker: null, detailQuery: "" });
  assert.equal(M.buildHash(s), "#/?welle=3&richtung=ab&status=bestaetigt&rolle=highlight&neu=1");
  assert.equal(M.buildHash(M.parseHash("#/")), "#/");
  assert.equal(M.parseHash("#/?welle=9&richtung=x&rolle=nix").welle, null, "Tippfehler ergeben keine leere Liste");
  assert.equal(M.parseHash("#/?welle=c").welle, "C");
  assert.equal(M.parseHash("#/nvda").ticker, "NVDA");
  assert.equal(M.parseHash("#/").ticker, null);
  assert.equal(M.parseHash("").ticker, null);
  assert.equal(M.parseHash("#/?suche=1").suche, true);
  assert.equal(M.detailHref("nvda"), "/elliott/#/NVDA");
  assert.equal(M.detailHref("BRK-B"), "/elliott/#/BRK-B");
  assert.equal(M.parseHash("#/NVDA?ansicht=profi").detailQuery, "ansicht=profi");
  assert.equal(M.parseHash("#/?reihe=trend").reihe, "trend");
  assert.equal(M.parseHash("#/?reihe=../x").reihe, null);
});

test("EH-13 · filters combine, chips hide empty groups, tapping again clears, empty states are honest", () => {
  const cards = [
    { id: "1", t: "A", wave: "3", dir: "UP", st: "CONFIRMED", role: "PRIMARY", chg: { k: "NEW", d: "2026-10-09" } },
    { id: "2", t: "B", wave: "C", dir: "DOWN", st: "DEVELOPING", role: "EXPLORE_HIGHLIGHT", chg: null },
    { id: "3", t: "C", wave: "C", dir: "UP", st: "CONFIRMED", role: "MOTIVE_ALTERNATIVE", chg: { k: "CONFIRMED", d: "2026-10-08" } }
  ];
  const home = { cards, rows: [], summary: {} };
  const f = (h) => M.filterCards(cards, M.parseHash(h)).map((c) => c.id);
  assert.deepEqual(f("#/?welle=C"), ["2", "3"]);
  assert.deepEqual(f("#/?welle=C&richtung=auf"), ["3"]);
  assert.deepEqual(f("#/?rolle=alternative"), ["3"]);
  assert.deepEqual(f("#/?rolle=highlight&status=aufbau"), ["2"]);
  assert.deepEqual(f("#/?neu=1"), ["1", "3"], "juengste zuerst");
  const on = M.withChip(M.parseHash("#/"), "welle", "C");
  assert.equal(on.welle, "C");
  assert.equal(M.withChip(on, "welle", "C").welle, null, "erneut antippen hebt auf");
  assert.equal(M.emptyState(home, M.parseHash("#/?welle=C&richtung=ab&status=bestaetigt"), null, 0).kind, "FILTER");
  assert.equal(M.emptyState(home, M.parseHash("#/?welle=C"), null, 2), null);
  assert.equal(M.emptyState({ cards: [], rows: [] }, M.parseHash("#/"), null, null).kind, "NO_THESES");
  assert.equal(M.emptyState(home, {}, "zzzzz", 0).kind, "SEARCH");
  assert.match(M.emptyState({ cards: [], rows: [] }, {}, null, null).text, /Du kannst trotzdem jede Aktie suchen/);
  assert.equal(M.validate({ schemaVersion: "x" }).ok, false);
  assert.equal(M.validate(null).ok, false);
  assert.equal(M.validate({ schemaVersion: "vu-elliott-home-1.0.0", version: "elliott-home-9.9.9", cards: [], rows: [] }).ok, false, "fremde Version wird nicht angezeigt");
  assert.equal(M.validate({ schemaVersion: "vu-elliott-home-1.1.0", version: "elliott-home-1.1.0", cards: [], rows: [] }).ok, true);
  assert.equal(M.validate({ schemaVersion: "vu-elliott-home-1.0.0", version: "elliott-home-1.0.0", cards: [], rows: [] }).ok, true, "der alte Vertrag bleibt lesbar");
});

test("EH-14 · search ranks exact ticker, then ticker prefix, then name; stock search works without an Elliott card", () => {
  const E = [{ s: "SEA", n: "Sea Holdings" }, { s: "SE", n: "Sea Limited" }, { s: "SEDG", n: "SolarEdge" }, { s: "NVDA", n: "NVIDIA Corporation" }, { s: "NVEI", n: "Nuvei" }, { s: "XYZ", n: "Block, Inc. (Se rvice)" }];
  assert.equal(M.searchEntries(E, "se", 8)[0].s, "SE", "genaues Kuerzel zuerst");
  assert.equal(M.searchEntries(E, "NVDA", 8)[0].s, "NVDA");
  assert.equal(M.searchEntries(E, "nvidia", 8)[0].s, "NVDA", "Name");
  assert.deepEqual(M.searchEntries(E, "", 8), []);
  assert.deepEqual(M.searchEntries(E, "qqqq", 8), []);
  assert.ok(M.searchEntries(E, "s", 2).length <= 2);
  assert.equal(M.norm("  Ünïcode  "), "unicode");
  /* ein Titel ohne Karte bleibt auffindbar und fuehrt zur Analyse */
  const byT = M.cardsByTicker({ cards: [{ t: "SE", wave: "3", type: "WAVE_3", dir: "UP" }] });
  assert.match(M.searchHint(byT.SE), /Mögliche Welle 3 · Aufwärts/);
  assert.equal(M.searchHint(byT.NVDA), "Analyse öffnen");
});

/* ---------------------------------------------------------------- 4 Seite: keine Schaltung ueber das Universum, kein Standardtitel */
test("EH-15 · the page never scans shards, never defaults to a stock, loads one compact index", () => {
  const app = read("elliott/app.js"), model = read("elliott/engine/home-model.js"), html = read("elliott/index.html");
  assert.doesNotMatch(app + model, /\/shards\/|technical-intelligence\/v3\/(index|shards)|index\.json\.gz/, "kein Shard- und kein Voll-Index-Abruf");
  assert.match(model, /INDEX_PATH = "\/quant\/data\/technical-intelligence\/v3\/elliott-home\.json"/);
  assert.match(html, /elliott-home\.json/, "Vorladen des Index");
  assert.match(html, /test\(location\.hash\)\)\{[^]*?\}var l=document\.createElement/, "ein Aktien-Deep-Link laedt den Index nicht vor ...");
  assert.match(html, /fetch\("\/quant\/index\.html"[^]*?rel="preload";l\.as="script"/, "... sondern fordert den Quant-Stack (Chartbild) sofort an, parallel zu app.js");
  assert.ok(html.indexOf('fetch("/quant/index.html"') < html.indexOf('l.href="/quant/data/technical-intelligence/v3/elliott-home.json"'), "Stack-Vorladen nur im Deep-Link-Zweig");
  assert.doesNotMatch(app + model + html, /NVDA|NVIDIA/, "kein fest verdrahteter Titel");
  assert.doesNotMatch(app + model, /\/quant\/#\/elliott|\/quant\/#\/aktie\/[^"]*chartbild/, "keine Quant-Adresse fuer Elliott");
  assert.match(html, /\/assets\/site-navigation\.js/);
  assert.ok(!/quant\/release-bundle|quant\/app\/|quant\/ui\//.test(html), "kein Quant-Buendel auf der Elliott-Startseite");
  assert.match(app, /"\/quant\/index\.html"/, "das Buendel kommt erst beim Aktienbild, aus der einen Liste in quant/index.html");
  /* Start ohne Zustand zeigt die Startseite, nie eine Aktie */
  assert.equal(M.parseHash("#/").ticker, null);
  assert.equal(M.parseHash("").ticker, null);
  /* Kein <script> mit Fremdquelle, keine Inline-Handler */
  assert.doesNotMatch(html, /\son[a-z]+=/i);
  const bytes = ["elliott/app.js", "elliott/engine/home-model.js", "elliott/elliott.css"].reduce((n, p) => n + readFileSync(join(ROOT, p)).length, 0);
  /* App-Konzept 2 (Owner 16.11.2026): der Start besteht aus den Prototyp-Bausteinen (Reiter, Kopfkachel, drei Schienen, Wellenlagen
     mit Schema, „Weiter“-Karte); dafür ist das Bündel von 64 auf 88 KB gewachsen. Es bleibt eine Datei je Art, ohne Quant-Bündel. */
  /* Elliott-Neustart (Owner 22.11.2026): Kopfkachel mit Lesarten und Klarheit A–C, Grenze 92 KB. */
  /* Europa-Aktien (Owner 20.12.2026): Adresse #/EUROPE/<securityId>, Europa-Titel in der Suche, Euro-Einheit; Grenze 94 KB. */
  /* Regionen gemischt (Owner 21.12.2026): Regionsfilter als Option, Europa-Titel in Start, Liste und Radar; Grenze 98 KB. */
  assert.ok(bytes < 98 * 1024, "kleines Produktbuendel: " + bytes + " B");
});

test("EH-16 · accessibility basics of the page", () => {
  const app = read("elliott/app.js"), css = read("elliott/elliott.css"), html = read("elliott/index.html");
  assert.match(app, /role: "combobox"/);
  assert.match(app, /"aria-current"/);
  assert.doesNotMatch(app, /aria-pressed/, "aria-pressed gilt nicht fuer Links");
  assert.match(app, /focusout/, "die Trefferliste schliesst beim Verlassen");
  assert.match(app, /role: "listbox"/);
  assert.match(app, /aria-label": M\.ariaLabel\(c\)/);
  assert.match(css, /prefers-reduced-motion/);
  assert.match(css, /:focus-visible/);
  assert.match(css, /min-height:44px/);
  assert.match(html, /class="el-skip"/);
  assert.match(html, /<html lang="de">/);
});

/* ---------------------------------------------------------------- 5 Routen */
test("EH-17 · routes: /elliott/#/<T> is the native route; Quant only redirects (old Technik/Chartbild/#/elliott links)", () => {
  const app = read("quant/app/app.js"), ui = read("quant/app/ui.js");
  const from = app.indexOf("function legacyRoute("), to = app.indexOf("var SECTION");
  const { parse, legacyRoute, canonicalElliott } = new Function(app.slice(from, to) + "; return { legacyRoute, parse, canonicalElliott };")();
  assert.equal(parse("#/elliott/nvda").view, "elliott");
  assert.equal(parse("#/elliott/nvda").ticker, "NVDA");
  assert.equal(parse("#/elliott/BRK-B").ticker, "BRK-B");
  assert.equal(parse("#/elliott").view, "elliottHome", "ohne Aktie: zur Elliott-Startseite");
  assert.equal(parse("#/elliott/%%%").view, "notfound");
  /* alle alten Adressen enden auf der nativen Adresse */
  assert.equal(canonicalElliott(parse("#/aktie/NVDA/technik?elliott=1")), "/elliott/#/NVDA?ansicht=profi");
  assert.equal(canonicalElliott(parse("#/aktie/NVDA/technik")), "/elliott/#/NVDA");
  assert.equal(canonicalElliott(parse("#/aktie/SE/chartbild?ansicht=profi")), "/elliott/#/SE?ansicht=profi");
  assert.equal(canonicalElliott(parse("#/aktie/SE/chartbild")), "/elliott/#/SE");
  assert.equal(canonicalElliott(parse("#/elliott/SE?ansicht=profi")), "/elliott/#/SE?ansicht=profi", "/quant/#/elliott/<T> -> nativ, Zustand bleibt");
  assert.equal(legacyRoute("?view=elliott&ticker=NVDA"), "/elliott/#/NVDA?ansicht=profi");
  assert.equal(legacyRoute("?view=elliott"), "/elliott/");
  /* der Router leitet ALLE drei Ansichten per location.replace um (kein Verlaufseintrag) und rendert das Aktienbild nicht selbst */
  assert.match(app, /r\.view === "chartbild" \|\| r\.view === "technik" \|\| r\.view === "elliott"\) \{ global\.location\.replace\(canonicalElliott\(r\)\)/);
  assert.doesNotMatch(app.slice(app.indexOf("async function route(")), /case "elliott":/, "Quant rendert kein eigenes Elliott-Aktienbild mehr (parse kennt die Route nur zum Umleiten)");
  /* Gast-Betrieb: window.QX_HOST, kein eigener Router, kein "/"-Kuerzel, ein <main> je Aufruf, Quant-Links zeigen auf /quant/ */
  assert.match(app, /var HOSTED = !!global\.QX_HOST/);
  assert.match(app, /if \(HOSTED\) \{ \/\* kein eigener Router \*\/ \}/);
  assert.match(app, /if \(HOSTED\) return;\s+\/\/ im Elliott-Produkt/);
  assert.match(app, /mountElliott: mountElliott/);
  assert.match(app, /"\/quant\/" \+ h/);
  /* Linkbauer: Chartbild-Links der Quant-Seiten fuehren in das Elliott-Produkt (absolut) */
  const routes = new Function(ui.match(/var routes = \{[\s\S]*?\n  \};/)[0] + "\nreturn routes;")();
  assert.equal(routes.chartbild("nvda"), "/elliott/#/NVDA");
  assert.equal(routes.elliott("SE", "ansicht=profi"), "/elliott/#/SE?ansicht=profi");
  /* VU Ask, Watchlist-Faehigkeiten, Technik-Vertrag und Landingpage: native Adresse, keine feste Aktie */
  const ps = read("quant/api/product-services.js");
  assert.match(ps, /\['Elliott','\/elliott\/#\/'\+q\+'\?ansicht=profi'\]/);
  assert.doesNotMatch(ps, /\/quant\/#\/elliott|\/quant\/#\/aktie\/'\+[^;]{0,60}\/(technik|chartbild)/, "product-services fuehrt kein Elliott ueber /quant/");
  assert.doesNotMatch(read("quant/api/technical-workspace-contract.js"), /\/technik'/);
  assert.match(read("ask/app.js"), /href: '\/elliott\/#\/' \+ encodeURIComponent\(x\.symbol\)/);
  assert.doesNotMatch(read("ask/app.js"), /quant\/#\/elliott/);
  assert.doesNotMatch(read("scripts/home/index.template.html"), /aktie\/NVDA\/(chartbild|technik)/);
  /* Die Startseite hat seit 01.01.2027 keine Linkliste mehr (Owner: 1:1 wie in der App); der Weg geht ueber ihr Menue. */
  assert.match(read("index.html"), /data-vu-menu-toggle/);
  assert.match(read("assets/site-navigation.js"), /['"]\/elliott\/['"]/, "das Menue der Startseite fuehrt ueber die native Elliott-Route");
});

test("EH-18 · Elliott detail context: breadcrumb back to Elliott, honest abstention instead of a redirect", () => {
  const cb = read("quant/app/page-chartbild.js");
  assert.match(cb, /function elliottBar\(/);
  assert.match(cb, /href: "\/elliott\/#\/", text: "← Elliott"/);
  assert.match(cb, /Keine belastbare Elliott-Lesart/);
  assert.match(cb, /Frag VU zu dieser Lesart/);
  assert.match(cb, /"\/ask\/\?q=" \+ encodeURIComponent\(/, "VU Ask bekommt nur eine Frage; die Antwort kommt aus den strukturierten Technical-Intelligence-Daten");
  /* Das Aktienbild bleibt in der Produktansicht erhalten: der Abstention-Zweig leitet nicht um */
  /* VU3: die Absage steht kurz im Elliott-Bereich der Seite (Technik und Profi), nicht als Umleitung */
  const spans = [["Ohne gezeigte Lesart bleibt die Aktie sichtbar", "// ---------------------------------------------- Warum?"], ["var ewKids = [];", "var ewSec = X.section(\"Elliott\""]];
  for (const [from, to] of spans) {
    const a = cb.indexOf(from), b = cb.indexOf(to);
    assert.ok(a > 0 && b > a, "Abschnitt gefunden: " + from);
    assert.doesNotMatch(cb.slice(a, b), /location\./);
  }
  assert.match(cb.slice(cb.indexOf("var ewKids = [];"), cb.indexOf("var ewSec = X.section")), /class: "cb-nothesis"/, "die Absage bleibt sichtbar, wo die Elliott-Aussage fehlt");
});

test("EH-19 · release ships the home view built from the committed shards, never committed itself", () => {
  const rel = read("scripts/vu2/build-release.mjs");
  assert.match(rel, /elliott-home\/home\.mjs/);
  assert.match(rel, /ELLIOTT_HOME_SKIPPED/);
  assert.equal(H.HOME_PATH, "quant/data/technical-intelligence/v3/elliott-home.json");
  /* erzeugtes Artefakt: nicht im Repository (CLAUDE.md: Erzeuger statt Handarbeit) */
  assert.ok(!existsSync(join(ROOT, H.HOME_PATH)), "elliott-home.json gehoert in die Auslieferung, nicht ins Repository");
  /* Der TI-Build selbst bleibt unberuehrt (kein Engine- und kein Methodikwechsel) */
  assert.doesNotMatch(read("scripts/technical/build-technical-intelligence.mjs"), /elliott-home/);
});

test("EH-20 · the product page is a delivered, tracked entry", async () => {
  const { permitted } = await import(new URL("../../scripts/vu2/build-release.mjs", import.meta.url));
  for (const p of ["elliott/index.html", "elliott/app.js", "elliott/elliott.css", "elliott/engine/home-model.js", "elliott/about.js"]) assert.ok(permitted(p), p + " wird ausgeliefert");
  /* „Wellen in 3 Minuten“ lädt erst beim Antippen (App-Konzept 2): die Karte ruft elliott/about.js, das Fenster steht dort. */
  assert.match(read("elliott/app.js"), /sc\.src = "\/elliott\/about\.js\?v=[^"]+"/);
  assert.match(read("elliott/about.js"), /global\.VUElliottAbout = function/);
  assert.match(read("elliott/about.js"), /Eine Lesart ist keine Wahrscheinlichkeit, keine Prognose und kein Kursziel\./);
  assert.ok(!permitted("elliott/tests/x.test.mjs"));
});

/* ---------------------------------------------------------------- 6 Premium-Reihen und native Links */
const pc = (id, over = {}) => Object.assign({ id, t: id, n: id, role: "EXPLORE_HIGHLIGHT", wave: "3", type: "WAVE_3", dir: "UP", st: "CONFIRMED", pool: null, agree: 0, fr: "FRESH",
  tiers: { ext: [0.2, 0.6] }, ctx: { trend: "POSITIVE", rs: 0.5, ms: 0 }, chg: null }, over);

test("EH-21 · flagship Wave 3 order: confirmed, context, pool rank, relative strength — never projection size", () => {
  const cards = [
    pc("HUGE", { st: "DEVELOPING", agree: 0, tiers: { ext: [1, 90] } }),
    pc("MID", { agree: 1, ctx: { trend: "POSITIVE", rs: 0.4, ms: 0 } }),
    pc("TOP", { agree: 2, ctx: { trend: "POSITIVE", rs: 0.9, ms: 1 } }),
    pc("RS", { agree: 2, ctx: { trend: "POSITIVE", rs: 0.95, ms: 1 } }),
    pc("RANKED", { agree: 2, pool: { pos: 1, size: 10 }, ctx: { trend: "POSITIVE", rs: 0.1, ms: 1 } })
  ];
  const row = H.assembleHome({ cards, meta: {}, dataAsOf: "2026-10-09" }).rows.find((r) => r.id === "wave3");
  assert.deepEqual(row.ids, ["RANKED", "RS", "TOP", "MID", "HUGE"], "Rang im Pool vor Relativer Staerke, bestaetigt vor im Aufbau, Projektion ohne Einfluss");
  const scaled = cards.map((c) => Object.assign({}, c, { tiers: { ext: [5, 5000] } }));
  assert.deepEqual(H.assembleHome({ cards: scaled, meta: {}, dataAsOf: "x" }).rows.find((r) => r.id === "wave3").ids, row.ids, "Projektionsgroesse aendert die Reihenfolge nie");
  assert.deepEqual(H.assembleHome({ cards: cards.slice().reverse(), meta: {}, dataAsOf: "x" }).rows.find((r) => r.id === "wave3").ids, row.ids, "unabhaengig von der Eingabereihenfolge");
  for (const def of H.ROW_DEFS) assert.doesNotMatch(String(def.sort || ""), /tiers|bigSpan/, def.id + ": keine Sortierung nach Projektion");
});

test("EH-22 · premium rows: freshness, span threshold, secondary status, and DELAYED keeps its flag", () => {
  const cards = [
    pc("A", { fr: "FRESH", tiers: { ext: [1, 4] } }), pc("B", { fr: "FRESH", tiers: { ext: [1, 3] } }), pc("C", { fr: "FRESH", tiers: { ext: [1, 2.5] } }),
    pc("D", { fr: "DELAYED", tiers: { ext: [1, 9] } }), pc("E", { fr: "FRESH", dir: "DOWN", tiers: { ext: [1, 9] } }), pc("F", { fr: "FRESH", tiers: { ext: [0.1, 0.5] } })
  ];
  const home = H.assembleHome({ cards, meta: {}, dataAsOf: "2026-10-09" });
  const span = home.rows.find((r) => r.id === "span");
  assert.ok(span, "Spannen-Reihe entsteht aus den Daten");
  assert.equal(span.kind, "secondary", "nur zurueckhaltend dargestellt");
  assert.deepEqual(span.ids.slice().sort(), ["A", "B", "C"], "nur frische Aufwaertslesarten mit grosser Spanne; DELAYED, Abwaerts und kleine Spannen nie");
  assert.match(span.rule, /Spannen|rechnerisch/i, "Reihe sagt, dass es Projektionen sind");
  assert.ok(H.ROW_DEFS.findIndex((d) => d.id === "span") === H.ROW_DEFS.length - 1, "zuletzt, nicht ueber den Kern-Reihen");
  assert.equal(home.rows[0].id, "wave3", "Flaggschiff-Reihe steht zuerst");
  assert.equal(home.rows[0].kind, "flagship");
  assert.equal(home.cards.find((c) => c.id === "D").fr, "DELAYED", "DELAYED bleibt als Hinweis auf der Karte");
  for (const id of ["trend", "strength"]) { const r = home.rows.find((x) => x.id === id); if (r) assert.ok(!r.ids.includes("D"), id + ": DELAYED kommt nicht in Premium-Reihen"); }
});

test("EH-23 · no customer-facing Elliott link points into /quant/", () => {
  const files = ["elliott/app.js", "elliott/engine/home-model.js", "elliott/index.html", "ask/app.js", "quant/app/ui.js", "quant/app/page-chartbild.js", "quant/api/product-services.js", "quant/api/technical-workspace-contract.js"];
  for (const f of files) assert.doesNotMatch(read(f).replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ""), /["'`]\/quant\/#\/(elliott|aktie\/[^"'`]*(chartbild|technik))/, f + ": Elliott-Link fuehrt ueber /quant/");
  assert.match(read("quant/app/ui.js"), /"\/elliott\/#\/"/);
  assert.match(read("elliott/app.js"), /\/elliott\/#\//);
});

test("EH-24 · hosted mode survives the release bundle: the shell registers itself only once, the stack loader skips only the shell", () => {
  const nav = read("assets/site-navigation.js");
  assert.match(nav, /if \(customElements\.get && customElements\.get\('vu-navigation'\)\) return;/, "zweite Ausfuehrung im Release-Buendel bricht nicht ab");
  assert.ok(nav.indexOf("customElements.get('vu-navigation')") < nav.indexOf("customElements.define('vu-navigation'"));
  const app = read("elliott/app.js");
  assert.match(app, /site-navigation\\?\.js|site-navigation\\\.js/, "Lader laesst die Shell aus");
  assert.match(app, /fetchRes\("\/quant\/index\.html"\)/, "Skriptliste kommt aus quant/index.html (Entwicklung und Release)");
});

test("EH-25 · hosted lifecycle: absolute legacy targets leave /quant/, Quant styles stay off the home page, no touch warm-up", () => {
  const q = read("quant/app/app.js"), app = read("elliott/app.js");
  assert.match(q, /legacy\.charAt\(0\) === "\/"\) \{ global\.location\.replace\(legacy\)/, "/quant/?view=elliott -> /elliott/#/<T>, nicht /quant//elliott/");
  assert.match(app, /media: "not all"/, "Quant-Stylesheets wirken erst im Aktienbild");
  assert.match(app, /l\.media = on \? "all" : "not all"/);
  assert.doesNotMatch(app, /addEventListener\("touchstart", function \(ev\) \{ if \(ev\.target\.closest/, "Wischen waermt das Quant-Buendel nicht auf");
  assert.match(app, /a\.el-skip/, "Sprunglink funktioniert auch im Aktienbild");
});

test("EH-26 · behind the Research access gate the stack list comes from the gate's original content, not the gate page", () => {
  const app = read("elliott/app.js"), html = read("elliott/index.html");
  assert.match(app, /querySelector\("script\[data-content\]"\)[^]*?fetchRes\(gate\.getAttribute\("data-content"\)\)/);
  assert.match(html, /querySelector\("script\[data-content\]"\)/, "auch das Vorladen folgt dem Zugangs-Original");
});

/* Konzept Elliott, Hedgefonds, Vorsorge (docs/design/elliott-hedgefonds-vorsorge-2026-11), PR 1: ehrlich nach Anwendbarkeit. */
test("EHV-1 · Heute anwendbar: Anteil und genau diese Aktien aus elliottApplicable (HIGH, MODERATE)", () => {
  const rows = [
    { t: "BBB", asOf: "2026-11-06", elliott: "FLAT:done", structure: "UPTREND_ADVANCING", direction: "BULLISH", invalidation: 160.5, elliottApplicable: "MODERATE", elliottClarity: "HIGH", relabelRisk: "LOW" },
    { t: "AAA", asOf: "2026-11-06", elliott: "ZIGZAG:done", structure: "RALLY_IN_DOWNTREND", direction: "BEARISH", invalidation: 13.3, elliottApplicable: "HIGH", elliottClarity: "MODERATE", relabelRisk: "LOW" },
    { t: "CCC", asOf: "2026-11-05", elliott: "WXY:Y", elliottApplicable: "LOW" },
    { t: "DDD", elliottApplicable: null },
    /* Elliott-Neustart (Owner 22.11.2026): Vorzugsaktie und Pennystock stehen nicht in „klar zählbar“, zählen aber als Lesart */
    { t: "EEE-P", close: 18.6, elliott: "ZIGZAG:done", elliottApplicable: "HIGH" },
    { t: "FFF", close: 0.51, elliott: "FLAT:done", elliottApplicable: "MODERATE" }
  ];
  rows[0].close = 212.64; rows[1].close = 10.22;
  const names = new Map([["AAA", { n: "MINISO Group Holding Limited", u: "USD", t: "COMMON_STOCK" }], ["BBB", { n: "SharkNinja", u: "USD", t: "COMMON_STOCK" }],
    ["EEE-P", { n: "Aspen Insurance Pref", u: "USD", t: "PREFERRED_STOCK" }], ["FFF", { n: "GoPro", u: "USD", t: "COMMON_STOCK" }]]);
  /* H2 (25.12.2026): Richtung und Marke kommen aus der Zählung (planOf), nicht aus dem Szenario-Modell des Wellen-Index */
  const plans = new Map([["AAA", { dir: "DOWN", invalidation: { price: 13.3, direction: "above" } }], ["BBB", { dir: "UP", invalidation: { price: 160.5, direction: "below" } }]]);
  const a = H.applicableOf(rows, names, plans);
  const other = H.applicableOf(rows, names, new Map([["AAA", { dir: "UP", invalidation: null }], ["BBB", { dir: "DOWN", invalidation: { price: 99, direction: "above" } }]]));
  assert.equal(M.dirOf(other.rows[0]), "up", "Zählung nach oben, obwohl das Szenario-Modell abwärts sagt");
  assert.equal(M.invalidLine(other.rows[0]), null, "ohne Marke der Zählung keine Marke des Szenario-Modells");
  assert.equal(M.invalidLine(other.rows[1]), "ungültig über 99,00 $");
  assert.deepEqual(H.applicableOf(rows, names).rows.map((r) => [r.dir, r.inv]), [[null, null], [null, null]], "ohne Dokument offen, nie Szenario-Werte");
  assert.equal(a.n, 6);
  assert.equal(a.counted, 5, "jede Zeile mit Lesart");
  assert.equal(a.count, 2, "nur Stammaktien ab " + H.MIN_PRICE + " $");
  assert.equal(a.high, 1);
  assert.equal(a.asOf, "2026-11-06");
  assert.deepEqual(a.rows.map((r) => r.t), ["AAA", "BBB"], "gut anwendbar zuerst");
  assert.equal(a.rows[0].n, "MINISO Group Holding Limited", "Rohname bleibt im Datensatz");
  assert.equal(M.shortName(a.rows[0].n, "AAA"), "MINISO");
  assert.equal(M.shortName("NVIDIA Corporation", "NVDA"), "NVIDIA");
  assert.equal(M.countLine(a.rows[0]), "Zickzack abgeschlossen · Erholung im Abwärtstrend");
  assert.equal(M.countLine(a.rows[1]), "Flache Korrektur abgeschlossen · Aufwärtstrend läuft");
  assert.equal(M.invalidLine(a.rows[0]), "ungültig über 13,30 $");
  assert.equal(M.invalidLine(a.rows[1]), "ungültig unter 160,50 $");
  assert.equal(M.dirOf(a.rows[1]), "up");
  assert.equal(M.invalidLine({ inv: null }), null, "ohne Marke keine Zeile");
  const home = H.assembleHome({ cards: [], meta: {}, dataAsOf: "2026-11-06", applicable: a });
  assert.equal(M.applicableOf(home).count, 2);
  assert.equal(M.dirOf(M.applicableOf(home).rows[1]), "up");
  const alt = M.applicableOf({ ...home, schemaVersion: "vu-elliott-home-1.3.0", version: "elliott-home-1.3.0" }).rows[1];
  assert.deepEqual([M.dirOf(alt), M.invalidLine(alt), M.gapOfRow(alt)], [null, null, null], "alter Stand: Szenario-Werte stehen nicht als Zählung da");
  assert.equal(M.applicableOf({ cards: [], rows: [] }), null, "alter Vertrag ohne Block: Seite sagt es");
  for (const code of ["ZIGZAG", "FLAT", "TRIPLE_ZIGZAG", "DOUBLE_ZIGZAG", "WXY", "TRIANGLE", "IMPULSE", "ENDING_DIAGONAL", "LEADING_DIAGONAL"]) assert.ok(M.PATTERN_DE[code], code + " hat einen deutschen Namen");
});

test("EHV-1 · echte Daten: Anteil passt zum Wellen-Index", { skip: !HAVE_DATA && "v3-Daten fehlen" }, () => {
  const a = H.buildHomeFromDir(ROOT).applicable;
  const ix = JSON.parse(gunzipSync(readFileSync(join(V3, "index.json.gz"))).toString("utf8")).rows.concat(euRows());
  assert.equal(a.n, ix.length);
  const names = H.loadNames(ROOT);
  for (const [k, v] of H.europeNames({ rows: euRows() })) if (!names.has(k)) names.set(k, v);
  assert.equal(a.count, ix.filter((r) => (r.elliottApplicable === "HIGH" || r.elliottApplicable === "MODERATE") && r.close >= H.MIN_PRICE
    && (!names.size || (names.get(r.t) && names.get(r.t).t === "COMMON_STOCK" && !names.get(r.t).ic))).length);
  assert.equal(a.counted, ix.filter((r) => r.elliott).length);
  assert.equal(a.rows.length, a.count);
  assert.ok(a.rows.every((r) => r.close >= H.MIN_PRICE), "kein Pennystock in „klar zählbar“");
});

test("EHV-2 · Leiste „Zählbar“ statt „Welle 3“, alte Adresse leitet weiter", () => {
  assert.equal(M.redirectOf("#/?welle=3"), "#/?zaehlbar=1");
  assert.equal(M.redirectOf("#/?welle=3&richtung=auf"), null, "kombinierter Filter bleibt");
  assert.equal(M.redirectOf("#/NVDA"), null);
  assert.equal(M.redirectOf("#/?zaehlbar=1"), null);
  assert.equal(M.parseHash("#/?zaehlbar=1").zaehlbar, true);
  assert.equal(M.buildHash({ zaehlbar: true }), "#/?zaehlbar=1");
  const mod = JSON.parse(read("products/elliott/module.json"));
  assert.ok(mod.navigation.entries.some(([l, h]) => l === "Zählbar" && h === "/elliott/#/?zaehlbar=1"));
  assert.ok(!mod.navigation.entries.some(([l]) => l === "Welle 3"));
  const nav = read("assets/site-navigation.js");
  assert.match(nav, /\['zaehlbar','Zählbar','\/elliott\/#\/\?zaehlbar=1','wave'\]/);
  assert.doesNotMatch(nav, /'Welle 3'/);
  assert.match(read("elliott/app.js"), /M\.redirectOf\(global\.location\.hash\)/, "die Seite fuehrt die Weiterleitung aus");
});

test("EHV-5 · Leerzustand: ein Satz mit Grund und Stand statt eines grauen Kastens", () => {
  const at = new Date(2026, 10, 9, 9, 5);
  assert.equal(M.loadFailText({ status: 404, at }), "Die Übersicht der zählbaren Aktien lädt gerade nicht, weil die Datei mit dem Wellen-Index auf dem Server fehlt (Stand der Abfrage 09:05 Uhr). Die Suche oben öffnet jede Aktie direkt.");
  assert.match(M.loadFailText({ status: 503, at }), /Fehler 503 antwortet .*09:05 Uhr/);
  assert.match(M.loadFailText({ msg: "INDEX_VERSION", at }), /unbekanntes Format/);
  assert.match(M.loadFailText(null), /Verbindung unterbrochen ist \(Stand der Abfrage eben\)/);
  const app = read("elliott/app.js");
  assert.match(app, /role: "alert" \}, \[failText\(\)/, "Fehler zeigt den Satz");
  assert.doesNotMatch(app, /Die Elliott-Übersicht ist gerade nicht verfügbar/, "kein Kasten ohne Grund");
});

test("EHV-3 · Aktie, zwei Fälle: zählbar mit drei Sätzen und Kapiteln, nicht zählbar mit Karte und zwei Wegen", () => {
  const cb = read("quant/app/page-chartbild.js");
  const seg = cb.slice(cb.indexOf("function wavesPage(o) {"), cb.indexOf("async function chartbild("));
  assert.ok(seg.length > 1000, "wavesPage gefunden");
  /* Elliott-Neustart (Owner 22.11.2026): jede Hauptlesart erscheint, eingestuft als Klarheit A–D; „Keine Zählung“ nur ohne Lesart. */
  assert.match(cb, /function ewGrade\(E\) \{/, "Klarheit A–D aus den Einstufungen der Engine");
  assert.match(seg, /if \(!\(E && E\.primary\)\) \{/, "Karte „Keine Zählung“ nur ohne Hauptlesart");
  for (const t of ["Die Lesart in drei Sätzen", "Struktur", "Grenze", "Klarheit", "Die Wellen im Chart", "Andere Lesarten", "Was früher in ähnlichen Lagen geschah", "Forschung, nicht zertifiziert",
    "Keine Zählung", "lassen sich gerade keine Wellen sauber zählen.", "Chart-Lage in Technical ansehen", "Aktien mit sauberer Zählung", "/technical/#/chart/", "/elliott/#/?zaehlbar=1"]) assert.ok(seg.includes(t), t);
  assert.doesNotMatch(seg, /Zielbereich|Ziel\s*[12]|Zone\s*1|abwarten|Technischer Ausblick/, "keine Ziele, kein zweiter Ausblick");
  const asm = cb.slice(cb.indexOf("    if (inElliott) {\n      /* Konzept EHV"), cb.indexOf("    } else {\n      order.forEach"));
  assert.match(asm, /wavesPage\(/);
  assert.doesNotMatch(asm.replace(/\/\*[\s\S]*?\*\//g, ""), /Technischer Ausblick|hero|levels/, "Elliott hängt keinen Ausblick, keine Kennzahlen mit Zielbereich an");
  assert.doesNotMatch(cb, /Rücklauf abwarten/);
  /* Owner 23.11.2026: im Elliott-Chart steht nur der Plan aus der Zaehlung (elliott/engine/plan.js), nie Zone oder Pfad des Szenario-Modells */
  assert.match(cb, /var ewPlan = inElliott && global\.VUElliottPlan \? global\.VUElliottPlan\.planOf\(a\)/, "Elliott-Chart: Plan aus der Zählung");
  assert.match(cb, /var io = inElliott && !replayStep && !pjOnChart \? \{ zones: ewPlan && ewPlan\.zone [^]*?projectedPaths: \[\] \}/, "Elliott-Chart: Zone der Elliott-Projektion und Ungültig-Marke der Zählung, kein Szenario-Pfad");
  assert.doesNotMatch(cb, /a\.overlays\.projectedPaths \|\| \[\]\)\.filter\(function \(x\) \{ return x\.scenario === "PRIMARY"/, "kein Szenario-Pfad im Elliott-Chart");
  assert.match(cb, /wavesOn = view === "pro" \|\| \(inElliott \? !!\(E && E\.primary\)/, "Wellen im Elliott-Produkt immer sichtbar");
});

/* App-Konzept 2 (Owner 14.11.2026): das Aktienbild /elliott/#/<T>. Das Markup baut weiter quant/app/page-chartbild.js;
   elliott/aktie.js ordnet es nur um (Fenster, Kacheln, „Weiter“-Karte) und elliott/wellen.css trägt die Stile.
   Das Verhalten im Browser prüft scripts/technical/elliott-home/browser-qa.mjs (Weg 1). */
test("EHV-6 · Aktie nach App-Konzept 2: aktie.js lädt nur mit dem Aktienbild, ordnet fertiges Markup um und rechnet nicht", async () => {
  const app = read("elliott/app.js"), html = read("elliott/index.html"), js = read("elliott/aktie.js"), css = read("elliott/wellen.css"), cb = read("quant/app/page-chartbild.js");
  const { permitted } = await import(new URL("../../scripts/vu2/build-release.mjs", import.meta.url));
  assert.ok(permitted("elliott/aktie.js"), "aktie.js wird ausgeliefert");
  assert.match(app, /function loadStack\(\) \{[^]*?document\.head\.append\(el\("script", \{ src: "\/elliott\/aktie\.js\?v=[^"]+" \}\)\)[^]*?fetchRes\("\/quant\/index\.html"\)/, "aktie.js kommt mit dem Quant-Stack des Aktienbilds");
  assert.doesNotMatch(html, /aktie\.js/, "nicht im Startbündel der Elliott-Startseite");
  const code = js.replace(/\/\*[\s\S]*?\*\//g, "");
  /* Nur Darstellung: keine Datenanfrage, keine Engine, kein Speicher. Einzige Ausnahme (Owner 16.11.2026, Balken „Kurs gegen
     Ungültig-Marke“): die Analyse, die das Aktienbild schon geladen hat, aus dem Speicher von VUTechnicalIntelligence.getAnalysis –
     gerechnet wird in VUElliottHome.gapOfAnalysis, nicht hier (EHV-7). */
  /* Klickentwurf 17.11.2026: dasselbe gilt für das Kurvenbild der Kachel ohne Zählung (kurve: nur die Wochenschlüsse chart.close
     derselben Analyse, gezeichnet, nicht bewertet). */
  const noKurve = code.replace(/function kurve\(none, t\) \{[^]*?\n  \}\n/, "");
  assert.notEqual(noKurve, code, "kurve() vorhanden");
  const kurve = code.slice(code.indexOf("function kurve(none, t) {"), code.indexOf("function melden() {"));
  assert.match(kurve, /r\.analysis\.chart && r\.analysis\.chart\.close/);
  assert.doesNotMatch(kurve, /scenarios|elliott|applicab|outlook|price/i, "kurve liest nur die Kursreihe");
  const noGap = noKurve.replace(/function abstand\(cb, t\) \{[^]*?\n  \}\n/, "");
  assert.notEqual(noGap, noKurve, "abstand() vorhanden");
  assert.doesNotMatch(noGap, /fetch\(|XMLHttpRequest|VUTechnicalIntelligence|getAnalysis|VUTechnical\b|localStorage|sessionStorage/, "liest außerhalb von abstand() keine Analyse und speichert nichts");
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|VUTechnical\b|localStorage|sessionStorage/, "keine Anfrage, kein Speicher");
  assert.doesNotMatch(code, /Signal|Empfehlung|Kursziel|Zielbereich|Ziel\s*[12]|für dich|Wahrscheinlich|Prognose/i, "Wortwahl");
  /* Ohne VUUI bleibt das bisherige Aussehen: nichts wird angefasst, bevor die Bausteine da sind. */
  assert.match(code, /if \(!cb \|\| !U \|\| !U\.sheet \|\| !U\.openSheet \|\| !U\.closeSheet\) return;\s*main\.dataset\.ak2 = "1"; cb\.classList\.add\("is-ak2"\);/);
  /* Jeder Selektor, den aktie.js anfasst, stammt aus page-chartbild.js. */
  for (const c of ["cb-eps", "cb-ep", "cb-ep-body", "cb-ep-t", "cb-foot", "cb-chart-card", "cb-controls", "cb-crumbs", "cb-ew-say", "cb-ew-waves", "cb-stats", "cb-stat-label", "cb-small cb-dim", "cb-pj-btn", '"Lesart im Chart"', '"zeitreise"']) {
    assert.ok(cb.includes(c), "page-chartbild.js kennt " + c);
    assert.ok(js.includes(c.replace(/"/g, "").replace("cb-small cb-dim", "cb-small.cb-dim")), "aktie.js nutzt " + c);
  }
  /* Kapitelinhalt wird verschoben und kehrt zurück (heim.appendChild), nie kopiert: Schalter und Aufklapper bleiben die echten. */
  assert.match(code, /heim\.appendChild\(inhalt\)/);
  assert.doesNotMatch(code, /cloneNode|outerHTML|insertAdjacentHTML/, "kein Kopieren von Inhalt");
  /* HTML entsteht nur aus den gemeinsamen Bausteinen (VUUI.sheet, .meter, .q, .next), nie aus Seiteninhalt. */
  assert.deepEqual(code.match(/innerHTML = [^;]+;/g), ["innerHTML = html;", 'innerHTML = U.sheet("ew-pop", titel, "");']);
  assert.deepEqual([...code.matchAll(/[^.\w]node\((\w+\.\w+)/g)].map((m) => m[1]).sort(), ["U.meter", "U.next", "U.q", "U.ring"]);
  /* Die Zeile unter dem Kapiteltitel („Forschung, nicht zertifiziert“) steht im Fenster über dem Inhalt. */
  assert.match(code, /if \(dach\) body\.appendChild\(make\("p", "vu-ltag ew-pop-k", dach\)\);\s*body\.appendChild\(inhalt\);/);
  /* Einzige neue Karte: „Weiter“ mit Wortlaut und Ziel der bestehenden Karte der Aktie ohne Zählung. */
  for (const t of ["Chart-Lage in Technical ansehen", "Trend, Zonen, Befunde", "/technical/#/chart/"]) { assert.ok(js.includes(t), t); assert.ok(cb.includes(t), "bestehender Wortlaut: " + t); }
  /* Balken nur aus Zahlen, die auf der Seite stehen: Anteil „35 %“ und Wellenkurs „53,36 $“. */
  assert.match(code, /\/\^\(\\d\{1,3\}\) %\$\/\.exec\(v\.textContent\.trim\(\)\)/);
  assert.match(code, /\/·\\s\(-\?\[\\d\.\]\+,\\d\{2\}\)\\s\\\$\/\.exec\(li\.textContent\)/);
  /* Stile: Kacheln und Fenster nur mit .is-ak2; Farben des neuen Blocks nur Schwarz, Weiß, Grau, Neongrün. */
  const block = css.slice(css.indexOf("App-Konzept 2 (Owner 14.11.2026)"));
  assert.ok(block.length > 2000, "Block in wellen.css");
  assert.match(block, /#el-detail \.is-ak2 \.cb-eps\{grid-template-columns:repeat\(2,/);
  assert.match(block, /@media\(max-width:760px\)\{\s*#el-detail \.cb-chart-card\{margin-inline:calc\(-1\*var\(--vu-gutter,16px\)\)\}/, "Chart am Telefon bis an den Rand");
  for (const hex of block.match(/#[0-9a-fA-F]{3,8}\b(?![-\w])/g) || []) {
    const h = hex.slice(1).toLowerCase(), full = h.length === 3 ? h.replace(/./g, "$&$&") : h;
    if (!/^[0-9a-f]{6}$/.test(full)) continue;   // #el-detail und andere Kennungen
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
    assert.ok(full === "c8f531" || (r === g && g === b), "nur Grau oder Neongrün: " + hex);
  }
  for (const rgb of block.match(/rgba?\([^)]*\)/g) || []) { const v = rgb.match(/\d+/g).slice(0, 3); assert.ok(v[0] === v[1] && v[1] === v[2], "nur Grau: " + rgb); }
});

/* ---------------------------------------------------------------- Kurs gegen Ungültig-Marke (Owner 16.11.2026: gegen den Wochenschluss) */
const BAD_WORDS = /Signal|Empfehlung|Kursziel|Zielbereich|Prognose|Wahrscheinlich|für dich|kaufen|verkaufen/i;
const gapTexts = (g) => [g.pctText, g.closeText, g.markText, g.markLabel, g.closeLabel, g.short, g.line, g.aria].join(" | ");

test("EHV-7 · Abstand zur Ungültig-Marke: Formel, Richtung, Datum; ohne eine der Zahlen kein Balken", () => {
  /* Aufwärtszählung: ungültig unter der Marke; Abstand = (Wochenschluss − Marke) / Wochenschluss */
  const up = M.gapOfRow({ close: 206.63, inv: 178.47, dir: "BULLISH", asOf: "2026-11-13", tf: "1W", cur: "USD" });
  assert.equal(up.side, "below");
  assert.ok(Math.abs(up.pct - (206.63 - 178.47) / 206.63) < 1e-12);
  assert.equal(up.pctText, "14 %");
  assert.equal(up.markLabel, "Ungültig unter"); assert.equal(up.markText, "178,47 $");
  assert.equal(up.closeLabel, "Wochenschluss 13.11."); assert.equal(up.closeText, "206,63 $");
  assert.equal(up.line, "Abstand zur Ungültig-Marke: 14 % (Wochenschluss 13.11.)");
  assert.equal(up.short, "Abstand 14 % · Wochenschluss 13.11.");
  assert.ok(Math.abs(up.pos - up.pct / M.GAP_SCALE) < 1e-12);
  /* Abwärtszählung: ungültig über der Marke; Abstand = (Marke − Wochenschluss) / Wochenschluss, unter 10 % mit einer Nachkommastelle */
  const down = M.gapOfRow({ close: 3.32, inv: 3.5, dir: "BEARISH", asOf: "2026-11-13", tf: "1W" });
  assert.equal(down.side, "above"); assert.equal(down.pctText, "5,4 %"); assert.equal(down.markLabel, "Ungültig über");
  assert.equal(down.line, "Abstand zur Ungültig-Marke: 5,4 % (Wochenschluss 13.11.)");
  /* Großer Abstand: der Punkt steht am Ende der Skala, die Zahl bleibt genau */
  const far = M.gapOfRow({ close: 1.06, inv: 1.6, dir: "BEARISH", asOf: "2026-11-13", tf: "1W" });
  assert.equal(far.pos, 1); assert.equal(far.pctText, "51 %");
  /* Wochenschluss jenseits der Marke: kein Abstand, sondern der Satz, dass er jenseits liegt */
  const beyond = M.gapOfRow({ close: 3, inv: 3.5, dir: "BULLISH", asOf: "2026-11-13", tf: "1W" });
  assert.equal(beyond.beyond, true); assert.equal(beyond.pos, 0);
  assert.equal(beyond.line, "Der Wochenschluss vom 13.11. liegt unter der Ungültig-Marke.");
  /* Fehlt etwas, gibt es keinen Balken (keine Attrappe) */
  const ok = { close: 10, inv: 9, dir: "BULLISH", asOf: "2026-11-13", tf: "1W" };
  for (const patch of [{ inv: null }, { inv: 0 }, { inv: NaN }, { close: null }, { close: 0 }, { dir: "NEUTRAL" }, { dir: null }, { asOf: null }, { asOf: "13.11." }, { tf: "1D" }, { tf: null }])
    assert.equal(M.gapOfRow({ ...ok, ...patch }), null, JSON.stringify(patch));
  assert.equal(M.gapOfRow(null), null);
  assert.equal(M.invalidGap({ close: 10, mark: 9, side: "sideways", asOf: "2026-11-13", tf: "1W" }), null);
  for (const g of [up, down, far, beyond]) assert.doesNotMatch(gapTexts(g), BAD_WORDS, "Wortwahl: Beschreibung, keine Prognose");
});

test("EHV-7 · Aktienbild: dieselbe Marke wie die Zeile „Grenze“ (Zählung, planOf), derselbe Wochenschluss wie die letzte Wochenkerze", () => {
  const pro = (inv) => ({ elliott: { primary: { complete: true, nextMove: "DOWN", invalidation: inv } } });
  const a = { timeframe: "1W", asOf: "2026-11-13", price: { close: 39.74 }, chart: { timestamps: ["2026-11-06", "2026-11-13"], close: [39.54, 39.74] },
    scenarios: [{ kind: "ALTERNATIVE", invalidation: { price: 32.9, direction: "below" } }, { kind: "PRIMARY", invalidation: { price: 52, direction: "above" } }],
    pro: pro({ price: 91.96, direction: "above" }) };
  const g = M.gapOfAnalysis(a);
  assert.equal(g.markText, "91,96 $", "Marke der Zählung, nicht das Szenario-Modell (Owner 23.11.2026)");
  assert.equal(g.side, "above"); assert.equal(g.closeText, "39,74 $"); assert.equal(g.dateText, "13.11.");
  assert.equal(M.gapOfAnalysis({ ...a, pro: pro(null) }), null, "Zählung ohne feste Marke: kein Balken, auch wenn das Szenario eine nennt");
  assert.equal(M.gapOfAnalysis({ ...a, pro: {} }), null, "ohne Zählung kein Balken");
  assert.equal(M.gapOfAnalysis({ ...a, timeframe: "1D" }), null, "nur gegen den Wochenschluss");
  assert.equal(M.gapOfAnalysis({ ...a, price: {} }), null, "ohne Wochenschluss kein Balken");
  assert.equal(M.gapOfAnalysis(null), null);
});

test("EHV-7 · echte Daten: Liste, Märkte und Elliott-Bild nennen Richtung und Marke derselben Zählung", { skip: !HAVE_DATA && "v3-Daten fehlen" }, () => {
  const I = require(join(ROOT, "core/identity.js")), P = require(join(ROOT, "elliott/engine/plan.js"));
  const home = H.buildHomeFromDir(ROOT), shards = new Map();
  const docOf = (r, market) => {
    const key = market ? "markets/" + r.t : r.rg === "EU" ? "europe/" + r.t : "shards/" + I.shardKey(r.t);
    if (!shards.has(key)) shards.set(key, gz(join(V3, key + ".json.gz")).instruments || {});
    return shards.get(key)[r.t];
  };
  let marks = 0;
  for (const [rows, market] of [[M.applicableOf(home).rows, false], [M.marketsOf(home) || [], true]]) for (const r of rows) {
    const doc = docOf(r, market), plan = P.planOf(doc);
    assert.ok(plan, r.t + ": Zählung vorhanden");
    const want = plan.dir ? plan.dir.toLowerCase() : null;
    assert.equal(M.dirOf(r), want, r.t + ": Richtung wie das Elliott-Bild");
    assert.equal(r.inv, plan.invalidation ? plan.invalidation.price : null, r.t + ": Marke wie die Zeile „Grenze“");
    if (plan.invalidation) { marks++; assert.equal(M.sideOf(r), plan.invalidation.direction, r.t); }
    if (market) continue;
    const g = M.gapOfRow(r), d = M.gapOfAnalysis(doc);
    assert.equal(!!g, !!d, r.t + ": Balken in Liste und Bild");
    if (g) { assert.deepEqual([d.side, d.markText.replace(/[^0-9.,]/g, ""), d.pctText, d.dateText], [g.side, g.markText.replace(/[^0-9.,]/g, ""), g.pctText, g.dateText], r.t); assert.doesNotMatch(gapTexts(g), BAD_WORDS); }
  }
  assert.ok(marks > 0, "mindestens eine Zählung mit Marke");
});

test("EHV-8 · Anzeige: Balken im Elliott-Bild nach den drei Sätzen, auf den Karten „Zählbar heute“ ohne Mehrladen", () => {
  const js = read("elliott/aktie.js").replace(/\/\*[\s\S]*?\*\//g, ""), app = read("elliott/app.js"), wellen = read("elliott/wellen.css"), css = read("elliott/elliott.css");
  /* Elliott-Bild: nur mit Zählung (.cb-story), Rechnung im Modell, Zahlen nur als Text (make/textContent), Balken mit Beschreibung */
  assert.match(js, /story = cb\.querySelector\(":scope > \.cb-story"\)/);
  assert.match(js, /if \(!story \|\| !t \|\| !M \|\| !M\.gapOfAnalysis \|\| !TI \|\| !TI\.getAnalysis\) return;/);
  assert.match(js, /var g = r && r\.state === "AVAILABLE" \? M\.gapOfAnalysis\(r\.analysis\) : null;\s*if \(g && story\.isConnected && !cb\.querySelector\("\.ew-gap"\)\) story\.after\(gapCard\(g\)\);/, "ohne Abstand kein Balken");
  assert.match(js, /bar\.setAttribute\("role", "img"\); bar\.setAttribute\("aria-label", g\.aria\);/);
  assert.doesNotMatch(js, /\.price\.close|invalidation/, "keine eigene Rechnung in aktie.js");
  assert.match(read("quant/app/page-chartbild.js"), /el\("section", \{ class: "cb-story", "aria-label": "Die Lesart in drei Sätzen", tabindex: "0" \}/, "Anker stammt aus page-chartbild.js");
  /* Karten „Zählbar heute“: aus der Zeile des Wellen-Index, kein Abruf */
  assert.match(app, /g = inv \? M\.gapOfRow\(r\) : null;/);
  assert.match(app, /g \? gapBar\(g\) : null, g \? el\("span", \{ class: "ek-xs ek-mut ek-nc-i ek-gap-t", text: g\.short \}\) : null\]/);
  assert.match(app, /el\("span", \{ class: "ek-gap is-" \+ g\.side, style: "--p:" \+ \(g\.pos \* 100\)\.toFixed\(1\), "aria-hidden": "true" \}/);
  /* Maße des Prototyps (Fenster „ablauf“): Spur 8px, Ungültig-Marke 20px, Schluss 24px; hell und dunkel */
  assert.match(wellen, /#el-detail \.ew-gap-tr\{[^}]*height:8px/);
  assert.match(wellen, /#el-detail \.ew-gap-mk\{[^}]*width:20px;height:20px/);
  assert.match(wellen, /#el-detail \.ew-gap-dot\{[^}]*width:24px;height:24px/);
  assert.match(wellen, /:root\[data-theme=dark\] #el-detail \.ew-gap\{/);
  assert.match(css, /:root\[data-theme=dark\] \.ek \.ek-gap\{/);
  assert.match(wellen, /#el-detail \.ew-gap\.is-above \.ew-gap-mk\{left:auto;right:0\}/, "Abwärtszählung: Marke rechts");
});

/* Klickentwurf Modul-Aktienseiten (#modul-elliott, Owner 17.11.2026): Aktienbild ohne Reiterzeile, Kachel ohne Zählung mit Kurvenbild,
   Ring „N von M“ aus dem Satz der Seite, Folgeschritte, „Melden, wenn zählbar“ über die Konto-Benachrichtigungen, Daten-Kachel. */
test("EHV-9 · Klickentwurf: Aufbau des Aktienbilds, Ring aus dem Satz der Seite, Melden über VUPush, ohne Reiterzeile", () => {
  const js = read("elliott/aktie.js").replace(/\/\*[\s\S]*?\*\//g, ""), app = read("elliott/app.js"), html = read("elliott/index.html"), css = read("elliott/wellen.css");
  assert.match(app, /state\.view = "detail"; tabsMode\(!\/ansicht=profi\/\.test\(s\.detailQuery \|\| ""\)\);/, "Aktienbild ohne Reiterzeile, Profi mit");
  assert.match(html, /!\/\[\?&\]ansicht=profi\/\.test\(location\.hash\)\)\)h\.setAttribute\("data-vu-tabs","inhalt"\)/, "schon vor dem ersten Bild");
  assert.ok(js.includes("/nur ([\\d.]+) von ([\\d.]+) Aktien sind heute zählbar/.exec(all)"), "Zahlen des Rings stehen im Satz der Seite");
  assert.match(js, /new global\.MutationObserver\(paint\)\.observe\(p,/, "kommt der Anteil später, zieht der Ring nach");
  assert.match(js, /global\.VUPush\.open\(\{ focus: \["ELLIOTT_CHANGE"\] \}\)/);
  assert.match(js, /if \(none\) end\.appendChild\(melden\(\)\);/, "Melden nur ohne Zählung");
  for (const t of ["Folgeschritte", "Kapitel", "Zur Elliott-Übersicht", "Vision Universe KI erklärt den Stand", "keine saubere Struktur", "Aktien sind heute zählbar."]) assert.ok(js.includes(t), t);
  assert.match(js, /story\.classList\.add\("ew-rail"\)/, "drei Sätze als Karussell");
  /* Der Balken „Kurs gegen Ungültig-Marke“ bleibt direkt nach den drei Sätzen. */
  assert.match(css, /#el-detail \.is-ak2 \.cb-story\.ew-rail\+\.ew-gap\{/);
  for (const x of [":root[data-theme=dark] #el-detail .cb,:root[data-theme=dark] #el-detail .ew-end{--ew-tile:#151515", "#el-detail .cb,#el-detail .ew-end{--ew-tile:#f4f4f4"]) assert.ok(css.includes(x), "hell und dunkel: " + x);
});
