/* Europaeische Geschaeftszahlen (Fiscal.ai): Abbildung, Projektion, inkrementeller Lauf - ohne Netz, mit
   einem nachgebauten Anbieter in einem Temp-Verzeichnis (TI-1: kein Produktionspfad wird geschrieben). */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, copyFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { run, plan, project, priceOf, tierOf, companyKeyOf, checkRights, reindex, textbausteineAngleichen, RULES, SCHEMA } from "../europe-fundamentals.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const Fiscal = require(join(ROOT, "discover/engines/fiscal-fundamentals.js"));
const Fundamentals = require(join(ROOT, "discover/engines/fundamentals.js"));

/* ---------------------------------------------------- nachgebauter Anbieter */
const IS = "income_statement_", BS = "balance_sheet_", CF = "cash_flow_statement_";
/* Wie Fiscal: der Wert ist in ganzen Einheiten, "unit" nur der Anzeige-Hinweis. Die Fixture rechnet in Millionen. */
const HINT = { Millions: 1e6, Units: 1 };
const val = (v, unit = "Millions", currency = "EUR") => ({ value: v * (HINT[unit] ?? 1), unit, currency, originalCurrency: currency, isCalculated: false, mappingType: "standard", calcType: "none", asReportedValues: [] });
function period(type, fy, fq, end, values) {
  return { periodId: `${type}-${fy}-${fq}`, periodType: type, periodDuration: type === "Annual" ? "12 Months" : "3 Months", reportDate: end,
           calendarYear: fy, calendarQuarter: fq, fiscalYear: fy, fiscalQuarter: fq, earningsDate: end, lastSourceFilingDate: end, isRestated: false, metricsValues: values };
}
/** Ein Industrieunternehmen: Umsatz waechst 10 % p. a., Quartale = Jahr / 4. */
function company({ firstYear = 2014, lastYear = 2025, quarters = true, currency = "EUR", template = "Standard" } = {}) {
  const inc = [], bal = [], cf = [];
  const rev = (fy) => 10000 * Math.pow(1.1, fy - firstYear);
  const add = (type, fy, fq, end, f) => {
    const r = rev(fy) * f, ni = r * 0.12, sh = 1200;
    inc.push(period(type, fy, fq, end, { [IS + "total_revenues"]: val(r, "Millions", currency), [IS + "cost_of_sales"]: val(-r * 0.4, "Millions", currency),
      [IS + "gross_profit"]: val(r * 0.6, "Millions", currency), [IS + "operating_profit"]: val(r * 0.2, "Millions", currency),
      [IS + "net_income_attributable_to_common_shareholders"]: val(ni, "Millions", currency), [IS + "diluted_eps"]: val(ni / sh, "Units", currency),
      [IS + "diluted_weighted_average_shares_outstanding"]: val(sh, "Millions", null), [IS + "shares_outstanding"]: val(sh, "Millions", null),
      [IS + "income_before_provision_for_income_taxes"]: val(r * 0.17, "Millions", currency), [IS + "provision_for_income_taxes"]: val(r * 0.05, "Millions", currency) }));
    bal.push(period(type, fy, fq, end, { [BS + "cash_and_cash_equivalents"]: val(3000, "Millions", currency), [BS + "total_assets"]: val(60000, "Millions", currency),
      [BS + "total_common_shareholders_equity"]: val(30000, "Millions", currency), [BS + "long_term_debt"]: val(8000, "Millions", currency),
      [BS + "short_term_debt"]: val(1000, "Millions", currency), [BS + "total_liabilities"]: val(30000, "Millions", currency) }));
    cf.push(period(type, fy, fq, end, { [CF + "cash_from_operating_activities"]: val(r * 0.25, "Millions", currency),
      [CF + "purchases_of_property_plant_and_equipment"]: val(-r * 0.05, "Millions", currency), [CF + "depreciation_and_amortization"]: val(r * 0.04, "Millions", currency),
      [CF + "common_share_dividends_paid"]: val(-ni * 0.4, "Millions", currency) }));
  };
  for (let fy = firstYear; fy <= lastYear; fy++) add("Annual", fy, 4, `${fy}-12-31`, 1);
  if (quarters) for (let fy = lastYear - 1; fy <= lastYear + 1; fy++) for (let q = 1; q <= 4; q++) {
    if (fy === lastYear + 1 && q > 3) break;
    const end = `${fy}-${String(q * 3).padStart(2, "0")}-${q === 1 || q === 4 ? 31 : 30}`;
    add("Quarterly", fy, q, end, 0.25);
  }
  const meta = { reportingTemplate: template };
  return { income: { ...meta, metrics: [], data: inc }, balance: { ...meta, metrics: [], data: bal }, cashflow: { ...meta, metrics: [], data: cf } };
}

