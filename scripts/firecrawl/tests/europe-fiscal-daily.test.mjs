// Fiscal-Tageskurse im Europa-Refresh (scripts/firecrawl/europe-fiscal-daily.mjs). Kein Anbieter-Aufruf: Fiscal und
// Marketstack sind synthetische Antworten auf dem eingefrorenen Stand (fixtures/europe-before-extension); Ausgaben in Temp.
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import { validConfig, loadConfig, routeTitles, fiscalDailyResult, latestSession, POLICY, CONFIG_REL } from "../europe-fiscal-daily.mjs";
import { loadBaseline, refreshPublication, planRefresh } from "../../marketstack/europe-discover-refresh.mjs";
import { companyKeyOf } from "../europe-fundamentals.mjs";
import { mountEuropeBeforeExtension } from "./fixtures/europe-before-extension/mount.mjs";

const require = createRequire(import.meta.url);
const Calendar = require("../../../core/europe-exchange-calendar.js");
const ROOT = new URL("../../../", import.meta.url).pathname;
const KEYS = JSON.parse(readFileSync(new URL("../fiscal-company-keys.json", import.meta.url), "utf8")).keys;
const fx = mountEuropeBeforeExtension();
process.on("exit", () => fx.cleanup());

const conf = (over = {}) => validConfig({ schema: "vu-europe-price-source-1", fiscalDaily: { enabled: true, budget: { runCap: 900, monthlyCap: 20000, minBalance: 1000 }, pauseMs: 0, concurrency: 3, timeBudgetMinutes: 25, marketstackOnly: {}, ...over } });
const op = (o = {}) => ({ securityId: "ref_X_DE_XETR", listing: { providerTicker: "X.DE", mic: "XETR", currency: "EUR" }, from: "2026-12-14", to: "2026-12-18", ...o });
const NOW = "2026-12-18T21:47:00.000Z";

test("Schalter: die eingecheckte Konfiguration steht auf AUS und ist gueltig; kaputte Werte werden abgelehnt", () => {
  const c = loadConfig(ROOT);
  assert.equal(c.fiscalDaily.enabled, false, "Standard AUS bis zur Owner-Entscheidung");
  assert.ok(c.fiscalDaily.budget.minBalance >= POLICY.minBalance);
  assert.throws(() => validConfig({ ...c, fiscalDaily: { ...c.fiscalDaily, enabled: "true" } }), /SWITCH_NOT_BOOLEAN/);
  assert.throws(() => validConfig({ ...c, fiscalDaily: { ...c.fiscalDaily, budget: { ...c.fiscalDaily.budget, runCap: 5000 } } }), /BUDGET_runCap/);
  assert.throws(() => validConfig({ ...c, fiscalDaily: { ...c.fiscalDaily, budget: { ...c.fiscalDaily.budget, minBalance: 10 } } }), /MIN_BALANCE/);
  for (const [id, v] of Object.entries(c.fiscalDaily.marketstackOnly)) assert.ok(id.startsWith("ref_") && v.reason, id);
  assert.equal(CONFIG_REL, "core/registry/europe-price-source.json");
});

