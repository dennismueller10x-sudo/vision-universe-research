#!/usr/bin/env node
// Friert die Kursreihen ein, die eine Bereinigung aus dem Repo nimmt (Teil B2c, Steuerung 21.11.2026): byte-gleiche Kopien
// nach quant/tests/fixtures/research-series/<Pfad>, damit Forschungs-Tests (V10-Population, Elliott M11-P6, Backtests) nach
// B3 dieselben Bytes lesen (scripts/quant/lib/data-fixture.mjs#researchSeriesRoot). Vorhandene Kopien bleiben unveraendert.
//   node scripts/quant/freeze-research-series-fixture.mjs --cleanup docs/data/security-master/<freigabe>.json
// freezeSeries() nutzt auch der Eignungslauf (scripts/market/freeze-research-leavers.mjs, Steuerung 04.12.2026).
import { readFileSync, existsSync, mkdirSync, copyFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { REPO, RESEARCH_SERIES_FIXTURE } from "./lib/data-fixture.mjs";

export const SERIES_DIRS = ["quant/data/market/discover-series", "quant/data/market/discover-series-long"];

/** Kopiert die Reihen der securityIds ins Fixture; vorhandene Kopien bleiben. */
export function freezeSeries(ids, { root = REPO } = {}) {
  let neu = 0, da = 0;
  for (const id of [...new Set(ids)].sort()) for (const d of SERIES_DIRS) {
    const src = join(root, d, id + ".json"), dst = join(root, RESEARCH_SERIES_FIXTURE, d, id + ".json");
    if (!existsSync(src)) continue;
    if (existsSync(dst)) { da++; continue; }
    mkdirSync(dirname(dst), { recursive: true }); copyFileSync(src, dst); neu++;
  }
  return { copied: neu, kept: da };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
  const cleanup = arg("--cleanup");
  if (!cleanup) throw Error("--cleanup <Freigabeliste> angeben");
  const doc = JSON.parse(readFileSync(join(REPO, cleanup), "utf8"));
  const ids = [...new Set((doc.leave || []).map((x) => x.securityId))].sort();
  console.log(JSON.stringify({ cleanup, titles: ids.length, ...freezeSeries(ids) }));
}
