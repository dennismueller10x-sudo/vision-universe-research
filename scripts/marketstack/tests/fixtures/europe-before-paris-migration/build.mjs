// Erzeugt das eingefrorene Buendel publication.json.br aus einem Quell-Commit (siehe README.md). Kein Anbieter-Abruf:
// liest nur die veroeffentlichte Europa-Projektion discover/data/europe aus git und reduziert sie auf das Mindest-Universum.
//
//   node scripts/marketstack/tests/fixtures/europe-before-paris-migration/build.mjs [--commit=<sha>] [--fast]
//
// Vorbild: scripts/firecrawl/tests/fixtures/europe-before-extension/build.mjs. Reduktion: die Pflichttitel (REQUIRED) plus
// die kleinsten Titel der geprueften Basis, bis das Universum die Mindestgroesse erreicht (Isolation REVIEWED_BASELINE = 449
// plus die zugelassenen Pflichttitel). Katalog und Manifest werden auf diese Titel reduziert und neu gebunden (sha256/bytes);
// Reihen, Historien und Kalender bleiben byte-gleich. Zaehlerstaende bleiben unveraendert. Fundamentaldaten fehlen.
import { execFileSync } from "node:child_process";
import { writeFileSync, readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Isolation = require("../../../../../core/europe-publication-isolation.js");
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "../../../../..");
const COMMIT = (process.argv.find((a) => a.startsWith("--commit=")) || "--commit=d7a88759099a400142e17022b61b6577dc90790d").slice(9);
const DIR = "discover/data/europe";
const PLAN = "docs/reports/europe-marketstack-gap-analysis-20261103/europe_gap_route_probe_plan.json";
// Die 13 Pariser Titel mit HTTP 422 (vor der Umstellung noch .PA und vorab ausgeschlossen), die Pariser Kontrolle und die
// E9-Stichprobe (europe-marketstack-diagnostics-once.mjs) sowie jedes Symbol des Probeplans #1285.
const plan = JSON.parse(readFileSync(join(ROOT, PLAN), "utf8"));
const planSymbols = [...plan.actionProbes, ...plan.clusterProbes.flatMap((c) => c.requests)].flatMap((r) => [
  ...String(r.params?.symbols || "").split(",").filter(Boolean), ...((r.endpoint || "").match(/\/tickers\/([^/]+)/)?.slice(1) || [])]);
export const REQUIRED = [...new Set(["AC.PA", "AI.PA", "AIR.PA", "CDI.PA", "CS.PA", "DG.PA", "EL.PA", "ERF.PA", "MC.PA", "SOI.PA", "SU.PA", "TEP.PA", "VIE.PA",
  "BN.PA", "OR.PA", "SAN.PA", "SAP.DE", "SIE.DE", "DGR.DE", "BNP.PA", "TTE.PA", ...planSymbols])];

const sha = (b) => createHash("sha256").update(b).digest("hex");
const show = (rel) => execFileSync("git", ["show", `${COMMIT}:${rel}`], { cwd: ROOT, maxBuffer: 1 << 30 });
const dump = (v, nl) => Buffer.from(JSON.stringify(v) + (nl ? "\n" : ""));
const bind = (url, bytes) => ({ url, sha256: sha(bytes), bytes: bytes.length });

const manifestRaw = show(`${DIR}/manifest.json`), catalogRaw = show(`${DIR}/catalog.json`);
const manifest = JSON.parse(manifestRaw), catalog = JSON.parse(catalogRaw);
const BASE = Isolation.POLICY.reviewedBaseline, admittedIds = new Set(manifest.universe.admitted.map((a) => a.securityId));
const files = new Map();
const read = (url) => { if (!files.has(url)) files.set(url, show(url.slice(1))); return files.get(url); };

