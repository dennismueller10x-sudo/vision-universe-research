/* Vision Universe — ask/tests/ask-engine.test.mjs
   Die Auswertung laeuft auf einem kleinen Universum aus Pappe, aber mit
   der echten Screener-Engine und der echten Uebersetzung. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { translate } from "../../workers/vu-ask/src/translate.mjs";

const require = createRequire(import.meta.url);
const Engine = require("../../screener/engine/engine.js");
const Ask = require("../engine.js");

const N = 4;
const col = (vals) => vals;
function artifact() {
  const cols = { s: ["AAA", "BBB", "CCC", "DDD"], n: ["Alpha", "Beta", "Gamma", "Delta"], co: Array(N).fill("US"), ipo: Array(N).fill("2000-01-01"),
    mcap: col([5e8, 1.5e9, 5e9, 4e8]), newHigh: col([true, true, true, false]), fQuality: col([60, 40, 70, 80]), fcfGrowth: col([0.3, null, 0.1, 0.2]), price: col([10, 20, 30, 40]) };
  return { schema: "vu-screener-universe-1.0.0", cols, dict: {} };
}
const ds = Engine.createDataset(artifact());

function screen(mode, extra = {}) {
  return translate({ kind: "screen", understood: "", tickers: [], show: ["qualityFactor"], sort: { field: "marketCap", dir: "desc" }, limit: 25, missing: [], notes: [],
    filters: [{ field: "newHigh52w", op: "is", value: null, value2: null, values: [], flag: true },
      { field: "marketCap", op: "between", value: 3e8, value2: 2e9, values: [], flag: null }],
    supertrader: mode ? { strategy: "MINERVINI_VCP", mode } : { strategy: "NONE", mode: "none" }, ...extra });
}

const complete = { asOf: "2026-09-28", strategies: { MINERVINI_VCP: { open: [], scanner: { top: [{ symbol: "BBB", stage: "WATCH" }], symbols: ["BBB", "CCC"] } } } };
const partial = { asOf: "2026-09-28", strategies: { MINERVINI_VCP: { open: [], scanner: { top: [{ symbol: "BBB", stage: "WATCH" }] } } } };

test("Filter der Frage laufen durch die Screener-Engine", () => {
  const res = Ask.runScreen(ds, screen(null), null);
  assert.deepEqual(res.rows.map((r) => r.symbol), ["BBB", "AAA"]);
  assert.deepEqual(res.columns, ["marketCap", "newHigh52w", "qualityFactor"]);
  assert.equal(res.rows[0].values.qualityFactor, 40);
});

test("Supertrader 'require' behaelt nur Titel, die die Strategie erfuellen", () => {
  const res = Ask.runScreen(ds, screen("require"), complete);
  assert.deepEqual(res.rows.map((r) => [r.symbol, r.strategy.label]), [["BBB", "Beobachten"]]);
  assert.equal(res.total, 2);
  assert.equal(res.matched, 1);
  assert.equal(res.note, null);
});

test("Unvollstaendige Signaldatei: fehlend heisst 'nicht geprueft', nicht 'nein'", () => {
  const res = Ask.runScreen(ds, screen("show"), partial);
  assert.deepEqual(res.rows.map((r) => [r.symbol, r.strategy.pass, r.strategy.label]), [["BBB", true, "Beobachten"], ["AAA", null, "nicht geprüft"]]);
  assert.match(res.note, /Top 60/);
  const full = Ask.runScreen(ds, screen("show"), complete);
  assert.deepEqual(full.rows.map((r) => r.strategy.label), ["Beobachten", "erfüllt nicht"]);
});

test("Einzelfrage: Werte je Ticker, unbekannte Ticker ehrlich benannt", () => {
  const r = translate({ kind: "stock", understood: "", filters: [], tickers: ["AAA", "ZZZ"], show: ["fcfGrowth"], supertrader: { strategy: "NONE", mode: "none" },
    sort: { field: "none", dir: "desc" }, limit: 25, missing: [], notes: [] });
  const res = Ask.runStock(ds, r, null);
  assert.deepEqual(res.stocks.map((s) => [s.symbol, s.found, s.values && s.values.fcfGrowth]), [["AAA", true, 0.3], ["ZZZ", false, undefined]]);
});

test("Link in den Screener traegt genau die Filter", () => {
  const url = Ask.screenerUrl(screen(null));
  assert.ok(url.startsWith("/screener/?"));
  assert.match(decodeURIComponent(url), /f=newHigh52w:is:1/);
  assert.match(decodeURIComponent(url), /f=marketCap:between:300000000:2000000000/);
});

/* Chartbild-Werkzeug: Zeilen wie im echten index.json.gz (vu-ti-api-3), gekuerzt */
/* Die Engine misst die Aktualitaet am heutigen Datum (engine.js, latestAsOf). Feste Daten veralten mit der Zeit und
   machten den Test datumsabhaengig rot; AAA und BBB tragen deshalb einen Stand von vor drei Tagen, CCC bleibt alt. */
