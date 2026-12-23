#!/usr/bin/env node
/* Stichprobentest: deckt Fiscal.ai (ueber Firecrawl Alexandria) die europaeischen Kurs- und Fundamentallücken?
 *
 * - Ruft nur den Anbieter fiscal-ai auf, mit harter Credit-Obergrenze (--budget).
 * - Vergleicht Fiscal.ai-Tageskurse mit den Marketstack-Schluessen in discover/data/europe/series-long.
 * - Speichert KEINE Rohdaten und KEINE Kurse: Ausgabe sind nur Zaehlungen, Datumsangaben und Verhaeltnisse
 *   (Lizenz Fiscal.ai Schedule D: keine Weitergabe der Rohdaten; das Repo und seine Artefakte sind oeffentlich).
 *
 * Aufruf:
 *   node scripts/firecrawl/fiscal-sample-test.mjs --out=/abs/dir --dry-run
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-sample-test.mjs --out=/abs/dir --budget=200
 */
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const API = "https://api.firecrawl.dev/v2/scrape";
const PROVIDER = "fiscal-ai";

// Credits je Aufruf laut Alexandria-OpenAPI (x-firecrawl-capabilities, abgerufen 19.12.2026).
export const CREDITS = Object.freeze({
  "events/calendar": 15, // Terminkalender, bis zu 250 Termine je Seite (europe-earnings-calendar.mjs)
  "events/transcript": 30, // Mitschrift einer Telefonkonferenz (fiscal-transcript-probe.mjs)
  "ownership/insider-transactions": 15, // Insider-Geschaefte, bis zu 250 je Seite (fiscal-insider-probe.mjs)
  "prices/daily": 1,
  "financials/income-statement": 1,
  "financials/balance-sheet": 1,
  "financials/cash-flow-statement": 1,
  "company/list": 0, // Verzeichnis (fiscal-key-search.mjs), laut Alexandria-Katalog 0 Credits
});

// Fehler, nach denen weitere Aufrufe sinnlos sind (Konto, Bedingungen, Tarif).
const FATAL = /THIRD_PARTY_DATA_TERMS_REQUIRED|paid_plan_required|unauthori[sz]ed|invalid.?api.?key|insufficient.?credits|payment.?required/i;

// Feste Zusatzfaelle: Kontrollen, bekannte Problemfaelle, Maerkte ohne Titel im Katalog.
export const FIXED = Object.freeze([
  { ticker: "SAP.DE", mic: "XETR", reason: "Kontrolle DAX" },
  { ticker: "ALV.DE", mic: "XETR", reason: "Kontrolle DAX (Allianz)" },
  { ticker: "DGR.DE", mic: "XETR", reason: "gesperrte Historie (Identitaet)" },
  { ticker: "KA8.DE", mic: "XETR", reason: "gesperrte Historie (Identitaet)" },
  { ticker: "EUZ.DE", mic: "XETR", reason: "Split 3:1 (08/2025) fehlt bei Marketstack" },
  { ticker: "AC.PA", mic: "XPAR", reason: "Pariser Symbolwechsel .PA/.XPAR" },
  { ticker: "MC.PA", mic: "XPAR", reason: "Pariser Symbolwechsel .PA/.XPAR" },
  { ticker: "SHEL.L", mic: "XLON", reason: "UK fehlt im Katalog" },
  { ticker: "AZN.L", mic: "XLON", reason: "UK fehlt im Katalog" },
  { ticker: "ULVR.L", mic: "XLON", reason: "UK fehlt im Katalog" },
  { ticker: "NOKIA.HE", mic: "XHEL", reason: "Finnland fehlt im Katalog" },
  { ticker: "EQNR.OL", mic: "XOSL", reason: "Norwegen fehlt im Katalog" },
]);

export function companyKey(ticker, mic) {
  const base = String(ticker).split(".")[0].trim().toUpperCase();
  if (!base || !/^[A-Z]{4}$/.test(mic)) throw new Error(`ungueltig: ${ticker} ${mic}`);
  return `${mic}_${base}`;
}

function weekdaysBetween(a, b) {
  let n = 0;
  for (let d = new Date(a + "T00:00:00Z"); d <= new Date(b + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + 1)) {
    const w = d.getUTCDay(); if (w !== 0 && w !== 6) n++;
  }
  return n;
}

/** Dichte der Marketstack-Reihe: Punkte je Wochentag in der eigenen Spanne (1 = keine Luecke ausser Feiertagen). */
export function density(points) {
  if (!points.length) return 0;
  return points.length / weekdaysBetween(points[0][0], points[points.length - 1][0]);
}

