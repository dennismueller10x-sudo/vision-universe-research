// Rueckverlaengerung der Europa-Reihen aus Fiscal (scripts/firecrawl/europe-close-extend.mjs). Kein Fiscal-Aufruf: call
// liefert synthetische Antworten und zaehlt nur; Ausgaben in Temp-Verzeichnisse. Laeuft im Workflow vor jedem Credit.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, cp, readFile } from "node:fs/promises";
import { existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { planExtension, probeExtension, selectExtension, historyNeed, run, RULES, EXTENSION_SOURCE } from "../europe-close-extend.mjs";
import { extensionWindow, sourceGaps, extensionEnd, calendarBinding, titleBlocker } from "../europe-close-fill.mjs";
import { loadBaseline, mergeRefresh } from "../../marketstack/europe-discover-refresh.mjs";
import { companyKeyOf } from "../europe-fundamentals.mjs";
import { mountEuropeBeforeExtension } from "./fixtures/europe-before-extension/mount.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js");
const ROOT = new URL("../../../", import.meta.url).pathname;
const S = (from, to) => Calendar.sessions("XETR", from, to).map((x) => x.date);

/** Synthetische lange Reihe auf XETR ab `from` (Marketstack-Skala) und Fiscal = Marketstack * k auf der Ueberlappung. */
function synthetic({ from = "2026-03-02", to = "2026-12-18", k = 0.5 } = {}) {
  const days = S(from, to), points = days.map((d, i) => [d, 100 + i * 0.1]);
  const long = { points, segments: [points.slice()], provenance: {} };
  const fiscal = new Map(points.map(([d, c]) => [d, c * k]));
  return { long, fiscal, days };
}
/** Aeltere Fiscal-Tage vor `before` (glatter Verlauf), optional mit Loechern und Spruengen. */
function older(fiscal, before, { from = "2019-01-02", holes = [], jumps = {} } = {}) {
  const days = S(from, before).filter((d) => d < before);
  let c = fiscal.get(before);
  for (let i = days.length - 1; i >= 0; i--) {
    const d = days[i]; c = c / 1.0005; if (jumps[d]) c = c / jumps[d];
    if (!holes.includes(d)) fiscal.set(d, Number(c.toFixed(4)));
  }
  return days;
}

test("Naht: Verhaeltnis am ersten Tag, Werte = Fiscal * r, veroeffentlichte Schluesse unveraendert, ein Segment", () => {
  const { long, fiscal } = synthetic(), first = long.points[0];
  older(fiscal, first[0], { from: "2012-01-02" });
  const p = planExtension({ long, mic: "XETR", fiscal });
  assert.equal(p.refused, undefined);
  assert.equal(p.anchorDate, first[0]);
  assert.ok(p.extendedDates.length > 1000 && p.extendedDates.every((d) => d < first[0]));
  const r = first[1] / fiscal.get(first[0]);
  for (const [d, c] of p.points.slice(0, p.extendedDates.length)) assert.ok(Math.abs(c - fiscal.get(d) * r) < 1e-3, d);
  assert.deepEqual(p.points.slice(p.extendedDates.length), long.points, "veroeffentlichte Punkte byte-gleich");
  assert.equal(p.segments.length, 1, "lueckenlose Naht setzt das erste Segment fort");
  assert.deepEqual(p.segments.flat(), p.points);
  assert.deepEqual(p.filledDates, p.extendedDates, "Kennzeichnung wie gefuellte Tage");
  // Laenge: hoechstens targetSessions Regelkalender-Sitzungen fuer die ganze Reihe.
  assert.ok(S(p.points[0][0], long.points.at(-1)[0]).length <= RULES.targetSessions);
  assert.equal(p.stoppedBy, "TARGET");
});

