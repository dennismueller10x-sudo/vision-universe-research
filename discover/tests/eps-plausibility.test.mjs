/* Gewinn je Aktie der letzten zwoelf Monate nach einem Split, KGV und Dividendenrendite (QA 25.12.2026).
   Booking stand mit KGV 0,91 und 25,8 % Dividendenrendite in der App: drei Quartale von vor dem Split 25:1 addiert mit
   einem danach. Split-Faktoren kommen wie ueberall aus der Preisreihe (ADR-002), hier als [Tag, Faktor]. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../engines/fundamental-projection.js");

const ENDE = ["2025-12-31", "2026-03-31", "2026-06-30", "2026-09-30"];
const nah = (a, b, tol = 0.01) => assert.ok(Math.abs(a / b - 1) < tol, `${a} statt ${b}`);
/* ni in Millionen, eps je Quartal, aktien = aktuelle Aktienzahl in Millionen. */
function modell({ ni, eps, aktien, ttmEps, jahr = {}, dividende = null, aktienEnde = "2026-09-30" }) {
  const zeile = (v, end, i) => ({ fy: i === 0 ? 2025 : 2026, fp: ["Q4", "Q1", "Q2", "Q3"][i], end, v });
  const summe = (a) => a.reduce((x, y) => x + y, 0), a25 = (v) => (v == null ? [] : [{ fy: 2025, end: "2025-12-31", v }]);
  const t = (v) => ({ v, end: "2026-09-30", through: "FY2026Q3" });
  return {
    years: [2025], asOf: "2026-12-20", units: { revenue: "USD", net_income: "USD" }, coverage: { ttmThrough: "FY2026Q3" },
    annual: { revenue: a25(20000e6), net_income: a25((jahr.ni ?? summe(ni)) * 1e6), eps_diluted: a25(jahr.eps ?? null), diluted_weighted_average_shares: a25(jahr.aktien == null ? null : jahr.aktien * 1e6),
              shares_outstanding: a25(aktien * 1e6), dividends_paid: a25(dividende === null ? null : dividende * 1e6), free_cash_flow: a25(3000e6) },
    quarterly: { net_income: ni.map((v, i) => zeile(v * 1e6, ENDE[i], i)), eps_diluted: eps.map((v, i) => zeile(v, ENDE[i], i)),
                 shares_outstanding: [{ fy: 2026, fp: "Q3", end: aktienEnde, v: aktien * 1e6 }], revenue: ENDE.map((e, i) => zeile(5000e6, e, i)) },
    ttm: { revenue: t(20000e6), net_income: t(summe(ni) * 1e6), eps_diluted: t(ttmEps ?? summe(eps)), ...(dividende === null ? {} : { dividends_paid: t(dividende * 1e6) }) }
  };
}
const rechne = (m, price, splits = [], extra = {}) => P.project(m, { price, priceStatus: "CALCULATED", avgDollarVolume: 5e8, splits, finanz: false, ...extra });

const BOOKING = () => modell({ ni: [1400, 1100, 2300, 2378], eps: [43, 34, 72, 3.05], aktien: 780, dividende: 1200 });
const SPLIT25 = [["2026-08-10", 25]];

test("Split im Fenster: Quartale vor dem Split werden umgerechnet, KGV und Dividendenrendite stimmen", () => {
  const p = rechne(BOOKING(), 150, SPLIT25);
  nah(p.kompakt.kgv, 150 / ((43 + 34 + 72) / 25 + 3.05));
  nah(p.valuation.pe.value, p.kompakt.kgv);
  nah(p.kompakt.dividendenRendite, 1200 / (150 * 780));
});
test("kleiner Split 2:1 (Amphenol): ein altes Quartal genuegt fuer den halben Fehler", () => {
  const p = rechne(modell({ ni: [1000, 1000, 1000, 1000], eps: [2, 2, 2, 1], aktien: 1000 }), 30, [["2026-08-01", 2]]);
  nah(p.kompakt.kgv, 30 / 4);
});
test("Verlust der zwoelf Monate, aber positive Summe der Quartalswerte: kein KGV (Alight nach Zusammenlegung)", () => {
  const p = rechne(modell({ ni: [932, -21, -11, -1912], eps: [1.8, -0.04, -0.02, -0.5], aktien: 26.4, ttmEps: 1.24 }), 11);
  assert.equal(p.kompakt.kgv, null);
  assert.notEqual(p.kompakt.kgvStatus, "CALCULATED");
  assert.equal(p.valuation.pe, undefined);
});
test("Gewinn je Aktie ohne Erklaerung daneben: zurueckhalten, nicht raten", () => {
  const p = rechne(modell({ ni: [100, 100, 100, 100], eps: [50, 50, 1, 1], aktien: 100 }), 40);
  assert.equal(p.kompakt.kgv, null);
  assert.equal(p.kompakt.kgvStatus, "EPS_BASIS_UNCLEAR");
});
test("gute Werte bleiben: ohne Split, mit Vorzugsdividenden, mit mehreren Gattungen", () => {
  nah(rechne(modell({ ni: [100, 110, 120, 130], eps: [1, 1.1, 1.2, 1.3], aktien: 100 }), 46).kompakt.kgv, 10);
  /* REIT: je Quartal 15 Mio. Vorzugsdividende auf 187 Mio. Aktien. */
  nah(rechne(modell({ ni: [16.1, 27.1, 32, 25], eps: [0.01, 0.07, 0.09, 0.05], aktien: 187 }), 38).kompakt.kgv, 38 / 0.22);
  /* Nur eine Gattung gezaehlt (Interactive Brokers): Gewinn je Aktie stimmt, die Aktienzahl ist kleiner. */
  nah(rechne(modell({ ni: [100, 100, 100, 100], eps: [0.25, 0.25, 0.25, 0.25], aktien: 100, jahr: { eps: 1, aktien: 400 } }), 20).kompakt.kgv, 20);
});
test("Dividendenrendite ueber 50 % ist Sonderausschuettung oder falsche Basis: zurueckgehalten mit Grund", () => {
  const p = rechne(modell({ ni: [10, 10, 10, 10], eps: [0.1, 0.1, 0.1, 0.1], aktien: 100, dividende: 900 }), 10, [], { avgDollarVolume: 1e7 });
  assert.equal(p.kompakt.dividendenRendite, null);
  assert.equal(p.kompakt.dividendenRenditeStatus, "IMPLAUSIBLE_YIELD");
});
test("unplausible Aktienbasis (Dillard's in Tausend gemeldet): keine Dividendenrendite", () => {
  const p = rechne(modell({ ni: [100, 100, 100, 100], eps: [6, 6, 6, 6], aktien: 0.0156, dividende: 500 }), 500);
  assert.equal(p.kompakt.dividendenRendite, null);
  assert.equal(p.kompakt.dividendenRenditeStatus, "IMPLAUSIBLE_SHARE_BASIS");
});
test("Europa rechnet ueber core/europe-fundamentals.js und bleibt unberuehrt", () => {
  const m = BOOKING(); m.units = { revenue: "EUR", net_income: "EUR" };
  const p = rechne(m, 150, SPLIT25, { priceCurrency: "EUR", foreignCheck: false });
  nah(p.kompakt.gewinnJeAktie, 43 + 34 + 72 + 3.05);
});
