#!/usr/bin/env node
/* Schluesselsuche (0 Credits): welchen companyKey fuehrt Fiscal.ai fuer Titel, die unter MIC_TICKER nicht gefunden wurden?
 *
 * Fiscal.ai meldet "no company for these identifiers. Find its key with company/list." company/list kostet laut
 * Alexandria-Katalog 0 Credits (Seiten zu 1000 Zeilen, ~12.000 API-faehige Unternehmen, pageNumber, compact).
 * Der Lauf blaettert die Liste einmal durch (hoechstens MAX_PAGES Seiten) und ordnet die Zieltitel zu:
 *   1. ISIN der Hauptnotierung gleich (nur wenn der Tarif ISINs liefert),
 *   2. gleicher normierter Name (ohne Rechtsform) und gleicher Ticker,
 *   3. gleicher normierter Name,
 *   4. gleicher Ticker an derselben Boerse (MIC).
 * Zieltitel: Katalogtitel ohne Geschaeftszahlen-Datei, notFound der Geschaeftszahlen und FISCAL_NOT_FOUND der Kursfuellung.
 * Ausgabe nur Zuordnungen (Schluessel, Namen, Boerse, Grund), keine Kurse oder Abschluesse; die Rohliste bleibt im Speicher.
 * Uebernommen wird nichts automatisch: der Vorschlag geht von Hand in scripts/firecrawl/fiscal-company-keys.json (Owner-Review).
 *
 * Abdeckungspruefung (--alle, 23.12.2026, Vorbereitung der Europa-Kurskette ueber Fiscal prices/daily): Zieltitel sind ALLE
 * Katalogtitel; je Titel steht im Bericht, ob der heutige companyKey (Standard oder Eintrag in fiscal-company-keys.json) im
 * Verzeichnis steht, mit Handelsstatus und Datensaetzen (abdeckung()). Weiterhin 0 Credits, keine Kurse.
 *
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-key-search.mjs --report=/abs/summary.md
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/fiscal-key-search.mjs --alle --report=/abs/abdeckung.md
 */
import { readFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { companyKeyOf, KEYS_REL, OUT_REL } from "./europe-fundamentals.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const MAX_PAGES = 40;
const readJSON = (f) => JSON.parse(readFileSync(f, "utf8"));

const LEGAL = new Set(["ag", "se", "sa", "s", "a", "plc", "nv", "n", "v", "spa", "p", "abp", "oyj", "sgps", "kgaa", "gmbh", "co", "und", "and",
  "aktiengesellschaft", "the", "ltd", "limited", "inc", "corp", "corporation", "asa", "ab", "publ", "as", "ord", "vormals", "o", "bv"]);
/** Name ohne Akzente, Satzzeichen und Rechtsform, z. B. "TELEFONICA SA" -> "telefonica", "1&1 AG" -> "1 1". */
export function normName(name) {
  const s = String(name || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/&amp;/g, "&").replace(/[^a-z0-9]+/g, " ").trim();
  return s.split(" ").filter((t) => t && !LEGAL.has(t)).join(" ");
}
const baseTicker = (t) => String(t || "").split(".")[0].trim().toUpperCase();
const tick = (t) => String(t || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Eine Zeile von company/list auf die benoetigten Felder. */
export function rowOf(r) {
  const p = (r && r.primaryListing) || {};
  return { companyKey: r && r.companyKey || null, name: r && (r.displayNameEnglish || r.legalNameEnglish) || null, legal: r && r.legalNameEnglish || null,
    ticker: p.ticker || null, mic: p.operatingMic || null, exchange: p.exchangeCode || null, isin: p.isin ? String(p.isin).toUpperCase() : null,
    status: p.tradingStatus || (r && r.companyStatus) || null, datasets: Array.isArray(r && r.availableDatasets) ? r.availableDatasets : null };
}

/** Zieltitel -> Kandidaten aus der Liste (sortiert nach Guete). */
export function matchTargets(targets, rows) {
  const byIsin = new Map(), byName = new Map(), byMicTicker = new Map();
  const add = (m, k, v) => { if (!k) return; if (!m.has(k)) m.set(k, []); m.get(k).push(v); };
  for (const r of rows) {
    add(byIsin, r.isin, r);
    add(byName, normName(r.name), r); if (r.legal && normName(r.legal) !== normName(r.name)) add(byName, normName(r.legal), r);
    add(byMicTicker, r.mic && r.ticker ? r.mic + "_" + tick(r.ticker) : null, r);
  }
  return targets.map((t) => {
    const seen = new Map();
    const put = (r, basis, rank) => { if (!r.companyKey) return; const p = seen.get(r.companyKey); if (!p || p.rank > rank) seen.set(r.companyKey, { ...r, basis, rank }); };
    for (const r of byIsin.get(t.isin) || []) put(r, "ISIN", 0);
    for (const r of byName.get(normName(t.name)) || []) put(r, tick(r.ticker) === tick(baseTicker(t.ticker)) ? "NAME_TICKER" : "NAME", tick(r.ticker) === tick(baseTicker(t.ticker)) ? 1 : 2);
    for (const r of byMicTicker.get(t.mic + "_" + tick(baseTicker(t.ticker))) || []) put(r, "MIC_TICKER", 3);
    const candidates = [...seen.values()].sort((a, b) => a.rank - b.rank || String(a.companyKey).localeCompare(String(b.companyKey)));
    return { ...t, candidates, proposal: candidates.length && candidates[0].rank <= 1 && candidates[0].companyKey !== t.companyKey ? candidates[0].companyKey : null };
  });
}

/** Alle Katalogtitel als Zieltitel (Abdeckungspruefung, --alle). */
export function allTargetsOf(root) {
  const catalog = readJSON(join(root, "discover/data/europe/catalog.json"));
  const overrides = existsSync(join(root, KEYS_REL)) ? (readJSON(join(root, KEYS_REL)).keys || {}) : {};
  return (catalog.securities || []).map((sec) => ({ securityId: sec.securityId, ticker: sec.ticker, name: sec.name, isin: sec.isin || null,
    mic: (sec.listings && sec.listings[0] && sec.listings[0].mic) || String(sec.primaryListingId || "").split(":")[1] || null,
    companyKey: companyKeyOf(sec, overrides), indexes: (sec.indexes || []).map((i) => (i && i.index) || i).filter(Boolean) }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** Abdeckung je Titel: steht der heutige companyKey im Verzeichnis? Ergebnis nur Schluessel, Status und Datensaetze. */
export function abdeckung(targets, rows) {
  const byKey = new Map(rows.filter((r) => r.companyKey).map((r) => [r.companyKey, r]));
  return matchTargets(targets, rows).map((m) => {
    const hit = m.companyKey ? byKey.get(m.companyKey) : null;
    const code = !m.companyKey ? "KEY_DISABLED" : !hit ? (m.proposal ? "OTHER_KEY_PROPOSED" : "NOT_IN_DIRECTORY")
      : String(hit.status || "").toLowerCase() === "active" || !hit.status ? "LISTED" : "LISTED_NOT_ACTIVE";
    return { ...m, code, status: hit ? hit.status : null, datasets: hit ? hit.datasets : null, mainMic: hit ? hit.mic : null };
  });
}

export function abdeckungMarkdown(res) {
  const c = {}; for (const r of res.rows) c[r.code] = (c[r.code] || 0) + 1;
  const L = ["# Fiscal-Abdeckung aller Katalogtitel (company/list, 0 Credits)", "",
    `Seiten ${res.pages}, Verzeichniszeilen ${res.rowsTotal}. Credits laut Katalog 0, gezaehlt ${res.credits}. Titel ${res.rows.length}: ` + Object.entries(c).sort().map(([k, v]) => `${k} ${v}`).join(", "), "",
    "| Titel | securityId | Indizes | companyKey | Ergebnis | Status | Hauptboerse | Vorschlag |", "|---|---|---|---|---|---|---|---|"];
  for (const r of res.rows) L.push(`| ${r.ticker} | ${r.securityId} | ${(r.indexes || []).join(", ") || "–"} | ${r.companyKey || "–"} | ${r.code} | ${r.status || "–"} | ${r.mainMic || "–"} | ${r.proposal || "–"} |`);
  L.push("", "Nur Schluessel und Verzeichnisstatus; keine Kurse oder Abschluesse.");
  return L.join("\n") + "\n";
}

/** Zieltitel aus dem Repo-Stand (ohne Anbieter). */
export function targetsOf(root) {
  const catalog = readJSON(join(root, "discover/data/europe/catalog.json"));
  const overrides = existsSync(join(root, KEYS_REL)) ? (readJSON(join(root, KEYS_REL)).keys || {}) : {};
  const dir = join(root, OUT_REL);
  const have = new Set(existsSync(dir) ? readdirSync(dir) : []);
  const idx = existsSync(join(dir, "index.json")) ? readJSON(join(dir, "index.json")) : {};
  const nf = new Set((idx.notFound || []).map((x) => x.securityId));
  const mf = existsSync(join(root, "discover/data/europe/manifest.json")) ? readJSON(join(root, "discover/data/europe/manifest.json")) : {};
  const fillNf = new Set(Object.entries((mf.fill && mf.fill.titles) || {}).filter(([, v]) => v && v.status === "FISCAL_NOT_FOUND").map(([k]) => k));
  const out = [];
  for (const sec of catalog.securities || []) {
    if (!(nf.has(sec.securityId) || fillNf.has(sec.securityId) || !have.has(sec.securityId + ".json"))) continue;
    out.push({ securityId: sec.securityId, ticker: sec.ticker, name: sec.name, isin: sec.isin || null,
      mic: (sec.listings && sec.listings[0] && sec.listings[0].mic) || String(sec.primaryListingId || "").split(":")[1] || null,
      companyKey: companyKeyOf(sec, overrides) });
  }
  return out.sort((a, b) => a.ticker.localeCompare(b.ticker));
}

export function markdown(res) {
  const L = ["# Fiscal-Schluesselsuche (company/list, 0 Credits)", "",
    `Seiten ${res.pages}, Zeilen ${res.rows}, mit ISIN ${res.withIsin}. Credits laut Katalog 0, gezaehlt ${res.credits}.`, "",
    `Zieltitel ${res.matches.length}, Vorschlag ${res.matches.filter((m) => m.proposal).length}, ohne Treffer ${res.matches.filter((m) => !m.candidates.length).length}.`, "",
    "| Titel | ISIN | bisher | Vorschlag | Kandidaten (Schluessel, Grund, Name, Status, Datensaetze) |", "|---|---|---|---|---|"];
  for (const m of res.matches) {
    const c = m.candidates.slice(0, 4).map((x) => `${x.companyKey} ${x.basis} „${x.name || "–"}“ ${x.status || "–"} [${x.datasets ? x.datasets.join(", ") : "–"}]`).join("; ");
    L.push(`| ${m.ticker} ${m.name} | ${m.isin || "–"} | ${m.companyKey || "–"} | ${m.proposal || "–"} | ${c || "kein Treffer"} |`);
  }
  L.push("", "Keine Kurse oder Abschluesse; nur Schluessel und Namen der Hauptnotierung.");
  return L.join("\n") + "\n";
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const root = resolve(arg("root", ROOT));
  const alle = process.argv.includes("--alle");
  const targets = alle ? allTargetsOf(root) : targetsOf(root);
  if (process.argv.includes("--dry-run")) { console.log(`${alle ? "Abdeckung" : "Schluesselsuche"}: ${targets.length} Zieltitel, 0 Credits geplant.`); return; }
  const key = process.env.FIRECRAWL_API_KEY; if (!key) throw Error("FIRECRAWL_API_KEY fehlt");
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  const ledger = { budget: 0, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 1100) };
  const rows = [];
  let pages = 0;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const r = await callFiscal(key, "company/list", { pageNumber: page, compact: true }, ledger);
    if (r.skipped || r.error) { console.log(`Seite ${page}: ${r.skipped ? "BUDGET" : (r.error.code || r.error.status)}`); break; }
    const b = r.body || {};
    const data = Array.isArray(b) ? b : Array.isArray(b.data) ? b.data : [];
    pages++; for (const x of data) rows.push(rowOf(x));
    console.log(`Seite ${page}: ${data.length} Zeilen`);
    const pg = b.pagination || {};
    if (!data.length || pg.hasNextPage === false || (pg.totalPages && page >= pg.totalPages)) break;
  }
  if (alle) {
    const md = abdeckungMarkdown({ pages, rowsTotal: rows.length, credits: ledger.used, rows: abdeckung(targets, rows) });
    if (arg("report")) writeFileSync(resolve(arg("report")), md);
    console.log(md);
    if (ledger.fatal) process.exitCode = 2;
    return;
  }
  const matches = matchTargets(targets, rows);
  const res = { pages, rows: rows.length, withIsin: rows.filter((r) => r.isin).length, credits: ledger.used, matches };
  const md = markdown(res);
  if (arg("report")) writeFileSync(resolve(arg("report")), md);
  console.log(md);
  if (ledger.fatal) process.exitCode = 2;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 300)); process.exit(1); });