// Nur Symbole, die im Katalog stehen (AAPL des Probeplans ist kein Europa-Titel).
const symbolOf = (s) => s.listings.find((l) => l.listingId === s.primaryListingId)?.providerSymbol ?? s.ticker;
const bySymbol = new Map(catalog.securities.map((s) => [symbolOf(s), s]));
const keep = new Set(REQUIRED.filter((t) => bySymbol.has(t)).map((t) => bySymbol.get(t).securityId));
for (const t of ["MC.PA", "SAP.DE", "1U1.DE", "BN.PA"]) if (!bySymbol.has(t)) throw Error("REQUIRED_TITLE_MISSING:" + t);
const size = (id) => manifest.series[id].bytes + manifest.history[id].MAX.bytes;
// Universum = gepruefte Basis (449) + zugelassene Titel; aufgefuellt nur mit Basis-Titeln, damit die Zahl fest bleibt.
const N = BASE + [...keep].filter((id) => admittedIds.has(id)).length;
const candidates = catalog.securities.map((s) => s.securityId).filter((id) => !keep.has(id) && !admittedIds.has(id)).sort((a, b) => size(a) - size(b) || (a < b ? -1 : 1));
for (const id of candidates) if (keep.size < N) keep.add(id);
if (keep.size !== N) throw Error("UNIVERSE_TOO_SMALL:" + keep.size);

// Katalog
const securities = catalog.securities.filter((s) => keep.has(s.securityId));
const companyIds = new Set(securities.map((s) => s.companyId));
const cat = { ...catalog, companies: catalog.companies.filter((c) => companyIds.has(c.companyId)), securities };
const catBytes = dump(cat, catalogRaw.at(-1) === 10);

// Manifest
const m = structuredClone(manifest), only = (o) => Object.fromEntries(Object.entries(o || {}).filter(([k]) => keep.has(k)));
const tickers = new Set(securities.map((s) => s.ticker));
m.securityCount = N;
if (manifest.companyCount === catalog.companies.length) m.companyCount = cat.companies.length;
m.series = only(m.series); m.history = only(m.history);
if (m.logos) m.logos = Object.fromEntries(Object.entries(m.logos).filter(([t]) => tickers.has(t)));
m.universe = { ...m.universe, securityCount: N, admitted: m.universe.admitted.filter((a) => keep.has(a.securityId)) };
const inSet = (x) => keep.has(x?.securityId);
for (const k of ["held", "preExcluded", "delisted", "reaccepted"]) if (Array.isArray(m.refresh?.[k])) m.refresh[k] = m.refresh[k].filter(inSet);
const p = manifest.publication;
m.publication = Isolation.build(p.blocked.filter(inSet), p.evaluatedAt, sha, m.refresh?.preExcluded, m.refresh?.delisted, N);
for (const sec of [m.fill, m.fill?.extension, m.fiscalSource, m.marketstackFill]) if (sec?.titles) sec.titles = only(sec.titles);
m.catalog = bind(`/${DIR}/catalog.json`, catBytes);
const calBytes = read(m.calendar.url);
if (sha(calBytes) !== m.calendar.sha256) throw Error("CALENDAR_HASH");

const out = { [`${DIR}/manifest.json`]: dump(m, manifestRaw.at(-1) === 10), [`${DIR}/catalog.json`]: catBytes, [m.calendar.url.slice(1)]: calBytes };
for (const id of keep) {
  for (const b of [m.series[id], m.history[id].MAX]) {
    const bytes = read(b.url);
    if (sha(bytes) !== b.sha256 || bytes.length !== b.bytes) throw Error("SERIES_HASH:" + b.url);
    out[b.url.slice(1)] = bytes;
  }
  for (const r of Object.values(m.history[id])) if (r.url !== m.history[id].MAX.url) out[r.url.slice(1)] = read(r.url);
}
const bundle = { meta: { sourceCommit: COMMIT, source: DIR, universe: N, required: REQUIRED, builder: "scripts/marketstack/tests/fixtures/europe-before-paris-migration/build.mjs" },
  files: Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.toString("utf8")])) };
const raw = Buffer.from(JSON.stringify(bundle));
const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: process.argv.includes("--fast") ? 5 : 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
writeFileSync(join(HERE, "publication.json.br"), br);
console.log(`Quelle ${COMMIT}: ${N} Titel, ${Object.keys(out).length} Dateien, ${(raw.length / 1e6).toFixed(1)} MB roh, ${(br.length / 1e6).toFixed(2)} MB Buendel`);
