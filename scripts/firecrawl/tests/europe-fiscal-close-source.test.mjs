// Zweiter Preisweg (20.12.2026): Fiscal.ai-Tagesschluesse fuer deutsche Indexmitglieder, die Marketstack nicht liefert.
// Synthetische Transporte (Marketstack und Fiscal), kein Netz; Ausgaben in Temp-Verzeichnisse.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile, cp, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js"), Admission = require("../../../core/europe-discover-eligibility.js"), Isolation = require("../../../core/europe-publication-isolation.js");
const root = new URL("../../../", import.meta.url).pathname;
const R = await import(join(root, "scripts/marketstack/europe-discover-refresh.mjs"));
const A = await import(join(root, "scripts/marketstack/europe-discover-admission.mjs"));
const F = await import(join(root, "scripts/firecrawl/europe-fiscal-close-source.mjs"));
const Q = await import(join(root, "scripts/marketstack/europe-discover-chart-quality.mjs"));
const sha = (b) => createHash("sha256").update(b).digest("hex");
const members = JSON.parse(await readFile(join(root, "providers/marketstack/europe-index-members.json"), "utf8"));
const REASON = "PROVIDER_REQUEST_FAILED:providerError:no_valid_symbols_provided:HTTP422";

function syntheticMembers() {
  const m = structuredClone(members), mk = (isin, mnemonic, name, indexes, scope = "INDEX") => ({ isin, name, indexes, scope,
    xetra: { mnemonic, instrument: name.toUpperCase(), instrumentType: "CS", status: "Active", settlementCurrency: "EUR", primaryMarketMic: "XETR", productGroup: indexes[0] || "DEUTSCHLAND" },
    issuer: { lei: ("TEST" + mnemonic + "0000000000000000").slice(0, 20), isin, legalName: name, jurisdiction: "DE", country: "DE", legalAddressCountry: "DE", entityStatus: "ACTIVE", registrationStatus: "ISSUED", otherNames: [], headquartersCountry: "DE", category: "GENERAL", basis: "GLEIF_ISIN_LEI_MAPPING", recordSha256: sha(isin) }, resolution: "RESOLVED" });
  m.members = [mk("DE000FISC011", "FSCA", "Fiscal Alpha AG", ["MDAX"]), mk("DE000FISC029", "FSCB", "Fiscal Beta AG", ["SDAX"]), mk("DE000FISC037", "FSCC", "Fiscal Gamma AG", ["SDAX"]),
    mk("DE000FISC045", "FSCD", "Fiscal Delta AG", [], "GERMAN_XETRA_EQUITY"), ...m.members];
  return m;
}
const ISINS = ["DE000FISC011", "DE000FISC029", "DE000FISC037", "DE000FISC045"];

/** Marketstack: 422 fuer alle Test-Symbole (ausser `serve`), Reihe ab 2023 fuer `serve`. */
function marketstack(now, { serve = new Set(), calls = [] } = {}) {
  let n = 0;
  return async (url) => {
    const u = new URL(url); n++;
    const headers = { "x-increment-usage": "1", "x-quota-limit": "100000", "x-quota-remaining": String(90000 - n) }, h = { get: (k) => headers[k.toLowerCase()] ?? null };
    if (/\/tickerslist$/.test(u.pathname)) { calls.push("search"); return { status: 200, headers: h, text: async () => JSON.stringify({ pagination: { limit: 100, offset: 0, count: 0, total: 0 }, data: [] }) }; }
    const symbol = u.searchParams.get("symbols"), mic = u.searchParams.get("exchange"), from = u.searchParams.get("date_from"), to = u.searchParams.get("date_to"), limit = Number(u.searchParams.get("limit")), offset = Number(u.searchParams.get("offset") || 0);
    calls.push(symbol);
    if (!serve.has(symbol)) return { status: 422, headers: h, text: async () => JSON.stringify({ error: { code: "no_valid_symbols_provided", message: "No valid symbols provided." } }) };
    const days = Calendar.sessions(mic, from > "2023-01-02" ? from : "2023-01-02", to).filter((x) => Date.parse(x.close) <= Date.parse(now)).map((x) => x.date);
    const all = days.map((d, i) => { const c = +(40 * (1 + i / 3000)).toFixed(4); return { open: c, high: c, low: c, close: c, volume: 1000, name: symbol, exchange_code: mic, asset_type: "Stock", price_currency: "eur", symbol, exchange: mic, date: d + "T00:00:00+0000" }; });
    const data = all.slice(offset, offset + limit);
    return { status: 200, headers: h, text: async () => JSON.stringify({ pagination: { limit, offset, count: data.length, total: all.length }, data }) };
  };
}

