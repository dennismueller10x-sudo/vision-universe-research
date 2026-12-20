#!/usr/bin/env node
/* Temporaere Probe (nie auf main): welche Fiscal.ai-companyKeys kennt der Anbieter?
 * Je Key ein Aufruf financials/income-statement (1 Credit). Ausgabe nur ok/Fehlercode
 * und Periodenanzahl, keine Werte (Lizenz Schedule D). */
import { callFiscal } from "./fiscal-sample-test.mjs";
const keys = (process.argv.find((a) => a.startsWith("--keys=")) || "").slice(7).split("|").filter(Boolean);
const ledger = { used: 0, calls: 0, budget: Number(process.env.BUDGET || 20), pauseMs: 6500, fatal: null };
const out = [];
for (const k of keys) {
  if (ledger.fatal) break;
  const r = await callFiscal(process.env.FIRECRAWL_API_KEY, "financials/income-statement", { companyKey: k, periodType: "annual" }, ledger);
  const data = Array.isArray(r.body?.data) ? r.body.data : [];
  out.push({ key: k, ok: !!r.body, periods: data.length, currency: r.body?.currency ?? r.body?.reportingCurrency ?? null, error: r.error ? `${r.error.status} ${r.error.code || ""} ${String(r.error.message || "").slice(0, 80)}` : r.skipped || null });
  console.log(JSON.stringify(out.at(-1)));
}
console.log("CREDITS", ledger.used, ledger.fatal ? JSON.stringify(ledger.fatal) : "");
