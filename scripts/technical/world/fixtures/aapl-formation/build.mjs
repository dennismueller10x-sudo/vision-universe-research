#!/usr/bin/env node
// Baut die eingefrorene AAPL-Vorlage (README.md) aus git: Shard AA.json.gz von technical-signals-v1 an einem
// festen Commit, reduziert auf AAPL. Kein Anbieter-Abruf, keine Engine-Rechnung; das Instrument bleibt
// unveraendert (Bars, Bundle, Historie, Herkunft). Fehlt der Commit im flachen Checkout, wird er nachgeladen.
//
//   node scripts/technical/world/fixtures/aapl-formation/build.mjs [--commit=<sha>] [--ticker=AAPL]
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

export const SOURCE_COMMIT = "98a168820ee28ee5e5beea62ac98b4bcfc58fefc";
export const SOURCE_PATH = "quant/data/product/technical-signals-v1/AA.json.gz";
const arg = (k, d) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=")[1] || d;

function gitShow(commit, path) {
  const spec = commit + ":" + path;
  try { return execFileSync("git", ["show", spec], { maxBuffer: 1 << 30 }); }
  catch {
    execFileSync("git", ["fetch", "-q", "--depth=1", "origin", commit], { stdio: "inherit" });
    return execFileSync("git", ["show", spec], { maxBuffer: 1 << 30 });
  }
}

export function build({ commit = SOURCE_COMMIT, ticker = "AAPL" } = {}) {
  const doc = JSON.parse(gunzipSync(gitShow(commit, SOURCE_PATH)).toString("utf8"));
  const inst = doc.instruments && doc.instruments[ticker];
  if (!inst || !inst.bars) throw new Error(ticker + " fehlt in " + SOURCE_PATH + " @ " + commit);
  const out = { schemaVersion: doc.schemaVersion, shard: doc.shard, generatedAt: doc.generatedAt, instruments: { [ticker]: inst },
    fixture: { source: SOURCE_PATH, commit, ticker } };
  return gzipSync(Buffer.from(JSON.stringify(out)), { level: 9 });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const target = new URL("./instrument.json.gz", import.meta.url);
  writeFileSync(target, build({ commit: arg("commit", SOURCE_COMMIT), ticker: arg("ticker", "AAPL") }));
  console.log("geschrieben: " + fileURLToPath(target));
}
