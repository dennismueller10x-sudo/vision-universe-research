#!/usr/bin/env node
/* Test 2: Fiscal.ai (Firecrawl Alexandria) fuer alle deutschen (XETR) Katalogtitel.
 *
 * Fragen: (1) Liefert Fiscal.ai Tageshoch/-tief? (2) Wie viele Marketstack-Fehltage fuellt es?
 * (3) Wie viele deutsche Titel erfuellen danach Technical/Supertrader-Mindestanforderungen?
 * (4) Wie vollstaendig sind Fundamentaldaten bei Nebenwerten?
 *
 * Wie Test 1: harte Credit-Obergrenze, Abbruch bei Konto-/Bedingungs-/Tariffehlern,
 * KEINE Kurse oder Rohdaten in der Ausgabe (Fiscal.ai Schedule D; Repo und Artefakte sind oeffentlich).
 *
 *   node scripts/firecrawl/fiscal-germany-coverage.mjs --out=/abs/dir --dry-run
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-germany-coverage.mjs --out=/abs/dir --budget=750
 */
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { join, dirname, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadMarketstack, companyKey, compareSeries, summarizeFinancials, callFiscal } from "./fiscal-sample-test.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../../core/europe-exchange-calendar.js");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const STATEMENTS = ["financials/income-statement", "financials/balance-sheet", "financials/cash-flow-statement"];
const CLOSE = ["closePrice", "close", "adjClose", "price"];

/** Feldstatistik ueber alle Balken: wie oft kommt jedes Feld mit Zahlenwert vor (keine Werte). */
export function fieldStats(list) {
  const counts = {};
  for (const b of Array.isArray(list) ? list : []) for (const [k, v] of Object.entries(b || {})) if (v !== null && v !== undefined && v !== "") counts[k] = (counts[k] || 0) + 1;
  return { bars: Array.isArray(list) ? list.length : 0, counts };
}

/** Tagesbalken (Datum, Schluss) aus allen Balken, unabhaengig von der Feldreihenfolge. */
export function barsOf(list) {
  const out = [];
  for (const b of Array.isArray(list) ? list : []) {
    const d = String(b?.date ?? "").slice(0, 10); const k = CLOSE.find((x) => Number(b?.[x]) > 0);
    if (/^\d{4}-\d{2}-\d{2}$/.test(d) && k) out.push([d, Number(b[k])]);
  }
  return out.sort((a, b) => a[0].localeCompare(b[0]));
}

const yearsBack = (date, n) => `${Number(date.slice(0, 4)) - n}${date.slice(4)}`;

/** Fehltage je Titel gegen den Regelkalender; `closures` = marktweit in beiden Quellen fehlende Tage (wohl Schliessungen). */
export function coverage(msDates, fiDates, end, closures = new Set(), mic = "XETR") {
  const all = [...msDates, ...fiDates].sort();
  if (!all.length) return null;
  const first = all[0];
  const msFirst = [...msDates].sort()[0] || null;
  const sessions = Calendar.sessions(mic, first, end).map((s) => s.date).filter((d) => !closures.has(d));
  const inMsSpan = (d) => msFirst && d >= msFirst;
  let msMissing = 0, filled = 0, both = 0;
  for (const d of sessions) {
    if (msDates.has(d)) continue;
    if (inMsSpan(d)) msMissing++;
    if (fiDates.has(d)) { if (inMsSpan(d)) filled++; } else both++;
  }
  const w8 = yearsBack(end, 8);
  const s8 = sessions.filter((d) => d >= w8);
  const ms8 = s8.filter((d) => msDates.has(d)).length;
  const comb8 = s8.filter((d) => msDates.has(d) || fiDates.has(d)).length;
  const last253 = sessions.slice(-253);
  const gaps253Ms = last253.filter((d) => !msDates.has(d)).length;
  const gaps253Comb = last253.filter((d) => !msDates.has(d) && !fiDates.has(d)).length;
  const combBars = sessions.filter((d) => msDates.has(d) || fiDates.has(d)).length;
  const r = { first, msFirst, sessions: sessions.length, msMissing, filledByFiscal: filled, missingInBoth: both,
    fiscalOnlyBeforeMs: msFirst ? [...fiDates].filter((d) => d < msFirst).length : fiDates.size,
    last8y: { sessions: s8.length, msCoverage: s8.length ? +(ms8 / s8.length).toFixed(4) : 0, combinedCoverage: s8.length ? +(comb8 / s8.length).toFixed(4) : 0,
      closeOnlyShare: s8.length ? +((comb8 - ms8) / s8.length).toFixed(4) : 0 },
    gaps253Ms, gaps253Comb };
  const hist8Ms = Boolean(msFirst && msFirst <= w8); const hist8Comb = first <= w8;
  // Technical: >= 300 Balken, keine Luecke in den letzten 253 Sitzungen.
  r.technicalMs = msDates.size >= 300 && gaps253Ms === 0;
  r.technicalCombined = combBars >= 300 && gaps253Comb === 0;
  // Supertrader heute: >= 8 Jahre, Marketstack lueckenlos in den letzten 253, >= 99 % in 8 Jahren (vollstaendige OHLC).
  r.supertraderMs = hist8Ms && gaps253Ms === 0 && r.last8y.msCoverage >= 0.99;
  // Vorgeschlagene Regel: gefuellte Tage (nur Schluss, ohne Hoch/Tief) gekennzeichnet zulaessig, hoechstens 2 % in 8 Jahren.
  r.supertraderCombined = hist8Comb && gaps253Comb === 0 && r.last8y.combinedCoverage >= 0.99 && r.last8y.closeOnlyShare <= 0.02;
  return r;
}

