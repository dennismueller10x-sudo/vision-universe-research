/* =========================================================================
   VU Elliott Home — kompakter Entdeckungsindex (elliott-home-1.0.0)

   Eine LIEFERANSICHT der veroeffentlichten Technical-Intelligence-Shards, wie
   product/technical-signals-v1/by-ticker: sie erzeugt keine Zaehlung, keine
   Projektion und keinen Rang, sondern waehlt aus dem Produkt aus, was der
   Kunde auf der Elliott-Startseite sehen darf, und ordnet es in Reihen.

   Quellen (nur lesend):
     - quant/data/technical-intelligence/v3/{index.json.gz, shards/*.json.gz, meta.json}
     - Namen: quant/data/product/universe-list-v1.json.gz (nur Anzeige)

   Regeln (alle aus dem Produkt uebernommen, keine zweite Ableitung):
     - Welche Thesen der Kunde sieht: ti-projection.mjs#displayedTheses
       (PRIMARY, ALTERNATIVE, HIGH_UPSIDE nur bei consumerVisible; Motiv-Alternative
       und Explore Highlights eigenstaendig; Candidate Explorer nie).
     - Datenstand (data-freshness-1.0.0): nur FRESH und DELAYED. Zurueckgehaltene
       Titel (STALE, NON_TRADING) tragen im Shard keine Projektion und stehen hier nie.
     - Wertpapierart: nur Titel des Index (Produktuniversum des Builds) mit Namenseintrag der Art COMMON_STOCK ohne Identitaetskonflikt.
     - Reihenfolge: deterministisch, ohne Projektionsgroesse und ohne Zukunftsdaten.
   ========================================================================= */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { displayedTheses } from "../lib/ti-projection.mjs";

const { planOf } = createRequire(import.meta.url)("../../../elliott/engine/plan.js");

export const HOME_VERSION = "elliott-home-1.4.0";
export const HOME_SCHEMA = "vu-elliott-home-1.4.0";
export const HOME_PATH = "quant/data/technical-intelligence/v3/elliott-home.json";

/** Rollen in Anzeigereihenfolge (klein = vorn). Rolle und Kennzeichnung bleiben im Kartenfeld role. */
export const ROLE_ORDER = { PRIMARY: 0, ALTERNATIVE: 1, HIGH_UPSIDE: 2, MOTIVE_ALTERNATIVE: 3, EXPLORE_HIGHLIGHT: 4 };
const STATUS_OK = new Set(["CONFIRMED", "DEVELOPING"]);
const VISIBLE_FRESHNESS = new Set(["FRESH", "DELAYED"]);
const TIERS = { BASE: "base", EXTENDED: "ext", EXTREME: "xtr" };
/** Welle je Projektionstyp. Folgebewegung, Gegenbewegung und Ausbruch sind keine Wellennummer. */
export const WAVE_OF_TYPE = { WAVE_3: "3", WAVE_5: "5", WAVE_C: "C" };
export const MIN_ROW = 3;      // kleinere Gruppen bilden keine Reihe, bleiben aber ueber den Filter erreichbar
export const ROW_CAP = 24;     // Karten je Reihe auf der Startseite; der Rest ueber "Alle ansehen"
export const RECENT_DAYS = 2;
/* Elliott-Neustart (Owner 22.11.2026): die Liste „klar zählbar“ zeigt nur Stammaktien ohne Identitaetskonflikt ab MIN_PRICE (wie die
   Discover-Reihen, discoverRows: ab 5 $). Vorzugsaktien und Pennystocks bleiben ueber die Suche erreichbar. counted = Titel mit Lesart. */
export const MIN_PRICE = 5;
const RECENT_EVENTS = { CREATED: "NEW", CONFIRMED: "CONFIRMED", ROLE_CHANGED: "ROLE", REVISED: "REVISED", BASE_PROJECTION_REACHED: "ZONE", EXTENDED_PROJECTION_REACHED: "ZONE", EXTREME_PROJECTION_REACHED: "ZONE" };
const RECENT_PRIORITY = { CONFIRMED: 0, ROLE: 1, NEW: 2, ZONE: 3, REVISED: 4 };

const num = (x) => (typeof x === "number" && Number.isFinite(x) ? x : null);
const round = (x, d) => (num(x) === null ? null : Math.round(x * 10 ** d) / 10 ** d);

