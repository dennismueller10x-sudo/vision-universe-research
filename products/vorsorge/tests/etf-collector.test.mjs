import test from "node:test";
import assert from "node:assert/strict";
import { performance, toEur, parseEcbHist, cleanSeries } from "../../../scripts/vorsorge/lib/performance.mjs";
import { ADAPTERS, bnpInventar, parseKidText, helpers, spdrStand, xtrackersBestand } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { aufHundert, hsbcBestand } from "../../../scripts/vorsorge/lib/issuers-extra.mjs";
import { buildRecord, coverageReport } from "../../../scripts/vorsorge/etf-collector.mjs";

test("EC-1: Wertentwicklung je Zeitraum, ohne Verlaengerung vor Reihenbeginn", () => {
  const s = [["2020-12-18", 100], ["2023-12-18", 120], ["2025-12-18", 150], ["2026-06-18", 160], ["2026-11-18", 170], ["2026-12-11", 175], ["2026-12-17", 176], ["2026-12-18", 180]];
  const p = performance(s);
  assert.equal(p.stichtag, "2026-12-18");
  assert.equal(p.zeitraeume["1T"].prozent, 2.27);
  assert.equal(p.zeitraeume["1W"].von, "2026-12-11");
  assert.equal(p.zeitraeume["1J"].prozent, 20);
  assert.equal(p.zeitraeume["3J"].prozent, 50);
  // 5J: naechster Punkt liegt ein Jahr vor dem Zieldatum -> zu weit weg, kein Wert (duenne Reihe)
  assert.equal(p.zeitraeume["5J"], null);
  assert.equal(p.zeitraeume["10J"], null);
  assert.equal(p.zeitraeume["30J"], null);
  assert.equal(p.zeitraeume.seitBeginn.prozent, 80);
  assert.equal(p.zeitraeume.seitBeginn.proJahr, 10.29);
});

test("EC-2: Monatsende und Waehrungsumrechnung", () => {
  const p = performance([["2026-02-27", 100], ["2026-03-31", 110]]);
  assert.equal(p.zeitraeume["1M"].von, "2026-02-27");
  const eur = toEur([["2026-01-02", 110], ["2026-01-05", 121]], [["2026-01-02", 1.1], ["2026-01-05", 1.1]]);
  assert.deepEqual(eur.map((x) => Math.round(x[1])), [100, 110]);
  assert.equal(cleanSeries([["x", 1], ["2026-01-01", -1], ["2026-01-02", 2]]).length, 1);
  const ecb = parseEcbHist('<Cube time="2026-12-17"><Cube currency="USD" rate="1.05"/><Cube currency="GBP" rate="0.83"/></Cube>');
  assert.deepEqual(ecb.get("USD"), [["2026-12-17", 1.05]]);
});

test("EC-3: Basisinformationsblatt-Text -> Risikoklasse und Kosten", () => {
  const a = parseKidText("Wir haben dieses Produkt auf einer Skala von 1 bis 7 in die Risikoklasse 5 eingestuft. Verwaltungsgebühren und sonstige 0,23 % des Werts Ihrer Anlage pro Jahr. Transaktionskosten 0,01% des Werts. Empfohlene Haltedauer: 5 Jahre");
  assert.deepEqual(a, { sri: 5, laufendeKosten: 0.23, transaktionskosten: 0.01, haltedauerJahre: 5 });
  const b = parseKidText("in die Risikoklasse mittlere Risikoklasse eingestuft, wobei dies einem 4 entspricht. Verwaltungsgebühren und 0.14% des Wertes");
  assert.equal(b.sri, 4); assert.equal(b.laufendeKosten, 0.14);
  const c = parseKidText("Wir haben dieses Produkt auf einer Skala von 1 bis 7 mit 2 eingestuft. Verwaltungsgebühren und sonstige Verwaltungs- oder Betriebskosten 0.15% des Werts Ihrer Anlage pro Jahr. Transaktionskosten 0.13% des Werts");
  assert.equal(c.sri, 2); assert.equal(c.transaktionskosten, 0.13);
  assert.equal(parseKidText("aufgrund der Art seiner Anlagen ... mit einer 4 bewertet. Damit").sri, 4);
});

test("EC-4: Zahlen und Daten der Emittenten", () => {
  assert.equal(helpers.num("0,128% p.a."), 0.128);
  assert.equal(helpers.num("27,44 Mrd. EUR"), 27.44e9);
  assert.equal(helpers.num("1,234.5"), 1234.5);
  assert.equal(helpers.isoDate("12.17.2026"), "2026-12-17");
  assert.equal(helpers.isoDate("16.12.2026"), "2026-12-16");
  assert.equal(helpers.isoDate("17-Dec-2026"), "2026-12-17");
  assert.equal(helpers.isoDate("20261216"), "2026-12-16");
});

