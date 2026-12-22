/* Quartalstermine Europa: Schaetzung aus den Geschaeftszahlen, Abbildung des Fiscal-Kalenders, Abruf mit Budget und
   Guthaben-Untergrenze - ohne Netz, mit Fixtures im Test (TI-1: kein Produktionspfad wird gelesen oder geschrieben). */
import test from "node:test";
import assert from "node:assert/strict";
import { estimate, eventOf, catalogIndex, matchEvent, build, fetchCalendar, countriesOf, addMonths, markdown, RULES, SCHEMA } from "../europe-earnings-calendar.mjs";

const TODAY = "2026-12-22";
const sec = (securityId, ticker, mic, country, isin) => ({ securityId, ticker, isin, listings: [{ mic }], logo: { issuerCountry: country } });
const CATALOG = { securities: [
  sec("ref_SAP_DE_XETR", "SAP.DE", "XETR", "DE", "DE0007164600"),
  sec("ref_SIE_DE_XETR", "SIE.DE", "XETR", "DE", "DE0007236101"),
  sec("ref_AZN_L_XLON", "AZN.L", "XLON", "GB", "GB0009895292"),
  sec("ref_MC_PA_XPAR", "MC.PA", "XPAR", "FR", "FR0000121014"),
  sec("ref_NONE_DE_XETR", "NONE.DE", "XETR", "DE", "DE000NONE001"),
  sec("ref_SAN_MC_XMAD", "SAN.MC", "XMAD", "ES", "ES0113900J37")
] };
const rec = (la, lq, filed) => ({ fetch: { latestAnnual: la, latestQuarter: lq }, fundamentals: { latest: { annual: { revenue: { v: 1, end: la, filed } } } } });
const FUND = new Map([
  ["ref_SAP_DE_XETR", rec("2025-12-31", "2026-09-30", "2026-02-26")],   // Q3 gemeldet -> Jahreszahlen
  ["ref_SIE_DE_XETR", rec("2026-09-30", "2026-09-30", "2026-11-12")],   // GJ Sept., Q4 gemeldet -> Q1
  ["ref_AZN_L_XLON", rec("2025-12-31", "2026-09-30", "2026-02-10")],
  ["ref_MC_PA_XPAR", rec("2025-12-31", null, "2026-01-27")]              // nur Jahreszahlen
]);

test("addMonths: Monatsende bleibt Monatsende", () => {
  assert.equal(addMonths("2026-09-30", 3), "2026-12-31");
  assert.equal(addMonths("2026-02-26", 12), "2027-02-26");
  assert.equal(addMonths("2026-12-31", 2), "2027-02-28");
});

test("Schaetzung: Vorjahr + 1 Jahr, Quartal + 45 Tage, ohne Angabe nichts", () => {
  assert.deepEqual(estimate(FUND.get("ref_SAP_DE_XETR"), TODAY), { date: "2027-02-26", period: "GJ 2026", status: "ESTIMATE", source: "ESTIMATE_FROM_REPORTS" });
  const sie = estimate(FUND.get("ref_SIE_DE_XETR"), TODAY);
  assert.equal(sie.date, "2027-02-14"); assert.equal(sie.period, "Q1 2027");
  assert.equal(estimate(FUND.get("ref_MC_PA_XPAR"), TODAY).date, "2027-01-27");
  assert.equal(estimate(null, TODAY), null);
  assert.equal(estimate({ fetch: {} }, TODAY), null);
  /* veralteter Stand: das Jahr rollt weiter, bis der Termin nach heute liegt */
  assert.equal(estimate(rec("2023-12-31", null, "2024-03-01"), TODAY).date, "2027-03-01");
});

