/* Mehr ETFs mit taeglichem Kurs vom Anbieter (27.12.2026): BNP-Klassenwaehrung, Invesco-Dateiaufbau, gesammelte Anteilswerte. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { ADAPTERS, bnpWaehrung, invSpalte, ossWaehrung, adapterForName } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { anschluss, fortschreiben as fortsetzen, mischePunkte, abschnitt } from "../../../scripts/vorsorge/lib/punkte.mjs";
import { sammlePunkte, frischeAnbieter } from "../../../scripts/vorsorge/etf-nav-tag.mjs";
import { abrufPlan } from "../../../scripts/vorsorge/lsx-prices.mjs";
import { istDuenn } from "../../../scripts/vorsorge/lib/frische.mjs";
import { waehrungAusKurs } from "../producer/lib/ucits-serie.mjs";
import { performance } from "../../../scripts/vorsorge/lib/performance.mjs";

test("NP-1 · BNP: gefragt wird in der Waehrung der Klasse, nicht des Teilfonds", async () => {
  assert.equal(bnpWaehrung("BNP PARIBAS EASY MSCI WORLD [UCITS ETF EUR, C]"), "EUR");
  assert.equal(bnpWaehrung("BNP PARIBAS EASY ECPI BLUE ECONOMY [UCITS ETF USD, C]"), "USD");
  assert.equal(bnpWaehrung("BNP Paribas Easy II MSCI World PAB UCITS ETF (H) Accumulation EUR"), "EUR");
  assert.equal(bnpWaehrung("BNP Paribas Easy USD Corp Bond UCITS ETF"), null, "Waehrung im Indexnamen ist keine Klassenwaehrung");
  const gefragt = [];
  const http = { req: async (url) => { const c = /currency=(\w+)/.exec(url)?.[1]; if (c) { gefragt.push(c); return c === "EUR" ? { LU1: [{ date: "2026-12-23", value: 10 }] } : {}; } return { fees: { compartment_currency: "USD" } }; } };
  const r = await ADAPTERS.bnp.fund(http, "LU1", { name: "BNP PARIBAS EASY MSCI WORLD [UCITS ETF EUR, C]" });
  assert.deepEqual(gefragt, ["EUR"]); assert.equal(r.nav.waehrung, "EUR");
});

test("NP-2 · Invesco: beide Dateiaufbauten, S&amp;P im Namen, bereinigte Spalte nur bei der eigenen Klasse", () => {
  const eine = [["", "", "", "", ""], ["Invesco RAFI US UCITS ETF Dist"], ["Spreadsheet created on 27 Dec 26"], ["Date", "Index", "AUM", "NAV", "Adjusted NAV"], ["46380.0", "1", "2", "45.1", "61.4"]];
  assert.deepEqual(invSpalte(eine, "Invesco RAFI US UCITS ETF Dist"), { kopf: 3, col: 3 });
  const viele = [["Invesco S&P 500 UCITS ETF Acc"], ["Spreadsheet"], ["", "", "Total Fund AUM", "Invesco S&P 500 UCITS ETF Acc", "", "", "Invesco S&P 500 UCITS ETF Dist"], ["Date", "Index", "USD", "NAV", "Outstanding Shares", "MCAP", "NAV", "Adjusted NAV"]];
  assert.equal(invSpalte(viele, "Invesco S&amp;P 500 UCITS ETF Acc").col, 3);
  assert.equal(invSpalte(viele, "Invesco S&amp;P 500 UCITS ETF Dist").col, 6);
  assert.equal(invSpalte(viele, "Invesco S&amp;P 500 UCITS ETF GBP Hdg Acc"), null, "fremde Klasse: keine Reihe statt einer falschen");
  assert.equal(adapterForName("IM2SPWFINESGETF DLA"), "invesco");
});

const tage = ["2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18", "2026-12-21", "2026-12-22", "2026-12-23"];
const lx = { tage: [["2025-12-01", 8], ["2026-12-11", 9.9], ...tage.slice(0, 6).map((d, i) => [d, +(10 + i * 0.1).toFixed(6)])] }; // bis 21.12.
const nav = (f, l = tage) => ({ waehrung: "EUR", punkte: l.map((d) => [d, +((10 + tage.indexOf(d) * 0.1) * f).toFixed(6)]) });
const heute = "2026-12-25", fortschreiben = (...a) => fortsetzen(anschluss(...a));

test("NP-3 · fortsetzen ohne Sprung: ab dem ersten Anteilswert nur noch Anteilswerte, davor nur LS-Kurse", () => {
  const z = fortschreiben(lx, nav(0.998), { heute });
  assert.equal(z.ab, "2026-12-14"); assert.equal(z.reihe.at(-1)[0], "2026-12-23");
  for (const [d, v] of z.reihe) if (tage.includes(d)) assert.ok(Math.abs(v - (10 + tage.indexOf(d) * 0.1)) < 1e-4, d + " " + v);
  assert.deepEqual(z.reihe.slice(0, 2), lx.tage.slice(0, 2));
  assert.equal(performance(z.reihe).zeitraeume["1T"].prozent, 0.94);
  const usd = fortschreiben(lx, { ...nav(1.1), waehrung: "USD" }, { heute, ecb: new Map([["USD", ["2025-12-01", ...tage].map((d) => [d, 1.1])]]) });
  assert.ok(Math.abs(usd.reihe.at(-1)[1] - 10.7) < 1e-4, "Dollarklasse mit EZB-Kurs des Tages");
});

test("NP-4 · fortsetzen nur, wenn es stimmt: Waehrung, Split, Luecke, Ueberlappung; juengere LS-Reihe gewinnt", () => {
  assert.equal(fortschreiben(lx, nav(1.1), { heute }), null, "Dollarwert als Euro ausgegeben");
  assert.equal(fortschreiben(lx, { waehrung: "USD", punkte: nav(1).punkte }, { heute, ecb: null }), null, "ohne EZB-Kurs");
  const split = nav(1); split.punkte.at(-1)[1] /= 10;
  assert.equal(fortschreiben(lx, split, { heute }), null, "Split nach dem letzten LS-Kurs");
  assert.equal(fortschreiben(lx, nav(1, tage.slice(2)), { heute }), null, "nur vier gemeinsame Tage");
  assert.equal(fortschreiben(lx, nav(1, tage.slice(0, 6)), { heute }), null, "nichts Neueres als die LS-Reihe");
  assert.equal(anschluss(lx, nav(1, tage.slice(0, 6)), { heute }).bis, "2026-12-21", "der Anschluss steht trotzdem (kein weiterer LS-Abruf noetig)");
  assert.equal(fortschreiben({ reihe: lx.tage }, nav(1), { heute }), null, "ohne Tageswerte der LS");
  assert.deepEqual(abschnitt([["2026-12-01", 1], ["2026-12-14", 2], ["2026-12-15", 3]]).map((p) => p[0]), ["2026-12-14", "2026-12-15"]);
  assert.equal(mischePunkte(nav(1, tage.slice(0, 3)), nav(1, tage.slice(2, 5))).punkte.length, 5);
  assert.equal(mischePunkte(nav(1), { waehrung: "USD", punkte: [["2026-12-24", 1]] }).punkte.length, 1, "neue Waehrung: Sammlung beginnt neu");
});

test("NP-5 · Sammeln: ein Sammelabruf je Anbieter, nichts Altes doppelt, nach der ersten Sperre Schluss", async () => {
  let n = 0;
  const index = new Map([["A", { stichtag: "2026-12-23", navWert: 5, navWaehrung: "USD" }], ["B", { stichtag: "2026-12-22", navWert: 5, navWaehrung: "USD" }], ["C", { stichtag: "2026-12-23", navWert: 5, navWaehrung: null }]]);
  const adapter = { index: async () => { n++; return index; } }, vorher = { B: { waehrung: "USD", punkte: [["2026-12-22", 5]] } };
  const r = await sammlePunkte("globalx", ["A", "B", "C", "D"].map((isin) => ({ isin })), { heute, vorher, adapter });
  assert.equal(n, 1); assert.deepEqual(r.punkte, { A: { waehrung: "USD", punkte: [["2026-12-23", 5]] } });
  let k = 0;
  const gs = { index: async () => index, navPunkt: async () => { k++; throw Error("HTTP_403"); } };
  const s = await sammlePunkte("goldman", ["A", "B"].map((isin) => ({ isin })), { heute, adapter: gs });
  assert.equal(k, 1); assert.equal(s.bericht.gestoppt, "HTTP_403");
});

test("NP-6 · LS-Plan: fortgesetzte ETFs kosten keinen Abruf, nach 20 Handelstagen einen, bei stockendem Anbieter sofort wieder", () => {
  const e = (st, ls) => abrufPlan({ isins: ["X"], out: { X: { reihe: [1], perf: { stichtag: ls }, stand: ls, abruf: ls + "T22:20:00Z" } }, rows: [{ i: "X", ps: "kurs", vz: 1, v: 10 }], anteilswerte: { X: st }, schluss: "2027-02-10", heute: "2027-02-10" }).plan;
  assert.deepEqual([e("2027-02-08", "2027-02-01").B, e("2027-02-08", "2027-02-01").E], [0, 1]);
  assert.equal(e("2027-02-08", "2027-01-04").B, 1, "LS-Reihe nachziehen");
  assert.deepEqual([e("2027-02-03", "2027-02-01").B, e("2027-02-03", "2027-02-01").E], [1, 0], "Anbieter stockt");
  assert.equal(istDuenn([["2026-09-30", 1], ["2026-10-31", 1], ["2026-11-30", 1]]), true);
  assert.equal(istDuenn(tage.map((d) => [d, 1])), false);
});

test("NP-7 · Klassenwaehrung statt Fondswaehrung: iShares EUR Hedged und Ossiam (EUR) werden nicht aus Dollar umgerechnet", async () => {
  const reihe = [["2026-12-22", 100], ["2026-12-23", 101]];
  const idx = await ADAPTERS.ishares.index({ req: async () => ({ 1: { isin: "IE00BYVQ9F29", portfolioId: 1, fundName: "iShares NASDAQ 100 UCITS ETF", seriesBaseCurrencyCode: "EUR" } }) });
  assert.equal(idx.get("IE00BYVQ9F29").navWaehrung, "EUR");
  const alt = { isin: "X", fonds: { ertragsverwendung: "thesaurierend" }, nav: { art: "gesamtrendite", reihe, roh: ["2026-12-23", 10] } };
  const r = await frischeAnbieter("ishares", [alt], { http: { count: 0 }, heute, adapter: { index: async () => new Map([["X", { id: 1, stichtag: "2026-12-24", navWert: 10.1, navWaehrung: "EUR" }]]) } });
  assert.equal(r.neu.get("X").waehrung, "EUR"); assert.equal(r.neu.get("X").reihe.length, 3);
  assert.deepEqual(["Ossiam Bloomberg USA PAB UCITS ETF - 1A (EUR)", "OSSIAM MSCI World UCITS ETF 1C USD", "Ossiam EUR Govies UCITS ETF"].map(ossWaehrung), ["EUR", "USD", null]);
});

test("NP-8 · Anbieter nennt keine Waehrung (HANetf): der LS-Kurs entscheidet, unklar heisst null", () => {
  const ecb = new Map([["USD", tage.map((d) => [d, 1.07])], ["GBP", tage.map((d) => [d, 0.87])]]), lsr = { reihe: tage.map((d, i) => [d, 10 + i * 0.1]) };
  const n = (f, art = "nav") => ({ art, reihe: lsr.reihe.map(([d, v]) => [d, v * f]) });
  assert.equal(waehrungAusKurs(n(1.07 * 1.003), lsr, ecb), "USD");
  assert.equal(waehrungAusKurs(n(0.998), lsr, ecb), "EUR");
  assert.equal(waehrungAusKurs(n(1.035), lsr, ecb), null, "zwischen Euro und Dollar");
  assert.equal(waehrungAusKurs(n(1.07, "gesamtrendite"), lsr, ecb), null, "Index statt Anteilswert");
  assert.equal(waehrungAusKurs(n(1.07), null, ecb), null, "ohne LS-Reihe");
});
