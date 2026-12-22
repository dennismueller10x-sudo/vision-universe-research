#!/usr/bin/env node
/* Stichprobe Insider-Geschaefte Europa (Fiscal.ai ueber Firecrawl Alexandria, ownership/insider-transactions, 15 Credits je
 * Seite mit bis zu 250 Zeilen). Nur Bericht, kein Einbau: deckt Fiscal die Directors' Dealings (Art. 19 MAR, bei der BaFin
 * veroeffentlicht) deutscher Titel ab?
 *
 * Ausgabe NUR Zaehlungen (keine Namen, keine Betraege, keine Kurse, keine Rohzeilen): je Titel Zeilen gesamt, juengstes und
 * aeltestes Meldedatum (Monat), Zeilen je Monat der letzten 12 Monate, Arten (transactionType) und Kauf/Verkauf
 * (acquiredDisposed) als Haeufigkeit, Anteil mit Preis, Waehrung und Quelle. Insider sind Personen: Datenschutz.
 *
 * Guthaben: vor dem ersten Credit gelesen (0 Credits); vor jedem Abruf muss es nach Abzug des Verbrauchten >= 1.000 sein.
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-insider-probe.mjs --out=/abs/dir --keys=XETR_SAP,XETR_SIE --budget=75
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const CAPABILITY = "ownership/insider-transactions";
export const FLOOR = 1000;
export const DEFAULT_KEYS = ["XETR_SAP", "XETR_SIE", "XETR_RHM", "XETR_ADS", "XETR_DBK"];

const month = (s) => (typeof s === "string" && /^\d{4}-\d{2}/.test(s) ? s.slice(0, 7) : null);
function tally(list, f) { const m = {}; for (const x of list) { const k = f(x); if (k !== null && k !== undefined && k !== "") m[k] = (m[k] || 0) + 1; } return m; }

/** Zeilen einer Antwort -> nur Zaehlungen. today: YYYY-MM-DD (fuer das 12-Monats-Fenster). */
export function summarize(body, today) {
  const rows = Array.isArray(body && body.data) ? body.data : Array.isArray(body) ? body : [];
  const pag = (body && (body.pagination || body.meta)) || {};
  const filed = rows.map((r) => month(r && (r.filingDate || r.transactionDate))).filter(Boolean).sort();
  const from = month(new Date(Date.parse(today + "T00:00:00Z") - 365 * 864e5).toISOString());
  const recent = rows.filter((r) => { const m = month(r && (r.filingDate || r.transactionDate)); return m && m >= from; });
  const lagDays = rows.map((r) => (r && r.filingDate && r.transactionDate ? (Date.parse(r.filingDate) - Date.parse(r.transactionDate)) / 864e5 : null)).filter((x) => Number.isFinite(x) && x >= 0).sort((a, b) => a - b);
  return {
    rows: rows.length, totalCount: Number.isFinite(Number(pag.totalCount)) ? Number(pag.totalCount) : null,
    firstMonth: filed[0] || null, lastMonth: filed[filed.length - 1] || null,
    last12Months: recent.length, perMonth12: tally(recent, (r) => month(r.filingDate || r.transactionDate)),
    types: tally(rows, (r) => r && r.transactionType), acquiredDisposed: tally(rows, (r) => r && r.acquiredDisposed),
    withPrice: rows.filter((r) => r && (Number(r.priceLow) > 0 || Number(r.priceHigh) > 0)).length,
    withValue: rows.filter((r) => r && Number(r.transactionValue) > 0).length,
    withSources: rows.filter((r) => r && Array.isArray(r.sources) && r.sources.length).length,
    currencies: tally(rows, (r) => r && r.currency),
    distinctHolders: new Set(rows.map((r) => r && r.holderId).filter(Boolean)).size,
    medianFilingLagDays: lagDays.length ? lagDays[lagDays.length >> 1] : null
  };
}