test("Antwortpruefung: nur neue Tage, juengster Fiscal-Schluss = roher Schluss; Waehrung, Ueberlappung, Verzug fallen zurueck", () => {
  const days = Calendar.sessions("XETR", "2026-12-04", "2026-12-18").map((x) => x.date);
  const body = (f = (d) => 100, cur = "EUR") => ({ tradingCurrency: cur, prices: days.map((d) => ({ date: d, closePrice: f(d) })) });
  const ok = fiscalDailyResult(body((d) => (d > "2026-12-14" ? 101.123456 : 100.2)), { op: op(), published: ["2026-12-14", 100.0], now: NOW });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.observations.map((o) => o.normalized.tradingDate), ["2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"], "ohne Ueberlappungstag");
  assert.equal(ok.observations[0].raw.close, 101.1235, "gerundet wie die Lueckenfuellung");
  assert.equal(ok.observations[0].provenance.responses[0].endpoint, "fiscal-ai:prices/daily");
  assert.equal(fiscalDailyResult(body(() => 100, "GBP"), { op: op(), published: ["2026-12-14", 100], now: NOW }).fallback, "FISCAL_CURRENCY_MISMATCH");
  // Ex-Dividende nach dem letzten veroeffentlichten Tag: bereinigter Vortag 3 % unter dem rohen Schluss -> Marketstack.
  assert.equal(fiscalDailyResult(body(() => 97), { op: op(), published: ["2026-12-14", 100], now: NOW }).fallback, "FISCAL_OVERLAP_MISMATCH");
  assert.equal(fiscalDailyResult(body(), { op: op(), published: ["2026-12-14", 100], now: NOW }).ok, true, "gleiche Werte bestehen");
  const lag = { tradingCurrency: "EUR", prices: days.filter((d) => d <= "2026-12-16").map((d) => ({ date: d, closePrice: 100 })) };
  assert.equal(fiscalDailyResult(lag, { op: op(), published: ["2026-12-14", 100], now: NOW }).fallback, "FISCAL_LAGGING");
  assert.equal(latestSession("XETR", NOW), "2026-12-18");
  const none = { tradingCurrency: "EUR", prices: [{ date: "2026-12-18", closePrice: 100 }] };
  assert.equal(fiscalDailyResult(none, { op: op({ from: "2026-12-18" }), published: ["2026-12-18", 100], now: NOW }).fallback, "FISCAL_NO_NEW_SESSION");
  assert.equal(fiscalDailyResult(body(), { op: op(), published: ["2026-12-01", 100], now: NOW }).fallback, "FISCAL_OVERLAP_DAY_MISSING");
});

test("Leitweg: marketstackOnly und Titel ohne Schluessel bleiben bei Marketstack", () => {
  const catalog = { securities: [
    { securityId: "ref_A_DE_XETR", ticker: "A.DE", listings: [{ mic: "XETR" }] },
    { securityId: "ref_BP_L_XLON", ticker: "BP.L", listings: [{ mic: "XLON" }] },
    { securityId: "ref_N_DE_XETR", ticker: "N.DE", listings: [{ mic: "XETR" }] }] };
  const ops = catalog.securities.map((s) => ({ securityId: s.securityId }));
  const r = routeTitles({ catalog, operations: ops, config: conf({ marketstackOnly: { ref_BP_L_XLON: { reason: "CURRENCY_MISMATCH" } } }), overrides: { "N.DE": null } });
  assert.deepEqual(r.fiscal.map((x) => [x.op.securityId, x.companyKey]), [["ref_A_DE_XETR", "XETR_A"]]);
  assert.deepEqual(r.marketstack.map((x) => [x.op.securityId, x.reason]), [["ref_BP_L_XLON", "CONFIG_MARKETSTACK_ONLY:CURRENCY_MISMATCH"], ["ref_N_DE_XETR", "NO_FISCAL_KEY"]]);
});

/* ------------------------------------------------------------------ Ende-zu-Ende auf dem eingefrorenen Stand */
let base, NOW2;
const lastClose = new Map(), byKey = new Map();
const runDate = (b) => new Date(Date.parse(b.catalog.securities.map((x) => x.listings[0].discoverChart.lastDate).sort().at(-1)) + 3 * 86400000).toISOString().slice(0, 10) + "T21:47:00.000Z";
async function setup() {
  if (base) return;
  base = await loadBaseline(ROOT, fx.dir); NOW2 = runDate(base);
  for (const s of base.catalog.securities) { lastClose.set(s.securityId, base.series.get(s.securityId).points.at(-1)); byKey.set(companyKeyOf(s, KEYS), s); }
}
/** Ausgabe wie die Veroeffentlichung: <tmp>/discover/data/europe (loadBaseline liest Dateien relativ zu dieser Wurzel). */
async function outDir(p) { const r = await mkdtemp(join(tmpdir(), p)); return { root: r, dir: join(r, "discover/data/europe") }; }
const completed = (mic, from, to, now) => Calendar.sessions(mic, from, to).filter((x) => Date.parse(x.close) <= Date.parse(now)).map((x) => x.date);
/** Neuer Schluss am i-ten neuen Tag (beide Quellen gleich, Fiscal mit mehr Nachkommastellen). */
const fresh = (c, i, extra = 0) => +(c * (1 + (i + 1) / 1000) + extra).toFixed(6);

