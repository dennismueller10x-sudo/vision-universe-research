// Plausibilitaetspruefung Marketstack gegen Fiscal: nur synthetische Reihen, kein Anbieter-Aufruf.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { assess, markdown } from "../europe-plausibility.mjs";

const days = (n, f) => Array.from({ length: n }, (_, i) => [new Date(Date.UTC(2025, 11, 1) + i * 86400000).toISOString().slice(0, 10), f(i)]);
const ms = days(400, (i) => 100 - i * 0.1);

test("echte Bewegung: gleiche Reihe bis auf Dividendenabschlag gilt als bestaetigt", () => {
  const r = assess(ms, ms.map(([d, c], i) => [d, c * (1 - 0.02 * (399 - i) / 399)]));
  assert.equal(r.cls, "MOVE_CONFIRMED"); assert.equal(r.steps.length, 0);
});
test("falsches Instrument oder Einheit: anderes Niveau am juengsten Tag", () => {
  assert.equal(assess(ms, ms.map(([d, c]) => [d, c * 100])).cls, "INSTRUMENT_OR_UNIT");
});
test("Kapitalmassnahme: Sprung im Verhaeltnis wird mit Datum gemeldet", () => {
  const split = ms[300][0], r = assess(ms.map(([d, c]) => [d, d < split ? c * 2 : c]), ms);
  assert.equal(r.cls, "CAPITAL_MEASURE"); assert.deepEqual(r.steps, [split]);
});
test("Ausgabe enthaelt keine Kurse, nur Abweichungen und Klassen", () => {
  const r = assess(ms, ms), md = markdown({ now: "x", budget: 1, credits: 1, classes: { MOVE_CONFIRMED: 1 }, rows: [{ ticker: "T.DE", ...r }] });
  assert.ok(!md.includes(String(ms.at(-1)[1])) && !/60\.1|99\.9/.test(md));
  for (const k of Object.keys(r)) assert.ok(["cls", "overlapDays", "lastCommon", "levelDevPct", "steps", "msMovePct", "fiscalMovePct", "gapPp"].includes(k), k);
});
test("Workflow-Modus plausibel: Secret, kein Upload der Ausgabe", () => {
  const wf = readFileSync(new URL("../../../.github/workflows/firecrawl-fiscal-test.yml", import.meta.url), "utf8");
  assert.match(wf, /europe-plausibility\.mjs --out="\$RUNNER_TEMP\/plausi"/);
  assert.ok(!/path:.*plausi/.test(wf));
});
