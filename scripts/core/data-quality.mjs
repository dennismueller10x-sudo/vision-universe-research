/* =========================================================================
   VISION UNIVERSE — scripts/core/data-quality.mjs

   Datenqualitaet des Repository-Stands (core/data-quality.js).

     node scripts/core/data-quality.mjs            Bericht
     node scripts/core/data-quality.mjs --json     Bericht als JSON
     node scripts/core/data-quality.mjs --strict   Exit 2, wenn eine ERROR-Regel faellt
     node scripts/core/data-quality.mjs --out=PFAD Bericht zusaetzlich als Datei
     node scripts/core/data-quality.mjs --out=PFAD --previous=GESTERN.json
                                                   E8-Trend zum UTC-Vortag
     node scripts/core/data-quality.mjs --only=sf8 --sf8-dir=PFAD --sf8-activated --strict
                                                   nur die Supertrader-8-Regeln, gegen ein
                                                   Laufergebnis ausserhalb des Repositorys
                                                   (Tageslauf vor dem Commit, #973)
     ... --sf8-reference-dir=PFAD                  nur E2E-Test SF9: Preisreferenz fuer DQ-SF8-8
                                                   aus PFAD statt discover-series (nie produktiv)

   Liest nur committete Artefakte, ruft keinen Anbieter, schreibt nichts
   ins Repository. Laufzeit: einige Sekunden (alle Kursreihen werden
   gelesen - genau das ist der Punkt).
   ========================================================================= */