export function loadMarketstack(root = ROOT) {
  const cat = JSON.parse(readFileSync(join(root, "discover/data/europe/catalog.json"), "utf8"));
  const dir = join(root, "discover/data/europe/series-long");
  const files = new Set(readdirSync(dir));
  const out = new Map();
  for (const s of cat.securities) {
    const mic = s.listings?.[0]?.mic;
    const file = `${s.securityId}.json`;
    const points = files.has(file) ? JSON.parse(readFileSync(join(dir, file), "utf8")).points || [] : [];
    out.set(s.ticker, { ticker: s.ticker, mic, name: s.name, points });
  }
  return out;
}

/** Stichprobe: je Nicht-XETR-Markt der luecken-reichste Titel, sechs luecken-reichste XETR-Titel, dazu FIXED. */
export function buildSample(ms, { xetr = 6 } = {}) {
  const rows = [...ms.values()].filter((r) => r.points.length >= 250).map((r) => ({ ...r, density: density(r.points) }));
  const byMic = new Map();
  for (const r of rows) (byMic.get(r.mic) || byMic.set(r.mic, []).get(r.mic)).push(r);
  const picks = [];
  for (const [mic, list] of [...byMic].sort()) {
    list.sort((a, b) => a.density - b.density || a.ticker.localeCompare(b.ticker));
    for (const r of list.slice(0, mic === "XETR" ? xetr : 1)) picks.push({ ticker: r.ticker, mic, reason: `luecken-reich (Dichte ${r.density.toFixed(3)})` });
  }
  const seen = new Set(picks.map((p) => p.ticker));
  for (const f of FIXED) if (!seen.has(f.ticker)) { picks.push({ ...f }); seen.add(f.ticker); }
  return picks.map((p) => ({ ...p, companyKey: companyKey(p.ticker, p.mic), inCatalog: ms.has(p.ticker) }));
}

const DATE_KEYS = ["date", "tradeDate", "priceDate", "tradingDate", "day", "timestamp"];
const CLOSE_KEYS = ["close", "closePrice", "adjClose", "adjustedClose", "price", "last"];

/** Tagesbalken aus der Antwort ziehen; meldet nur die gefundenen Feldnamen, nie Werte. */
export function extractBars(body) {
  const list = Array.isArray(body?.prices) ? body.prices : Array.isArray(body?.data) ? body.data : Array.isArray(body) ? body : [];
  const first = list.find((x) => x && typeof x === "object") || {};
  const dk = DATE_KEYS.find((k) => k in first);
  const ck = CLOSE_KEYS.find((k) => k in first);
  const bars = [];
  if (dk && ck) for (const x of list) {
    const d = String(x[dk] ?? "").slice(0, 10); const c = Number(x[ck]);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && Number.isFinite(c) && c > 0) bars.push([d, c]);
  }
  bars.sort((a, b) => a[0].localeCompare(b[0]));
  return { bars, fields: Object.keys(first).sort(), dateKey: dk || null, closeKey: ck || null };
}

