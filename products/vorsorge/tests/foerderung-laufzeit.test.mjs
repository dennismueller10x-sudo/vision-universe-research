/* Zweite Pruefung der Foerderregeln am Gesetzestext (BGBl. 2026 I Nr. 156), 25.12.2026. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const F = require("../../../vorsorge/engines/funding.js");
const R = require("../../../vorsorge/engines/rechner.js");
const M = require("../../../vorsorge/engines/vorsorge-math.js");
const Mo = require("../../../vorsorge/engines/monitor.js");
const text = (p) => readFileSync(new URL("../../../" + p, import.meta.url), "utf8");
const json = (p) => JSON.parse(text("vorsorge/data/" + p));
const avd = json("funding-rules/2027-DE.json"), ri = json("funding-rules/2026-DE-riester.json");
const ctx = { rules: avd, assumptions: json("steuer-annahmen.json"), plan: { cost: 0.003, inflation: 0.02, returns: { konservativ: 0.03, basis: 0.05, optimistisch: 0.07 } }, referenceYear: 2027, targetAge: 67 };
const rechne = (children) => R.calculate({ birthYear: 1985, band: "25-50", children, monthly: 150 }, ctx);

test("a) Einsteigerbonus nur fuer unmittelbar Berechtigte (§ 84 Satz 2, § 79 Satz 1 EStG)", () => {
  const z = (indirectSpouse) => F.altersvorsorgedepot(avd, { ownContribution: 1800, age: 22, firstContract: true, indirectSpouse });
  assert.equal(z(false).careerStarterBonus, 200);
  assert.equal(z(true).careerStarterBonus, 0);
  assert.equal(z(true).total, 175);
});

test("b) Rechner: Kinderzulage endet mit dem Jahr des 18. Geburtstags", () => {
  const ohne = rechne([]), kind = rechne([{ birthYear: 2009 }]);
  // ein Jahr lang 300 Euro, danach 24 Jahre verzinst: rund 960 Euro, nicht 25 Jahre Zulage
  assert.ok(kind.wealth - ohne.wealth > 900 && kind.wealth - ohne.wealth < 1000, String(kind.wealth - ohne.wealth));
  assert.equal(kind.allowanceTotal, 25 * 540 + 300);
  assert.equal(rechne([{ birthYear: 2024 }]).allowanceTotal, 25 * 540 + 16 * 300);
  assert.ok(Math.abs(kind.curve.at(-1) - kind.wealth) < 0.01);
});

test("b) Weiter gezahltes Kindergeld zaehlt laengstens bis zum Jahr des 25. Geburtstags", () => {
  assert.equal(rechne([{ birthYear: 2005, childBenefit: true }]).allowanceTotal, 25 * 540 + 4 * 300);
  assert.equal(rechne([{ birthYear: 2001, childBenefit: true }]).childAllowance, 0);
});

test("b) Gemeinsame Bausteine: Zulagen je Jahr, Endwert und Planspiel mit Liste je Jahr", () => {
  const s = F.allowanceSchedule(avd, { ownContribution: 1800, children: [{ years: 2 }, {}] }, 12);
  assert.deepEqual(s.perYear.map((x) => (x - 540) / 300), [2, 2, 1, 1, 1, 1, 1, 1, 1, 1, 0, 0], "ohne Angabe zehn Jahre");
  const a = { start: 1000, monthly: 100, years: 20, annualReturn: 0.05, annualCost: 0.003 };
  const gleich = M.futureValueVarying(a, Array(20).fill(300)), alt = M.futureValue({ ...a, monthly: 125 });
  assert.ok(Math.abs(gleich.nominal - alt.nominal) < 0.01 && Math.abs(gleich.invested - alt.invested) < 0.01);
  const h = (annualSubsidy) => M.historicalScenarios({ cagr: 0.05, vol: 0, years: 3, monthly: 0, annualSubsidy });
  assert.equal(h([300, 0, 0]).subsidies, 300);
  assert.ok(Math.abs(h([300, 0, 0]).scenarios[1].nominal - 300 * 1.05 ** 2) < 0.01);
  assert.equal(h([300, 300, 300]).scenarios[1].nominal, h(300).scenarios[1].nominal);
});

test("b) Alle Ansichten mit Kinderzulage rechnen je Jahr und nennen die Annahme", () => {
  for (const p of ["plan", "intel", "etfziel", "foerderung"]) {
    const s = text(`vorsorge/ui/${p}.js`);
    assert.match(s, /allowanceSchedule\(/, p); assert.match(s, /Kindergeld läuft noch/, p); assert.match(s, /Annahme|angenommen/, p);
  }
});

test("c) Je Vertrag hoechstens 6.840 Euro im Jahr; Rest wird als freies Depot benannt", () => {
  assert.deepEqual(F.contractSplit(avd, 1000), { maxMonthly: 570, inside: 570, outside: 430 });
  assert.equal(F.contractSplit(avd, 570).outside, 0);
  for (const p of ["plan", "intel", "etfziel"]) { const s = text(`vorsorge/ui/${p}.js`); assert.match(s, /contractSplit\(/, p); assert.match(s, /Je Vertrag passen höchstens/, p); assert.match(s, /freien Depot, ohne Zulage/, p); }
});

test("d) Riester: neue Foerderung ohne Vertragswechsel als eigenes Szenario (§ 52 Abs. 50a Satz 4 EStG)", () => {
  const s = F.riesterSwitch(ri, avd, { ownContribution: 1200, previousYearIncome: 40000, years: 32 });
  const c = Mo.riesterComparison({ contractValue: 15000, ownMonthly: 100, allowanceYearly: s.keepPerYear, newAllowanceYearly: s.realignPerYear, years: 32, keepReturn: 0.02, keepCost: 0.015, newReturn: 0.05, newCost: 0.005, switchCost: 300, guaranteedValue: 20000 }, M);
  assert.ok(c.keepNewLaw.endValue > c.keep.endValue && c.keepNewLaw.endValue < c.realign.endValue);
  assert.equal(c.keepNewLaw.guaranteeFloor, 20000);
  assert.ok(Math.abs(c.lawDifference + c.contractDifference - c.difference) < 0.01);
  assert.ok(!("recommendation" in c));
});

test("d) Riester: Kinder vor 2008 mit 185 Euro (altes Recht), laengstens bis zum 25. Geburtstag", () => {
  const s = F.riesterSwitch(ri, avd, { ownContribution: 2000, previousYearIncome: 40000, olderChildCount: 1, childYears: 10, referenceYear: 2027, years: 8 });
  assert.equal(s.keepPerYear[0], 175 + 185); assert.equal(s.realignPerYear[0], 540 + 300);
  assert.equal(s.realignPerYear[5], 840); assert.equal(s.realignPerYear[6], 540, "Jahrgang 2007 wird 2032 25");
});

test("Foerderrechner: bei mittelbar Berechtigten zaehlen die Beitraege des Ehepartners", () => {
  assert.match(text("vorsorge/ui/foerderung.js"), /zählen seine geförderten Beiträge, nicht deine/);
});
