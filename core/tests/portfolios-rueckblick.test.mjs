// /portfolios/rueckblick/: Rechnung der Seite auf bekannten Zahlen, Sperre ohne Owner-Freigabe, Wortwahl. Schreibt keine Datei.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build, preview, RULES } from "../../scripts/portfolios/rueckblick-export.mjs";
const R = createRequire(import.meta.url)("../../portfolios/rueckblick/rueckblick.js");
const dates = Array.from({ length: 260 }, (_, i) => new Date(Date.UTC(2010, 11, 31) + i * 7 * 864e5).toISOString().slice(0, 10));
const line = (g) => dates.map((d, i) => [d, +(g ** i).toFixed(6)]);
const src = () => ({ schema: "backtest2-kurven-1.0.0", window: [dates[0], dates.at(-1)], kurven: [...Object.keys(RULES).map((id, k) => ({ id, name: id, points: line(1.001 + k / 1e4) })), { id: "spy", name: "SPY", points: line(1.002) }] });

test("RB-1 · Kennzahlen: Rendite pro Jahr, größter Verlust, Kalenderjahre, Zeitraum, relativ", () => {
  const p = [["2010-12-31", 1], ["2011-06-30", 2], ["2011-12-30", 1.2], ["2012-12-31", 1.8]];
  assert.ok(Math.abs(R.cagr(p) - (1.8 ** (1 / (731 / 365.25)) - 1)) < 1e-9);
  assert.ok(Math.abs(R.maxLoss(p) + 0.4) < 1e-12);
  assert.deepEqual(R.years(p).map(([y, v]) => [y, +v.toFixed(6)]), [["2011", 0.2], ["2012", 0.5]]);
  assert.deepEqual(R.range(p, 1).map((x) => x[0]), ["2012-12-31"]); assert.equal(R.range(p, 0).length, 4);
  assert.deepEqual(R.relative(p, p).map((x) => x[1]), [1, 1, 1, 1]); assert.deepEqual(R.logTicks(9000, 60000), [10000, 20000, 50000]);
});

test("RB-2 · Ohne Owner-Freigabe keine Zahlen: Seite bleibt zu, auch mit Datei; kein Datenartefakt mit anderem Stand", async () => {
  const doc = build(src()); assert.equal(doc.state, "INTERN"); assert.equal(R.validate(doc), null);
  const el = { innerHTML: "" }, dom = { getElementById: () => el }, old = globalThis.fetch;
  try { for (const body of [doc, null, { schema: "x" }]) { globalThis.fetch = async () => ({ ok: !!body, json: async () => body }); await R.start(dom); assert.match(el.innerHTML, /noch nicht freigegeben/); assert.doesNotMatch(el.innerHTML, /%/); } } finally { globalThis.fetch = old; }
  const f = new URL("../../portfolios/data/rueckblick-v1.json", import.meta.url); if (existsSync(f)) assert.equal(JSON.parse(readFileSync(f, "utf8")).state, "PUBLISHED");
});

test("RB-3 · Ansicht: alle neun Regeln, S&P 500 mit Verlust, Hinweis; keine Aufforderung; Rauchtest-Kurven verweigert", () => {
  const doc = build(src()), h = R.view(doc, { id: "quality", mode: "wert", range: 0 });
  for (const id of Object.keys(RULES)) assert.match(h, new RegExp(`data-id="${id}"`));
  assert.match(h, /interne Vorschau/); assert.match(h, /Forschung, nicht zertifiziert/); assert.match(h, /kein verlässlicher Hinweis/); assert.match(h, /Größter Verlust/);
  assert.doesNotMatch(h, /\b(kaufen|verkaufen|jetzt einsteigen|garantiert|Chance)\b/i);
  assert.throws(() => build({ ...src(), smoke: true })); assert.match(preview(doc), /VU_RUECKBLICK_VORSCHAU/);
  const kaputt = build(src()); kaputt.depots[0].points = kaputt.depots[0].points.slice(1); assert.equal(R.validate(kaputt), "PUNKTE");
});