function fakeProvider(byKey, ledger) {
  const calls = [];
  const call = async (cap, options) => {
    if (ledger.used + 1 > ledger.budget) return { skipped: "BUDGET" };
    ledger.used++; calls.push([cap, options.companyKey]);
    const c = byKey[options.companyKey];
    if (!c) return { error: { status: 200, code: "not_found", message: "Company not found" } };
    const name = cap === "financials/income-statement" ? "income" : cap === "financials/balance-sheet" ? "balance" : "cashflow";
    return { body: JSON.parse(JSON.stringify(c[name])) };
  };
  return { call, calls };
}

function fixture() {
  const root = mkdtempSync(join(tmpdir(), "vu-eu-fund-"));
  mkdirSync(join(root, "core/rights"), { recursive: true });
  copyFileSync(join(ROOT, "core/rights/fiscal-display.json"), join(root, "core/rights/fiscal-display.json"));
  mkdirSync(join(root, "discover/data/europe/series"), { recursive: true });
  mkdirSync(join(root, "discover/data/europe/series-long"), { recursive: true });
  const sec = (ticker, mic, idx) => ({ securityId: "ref_" + ticker.replace(".", "_") + "_" + mic, ticker, name: ticker + " AG",
    indexes: idx ? [{ index: idx, asOf: "2026-10-08" }] : [], listings: [{ mic }] });
  const securities = [sec("SAP.DE", "XETR", "DAX"), sec("ALV.DE", "XETR", "DAX"), sec("NOPE.DE", "XETR", "DAX"), sec("SMALL.DE", "XETR", "SDAX"),
                      sec("REST.DE", "XETR", null), sec("MC.PA", "XPAR", "CAC 40")];
  writeFileSync(join(root, "discover/data/europe/catalog.json"), JSON.stringify({ schema: "europe-discover-public-catalog-1", securities }));
  for (const s of securities) {
    writeFileSync(join(root, "discover/data/europe/series", s.securityId + ".json"), JSON.stringify({ currency: "EUR", points: [["2026-12-17", 99], ["2026-12-18", 100]] }));
    writeFileSync(join(root, "discover/data/europe/series-long", s.securityId + ".json"), JSON.stringify({ currency: "EUR", points: [["2015-01-02", 40], ["2026-12-18", 100]] }));
  }
  return { root, out: join(root, "discover/data/europe/fundamentals") };
}

