/* Core · Datenqualitaetsregeln (core/data-quality.js): jede Regel faengt
   den Fehler, fuer den sie geschrieben wurde - und nur ihn. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const DQ = require("../data-quality.js");
const Identity = require("../identity.js");

const s = (id, pts, extra) => Object.assign({ securityId: id, to: pts.length ? pts[pts.length - 1][0] : null, barCount: pts.length, points: pts }, extra);

test("DQ-ID-1 · zwei Identitaeten fuer BRK-B werden gefunden", () => {
  const r = DQ.idConsistency({ a: [{ ticker: "BRK-B", securityId: "ref_BRK_B" }], b: [{ ticker: "BRK-B", securityId: "ref_BRKB" }] }, Identity);
  assert.equal(r.status, "FAIL");
  assert.equal(r.failed, 1);
  assert.match(r.samples[0], /ref_BRKB.*erwartet ref_BRK_B/);
});

test("DQ-ID-2/3 · Duplikate im Universum und aktive Symbolkollisionen", () => {
  assert.equal(DQ.universeDuplicates([{ ticker: "A", securityId: "ref_A" }, { ticker: "A", securityId: "ref_A" }]).failed, 2);
  const r = DQ.activeSymbolCollisions([{ symbol: "SGI", instrumentId: "vu_1", exchange: "NYSE", active: true },
    { symbol: "SGI", instrumentId: "vu_2", exchange: "NASDAQ", active: true }, { symbol: "SGI", instrumentId: "vu_3", active: false }]);
  assert.equal(r.failed, 1);
});

test("DQ-PX-1 · Nullkurs, Doppeldatum, falscher Kopf", () => {
  const ok = s("ref_OK", [["2026-10-01", 1], ["2026-10-02", 2]]);
  const null0 = s("ref_Z", [["2026-10-01", 0.01], ["2026-10-02", 0]]);
  const dup = s("ref_D", [["2026-10-01", 1], ["2026-10-01", 1]]);
  const kopf = s("ref_K", [["2026-10-01", 1], ["2026-10-02", 1]], { to: "2026-10-05" });
  const r = DQ.seriesIntegrity([ok, null0, dup, kopf]);
  assert.equal(r.failed, 3);
  assert.ok(r.samples.some((x) => /ref_Z: Kurs ungueltig/.test(x)));
  assert.ok(r.samples.some((x) => /ref_D: Datum doppelt/.test(x)));
  assert.ok(r.samples.some((x) => /ref_K: Kopf/.test(x)));
});

test("DQ-PX-2 · Rueckstand wird gemessen und ueber der Grenze gemeldet", () => {
  const lag = (d, e) => (d === e ? 0 : d === "2026-10-01" ? 1 : 10);
  const r = DQ.seriesFreshness([s("ref_A", [["2026-10-02", 1]]), s("ref_B", [["2026-10-01", 1]]), s("ref_C", [["2026-09-15", 1]])], "2026-10-02", lag, 2);
  assert.equal(r.failed, 1);
  assert.deepEqual(r.histogram, { 0: 1, 1: 1, "5+": 1 });
});

test("DQ-PX-8 · veraltete Reihe mit identischer aktueller Reihe braucht einen Nachfolgeeintrag", () => {
  const days = Array.from({ length: 70 }, (_, i) => ["2026-09-" + String(i + 1).padStart(2, "0"), 10 + i]);
  const lag = (d, e) => (d === e ? 0 : 10);
  const cur = s("ref_NEU", days, { to: "2026-10-02" });
  const alt = s("ref_ALT", days, { to: "2026-09-10" });
  const andere = s("ref_ANDERS", days.map(([d, c]) => [d, c + 1]), { to: "2026-09-10" });
  const r = DQ.renamedWithoutSuccessor([cur, alt, andere], "2026-10-02", lag, 2, {});
  assert.equal(r.failed, 1);
  assert.match(r.samples[0], /ref_ALT -> ref_NEU/);
  assert.equal(DQ.renamedWithoutSuccessor([cur, alt], "2026-10-02", lag, 2, { ref_ALT: true }).failed, 0);
});

test("DQ-PX-3 · ein unbereinigter 1:10-Reverse-Split wird als Split-Verdacht erkannt, normale Bewegung nicht", () => {
  const r = DQ.implausibleJumps([s("ref_R", [["2026-10-01", 1.0], ["2026-10-02", 10.05]]), s("ref_N", [["2026-10-01", 10], ["2026-10-02", 12]])], 0.6);
  assert.equal(r.failed, 1);
  assert.match(r.samples[0], /Faktor ~10: Split-Verdacht/);
});

test("DQ-PX-4 · Tag und Woche mit verschiedenem Bereinigungsstand verletzen die eine Preiswahrheit", () => {
  const daily = s("ref_X", [["2026-09-25", 50], ["2026-10-02", 51]]);
  const gut = { securityId: "ref_X", daily, weekly: s("ref_X", [["2026-09-25", 50], ["2026-10-02", 51]]) };
  const split = { securityId: "ref_Y", daily, weekly: s("ref_Y", [["2026-09-25", 100], ["2026-10-02", 51]]) };
  const r = DQ.dailyWeeklyAgreement([gut, split]);
  assert.equal(r.failed, 1);
  assert.match(r.samples[0], /ref_Y 2026-09-25/);
});

test("DQ-PX-5 · Aktienseite mit anderem Kurs als ihre Reihe", () => {
  const series = s("ref_X", [["2026-10-02", 233.95]]);
  const r = DQ.payloadMatchesSeries([{ ticker: "X", series, payload: { price: { value: 233.95 }, asOf: "2026-10-02" } },
    { ticker: "Y", series, payload: { price: { value: 230 }, asOf: "2026-10-02" } }]);
  assert.equal(r.failed, 1);
});

test("DQ-PR-1/2 · verwaiste Seiten und kaputte Chartpfade", () => {
  assert.equal(DQ.payloadIndexParity(["A", "B"], ["A", "C"]).failed, 2);
  const r = DQ.referencedPathsExist([{ owner: "st", path: "/x/ref_BRK-A.json" }, { owner: "st", path: "/x/ref_BRK_A.json" }], (p) => p.endsWith("ref_BRK_A.json"));
  assert.equal(r.failed, 1);
});

test("DQ-IX-1 · Indexmitglied, das im Universum inaktiv ist, und nicht zuordenbare Bestaende", () => {
  const r = DQ.indexMembersResolve([{ indexId: "SP500", members: [{ symbol: "TEL", securityId: "ref_TEL" }, { symbol: "AAPL", securityId: "ref_AAPL" }],
    unmatched: [{ ticker: "NRG", name: "NRG ENERGY" }] }],
    { ref_TEL: { product_eligibility: "REVIEW", active_status: "INACTIVE" }, ref_AAPL: { product_eligibility: "ELIGIBLE", active_status: "ACTIVE" } });
  assert.equal(r.failed, 1);
  assert.deepEqual(r.unmatched, ["SP500: NRG (NRG ENERGY)"]);
});

test("DQ-TW-1..4 · Technical: veralteter Datensatz, leere Felder, zweite Preiswahrheit, stille Luecken", () => {
  const lag = (d, e) => (d >= e ? 0 : 3);
  assert.equal(DQ.technicalFreshness({ asOf: "2026-10-23", generatedFrom: "2026-10-24T02:00:00Z" }, "2026-10-24T02:00:00Z", "2026-10-23", lag, 2).failed, 0);
  assert.match(DQ.technicalFreshness({ asOf: "2026-10-23", generatedFrom: "2026-10-24T02:00:00Z" }, "2026-10-27T02:00:00Z", "2026-10-23", lag, 2).samples[0], /nicht gelaufen/);
  assert.equal(DQ.technicalFreshness({ asOf: "2026-10-20", generatedFrom: "x" }, null, "2026-10-23", lag, 2).failed, 1, "Stichtag zu alt");
  assert.equal(DQ.technicalFreshness(null, null, "2026-10-23", lag, 2).failed, 1);
  const cols = { s: ["A", "B"], rsi14: [50, null], aboveEma200: [null, null], formationActive: [[], []] };
  assert.deepEqual(DQ.technicalEmptyFields(cols, ["rsi14", "aboveEma200", "formationActive", "fehlt"]).samples, ["aboveEma200: in allen 2 Zeilen leer", "fehlt: Spalte fehlt"],
    "leere Liste ist ein Wert (keine Formation), null nicht");
  const par = DQ.technicalCloseParity([{ ticker: "A", date: "d", close: 100, seriesClose: 100.04 }, { ticker: "B", date: "d", close: 100, seriesClose: 102 }, { ticker: "C", date: "d", close: null, seriesClose: 1 }]);
  assert.equal(par.checked, 2); assert.equal(par.failed, 1); assert.equal(par.severity, "ERROR");
  assert.equal(DQ.technicalCoverage(["A", "B", "C"], ["A"], { tooFewBars: 2 }).failed, 0, "Luecke mit gezaehltem Grund");
  assert.equal(DQ.technicalCoverage(["A", "B", "C"], ["A"], { tooFewBars: 1 }).failed, 2, "mehr Luecken als Gruende");
});

test("DQ-SEC-1/2/3 · fy-Label weit neben dem Periodenende, Zukunftsperiode, gezaehlte Ablehnungen", () => {
  /* Muster aus V9 (secpit): WTBA FY 2107 fuer 2017, ASLE Deckblattdatum 2034 in einem Filing von 2024. */
  const wtba = { cik: "0000000001", tickers: ["WTBA"], annual: { revenue: [[2016, "FY", "2016-12-31", 1, "2017-03-01", "a", 0], [2107, "FY", "2017-12-31", 2, "2018-03-01", "b", 0]] }, quarterly: {}, ttm: {} };
  const asle = { cik: "0000000002", tickers: ["ASLE"], annual: {}, quarterly: { shares_outstanding: [[2033, "Q4", "2034-03-05", 5, "2024-03-27", "c", 0]] },
    ttm: { shares_outstanding: { fp: "Q4", end: "2034-03-05", v: 5, filed: "2024-03-27" }, net_debt: { fp: "LATEST", end: "2024-12-31", v: 1, derived: true } } };
  const ok = { cik: "0000000003", tickers: ["OK"], annual: { revenue: [[2024, "FY", "2025-01-31", 1, "2025-03-20", "d", 0], [2024, "FY", "2024-02-01", 1, "2024-03-20", "e", 0]] }, quarterly: {}, ttm: {},
    quality: { implausibleFilingFy: [{ periodEnd: "2017-12-31", filingClaimedFy: 2107, usedFy: 2017 }], futurePeriodEnd: { quarantined: 4, byMetric: { long_term_debt: 4 } } } };
  const labels = DQ.secFiscalYearLabels([wtba, asle, ok]);
  assert.equal(labels.severity, "WARN");
  assert.equal(labels.failed, 1, "nur WTBA; ein Jahr Abstand (Januar-Jahresende) ist Konvention");
  assert.match(labels.samples[0], /WTBA CIK0000000001: FY-Label 2107 fuer Periodenende 2017-12-31/);
  const future = DQ.secFuturePeriods([wtba, asle, ok]);
  assert.equal(future.severity, "WARN");
  assert.equal(future.failed, 2, "Quartalszeile und TTM von ASLE; abgeleitete Zeile ohne filed wird nicht gewertet");
  assert.ok(future.samples.every((s) => /^ASLE CIK0000000002: shares_outstanding (quarterly|ttm) Ende 2034-03-05 nach Einreichung 2024-03-27$/.test(s)));
  const counted = DQ.secRefusals([wtba, asle, ok]);
  assert.equal(counted.severity, "INFO");
  assert.equal(counted.failed, 1);
  assert.equal(counted.note, "IMPLAUSIBLE_FILING_FY 1 bei 1 Emittenten; FUTURE_PERIOD_END 4 bei 1 Emittenten.");
  assert.equal(DQ.summarize([counted]).overall, "PASS", "eine INFO-Messung aendert das Gesamturteil nicht");
});

