/* Plausibilitaet der europaeischen Geschaeftszahlen (core/europe-plausibility.js, QA 25.12.2026). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const P = require("../europe-plausibility.js");
const E = require("../europe-fundamentals.js");
const Doc = require("../../quant/engines/europe-fundamental-doc.js");

const M = 1e6, END = "2025-12-31";
const z = (v, unit = "EUR") => ({ v: v * (unit === "EUR" ? M : 1), end: END, unit });
function titel({ annual = {}, ttm = {}, revenue = null, template = "Standard", valuation = {} } = {}) {
  const a = { revenue: z(1000), gross_profit: z(400), operating_income: z(100), net_income: z(60), eps_diluted: z(0.6, "EUR/shares"), diluted_weighted_average_shares: z(100 * M, "shares"),
              total_assets: z(900), ebitda: z(150), free_cash_flow: z(50), dividends_paid: z(20), ...annual };
  for (const k of Object.keys(a)) if (a[k] === null) delete a[k];
  const track = revenue || [900, 950, 980, 1000];
  const jahre = track.map((_, i) => 2025 - track.length + 1 + i), reihe = (l) => l.map((v, i) => ({ fy: jahre[i], end: jahre[i] + "-12-31", v: v * M }));
  return { schema: "vu-europe-fundamentals-1", securityId: "ref_X_DE_XETR", ticker: "X.DE", fetch: { reportingTemplate: template }, hook: { metric: "revenue", from: 2022, to: 2025, text: "Umsatz" },
    fundamentals: { available: true, latestFiscalYear: 2025, fiscalYears: jahre, units: { revenue: "EUR", net_income: "EUR" },
      latest: { available: true, fiscalYear: 2025, annual: a, ttm: { revenue: z(1010), net_income: z(61), eps_diluted: z(0.61, "EUR/shares"), ...ttm }, derived: { netMargin: 0.06, operatingMargin: 0.1, grossMargin: 0.4 } },
      journey: { tracks: { revenue: reihe(track), eps_diluted: jahre.map((fy) => ({ fy, end: fy + "-12-31", v: 0.6 })), shares: jahre.map((fy) => ({ fy, end: fy + "-12-31", v: 100 * M })),
        margins: { gross: jahre.map((fy) => ({ fy, v: 0.4 })), operating: jahre.map((fy) => ({ fy, v: 0.1 })), net: jahre.map((fy) => ({ fy, v: 0.06 })) } } },
      story: { statements: [{ text: "Umsatz gewachsen", evidence: { metric: "revenue", periodStart: { fy: 2022 }, periodEnd: { fy: 2025 } } }, { text: "Freier Cashflow", evidence: { metric: "free_cash_flow", periodStart: { fy: 2025 }, periodEnd: { fy: 2025 } } }] },
      compare: { rows: [{ metric: "revenue" }, { metric: "eps_diluted" }] },
      valuation: { available: true, pe: { value: 16.4, basis: "TTM" }, ps: { value: 1 }, marketCap: { value: 1000 * M, shares: 100 * M, sharesEnd: END }, ...valuation } },
    geschaeftszahlen: { status: "CALCULATED", basis: "TTM", umsatzTTM: 1010, gewinnTTM: 61, marge: 0.06, umsatzWachstum: 0.02, gewinnJeAktie: 0.61, kgv: 16.4, kgvStatus: "CALCULATED", dividendenRendite: 0.02, dividendenRenditeStatus: "CALCULATED" },
    metrics: { f_pe: 16.4, f_ps: 1, f_revenueGrowth3y: 0.03, f_netMargin: 0.06 }, metricStatus: { f_pe: "CALCULATED", f_ps: "CALCULATED", f_revenueGrowth3y: "CALCULATED", f_netMargin: "CALCULATED" }, signals: { fundamentals: true } };
}
const regeln = (p) => P.check(p).map((x) => x.rule);
const an = (p) => { P.apply(p); return p; };
const bewertung = (p) => E.valuation(p, p, { price: 10, date: "2026-12-18" });

test("ein stimmiger Titel bleibt Zeichen fuer Zeichen gleich", () => {
  const p = titel(), vorher = JSON.stringify(p);
  assert.equal(P.apply(p), 0);
  assert.equal(JSON.stringify(p), vorher);
});
test("Rohertrag ueber dem Umsatz: Umsatz zurueckgehalten, Gewinn, Kasse und KGV bleiben (CANCOM)", () => {
  const p = an(titel({ annual: { revenue: z(27.9), gross_profit: z(697), cost_of_revenue: z(1045.6) }, revenue: [1500, 1520, 28.1, 27.9] }));
  assert.deepEqual(p.plausibility.withheld.map((x) => [x.rule, x.fy]), [["REVENUE_COMPONENTS", [2025]], ["HISTORY_SCALE", [2024]]]);
  assert.equal(p.fundamentals.latest.annual.revenue, undefined);
  assert.equal(p.fundamentals.latest.ttm.revenue, undefined);
  assert.deepEqual(p.fundamentals.journey.tracks.revenue.map((r) => r.fy), [2022, 2023]);
  assert.equal(p.geschaeftszahlen.umsatzTTM, null);
  assert.equal(p.geschaeftszahlen.kgv, 16.4);
  assert.equal(p.metrics.f_ps, null);
  assert.equal(p.hook, null);
  assert.deepEqual(p.fundamentals.story.statements.map((s) => s.text), ["Freier Cashflow"]);
  assert.equal(bewertung(p).ps, null);
  assert.ok(bewertung(p).marketCap > 0);
});
test("Rohertrag mit falschem Vorzeichen der Kosten: nur der Rohertrag faellt weg (GFT)", () => {
  const p = an(titel({ annual: { gross_profit: z(1700), cost_of_revenue: z(700) } }));
  assert.deepEqual(p.plausibility.withheld.map((x) => x.rule), ["GROSS_PROFIT_SIGN"]);
  assert.equal(p.fundamentals.latest.annual.gross_profit, undefined);
  assert.ok(p.fundamentals.latest.annual.revenue);
});
test("operatives Ergebnis ueber dem Umsatz: zurueckgehalten, auch fuer Quant; Immobilien ausgenommen", () => {
  const p = an(titel({ annual: { operating_income: z(29500), ebitda: z(29700) } }));
  assert.equal(p.fundamentals.latest.annual.operating_income, undefined);
  assert.equal(p.fundamentals.latest.annual.ebitda, undefined);
  assert.equal(p.fundamentals.latest.derived.operatingMargin, undefined);
  assert.ok(!p.fundamentals.journey.tracks.margins.operating.some((r) => r.fy === 2025), "sonst rechnet europe-fundamental-doc.js es aus der Marge zurueck");
  assert.deepEqual(regeln(titel({ annual: { operating_income: z(1300) }, template: "Real Estate" })), []);
});
test("Umsatz ueber dem 20-Fachen der Bilanzsumme: alles zurueckgehalten (Netfonds, Faktor 1000)", () => {
  const p = an(titel({ annual: { revenue: z(92250), total_assets: z(122) } }));
  assert.equal(p.fundamentals.available, false);
  assert.equal(p.fundamentals.reason, "WITHHELD_IMPLAUSIBLE");
  assert.equal(p.geschaeftszahlen.status, "WITHHELD_IMPLAUSIBLE");
  assert.equal(p.metrics.f_pe, null);
  assert.equal(p.plausibility.withheld[0].rule, "UNIT_SCALE");
  assert.equal(Doc.toConsumerDoc ? Doc.toConsumerDoc(p) : null, null, "Quant bekommt keinen Titel mit vermischten Einheiten");
});
test("Verlauf: Ausreisser weg, falsche Fruehzeit weg, echter Aufstieg bleibt", () => {
  const jahre = (l, bad) => P.brokenYears(l.map((v, i) => ({ fy: 2000 + i, v: v * M })), bad);
  assert.deepEqual(jahre([13000, 14000, 6.9, 15300, 17300], false), [2002], "Galp 2016");
  assert.deepEqual(jahre([0.5, 0.5, 521, 0.6, 0.7, 686, 720, 804], false), [2000, 2001, 2003, 2004], "MEDICLIN: Tausender bis 2018, 2013 richtig");
  assert.deepEqual(jahre([0.4, 1, 60, 900, 2400], false), [], "Aufstieg kehrt nicht zurueck");
  assert.deepEqual(jahre([0.1, 20, 0.2, 30], false), [], "Kleinstumsaetze schwanken");
});
test("Aktienzahl passt nicht zum Gewinn je Aktie: Boersenwert weg, KGV bleibt (eine von zwei Gattungen, Fuchs)", () => {
  const p = an(titel({ annual: { net_income: z(120) }, ttm: { net_income: z(122) } })), v = bewertung(p);
  assert.deepEqual(p.plausibility.withheld[0].metrics, ["shares"]);
  assert.equal(v.marketCap, null);
  assert.equal(v.reasons.marketCap, "IMPLAUSIBLE_SHARE_BASIS");
  assert.equal(v.reasons.dividendYield, "IMPLAUSIBLE_SHARE_BASIS", "zurueckgehalten ist nicht „keine Dividende“");
  assert.ok(v.pe > 0);
});
test("Gewinn je Aktie um den Faktor 100 daneben, zwoelf Monate stimmen: nur der Jahreswert faellt weg (MAPFRE)", () => {
  const p = an(titel({ annual: { eps_diluted: z(60, "EUR/shares") } })), v = bewertung(p);
  assert.deepEqual(p.plausibility.withheld.map((x) => x.rule), ["EPS_ANNUAL"]);
  assert.equal(p.fundamentals.latest.annual.eps_diluted, undefined);
  assert.ok(v.marketCap > 0 && v.pe > 0);
  assert.equal(p.geschaeftszahlen.kgv, 16.4);
});
test("Zaehlung je ADS (BP): Grund der Projektion gilt auch fuer Fundamental und Screener", () => {
  const p = titel({ valuation: { available: false, marketCapReason: "IMPLAUSIBLE_SHARE_BASIS" } });
  delete p.fundamentals.valuation.marketCap; delete p.fundamentals.valuation.pe;
  an(p);
  const v = bewertung(p);
  assert.deepEqual([v.marketCap, v.pe, v.ps], [null, null, null]);
  assert.equal(v.reasons.marketCap, "IMPLAUSIBLE_SHARE_BASIS");
});
test("zweiter Lauf aendert nichts; Hinweise nennen Wert, Jahr und Grund", () => {
  for (const x of [{ annual: { revenue: z(27.9), gross_profit: z(697), cost_of_revenue: z(1045.6) } }, { annual: { net_income: z(120) }, ttm: { net_income: z(122) } }, { annual: { operating_income: z(29500) } }, { annual: { revenue: z(92250), total_assets: z(122) } }]) {
    const p = an(titel(x)), einmal = JSON.stringify(p);
    P.apply(p);
    assert.equal(JSON.stringify(p), einmal);
    assert.ok(P.notes(p).length >= 1 && P.notes(p).every((n) => /zurückgehalten: .+\.$/.test(n)), P.notes(p).join());
  }
  assert.match(P.notes(an(titel({ annual: { operating_income: z(29500) } })))[0], /^Operatives Ergebnis, EBITDA 2025 zurückgehalten: /);
});

test("Vorzeichenfehler der Quelle: Kosten addiert statt abgezogen, alle Ergebniszeilen weg (NN6, GTK)", () => {
  const p = an(titel({ annual: { revenue: z(18.6), gross_profit: z(26.1), cost_of_revenue: z(7.5), operating_income: z(44.3), net_income: z(44.6), eps_diluted: z(0.446, "EUR/shares") } }));
  assert.deepEqual(p.plausibility.withheld.map((x) => x.rule), ["GROSS_PROFIT_SIGN", "COSTS_ADDED"]);
  for (const m of ["operating_income", "net_income", "eps_diluted", "ebitda"]) assert.equal(p.fundamentals.latest.annual[m], undefined, m);
  assert.ok(p.fundamentals.latest.annual.revenue);
  assert.equal(p.geschaeftszahlen.kgvStatus, "EPS_BASIS_UNCLEAR");
  assert.equal(p.geschaeftszahlen.gewinnTTM, null);
});
test("Gewinn und Gewinn je Aktie mit verschiedenen Vorzeichen: Ergebnis weg, Umsatz und Boersenwert bleiben (T3T1, ZIL2)", () => {
  const p = an(titel({ annual: { net_income: z(-60) } })), v = bewertung(p);
  assert.deepEqual(p.plausibility.withheld.map((x) => x.rule), ["RESULT_CONTRADICTION"]);
  assert.equal(p.fundamentals.latest.annual.net_income, undefined);
  assert.equal(v.pe, null);
  assert.ok(v.marketCap > 0 && v.ps > 0);
});
test("sonstige Ertraege: operatives Ergebnis knapp ueber dem Umsatz ist kein Fehler (Solaria)", () => {
  assert.deepEqual(regeln(titel({ annual: { gross_profit: z(1000), operating_income: z(1100) } })), []);
});
