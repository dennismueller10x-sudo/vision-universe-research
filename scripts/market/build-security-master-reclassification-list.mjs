#!/usr/bin/env node
/**
 * Umklassifizierungsfreigabe für das Übernahme-Gate (scripts/market/security-master-refresh-gate.mjs,
 * --approved-reclassifications). Für Typwechsel, die der Anbieter bei GLEICHER Klassifikator-Version liefert
 * (Steuerung 03.12.2026, Anlass Lauf 46853480969: 106 Titel EQUITY_COMMON → ETF).
 *
 *   node scripts/market/build-security-master-reclassification-list.mjs --prev <us-security-master.json>
 *        --next <us-security-master.json> --nasdaq-directory <nasdaqtraded.txt> [--sec-mf <company_tickers_mf.json>]
 *        [--sec-names <json {cik: name}>] --source-run <text> --decided-by <text> --out <datei>
 *
 * Aufgenommen wird nur ein Typwechsel NACH "ETF" mit einem unabhängigen Beleg:
 *   NASDAQTRADER_SYMBOL_DIRECTORY  Zeile im Symbolverzeichnis mit ETF = Y (Name und Flag stehen im Eintrag), oder
 *   SEC_COMPANY_TICKERS_MF         Kürzel ist eine Anteilsklasse einer registrierten Investmentgesellschaft (CIK, Serie, Klasse)
 * Alles andere (anderes Ziel, kein Beleg, Testemission) landet unter "unbelegt" und wird NICHT freigegeben.
 * Der Anbieterbeleg (Tiingo supported_tickers, assetType vorher/nachher) steht je Eintrag unter evidence.provider.
 * Rein lesend außer --out; kein Netzzugriff (die Belegdateien werden vorher abgerufen und als Datei übergeben).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { compareMasters, APPROVED_RECLASSIFICATIONS_SCHEMA } from "./security-master-refresh-gate.mjs";

/** Symbolverzeichnis (nasdaqtraded.txt, Pipe-getrennt) → Map Symbol → {line, name, etf, test}; dazu die Erstellungszeit. */
export function parseNasdaqDirectory(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = lines[0].split("|");
  const col = (n) => { const i = head.indexOf(n); if (i < 0) throw new Error(`Spalte ${n} fehlt im Symbolverzeichnis`); return i; };
  const sym = col("Symbol"), name = col("Security Name"), etf = col("ETF"), test = col("Test Issue");
  const by = new Map();
  let created = null;
  for (const l of lines.slice(1)) {
    if (l.startsWith("File Creation Time")) { created = l.split("|")[0].replace("File Creation Time: ", "").trim(); continue; }
    const f = l.split("|");
    if (f.length > etf) by.set(f[sym], { line: l, name: f[name], etf: f[etf], test: f[test] });
  }
  return { by, created };
}

/** company_tickers_mf.json (fields/data) → Map Symbol → {cik, seriesId, classId}. */
export function parseSecMf(doc) {
  const f = doc.fields, by = new Map();
  for (const r of doc.data || []) by.set(r[f.indexOf("symbol")], { cik: r[f.indexOf("cik")], seriesId: r[f.indexOf("seriesId")], classId: r[f.indexOf("classId")] });
  return by;
}

const rowsOf = (m, id) => m.rows.filter((r) => r.baseline_security_id === id);

export function buildReclassifications({ prev, next, prevSha256, directory, secMf = new Map(), secNames = {}, sourceRun, decidedBy }) {
  if (prev.version !== next.version) throw new Error(`Versionswechsel ${prev.version} → ${next.version}: dafür gilt die Sonderfreigabe, nicht diese Liste`);
  const cmp = compareMasters(prev, next);
  const flips = new Map(cmp.eligibilityFlips.map((x) => [x.securityId, x]));
  const reclassifications = [], unbelegt = [];
  for (const c of cmp.instrumentTypeChanges) {
    const ticker = c.securityId.replace(/^ref_/, "");
    const pr = rowsOf(prev, c.securityId), nr = rowsOf(next, c.securityId);
    const provider = { source: "TIINGO_SUPPORTED_TICKERS", assetType: { from: [...new Set(pr.map((r) => r.asset_type))].join("|"), to: [...new Set(nr.map((r) => r.asset_type))].join("|") }, canonicalIds: [...new Set(nr.map((r) => r.canonical_id))] };
    const d = directory.by.get(ticker), m = secMf.get(ticker);
    let evidence = null;
    if (c.to === "ETF" && d && d.etf === "Y" && d.test === "N") evidence = { source: "NASDAQTRADER_SYMBOL_DIRECTORY", ref: `nasdaqtraded.txt, File Creation Time ${directory.created}`, name: d.name, line: d.line, provider };
    else if (c.to === "ETF" && !d && m) evidence = { source: "SEC_COMPANY_TICKERS_MF", ref: `company_tickers_mf.json: CIK ${m.cik}, Serie ${m.seriesId}, Klasse ${m.classId} (Anteilsklasse einer registrierten Investmentgesellschaft)`, name: secNames[String(m.cik)] || null, provider };
    if (!evidence) { unbelegt.push({ securityId: c.securityId, ticker, from: c.from, to: c.to, directory: d ? { etf: d.etf, test: d.test, name: d.name } : null, secMf: m || null }); continue; }
    const f = flips.get(c.securityId);
    reclassifications.push({ securityId: c.securityId, ticker, from: c.from, to: c.to, eligibility: f ? { from: f.from, to: f.to } : null, evidence });
  }
  return {
    schema: APPROVED_RECLASSIFICATIONS_SCHEMA, version: prev.version, prevMasterSha256: prevSha256, sourceRun, decidedBy,
    counts: { instrumentTypeChanges: cmp.instrumentTypeChanges.length, eligibilityFlips: cmp.eligibilityFlips.length, reclassifications: reclassifications.length, withEligibility: reclassifications.filter((x) => x.eligibility).length, unbelegt: unbelegt.length },
    reclassifications, unbelegt,
  };
}

function main() {
  const argv = process.argv.slice(2), arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  for (const k of ["--prev", "--next", "--nasdaq-directory", "--source-run", "--decided-by", "--out"]) if (!arg(k)) { console.error(`${k} fehlt`); process.exit(2); }
  const prevBytes = readFileSync(arg("--prev"));
  const doc = buildReclassifications({
    prev: JSON.parse(prevBytes), next: JSON.parse(readFileSync(arg("--next"), "utf8")),
    prevSha256: createHash("sha256").update(prevBytes).digest("hex"),
    directory: parseNasdaqDirectory(readFileSync(arg("--nasdaq-directory"), "utf8")),
    secMf: arg("--sec-mf") ? parseSecMf(JSON.parse(readFileSync(arg("--sec-mf"), "utf8"))) : new Map(),
    secNames: arg("--sec-names") ? JSON.parse(readFileSync(arg("--sec-names"), "utf8")) : {},
    sourceRun: arg("--source-run"), decidedBy: arg("--decided-by"),
  });
  writeFileSync(arg("--out"), JSON.stringify(doc, null, 1) + "\n");
  console.log(`Umklassifizierungen: ${JSON.stringify(doc.counts)}`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main();