const median = (xs) => { if (!xs.length) return null; const s = [...xs].sort((a, b) => a - b); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/** Vergleich ohne Kurswerte in der Ausgabe. Fiscal.ai ist split-bereinigt, Marketstack roh: Abweichungen
 *  werden als Verhaeltnis gemessen, Spruenge im Verhaeltnis zaehlen als Bruch (Split oder Datenfehler). */
export function compareSeries(fiscal, ms) {
  const res = { fiscalBars: fiscal.length, fiscalFirst: fiscal[0]?.[0] || null, fiscalLast: fiscal.at(-1)?.[0] || null,
    msBars: ms.length, msFirst: ms[0]?.[0] || null, msLast: ms.at(-1)?.[0] || null };
  if (!fiscal.length || !ms.length) return res;
  const msMap = new Map(ms); const fMap = new Map(fiscal);
  const lo = res.msFirst, hi = res.msLast;
  const fIn = fiscal.filter(([d]) => d >= lo && d <= hi);
  res.gapDaysFilledByFiscal = fIn.filter(([d]) => !msMap.has(d)).length;
  res.msOnlyDays = ms.filter(([d]) => d >= (res.fiscalFirst) && d <= (res.fiscalLast) && !fMap.has(d)).length;
  res.extraHistoryYears = res.fiscalFirst < lo ? Number(((Date.parse(lo) - Date.parse(res.fiscalFirst)) / 3.15576e10).toFixed(1)) : 0;
  const ratios = fIn.filter(([d]) => msMap.has(d)).map(([d, c]) => [d, c / msMap.get(d)]);
  res.overlapDays = ratios.length;
  if (!ratios.length) return res;
  const recent = median(ratios.slice(-60).map((r) => r[1]));
  res.recentRatio = Number(recent.toFixed(4));
  res.agreeShareRecentBasis = Number((ratios.filter(([, r]) => Math.abs(r / recent - 1) < 0.005).length / ratios.length).toFixed(4));
  let breaks = 0;
  for (let i = 1; i < ratios.length; i++) if (Math.abs(ratios[i][1] / ratios[i - 1][1] - 1) > 0.02) breaks++;
  res.ratioBreaks = breaks;
  return res;
}

const CONCEPTS = { revenue: /revenue|sales/, netIncome: /net ?income|profit/, operatingCashFlow: /operating/, totalAssets: /total ?assets/, equity: /equity/, eps: /\beps\b|per share/, debt: /debt|borrowing/ };

/** Fundamentaldaten: nur Struktur (Perioden, Jahre, Kennzahl-Abdeckung), keine Werte. */
export function summarizeFinancials(body) {
  const data = Array.isArray(body?.data) ? body.data : [];
  const metrics = Array.isArray(body?.metrics) ? body.metrics : [];
  const periods = { annual: 0, quarterly: 0, other: 0 }; const years = [];
  for (const p of data) {
    const t = String(p?.periodType ?? p?.period ?? p?.periodLabel ?? "").toLowerCase();
    if (/annual|fy|year/.test(t) && !/semi/.test(t)) periods.annual++; else if (/quarter|q[1-4]/.test(t)) periods.quarterly++; else periods.other++;
    const y = Number(p?.fiscalYear ?? String(p?.periodEndDate ?? p?.periodEnd ?? p?.reportDate ?? "").slice(0, 4));
    if (Number.isFinite(y) && y > 1900) years.push(y);
  }
  const names = JSON.stringify(metrics).toLowerCase();
  const concepts = Object.fromEntries(Object.entries(CONCEPTS).map(([k, re]) => [k, re.test(names)]));
  return { template: body?.reportingTemplate ?? null, metricCount: metrics.length, periodRows: data.length, periods,
    firstYear: years.length ? Math.min(...years) : null, lastYear: years.length ? Math.max(...years) : null,
    concepts, periodFields: Object.keys(data[0] || {}).slice(0, 25).sort() };
}

function errorOf(status, json) {
  const r = json?.data?.alexandria?.[0] ?? json?.alexandria?.[0];
  const e = r?.error ?? json?.error ?? (json?.success === false ? json?.message ?? "success=false" : null);
  const code = r?.code ?? json?.code ?? (typeof e === "object" ? e?.code : null);
  if (status >= 400 || e) return { status, code: code ?? null, message: String(typeof e === "object" ? e?.message ?? JSON.stringify(e) : e ?? `HTTP ${status}`).slice(0, 300) };
  return null;
}

export async function callFiscal(key, capability, options, ledger) {
  const cost = CREDITS[capability];
  if (ledger.used + cost > ledger.budget) return { skipped: "BUDGET" };
  ledger.used += cost; ledger.calls++;
  await new Promise((r) => setTimeout(r, ledger.pauseMs)); // Free-Plan: 10 Anfragen je Minute
  let res, json;
  try {
    res = await fetch(API, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ alexandria: { provider: PROVIDER, capability, options } }), signal: AbortSignal.timeout(60000) });
    json = await res.json().catch(() => null);
  } catch (e) { return { error: { status: 0, code: "NETWORK", message: String(e?.message || e).slice(0, 200) } }; }
  const err = errorOf(res.status, json);
  if (err) { if (FATAL.test(`${err.code} ${err.message}`) || res.status === 401 || res.status === 402) ledger.fatal = err; return { error: err }; }
  return { body: json?.data?.alexandria?.[0]?.data ?? json?.alexandria?.[0]?.data ?? null };
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

