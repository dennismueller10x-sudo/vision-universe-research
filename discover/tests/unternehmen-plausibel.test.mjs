/* =========================================================================
   GESCHAEFTSZAHLEN NUR, WENN SIE ETWAS UEBER HEUTE SAGEN.

   Audit 08.12.2026: 308 Titel zeigten im Block "Geschaeftszahlen" ein
   Geschaeftsjahr, das Jahre zurueckliegt (MS FY2014, DTE FY2017, WFC FY2019),
   mit KGV und Dividendenrendite zum heutigen Kurs; die Vorschau schrieb das
   Umsatzwachstum als "in zwoelf Monaten". 128 Titel, meist Banken, zeigten
   einen Gewinn ueber dem Umsatz (BKU: Marge 1 107 %), weil das SEC-Konzept
   "Revenues" bei Banken nur einen Teil der Ertraege traegt.
   ========================================================================= */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const U = require("../engines/unternehmen.js");
const F = require("../engines/fundamentals.js");

function modell(fy, umsatz, gewinn) {
  const row = (v, y) => ({ fy: y, v, end: y + "-12-31" });
  return {
    years: [fy - 1, fy], asOf: "2026-12-07", ttm: {}, quarterly: {},
    annual: { revenue: [row(umsatz * 0.9, fy - 1), row(umsatz, fy)], net_income: [row(gewinn * 0.9, fy - 1), row(gewinn, fy)],
              eps_diluted: [row(2, fy - 1), row(2.5, fy)], shares_outstanding: [row(1e9, fy)], dividends_paid: [row(-1e9, fy)] },
    units: { revenue: "USD", net_income: "USD", eps_diluted: "USD/shares", shares_outstanding: "shares", dividends_paid: "USD" }
  };
}

test("veraltetes Geschaeftsjahr (MS FY2014): kein Zahlenblock, kein KGV, der Grund steht dran", () => {
  const m = modell(2014, 34e9, 6e9);
  const g = U.ausConsumerBundle(m, { preis: 167.29, preisStatus: "CALCULATED", veraltet: { stale: true, fiscalYear: 2014 } });
  assert.equal(g.status, "STALE_FUNDAMENTALS");
  assert.equal(g.umsatzTTM, null); assert.equal(g.kgv, null); assert.equal(g.umsatzWachstum, null); assert.equal(g.dividendenRendite, null);
  assert.match(g.message, /Geschäftsjahr 2014 \(Ende 2014-12-31\)/);
});

test("aktuelles Geschaeftsjahr bleibt unveraendert", () => {
  const m = modell(2025, 34e9, 6e9);
  const ohne = U.ausConsumerBundle(m, { preis: 50, preisStatus: "CALCULATED" });
  const mit = U.ausConsumerBundle(m, { preis: 50, preisStatus: "CALCULATED", veraltet: { stale: false } });
  assert.deepEqual(mit, ohne);
  assert.equal(mit.status, "CALCULATED"); assert.equal(mit.umsatzTTM, 34000); assert.equal(mit.kgv, 20);
  assert.equal("umsatzStatus" in mit, false, "plausible Titel bleiben Byte fuer Byte");
});

test("Gewinn ueber Umsatz bei einer Bank (BKU): Umsatz, Wachstum und Marge fallen weg, Gewinn und KGV bleiben", () => {
  const g = U.ausConsumerBundle(modell(2025, 24.75e6, 274e6), { preis: 30, preisStatus: "CALCULATED", finanz: true });
  assert.equal(g.status, "CALCULATED");
  assert.equal(g.umsatzStatus, "IMPLAUSIBLE_REVENUE");
  assert.equal(g.umsatzTTM, null); assert.equal(g.umsatzWachstum, null); assert.equal(g.marge, null);
  assert.equal(g.gewinnTTM, 274); assert.equal(g.kgv, 12);
});

test("Gewinn ueber Umsatz ausserhalb der Finanzbranche (Einmalertrag, BYND): Umsatz bleibt, nur die Marge faellt weg", () => {
  const g = U.ausConsumerBundle(modell(2025, 300e6, 314e6), { preis: 3, preisStatus: "CALCULATED" });
  assert.equal(g.umsatzTTM, 300); assert.notEqual(g.umsatzWachstum, null);
  assert.equal(g.marge, null); assert.equal(g.margeStatus, "PROFIT_ABOVE_REVENUE"); assert.equal("umsatzStatus" in g, false);
});

test("negativer Umsatz ist unplausibel, Umsatz null bei Verlust bleibt erlaubt", () => {
  assert.equal(U.ausConsumerBundle(modell(2025, -5e6, -1e6), {}).umsatzStatus, "IMPLAUSIBLE_REVENUE");
  const bio = U.ausConsumerBundle(modell(2025, 0, -50e6), {});
  assert.equal("umsatzStatus" in bio, false);
});

test("Fundamentals.staleness erkennt das alte Geschaeftsjahr am Modell", () => {
  const s = F.staleness(modell(2014, 34e9, 6e9));
  assert.equal(s.stale, true); assert.equal(s.fiscalYear, 2014);
});
