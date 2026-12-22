// Vorpruefung der Lueckenfuellung ohne Anbieter (Regression zu Lauf 50644541690: 277 Credits, dann
// BLOCKED_SHARE_LIMIT_EXCEEDED:125>37, weil die Fenster den neuen Kalender-Hash banden, die Nachweise den alten).
// Veroeffentlichung nur im Speicher veraendert; kein Fiscal-Aufruf (call zaehlt nur); Ausgaben in Temp-Verzeichnisse.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, cp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import {
  calendarBinding, titleBlocker, probePlan, preflight, mergeFill, selectTitles, run, recordFailedRun, UNRECORDED_FAILED_RUNS,
} from "../europe-close-fill.mjs";
import { loadBaseline, micCalendar, CALENDAR_SOURCE_SHA256 } from "../../marketstack/europe-discover-refresh.mjs";
import { mountEuropeBeforeExtension } from "./fixtures/europe-before-extension/mount.mjs";

const require = createRequire(import.meta.url);
const Admission = require("../../../core/europe-discover-eligibility.js");
const ROOT = new URL("../../../", import.meta.url).pathname;
const OLD = "0".repeat(63) + "1";
let published; const base = async () => published ??= await loadBaseline(ROOT);
// Zaehlerstaende (creditsByMonth, runs, recordedFailedRuns) aus dem eingefrorenen Stand vor der Rueckverlaengerung (fixtures/europe-before-extension).
const FROZEN = mountEuropeBeforeExtension(); after(FROZEN.cleanup);
let frozenBase; const frozen = async () => frozenBase ??= await loadBaseline(ROOT, FROZEN.dir);
const nowOf = (b) => new Date(Date.parse(b.manifest.generatedAt) + 60000).toISOString();

/** Lage wie am 20.12.: die Regeln haben einen neuen Hash, Kalendereintraege und Nachweise tragen noch den alten. */
function beforeDailyRefresh(b) {
  const x = { ...b, catalog: structuredClone(b.catalog), calendar: structuredClone(b.calendar) };
  for (const e of Object.values(x.calendar.calendars)) e.sourceSha256 = OLD;
  for (const s of x.catalog.securities) {
    const l = s.listings[0];
    for (const p of [l.discoverChart, ...Object.values(l.discoverChart.ranges || {})]) { p.calendarSourceSha256 = OLD; if (p.calendarProof) p.calendarProof.sourceSha256 = OLD; }
    for (const w of Object.values(l.discoverDisplay.ranges)) w.calendarSha256 = OLD;
  }
  return x;
}
/** Vier freigegebene Titel mit Quellluecken und Fiscal-Schluessel. */
function fourTitles(b) {
  return selectTitles({ catalog: b.catalog, long: b.long, state: {}, overrides: {}, mode: "incremental", today: nowOf(b).slice(0, 10) }).slice(0, 4);
}

test("Kalenderbindung: aktueller Hash, reproduzierter veroeffentlichter Eintrag oder Neuaufbau noetig", async () => {
  const cal = (sha, sessions) => ({ calendars: { XETR: { sourceSha256: sha, coverageFrom: "2026-01-02", coverageTo: "2026-03-31", sessions } } });
  const exact = micCalendar("XETR", "2026-01-02", "2026-03-31").sessions;
  assert.deepEqual(calendarBinding(cal(CALENDAR_SOURCE_SHA256, exact)).get("XETR"), { ok: true, sha: CALENDAR_SOURCE_SHA256 });
  assert.deepEqual(calendarBinding(cal(OLD, exact)).get("XETR"), { ok: true, sha: OLD, viaPublishedEntry: true });
  assert.deepEqual(calendarBinding(cal(OLD, exact.slice(1))).get("XETR"), { ok: false, reason: "CALENDAR_REFRESH_REQUIRED" });
});