/* ---------------------------------------------------- Abbildung */
test("EF-1 · Fiscal-Abschluesse -> Consumer-Bundle der SEC-Pipeline (Einheiten, Vorzeichen, abgeleitete Kennzahlen, TTM)", () => {
  const b = Fiscal.toConsumerBundle(company(), { name: "SAP SE", ticker: "SAP.DE", asOf: "2026-12-19" });
  assert.equal(b.schema, "vu-consumer-fundamentals-1.0.0");
  assert.deepEqual(b.columns, ["fy", "fp", "end", "v", "filed", "accn", "derived"]);
  assert.equal(b.units.revenue, "EUR"); assert.equal(b.units.eps_diluted, "EUR/shares"); assert.equal(b.units.shares_outstanding, "shares");
  const rev = b.annual.revenue;
  assert.equal(rev.length, 12); assert.equal(rev[0][0], 2014); assert.equal(rev[0][1], "FY");
  assert.equal(rev[0][3], 10000e6, "ganze Euro, Einheit nur Anzeige-Hinweis");
  assert.ok(b.annual.capital_expenditures.every((r) => r[3] > 0), "Investitionen positiv wie bei der SEC");
  assert.ok(b.annual.cost_of_revenue.every((r) => r[3] > 0));
  const fcf = b.annual.free_cash_flow.at(-1), ocf = b.annual.operating_cash_flow.at(-1), capex = b.annual.capital_expenditures.at(-1);
  assert.equal(fcf[3], ocf[3] - capex[3]); assert.equal(fcf[6], 1);
  assert.equal(b.annual.total_debt.at(-1)[3], 9000e6, "kurz- plus langfristige Schulden");
  assert.equal(b.annual.net_debt.at(-1)[3], 6000e6);
  assert.equal(b.annual.shares_outstanding.at(-1)[3], 1200e6);
  assert.equal(b.ttm.revenue.through, "FY2026Q3"); assert.equal(b.ttm.revenue.kind, "TTM");
  const q = b.quarterly.revenue; assert.ok(Math.abs(b.ttm.revenue.v - q.slice(-4).reduce((s, r) => s + r[3], 0)) < 1);
  assert.equal(b.ttm.cash_and_equivalents.kind, "INSTANT");
  assert.equal(b.coverage.horizons["10y"], true); assert.equal(b.coverage.ttmThrough, "FY2026Q3");
  assert.equal(b.ttm.free_cash_flow.derived, true);
});

test("EF-2 · Unbekannte Einheit, fehlende Quartale, Halbjahre: kein Wert statt eines falschen", () => {
  const c = company({ quarters: false });
  c.income.data[0].metricsValues[IS + "total_revenues"].unit = "Gazillions";
  c.income.data.push({ ...c.income.data[1], periodType: "Semi-Annual", periodDuration: "6 Months", fiscalYear: 2030 });
  const b = Fiscal.toConsumerBundle(c, {});
  assert.equal(b.annual.revenue[0][0], 2015, "FY2014 ohne lesbaren Umsatz entfaellt");
  assert.ok(!b.annual.revenue.some((r) => r[0] === 2030), "Halbjahr ist kein Geschaeftsjahr");
  assert.deepEqual(Object.keys(b.ttm), [], "ohne vier Quartale kein TTM");
  assert.equal(b.coverage.ttmThrough, null);
  assert.equal(Fiscal.scaleOf("Thousands"), 1); assert.equal(Fiscal.scaleOf("M"), 1); assert.equal(Fiscal.scaleOf("K"), 1); assert.equal(Fiscal.scaleOf("Gazillions"), null);
  assert.equal(Fiscal.toConsumerBundle({}, {}), null);
});

test("EF-3 · Naechster Bericht: Quartalsende + 151 Tage, sonst Jahresende + 465 Tage", () => {
  assert.equal(Fiscal.nextReportDue(Fiscal.toConsumerBundle(company(), {})), "2027-02-28");
  assert.equal(Fiscal.nextReportDue(Fiscal.toConsumerBundle(company({ quarters: false }), {})), "2027-04-10");
});