test("EC-5: Datensatz, AV-Eignung, Swap-Markierung und Bericht ohne Fondswerte", () => {
  const res = { fakten: { ter: 0.2, replikation: "Indirect(Swap Based)" }, holdings: { stand: "2026-12-16", positionen: [{ name: "A", gewicht: 60 }, { name: "B", gewicht: 40 }] }, kidUrl: "https://x/kid.pdf" };
  const r = buildRecord({ isin: "LU0000000001", xetra: { mnemonic: "ABC", name: "X" }, adapter: "amundi", res, kid: { sri: 6 }, gruppen: ["trade-republic"] });
  assert.equal(r.sri, 6); assert.equal(r.avdGeeignet, false); assert.equal(r.swap, true);
  assert.equal(r.bestaende.anzahl, 2); assert.equal(r.bestaende.top[0].name, "A");
  const rep = coverageReport([r], [{ isin: "IE0000000002", emittent: "INVESCO", grund: "EMITTENT_NICHT_ANGEBUNDEN" }], {});
  assert.equal(rep.jeEmittent.amundi.fonds, 1); assert.equal(rep.jeEmittent.amundi.swap, 1);
  assert.equal(rep.fehlerJeGrund.EMITTENT_NICHT_ANGEBUNDEN, 1);
  assert.ok(!JSON.stringify(rep).includes("0.2"), "Bericht enthaelt keine Fondswerte");
});

test("EC-6: NAV des Emittenten -> Euro-Wertentwicklung mit Hinweis bei Ausschuettung", async () => {
  const { perfFromNav } = await import("../../../scripts/vorsorge/etf-collector.mjs");
  const res = { fakten: { waehrung: "USD", ertragsverwendung: "Distributing" }, nav: { art: "nav", reihe: [["2025-12-18", 110], ["2026-12-18", 132]] } };
  const ecb = new Map([["USD", [["2025-12-18", 1.1], ["2026-12-18", 1.2]]]]);
  const p = perfFromNav(res, ecb, "spdr");
  assert.equal(p.zeitraeume["1J"].prozent, 10);
  assert.equal(p.hinweis, "ohne Ausschuettungen");
  assert.match(p.waehrung, /^EUR/);
  assert.equal(perfFromNav({ nav: null }, ecb, "x"), null);
});

test("EC-7: Split in einer NAV-Reihe wird ausgeglichen", async () => {
  const { splitAdjust } = await import("../../../scripts/vorsorge/lib/performance.mjs");
  const s = splitAdjust([["2026-01-01", 1000], ["2026-01-02", 1010], ["2026-01-05", 10.2], ["2026-01-06", 10.3]]);
  assert.deepEqual(s.map((p) => Math.round(p[1] * 100) / 100), [10.1, 10.2, 10.2, 10.3]);
});

test("EC: Xtrackers-Dach-ETF: gelesen wird die Bestandsliste, nicht die Tabelle Top Bestandteile davor (IE00B3Y8D011, LU0397221945)", () => {
  const z = (value, sortValue) => ({ value, type: "text", ...(sortValue == null ? {} : { sortValue }) });
  const top = { id: "indexinformation-topcomponents", columns: [{ key: "column_0", value: "Name" }, { key: "column_1", value: "ISIN" }, { key: "column_2", value: "Anlageklasse" }, { key: "column_3", value: "Gewichtung" }],
    values: [{ column_0: { type: "link", value: { text: "Xtrackers MSCI USA UCITS ETF 1C", href: "/x" } }, column_1: z("IE00BJ0KDR00"), column_2: z("Aktien"), column_3: z("5,63%", 5.63) }] };
  const liste = { id: "securitiesheldtable-securitiesholding", disclaimers: [{ text: "<p>Quelle: DWS 28.12.2026</p>" }],
    columns: [{ key: "header", value: "ISIN" }, { key: "column_0", value: "Name" }, { key: "column_1", value: "Gewichtung %" }, { key: "column_5", value: "Anlageklasse" }],
    values: [{ header: z("IE00BJ0KDR00"), column_0: z("Xtrackers MSCI USA UCITS ETF 1C"), column_1: z("5,63%", 5.63), column_5: z("Aktien") },
      { header: z("IE00BZ3FDF20"), column_0: z("--"), column_1: z("0,02%", 0.02), column_5: z("Aktien") },
      { header: z("_CURRENCYEUR"), column_0: z("EURO CURRENCY"), column_1: z("0,04%", 0.04), column_5: z("Cash") }] };
  for (const tables of [[top, liste], [liste]]) {
    const b = xtrackersBestand({ tables });
    assert.equal(b.stand, "2026-12-28");
    assert.deepEqual(b.positionen.map((p) => [p.name, p.isin, p.gewicht, p.klasse]), [["Xtrackers MSCI USA UCITS ETF 1C", "IE00BJ0KDR00", 5.63, "Aktien"], ["IE00BZ3FDF20", "IE00BZ3FDF20", 0.02, "Aktien"], ["EURO CURRENCY", null, 0.04, "Cash"]]);
  }
  assert.deepEqual(xtrackersBestand({ tables: [top] }).positionen, [], "nur Top Bestandteile: lieber keine Liste als eine falsche");
  assert.deepEqual(xtrackersBestand(null).positionen, []);
});