test("Regression 50644541690: die alte Bindung haette jeden gefuellten Titel gesperrt; die Vorpruefung bindet den Hash der Nachweise", async () => {
  const b = beforeDailyRefresh(await base()), now = nowOf(b), todo = fourTitles(b);
  assert.equal(todo.length, 4);
  const probes = new Map(todo.map((t) => [t.securityId, { ...probePlan(b.long.get(t.securityId), t.mic), companyKey: t.companyKey, fiscalResponseSha256: OLD }]));
  for (const p of probes.values()) assert.ok(p.filledDates.length > 0);
  // Fruehere Bindung (immer der aktuelle Regel-Hash): Anzeigefenster und Nachweise passen nicht mehr zusammen.
  const old = mergeFill({ baseline: b, fills: probes, now });
  assert.deepEqual(old.harmed.map((h) => h.securityId).sort(), todo.map((t) => t.securityId).sort());
  for (const h of old.harmed) assert.ok(h.reasons.includes("DISPLAY_CONTINUITY_PROOF_NOT_BOUND"), h.securityId);
  // Jetzt: Fenster binden den Hash, den die Nachweise tragen; kein Titel gesperrt.
  const pre = preflight({ baseline: b, todo, now });
  assert.equal(pre.abort, null); assert.equal(pre.skipped.size, 0); assert.equal(pre.probed, 4);
  const fixed = mergeFill({ baseline: b, fills: probes, now, calendarSha: pre.calendarSha });
  assert.equal(fixed.failure, null); assert.deepEqual(fixed.harmed, []); assert.equal(fixed.rows.length, 4);
  for (const t of todo) {
    const s = fixed.catalog.securities.find((x) => x.securityId === t.securityId), l = s.listings[0];
    assert.equal(Admission.evaluate(s, l, now).DISCOVER_ELIGIBLE, true, t.securityId);
    for (const w of Object.values(l.discoverDisplay.ranges)) assert.equal(w.calendarSha256, OLD);
  }
});

test("Vorpruefung: nicht gebundene Titel ohne Credit uebersprungen, gescheiterte Veroeffentlichung bricht vor dem ersten Abruf ab", async () => {
  const b0 = await base(), now = nowOf(b0), tmp = await mkdtemp(join(tmpdir(), "eu-fill-pre-"));
  try {
    // a) Ein Titel traegt einen anderen Kalender-Hash als sein Eintrag: nur er faellt heraus.
    const b = beforeDailyRefresh(b0), todo = fourTitles(b), odd = b.catalog.securities.find((s) => s.securityId === todo[0].securityId).listings[0];
    odd.discoverDisplay.ranges.MAX.calendarSha256 = CALENDAR_SOURCE_SHA256;
    assert.equal(titleBlocker(b.catalog.securities.find((s) => s.securityId === todo[0].securityId), b.series.get(todo[0].securityId), b.long.get(todo[0].securityId), calendarBinding(b.calendar)), "PROOF_CALENDAR_NOT_BOUND");
    const calls = [], ledger = { budget: 10, used: 0, calls: 0, fatal: null };
    const dry = await run({ root: ROOT, out: join(tmp, "a"), baseline: b, call: async (k) => { calls.push(k); return { error: { code: "UNUSED" } }; }, ledger, mode: "sample", tickers: todo.map((t) => t.ticker), now, monthlyCap: 10000, dryRun: true });
    assert.deepEqual(calls, []); assert.equal(dry.planned, 3); assert.deepEqual(dry.preflight.skipped, { PROOF_CALENDAR_NOT_BOUND: 1 });
    // b) Mehr als 5 % der Titel waeren gesperrt: Abbruch vor dem ersten Abruf, kein Credit.
    const c = beforeDailyRefresh(b0), limit = Math.floor(c.catalog.securities.length * 0.05) + 1;
    for (const s of c.catalog.securities.filter((s) => s.listings[0].discoverPublication?.status !== "BLOCKED").slice(10, 10 + limit)) s.listings[0].discoverDisplay.ranges["1Y"].calendarSha256 = "f".repeat(64);
    const ledger2 = { budget: 10, used: 0, calls: 0, fatal: null }, calls2 = [];
    await assert.rejects(run({ root: ROOT, out: join(tmp, "b"), baseline: c, call: async (k) => { calls2.push(k); ledger2.used++; return { error: { code: "UNUSED" } }; }, ledger: ledger2, mode: "sample", tickers: fourTitles(c).map((t) => t.ticker), now, monthlyCap: 10000 }),
      (e) => /^PREFLIGHT_PUBLICATION_GATE:BLOCKED_SHARE_LIMIT_EXCEEDED/.test(e.message) && e.ledger.credits === 0);
    assert.deepEqual(calls2, []);
  } finally { await rm(tmp, { recursive: true, force: true }); }
});

