#!/usr/bin/env node
/* Firecrawl-Guthaben lesen, ohne Credits zu verbrauchen (Owner 21.12.2026: Fiscal/Firecrawl nur aus dem vorhandenen,
 * bezahlten Guthaben; vor jedem groesseren Fiscal-Lauf Bedarf gegen Guthaben pruefen, nie nachbuchen oder ueberziehen).
 * GET /v2/team/credit-usage (Firecrawl-Konto, 0 Credits). Ausgabe nur Zaehlungen; mit --need=N endet der Aufruf mit
 * Code 3, wenn das Guthaben den Bedarf nicht deckt (der Workflow startet dann keinen Fiscal-Lauf).
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/credit-balance.mjs [--need=N]
 */
import { appendFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
const arg = (n) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : null; };
export function readBalance(json) {
  const d = json?.data ?? json ?? {};
  const pick = (...k) => { for (const x of k) if (Number.isFinite(Number(d[x])) && d[x] !== null && d[x] !== "") return Number(d[x]); return null; };
  return { remaining: pick("remainingCredits", "remaining_credits"), plan: pick("planCredits", "plan_credits"), periodEnd: d.billingPeriodEnd ?? d.billing_period_end ?? null };
}
async function main() {
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) { console.error("FIRECRAWL_API_KEY fehlt"); process.exit(1); }
  const res = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) });
  const json = await res.json().catch(() => null);
  if (!res.ok) { console.error(`Guthaben nicht lesbar (HTTP ${res.status})`); process.exit(1); }
  const b = readBalance(json), need = arg("need") === null ? null : Number(arg("need"));
  const line = `Firecrawl-Guthaben: ${b.remaining ?? "unbekannt"} Credits frei (Plan ${b.plan ?? "unbekannt"}, Periode bis ${b.periodEnd ?? "unbekannt"})` + (need !== null ? `; Bedarf ${need}, Fehlbetrag ${b.remaining === null ? "unbekannt" : Math.max(0, need - b.remaining)}` : "");
  console.log(line);
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, "### Firecrawl\n\n" + line + "\n");
  if (need !== null && !(b.remaining !== null && b.remaining >= need)) process.exit(3);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
