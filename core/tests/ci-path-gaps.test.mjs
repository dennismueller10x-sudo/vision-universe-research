/* Pfadluecken der CI (Steuerung 29.11.2026), Vertragstest PG.
   Zweimal hat eine Aenderung die zustaendige Produkt-CI nicht ausgeloest (core/registry/schedule.json,
   scripts/market/storage/s3-driver.mjs): Ein Produkt las eine Datei ausserhalb seiner Pfade, und der Pfadfilter seiner CI
   kannte sie nicht. Vertrag (scripts/core/ci-path-gaps.mjs): Jede Datei, die der Code eines Produkts direkt importiert oder liest,
   steht in seinen paths oder reads (core/registry/product-contracts.json), und die CI des Produkts reagiert auf paths und reads. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { productGaps, filterGaps, referencesOf, trackedFiles, prPaths, ROOT } from "../../scripts/core/ci-path-gaps.mjs";
import { globToRegExp } from "../../scripts/ci/select-checks.mjs";

const REG = JSON.parse(readFileSync(join(ROOT, "core/registry/product-contracts.json"), "utf8"));
const TRACKED = trackedFiles(ROOT);

test("PG-1 · jede Datei, die ein Produkt direkt importiert oder liest, steht in paths oder reads", () => {
  for (const [id, p] of Object.entries(REG.products)) {
    const gaps = productGaps(ROOT, id, p, TRACKED);
    assert.deepEqual(gaps.map((g) => g.datei + " (gelesen von " + g.von + ")"), [],
      id + ": Datei ausserhalb von paths/reads. In core/registry/product-contracts.json unter reads eintragen und den Pfadfilter der CI (" + p.ci + (p.ci === "ci.yml" ? ", scripts/ci/ci-checks.json" : "") + ") nachziehen; erzeugte Daten gehoeren nicht dazu.");
  }
});

test("PG-2 · die CI jedes Produkts reagiert auf paths und reads (sonst bleibt die Deklaration wirkungslos)", () => {
  for (const [id, p] of Object.entries(REG.products)) {
    assert.deepEqual(filterGaps(ROOT, id, p), [], id + ": " + p.ci + " (Pfadfilter" + (p.ci === "ci.yml" ? " und ci-checks.json" : "") + ") deckt diese Muster nicht ab");
  }
});

test("PG-3 · reads ist sauber: jedes Muster trifft eine eingecheckte Datei, keine Doppelten, nichts, was schon in paths steht", () => {
  for (const [id, p] of Object.entries(REG.products)) {
    const reads = p.reads || [];
    assert.equal(new Set(reads).size, reads.length, id + ": doppelte Eintraege in reads");
    for (const r of reads) {
      const re = globToRegExp(r);
      assert.ok([...TRACKED].some((f) => re.test(f)), id + ": reads-Muster trifft keine Datei: " + r);
      const inPaths = p.paths.some((g) => globToRegExp(g).test(r.replace(/\*+$/, "x")));
      assert.ok(!inPaths, id + ": " + r + " steht schon in paths");
    }
  }
});

test("PG-4 · die Suche loest Importe, new URL(.., import.meta.url), join(ROOT, 'a/b') und fuehrende Schraegstriche auf und ignoriert Pakete", () => {
  const tracked = new Set(["a/x/main.mjs", "a/y/lib.js", "core/registry/r.json", "assets/vu-ui.js", "a/x/data.json"]);
  const text = `import {k} from "../y/lib.js"; import fs from "node:fs"; import pkg from "esbuild";
    const j = JSON.parse(readFileSync(new URL('../../core/registry/r.json', import.meta.url)));
    const p = join(ROOT, 'assets/vu-ui.js'); const q = fetch('/assets/vu-ui.js'); const d = './data.json'; const nope = 'gibt/es/nicht.js';`;
  assert.deepEqual([...referencesOf(ROOT, "a/x/main.mjs", tracked, text)].sort(), ["a/x/data.json", "a/y/lib.js", "assets/vu-ui.js", "core/registry/r.json"]);
});

test("PG-5 · Gegenprobe: ohne reads wird eine echte Abhaengigkeit als Luecke gefunden", () => {
  const fake = { paths: ["scripts/core/diagnose.mjs"], reads: [], ci: "company-intelligence.yml" }; // importiert ./lib.mjs
  assert.ok(productGaps(ROOT, "fake", fake, TRACKED).some((g) => g.datei === "scripts/core/lib.mjs"));
  assert.deepEqual(productGaps(ROOT, "fake", { ...fake, reads: ["scripts/core/lib.mjs", "core/*", "scripts/core/*"] }, TRACKED).filter((g) => g.datei === "scripts/core/lib.mjs"), []);
  // ci.yml: Produkte ohne Eintrag in ci-checks.json haetten keinen Pfadfilter (leere Liste), also Luecken
  assert.ok(filterGaps(ROOT, "gibt-es-nicht", { ...fake, ci: "ci.yml" }).length > 0);
});

test("PG-6 · ci.yml: jeder Pfad der Pruefungen in ci-checks.json steht auch im Pfadfilter des Workflows (sonst startet er nicht)", () => {
  const checks = JSON.parse(readFileSync(join(ROOT, "scripts/ci/ci-checks.json"), "utf8")).checks;
  const wf = prPaths(readFileSync(join(ROOT, ".github/workflows/ci.yml"), "utf8"));
  const res = wf.map(globToRegExp);
  for (const [name, c] of Object.entries(checks)) for (const g of (c.pullRequest && c.pullRequest.paths) || []) {
    if (wf.includes(g)) continue;
    const re = globToRegExp(g);
    const hits = [...TRACKED].filter((f) => re.test(f));
    assert.ok(hits.every((f) => res.some((r) => r.test(f))), name + ": " + g + " fehlt im pull_request-Filter von ci.yml");
  }
});

test("PG-7 · Workflow-Dateien, die ein Produkttest liest, zaehlen als Lesebezug (#2543: PCK-6 las pages-release.yml, quant-ci.yml loeste nicht aus)", () => {
  const tracked = new Set([".github/workflows/pages-release.yml", ".github/workflows/x.yml", "quant/tests/a.test.mjs"]);
  const text = [
    'const wf = readFileSync(join(ROOT, ".github/workflows/pages-release.yml"), "utf8");',
    "const b = '.github/workflows/nicht-eingecheckt.yml';",
    "const c = 'docs/.github/workflows/x.yml';",
  ].join("\n");
  assert.deepEqual([...referencesOf(ROOT, "quant/tests/a.test.mjs", tracked, text)], [".github/workflows/pages-release.yml"]);
  // und die echte Lage: quant liest pages-release.yml und hat es in reads, die CI reagiert darauf
  assert.ok(REG.products.quant.reads.includes(".github/workflows/pages-release.yml"));
  assert.deepEqual(filterGaps(ROOT, "quant", REG.products.quant), []);
});