/** Synthetische Marketstack-/eod-Antworten (wie core/tests/europe-discover-refresh.test.mjs), Faktor `scale` auf neue Tage. */
function marketstack({ now, overlapFactor = new Map(), counter }) {
  return async (url) => {
    const u = new URL(url), symbol = u.searchParams.get("symbols"), mic = u.searchParams.get("exchange"), from = u.searchParams.get("date_from"), to = u.searchParams.get("date_to");
    const s = base.catalog.securities.find((x) => x.listings[0].providerSymbol === symbol && x.listings[0].mic === mic);
    counter.add(s.securityId);
    const [d0, c0] = lastClose.get(s.securityId), days = completed(mic, from, to, now);
    const data = days.map((d, i) => { const c = d === d0 ? +(c0 * (overlapFactor.get(s.securityId) || 1)).toFixed(4) : +fresh(c0, i - 1).toFixed(4);
      return { open: c, high: c, low: c, close: c, volume: 1, adj_close: c, split_factor: 1, dividend: 0, name: s.name, exchange_code: mic, asset_type: "Stock", price_currency: s.listings[0].currency.toLowerCase(), symbol, exchange: mic, date: d + "T00:00:00+0000" }; });
    return { status: 200, headers: { get: () => null }, text: async () => JSON.stringify({ pagination: { limit: 1000, offset: 0, count: data.length, total: data.length }, data }) };
  };
}
/** Synthetische Fiscal-Antworten: Vortag = veroeffentlichter Schluss, neue Tage wie Marketstack (+ Rundungsrest). */
function fiscal({ now, dividend = new Set(), notFound = new Set(), calls }) {
  return async (companyKey, { startDate, endDate }) => {
    calls.push(companyKey);
    const s = byKey.get(companyKey);
    if (!s || notFound.has(s.securityId)) return { error: { status: 404, code: "not_found" } };
    const l = s.listings[0], [d0, c0] = lastClose.get(s.securityId);
    const days = completed(l.mic, startDate, endDate, now);
    let i = -1;
    const prices = days.filter((d) => d >= d0).map((d) => { if (d > d0) i++; return { date: d, closePrice: d === d0 ? c0 * (dividend.has(s.securityId) ? 0.97 : 1) : fresh(c0, i, 0.00003) }; });
    return { body: { tradingCurrency: l.currency, prices } };
  };
}

