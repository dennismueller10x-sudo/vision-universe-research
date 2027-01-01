/* Anteilswerte von L&G, First Trust und Deka (27.12.2026): Verzeichnis, Preisdatei, Kurslauf, Zuordnung. Ohne Netz. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { lg, firsttrust, lgVerzeichnis, ftVerzeichnis, preisCsv, ZIELGRUPPE } from "../../../scripts/vorsorge/lib/issuers-zielgruppe.mjs";
import { EXTRA_ADAPTERS } from "../../../scripts/vorsorge/lib/issuers-extra.mjs";
import { ADAPTERS, adapterForName, dekaPreis } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { frischeAnbieter, sammlePunkte } from "../../../scripts/vorsorge/etf-nav-tag.mjs";
import { issuerOf } from "../producer/build-ucits.mjs";

const LISTE = { metadata: { share_class_fields: ["shareclassPageURL", { code_name: "ter" }, "shareclassISIN", "shareclassCurrency", "launchDate", "midPrice", "midPrice__date"].map((x) => x.code_name ? x : { code_name: x }) },
  funds: [{ share_classes: [{ id: 890, data: ["/de/x/", "0.30", "IE00B3CNHJ55", "USD", "2008-09-25", "132.9842", "2026-12-24"] }] }] };
const CSV = "Date,Mid/NAV,Currency\n2026-12-24,132.9842,USD\n2026-12-23,132.3860,USD\n2008-09-25,26.7757,USD\n2008-06-11,18.7481,USD\n";

test("ZN-1 · Preisdatei: aufsteigend, Waehrung aus der Datei, Fehlertext und gemischte Waehrung ergeben nichts", () => {
  const n = preisCsv(CSV);
  assert.equal(n.waehrung, "USD"); assert.equal(n.art, "nav"); assert.deepEqual(n.reihe.at(-1), ["2026-12-24", 132.9842]);
  assert.equal(preisCsv('"API Failed. The provided Price Type ID is not valid"'), null);
  assert.equal(preisCsv("Date,NAV,Currency\n2026-12-24,1,USD\n2026-12-23,1,EUR\n"), null);
  assert.equal(preisCsv("Date,NAV,Currency\n"), null);
});

test("ZN-2 · L&G: Verzeichnis mit letztem Wert, Reihe erst ab Auflage der Klasse", async () => {
  const m = lgVerzeichnis(LISTE).get("IE00B3CNHJ55");
  assert.deepEqual(m, { id: 890, pfad: "/de/x/", navWert: 132.9842, stichtag: "2026-12-24", navWaehrung: "USD", auflage: "2008-09-25", name: null, ertragsverwendung: null, ter: 0.3, waehrung: "USD" });
  const n = await lg.nav({ req: async () => CSV }, "IE00B3CNHJ55", m);
  assert.equal(n.reihe[0][0], "2008-09-25", "einzelner Wert vor der Auflage faellt weg");
});

test("ZN-3 · First Trust: Notiz in der Waehrung der Klasse, sonst die Waehrung der Notiz", async () => {
  const html = `<script id="srpdata-products" type="x">{"funds":[{"id":7,"shareclasses":[{"isin":"IE1","currency":"USD","listings":[{"id":1,"currency":"GBP"},{"id":2,"currency":"USD"},]},{"isin":"IE2","currency":"EUR","listings":[{"id":3,"currency":"GBP"}]}]}]}</script>`;
  const v = ftVerzeichnis(html), urls = [];
  assert.deepEqual(v.get("IE1"), { id: 2, fundId: 7, navWaehrung: "USD", name: null, ertragsverwendung: null, waehrung: "USD" });
  assert.deepEqual(v.get("IE2"), { id: 3, fundId: 7, navWaehrung: "GBP", name: null, ertragsverwendung: null, waehrung: "EUR" });
  await firsttrust.nav({ req: async (u) => { urls.push(u); return CSV; } }, "IE1", v.get("IE1"));
  assert.match(urls[0], /listing-price-history\/2\?currency=USD&pricetype_id=114$/);
});

const alt = (tag, wert) => ({ isin: "IE00B3CNHJ55", fonds: {}, nav: { art: "nav", waehrung: "USD", reihe: [["2026-12-21", 131], [tag, wert]] } });
const http = (antwort) => { const h = { count: 0, urls: [], req: async (u) => { h.count++; h.urls.push(u); return antwort(u); } }; return h; };

test("ZN-4 · Kurslauf L&G: ein Abruf der Liste setzt alle Reihen fort, eine Luecke holt die ganze Reihe", async () => {
  const h = http((u) => /price-history/.test(u) ? CSV : LISTE);
  const r = await frischeAnbieter("lg", [alt("2026-12-23", 132.386)], { http: h, heute: "2026-12-27" });
  assert.equal(h.count, 1); assert.deepEqual(r.neu.get("IE00B3CNHJ55").reihe.at(-1), ["2026-12-24", 132.9842]);
  const g = http((u) => /price-history/.test(u) ? CSV : LISTE);
  await frischeAnbieter("lg", [{ ...alt("2026-12-22", 131.8), nav: { art: "nav", waehrung: "USD", reihe: [["2026-12-18", 130], ["2026-12-21", 131]] } }], { http: g, heute: "2026-12-27" });
  assert.equal(g.count, 2);
});

test("ZN-5 · erste Sperre = Schluss fuer den Anbieter", async () => {
  const h = http(() => { throw Error("HTTP_403"); });
  const r = await frischeAnbieter("firsttrust", [alt("2026-12-22", 1), alt("2026-12-22", 1)], { http: h, heute: "2026-12-27" });
  assert.equal(h.count, 1); assert.equal(r.bericht.gestoppt, "HTTP_403");
  await assert.rejects(lg.fund(h, "IE1", { id: 5 }), /403/);
  assert.ok(ZIELGRUPPE.has("lg") && ZIELGRUPPE.has("firsttrust") && ZIELGRUPPE.has("deka"));
});

test("ZN-6 · Deka: Anteilspreis und Stand der Fondsseite als gesammelter Wert", async () => {
  const seite = `<input value="2026-12-23" min="2008-03-14" type="date" name="date" id="composite_date" /><tr> <th>Anteilspreis (EUR)</th>\n <td class="num">1.229,65</td>`;
  assert.deepEqual(dekaPreis(seite), { stichtag: "2026-12-23", navWert: 1229.65, navWaehrung: "EUR" });
  assert.equal(dekaPreis("<html>Anlegertyp</html>"), null);
  const r = await sammlePunkte("deka", [{ isin: "DE1" }], { http: { req: async () => seite }, heute: "2026-12-27", index: new Map([["DE1", { id: "x" }]]), adapter: ADAPTERS.deka });
  assert.deepEqual(r.punkte.DE1, { waehrung: "EUR", punkte: [["2026-12-23", 1229.65]] });
});

test("ZN-7 · Zuordnung: First Trust ist nicht Franklin Templeton", () => {
  assert.equal(adapterForName("First Trust Vest Nasdaq-100 Moderate Buffer UCITS ETF"), "firsttrust");
  assert.equal(adapterForName("L&G Gold Mining UCITS ETF"), "lg");
  assert.equal(adapterForName("Legal & General UCITS ETF Plc - L&G Cyber"), "lg");
  assert.deepEqual(issuerOf("First Trust US Momentum UCITS ETF", "franklin"), ["firsttrust", "First Trust"]);
  assert.deepEqual(issuerOf("Franklin FTSE India UCITS ETF", "franklin"), ["franklin", "Franklin Templeton"]);
  assert.ok(EXTRA_ADAPTERS.lg && EXTRA_ADAPTERS.firsttrust);
});

test("ZN-8 · voller Name, Kosten, Ertragsverwendung und Klassenwaehrung kommen aus dem Verzeichnis (kein Boersenkuerzel)", async () => {
  const felder = ["shareclassISIN", "shareclassCurrency", "shortName", "ter"];
  const l = lgVerzeichnis({ metadata: { share_class_fields: felder }, funds: [{ data: ["L&G LSF African Government Bond (USD) UCITS ETF", "USD"], share_classes: [{ id: 1, data: ["IE000MJ79846", "USD", "USD Auss.", "0.39"] }, { id: 2, data: ["IE000MQ5XEW1", "USD", "USD Thes.", "0.30"] }] }] });
  const h = { req: async () => { throw Error("HTTP_500"); } }, f = (await lg.fund(h, "IE000MJ79846", l.get("IE000MJ79846"))).fakten;
  assert.deepEqual(f, { name: "L&G LSF African Government Bond (USD) UCITS ETF - USD Auss.", ter: 0.39, ertragsverwendung: "Ausschüttend", waehrung: "USD" });
  assert.equal(l.get("IE000MQ5XEW1").ertragsverwendung, "Thesaurierend");
  const v = ftVerzeichnis('<script id="srpdata-products" type="x">{"funds":[{"id":7,"shareclasses":[{"isin":"IE1","currency":"USD","shortName":"B Dist USD","type":"Dist","fundName":"First Trust SMID UCITS ETF","listings":[{"id":3,"currency":"GBP"}]}]}]}</script>');
  const g = (await firsttrust.fund({ req: async () => "Date,Mid/NAV,Currency\n2026-12-24,20.1,GBP\n" }, "IE1", v.get("IE1")));
  assert.equal(g.fakten.name, "First Trust SMID UCITS ETF - B Dist USD"); assert.equal(g.fakten.ertragsverwendung, "Ausschüttend");
  assert.equal(g.fakten.waehrung, "USD"); assert.equal(g.nav.waehrung, "GBP", "Reihe in der Waehrung der Notiz");
});
