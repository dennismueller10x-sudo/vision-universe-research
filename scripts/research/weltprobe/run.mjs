#!/usr/bin/env node
/**
 * Weltprobe, Läufe. Protokoll: docs/research/weltprobe/PROTOKOLL.md. Forschung, nicht zertifiziert.
 *   node scripts/research/weltprobe/run.mjs --phase dev     --data DIR --out DIR   (schneidet alle Daten nach 12/1993 ab und lädt nur USA)
 *   node scripts/research/weltprobe/run.mjs --phase pruefen --data DIR --out DIR   (verlangt die eingefrorene Auswahl auswahl.json)
 * --data: Zwischenspeicher der ZIP-Dateien; fehlende werden geladen.
 */
import fs from 'node:fs';
import path from 'node:path';
import { unzipFirst, SOURCE } from '../longrun/french.mjs';
import { parseMonthly, sleeve, mix, trendScore, overlay, compare, holm, subsets, BANDS, COSTS } from './engine.mjs';

const SELECTION = new URL('../../../docs/research/weltprobe/auswahl.json', import.meta.url);
export const DEV_END = '199312', DEV_START = '196307', MID = '197812';
const US = { factors: 'F-F_Research_Data_Factors', MOM: '25_Portfolios_ME_Prior_12_2', VAL: '25_Portfolios_5x5', OP: '25_Portfolios_ME_OP_5x5', INV: '25_Portfolios_ME_INV_5x5', NI: '25_Portfolios_ME_NI_5x5' };
const intl = (r) => ({ factors: `${r}_3_Factors`, MOM: `${r}_25_Portfolios_ME_Prior_12_2`, VAL: `${r}_25_Portfolios_ME_BE-ME`, OP: `${r}_25_Portfolios_ME_OP`, INV: `${r}_25_Portfolios_ME_INV` });
const REGIONS = { Europa: intl('Europe'), Japan: intl('Japan'), 'Asien-Pazifik ohne Japan': intl('Asia_Pacific_ex_Japan') };
const EM = { factors: 'Emerging_5_Factors', MOM: 'Emerging_Markets_6_Portfolios_ME_Prior_12_2', VAL: 'Emerging_Markets_6_Portfolios_ME_BE-ME', OP: 'Emerging_Markets_6_Portfolios_ME_OP', INV: 'Emerging_Markets_6_Portfolios_ME_INV' };

async function table(dir, name) {
  const f = path.join(dir, name + '.zip');
  if (!fs.existsSync(f)) { const res = await fetch(SOURCE + name + '_CSV.zip'); if (!res.ok) throw new Error('DOWNLOAD ' + name + ' ' + res.status); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(f, Buffer.from(await res.arrayBuffer())); }
  return parseMonthly(unzipFirst(fs.readFileSync(f)));
}
async function load(files, dir, cut = '999999') {
  const t = {}; for (const [k, n] of Object.entries(files)) t[k] = await table(dir, n);
  const months = [...t.factors.get('Mkt-RF').keys()].filter((m) => m <= cut), g = (c) => months.map((m) => t.factors.get(c).get(m) ?? null);
  const rf = g('RF'), x = g('Mkt-RF');
  return { t, months, rf, mkt: x.map((v, i) => (v === null || rf[i] === null ? null : v + rf[i])) };
}
const sl = (D, kinds, band, grid) => Object.fromEntries(kinds.map((k) => [k, sleeve(k, D.t[k], band, D.months, grid)]));
const OVERLAYS = [0, 0.5, 1].flatMap((lo) => [1, 1.25, 1.5, 1.75, 2].map((hi) => ({ lo, hi }))).filter((o) => o.hi > o.lo || o.lo === 1);
const slim = ({ d, idx, ...x }) => x;

