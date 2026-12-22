/* Stichprobe Insider-Geschaefte: der Bericht enthaelt nur Zaehlungen (keine Namen, Betraege, Kurse) - Fixture im Test. */
import test from "node:test";
import assert from "node:assert/strict";
import { summarize, markdown, DEFAULT_KEYS } from "../fiscal-insider-probe.mjs";

const row = (filingDate, transactionDate, type, ad, extra = {}) => ({ holderId: "h" + type.length, holderName: "Erika Muster", filingDate, transactionDate, transactionType: type,
  acquiredDisposed: ad, shares: 100, priceLow: 200.5, priceHigh: 201, transactionValue: 20050, currency: "EUR", sources: ["x"], ...extra });

test("Zusammenfassung: Zaehlungen, Monate, Arten - ohne Namen und Betraege", () => {
  const body = { data: [row("2026-11-03", "2026-10-31", "Buy", "A"), row("2026-06-10", "2026-06-08", "Sell", "D"), row("2024-01-05", "2024-01-02", "Buy", "A", { priceLow: 0, priceHigh: 0, sources: [] })],
                 pagination: { totalCount: 3 } };
  const s = summarize(body, "2026-12-22");
  assert.equal(s.rows, 3); assert.equal(s.totalCount, 3);
  assert.equal(s.firstMonth, "2024-01"); assert.equal(s.lastMonth, "2026-11");
  assert.equal(s.last12Months, 2); assert.deepEqual(s.perMonth12, { "2026-11": 1, "2026-06": 1 });
  assert.deepEqual(s.types, { Buy: 2, Sell: 1 }); assert.deepEqual(s.acquiredDisposed, { A: 2, D: 1 });
  assert.equal(s.withPrice, 2); assert.equal(s.withSources, 2); assert.equal(s.distinctHolders, 2); assert.equal(s.medianFilingLagDays, 3);
  const md = markdown({ ledger: { used: 15, budget: 75, balance: 5000 }, rows: [{ companyKey: "XETR_SAP", summary: s }] });
  assert.doesNotMatch(md, /Muster|200\.5|20050/);
  assert.equal(summarize(null, "2026-12-22").rows, 0);
  assert.equal(DEFAULT_KEYS.length, 5);
});