export function markdown(rep) {
  const L = ["# Stichprobe Insider-Geschaefte (Fiscal.ai)", "",
    `Credits ${rep.ledger.used} von ${rep.ledger.budget}; Guthaben vor dem Lauf ${rep.ledger.balance ?? "unbekannt"}, Untergrenze ${FLOOR}${rep.ledger.fatal ? `; Abbruch ${rep.ledger.fatal.code || rep.ledger.fatal.status}` : ""}.`, "",
    "| Schluessel | Zeilen | gesamt | erste | letzte | 12 Monate | Personen | mit Preis | mit Quelle | Meldeverzug (Median, Tage) | Fehler |",
    "|---|---:|---:|---|---|---:|---:|---:|---:|---:|---|"];
  for (const r of rep.rows) {
    const s = r.summary || {};
    L.push(`| ${r.companyKey} | ${s.rows ?? "–"} | ${s.totalCount ?? "–"} | ${s.firstMonth ?? "–"} | ${s.lastMonth ?? "–"} | ${s.last12Months ?? "–"} | ${s.distinctHolders ?? "–"} | ${s.withPrice ?? "–"} | ${s.withSources ?? "–"} | ${s.medianFilingLagDays ?? "–"} | ${r.error || "–"} |`);
  }
  L.push("", "Je Monat (letzte 12 Monate), Arten und Kauf/Verkauf:", "");
  for (const r of rep.rows) if (r.summary) L.push(`- ${r.companyKey}: Monate ${JSON.stringify(r.summary.perMonth12)}; Arten ${JSON.stringify(r.summary.types)}; A/D ${JSON.stringify(r.summary.acquiredDisposed)}; Waehrung ${JSON.stringify(r.summary.currencies)}`);
  L.push("", "Keine Namen, Betraege oder Rohzeilen gespeichert.");
  return L.join("\n") + "\n";
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const keys = (arg("keys", "") || DEFAULT_KEYS.join(",")).split(",").map((s) => s.trim()).filter((s) => /^[A-Z]{3,6}_[A-Z0-9.]{1,12}$/.test(s)).slice(0, 10);
  const budget = Number(arg("budget", "75"));
  if (!(budget > 0 && budget <= 150)) throw new Error("--budget zwischen 1 und 150");
  const today = new Date().toISOString().slice(0, 10);
  mkdirSync(out, { recursive: true });
  if (process.argv.includes("--dry-run")) { console.log(`Plan: ${keys.join(",")}, hoechstens ${keys.length * 15} Credits (Budget ${budget}).`); return; }
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
  const { readBalance } = await import("./credit-balance.mjs");
  const bal = await fetch("https://api.firecrawl.dev/v2/team/credit-usage", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(30000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const balance = bal ? readBalance(bal).remaining : null;
  if (!Number.isFinite(balance)) throw new Error("Guthaben nicht lesbar - kein Abruf");
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  const ledger = { budget, used: 0, calls: 0, fatal: null, balance, pauseMs: 1500 };
  const rep = { generatedAt: new Date().toISOString(), ledger, rows: [] };
  for (const k of keys) {
    if (ledger.fatal) break;
    if (balance - ledger.used - 15 < FLOOR) { rep.rows.push({ companyKey: k, error: "GUTHABEN_UNTERGRENZE" }); continue; }
    const r = await callFiscal(key, CAPABILITY, { companyKey: k, pageNumber: 1, pageSize: 250 }, ledger);
    if (r.skipped) { rep.rows.push({ companyKey: k, error: "BUDGET" }); continue; }
    rep.rows.push(r.error ? { companyKey: k, error: String(r.error.code || r.error.status) } : { companyKey: k, summary: summarize(r.body, today) });
    console.log(`${k}: Credits ${ledger.used}`);
  }
  /* Bericht auch ins Log: die Zusammenfassung eines Laufs ist ueber die API nicht lesbar (Lauf 51105280016). Nur Zaehlungen. */
  const md = markdown(rep);
  writeFileSync(join(out, "summary.md"), md);
  console.log(md);
  console.log(`Fertig: ${rep.rows.length} Titel, ${ledger.used} Credits.`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