test("Kalenderzeile: nur kuenftige, nicht gemeldete Termine; Status und Periode abgeleitet", () => {
  const row = { companyKey: "XETR_SAP", eventDate: "2027-01-28", eventStatus: "confirmed", fiscalYear: 2026, fiscalQuarter: 4, periodType: "quarterly", primaryListing: {} };
  assert.deepEqual(eventOf(row, TODAY), { companyKey: "XETR_SAP", isin: null, date: "2027-01-28", period: "GJ 2026", status: "CONFIRMED" });
  assert.equal(eventOf({ ...row, eventStatus: "reported" }, TODAY), null);
  assert.equal(eventOf({ ...row, eventDate: "2026-12-01" }, TODAY), null);
  assert.equal(eventOf({ ...row, eventStatus: "projected", fiscalQuarter: 1, fiscalYear: 2027 }, TODAY).period, "Q1 2027");
  assert.equal(eventOf({ ...row, eventStatus: "estimated" }, TODAY).status, "PROVIDER_ESTIMATE");
});

test("Zuordnung ueber companyKey, sonst ISIN der Hauptnotierung", () => {
  const idx = catalogIndex(CATALOG, {});
  assert.equal(matchEvent({ companyKey: "XLON_AZN" }, idx), "ref_AZN_L_XLON");
  assert.equal(matchEvent({ companyKey: "XPAR_XYZ", isin: "FR0000121014" }, idx), "ref_MC_PA_XPAR");
  assert.equal(matchEvent({ companyKey: "XNYS_AZN" }, idx), null);
  assert.equal(matchEvent({ companyKey: "XMAD_SAN" }, idx), "ref_SAN_MC_XMAD");
  assert.equal(matchEvent({ companyKey: "BME_SAN" }, idx), "ref_SAN_MC_XMAD");
  assert.deepEqual(countriesOf(CATALOG), ["DE", "ES", "FR", "GB"]);
  assert.deepEqual(countriesOf(CATALOG, ["GB"]), ["GB"]);
});

test("Stand: Anbieter-Termin vor Schaetzung, nur abgeleitete Felder, Zaehlungen je Land", () => {
  const prov = new Map([["ref_SAP_DE_XETR", { date: "2027-01-28", period: "GJ 2026", status: "CONFIRMED" }]]);
  const doc = build({ catalog: CATALOG, fundamentals: FUND, previous: null, providerEvents: prov, today: TODAY, generatedAt: "2026-12-22T10:00:00Z", run: { credits: 30 }, fetchedCountries: ["DE"] });
  assert.equal(doc.schema, SCHEMA);
  assert.deepEqual(doc.securities.ref_SAP_DE_XETR, { date: "2027-01-28", period: "GJ 2026", status: "CONFIRMED", source: "FISCAL_AI", asOf: TODAY });
  assert.equal(doc.securities.ref_SIE_DE_XETR.status, "ESTIMATE");
  assert.equal(doc.securities.ref_NONE_DE_XETR, undefined);
  assert.equal(doc.counts.withNext, 4); assert.equal(doc.counts.CONFIRMED, 1); assert.equal(doc.counts.ESTIMATE, 3);
  assert.deepEqual(doc.counts.byCountry.DE, { securities: 3, withNext: 2, provider: 1, estimate: 1 });
  assert.deepEqual(doc.creditsByMonth, { "2026-12": 30 });
  for (const v of Object.values(doc.securities)) assert.deepEqual(Object.keys(v).filter((k) => !["date", "period", "status", "source", "asOf"].includes(k)), []);
  /* naechster Lauf ohne Abruf: der Anbieter-Termin bleibt, bis er vorbei ist */
  const again = build({ catalog: CATALOG, fundamentals: FUND, previous: doc, today: TODAY, generatedAt: "x" });
  assert.equal(again.securities.ref_SAP_DE_XETR.source, "FISCAL_AI");
  assert.equal(build({ catalog: CATALOG, fundamentals: FUND, previous: doc, today: "2027-01-29", generatedAt: "x" }).securities.ref_SAP_DE_XETR.status, "ESTIMATE");
  assert.match(markdown(doc, null, null), /mit naechstem Termin 4/);
});

