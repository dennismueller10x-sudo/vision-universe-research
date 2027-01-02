// Owner 01.01.2027: In App und Rechtstexten steht kein Zertifizierungsstand mehr. Backtests heissen
// „Rückrechnung, keine Prognose“, Tagesergebnisse einer Regel „Regel-Ergebnis, keine Prognose“.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
const FLAECHEN = ["aktie", "assets", "discover/app.js", "discover/ui", "elliott", "konto", "landing", "mein-dashboard", "portfolios", "quant/app", "quant/methodology/index.html",
  "supertrader", "technical", "website", "workers/vu-account/src"];

test("Kein „nicht zertifiziert“ in sichtbaren Flächen", () => {
  const files = execFileSync("git", ["ls-files", "-z", "--", ...FLAECHEN], { cwd: ROOT, maxBuffer: 1 << 28 }).toString().split("\0")
    .filter((f) => /\.(js|mjs|html)$/.test(f) && !/(^|\/)(tests|data)\//.test(f));
  assert.ok(files.length > 100);
  const treffer = files.filter((f) => /nicht zertifiziert/i.test(readFileSync(ROOT + "/" + f, "utf8").replace(/^\s*(\/\/|\*).*$/gm, "")));
  assert.deepEqual(treffer, []);
});

test("Hinweistexte tragen die neuen Etiketten", () => {
  const n = JSON.parse(readFileSync(ROOT + "/assets/legal-notices.json", "utf8"));
  assert.equal(n.notices.backtest.label, "Rückrechnung, keine Prognose");
  assert.equal(n.labels.research, "Regel-Ergebnis, keine Prognose");
});
