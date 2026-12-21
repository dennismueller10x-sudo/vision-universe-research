// Europa-Kursluecken aus Marketstack (Wiederabruf, Ersatzplatz, kein Handel, Spruenge): nur synthetische Reihen und
// der Regelkalender; keine Produktionsdaten, kein Anbieter-Aufruf.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { barsOf, fillPass, planVenues, noTradeDates, judgeJump, withMarketstackSplits, marketstackSource, missingFrom, jumpsFrom, POLICY } from "../europe-gap-venue-fill.mjs";
import { fillWindow } from "../europe-discover-refresh.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js");
const EAI = require("../../../core/europe-analysis-input.js");
const Adjust = require("../../../core/europe-price-adjustment.js");
const ROOT = new URL("../../../", import.meta.url).pathname;

function series(from, to, drop = new Set(), price = (i) => 100 + i * 0.1) {
  const all = Calendar.sessions("XETR", from, to).map((x) => x.date);
  const points = all.map((d, i) => [d, Number(price(i).toFixed(4))]).filter((p) => !drop.has(p[0]));
  const idx = new Map(all.map((d, i) => [d, i])), segments = [];
  points.forEach((p, i) => { if (!i || idx.get(p[0]) - idx.get(points[i - 1][0]) > 1) segments.push([]); segments.at(-1).push(p); });
  return { all, points, segments };
}

test("Antwort: Volumen 0 ist kein Schluss, split_factor wird gelesen", () => {
  const b = barsOf([{ normalized: { tradingDate: "2026-05-04", close: 10, volume: 100 } }, { normalized: { tradingDate: "2026-05-05", close: 10, volume: 0 } },
    { normalized: { tradingDate: "2026-05-06", close: 5, volume: null, splitFactor: 2 } }, { normalized: { tradingDate: "2026-05-07", close: 0 } }]);
  assert.deepEqual([...b.closes.keys()], ["2026-05-04", "2026-05-06"]);
  assert.deepEqual([...b.zero], ["2026-05-05"]);
  assert.equal(b.split.get("2026-05-06"), 2);
});