async function dev(dir, out) {
  const D = await load(US, dir, DEV_END), cost = COSTS.historisch.US, rows = [];
  for (const band of Object.keys(BANDS)) for (const kinds of subsets(['MOM', 'VAL', 'OP', 'INV'])) {
    const r = mix(kinds, sl(D, kinds, band), D.months, cost);
    const h1 = compare(r, D.mkt, D.rf, D.months, { from: DEV_START, to: MID }), h2 = compare(r, D.mkt, D.rf, D.months, { from: String(+MID + 89), to: DEV_END }), all = compare(r, D.mkt, D.rf, D.months, { from: DEV_START });
    rows.push({ band, kinds, minIR: Math.min(h1.ir, h2.ir), h1: h1.excess, h2: h2.excess, all: slim(all) });
  }
  rows.sort((a, b) => b.minIR - a.minIR);
  const best = rows[0], r = mix(best.kinds, sl(D, best.kinds, best.band), D.months, cost), sc = trendScore(D.mkt);
  const ov = OVERLAYS.map((o) => ({ ...o, ...slim(compare(overlay(r, D.rf, sc, o), D.mkt, D.rf, D.months, { from: DEV_START })) }));
  const ok = ov.filter((o) => o.strat.maxDD >= o.markt.maxDD).sort((a, b) => b.strat.cagr - a.strat.cagr);
  const sel = { schema: 'weltprobe-auswahl-1.0.0', kern: { band: best.band, kinds: best.kinds }, quote: { lo: ok[0].lo, hi: ok[0].hi }, eigenformel: { band: 'ME4-5', kinds: ['MOM', 'OP', 'NI'] }, devBis: DEV_END, versuche: rows.length + OVERLAYS.length };
  fs.writeFileSync(path.join(out, 'dev.json'), JSON.stringify({ rows, overlays: ov }, null, 1)); fs.writeFileSync(path.join(out, 'auswahl.json'), JSON.stringify(sel, null, 1) + '\n');
  const q = (x) => (x * 100).toFixed(1);
  for (const x of rows.slice(0, 12).concat(rows.slice(-3))) console.log(x.band, x.kinds.join('+').padEnd(16), 'minIR', x.minIR.toFixed(2), 'H1', q(x.h1), 'H2', q(x.h2), 'CAGR', q(x.all.strat.cagr), 'Markt', q(x.all.markt.cagr), 'DD', q(x.all.strat.maxDD), 'Sharpe', x.all.strat.sharpe.toFixed(2), x.all.markt.sharpe.toFixed(2), 't', x.all.t.toFixed(1));
  for (const o of ov) console.log(`Quote ${o.lo}-${o.hi}`, 'CAGR', q(o.strat.cagr), 'DD', q(o.strat.maxDD), 'Markt-DD', q(o.markt.maxDD), 'Sharpe', o.strat.sharpe.toFixed(2));
  console.log(JSON.stringify(sel));
}

