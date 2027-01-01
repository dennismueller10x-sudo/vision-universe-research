import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const R = require("../../../vorsorge/engines/rechner.js");
const F = require("../../../vorsorge/engines/funding.js");
const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url), "utf8"));
const avd = read("../../../vorsorge/data/funding-rules/2027-DE.json");
const assumptions = read("../../../vorsorge/data/steuer-annahmen.json");
const plan = { cost: 0.003, inflation: 0.02, returns: { konservativ: 0.03, basis: 0.05, optimistisch: 0.07 } };
const ctx = { rules: avd, assumptions, plan, referenceYear: 2027, targetAge: 67 };
const close = (a, b, eps = 0.01) => assert.ok(Math.abs(a - b) <= eps, `${a} != ${b}`);

test("Steuer-Annahmen: lueckenlose Spannen, Satz je Spanne, als Annahme gekennzeichnet", () => {
  assert.equal(assumptions.kind, "ANNAHME");
  for (let i = 1; i < assumptions.bands.length; i++) assert.equal(assumptions.bands[i].from, assumptions.bands[i - 1].to);
  const rates = assumptions.bands.map((b) => b.marginalRate);
  assert.deepEqual(rates, [...rates].sort((a, b) => a - b), "Grenzsteuersatz steigt mit dem Einkommen");
  assert.ok(rates.every((r) => r > 0 && r <= 0.45));
});

test("150 EUR im Monat: volle Grundzulage 540 EUR, Zulagen folgen der Regeldatei", () => {
  const r = R.calculate({ birthYear: 1985, band: "25-50", children: [], monthly: 150, firstContract: false }, ctx);
  assert.equal(r.ownContribution, 1800);
  assert.equal(r.basicAllowance, 540);
  assert.equal(r.childAllowance, 0);
  close(r.allowanceMonthly, 45);
  const direct = F.altersvorsorgedepot(avd, { ownContribution: 1800, age: 42, children: [], firstContract: false });
  assert.equal(r.basicAllowance, direct.basicAllowance);
});

test("Steuervorteil: (Eigenbeitrag bis Deckel + Zulage) x Grenzsteuersatz - Zulage, nie negativ", () => {
  const t = R.taxBenefit(avd, 1800, 540, 0.30);
  close(t.deductible, 2340);
  close(t.benefit, 2340 * 0.30 - 540);
  assert.equal(R.taxBenefit(avd, 1800, 540, 0.10).benefit, 0, "Guenstigerpruefung: Zulage bleibt, Vorteil nie negativ");
  close(R.taxBenefit(avd, 3000, 540, 0.30).deductible, 2340, 0.01); // Deckel 1.800 EUR
  const r = R.calculate({ birthYear: 1985, band: "50-75", children: [], monthly: 150 }, ctx);
  close(r.totalPerYear, r.allowance + r.taxBenefit);
});

test("Oberhalb der Foerdergrenze waechst die Zulage nicht mehr", () => {
  const a = R.calculate({ birthYear: 1985, band: "25-50", children: [], monthly: 150 }, ctx);
  const b = R.calculate({ birthYear: 1985, band: "25-50", children: [], monthly: 300 }, ctx);
  assert.equal(a.basicAllowance, b.basicAllowance);
  assert.ok(b.wealth > a.wealth);
});

test("Unter Mindestbeitrag keine Zulage; Kinder zaehlen nur mit Kindergeld im Beitragsjahr", () => {
  const low = R.calculate({ birthYear: 1985, band: "25-50", children: [], monthly: 5 }, ctx);
  assert.equal(low.eligible, false);
  assert.equal(low.allowance, 0);
  assert.ok(low.reason);
  const k = R.calculate({ birthYear: 1985, band: "25-50", children: [{ birthYear: 2008 }, { birthYear: 2015 }], monthly: 150 }, ctx);
  assert.equal(k.children[0].hasChildBenefit, false, "2008 geboren: das ganze Jahr 2027 volljaehrig");
  assert.equal(k.children[1].hasChildBenefit, true);
  assert.equal(k.childAllowance, 300);
});

