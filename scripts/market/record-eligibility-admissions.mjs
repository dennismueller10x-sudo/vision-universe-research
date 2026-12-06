#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — scripts/market/record-eligibility-admissions.mjs

   AUFNAHMELISTE JE EIGNUNGSLAUF (05.12.2026)

   eligibility-reconciliation.json haelt nur das Delta des LETZTEN Eignungslaufs. Company Intelligence erklaert einen
   neuen Titel beim selben Emittenten aber gegen die letzte gueltige Generation (Freeze, bis zu sieben Tage alt): Lief
   dazwischen ein zweiter Eignungslauf, war der Beleg der Aufnahme ueberschrieben und der Zuwachs galt als
   UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING. Dieser Erzeuger schreibt je Lauf die Aufnahmen (Wechsel NACH ELIGIBLE oder
   SEPARATE_CLASS) als unveraenderliche Liste unter docs/data/security-master/eligibility-admitted-<Tag>-<Lauf>.json;
   scripts/company_intelligence/universe-regression.mjs#loadAdmissions liest alle Listen seit der Vergleichsgeneration.

   Entschieden wird hier nichts (universe_eligibility.py, Quittungsdatei, unberuehrt); nur abgeschrieben.

   node scripts/market/record-eligibility-admissions.mjs --reconciliation <F> [--run <id>] [--today YYYY-MM-DD] [--root DIR]
   Ausgabe: JSON {admissions, list}; list = Pfad relativ zur Wurzel oder null (keine Aufnahme).
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const LIST_DIR = "docs/data/security-master";
export const LIST_PREFIX = "eligibility-admitted-";
export const SCHEMA = "vu-eligibility-admissions-1";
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

/** Schreibt die Aufnahmeliste des Laufs (nur wenn es Aufnahmen gibt; eine vorhandene Liste bleibt unveraendert). */
export function recordAdmissions(root, reconciliation, { run = "lokal", today } = {}) {
  const admissions = admittedChanges(reconciliation);
  if (!admissions.length) return { admissions: 0, list: null };
  const day = today || new Date().toISOString().slice(0, 10);
  const id = LIST_PREFIX + day + "-" + run;
  const list = LIST_DIR + "/" + id + ".json";
  const doc = {
    schema: SCHEMA, id,
    zweck: "Aufnahmen des Eignungslaufs (scripts/market/record-eligibility-admissions.mjs): Wechsel nach ELIGIBLE oder SEPARATE_CLASS. Beleg fuer Company Intelligence (belegter Zuwachs seit der Vergleichsgeneration).",
    sourceRun: String(run),
    generatedAt: (reconciliation && reconciliation.generatedAt) || new Date().toISOString(),
    admissions
  };
  mkdirSync(join(root, LIST_DIR), { recursive: true });
  if (!existsSync(join(root, list))) writeFileSync(join(root, list), JSON.stringify(doc, null, 2) + "\n");
  return { admissions: admissions.length, list };
}

function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  const rec = arg("--reconciliation");
  if (!rec) throw new Error("Aufruf: --reconciliation <F>");
  const out = recordAdmissions(arg("--root") || DEFAULT_ROOT, JSON.parse(readFileSync(rec, "utf8")),
    { run: arg("--run") || "lokal", today: arg("--today") || undefined });
  console.log(JSON.stringify(out));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 2; }
}
