#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — scripts/market/record-eligibility-admissions.mjs

   AUFNAHMEN JE EIGNUNGSLAUF (Nacharbeit A, Steuerung 05./06.12.2026)

   eligibility-reconciliation.json haelt nur das Delta des LETZTEN Eignungslaufs. Company Intelligence erklaert einen
   neuen Titel beim selben Emittenten aber gegen die letzte gueltige Generation (Freeze, bis zu sieben Tage alt): Lief
   dazwischen ein zweiter Eignungslauf, war der Beleg der Aufnahme ueberschrieben, und der Zuwachs galt als
   UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING. Dieser Erzeuger fuehrt EINE Datei neben der Reconciliation,
   quant/data/market/security-master/eligibility-admissions.json (Schema vu-eligibility-admissions-1):

     runs       je Eignungslauf die Aufnahmen (Wechsel NACH ELIGIBLE oder SEPARATE_CLASS), nur Laeufe im Fenster
                (WINDOW_DAYS, deutlich laenger als der Freeze); ein Lauf steht hoechstens einmal (sourceRun).
     compacted  aeltere Laeufe zusammengefasst (Zeitraum, Zahl der Laeufe, Aufnahmen je Ticker und Eignung mit dem
                letzten Datum). Nichts wird geloescht; zaehlen fuer den Zuwachs-Beleg nur die runs.

   Verbraucher: scripts/company_intelligence/universe-regression.mjs#loadAdmissions (Schnittstelle
   securityMasterAdmissions in core/registry/product-contracts.json). Entschieden wird hier nichts
   (universe_eligibility.py, Quittungsdatei, unberuehrt); nur abgeschrieben.

   node scripts/market/record-eligibility-admissions.mjs --reconciliation <F> [--run <id>] [--out <F>] [--now ISO]
   Ausgabe: JSON {admissions, runs, compactedRuns}.
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ARTIFACT = "quant/data/market/security-master/eligibility-admissions.json";
export const SCHEMA = "vu-eligibility-admissions-1";
export const WINDOW_DAYS = 30;
const DAY = 86400000;
const ADMITTED = new Set(["ELIGIBLE", "SEPARATE_CLASS"]);
const eligibilityOf = (v) => (v && typeof v === "object" ? v.productEligibility ?? v.product_eligibility : v);

/** Aufnahmen aus einer Reconciliation: Wechsel NACH ELIGIBLE oder SEPARATE_CLASS (dieselbe Regel wie loadAdmissions). */
export function admittedChanges(reconciliation) {
  const out = [];
  for (const c of (reconciliation && reconciliation.changes) || []) {
    if (!c || typeof c.ticker !== "string") continue;
    const to = eligibilityOf(c.to), from = eligibilityOf(c.from) ?? null;
    if (!ADMITTED.has(to) || from === to) continue;
    out.push({ ticker: c.ticker, securityId: c.securityId ?? null, from, to, reason: c.reason ?? c.rule ?? null });
  }
  return out;
}

export function emptyLedger() {
  return { schema: SCHEMA, windowDays: WINDOW_DAYS,
    zweck: "Aufnahmen der Eignungslaeufe (scripts/market/record-eligibility-admissions.mjs). runs: Laeufe im Fenster, Beleg fuer Company Intelligence (belegter Zuwachs seit der Vergleichsgeneration). compacted: aeltere Laeufe zusammengefasst, zaehlen nicht als Beleg.",
    runs: [], compacted: null };
}

/** Fasst Laeufe ausserhalb des Fensters in `compacted` zusammen (rein; nichts geht verloren ausser der Laufgranularitaet). */
export function compact(ledger, now) {
  const cut = Date.parse(now) - WINDOW_DAYS * DAY;
  const keep = [], old = [];
  for (const r of ledger.runs) (Date.parse(r.generatedAt) >= cut ? keep : old).push(r);
  if (!old.length) return ledger;
  const c = ledger.compacted || { from: null, to: null, runs: 0, admissions: [] };
  const byKey = new Map(c.admissions.map((a) => [a.ticker + "|" + a.to, a]));
  for (const r of old) for (const a of r.admissions) {
    const k = a.ticker + "|" + a.to, prev = byKey.get(k);
    if (!prev || prev.lastGeneratedAt < r.generatedAt) byKey.set(k, { ticker: a.ticker, securityId: a.securityId ?? null, to: a.to, lastGeneratedAt: r.generatedAt, lastRun: r.sourceRun });
  }
  const dates = old.map((r) => r.generatedAt).concat([c.from, c.to].filter(Boolean)).sort();
  return { ...ledger, runs: keep, compacted: { from: dates[0], to: dates.at(-1), runs: c.runs + old.length,
    admissions: [...byKey.values()].sort((a, b) => a.ticker.localeCompare(b.ticker) || a.to.localeCompare(b.to)) } };
}

/** Traegt den Lauf ein (einmal je sourceRun, nur mit Aufnahmen) und fasst Laeufe ausserhalb des Fensters zusammen. */
export function recordRun(ledger, reconciliation, { run = "lokal", now = new Date().toISOString() } = {}) {
  const base = ledger && ledger.schema === SCHEMA ? { ...ledger, runs: [...(ledger.runs || [])] } : emptyLedger();
  const admissions = admittedChanges(reconciliation);
  if (admissions.length && !base.runs.some((r) => r.sourceRun === String(run)))
    base.runs.push({ sourceRun: String(run), generatedAt: (reconciliation && reconciliation.generatedAt) || now, admissions });
  base.runs.sort((a, b) => a.generatedAt.localeCompare(b.generatedAt));
  return compact(base, now);
}

function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const rec = arg("--reconciliation");
  if (!rec) throw new Error("Aufruf: --reconciliation <F>");
  const out = arg("--out") || join(ROOT, ARTIFACT);
  const before = existsSync(out) ? JSON.parse(readFileSync(out, "utf8")) : null;
  const next = recordRun(before, JSON.parse(readFileSync(rec, "utf8")), { run: arg("--run") || "lokal", now: arg("--now") || undefined });
  writeFileSync(out, JSON.stringify(next, null, 1) + "\n");
  const last = next.runs.at(-1);
  console.log(JSON.stringify({ admissions: last && last.sourceRun === String(arg("--run") || "lokal") ? last.admissions.length : 0,
    runs: next.runs.length, compactedRuns: next.compacted ? next.compacted.runs : 0 }));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 2; }
}