import { readFileSync, readdirSync, existsSync, writeFileSync, appendFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { args, makeLoader, REPO_ROOT, require } from "./lib.mjs";

import { equityRules } from "./equity-quality.mjs";
import { productRules } from "./product-quality.mjs";

const a = args();
const root = typeof a.root === "string" ? a.root : REPO_ROOT;
const DQ = require(join(REPO_ROOT, "core", "data-quality.js"));
const Identity = require(join(REPO_ROOT, "core", "identity.js"));
const TS = require(join(REPO_ROOT, "quant", "engines", "realtime", "trading-session.js"));
const calendar = JSON.parse(readFileSync(join(REPO_ROOT, "quant", "config", "market-calendar.json"), "utf8"));

const p = (rel) => join(root, rel);
const json = (rel) => JSON.parse(readFileSync(p(rel), "utf8"));
const maybe = (rel) => { try { return existsSync(p(rel)) ? json(rel) : null; } catch (e) { return null; } };
const dir = (rel, re) => existsSync(p(rel)) ? readdirSync(p(rel)).filter((n) => re.test(n)).sort() : [];

const now = a.now ? new Date(a.now) : new Date();
const lage = TS.resolve(now, { calendar });
const expected = lage.lastCompletedSession ? lage.lastCompletedSession.sessionDate : null;
const lag = (date, exp) => {
  if (!date || !exp) return null;
  if (date >= exp) return 0;
  let d = date, n = 0;
  while (d < exp && n < 60) { d = TS.nextTradingDay(d, { calendar }); if (!d) return null; n++; }
  return n;
};

const rules = [];
const only = typeof a.only === "string" ? a.only : null;
let dailySeries = null; // Tagesreihen fuer die PQ-Regeln (DQ-PQ-13), einmal gelesen
if (only !== "sf8") {
/* Identitaet */
const elig = maybe("quant/data/market/security-master/eligibility.json");
const decisions = elig ? elig.decisions : [];
const sources = { "eligibility.json": decisions, "tiingo-universe.json": (maybe("quant/config/tiingo-universe.json") || {}).securities };
for (const f of dir("quant/data/market/scale", /^universe-.*\.json$/)) sources["scale/" + f] = (maybe("quant/data/market/scale/" + f) || {}).securities;
rules.push(DQ.idConsistency(sources, Identity));
rules.push(DQ.universeDuplicates(decisions));
const instruments = [];
for (const f of dir("quant/data/universe/instruments", /\.json$/)) instruments.push(...((maybe("quant/data/universe/instruments/" + f) || {}).instruments || []));
rules.push(DQ.activeSymbolCollisions(instruments));

/* Kurse */
const SERIES = "quant/data/market/discover-series";
const LONG = "quant/data/market/discover-series-long";
const daily = dir(SERIES, /^ref_.*\.json$/).map((f) => maybe(SERIES + "/" + f)).filter(Boolean);
dailySeries = daily;
rules.push(DQ.seriesIntegrity(daily));
rules.push(DQ.seriesFreshness(daily, expected, lag, 2));
const successions = (maybe("quant/config/ticker-successions.json") || {}).successions || [];
rules.push(DQ.renamedWithoutSuccessor(daily, expected, lag, 2, Object.fromEntries(successions.map((x) => [x.from, true]))));
rules.push(DQ.implausibleJumps(daily, 0.6));
const pendingSuccession = (((maybe("quant/data/universe/cik-map.json") || {}).successionGuard || {}).pending || []);
rules.push(DQ.pendingIdentityJumps(daily, Object.fromEntries(pendingSuccession.map((x) => [String(x.ticker).toUpperCase(), true])), 0.25, 60));
const weekly = dir(LONG, /^ref_.*\.json$/).map((f) => maybe(LONG + "/" + f)).filter(Boolean);
const weeklyById = new Map(weekly.map((w) => [w.securityId, w]));
const pairs = [];
for (const s of daily) {
  const w = weeklyById.get(s.securityId);
  if (w) pairs.push({ securityId: s.securityId, daily: s, weekly: w });
}
rules.push(DQ.dailyWeeklyAgreement(pairs));
/* Eingefrorene Kursenden, Stamm <-> Reihe (core/listing-staleness.js). Nur Bericht, kein Ausschluss. */
const Staleness = require(join(REPO_ROOT, "core", "listing-staleness.js"));
const usMaster = maybe("quant/data/market/security-master/us-security-master.json");
if (usMaster) {
  const mIdx = Staleness.masterIndex(usMaster);
  rules.push(DQ.staleTails(daily, mIdx, Staleness, "daily"));
  rules.push(DQ.staleTails(weekly, mIdx, Staleness, "weekly"));
  rules.push(DQ.masterSeriesConsistency(daily, mIdx, Staleness, expected, lag, 2));
}
const byId = new Map(daily.map((s) => [s.securityId, s]));
const stockIndex = maybe("discover/data/stock-index/US_REAL.json");
const indexSymbols = stockIndex ? stockIndex.symbols : [];
const payloadFiles = dir("discover/data/stocks/US_REAL", /\.json$/).map((f) => f.replace(/\.json$/, ""));
const payloadPairs = [];
for (const t of indexSymbols) {
  let id; try { id = Identity.securityIdForTicker(t); } catch (e) { continue; }
  const s = byId.get(id), pl = s && maybe("discover/data/stocks/US_REAL/" + t + ".json");
  if (s && pl) payloadPairs.push({ ticker: t, series: s, payload: pl });
}
rules.push(DQ.payloadMatchesSeries(payloadPairs));

/* Produkte */
rules.push(DQ.payloadIndexParity(indexSymbols, payloadFiles));
const refs = [];
const signals = maybe("supertrader/data/signals.json");
if (signals) {
  const seen = new Set();
  const walk = (x, owner) => {
    if (Array.isArray(x)) return x.forEach((y) => walk(y, owner));
    if (!x || typeof x !== "object") return;
    if (x.chart && typeof x.chart.weeklyPath === "string" && !seen.has(x.chart.weeklyPath)) { seen.add(x.chart.weeklyPath); refs.push({ owner: "supertrader/signals.json", path: x.chart.weeklyPath }); }
    for (const v of Object.values(x)) if (v && typeof v === "object") walk(v, owner);
  };
  walk(signals, "supertrader");
  /* Jede Karte verlinkt auf /supertrader/stock/<SYM>/ (supertrader.js#stockUrl). */
  const syms = new Set(Object.keys(signals.bySymbol || {}));
  const sammle = (x) => { if (Array.isArray(x)) x.forEach(sammle); else if (x && typeof x === "object") { if (typeof x.symbol === "string") syms.add(x.symbol); Object.values(x).forEach((v) => v && typeof v === "object" && sammle(v)); } };
  sammle(signals.partialChecks);
  for (const t of syms) refs.push({ owner: "supertrader-karte", path: "/supertrader/stock/" + t + "/index.html" });
}
for (const t of indexSymbols.slice(0)) {
  const pl = maybe("discover/data/stocks/US_REAL/" + t + ".json");
  if (pl && pl.priceSeries && typeof pl.priceSeries.path === "string") refs.push({ owner: "discover/" + t, path: pl.priceSeries.path });
}
rules.push(DQ.referencedPathsExist(refs, (path) => existsSync(p(path.replace(/^\//, "")))));
const ixIndex = maybe("quant/data/market/index-membership/index.json");
const indexes = ixIndex ? ixIndex.indexes.map((i) => maybe("quant/data/market/index-membership/" + i.indexId + ".json")).filter(Boolean) : [];
rules.push(DQ.indexMembersResolve(indexes, Object.fromEntries(decisions.map((d) => [d.securityId, d]))));

/* Technical (technical/data, Erzeuger pipeline-daily.yml, Teil technical-world) */
const twMeta = maybe("technical/data/meta.json");
const twArt = maybe("technical/data/screener-v1.json");
const twSummary = maybe("quant/data/product/technical-signals-v1/summary.json");
rules.push(DQ.technicalFreshness(twMeta, twSummary && twSummary.generatedAt, expected, lag, 2));
if (twArt && twArt.cols) {
  const TQ = require(join(REPO_ROOT, "quant", "engines", "technical", "technical-query.js"));
  rules.push(DQ.technicalEmptyFields(twArt.cols, TQ.FIELDS.filter((f) => f.tfs.indexOf("1D") >= 0).map((f) => f.id)));
  const c = twArt.cols, twPairs = [];
  for (let i = 0; i < c.s.length; i++) {
    let id; try { id = Identity.securityIdForTicker(c.s[i]); } catch (e) { continue; }
    const s = byId.get(id), pt = s && s.points ? s.points.find((x) => x[0] === c.asOf[i]) : null;
    if (pt) twPairs.push({ ticker: c.s[i], date: c.asOf[i], close: c.close[i], seriesClose: pt[1] });
  }
  rules.push(DQ.technicalCloseParity(twPairs));
  const SIG = "quant/data/product/technical-signals-v1";
  const matTickers = [], mtfVersions = new Set(), frozenByTicker = {}, wickByTicker = {}, fresh = new Map(c.s.map((t, i) => [t, c.fresh[i] === true]));
  for (const f of dir(SIG, /^[A-Z0-9_-]{2}\.json\.gz$/)) {
    try {
      const inst = JSON.parse(gunzipSync(readFileSync(p(SIG + "/" + f))).toString("utf8")).instruments || {};
      matTickers.push(...Object.keys(inst));
      for (const v of Object.values(inst)) { const m = v && v.bundle && v.bundle.multiTimeframe; if (m && m.version) mtfVersions.add(m.version); }
      for (const [tk, v] of Object.entries(inst)) {
        const b = v && v.bars, tail = b && b.timestamps ? Staleness.tailRun(b.timestamps.map((d, i) => [d, b.close[i]])) : null;
        frozenByTicker[tk] = tail && tail.run >= Staleness.DEFAULTS.dailyMinRun ? tail.since : null;
        /* DQ-TW-8: tiefstes Tagestief der letzten 252 Bars unter der Haelfte von min(Eroeffnung, Schluss) */
        if (b && b.low && fresh.get(tk)) {
          let j = Math.max(0, b.low.length - 252);
          for (let m = j; m < b.low.length; m++) if (b.low[m] < b.low[j]) j = m;
          if (b.low[j] < 0.5 * Math.min(b.open[j], b.close[j])) wickByTicker[tk] = { date: String(b.timestamps[j]).slice(0, 10), low: b.low[j], open: b.open[j], close: b.close[j] };
        }
      }
    } catch (e) { /* defekte Scherbe zeigt DQ-TW-4 */ }
  }
  rules.push(DQ.technicalCoverage(matTickers, c.s, twMeta && twMeta.skipped));
  const MTF = require(join(REPO_ROOT, "quant", "engines", "technical", "multi-timeframe.js"));
  rules.push(DQ.technicalTimeframeFields(c, Object.fromEntries([...MTF.FIELDS_1_1.map((k) => [k, "technical-mtf-1.1.0"]), ...MTF.FIELDS_1_2.map((k) => [k, "technical-mtf-1.2.0"])]), [...mtfVersions]));
  const Row = require(join(REPO_ROOT, "quant", "engines", "technical", "screen-row.js"));
  const staleFields = Row.STALE_DAY_FIELDS.concat(...Row.STALE_EVENT_FIELDS.concat(Row.STALE_TF_FIELDS).map((k) => [k, k + "@1W", k + "@1M"]));
  const analytic = TQ.FIELDS.filter((f) => f.group !== "Kurs" && f.group !== "Datenqualität").map((f) => f.id);
  rules.push(DQ.technicalStaleEvents(c, staleFields, [...analytic.flatMap((k) => [k, k + "@1W", k + "@1M"]), "formations"], frozenByTicker));
  const Contract = require(join(REPO_ROOT, "quant", "engines", "technical", "screener-contract.js"));
  rules.push(DQ.technicalContract(Contract.check(twArt, twMeta, maybe("technical/data/index-v1.json"), maybe("technical/data/spark-v1.json"))));
  /* DQ-TW-8: vollstaendige Treffer der Vorlagen, die distLow52w pruefen (technical/engine/templates.js, AP8) */
  const tplPath = join(REPO_ROOT, "technical", "engine", "templates.js"), fullHits = [];
  if (existsSync(tplPath)) {
    const TPL = require(tplPath), ds = TQ.createDataset(twArt);
    for (const t of TPL.list().filter((x) => JSON.stringify(x.criteria).indexOf('"distLow52w"') >= 0)) {
      for (const h of TPL.evaluate(ds, t).full) fullHits.push({ template: t.id, ticker: c.s[h.i] });
    }
  }
  rules.push(DQ.technicalTemplateWickLows(fullHits, wickByTicker));
}

}

/* Supertrader 8.0 Research-Kandidaten (Registry supertrader-sf8-candidates, DQ-SF8-1..8).
   Aktivierungszustand aus der Registry; --sf8-activated prueft ein Laufergebnis
   so, als waere die Datenart freigegeben (Tageslauf vor dem Commit). */
{
  const SF8 = "supertrader/data/sf-candidates";
  const registry = JSON.parse(readFileSync(join(REPO_ROOT, "core", "registry", "domains.json"), "utf8"));
  const domain = registry.domains.find((d) => d.id === "supertrader-sf8-candidates") || null;
  const activation = a["sf8-activated"] ? null : (domain && domain.activation ? domain.activation.state : null);
  const base = typeof a["sf8-dir"] === "string" ? a["sf8-dir"] : p(SF8);
  const bundle = { activation, summary: null, index: null, strategies: {}, tickers: {}, recordsPresent: existsSync(join(base, "records")), files: [], unreadable: [] };
  const readPart = (rel) => {
    const f = join(base, rel);
    if (!existsSync(f)) return null;
    bundle.files.push({ path: SF8 + "/" + rel, bytes: statSync(f).size });
    try { return JSON.parse(readFileSync(f, "utf8")); } catch (e) { bundle.unreadable.push(SF8 + "/" + rel); return null; }
  };
  bundle.summary = readPart("summary.json");
  bundle.index = readPart("index.json");
  for (const n of (existsSync(join(base, "strategy")) ? readdirSync(join(base, "strategy")).sort() : [])) {
    const m = n.match(/^(C\d{2})\.json$/); const v = readPart("strategy/" + n);  // jede Cxx-Datei, auch C14: DQ-SF8-6 meldet sie
    if (m) bundle.strategies[m[1]] = v; else bundle.unreadable.push(SF8 + "/strategy/" + n + " (unerwartete Datei)");
  }
  for (const n of (existsSync(join(base, "ticker")) ? readdirSync(join(base, "ticker")).sort() : [])) {
    const m = n.match(/^([A-Z0-9_]+)\.json$/); const v = readPart("ticker/" + n);
    if (m) bundle.tickers[m[1]] = v; else bundle.unreadable.push(SF8 + "/ticker/" + n + " (unerwartete Datei)");
  }
  for (const n of (existsSync(base) ? readdirSync(base).sort() : [])) {
    if (!["summary.json", "index.json", "strategy", "ticker", "records"].includes(n)) bundle.unreadable.push(SF8 + "/" + n + " (unerwartete Datei)");
  }
  const PublishedClose = require(join(REPO_ROOT, "quant", "engines", "published-close.js"));
  /* --sf8-reference-dir=PFAD: NUR fuer den E2E-Test SF9 (scripts/supertrader/tests/sf-sf9-e2e.test.mjs), nie in einem
     Produktionsworkflow. Der Test rechnet auf einem verankerten Stand und legt dafuer gekuerzte Kopien der veroeffentlichten
     Reihen in sein Temp-Verzeichnis; sonst stoppt DQ-SF8-8 ihn im Halbstand zwischen Kurs-Commit und Materialisierung
     (02.12.2026). Die Regel bleibt unveraendert; ohne die Option liest sie wie bisher die committete Reihe. */
  const refDir = typeof a["sf8-reference-dir"] === "string" ? a["sf8-reference-dir"] : null;
  const sf8ReferenceOf = refDir
    ? (id) => { try { return JSON.parse(readFileSync(join(refDir, id + ".json"), "utf8")); } catch (e) { return null; } }
    : (id) => maybe("quant/data/market/discover-series/" + id + ".json");
  rules.push(...DQ.sf8Rules(bundle, {
    expectedSession: expected, lagFn: lag, maxLag: 2, Identity, PublishedClose,
    referenceOf: sf8ReferenceOf
  }));
}

/* SEC-Fundamentaldaten (quant/data/sec/consumer, Erzeuger update-sec-fundamentals.yml) */
if (only !== "sf8") {
const SEC = "quant/data/sec/consumer";
const secBundles = dir(SEC, /^CIK\d+\.json$/).map((f) => {
  const b = maybe(SEC + "/" + f);
  return b && { cik: b.cik, tickers: b.tickers, annual: b.annual, quarterly: b.quarterly, ttm: b.ttm, quality: b.quality };
}).filter(Boolean);
rules.push(DQ.secFiscalYearLabels(secBundles));
rules.push(DQ.secFuturePeriods(secBundles));
rules.push(DQ.secRefusals(secBundles));
rules.push(DQ.secRevenueIdentity(secBundles, 0.01));
rules.push(DQ.secNegativeRevenue(secBundles));
}

let equity = null;
if (only !== "sf8") {
  equity = await equityRules({ load: makeLoader({ root }), now, expected });
  rules.push(...equity.rules);
  rules.push(...productRules({ root, now, series: dailySeries }));
}
const report = Object.assign(DQ.summarize(rules), { checkedAt: now.toISOString(), expectedSession: expected });

if (equity) report.missingEquityArtifacts = equity.missingArtifacts;
const EquityQuality = require(join(REPO_ROOT, "core/equity-quality.js"));
const previous = typeof a.previous === "string" ? JSON.parse(readFileSync(a.previous, "utf8")) : null;
EquityQuality.withTrend(report, previous);

if (a.json) console.log(JSON.stringify(report, null, 2));
else {
  console.log(`VISION UNIVERSE DATA QUALITY  ${report.overall}  (Sitzung ${expected}, ${report.checkedAt})\n`);
  for (const r of rules) {
    console.log(`${r.status === "PASS" ? "PASS" : r.severity.padEnd(5)}  ${r.id.padEnd(9)} ${r.title}  [${r.failed}/${r.checked}]`);
    if (r.status !== "PASS") for (const s of r.samples.slice(0, 8)) console.log("         - " + s);
    if (r.note && r.status !== "PASS") console.log("         " + r.note);
  }
}
if (typeof a.out === "string") writeFileSync(a.out, JSON.stringify(report, null, 2) + "\n");
if (process.env.GITHUB_STEP_SUMMARY) {
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, [`### Vision Universe Data Quality · ${report.overall}`, "",
    "| Regel | Schwere | Ergebnis | Fehler/geprueft | Beispiele |", "|---|---|---|---|---|",
    ...rules.map((r) => `| ${r.id} ${r.title} | ${r.severity} | ${r.status} | ${r.failed}/${r.checked} | ${r.samples.slice(0, 3).join("; ").replace(/\|/g, "/")} |`), ""].join("\n"));
}
if (a.strict && report.overall === "FAIL") process.exit(2);