/** Fiscal: Tagesschluesse ab 2024 bis zur letzten abgeschlossenen Sitzung; `missing` -> not_found, `jump` -> 3x-Bruch. */
function fiscal(now, { missing = new Set(), jump = new Set(), venue = {}, calls = [] } = {}) {
  return async (companyKey) => {
    calls.push(companyKey);
    if (missing.has(companyKey)) return { error: { status: 404, code: "not_found", message: "not found" } };
    const days = Calendar.sessions("XETR", "2024-01-02", now.slice(0, 10)).filter((x) => Date.parse(x.close) <= Date.parse(now)).map((x) => x.date);
    const prices = days.map((d, i) => ({ date: d, closePrice: +(20 * (jump.has(companyKey) && d < "2025-03-03" ? 3 : 1) * (1 + i / 5000)).toFixed(4), openPrice: 1, volume: 5 }));
    return { body: { exchangeCode: "XETR", operatingMic: "XETR", tradingStatus: "active", tradingCurrency: "EUR", ...(venue[companyKey] || {}), prices } };
  };
}
const ledger = (budget = 10) => ({ budget, used: 0, calls: 0, fatal: null });
const counting = (call, l) => async (k) => { l.used++; l.calls++; return call(k); };

async function copyPublication(tmp) {
  const out = join(tmp, "discover/data/europe");
  await mkdir(out, { recursive: true });
  await cp(join(root, "discover/data/europe"), out, { recursive: true, filter: (p) => !p.includes("/fundamentals") });
  return out;
}

test("fiscalResult baut Beobachtungen mit FISCAL_ENDPOINT-Bindung und prueft Handelsplatz, Status und Waehrung", () => {
  const body = { exchangeCode: "XETR", operatingMic: "XETR", tradingStatus: "active", tradingCurrency: "EUR", prices: [{ date: "2026-12-17", closePrice: 10 }, { date: "2026-12-18", closePrice: 11 }, { date: "2026-12-21", closePrice: 12 }] };
  const r = F.fiscalResult(body, { symbol: "SHA0.DE", today: "2026-12-20" });
  assert.equal(r.ok, true); assert.equal(r.observations.length, 2, "kein Tag nach heute");
  const o = r.observations[0];
  assert.deepEqual(o.provenance.responses[0].params, { exchange: "XETR", symbols: "SHA0.DE" });
  assert.equal(o.provenance.responses[0].endpoint, Q.FISCAL_ENDPOINT);
  assert.ok(!("high" in o.raw) && !("low" in o.raw), "kein Hoch/Tief erfunden");
  assert.equal(F.fiscalResult({ ...body, operatingMic: "XFRA", exchangeCode: "XFRA" }, { symbol: "SHA0.DE" }).reason, "FISCAL_LISTING_NOT_XETR");
  assert.equal(F.fiscalResult({ ...body, tradingStatus: "delisted" }, { symbol: "SHA0.DE" }).reason, "FISCAL_LISTING_NOT_ACTIVE");
  assert.equal(F.fiscalResult({ ...body, tradingCurrency: "USD" }, { symbol: "SHA0.DE" }).reason, "FISCAL_CURRENCY_NOT_EUR");
  assert.equal(F.fiscalKeyFor({ xetra: { mnemonic: "SHA0" } }), "XETR_SHA0");
  assert.equal(F.fiscalKeyFor({ xetra: { mnemonic: "SHA0" } }, { "SHA0.DE": "XETR_SHAX" }), "XETR_SHAX");
});