function fakeCall(pages) {
  const calls = [];
  const call = async (opts) => {
    calls.push(opts);
    const key = opts.country + ":" + opts.page;
    if (!(key in pages)) return { body: { data: [], meta: { hasMore: false } } };
    return { body: pages[key] };
  };
  return { call, calls };
}
const ev = (companyKey, eventDate, eventStatus = "confirmed") => ({ companyKey, eventDate, eventStatus, fiscalYear: 2026, fiscalQuarter: 4, periodType: "quarterly" });

test("Abruf: Seiten je Land bis hasMore false; Budget und Guthaben-Untergrenze stoppen vor dem Credit", async () => {
  const idx = catalogIndex(CATALOG, {});
  const pages = { "DE:1": { data: [ev("XETR_SAP", "2027-01-28"), ev("XETR_OTHER", "2027-02-01")], meta: { hasMore: true } },
                  "DE:2": { data: [ev("XETR_SIE", "2027-02-10", "estimated")], meta: { hasMore: false } },
                  "GB:1": { data: [ev("XLON_AZN", "2027-02-05")], meta: { hasMore: false } } };
  let f = fakeCall(pages), ledger = { used: 0, budget: 600, balance: 5000, fatal: null };
  const charge = (c) => async (o) => { ledger.used += RULES.pageCredits; return c(o); };
  let res = await fetchCalendar({ call: charge(f.call), ledger, countries: ["DE", "GB", "FR"], from: TODAY, to: "2027-04-01", idx, today: TODAY });
  assert.equal(f.calls.length, 4);
  assert.equal(res.events.get("ref_SAP_DE_XETR").status, "CONFIRMED");
  assert.equal(res.events.get("ref_SIE_DE_XETR").status, "PROVIDER_ESTIMATE");
  assert.equal(res.perCountry.DE.matched, 2); assert.equal(res.perCountry.DE.upcoming, 3);
  assert.deepEqual(res.fetched, ["DE", "GB", "FR"]);
  /* Budget 30: nur zwei Seiten; DE gilt dann nicht als vollstaendig abgefragt */
  f = fakeCall(pages); ledger = { used: 0, budget: 30, balance: 5000, fatal: null };
  res = await fetchCalendar({ call: charge(f.call), ledger, countries: ["DE", "GB"], from: TODAY, to: "2027-04-01", idx, today: TODAY });
  assert.equal(f.calls.length, 2); assert.deepEqual(res.fetched, ["DE"]);
  /* Guthaben 1.020: nach Abzug von 15 bleiben 1.005 >= 1.000 -> eine Seite, dann Schluss */
  f = fakeCall(pages); ledger = { used: 0, budget: 600, balance: 1020, fatal: null };
  res = await fetchCalendar({ call: charge(f.call), ledger, countries: ["DE", "GB"], from: TODAY, to: "2027-04-01", idx, today: TODAY });
  assert.equal(f.calls.length, 1); assert.equal(ledger.floorStop, true); assert.deepEqual(res.fetched, []);
  /* Guthaben unbekannt: kein Abruf */
  f = fakeCall(pages); ledger = { used: 0, budget: 600, balance: null, fatal: null };
  await fetchCalendar({ call: charge(f.call), ledger, countries: ["DE"], from: TODAY, to: "2027-04-01", idx, today: TODAY });
  assert.equal(f.calls.length, 0);
});

test("Abruf: liefert ISO-2 beim ersten Land nichts, einmal ISO-3", async () => {
  const idx = catalogIndex(CATALOG, {});
  const f = fakeCall({ "DEU:1": { data: [ev("XETR_SAP", "2027-01-28")], meta: { hasMore: false } } });
  const ledger = { used: 0, budget: 600, balance: 5000, fatal: null };
  const res = await fetchCalendar({ call: async (o) => { ledger.used += 15; return f.call(o); }, ledger, countries: ["DE", "GB"], from: TODAY, to: "2027-04-01", idx, today: TODAY });
  assert.deepEqual(f.calls.map((c) => c.country), ["DE", "DEU", "GBR"]);
  assert.equal(res.codeStyle, "alpha3"); assert.equal(res.perCountry.DE.pages, 1);
});
