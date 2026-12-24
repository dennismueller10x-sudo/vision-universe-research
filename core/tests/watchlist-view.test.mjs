/* Core · Watchlist: gemeinsame Uebersicht (scripts/watchlist/build-summary.mjs) und Zeilenansicht (core/watchlist-view.js).
   Gegen den echten Bestand und gegen kleine Fixtures fuer die Grenzfaelle: fehlende/gesperrte Daten, Delisting,
   mehrere Listings, Waehrungskonflikt, veraltete Staende, Ereignisse. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, cpSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { buildSummary, writeSummary, splitSummary, SCHEMA, SHARD_BUDGET } from "../../scripts/watchlist/build-summary.mjs";
import { collectEvidence, buildShards } from "../../scripts/core/stock-availability.mjs";

const require = createRequire(import.meta.url);
const W = require("../watchlist-view.js");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const AFTER_RUN = new Date("2026-10-24T12:00:00Z");   // Tag nach dem Datenlauf zum 23.10.

const real = buildSummary(ROOT, { now: AFTER_RUN }).doc;
const ix = W.index(real);
/* Der echte Bestand wandert mit jedem Datenlauf; feste Daten (AFTER_RUN) gelten nur fuer die Fixtures unten.
   Fuer den echten Bestand: eine Stunde nach dem juengsten Lauf von Kurs, Technik und Quant. */
const REAL_NOW = new Date(Math.max(...["price", "technical", "quant"].map(k => Date.parse(real.sources[k].generatedAt))) + 3600e3);
const HOUR = 3600e3;
const byTicker = t => { const c = real.cols; const k = c.s.findIndex((s, i) => s === t && c.act[i] === 1); return c.i[k]; };

test("Uebersicht aus dem echten Bestand: Schema, Abdeckung, kein Gesamtscore", () => {
  assert.equal(real.schemaVersion, SCHEMA);
  assert.ok(real.count > 7000 && real.cols.i.length === real.count);
  assert.equal(new Set(real.cols.i).size, real.count, "instrumentId eindeutig");
  assert.equal(real.sources.quant.publication.compositeAllowed, false);
  assert.equal(real.sources.quant.publication.rankingAllowed, false);
  for (const f of real.fields) assert.ok(!/composite|rank|quantScore/i.test(f), "kein Gesamtscore- oder Rangfeld: " + f);
  assert.ok(Object.values(real.sources.supertrader.strategies).every(s => s.released === (s.mode === "LIVE" && s.level === "CRITERIA_MET" && s.presentation !== "RESEARCH")));
});

test("NVDA: Kurs, Faktoren mit Stufe, Gesamtscore zurueckgehalten, Supertrader nicht freigegeben", () => {
  const v = W.view(ix, { instrumentId: byTicker("NVDA"), ticker: "NVDA" }, REAL_NOW);
  assert.equal(v.identity.state, "AVAILABLE");
  assert.deepEqual([v.exchange, v.currency], ["NASDAQ", "USD"]);
  assert.equal(v.price.state, "AVAILABLE");
  assert.equal(v.price.currency, "USD");
  assert.ok(v.price.close > 0 && /^\d{4}-\d{2}-\d{2}$/.test(v.price.date));
  assert.equal(v.quant.composite.state, "WITHHELD");
  assert.equal(v.quant.factors.length, 7);
  assert.equal(v.quant.factors.find(f => f.id === "revisions").state, "UNAVAILABLE", "Revisionen sind extern gesperrt");
  assert.ok(v.quant.factors.filter(f => f.state === "AVAILABLE").every(f => typeof f.score === "number" && f.band));
  assert.ok(v.links.some(l => l.href === "/quant/#/aktie/NVDA"));
});

/* Eingefrorenes Fixture statt Echtbestand: ob ein bestimmter Titel heute ein Setup hat, wandert mit jedem Datenlauf. */
test("Supertrader: Zustaende nur als Forschung, solange keine Strategie freigegeben ist", t => {
  const strategies = [{ strategy_id: "S_RES", strategy_name: "Forschung", mode: "LIVE", evidence: { level: "IN_REVIEW", presentation: "RESEARCH" } }];
  const signals = { ACME: [{ strategyId: "S_RES", state: "SETUP" }], ACX: [{ strategyId: "S_RES", state: "ACTIVE" }] };
  const { doc } = buildSummary(fixtureRoot(t, { strategies, signals }), { now: AFTER_RUN });
  assert.ok(!Object.values(doc.sources.supertrader.strategies).some(s => s.released), "keine Strategie freigegeben");
  const x = W.index(doc);
  const v = W.view(x, { instrumentId: "vu_aaaaaa000001" }, AFTER_RUN);
  assert.equal(v.supertrader.status, "RESEARCH_ONLY");
  assert.match(v.supertrader.label, /Forschung/);
  assert.ok(v.supertrader.entries.length > 0 && v.supertrader.entries.every(e => !e.released));
  const agg = W.aggregate(doc.cols.i.map(id => W.view(x, { instrumentId: id }, AFTER_RUN)));
  assert.equal(agg.validSupertrader, 0, "keine Eignung ohne Freigabe");
  assert.equal(agg.researchSupertrader, 2);
});

test("Supertrader im Echtbestand: ohne Freigabe nie eine Eignung (Regel, nicht Titel)", () => {
  const released = Object.values(real.sources.supertrader.strategies).filter(s => s.released);
  const all = real.cols.i.map(id => W.view(ix, { instrumentId: id }, REAL_NOW));
  const agg = W.aggregate(all);
  if (!released.length) assert.equal(agg.validSupertrader, 0, "keine Eignung ohne Freigabe");
  assert.ok(agg.newHighs >= 0 && agg.total === all.length);
});

