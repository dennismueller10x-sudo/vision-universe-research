// Lueckenfuellung der Europa-Schlusskurse aus Fiscal.ai: Umrechnung, Verweigerungen, Segmente, Fenster.
// Nur synthetische Reihen und der Regelkalender; keine Produktionsdaten, kein Anbieter-Aufruf.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import {
  fiscalBars, sourceGaps, bridgeGap, rebuildSegments, planTitle, marketDayStatus, marketstackMissingShare,
  contractWindow, sameStructure, selectTitles, markdown, RULES,
} from "../europe-close-fill.mjs";
import { displayWindow, micCalendar, fillWindow } from "../../marketstack/europe-discover-refresh.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js");
const hash = (v) => createHash("sha256").update(JSON.stringify(v)).digest("hex");
const ROOT = new URL("../../../", import.meta.url).pathname;

/** Synthetische Reihe auf XETR-Sitzungen; `drop` = fehlende Tage (Quellluecken, also Segmentbruch). */
function series(from, to, drop = new Set(), price = (i) => 100 + i * 0.1) {
  const all = Calendar.sessions("XETR", from, to).map((x) => x.date);
  const points = all.map((d, i) => [d, Number(price(i).toFixed(4))]).filter((p) => !drop.has(p[0]));
  const idx = new Map(all.map((d, i) => [d, i])), segments = [];
  points.forEach((p, i) => { if (!i || idx.get(p[0]) - idx.get(points[i - 1][0]) > 1) segments.push([]); segments.at(-1).push(p); });
  return { all, points, segments };
}
/** Fiscal: bereinigt (Faktor), hat jeden Tag ausser `missing`. */
function fiscalOf(all, price, factor = () => 0.95, missing = new Set()) {
  return new Map(all.filter((d) => !missing.has(d)).map((d, i) => [d, price(all.indexOf(d)) * factor(all.indexOf(d))]));
}
const P = (i) => 100 + i * 0.1;

test("Fiscal-Antwort: Datum und Schluss nur im Speicher, Waehrung gross", () => {
  const f = fiscalBars({ tradingCurrency: "eur", prices: [{ date: "2026-05-04T00:00:00Z", closePrice: 10.5, openPrice: 10 }, { date: "x", closePrice: 1 }, { date: "2026-05-05", close: 0 }] });
  assert.equal(f.currency, "EUR");
  assert.deepEqual([...f.bars], [["2026-05-04", 10.5]]);
});

test("Umrechnung: bereinigter Fiscal-Schluss wird mit dem Marketstack/Fiscal-Verhaeltnis der Nachbartage skaliert", () => {
  const { all, points, segments } = series("2026-03-02", "2026-06-30", new Set(["2026-04-14", "2026-04-15", "2026-04-16"]));
  // Fiscal 5 % unter Marketstack (Dividendenbereinigung), Verhaeltnis ueber die Luecke stabil.
  const fiscal = fiscalOf(all, P);
  const gaps = sourceGaps(points, segments, "XETR");
  assert.equal(gaps.length, 1);
  const r = bridgeGap(gaps[0], { fiscal });
  assert.deepEqual(r.refused, {});
  for (const [d, c] of r.filled) assert.ok(Math.abs(c - P(all.indexOf(d))) < 1e-3, d);
  // Verhaeltnis wandert innerhalb 2 %: geometrisch interpoliert (Mitte = geometrisches Mittel).
  const drift = (i) => (i <= all.indexOf("2026-04-13") ? 0.95 : 0.95 * 1.015);
  const r2 = bridgeGap(gaps[0], { fiscal: fiscalOf(all, P, drift) });
  assert.equal(r2.filled.length, 3);
  const mid = r2.filled[1], i = all.indexOf(mid[0]);
  const rA = P(all.indexOf("2026-04-13")) / (P(all.indexOf("2026-04-13")) * 0.95), rB = P(all.indexOf("2026-04-17")) / (P(all.indexOf("2026-04-17")) * 0.95 * 1.015);
  assert.ok(Math.abs(mid[1] - P(i) * 0.95 * 1.015 * rA * Math.pow(rB / rA, 2 / 4)) < 1e-3, "Fiscal(d) * rA * (rB/rA)^t");
});

