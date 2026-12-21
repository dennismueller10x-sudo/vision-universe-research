#!/usr/bin/env node
/* =========================================================================
   VU Technical Intelligence — Praekomputation der Produktdaten (API v3)

   v3 (Master Mission II): Datenvertrag fuer Chart-Overlays (overlays),
   Strukturklarheit und Evidenz-Status als getrennte Ebenen, Elliott-
   Transparenz (Count Quality, Anwendbarkeit, Erkennungsverzug, Neu-
   zuordnungs-Risiko), Elliott-Persistenz ueber ein kausales Replay und
   Replay-Schnappschuesse (Zeitachse) fuer Indexmitglieder.
   Migration v2 → v3: siehe docs/technical-intelligence/API_V3_MIGRATION.md.

   Die Seiten rechnen nicht; sie lesen, was dieser Build schreibt:

     quant/data/technical-intelligence/v3/
       meta.json                  Versionen, Zaehler, Evidenzstand
       index.json.gz              eine Zeile je Titel (Screener, Listen, Alerts)
       shards/<XX>.json.gz        Ergebnis je Titel (Konsument + Profi + Chart)
       discover-rows.json         fertige Reihen fuer Discover/Startseite
       alerts.json                Ereignisse seit dem letzten Lauf

   Quellen
     • Tagesanalyse: golden-preview (5 Titel) bzw. --work-dir (kanonische
       Historie, gesamtes Universum, in CI)
     • Wochenanalyse: discover-series-long (alle Titel; Wochenschluss, kein
       Volumen) — fuer jeden Titel ohne Tagesanalyse
   Evidenz: quant/data/technical-intelligence/evidence/evidence-1W.json und
   evidence-1D*.json (vom Backtest ti-evidence.mjs). Ohne Datei: keine
   empirischen Zahlen im Produkt (ehrlich "NO_HISTORY").

   Aufruf: node scripts/technical/build-technical-intelligence.mjs [--work-dir DIR] [--limit N] [--workers N] [--out DIR]
   Mission III: Elliott Engine 3.x (PRODUCT_METHODOLOGY), parallel in Worker-Threads (Standard: CPU-Kerne − 0),
   Versionsfelder je Titel (versions: analysis, elliott, ruleSet, dataAsOf).
   ========================================================================= */
