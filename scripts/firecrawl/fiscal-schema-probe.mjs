#!/usr/bin/env node
/* Schema-Probe: welche Kennzahl-Definitionen (Id, Name, Einheit) liefert Fiscal.ai je Abschluss?
 * Ausgabe nur Struktur (Definitionen der Kennzahlen, Feldnamen, Typen), KEINE Werte
 * (Lizenz Fiscal.ai Schedule D: keine Weitergabe der Rohdaten).
 * Aufruf: FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-schema-probe.mjs --out=/abs/dir --keys=XETR_SAP,XETR_ALV
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { callFiscal } from "./fiscal-sample-test.mjs";

const CAPS = ["financials/income-statement", "financials/balance-sheet", "financials/cash-flow-statement"];

function shape(v, depth = 0) {
  if (v === null) return "null";
  if (Array.isArray(v)) return depth > 2 ? "array" : `array<${v.length ? shape(v[0], depth + 1) : "?"}>`;
  if (typeof v === "object") return depth > 2 ? "object" : `{${Object.keys(v).sort().map((k) => `${k}:${shape(v[k], depth + 1)}`).join(",")}}`;
  return typeof v;
}

/** Definitionen ohne Werte: Strings und Wahrheitswerte der Kennzahl-Objekte, Zahlenfelder nur als Typ. */
export function describe(body) {
  const metrics = Array.isArray(body?.metrics) ? body.metrics : [];
  const data = Array.isArray(body?.data) ? body.data : [];
  const defs = metrics.map((m) => Object.fromEntries(Object.entries(m || {}).map(([k, v]) =>
    [k, typeof v === "string" || typeof v === "boolean" ? v : shape(v)])));
  const p = data[0] || {};
  const mv = p.metricsValues;
  return { topKeys: Object.keys(body || {}).sort(), reportingTemplate: body?.reportingTemplate ?? null, currency: body?.currency ?? body?.reportingCurrency ?? null,
    topShape: Object.fromEntries(Object.entries(body || {}).filter(([k]) => k !== "metrics" && k !== "data").map(([k, v]) => [k, typeof v === "string" ? v : shape(v)])),
    metricDefs: defs, periodCount: data.length,
    periodTypes: [...new Set(data.map((d) => d?.periodType))], periodDurations: [...new Set(data.map((d) => d?.periodDuration))],
    periodShape: Object.fromEntries(Object.entries(p).filter(([k]) => k !== "metricsValues").map(([k, v]) => [k, shape(v)])),
    metricsValuesShape: mv ? (Array.isArray(mv) ? shape(mv) : shape(Object.values(mv)[0])) : null,
    metricsValuesKeysSample: mv && !Array.isArray(mv) ? Object.keys(mv).slice(0, 80) : null };
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const keys = arg("keys", "XETR_SAP").split(",").filter(Boolean).slice(0, 5);
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
  mkdirSync(out, { recursive: true });
  const ledger = { budget: 20, used: 0, calls: 0, fatal: null, pauseMs: 6500 };
  const res = {};
  for (const k of keys) for (const cap of CAPS) {
    if (ledger.fatal) break;
    const r = await callFiscal(key, cap, { companyKey: k, periodType: "annual,quarterly" }, ledger);
    res[`${k} ${cap}`] = r.error ? { error: r.error } : describe(r.body);
  }
  if (!ledger.fatal) { const r = await callFiscal(key, "financials/income-statement", { companyKey: keys[0], periodType: "ltm" }, ledger);
    res[`${keys[0]} income ltm`] = r.error ? { error: r.error } : describe(r.body); }
  writeFileSync(join(out, "summary.json"), JSON.stringify({ ledger, res }, null, 1));
  writeFileSync(join(out, "summary.md"), "```json\n" + JSON.stringify({ ledger, res }, null, 1) + "\n```\n");
  console.log(`Credits ${ledger.used}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