test("DQ-SEC-4/5 · Umsatz schliesst die GuV nicht, negativer Umsatz (Audit 08.12.2026)", () => {
  /* TAP-Muster: Umsatz vor Verbrauchsteuer neben Bruttogewinn + Herstellkosten; JAKK-Muster: negatives Q4. */
  const tap = { cik: "0000000011", tickers: ["TAP"], annual: { revenue: [[2024, "FY", "2024-12-31", 13800, "2025-02-01", "a", 0]], gross_profit: [[2024, "FY", "2024-12-31", 4400, "2025-02-01", "a", 0]], cost_of_revenue: [[2024, "FY", "2024-12-31", 7300, "2025-02-01", "a", 0]] }, quarterly: {} };
  const ok = { cik: "0000000012", tickers: ["OK"], annual: { revenue: [[2023, "FY", "2023-12-31", 50, "x", "b", 0], [2024, "FY", "2024-12-31", 100, "x", "c", 0]], gross_profit: [[2024, "FY", "2024-12-31", 40, "x", "c", 0]], cost_of_revenue: [[2024, "FY", "2024-12-31", 60.5, "x", "c", 0]] }, quarterly: {} };
  const jakk = { cik: "0000000013", tickers: ["JAKK"], annual: {}, quarterly: { revenue: [[2025, "Q3", "2025-09-30", 211, "x", "d", 0], [2025, "Q4", "2025-12-31", -330, "x", "e", 0]] } };
  const id = DQ.secRevenueIdentity([tap, ok, jakk], 0.01);
  assert.equal(id.severity, "WARN");
  assert.equal(id.failed, 1, "nur TAP; 0,5 % Rundung bleibt unter der Grenze, JAKK hat keine Bruttogewinnzeile");
  assert.match(id.samples[0], /^TAP .*GJ 2024 Umsatz 13800 gegen Bruttogewinn \+ Herstellkosten 11700$/);
  const neg = DQ.secNegativeRevenue([tap, ok, jakk]);
  assert.equal(neg.severity, "WARN");
  assert.equal(neg.failed, 1);
  assert.match(neg.samples[0], /^JAKK .*quarterly 2025 Q4 Umsatz -330$/);
});