/** Trend und Marktstruktur in Thesenrichtung: 0..2. Unbekannt zaehlt nicht als Gegenkontext. Relative Staerke ist bewusst nicht Teil der Reihenfolge. */
export function contextAgreement(dir, ctx) {
  if (!ctx) return 0;
  const up = dir === "UP";
  let n = 0;
  const trend = ctx.trend && ctx.trend.state;
  if ((up && trend === "POSITIVE") || (!up && trend === "NEGATIVE")) n++;
  const v = ctx.structure && num(ctx.structure.vote);
  if (v !== null && ((up && v > 0) || (!up && v < 0))) n++;
  return n;
}

const days = (a, b) => Math.round((Date.parse(b + "T00:00:00Z") - Date.parse(a + "T00:00:00Z")) / 86400000);

/** Juengstes relevantes Lebenszyklusereignis innerhalb des Fensters (nur Beschreibung, keine Bewertung). */
export function recentChange(thesis, asOf) {
  const events = thesis && thesis.lifecycle && Array.isArray(thesis.lifecycle.events) ? thesis.lifecycle.events : [];
  let best = null;
  for (const e of events) {
    const kind = RECENT_EVENTS[e.type];
    if (!kind || !e.d) continue;
    const age = days(e.d, asOf);
    if (!(age >= 0 && age <= RECENT_DAYS)) continue;
    if (!best || e.d > best.d || (e.d === best.d && RECENT_PRIORITY[kind] < RECENT_PRIORITY[best.kind])) best = { kind, d: e.d, type: e.type };
  }
  return best;
}

/** Projektionsstufen, die noch etwas zu zeigen haben: nicht durchlaufen (PASSED) und in Richtung der These (eine Stufe, die
    den Kurs enthaelt, gilt auch). Prozente sind Bruchteile des aktuellen Kurses. */
export function liveTiers(thesis) {
  const up = thesis.direction === "UP", tiers = {};
  for (const z of thesis.zones || []) {
    const key = TIERS[z.tier], lo = num(z.pctLow), hi = num(z.pctHigh);
    if (!key || lo === null || hi === null || z.state === "PASSED") continue;
    if (up ? hi < 0 : lo > 0) continue;
    // Eine Zone, die den Kurs enthaelt, wird auf ihren Teil in Thesenrichtung gekuerzt (die Karte nennt nie einen Rueckgang als Aufwaertsziel); der Chart zeigt die ganze Zone.
    tiers[key] = up ? [round(Math.max(lo, 0), 4), round(hi, 4)] : [round(lo, 4), round(Math.min(hi, 0), 4)];
  }
  return tiers;
}

/** Eine kundensichtbare These -> Karte. Reine Funktion der Shard-Daten. */
export function cardOf({ symbol, name, currency, role, thesis, proj, doc, ordinal, region }) {
  const fr = doc.freshness || {};
  const pool = thesis.pool && num(thesis.pool.rank) !== null && num(thesis.pool.size) ? { pos: thesis.pool.rank + 1, size: thesis.pool.size } : null;
  const tiers = liveTiers(thesis);
  const ctx = proj.context || null;
  const change = recentChange(thesis, proj.asOf || doc.asOf);
  return {
    id: symbol + ":" + role.charAt(0) + ":" + ordinal,
    t: symbol, n: name, cur: currency || null,
    ...regionOf(region),
    role,
    type: thesis.type, wave: WAVE_OF_TYPE[thesis.type] || null,
    dir: thesis.direction, st: thesis.status,
    pattern: thesis.patternName || thesis.pattern || null,
    close: round(num(proj.close) !== null ? proj.close : doc.price && doc.price.close, 4),
    tiers,
    inv: thesis.invalidation && num(thesis.invalidation.price) !== null ? { p: thesis.invalidation.price, dir: thesis.invalidation.direction } : null,
    fr: fr.state || "FRESH", last: fr.lastBar || null,
    pool,
    gate: role === "EXPLORE_HIGHLIGHT" && thesis.qualityGates ? (thesis.qualityGates.failed || []) : [],
    ctx: ctx ? { trend: (ctx.trend && ctx.trend.state) || null, rs: ctx.rs && num(ctx.rs.rank) !== null && ctx.rs.state !== "UNAVAILABLE" ? round(ctx.rs.rank, 3) : null, ms: ctx.structure && num(ctx.structure.vote) !== null ? round(ctx.structure.vote, 2) : null } : null,
    agree: contextAgreement(thesis.direction, ctx),
    chg: change ? { k: change.kind, d: change.d } : null
  };
}