test("Bereinigung: eine Dividende in Fiscal vor der Naht bleibt als bereinigter Verlauf erhalten, ohne Sprung", () => {
  const { long, fiscal } = synthetic(), first = long.points[0];
  const days = older(fiscal, first[0], { from: "2012-01-02", jumps: { "2025-05-15": 1.03 } });
  const p = planExtension({ long, mic: "XETR", fiscal });
  assert.equal(p.stoppedBy, "TARGET");
  const r = first[1] / fiscal.get(first[0]);
  const at = p.points.find((x) => x[0] === "2025-05-14");
  assert.ok(Math.abs(at[1] - fiscal.get("2025-05-14") * r) < 1e-3, "gleicher Faktor ueber die ganze Verlaengerung (Fiscal ist bereinigt)");
  assert.ok(days.length > 0);
});

test("Ueberlappung: instabiles Verhaeltnis, fehlender Nahttag oder zu wenig gemeinsame Tage werden verweigert", () => {
  let { long, fiscal } = synthetic(); older(fiscal, long.points[0][0]);
  fiscal.set(long.points[4][0], fiscal.get(long.points[4][0]) * 1.05);
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "SEAM_RATIO_UNSTABLE");
  ({ long, fiscal } = synthetic()); older(fiscal, long.points[0][0]); fiscal.delete(long.points[0][0]);
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "ANCHOR_MISSING_IN_FISCAL");
  ({ long, fiscal } = synthetic()); older(fiscal, long.points[0][0]);
  for (const p of long.points.slice(1, 10)) fiscal.delete(p[0]);
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "SEAM_OVERLAP_TOO_SHORT");
  ({ long, fiscal } = synthetic());
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "FISCAL_NO_OLDER_HISTORY");
  // Ein gefuellter erster Tag ist kein Anbieter-Schluss und taugt nicht als Naht.
  ({ long, fiscal } = synthetic()); older(fiscal, long.points[0][0]); long.provenance = { fill: { dates: [long.points[0][0]] } };
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "ANCHOR_NOT_PROVIDER_CLOSE");
});

test("Sprung an der Naht wird verweigert, ein Sprung in der Verlaengerung beendet sie", () => {
  let { long, fiscal } = synthetic(); const first = long.points[0][0];
  const days = older(fiscal, first);
  fiscal.set(days.at(-1), fiscal.get(first) * 2.5);
  assert.equal(planExtension({ long, mic: "XETR", fiscal }).refused, "SEAM_PRICE_JUMP");
  ({ long, fiscal } = synthetic());
  older(fiscal, first, { jumps: { "2025-06-02": 2 } });
  const p = planExtension({ long, mic: "XETR", fiscal });
  assert.equal(p.stoppedBy, "JUMP");
  assert.equal(p.extendedDates[0], S("2025-06-03", "2025-06-10")[0], "nur das juengere Stueck ab dem Sprungtag");
  const seq = p.points;
  for (let i = 1; i < seq.length; i++) { const q = seq[i][1] / seq[i - 1][1]; assert.ok(q < RULES.jumpFactor && q > 1 / RULES.jumpFactor); }
});

test("Loecher: kurze Loecher beginnen ein Segment, ein langes beendet die Verlaengerung; nie ein erfundener Tag", () => {
  const { long, fiscal } = synthetic(), first = long.points[0][0];
  const days = S("2019-01-02", first).filter((d) => d < first);
  const short = days.slice(-50, -47), long6 = days.slice(-400, -394);
  older(fiscal, first, { holes: [...short, ...long6] });
  const p = planExtension({ long, mic: "XETR", fiscal });
  assert.equal(p.stoppedBy, "HOLE");
  assert.ok(p.extendedDates[0] > long6.at(-1));
  for (const d of short) assert.ok(!p.extendedDates.includes(d));
  assert.equal(p.holes, 1);
  assert.equal(p.segments.length, 2);
  assert.equal(p.segments[1][0][0], days.at(-47));
  for (const d of p.extendedDates) assert.ok(fiscal.has(d));
});

