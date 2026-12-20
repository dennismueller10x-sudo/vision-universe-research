#!/usr/bin/env node
/* Schluessel-Probe: kennt Fiscal.ai (Firecrawl Alexandria) einen companyKey, und wie tief ist die Tageskurs-Historie?
 *
 * Fuer Indexmitglieder, die Marketstack nicht bedient (HTTP 422), prueft je Schluessel ein prices/daily-Aufruf
 * (1 Credit, ganze Historie): gefunden ja/nein, Zahl der Tagesbalken, erstes/letztes Datum, Handelswaehrung,
 * Handelsplatz, Status, Feldnamen der Balken und ob die Antwort eine ISIN nennt, die zur erwarteten passt.
 * Ausgabe nur Zaehlungen, Datumsangaben und Feldnamen, KEINE Kurse (core/rights/fiscal-display.json).
 *
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-key-probe.mjs --out=/abs/dir --keys=XETR_SHA0:DE000SHA0100,XETR_TKMS --budget=20
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { join, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { fiscalBars } from "./europe-close-fill.mjs";

export const HARD_CAP = 20;
const ID_KEYS = ["isin", "ISIN", "isinCode", "securityIsin"];

/** Beschreibung einer prices/daily-Antwort ohne Kurswerte. */
export function describeProbe(body, expectedIsin = null) {
  const { bars, currency } = fiscalBars(body);
  const dates = [...bars.keys()].sort();
  const list = Array.isArray(body?.prices) ? body.prices : Array.isArray(body?.data) ? body.data : [];
  const fields = Object.keys(list.find((x) => x && typeof x === "object") || {}).sort();
  const isinKey = ID_KEYS.find((k) => typeof body?.[k] === "string");
  const isin = isinKey ? body[isinKey].toUpperCase() : null;
  const str = (k) => (typeof body?.[k] === "string" ? body[k] : null);
  return { bars: bars.size, firstDate: dates[0] || null, lastDate: dates.at(-1) || null, currency, fields,
    topKeys: Object.keys(body || {}).filter((k) => k !== "prices" && k !== "data").sort(),
    exchangeCode: str("exchangeCode"), mic: str("operatingMic") || str("segmentMic"), status: str("tradingStatus"), name: str("companyName") || str("name"),
    responseIsin: isin, isinMatch: expectedIsin && isin ? isin === expectedIsin : null };
}

export function markdown(r) {
  const L = [`# Fiscal-Schluesselprobe (${r.now})`, "", `Credits: ${r.credits} von ${r.budget}.`, "",
    "| Schluessel | erwartete ISIN | Ergebnis | Balken | ab | bis | Waehrung | MIC/Boerse | Status | ISIN in Antwort | Name | Felder |", "|---|---|---|---:|---|---|---|---|---|---|---|---|"];
  for (const x of r.rows) L.push(`| ${x.key} | ${x.isin || "–"} | ${x.result} | ${x.bars ?? "–"} | ${x.firstDate ?? "–"} | ${x.lastDate ?? "–"} | ${x.currency ?? "–"} | ${[x.mic, x.exchangeCode].filter(Boolean).join("/") || "–"} | ${x.status ?? "–"} | ${x.isinMatch === null || x.isinMatch === undefined ? "–" : x.isinMatch ? "passt" : "ABWEICHEND"} | ${x.name ?? "–"} | ${(x.fields || []).join(" ")} |`);
  L.push("", "Keine Kurse ausgegeben (core/rights/fiscal-display.json).");
  return L.join("\n") + "\n";
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw Error("--out=/abs erforderlich");
  const budget = Number(arg("budget", "10")); if (!(budget > 0 && budget <= HARD_CAP)) throw Error(`--budget zwischen 1 und ${HARD_CAP}`);
  const keys = String(arg("keys", "")).split(",").map((x) => x.trim()).filter(Boolean).map((x) => { const [key, isin] = x.split(":"); return { key, isin: isin || null }; });
  if (!keys.length || keys.some((k) => !/^[A-Z]{4}_[A-Z0-9.]{1,12}$/.test(k.key))) throw Error("--keys=MIC_SYMBOL[:ISIN],...");
  const apiKey = process.env.FIRECRAWL_API_KEY; if (!apiKey) throw Error("FIRECRAWL_API_KEY fehlt");
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 6500) };
  const now = new Date().toISOString(), rows = [];
  for (const k of keys) {
    if (ledger.fatal) break;
    const r = await callFiscal(apiKey, "prices/daily", { companyKey: k.key, startDate: "1990-01-01", endDate: now.slice(0, 10) }, ledger);
    if (r.skipped) { rows.push({ ...k, result: "BUDGET" }); continue; }
    if (r.error) { rows.push({ ...k, result: "FEHLER " + (r.error.code || r.error.status) }); continue; }
    const d = describeProbe(r.body, k.isin);
    rows.push({ ...k, result: d.bars ? "GEFUNDEN" : "LEER", ...d });
  }
  const report = { now, budget, credits: ledger.used, rows };
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "summary.md"), markdown(report));
  console.log(markdown(report));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