test("Veraltete Daten werden ausgewiesen und nicht mitgezaehlt", () => {
  const later = new Date(REAL_NOW.getTime() + 7 * 24 * HOUR);   // eine Woche spaeter, kein neuer Lauf
  const ids = real.cols.i.filter((id, k) => real.cols.h52[k] === true && real.cols.tf[k] === 1).slice(0, 3);
  assert.ok(ids.length, "Bestand hat neue Hochs");
  const fresh = ids.map(id => W.view(ix, { instrumentId: id }, REAL_NOW)), old = ids.map(id => W.view(ix, { instrumentId: id }, later));
  assert.ok(fresh.every(v => v.high52.signal === "NEW_HIGH"));
  assert.ok(old.every(v => v.high52.state === "STALE" && !v.high52.signal));
  assert.ok(old.every(v => v.price.state === "STALE" && v.price.close > 0), "Kurs bleibt sichtbar, aber als veraltet markiert");
  assert.equal(W.aggregate(old).newHighs, 0);
  assert.equal(W.aggregate(old).stale, ids.length);
  // Ein Tag Verzug ist "verzoegert", noch nicht veraltet.
  // Gemessen an einem Titel, dessen Kurs auf dem Quellstand liegt: europaeische Titel koennen einen Tag aelter sein.
  const s1 = real.calendar.sessions.find(s => s > real.sources.price.asOf);   // erste Sitzung nach dem Kursstand
  const amStand = real.cols.i.find(id => W.view(ix, { instrumentId: id }, REAL_NOW).price.date === real.sources.price.asOf);
  assert.ok(amStand, "ein Titel liegt auf dem Kursstand");
  assert.equal(W.view(ix, { instrumentId: amStand }, new Date(Date.parse(s1 + "T00:00:00Z") + 31 * HOUR)).price.freshness.state, "WARN");
});

test("Zwei Listings desselben Tickers: Daten nur am aktiven Listing (BGC)", () => {
  const rows = real.cols.i.map((id, k) => k).filter(k => real.cols.s[k] === "BGC");
  if (rows.length < 2) return;
  const views = rows.map(k => W.view(ix, { instrumentId: real.cols.i[k] }, REAL_NOW));
  const act = views.filter(v => v.identity.listing === "ACTIVE"), inact = views.filter(v => v.identity.listing === "INACTIVE");
  assert.equal(act.length, 1);
  assert.ok(inact.every(v => v.price.state === "UNAVAILABLE" && v.price.reason === "LISTING_INACTIVE"));
});

test("Unbekannte Kennung und Tickerwechsel", () => {
  const v = W.view(ix, { instrumentId: "vu_ffffffffffffff", ticker: "OLD" }, REAL_NOW);
  assert.equal(v.identity.state, "UNAVAILABLE");
  assert.equal(v.price.reason, "NOT_IN_UNIVERSE");
  const t = W.view(ix, { instrumentId: byTicker("NVDA"), ticker: "NVDX" }, REAL_NOW);
  assert.equal(t.identity.tickerChanged, true);
});

test("Suche und Uebernahme alter Browser-Watchlists aufloesen nur aktive, eindeutige Listings", () => {
  assert.equal(ix.search("NVDA", 3)[0].ticker, "NVDA");
  assert.ok(ix.search("nvidia", 5).some(r => r.ticker === "NVDA"));
  assert.equal(ix.resolveTicker("NVDA"), byTicker("NVDA"));
  assert.equal(ix.resolveTicker("DOESNOTEXIST"), null);
});

