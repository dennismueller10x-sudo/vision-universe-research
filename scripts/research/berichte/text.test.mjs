import test from "node:test";
import assert from "node:assert/strict";
import { klartext, abschnitte, saetze, neueSaetze, zitatPruefer } from "./text.mjs";

const HTML = "<html><head><title>x</title></head><body><div>Item 1. Business</div><div>Item 1A. Risk Factors</div><div>Item 2. Properties</div>" +
  "<p>Item 1. Business</p><p>We sell chips &amp; software to many customers worldwide.</p><p><b>Item&#160;1A.</b> Risk Factors</p>" +
  "<p>One customer accounted for 22% of our revenue in fiscal 2026.</p><p>We rely on TSMC\u2019s foundries for all of our wafers.</p><p>Item 2. Properties</p><p>We own offices.</p></body></html>";

test("Klartext und Abschnitte: Inhaltsverzeichnis gewinnt nicht", () => {
  const a = abschnitte(klartext(HTML));
  assert.match(a["1"], /chips & software/);
  assert.match(a["1A"], /22% of our revenue/);
  assert.doesNotMatch(a["1A"], /own offices/);
});
test("Alte Sammeldatei: nur das erste Dokument, Zeilenumbrueche im Satz geheilt", () => {
  const t = klartext("<SEC-DOCUMENT>\n<DOCUMENT>\n<TYPE>10-K\n<TEXT>\nItem 1. Business\n\nThe Company designs\npersonal computers.\n</TEXT>\n</DOCUMENT>\n<DOCUMENT>\n<TYPE>EX-27\n<TEXT>\nANLAGE\n</TEXT>\n</DOCUMENT>");
  assert.match(t, /designs personal computers/);
  assert.doesNotMatch(t, /ANLAGE/);
});
test("Vergleich: nur echte Aenderungen, geaenderte Zahl allein zaehlt nicht", () => {
  const alt = "We depend on a limited number of suppliers for our key components and materials. Sales in China were 10 percent of total net sales during the fiscal year.";
  const neu = "We depend on a limited number of suppliers for our key components and materials. Sales in China were 14 percent of total net sales during the fiscal year. Memory shortages may intensify and could raise our costs significantly.";
  assert.deepEqual(neueSaetze(neu, alt), ["Memory shortages may intensify and could raise our costs significantly."]);
});
test("Zitat: woertlich ja, umformuliert oder zu kurz nein", () => {
  const p = zitatPruefer(klartext(HTML));
  assert.ok(p("We rely on TSMC's  foundries for all of our wafers"));
  assert.ok(!p("We rely on Samsung's foundries for all of our wafers"));
  assert.ok(!p("TSMC"));
});

test("Ueberschriften ohne Leerzeichen, mit Bindestrich, Sammel-Item und Seitenzahl davor", () => {
  const lang = " Text der Firma.".repeat(20);
  const a = abschnitte(["Items 1. and 2.", "Items 1. and 2. Business and Properties", lang, "ITEM 1A-RISK FACTORS", lang + lang, "Item 3.Legal Proceedings", lang, "0ITEM 7-MANAGEMENT", lang, "Item 8.Financial"].join("\n"));
  for (const i of ["1", "1A", "3", "7"]) assert.ok(a[i]?.length > 200, i);
  assert.ok(!a["1"].includes("RISK FACTORS"));
});
test("Abkuerzungen trennen keinen Satz", () => {
  assert.equal(saetze("We depend on the U.S. Government for most of our sales. Our supplier Acme Inc. Is located in another country today.").length, 2);
});