test("Close-Evaluator: die FISCAL_CLOSE-Variante gilt nur mit Fiscal-Kursbasis, Marketstack-Reihen bleiben unveraendert gebunden", () => {
  const now = "2026-12-20T12:00:00.000Z", body = { exchangeCode: "XETR", operatingMic: "XETR", tradingStatus: "active", tradingCurrency: "EUR",
    prices: Calendar.sessions("XETR", "2026-06-01", "2026-12-18").map((x, i) => ({ date: x.date, closePrice: 10 + i / 100 })) };
  const { observations } = F.fiscalResult(body, { symbol: "TST.DE", today: "2026-12-20" });
  const base = { listingKey: "k", listingId: "k", securityId: "ref_TST_DE_XETR", mic: "XETR", providerSymbol: "TST.DE", currency: "EUR", quoteUnit: "EUR" };
  const cal = R.micCalendar("XETR", "2026-05-01", "2027-01-31");
  const fiscalQuote = { kind: "FISCAL_CLOSE", provider: "FISCAL_AI", closeOnly: true, companyKey: "XETR_TST", mic: "XETR", providerSymbol: "TST.DE", currency: "EUR", quoteUnit: "EUR", sourceSha256: sha("x") };
  const ok = Q.evaluateCloseChart({ listing: { ...base, quoteBasis: fiscalQuote }, observations, calendar: cal, now, excludedQuarantineDates: [] });
  assert.equal(ok.reasonCodes.length, 0); assert.equal(ok.priceBasis, "FISCAL_ADJUSTED_CLOSE"); assert.equal(ok.rejectedObservations.length, 0);
  // Dieselben Fiscal-Beobachtungen unter einer Marketstack-Kursbasis: jede Beobachtung faellt (Quellbindung).
  const raw = Q.evaluateCloseChart({ listing: { ...base, quoteBasis: { kind: "OFFICIAL_LISTING_QUOTE_REFERENCE", mic: "XETR", providerSymbol: "TST.DE", currency: "EUR", quoteUnit: "EUR", sourceSha256: sha("x") } }, observations, calendar: cal, now, excludedQuarantineDates: [] });
  assert.equal(raw.observationCount, 0); assert.equal(raw.priceBasis, "RAW_UNADJUSTED");
  // Fiscal-Kursbasis ohne closeOnly ist keine gueltige Kursbasis.
  const loose = Q.evaluateCloseChart({ listing: { ...base, quoteBasis: { ...fiscalQuote, closeOnly: false } }, observations, calendar: cal, now, excludedQuarantineDates: [] });
  assert.ok(loose.reasonCodes.includes("EXPLICIT_QUOTE_CURRENCY_AND_UNIT_BASIS_REQUIRED"));
});

