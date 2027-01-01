/* Positionslisten kleinerer Haeuser und Indizes hinter Puffer-ETFs (31.12.2026). */
import test from "node:test";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { robecoBestand, arkBestand, kraneBestand, avantisBestand, csvZeilen, KLEIN_ADAPTERS } from "../../../scripts/vorsorge/lib/issuers-klein.mjs";
import { ADAPTERS, spdrBestand, hanVerzeichnis, adapterForName } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { basisIndex } from "../producer/build-ucits.mjs";
import { holen, rueckfallOk } from "../../../scripts/vorsorge/ucits-universe.mjs";

test("KL-1 Robeco: Anteil wird Prozent, Stand und Kasse erkannt, Fusszeilen und Nullzeilen fallen weg", () => {
  const b = robecoBestand([["Portfolio Holdings-Robeco"], ["As Of Date: 30-Dec-2026"], ["Security ISIN", "Security Number", "Security Description", "Asset Classification", "Weight In Percentage"],
    ["US0378331005", "2046251", "APPLE INC", "EQUITIES-COMMON STOCK", "0.0535"], ["", "USD", "US DOLLAR", "CASH", "0.001"], ["BE0003764785", "5", "ACKERMANS", "EQUITIES-COMMON STOCK", "0"], ["Copyright J.P. Morgan"]]);
  assert.equal(b.stand, "2026-12-30");
  assert.deepEqual(b.positionen.map((p) => [p.name, p.isin, +p.gewicht.toFixed(2), p.klasse]), [["APPLE INC", "US0378331005", 5.35, "EQUITIES-COMMON STOCK"], ["US DOLLAR", null, 0.1, "Cash"]]);
});

test("KL-2 ARK: Datum im deutschen Aufbau, Gewicht mit Prozentzeichen", () => {
  const b = arkBestand([["Data from 31/12/2026"], ["Name", "ISIN", "Weight", "Currency"], ["TESLA INC", "US88160R1014", "8.84%", "USD"]]);
  assert.equal(b.stand, "2026-12-31"); assert.equal(b.positionen[0].gewicht, 8.84);
});

test("KL-3 KraneShares: CSV mit Kommas in Anfuehrungszeichen", () => {
  assert.deepEqual(csvZeilen('1,"A, B",,"x ""y"""'), [["1", "A, B", "", 'x "y"']]);
  const b = kraneBestand('"KWEBLN Holdings","As of 2026-12-30"\nRank,"Company Name","% of Net Assets",Ticker,Identifier,Type,"Shares Held"\n1,"TENCENT HOLDINGS LTD",10.20,700,KYG875721634,Stock,"1,427,200"\n2,"HKD CASH",0.10,,,Cash,1');
  assert.equal(b.stand, "2026-12-30");
  assert.deepEqual(b.positionen.map((p) => [p.name, p.isin, p.gewicht, p.klasse]), [["TENCENT HOLDINGS LTD", "KYG875721634", 10.2, "Stock"], ["HKD CASH", null, 0.1, "Cash"]]);
});

test("KL-4 Avantis: Positionen aus den Seitendaten, Datum der Tagesliste und nicht des Monatsendes", () => {
  const b = avantisBestand('portfolio:{asOfDate:"2026/11/30",etfHoldingsAsOfDate:"2026/12/30",etfHoldings:[{name:"APPLE INC COMMON STOCK USD.00001",ticker:"AAPL",securityType:"COMMON STOCK",cusip:"037833100",isin:"US0378331005",sedol:"2046251",shareQuantity:"1",weight:"3.89%",coupon:"0",sector:null},{name:"US DOLLAR",ticker:"",securityType:"CURRENCY",cusip:"",isin:"",sedol:"",weight:"0.20%",sector:null}]');
  assert.equal(b.stand, "2026-12-30");
  assert.deepEqual(b.positionen.map((p) => [p.name, p.isin, p.gewicht, p.klasse]), [["APPLE INC", "US0378331005", 3.89, "COMMON STOCK"], ["US DOLLAR", null, 0.2, "Cash"]]);
});

test("KL-5 State Street: CLO- und Rohstoffdatei; eine CUSIP ist keine ISIN", () => {
  const clo = spdrBestand([["Holdings As Of:", "30-Dec-2026"], ["Name", "Identifier", "FIGI", "Weight", "Coupon"], ["Aurium CLO", "XS3147435120", "BBG", "1.905489", "3.781"], ["NET CASH", "NET CASH", "-", "-", "-"]]);
  assert.deepEqual(clo.map((p) => [p.name, p.isin, p.gewicht]), [["Aurium CLO", "XS3147435120", 1.905489]]);
  const roh = spdrBestand([["Name", "Ticker", "Identifier", "SEDOL", "Weight", "Sector"], ["TREASURY BILL 02/27", "-", "912797WB9", "-", "8.32", "-"]]);
  assert.deepEqual([roh[0].isin, roh[0].sektor], [null, null]);
  const alt = spdrBestand([["ISIN", "SEDOL", "Security Name", "Percent of Fund", "Trade Country Name", "Sector Classification"], ["US0378331005", "2046251", "Apple", "7.1", "United States", "IT"]]);
  assert.deepEqual([alt[0].isin, alt[0].land, alt[0].sektor], ["US0378331005", "United States", "IT"]);
});