const RECENT = new Date(Date.now() - 3 * 864e5).toISOString().slice(0, 10);
const TI_INDEX = { schemaVersion: "vu-ti-api-3.0.0", methodologyKey: JSON.stringify({ elliott: "elliott-3.2.1" }), rows: [
  { t: "AAA", tf: "1W", asOf: RECENT, close: 166.68, outlook: "BULLISH", structure: "CORRECTION_IN_UPTREND", confidence: "LOW", template: "CONTINUATION", status: "EXTENDED", direction: "BULLISH",
    entry: [148.5, 154.5], invalidation: 145, t1: [171, 175], rr: 3.27, elliott: "WXY:Y", elliottApplicable: "LOW", evidence: "NOT_ESTABLISHED", empirical: { n: 22127, hit: 0.3989, base: 0.404 },
    alerts: { levels: { entryLow: 148.5, entryHigh: 154.5, invalidation: 145, confirmation: 159, target1: [171, 175] } } },
  { t: "BBB", tf: "1W", asOf: RECENT, close: 2.44, outlook: "BEARISH", structure: "DOWNTREND_ADVANCING", confidence: "HIGH", direction: "BEARISH",
    entry: [1.9, 3], invalidation: 4.6, t1: [-2695.2, -2694.56], elliott: "WXY:done", elliottApplicable: "HIGH", evidence: "EXPERIMENTAL",
    alerts: { levels: { confirmation: 949.73 } } },
  { t: "CCC", tf: "1W", asOf: "2024-10-11", close: 10, outlook: "NEUTRAL", structure: "SIDEWAYS_RANGE", elliottApplicable: null }
] };
const TI_META = { elliott: { status: "EXPERIMENTAL_STRUCTURE_MODEL", confluenceWeight: 0 } };

test("Chartbild-Werkzeug: strukturierte Lage, Elliott-Enthaltung, kein Freitext und keine Quoten", () => {
  const r = translate({ kind: "stock", understood: "", filters: [], tickers: ["AAA", "BBB", "CCC", "ZZZ"], show: [], supertrader: { strategy: "NONE", mode: "none" }, chartbild: true,
    sort: { field: "none", dir: "desc" }, limit: 25, missing: [], notes: [] });
  assert.equal(r.chartbild, true);
  const res = Ask.runChartbild(TI_INDEX, TI_META, r);
  assert.equal(res.tool, "getChartbildLage");
  const [a, b, c, z] = res.stocks;
  assert.deepEqual([a.outlook, a.structure.label], [{ value: "BULLISH", label: "Aufwärts" }, "Rücksetzer im Aufwärtstrend"]);
  assert.deepEqual([a.primaryScenario.entryZone, a.primaryScenario.invalidation, a.primaryScenario.confirmation, a.primaryScenario.target1], [[148.5, 154.5], 145, 159, [171, 175]]);
  // Elliott: enthaelt sich bei LOW, nennt die Zaehlung nur bei HIGH/MODERATE - immer experimentell
  assert.deepEqual([a.elliott.abstained, a.elliott.count, a.elliott.expertValidated, a.elliott.confluenceWeight, a.elliott.engine], [true, null, false, 0, "elliott-3.2.1"]);
  assert.deepEqual([b.elliott.abstained, b.elliott.count, b.elliott.status], [false, "WXY:done", "EXPERIMENTAL"]);
  // Unplausible Niveaus werden zurueckgehalten, nicht gezeigt
  assert.equal(b.primaryScenario.target1, null); assert.equal(b.primaryScenario.confirmation, null);
  assert.deepEqual(b.primaryScenario.withheld, ["confirmation", "target1"]);
  assert.equal(c.stale, true); assert.equal(a.stale, false);
  assert.deepEqual([z.found, z.reason], [false, "NOT_COVERED"]);
  for (const x of res.stocks) {
    assert.match(x.disclaimer, /keine Prognose/); assert.match(x.disclaimer, /keine Anlageberatung/);
    assert.equal(x.status.isProbability, false); assert.equal(x.status.isAdvice, false);
    const json = JSON.stringify(x);
    assert.ok(!/"hit"|"base"|"rr"|empirical/.test(json), "keine Trefferquoten im Werkzeug");
  }
  const said = res.stocks.map(Ask.chartbildSentence).join(" ");
  assert.match(said, /AAA: Ausblick Aufwärts, Rücksetzer im Aufwärtstrend\. Hauptszenario mit Zone 148,50.\$ bis 154,50.\$; es gilt, solange 145,00.\$ nicht per Schlusskurs unterschritten wird\. Elliott: keine belastbare Zählung\./);
  assert.match(said, /BBB: .*überschritten.*Elliott \(experimentell\): Strukturklarheit hoch\./);
  assert.match(said, /ZZZ: Für diesen Titel liegt kein Chartbild vor\./);
  assert.doesNotMatch(said, /kaufen|verkaufen|Kaufsignal|Verkaufssignal|wird steigen|wird fallen|%/i);
});

