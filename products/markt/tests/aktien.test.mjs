/* Seite „Aktien“ (/markt/): Verzeichnis-Erzeuger, Listen, Filter, Suche, Adressen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { build, shortName, FIELDS } from "../producer/build-verzeichnis.mjs";
const require = createRequire(import.meta.url), A = require("../../../markt/aktien.js"), M = require("../../../markt/markt.js"), Search = require("../../../core/search.js");
const US = [["NVDA", "NVIDIA Corp", 180, 0.01, 4.4e12, 3e10, ["SP500", "NDX", "DJIA"], ["halbleiter-chips"]], ["KO", "Coca-Cola", 70, -0.002, 3e11, 1e9, ["SP500", "DJIA"], []], ["NVO", "Novo Nordisk A/S", 50, 0.02, 2e11, 9e8, [], []], ["PENNY", "Kleine Firma Inc", 0.5, 0.9, 1e6, 1e4, [], []], ["GOOGL", "Alphabet Inc Class A", 300, null, 3e12, 1e10, ["SP500"], []], ["GOOG", "Alphabet Inc Class C", 301, 0, 3e12, 9e9, ["SP500"], []]];
const us = { schema: "vu-screener-universe-1.0.0", asOf: "2026-12-31", cols: { s: US.map((r) => r[0]), n: US.map((r) => r[1]), co: US.map(() => "US"), sec: US.map(() => "tech"), price: US.map((r) => r[2]), chg1d: US.map((r) => r[3]), mcap: US.map((r) => r[4]), dollarVol: US.map((r) => r[5]), idx: US.map((r) => r[6]), th: US.map((r) => r[7]) } };
const eu = (ticker, name, country, mcap, indexes, themes) => ({ securityId: "ref_" + ticker.replace(/[.-]/g, "_") + "_X", ticker, name, country, sector: "tech", price: 100, r1d: 1.5, fund: { mcap }, indexes, themes, isin: "DE0007164600" });
const europe = { schema: "vu-screener-europe-1", asOf: "2026-12-30", currency: { compare: { perUnit: { EUR: 1.1 } } }, rows: [eu("SAP.DE", "SAP SE", "DE", 2e11, ["DAX", "EURO STOXX 50"], ["software-it-dienstleistungen"]), eu("NOVO-B.CO", "NOVO NORDISK A/S", "DK", 1.8e11, ["OMXC25"], ["pharma-wirkstoffforschung"])] };
const data = build({ us, europe }), stocks = A.readStocks(data), by = (k) => stocks.find((a) => a.k === k);

test("Verzeichnis: US-Anteil wird Prozent, Börsenwert in Euro, eine Zeile je Firma", () => {
  assert.deepEqual(data.fields, FIELDS);
  assert.equal(by("NVDA").d, 1); assert.equal(by("NVDA").m, 4000); assert.equal(by("GOOGL").d, null);
  assert.equal(by("NVO").z, 1, "ADR ist Zweitnotiz, Kopenhagen führt"); assert.equal(by("ref_NOVO_B_CO_X").z, 0); assert.equal(by("GOOG").z, 1);
  assert.equal(data.count, 6);
});
test("Verzeichnis: falsches Schema oder fehlender Wechselkurs bricht ab", () => {
  assert.throws(() => build({ us: { ...us, schema: "x" }, europe }), /UNIVERSE_SCHEMA/);
  assert.throws(() => build({ us, europe: { ...europe, currency: {} } }), /EURUSD/);
});
test("Kurznamen: Rechtsform weg, keine Großbuchstaben, bekannte Namen", () => {
  assert.equal(shortName("XY.DE", "MUSTER WERKE AKTIENGESELLSCHAFT", true), "Muster Werke");
  assert.equal(shortName("MC.PA", "LVMH MOET HENNESSY", true), "LVMH");
  assert.equal(shortName("NVDA", "NVIDIA Corp", false), "NVIDIA");
});
test("Wichtigkeit zuerst, kleine Werte zuletzt; Filter und Sortierung", () => {
  const l = A.select(stocks, {}, "w").map((a) => a.k);
  assert.equal(l[0], "NVDA"); assert.equal(l.at(-1), "PENNY"); assert.ok(!l.includes("GOOG"));
  assert.deepEqual(A.select(stocks, { ix: "DAX" }, "w").map((a) => a.t), ["SAP.DE"]);
  assert.deepEqual(A.select(stocks, { th: "halbleiter-chips", co: "US" }, "w").map((a) => a.t), ["NVDA"]);
  assert.equal(A.select(stocks, {}, "dn")[0].t, "KO"); assert.ok(A.select(stocks, {}, "up").every((a) => a.d != null));
});
test("Jedes Thema der Regeln hat einen Namen; jede Schnellwahl zeigt auf ein bekanntes Thema", () => {
  const ids = Object.keys(JSON.parse(readFileSync("discover/config/theme-rules.json", "utf8")).themes);
  assert.deepEqual(ids.filter((i) => !A.TH[i]), []); assert.deepEqual(Object.keys(A.TH).filter((i) => !ids.includes(i)), []);
  for (const [g, v] of A.KINDS.akt.quick) if (g === "th") assert.ok(A.TH[v], v);
});
test("ETFs: unvollständige Fonds fehlen, große breite zuerst, Name ohne Ballast, kein Fondskurs", () => {
  const fields = ["i", "n", "e", "el", "ix", "kl", "ev", "t", "v", "vz", "tr", "p", "re", "th", "sti", "wkn"], row = (i, n, ix, v, vz = 1, sti = []) => [i, n, "ishares", "iShares", ix, "Aktien", "T", 0.2, v, vz, 1, { "1T": 0.4 }, "welt", [], sti, "A0"];
  const l = A.readEtfs({ fields, rows: [row("IE1", "iShares Core MSCI World UCITS ETF USD (Acc)", "msci-world", 9e4), row("IE2", "iShares S&P 500 EUR Hedged UCITS ETF (Acc)", "sp500:h", 1e5, 1, ["hedged"]), row("IE3", "iShares Alt UCITS ETF", "x", 5e5, 0), row("IE4", "iShares Core MSCI World UCITS ETF USD (Acc)", "msci-world", 10)] }, { index: {} });
  assert.deepEqual(l.map((a) => a.k), ["IE1", "IE2"]); assert.equal(l[0].n, "Core MSCI World"); assert.equal(l[0].au, "Thesaurierend"); assert.ok(!("p" in l[0]));
});
test("Adresse hält Reiter, Filter und Sortierung; Unbekanntes fällt weg", () => {
  const h = "#/aktien?th=ki&s=up"; assert.equal(A.address(A.parse(h)), h);
  assert.deepEqual(A.parse("#/aktien?boese=1&s=x"), { tab: "akt", f: {}, s: "w", q: "" }); assert.equal(A.parse("").tab, "jetzt"); assert.equal(A.parse("#/suche?q=sap").q, "sap");
});
test("Zuletzt gesucht bleibt mit der bisherigen Suche lesbar", () => {
  assert.equal(A.stockHash(by("NVDA")), "#/s/US_REAL/NVDA"); assert.equal(A.fromHash("#/s/US_REAL/BRK-B"), "/aktie/#/BRK-B"); assert.equal(A.fromHash("#/s/EUROPE/ref_SAP_DE_XETR"), "/aktie/#/ref_SAP_DE_XETR");
  assert.equal(A.fromHash("#/welten/ki"), "/discover/#/welten/ki"); assert.equal(A.fromHash("//fremd.example"), "/discover///fremd.example");
});
test("Themensuche in Alltagswörtern; Farbe immer grün für Plus, rot für Minus", () => {
  assert.ok(A.themeHits("rüstung", {}).some((t) => t[2] === "defense-aerospace")); assert.ok(A.themeHits("auto", {}).some((t) => t[2] === "mobilitaet")); assert.ok(A.themeHits("ki", {}).some((t) => t[2] === "ki"));
  assert.match(A.shade(0.01), /^u/); assert.match(A.shade(-0.01), /^d/); assert.equal(A.shade(0.001), "z"); assert.equal(A.shade(null), "z");
  assert.equal(Search.find(stocks, "sap", { get: (a) => ({ name: a.n, ticker: a.t, ids: a.aliases }), order: (a, b) => a.w - b.w, limit: 3 }).hits[0].item.t, "SAP.DE");
});
test("Ersatz ohne laufenden Kurs nur aus Reihen in der Einheit der Zeile", () => {
  const n = (name) => M.dailyName(M.ROWS.find((r) => r.name === name));
  assert.equal(n("Nikkei 225"), "N225"); assert.equal(n("Öl (Brent)"), "BRENT"); assert.equal(n("USA 10 Jahre"), "US10Y");
  for (const x of ["US-Tech 100", "S&P 500", "Dow Jones", "DAX", "NVIDIA"]) assert.equal(n(x), null, x);
  assert.equal(M.freshness({ coin: "x" }, { daily: true, date: "2026-12-31" }, 0).long, "Schlusskurs vom 31.12.2026");
});
test("Auslieferung: Verzeichnis entsteht im Release, liegt nicht im Repository", () => {
  assert.match(readFileSync("scripts/vu2/build-release.mjs", "utf8"), /writeVerzeichnis\(/); assert.match(readFileSync(".gitignore", "utf8"), /^markt\/data\/$/m);
});

test("US-Kurs: nur die Hauptsitzung ist live, sonst der letzte Schluss mit seiner Tagesveränderung", () => {
  const q = { price: 390.5, at: "2027-01-04T15:00:00.000Z", bid: null, ask: null, prevClose: 389.99, prevDate: "2026-12-31" }, close = { date: "2026-12-31", value: 389.99, pct: 0.63 };
  assert.equal(M.stockQuote(q, "REGULAR", [close]).live, true); assert.equal(M.stockQuote(q, "REGULAR", [close]).value, 390.5);
  for (const phase of ["CLOSED", "PRE_MARKET", "AFTER_HOURS", "OVERNIGHT", "PAUSE", ""]) assert.equal(M.stockQuote(q, phase, [close]), close, phase);
  const old = { ...q, price: 389.99, at: "2026-12-31T21:00:00.000Z" };
  assert.equal(M.stockQuote(old, "REGULAR", [close]), close, "noch nicht gehandelt: kein 0,00 %");
  const today = { date: "2027-01-04", value: 400, pct: 2.57 }; assert.equal(M.stockQuote(q, "AFTER_HOURS", [close, today]), today);
  assert.equal(M.stockQuote(null, "CLOSED", [{ date: "2026-12-31", value: null }, undefined]), null);
});
test("Letzter beendeter Handelstag und Schluss aus dem Tagesverlauf", () => {
  const day = (iso, phase, s) => M.closedDay(Date.parse(iso), phase, s);
  assert.equal(day("2027-01-02T08:00:00Z", "CLOSED"), "2027-01-01"); assert.equal(day("2027-01-04T12:00:00Z", "PRE_MARKET", "2027-01-04"), "2027-01-01");
  assert.equal(day("2027-01-04T21:05:00Z", "AFTER_HOURS", "2027-01-04"), "2027-01-04"); assert.equal(day("2027-01-05T02:00:00Z", "OVERNIGHT", "2027-01-05"), "2027-01-04");
  const c = M.dayClose({ sessionDate: "2026-12-31", previousClose: 100, regularComplete: true, points: [["15:50", 101], ["15:55", 102]] });
  assert.equal(c.value, 102); assert.ok(Math.abs(c.pct - 2) < 1e-9); assert.equal(c.done, true); assert.equal(M.dayClose({ points: [] }), null);
});
