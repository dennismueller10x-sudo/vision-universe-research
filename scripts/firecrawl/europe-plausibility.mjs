#!/usr/bin/env node
/* Plausibilitaetspruefung europaeischer Schlusskursreihen gegen Fiscal.ai (Firecrawl Alexandria).
 *
 * Fragt fuer neu aufgenommene (manifest.universe.admitted) oder genannte Titel die Fiscal-Tageskurse ab und vergleicht
 * sie mit der Marketstack-Reihe in discover/data/europe/series-long. Fiscal ist bereinigt, Marketstack roh: am juengsten
 * gemeinsamen Tag muessen beide fast gleich sein; ein Sprung im Verhaeltnis ist eine Kapitalmassnahme (Split,
 * Bezugsrecht) oder ein Datenfehler; ein dauerhaft anderes Niveau spricht fuer ein falsches Instrument oder eine
 * falsche Einheit. Klassen:
 *   INSTRUMENT_OR_UNIT  - juengstes Verhaeltnis weicht > 3 % von 1 ab
 *   CAPITAL_MEASURE     - im letzten Jahr springt das Verhaeltnis an einem Tag um > 5 % (Daten der Spruenge werden genannt)
 *   MOVE_CONFIRMED      - 12-Monats-Veraenderung beider Quellen innerhalb 3 Prozentpunkten (Dividenden eingerechnet)
 *   DIVERGENT           - sonst
 * Lizenz core/rights/fiscal-display.json: Fiscal-Antworten bleiben im Speicher; die Ausgabe enthaelt keine Kurse,
 * nur Zaehlungen, Datumsangaben, Prozentabweichungen und Klassen. Nichts wird committet, kein Artefakt.
 *
 *   node scripts/firecrawl/europe-plausibility.mjs --out=/abs/dir --dry-run [--tickers=MBG.DE,FRE.DE]
 *   FIRECRAWL_API_KEY=... node scripts/firecrawl/europe-plausibility.mjs --out=/abs/dir --budget=30
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { companyKeyOf, checkRights, KEYS_REL } from "./europe-fundamentals.mjs";
import { fiscalBars } from "./europe-close-fill.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const RULES = Object.freeze({ levelTolerance: 0.03, stepTolerance: 0.05, moveTolerancePp: 3, budgetHardCap: 100 });
const DAY = 86400000;
const pct = (x) => Math.round(x * 1000) / 10;

/** Vergleich zweier Reihen [[date, close]]; liefert nur Abweichungen, nie Kurse. */
export function assess(ms, fiscal) {
  const f = new Map(fiscal), common = ms.filter(([d]) => f.has(d)).map(([d, c]) => [d, c / f.get(d), c, f.get(d)]);
  if (common.length < 20) return { cls: "TOO_LITTLE_OVERLAP", overlapDays: common.length };
  const last = common.at(-1), cut = new Date(Date.parse(last[0]) - 365 * DAY).toISOString().slice(0, 10);
  const year = common.filter((r) => r[0] >= cut), first = year[0];
  const levelDev = last[1] - 1;
  const steps = [];
  for (let i = 1; i < year.length; i++) if (Math.abs(year[i][1] / year[i - 1][1] - 1) > RULES.stepTolerance) steps.push(year[i][0]);
  const msMove = last[2] / first[2] - 1, fiscalMove = last[3] / first[3] - 1, gapPp = pct(msMove) - pct(fiscalMove);
  const cls = Math.abs(levelDev) > RULES.levelTolerance ? "INSTRUMENT_OR_UNIT" : steps.length ? "CAPITAL_MEASURE"
    : Math.abs(gapPp) <= RULES.moveTolerancePp ? "MOVE_CONFIRMED" : "DIVERGENT";
  return { cls, overlapDays: common.length, lastCommon: last[0], levelDevPct: pct(levelDev), steps, msMovePct: pct(msMove), fiscalMovePct: pct(fiscalMove), gapPp: Math.round(gapPp * 10) / 10 };
}

export function pickTitles(catalog, manifest, tickers) {
  if (tickers) return catalog.securities.filter((s) => tickers.includes(s.ticker) || tickers.includes(s.listings[0].ticker));
  const admitted = new Set((manifest.universe?.admitted || []).map((a) => a.securityId));
  return catalog.securities.filter((s) => admitted.has(s.securityId));
}

