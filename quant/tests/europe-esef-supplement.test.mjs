/* Quant Europa: amtliche ESEF-Jahreswerte ergaenzen fehlende Geschaeftszahlen (europe-fundamental-doc-1.2.0).
   Nur synthetische Dokumente, keine Live-Daten. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadEsef, esefProvenance, ESEF_FILE } from "../../scripts/quant/build-europe-quant.mjs";

const require = createRequire(import.meta.url);
const Doc = require("../engines/europe-fundamental-doc.js");
const Inputs = require("../engines/fundamental-inputs.js");

const SHA = "c".repeat(64);
function entry(years, currency = "EUR") {
  return { securityId: "ref_X_DE_XETR", ticker: "X.DE", name: "X AG", currency, years: years.map(([end, metrics]) => ({ end, metrics,
    concepts: Object.fromEntries(Object.keys(metrics).map((m) => [m, m === "free_cash_flow" ? "derived:operating_cash_flow-capital_expenditures" : "ifrs-full:" + m])),
    sources: [{ sha256: SHA, fiscalYearEnd: end, knownFrom: String(Number(end.slice(0, 4)) + 1) + "-03-31", metrics: Object.keys(metrics) }] })) };
}
function fiscalDoc() {
  const row = (fy, end, v) => [fy, "FY", end, v, String(fy + 1) + "-04-30", null, 0];
  return { schema: Doc.SCHEMA, currency: "EUR", reportingTemplate: "Standard", ttm: {}, quarterly: {},
    annual: { revenue: [row(2024, "2024-12-31", 900), row(2025, "2025-12-31", 1000)], operating_income: [row(2025, "2025-12-31", 120)],
      total_debt: [row(2025, "2025-12-31", 333)], cash_and_equivalents: [row(2025, "2025-12-31", 100)] } };
}

test("Fiscal hat Vorrang: ESEF fuellt nur fehlende Kennzahlen je Geschaeftsjahr, mit Herkunft in der Zeile", () => {
  const doc = fiscalDoc();
  const r = Doc.supplementWithEsef(doc, entry([["2025-12-31", { revenue: 999, total_debt: 350, pretax_income: 100, income_tax_expense: 25, stockholders_equity: 800, total_assets: 2000 }]]));
  assert.equal(r.reason, null);
  assert.deepEqual(r.added.map((a) => a.metric).sort(), ["income_tax_expense", "pretax_income", "stockholders_equity", "total_assets"]);
  assert.equal(r.doc.annual.revenue.find((x) => x[2] === "2025-12-31")[3], 1000, "Fiscal-Umsatz bleibt");
  assert.equal(r.doc.annual.total_debt[0][3], 333, "Fiscal-Schulden bleiben");
  const eq = r.doc.annual.stockholders_equity[0];
  assert.deepEqual([eq[2], eq[3], eq[4], eq[5]], ["2025-12-31", 800, "2026-03-31", "ESEF:" + SHA.slice(0, 12)]);
  assert.equal(doc.annual.stockholders_equity, undefined, "Eingangsdokument unveraendert");
});

test("Geschaeftsjahr statt TTM: mit ESEF-Steuern und -Eigenkapital entsteht der ROIC mit denselben Formeln", () => {
  const before = Inputs.compute(Doc.toFiscalYearDoc(fiscalDoc(), "2026-12-22"), "2026-12-22", null);
  assert.equal(Number.isFinite(before.raws.roicTtm), false);
  const doc = Doc.supplementWithEsef(fiscalDoc(), entry([["2025-12-31", { pretax_income: 100, income_tax_expense: 25, stockholders_equity: 800 }]])).doc;
  const after = Inputs.compute(Doc.toFiscalYearDoc(doc, "2026-12-22"), "2026-12-22", null);
  assert.ok(Number.isFinite(after.raws.roicTtm));
  const early = Inputs.compute(Doc.toFiscalYearDoc(doc, "2026-03-30"), "2026-03-30", null);
  assert.equal(Number.isFinite(early.raws.roicTtm), false, "vor 'bekannt ab' zaehlt der ESEF-Wert nicht");
});

test("keine Ergaenzung bei anderer Waehrung, veraltetem ESEF-Stand oder ohne Jahre; ohne Fiscal traegt ESEF allein", () => {
  assert.equal(Doc.supplementWithEsef(fiscalDoc(), entry([["2025-12-31", { pretax_income: 1 }]], "USD")).reason, "REPORTING_CURRENCY_MISMATCH");
  assert.equal(Doc.supplementWithEsef(fiscalDoc(), entry([["2023-12-31", { pretax_income: 1 }]])).reason, "ESEF_NOT_CURRENT");
  assert.equal(Doc.supplementWithEsef(fiscalDoc(), entry([])).reason, "NO_ESEF_YEARS");
  assert.equal(Doc.supplementWithEsef(null, null).doc, null);
  const only = Doc.supplementWithEsef(null, entry([["2024-12-31", { revenue: 900, net_income: 50 }], ["2025-12-31", { revenue: 1000, net_income: 60, total_assets: 2000 }]]));
  assert.equal(only.doc.source.provider, "ESEF"); assert.equal(only.doc.currency, "EUR"); assert.equal(only.added.length, 5);
  const c = Inputs.compute(Doc.toFiscalYearDoc(only.doc, "2026-12-22"), "2026-12-22", null);
  assert.ok(Number.isFinite(c.raws.roaTtm));
});

test("Herkunft je Wert und Laden der Datei", () => {
  const p = esefProvenance([{ metric: "pretax_income", end: "2025-12-31", knownFrom: "2026-03-31", sha256: SHA }, { metric: "total_assets", end: "2025-12-31", knownFrom: "2026-03-31", sha256: SHA }], "SUPPLEMENT");
  assert.deepEqual(p, { source: "ESEF", role: "SUPPLEMENT", values: 2, years: [{ fiscalYearEnd: "2025-12-31", knownFrom: "2026-03-31", package: SHA.slice(0, 12), metrics: ["pretax_income", "total_assets"] }] });
  assert.equal(esefProvenance([], "SUPPLEMENT"), null);
  const root = mkdtempSync(join(tmpdir(), "esef-load-"));
  assert.equal(loadEsef(root).size, 0, "ohne Datei leer");
  mkdirSync(dirname(join(root, ESEF_FILE)), { recursive: true });
  writeFileSync(join(root, ESEF_FILE), JSON.stringify({ schema: "vu-europe-esef-quant-1", securities: [entry([["2025-12-31", { revenue: 1 }]]), { securityId: "leer", years: [] }] }));
  assert.deepEqual([...loadEsef(root).keys()], ["ref_X_DE_XETR"]);
  writeFileSync(join(root, ESEF_FILE), JSON.stringify({ schema: "anders", securities: [entry([["2025-12-31", { revenue: 1 }]])] }));
  assert.equal(loadEsef(root).size, 0, "fremdes Schema wird nicht gelesen");
});