test("DQ-PX-9 · Kurssprung bei offener Nachfolgepruefung (SUPN 03.11.2026)", () => {
  const supn = Object.assign(s("ref_SUPN", [["2026-10-30", 36.28], ["2026-11-02", 36.28], ["2026-11-03", 24.38], ["2026-11-04", 24.9]]), { ticker: "SUPN" });
  const ruhig = Object.assign(s("ref_RU", [["2026-11-02", 10], ["2026-11-03", 11]]), { ticker: "RU" });
  const ohne = Object.assign(s("ref_OH", [["2026-11-02", 10], ["2026-11-03", 5]]), { ticker: "OH" });
  const r = DQ.pendingIdentityJumps([supn, ruhig, ohne], { SUPN: true, RU: true }, 0.25, 60);
  assert.equal(r.severity, "WARN");
  assert.equal(r.checked, 2, "nur Titel mit offener Nachfolgepruefung");
  assert.equal(r.failed, 1, "OH springt, steht aber nicht in pending; RU bleibt unter 25 %");
  assert.match(r.samples[0], /^ref_SUPN: -32\.8 % am 2026-11-03 bei offener Nachfolgepruefung/);
});

test("DQ-TW-5 · Wochen-/Monatsfelder: leer ist ein Fehler erst, wenn die Materialisierung sie liefert", () => {
  const cols = { s: ["A", "B"], "rsi14@1W": [50, null], "roc21@1W": [null, null], "roc21@1M": [null, null], "adx@1M": [null, null], rsi14: [1, 2] };
  const need = { roc21: "technical-mtf-1.1.0" };
  const old = DQ.technicalTimeframeFields(cols, need, ["technical-mtf-1.0.0"]);
  assert.deepEqual(old.samples, ["adx@1M: in allen 2 Zeilen leer, obwohl die Materialisierung es liefert"]);
  assert.equal(old.checked, 2);
  assert.match(old.note, /Wartet auf Materialisierung \(2\): roc21@1M, roc21@1W/);
  assert.match(old.note, /rsi14@1W 50 %/);
  const neu = DQ.technicalTimeframeFields(cols, need, ["technical-mtf-1.0.0", "technical-mtf-1.1.0"]);
  assert.equal(neu.checked, 4);
  assert.equal(neu.failed, 3, "mit 1.1.0 zaehlen die leeren ROC-Spalten");
  assert.equal(DQ.technicalTimeframeFields(cols, need, ["technical-mtf-1.10.0"]).failed, 3, "Versionen numerisch, nicht als Text");
  assert.equal(DQ.technicalTimeframeFields(cols, need, []).checked, 0, "ohne Buendel wartet alles");
});

