// Positionslisten hinter der Zielgruppen-Abfrage (UBS, L&G, First Trust): Parser ohne Netz.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ubsTabelle, lgCsv, ftJson } from "../../../scripts/vorsorge/bestaende-zielgruppe.mjs";

test("UBS: Tabelle mit Kopfzeile, deutsche Zahlen", () => {
  const d = { data: { getConstituentsExcel: { etfFundHoldingsLargestConstituents: [{ date: "2026-12-21", row: [
    { type: "header", cell: [{ position: 0, data: "Wertpapiere" }, { position: 1, data: "ISIN" }, { position: 5, data: "Gewichtung (%)" }] },
    { type: "data", cell: [{ position: 0, data: "ASML HOLDING NV" }, { position: 1, data: "NL0010273215" }, { position: 5, data: "4,13258" }] },
    { type: "data", cell: [{ position: 0, data: "CASH" }, { position: 1, data: "" }, { position: 5, data: "0" }] },
  ] }] } } };
  const b = ubsTabelle(d);
  assert.equal(b.stand, "2026-12-21");
  assert.deepEqual(b.positionen.map((p) => [p.name, p.isin, p.gewicht]), [["ASML HOLDING NV", "NL0010273215", 4.13258]]);
});

test("L&G: Korbdatei, Gewicht als Anteil", () => {
  const csv = "sep=,\nBasket NameL&G Cyber Security UCITS ETF\nETF Trading IDIE00BYPLS672\nBasket Trade Date2026-12-23\nSecurity Description,ISIN,Trading Currency,Constituent Weight (Base)\nOPEN TEXT CORP NPV,CA6837151068,CAD,0.003866689102\n\"A, B INC\",US0000000001,USD,0.5\n\nRecord Count,2\n";
  const b = lgCsv(csv);
  assert.equal(b.stand, "2026-12-23");
  assert.equal(b.positionen.length, 2);
  assert.equal(b.positionen[0].gewicht, 0.386669);
  assert.equal(b.positionen[1].name, "A, B INC");
});

test("First Trust: Aktien ja, Optionsfonds nein", () => {
  const eq = ftJson({ as_at_date: "2026-12-22", fund_holdings_info: [{ value: "60.5", security_info: { security_name: "Cisco", Custom: "CSCO", asset_class: "equity", classifications: { 1: "Information Technology" } } }] });
  assert.equal(eq.positionen[0].ticker, "CSCO");
  assert.equal(eq.positionen[0].sektor, "Information Technology");
  const opt = ftJson({ fund_holdings_info: [{ value: "106.47", security_info: { security_name: "S&P 500 C", asset_class: "option" } }] });
  assert.equal(opt.positionen.length, 0);
});

test("UBS „SF“ ist synthetisch (Bestände dann laut Index)", async () => {
  const { isSynth } = await import("../producer/build-ucits.mjs");
  assert.equal(isSynth(null, "UBS S&P 500 Equal Weight SF UCITS ETF USD acc"), true);
  assert.equal(isSynth(null, "UBS MSCI World Socially Responsible UCITS ETF"), false);
  assert.equal(isSynth(null, "Invesco S&P 500 Swap UCITS ETF"), true);
});

test("L&G: Korbdatei auch unter dem Namen Fundholdings.pdf (neuere Fonds)", () => {
  const src = readFileSync(new URL("../../../scripts/vorsorge/bestaende-zielgruppe.mjs", import.meta.url), "utf8");
  assert.match(src, /Fundholdings\\\.\(csv\|pdf\)/);
});