test("Aufnahme ueber Fiscal nur fuer Indexmitglieder mit frischer Marketstack-422-Ablehnung; Tageslauf, Marketstack-Refresh und Rueckwechsel", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "eu-fiscal-")), priv = await mkdtemp(join(tmpdir(), "eu-fiscal-private-"));
  try {
    const out = await copyPublication(tmp), b = await R.loadBaseline(root, out), n = b.catalog.securities.length;
    const now = new Date(Date.parse(b.manifest.generatedAt) + 60000).toISOString(), m = syntheticMembers(), membersPath = join(tmp, "members.json");
    await writeFile(membersPath, JSON.stringify(m));
    // Ohne Marketstack-Ablehnung kein Fiscal-Abruf.
    const l0 = ledger(), calls0 = [];
    const none = await F.run({ root, out, mode: "admission", call: counting(fiscal(now, { calls: calls0 }), l0), ledger: l0, now, membersPath, isins: ISINS });
    assert.equal(none.planned, 0); assert.equal(calls0.length, 0);
    assert.ok(none.skipped.every((x) => ["NO_RECENT_MARKETSTACK_REJECTION", "FISCAL_SOURCE_ONLY_FOR_INDEX_MEMBERS"].includes(x.reason)));
    // 1) Marketstack-Aufnahme: alle vier mit HTTP 422 abgelehnt (Beleg in manifest.admission.rejected).
    const ms = await A.admitPublication({ root, out, baselineDir: out, membersPath, now, isins: ISINS, apiKey: "test-key", fetchImpl: marketstack(now), privateDir: join(priv, "a"), sleep: async () => {} });
    assert.equal(ms.admitted.length, 0); assert.ok(ms.rejected.filter((x) => ISINS.includes(x.isin)).every((x) => x.reason === REASON));
    // 2) Fiscal-Aufnahme: Alpha veroeffentlicht, Beta 3x-Bruch -> nur das Stueck danach, Gamma bei Fiscal unbekannt, Delta kein Indexmitglied.
    const l1 = ledger(), calls1 = [];
    const r = await F.run({ root, out, mode: "admission", call: counting(fiscal(now, { missing: new Set(["XETR_FSCC"]), jump: new Set(["XETR_FSCB"]), calls: calls1 }), l1), ledger: l1, now, membersPath, isins: ISINS });
    assert.deepEqual(calls1.sort(), ["XETR_FSCA", "XETR_FSCB", "XETR_FSCC"]); assert.equal(r.credits, 3);
    assert.deepEqual(r.admitted.map((a) => a.securityId).sort(), ["ref_FSCA_DE_XETR", "ref_FSCB_DE_XETR"]);
    assert.equal(r.admitted.find((a) => a.securityId === "ref_FSCB_DE_XETR").publishedFrom, "2025-03-04");
    assert.deepEqual(r.notFound.map((x) => x.companyKey), ["XETR_FSCC"]);
    assert.equal(r.skipped.find((x) => x.isin === "DE000FISC045").reason, "FISCAL_SOURCE_ONLY_FOR_INDEX_MEMBERS");
    const next = await R.loadBaseline(root, out), man = next.manifest;
    assert.equal(next.catalog.securities.length, n + 2); assert.equal(man.securityCount, n + 2);
    assert.deepEqual(man.admission.rejected.map((x) => x.isin).filter((x) => ISINS.includes(x)).sort(), ISINS.slice().sort(), "der Marketstack-Beleg bleibt unveraendert");
    assert.deepEqual(man.universe.admitted.slice(-2).map((a) => a.source), [F.POLICY.version, F.POLICY.version]);
    assert.equal(man.fiscalSource.kind, "FISCAL_CLOSE_SOURCE"); assert.equal(man.fiscalSource.creditsByMonth[now.slice(0, 7)], (b.manifest.fiscalSource?.creditsByMonth?.[now.slice(0, 7)] ?? 0) + 3);
    assert.equal(man.fiscalSource.titles.ref_FSCA_DE_XETR.marketstackOutcome, REASON);
    for (const id of ["ref_FSCA_DE_XETR", "ref_FSCB_DE_XETR"]) {
      const s = next.catalog.securities.find((x) => x.securityId === id), l = s.listings[0];
      assert.equal(Admission.evaluate(s, l, now).DISCOVER_ELIGIBLE, true, id); assert.deepEqual(l.discoverPublication, { status: "ADMITTED" });
      assert.equal(l.discoverChart.priceBasis, "FISCAL_ADJUSTED_CLOSE"); assert.equal(l.discoverChart.quoteBasis.kind, "FISCAL_CLOSE"); assert.equal(l.discoverChart.quoteBasis.closeOnly, true);
      assert.equal(l.provenance.provider, "FISCAL_AI"); assert.equal(l.identityAdmission.priceSource, "FISCAL_CLOSE");
      assert.deepEqual(l.identityAdmission.evidenceRefs.map((e) => e.kind), ["AUTHENTICATED_PROVIDER_METADATA", "OFFICIAL_CASH_SHARE_REFERENCE", "OFFICIAL_LEGAL_ISSUER"]);
      const long = JSON.parse(await readFile(join(out, "series-long", id + ".json"), "utf8")), one = JSON.parse(await readFile(join(out, "series", id + ".json"), "utf8"));
      assert.equal(long.basis, "FISCAL_ADJUSTED_CLOSE"); assert.equal(long.provenance.closeOnly, true); assert.equal(long.provenance.provider, "FISCAL_AI");
      assert.ok(long.points.every((p) => p.length === 2), "nur Datum und Schluss");
      assert.equal(sha(JSON.stringify(long.points)), l.discoverChart.ranges.MAX.pointsSha256); assert.equal(one.basis, "FISCAL_ADJUSTED_CLOSE");
      // Eine Marketstack-Kursbasis mit FISCAL_CLOSE-Reihe oder umgekehrt besteht das Tor nicht.
      const bad = structuredClone(s); bad.listings[0].discoverChart.priceBasis = "RAW_UNADJUSTED";
      assert.equal(Admission.evaluate(bad, bad.listings[0], now).DISCOVER_ELIGIBLE, false);
    }
    const text = await readFile(join(out, "catalog.json"), "utf8") + await readFile(join(out, "manifest.json"), "utf8");
    for (const secret of ["rawResponseId", "closePrice", "openPrice"]) assert.ok(!text.includes(secret), secret);
    // 3) Marketstack-Tagesrefresh am naechsten Handelstag: fragt die Fiscal-Titel nicht an und sperrt sie nicht.
    const later = Calendar.sessions("XETR", new Date(Date.parse(now) + 86400000).toISOString().slice(0, 10), "2099-12-31")[0], refreshNow = new Date(Date.parse(later.close) + 3600000).toISOString();
    const plan = R.planRefresh(next.catalog, refreshNow);
    assert.equal(plan.estimate.fiscalSource, 2 + b.catalog.securities.filter(R.isFiscalCloseSource).length); assert.ok(!plan.operations.some((o) => o.securityId.startsWith("ref_FSC")));
    const msCalls = [], refreshTransport = async (url) => {
      const u = new URL(url), symbol = u.searchParams.get("symbols"), mic = u.searchParams.get("exchange"), from = u.searchParams.get("date_from"), to = u.searchParams.get("date_to"); msCalls.push(symbol);
      const s = next.catalog.securities.find((x) => x.listings[0].providerSymbol === symbol && x.listings[0].mic === mic);
      const close = JSON.parse(await readFile(join(out, "series", s.securityId + ".json"), "utf8")).points.at(-1)[1], days = Calendar.sessions(mic, from, to).filter((x) => Date.parse(x.close) <= Date.parse(refreshNow)).map((x) => x.date);
      const data = days.map((d, i) => { const c = i === 0 ? close : +(close * (1 + i / 1000)).toFixed(4); return { open: c, high: c, low: c, close: c, volume: 1000, name: s.name, exchange_code: mic, asset_type: "Stock", price_currency: s.listings[0].currency.toLowerCase(), symbol, exchange: mic, date: d + "T00:00:00+0000" }; });
      return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ pagination: { limit: 1000, offset: 0, count: data.length, total: data.length }, data }) };
    };
    const rr = await R.refreshPublication({ delistingNoticesPath: null, root, out, baselineDir: out, privateDir: join(priv, "r"), now: refreshNow, apiKey: "test-key", fetchImpl: refreshTransport, sleep: async () => {} });
    assert.equal(rr.failure, null); assert.ok(!msCalls.some((s) => s.startsWith("FSC")));
    const afterMs = await R.loadBaseline(root, out);
    assert.ok(!afterMs.manifest.refresh.held.some((h) => h.securityId.startsWith("ref_FSC")), "nicht als gehalten gezaehlt");
    for (const id of ["ref_FSCA_DE_XETR", "ref_FSCB_DE_XETR"]) {
      const s = afterMs.catalog.securities.find((x) => x.securityId === id);
      assert.equal(s.listings[0].discoverChart.pointsSha256, next.catalog.securities.find((x) => x.securityId === id).listings[0].discoverChart.pointsSha256);
      assert.deepEqual(s.listings[0].discoverPublication, { status: "ADMITTED" }, id + " eine Sitzung im Verzug bleibt freigegeben");
    }
    // 4) Fiscal-Tageslauf: ersetzt die ganze Reihe (bis zur neuen Sitzung), ein Credit je Titel; ein zweiter Lauf fragt nichts an.
    const l2 = ledger(), calls2 = [];
    const d = await F.run({ root, out, mode: "refresh", call: counting(fiscal(refreshNow, { jump: new Set(["XETR_FSCB"]), calls: calls2 }), l2), ledger: l2, now: refreshNow, membersPath, isins: ISINS, monthlyCap: 100000 });
    assert.equal(d.credits, 2); assert.equal(d.admitted.length, 2);
    const day2 = await R.loadBaseline(root, out);
    for (const id of ["ref_FSCA_DE_XETR", "ref_FSCB_DE_XETR"]) { const l = day2.catalog.securities.find((x) => x.securityId === id).listings[0]; assert.equal(l.discoverChart.lastDate, later.date); assert.equal(Admission.evaluate(day2.catalog.securities.find((x) => x.securityId === id), l, refreshNow).DISCOVER_ELIGIBLE, true); }
    assert.equal(day2.catalog.securities.length, n + 2); assert.equal(day2.manifest.universe.admitted.length, next.manifest.universe.admitted.length, "ein Tageslauf nimmt nichts neu auf");
    assert.equal(day2.manifest.fiscalSource.creditsByMonth[refreshNow.slice(0, 7)], (b.manifest.fiscalSource?.creditsByMonth?.[refreshNow.slice(0, 7)] ?? 0) + (refreshNow.slice(0, 7) === now.slice(0, 7) ? 5 : 2));
    const l3 = ledger(), calls3 = [];
    const again = await F.run({ root, out, mode: "refresh", call: counting(fiscal(refreshNow, { calls: calls3 }), l3), ledger: l3, now: refreshNow, membersPath, isins: ISINS, monthlyCap: 100000 });
    assert.equal(again.planned, 0); assert.equal(calls3.length, 0); assert.equal(again.written, false);
    // Gemeinsamer Monatsdeckel mit der Lueckenfuellung: deren Credits zaehlen mit; ist der Deckel erreicht, kein Abruf.
    const fillSpent = day2.manifest.fill?.creditsByMonth?.[refreshNow.slice(0, 7)] || 0, own = day2.manifest.fiscalSource.creditsByMonth[refreshNow.slice(0, 7)];
    const lc = ledger(), shared = await F.run({ root, out, mode: "refresh", call: counting(fiscal(refreshNow), lc), ledger: lc, now: new Date(Date.parse(refreshNow) + 3 * 86400000).toISOString(), membersPath, isins: ISINS, monthlyCap: fillSpent + own + 1, dryRun: true });
    assert.equal(shared.budget, 1);
    // Monatsdeckel: kein Credit mehr frei -> kein Abruf.
    const l4 = ledger(), capped = await F.run({ root, out, mode: "refresh", call: counting(fiscal(refreshNow), l4), ledger: l4, now: new Date(Date.parse(refreshNow) + 3 * 86400000).toISOString(), membersPath, isins: ISINS, monthlyCap: 0 });
    assert.equal(l4.used, 0); assert.equal(capped.budget, 0);
    // Wochenrhythmus: ein Fiscal-Titel bleibt bis 7 Sitzungen im Verzug freigegeben (Seite zeigt den Stand), danach gesperrt; Marketstack-Titel ab 4.
    const fsca = day2.catalog.securities.find((x) => x.securityId === "ref_FSCA_DE_XETR"), after = (k) => { const d = Calendar.sessions("XETR", later.date, "2099-12-31")[k]; return new Date(Date.parse(d.close) + 3600000).toISOString(); };
    const Sessions = require("../../../core/europe-session-proof.js"), cal = { ...day2.calendar };
    const at = (k) => { const c = Sessions.refreshCatalog({ securities: [fsca] }, cal, { now: after(k) }).securities[0]; return [c.listings[0].discoverChart.sessionLag, Admission.evaluate(c, c.listings[0], after(k)).DISCOVER_ELIGIBLE, c.listings[0].discoverChart.freshness]; };
    if (cal.calendars.XETR.coverageTo >= Calendar.sessions("XETR", later.date, "2099-12-31")[9].date) {
      assert.deepEqual(at(5), [5, true, "DELAYED"]); assert.deepEqual(at(7), [7, true, "DELAYED"]); assert.deepEqual(at(8), [8, false, "STALE"]);
    }
    // 5) Rueckwechsel: jeder Lauf prueft alle Fiscal-Titel bei Marketstack; liefert Marketstack, ersetzt die Marketstack-Reihe den Fiscal-Eintrag sofort.
    assert.deepEqual(F.dueForMarketstack(day2.catalog).filter((x) => ISINS.includes(x)), ["DE000FISC011", "DE000FISC029"]);
    assert.deepEqual(A.admissionCandidates(m, day2.catalog, { isins: ["DE000FISC011"] }).candidates, [], "ohne replaceFiscal kein Kandidat");
    const sw = await A.admitPublication({ root, out, baselineDir: out, membersPath, now: refreshNow, isins: ["DE000FISC011", "DE000FISC029"], replaceFiscal: "true", apiKey: "test-key", fetchImpl: marketstack(refreshNow, { serve: new Set(["FSCA.DE"]) }), privateDir: join(priv, "s"), sleep: async () => {} });
    assert.deepEqual(sw.admitted.map((a) => [a.securityId, a.replacesFiscal]), [["ref_FSCA_DE_XETR", true]]);
    const day3 = await R.loadBaseline(root, out), a = day3.catalog.securities.find((x) => x.securityId === "ref_FSCA_DE_XETR"), bsec = day3.catalog.securities.find((x) => x.securityId === "ref_FSCB_DE_XETR");
    assert.equal(day3.catalog.securities.length, n + 2);
    assert.equal(R.isFiscalCloseSource(a), false); assert.equal(a.listings[0].discoverChart.priceBasis, "RAW_UNADJUSTED"); assert.equal(a.listings[0].provenance.provider, "MARKETSTACK");
    assert.equal(R.isFiscalCloseSource(bsec), true); assert.deepEqual(day3.manifest.admission.replacedFiscal, ["ref_FSCA_DE_XETR"]);
    assert.equal(JSON.parse(await readFile(join(out, "series-long", "ref_FSCA_DE_XETR.json"), "utf8")).basis, "RAW_UNADJUSTED");
    // Der naechste Fiscal-Lauf vermerkt Wechsel und Pruefergebnis und fragt nur noch Beta an.
    // Eine XETR-Sitzung spaeter statt drei Kalendertage: ueber Feiertage (24.-26.12.) gaebe es sonst keinen neuen Schluss.
    const l5 = ledger(), calls5 = [], laterStill = new Date(Date.parse(Calendar.sessions("XETR", later.date, "2099-12-31")[1].close) + 3600000).toISOString();
    await F.run({ root, out, mode: "refresh", call: counting(fiscal(laterStill, { jump: new Set(["XETR_FSCB"]), calls: calls5 }), l5), ledger: l5, now: laterStill, membersPath, isins: ISINS, monthlyCap: 100000 });
    assert.deepEqual(calls5, ["XETR_FSCB"]);
    const day4 = await R.loadBaseline(root, out);
    assert.equal(day4.manifest.fiscalSource.titles.ref_FSCA_DE_XETR.status, "SWITCHED_TO_MARKETSTACK");
    assert.equal(day4.manifest.fiscalSource.titles.ref_FSCB_DE_XETR.marketstackCheckedAt, refreshNow.slice(0, 10));
    Isolation.verify(day4.manifest, day4.catalog, sha);
  } finally { await rm(tmp, { recursive: true, force: true }); await rm(priv, { recursive: true, force: true }); }
});

