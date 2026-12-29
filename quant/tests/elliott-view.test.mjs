/* Elliott-Darstellung ohne Produktionsdaten: Beschriftung des Kursstands, Zonentexte (Fehlercheck 25.12.2026). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const M = require("../../elliott/engine/home-model.js");
const read = (f) => readFileSync(new URL("../../" + f, import.meta.url), "utf8");

test("EHV-7 · Montag bis Mittwoch läuft die Woche noch: „Letzter Schluss“ statt „Wochenschluss“", () => {
  const g = (asOf) => M.gapOfRow({ close: 10, inv: 9, dir: "BULLISH", asOf, tf: "1W" });
  assert.equal(g("2026-12-22").closeLabel, "Letzter Schluss 22.12.");
  assert.match(g("2026-12-22").line, /\(Letzter Schluss 22\.12\.\)/);
  for (const d of ["2026-12-24", "2026-12-18", "2026-12-20"]) assert.match(g(d).closeLabel, /^Wochenschluss /, d);
});

test("QA-M13 · Zone, deren Grenzen auf dieselbe Zahl runden, steht als eine Zahl", () => {
  const R = require("../../elliott/radar.js");
  assert.equal(R.span([6.518, 6.522]), "6,52");
  assert.equal(R.span([6.5, 6.9]), "6,50–6,90");
  assert.equal(R.span([6.5, 6.9], " bis "), "6,50 bis 6,90");
  for (const f of ["elliott/radar.js", "elliott/stage.js", "elliott/bigpicture.js"]) assert.doesNotMatch(read(f), /num\([\w.]+(\.lo|\[0\])\) \+ "–" \+ num\(/, f + ": Spannen nur über span()");
});

test("Zonentext-Helfer der Bühne wird von keiner Zeitspannen-Variable verdeckt", () => {
  for (const f of ["stage.js", "bigpicture.js", "radar.js"]) {
    const js = read("elliott/" + f), name = /function (z?span)\(z/.exec(js)[1];
    assert.doesNotMatch(js, new RegExp("(var|let|const|,) *" + name + " *="), f + ": " + name + " wäre im Geltungsbereich keine Funktion");
  }
});