/** Anzeigereihenfolge: Rolle, bestaetigt vor entwickelnd, Rang im Pool, Kontext, Kuerzel. Kein Punktwert, keine Projektionsgroesse. */
export function compareCards(a, b) {
  return ROLE_ORDER[a.role] - ROLE_ORDER[b.role]
    || (a.st === "CONFIRMED" ? 0 : 1) - (b.st === "CONFIRMED" ? 0 : 1)
    || (a.pool ? a.pool.pos / a.pool.size : 2) - (b.pool ? b.pool.pos / b.pool.size : 2)
    || b.agree - a.agree
    || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

function compareRecent(a, b) {
  return (a.chg.d < b.chg.d ? 1 : a.chg.d > b.chg.d ? -1 : 0) || RECENT_PRIORITY[a.chg.k] - RECENT_PRIORITY[b.chg.k] || compareCards(a, b);
}

/** Praesentationsreihenfolge der Premium-Reihen (deterministisch, erklaerbar, ohne Punktwert und ohne Projektionsgroesse):
    1 bestaetigt vor im Aufbau, 2 mehr Kontext in Thesenrichtung (Trend und Marktstruktur: 0-2), 3 besserer Rang im Kandidatenpool
    (Highlights und Motiv-Alternativen; ohne Rang zuletzt), 4 staerkere Relative Staerke (26 Wochen), 5 Kuerzel. Kein neuer Score:
    jeder Schritt ist ein Feld, das das Produkt schon fuehrt. */
export function compareFlagship(a, b) {
  const rank = (c) => (c.pool ? c.pool.pos / c.pool.size : 2);
  const rs = (c) => (c.ctx && typeof c.ctx.rs === "number" ? c.ctx.rs : -1);
  return (a.st === "CONFIRMED" ? 0 : 1) - (b.st === "CONFIRMED" ? 0 : 1)
    || b.agree - a.agree
    || rank(a) - rank(b)
    || rs(b) - rs(a)
    || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** Trend in Thesenrichtung (Dow-Trend des Produkts). */
export const trendAligned = (c) => !!(c.ctx && ((c.dir === "UP" && c.ctx.trend === "POSITIVE") || (c.dir === "DOWN" && c.ctx.trend === "NEGATIVE")));
export const UPSIDE_MIN = 2;   // Obergrenze der erweiterten (sonst extremen, sonst Basis-)Stufe in Bruchteilen des Kurses: +200 %
const bigSpan = (c) => { const t = c.tiers.ext || c.tiers.xtr || c.tiers.base; return t ? t[1] : 0; };
export const RS_STRONG = 0.8;  // "Top 20 %" der Relativen Staerke: die Schwelle, die das Produkt selbst als TOP20 fuehrt

/** Reihen in Anzeigereihenfolge. Titel und Regel sind Teil des Vertrags (die Seite erfindet nichts); nur Reihen mit mindestens MIN_ROW Karten.
    kind: "flagship" (gross dargestellt), "primary", "secondary" (zurueckhaltend). cap = Karten auf der Startseite; ids = ALLE Karten der Reihe in Reihenfolge. */
export const ROW_DEFS = [
  { id: "wave3", kind: "flagship", cap: 12, title: "Top Welle 3", rule: "Lesarten mit laufender Welle 3 · frische Daten · bestätigt vor im Aufbau, dann Kontext, Rang und Relative Stärke – nie nach Projektionsgröße", pick: (c) => c.wave === "3" && c.fr === "FRESH", sort: compareFlagship },
  { id: "confirmed", kind: "primary", cap: ROW_CAP, title: "Neu bestätigt", rule: "Lesarten, die in den letzten " + RECENT_DAYS + " Tagen den Status „Bestätigt“ erreicht haben", pick: (c) => !!c.chg && c.chg.k === "CONFIRMED", sort: compareRecent },
  { id: "recent", kind: "primary", cap: ROW_CAP, title: "Neu und verändert", rule: "Neue, überarbeitete und in der Rolle gewechselte Lesarten sowie erreichte Zonen der letzten " + RECENT_DAYS + " Tage", pick: (c) => !!c.chg && c.chg.k !== "CONFIRMED", sort: compareRecent },
  { id: "trend", kind: "primary", cap: 12, title: "Im Einklang mit dem Trend", rule: "Der übergeordnete Trend läuft in Richtung der Lesart", pick: (c) => c.fr === "FRESH" && trendAligned(c), sort: compareFlagship },
  { id: "strength", kind: "primary", cap: 12, title: "Starke Relative Stärke", rule: "Aufwärtslesarten von Aktien im obersten Fünftel der 26-Wochen-Relativen-Stärke", pick: (c) => c.fr === "FRESH" && c.dir === "UP" && !!c.ctx && typeof c.ctx.rs === "number" && c.ctx.rs >= RS_STRONG, sort: compareFlagship },
  { id: "bullHighlights", kind: "primary", cap: 12, title: "Aufwärts-Highlights", rule: "Explore Highlights mit Aufwärtsrichtung", pick: (c) => c.role === "EXPLORE_HIGHLIGHT" && c.dir === "UP", sort: compareFlagship },
  { id: "bearHighlights", kind: "primary", cap: 12, title: "Abwärts-Highlights", rule: "Explore Highlights mit Abwärtsrichtung", pick: (c) => c.role === "EXPLORE_HIGHLIGHT" && c.dir === "DOWN", sort: compareFlagship },
  { id: "wave5", kind: "primary", cap: ROW_CAP, title: "Welle 5", rule: "Lesarten, in denen eine Welle 5 laufen könnte", pick: (c) => c.wave === "5" },
  { id: "waveC", kind: "primary", cap: 12, title: "Welle C", rule: "Lesarten, in denen eine Welle C laufen könnte", pick: (c) => c.wave === "C", sort: compareFlagship },
  { id: "engine", kind: "primary", cap: 12, title: "Bevorzugte Lesart der Engine", rule: "Primäre Lesart und reguläre Alternative", pick: (c) => c.role === "PRIMARY" || c.role === "ALTERNATIVE" || c.role === "HIGH_UPSIDE", sort: compareFlagship },
  { id: "span", kind: "secondary", cap: 12, title: "Große Projektionsspanne", rule: "Aufwärtslesarten mit frischen Daten, deren erweiterte Zone mindestens +" + Math.round(UPSIDE_MIN * 100) + " % reicht. Rechnerische Spannen, keine Erwartung; die Reihenfolge richtet sich nicht nach der Größe.", pick: (c) => c.fr === "FRESH" && c.dir === "UP" && bigSpan(c) >= UPSIDE_MIN, sort: compareFlagship }
];

/** Alle Karten eines Shard-Dokuments (ein Titel). Projektion Woche vor Tag, gleiche These nur einmal. */
export function cardsOfDocument(symbol, doc, names) {
  if (!doc || doc.withheld) return [];
  const fr = doc.freshness || {};
  if (!VISIBLE_FRESHNESS.has(fr.state || "FRESH")) return [];
  const entry = names.get(symbol);
  /* Wertpapierart und Identitaet aus der Universumsliste: nur Stammaktien (keine Vorzugsaktien, ETFs, Anleihen); Titel mit
     Identitaetskonflikt (Kennzeichen ic) zeigt die Aktienseite mit Hinweis, die Startseite zeigt sie nicht. */
  if (!entry || entry.t !== "COMMON_STOCK" || entry.ic) return [];
  /* Elliott-Neustart (Owner 22.11.2026): keine Pennystocks auf der Startseite (Schluss der Analyse unter MIN_PRICE). */
  const px = doc.price && num(doc.price.close);
  if (px !== null && px < MIN_PRICE) return [];
  const out = [], seen = new Set();
  let ordinal = 0;
  for (const proj of [doc.projectionWeekly, doc.projection]) {
    if (!proj || proj.exploreWithheld === true && !proj.consumerVisible && !proj.motiveAlternative) continue;
    for (const [role, thesis] of displayedTheses(proj)) {
      if (!thesis || !thesis.zones || !thesis.key || seen.has(thesis.key) || !STATUS_OK.has(thesis.status)) continue;
      seen.add(thesis.key);
      if (!Object.keys(liveTiers(thesis)).length) continue;      // alle Zonen durchlaufen oder gegenlaeufig: keine Entdeckung
      out.push(cardOf({ symbol, name: entry.n || symbol, currency: entry.u, role, thesis, proj, doc, ordinal: ordinal++, region: entry }));
    }
  }
  return out;
}

/** Anwendbarkeit der Wellenzaehlung (Feld elliottApplicable des Wellen-Index): wie viele Titel des Produktuniversums die Engine heute als
    zaehlbar einstuft (HIGH, MODERATE) und genau diese Titel. Reine Auswahl aus dem Index, keine neue Einstufung. Reihenfolge: gut anwendbar
    vor anwendbar, klare Zaehlung vor unklarer, geringe Gefahr einer Neuzaehlung vor hoher, dann Kuerzel (kein Kurs, keine Projektion). */
export const APPLICABLE = new Set(["HIGH", "MODERATE"]);
const LEVEL = { HIGH: 0, MODERATE: 1, MEDIUM: 1, LOW: 2 };
const lvl = (x) => (x in LEVEL ? LEVEL[x] : 3);
function listable(r, names) {
  const e = names && names.size ? names.get(r.t) : null;
  if (names && names.size && (!e || e.t !== "COMMON_STOCK" || e.ic)) return false;
  return num(r.close) !== null && r.close >= MIN_PRICE;
}
/** Richtung und Ungueltig-Marke einer Zeile aus der Zaehlung selbst (elliott/engine/plan.js, Owner 23.11.2026: dieselbe Quelle wie das
    Elliott-Bild der Aktie), nicht aus dem Szenario-Modell (Indexfelder direction, invalidation). plans: Map Kennung -> planOf(Dokument);
    ohne Plan bleiben Richtung und Marke offen. */
export function countOf(plan) {
  const inv = plan && plan.invalidation;
  return { dir: plan && plan.dir === "UP" ? "BULLISH" : plan && plan.dir === "DOWN" ? "BEARISH" : null, inv: inv ? num(inv.price) : null, side: inv ? inv.direction || null : null };
}
export function applicableOf(rows, names, plans) {
  const pick = (rows || []).filter((r) => r && APPLICABLE.has(r.elliottApplicable) && listable(r, names));
  pick.sort((a, b) => lvl(a.elliottApplicable) - lvl(b.elliottApplicable) || lvl(a.elliottClarity) - lvl(b.elliottClarity)
    || lvl(a.relabelRisk) - lvl(b.relabelRisk) || (a.t < b.t ? -1 : a.t > b.t ? 1 : 0));
  return {
    n: (rows || []).length,
    counted: (rows || []).filter((r) => r && r.elliott).length,
    count: pick.length,
    high: pick.filter((r) => r.elliottApplicable === "HIGH").length,
    asOf: pick.reduce((m, r) => (r.asOf && (!m || r.asOf > m) ? r.asOf : m), null),
    ...regionCounts(rows, names),
    rows: pick.map((r) => {
      const e = names && names.get(r.t);
      return { t: r.t, n: (e && e.n) || r.t, cur: (e && e.u) || null, ...regionOf(e), tf: r.tf || null, asOf: r.asOf || null, close: num(r.close),
        el: r.elliott || null, st: r.structure || null, ...countOf(plans && plans.get(r.t)),
        app: r.elliottApplicable, cl: r.elliottClarity || null, rr: r.relabelRisk || null };
    })
  };
}

/** Bestand je Region fuer den optionalen Regionsfilter der Seite (Owner 21.12.2026): Anzahl Zeilen und Zeilen mit Lesart fuer Europa (EU)
    und Deutschland (DE); USA ist der Rest. Ohne europaeische Zeilen entfaellt das Feld (US-Index unveraendert). */
function regionCounts(rows, names) {
  const of = (pred) => { const xs = (rows || []).filter((r) => r && pred(names && names.get(r.t))); return { n: xs.length, counted: xs.filter((r) => r.elliott).length }; };
  const eu = of((e) => !!(e && e.rg === "EU"));
  return eu.n ? { regions: { EU: eu, DE: of((e) => !!(e && e.rg === "EU" && e.co === "DE")) } } : {};
}

/** Wochen-Radar (Owner 23.11.2026): Titel, deren Kurs in der Einstiegszone der Zählung von oben liegt (Indexzeile td, Rollen wie
    elliott/bigpicture.js#plan). Reihenfolge: Setup-Score in Richtung des Kursziels zuerst, dann Rückenwind, dann Abstand zum Kursziel. Nur Stammaktien ab 5 $. */
export function radarOf(rows, names, markets) {
  const pick = [];
  const add = (r, n, kind, e) => {
    const td = r && r.td; if (!td || !td.e || !td.t1 || num(r.close) === null) return;
    if (!(r.close >= td.e.lo && r.close <= td.e.hi)) return;
    const up = td.t1.dir === "UP", near = up ? td.t1.lo : td.t1.hi, dist = near / r.close - 1;
    pick.push({ t: r.t, n, kind, close: num(r.close), cur: td.cur, e: [td.e.lo, td.e.hi], ew: td.e.l, t1: [td.t1.lo, td.t1.hi], tw: td.t1.l, dir: td.t1.dir,
      dist: Math.round(dist * 1000) / 1000, inv: td.inv, rw: td.rw || null, rwOk: td.rw === td.t1.dir,
      sc: td.sc ? td.sc[0] : null, scOk: !!(td.sc && (td.t1.dir === "UP" ? td.sc[0] >= 65 : td.sc[0] <= 35)), ...(e && e.rg ? { ccy: e.u, ...regionOf(e) } : {}) });
  };
  for (const r of rows || []) { if (!listable(r, names)) continue; const e = names && names.get(r.t); add(r, (e && e.n) || r.t, "stock", e); }
  for (const r of (markets && markets.rows) || []) if (!r.withheld) add(r, r.n || r.t, "market");
  /* Setup-Score in Richtung des Kursziels zuerst (je weiter von 50, desto weiter vorn), dann Rückenwind, dann Abstand zum Ziel */
  const str = (r) => (r.sc === null ? 0 : (r.dir === "UP" ? r.sc - 50 : 50 - r.sc));
  pick.sort((a, b) => (b.scOk - a.scOk) || str(b) - str(a) || (b.rwOk - a.rwOk) || Math.abs(b.dist) - Math.abs(a.dist) || (a.t < b.t ? -1 : 1));
  const eu = pick.filter((r) => r.rg === "EU");
  return { count: pick.length, ...(eu.length ? { regions: { US: pick.filter((r) => r.kind === "stock" && !r.rg).length, EU: eu.length, DE: eu.filter((r) => r.co === "DE").length } } : {}), rows: pick.slice(0, 60) };
}
/** Elliott-Alarme der letzten Läufe (v3/elliott-events.json und Leitmärkte), neueste zuerst, höchstens 40. */
export function eventsOf(doc, marketsDoc, names) {
  const ev = [].concat((doc && doc.events) || [], ((marketsDoc && marketsDoc.events) || []).map((e) => ({ ...e, market: true })));
  return ev.filter((e) => e.market || !names || !names.size || names.has(e.t)).map((e) => ({ ...e, n: e.market ? ((marketsDoc.rows || []).find((r) => r.t === e.t) || {}).n || e.t : ((names && names.get(e.t)) || {}).n || e.t }))
    .sort((a, b) => (a.asOf < b.asOf ? 1 : a.asOf > b.asOf ? -1 : a.t < b.t ? -1 : 1)).slice(0, 40);
}

/** Klarheit A–D aus den Einstufungen der Engine (gleiche Regel wie quant/app/page-chartbild.js#ewGrade). */
export function gradeOf(applicable, clarity) {
  const lv = applicable || "LOW";
  return lv === "HIGH" && clarity === "HIGH" ? "A" : lv === "HIGH" || (lv === "MODERATE" && clarity === "HIGH") ? "B" : lv === "MODERATE" ? "C" : "D";
}
/** Leitmaerkte (Elliott-Neustart Schritt 2): Zeilen aus v3/markets/index.json, Reihenfolge der Ablage (ti-markets.mjs#MARKETS).
    Zurueckgehaltene Maerkte (veraltete Reihe) stehen nicht auf der Startseite. */
export function marketsOf(doc, plans) {
  if (!doc || !Array.isArray(doc.rows)) return null;
  const rows = doc.rows.filter((r) => r && !r.withheld && r.elliott).map((r) => ({ t: r.t, n: r.n || r.t, via: r.via || null, group: r.group || null, tf: r.tf || null, asOf: r.asOf || null,
    close: num(r.close), el: r.elliott, st: r.structure || null, ...countOf(plans && plans.get(r.t)), app: r.elliottApplicable || null, cl: r.elliottClarity || null,
    grade: gradeOf(r.elliottApplicable, r.elliottClarity), fr: r.fr ? r.fr.st : null }));
  return { version: doc.version || null, rows };
}

/** Prognose-Tagebuch (Elliott-Neustart Schritt 4): Bestand der Elliott-Registry (eingefrorene Lesarten, Hash-Kette) und Abrechnungstermine je
    Horizont. Ergebniszahlen nur mit Owner-Freigabe (elliott/config/bilanz.json, ergebnisseOeffentlich) – sie sind eine Aussage ueber Performance. */
const H_ORDER = ["3M", "6M", "12M", "24M", "36M"];
export function bilanzOf({ report, head, since, config }) {
  if (!report || !head) return null;
  const by = {};
  for (const [k, v] of Object.entries(report.pending || {})) {
    const h = k.split("|").pop(); if (!H_ORDER.includes(h)) continue;
    const x = by[h] || (by[h] = { h, pending: 0, firstEvaluableWeek: null });
    x.pending += v.events || 0;
    if (v.firstEvaluableWeek && (!x.firstEvaluableWeek || v.firstEvaluableWeek < x.firstEvaluableWeek)) x.firstEvaluableWeek = v.firstEvaluableWeek;
  }
  const evaluated = Object.keys(report.horizons || {}).length, open = !!(config && config.ergebnisseOeffentlich === true);
  return { since: since || null, asOfCompletedWeek: report.asOfCompletedWeek || null, events: report.events || 0, revisions: report.revisions || 0,
    head: { seq: head.seq, hash: head.hash }, horizons: H_ORDER.filter((h) => by[h]).map((h) => by[h]), evaluatedGroups: evaluated,
    resultsPublic: open, results: open ? report.horizons || {} : null };
}

/** Index aus Karten + Metadaten. Deterministisch: gleiche Eingabe, gleiche Bytes. */
export function assembleHome({ cards, meta, indexGeneratedAt, dataAsOf, applicable, markets, bilanz, radar, events }) {
  const sorted = cards.slice().sort(compareCards);
  const rows = [];
  const filters = { wave: {}, dir: {}, st: {}, role: {} };
  for (const c of sorted) {
    if (c.wave) filters.wave[c.wave] = (filters.wave[c.wave] || 0) + 1;
    filters.dir[c.dir] = (filters.dir[c.dir] || 0) + 1;
    filters.st[c.st] = (filters.st[c.st] || 0) + 1;
    filters.role[c.role] = (filters.role[c.role] || 0) + 1;
  }
  for (const def of ROW_DEFS) {
    const all = sorted.filter(def.pick);
    if (all.length < MIN_ROW) continue;
    const ordered = def.sort ? all.slice().sort(def.sort) : all;
    rows.push({ id: def.id, kind: def.kind, title: def.title, rule: def.rule, cap: def.cap, total: all.length, ids: ordered.map((c) => c.id) });
  }
  const symbols = new Set(sorted.map((c) => c.t));
  const proj = (meta && meta.projection) || {};
  return {
    schemaVersion: HOME_SCHEMA,
    version: HOME_VERSION,
    source: { api: meta && meta.schemaVersion || null, bundle: meta && meta.bundle || null, elliott: meta && meta.elliott && meta.elliott.engine || null, projection: proj.version || null,
      freshness: "data-freshness-1.0.0", indexGeneratedAt: indexGeneratedAt || null },
    dataAsOf: dataAsOf || null,
    summary: {
      theses: sorted.length, securities: symbols.size,
      bullish: filters.dir.UP || 0, bearish: filters.dir.DOWN || 0,
      confirmed: filters.st.CONFIRMED || 0, developing: filters.st.DEVELOPING || 0,
      wave3: filters.wave["3"] || 0, wave5: filters.wave["5"] || 0, waveC: filters.wave.C || 0,
      highlights: sorted.filter((c) => c.role === "EXPLORE_HIGHLIGHT").length, newlyConfirmed: sorted.filter((c) => c.chg && c.chg.k === "CONFIRMED").length,
      delayed: sorted.filter((c) => c.fr === "DELAYED").length, recent: sorted.filter((c) => c.chg).length
    },
    applicable: applicable || null,
    markets: markets || null,
    bilanz: bilanz || null,
    radar: radar || null,
    events: events || null,
    filters,
    rows,
    cards: sorted
  };
}

const readJson = (p) => JSON.parse(readFileSync(p, "utf8"));
const readGz = (p) => JSON.parse(gunzipSync(readFileSync(p)).toString("utf8"));

/** Namen und Waehrung aus der Universumsliste (nur Anzeige). Map Ticker -> {n, u}. */
export function loadNames(root) {
  const m = new Map(), f = join(root, "quant/data/product/universe-list-v1.json.gz");
  if (!existsSync(f)) return m;
  for (const e of readGz(f).entries || []) if (e && e.s) m.set(e.s, { n: e.n || e.s, u: e.u || null, t: e.t || null, ic: e.ic || null });
  return m;
}

/** Europaeische Aktien (Owner 21.12.2026): ein europaeischer Titel ist eine Aktie wie jede neu aufgenommene US-Aktie. Startseite, Liste
    „Zählbar heute“ und Radar mischen alle Regionen; die Zeilen tragen nur ein Regionskennzeichen (rg „EU“, co Land) fuer den optionalen
    Regionsfilter der Seite. Quelle: der veroeffentlichte Europa-Index der Analyse (v3/europe/index.json, Kurse bereits in Euro) und
    dessen Dokumente in Shard-Form (v3/europe/<securityId>.json.gz). US-Zeilen bleiben ohne Kennzeichen. */
export const COUNTRY_OF_MIC = { XETR: "DE", XFRA: "DE", XPAR: "FR", XAMS: "NL", XCSE: "DK", XWBO: "AT", XSWX: "CH", XMIL: "IT", XBRU: "BE", XLON: "GB", XMAD: "ES", XLIS: "PT", XHEL: "FI", XOSL: "NO", XDUB: "IE" };
export function regionOf(e) { return e && e.rg ? { rg: e.rg, co: e.co || null, d: e.d || null } : {}; }
export function europeNames(euIndex) {
  const m = new Map();
  for (const r of (euIndex && euIndex.rows) || []) if (r && r.t) m.set(r.t, { n: r.n || r.d || r.t, u: "€", t: "COMMON_STOCK", ic: null, rg: "EU", co: COUNTRY_OF_MIC[r.mic] || null, d: r.d || null });
  return m;
}

/** Baut den Index aus einem Verzeichnis veroeffentlichter TI-Daten. */
export function buildHomeFromDir(root, dir = join(root, "quant/data/technical-intelligence/v3")) {
  const meta = readJson(join(dir, "meta.json"));
  const index = readGz(join(dir, "index.json.gz"));
  const names = loadNames(root);
  const euf = join(dir, "europe", "index.json"), euIndex = existsSync(euf) ? readJson(euf) : null, euNames = europeNames(euIndex);
  for (const [k, v] of euNames) if (!names.has(k)) names.set(k, v);
  const rows = index.rows.concat(((euIndex && euIndex.rows) || []).filter((r) => r && euNames.has(r.t)));
  const product = new Set(index.rows.map((r) => r.t));     // Produktuniversum des Builds (ausgeschlossene Papiere haben keine Zeile)
  const cards = [], plans = new Map(), marketPlans = new Map();
  let dataAsOf = null;
  for (const f of readdirSync(join(dir, "shards")).filter((x) => x.endsWith(".json.gz")).sort()) {
    const instruments = readGz(join(dir, "shards", f)).instruments || {};
    for (const symbol of Object.keys(instruments).sort()) {
      if (!product.has(symbol)) continue;
      const doc = instruments[symbol];
      if (doc && doc.asOf && (!dataAsOf || doc.asOf > dataAsOf)) dataAsOf = doc.asOf;
      plans.set(symbol, planOf(doc));
      cards.push(...cardsOfDocument(symbol, doc, names));
    }
  }
  for (const id of [...euNames.keys()].sort()) {
    const f = join(dir, "europe", id + ".json.gz");
    if (!existsSync(f)) continue;
    const doc = (readGz(f).instruments || {})[id];
    if (doc && doc.asOf && (!dataAsOf || doc.asOf > dataAsOf)) dataAsOf = doc.asOf;
    plans.set(id, planOf(doc));
    cards.push(...cardsOfDocument(id, doc, names));
  }
  const mf = join(dir, "markets", "index.json");
  const reg = join(root, "quant/data/technical-intelligence/elliott-registry"), rf = join(reg, "reports", "latest.json"), hf = join(reg, "HEAD.json"), lf = join(reg, "ledger.jsonl");
  let since = null;
  if (existsSync(lf)) { const first = readFileSync(lf, "utf8").split("\n", 1)[0]; try { since = JSON.parse(first).week || null; } catch { since = null; } }
  const cf = join(root, "elliott/config/bilanz.json");
  const bilanz = existsSync(rf) && existsSync(hf) ? bilanzOf({ report: readJson(rf), head: readJson(hf), since, config: existsSync(cf) ? readJson(cf) : null }) : null;
  const mdoc = existsSync(mf) ? readJson(mf) : null, ef = join(dir, "elliott-events.json");
  for (const r of (mdoc && mdoc.rows) || []) {
    const f = join(dir, "markets", r.t + ".json.gz");
    if (existsSync(f)) marketPlans.set(r.t, planOf((readGz(f).instruments || {})[r.t]));
  }
  return assembleHome({ cards, meta, indexGeneratedAt: index.generatedAt, dataAsOf, applicable: applicableOf(rows, names, plans), markets: mdoc ? marketsOf(mdoc, marketPlans) : null, bilanz,
    radar: radarOf(rows, names, mdoc), events: eventsOf(existsSync(ef) ? readJson(ef) : null, mdoc, names) });
}
