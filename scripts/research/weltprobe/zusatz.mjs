#!/usr/bin/env node
/**
 * Weltprobe, Zusatzrechnungen NACH EINSICHT (Protokoll §10, kein Urteil): Preis von 20 % p. a., Weltmischung, echte Faktor-ETFs gegen SPY.
 *   node scripts/research/weltprobe/zusatz.mjs --reihen DIR/reihen-heute.json --quote DIR/ergebnis-quote.json
 */
import fs from 'node:fs';
import { stats, compare } from './engine.mjs';
const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1];
const q = (x) => (x * 100).toFixed(1).padStart(6), U = JSON.parse(fs.readFileSync(a.reihen, 'utf8')).USA;
console.log('Fester Hebel auf den Kern, USA, monatlich, Kredit Geldmarkt + 1,5 %');
for (const from of ['196307', '199401']) for (const h of [1, 1.5, 2, 2.5, 3]) {
  const lev = (r) => r.map((x, i) => (x === null ? null : Math.max(-1, h * x + (1 - h) * U.rf[i] - Math.max(0, h - 1) * 0.015 / 12))), k = lev(U.kern), m = lev(U.mkt), idx = U.months.map((_, i) => i).filter((i) => U.months[i] >= from && k[i] !== null && m[i] !== null);
  const x = stats(k, U.rf, idx), y = stats(m, U.rf, idx); console.log(from, 'Hebel', h, 'Kern', q(x.cagr), 'max. Verlust', q(x.maxDD), '| Markt mit gleichem Hebel', q(y.cagr), q(y.maxDD));
}
console.log('\nFaktor-ETFs gegen SPY, Gesamtrendite nach Fondskosten, gemeinsamer Zeitraum');
const dir = new URL('../../../vorsorge/data/series/', import.meta.url);
const pairs = (t) => { const w = JSON.parse(fs.readFileSync(new URL(t + '.json', dir), 'utf8')).total.weekly; let day = Date.parse(w.t0) / 864e5; return w.v.map((v, i) => [new Date((day += w.dt[i]) * 864e5).toISOString().slice(0, 10), v]); };
const spy = new Map(pairs('SPY'));
for (const t of ['MTUM', 'SPMO', 'XMMO', 'XSMO', 'PDP', 'QMOM', 'JMOM', 'FDMO', 'VFMO', 'DWAS', 'ONEO', 'QUAL', 'SPHQ', 'JQUA', 'VLUE', 'RPV', 'VFMF', 'COWZ', 'QQQ']) {
  let s; try { s = pairs(t); } catch { console.log(t, 'fehlt'); continue; }
  const c = s.filter(([d]) => spy.has(d)), y = (Date.parse(c.at(-1)[0]) - Date.parse(c[0][0])) / 31556952000, g = (v0, v1) => (v1 / v0) ** (1 / y) - 1, f = g(c[0][1], c.at(-1)[1]), b = g(spy.get(c[0][0]), spy.get(c.at(-1)[0]));
  console.log(t.padEnd(5), c[0][0], c.at(-1)[0], q(f), 'SPY', q(b), 'Abstand', q(f - b));
}
const near = (d) => [...spy.keys()].find((x) => x >= d), s0 = near('2010-01-04'), last = [...spy.keys()].at(-1), y = (Date.parse(last) - Date.parse(s0)) / 31556952000;
console.log('\nSPY', s0, last, q((spy.get(last) / spy.get(s0)) ** (1 / y) - 1));
for (const [n, v] of [['Momentum', 3425855], ['Quality', 1004036], ['Benchmark', 1695373]]) console.log('TraderFox-Bild', n, q((v / 1e5) ** (1 / 16.95) - 1));