import { readdirSync, writeFileSync, mkdirSync, existsSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { createRequire } from "node:module";
import { ROOT, readJson, weeklySeriesFromPoints, dailySeriesFromPayload, attachWeeklyExtremes } from "./lib/ti-data.mjs";
import { analyzeProduct, replaySnapshots, clarityOf, evidenceBadge, overlaysOf, elliottTransparency, PRODUCT_METHODOLOGY } from "./lib/ti-product.mjs";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";
import { projectFor, motiveCandidateFor, candidatePool, exploreCandidatesFor, exploreLegacyPick, wave3PoolAudit, projectionInput, splitResolutionFor, dataIntegrity, rsInput, rsRanks, advanceStore, attachLifecycle, PROJECTION_VERSION, STORE_SCHEMA } from "./lib/ti-projection.mjs";
import { pruneStaleShards } from "./lib/ti-shards.mjs";
import { MARKETS, MARKETS_VERSION, marketSeries } from "./lib/ti-markets.mjs";
import { EUROPE_VERSION, europeWeekly, europeIds, europeManifest, europeCatalog, fxLayer } from "./lib/ti-europe.mjs";
import { topDownFor } from "./lib/ti-topdown.mjs";
import { tailwind, tdRow, eventsFor } from "./lib/ti-elliott-events.mjs";
const SetupScore = createRequire(import.meta.url)(join(ROOT, "quant/engines/technical/elliott/setup-score.js"));
import { Freshness, loadMaster, freshnessOf, withholdPayload, shardBlock, withheldIndexRow, newStats, addStats, systemicCheck, validReference } from "./lib/ti-freshness.mjs";
import { cpus } from "node:os";
import { loadIdentityQuarantine } from "./lib/identity-quarantine.mjs";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const TI = require(join(ROOT, "quant/engines/technical/ti/engine.js"));
const EV3 = require(join(ROOT, "quant/engines/technical/elliott/elliott-v3.js"));
const Explain = require(join(ROOT, "quant/engines/technical/ti/explain.js"));
const Alerts = require(join(ROOT, "quant/engines/technical/ti/alerts.js"));
const Scenario = require(join(ROOT, "quant/engines/technical/ti/scenario.js"));

const DUMP = isMainThread ? arg("dump-candidates", null) : (workerData && workerData.dump) || null;   // JSONL-Audit aller Explore-Kandidaten je Titel (Messung)
const OUT = arg("out", join(ROOT, "quant/data/technical-intelligence/v3"));   // --out: Testlaeufe schreiben nie in die veroeffentlichten Daten
const Patterns = require(join(ROOT, "quant/engines/technical/elliott/patterns.js"));
const EVID = join(ROOT, "quant/data/technical-intelligence/evidence");
const API_VERSION = "vu-ti-api-3.0.0";
const Identity = require(join(ROOT, "core/identity.js"));   // eine Identitaetsregel (ADR-001)
function arg(name, def) { const i = process.argv.indexOf("--" + name); return i >= 0 ? process.argv[i + 1] : def; }
function r(v, d = 4) { return typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : v; }
export function shardKey(ticker) { return (String(ticker).toUpperCase() + "_").slice(0, 2).replace(/[^A-Z0-9._-]/g, "_"); }
function gz(path, obj) { mkdirSync(join(path, ".."), { recursive: true }); writeFileSync(path, gzipSync(Buffer.from(JSON.stringify(obj)), { level: 9, mtime: 0 })); }

function evidenceTable(file) {
  if (!existsSync(file)) return null;
  const e = readJson(file);
  return { setups: e.setups, source: file.split("/").pop(), generatedAt: e.generatedAt, universe: e.universe, calibration: { passed: !!(e.calibration && e.calibration.passed), method: e.calibration && e.calibration.method, brier: e.calibration && e.calibration.reliability && e.calibration.reliability.brier } };
}

const RULES = {};
function catalogRule(x) { if (!RULES[x.ruleId]) RULES[x.ruleId] = { class: x.class, statement: String(x.detail || "").replace(/\s*\(.*$/, "").replace(/[-\d.]+ vs\..*$/, "").trim(), source: x.source || null }; }

/** Schlankes Produktobjekt: alles, was Konsument und Profi sehen — keine Rohlisten. */
export function slim(res) {
  const m = res.methods, E = m.elliott;
  const count = (c) => c && { pattern: c.pattern, patternName: c.patternName, variant: c.variant, direction: c.direction, complete: c.complete, currentWave: c.currentWave, nextMove: c.nextMove,
    waves: c.waves.map((w) => ({ label: w.label, notation: w.notation, fromTime: w.fromTime, toTime: w.toTime, fromPrice: w.fromPrice, toPrice: w.toPrice, status: w.status, subdivision: w.subdivision })),
    /* Regeltext und Quelle stehen einmal im Regelkatalog (rules-catalog.json), hier nur Ergebnis. */
    rules: c.rules.map((x) => { catalogRule(x); return { id: x.ruleId, cls: x.class, passed: x.passed }; }), guidelines: c.guidelines, subdivision: c.subdivision,
    invalidation: c.invalidation, revision: c.revision, caps: c.caps, zones: c.projection.zones.slice(0, 6), rank: c.rank, rankComponents: c.rankComponents, source: c.source,
    countQuality: c.countQuality || null, detection: c.detection || null, persistenceKey: c.persistenceKey || null, ruleAudit: c.ruleAudit || null };
  return {
    schemaVersion: res.schemaVersion, symbol: res.symbol, timeframe: res.timeframe, asOf: res.asOf, price: res.price, dataQuality: res.dataQuality,
    outlook: res.outlook, regime: res.regime, scenarios: res.scenarios, confidence: res.confidence, confluence: res.confluence, signature: res.signature,
    evidence: res.evidence, timeframes: res.timeframes, alerts: res.alerts,
    pro: {
      elliott: E && E.primary ? { status: E.status, degrees: E.degrees, structuralScore: E.structuralScore, structuralLevel: E.structuralLevel, clarity: E.clarity, clarityLevel: E.clarityLevel, applicability: E.applicability,
                                  primary: count(E.primary), alternatives: E.alternatives.map((a) => { const c = count(a); delete c.rules; delete c.guidelines; delete c.subdivision; if (c.ruleAudit) c.ruleAudit = { validity: c.ruleAudit.validity, hardRules: c.ruleAudit.hardRules, definitions: c.ruleAudit.definitions, guidelines: { matched: c.ruleAudit.guidelines.matched, total: c.ruleAudit.guidelines.total } }; c.zones = c.zones.slice(0, 3); return c; }), higherDegree: E.higherDegree && { pattern: E.higherDegree.pattern, patternName: E.higherDegree.patternName, current: E.higherDegree.current, waves: E.higherDegree.waves },
                                  historicalMap: E.historicalMap && { coverage: E.historicalMap.coverage, unlabeledLegs: E.historicalMap.unlabeledLegs, patterns: E.historicalMap.patterns.slice(-6) }, ruleSetVersion: E.ruleSetVersion,
                                  engineVersion: E.engineVersion, ambiguity: E.ambiguity || null, dataQuality: E.dataQuality ? { gaps: E.dataQuality.gaps, suspectedSplits: E.dataQuality.suspectedSplits.length, note: E.dataQuality.note } : null,
                                  trace: E.trace ? { chosen: E.trace.chosen, rejectedTop: E.trace.rejectedTop, candidates: E.trace.candidates } : null }
                              : { status: E ? E.status : "UNAVAILABLE", reason: E ? E.reason : null, detail: E ? E.detail : null },
      trend: { phase: m.trend.phase, primary: m.trend.primary, secondary: m.trend.secondary, shortTerm: m.trend.shortTerm, stage: m.trend.stage, source: m.trend.source },
      momentum: m.momentum, volatility: m.volatility,
      volume: m.volume.status === "OK" ? { relativeVolume: m.volume.relativeVolume, upDownVolumeRatio: m.volume.upDownVolumeRatio, accumulation: m.volume.accumulation, anchoredVwap: m.volume.anchoredVwap, profile: m.volume.profile, source: m.volume.source } : { status: m.volume.status, detail: m.volume.detail },
      supportResistance: { supports: m.supportResistance.supports, resistances: m.supportResistance.resistances, source: m.supportResistance.source },
      fibonacci: { clusters: m.fibonacci.clusters.slice(0, 6), note: m.fibonacci.note, source: m.fibonacci.source },
      patterns: { patterns: m.patterns.patterns, source: m.patterns.source },
      wyckoff: { status: m.wyckoff.status, schematic: m.wyckoff.schematic, phase: m.wyckoff.phase, range: m.wyckoff.range, events: m.wyckoff.events, note: m.wyckoff.note, source: m.wyckoff.source }
    },
    diagnostics: { engineVersions: res.diagnostics.engineVersions, isProbability: res.diagnostics.isProbability },
    /* Mission III §37: Versionen eindeutig je Titel */
    versions: { api: API_VERSION, analysis: TI.BUNDLE_VERSION, resultSchema: res.schemaVersion, elliott: E ? E.engineVersion : null, ruleSet: E ? E.ruleSetVersion : null,
                elliottStatus: "EXPERIMENTAL_STRUCTURE_MODEL", dataAsOf: res.asOf }
  };
}

function chartOf(series, bars) {
  const n = series.length, from = Math.max(0, n - bars);
  const pick = (a) => a.slice(from).map((v) => r(v, 4));
  const closeOnly = !!(series.meta && series.meta.closeOnly);
  /* Reine Schlusskurs-Reihen: O=H=L=C — nur einmal ausliefern. */
  /* Elliott 4.0: Schlusskurs-Reihe mit Wochenkerzen (series.extremes) → Kerzen im Chartbild; Wellenmarken sitzen an Hoch und Tief. */
  if (closeOnly && series.extremes) return { timeframe: series.timeframe, timestamps: series.timestamps.slice(from), open: pick(series.extremes.open), high: pick(series.extremes.high), low: pick(series.extremes.low), close: pick(series.close), closeOnly: false, candles: "weekly-extremes" };
  if (closeOnly) return { timeframe: series.timeframe, timestamps: series.timestamps.slice(from), close: pick(series.close), closeOnly: true };
  return { timeframe: series.timeframe, timestamps: series.timestamps.slice(from), open: pick(series.open), high: pick(series.high), low: pick(series.low), close: pick(series.close), closeOnly: false };
}

const CASES = {};
function casesFor(tf, sym) {
  const f = join(EVID, "cases-" + tf + (tf === "1D" ? (existsSync(join(EVID, "cases-1D-universe.json.gz")) ? "-universe" : "-golden") : "") + ".json.gz");
  if (!(f in CASES)) CASES[f] = existsSync(f) ? JSON.parse(gunzipSync(readFileSync(f)).toString()).symbols : {};
  return (CASES[f][sym] || []).slice().reverse();
}
export function payload(series, out, currency, withReplay) {
  const res = out.res, s = slim(res), E = res.methods.elliott;
  const abstain = !!(E && E.applicability && E.applicability.abstain);
  s.history = casesFor(series.timeframe, res.symbol);
  /* Konsument: Wellen-Satz nur, wenn die Struktur fuer Elliott taugt (sonst ehrlich "Struktur unklar"). */
  s.explain = { summary: Explain.summary(res, currency), wave: abstain ? null : Explain.waveConsumer(E.primary), evidence: Explain.evidenceLine(res), facts: Explain.facts(res, currency) };
  s.clarity = clarityOf(res);
  s.evidenceBadge = evidenceBadge(res);
  s.overlays = overlaysOf(res);
  s.pro.elliottTransparency = elliottTransparency(res, out.replay);
  s.chart = chartOf(series, 260);
  /* Elliott von oben (Owner 23.11.2026): grosser Grad auf der vollen Wochenreihe seit Handelsbeginn, Unterteilung, Pfad der Methode */
  if (series.timeframe === "1W") s.elliottTopDown = topDownFor(series);
  /* Projection Engine 1.2.0 (Produkt-Sichtbarkeit): ein ausgabeneutraler Engine-Lauf je Titel (Kandidatenpool), daraus
     die verborgene Motiv-Lesart (1.1.0) und Explore Elliott (1.2.0); Split-Verdacht gegen den Kapitalmassnahmen-Beleg. */
  const splitRes = splitResolutionFor(series, out);
  if (splitRes.items.length) s.dataQuality = Object.assign({}, s.dataQuality, { splitResolution: splitRes });
  const pool = candidatePool(series, out, PRODUCT_METHODOLOGY);
  s.motiveCandidate = motiveCandidateFor(series, out, PRODUCT_METHODOLOGY, pool);
  s.exploreCandidates = exploreCandidatesFor(series, out, PRODUCT_METHODOLOGY, pool, s.motiveCandidate, dataIntegrity(series, out, splitRes));
  /* Audit (nur mit --dump-candidates, Messung ohne Wirkung auf die Produktdaten): alle Kandidaten + alle laufenden Welle-3-Lesarten des Pools */
  if (DUMP) s.exploreAudit = { pool: s.exploreCandidates.pool, reason: s.exploreCandidates.reason, eligible: s.exploreCandidates.eligible, cands: s.exploreCandidates.cands.map((c) => c.item.sum),
                               legacy: exploreLegacyPick(s.exploreCandidates.cands, s.exploreCandidates.pool).map((i) => i.item.rank), wave3: wave3PoolAudit(series, out, pool, PRODUCT_METHODOLOGY), atr: out.P && out.P.main ? out.P.main.features.columns.atr[series.length - 1] : null };
  delete s.exploreCandidates.cands;
  if (withReplay) s.replay = { every: 1, unit: series.timeframe === "1W" ? "Woche" : "Tag", steps: replaySnapshots(series, out.P, out.replay, withReplay, 1),
                               note: "Jeder Schritt zeigt, was die Analyse an diesem Tag mit den damals verfügbaren Daten gezeigt hätte." };
  return s;
}

function indexRow(p) {
  const s = p.scenarios[0] || null, E = p.pro.elliott;
  const dist = s && s.entryZone && p.price.atr ? r((s.direction === "BULLISH" ? p.price.close - s.entryZone.zoneHigh : s.entryZone.zoneLow - p.price.close) / p.price.atr, 2) : null;
  return {
    t: p.symbol, tf: p.timeframe, asOf: p.asOf, close: p.price.close, stale: p.dataQuality && p.dataQuality.stalePriceBars ? p.dataQuality.stalePriceBars : undefined, outlook: p.outlook.label, structure: p.outlook.structure, confidence: p.outlook.confidence, agreement: p.confluence.agreement,
    template: s ? s.template : null, status: s ? s.status : null, direction: s ? s.direction : null,
    entry: s && s.entryZone ? [s.entryZone.zoneLow, s.entryZone.zoneHigh] : null, invalidation: s && s.invalidation ? s.invalidation.price : null,
    t1: s && s.targets && s.targets[0] ? [s.targets[0].zoneLow, s.targets[0].zoneHigh] : null, rr: s ? s.rewardRiskT1 : null, distAtr: dist,
    elliott: E && E.primary ? E.primary.pattern + ":" + (E.primary.complete ? "done" : E.primary.currentWave.label) : null, elliottClarity: E ? E.clarityLevel || null : null,
    elliottApplicable: E && E.applicability ? E.applicability.level : null, countQuality: E && E.primary && E.primary.countQuality ? E.primary.countQuality.level : null,
    relabelRisk: p.pro.elliottTransparency && p.pro.elliottTransparency.relabeling ? p.pro.elliottTransparency.relabeling.risk : null,
    clarity: p.clarity.level, evidence: p.evidenceBadge.level, higherAligned: E && E.primary && E.primary.rankComponents ? E.primary.rankComponents.higherDegree >= 0.8 : null,
    patterns: p.pro.patterns.patterns.filter((x) => x.status !== "FAILED").map((x) => x.type + ":" + x.status), wyckoff: p.pro.wyckoff.phase ? p.pro.wyckoff.schematic + ":" + p.pro.wyckoff.phase : null,
    stage: p.regime.stage, vol: p.regime.volatility, alignment: p.timeframes.alignment, empirical: p.confidence.empirical && p.confidence.empirical.status === "OK" ? { n: p.confidence.empirical.n, hit: p.confidence.empirical.t1HitRate, base: p.confidence.empirical.baselineRate } : null,
    alerts: p.alerts,
    td: tdRow(p.elliottTopDown),
    proj: (() => { const pr = projRow(p.projectionWeekly && p.projectionWeekly.consumerVisible ? p.projectionWeekly : p.projection);
                   /* Explore und Motiv-Alternative leben fuer Tagestitel in der Wochenanalyse */
                   if (pr && p.projectionWeekly) { if (!pr.ex && p.projectionWeekly.exploreHighlights && p.projectionWeekly.exploreHighlights.length) pr.ex = p.projectionWeekly.exploreHighlights.length; if (!pr.xc && p.projectionWeekly.exploreCandidates && p.projectionWeekly.exploreCandidates.length) pr.xc = p.projectionWeekly.exploreCandidates.length; }
                   return pr; })()
  };
}
/** Kompakte Projektionszeile fuer Listen (nur angezeigte Thesen). */
function projRow(pr) {
  const t = pr && pr.consumerVisible ? pr.primary || pr.alternative : null;
  const mv = pr && pr.motiveAlternative ? { dir: pr.motiveAlternative.direction, ts: pr.motiveAlternative.status, hu: !!pr.motiveAlternative.highUpside } : undefined;
  const ex = pr && pr.exploreHighlights && pr.exploreHighlights.length ? pr.exploreHighlights.length : undefined;   // Anzahl Explore Highlights
  const xc = pr && pr.exploreCandidates && pr.exploreCandidates.length ? pr.exploreCandidates.length : undefined;   // Anzahl Eintraege im Candidate Explorer (Pro)
  if (!t) return pr ? { st: pr.status, mv, ex, xc } : null;
  const z = (tier) => { const x = t.zones.find((q) => q.tier === tier); return x ? [x.display.low, x.display.high] : null; };
  return { st: pr.status, tf: pr.timeframe, ty: t.type, src: t.source, dir: t.direction, ts: t.status, b: z("BASE"), x: z("EXTENDED"), e: z("EXTREME"), inv: t.invalidation ? t.invalidation.display : null, hu: !!pr.highUpside, mv, ex, xc };
}

/** Indexmitglieder (S&P 500, Nasdaq-100, Dow) als Relevanz- und Liquiditaetsfilter fuer Consumer-Reihen. */
function indexMembers() {
  const out = {};
  for (const id of ["SP500", "NDX", "DJIA"]) {
    const f = join(ROOT, "quant/data/market/index-membership", id + ".json");
    if (!existsSync(f)) continue;
    (readJson(f).members || []).forEach((m) => { (out[m.symbol] = out[m.symbol] || []).push(id); });
  }
  return out;
}

/** Consumer-Reihen (Discover/Startseite). Regeln offen, Reihenfolge nach Klarheit.
    Nur Indexmitglieder mit Kurs >= 5 $: liquide, bekannte Titel — technische Analyse
    auf illiquiden Werten ist wenig aussagekraeftig (Spreads, Luecken). */
export function discoverRows(allRows) {
  const rows = allRows.filter((x) => x.indexes && x.indexes.length && x.close >= 5);
  const bull = rows.filter((x) => x.direction === "BULLISH");
  const by = (arr, fn) => arr.slice().sort(fn).slice(0, 24).map((x) => x.t);
  return {
    generatedAt: new Date().toISOString(),
    rows: [
      { id: "near-zone", title: "Nahe einer Schlüsselzone", rule: "Aufwärtsszenario, Kurs in der Einstiegszone oder höchstens 1 ATR darüber, Szenario gültig", evidence: "DESCRIPTIVE",
        tickers: by(bull.filter((x) => x.distAtr !== null && x.distAtr <= 1 && x.status !== "INVALIDATED"), (a, b) => b.agreement - a.agreement) },
      { id: "pullback-uptrend", title: "Rücksetzer im Aufwärtstrend", rule: "Übergeordneter Aufwärtstrend intakt, aktuell Korrektur; Aufwärtsszenario", evidence: "DESCRIPTIVE",
        tickers: by(bull.filter((x) => x.structure === "CORRECTION_IN_UPTREND"), (a, b) => (a.distAtr === null ? 99 : Math.abs(a.distAtr)) - (b.distAtr === null ? 99 : Math.abs(b.distAtr))) },
      { id: "clearest", title: "Klarste Strukturen", rule: "Strukturklarheit „klar“: Verfahren gleichgerichtet, kein gemischtes Bild", evidence: "DESCRIPTIVE",
        tickers: by(rows.filter((x) => x.clarity === "CLEAR" && x.outlook !== "MIXED"), (a, b) => Math.abs(b.agreement) - Math.abs(a.agreement)) },
      { id: "breakouts", title: "Ausbrüche beobachten", rule: "Chartformation mit bestätigtem Ausbruch oder gehaltenem Rücktest, Aufwärtsszenario", evidence: "DESCRIPTIVE",
        tickers: by(rows.filter((x) => x.patterns.some((p) => /BREAKOUT/.test(p)) && x.direction === "BULLISH"), (a, b) => b.agreement - a.agreement) },
      { id: "clear-elliott", title: "Klare Elliott-Strukturen", rule: "Elliott anwendbar (hoch), Count Quality hoch, geringes Neuzuordnungs-Risiko — beschreibt die Struktur; vorab registriert geprüft, kein Prognosevorteil", evidence: "DESCRIPTIVE",
        tickers: by(rows.filter((x) => x.elliottApplicable === "HIGH" && x.countQuality === "HIGH" && x.relabelRisk === "LOW"), (a, b) => Math.abs(b.agreement) - Math.abs(a.agreement)) },
      { id: "higher-degree", title: "Großes und kleines Bild gleichgerichtet", rule: "Elliott-Zählung passt zum höheren Grad; Wochen- und Tagesbild nicht gegenläufig — beschreibend; der höhere Grad brachte vorab registriert geprüft keinen Vorteil (H4)", evidence: "DESCRIPTIVE",
        tickers: by(rows.filter((x) => x.higherAligned && x.alignment !== "COUNTER_TREND" && x.elliottApplicable !== "LOW" && x.outlook !== "MIXED"), (a, b) => Math.abs(b.agreement) - Math.abs(a.agreement)) },
      { id: "reversal", title: "Mögliche Trendwenden", rule: "Abwärtstrend, aber bullische Formation in Bildung oder Ausbruch bzw. Wyckoff-Akkumulation ab Phase C", evidence: "DESCRIPTIVE",
        tickers: by(rows.filter((x) => (x.structure === "DOWNTREND_ADVANCING" || x.structure === "RALLY_IN_DOWNTREND") && (x.patterns.some((p) => /DOUBLE_BOTTOM|INVERSE_HEAD|CUP/.test(p)) || /ACCUMULATION:(C|D)/.test(x.wyckoff || ""))), (a, b) => b.agreement - a.agreement) }
    ],
    universe: "Mitglieder von S&P 500, Nasdaq-100 oder Dow Jones mit Kurs ab 5 $",
    note: "Reihen beschreiben technische Lagen, keine Empfehlungen. Für keine Reihe ist ein Prognosevorteil belegt (siehe Evidenzbericht).",
    evidenceLevels: { DESCRIPTIVE: "Beschreibt die Lage, ohne Prognoseanspruch", EXPERIMENTAL: "Neue Analyse, Wirkung nicht belegt" }
  };
}

/** Kompakte Kennzahlen der Evidenzstudie fuer die Methodikseite (nur reale Zahlen aus den Berichten). */
function evidenceSummary() {
  const out = { schemaVersion: API_VERSION, generatedAt: new Date().toISOString(), studies: {} };
  for (const [key, file] of [["weekly", "evidence-1W.json"], ["dailyGolden", "evidence-1D-golden.json"], ["dailyUniverse", "evidence-1D-universe.json"]]) {
    const f = join(EVID, file); if (!existsSync(f)) continue;
    const e = readJson(f), pick = (a) => a && { n: a.n, symbols: a.symbols, t1HitRate: a.t1HitRate, t1Ci: a.t1Ci, baselineRate: a.baselineRate, lift: a.lift, liftCiLow: a.liftCiLow, liftCiHigh: a.liftCiHigh, meanReturn: a.meanReturn, medianBarsToT1: a.medianBarsToT1, fillRate: a.fillRate };
    out.studies[key] = {
      file, generatedAt: e.generatedAt, timeframe: e.timeframe, universe: e.universe, rules: e.rules,
      overall: pick(e.overall), byPeriod: Object.fromEntries(Object.entries(e.byPeriod).map(([k, v]) => [k, pick(v)])),
      byConfidence: Object.fromEntries(Object.entries(e.byConfidence).map(([k, v]) => [k, pick(v)])),
      byTemplate: Object.fromEntries(Object.entries(e.byTemplate).map(([k, v]) => [k, pick(v)])),
      byMarketRegime: Object.fromEntries(Object.entries(e.byMarketRegime).map(([k, v]) => [k, pick(v)])),
      calibration: { passed: e.calibration.passed, brierSkill: e.calibration.brierSkill, maxReliabilityGap: e.calibration.maxReliabilityGap, gate: e.calibration.gate, testN: e.calibration.testN },
      directionHoldout: e.directionAblation && e.directionAblation.holdout,
      elliott: e.elliott && { bySetup: e.elliott.bySetup, byPeriod: e.elliott.byPeriod, bySubdivision: e.elliott.bySubdivision, byHigherDegree: e.elliott.byHigherDegree, note: e.elliott.note },
      fibonacci: e.fibonacci && { n: e.fibonacci.n, levels: e.fibonacci.levels }
    };
  }
  /* Elliott-Validierung (Master Mission II): vorab registrierte Hypothesen der Bestaetigungsstichprobe */
  const EVAL = join(ROOT, "quant/data/technical-intelligence/elliott-validation");
  for (const [key, file] of [["confirmatory", "report-confirmatory-v22-sticky.json"], ["exploratory", "report-exploratory-v22-sticky.json"]]) {
    const f = join(EVAL, file); if (!existsSync(f)) continue;
    const v = readJson(f);
    out.elliottValidation = out.elliottValidation || {};
    out.elliottValidation[key] = { file, engine: v.meta.engine, generatedAt: v.generatedAt, events: v.funnel.genericEvents, issuers: v.funnel.symbolsWithEvents,
      hypotheses: Object.fromEntries(Object.entries(v.preregisteredHypotheses).map(([k, h]) => [k, { name: h.name, est: h.est, lo: h.lo, hi: h.hi, confirmed: h.confirmed }])),
      latency: v.latency.all, stability: { relabelRate: v.stability.relabelRate, medianCountLifetimeBars: v.stability.medianCountLifetimeBars } };
  }
  return out;
}

/** Ein Titel → Produktobjekt (in Worker-Threads parallel). */
export function workCtx(workDir) {
  const ev1W = evidenceTable(join(EVID, "evidence-1W.json"));
  const ev1D = evidenceTable(join(EVID, workDir ? "evidence-1D-universe.json" : "evidence-1D-golden.json")) || evidenceTable(join(EVID, "evidence-1D-golden.json"));
  return { ev1W, ev1D, members: indexMembers(), dailyDir: workDir ? join(workDir, "tiingo", "daily") : join(ROOT, "quant/data/market/golden-preview/daily"), wdir: join(ROOT, "quant/data/market/discover-series-long") };
}
/** Optionen der Produktanalyse je Zeitebene. Einzige Quelle, auch fuer das Elliott-Register (gleiche Ausgabe wie das Produkt). */
export function productOpts(kind, C, symbol) {
  return kind === "daily"
    ? { evidenceTable: C.ev1D, weeklyEvidenceTable: C.ev1W, calibration: C.ev1D && C.ev1D.calibration, symbol, methodology: PRODUCT_METHODOLOGY }
    : { evidenceTable: C.ev1W, calibration: C.ev1W && C.ev1W.calibration, symbol, methodology: PRODUCT_METHODOLOGY };
}
/* Elliott Projection Engine, Wochen-zuerst: Fuer Titel mit Tagesanalyse wird die grosse These auf der Wochenreihe gerechnet
   (dieselbe Produktfunktion wie fuer alle Wochentitel). Nur fuer die Projektion; das Chartbild bleibt die Tagesanalyse. */
function weeklyFor(ticker, C) {
  const f = join(C.wdir, Identity.securityIdForTicker(ticker) + ".json");
  if (!existsSync(f)) return null;
  const j = readJson(f), series = weeklySeriesFromPoints(j.points || [], j.ticker);
  series.corporateActions = j.corporateActions || null;
  attachWeeklyExtremes(series, j.ticker);   // Elliott 4.0: Wochenkerzen
  if (series.length < 160) return null;
  const p = payload(series, analyzeProduct(series, productOpts("weekly", C, j.ticker)), "$", null);
  return { symbol: p.symbol, timeframe: p.timeframe, asOf: p.asOf, price: p.price, pro: { elliott: p.pro.elliott, trend: p.pro.trend, volume: p.pro.volume }, confluence: p.confluence, motiveCandidate: p.motiveCandidate, exploreCandidates: p.exploreCandidates, exploreAudit: p.exploreAudit,
           timeframes: null, dataQuality: p.dataQuality, chart: { timestamps: p.chart.timestamps, close: p.chart.close } };
}
function runUnit(u, C) {
  if (u.kind === "daily") {
    const j = readJson(join(C.dailyDir, u.f)), series = dailySeriesFromPayload(j, j.ticker);
    if (series.length < 300) return { skip: true };
    const opts = productOpts("daily", C, j.ticker);
    return { p: payload(series, analyzeProduct(series, opts), "$", opts), daily: true, pW: weeklyFor(j.ticker, C) };
  }
  const j = readJson(join(C.wdir, u.f));
  const series = weeklySeriesFromPoints(j.points || [], j.ticker);
  series.corporateActions = j.corporateActions || null;   // Kapitalmassnahmen-Beleg der Wochenreihe (Split-Aufloesung)
  attachWeeklyExtremes(series, j.ticker);   // Elliott 4.0: Wochenkerzen (Seitenkanal; Serie, ATR und Szenarien bleiben Schlusskurs)
  if (series.length < 160) return { skip: true };
  const opts = productOpts("weekly", C, j.ticker);
  return { p: payload(series, analyzeProduct(series, opts), j.currency === "USD" || !j.currency ? "$" : j.currency, C.members[j.ticker] ? opts : null) };
}
if (!isMainThread && workerData && workerData.role === "ti-build") {
  const C = workCtx(workerData.workDir);
  for (const u of workerData.units) {
    let msg;
    try { msg = runUnit(u, C); } catch (e) { msg = { error: u.f + ": " + e.message }; }
    parentPort.postMessage(Object.assign({ unit: u }, msg));
  }
  parentPort.postMessage({ done: true, rules: RULES });
}

async function main() {
  /* --europe-only [--europe ID,ID]: nur die Europa-Phase (Entwicklung und QA); US-Shards, Index und meta bleiben unberuehrt. */
  if (process.argv.includes("--europe-only")) {
    const ids = arg("europe", null), C0 = workCtx(null);
    console.log(JSON.stringify(buildEurope(C0, OUT, arg("reference", null), { only: ids ? new Set(ids.split(",").map((x) => x.trim())) : null })));
    return;
  }
  const limit = +arg("limit", "0"), workDir = arg("work-dir", null), nWorkers = Math.max(1, +arg("workers", String(cpus().length)));
  const C = workCtx(workDir), ev1W = C.ev1W, ev1D = C.ev1D;
  const shards = {}, rows = [], t0 = Date.now(), dailyDone = new Set();
  const members = C.members;
  const add = (p, f) => {
    const k = shardKey(p.symbol); (shards[k] = shards[k] || {})[p.symbol] = p;
    const row = p.withheld ? withheldIndexRow(p, f) : indexRow(p);
    if (!p.withheld) row.indexes = members[p.symbol] || [];
    if (f && f.state !== Freshness.STATES.FRESH) row.fr = Freshness.compact(f);   // fehlt = FRESH
    rows.push(row);
  };
  let dailyFiles = existsSync(C.dailyDir) ? readdirSync(C.dailyDir).filter((f) => f.endsWith(".json") && !f.startsWith("_")).sort() : [];
  if (limit) dailyFiles = dailyFiles.slice(0, limit);
  let wfiles = readdirSync(C.wdir).filter((f) => f.startsWith("ref_") && f.endsWith(".json")).sort();
  if (limit) wfiles = wfiles.slice(0, limit * 20);
  /* --only A,B,C: nur diese Titel bauen (Entwicklung und QA; nie fuer die Veroeffentlichung) */
  const only = arg("only", null) ? new Set(arg("only").split(",").map((x) => x.trim().toUpperCase()).filter(Boolean)) : null;
  if (only) { wfiles = wfiles.filter((f) => only.has(f.replace(/^ref_|\.json$/g, "").toUpperCase())); dailyFiles = dailyFiles.filter((f) => only.has(f.replace(/^ref_|\.json$/g, "").toUpperCase())); }
  /* Ticker-Wiederverwendung (quant/config/ticker-reuse-quarantine.json, IDENTITY_QUARANTINED): Name und Stamm beschreiben
     das alte Unternehmen, die Reihe einen ETF. Keine Analyse unter falscher Identitaet; gezaehlt in meta.counts.identityQuarantined. */
  const quarantine = loadIdentityQuarantine(ROOT);
  const quarantined = (f) => quarantine.has(Identity.securityIdForTicker(f.replace(/^ref_|\.json$/g, "")));
  const identityQuarantined = new Set([...wfiles, ...dailyFiles].filter(quarantined).map((f) => f.replace(/^ref_|\.json$/g, ""))).size;
  wfiles = wfiles.filter((f) => !quarantined(f)); dailyFiles = dailyFiles.filter((f) => !quarantined(f));
  /* Tagesanalyse zuerst (bestimmt, welche Titel keine Wochenanalyse brauchen) */
  const dailyTickers = new Set(dailyFiles.map((f) => { try { return readJson(join(C.dailyDir, f)).ticker; } catch (e) { return null; } }).filter(Boolean));
  const units = dailyFiles.map((f) => ({ kind: "daily", f })).concat(wfiles.filter((f) => !dailyTickers.has(f.replace(/^ref_|\.json$/g, ""))).map((f) => ({ kind: "weekly", f })));
  let weekly = 0, skipped = 0, done = 0;
  const got = new Map();          // Tagesanalyse hat Vorrang vor Wochenanalyse desselben Titels
  const handle = (m) => {
    if (m.error) { skipped++; process.stderr.write(m.error + "\n"); return; }
    if (m.skip) { skipped++; return; }
    if (m.p) { const prevP = got.get(m.p.symbol); if (!prevP || (m.daily && !prevP.daily)) got.set(m.p.symbol, { p: m.p, daily: !!m.daily, pW: m.pW || null }); }
    if (++done % 500 === 0) process.stderr.write("  " + done + "/" + units.length + " " + Math.round((Date.now() - t0) / 1000) + " s\n");
  };
  if (nWorkers === 1) { for (const u of units) { try { handle(runUnit(u, C)); } catch (e) { handle({ error: u.f + ": " + e.message }); } } }
  else {
    const parts = Array.from({ length: nWorkers }, () => []);
    units.forEach((u, i) => parts[i % nWorkers].push(u));
    await Promise.all(parts.map((part) => new Promise((resolve, reject) => {
      const w = new Worker(new URL(import.meta.url), { workerData: { role: "ti-build", units: part, workDir, dump: DUMP } });
      w.on("message", (m) => { if (m.done) { Object.assign(RULES, m.rules); resolve(); } else handle(m); });
      w.on("error", reject); w.on("exit", (code) => { if (code !== 0) reject(new Error("worker exit " + code)); });
    })));
  }
  /* ---- Elliott Projection Engine: Relative Staerke im Querschnitt, Thesen, Lebenszyklus (nur angezeigte Thesen) */
  const projStats = projectAll(got);
  [...got.keys()].sort().forEach((t) => { const g = got.get(t); if (g.daily) dailyDone.add(t); else weekly++; add(g.p, g.f); });
  Object.keys(shards).forEach((k) => { shards[k] = Object.fromEntries(Object.keys(shards[k]).sort().map((t) => [t, shards[k][t]])); });
  // ---- Alerts gegen den vorherigen Index (Mission IV §51: nie aus Methoden-/Engine-Wechsel, nur bei neuen Marktdaten)
  const idxPath = join(OUT, "index.json.gz");
  /* Code-Review M2: Versionsnummern allein reichen nicht (Levels, Dow, Muster, Momentum ohne eigene Version). Der Schluessel
     enthaelt deshalb zusaetzlich einen Hash ueber alle Engine-Dateien und die verwendeten Evidenz-Tabellen. */
  const codeHash = createHash("sha256");
  for (const d of ["quant/engines/technical/ti", "quant/engines/technical/elliott"]) readdirSync(join(ROOT, d)).filter((f) => f.endsWith(".js")).sort().forEach((f) => codeHash.update(f).update(readFileSync(join(ROOT, d, f))));
  ["evidence-1W.json", "evidence-1D-golden.json", "evidence-1D-universe.json"].forEach((f) => { if (existsSync(join(EVID, f))) codeHash.update(f).update(readFileSync(join(EVID, f))); });
  const methodologyKey = JSON.stringify({ bundle: TI.BUNDLE_VERSION, api: API_VERSION, methodology: PRODUCT_METHODOLOGY, elliott: EV3.ENGINE_VERSION, rules: Patterns.RULE_SET_VERSION, scenario: Scenario.ENGINE_VERSION, code: codeHash.digest("hex").slice(0, 16) });
  let prevIdx = null;
  if (existsSync(idxPath)) { try { const j = JSON.parse(gunzipSync(readFileSync(idxPath)).toString()); prevIdx = { methodologyKey: j.methodologyKey || null, rows: j.rows }; } catch (e) { prevIdx = null; } }
  const run = Alerts.diffRun(prevIdx, { methodologyKey, rows });
  const alerts = run.events, prev = prevIdx ? prevIdx.rows : [];
  /* Elliott-Alarme (Owner 23.11.2026): nur gegen den letzten Lauf derselben Methodik (sonst wuerde jeder Engine-Wechsel als Neuzaehlung gemeldet) */
  const prevBy = new Map(prevIdx && prevIdx.methodologyKey === methodologyKey ? prevIdx.rows.map((x) => [x.t, x]) : []);
  const elliottEvents = rows.flatMap((x) => eventsFor(prevBy.get(x.t), x));
  // ---- schreiben
  mkdirSync(join(OUT, "shards"), { recursive: true });
  Object.entries(shards).forEach(([k, inst]) => gz(join(OUT, "shards", k + ".json.gz"), { schemaVersion: API_VERSION, shard: k, instruments: inst }));
  /* Verwaiste Shards entfernen (Titel, die aus dem Produkt gefallen sind). Nur nach einem vollstaendigen Lauf: --limit/--only schreiben absichtlich nur einen Teil. */
  if (!limit && !only) { const gone = pruneStaleShards(OUT, Object.keys(shards)); if (gone.length) console.log("[ti] verwaiste Shards entfernt: " + gone.join(", ")); }
  gz(idxPath, { schemaVersion: API_VERSION, generatedAt: new Date().toISOString(), methodologyKey, rows });
  writeFileSync(join(OUT, "rules-catalog.json"), JSON.stringify({ schemaVersion: API_VERSION, ruleSet: Patterns.RULE_SET_VERSION, rules: RULES }, null, 1));
  writeFileSync(join(OUT, "discover-rows.json"), JSON.stringify(discoverRows(rows), null, 1));
  writeFileSync(join(OUT, "elliott-events.json"), JSON.stringify({ schemaVersion: "vu-elliott-events-1", generatedAt: new Date().toISOString(), comparable: prevBy.size > 0, count: elliottEvents.length, events: elliottEvents.slice(0, 3000) }, null, 1));
  writeFileSync(join(OUT, "alerts.json"), JSON.stringify({ schemaVersion: API_VERSION, generatedAt: new Date().toISOString(), previousIndex: prev.length > 0, suppressed: run.suppressed, skippedUnchanged: run.skippedUnchanged, events: alerts.slice(0, 2000) }, null, 1));
  const meta = {
    schemaVersion: API_VERSION, resultSchema: TI.SCHEMA_VERSION, bundle: TI.BUNDLE_VERSION, generatedAt: new Date().toISOString(),
    methodology: "quant/methodology/technical-intelligence-v2.json", elliott: { engine: PRODUCT_METHODOLOGY.elliottEngine, status: "EXPERIMENTAL_STRUCTURE_MODEL", confluenceWeight: 0, report: "docs/technical-intelligence/ELLIOTT_ENGINE32_REPORT.md" },
    counts: { daily: dailyDone.size, weekly, skipped, shards: Object.keys(shards).length, identityQuarantined },
    sources: { daily: workDir ? "kanonische Tageshistorie (work-dir)" : "golden-preview (5 Titel)", weekly: "discover-series-long (Wochenschluss, ohne Volumen)" },
    evidence: { weekly: ev1W ? { file: ev1W.source, generatedAt: ev1W.generatedAt, calibrationPassed: ev1W.calibration.passed } : null, daily: ev1D ? { file: ev1D.source, generatedAt: ev1D.generatedAt, calibrationPassed: ev1D.calibration.passed } : null },
    paths: Object.fromEntries(Object.entries({ evidenceSummary: "evidence-summary.json", rulesCatalog: "rules-catalog.json", index: "index.json.gz", shard: "shards/<XX>.json.gz", discoverRows: "discover-rows.json", alerts: "alerts.json", methodEvidence: "method-evidence.json" }).map(([k, v]) => [k, "/quant/data/technical-intelligence/v3/" + v])),
    migration: "docs/technical-intelligence/API_V3_MIGRATION.md",
    runtimeSec: Math.round((Date.now() - t0) / 1000)
  };
  meta.projection = projStats;
  if (!only) meta.markets = buildMarkets(C, OUT, arg("reference", null));
  if (!only) meta.europe = buildEurope(C, OUT, arg("reference", null));
  meta.paths.projectionTheses = "/quant/data/technical-intelligence/v3/projection-theses.json";
  meta.paths.markets = "/quant/data/technical-intelligence/v3/markets/index.json";
  meta.paths.europe = "/quant/data/technical-intelligence/v3/europe/index.json";
  writeFileSync(join(OUT, "meta.json"), JSON.stringify(meta, null, 1));
  writeFileSync(join(OUT, "evidence-summary.json"), JSON.stringify(evidenceSummary(), null, 1));
  const me = join(ROOT, "quant/methodology/technical-method-evidence.json");
  if (existsSync(me)) writeFileSync(join(OUT, "method-evidence.json"), JSON.stringify(Object.assign({ schemaVersion: API_VERSION }, readJson(me)), null, 1));
  console.log(JSON.stringify(meta.counts), meta.runtimeSec + " s", alerts.length + " Alerts");
}

/** Leitmaerkte (Elliott-Neustart Schritt 2, Owner 22.11.2026): dieselbe Produktanalyse wie fuer Aktien auf den Wochenschluessen der
    Multi-Asset-Reihen; je Markt eine Datei v3/markets/<ID>.json.gz (Form eines Shards) und v3/markets/index.json fuer die Startseite.
    Keine Relative Staerke (kein Aktien-Querschnitt), kein Wertpapierstamm; Datenstand nach derselben Richtlinie. */
export function buildMarkets(C, out = OUT, reference = null) {
  const ref = reference || Freshness.lastCompletedSession(new Date().toISOString());
  const rows = [], skipped = [];
  mkdirSync(join(out, "markets"), { recursive: true });
  let prevM = new Map(); try { prevM = new Map((readJson(join(out, "markets", "index.json")).rows || []).map((x) => [x.t, x])); } catch (e) { prevM = new Map(); }
  for (const m of MARKETS) {
    const ms = marketSeries(m);
    if (!ms || ms.series.length < 160) { skipped.push({ id: m.id, reason: ms ? "SHORT_HISTORY" : "NO_SERIES" }); continue; }
    let p = payload(ms.series, analyzeProduct(ms.series, productOpts("weekly", C, m.id)), "$", null);
    const f = freshnessOf(p, { reference: ref, master: new Map() });
    p.freshness = shardBlock(f);
    p.projection = projectFor(p, null);
    if (f.withheld) p = withholdPayload(p, f);
    p.market = { id: m.id, name: m.name, via: m.via, group: m.group, source: ms.source };
    if (p.elliottTopDown && p.elliottTopDown.status === "OK") { const tw = p.elliottTopDown.rw = tailwind(p.chart.close, null);
      p.elliottTopDown.score = tw ? SetupScore.score({ rs: null, trend: tw.trend, mom: tw.mom, elliott: SetupScore.planDir(p.elliottTopDown.path) }) : null; }
    gz(join(out, "markets", m.id + ".json.gz"), { schemaVersion: API_VERSION, shard: "markets", instruments: { [m.id]: p } });
    const row = p.withheld ? withheldIndexRow(p, f) : indexRow(p);
    if (f.state !== Freshness.STATES.FRESH) row.fr = Freshness.compact(f);
    rows.push(Object.assign(row, { n: m.name, via: m.via, group: m.group }));
  }
  const events = rows.flatMap((x) => eventsFor(prevM.get(x.t), x));
  const doc = { schemaVersion: API_VERSION, version: MARKETS_VERSION, generatedAt: new Date().toISOString(), reference: ref, rows, skipped, events,
    note: "Indizes über ETFs (kein lizenzierter Indexkurs), Krypto, Edelmetalle und Energie aus den Multi-Asset-Reihen; Wochenschluss, gleiche Analyse wie bei Aktien." };
  writeFileSync(join(out, "markets", "index.json"), JSON.stringify(doc, null, 1));
  return { count: rows.length, skipped: skipped.length };
}

/** Europa-Aktien (Owner-Freigabe 20.12.2026): dieselbe Produktanalyse wie fuer US-Wochentitel auf den Euro-Wochenschluessen der
    Europa-Kurshistorie (scripts/technical/lib/ti-europe.mjs). Je Aktie v3/europe/<securityId>.json.gz (Form eines Shards), dazu
    v3/europe/index.json mit allen Zeilen und jedem ausgelassenen Titel samt Grund (die Seite zeigt ihn im Zustand „nicht verfügbar“).
    Keine Relative Staerke im US-Querschnitt (eigener Markt), kein US-Stamm; Datenstand nach derselben Richtlinie. US-Ausgaben bleiben unberuehrt. */
export function buildEurope(C, out = OUT, reference = null, opts = {}) {
  const manifest = europeManifest();
  if (!manifest) return { count: 0, skipped: 0, reason: "EUROPE_MANIFEST_MISSING" };
  const ref = reference || Freshness.lastCompletedSession(new Date().toISOString());
  const fx = fxLayer(), catalog = europeCatalog(), rows = [], skipped = [], dir = join(out, "europe");
  mkdirSync(dir, { recursive: true });
  let ids = europeIds(manifest);
  if (opts.only) ids = ids.filter((id) => opts.only.has(id));
  const keep = new Set();
  for (const id of ids) {
    const w = europeWeekly(id, { manifest, fx, catalog });
    const cat = catalog.get(id) || {}, who = { t: id, n: cat.name || null, d: cat.ticker || null };
    if (!w.ok) { skipped.push(Object.assign(who, { reason: w.reason, text: w.text })); continue; }
    let p;
    try { p = payload(w.series, analyzeProduct(w.series, productOpts("weekly", C, id)), "€", null); }
    catch (e) { skipped.push(Object.assign(who, { reason: "ANALYSIS_FAILED", text: "Die Analyse konnte für diese Aktie nicht gerechnet werden." })); continue; }
    const f = freshnessOf(p, { reference: ref, master: new Map() });
    p.freshness = shardBlock(f);
    p.projection = projectFor(p, null);
    if (f.withheld) p = withholdPayload(p, f);
    p.europe = w.info;
    if (p.elliottTopDown && p.elliottTopDown.status === "OK") { const tw = p.elliottTopDown.rw = tailwind(p.chart.close, null);
      p.elliottTopDown.score = tw ? SetupScore.score({ rs: null, trend: tw.trend, mom: tw.mom, elliott: SetupScore.planDir(p.elliottTopDown.path) }) : null; }
    gz(join(dir, id + ".json.gz"), { schemaVersion: API_VERSION, shard: "europe", instruments: { [id]: p } });
    keep.add(id + ".json.gz");
    const row = p.withheld ? withheldIndexRow(p, f) : indexRow(p);
    if (f.state !== Freshness.STATES.FRESH) row.fr = Freshness.compact(f);
    rows.push(Object.assign(row, { n: w.info.name, d: w.info.ticker, mic: w.info.mic, oc: w.info.originalCurrency }));
  }
  /* Verwaiste Dateien (Titel, die aus der Analyse gefallen sind) nur nach einem vollstaendigen Lauf entfernen. */
  if (!opts.only) for (const f of readdirSync(dir)) if (f.endsWith(".json.gz") && !keep.has(f)) rmSync(join(dir, f));
  const doc = { schemaVersion: API_VERSION, version: EUROPE_VERSION, generatedAt: new Date().toISOString(), reference: ref, currency: "EUR", rows, skipped,
    note: "Europäische Aktien: Wochenschluss in Euro aus der veröffentlichten Europa-Kurshistorie (Marketstack/Fiscal), gleiche Analyse wie bei US-Aktien, ohne Volumen und ohne Hoch/Tief." };
  writeFileSync(join(dir, "index.json"), JSON.stringify(doc, null, 1));
  return { count: rows.length, skipped: skipped.length };
}

/** Projektionen aller Titel (Hauptthread: braucht den Querschnitt der Relativen Staerke) und Lebenszyklus-Store. */
function projectAll(got) {
  const rs = rsRanks([...got].map(([t, g]) => [t, rsInput(g.pW || g.p)]));
  const items = [], stats = { version: PROJECTION_VERSION, store: STORE_SCHEMA, status: {}, consumerVisible: 0, types: {}, highUpside: 0, weeklyForDaily: 0 };
  /* Datenstand-Richtlinie: Bezugstag = letzte abgeschlossene Sitzung (--reference zum Nachrechnen), Zustand je Titel aus der letzten Bar */
  const reference = arg("reference", null) || Freshness.lastCompletedSession(new Date().toISOString()), master = loadMaster(), FS = newStats(reference);
  if (!validReference(reference)) throw new Error("--reference muss JJJJ-MM-TT sein: " + reference);
  for (const [t, g] of got) {
    g.f = freshnessOf(g.p, { reference, master });
    g.p.freshness = shardBlock(g.f);
  }
  const freshOf = (t) => { const f = got.get(t).f; return Object.assign(Freshness.compact(f), { withheld: f.withheld }); };
  for (const [t, g] of got) {
    g.p.projection = projectFor(g.p, rs.get(t) || null);
    if (g.pW && g.pW.elliottTopDown && !g.p.elliottTopDown) g.p.elliottTopDown = g.pW.elliottTopDown;   // Tagesanalyse: grosser Grad aus der Wochenreihe
    /* Rückenwind neben der Zaehlung: Trend, Momentum, Relative Staerke (Wochenchart, RS-Perzentil aus demselben Querschnitt) */
    if (g.p.elliottTopDown && g.p.elliottTopDown.status === "OK") { const wk = g.pW || g.p, rr = rs.get(t); g.p.elliottTopDown.rw = wk.timeframe === "1W" ? tailwind(wk.chart.close, rr ? rr.rank : null) : null;
      /* Setup-Score (Owner 24.11.2026): Relative Staerke, Trend, Momentum und Richtung des Elliott-Plans, Gewichte fest (setup-score.js) */
      const tw = g.p.elliottTopDown.rw; g.p.elliottTopDown.score = tw ? SetupScore.score({ rs: tw.rs, trend: tw.trend, mom: tw.mom, elliott: SetupScore.planDir(g.p.elliottTopDown.path) }) : null; }
    items.push({ symbol: t, tf: g.p.timeframe, proj: g.p.projection, bars: { t: g.p.chart.timestamps, c: g.p.chart.close }, asOf: g.p.asOf, freshness: freshOf(t) });
    if (g.pW) {
      g.p.projectionWeekly = projectFor(g.pW, rs.get(t) || null); stats.weeklyForDaily++;
      items.push({ symbol: t, tf: "1W", proj: g.p.projectionWeekly, bars: { t: g.pW.chart.timestamps, c: g.pW.chart.close }, asOf: g.pW.asOf, freshness: freshOf(t) });
    }
  }
  if (DUMP) {
    const lines = [];
    for (const [t, g] of got) {
      const A = g.pW ? g.pW.exploreAudit : g.p.exploreAudit, pr = g.p.projectionWeekly || g.p.projection, pin = projectionInput(g.pW || g.p, rs.get(t) || null);
      if (!A) continue;
      const th = (x) => x && x.zones ? { type: x.type, dir: x.direction, key: x.key } : null;
      lines.push(JSON.stringify({ t, tf: (g.pW || g.p).timeframe, daily: !!g.daily, close: (g.pW || g.p).price.close, trend: pin.trend, structureVote: pin.structureVote, rs: pin.rs ? pin.rs.rank : null,
        status: pr.status, consumerVisible: pr.consumerVisible, primary: th(pr.primary), alternative: th(pr.alternative), motive: pr.motiveAlternative ? { type: pr.motiveAlternative.type, dir: pr.motiveAlternative.direction } : null,
        splitRes: (g.pW || g.p).dataQuality && (g.pW || g.p).dataQuality.splitResolution ? (g.pW || g.p).dataQuality.splitResolution.status : null,
        pool: A.pool, reason: A.reason, eligible: A.eligible, legacy: A.legacy, cands: A.cands, wave3: A.wave3,
        legacyShown: (pr.explore || []).map((x) => ({ key: x.key, type: x.type, dir: x.direction, ms: x.roadmap && x.roadmap.structure ? x.roadmap.structure.state : null })) }));
    }
    writeFileSync(DUMP, lines.join("\n") + "\n");
  }
  /* oeffentlich nur Herkunft und Grund der Motiv-Suche, nicht das ganze Kandidatenobjekt */
  for (const [, g] of got) {
    if (g.p.motiveCandidate) g.p.motiveCandidate = { reason: g.p.motiveCandidate.reason, rank: g.p.motiveCandidate.rank, pool: g.p.motiveCandidate.pool };
    const X = g.pW ? g.pW.exploreCandidates : g.p.exploreCandidates;
    if (X) { const pr = g.p.projectionWeekly || g.p.projection; g.p.exploreCandidates = { version: X.version, reason: X.reason, pool: X.pool, eligible: X.eligible, highlights: pr && pr.exploreHighlights ? pr.exploreHighlights.length : 0, candidates: pr && pr.exploreCandidates ? pr.exploreCandidates.length : 0 }; }
  }
  const storePath = join(OUT, "projection-theses.json");
  let prev = null; if (existsSync(storePath)) { try { prev = readJson(storePath); } catch (e) { prev = null; } }
  const versions = { projection: PROJECTION_VERSION, elliott: EV3.ENGINE_VERSION, ruleSet: Patterns.RULE_SET_VERSION, api: API_VERSION };
  const adv = advanceStore(prev, items, versions);
  for (const it of items) {
    attachLifecycle(it.proj, adv.bySymbol.get(it.symbol + "|" + it.tf));
    delete it.proj.exploreKeys;   // nur fuer den Lebenszyklus-Store, nicht veroeffentlicht
    /* zurueckgehaltene Titel: die vollstaendige These lebt im Lebenszyklus-Store weiter; veroeffentlicht wird nur der Zustand (siehe unten) */
    if (it.freshness && it.freshness.withheld) { stats.status.WITHHELD = (stats.status.WITHHELD || 0) + 1; continue; }
    stats.status[it.proj.status] = (stats.status[it.proj.status] || 0) + 1;
    if (it.proj.motiveAlternative) { stats.motiveAlternative = (stats.motiveAlternative || 0) + 1; const d = "motive" + it.proj.motiveAlternative.direction; stats[d] = (stats[d] || 0) + 1; if (it.proj.motiveAlternative.highUpside) stats.motiveHighUpside = (stats.motiveHighUpside || 0) + 1; }
    if (it.proj.consumerVisible) { stats.consumerVisible++; const k = (it.proj.primary || it.proj.alternative).type; stats.types[k] = (stats.types[k] || 0) + 1; if (it.proj.highUpside) stats.highUpside++; if (it.proj.alternative) stats.normalAlternative = (stats.normalAlternative || 0) + 1; }
    if (it.proj.guardrails && it.proj.guardrails.flags.some((f) => f.code === "SPLIT_SUSPICION_RESOLVED")) stats.splitResolved = (stats.splitResolved || 0) + 1;
    /* Explore Highlights und Candidate Explorer: Produkt-Gesundheitsmass (beschreibend, keine Vorhersage, nie Auswahlkriterium) */
    const HL = it.proj.exploreHighlights || [], CD = it.proj.exploreCandidates || [];
    if (HL.length || CD.length) {
      const S = stats.explore = stats.explore || { highlights: { securities: 0, theses: 0, perSecurity: {}, direction: {}, type: {}, pattern: {}, failedSet: {}, rankPct: { "0-10": 0, "10-25": 0, "25-50": 0, "50-100": 0 },
                                                                   contextAgreement: {}, extendedMove: {}, extremeMove: {} },
                                                    candidates: { securities: 0, entries: 0, perSecurity: {}, direction: {}, type: {}, failedSet: {} } };
      const bucket = (v) => (v < 0.5 ? "<50%" : v < 1 ? "50-100%" : v < 2.5 ? "100-250%" : v < 5 ? "250-500%" : v < 10 ? "500-1000%" : ">1000%");
      const move = (th, tier) => { const z = th.zones.find((x) => x.tier === tier); return z ? Math.abs(z.mid / it.proj.close - 1) : null; };
      if (HL.length) {
        const H = S.highlights; H.securities++; H.theses += HL.length; H.perSecurity[HL.length] = (H.perSecurity[HL.length] || 0) + 1;
        for (const th of HL) {
          H.direction[th.direction] = (H.direction[th.direction] || 0) + 1; H.type[th.type] = (H.type[th.type] || 0) + 1; H.pattern[th.pattern] = (H.pattern[th.pattern] || 0) + 1;
          H.failedSet[th.curation.failedSet] = (H.failedSet[th.curation.failedSet] || 0) + 1;
          const q = th.pool.rank / th.pool.size; H.rankPct[q < 0.1 ? "0-10" : q < 0.25 ? "10-25" : q < 0.5 ? "25-50" : "50-100"]++;
          H.contextAgreement[th.curation.contextAgreement] = (H.contextAgreement[th.curation.contextAgreement] || 0) + 1;
          const ex = move(th, "EXTENDED"), xt = move(th, "EXTREME");
          if (ex !== null) H.extendedMove[th.direction + " " + bucket(ex)] = (H.extendedMove[th.direction + " " + bucket(ex)] || 0) + 1;
          if (xt !== null) H.extremeMove[th.direction + " " + bucket(xt)] = (H.extremeMove[th.direction + " " + bucket(xt)] || 0) + 1;
        }
      }
      if (CD.length) {
        const C = S.candidates; C.securities++; C.entries += CD.length; C.perSecurity[CD.length] = (C.perSecurity[CD.length] || 0) + 1;
        for (const th of CD) { C.direction[th.direction] = (C.direction[th.direction] || 0) + 1; C.type[th.type] = (C.type[th.type] || 0) + 1; C.failedSet[th.curation.failedSet] = (C.failedSet[th.curation.failedSet] || 0) + 1; }
      }
    }
  }
  /* Datenstand-Richtlinie: betroffene Thesen zaehlen (vor dem Zurueckhalten), dann die laufende These aus den Produktdaten nehmen */
  for (const [, g] of got) { addStats(FS, g.p, g.f); if (g.f.withheld) g.p = withholdPayload(g.p, g.f); }
  stats.freshness = FS;
  /* Systemischer Ausfall (Pipeline, Anbieter, Eingabe): nichts veroeffentlichen, laut scheitern (Ausnahme --allow-systemic-stale fuer bewusste Laeufe) */
  FS.systemic = systemicCheck(FS);
  if (FS.systemic.systemic && !process.argv.includes("--allow-systemic-stale") && !process.argv.includes("--only") && !process.argv.includes("--limit"))
    throw new Error("Datenstand-Richtlinie: " + FS.affected.titles + " von " + FS.titles + " Titeln (" + Math.round(FS.systemic.share * 100) + " %) waeren zurueckgehalten - Schwelle " + Math.round(FS.systemic.maxShare * 100) + " %. Vermutlich Datenlage (Pipeline/Anbieter/Eingang), nichts geschrieben. Bezugstag " + reference + ".");
  mkdirSync(OUT, { recursive: true });
  writeFileSync(storePath, JSON.stringify(adv.store, null, 1));
  stats.lifecycleEvents = adv.events; stats.tracked = Object.values(adv.store.theses).filter((e) => e.state !== "ARCHIVED").length;
  return stats;
}

if (isMainThread && process.argv[1] && process.argv[1].endsWith("build-technical-intelligence.mjs")) main().catch((e) => { console.error(e); process.exit(1); });