test("Stand der Bestandsdatei SPDR: Datum in der Nachbarzelle (30.12.2026)", () => {
  assert.equal(spdrStand([["ISIN:", "LU3121015302"], ["Holdings As Of:", "29-Dec-2026"], ["ISIN", "SEDOL"]]), "2026-12-29");
  assert.equal(spdrStand([["Holdings As Of: 29-Dec-2026"]]), "2026-12-29");
  assert.equal(spdrStand([["ISIN", "SEDOL"]]), null);
});

test("Stand der Bestandsliste J.P. Morgan: effectiveDate", async () => {
  const http = { req: async (u) => (/product-data/.test(u) ? { fundData: { shareClass: {}, dailyHoldingsAll: { effectiveDate: "2026-12-29", data: [{ securityDescription: "APPLE INC", securityIsin: "US0378331005", marketValuePercent: 5.52, navDate: "2026-12-29", effectiveDate: null }] } } } : {}) };
  const { holdings } = await ADAPTERS.jpmorgan.fund(http, "IE00BF4G6Y48", {});
  assert.equal(holdings.stand, "2026-12-29");
  assert.equal(holdings.positionen.length, 1);
});

test("Janus: Gewichte abgesicherter Klassen zurueck auf 100 %", () => {
  const s = (l) => Math.round(l.reduce((a, p) => a + p.gewicht, 0));
  assert.equal(s(aufHundert([{ gewicht: 5 }, { gewicht: 3 }])), 100);
  assert.equal(s(aufHundert([{ gewicht: 90 }, { gewicht: 40 }])), 100);
  assert.deepEqual(aufHundert([{ gewicht: 60 }, { gewicht: 39 }]).map((p) => p.gewicht), [60, 39], "fast 100 bleibt unveraendert");
});

test("HSBC: Anleihen-ETF nennt nur Marktwerte, Geldmarktfonds Anteile; beides wird zu Prozent mit Stand", () => {
  const a = hsbcBestand([["PortfolioDate", "FundName", "PortfolioBaseCurrency", "SecurityNameTPAProvided", "NumberOfShares", "MarketValue", "Coupon", "MaturityDate"],
    ["23/12/2026", "F", "USD", "CAPITAL CASH CTRL", "10", "10", "", ""], ["23/12/2026", "F", "USD", "CAPITAL CASH CTRL CLASS P", "-9", "-9", "", ""],
    ["23/12/2026", "F", "USD", "United States Treasury Note 2.25% 15/08/2046", "1", "99", "2.2500", "15/08/2046"]]);
  assert.equal(a.stand, "2026-12-23");
  assert.deepEqual(a.positionen.map((p) => [p.gewicht, p.klasse]), [[10, "Cash"], [-9, "Cash"], [99, "Bond"]]);
  const g = hsbcBestand([["HSBC Euro Liquidity Fund"], ["Portfolio holdings listing"], ["46356"], ["Asset Type", "ISIN", "Issuer Name", "Country Risk", "%"], ["Certificate of Deposit", "XS3534815843", "ABN AMRO BANK NV", "NETHERLANDS", "0.0018"], ["", "", "", "", ""]]);
  assert.equal(g.stand, "2026-11-30");
  assert.deepEqual(g.positionen.map((p) => [p.name, p.isin, Math.round(p.gewicht * 100) / 100]), [["ABN AMRO BANK NV", "XS3534815843", 0.18]]);
  const x = hsbcBestand([[], ["Name", "HSBC FTSE 100"], ["Date", 46365], [], ["ISIN", "CUSIP", "SecurityName", "Country", "Weighting"], ["GB00BP6MXD84", "", "Shell PLC", "United Kingdom", 8.44]]);
  assert.equal(x.stand, "2026-12-09"); assert.equal(x.positionen[0].gewicht, 8.44);
});

test("BNP Easy II: Bestandsdatei mit englischen Spalten, Fusszeile zaehlt nicht", () => {
  const b = bnpInventar([["ISIN", "Security Name", "Asset Type", "Currency", "Weight in %", "Nav Date"], ["US0378331005", "APPLE INC", "EQUITY", "USD", "6.02", "2026-12-23"], ["", "US DOLLAR", "CASH", "USD", "0.02", "2026-12-23"], ["Source: MSCI Inc."]]);
  assert.equal(b.stand, "2026-12-23"); assert.equal(b.positionen.length, 2); assert.equal(b.positionen[1].isin, null);
});
