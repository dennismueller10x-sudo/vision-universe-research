/* Zeile „Nächste Zahlen“ der Aktienseite (aktie/europa.js#nextReportOf, Quelle discover/data/europe/termine.json):
   nur mit Fixtures im Test (TI-1), kein Live-Artefakt. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
test("Nächste Zahlen: Termin aus termine.json als eine Zeile, vergangene und fremde Formen ohne Zeile", () => {
  const M = require("../../../aktie/europa.js").model;
  const doc = { schema: "vu-europe-earnings-calendar-1", securities: {
    ref_SAP_DE_XETR: { date: "2027-01-28", period: "GJ 2026", status: "CONFIRMED", source: "FISCAL_AI" },
    ref_SIE_DE_XETR: { date: "2027-02-14", period: "Q1 2027", status: "ESTIMATE", source: "ESTIMATE_FROM_REPORTS" },
    ref_OLD_DE_XETR: { date: "2026-11-01", period: "Q3 2026", status: "CONFIRMED", source: "FISCAL_AI" },
    ref_BAD_DE_XETR: { date: "2027-02-01", period: "GJ 2026", status: "RAW" } } };
  assert.deepEqual(M.nextReportOf(doc, "ref_SAP_DE_XETR", "2026-12-22"), { date: "2027-01-28", status: "CONFIRMED", text: "28.01.2027 · Jahreszahlen 2026 · bestätigt (Fiscal.ai)" });
  assert.equal(M.nextReportOf(doc, "ref_SIE_DE_XETR", "2026-12-22").text, "14.02.2027 · Zahlen Q1 2027 · geschätzt");
  assert.equal(M.nextReportOf(doc, "ref_OLD_DE_XETR", "2026-12-22"), null);
  assert.equal(M.nextReportOf(doc, "ref_BAD_DE_XETR", "2026-12-22"), null);
  assert.equal(M.nextReportOf(null, "ref_SAP_DE_XETR", "2026-12-22"), null);
  assert.equal(M.nextReportOf({ schema: "x", securities: doc.securities }, "ref_SAP_DE_XETR", "2026-12-22"), null);
  const src = M.sourcesOf({ id: "ref_SAP_DE_XETR", ticker: "SAP.DE", name: "SAP", termine: doc, today: "2026-12-22" }, []);
  assert.equal(src.detail.nextReport.date, "2027-01-28");
});
