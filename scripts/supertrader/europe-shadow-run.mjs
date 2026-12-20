#!/usr/bin/env node
/**
 * Supertrader Europa: Schattenlauf (intern, nicht öffentlich).
 *
 * Owner-Plan: Europa startet als Schattenlauf – gerechnet und intern geprüft, nicht als Wertentwicklung gezeigt, bis er
 * validiert ist. Öffentliche Aussagen über Rendite oder Performance brauchen die Owner-Freigabe (CLAUDE.md).
 *
 * Was der Lauf tut
 *   - liest die europäischen Titel über denselben Leser wie Quant Europa (scripts/quant/build-europe-quant.mjs#
 *     loadEuropeTitles: core/europe-market-data.js, Hash-Bindung, Börsenkalender) und nimmt nur Titel, die das
 *     Quant-Tor bestehen (Historie, Lücken, kein ungeklärter Kurssprung, aktuell) UND am letzten abgeschlossenen
 *     Handelstag ihres Handelsplatzes einen Schluss haben (wie FRESHNESS im US-Tageslauf);
 *   - ruft die unveränderten Erkenner des Kandidaten-Tageslaufs (source-faithful/product/detectors.mjs) je Methode auf,
 *     nur das Muster (ohne Auswahl und Marktlage: Branchenführung und SPY gibt es für Europa nicht);
 *   - schreibt einen Prüfbericht nach --out: Zählungen, Abdeckung, Plausibilität der Marken. Keine Rendite, keine
 *     Kennzahl einer Wertentwicklung, keine Datei unter supertrader/data, keine Seite.
 *
 * Grenzen der Daten (im Bericht je Methode ausgewiesen)
 *   - Europa liefert nur Schlusskurse: Eröffnung, Hoch und Tief sind der Schluss (CLOSE_PROXY). Methoden, die Tageshochs
 *     oder -tiefs lesen, rechnen damit auf Schlusskursbasis.
 *   - Kein Volumen: Pocket Pivot und Buyable Gap-Up sind DATA_BLOCKED (ihre Regeln sind Volumenregeln); Volumenfelder
 *     anderer Methoden bleiben leer.
 *
 *   node scripts/supertrader/europe-shadow-run.mjs --out <dir> [--now ISO]
 */
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { loadEuropeTitles } from '../quant/build-europe-quant.mjs';
import { DETECTORS, momentumIndex, withNextSession } from './source-faithful/product/detectors.mjs';
import { STRATEGY_DATA_NEEDS } from './source-faithful/product/data-quality.mjs';
import { benchmarkWeekly } from './source-faithful/methods/weinstein.mjs';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const VERSION = 'supertrader-europe-shadow-1';
export const DAILY_SESSIONS = 504;
/* Volumenregeln: ohne Volumen nicht prüfbar. */
export const VOLUME_BLOCKED = Object.freeze(['SF_MOKA_POCKET_PIVOT', 'SF_MOKA_BUYABLE_GAP_UP']);
/* Methoden, deren Muster Tageshoch, -tief oder Eröffnung liest: auf Schlusskursbasis gerechnet. */
export const CLOSE_PROXY = Object.freeze(['SF_TURTLE_S1', 'SF_TURTLE_S2', 'SF_DARVAS_BOX', 'SF_MINERVINI_SEPA_VCP', 'SF_MINERVINI_POWER_PLAY',
  'SF_KK_BREAKOUT', 'SF_KK_EPISODIC_PIVOT', 'SF_KK_PARABOLIC_SHORT', 'SF_RASCHKE_HOLY_GRAIL']);
const fin = (x) => typeof x === 'number' && Number.isFinite(x);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');

/** Schlusskurs-Balken: Eröffnung, Hoch, Tief = Schluss; Volumen fehlt (NaN, nie 0 – 0 hieße „kein Umsatz“). */
export function closeBars(points) {
  return points.map(([date, close]) => ({ date, open: close, high: close, low: close, close, volume: NaN }));
}

/** Wochenschlüsse (letzter Schluss je ISO-Woche) vor dem Tagesfenster, für die Allzeithoch-Prüfung (Darvas). */
export function weeklyCloses(points) {
  const key = (d) => { const t = new Date(`${d}T00:00:00Z`); const day = (t.getUTCDay() + 6) % 7; t.setUTCDate(t.getUTCDate() - day + 3); return t.toISOString().slice(0, 10); };
  const out = new Map();
  for (const [date, close] of points) out.set(key(date), { date, close });
  return [...out.values()];
}