test("Ende zu Ende: Fiscal liefert die meisten Titel, Rueckfall an Marketstack im selben Lauf, kein Titel geht verloren", async () => {
  await setup();
  const outA = await mkdtemp(join(tmpdir(), "eu-fd-a-")), outB = await mkdtemp(join(tmpdir(), "eu-fd-b-"));
  const privA = await mkdtemp(join(tmpdir(), "eu-fd-pa-")), privB = await mkdtemp(join(tmpdir(), "eu-fd-pb-"));
  try {
    const plan = planRefresh(base.catalog, NOW2), ids = plan.operations.map((o) => o.securityId);
    const only = ids[0], div = ids[1], nf = ids[2];
    // A: heutiges Verhalten (nur Marketstack).
    const msA = new Set(), a = await refreshPublication({ delistingNoticesPath: null, root: ROOT, baselineDir: fx.dir, out: outA, privateDir: join(privA, "run"), now: NOW2, apiKey: "test-key", reprobeKnownInvalid: true, fetchImpl: marketstack({ now: NOW2, counter: msA }), sleep: async () => {} });
    // B: Schalter an.
    const msB = new Set(), calls = [], cfg = conf({ marketstackOnly: { [only]: { reason: "CURRENCY_MISMATCH" } } });
    const b = await refreshPublication({ delistingNoticesPath: null, root: ROOT, baselineDir: fx.dir, out: outB, privateDir: join(privB, "run"), now: NOW2, apiKey: "test-key", reprobeKnownInvalid: true,
      fetchImpl: marketstack({ now: NOW2, counter: msB }), sleep: async () => {}, fiscalDaily: true, fiscalConfig: cfg, fiscalCall: fiscal({ now: NOW2, dividend: new Set([div]), notFound: new Set([nf]), calls }) });
    assert.equal(a.failure, null); assert.equal(b.failure, null);
    assert.equal(b.admitted, a.admitted, "gleich viele freigegebene Titel wie heute");
    assert.deepEqual(b.blocked.map((x) => x.securityId).sort(), a.blocked.map((x) => x.securityId).sort(), "dieselben Sperren wie heute");
    assert.equal(b.refreshed, a.refreshed, "gleich viele aktualisierte Titel");
    const fdRun = b.run.fiscalDaily;
    assert.equal(fdRun.planned, ids.length - 1);
    assert.equal(calls.length, ids.length - 1, "ein Fiscal-Aufruf je Fiscal-Titel");
    assert.equal(fdRun.credits, ids.length - 1);
    assert.deepEqual(fdRun.fallback, { FISCAL_NOT_FOUND: 1, FISCAL_OVERLAP_MISMATCH: 1 });
    assert.deepEqual([...msB].sort(), [only, div, nf].sort(), "Marketstack nur fuer den Rest");
    // Herkunft je Tag in der Provenance; Marketstack-Titel ohne closeSource; Schlusswerte gleich (gerundet).
    const man = JSON.parse(await readFile(join(outB, "manifest.json"), "utf8"));
    assert.equal(man.fiscalDaily.creditsByMonth[NOW2.slice(0, 7)], ids.length - 1);
    assert.equal(man.refresh.fiscalDaily.fiscal, ids.length - 3);
    const manA = JSON.parse(await readFile(join(outA, "manifest.json"), "utf8"));
    assert.equal(manA.fiscalDaily, undefined); assert.equal(manA.refresh.fiscalDaily, undefined);
    let withSource = 0;
    for (const id of ids) {
      const la = JSON.parse(await readFile(join(outA, "series-long", id + ".json"), "utf8")), lb = JSON.parse(await readFile(join(outB, "series-long", id + ".json"), "utf8"));
      const cs = lb.provenance.closeSource;
      if ([only, div, nf].includes(id)) { assert.equal(cs, undefined, id); assert.deepEqual(lb.points, la.points, id); continue; }
      if (lb.points.length === base.long.get(id).points.length) continue; // gehalten (wie in A)
      withSource++;
      const newDays = lb.points.slice(base.long.get(id).points.length).map((p) => p[0]);
      assert.deepEqual(cs.dates, newDays, id);
      assert.equal(cs.provider, "FISCAL_AI");
      lb.points.forEach((p, k) => assert.ok(Math.abs(p[1] - la.points[k][1]) <= 0.00011, id + " " + p[0])); // nur Rundung der 4. Stelle
      const sb = JSON.parse(await readFile(join(outB, "series", id + ".json"), "utf8"));
      assert.ok(sb.provenance.closeSource.dates.every((d) => sb.points.some((p) => p[0] === d)), "1Y-Fenster nur mit enthaltenen Tagen");
    }
    assert.ok(withSource > 100, "die meisten Titel ueber Fiscal");
    // Keine Fiscal-Antworten oder Kennungen in den oeffentlichen Dateien.
    for (const f of ["manifest.json", "catalog.json"]) assert.doesNotMatch(await readFile(join(outB, f), "utf8"), /rawResponseId|fiscal-daily-[0-9a-f]{16}|FIRECRAWL_API_KEY/);
  } finally { for (const d of [outA, outB, privA, privB]) await rm(d, { recursive: true, force: true }); }
});