test("Verweigerung: Verhaeltnissprung > 2 %, Anker fehlt, zu lange Luecke, kein Quellbruch, Split-Bruch", () => {
  const drop = new Set(["2026-04-14", "2026-04-15"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  const gap = sourceGaps(points, segments, "XETR")[0];
  const jump = (i) => (i <= all.indexOf("2026-04-13") ? 0.95 : 0.95 * 1.03);
  assert.deepEqual(bridgeGap(gap, { fiscal: fiscalOf(all, P, jump) }), { filled: [], refused: { RATIO_JUMP: 2 } });
  assert.deepEqual(bridgeGap(gap, { fiscal: fiscalOf(all, P, undefined, new Set(["2026-04-13"])) }).refused, { ANCHOR_MISSING_IN_FISCAL: 2 });
  assert.deepEqual(bridgeGap({ ...gap, sourceBreak: false }, { fiscal: fiscalOf(all, P) }).refused, { NOT_A_SOURCE_GAP: 2 });
  assert.deepEqual(bridgeGap(gap, { fiscal: fiscalOf(all, P), annotated: new Set([gap.b[0]]) }).refused, { NON_GAP_BREAK: 2 });
  const long = { ...gap, missing: Array.from({ length: RULES.maxGapSessions + 1 }, (_, i) => "d" + i) };
  assert.deepEqual(bridgeGap(long, { fiscal: fiscalOf(all, P) }).refused, { GAP_TOO_LONG: RULES.maxGapSessions + 1 });
});

test("Teilfuellung: Tag ohne Fiscal bleibt Luecke, unplausibler Schritt verweigert die ganze Luecke", () => {
  const drop = new Set(["2026-04-14", "2026-04-15", "2026-04-16"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  const gap = sourceGaps(points, segments, "XETR")[0];
  const r = bridgeGap(gap, { fiscal: fiscalOf(all, P, undefined, new Set(["2026-04-15"])) });
  assert.deepEqual(r.filled.map((p) => p[0]), ["2026-04-14", "2026-04-16"]);
  assert.deepEqual(r.refused, { FISCAL_MISSING_DAY: 1 });
  const spike = new Map(fiscalOf(all, P)); spike.set("2026-04-15", spike.get("2026-04-15") * 1.8);
  assert.deepEqual(bridgeGap(gap, { fiscal: spike }), { filled: [], refused: { STEP_IMPLAUSIBLE: 3 } });
});

test("Marktweite Tage: Schliessung bleibt zu, offene Entscheidung fuellt nicht, Identitaets-Titel nur marktweit", () => {
  assert.equal(marketDayStatus({ checked: 4, has: 0 }), "UNDECIDED");
  assert.equal(marketDayStatus({ checked: 10, has: 1 }), "CLOSED");
  assert.equal(marketDayStatus({ checked: 10, has: 3 }), "AMBIGUOUS");
  assert.equal(marketDayStatus({ checked: 10, has: 5 }), "OPEN");
  const drop = new Set(["2026-04-14", "2026-04-15"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  const gap = sourceGaps(points, segments, "XETR")[0];
  const fiscal = fiscalOf(all, P);
  const st = (d) => (d === "2026-04-14" ? "CLOSED" : "UNDECIDED");
  assert.deepEqual(bridgeGap(gap, { fiscal, dayStatus: st }).refused, { MARKET_CLOSED: 1, MARKET_WIDE_UNDECIDED: 1 });
  assert.deepEqual(bridgeGap(gap, { fiscal, identityProtected: true, marketWide: () => false }).refused, { IDENTITY_PROTECTED: 2 });
  assert.equal(bridgeGap(gap, { fiscal, identityProtected: true, marketWide: () => true }).filled.length, 2);
  // Marketstack-Fehlanteil je Handelsplatz und Tag.
  const a = series("2026-04-01", "2026-04-30", new Set(["2026-04-14"])), b = series("2026-04-01", "2026-04-30", new Set(["2026-04-14", "2026-04-15"]));
  const share = marketstackMissingShare([{ mic: "XETR", points: a.points }, { mic: "XETR", points: b.points }]).get("XETR");
  assert.equal(share.get("2026-04-14"), 1); assert.equal(share.get("2026-04-15"), 0.5); assert.equal(share.get("2026-04-16"), 0);
});

test("Segmente: ganz gefuellte Luecke verbindet, verbliebenes Loch bricht, Nicht-Luecken-Brueche bleiben", () => {
  const drop = new Set(["2026-04-14", "2026-04-15", "2026-04-16", "2026-05-12"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  assert.equal(segments.length, 3);
  // Zusaetzlicher Nicht-Luecken-Bruch (z. B. wiederaufgenommener Anbieterkonflikt) am 2026-06-01.
  const k = segments[2].findIndex((p) => p[0] === "2026-06-01");
  const withBreak = [segments[0], segments[1], segments[2].slice(0, k), segments[2].slice(k)];
  const plan = planTitle({ long: { points, segments: withBreak }, mic: "XETR", fiscal: fiscalOf(all, P, undefined, new Set(["2026-04-15"])) });
  assert.deepEqual(plan.filledDates, ["2026-04-14", "2026-04-16", "2026-05-12"]);
  assert.deepEqual(plan.segments.map((g) => g[0][0]), ["2026-03-02", "2026-04-16", "2026-06-01"]);
  assert.deepEqual(plan.segments.flat(), plan.points);
  assert.equal(plan.points.at(-1)[0], points.at(-1)[0], "der letzte Punkt bleibt der echte Marketstack-Tag");
  assert.equal(plan.points[0][0], points[0][0], "keine Rueckverlaengerung");
  // rebuildSegments ohne Fuellung aendert nichts.
  assert.deepEqual(rebuildSegments(withBreak, points, []), withBreak);
});

test("Anzeigefenster: 1J neu, langes Fenster fortgeschrieben und fuer den naechsten Refresh zerlegbar", () => {
  const drop = new Set(Calendar.sessions("XETR", "2026-04-08", "2026-05-29").map((x) => x.date));
  const { all, points, segments } = series("2025-06-02", "2026-12-18", drop);
  const proof = { pointsSha256: hash(points), segmentsSha256: hash(segments) };
  const cal = micCalendar("XETR", points[0][0], points.at(-1)[0]);
  const old = displayWindow(points, segments, cal, "XETR", proof, hash([]));
  assert.equal(old.chartStatus, "CHART_LIMITED");
  assert.equal(old.segmentStartDates.length, 2);
  const plan = planTitle({ long: { points, segments }, mic: "XETR", fiscal: fiscalOf(all, P) });
  assert.equal(plan.filledDates.length, drop.size);
  const np = { pointsSha256: hash(plan.points), segmentsSha256: hash(plan.segments) };
  const fresh = displayWindow(plan.points, plan.segments, cal, "XETR", np, hash([]));
  assert.ok(sameStructure(fresh, fresh));
  assert.ok(!sameStructure(fresh, old), "Segmentgrenze der grossen Luecke entfaellt");
  const oldPublic = Object.fromEntries(Object.entries(old).filter(([k2]) => !k2.startsWith("_")));
  const w = contractWindow(oldPublic, fresh, points, plan.filledDates, np, hash([]));
  assert.equal(w.missingRatio, 0);
  assert.equal(w.chartStatus, "CHART_READY");
  assert.deepEqual(w.segmentStartDates, [points[0][0]]);
  // Dieselbe Zerlegung, die extendWindow im Tagesrefresh verlangt.
  const obs = plan.points.filter((p) => p[0] >= w.safeHistoryStart).length, m = Math.round(w.missingRatio * obs / (1 - w.missingRatio));
  assert.equal(m / (obs + m), w.missingRatio);
  // Ein gesperrtes Fenster wird durch Fuellen nie freigegeben; Identitaets-Quarantaene nie besser als LIMITED.
  assert.equal(contractWindow({ ...oldPublic, chartStatus: "CHART_BLOCKED" }, fresh, points, plan.filledDates, np, hash([])).chartStatus, "CHART_BLOCKED");
  assert.equal(contractWindow(oldPublic, fresh, points, plan.filledDates, np, hash(["2019-01-02"])).chartStatus, "CHART_LIMITED");
});

test("Tagesrefresh: die 1J-Kennzeichnung folgt dem gleitenden Fenster", () => {
  const prov = { provider: "MARKETSTACK", fill: { closeOnly: true, dates: ["2025-12-01", "2026-05-04"] } };
  assert.deepEqual(fillWindow(prov, [["2026-05-04", 1], ["2026-12-18", 2]]).fill.dates, ["2026-05-04"]);
  assert.equal(fillWindow({ provider: "MARKETSTACK" }, []).fill, undefined);
});

test("Auswahl: nie geprueft, neue Luecke, Wiederholung nach 30 Tagen; gesperrte Titel und Titel ohne Luecke nicht", () => {
  const mk = (ticker, drop, status = "ADMITTED", indexes = []) => {
    const s = series("2026-03-02", "2026-06-30", drop);
    return { sec: { securityId: "ref_" + ticker, ticker: ticker + ".DE", indexes, listings: [{ mic: "XETR", ticker: ticker + ".DE", discoverPublication: { status } }] }, long: { points: s.points, segments: s.segments } };
  };
  const rows = [mk("AAA", new Set(["2026-04-14"]), "ADMITTED", [{ index: "DAX" }]), mk("BBB", new Set()), mk("CCC", new Set(["2026-04-14"]), "BLOCKED"), mk("DDD", new Set(["2026-06-10"])), mk("EEE", new Set(["2026-04-14"]))];
  const catalog = { securities: rows.map((r) => r.sec) }, long = new Map(rows.map((r) => [r.sec.securityId, r.long]));
  const state = { ref_DDD: { companyKey: "XETR_DDD", checkedAt: "2026-12-10", checkedThrough: "2026-06-01" }, ref_EEE: { companyKey: "XETR_EEE", checkedAt: "2026-12-10", checkedThrough: "2026-06-30" } };
  const pick = (today) => selectTitles({ catalog, long, state, overrides: {}, mode: "incremental", today }).map((t) => t.ticker + ":" + t.reason);
  assert.deepEqual(pick("2026-12-19"), ["AAA.DE:NEW", "DDD.DE:NEW_GAP"]);
  assert.deepEqual(pick("2027-01-09"), ["AAA.DE:NEW", "DDD.DE:NEW_GAP", "EEE.DE:RETRY"]);
  assert.deepEqual(selectTitles({ catalog, long, state, overrides: { "BBB.DE": null }, mode: "sample", tickers: ["BBB.DE", "AAA.DE"], today: "2026-12-19" }).map((t) => t.ticker), ["AAA.DE"]);
});

test("Lizenz: Bericht nur Zaehlungen, Workflow ohne Artefakt, Schluessel nur aus dem Secret, Eingaben ueber env", () => {
  const md = markdown({ now: "2026-12-19T00:00:00Z", mode: "sample", tickers: ["SAP.DE"], credits: 1, budget: 5, monthSpentBefore: 0, planned: 1, fetched: 1, notFound: [], errors: [], skipped: [],
    titlesFilled: 1, daysFilled: 3, daysFilled1Y: 3, refused: { RATIO_JUMP: 2 }, refusedTitles: {}, remaining: { days1Y: 0, titlesWithGaps1Y: 0, daysMax: 0 } });
  assert.match(md, /Tage gefüllt: \*\*3\*\*/);
  assert.doesNotMatch(md, /closePrice|\d+\.\d{2,}/);
  const wf = readFileSync(ROOT + ".github/workflows/europe-close-fill.yml", "utf8");
  assert.doesNotMatch(wf, /upload-artifact/);
  assert.doesNotMatch(wf, /^\s+schedule:/m);
  assert.match(wf, /FIRECRAWL_API_KEY: \$\{\{ secrets\.FIRECRAWL_API_KEY \}\}/);
  for (const line of wf.split("\n").filter((l) => /\$\{\{\s*inputs\./.test(l))) assert.doesNotMatch(line, /^\s*(node|if \[|echo|git )/, line);
  assert.match(wf, /scripts\/ci\/push-with-retry\.sh/);
  assert.match(wf, /group: europe-discover-refresh-\$\{\{ github\.ref_name \}\}/, "gleiche Gruppe wie der Tagesrefresh: nie gleichzeitig");
  const src = readFileSync(ROOT + "scripts/firecrawl/europe-close-fill.mjs", "utf8");
  assert.doesNotMatch(src, /writeFile[^;]*fiscal|appendFile/i);
});

test("Schranke: bestehende Schlusskurse bleiben unveraendert, neue Tage sind gekennzeichnet", async () => {
  const { assertOnlyAdded } = await import("../europe-close-fill.mjs");
  const before = [["2026-01-02", 10], ["2026-01-06", 11]];
  assert.doesNotThrow(() => assertOnlyAdded(before, [["2026-01-02", 10], ["2026-01-05", 10.5], ["2026-01-06", 11]], ["2026-01-05"]));
  assert.throws(() => assertOnlyAdded(before, [["2026-01-02", 10.01], ["2026-01-05", 10.5], ["2026-01-06", 11]], ["2026-01-05"]), /FILL_CHANGED_EXISTING_CLOSE/);
  assert.throws(() => assertOnlyAdded(before, [["2026-01-02", 10], ["2026-01-06", 11]], ["2026-01-06"]), /FILL_MARKED_EXISTING_DAY/);
  assert.throws(() => assertOnlyAdded(before, [["2026-01-02", 10], ["2026-01-05", 10.5], ["2026-01-06", 11]], []), /FILL_UNMARKED_DAY/);
  assert.throws(() => assertOnlyAdded(before, [["2026-01-02", 10]], []), /FILL_CHANGED_EXISTING_CLOSE/);
});