test("KL-6 HANetf: Verzeichnis mit Zusaetzen zwischen Name und Kuerzel", () => {
  const z = (zusatz) => `<tr class="passive-fund"><td><a href="https://hanetf.com/fund/kdef-plus/">PLUS Korea &#8211; Acc</a>${zusatz}</td><td><a href="https://hanetf.com/fund/kdef-plus/">KDEF</a></td><td><a href="https://hanetf.com/fund/kdef-plus/">IE000P4TZOK9</a></td><td>0.70%</td></tr>`;
  for (const zusatz of ["", " <span class='fs14'><b>*New</b></span>"]) assert.deepEqual([...hanVerzeichnis("<table>" + z(zusatz))], [["IE000P4TZOK9", { id: "KDEF", name: "PLUS Korea - Acc", slug: "kdef-plus", ter: 0.7 }]]);
});

test("KL-7 Index hinter Puffer-ETFs nur bei eindeutigem Namen", () => {
  assert.equal(basisIndex("iShares US Large Cap Max Buffer Sep UCITS ETF"), "sp500");
  assert.equal(basisIndex("First Trust Vest Nasdaq-100® Moderate Buffer UCITS ETF - March"), "nasdaq100");
  assert.equal(basisIndex("Nasdaq 100 Covered Call UCITS ETF"), "nasdaq100");
  assert.equal(basisIndex("L&G DAX Daily 2x Short UCITS ETF - EUR Thes."), "dax");
  assert.equal(basisIndex("L&G FTSE 100 Leveraged (Daily 2x) UCITS ETF - GBP Thes."), "ftse100");
  for (const n of ["Fidelity Global Equity Dynamic Buffer UCITS ETF", "BNP Paribas Easy European Equity Buffer June", "iShares Core S&P 500 UCITS ETF", null]) assert.equal(basisIndex(n), null);
});

test("KL-8 Robeco wird am Namen erkannt; jeder neue Anbieter hat Verzeichnis und Abruf", () => {
  assert.equal(adapterForName("Robeco 3D Global Equity UCITS ETF"), "robeco");
  for (const [id, a] of Object.entries(KLEIN_ADAPTERS)) { assert.equal(a.id, id); assert.equal(typeof a.index, "function"); assert.equal(typeof a.fund, "function"); }
});

test("KL-9 HANetf: nach der ersten Sperre keine weitere Anfrage", async () => {
  const a = Object.create(ADAPTERS.hanetf); let n = 0;
  const http = { req: async () => { n++; throw Error("HTTP_403"); } };
  await assert.rejects(a.index(http), /HTTP_403/);
  await assert.rejects(a.fund(http, "IE000P4TZOK9", { id: "KDEF", slug: "kdef" }), /HTTP_403/);
  assert.equal(n, 1);
});

test("KL-10 LifeStrategy ist kein Geldmarkt-ETF, obwohl „ESTR“ im Namen steckt", () => {
  const T = createRequire(import.meta.url)("../../../vorsorge/engines/ucits-taxonomy.js");
  assert.notEqual(T.classify("Vanguard LifeStrategy 60% Equity UCITS ETF EUR Acc", {}).indexKey, "euro-geldmarkt");
  for (const n of ["Xtrackers II EUR Overnight Rate Swap UCITS ETF", "Amundi Smart Overnight ESTR UCITS ETF", "BNP €STR UCITS ETF"]) assert.equal(T.classify(n, {}).indexKey, "euro-geldmarkt", n);
});

test("KL-11 ESMA-Ausfall: Wiederholung und Rueckfall nur auf ein frisches, volles Verzeichnis", async () => {
  let n = 0;
  const abruf = async () => (++n < 3 ? { ok: false, status: 502 } : { ok: true, json: async () => ({ da: 1 }) });
  assert.deepEqual(await holen("x", (r) => r.json(), { pausen: [0, 0], abruf }), { da: 1 });
  assert.equal(n, 3);
  await assert.rejects(holen("x", (r) => r.json(), { pausen: [0], abruf: async () => ({ ok: false, status: 502 }) }), /FIRDS_HTTP_502/);
  const u = { schema: "vu-vorsorge-ucits-universe-1.0.0", stand: "2026-12-26", rows: Array(3001).fill({}) };
  assert.equal(rueckfallOk(u, "2026-12-31"), true);
  assert.equal(rueckfallOk(u, "2027-01-20"), false);
  assert.equal(rueckfallOk({ ...u, rows: [] }, "2026-12-31"), false);
  assert.equal(rueckfallOk({ ...u, stand: null }, "2026-12-31"), false);
});
