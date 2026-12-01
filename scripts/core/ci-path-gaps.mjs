#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — ci-path-gaps.mjs

   LOEST EINE AENDERUNG DIE CI DES PRODUKTS AUS, DAS SIE BRICHT?

   Zweimal in kurzer Zeit hat eine Aenderung die zustaendige Produkt-CI nicht
   ausgeloest (core/registry/schedule.json, scripts/market/storage/s3-driver.mjs):
   Ein Produkt las eine Datei ausserhalb seiner Pfade, und der Pfadfilter seiner CI
   kannte sie nicht. Dieses Werkzeug sucht solche Luecken systematisch:

     Je Produkt aus core/registry/product-contracts.json
       1. Startdateien: alle Code-Dateien (js, mjs, cjs, py) in den Produktpfaden.
       2. Abhaengigkeiten: import/require und Pfad-Zeichenketten (new URL('../x', import.meta.url),
          join(ROOT, 'core/registry/x.json'), '/assets/x.js' ...), die auf eine eingecheckte Datei zeigen.
          Nur DIREKTE Bezuege der Produktdateien: Wer ueber andere Skripte weiterverfolgt, erreicht fast das ganze
          Repository und verwischt, was das Produkt wirklich liest.
       3. Luecke: eine Abhaengigkeit, die weder in den Produktpfaden (paths) noch in den deklarierten
          Lesepfaden (reads) steht. (Erzeugte Daten, die Datenlaeufe direkt nach main schreiben, zaehlen nicht:
          sie sollen die Produkt-CI nicht ausloesen.)
       4. Die CI des Produkts muss auf paths UND reads reagieren (Test PG-2), sonst bleibt die Deklaration wirkungslos.

   Der Vertragstest PG (core/tests/ci-path-gaps.test.mjs) verlangt: keine Luecke ausser den benannten Ausnahmen
   in core/registry/ci-path-exceptions.json (mit Grund).

   Grenzen: Gesucht wird nach Zeichenketten, die auf eine eingecheckte Datei zeigen, und nach relativen Importen.
   Python-Importe von Modulen (import x, from pkg import y), zur Laufzeit zusammengesetzte Pfade und Bezuege in
   Dateien ohne Endung js/mjs/cjs/py erkennt die Suche nicht; sie ersetzt keine Pruefung von Hand bei neuen Verzeichnissen.

   Aufruf: node scripts/core/ci-path-gaps.mjs [--json] [--product=<id>]
   ========================================================================= */