test("Zusammenfassung · ERROR macht FAIL, nur WARN macht WARN", () => {
  const pass = { status: "PASS", severity: "ERROR" }, warn = { status: "FAIL", severity: "WARN" }, err = { status: "FAIL", severity: "ERROR" };
  assert.equal(DQ.summarize([pass, warn]).overall, "WARN");
  assert.equal(DQ.summarize([pass, warn, err]).overall, "FAIL");
  assert.equal(DQ.summarize([pass]).overall, "PASS");
});

test("DQ-TW-6 · veraltete Titel tragen keine Ereignisse und keine Stichtagszustaende", () => {
  const cols = { s: ["A", "B", "C"], asOf: ["2026-10-26", "2026-10-16", "2026-08-17"], fresh: [true, false, false],
    nr7: [true, null, true], goldenCrossDays: [3, null, null], "volSpike@1W": [true, null, null], rsi14: [40, 25, 30] };
  const r = DQ.technicalStaleEvents(cols, ["nr7", "goldenCrossDays", "volSpike@1W", "fehltImArtefakt"]);
  assert.equal(r.checked, 2, "nur veraltete Titel");
  assert.deepEqual(r.samples, ["C (Kurs vom 2026-08-17): nr7"], "frischer Titel mit Ereignis und Niveau rsi14 sind erlaubt");
  assert.equal(DQ.technicalStaleEvents({ ...cols, nr7: [true, null, null] }, ["nr7"]).failed, 0);
});