/** Fundamental-Stichprobe: SDAX zuerst, dann Titel ohne Index, nie DAX; deterministisch nach Ticker. */
export function fundamentalSample(catalog, n = 100) {
  const de = catalog.securities.filter((s) => s.listings?.[0]?.mic === "XETR");
  const idx = (s) => new Set((s.indexes || []).map((i) => i.index));
  const sdax = de.filter((s) => idx(s).has("SDAX") && !idx(s).has("DAX")).sort((a, b) => a.ticker.localeCompare(b.ticker));
  const none = de.filter((s) => idx(s).size === 0).sort((a, b) => a.ticker.localeCompare(b.ticker));
  return [...sdax, ...none].slice(0, n).map((s) => s.ticker);
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }
const pct = (a, b) => (b ? `${((100 * a) / b).toFixed(1)} %` : "–");

function markdown(rep) {
  const a = rep.aggregate; const L = [];
  L.push(`# Test 2: Fiscal.ai fuer deutsche Titel (${rep.generatedAt})`, "",
    `Credits: ${rep.ledger.used} von ${rep.ledger.budget} (Listenpreis), ${rep.ledger.calls} Aufrufe.${rep.ledger.fatal ? ` **Abbruch:** ${rep.ledger.fatal.code || ""} ${rep.ledger.fatal.message}` : ""}`, "",
    "## Kurse", "",
    `- Titel abgefragt: ${a.pricesRequested}, gefunden: ${a.pricesFound}, nicht gefunden: ${a.notFound.length}${a.notFound.length ? ` (${a.notFound.slice(0, 40).join(", ")})` : ""}`,
    `- Felder in Fiscal-Tagesbalken (Anteil der Balken): ${Object.entries(a.fieldShare).map(([k, v]) => `${k} ${v}`).join(", ")}`,
    `- Marketstack-Fehltage (Regelkalender, ohne marktweite Schliessungen): ${a.msMissing}; davon von Fiscal gefuellt: ${a.filledByFiscal} (${pct(a.filledByFiscal, a.msMissing)})`,
    `- Marktweit in beiden Quellen fehlende Tage (als Schliessung gewertet): ${a.closures}`,
    `- Zusaetzliche Historie vor Marketstack-Beginn: ${a.fiscalOnlyBeforeMs} Tagesbalken, Median ${a.medianExtraYears} Jahre je Titel`,
    `- Uebereinstimmung Fiscal/Marketstack (Median je Titel): ${a.medianAgree}; Titel mit Uebereinstimmung < 95 %: ${a.lowAgree.length}${a.lowAgree.length ? ` (${a.lowAgree.join(", ")})` : ""}`, "",
    "## Mindestanforderungen (von gefundenen Titeln)", "",
    "| Pruefung | nur Marketstack | Marketstack + Fiscal |", "|---|---:|---:|",
    `| Technical (>= 300 Balken, letzte 253 Sitzungen lueckenlos) | ${a.technicalMs} | ${a.technicalCombined} |`,
    `| Supertrader (>= 8 Jahre, letzte 253 lueckenlos, >= 99 % in 8 J.; kombiniert: <= 2 % nur Schlusskurs) | ${a.supertraderMs} | ${a.supertraderCombined} |`, "",
    "## Fundamentaldaten (Nebenwerte: SDAX, dann ohne Index)", "",
    `- Titel: ${a.fund.requested}, mit GuV: ${a.fund.withIncome}, mit Bilanz: ${a.fund.withBalance}, mit Cashflow: ${a.fund.withCashflow}`,
    `- Median Geschaeftsjahre (GuV): ${a.fund.medianAnnual}; Median Quartale (GuV): ${a.fund.medianQuarterly}; Titel mit >= 8 Quartalen: ${a.fund.atLeast8Quarters}`,
    `- Kennzahlen vorhanden (Titel): ${Object.entries(a.fund.concepts).map(([k, v]) => `${k} ${v}`).join(", ")}`,
    `- Fehlercodes: ${JSON.stringify(a.fund.errors)}`, "",
    "Keine Kurse oder Rohdaten gespeichert; nur Zaehlungen, Datumsangaben und Verhaeltnisse.");
  return L.join("\n") + "\n";
}

