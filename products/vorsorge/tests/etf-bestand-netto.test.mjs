/* Bestandslisten verrechnen (30.12.2026): Buchungszeilen, Tauschkorb, Kreditausfall-Swaps. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { bestandNetto, istKasse } from "../../../scripts/vorsorge/lib/bestand-netto.mjs";
const p = (name, gewicht, isin = null, klasse = null) => ({ name, gewicht, isin, klasse });
const kurz = (l) => l.map((x) => [x.name, Math.round(x.gewicht * 100) / 100]);

test("HSBC: Gegenbuchungen der Kasse heben sich auf", () => {
  assert.deepEqual(kurz(bestandNetto([p("Capital Cash Ctrl", 22.36), p("Shell PLC", 99.2, "GB00BP6MXD84"), p("Capital Cash Ctrl Class C", -22.36), p("Gbp Capital Cash", 0.8)])), [["Shell PLC", 99.2], ["Liquidität", 0.8]]);
});
test("iShares Swap: Tauschkorb faellt weg, bleibt nur der Index, gibt es keine eigene Liste", () => {
  const korb = [p("MICROCHIP TECHNOLOGY INC", 3.6), p("MICROCHIP TECHNOLOGY INC", -3.6)];
  assert.deepEqual(bestandNetto([p("MSCI ALL COUNTRY WORLD IMI INDEX (", 100.03), ...korb]), []);
  assert.deepEqual(kurz(bestandNetto([p("APPLE", 60), p("SAP", 40), ...korb])), [["APPLE", 60], ["SAP", 40]]);
});
test("gleicher Schuldner ohne Minuszeile bleibt getrennt; beide Seiten eines Kreditausfall-Swaps werden verrechnet", () => {
  assert.equal(bestandNetto([p("ENEL S.P.A.", 0.75), p("ENEL S.P.A.", 0.5)]).length, 2);
  assert.deepEqual(kurz(bestandNetto([p("HUNGARY", 97), p("ICE CD CDXIG546 1.00 20Jun31 P", 2.53), p("ICE CD CDXIG546 20Jun31 O", -2.48)])), [["HUNGARY", 97], ["ICE CD CDXIG546 1.00 20Jun31 P", 0.05]]);
});
test("Kasse nur ohne ISIN; namenlose 100-%-Zeile ist keine Liste; leere Eingabe", () => {
  assert.equal(istKasse(p("MSCI Indonesia Index Future Dec 26", 1, "DE000F0H9FT6")), false);
  assert.equal(istKasse(p("NOK/EUR", 1)), true);
  assert.equal(istKasse(p("Cash_USD", 1)), true);
  assert.equal(istKasse(p("CASHBUILD LTD", 1)), false);
  assert.deepEqual(bestandNetto([p(null, 100, null, "CASH")]), []);
  assert.deepEqual(bestandNetto(null), []);
});