import { readFileSync, existsSync } from "node:fs";
import { join, dirname, resolve, normalize, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { globToRegExp } from "../ci/select-checks.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
export const ROOT = join(HERE, "..", "..");

const CODE = /\.(m?js|cjs|py)$/;
const LITERAL = /['"`]((?:\/|(?:\.{1,2}\/)+)?[A-Za-z0-9_@][A-Za-z0-9_@.\/-]*\.(?:m?js|cjs|json|py|ya?ml|html|css|sh))['"`]/g;
/* Workflow-Dateien (30.11.2026): Produkttests lesen .github/workflows/*.yml (quant/tests/production-check.test.mjs las pages-release.yml, #2543 machte ihn
   unbemerkt rot, weil quant-ci.yml auf die Datei nicht ausloeste). Die Dateien zaehlen als Lesebezug wie jede andere Datei. */
const WORKFLOW = /(?:^|[^A-Za-z0-9_.\/-])(?:\.\/)?(\.github\/workflows\/[A-Za-z0-9_.-]+\.ya?ml)(?=$|[^A-Za-z0-9_.-])/gm;
const IMPORT = /(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)['"`]([^'"`]+)['"`]/g;
/** Erzeugte Daten: Datenlaeufe schreiben sie direkt nach main und sollen keine Produkt-CI ausloesen. */
/* scripts/supertrader/source-faithful/ darf ausserhalb seiner selbst nirgends stehen (SF2-LEGACY-ISOLATION prueft ci.yml, quant-ci.yml und die Registry
   auf diesen Pfad); Bezuege dorthin sind kein Fall fuer Filtereintraege. */
const GENERATED = [/^scripts\/supertrader\/source-faithful\//, /(^|\/)data\//, /^discover\/logos\//, /^landing\//, /^docs\//, /^status\/data-quality\.json$/, /\/fixtures\//];

export function trackedFiles(root = ROOT) {
  return new Set(execFileSync("git", ["ls-files", "-z"], { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 }).split("\0").filter(Boolean));
}

const matcher = (globs) => { const res = globs.map(globToRegExp); return (f) => res.some((r) => r.test(f)); };

/** Pfadfilter der Produkt-CI: bei ci.yml die Regeln des gleichnamigen Checks, sonst der pull_request-Filter des Workflows. */
export function ciFilters(root, id, product) {
  const checks = JSON.parse(readFileSync(join(root, "scripts/ci/ci-checks.json"), "utf8")).checks;
  if (product.ci === "ci.yml") return (checks[id] && checks[id].pullRequest && checks[id].pullRequest.paths) || [];
  return prPaths(readFileSync(join(root, ".github/workflows", product.ci), "utf8")) || [];
}

/** pull_request-Pfadfilter einer Workflow-Datei (Block- oder Flow-Liste), ohne YAML-Bibliothek (wie core/tests/product-contracts.test.mjs). */
export function prPaths(text) {
  const lines = text.split("\n");
  const i = lines.findIndex((l) => /^  pull_request:\s*$/.test(l));
  if (i < 0) return null;
  const out = [];
  for (let k = i + 1; k < lines.length && (/^\s{4,}/.test(lines[k]) || !lines[k].trim()); k++) {
    if (/^\s+paths:\s*\[/.test(lines[k])) {
      let flow = lines[k].replace(/^\s+paths:\s*\[/, "");
      while (!flow.includes("]") && k + 1 < lines.length) flow += lines[++k];
      out.push(...flow.slice(0, flow.indexOf("]")).split(",").map((x) => x.trim().replace(/^['"]|['"]$/g, "")).filter(Boolean));
      continue;
    }
    if (/^\s+paths:\s*$/.test(lines[k])) {
      for (k++; k < lines.length && /^\s+-\s/.test(lines[k]); k++) out.push(lines[k].replace(/^\s+-\s*/, "").replace(/^['"]|['"]$/g, "").trim());
      k--;
    }
  }
  return out;
}

/** Aufgeloeste Abhaengigkeiten einer Datei (nur eingecheckte Dateien). */
export function referencesOf(root, file, tracked, text) {
  const dir = posix.dirname(file), refs = new Set();
  const exts = ["", ".js", ".mjs", ".cjs", ".json", ".py", "/index.js", "/index.mjs"];
  const tryPath = (p) => { const n = posix.normalize(p); for (const e of exts) if (tracked.has(n + e)) return n + e; return null; };
  for (const m of text.matchAll(IMPORT)) {
    const s = m[1];
    if (!/^\.{1,2}\//.test(s)) continue; // Pakete und node:-Module sind keine Repo-Dateien
    const hit = tryPath(posix.join(dir, s)); if (hit) refs.add(hit);
  }
  for (const m of text.matchAll(WORKFLOW)) if (tracked.has(m[1])) refs.add(m[1]);
  for (const m of text.matchAll(LITERAL)) {
    const s = m[1];
    let hit = null;
    if (s.startsWith("/")) hit = tryPath(s.slice(1));
    else if (s.startsWith(".")) hit = tryPath(posix.join(dir, s));
    else hit = tryPath(posix.join(dir, s)) || tryPath(s);
    if (hit) refs.add(hit);
  }
  return refs;
}

/** Muster aus paths + reads, die der Pfadfilter der Produkt-CI nicht abdeckt (Glob gegen Glob: wortgleich oder durch ein Muster mit ** bzw. Verzeichnis-* gedeckt). */
export function filterGaps(root, id, product) {
  const filters = ciFilters(root, id, product);
  const res = filters.map(globToRegExp);
  const tracked = trackedFiles(root);
  const wanted = [...product.paths, ...(product.reads || [])];
  return wanted.filter((w) => {
    if (filters.includes(w)) return false;
    // Alle eingecheckten Dateien, die das Muster trifft, muessen vom Filter getroffen werden; trifft es keine, zaehlt der Wortlaut.
    const rw = globToRegExp(w);
    const hits = [...tracked].filter((f) => rw.test(f));
    return hits.length === 0 ? true : hits.some((f) => !res.some((r) => r.test(f)));
  });
}

/** Luecken eines Produkts: { datei, von } fuer jede Abhaengigkeit ausserhalb von Produktpfaden und CI-Filtern. */
export function productGaps(root, id, product, tracked = trackedFiles(root)) {
  const inPaths = matcher(product.paths), inReads = matcher(product.reads || []);
  const covered = (f) => inPaths(f) || inReads(f);
  const seeds = [...tracked].filter((f) => inPaths(f) && CODE.test(f));
  const gaps = new Map();
  for (const f of seeds) {
    let text; try { text = readFileSync(join(root, f), "utf8"); } catch { continue; }
    for (const r of referencesOf(root, f, tracked, text)) {
      if (r === f || covered(r) || GENERATED.some((g) => g.test(r))) continue;
      if (r.startsWith(".github/") && f.startsWith("scripts/supertrader/source-faithful/")) continue; // die Forschungsablage steht nirgends in Filtern (SF2-LEGACY-ISOLATION)
      if (!gaps.has(r)) gaps.set(r, f);
    }
  }
  return [...gaps].map(([datei, von]) => ({ datei, von })).sort((a, b) => a.datei.localeCompare(b.datei));
}

function main() {
  const argv = process.argv.slice(2);
  const only = (argv.find((a) => a.startsWith("--product=")) || "").slice(10);
  const reg = JSON.parse(readFileSync(join(ROOT, "core/registry/product-contracts.json"), "utf8"));
  const tracked = trackedFiles(ROOT), out = {};
  for (const [id, p] of Object.entries(reg.products)) {
    if (only && id !== only) continue;
    out[id] = productGaps(ROOT, id, p, tracked);
  }
  if (argv.includes("--json")) { console.log(JSON.stringify(out, null, 1)); return; }
  for (const [id, gaps] of Object.entries(out)) {
    console.log(`\n== ${id}: ${gaps.length} Luecken`);
    for (const g of gaps.slice(0, 80)) console.log("  " + g.datei.padEnd(60) + " <- " + g.von);
    if (gaps.length > 80) console.log("  ... und " + (gaps.length - 80) + " weitere");
  }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
