/* Pruefung vom 25.12.2026: Fehler, die ein Nutzer in Vorsorge und ETF-Welt gesehen hat. Jeder Fall war vorher rot. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const root = new URL("../../../", import.meta.url);
const text = (p) => readFileSync(new URL(p, root), "utf8");
const S = require("../../../vorsorge/engines/etf-serie.js");
const M = require("../../../vorsorge/engines/vorsorge-math.js");
const F = require("../../../vorsorge/engines/funding.js");
const T = require("../../../vorsorge/engines/ucits-taxonomy.js");
const avd = JSON.parse(text("vorsorge/data/funding-rules/2027-DE.json"));

const wochen = (n, f) => Array.from({ length: n }, (_, i) => Math.round(10000 * f(i)));
const reihe = (w, x = {}) => ({ von: "2025-12-19", bis: "2026-12-18", w, ...x });
const auf = wochen(53, (i) => 1 + i * 0.002); // +10,4 % in einem Jahr

test("QA-1 Reihenwaechter: rueckwaerts laufende und gebrochene Reihen werden nie gezeigt", () => {
  const p = { "1J": { prozent: 10.4 } };
  assert.ok(S.pruefe(reihe(auf), p, "EUR").serie);
  assert.deepEqual(S.pruefe({ von: "2026-12-18", bis: "2025-12-19", w: auf }, p, "EUR"), { serie: null, fw: null });
  assert.deepEqual(S.pruefe(reihe(auf.map((v, i) => (i > 30 ? v * 100 : v))), p, "EUR"), { serie: null, fw: null });
  assert.deepEqual(S.pruefe(reihe(auf), { "1J": { prozent: -9 } }, "EUR"), { serie: null, fw: null }, "passt nicht zur Rendite");
});

test("QA-1 Reihenwaechter: Reihe in Fondswaehrung bleibt nur Verlauf, neue Reihen (c = EUR) gelten", () => {
  const g = S.pruefe(reihe(auf), { "1J": { prozent: -1.5 } }, "USD");
  assert.equal(g.serie, null); assert.ok(g.fw);
  assert.ok(S.pruefe(reihe(auf), {}, "USD").fw, "ohne Vergleichswert keine Euro-Behauptung");
  assert.ok(S.pruefe(reihe(auf, { c: "EUR" }), { "1J": { prozent: 10.4 } }, "USD").serie);
});

test("QA-1 Kurze Reihe fuellt keinen langen Zeitraum", () => {
  assert.equal(S.zeitraum(reihe(auf.slice(0, 7)), 53), null);
  assert.equal(S.zeitraum(reihe(auf), 53).length, 53);
});

test("QA-1 Mini-Verlauf nur, wenn er zur ausgewiesenen 1-Jahres-Rendite passt", () => {
  assert.ok(S.mini([1000, 1050, 1104], 10.4));
  assert.equal(S.mini([1104, 1050, 1000], 10.4), null);
  assert.equal(S.mini([1000, 1050, 1104], -2), null);
});

test("QA-9/10 Eingaben: leeres Feld nimmt den Ersatzwert in der Einheit des Feldes, unsinnige Werte werden begrenzt", () => {
  assert.equal(M.inputNumber("", { fallback: 5, scale: 0.01 }), 0.05, "vorher 5 = 500 % Rendite");
  assert.equal(M.inputNumber("1,5", { fallback: 0, scale: 0.01 }), 0.015);
  assert.equal(M.inputNumber("999", { fallback: 5, min: "-20", max: "20", scale: 0.01 }), 0.2);
  assert.equal(M.inputNumber("-3", { min: "0", max: "" }), 0);
});

test("QA-9 Gespeicherter Plan mit unsinnigen Werten rechnet wieder mit endlichen Zahlen", () => {
  const def = { age: 35, targetAge: 67, start: 5000, lumpSum: 0, monthly: 250, cost: 0.003, inflation: 0.02, desiredIncome: 2800, existingIncome: 1700, payoutYears: 25, returns: { konservativ: 0.03, basis: 0.05, optimistisch: 0.07 } };
  const pl = M.cleanPlan({ age: 40, cost: 9.99, inflation: -1, payoutYears: 0, existingIncome: -500, returns: { basis: 9.99, konservativ: null }, kids: 7 }, def);
  assert.deepEqual([pl.age, pl.cost, pl.inflation, pl.payoutYears, pl.existingIncome, pl.kids], [40, 0.05, -0.02, 1, 0, 3]);
  assert.deepEqual(pl.returns, { konservativ: 0.03, basis: 0.2, optimistisch: 0.07 });
  for (const s of M.plan(pl).scenarios) for (const k of ["nominal", "real", "goalAttainment", "monthlyIncomeReal"]) assert.ok(Number.isFinite(s[k]), k);
  assert.ok(M.leverAnalysis(pl, pl.returns.basis).levers.every((l) => Number.isFinite(l.delta)));
  assert.ok(!("kids" in M.cleanPlan({}, def)));
});

test("QA-14 Kostenvergleich auch in heutiger Kaufkraft", () => {
  const f = M.feeImpact({ start: 5000, lumpSum: 1000, monthly: 250, years: 30, annualReturn: 0.05, costA: 0.002, costB: 0.015, inflation: 0.02 });
  assert.ok(Math.abs(f.real.difference - f.difference / 1.02 ** 30) < 0.01);
  assert.ok(Math.abs(f.real.a - f.real.b - f.real.difference) < 0.01);
  assert.equal(M.feeImpact({ monthly: 1, years: 1, annualReturn: 0, costA: 0, costB: 0 }).real, null);
});

test("QA-7 Eigenanteil nur bis zum Hoechstbetrag von 6.840 Euro im Jahr", () => {
  assert.equal(avd.contributionRules.maximumAnnualContribution, 6840);
  assert.equal(F.ownShare(avd, 300).monthly, 255); // 255 + 540/12
  assert.equal(F.ownShare(avd, 615).monthly, 570);
  assert.deepEqual(F.ownShare(avd, 900), { monthly: null, maxMonthly: 570 });
  assert.match(text("vorsorge/data/funding-rules/sources/bgbl-2026-I-156.txt"), /Einzahlung der Altersvorsorgebeiträge auf 6 840 Euro begrenzt/);
});

test("QA-5 Der Rechner teilt keine Klassen mit dem Reel-Player (.vr ist dort bildschirmfuellend)", () => {
  assert.doesNotMatch(text("vorsorge/ui/rechner.js"), /class="(?:[^"]* )?vr(?:-[a-z-]+)?[ "]/);
  assert.doesNotMatch(text("vorsorge/app.css"), /\.vr[-{ ]/);
});

test("QA-6 Planuebernahme zaehlt die Zulage nicht als eigene Sparrate", () => {
  const s = text("vorsorge/ui/rechner.js");
  assert.match(s, /pl\.monthly = c\.monthly;/);
  assert.doesNotMatch(s, /pl\.monthly = [^;]*allowanceMonthly/);
});

test("QA-11/13 Texte: verkuendetes Gesetz ist kein Entwurf, Europa-Daten gelten nicht als fehlend", () => {
  for (const p of ["vorsorge/ui/etfwelt.js", "vorsorge/ui/etf-reel.js"]) assert.doesNotMatch(text(p), /Gesetzentwurf/);
  for (const p of ["vorsorge/ui/europa.js", "vorsorge/ui/etf.js", "vorsorge/ui/foerderung.js"]) assert.doesNotMatch(text(p), /sobald EU-Kurse vorliegen|noch keine frei nutzbare Quelle|sind noch nicht angebunden/);
});

test("QA-20 Namen: Hgd ist waehrungsgesichert, Kurznamen enden nicht offen", async () => {
  assert.ok(T.classify("Xtrackers MSCI Japan Inhaber-Anteile 2D USD Hgd oN").stil.includes("hedged"));
  const { shortName } = await import("../producer/build-ucits.mjs");
  assert.equal(shortName("Sprott Uranium Miners UCITS ETF - Acc"), "Sprott Uranium Miners");
  assert.equal(shortName("ODDO BHF Global Equity Active UCITS ETF – Accumulating"), "ODDO BHF Global Equity Active");
  assert.equal(shortName("iShares Core MSCI World [UCITS"), "iShares Core MSCI World");
});