test("Schalter AUS: --fiscalDaily true mit enabled=false ruft Fiscal nicht auf und schreibt dieselben Reihen wie heute", async () => {
  await setup();
  const outA = await mkdtemp(join(tmpdir(), "eu-fd-off-a-")), outB = await mkdtemp(join(tmpdir(), "eu-fd-off-b-"));
  const privA = await mkdtemp(join(tmpdir(), "eu-fd-off-pa-")), privB = await mkdtemp(join(tmpdir(), "eu-fd-off-pb-"));
  try {
    const calls = [], args = { delistingNoticesPath: null, root: ROOT, baselineDir: fx.dir, now: NOW2, apiKey: "test-key", reprobeKnownInvalid: true, sleep: async () => {} };
    await refreshPublication({ ...args, out: outA, privateDir: join(privA, "run"), fetchImpl: marketstack({ now: NOW2, counter: new Set() }) });
    await refreshPublication({ ...args, out: outB, privateDir: join(privB, "run"), fetchImpl: marketstack({ now: NOW2, counter: new Set() }), fiscalDaily: true, fiscalConfig: conf({ enabled: false }), fiscalCall: fiscal({ now: NOW2, calls }) });
    assert.equal(calls.length, 0);
    const list = (d) => readdirSync(d, { recursive: true }).filter((f) => f.endsWith(".json")).sort();
    assert.deepEqual(list(outB), list(outA));
    // Nachweis-Hashes tragen den Abrufzeitpunkt der (synthetischen) Antworten und unterscheiden sich zwischen zwei Laeufen;
    // verglichen werden Punkte, Segmente, Herkunftsbloecke und die Schluessel von Manifest und Refresh-Block.
    const J = (d, f) => JSON.parse(readFileSync(join(d, f), "utf8"));
    for (const f of list(outA).filter((x) => x.startsWith("series"))) {
      const a = J(outA, f), b = J(outB, f);
      assert.deepEqual([b.points, b.segments, Object.keys(b.provenance).sort(), b.provenance.fill ?? null, b.ohlc ?? null], [a.points, a.segments, Object.keys(a.provenance).sort(), a.provenance.fill ?? null, a.ohlc ?? null], f);
    }
    const ma = J(outA, "manifest.json"), mb = J(outB, "manifest.json");
    assert.deepEqual(Object.keys(mb).sort(), Object.keys(ma).sort()); assert.deepEqual(Object.keys(mb.refresh).sort(), Object.keys(ma.refresh).sort());
    assert.equal(mb.fiscalDaily, undefined);
  } finally { for (const d of [outA, outB, privA, privB]) await rm(d, { recursive: true, force: true }); }
});

test("Folgetag: Marketstack nach einem Fiscal-Tag mit Rundungsabweichung haelt den Titel nicht an (Toleranz 0,5 %)", async () => {
  await setup();
  const o1 = await outDir("eu-fd-d1-"), o2 = await outDir("eu-fd-d2-"), out1 = o1.dir, out2 = o2.dir;
  const p1 = await mkdtemp(join(tmpdir(), "eu-fd-p1-")), p2 = await mkdtemp(join(tmpdir(), "eu-fd-p2-"));
  try {
    const args = { delistingNoticesPath: null, root: ROOT, apiKey: "test-key", reprobeKnownInvalid: true, sleep: async () => {} };
    await refreshPublication({ ...args, baselineDir: fx.dir, out: out1, privateDir: join(p1, "run"), now: NOW2, fetchImpl: marketstack({ now: NOW2, counter: new Set() }), fiscalDaily: true, fiscalConfig: conf(), fiscalCall: fiscal({ now: NOW2, calls: [] }) });
    const b1 = await loadBaseline(ROOT, out1), day2 = new Date(Date.parse(NOW2) + 5 * 86400000).toISOString(); // naechste gemeinsame Sitzung nach den Feiertagen
    const id = b1.catalog.securities.find((s) => b1.long.get(s.securityId).provenance?.closeSource?.dates?.includes(s.listings[0].discoverChart.lastDate) && s.listings[0].discoverPublication?.status === "ADMITTED").securityId;
    for (const s of b1.catalog.securities) lastClose.set(s.securityId, b1.series.get(s.securityId).points.at(-1));
    const r = await refreshPublication({ ...args, root: ROOT, baselineDir: out1, out: out2, privateDir: join(p2, "run"), now: day2, fetchImpl: marketstack({ now: day2, counter: new Set(), overlapFactor: new Map([[id, 1.002]]) }) });
    assert.deepEqual(r.held.filter((h) => h.securityId === id), [], "nicht gehalten");
    const after2 = JSON.parse(await readFile(join(out2, "series-long", id + ".json"), "utf8"));
    assert.ok(after2.points.at(-1)[0] > b1.long.get(id).points.at(-1)[0], "neuer Tag angehaengt");
    assert.deepEqual(after2.provenance.closeSource.dates, b1.long.get(id).provenance.closeSource.dates, "Marketstack-Tag ohne Fiscal-Herkunft");
  } finally { for (const d of [o1.root, o2.root, p1, p2]) await rm(d, { recursive: true, force: true }); for (const s of base.catalog.securities) lastClose.set(s.securityId, base.series.get(s.securityId).points.at(-1)); }
});
