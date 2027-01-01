/* Kursreihen der ETF-Welt (QA 25.12.2026): sortiert, in Euro, ohne Bruch, passend zur Wertentwicklung; Bestaende -> Aktienstamm. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { packWeekly } from "../producer/build-ucits.mjs";
import { navInEuro, hedgeWaehrung, ohneBruch, passtZu, gepruefteReihe, tickerZuordnung, istAktie } from "../producer/lib/ucits-serie.mjs";
import { performance } from "../../../scripts/vorsorge/lib/performance.mjs";
const { matchKey } = createRequire(import.meta.url)("../../../core/identity.js");

const tag = (i) => new Date(Date.UTC(2023, 0, 2) + i * 864e5).toISOString().slice(0, 10);
const reihe = (n, f) => Array.from({ length: n }, (_, i) => [tag(i), f(i)]);
const steigt = reihe(800, (i) => 100 * 1.0004 ** i);

test("RS-1 · neueste Werte zuerst (Invesco, SPDR): die Reihe wird trotzdem vorwaerts gebaut", () => {
  const p = packWeekly([...steigt].reverse());
  assert.ok(p.von < p.bis, p.von + " bis " + p.bis);
  assert.equal(p.w[0], 10000);
  assert.ok(p.w.at(-1) > 13000);
  assert.deepEqual(p, packWeekly(steigt));
});

test("RS-2 · Skalenbruch und Ausreisser: keine Reihe statt einer falschen", () => {
  assert.equal(ohneBruch(steigt), true);
  assert.equal(ohneBruch(steigt.map(([d, v], i) => [d, i > 400 ? v * 1000 : v])), false, "Faktor 1000 (BNP)");
  assert.equal(ohneBruch(steigt.map(([d, v], i) => [d, i >= 399 && i < 407 ? v * 50 : v])), false, "eine Woche Ausreisser (Amundi)");
  assert.equal(gepruefteReihe([steigt.map(([d, v], i) => [d, i > 400 ? v * 1000 : v])], {}), null);
});

test("RS-3 · Reihe in Dollar wird mit dem Kurs des Tages in Euro umgerechnet und passt zur ausgewiesenen Rendite", () => {
  const ecb = new Map([["USD", reihe(800, (i) => 1.0 + i * 0.0002)]]);
  const e = navInEuro({ art: "nav", waehrung: "USD", reihe: steigt }, { ecb });
  assert.equal(e.length, 800);
  assert.ok(Math.abs(e[700][1] - steigt[700][1] / 1.14) < 1e-9, "Kurs des Tages, nicht der letzte");
  const perf = performance(e).zeitraeume;
  assert.equal(passtZu(e, perf), true);
  assert.equal(passtZu(steigt, perf), false, "die Dollarreihe passt nicht zu Prozenten in Euro");
});

test("RS-4 · ohne Kurs keine (auch keine halb umgerechnete) Reihe", () => {
  assert.equal(navInEuro({ art: "nav", waehrung: "USD", reihe: steigt }, { ecb: null }), null);
  assert.equal(navInEuro({ art: "nav", reihe: steigt }, { ecb: new Map() }), null, "Waehrung unbekannt");
  assert.equal(navInEuro({ art: "nav", waehrung: "RUB", reihe: steigt }, { ecb: new Map([["RUB", reihe(300, () => 80)]]) }), null, "EZB-Reihe endet frueher");
  assert.equal(navInEuro({ art: "nav", waehrung: "EUR", reihe: steigt }, {}).length, 800);
});

test("RS-5 · waehrungsgesicherte Klassen: gerechnet wird in der Klassenwaehrung", () => {
  assert.equal(hedgeWaehrung("iShares MSCI World EUR Hedged UCITS ETF (Acc)"), "EUR");
  assert.equal(hedgeWaehrung("Xtrackers MSCI EMU Inhaber-Anteile GBP Hg"), "GBP");
  assert.equal(hedgeWaehrung("iShares Core MSCI World UCITS ETF USD (Acc)"), null);
  const ecb = new Map([["USD", reihe(800, () => 1.1)]]);
  assert.equal(navInEuro({ art: "nav", reihe: steigt }, { waehrung: "USD", name: "X MSCI World EUR Hedged", ecb }), null, "Fondswaehrung USD, Klasse in EUR: nicht umrechnen");
  assert.deepEqual(navInEuro({ art: "nav", waehrung: "EUR", reihe: steigt }, { waehrung: "USD", name: "X MSCI World EUR Hedged", ecb })[799], steigt[799]);
});

test("RS-6 · verworfene Anbieterreihe: die Boersenreihe springt nur ein, wenn sie zur Rendite passt", () => {
  const z = performance(steigt).zeitraeume, kaputt = steigt.map(([d, v], i) => [d, i > 400 ? v * 1000 : v]);
  assert.equal(gepruefteReihe([kaputt, steigt], z), steigt);
  assert.equal(gepruefteReihe([null, steigt.map(([d, v], i) => [d, v * 1.001 ** i])], z), null);
});

test("RS-7 · US-notierte Firmen mit auslaendischer ISIN bekommen ihren Ticker, Anleihen und Kasse nicht", () => {
  const stamm = new Map([["LIN", { n: "Linde" }], ["CB", { n: "Chubb" }], ["SHOP", { n: "Shopify Class A" }], ["JPM", { n: "JPMorgan Chase & Company" }], ["SM", { n: "SM Energy" }], ["NOK", { n: "Nokia" }], ["AAPL", { n: "Apple" }], ["SAP", { n: "SAP" }]]);
  const best = { X: { positionen: [{ isin: "IE000S9YS762", ticker: "LIN", name: "LINDE PLC", klasse: "Aktien" }] } };
  const t = tickerZuordnung({ stamm, matchKey, best, heim: new Set(["DE0007164600"]), cusip: { "037833100": { ticker: "AAPL" }, "82509L107": { ticker: "SHOP" } } });
  assert.equal(t({ isin: "US0378331005", name: "APPLE INC" }), "AAPL");
  assert.equal(t({ isin: "IE000S9YS762", ticker: "LIN UW", name: "Linde plc" }), "LIN");
  assert.equal(t({ isin: "IE000S9YS762", name: "Linde plc" }), "LIN", "ohne Ticker ueber dieselbe ISIN bei einem anderen Anbieter");
  assert.equal(t({ isin: "CA82509L1076", name: "SHOPIFY SUBORDINATE VOTING CLASS A" }), "SHOP", "kanadische ISIN enthaelt die CUSIP");
  assert.equal(t({ isin: "PHY806761029", ticker: "SM", name: "SM INVESTMENTS CORP" }), null, "gleicher Ticker, andere Firma");
  assert.equal(t({ isin: "DE0007164600", ticker: "SAP", name: "SAP SE" }), null, "eigene Heimatseite geht vor");
  assert.equal(t({ isin: "US46647PEH55", ticker: "JPM", name: "JPMORGAN CHASE & CO", klasse: "Anleihen" }), null);
  assert.equal(t({ isin: "XS2717291970", ticker: "JPM", name: "JPMORGAN CHASE & CO. 4.457 11/13/2031" }), null);
  assert.equal(t({ ticker: "NOK", name: "NOK CASH", klasse: "Geldmarkt" }), null, "norwegische Kronen sind nicht Nokia");
  assert.equal(istAktie({ isin: "US5486611073", name: "LOWE S COS INC COM US 0.50", klasse: "EQUITY_ORDINARY" }), true);
});