/* ---------------------------------------------------- Projektion: dieselben Felder wie US */
test("EF-4 · Projektion hat die Felder der US-Aktienseite (fundamentals 1.2.0, hook, geschaeftszahlen, f_*) in EUR", () => {
  const nvda = JSON.parse(readFileSync(join(ROOT, "discover/data/stocks/US_REAL/NVDA.json"), "utf8"));
  const sec = { securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE", name: "SAP SE" };
  const price = { price: { value: 100, date: "2026-12-18", currency: "EUR" }, range: { start: { date: "2015-01-02", close: 40 }, end: { date: "2026-12-18", close: 100 } } };
  const r = project({ statements: company(), sec, companyKey: "XETR_SAP", price, today: "2026-12-19", generatedAt: "2026-12-19T10:00:00Z" });
  assert.equal(r.schema, SCHEMA);
  const f = r.fundamentals;
  assert.equal(f.version, Fundamentals.VERSION);
  for (const k of Object.keys(nvda.fundamentals)) if (k !== "cik") assert.ok(k in f, "fundamentals." + k);
  assert.equal(f.source, Fiscal.SOURCE); assert.equal(f.units.revenue, "EUR");
  assert.equal(f.latestFiscalYear, 2025); assert.equal(f.ttmThrough, "FY2026Q3");
  for (const k of ["journey", "story", "health", "compare", "latest"]) assert.ok(f[k], k);
  assert.ok(f.story.statements.length > 0);
  for (const k of Object.keys(nvda.hook)) assert.ok(k in r.hook, "hook." + k);
  for (const k of Object.keys(nvda.geschaeftszahlen)) assert.ok(k in r.geschaeftszahlen, "geschaeftszahlen." + k);
  assert.equal(r.geschaeftszahlen.einheit, "eur_m"); assert.equal(r.geschaeftszahlen.quelle, "FISCAL_AI");
  assert.equal(r.geschaeftszahlen.kgvStatus, "CALCULATED");
  for (const k of Object.keys(nvda.metrics).filter((x) => x.startsWith("f_"))) assert.ok(k in r.metrics, k);
  assert.equal(r.metricStatus.f_pe, "CALCULATED");
  const v = f.valuation;
  assert.equal(v.available, true);
  assert.ok(Math.abs(v.marketCap.value - 100 * 1200e6) < 1, "Kurs x Aktien");
  assert.ok(v.pe.value > 0 && v.ps.value > 0 && v.fcfYield.value > 0);
  assert.equal(f.priceVsFundamentals.available, true);
  assert.ok(!JSON.stringify(r).includes("asReportedValues"), "keine Rohfelder des Anbieters");
});

test("EF-5 · Berichtswaehrung ungleich Kurswaehrung: keine Kurs-Kennzahlen (wie NON_USD_REPORTING)", () => {
  const sec = { securityId: "ref_X", ticker: "X.DE", name: "X" };
  const r = project({ statements: company({ currency: "USD" }), sec, companyKey: "XETR_X", price: { price: { value: 50, date: "2026-12-18", currency: "EUR" }, range: null }, today: "2026-12-19", generatedAt: "t" });
  assert.equal(r.fundamentals.valuation.marketCapReason, "REPORTING_CURRENCY_MISMATCH");
  assert.equal(r.fundamentals.valuation.marketCap, undefined);
  assert.equal(r.metrics.f_pe, null);
  assert.equal(r.geschaeftszahlen.kgvStatus, "REPORTING_CURRENCY_MISMATCH");
  assert.equal(r.geschaeftszahlen.berichtswaehrung, "USD");
});

test("EF-6 · Versicherer/Bank: keine FCF-Marge (Bilanzgeschaeft), Hook und Geschaeftszahlen bleiben", () => {
  const r = project({ statements: company({ template: "Insurance" }), sec: { securityId: "ref_ALV", ticker: "ALV.DE", name: "Allianz" }, companyKey: "XETR_ALV",
    price: { price: { value: 300, date: "2026-12-18", currency: "EUR" }, range: null }, today: "2026-12-19", generatedAt: "t" });
  assert.equal(r.metrics.f_fcfMargin, null);
  assert.equal(r.fundamentalOmitted.fcfMargin.reason, "NOT_APPLICABLE_FINANCIAL");
  assert.equal(r.fetch.reportingTemplate, "Insurance");
});

/* ---------------------------------------------------- Lauf */
test("EF-7 · Lauf: DAX zuerst, nicht gefundene Titel kosten 1 Credit, Index mit Europa-Median, nur Projektion im Ausgang", async () => {
  const { root, out } = fixture();
  const ledger = { budget: 100, used: 0, fatal: null };
  const { call, calls } = fakeProvider({ XETR_SAP: company(), XETR_ALV: company({ template: "Insurance" }), XETR_SMALL: company() }, ledger);
  const res = await run({ root, out, call, ledger, scope: "dax", today: "2026-12-19", generatedAt: "2026-12-19T10:00:00Z", monthlyCap: 1500 });
  assert.deepEqual(res.planned.map((p) => p.ticker).sort(), ["ALV.DE", "NOPE.DE", "SAP.DE"]);
  assert.equal(ledger.used, 7, "2 x 3 + 1 (NOPE: nur GuV)");
  assert.equal(calls.filter((c) => c[1] === "XETR_NOPE").length, 1);
  const files = readdirSync(out).sort();
  assert.deepEqual(files, ["index.json", "ref_ALV_DE_XETR.json", "ref_SAP_DE_XETR.json"]);
  const idx = JSON.parse(readFileSync(join(out, "index.json"), "utf8"));
  assert.equal(idx.count, 2); assert.equal(idx.notFound[0].ticker, "NOPE.DE");
  assert.equal(idx.valuationContext.universe, "EUROPE_FISCAL"); assert.equal(idx.valuationContext.peCount, 2);
  assert.equal(idx.creditsByMonth["2026-12"], 7);
  const sap = JSON.parse(readFileSync(join(out, "ref_SAP_DE_XETR.json"), "utf8"));
  assert.equal(sap.fundamentals.valuation.context.universe, "EUROPE_FISCAL");
  assert.match(sap.fundamentals.valuation.relative.label, /europäischen Markts|europäische Markt/);
  assert.equal(sap.fetch.nextCheck, "2027-02-28");
  for (const f of files) assert.ok(!readFileSync(join(out, f), "utf8").includes("metricsValues"), f + " enthaelt Rohdaten");

  /* Zweiter Lauf am selben Tag: nichts faellig (NOPE erst nach 90 Tagen wieder). */
  const l2 = { budget: 100, used: 0, fatal: null };
  const p2 = fakeProvider({}, l2);
  const res2 = await run({ root, out, call: p2.call, ledger: l2, scope: "dax", today: "2026-12-20", generatedAt: "x", monthlyCap: 1500 });
  assert.equal(res2.planned.length, 0); assert.equal(l2.used, 0);
  /* Nach dem faelligen Bericht: wieder geholt. */
  const l3 = { budget: 100, used: 0, fatal: null };
  const p3 = fakeProvider({ XETR_SAP: company(), XETR_ALV: company() }, l3);
  const res3 = await run({ root, out, call: p3.call, ledger: l3, scope: "dax", today: "2027-03-01", generatedAt: "y", monthlyCap: 1500 });
  assert.deepEqual(res3.planned.map((p) => p.reason), ["REPORT_DUE", "REPORT_DUE"]);
  const sap3 = JSON.parse(readFileSync(join(out, "ref_SAP_DE_XETR.json"), "utf8"));
  assert.equal(sap3.fetch.nextCheck, "2027-03-22", "Bericht faellig, aber noch nicht da: in 21 Tagen erneut");
});

test("EF-8 · Budget und Monatsdeckel: angefangene Titel werden nicht halb geholt", async () => {
  const { root, out } = fixture();
  const ledger = { budget: 5, used: 0, fatal: null };
  const { call } = fakeProvider({ XETR_SAP: company(), XETR_ALV: company() }, ledger);
  const res = await run({ root, out, call, ledger, scope: "dax", today: "2026-12-19", generatedAt: "t", monthlyCap: 1500 });
  assert.equal(ledger.used, 3); assert.equal(res.fetched.length, 1); assert.equal(res.skipped.length, 2);
  const l2 = { budget: 100, used: 0, fatal: null };
  const p2 = fakeProvider({ XETR_SAP: company(), XETR_ALV: company() }, l2);
  await run({ root, out, call: p2.call, ledger: l2, scope: "dax", today: "2026-12-19", generatedAt: "t", monthlyCap: 5 });
  assert.equal(l2.used, 0, "Monatsdeckel 5, 3 schon verbraucht: kein ganzer Titel mehr");
});

test("EF-9 · Auswahl, Schluessel, Kurs und Rechte", () => {
  assert.equal(tierOf({ indexes: [{ index: "SDAX" }, { index: "TecDAX" }], listings: [{ mic: "XETR" }] }), 2);
  assert.equal(tierOf({ indexes: [], listings: [{ mic: "XETR" }] }), 4);
  assert.equal(tierOf({ indexes: [{ index: "CAC 40" }], listings: [{ mic: "XPAR" }] }), 5);
  assert.equal(companyKeyOf({ ticker: "HEN3.DE", listings: [{ mic: "XETR" }] }), "XETR_HEN3");
  assert.equal(companyKeyOf({ ticker: "PNE3.DE", listings: [{ mic: "XETR" }] }, { "PNE3.DE": "XETR_PNE" }), "XETR_PNE");
  // Madrid unter BME, Aktiengattung mit Punkt (Probe 20.12.2026).
  assert.equal(companyKeyOf({ ticker: "SAN.MC", listings: [{ mic: "XMAD" }] }), "BME_SAN");
  assert.equal(companyKeyOf({ ticker: "ERIC-B.ST", listings: [{ mic: "XSTO" }] }), "XSTO_ERIC.B");
  assert.equal(companyKeyOf({ ticker: "NOVO-B.CO", listings: [{ mic: "XCSE" }] }), "XCSE_NOVO.B");
  assert.equal(companyKeyOf({ ticker: "BANB.SW", listings: [{ mic: "XSWX" }] }), "XSWX_BANB");
  const { root } = fixture();
  const cat = JSON.parse(readFileSync(join(root, "discover/data/europe/catalog.json"), "utf8"));
  const all = plan({ catalog: cat, existing: new Map(), notFound: new Map(), overrides: {}, scope: "all", today: "2026-12-19" });
  assert.deepEqual(all.map((x) => x.ticker), ["ALV.DE", "NOPE.DE", "SAP.DE", "SMALL.DE", "REST.DE", "MC.PA"]);
  assert.equal(plan({ catalog: cat, existing: new Map(), notFound: new Map(), overrides: {}, scope: "indices", today: "2026-12-19" }).length, 4);
  const p = priceOf(root, "ref_SAP_DE_XETR");
  assert.deepEqual(p.price, { value: 100, date: "2026-12-18", currency: "EUR" }); assert.equal(p.range.start.date, "2015-01-02");
  assert.equal(checkRights(ROOT).rawRedistribution, false);
  writeFileSync(join(root, "core/rights/fiscal-display.json"), JSON.stringify({ schema: "vu-fiscal-display-rights-1", provider: "FISCAL_AI", status: "PENDING" }));
  assert.throws(() => checkRights(root), /RIGHTS_NOT_CONFIRMED/);
  assert.ok(RULES.maxAgeDays <= 100);
});

test("EF-10 · Der Workflow laedt keine Artefakte hoch und schreibt nur die Projektion", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/europe-fundamentals.yml"), "utf8");
  assert.ok(!/upload-artifact/.test(wf), "keine Artefakte (oeffentliches Repo, Lizenz)");
  assert.match(wf, /git add discover\/data\/europe\/fundamentals/);
  assert.match(wf, /push-with-retry\.sh/);
  assert.ok(!existsSync(join(ROOT, "discover/data/europe/fundamentals/raw")));
});