test("Monatsdeckel: Credits gescheiterter Laeufe zaehlen (Nachtrag 50644541690, --ledger-out/--record-failed)", async () => {
  const b = await frozen(), now = nowOf(b), tmp = await mkdtemp(join(tmpdir(), "eu-fill-ledger-"));
  try {
    const f = UNRECORDED_FAILED_RUNS.find((x) => x.runId === "50644541690");
    assert.equal(f.credits, 277);
    const before = b.manifest.fill?.creditsByMonth?.["2026-12"] || 0;
    const dry = await run({ root: ROOT, out: FROZEN.dir, baseline: b, call: async () => ({}), ledger: { budget: 1, used: 0, calls: 0, fatal: null }, mode: "sample", tickers: ["SAP.DE"], now: "2026-12-21T22:30:00Z", monthlyCap: 10000, dryRun: true });
    // Gemeinsamer Monatsdeckel mit dem Fiscal-Preisweg (manifest.fiscalSource.creditsByMonth).
    const fiscalSpent = b.manifest.fiscalSource?.creditsByMonth?.["2026-12"] || 0;
    const open = UNRECORDED_FAILED_RUNS.filter((x) => x.at.startsWith("2026-12") && !(b.manifest.fill?.recordedFailedRuns || []).includes(x.runId)).reduce((n, x) => n + x.credits, 0);
    assert.equal(dry.monthSpentBefore, before + fiscalSpent + open, "the failed run counts against the December cap");
    // Ein Lauf, der nach Abrufen scheitert, nennt seine Credits.
    const ledger = { budget: 5, used: 0, calls: 0, fatal: null };
    await assert.rejects(run({ root: ROOT, out: join(tmp, "x"), baseline: b, call: async () => { ledger.used += 1; ledger.calls += 1; throw Error("SIMULATED_CRASH"); }, ledger, mode: "sample", tickers: ["SAP.DE"], now, monthlyCap: 10000 }),
      (e) => e.ledger.credits === 1 && e.ledger.failure === "SIMULATED_CRASH");
    // Nachtrag nur ueber den Erzeuger, nur im Manifest, je Lauf einmal.
    const out = join(tmp, "discover/data/europe");
    await cp(FROZEN.dir, out, { recursive: true });
    const r = await recordFailedRun({ root: ROOT, out, entry: { runId: "123", at: "2026-12-22T10:00:00Z", mode: "incremental", credits: 42, failure: "X" } });
    assert.equal(r.recorded, true);
    const m = JSON.parse(await readFile(join(out, "manifest.json"), "utf8"));
    assert.equal(m.fill.creditsByMonth["2026-12"], (b.manifest.fill?.creditsByMonth?.["2026-12"] || 0) + 42);
    assert.ok(m.fill.recordedFailedRuns.includes("123")); assert.equal(m.fill.runs.find((x) => x.runId === "123").failure, "X", "nach Zeit einsortiert, nicht zwingend der letzte");
    assert.equal((await recordFailedRun({ root: ROOT, out, entry: { runId: "123", at: "2026-12-22T10:00:00Z", credits: 42 } })).recorded, false, "idempotent");
    const again = await loadBaseline(ROOT, out);
    assert.deepEqual(again.catalog, b.catalog, "only manifest.fill changes");
  } finally { await rm(tmp, { recursive: true, force: true }); }
});

test("Vorpruefung auch fuer den Fiscal-Preisweg (fiscal-admission und Wochenstand): Kalenderbindung und Freigabe-Tor vor dem ersten Credit", async () => {
  const { fiscalPreflight } = await import("../europe-fiscal-close-source.mjs");
  const { MEMBERS_PATH } = await import("../../marketstack/europe-index-members.mjs");
  const b = await base(), now = nowOf(b), members = JSON.parse(await readFile(join(ROOT, MEMBERS_PATH), "utf8"));
  const ok = fiscalPreflight({ baseline: b, members, now });
  assert.equal(ok.abort, null); assert.ok(["CURRENT", "PUBLISHED_ENTRY_REPRODUCED"].includes(ok.calendar));
  // Vor dem Tagesrefresh (alter Hash, Sitzungen reproduziert): gebunden ueber den veroeffentlichten Eintrag.
  assert.equal(fiscalPreflight({ baseline: beforeDailyRefresh(b), members, now }).calendar, "PUBLISHED_ENTRY_REPRODUCED");
  // XETR-Eintrag weicht von den Regeln ab: Abbruch ohne Anfrage.
  const drift = { ...b, calendar: structuredClone(b.calendar) };
  drift.calendar.calendars.XETR.sourceSha256 = OLD; drift.calendar.calendars.XETR.sessions = drift.calendar.calendars.XETR.sessions.slice(1);
  assert.deepEqual(fiscalPreflight({ baseline: drift, members, now }), { abort: "PREFLIGHT_CALENDAR_REFRESH_REQUIRED", calendar: "CALENDAR_REFRESH_REQUIRED" });
  const missing = { ...b, calendar: { ...b.calendar, calendars: { ...b.calendar.calendars } } }; delete missing.calendar.calendars.XETR;
  assert.equal(fiscalPreflight({ baseline: missing, members, now }).abort, "PREFLIGHT_CALENDAR_ENTRY_MISSING");
});