test("Wiederabruf der Heimatlinie uebernimmt die Tage exakt; Ersatzplatz nur fuer den Rest, umgerechnet und gekennzeichnet", () => {
  const drop = new Set(["2026-05-05", "2026-05-06", "2026-05-07", "2026-05-08"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  const price = new Map(all.map((d, i) => [d, Number((100 + i * 0.1).toFixed(4))]));
  const home = new Map([...price].filter(([d]) => d !== "2026-05-07" && d !== "2026-05-08"));
  const alt = new Map([...price].map(([d, v]) => [d, v * 1.01]));
  const plan = planVenues({ long: { points, segments }, mic: "XETR", sources: [{ venue: "XETR", closes: home }, { venue: "XFRA", closes: alt }], from: "2026-01-01" });
  assert.deepEqual(plan.byVenue.XETR, ["2026-05-05", "2026-05-06"]);
  assert.deepEqual(plan.byVenue.XFRA, ["2026-05-07", "2026-05-08"]);
  const got = new Map(plan.points);
  assert.equal(got.get("2026-05-05"), price.get("2026-05-05"));
  assert.ok(Math.abs(got.get("2026-05-07") / price.get("2026-05-07") - 1) < 1e-4);
  assert.equal(plan.segments.length, 1);
  assert.deepEqual(plan.filledDates, [...drop].sort());
});

test("Ersatzplatz mit abweichendem Verhaeltnis an den Ankern wird verweigert; lange Luecke bei Marketstack erlaubt", () => {
  const drop = new Set(["2026-05-05", "2026-05-06"]);
  const { all, points, segments } = series("2026-03-02", "2026-06-30", drop);
  const alt = new Map(all.map((d, i) => [d, (100 + i * 0.1) * (d >= "2026-05-06" ? 1.05 : 1)]));
  const r = fillPass({ points, segments }, "XETR", alt, {});
  assert.equal(r.added.length, 0); assert.ok(r.refused.RATIO_JUMP);
  const many = new Set(Calendar.sessions("XETR", "2026-03-10", "2026-06-20").map((x) => x.date));
  const s2 = series("2026-01-02", "2026-08-30", many), full = new Map(s2.all.map((d, i) => [d, Number((100 + i * 0.1).toFixed(4))]));
  assert.ok(many.size > 70 && many.size <= POLICY.maxGapSessions);
  assert.equal(fillPass({ points: s2.points, segments: s2.segments }, "XETR", full, {}).added.length, many.size);
});

test("Kein Handel nur, wenn Heimat und jeder Ersatzplatz den Tag abdecken und nichts liefern und der Ausfall nicht marktweit ist", () => {
  const home = { from: "2026-05-01", to: "2026-05-31", closes: new Map([["2026-05-04", 1]]) };
  const alt = { from: "2026-05-01", to: "2026-05-31", closes: new Map([["2026-05-06", 1]]) };
  const share = (d) => (d === "2026-05-07" ? 0.8 : 0.01);
  assert.deepEqual(noTradeDates({ missing: ["2026-05-05", "2026-05-06", "2026-05-07", "2026-06-02"], home, alts: [alt], marketShare: share }), ["2026-05-05"]);
  assert.deepEqual(noTradeDates({ missing: ["2026-05-05"], home, alts: [], marketShare: share }), []);
});

test("Kursspruenge: Split aus split_factor, Bestaetigung am Ersatzplatz, abweichender Schluss, sonst ungeklaert", () => {
  const j = { date: "2026-05-05", prev: "2026-05-04", factor: 0.5 };
  const published = new Map([["2026-05-04", 10], ["2026-05-05", 5]]);
  assert.equal(judgeJump(j, { published, home: { venue: "XETR", closes: new Map([["2026-05-05", 5]]), split: new Map([["2026-05-05", 2]]) }, alts: [] }).verdict, "SPLIT");
  assert.equal(judgeJump(j, { published, home: { venue: "XETR", closes: new Map([["2026-05-05", 5]]), split: new Map() }, alts: [{ venue: "XFRA", closes: new Map([["2026-05-04", 10.1], ["2026-05-05", 5.0]]) }] }).verdict, "CONFIRMED_MARKET_MOVE");
  assert.equal(judgeJump(j, { published, home: { venue: "XETR", closes: new Map([["2026-05-05", 9.9]]), split: new Map() }, alts: [] }).verdict, "PROVIDER_CLOSE_DIFFERS");
  assert.equal(judgeJump(j, { published, home: null, alts: [] }).verdict, "UNRESOLVED");
});

test("Splits aus Marketstack: gueltige Kapitalmassnahme fuer die Bereinigung (ADR-002), Punkte unveraendert", () => {
  const pts = [["2026-05-04", 10], ["2026-05-05", 5], ["2026-05-06", 5.1]];
  const f = withMarketstackSplits({ points: pts }, [{ date: "2026-05-05", splitFactor: 2 }], "2026-12-21T00:00:00Z");
  assert.equal(f.points, pts);
  assert.equal(Adjust.valid(f.corporateActions), true);
  assert.deepEqual(Adjust.adjust(pts, null, f.corporateActions).points.map((p) => p[1]), [5, 5, 5.1]);
  assert.equal(jumpsFrom({ points: pts, corporateActions: f.corporateActions }, "2026-01-01").length, 0);
  assert.equal(jumpsFrom({ points: pts }, "2026-01-01").length, 1);
});

test("Kennzeichnung: Fiscal-Eintrag bleibt, Marketstack-Plaetze gleiten mit dem Fenster", () => {
  const src = marketstackSource("2026-12-21T00:00:00Z");
  const fiscal = { kind: "FISCAL_CLOSE_GAP_FILL", closeOnly: true, dates: ["2026-04-01"] };
  const pts = [["2026-04-01", 1], ["2026-05-05", 1], ["2026-05-06", 1]];
  const f = src.provFill(fiscal, ["2026-04-01", "2026-05-05", "2026-05-06"], { byVenue: { XFRA: ["2026-05-05"], XETR: ["2026-05-06"] }, symbols: { XFRA: "ABC.F" } }, pts);
  assert.equal(f.kind, "FISCAL_CLOSE_GAP_FILL");
  assert.deepEqual(f.marketstack.byVenue, { XETR: ["2026-05-06"], XFRA: ["2026-05-05"] });
  const own = src.provFill(null, ["2026-05-05"], { byVenue: { XFRA: ["2026-05-05"] } }, pts);
  assert.equal(own.kind, "MARKETSTACK_VENUE_CLOSE_FILL"); assert.equal(own.closeOnly, true);
  const w = fillWindow({ fill: f, noTrade: { kind: "NO_TRADE_ANY_VENUE", dates: ["2026-03-01", "2026-05-07"] } }, [["2026-05-06", 1]]);
  assert.deepEqual(w.fill.dates, ["2026-05-06"]);
  assert.deepEqual(w.fill.marketstack.byVenue, { XETR: ["2026-05-06"] });
  assert.deepEqual(w.noTrade.dates, ["2026-05-07"]);
});

test("Analyse-Eingang: Tage ohne Handel zaehlen nicht als fehlend, Wochenschluss gilt fort; bestaetigte Bewegung sperrt nicht", () => {
  const all = Calendar.sessions("XETR", "2023-01-02", "2026-12-18").map((x) => x.date);
  const nt = all.filter((d, i) => i % 23 === 7);
  const points = all.filter((d) => !nt.includes(d)).map((d, i) => [d, 10 + (i % 17) * 0.05]);
  const s = { securityId: "ref_TEST_DE_XETR", points };
  assert.equal(EAI.daily(s, { securityId: s.securityId }).reason, "SESSIONS_MISSING");
  const marked = { ...s, provenance: { noTrade: { kind: "NO_TRADE_ANY_VENUE", dates: nt } } };
  const d = EAI.daily(marked, { securityId: s.securityId });
  assert.equal(d.status, "READY"); assert.ok(d.noTradeSessions > 0);
  assert.equal(EAI.weekly(marked, { securityId: s.securityId }).status, "READY");
  // Sprung x6 (ausserhalb 0,2..5): ohne Beleg gesperrt, am Ersatzplatz bestaetigt frei.
  const jumped = points.map((p, i) => [p[0], i >= points.length - 30 ? p[1] * 6 : p[1]]);
  const jd = jumped[jumped.length - 30][0];
  assert.equal(EAI.daily({ ...marked, points: jumped }, { securityId: s.securityId }).reason, "UNRESOLVED_PRICE_JUMP");
  const ok = { ...marked, points: jumped, provenance: { ...marked.provenance, priceJumps: { events: [{ date: jd, verdict: "CONFIRMED_MARKET_MOVE" }] } } };
  assert.equal(EAI.daily(ok, { securityId: s.securityId }).status, "READY");
  assert.equal(EAI.weekly(ok, { securityId: s.securityId }).status, "READY");
});

test("Fehlende Sitzungen nur ab dem ersten Punkt (keine Vorgeschichte als Luecke)", () => {
  assert.deepEqual(missingFrom([["2026-05-04", 1], ["2026-05-06", 1]], "XETR", "2020-01-01"), ["2026-05-05"]);
});

test("Workflow: Tests und Plan vor dem ersten Credit, Schluessel nur aus dem Secret, Eingaben ueber env, Deckel 20.000", () => {
  const wf = readFileSync(ROOT + ".github/workflows/europe-close-fill.yml", "utf8");
  const at = (s) => wf.indexOf(s);
  assert.ok(at("europe-gap-venue-fill.test.mjs") > 0 && at("europe-gap-venue-fill.test.mjs") < at("MARKETSTACK_API_KEY: ${{ secrets.MARKETSTACK_API_KEY }}"));
  assert.ok(at("--dry-run") < at("MARKETSTACK_API_KEY: ${{ secrets.MARKETSTACK_API_KEY }}"));
  assert.ok(!/\$\{\{\s*inputs\./.test(wf.split("\n").filter((l) => /^\s*(node|if \[|scripts\/)/.test(l.trim()) || l.includes("run: node")).join("\n")));
  assert.ok(!/^\s*schedule:/m.test(wf));
  assert.equal(POLICY.maxCreditsHardCap, 20000);
  assert.ok(!wf.includes("upload-artifact"));
});

test("Firecrawl-Guthaben: Felder beider Schreibweisen, unbekannt bleibt null", async () => {
  const { readBalance } = await import("../../firecrawl/credit-balance.mjs");
  assert.deepEqual(readBalance({ success: true, data: { remainingCredits: 120, planCredits: 500, billingPeriodEnd: "2027-01-01" } }), { remaining: 120, plan: 500, periodEnd: "2027-01-01" });
  assert.equal(readBalance({ data: { remaining_credits: 7 } }).remaining, 7);
  assert.equal(readBalance(null).remaining, null);
});