/* ------------------------------------------------------------- Fixtures */
function fixtureRoot(t, { strategies, signals, priceCurrency = "USD", withTechnical = true, screening = null } = {}) {
  const root = mkdtempSync(join(tmpdir(), "vu-wl-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const w = (rel, data, gz) => { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, gz ? gzipSync(JSON.stringify(data)) : JSON.stringify(data)); };
  cpSync(join(ROOT, "core/registry/domains.json"), join(root, "core/registry/domains.json"));
  cpSync(join(ROOT, "quant/config/market-calendar.json"), join(root, "quant/config/market-calendar.json"));
  w("quant/data/universe/master-manifest.json", { asOf: "2026-10-23", generatedAt: "2026-10-23T05:00:00Z", shards: { index: [{ shard: "AC" }, { shard: "DL" }] } });
  const inst = (id, sym, extra) => ({ instrumentId: id, symbol: sym, companyName: sym + " Inc.", exchange: "NYSE", currency: "USD", active: true,
    delistedAt: null, productEligibility: "ELIGIBLE", masterMemberId: "ref_" + sym, ...extra });
  w("quant/data/universe/instruments/AC.json", { instruments: [inst("vu_aaaaaa000001", "ACME"), inst("vu_aaaaaa000002", "ACX")] });
  w("quant/data/universe/instruments/DL.json", { instruments: [inst("vu_dddddd000001", "DLST", { active: false, delistedAt: "2026-05-01" })] });
  w("quant/data/product/universe-list-v1.json.gz", { entries: [{ s: "ACME", c: 10, d: "2026-10-23", u: "USD" }, { s: "ACX", c: 5, d: "2026-10-23", u: priceCurrency },
    { s: "DLST", c: 3, d: "2026-04-30", u: "USD" }] }, true);
  if (withTechnical) w("technical/data/screener-v1.json", { schemaVersion: "vu-technical-screener-1.0.0", asOf: "2026-10-23", generatedFrom: "2026-10-24T02:00:00Z",
    cols: { s: ["ACME", "ACX"], sid: ["ref_ACME", "ref_ACX"], asOf: ["2026-10-23", "2026-10-23"], fresh: [true, true], newHigh52w: [true, false],
      "newHigh52w@1W": [true, true], "newHigh52w@1M": [true, false], distHigh52w: [0, -0.03], relVol: [2.4, 0.9], volSpike: [true, false],
      rsi14: [70, 55], aboveSma200: [true, true], structure: ["BULLISH", "RANGE"] } });
  w("supertrader/data/registry-core.json", { lifecycle: { labels: { SETUP: "Einstieg vorbereitet" } }, strategies: strategies || [
    { strategy_id: "S_OK", strategy_name: "Freigegeben", mode: "LIVE", evidence: { level: "CRITERIA_MET", presentation: "CURRENT", version: "1.0.0" } },
    { strategy_id: "S_RES", strategy_name: "Forschung", mode: "LIVE", evidence: { level: "IN_REVIEW", presentation: "RESEARCH" } }] });
  w("supertrader/data/signals-core.json", { asOf: "2026-10-23", bySymbol: signals || { ACME: [{ strategyId: "S_OK", id: "S_OK:ACME:2026-10-22:v1.0.0", state: "SETUP" }], ACX: [{ strategyId: "S_RES", state: "ACTIVE" }, { strategyId: "S_OK", state: "CLOSED" }] } });
  if (screening) w("quant/data/product/factor-evidence-v1/screening.json.gz", screening, true);
  w("supertrader/data/build.json", { asOf: "2026-10-23", slices: { stock: ["ACME", "ACX"] } });
  return root;
}

test("Fixture: freigegebene Strategie, Forschung, Delisting, fehlende Quant-Quelle", t => {
  const { doc, report } = buildSummary(fixtureRoot(t), { now: AFTER_RUN });
  assert.ok(report.skipped.quant, "fehlende Quant-Quelle wird gemeldet, nicht ersetzt");
  const x = W.index(doc);
  const acme = W.view(x, { instrumentId: "vu_aaaaaa000001" }, AFTER_RUN), acx = W.view(x, { instrumentId: "vu_aaaaaa000002" }, AFTER_RUN);
  const dl = W.view(x, { instrumentId: "vu_dddddd000001" }, AFTER_RUN);
  assert.equal(acme.supertrader.status, "VALID_SIGNAL");
  assert.equal(acx.supertrader.status, "RESEARCH_ONLY", "aktive Modellposition einer Forschungsstrategie ist keine Eignung");
  assert.equal(acx.supertrader.entries.length, 1, "geschlossene Signale sind Geschichte");
  assert.equal(acme.quant.state, "UNAVAILABLE");
  assert.equal(acme.quant.reason, "SOURCE_MISSING");
  assert.equal(acme.high52.signal, "NEW_HIGH");
  assert.equal(acx.high52.signal, "NEAR_HIGH", "Annaeherung ist kein Hoch");
  assert.equal(acme.volume.signal, "SPIKE");
  assert.equal(dl.identity.listing, "INACTIVE");
  assert.equal(dl.price.state, "UNAVAILABLE");
  const agg = W.aggregate([acme, acx, dl]);
  assert.deepEqual([agg.validSupertrader, agg.newHighs, agg.nearHighs, agg.delisted, agg.volumeSpikes], [1, 1, 1, 1, 1]);
  assert.deepEqual(W.group([acme, acx, dl]).map(g => [g.id, g.items.length]), [["validSupertrader", 1], ["nearHigh", 1], ["attention", 1]]);
  assert.deepEqual(W.sort([dl, acx, acme], "relevance").map(v => v.ticker), ["ACME", "ACX", "DLST"]);
  assert.deepEqual(W.filter([acme, acx, dl], { filter: "nearHigh" }).map(v => v.ticker), ["ACME", "ACX"]);
  assert.deepEqual(W.filter([acme, acx, dl], { query: "acx" }).map(v => v.ticker), ["ACX"]);
});

test("Fixture: Waehrung passt nicht zum Listing -> kein Kurs; ohne Technikquelle kein 52W-Signal", t => {
  const { doc } = buildSummary(fixtureRoot(t, { priceCurrency: "EUR", withTechnical: false }), { now: AFTER_RUN });
  const v = W.view(W.index(doc), { instrumentId: "vu_aaaaaa000002" }, AFTER_RUN);
  assert.equal(v.price.state, "UNAVAILABLE");
  assert.equal(v.price.reason, "CURRENCY_MISMATCH");
  assert.equal(v.high52.reason, "SOURCE_MISSING");
});

const Ident = require("../identity.js");
const EVENT_SCHEMA = JSON.parse(readFileSync(join(ROOT, "core/contracts/events.schema.json"), "utf8"));
const kinds = evs => evs.map(e => e.type + ":" + e.subtype).sort();
const at = (doc, t) => doc.cols.s.indexOf(t);
/* Quant-Abschnitt fuer die Fixtures: Kopf aus dem echten Bestand, Werte je Titel von Hand ([score, Stufenindex]). */
function withQuant(doc, perTicker) {
  doc.sources.quant = { ...real.sources.quant, generatedAt: doc.generatedAt, asOf: "2026-10-23" };
  const band = id => doc.sources.quant.bands.findIndex(b => b.id === id);
  doc.cols.i.forEach((id, k) => {
    const p = perTicker[doc.cols.s[k]];
    doc.cols.q[k] = p ? doc.sources.quant.factorOrder.map(f => p.bands[f] ? [50, band(p.bands[f])] : null) : null;
    doc.cols.qdq[k] = p ? p.dq : null; doc.cols.qd[k] = p ? "2026-10-23" : null;
  });
  return doc;
}

test("Ereignisse: neues Hoch, Volumen, neue gueltige Eignung, Zustandswechsel - je Instrument einmal, idempotente eventId", t => {
  const before = buildSummary(fixtureRoot(t, { signals: { ACME: [{ strategyId: "S_RES", state: "SETUP" }] } }), { now: AFTER_RUN }).doc;
  const after = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  const k = at(before, "ACME");
  before.cols.h52[k] = false; before.cols.vs[k] = false; before.cols.dh[k] = -0.02;
  const evs = W.events(before, after, { now: AFTER_RUN });
  assert.deepEqual(kinds(evs.filter(e => e.ticker === "ACME")),
    ["PRICE_EVENT:NEW_52W_HIGH", "PRICE_EVENT:VOLUME_SPIKE", "SUPERTRADER_SIGNAL:STATE_CHANGED", "SUPERTRADER_SIGNAL:STATE_CHANGED", "SUPERTRADER_SIGNAL:VALID_SIGNAL"]);
  assert.ok(evs.every(e => e.schemaVersion === "vu-event-1.0.0" && /^ev_[0-9a-f]{16}$/.test(e.eventId) && e.asOf && e.source.ruleVersion === W.RULE_VERSION));
  assert.ok(evs.every(e => e.securityId === Ident.securityIdForTicker(e.ticker)), "securityId nur ueber core/identity.js");
  const st = evs.filter(e => e.subtype === "STATE_CHANGED").map(e => [e.evidence.strategyId, e.evidence.stateBefore, e.evidence.state, e.evidence.presentation]).sort();
  assert.deepEqual(st, [["S_OK", null, "SETUP", "RELEASED"], ["S_RES", "SETUP", null, "RESEARCH"]], "Forschung gekennzeichnet, keine Eignung");
  assert.equal(new Set(evs.map(e => e.eventId)).size, evs.length, "keine doppelte eventId");
  assert.deepEqual(W.events(before, after, { now: AFTER_RUN }), evs, "deterministisch");
  const later = W.events(before, after, { now: new Date(AFTER_RUN.getTime() + 3600e3), nowBefore: AFTER_RUN });
  assert.deepEqual(later.map(e => e.eventId), evs.map(e => e.eventId), "eventId haengt nicht an der Laufzeit");
  assert.deepEqual(W.events(after, after, { now: AFTER_RUN }), [], "kein Ereignis ohne Aenderung");
  assert.deepEqual(W.events(before, after).map(e => e.occurredAt), evs.map(() => AFTER_RUN.toISOString()), "ohne now: Zeitpunkt der neueren Uebersicht");
});

test("Ereignisse: alle Arten der Regel - Quant, Technik, Supertrader-Ende, Datenstand", t => {
  const before = withQuant(buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc,
    { ACME: { bands: { momentum: "WEAK", value: "STRONG", quality: "NEUTRAL" }, dq: "PASS" } });
  const after = withQuant(buildSummary(fixtureRoot(t, { signals: { ACME: [{ strategyId: "S_OK", state: "CLOSED" }], ACX: [{ strategyId: "S_RES", state: "ACTIVE" }] } }), { now: AFTER_RUN }).doc,
    { ACME: { bands: { momentum: "STRONG", value: "VERY_WEAK", quality: "STRONG" }, dq: "WARNING" } });
  const a = at(before, "ACME"), x = at(before, "ACX");
  before.cols.st[a] = "RANGE"; before.cols.a200[a] = false;               // -> BULLISH, ueber SMA200
  after.cols.a200[x] = false;                                             // ACX faellt unter SMA200
  after.cols.sts[x] = null;                                               // ACX: Supertrader-Abschnitt ohne Abdeckung
  before.sources.price.asOf = "2026-10-14";                               // neuer Kursstand, vorher veraltet
  before.calendar = { ...before.calendar, after: "2026-10-14",             // Kalender reicht vor den alten Stand zurueck
    sessions: ["2026-10-15", "2026-10-16", "2026-10-19", "2026-10-20", "2026-10-21", "2026-10-22", "2026-10-23", ...before.calendar.sessions.filter(d => d > "2026-10-23")] };
  const evs = W.events(before, after, { now: AFTER_RUN });
  assert.deepEqual(kinds(evs.filter(e => e.ticker === "ACME")), ["QUANT_CHANGE:DATA_QUALITY_CHANGED", "QUANT_CHANGE:FACTOR_BAND_DOWN", "QUANT_CHANGE:FACTOR_BAND_UP",
    "SUPERTRADER_SIGNAL:STATE_CHANGED", "SUPERTRADER_SIGNAL:VALID_SIGNAL_ENDED", "TECHNICAL_CHANGE:SMA200_CROSS_UP", "TECHNICAL_CHANGE:TREND_STRUCTURE_CHANGED"]);
  assert.ok(!evs.some(e => e.ticker === "ACME" && e.evidence.factor === "quality"), "eine Stufe ist kein deutlicher Wechsel");
  assert.deepEqual(kinds(evs.filter(e => e.ticker === "ACX")), ["DATA_STATE_CHANGE:SECTION_STATE_CHANGED", "TECHNICAL_CHANGE:SMA200_CROSS_DOWN"]);
  const sec = evs.find(e => e.subtype === "SECTION_STATE_CHANGED");
  assert.deepEqual([sec.evidence.section, sec.evidence.stateBefore, sec.evidence.state, sec.evidence.reason, sec.severity], ["supertrader", "AVAILABLE", "UNAVAILABLE", "NOT_COVERED", "NOTABLE"]);
  const src = evs.filter(e => e.instrumentId === null);
  assert.deepEqual(kinds(src), ["DATA_STATE_CHANGE:SOURCE_STATE_CHANGED", "DATA_STATE_CHANGE:SOURCE_UPDATED"]);
  assert.ok(src.every(e => e.evidence.source === "price" && e.securityId === null && e.source.domain === "eodPrices"));
  assert.ok(!evs.some(e => e.instrumentId && e.evidence.section === "price"), "Quellwechsel ersetzt tausend Abschnittsereignisse");

  // Zusammen mit dem Test davor ist jede Unterart des Vertrags belegt.
  const first = buildSummary(fixtureRoot(t, { signals: { ACME: [] } }), { now: AFTER_RUN }).doc;
  const covered = new Set(kinds(evs.concat(W.events(first, buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc))));
  const k0 = at(first, "ACME"); first.cols.h52[k0] = false; first.cols.vs[k0] = false;
  for (const e of W.events(first, buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc)) covered.add(e.type + ":" + e.subtype);
  // Kursbewegung ab 5 % (PRICE_MOVE, 1.2.0): ACME +6 %, ACX -7,5 % am neuen Schlusstag
  const mvBefore = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc, mvAfter = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  const [ma, mx] = [at(mvAfter, "ACME"), at(mvAfter, "ACX")], day = mvAfter.cols.cd[ma];
  mvBefore.cols.cd[at(mvBefore, "ACME")] = mvBefore.cols.cd[at(mvBefore, "ACX")] = "2026-10-01";
  Object.assign(mvAfter.cols.d1, { [ma]: 0.06, [mx]: -0.075 }); Object.assign(mvAfter.cols.dp, { [ma]: "2026-10-01", [mx]: "2026-10-01" });
  const moves = W.events(mvBefore, mvAfter, { now: AFTER_RUN }).filter(e => e.type === "PRICE_MOVE");
  for (const e of moves) covered.add(e.type + ":" + e.subtype);
  assert.deepEqual(moves.map(e => [e.ticker, e.subtype, e.evidence.change, e.evidence.previousDate, e.asOf]),
    [["ACME", "DAILY_UP_5", 0.06, "2026-10-01", day], ["ACX", "DAILY_DOWN_5", -0.075, "2026-10-01", day]].sort((x, y) => moves.findIndex(m => m.ticker === x[0]) - moves.findIndex(m => m.ticker === y[0])));
  assert.ok(moves.every(e => e.evidence.threshold === 0.05 && e.severity === "NOTABLE" && e.source.ruleVersion === W.RULE_VERSION));
  // Gegenproben: 4,9 % bleibt still; derselbe Schlusstag ergibt kein zweites Ereignis
  mvAfter.cols.d1[ma] = 0.049;
  assert.ok(!W.events(mvBefore, mvAfter, { now: AFTER_RUN }).some(e => e.type === "PRICE_MOVE" && e.ticker === "ACME"), "unter 5 % kein Ereignis");
  mvAfter.cols.d1[ma] = 0.06; mvBefore.cols.cd[at(mvBefore, "ACME")] = day;
  assert.ok(!W.events(mvBefore, mvAfter, { now: AFTER_RUN }).some(e => e.type === "PRICE_MOVE" && e.ticker === "ACME"), "gleicher Schlusstag: kein neues Ereignis");

  // Neuer SEC-Bericht (EARNINGS, 1.3.0): ACME neues Quartal, ACX neuer Jahresbericht; Einreichungsdatum entscheidet
  const erBefore = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc, erAfter = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  for (const d of [erBefore, erAfter]) d.sources.filings = { domain: "fundamentalsConsumer", artifact: "/quant/data/sec/consumer/", asOf: "2026-10-20" };
  const setF = (d, tk, rf, rk, rp, re) => { const k = at(d, tk); Object.assign(d.cols.rf, { [k]: rf }); Object.assign(d.cols.rk, { [k]: rk }); Object.assign(d.cols.rp, { [k]: rp }); Object.assign(d.cols.re, { [k]: re }); };
  setF(erBefore, "ACME", "2026-07-30", "Q", "2026-Q2", "2026-06-30"); setF(erAfter, "ACME", "2026-10-20", "Q", "2026-Q3", "2026-09-30");
  setF(erBefore, "ACX", "2026-08-01", "Q", "2026-Q3", "2026-06-30"); setF(erAfter, "ACX", "2026-10-15", "A", "2026-FY", "2026-08-31");
  const reports = W.events(erBefore, erAfter, { now: AFTER_RUN }).filter(e => e.type === "EARNINGS");
  for (const e of reports) covered.add(e.type + ":" + e.subtype);
  const byT = Object.fromEntries(reports.map(e => [e.ticker, [e.subtype, e.asOf, e.evidence.period, e.evidence.periodEnd, e.evidence.filedBefore]]));
  assert.deepEqual(byT, { ACME: ["QUARTERLY_REPORT", "2026-10-20", "2026-Q3", "2026-09-30", "2026-07-30"], ACX: ["ANNUAL_REPORT", "2026-10-15", "2026-FY", "2026-08-31", "2026-08-01"] });
  assert.ok(reports.every(e => e.severity === "NOTABLE" && e.evidence.source === "SEC" && !("v" in e.evidence)), "keine Kennzahl in der Evidenz");
  // Gegenproben: gleiches Einreichungsdatum und Erstbeobachtung (vorher ohne Bericht) bleiben still
  setF(erBefore, "ACME", "2026-10-20", "Q", "2026-Q3", "2026-09-30"); setF(erBefore, "ACX", null, null, null, null);
  assert.deepEqual(W.events(erBefore, erAfter, { now: AFTER_RUN }).filter(e => e.type === "EARNINGS"), []);

  // Neue 13F-Position (FUND_13F, 1.4.0): ACME bekommt zwei neue Fondspositionen, ACX bleibt gleich
  const fBefore = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc, fAfter = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  for (const d of [fBefore, fAfter]) d.sources.funds13f = { domain: "hedgefonds13f", artifact: "/hedgefonds/data/stocks/", asOf: "2026-06-30", funds: { scion: "Scion Asset Management" } };
  const setH = (d, tk, fn, fc) => { const k = at(d, tk); d.cols.fp[k] = "2026-06-30"; d.cols.fc[k] = fc; d.cols.fn[k] = fn; };
  setH(fBefore, "ACME", ["berkshire"], 3); setH(fAfter, "ACME", ["berkshire", "f-1582202", "scion"], 5);
  setH(fBefore, "ACX", ["akre"], 2); setH(fAfter, "ACX", ["akre"], 2);
  const funds = W.events(fBefore, fAfter, { now: AFTER_RUN }).filter(e => e.type === "FUND_13F");
  for (const e of funds) covered.add(e.type + ":" + e.subtype);
  assert.deepEqual(funds.map(e => [e.ticker, e.subtype, e.evidence.funds, e.evidence.fundsCount, e.evidence.holders, e.asOf]),
    [["ACME", "NEW_POSITION", ["f-1582202", "scion"], 2, 5, "2026-06-30"]]);
  assert.deepEqual(funds[0].evidence.fundNames, ["f-1582202", "Scion Asset Management"], "Name aus der kuratierten Liste, sonst das Kuerzel");
  // Gegenprobe: Erstbeobachtung (vorher keine Daten) bleibt still
  const fk = at(fBefore, "ACME"); fBefore.cols.fn[fk] = null; fBefore.cols.fp[fk] = null;
  assert.deepEqual(W.events(fBefore, fAfter, { now: AFTER_RUN }).filter(e => e.type === "FUND_13F"), []);

  // Elliott (ELLIOTT_CHANGE, 1.5.0): ACME neue Lesart, ACX bestaetigte Welle bei gleicher Lesart
  const eBefore = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc, eAfter = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  for (const d of [eBefore, eAfter]) d.sources.elliott = { domain: "technicalIntelligenceV3", artifact: "/quant/data/technical-intelligence/v3/shards/", asOf: "2026-10-23", model: "EXPERIMENTAL" };
  const setE = (d, tk, ew) => { const k = at(d, tk); d.cols.ew[k] = ew; d.cols.ewd[k] = "2026-10-23"; };
  setE(eBefore, "ACME", ["OK", "ZIGZAG", "DOWN", 0, "C", "DEVELOPING"]); setE(eAfter, "ACME", ["AMBIGUOUS", "IMPULSE", "UP", 0, "3", "DEVELOPING"]);
  setE(eBefore, "ACX", ["OK", "WXY", "DOWN", 0, "Y", "DEVELOPING"]); setE(eAfter, "ACX", ["OK", "WXY", "DOWN", 0, "Y", "CONFIRMED"]);
  const ell = W.events(eBefore, eAfter, { now: AFTER_RUN }).filter(e => e.type === "ELLIOTT_CHANGE");
  for (const e of ell) covered.add(e.type + ":" + e.subtype);
  assert.deepEqual(Object.fromEntries(ell.map(e => [e.ticker, e.subtype])), { ACME: "READING_CHANGED", ACX: "WAVE_CONFIRMED" });
  assert.ok(ell.every(e => e.evidence.model === "EXPERIMENTAL"), "Evidenz kennzeichnet das experimentelle Modell");
  // Gegenproben: unveraenderte Lesart und Erstbeobachtung bleiben still
  setE(eBefore, "ACX", ["OK", "WXY", "DOWN", 0, "Y", "CONFIRMED"]); const ek = at(eBefore, "ACME"); eBefore.cols.ew[ek] = null;
  assert.deepEqual(W.events(eBefore, eAfter, { now: AFTER_RUN }).filter(e => e.type === "ELLIOTT_CHANGE"), []);

  const contract = Object.entries(EVENT_SCHEMA.properties.subtype.enumByType).flatMap(([ty, subs]) => subs.map(s => ty + ":" + s));
  assert.deepEqual(contract.filter(c => !covered.has(c)), [], "jede Unterart entsteht in einem Test");
  for (const e of evs) assert.ok(EVENT_SCHEMA.properties.type.enum.includes(e.type) && EVENT_SCHEMA.properties.subtype.enumByType[e.type].includes(e.subtype));
});

test("Ereignisse: fehlende Welt -> ein Quellereignis, keine Inhalts- oder Abschnittsereignisse; Erstbeobachtung ohne Ereignis", t => {
  const before = buildSummary(fixtureRoot(t), { now: AFTER_RUN }).doc;
  const after = buildSummary(fixtureRoot(t, { withTechnical: false }), { now: AFTER_RUN }).doc;
  const evs = W.events(before, after);
  assert.deepEqual(kinds(evs), ["DATA_STATE_CHANGE:SOURCE_STATE_CHANGED"]);
  assert.deepEqual([evs[0].evidence.source, evs[0].evidence.stateBefore, evs[0].evidence.state, evs[0].severity, evs[0].instrumentId], ["technical", "OK", "UNAVAILABLE", "NOTABLE", null]);
  assert.deepEqual(kinds(W.events(after, before)), ["DATA_STATE_CHANGE:SOURCE_STATE_CHANGED"], "Rueckkehr der Welt ebenfalls nur als Quellereignis");
  // Instrument neu im Bestand: kein Vergleich moeglich, also nichts
  const onlyAcx = JSON.parse(JSON.stringify(before)), k = at(onlyAcx, "ACME");
  onlyAcx.cols.i[k] = "vu_eeeeee000001";
  assert.ok(!W.events(onlyAcx, after).some(e => e.ticker === "ACME"));
});

test("Auslieferung in Teilen: meta, Scherben je shardKey, Namen; Laden nur der benoetigten Teile", async t => {
  const out = mkdtempSync(join(tmpdir(), "vu-wl-out-"));
  t.after(() => rmSync(out, { recursive: true, force: true }));
  const r = writeSummary({ root: ROOT, out, now: AFTER_RUN });
  assert.ok(r.shards > 500 && r.bytes > 0);
  const read = rel => JSON.parse(readFileSync(join(out, rel), "utf8"));
  const meta = read("meta.json");
  assert.equal(meta.schemaVersion, SCHEMA);
  assert.ok(!meta.cols, "meta ohne Zeilen");
  for (const key of meta.shards) assert.ok(readFileSync(join(out, "rows", key + ".json")).length <= SHARD_BUDGET);
  const fetched = [];
  const fetchJson = async path => { fetched.push(path); return read(path.replace("/core/data/watchlist-summary-v1/", "")); };
  const Id = require("../identity.js");
  const loaded = await W.load(fetchJson, ["NVDA", "BRK-B", "ESTC"].map(Id.shardKey));
  assert.deepEqual(fetched.slice(1).sort(), ["/core/data/watchlist-summary-v1/rows/BR.json", "/core/data/watchlist-summary-v1/rows/ES.json", "/core/data/watchlist-summary-v1/rows/NV.json"]);
  const part = W.index(loaded.doc), whole = ix;
  const id = byTicker("NVDA");
  assert.deepEqual(W.view(part, { instrumentId: id }, AFTER_RUN), W.view(whole, { instrumentId: id }, AFTER_RUN), "Teilansicht = Gesamtansicht");
  // Zusammengesetzt ergeben die Scherben genau den Bestand.
  const all = await W.load(fetchJson, meta.shards, meta);
  assert.equal(all.doc.cols.i.length, real.count);
  const names = W.index(read("names.json"));
  assert.equal(names.resolveTicker("NVDA"), id);
  assert.equal(splitSummary(real).names.cols.i.length, real.count);
});

test("Freigaben: nichts wird durch ein Datenupdate allein gueltig", t => {
  const signals = id => ({ ACME: [{ strategyId: id, id: id + ":ACME:2026-10-22:v1.0.0", state: "ACTIVE" }] });
  const status = (strategies, sig) => {
    const { doc } = buildSummary(fixtureRoot(t, { strategies, signals: sig }), { now: AFTER_RUN });
    return W.view(W.index(doc), { instrumentId: "vu_aaaaaa000001" }, AFTER_RUN).supertrader.status;
  };
  const S = (evidence, mode = "LIVE") => [{ strategy_id: "S", strategy_name: "S", mode, evidence }];
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "CURRENT", version: "1.0.0" }), signals("S")), "VALID_SIGNAL", "Gegenprobe");
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "RESEARCH", version: "1.0.0" }), signals("S")), "RESEARCH_ONLY", "als Forschung dargestellt");
  assert.equal(status(S({ level: "IN_REVIEW", presentation: "CURRENT", version: "1.0.0" }), signals("S")), "RESEARCH_ONLY", "in Pruefung");
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "CURRENT" }), signals("S")), "RESEARCH_ONLY", "ohne benannte Regelversion");
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "CURRENT", version: "1.0.0" }, "MODEL"), signals("S")), "RESEARCH_ONLY", "kein LIVE-Modus");
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "CURRENT", version: "2.0.0" }), signals("S")), "RESEARCH_ONLY", "Signal einer anderen Regelversion");
  assert.equal(status(S({ level: "CRITERIA_MET", presentation: "CURRENT", version: "1.0.0" }), signals("UNBEKANNT")), "NO_SIGNAL", "unbekannte Strategie wird nicht gezeigt");
});