const median = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b); return s.length ? s[s.length >> 1] : null; };

async function main() {
  const out = arg("out"); const budget = Number(arg("budget", "750")); const dry = process.argv.includes("--dry-run");
  if (!out || !isAbsolute(out)) throw new Error("--out=/absoluter/pfad erforderlich");
  if (!(budget > 0 && budget <= 1000)) throw new Error("--budget muss zwischen 1 und 1000 liegen");
  mkdirSync(out, { recursive: true });
  const ms = loadMarketstack();
  const catalog = JSON.parse(readFileSync(join(ROOT, "discover/data/europe/catalog.json"), "utf8"));
  const de = [...ms.values()].filter((r) => r.mic === "XETR").sort((a, b) => a.ticker.localeCompare(b.ticker));
  const fund = fundamentalSample(catalog);
  const planned = 1 + de.length + fund.length * STATEMENTS.length;
  if (dry) { writeFileSync(join(out, "plan.json"), JSON.stringify({ prices: de.map((r) => r.ticker), fundamentals: fund, plannedCredits: planned }, null, 1));
    console.log(`Kurse ${de.length}, Fundamentaldaten ${fund.length}, geplant ${planned} Credits.`); return; }
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw new Error("FIRECRAWL_API_KEY fehlt");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(arg("pause-ms", "6500")) };
  const end = new Date().toISOString().slice(0, 10);
  const rep = { generatedAt: new Date().toISOString(), plannedCredits: planned, ledger, rows: [], fundamentals: [] };
  const pre = await callFiscal(key, "prices/daily", { companyKey: "XETR_SAP", latest: true }, ledger);
  rep.preflight = pre.error ? { error: pre.error } : { ok: true };
  const fields = {}; let barsTotal = 0; const series = new Map();
  for (const r of de) {
    if (ledger.fatal) break;
    const ck = companyKey(r.ticker, "XETR");
    const p = await callFiscal(key, "prices/daily", { companyKey: ck, startDate: "1990-01-01", endDate: end }, ledger);
    if (p.skipped) break;
    const row = { ticker: r.ticker, companyKey: ck };
    if (p.error) row.error = p.error.code || p.error.status;
    else { const list = p.body?.prices || []; const fs = fieldStats(list); barsTotal += fs.bars;
      for (const [k, v] of Object.entries(fs.counts)) fields[k] = (fields[k] || 0) + v;
      const bars = barsOf(list); series.set(r.ticker, bars); row.compare = compareSeries(bars, r.points); }
    rep.rows.push(row);
    if (rep.rows.length % 25 === 0) console.log(`Kurse ${rep.rows.length}/${de.length}, Credits ${ledger.used}`);
  }
  // Marktweite Schliessungen: Regelkalender-Sitzung, an der >= 90 % der abgedeckten Titel in beiden Quellen fehlen.
  const sets = new Map([...series].map(([t, b]) => [t, { ms: new Set(ms.get(t).points.map((x) => x[0])), fi: new Set(b.map((x) => x[0])) }]));
  const missCount = new Map(), covCount = new Map();
  for (const { ms: m, fi: f } of sets.values()) {
    const all = [...m, ...f].sort(); if (!all.length) continue;
    for (const { date: d } of Calendar.sessions("XETR", all[0], end)) { covCount.set(d, (covCount.get(d) || 0) + 1); if (!m.has(d) && !f.has(d)) missCount.set(d, (missCount.get(d) || 0) + 1); }
  }
  const closures = new Set([...missCount].filter(([d, n]) => covCount.get(d) >= 5 && n / covCount.get(d) >= 0.9).map(([d]) => d));
  for (const row of rep.rows) { const s = sets.get(row.ticker); if (s) row.coverage = coverage(s.ms, s.fi, end, closures); }
  for (const t of fund) {
    if (ledger.fatal) break;
    const ck = companyKey(t, "XETR"); const f = { ticker: t, companyKey: ck };
    for (const cap of STATEMENTS) {
      if (ledger.fatal) break;
      const r = await callFiscal(key, cap, { companyKey: ck, periodType: "annual,quarterly" }, ledger);
      f[cap] = r.error ? { error: r.error.code || r.error.status } : r.skipped ? { skipped: r.skipped } : summarizeFinancials(r.body);
    }
    rep.fundamentals.push(f);
  }
  const found = rep.rows.filter((r) => r.coverage);
  const sum = (k) => found.reduce((a, r) => a + (r.coverage[k] || 0), 0);
  const cnt = (k) => found.filter((r) => r.coverage[k]).length;
  const ok = (f, cap) => f[cap] && !f[cap].error && !f[cap].skipped && f[cap].periodRows > 0;
  const inc = rep.fundamentals.filter((f) => ok(f, STATEMENTS[0]));
  const concepts = {};
  for (const f of rep.fundamentals) for (const cap of STATEMENTS) if (ok(f, cap)) for (const [k, v] of Object.entries(f[cap].concepts)) if (v) (concepts[k] ||= new Set()).add(f.ticker);
  const errors = {};
  for (const f of rep.fundamentals) for (const cap of STATEMENTS) if (f[cap]?.error) errors[f[cap].error] = (errors[f[cap].error] || 0) + 1;
  rep.aggregate = {
    pricesRequested: rep.rows.length, pricesFound: found.length, notFound: rep.rows.filter((r) => r.error).map((r) => `${r.ticker}:${r.error}`),
    fieldShare: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, `${((100 * v) / Math.max(1, barsTotal)).toFixed(1)} %`])),
    msMissing: sum("msMissing"), filledByFiscal: sum("filledByFiscal"), closures: closures.size, fiscalOnlyBeforeMs: sum("fiscalOnlyBeforeMs"),
    medianExtraYears: median(found.map((r) => r.compare?.extraHistoryYears)), medianAgree: median(found.map((r) => r.compare?.agreeShareRecentBasis)),
    lowAgree: found.filter((r) => (r.compare?.agreeShareRecentBasis ?? 1) < 0.95).map((r) => r.ticker),
    technicalMs: cnt("technicalMs"), technicalCombined: cnt("technicalCombined"), supertraderMs: cnt("supertraderMs"), supertraderCombined: cnt("supertraderCombined"),
    fund: { requested: rep.fundamentals.length, withIncome: inc.length, withBalance: rep.fundamentals.filter((f) => ok(f, STATEMENTS[1])).length,
      withCashflow: rep.fundamentals.filter((f) => ok(f, STATEMENTS[2])).length,
      medianAnnual: median(inc.map((f) => f[STATEMENTS[0]].periods.annual)), medianQuarterly: median(inc.map((f) => f[STATEMENTS[0]].periods.quarterly)),
      atLeast8Quarters: inc.filter((f) => f[STATEMENTS[0]].periods.quarterly >= 8).length,
      concepts: Object.fromEntries(Object.entries(concepts).map(([k, v]) => [k, v.size])), errors },
  };
  writeFileSync(join(out, "summary.json"), JSON.stringify(rep, null, 1));
  writeFileSync(join(out, "summary.md"), markdown(rep));
  console.log(`Fertig: ${found.length}/${rep.rows.length} Kurse, ${rep.fundamentals.length} Fundamental-Titel, ${ledger.used} Credits.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e) => { console.error(e.message); process.exit(1); });
