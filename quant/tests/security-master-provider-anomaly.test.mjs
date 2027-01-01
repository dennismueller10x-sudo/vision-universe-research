/* Register belegter Anbieterfehler im Startdatum (Quant 28.12.2026, Fall 2025-11-05). */
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { applyProviderAnomaly, loadProviderAnomaly, validateProviderAnomaly, PROVIDER_ANOMALY_SCHEMA } from "../../scripts/market/lib/security-master-provider-anomaly.mjs";

const ROOT = join(import.meta.dirname, "..", "..");
const ev = [{ ticker: "A", ref: "Beleg A mit genug Text fuer die Pruefung" }, { ticker: "B", ref: "Beleg B mit genug Text fuer die Pruefung" }];
const doc = { schemaVersion: PROVIDER_ANOMALY_SCHEMA, records: [{ startDate: "2025-11-05", provider: "tiingo", firstSeen: "2026-12-23", validUntil: "2027-02-28", evidence: ev }] };
const prow = (ticker, exchange, startDate, endDate) => ({ ticker, exchange, assetType: "Stock", currency: "USD", startDate, endDate, name: null });
const mrow = (ticker, exchange, start, end, active = true) => ({ ticker, exchange, start_date: start, end_date: end, provider: "tiingo", currency: "USD", source_provenance: "PROVIDER_SUPPORTED_TICKERS",
  baseline_security_id: "ref_" + ticker, canonical_id: `tiingo:${exchange}:${ticker}:${start}`, active_status: active ? "ACTIVE" : "INACTIVE" });
const T = "2026-12-28";

test("PA-1 alte Zeile mit Start = Ende = Anomalie-Datum: Vorzeile bleibt, Ende aus der Vorzeile", () => {
  const { rows, report } = applyProviderAnomaly([prow("FULC", "NASDAQ", "2025-11-05", "2025-11-05")], [mrow("FULC", "NASDAQ", "2019-07-18", "2026-12-15")], doc, T);
  assert.deepEqual(rows.map((r) => [r.exchange, r.startDate, r.endDate]), [["NASDAQ", "2019-07-18", "2026-12-15"]]);
  assert.equal(report.tickers, 1);
  assert.equal(report.droppedRows, 1);
});

test("PA-2 Anomaliezeile laeuft weiter: aktive Vorzeile uebernimmt ihr Ende, Startdatum (canonical_id) bleibt", () => {
  const { rows } = applyProviderAnomaly([prow("TGHL", "NASDAQ", "2025-11-05", "2026-12-25")], [mrow("TGHL", "NASDAQ", "2026-12-09", "2026-12-15")], doc, T);
  assert.deepEqual(rows.map((r) => [r.startDate, r.endDate]), [["2026-12-09", "2026-12-25"]]);
});

test("PA-3 beendete Vorzeile wird nicht reaktiviert", () => {
  const { rows } = applyProviderAnomaly([prow("CNL", "AMEX", "2025-11-05", "2026-12-25")], [mrow("CNL", "AMEX", "2021-07-15", "2026-08-10", false)], doc, T);
  assert.deepEqual(rows.map((r) => [r.startDate, r.endDate]), [["2021-07-15", "2026-08-10"]]);
});

test("PA-4 Vorzeile weiter geliefert: wird nicht verdoppelt, nur ihr Ende wird gefuehrt", () => {
  const { rows } = applyProviderAnomaly(
    [prow("X", "NYSE", "2001-01-02", "2026-12-20"), prow("X", "NYSE", "2025-11-05", "2026-12-25")],
    [mrow("X", "NYSE", "2001-01-02", "2026-12-15")], doc, T);
  assert.deepEqual(rows.map((r) => [r.startDate, r.endDate]), [["2001-01-02", "2026-12-25"]]);
});

test("PA-4b Bestandszeile ohne Anbieterzeile: Anomaliezeile entfaellt, keine erfundene Zeile", () => {
  const { rows, report } = applyProviderAnomaly([prow("MSGS", "NYSE", "2025-11-05", "2026-12-25"), prow("Z", "NYSE", "2010-01-04", "2026-12-25")],
    [{ ...mrow("MSGS", "NYSE", "2015-10-01", null), source_provenance: "BASELINE_ONLY_NOT_IN_PROVIDER_LIST" }], doc, T);
  assert.deepEqual(rows.map((r) => r.ticker), ["Z"]);
  assert.equal(report.synthesizedRows, 0);
});

test("PA-5 nichts zu tun: neuer Titel ohne Vorzeile, Vorzeile schon am Anomalie-Datum, abgelaufenes Register, kein Register", () => {
  const p = [prow("NEU", "NASDAQ", "2025-11-05", "2026-12-25")];
  assert.equal(applyProviderAnomaly(p, [], doc, T).rows, p, "kein Bestand: Zeile bleibt wie geliefert");
  assert.equal(applyProviderAnomaly(p, [mrow("NEU", "NASDAQ", "2025-11-05", "2026-12-15")], doc, T).report, null, "Vorzeile beginnt selbst am Datum");
  assert.equal(applyProviderAnomaly(p, [mrow("NEU", "NASDAQ", "2020-01-02", "2026-12-15")], doc, "2027-03-01").report, null, "nach validUntil");
  assert.equal(applyProviderAnomaly(p, [mrow("NEU", "NASDAQ", "2020-01-02", "2026-12-15")], null, T).report, null, "abgeschaltet");
  const other = [prow("Y", "NYSE", "2010-01-04", "2026-12-25")];
  assert.equal(applyProviderAnomaly(other, [mrow("Y", "NYSE", "2010-01-04", "2026-12-15")], doc, T).rows, other, "anderes Startdatum unberuehrt");
});

test("PA-6 Formpruefung fail closed; committetes Register gueltig, befristet und belegt", () => {
  assert.throws(() => validateProviderAnomaly({ ...doc, schemaVersion: "x" }), /PROVIDER_ANOMALY_INVALID/);
  assert.throws(() => validateProviderAnomaly({ ...doc, records: [{ ...doc.records[0], evidence: ev.slice(0, 1) }] }), /evidence/);
  assert.throws(() => validateProviderAnomaly({ ...doc, records: [{ ...doc.records[0], validUntil: "2026-12-01" }] }), /validUntil/);
  assert.throws(() => loadProviderAnomaly(join(ROOT, "quant/config/gibt-es-nicht.json")), /fehlt/);
  assert.equal(loadProviderAnomaly("none").doc, null);
  const reg = loadProviderAnomaly();
  assert.equal(reg.file, "quant/config/security-master-provider-anomaly.json");
  assert.deepEqual(reg.doc.records.map((r) => [r.startDate, r.validUntil]), [["2025-11-05", "2027-02-28"]]);
});