test("Berufseinsteigerbonus nur unter 25 und beim ersten Vertrag", () => {
  const young = R.calculate({ birthYear: 2005, band: "bis25", children: [], monthly: 100, firstContract: true }, ctx);
  assert.equal(young.careerStarterBonus, 200);
  const old = R.calculate({ birthYear: 1985, band: "bis25", children: [], monthly: 100, firstContract: true }, ctx);
  assert.equal(old.careerStarterBonus, 0);
});

test("Szenarien: konservativ < Basis < optimistisch, Kurve endet im Basiswert, Spanne stimmt", () => {
  const r = R.calculate({ birthYear: 1985, band: "25-50", children: [], monthly: 150 }, ctx);
  assert.equal(r.years, 25);
  assert.ok(r.scenarios[0].nominal < r.scenarios[1].nominal && r.scenarios[1].nominal < r.scenarios[2].nominal);
  close(r.curve[r.curve.length - 1], r.wealth);
  assert.equal(r.curve.length, r.years + 1);
  assert.deepEqual(r.wealthRange, [r.scenarios[0].nominal, r.scenarios[2].nominal]);
  assert.ok(r.scenarios[1].real < r.scenarios[1].nominal);
});

test("Unbekannte Einkommensspanne: kein erfundener Steuervorteil", () => {
  const r = R.calculate({ birthYear: 1985, band: "gibt-es-nicht", children: [], monthly: 150 }, ctx);
  assert.equal(r.taxBenefit, null);
  assert.equal(r.totalPerYear, r.allowance);
});

/* Pruefung 25.12.2026, Fund 4: gerechnet wurde mit Beitragsjahr - Geburtsjahr statt mit dem Alter zu Jahresbeginn. */
test("Einsteigerbonus: Alter zu Beginn des Beitragsjahres (Jahrgang 2002 bekommt ihn 2027, 2001 nicht)", () => {
  const b = (y) => R.calculate({ birthYear: y, band: "25-50", children: [], monthly: 150 }, ctx).careerStarterBonus;
  assert.deepEqual([2001, 2002, 2003].map(b), [0, 200, 200]);
});
test("Kinderzulage: im Jahr des 18. Geburtstags noch ja, danach nur mit der Angabe, dass Kindergeld gezahlt wird", () => {
  const k = (c) => R.calculate({ birthYear: 1985, band: "25-50", children: [c], monthly: 150 }, ctx).childAllowance;
  assert.equal(k({ birthYear: 2009 }), 300);
  assert.equal(k({ birthYear: 2008 }), 0);
  assert.equal(k({ birthYear: 2005, childBenefit: true }), 300);
  assert.equal(k({ birthYear: 2015, childBenefit: false }), 0);
});
/* Fund 8: Neuausrichtung = neuer Vertrag ab 2027, also neues Recht fuer alle Vertraege (§ 52 Abs. 50a Satz 6 EStG). */
test("Riester-Vergleich: Neuausrichtung mit der Zulage nach neuem Recht", () => {
  const ri = read("../../../vorsorge/data/funding-rules/2026-DE-riester.json");
  const s = F.riesterSwitch(ri, avd, { ownContribution: 1200, previousYearIncome: 40000, childCount: 0 });
  assert.equal(Math.round(s.keepYearly), 147); assert.equal(s.realignYearly, 390);
  assert.equal(F.riesterSwitch(ri, avd, { ownContribution: 60, previousYearIncome: 1000, childCount: 2 }).realignYearly, 0, "unter 120 Euro keine Zulage");
  assert.match(readFileSync(new URL("../../../vorsorge/ui/foerderung.js", import.meta.url), "utf8"), /newAllowanceYearly: sw\.realignPerYear/);
});
