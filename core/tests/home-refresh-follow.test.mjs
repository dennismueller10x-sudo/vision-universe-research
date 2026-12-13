/* Startseite folgt jedem Discover-Neubau (12.12.2026, Freshness HOME_FRESH rot): index.html liest discover/data/stocks
   (scripts/home/build-home.mjs). Jeder Workflow, der Discover mit dem Erzeuger neu baut und committet, steht deshalb in den
   workflow_run-Ausloesern von home-refresh.yml; sonst zeigt die Startseite bis zum naechsten Marktdaten-Lauf alte Werte. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

const dir = new URL("../../.github/workflows/", import.meta.url);
const read = (f) => readFileSync(new URL(f, dir), "utf8");
const AUSNAHMEN = { "ci.yml": "Pruefung, committet nicht", "quant-ci.yml": "Pruefung, committet nicht" };

test("HF-1 · jeder Workflow mit build-discover-data.mjs loest home-refresh.yml aus", () => {
  const home = read("home-refresh.yml");
  const block = home.slice(home.indexOf("workflow_run:"), home.indexOf("types: [completed]"));
  const genannt = [...block.matchAll(/^\s*-\s*"([^"]+)"\s*$/gm)].map((m) => m[1]);
  const fehlt = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".yml") && !AUSNAHMEN[x])) {
    const src = read(f);
    if (!/^\s*(?:run:\s*)?node scripts\/discover\/build-discover-data\.mjs/m.test(src)) continue;
    const name = (/^name:\s*"?(.+?)"?\s*$/m.exec(src) || [])[1];
    if (!genannt.includes(name)) fehlt.push(f + " (" + name + ")");
  }
  assert.ok(genannt.includes("Marktdaten-Refresh (Produktuniversum, Tageskurse + Faktoren + Discover)"), "Erkennung greift");
  assert.deepEqual(fehlt, [], "in home-refresh.yml unter workflow_run.workflows eintragen");
});
