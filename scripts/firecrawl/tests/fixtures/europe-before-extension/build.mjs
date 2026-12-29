// Erzeugt das eingefrorene Buendel publication.json.br aus einem Quell-Commit (siehe README.md). Kein Anbieter-Abruf:
// liest nur die veroeffentlichte Europa-Projektion discover/data/europe aus git und reduziert sie auf das Mindest-Universum.
//
//   node scripts/firecrawl/tests/fixtures/europe-before-extension/build.mjs [--commit=<sha>]
//
// Reduktion: die Pflichttitel (REQUIRED) plus die kleinsten freigegebenen Titel (zuerst ohne Historienbedarf), bis das
// Universum die gepruefte Mindestgroesse erreicht (Isolation REVIEWED_BASELINE = 449 plus die zugelassenen Pflichttitel). Katalog, Manifest (series,
// history, logos, universe, publication, refresh, fill/fiscalSource-Titel) werden auf diese Titel reduziert und neu
// gebunden (sha256/bytes); Reihen und Kalender bleiben byte-gleich. Zaehlerstaende (creditsByMonth, runs,
// recordedFailedRuns) bleiben unveraendert.
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { brotliCompressSync, constants } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { historyNeed } from "../../../europe-close-extend.mjs";

const require = createRequire(import.meta.url);
const Isolation = require("../../../../../core/europe-publication-isolation.js");
const HERE = dirname(fileURLToPath(import.meta.url)), ROOT = join(HERE, "../../../../..");
const COMMIT = (process.argv.find((a) => a.startsWith("--commit=")) || "--commit=55c78251faf807ec9dbaeb04236d9855998f954f").slice(9);
export const REQUIRED = ["TIT.MI", "LPK.DE", "P4O.DE", "SAP.DE"];
const DIR = "discover/data/europe";

const sha = (b) => createHash("sha256").update(b).digest("hex");
const show = (rel) => execFileSync("git", ["show", `${COMMIT}:${rel}`], { cwd: ROOT, maxBuffer: 1 << 30 });
const dump = (v, nl) => Buffer.from(JSON.stringify(v) + (nl ? "\n" : ""));
const bind = (url, bytes) => ({ url, sha256: sha(bytes), bytes: bytes.length });

const manifestRaw = show(`${DIR}/manifest.json`), catalogRaw = show(`${DIR}/catalog.json`);
const manifest = JSON.parse(manifestRaw), catalog = JSON.parse(catalogRaw);
const BASE = Isolation.POLICY.reviewedBaseline, admittedIds = new Set(manifest.universe.admitted.map((a) => a.securityId));
const blocked = new Set((manifest.publication?.blocked || []).map((b) => b.securityId));
const files = new Map();
const read = (url) => { if (!files.has(url)) files.set(url, show(url.slice(1))); return files.get(url); };
const longOf = (id) => JSON.parse(read(manifest.history[id].MAX.url));

const byTicker = new Map(catalog.securities.map((s) => [s.ticker, s]));
const keep = new Set(REQUIRED.map((t) => { const s = byTicker.get(t); if (!s || blocked.has(s.securityId)) throw Error("REQUIRED_TITLE_MISSING:" + t); return s.securityId; }));
const size = (id) => manifest.series[id].bytes + manifest.history[id].MAX.bytes;
// Universum = gepruefte Basis (449) + zugelassene Titel; aufgefuellt nur mit Basis-Titeln, damit die Zahl fest bleibt.
const N = BASE + [...keep].filter((id) => admittedIds.has(id)).length;
const candidates = catalog.securities.map((s) => s.securityId).filter((id) => !keep.has(id) && !admittedIds.has(id)).sort((a, b) => size(a) - size(b) || (a < b ? -1 : 1));
// Zuerst freigegebene Fuelltitel ohne Rueckverlaengerungsbedarf; reichen sie nicht, die kleinsten uebrigen Basis-Titel
// (auch gesperrte, mit ihrem Eintrag in der Sperrliste).
const needy = [];
for (const id of candidates) {
  if (keep.size >= N) break;
  if (blocked.has(id) || Object.values(historyNeed(longOf(id), id)).some(Boolean)) { needy.push(id); continue; }
  keep.add(id);
}
for (const id of needy) if (keep.size < N) keep.add(id);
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
const bundle = { meta: { sourceCommit: COMMIT, source: DIR, universe: N, required: REQUIRED, builder: "scripts/firecrawl/tests/fixtures/europe-before-extension/build.mjs" },
  files: Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => [k, v.toString("utf8")])) };
const raw = Buffer.from(JSON.stringify(bundle));
const br = brotliCompressSync(raw, { params: { [constants.BROTLI_PARAM_QUALITY]: process.argv.includes("--fast") ? 5 : 11, [constants.BROTLI_PARAM_LGWIN]: 24, [constants.BROTLI_PARAM_SIZE_HINT]: raw.length } });
writeFileSync(join(HERE, "publication.json.br"), br);
console.log(`Quelle ${COMMIT}: ${N} Titel, ${Object.keys(out).length} Dateien, ${(raw.length / 1e6).toFixed(1)} MB roh, ${(br.length / 1e6).toFixed(2)} MB Buendel`);