test("Credits eines gescheiterten Fiscal-Laufs: e.ledger fuer --ledger-out, --record-failed bucht sie einmal in den gemeinsamen Monatsdeckel", async () => {
  const tmp = await mkdtemp(join(tmpdir(), "eu-fiscal-fail-")), priv = await mkdtemp(join(tmpdir(), "eu-fiscal-fail-private-"));
  try {
    const out = await copyPublication(tmp), b = await R.loadBaseline(root, out);
    const now = new Date(Date.parse(b.manifest.generatedAt) + 60000).toISOString(), m = syntheticMembers(), membersPath = join(tmp, "members.json"), month = now.slice(0, 7);
    await writeFile(membersPath, JSON.stringify(m));
    await A.admitPublication({ root, out, baselineDir: out, membersPath, now, isins: ISINS, apiKey: "test-key", fetchImpl: marketstack(now), privateDir: join(priv, "a"), sleep: async () => {} });
    const before = await readFile(join(out, "manifest.json"), "utf8"), own = JSON.parse(before).fiscalSource?.creditsByMonth?.[month] || 0;
    // Der Transport bricht nach zwei abgerechneten Abrufen ab: nichts wird veroeffentlicht, der Fehler traegt die Credits.
    const l = ledger(); let n = 0;
    const broken = async (k) => { l.used++; l.calls++; if (++n === 2) throw Error("TRANSPORT_RESET"); return fiscal(now)(k); };
    const err = await F.run({ root, out, mode: "admission", call: broken, ledger: l, now, membersPath, isins: ISINS }).catch((e) => e);
    assert.ok(err instanceof Error); assert.equal(err.message, "TRANSPORT_RESET");
    assert.deepEqual(err.ledger, { at: now, mode: "admission", credits: 2, calls: 2, failure: "TRANSPORT_RESET" });
    assert.equal(await readFile(join(out, "manifest.json"), "utf8"), before, "der gescheiterte Lauf schreibt nichts");
    // Nachtrag nur ueber den Erzeuger, nur in manifest.fiscalSource, je Lauf-Nummer einmal.
    const catalogBefore = await readFile(join(out, "catalog.json"), "utf8");
    const r = await F.recordFailedRun({ root, out, entry: { ...err.ledger, runId: "777" } });
    assert.deepEqual(r, { recorded: true, month, credits: 2, monthTotal: own + 2 });
    const man = JSON.parse(await readFile(join(out, "manifest.json"), "utf8"));
    assert.equal(man.fiscalSource.creditsByMonth[month], own + 2); assert.deepEqual(man.fiscalSource.recordedFailedRuns, ["777"]);
    assert.equal(man.fiscalSource.runs.at(-1).failed, true); assert.equal(man.fiscalSource.runs.at(-1).runId, "777");
    assert.deepEqual(man.fill, JSON.parse(before).fill, "die Lueckenfuellung bleibt unberuehrt");
    assert.equal(await readFile(join(out, "catalog.json"), "utf8"), catalogBefore);
    assert.equal((await F.recordFailedRun({ root, out, entry: { ...err.ledger, runId: "777" } })).recorded, false, "idempotent");
    assert.equal((await F.recordFailedRun({ root, out, entry: { ...err.ledger, credits: 0, runId: "778" } })).recorded, false, "0 Credits buchen nichts");
    await assert.rejects(F.recordFailedRun({ root, out, entry: { ...err.ledger, runId: "x" } }), /INVALID_FAILED_RUN_ENTRY/);
    await assert.rejects(F.recordFailedRun({ root, out: join(root, "discover/data/other"), entry: { ...err.ledger, runId: "779" } }), /OWNED_OUTPUT_PATH_REQUIRED/);
    // Der naechste Wochenstand sieht die gebuchten Credits im gemeinsamen Deckel.
    const fillSpent = man.fill?.creditsByMonth?.[month] || 0, lc = ledger();
    const plan = await F.run({ root, out, mode: "refresh", call: counting(fiscal(now), lc), ledger: lc, now, membersPath, isins: ISINS, monthlyCap: fillSpent + own + 2 + 1, dryRun: true });
    assert.equal(plan.monthSpentBefore, fillSpent + own + 2); assert.equal(plan.budget, 1);
  } finally { await rm(tmp, { recursive: true, force: true }); await rm(priv, { recursive: true, force: true }); }
});