test("Quant: veroeffentlicht die Quelle einen Gesamtscore, faellt der Abschnitt aus statt ihn zu zeigen", t => {
  const screening = { schemaVersion: "factor-evidence-screening-1.0.0", namespace: "quantV2.factorEvidence", fields: ["x"], rows: {},
    publication: { compositeAllowed: true, rankingAllowed: true } };
  const { doc, report } = buildSummary(fixtureRoot(t, { screening }), { now: AFTER_RUN });
  assert.match(report.skipped.quant, /QUANT_PUBLICATION_CHANGED/);
  const v = W.view(W.index(doc), { instrumentId: "vu_aaaaaa000001" }, AFTER_RUN);
  assert.equal(v.quant.state, "UNAVAILABLE");
  assert.ok(!JSON.stringify(v).includes("compositeScore"));
});

test("Lokale Listen: nur lesen, Vereinigung ueber instrumentId, Unklares wird genannt", () => {
  const store = { "vu-discover-watchlist-v1": '["NVDA","AAPL","../x"]', "vu.quant.watchlist.v1": '["AAPL","MSFT","GIBTESNICHT"]',
    "vu2.watchlist.selection.v1": '{"version":"1.0.0","tickers":["NVDA","ESTC"]}' };
  const before = JSON.stringify(store);
  const legacy = W.legacyTickers(k => store[k] ?? null);
  assert.deepEqual(legacy.map(l => l.ticker), ["NVDA", "AAPL", "MSFT", "GIBTESNICHT", "ESTC"]);
  assert.deepEqual(legacy.find(l => l.ticker === "NVDA").sources, ["Discover", "Quant-Watchlist"]);
  const plan = W.planMerge(ix, legacy, [byTicker("MSFT")]);
  assert.deepEqual(plan.add.map(a => a.ticker), ["NVDA", "AAPL", "ESTC"]);
  assert.deepEqual(plan.alreadyPresent, ["MSFT"]);
  assert.deepEqual(plan.unresolved, ["GIBTESNICHT"]);
  assert.equal(JSON.stringify(store), before, "lokale Daten unveraendert");
  assert.deepEqual(W.legacyTickers(() => { throw new Error("SecurityError"); }), [], "gesperrter Speicher");
});