test("Langes Fenster: gesperrt bleibt gesperrt, die alte Struktur ab dem sicheren Anfang muss erhalten bleiben", () => {
  assert.throws(() => extensionWindow({ chartStatus: "CHART_BLOCKED" }, {}, [], [], { sessions: [] }, {}, ""), /EXTENSION_WINDOW_BLOCKED/);
  const old = { chartStatus: "CHART_READY", safeHistoryStart: "2026-03-02", segmentStartDates: ["2026-03-02", "2026-06-01"], missingRatio: 0 };
  const fresh = { safeHistoryStart: "2019-01-02", segmentStartDates: ["2019-01-02"], _q: { breaks: [] } };
  assert.throws(() => extensionWindow(old, fresh, [["2026-03-02", 1]], [["2026-03-02", 1]], { sessions: [] }, {}, ""), /EXTENSION_CHANGED_SEGMENTS/);
  assert.throws(() => extensionWindow(old, { ...fresh, safeHistoryStart: "2026-04-01" }, [], [], { sessions: [] }, {}, ""), /EXTENSION_CHANGED_SAFE_HISTORY/);
});

/* --------------------------------- mit der eingefrorenen Veroeffentlichung vor der Rueckverlaengerung (fixtures/europe-before-extension) */
const FROZEN = mountEuropeBeforeExtension(); after(FROZEN.cleanup);
let published; const base = async () => published ??= await loadBaseline(ROOT, FROZEN.dir);
const nowOf = (b) => new Date(Date.parse(b.manifest.generatedAt) + 60000).toISOString();
const TICKERS = ["TIT.MI", "LPK.DE", "P4O.DE"]; // im eingefrorenen Stand noch zu kurz (fixtures/europe-before-extension)
const monthOf = (b) => nowOf(b).slice(0, 7);
const spentOf = (b) => (b.manifest.fill?.creditsByMonth?.[monthOf(b)] || 0) + (b.manifest.fiscalSource?.creditsByMonth?.[monthOf(b)] || 0);
/** Synthetische Fiscal-Antwort: Ueberlappung = Marketstack * 0,8, davor ein glatter Verlauf (nur im Speicher). */
function fakeCall(b, counter, { failAfter = Infinity } = {}) {
  const byKey = new Map(b.catalog.securities.map((s) => [companyKeyOf(s, {}), s]));
  return async (companyKey) => {
    counter.calls++; counter.ledger.used++;
    if (counter.calls > failAfter) throw Error("SIMULIERTER_ABBRUCH");
    const s = byKey.get(companyKey);
    const L = b.long.get(s.securityId), first = L.points[0];
    const prices = L.points.map(([d, c]) => ({ date: d, close: c * 0.8 }));
    let c = first[1] * 0.8;
    for (const d of Calendar.sessions(s.listings[0].mic, "2014-01-02", first[0]).map((x) => x.date).filter((d) => d < first[0]).reverse()) { c /= 1.0003; prices.push({ date: d, close: Number(c.toFixed(4)) }); }
    return { body: { prices, tradingCurrency: s.listings[0].currency } };
  };
}

test("Auswahl: nur Titel mit zu kurzer Historie; Fiscal-Preisweg, Identitaets-Quarantaene und bekannte Fehlschlaege ohne Credit", async () => {
  const b = await base();
  const sel = selectExtension({ catalog: b.catalog, long: b.long, fill: b.manifest.fill, today: nowOf(b).slice(0, 10) });
  for (const t of sel.todo) assert.ok(Object.values(historyNeed(b.long.get(t.securityId), t.securityId)).some(Boolean), t.ticker);
  const bySec = new Map(b.catalog.securities.map((s) => [s.securityId, s]));
  for (const [id, why] of sel.skipped) if (why === "FISCAL_SOURCE") assert.equal(bySec.get(id).listings[0].discoverChart.priceBasis, "FISCAL_ADJUSTED_CLOSE");
  assert.ok(sel.todo.length <= RULES.budgetHardCap, "Plan passt in einen Lauf");
});