export function markdown(r) {
  const L = [`# Plausibilitaet Europa-Kurse gegen Fiscal.ai, ${r.now}`, "", `Credits: ${r.credits} von ${r.budget}. Titel ${r.rows.length}.`, "",
    "Klassen: " + Object.entries(r.classes).map(([k, v]) => `${k} ${v}`).join(", "), "",
    "| Titel | ISIN | Klasse | gemeinsame Tage | juengstes Verhaeltnis-1 (%) | 12M Marketstack (%) | 12M Fiscal (%) | Differenz (pp) | Spruenge > 5 % (Daten) |",
    "|---|---|---|---:|---:|---:|---:|---:|---|"];
  for (const x of r.rows) L.push(`| ${x.ticker} | ${x.isin || "–"} | ${x.cls} | ${x.overlapDays ?? "–"} | ${x.levelDevPct ?? "–"} | ${x.msMovePct ?? "–"} | ${x.fiscalMovePct ?? "–"} | ${x.gapPp ?? "–"} | ${(x.steps || []).join(" ") || "–"} |`);
  L.push("", "Keine Kurse ausgegeben. Fiscal ist bereinigt (Splits, Dividenden), Marketstack roh; kleine 12M-Differenzen sind Dividenden.");
  return L.join("\n") + "\n";
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; }

async function main() {
  const root = resolve(arg("root", ROOT)), out = arg("out"), dry = process.argv.includes("--dry-run");
  if (!out || !isAbsolute(out)) throw Error("--out=/absoluter/pfad erforderlich");
  const budget = Number(arg("budget", "30"));
  if (!(budget > 0 && budget <= RULES.budgetHardCap)) throw Error(`--budget zwischen 1 und ${RULES.budgetHardCap}`);
  checkRights(root);
  mkdirSync(out, { recursive: true });
  const read = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));
  const catalog = read("discover/data/europe/catalog.json"), manifest = read("discover/data/europe/manifest.json");
  const overrides = existsSync(join(root, KEYS_REL)) ? (read(KEYS_REL).keys || {}) : {};
  const tickers = arg("tickers") ? arg("tickers").split(",").map((x) => x.trim()).filter(Boolean) : null;
  const titles = pickTitles(catalog, manifest, tickers).map((s) => ({ s, key: companyKeyOf(s, overrides) })).filter((t) => t.key);
  if (dry) { console.log(`Plan: ${titles.length} Titel, hoechstens ${Math.min(titles.length, budget)} Credits.`); return; }
  const key = process.env.FIRECRAWL_API_KEY;
  if (!key) throw Error("FIRECRAWL_API_KEY fehlt");
  const { callFiscal } = await import("./fiscal-sample-test.mjs");
  const ledger = { budget, used: 0, calls: 0, fatal: null, pauseMs: Number(process.env.FISCAL_PAUSE_MS || 1100) };
  const now = new Date().toISOString(), report = { now, budget, credits: 0, classes: {}, rows: [] };
  for (const { s, key: companyKey } of titles) {
    if (ledger.fatal) break;
    const l = s.listings[0], row = { ticker: s.ticker, isin: l.quoteBasis?.isin || l.discoverChart?.isin || s.isin || null };
    const r = await callFiscal(key, "prices/daily", { companyKey, startDate: "2024-01-01", endDate: now.slice(0, 10) }, ledger);
    if (r.skipped) { row.cls = "BUDGET"; }
    else if (r.error) { row.cls = /not.?found/i.test(`${r.error.code} ${r.error.message}`) ? "FISCAL_NOT_FOUND" : "FISCAL_ERROR"; }
    else {
      const f = fiscalBars(r.body);
      if (f.currency && f.currency !== l.currency) row.cls = "CURRENCY_MISMATCH";
      else {
        const long = read(manifest.history[s.securityId].MAX.url.slice(1));
        const fill = new Set(long.provenance?.fill?.dates || []);
        Object.assign(row, assess(long.points.filter((p) => !fill.has(p[0])), [...f.bars.entries()].sort((a, b) => a[0].localeCompare(b[0]))));
      }
    }
    report.classes[row.cls] = (report.classes[row.cls] || 0) + 1;
    report.rows.push(row);
    console.log(`${s.ticker}: ${row.cls}`);
  }
  report.credits = ledger.used;
  writeFileSync(join(out, "summary.md"), markdown(report));
  console.log(`Fertig: ${report.rows.length} Titel, ${ledger.used} Credits${ledger.fatal ? `, Abbruch ${ledger.fatal.code || ledger.fatal.status}` : ""}.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(e.message); process.exit(1); });