test("EF-11 · Geaenderte Abbildung (Fiscal.VERSION) holt bestehende Titel neu, auch wenn kein Bericht faellig ist", () => {
  const sec = { securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE", name: "SAP SE", indexes: [{ index: "DAX" }], listings: [{ mic: "XETR" }] };
  const catalog = { securities: [sec] };
  const fetch = { companyKey: "XETR_SAP", nextCheck: "2027-02-28" };
  const args = { catalog, notFound: new Map(), overrides: {}, scope: "dax", mode: "incremental", today: "2026-12-19" };
  const old = plan({ ...args, existing: new Map([[sec.securityId, { fetch }]]) });
  assert.equal(old.length, 1); assert.equal(old[0].reason, "MAPPING_CHANGED");
  const cur = plan({ ...args, existing: new Map([[sec.securityId, { fetch: { ...fetch, mapping: Fiscal.VERSION } }]]) });
  assert.equal(cur.length, 0);
});

test("EF-12 · Reindex gleicht alte Textbausteine (Umschreibungen) an die Engine an, Zahlen bleiben", () => {
  const dir = mkdtempSync(join(tmpdir(), "ef12-"));
  const alt = {
    schema: SCHEMA, securityId: "XETR_TEST",
    fundamentals: {
      story: { statements: [
        { id: "revenue_flat", text: "Der Umsatz hat sich in 10 Jahren kaum veraendert (-12 %).", evidence: { valueStart: 1, calculation: "revenue FY2025 / FY2015 - 1" } },
        { id: "fcf_negative", text: "Der freie Cashflow war im letzten Geschaeftsjahr negativ." }] },
      health: { categories: [
        { id: "profitability", label: "Profitabilitaet", value: 0.031, detail: "Nettomarge 3,1 % im Geschaeftsjahr 2025" },
        { id: "balance", label: "Bilanz", detail: "Mehr Kasse als Schulden (Nettokasse) zum Geschaeftsjahresende 2025" }],
        omitted: { cashflow: { reason: "NOT_APPLICABLE_FINANCIAL", detail: "Free Cashflow zu Umsatz ist fuer ein Bilanzgeschaeft (Umsatz unter 8 % der Bilanzsumme) keine belastbare Kennzahl" } } }
    },
    fundamentalOmitted: { all: { detail: "Juengstes Geschaeftsjahr 2019 (Ende 2019-12-31) ist 7 Jahre alt" }, marginExpansion3y: { detail: "Margenaenderung -189 pp" } },
    hook: { id: "x", text: "Umsatz +10 % pro Jahr", note: "Geschaeftsjahr bleibt in Nicht-Textfeldern" }
  };
  writeFileSync(join(dir, "XETR_TEST.json"), JSON.stringify(alt));
  reindex(dir, { today: "2026-12-20" });
  const neu = JSON.parse(readFileSync(join(dir, "XETR_TEST.json"), "utf8"));
  assert.equal(neu.fundamentals.story.statements[0].text, "Der Umsatz hat sich in 10 Jahren kaum verändert (-12 %).");
  assert.equal(neu.fundamentals.story.statements[1].text, "Der freie Cashflow war im letzten Geschäftsjahr negativ.");
  assert.equal(neu.fundamentals.health.categories[0].label, "Profitabilität");
  assert.equal(neu.fundamentals.health.categories[0].detail, "Nettomarge 3,1 % im Geschäftsjahr 2025");
  assert.equal(neu.fundamentals.health.categories[1].detail, "Mehr Kasse als Schulden (Nettokasse) zum Geschäftsjahresende 2025");
  assert.equal(neu.fundamentals.health.omitted.cashflow.detail, "Free Cashflow zu Umsatz ist für ein Bilanzgeschäft (Umsatz unter 8 % der Bilanzsumme) keine belastbare Kennzahl");
  assert.equal(neu.fundamentalOmitted.all.detail, "Jüngstes Geschäftsjahr 2019 (Ende 2019-12-31) ist 7 Jahre alt");
  assert.equal(neu.fundamentalOmitted.marginExpansion3y.detail, "Margenänderung -189 pp");
  assert.equal(neu.fundamentals.health.categories[0].value, 0.031, "Zahlen bleiben");
  assert.deepEqual(neu.fundamentals.story.statements[0].evidence, alt.fundamentals.story.statements[0].evidence, "Belege bleiben");
  assert.equal(neu.hook.note, "Geschaeftsjahr bleibt in Nicht-Textfeldern", "nur text/label/detail");
  /* Die Bausteine stimmen mit dem, was die Engine heute schreibt. */
  const engine = readFileSync(join(ROOT, "discover/engines/fundamentals.js"), "utf8");
  for (const s of ["kaum verändert (", "im letzten Geschäftsjahr negativ.", "\"Profitabilität\"", "% im Geschäftsjahr ", "(Nettokasse) zum Geschäftsjahresende ",
                   "freien Cashflow im Geschäftsjahr ", "Free Cashflow zu Umsatz ist für ", "ein Bilanzgeschäft (Umsatz unter", "Jüngstes Geschäftsjahr ", "Margenänderung "])
    assert.ok(engine.includes(s), "Engine schreibt: " + s);
  /* Zweiter Lauf ändert nichts mehr. */
  const einmal = readFileSync(join(dir, "XETR_TEST.json"), "utf8");
  assert.deepEqual(textbausteineAngleichen(JSON.parse(einmal)), JSON.parse(einmal));
});