test("Euro-Anzeige nur vorbereitet: EZB-Kurs vom Kursdatum, Listing-Waehrung bleibt massgeblich", () => {
  const v = W.view(ix, { instrumentId: byTicker("NVDA") }, AFTER_RUN);
  assert.equal(v.price.currency, "USD", "Anzeige in Listing-Waehrung");
  /* Datenunabhaengig: Der Kurs des echten Bestands rueckt mit jedem Datenlauf weiter, die EZB-Kopie in main ist
     eingefroren (fxReference, BRANCH_ONLY). Geprueft wird die Umrechnung am Kursdatum des Referenzkurses,
     nicht am Tag des juengsten Kurses (sonst blockiert veralteter Datenstand Code-PRs). */
  const usd = real.sources.fx.rates.USD;
  const price = { ...v.price, date: usd[0] };
  const eur = W.inEuro(real, price);
  assert.equal(eur.state, "AVAILABLE");
  assert.ok(eur.rateDate <= price.date && eur.rate > 0 && Math.abs(eur.value - price.close / eur.rate) < 0.01);
  assert.equal(W.inEuro({ sources: {} }, v.price).reason, "NO_FX_RATE", "ohne Kurs kein Euro-Wert");
  assert.equal(W.inEuro({ sources: { fx: { rates: { USD: ["2026-09-01", 1.1] } } } }, v.price).reason, "FX_RATE_NOT_MATCHING_PRICE_DATE");
  assert.equal(W.inEuro(real, { state: "UNAVAILABLE" }).reason, "NO_PRICE");
});