test("DQ-TW-6 · eingefrorene Reihe: nie aktuell, ohne jedes Analysefeld", () => {
  const cols = { s: ["Z", "Y"], asOf: ["2026-10-26", "2026-10-26"], fresh: [false, true], frozenSince: ["2025-09-25", "2025-10-01"],
    rsi14: [0, null], nr7: [null, null], close: [13, 9] };
  const r = DQ.technicalStaleEvents(cols, ["nr7"], ["rsi14"]);
  assert.deepEqual(r.samples, ["Z (Kurs vom 2026-10-26): rsi14", "Y: Kurs unveraendert seit 2025-10-01, aber als aktuell gefuehrt"]);
  assert.match(r.note, /davon 1 mit eingefrorenem Kurs/);
  assert.equal(DQ.technicalStaleEvents({ ...cols, fresh: [false, false], rsi14: [null, null] }, ["nr7"], ["rsi14"]).failed, 0, "Schlusskurs bleibt erlaubt");
});

test("DQ-TW-6 · Einfrieren unabhaengig aus den Bars: Screener muss dasselbe Datum melden", () => {
  const cols = { s: ["Z", "Y"], asOf: ["2026-10-26", "2026-10-26"], fresh: [true, false], rsi14: [40, null] };
  const r = DQ.technicalStaleEvents(cols, [], ["rsi14"], { Z: "2025-09-25", Y: null });
  assert.deepEqual(r.samples, ["Z: eingefroren laut Tagesbars 2025-09-25, laut Screener nein", "Z: Kurs unveraendert seit 2025-09-25, aber als aktuell gefuehrt"]);
});

test("DQ-TW-7 · Datenvertrag: Verstoesse werden einzeln gemeldet, fehlendes Artefakt ist ein Befund", () => {
  const ok = DQ.technicalContract({ contract: "c-1.0.0", checked: 3, errors: [], counts: {} });
  assert.equal(ok.status, "PASS");
  const bad = DQ.technicalContract({ contract: "c-1.0.0", checked: 3, errors: [{ code: "RANGE", column: "rsi14", ticker: "A", value: 101 }], counts: { RANGE: 1 } });
  assert.deepEqual(bad.samples, ["RANGE rsi14 A = 101"]);
  assert.equal(DQ.technicalContract(null).failed, 1);
});

test("DQ-TW-8 · vollstaendiger Vorlagen-Treffer auf einem Lunten-Tief wird gemeldet, sonst nur gezaehlt", () => {
  const wick = { MYND: { date: "2026-10-19", low: 0.0001, open: 0.0001, close: 0.2199 } };
  const ok = DQ.technicalTemplateWickLows([{ template: "establishedUptrend", ticker: "NVDA" }], wick);
  assert.equal(ok.status, "PASS");
  assert.equal(ok.checked, 1);
  assert.match(ok.note, /1 aktuelle Titel mit Lunten-Tief \(MYND\)/);
  const bad = DQ.technicalTemplateWickLows([{ template: "establishedUptrend", ticker: "MYND" }], wick);
  assert.deepEqual(bad.samples, ["MYND (establishedUptrend): 52-Wochen-Tief 0.0001 am 2026-10-19 bei Eroeffnung 0.0001 / Schluss 0.2199"]);
  assert.equal(DQ.technicalTemplateWickLows(null, null).status, "PASS");
});