test("Probelauf: kein Abruf, Plan nennt Titel und hoechstens-Credits", async () => {
  const b = await base(), counter = { calls: 0, ledger: { budget: 100, used: 0, calls: 0, fatal: null } };
  const r = await run({ root: ROOT, out: "/nicht/geschrieben", call: fakeCall(b, counter), ledger: counter.ledger, tickers: TICKERS, now: nowOf(b), monthlyCap: spentOf(b) + 100, dryRun: true, baseline: b });
  assert.equal(counter.calls, 0);
  assert.deepEqual(r.plan.map((t) => t.ticker).sort(), [...TICKERS].sort());
});

test("Budget und Monatsdeckel: nie mehr Abrufe als erlaubt, ganze Titel oder keiner; Kurse unveraendert, Herkunft gekennzeichnet", async () => {
  const b = await base(), dir = await mkdtemp(join(tmpdir(), "vu-extend-"));
  try {
    // Monatsdeckel erreicht: kein Abruf.
    let counter = { calls: 0, ledger: { budget: 100, used: 0, calls: 0, fatal: null } };
    let r = await run({ root: ROOT, out: join(dir, "a"), call: fakeCall(b, counter), ledger: counter.ledger, tickers: TICKERS, now: nowOf(b), monthlyCap: spentOf(b), baseline: b });
    assert.equal(counter.calls, 0); assert.equal(r.budget, 0); assert.equal(r.openBudget.length, TICKERS.length);
    // Budget 2 von 3: genau zwei Abrufe, der dritte Titel bleibt ganz offen.
    counter = { calls: 0, ledger: { budget: 2, used: 0, calls: 0, fatal: null } };
    const out = join(dir, "b");
    r = await run({ root: ROOT, out, call: fakeCall(b, counter), ledger: counter.ledger, tickers: TICKERS, now: nowOf(b), monthlyCap: spentOf(b) + 100, baseline: b });
    assert.equal(counter.calls, 2); assert.equal(r.openBudget.length, 1); assert.equal(r.extended, 2, JSON.stringify(r.refused) + JSON.stringify(r.rejected));
    const manifest = JSON.parse(await readFile(join(out, "manifest.json"), "utf8"));
    assert.equal(manifest.fill.creditsByMonth[monthOf(b)], (b.manifest.fill.creditsByMonth?.[monthOf(b)] || 0) + 2, "Credits im gemeinsamen Monatszaehler");
    assert.deepEqual(Object.keys(manifest.fill.titles), Object.keys(b.manifest.fill.titles), "Stand der Lueckenfuellung bleibt");
    assert.equal(manifest.fill.runs.at(-1).mode, "rueckverlaengerung");
    const bySec = new Map(b.catalog.securities.map((s) => [s.ticker, s.securityId]));
    for (const row of r.rows) {
      const id = bySec.get(row.ticker), before = b.long.get(id), after = JSON.parse(await readFile(join(out, "series-long", id + ".json"), "utf8"));
      const old = new Map(before.points);
      const kept = after.points.filter(([d]) => old.has(d));
      assert.deepEqual(kept, before.points, row.ticker + ": veroeffentlichte Schluesse byte-gleich");
      const added = after.points.filter(([d]) => !old.has(d)).map(([d]) => d);
      assert.ok(added.length && added.every((d) => d < before.points[0][0]), "nur vor dem ersten Schluss");
      const fill = new Set(after.provenance.fill.dates);
      assert.ok(added.every((d) => fill.has(d)), "neue Tage in provenance.fill.dates");
      assert.equal(after.provenance.fill.extension.kind, "FISCAL_CLOSE_BACK_EXTENSION");
      assert.equal(after.provenance.fill.extension.to, added.at(-1));
      assert.deepEqual(sourceGaps(after.points, after.segments, id.slice(-4), extensionEnd(after)).filter((g) => g.b[0] <= extensionEnd(after)), [], "Loecher der Verlaengerung sind keine Marketstack-Luecken");
      assert.ok(row.fixed.length, row.ticker + " hat danach genug Historie");
      const text = JSON.stringify(after.provenance);
      assert.ok(!text.includes("FIRECRAWL_API_KEY") && !text.includes("closePrice"), "keine Rohantwort");
    }
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Abbruch nach einem Abruf: Credits stehen im Ledger, nichts wird geschrieben", async () => {
  const b = await base(), dir = await mkdtemp(join(tmpdir(), "vu-extend-"));
  try {
    const counter = { calls: 0, ledger: { budget: 100, used: 0, calls: 0, fatal: null } };
    await assert.rejects(run({ root: ROOT, out: dir, call: fakeCall(b, counter, { failAfter: 1 }), ledger: counter.ledger, tickers: TICKERS, now: nowOf(b), monthlyCap: spentOf(b) + 100, baseline: b }),
      (e) => e.ledger && e.ledger.credits === 2 && e.ledger.mode === "rueckverlaengerung");
    assert.ok(!existsSync(join(dir, "manifest.json")));
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Nach der Verlaengerung bestehen Tagesrefresh-Tore und Vorpruefung der Lueckenfuellung", async () => {
  const b = await base(), dir = await mkdtemp(join(tmpdir(), "vu-extend-"));
  try {
    const out = join(dir, "discover/data/europe");
    await cp(FROZEN.dir, out, { recursive: true });
    const counter = { calls: 0, ledger: { budget: 3, used: 0, calls: 0, fatal: null } };
    const r = await run({ root: ROOT, out, call: fakeCall(b, counter), ledger: counter.ledger, tickers: TICKERS, now: nowOf(b), monthlyCap: spentOf(b) + 100, baseline: b });
    assert.equal(r.extended, 3);
    const next = await loadBaseline(ROOT, out);
    assert.doesNotThrow(() => mergeRefresh({ baseline: next, results: new Map(), now: nowOf(b), runSummary: {} }));
    const binding = calendarBinding(next.calendar);
    for (const s of next.catalog.securities.filter((x) => TICKERS.includes(x.ticker))) {
      assert.equal(titleBlocker(s, next.series.get(s.securityId), next.long.get(s.securityId), binding), null, s.ticker);
      assert.ok(probeExtension(next.long.get(s.securityId), s.listings[0].mic).refused, "ein zweiter Lauf verlaengert nicht doppelt");
    }
    assert.equal(EXTENSION_SOURCE.proofKey, "extension");
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test("Workflow: Tests, Plan, Pruefung, kein Geschaeftszahlen-Lauf und Guthaben >= 1.000 vor dem ersten Credit; kein Artefakt, kein Zeitplan", () => {
  const wf = readFileSync(ROOT + ".github/workflows/europe-close-fill.yml", "utf8"), at = (x) => wf.indexOf(x);
  const fetch = at("node scripts/firecrawl/europe-close-extend.mjs --tickers");
  assert.ok(fetch > 0);
  for (const before of ["europe-close-extend.test.mjs", "europe-close-extend.mjs --dry-run", "actions/workflows/europe-fundamentals.yml/runs", "credit-balance.mjs --need=1000", "Pruefung der bestehenden Veroeffentlichung (vor jedem Credit)"]) assert.ok(at(before) > 0 && at(before) < fetch, before);
  assert.match(wf, /if: env\.MODE == 'marketstack' \|\| env\.MODE == 'rueckverlaengerung'/);
  assert.match(wf, /--max-old-space-size=6144/);
  assert.ok(!wf.includes("upload-artifact") && !/^\s*schedule:/m.test(wf));
  assert.match(wf, /--ledger-out="\$RUNNER_TEMP\/europe-close-extend-ledger\.json"/);
  assert.ok(RULES.budgetHardCap <= 100 && RULES.minFreeCredits === 1000);
});