test("Beendete Notierung (B3): Eignung CONFIRMED_LISTING_ENDED -> Listing nicht aktiv, nicht in der Suche", () => {
  const elig = JSON.parse(readFileSync(join(ROOT, "quant/data/market/security-master/eligibility.json"), "utf8"));
  const ended = elig.decisions.filter(d => String(d.product_eligibility_reason || "").startsWith("CONFIRMED_LISTING_ENDED"));
  if (!ended.length) return;
  const c = real.cols, sids = new Set(ended.map(d => d.securityId));
  const rows = c.i.map((id, k) => k).filter(k => sids.has(require("../identity.js").securityIdForTicker(c.s[k])) && c.act[k] === 1);
  assert.equal(rows.length, 0, "eine beendete Notierung ist nie aktiv: " + rows.slice(0, 5).map(k => c.s[k]).join(","));
  const t = ended[0].ticker, k = c.s.indexOf(t);
  if (k < 0) return;
  const v = W.view(ix, { instrumentId: c.i[k], ticker: t }, REAL_NOW);
  assert.equal(v.identity.reason, "LISTING_INACTIVE");
  assert.ok(v.identity.reasonText);
  assert.equal(v.price.state, "UNAVAILABLE");
  assert.ok(!(ix.search(t, 10) || []).some(r => r.s === t && r.i === c.i[k]), "nicht hinzufuegbar");
  assert.equal(real.withheld["listing:LISTING_ENDED"] >= ended.length - 20, true);
});