/* ------------------------------------- Fehler sichtbar machen (Strang P) */

test("Jede Ablehnung bekommt Titel und Satz, nie eine leere Meldung", () => {
  const cases = [
    [0, null, "NETWORK"], [-1, null, "TIMEOUT"], [403, { ok: false, reason: "ORIGIN_NOT_ALLOWED" }, "ORIGIN_NOT_ALLOWED"],
    [429, { ok: false, reason: "CREDIT_EXHAUSTED", message: "Das Kontingent ist aufgebraucht." }, "CREDIT_EXHAUSTED"],
    [502, { ok: false, reason: "UPSTREAM", code: "UPSTREAM_authentication_error" }, "UPSTREAM"],
    [500, { ok: false, reason: "INTERNAL" }, "INTERNAL"], [530, null, "HTTP_530"],
  ];
  for (const [status, body, code] of cases) {
    const f = Ask.failure(status, body);
    assert.equal(f.code, code);
    assert.ok(f.title.length > 3 && f.text.length > 10, code);
  }
  assert.equal(Ask.failure(429, { reason: "CREDIT_EXHAUSTED", message: "Das Kontingent ist aufgebraucht." }).text, "Das Kontingent ist aufgebraucht.");
});

test("/ask/ zeigt Fehler ueber VUAskEngine.failure und bricht nach einer Frist ab", async () => {
  const fs = await import("node:fs");
  const src = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(src, /Ask\.failure\(/);
  assert.match(src, /AbortController/);
  assert.doesNotMatch(src, /\.then\(function \(r\) \{ return r\.json\(\); \}\)/);
});

/* ------------------------- Darstellung und Stimme nach Owner-Vorlage (10.11.2026) */

test("Chips sprechen Klartext: Börsenwert 0,3–2 Mrd. $, KGV bis 15, mehr Kasse als Schulden", () => {
  const t = (field, op, value, value2) => Ask.chipText({ field, op, value, value2 }).replace(/ /g, " ");
  assert.equal(t("marketCap", "between", 3e8, 2e9), "Börsenwert 0,3–2 Mrd. $");
  assert.equal(t("pe", "lte", 15), "KGV bis 15");
  assert.equal(t("netCash", "gt", 0), "mehr Kasse als Schulden");
  assert.equal(t("netCash", "lt", 0), "mehr Schulden als Kasse");
  assert.equal(t("marketCap", "gt", 1e10), "Börsenwert über 10 Mrd. $");
  const r = Ask.rules(screen(null));
  assert.ok(r.every((x) => x.kind !== "filter" || x.icon), "jede Regel hat ein Symbol");
});

test("Beträge mit drei Stellen und ohne Umbruch zwischen Zahl und Einheit", () => {
  assert.equal(Ask.money(1.56e9), "1,56 Mrd. $");
  assert.equal(Ask.money(2.03e8), "203 Mio. $");
  assert.equal(Ask.money(-5.31e9), "−5,31 Mrd. $");
  assert.equal(Ask.name("marketCap"), "Börsenwert");
  assert.equal(Ask.name("netCash"), "Kasse netto");
});

test("Vorlesen: Einheiten ausgeschrieben, kurze Sätze, Dezimalzahlen bleiben ganz", () => {
  assert.deepEqual(Ask.speechText("Der Free Cashflow von NVIDIA stieg von 3,8 Mrd. $ im Geschäftsjahr 2023 auf 96,7 Mrd. $ im Geschäftsjahr 2026. Zuletzt +58,9 % zum Vorjahr."),
    ["Der Free Cashflow von NVIDIA stieg von 3,8 Milliarden Dollar im Geschäftsjahr 2023 auf 96,7 Milliarden Dollar im Geschäftsjahr 2026.", "Zuletzt plus 58,9 Prozent zum Vorjahr."]);
  assert.deepEqual(Ask.speechText("Börsenwert 0,3–2 Mrd. $ · KGV ≤ 15"), ["Börsenwert 0,3 bis 2 Milliarden Dollar, K G V bis 15"]);
  assert.equal(Ask.speechText("Eins. Zwei. Drei. Vier. Fünf.", 3).length, 3);
  assert.deepEqual(Ask.speechText(""), []);
});

test("Stimme: neuronale/erweiterte deutsche Stimme vor Kompaktstimme, nie eine fremde Sprache", () => {
  const v = (name, lang = "de-DE", extra = {}) => ({ name, lang, ...extra });
  assert.equal(Ask.pickVoice([v("Anna"), v("Anna (Erweitert)"), v("Samantha", "en-US")]).name, "Anna (Erweitert)");
  assert.equal(Ask.pickVoice([v("Microsoft Hedda - German"), v("Microsoft Katja Online (Natural) - German (Germany)")]).name, "Microsoft Katja Online (Natural) - German (Germany)");
  assert.equal(Ask.pickVoice([v("Google Deutsch"), v("eSpeak German", "de")]).name, "Google Deutsch");
  assert.equal(Ask.pickVoice([v("Samantha", "en-US")]), null);
});

/* ------------------------------------------- Chartbild-Karte (Owner 10.11.2026) */

test("Chartbild: deutsches Datum", () => {
  assert.equal(Ask.dateLong("2026-11-09"), "9. Nov. 2026");
  assert.equal(Ask.dateLong("2026-03-01"), "1. März 2026");
});

test("Chartbild: Preisleiter von unten nach oben, Wortwahl laut WORTWAHL.md", () => {
  const x = { close: 178.67, primaryScenario: { direction: "BULLISH", entryZone: [163.5, 169], invalidation: 150.5, confirmation: 243.37, target1: [187.5, 193] } };
  const lad = Ask.ladder(x);
  assert.deepEqual(lad.items.map((i) => i.kind), ["invalid", "zone", "close", "zone", "confirm"]);
  assert.equal(lad.items[1].main, true, "Zone des Hauptszenarios ist hervorgehoben");
  assert.equal(lad.min, 150.5); assert.equal(lad.max, 243.37);
  const words = JSON.stringify(lad.items);
  for (const bad of ["Zielzone", "Kursziel", "Stopp", "Einstieg", "Kaufzone"]) assert.ok(!words.includes(bad), bad);
  assert.match(words, /Zone laut Methode/); assert.match(words, /Ungültig-Marke laut Methode/);
  assert.equal(lad.items[0].prefix, "Schluss unter ");
  const bear = Ask.ladder({ close: 50, primaryScenario: { direction: "BEARISH", entryZone: [52, 55], invalidation: 60, target1: [40, 42] } });
  assert.equal(bear.items.find((i) => i.kind === "invalid").prefix, "Schluss über ");
  assert.equal(Ask.ladder({ close: 10, primaryScenario: null }), null);
});

test("Chartbild: eine Pflichtzeile aus legal-notices.json (Methode, Regelversion, Stand, Methodik-Link)", async () => {
  const fs = await import("node:fs");
  const notices = JSON.parse(fs.readFileSync(new URL("../../assets/legal-notices.json", import.meta.url), "utf8")).notices;
  const line = Ask.setupLine(notices.setup.text ? { text: notices.setup.text, links: [["Methodik, Quellen und Interessen", "https://x/methodik"]] } : null,
    { method: "Chartbild", version: "vu-ti-api-3.0.0", asOf: "9. Nov. 2026" });
  assert.ok(line.text.startsWith(notices.setup.text.split(/[,:]/)[0]), "Satzanfang wörtlich aus der Hinweisdatei");
  for (const part of ["Chartbild", "Regelversion vu-ti-api-3.0.0", "Stand 9. Nov. 2026", "Zonen laut Methode sind Rechenpunkte"]) assert.ok(line.text.includes(part), part);
  assert.equal(line.link.href, "https://x/methodik");
  const src = fs.readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.ok(!/Zielzone/.test(src), "kein „Zielzone“ in der Atlas-Oberfläche");
});

test('Nicht gefundene Aktien werden genannt, auch wenn eine andere gefunden wurde (Prüfung 25.12.2026)', () => {
  assert.equal(Ask.notFoundText({ stocks: [{ symbol: 'NVDA', found: true }, { symbol: 'XYZQ', found: false }] }), 'XYZQ gehört nicht zum Vision-Universe-Aktienuniversum (US-Börsen).');
  assert.match(Ask.notFoundText({ stocks: [{ symbol: 'A1', found: false }, { symbol: 'B2', found: false }] }), /^A1, B2 gehören/);
  assert.equal(Ask.notFoundText({ stocks: [{ symbol: 'NVDA', found: true }] }), '');
});