function markdown(report) {
  const L = [`# Fiscal.ai-Stichprobe (Firecrawl Alexandria), ${report.generatedAt}`, "",
    `Credits: ${report.ledger.used} von ${report.ledger.budget} verbraucht (geschaetzt nach Listenpreis), ${report.ledger.calls} Aufrufe.`,
    report.ledger.fatal ? `**Abbruch:** ${report.ledger.fatal.code || ""} ${report.ledger.fatal.message}` : "", "",
    "| Titel | Fiscal-Key | Grund | Fiscal-Balken | Fiscal ab | MS ab | Luecken gefuellt | nur MS | Ueberlappung | Uebereinstimmung | Brueche | GuV Jahre/Quartale | Fehler |",
    "|---|---|---|---:|---|---|---:|---:|---:|---:|---:|---|---|"];
  for (const r of report.rows) {
    const c = r.compare || {}; const f = r.financials?.["financials/income-statement"];
    L.push(`| ${r.ticker} | ${r.companyKey} | ${r.reason} | ${c.fiscalBars ?? "–"} | ${c.fiscalFirst ?? "–"} | ${c.msFirst ?? "–"} | ${c.gapDaysFilledByFiscal ?? "–"} | ${c.msOnlyDays ?? "–"} | ${c.overlapDays ?? "–"} | ${c.agreeShareRecentBasis ?? "–"} | ${c.ratioBreaks ?? "–"} | ${f && !f.error ? `${f.periods.annual}/${f.periods.quarterly} (${f.firstYear ?? "?"}–${f.lastYear ?? "?"})` : "–"} | ${(r.errors || []).map((e) => `${e.capability}: ${e.code || e.status}`).join("; ")} |`);
  }
  L.push("", "Keine Kurse oder Rohdaten gespeichert. Uebereinstimmung = Anteil der gemeinsamen Tage, deren Verhaeltnis Fiscal/Marketstack innerhalb 0,5 % des juengsten Verhaeltnisses liegt (Fiscal ist split-bereinigt, Marketstack roh). Brueche = Spruenge des Verhaeltnisses > 2 % (Split oder Datenfehler).");
  return L.filter((x) => x !== null).join("\n") + "\n";
}

async function main() {
  const out = arg("out"); const budget = Number(arg("budget", "200")); const dry = process.argv.includes("--dry-run");
  if (!out || !isAbsolute(out)) throw new Error("--out=/absoluter/pfad erforderlich");
  if (!(budget > 0 && budget <= 1000)) throw new Error("--budget muss zwischen 1 und 1000 liegen");
  mkdirSync(out, { recursive: true });
  const ms = loadMarketstack();
  const sample = buildSample(ms);
  const planned = 1 + sample.length * 4;
  if (dry) {
    writeFileSync(join(out, "plan.json"), JSON.stringify({ sample, plannedCredits: planned }, null, 1));
    console.log(`Stichprobe ${sample.length} Titel, geplant ${planned} Credits.`); return;
  }
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(arg("pause-ms", "6500")) };
  const report = { generatedAt: new Date().toISOString(), provider: PROVIDER, plannedCredits: planned, ledger, rows: [] };
  // Vorpruefung: ein Balken SAP, deckt Bedingungen/Tarif/Key auf, bevor das Budget laeuft.
  const pre = await callFiscal(key, "prices/daily", { companyKey: "XETR_SAP", latest: true }, ledger);
  report.preflight = pre.error ? { error: pre.error } : { ok: true, fields: extractBars(pre.body).fields };
  for (const s of sample) {
    if (ledger.fatal) break;
    const row = { ...s, errors: [], financials: {} };
    const p = await callFiscal(key, "prices/daily", { companyKey: s.companyKey, startDate: "1990-01-01", endDate: report.generatedAt.slice(0, 10) }, ledger);
    if (p.error) row.errors.push({ capability: "prices/daily", ...p.error });
    else if (p.body) { const x = extractBars(p.body); row.priceFields = x.fields; row.listing = { exchangeCode: p.body.exchangeCode ?? null, currency: p.body.tradingCurrency ?? null, mic: p.body.operatingMic ?? p.body.segmentMic ?? null, status: p.body.tradingStatus ?? null };
      row.compare = compareSeries(x.bars, ms.get(s.ticker)?.points || []); }
    for (const cap of ["financials/income-statement", "financials/balance-sheet", "financials/cash-flow-statement"]) {
      if (ledger.fatal) break;
      const r = await callFiscal(key, cap, { companyKey: s.companyKey, periodType: "annual,quarterly" }, ledger);
      if (r.error) { row.errors.push({ capability: cap, ...r.error }); row.financials[cap] = { error: r.error.code || r.error.status }; }
      else if (r.skipped) row.financials[cap] = { skipped: r.skipped };
      else row.financials[cap] = summarizeFinancials(r.body);
    }
    report.rows.push(row);
    console.log(`${s.ticker} ${s.companyKey}: ${row.compare?.fiscalBars ?? 0} Balken, Fehler ${row.errors.length}, Credits ${ledger.used}`);
  }
  writeFileSync(join(out, "summary.json"), JSON.stringify(report, null, 1));
  writeFileSync(join(out, "summary.md"), markdown(report));
  console.log(`Fertig: ${report.rows.length} Titel, ${ledger.used} Credits${ledger.fatal ? `, Abbruch ${ledger.fatal.code || ledger.fatal.status}` : ""}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