test("Frische: ein Datum vor dem aeltesten Quellstand zaehlt in Sitzungen (calendar.before), nie als 0", () => {
  const src = { freshness: { kind: "sessions", warnAfter: 1, staleAfter: 2 } };
  const doc = { sources: { price: src }, calendar: { after: "2026-11-20", before: ["2026-11-17", "2026-11-18", "2026-11-19", "2026-11-20"], sessions: ["2026-11-23", "2026-11-24"] } };
  const sat = new Date("2026-11-21T12:00:00Z");
  assert.equal(W.freshness(doc, "price", "2026-11-20", sat).state, "OK");
  assert.deepEqual(W.freshness(doc, "price", "2026-11-19", sat), { state: "WARN", lag: 1 });
  assert.equal(W.freshness(doc, "price", "2026-11-18", sat).state, "STALE");
  assert.equal(W.freshness(doc, "price", "2026-10-16", sat).state, "STALE", "vor calendar.before: veraltet");
  assert.equal(W.freshness({ ...doc, calendar: { after: "2026-11-20", sessions: [] } }, "price", "2026-11-19", sat).state, "STALE", "ohne before: veraltet");
});

/* Europa (Owner 20.12.2026: Watchlist wie bei US-Aktien): Titel aus Discover Europa mit Katalog-instrumentId stehen in der
   Übersicht (rg EUROPE, eu = securityId), Kurs in Euro, Link auf die Europa-Seite; DISCOVER_ONLY bleibt auf dem Gerät. */