/** Plausibilität einer Erkennung: alle Marken endlich und positiv, Abstand zur Marke unter 100 %. */
export function sanity(det) {
  const problems = [];
  const walk = (obj, prefix) => {
    for (const [k, v] of Object.entries(obj || {})) {
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${prefix}${k}.`);
      else if (typeof v === 'number' && !Number.isFinite(v)) problems.push(`NONFINITE:${prefix}${k}`);
    }
  };
  walk(det.levels, 'levels.');
  for (const k of ['trigger', 'stopReference', 'top', 'bottom', 'resistance']) {
    const v = det.levels?.[k];
    if (v !== undefined && v !== null && !(fin(v) && v > 0)) problems.push(`LEVEL_NOT_POSITIVE:${k}`);
  }
  if (det.pivot && !(fin(det.pivot.distance) && Math.abs(det.pivot.distance) < 1)) problems.push('PIVOT_DISTANCE_IMPLAUSIBLE');
  if (det.pivot && !(fin(det.pivot.level) && det.pivot.level > 0)) problems.push('PIVOT_LEVEL_NOT_POSITIVE');
  return problems;
}

/** Ein Schattenlauf über geladene Titel (rein). titles: Ausgabe von loadEuropeTitles; nextSessionOf(mic, date). */
export function runShadow({ titles, benchmark = null, nextSessionOf }) {
  const excluded = {}, admitted = [];
  const bump = (code) => { excluded[code] = (excluded[code] || 0) + 1; };
  for (const t of titles) {
    if (!t.verdict) { bump('SERIES_UNAVAILABLE'); continue; }
    if (!t.verdict.eligible) { bump('QUANT_GATE:' + t.verdict.reasons[0].code); continue; }
    if (t.verdict.metrics.lagSessions !== 0) { bump('NOT_AT_LAST_SESSION'); continue; }
    const points = t.points, daily = points.slice(-DAILY_SESSIONS);
    admitted.push({ t, sec: { id: t.row.securityId, ticker: t.row.ticker, bars: closeBars(daily), meta: { region: 'EUROPE', mic: t.row.mic } },
      weekly: weeklyCloses(points.slice(0, -DAILY_SESSIONS)),
      listingStart: points[0][0] > '2010-01-15' ? points[0][0] : null });
  }
  const byDate = new Map();
  for (const a of admitted) { const d = a.sec.bars.at(-1).date; if (!byDate.has(d)) byDate.set(d, []); byDate.get(d).push(a.sec); }
  const momentumByDate = new Map([...byDate].map(([d, secs]) => [d, momentumIndex(secs, d)]));
  const benchWeekly = benchmark?.series ? benchmarkWeekly(benchmark.series.dates.map((date, i) => ({ date, close: benchmark.series.closes[i] }))) : null;

  const methods = {};
  for (const id of Object.keys(DETECTORS)) {
    methods[id] = { dataMode: VOLUME_BLOCKED.includes(id) ? 'DATA_BLOCKED_NO_VOLUME' : CLOSE_PROXY.includes(id) ? 'CLOSE_PROXY' : 'CLOSE',
      evaluated: 0, historyTooShort: 0, detected: 0, errors: 0, sanityFailures: 0, sanityCodes: {}, errorSamples: [], candidates: [] };
  }
  for (const a of admitted) {
    const asOf = a.sec.bars.at(-1).date;
    const ctx = { dq: { status: 'SHADOW', checks: [] }, weekly: a.weekly, momentum: momentumByDate.get(asOf), nextSession: nextSessionOf(a.sec.meta.mic, asOf),
      benchWeekly, asOf, listingStart: a.listingStart, groupTrend: null, techno: null };
    for (const [id, detect] of Object.entries(DETECTORS)) {
      const m = methods[id];
      if (m.dataMode === 'DATA_BLOCKED_NO_VOLUME') continue;
      if (a.sec.bars.length < STRATEGY_DATA_NEEDS[id].minBars) { m.historyTooShort++; continue; }
      m.evaluated++;
      let det;
      try { det = detect(a.sec, ctx); } catch (error) {
        m.errors++; if (m.errorSamples.length < 3) m.errorSamples.push({ securityId: a.sec.id, error: String(error.message || error).slice(0, 160) });
        continue;
      }
      if (!det || !det.detected) continue;
      m.detected++;
      const problems = sanity(det);
      if (problems.length) { m.sanityFailures++; for (const p of problems) m.sanityCodes[p] = (m.sanityCodes[p] || 0) + 1; }
      m.candidates.push({ securityId: a.sec.id, ticker: a.sec.ticker, asOf, patternId: det.patternId, ok: problems.length === 0 });
    }
  }
  for (const m of Object.values(methods)) {
    m.detectionShare = m.evaluated ? Math.round(m.detected / m.evaluated * 10000) / 10000 : null;
    m.candidates.sort((x, y) => (x.securityId < y.securityId ? -1 : 1));
  }
  const totalDetected = Object.values(methods).reduce((s, m) => s + m.detected, 0);
  const totalErrors = Object.values(methods).reduce((s, m) => s + m.errors, 0);
  const totalSanity = Object.values(methods).reduce((s, m) => s + m.sanityFailures, 0);
  /* Validierungsregeln des Schattenlaufs (vorab gesetzt): kein Fehler, keine unplausible Marke, keine Methode, die
     mehr als 25 % der geprüften Titel meldet (ein Erkenner, der fast alles meldet, liest die Daten falsch), und
     mindestens 200 zugelassene Titel. */
  const flooded = Object.entries(methods).filter(([, m]) => m.detectionShare !== null && m.detectionShare > 0.25).map(([id]) => id);
  const checks = {
    ADMITTED_AT_LEAST_200: admitted.length >= 200,
    NO_DETECTOR_ERRORS: totalErrors === 0,
    LEVELS_PLAUSIBLE: totalSanity === 0,
    NO_FLOODING_METHOD: flooded.length === 0,
  };
  return {
    version: VERSION, population: 'EUROPE_SHADOW', visibility: 'INTERNAL_ONLY', publicationReady: false, performanceComputed: false,
    benchmark: { id: 'DAX', state: benchmark?.state ?? 'UNAVAILABLE', reason: benchmark?.reason ?? null },
    coverage: { universe: titles.length, admitted: admitted.length, excluded, byMic: admitted.reduce((o, a) => { o[a.sec.meta.mic] = (o[a.sec.meta.mic] || 0) + 1; return o; }, {}),
      asOfDates: Object.fromEntries([...byDate].map(([d, s]) => [d, s.length]).sort()) },
    totals: { detected: totalDetected, errors: totalErrors, sanityFailures: totalSanity, floodedMethods: flooded },
    validation: { checks, status: Object.values(checks).every(Boolean) ? 'SHADOW_CHECKS_PASSED' : 'SHADOW_CHECKS_FAILED',
      note: 'Bestandene Prüfungen heißen: Die Erkenner laufen auf europäischen Schlusskursen fehlerfrei und plausibel. Sie sagen nichts über eine Wertentwicklung; die bleibt bis zur Owner-Freigabe ungerechnet und unveröffentlicht.' },
    methods,
  };
}

/** Nur zum Einordnen (keine Prüfregel): Erkennungsanteil je Methode im letzten US-Tageslauf (Muster vor Auswahl und
 *  Marktlage, also detected + technoBlocked) neben dem europäischen Anteil. */
export function usReference(file, methods) {
  if (!fs.existsSync(file)) return null;
  const idx = JSON.parse(fs.readFileSync(file, 'utf8'));
  const evaluable = (idx.dataQuality?.securities ?? 0) - (idx.dataQuality?.FAIL ?? 0);
  const rows = {};
  for (const s of idx.strategies || []) {
    const pattern = (s.counts?.detected ?? 0) + Object.values(s.counts?.technoBlocked ?? {}).reduce((a, b) => a + b, 0);
    rows[s.strategyId] = { usShare: evaluable ? Math.round(pattern / evaluable * 10000) / 10000 : null, europeShare: methods[s.strategyId]?.detectionShare ?? null };
  }
  return { asOf: idx.asOf ?? null, evaluable, methods: rows };
}

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  if (i > 0 && process.argv[i + 1]) return process.argv[i + 1];
  const eq = process.argv.find((a) => a.startsWith(`--${name}=`));
  return eq ? eq.slice(name.length + 3) : fallback;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const out = arg('out', null);
  if (!out) { console.error('--out <dir> ist Pflicht (der Schattenlauf schreibt nie in ein committetes Artefakt)'); process.exit(2); }
  const resolved = path.resolve(out);
  for (const forbidden of ['supertrader', 'quant/data', 'discover/data', 'social/data']) {
    if (resolved.startsWith(path.join(ROOT, forbidden) + path.sep) || resolved === path.join(ROOT, forbidden)) { console.error(`--out darf nicht unter ${forbidden} liegen (intern, nicht öffentlich)`); process.exit(2); }
  }
  const now = arg('now', new Date().toISOString());
  const Calendar = require(path.join(ROOT, 'core/europe-exchange-calendar.js'));
  const nextSessionOf = (mic, date) => {
    const to = new Date(Date.parse(`${date}T00:00:00Z`) + 14 * 864e5).toISOString().slice(0, 10);
    return Calendar.sessions(mic, date, to).map((x) => x.date).find((d) => d > date) ?? null;
  };
  const { titles, benchmark } = await loadEuropeTitles({ root: ROOT, now });
  const report = { ...runShadow({ titles, benchmark, nextSessionOf }), now };
  report.usReference = usReference(path.join(ROOT, 'supertrader/data/sf-candidates/index.json'), report.methods);
  report.reportSha256 = sha(JSON.stringify({ ...report, now: undefined }));
  fs.mkdirSync(resolved, { recursive: true });
  fs.writeFileSync(path.join(resolved, 'europe-shadow-report.json'), JSON.stringify(report, null, 1) + '\n');
  const m = report.methods;
  console.log(`Supertrader Europa (Schatten): ${report.coverage.admitted} von ${report.coverage.universe} Titeln zugelassen; ${report.totals.detected} Erkennungen, ${report.totals.errors} Fehler, ${report.totals.sanityFailures} unplausibel; Prüfung ${report.validation.status}`);
  for (const [id, x] of Object.entries(m)) console.log(`  ${id.padEnd(26)} ${x.dataMode.padEnd(24)} geprüft ${String(x.evaluated).padStart(4)}  erkannt ${String(x.detected).padStart(4)}  Fehler ${x.errors}`);
}
