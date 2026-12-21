// Supertrader Europa Schattenlauf (scripts/supertrader/source-faithful/research/europe-shadow-run.mjs): intern, ohne Wertentwicklung,
// unveraenderte Erkenner auf Schlusskursen. Synthetische Titel, keine Produktionsdaten.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { closeBars, runShadow, sanity, VOLUME_BLOCKED, weeklyCloses } from '../source-faithful/research/europe-shadow-run.mjs';
const require = createRequire(import.meta.url);
const EQ = require('../../../quant/engines/europe-quant.js');

function weekdays(n, from = '2024-06-03') {
  const out = [];
  for (let d = new Date(from + 'T00:00:00Z'); out.length < n; d.setUTCDate(d.getUTCDate() + 1)) if (d.getUTCDay() % 6) out.push(d.toISOString().slice(0, 10));
  return out;
}
function title(k, sessions, mutate) {
  let x = 50 + k, s = k + 7;
  let points = sessions.map((d) => { s = (s * 16807) % 2147483647; x *= 1 + 0.0006 + ((s / 2147483647) - 0.5) * 0.04; return [d, Math.round(x * 100) / 100]; });
  if (mutate) points = mutate(points);
  const verdict = EQ.assess({ points, sessions });
  return { row: { securityId: 'ref_T' + k + '_DE_XETR', ticker: 'T' + k + '.DE', mic: 'XETR' }, points, verdict };
}
const next = (mic, d) => { const t = new Date(Date.parse(d + 'T00:00:00Z') + 864e5); while (!(t.getUTCDay() % 6)) t.setUTCDate(t.getUTCDate() + 1); return t.toISOString().slice(0, 10); };

test('ES-1 Schlusskurs-Balken: OHLC = Schluss, Volumen fehlt (NaN, nie 0)', () => {
  const b = closeBars([['2026-01-02', 10]])[0];
  assert.deepEqual([b.open, b.high, b.low, b.close], [10, 10, 10, 10]);
  assert.ok(Number.isNaN(b.volume));
  assert.deepEqual(weeklyCloses([['2026-01-05', 1], ['2026-01-09', 2], ['2026-01-12', 3]]).map((w) => w.close), [2, 3]);
});

test('ES-2 nur Titel mit bestandenem Quant-Tor am letzten Handelstag; Volumenmethoden gesperrt; kein Fehler, keine Rendite', () => {
  const sessions = weekdays(560);
  const titles = Array.from({ length: 210 }, (_, k) => title(k, sessions));
  titles.push(title(900, sessions, (p) => p.filter((_, i) => i % 12)));               // Luecken
  titles.push(title(901, sessions, (p) => p.slice(0, -1)));                            // nicht am letzten Tag
  titles.push({ row: { securityId: 'ref_X_DE_XETR', mic: 'XETR' }, verdict: null });  // ohne Reihe
  const r = runShadow({ titles, benchmark: null, nextSessionOf: next });
  assert.equal(r.coverage.admitted, 210);
  assert.equal(r.coverage.excluded['QUANT_GATE:TOO_MANY_GAPS'], 1);
  assert.equal(r.coverage.excluded.NOT_AT_LAST_SESSION, 1);
  assert.equal(r.coverage.excluded.SERIES_UNAVAILABLE, 1);
  for (const id of VOLUME_BLOCKED) { assert.equal(r.methods[id].dataMode, 'DATA_BLOCKED_NO_VOLUME'); assert.equal(r.methods[id].evaluated, 0); }
  assert.equal(r.totals.errors, 0, JSON.stringify(Object.values(r.methods).flatMap((m) => m.errorSamples)));
  assert.equal(r.totals.sanityFailures, 0);
  assert.equal(r.methods.SF_TURTLE_S1.evaluated, 210);
  assert.equal(r.visibility, 'INTERNAL_ONLY');
  assert.equal(r.publicationReady, false);
  assert.equal(r.performanceComputed, false);
  assert.doesNotMatch(JSON.stringify(r), /"(return|cagr|sharpe|profit|pnl|equity)"/i);
  // deterministisch
  assert.deepEqual(runShadow({ titles, benchmark: null, nextSessionOf: next }), r);
});

test('ES-3 Plausibilitaet: nicht endliche oder nicht positive Marken werden gezaehlt', () => {
  assert.deepEqual(sanity({ levels: { trigger: 10 }, pivot: { level: 10, distance: 0.02 } }), []);
  assert.ok(sanity({ levels: { trigger: NaN }, pivot: { level: 10, distance: 0.02 } }).includes('NONFINITE:levels.trigger'));
  assert.ok(sanity({ levels: { stopReference: -1 } }).includes('LEVEL_NOT_POSITIVE:stopReference'));
  assert.ok(sanity({ levels: {}, pivot: { level: 10, distance: 3 } }).includes('PIVOT_DISTANCE_IMPLAUSIBLE'));
});

test('ES-4 der Bericht landet nie in einem oeffentlichen Datenpfad; --out ist Pflicht', () => {
  const script = fileURLToPath(new URL('../source-faithful/research/europe-shadow-run.mjs', import.meta.url));
  const none = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  assert.equal(none.status, 2);
  const pub = spawnSync(process.execPath, [script, '--out', fileURLToPath(new URL('../../../supertrader/europe-shadow', import.meta.url))], { encoding: 'utf8' });
  assert.equal(pub.status, 2);
  assert.match(pub.stderr, /nicht unter supertrader/);
  const src = readFileSync(script, 'utf8');
  assert.doesNotMatch(src, /runPortfolio|simulate\(|backtest\.mjs/, 'kein Backtest, keine Wertentwicklung');
});

test('ES-5 quant-europe.yml legt den Schattenbericht nur als Lauf-Artefakt ab und committet ihn nie', () => {
  const wf = readFileSync(fileURLToPath(new URL('../../../.github/workflows/quant-europe.yml', import.meta.url)), 'utf8');
  const run = wf.split('\n').filter((l) => /^\s*run:.*node .*europe-shadow-run\.mjs/.test(l));
  assert.equal(run.length, 1);
  assert.match(run[0], /--out "\$RUNNER_TEMP\/europe-shadow"/);
  for (const l of wf.split('\n').filter((x) => /git add/.test(x))) assert.doesNotMatch(l, /shadow|supertrader/);
  assert.doesNotMatch(wf, /^\s*schedule:/m);
});
