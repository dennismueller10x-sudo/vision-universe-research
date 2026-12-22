import test from "node:test";
import assert from "node:assert/strict";
import { ratingsOf, nyOffsetMinutes, lagHours, summarize, checkKnown, describeConsensus, plan, run, markdown, HARD_CAP } from "../benzinga-ratings-test.mjs";

// Synthetische Fixture (TI-1): erfundene Banken, Analysten und Kursziele, keine Benzinga-Daten.
const FIX = [
  { id: "1", ticker: "AAA", exchange: "NASDAQ", date: "2026-07-01", time: "08:00:00", analyst: "Beispielbank Eins", analyst_id: "a1", firm_id: "f1", action_company: "Upgrades", action_pt: "Raises", pt_current: "120", currency: "USD", updated: Date.parse("2026-07-01T12:30:00Z") / 1000 },
  { id: "2", ticker: "AAA", exchange: "NASDAQ", date: "2026-01-15", time: "09:00:00", analyst: "Beispielbank Zwei", analyst_id: "a2", firm_id: "f2", action_company: "Maintains", action_pt: "Lowers", pt_current: "", currency: "USD", updated: Date.parse("2026-01-16T14:00:00Z") / 1000 },
  { id: "3", ticker: "BBB", exchange: "XETRA", date: "2026-03-10", time: "", analyst: "Beispielbank Eins", analyst_id: "a3", firm_id: "f1", action_company: "Downgrades", action_pt: "", pt_current: "45.5", currency: "EUR", updated: 0 },
];

test("BZ-1 · Ratings aus verschiedenen Antwort-Huellen", () => {
  assert.equal(ratingsOf({ data: { ratings: FIX } }).length, 3);
  assert.equal(ratingsOf({ data: { alexandria: [{ data: { ratings: FIX } }] } }).length, 3);
  assert.equal(ratingsOf({ data: FIX }).length, 3);
  assert.deepEqual(ratingsOf(null), []);
});

test("BZ-2 · Verzoegerung mit New Yorker Sommer- und Winterzeit", () => {
  assert.equal(nyOffsetMinutes("2026-07-01"), -240);
  assert.equal(nyOffsetMinutes("2026-01-15"), -300);
  assert.equal(lagHours(FIX[0]), 0.5); // 08:00 EDT = 12:00 UTC
  assert.equal(lagHours(FIX[1]), 24); // 09:00 EST = 14:00 UTC, updated am Folgetag 14:00 UTC
  assert.equal(lagHours(FIX[2]), null); // ohne updated
});

test("BZ-3 · Kennzahlen ohne Einzelwerte", () => {
  const s = summarize(FIX);
  assert.equal(s.count, 3); assert.equal(s.tickers, 2); assert.equal(s.firms, 2); assert.equal(s.analysts, 3);
  assert.equal(s.firstDate, "2026-01-15"); assert.equal(s.lastDate, "2026-07-01");
  assert.equal(s.shareWithTarget, 2 / 3);
  assert.equal(s.shareNonUs, 1 / 3);
  assert.deepEqual(s.actionCompany, { Upgrades: 1, Maintains: 1, Downgrades: 1 });
  const txt = JSON.stringify(s);
  for (const secret of ["Beispielbank", "120", "45.5"]) assert.ok(!txt.includes(`"${secret}`) && !txt.includes(secret + '"'), secret);
});

test("BZ-4 · Bekannte Aenderungen: nur ja/nein, Fenster +-4 Tage", () => {
  const known = [
    { id: "X1", ticker: "AAA", date: "2026-07-03", firm: /eins/i, action: /upgrade/i, what: "t" },
    { id: "X2", ticker: "AAA", date: "2026-07-10", firm: /eins/i, action: /upgrade/i, what: "t" },
    { id: "X3", ticker: "AAA", date: "2026-01-15", firm: /zwei/i, action: /lower/i, what: "t" },
  ];
  assert.deepEqual(checkKnown(FIX, known).map((k) => k.found), [true, false, true]);
});

test("BZ-5 · Konsens: Kursziel vorhanden ja/nein, Summe der Einstufungen", () => {
  const c = describeConsensus({ data: { aggregate_ratings: { ticker: "AAA", strong_buy: 2, buy: 3, hold: 1, sell: 0, "strong-sell": 0 } } });
  assert.equal(c.ratingsTotal, 6); assert.equal(c.priceTargetPresent, false);
  assert.equal(describeConsensus({ data: { aggregate_ratings: { buy: 1 }, consensus_price_target: "10" } }).priceTargetPresent, true);
});

test("BZ-6 · Plan, Budget-Deckel und Ausgabe ohne Rohdaten", async () => {
  assert.equal(HARD_CAP, 150);
  const now = new Date("2026-12-22T10:00:00Z");
  assert.deepEqual(plan(now).map((p) => p.id), ["A", "B", "C", "D"]);
  assert.equal(plan(now)[0].options["parameters[date_from]"], "2025-12-22");
  let calls = 0;
  const fake = async (_u, init) => { calls++; const cap = JSON.parse(init.body).alexandria.capability;
    return { status: 200, json: async () => ({ success: true, creditsCost: 30, data: cap === "calendar/consensus-ratings" ? { aggregate_ratings: { buy: 1 } } : { ratings: FIX } }) }; };
  const r = await run({ key: "test", budget: 90, now, fetchImpl: fake, pauseMs: 0 });
  assert.equal(calls, 3); assert.equal(r.ledger.used, 90); assert.equal(r.steps[3].skipped, "BUDGET");
  const md = markdown(r);
  assert.ok(!md.includes("Beispielbank") && !md.includes("45.5") && !md.includes("120 ") , "keine Namen oder Kursziele im Bericht");
  const fatal = async () => ({ status: 402, json: async () => ({ success: false, error: "Payment required" }) });
  const r2 = await run({ key: "test", budget: 150, now, fetchImpl: fatal, pauseMs: 0 });
  assert.equal(r2.ledger.calls, 1); assert.ok(r2.ledger.fatal);
});
