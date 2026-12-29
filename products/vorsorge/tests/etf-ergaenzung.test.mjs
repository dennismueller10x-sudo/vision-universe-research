import test from "node:test";
import assert from "node:assert/strict";
import { mergeFonds, indexNahErlaubt } from "../producer/build-ucits.mjs";
import { luecken, ziele, filtern } from "../../../scripts/vorsorge/etf-ergaenzung.mjs";

test("EG-1 mergeFonds: spaeterer Stand gewinnt nur mit Wert, leere Bestaende verdraengen keine Liste", () => {
  const a = { isin: "IE1", ter: 0.22, sri: null, bestaende: { anzahl: 3700 }, ertragsverwendung: "Accumulating" };
  const b = { isin: "IE1", ter: null, sri: 4, bestaende: { anzahl: 0 }, ertragsverwendung: "" };
  assert.deepEqual(mergeFonds(a, b), { isin: "IE1", ter: 0.22, sri: 4, bestaende: { anzahl: 3700 }, ertragsverwendung: "Accumulating" });
  assert.equal(mergeFonds(undefined, b), b);
  assert.equal(mergeFonds(a, { isin: "IE1", ter: 0.19 }).ter, 0.19);
});

test("EG-2 Bestaende laut Index nur fuer breite Indizes ohne abweichenden Filter", () => {
  assert.equal(indexNahErlaubt("ftse-allworld", "Vanguard FTSE All-World UCITS ETF", "Xtrackers FTSE All-World UCITS ETF 1C"), true);
  assert.equal(indexNahErlaubt("sp500", "Vanguard S&P 500 UCITS ETF", "iShares Core S&P 500 UCITS ETF"), true);
  assert.equal(indexNahErlaubt("msci-usa", "UBS MSCI USA Universal UCITS ETF", "Xtrackers MSCI USA UCITS ETF"), false, "Universal ist ein ESG-Index");
  assert.equal(indexNahErlaubt("stoxx600", "Invesco STOXX Europe 600 Optimised Banks UCITS ETF", "Amundi Core Stoxx Europe 600 UCITS ETF"), false);
  assert.equal(indexNahErlaubt("nikkei225", "NEXT FUNDS Nikkei 225 Leverage", "Xtrackers Nikkei 225 UCITS ETF"), false);
  assert.equal(indexNahErlaubt("gold", "Invesco Physical Gold", "VanEck Gold Miners UCITS ETF"), false, "nicht in der Liste");
  assert.equal(indexNahErlaubt("euro-govt", "Amundi Euro Government Bond 10-15Y", "Amundi Euro Government Bond 1-3Y"), false);
});

test("EG-3 Ergaenzung: Ziele sind EU-ETFs mit Luecken, gefiltert wird nur, was der Lauf nicht hat", () => {
  const voll = { isin: "IE00VOLL0001", ter: 0.2, sri: 4, ertragsverwendung: "Accumulating" };
  assert.deepEqual(luecken(voll, { positionen: [{}] }), []);
  assert.deepEqual(luecken(undefined, undefined), ["datensatz"]);
  const uni = { rows: [{ isin: "IE00VOLL0001" }, { isin: "IE00LUEK0002" }, { isin: "US0000000003" }] };
  assert.deepEqual(ziele(uni, [voll], { IE00VOLL0001: { positionen: [{}] } }), ["IE00LUEK0002"]);
  const neu = [{ isin: "IE00LUEK0002", ter: 0.19, sri: 4, ertragsverwendung: "Distributing", wertentwicklung: { zeitraeume: {} } }, { ...voll }];
  const { fonds, best } = filtern([voll], { IE00VOLL0001: { positionen: [{}] } }, neu, { IE00LUEK0002: { positionen: [{ name: "A" }] } });
  assert.deepEqual(fonds.map((f) => f.isin), ["IE00LUEK0002"], "vollstaendige Fonds des Laufs werden nicht ueberschrieben");
  assert.deepEqual(Object.keys(best), ["IE00LUEK0002"]);
});