test("Europa: SAP.DE aus dem Katalog mit Kurs in Euro und Europa-Link; Europa-Liste übernehmen nur mit geklärter Identität", () => {
  const cat = JSON.parse(readFileSync(join(ROOT, "discover/data/europe/catalog.json"), "utf8"));
  const sap = cat.securities.find(s => s.securityId === "ref_SAP_DE_XETR");
  const blocked = cat.securities.find(s => !s.instrumentId);
  assert.ok(sap && sap.instrumentId && blocked);
  const k = real.cols.i.indexOf(sap.instrumentId);
  assert.ok(k >= 0, "SAP.DE in der Übersicht");
  assert.equal(real.cols.rg[k], "EUROPE");
  assert.equal(real.cols.eu[k], "ref_SAP_DE_XETR");
  assert.equal(real.cols.s[k], "SAP.DE");
  assert.ok(!real.cols.eu.includes(blocked.securityId), "ohne instrumentId nicht in der Übersicht");
  assert.ok(real.cols.rg.filter(r => r !== "EUROPE").every(r => r === null || r === undefined), "US-Zeilen ohne Region");
  const v = W.view(ix, { instrumentId: sap.instrumentId, ticker: "SAP.DE" }, REAL_NOW);
  assert.equal(v.region, "EUROPE");
  assert.equal(v.securityId, "ref_SAP_DE_XETR");
  assert.equal(v.href, "/aktie/#/SAP.DE", "Europa-Phase 2: die Aktienseite /aktie/");
  /* Ohne Verfügbarkeits-Ausschnitt: nur die Aktienseite, alle Module "unknown" (nichts behauptet), Supertrader nie. */
  assert.ok(v.links.every(l => l.product === "discover"));
  assert.deepEqual(v.modules.map(m => [m.product, m.state]), [["quant", "unknown"], ["technical", "unknown"], ["technik", "unknown"], ["elliott", "unknown"], ["fundamental", "unknown"], ["supertrader", "unavailable"]]);
  if (v.price.state === "AVAILABLE") assert.equal(v.price.currency, "EUR");
  /* Mit dem echten Ausschnitt des Release-Baus (scripts/core/stock-availability.mjs): Verweise je belegtem Modul. */
  const SC = require("../stock-context.js");
  const shards = W.availabilityShards([v, W.view(ix, { instrumentId: byTicker("NVDA") }, REAL_NOW)]);
  assert.deepEqual(shards, [{ key: SC.availabilityShard(SC.fromEurope({ securityId: "ref_SAP_DE_XETR" })), url: SC.availabilityUrl(SC.fromEurope({ securityId: "ref_SAP_DE_XETR" })) }], "nur Europa-Titel laden nach");
  const ev = collectEvidence(ROOT).evidence, shard = buildShards(ev)[shards[0].key];
  const withAvail = W.view(ix, { instrumentId: sap.instrumentId, ticker: "SAP.DE" }, REAL_NOW, { [shards[0].key]: shard });
  const has = (p) => (ev[p] && ev[p].EUROPE || []).includes("ref_SAP_DE_XETR");
  for (const m of withAvail.modules.filter(m => m.product !== "supertrader")) {
    assert.equal(m.state, has(m.product) ? "available" : ev[m.product] && ev[m.product].EUROPE ? "unavailable" : "unknown", m.product);
    assert.equal(withAvail.links.some(l => l.product === m.product), m.state === "available", m.product);
  }
  assert.equal(withAvail.modules.find(m => m.product === "supertrader").href, null);
  const q = withAvail.links.find(l => l.product === "quant");
  if (has("quant")) assert.equal(q.href, "/quant/#/aktie/ref_SAP_DE_XETR");
  /* US-Ansichten bleiben unverändert: kein Feld modules, dieselben Verweise mit und ohne Ausschnitt. */
  const nv = byTicker("NVDA");
  assert.deepEqual(W.view(ix, { instrumentId: nv }, REAL_NOW, { [shards[0].key]: shard }), W.view(ix, { instrumentId: nv }, REAL_NOW));
  assert.equal(W.view(ix, { instrumentId: nv }, REAL_NOW).modules, undefined);
  const store = { "vu.core.europe.watchlist.v1": JSON.stringify({ version: "core-europe-contract-1.0.0", region: "EUROPE", securityIds: ["ref_SAP_DE_XETR", blocked.securityId, "kaputt", "ref_SAP_DE_XETR"] }) };
  const legacy = W.legacyEurope(key => store[key] ?? null);
  assert.deepEqual(legacy.map(l => l.securityId), ["ref_SAP_DE_XETR", blocked.securityId]);
  const plan = W.planMerge(ix, legacy, []);
  assert.deepEqual(plan.add, [{ instrumentId: sap.instrumentId, ticker: "SAP.DE" }]);
  assert.deepEqual(plan.localOnly, [blocked.securityId]);
  assert.deepEqual(W.planMerge(ix, legacy, [sap.instrumentId]).alreadyPresent, ["SAP.DE"]);
  assert.deepEqual(W.legacyEurope(() => "{kaputt"), []);
});

/* Europa wie US (Owner 21.12.2026): Quant-Faktoren aus europe-quant-v1.json (nur eligible), Technik auf den Euro-Schlüssen,
   Elliott aus der Europa-Chartbild-Datei. Gesamtscore bleibt wie bei US zurückgehalten; Supertrader, SEC und 13F nicht. */
test("Europa: Quant, Technik und Elliott aus veröffentlichten Europa-Daten, Werte wie die Quelle", () => {
  const eq = JSON.parse(readFileSync(join(ROOT, "quant/data/product/europe-quant-v1.json"), "utf8"));
  const cat = JSON.parse(readFileSync(join(ROOT, "discover/data/europe/catalog.json"), "utf8"));
  /* Erster zugelassener Europa-Titel mit Quant-Wert (kein festes Kürzel, TI-7). */
  const src = eq.rows.find(r => r.eligible && real.cols.eu.includes(r.securityId) && real.cols.c[real.cols.eu.indexOf(r.securityId)] > 0);
  const sap = cat.securities.find(s => s.securityId === src.securityId);
  const v = W.view(ix, { instrumentId: sap.instrumentId, ticker: sap.ticker }, REAL_NOW);
  if (src && src.eligible) {
    assert.notEqual(v.quant.state, "UNAVAILABLE");
    for (const f of v.quant.factors) {
      const s = src.factors[f.id];
      if (s && typeof s.score === "number") { assert.equal(f.score, Math.round(s.score * 10) / 10, f.id); assert.equal(f.band, s.band, f.id); }
      else assert.equal(f.state, "UNAVAILABLE", f.id);
    }
    assert.equal(v.quant.composite.state, "WITHHELD", "Gesamtscore wie bei US zurückgehalten");
  }
  assert.notEqual(v.trend.state, "UNAVAILABLE", "Technik auf Schlusskursen");
  assert.equal(typeof v.trend.rsi14, "number");
  assert.equal(v.trend.structure, null, "keine Trendstruktur für Europa");
  assert.equal(v.volume.state, "UNAVAILABLE", "kein Volumen in der Europa-Reihe");
  assert.equal(v.supertrader.reason, "EUROPE_NOT_COVERED");
  assert.equal(v.filings.reason, "EUROPE_NOT_COVERED");
  /* Nicht zugelassene Quant-Titel (eligible=false) tragen keine Faktoren. */
  const out = eq.rows.find(r => r.eligible === false && cat.securities.some(s => s.securityId === r.securityId && s.instrumentId));
  if (out) {
    const k = real.cols.eu.indexOf(out.securityId);
    if (k >= 0) assert.equal(real.cols.q[k], null);
  }
  assert.ok(real.sources.europe.covered.quant > 0 && real.sources.europe.covered.technical > 0 && real.sources.europe.covered.elliott > 0);
});