async function pruefen(dir, out, costName = 'historisch') {
  const S = JSON.parse(fs.readFileSync(SELECTION, 'utf8')), C = COSTS[costName], res = { schema: 'weltprobe-1.0.0', label: 'Forschung, nicht zertifiziert', kosten: costName, auswahl: S, zellen: {}, regionen: {} };
  const regs = { USA: [US, C.US, '5x5'], ...Object.fromEntries(Object.entries(REGIONS).map(([k, f]) => [k, [f, C.INT, '5x5']])), 'Schwellenländer': [EM, C.EM, '2x3'] };
  const act = { kern: [], quote: [] }, series = {};
  for (const [name, [files, cost, grid]] of Object.entries(regs)) {
    const D = await load(files, dir), us = name === 'USA', from = us ? '199401' : '000000', sc = trendScore(D.mkt);
    const kern = mix(S.kern.kinds, sl(D, S.kern.kinds, S.kern.band, grid), D.months, cost), quote = overlay(kern, D.rf, sc, S.quote), ctrl = overlay(D.mkt, D.rf, sc, S.quote);
    const cell = { kern: compare(kern, D.mkt, D.rf, D.months, { from, boot: true }), quote: compare(quote, D.mkt, D.rf, D.months, { from, boot: true }), 'Markt mit derselben Quote': compare(ctrl, D.mkt, D.rf, D.months, { from }) };
    cell['Quote gegen Markt mit Quote'] = compare(quote, ctrl, D.rf, D.months, { from, boot: true });
    for (const k of S.kern.kinds) cell['nur ' + k] = compare(mix([k], sl(D, [k], S.kern.band, grid), D.months, cost), D.mkt, D.rf, D.months, { from });
    if (us) {
      const own = mix(S.eigenformel.kinds, sl(D, S.eigenformel.kinds, S.eigenformel.band), D.months, cost);
      cell.eigenformel = compare(own, D.mkt, D.rf, D.months, { from, boot: true });
      cell['kern gesamt ab 1963'] = compare(kern, D.mkt, D.rf, D.months, {}); cell['quote gesamt ab 1963'] = compare(quote, D.mkt, D.rf, D.months, {}); cell['eigenformel gesamt ab 1963'] = compare(own, D.mkt, D.rf, D.months, {});
    }
    if (name in REGIONS) for (const k of ['kern', 'quote']) act[k].push(new Map(cell[k].d.map((v, j) => [D.months[cell[k].idx[j]], v])));
    series[name] = { months: D.months, mkt: D.mkt, rf: D.rf, kern, quote };
    res.regionen[name] = Object.fromEntries(Object.entries(cell).map(([k, v]) => [k, slim(v)]));
  }
  const { nwT, bootP } = await import('./engine.mjs');
  for (const k of ['kern', 'quote']) {
    const ms = [...act[k][0].keys()].filter((m) => act[k].every((a) => a.has(m))), d = ms.map((m) => act[k].reduce((s, a) => s + a.get(m), 0) / act[k].length), mu = d.reduce((a, b) => a + b, 0) / d.length;
    const t = nwT(d); res.zellen[`${k} international`] = { from: ms[0], to: ms.at(-1), ueberschussPa: mu * 12, t, p: Math.max(bootP(d), 0) };
  }
  for (const k of ['kern', 'quote', 'eigenformel']) { const x = res.regionen.USA[k]; res.zellen[`${k} USA ab 1994`] = { from: x.from, to: x.to, ueberschussPa: x.excess, t: x.t, p: x.p }; }
  const ks = Object.keys(res.zellen), hp = holm(ks.map((k) => res.zellen[k].p)); ks.forEach((k, i) => { res.zellen[k].holm = hp[i]; });
  fs.writeFileSync(path.join(out, `ergebnis-${costName}.json`), JSON.stringify(res, null, 1)); fs.writeFileSync(path.join(out, `reihen-${costName}.json`), JSON.stringify(series));
  const q = (x) => (x * 100).toFixed(1);
  for (const [r, c] of Object.entries(res.regionen)) for (const [k, x] of Object.entries(c)) console.log(r.padEnd(12), k.padEnd(28), x.from, 'CAGR', q(x.strat.cagr), 'gegen', q(x.markt.cagr), 'DD', q(x.strat.maxDD), q(x.markt.maxDD), 'Sh', x.strat.sharpe.toFixed(2), x.markt.sharpe.toFixed(2), 't', x.t.toFixed(2), 'p', x.p.toFixed(4), '10J', x.win10y === null ? '-' : q(x.win10y));
  console.log(res.zellen);
}

const a = {}; for (let i = 2; i < process.argv.length; i += 2) a[process.argv[i].slice(2)] = process.argv[i + 1];
if (import.meta.url === `file://${process.argv[1]}`) {
  if (!a.out || !a.data || !['dev', 'pruefen'].includes(a.phase)) throw new Error('--phase dev|pruefen --data DIR --out DIR');
  fs.mkdirSync(a.out, { recursive: true });
  await (a.phase === 'dev' ? dev(a.data, a.out) : pruefen(a.data, a.out, a.kosten));
}
