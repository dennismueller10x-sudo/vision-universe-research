#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 19 – Breitsuche über die 1.000 größten US-Titel und Verlaufskurven fester Faktor-Depots.
 * Forschung, nicht zertifiziert. Protokoll: docs/research/backtest2/PROTOKOLL.md §4ae (vor dem Lauf festgelegt).
 *
 * Suchraum (alle Kombinationen): jede Auswahl von 1 bis 4 der 27 Merkmale × Liste (250, 500, 1.000 größte) × Titelzahl (10, 20,
 * 30, 50) × Gewicht (gleich, nach Börsenwert, nach Schwankung) × Haltepuffer (ohne, doppelte Titelzahl) × Marktphase (immer, nur bei
 * SPY über der 200-Tage-Linie). Monatlich, nächste Eröffnung, nach Kosten, mit später ausgeschiedenen Titeln.
 * Urteil: nur Auswahl aus Vorjahren (W1–W4) und Zufallstest für den Besten (White/Hansen), nie die Bestenliste.
 *
 *   node scripts/research/backtest2/breitsuche.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --out DIR [--smoke]
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { sideBps } from './engine.mjs';
import { valueAt, bootstrapP } from './search.mjs';
import { marketCap, cagr, maxDd } from './zwanzig.mjs';
import { FEATURES, monthEnds, priceFeatures, fundamentalFeatures, forwardReturn, pctRank, loadInputs, parseArgs } from './merkmale.mjs';

export const VERSION = 'backtest2-breitsuche-1.0.0', FROM = '2010-12', TOP = 1000, FIRST_TEST = 2016, SPLIT = 2019, CAP = 0.3;
export const EXTRA = Object.freeze([['mom9_1', 'Momentum 9 Monate'], ['mom6_1', 'Momentum 6 Monate'], ['momVol', 'Momentum je Schwankung'], ['stetig', 'Stetiger Anstieg'], ['keineLotterie', 'Kein Extremtag im letzten Monat']]);
export const KEYS = Object.freeze([...FEATURES.map((f) => f[0]), ...EXTRA.map((f) => f[0])]);
export const NAMES = Object.freeze(Object.fromEntries([...FEATURES, ...EXTRA].map((f) => [f[0], f[1]])));
export const UNI = [250, 500, 1000], SLOTS = [10, 20, 30, 50], WEIGHT = ['gleich', 'Börsenwert', 'Schwankung'], BUFFER = [1, 2], REGIME = ['immer', 'SPY über Linie'];
export const BOOKS = UNI.length * SLOTS.length * WEIGHT.length * BUFFER.length; // je Merkmalsauswahl, ohne Marktphase
export const bookId = (u, n, w, b) => ((u * SLOTS.length + n) * WEIGHT.length + w) * BUFFER.length + b;
export const decodeBook = (k) => ({ b: k % 2, w: Math.floor(k / 2) % 3, n: Math.floor(k / 6) % 4, u: Math.floor(k / 24) });
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const F32 = (n) => new Float32Array(new SharedArrayBuffer(n * 4)), F64 = (n) => new Float64Array(new SharedArrayBuffer(n * 8));

export function combos(n = KEYS.length, max = 4) {
  const out = []; const rec = (s, c) => { if (c.length) out.push(c.slice()); if (c.length < max) for (let i = s; i < n; i++) { c.push(i); rec(i + 1, c); c.pop(); } }; rec(0, []); return out;
}

/** Zusätzliche Kursmerkmale (nur Balken bis t). */
export function extraFeatures(m, s, t) {
  const base = s * m.T, c = []; for (let k = t; k >= 0 && c.length < 253; k--) if (m.c[base + k] > 0) c.push(m.c[base + k]);
  if (c.length < 253) return null;
  let up = 0, big = -1, s1 = 0, s2 = 0; for (let j = 0; j < 252; j++) { const r = Math.log(c[j] / c[j + 1]); s1 += r; s2 += r * r; if (j >= 21 && r > 0) up++; if (j < 21) big = Math.max(big, r); }
  const vol = Math.sqrt(Math.max(1e-8, s2 / 252 - (s1 / 252) ** 2) * 252);
  return { mom9_1: c[21] / c[189] - 1, mom6_1: c[21] / c[126] - 1, momVol: (c[21] / c[252] - 1) / vol, stetig: up / 231, keineLotterie: -big, vol };
}

/** Dichte Felder je Monat × Platz der Liste (Platz 0 = größter Börsenwert), einmal gebaut. */
export function prepare(m, bundleOf, { from = FROM, top = TOP } = {}) {
  const ends = monthEnds(m.dates, +from.slice(0, 4)).filter((t) => m.dates[t] >= from), E = ends.length - 1, K = KEYS.length, N = E * top;
  const d = { E, K, top, S: m.S, ends, sid: new Int32Array(new SharedArrayBuffer(N * 4)).fill(-1), len: new Int32Array(new SharedArrayBuffer(E * 4)), pct: F32(N * K).fill(NaN), ret: F32(N), bps: F32(N), inv: F32(N), cap: F32(N), on: new Uint8Array(new SharedArrayBuffer(E)), year: new Int32Array(new SharedArrayBuffer(E * 4)) };
  for (let e = 0; e < E; e++) {
    const t = ends[e], tn = ends[e + 1], list = [];
    for (let s = 0; s < m.S; s++) { const i = s * m.T + t; if (!(m.c[i] > 0) || m.rank[i] > 3000) continue; const cap = marketCap(m, s, t, bundleOf(s)); if (cap > 0) list.push([s, cap]); }
    list.sort((a, b) => b[1] - a[1]); const rows = [];
    for (const [s, cap] of list.slice(0, top)) {
      const r = forwardReturn(m, s, t, tn); if (!isNum(r)) continue;
      const raw = m.rc[s * m.T + t], ff = fundamentalFeatures(bundleOf(s), m.dates[t], raw) || {}, k = ff.size > 0 ? ff.size / cap : 1; // Aktienzahl um spätere Splits bereinigt
      for (const y of ['earningsYield', 'fcfYield', 'bookToPrice']) if (isNum(ff[y])) ff[y] *= k;
      rows.push({ s, r, adv: m.adv[s * m.T + t], ...(priceFeatures(m, s, t) || {}), ...ff, ...(extraFeatures(m, s, t) || {}), size: cap });
    }
    d.len[e] = rows.length; d.on[e] = m.spyOn200[t]; d.year[e] = +m.dates[Math.min(t + 8, tn)].slice(0, 4);
    rows.forEach((x, j) => { const i = e * top + j; d.sid[i] = x.s; d.ret[i] = x.r; d.bps[i] = sideBps(x.adv) / 1e4; d.inv[i] = 1 / Math.max(0.1, x.vol || 0.5); d.cap[i] = x.size; });
    KEYS.forEach((key, f) => pctRank(rows.map((x) => (isNum(x[key]) ? x[key] : null))).forEach((p, j) => { if (p !== null) d.pct[(e * top + j) * K + f] = p; }));
  }
  return d;
}

/** Rechnet alle 72 Bücher einer Merkmalsauswahl. visit(book, e, netto, gekappt, Kosten je Seite). */
export function makeRunner(d, uni = UNI, slots = SLOTS) {
  const { top, K, S } = d, score = new Float64Array(top), bucket = new Int32Array(1026), cand = new Int32Array(top), old = new Float64Array(S), oldBps = new Float64Array(S), B = uni.length * slots.length * 6;
  const books = Array.from({ length: B }, () => ({ n: 0, sid: new Int32Array(64), w: new Float64Array(64), bps: new Float64Array(64) })), rankOf = new Int32Array(top), hold = new Int32Array(64), wt = new Float64Array(64), slotOf = new Int32Array(S).fill(-1);
  return function run(parts, visit) {
    for (const b of books) b.n = 0;
    const p = parts.length, maxN = slots.at(-1);
    for (let e = 0; e < d.E; e++) {
      const len = d.len[e], base = e * top;
      for (let j = 0; j < len; j++) { let s = 0; const q = (base + j) * K; for (let i = 0; i < p; i++) s += d.pct[q + parts[i]]; score[j] = s === s ? s / p : -1; }
      for (let j = 0; j < len; j++) slotOf[d.sid[base + j]] = j;
      for (let u = 0; u < uni.length; u++) {
        const L = Math.min(len, uni[u]), want = 2 * maxN;
        bucket.fill(0); let valid = 0; for (let j = 0; j < L; j++) if (score[j] >= 0) { bucket[(score[j] * 1024) | 0]++; valid++; }
        let cut = 1025, acc = 0; while (cut > 0 && acc < want) acc += bucket[--cut];
        let c = 0; for (let j = 0; j < L; j++) if (score[j] >= 0 && ((score[j] * 1024) | 0) >= cut) { let k = c++; const v = score[j]; while (k > 0 && score[cand[k - 1]] < v) { cand[k] = cand[k - 1]; k--; } cand[k] = j; }
        for (let j = 0; j < L; j++) rankOf[j] = 1e9; for (let k = 0; k < c; k++) rankOf[cand[k]] = k;
        for (let n = 0; n < slots.length; n++) for (let b = 0; b < 2; b++) {
          const N = Math.min(slots[n], c); let h = 0;
          if (b === 1) {
            const prev = books[bookId(u, n, 0, 1)]; // Titelwahl hängt nicht vom Gewicht ab
            for (let k = 0; k < prev.n && h < N; k++) { const j = slotOf[prev.sid[k]]; if (j >= 0 && j < L && rankOf[j] < 2 * slots[n]) { hold[h++] = j; } }
            const kept = h; for (let k = 0; k < c && h < N; k++) { let dup = false; for (let i = 0; i < kept; i++) if (hold[i] === cand[k]) { dup = true; break; } if (!dup) hold[h++] = cand[k]; }
          } else for (; h < N; h++) hold[h] = cand[h];
          for (let w = 0; w < 3; w++) {
            const id = bookId(u, n, w, b), B0 = books[id]; let sum = 0;
            for (let k = 0; k < h; k++) sum += wt[k] = w === 0 ? 1 : w === 1 ? d.cap[base + hold[k]] : d.inv[base + hold[k]];
            for (let k = 0; k < B0.n; k++) old[B0.sid[k]] = B0.w[k];
            let g = 0, gc = 0, cost = 0, mb = 0;
            for (let k = 0; k < h; k++) { const i = base + hold[k], s = d.sid[i], x = wt[k] / sum, bp = d.bps[i]; g += x * d.ret[i]; gc += x * Math.min(d.ret[i], CAP); cost += Math.abs(x - old[s]) * bp; mb += x * bp; old[s] = 0; wt[k] = x; }
            for (let k = 0; k < B0.n; k++) { const s = B0.sid[k]; if (old[s]) { cost += old[s] * B0.bps[k]; old[s] = 0; } }
            for (let k = 0; k < h; k++) { const i = base + hold[k]; B0.sid[k] = d.sid[i]; B0.w[k] = wt[k]; B0.bps[k] = d.bps[i]; } B0.n = h;
            visit(id, e, g - cost, gc - cost, mb, B0);
          }
        }
      }
      for (let j = 0; j < len; j++) slotOf[d.sid[base + j]] = -1;
    }
  };
}

/** Marktphase: außerhalb des Markts 0 %, Ein- und Ausstieg kosten je eine Seite. */
export const regimeReturn = (on, wasOn, r, bps) => (on ? r - (wasOn ? 0 : bps) : wasOn ? -bps : 0);

const YEARS = (d) => { const a = d.year[0]; return { a, n: d.year[d.E - 1] - a + 1 }; };
function sweep(d, sets, out, next, uni, slots) {
  const BOOKS = uni.length * slots.length * 6, PLAIN = uni.length * slots.length, run = makeRunner(d, uni, slots), { a, n: Y } = YEARS(d), nav = new Float64Array(BOOKS * 2), peak = new Float64Array(BOOKS * 2), dd = new Float64Array(BOOKS * 2); let done = 0;
  for (;;) {
    const c = Atomics.add(next, 0, 1); if (c >= sets.length) break;
    nav.fill(0); peak.fill(0); dd.fill(0);
    run(sets[c], (id, e, r, rc, bps) => {
      for (let g = 0; g < 2; g++) {
        const x = g ? regimeReturn(d.on[e], e === 0 ? 0 : d.on[e - 1], r, bps) : r, l = Math.log(1 + Math.max(-0.999, x)), i = id * 2 + g, s = c * BOOKS * 2 + i;
        out.years[s * Y + d.year[e] - a] += l; nav[i] += l; if (nav[i] > peak[i]) peak[i] = nav[i]; else if (nav[i] - peak[i] < dd[i]) dd[i] = nav[i] - peak[i];
        if (e === d.E - 1) out.dd[s] = Math.exp(dd[i]) - 1;
      }
      out.capped[c * BOOKS + id] += Math.log(1 + Math.max(-0.999, rc));
      const k = plainIndex(id); if (k >= 0) out.plain[(c * PLAIN + k) * d.E + e] = Math.log(1 + Math.max(-0.999, r)) - out.spy[e];
    });
    done++;
  }
  return done;
}
export const PLAIN = UNI.length * SLOTS.length;
/** Bücher für den Zufallstest: gleich gewichtet, ohne Puffer, ohne Marktphase. */
export function plainIndex(id) { const x = decodeBook(id); return x.w === 0 && x.b === 0 ? x.u * SLOTS.length + x.n : -1; }

/** Zufallstest für den Besten von vielen (White 2000, studentisiert nach Hansen 2005): p-Wert des besten Depots unter „keines ist besser als SPY“. */
export function realityCheck(X, n, E, draws) {
  const mean = new Float64Array(n), sd = new Float64Array(n);
  for (let s = 0; s < n; s++) { let a = 0, b = 0; for (let e = 0; e < E; e++) { const x = X[s * E + e]; a += x; b += x * x; } mean[s] = a / E; sd[s] = Math.sqrt(Math.max(1e-12, b / E - mean[s] ** 2)); }
  const max = draws.map(() => [-Infinity, -Infinity]);
  for (let s = 0; s < n; s++) for (let q = 0; q < draws.length; q++) { const idx = draws[q]; let a = 0; for (let e = 0; e < E; e++) a += X[s * E + idx[e]]; const v = a / E - mean[s]; if (v > max[q][0]) max[q][0] = v; if (v / sd[s] > max[q][1]) max[q][1] = v / sd[s]; }
  let bm = -Infinity, bt = -Infinity; for (let s = 0; s < n; s++) { bm = Math.max(bm, mean[s]); bt = Math.max(bt, mean[s] / sd[s]); }
  return { bm, bt, max };
}
export function blockDraws(E, reps, seed = 20261223, p = 1 / 8) {
  let a = seed >>> 0; const u = () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  return Array.from({ length: reps }, () => { const r = new Int32Array(E); let i = 0; for (let k = 0; k < E; k++) { i = k === 0 || u() < p ? Math.floor(u() * E) : (i + 1) % E; r[k] = i; } return r; });
}

if (!isMainThread && workerData?.breitsuche) {
  const { d, sets, out, next, part } = workerData;
  if (part.kind === 'sweep') parentPort.postMessage(sweep(d, sets, out, next, part.uni, part.slots));
  else { const n = part.to - part.from, X = out.plain.subarray(part.from * d.E, part.to * d.E); parentPort.postMessage(realityCheck(X, n, d.E, part.draws)); }
}
const spawn = (data) => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { breitsuche: true, ...data } }); w.once('message', ok); w.once('error', no); });

/** Große Suche: alle Depots, Verteilung, Beständigkeit, Auswahl nur aus Vorjahren, Zufallstest. */
export async function search(d, spyM, { sets = combos(), workers = os.availableParallelism(), reps = 500, first = FIRST_TEST, split = SPLIT, mix = [100, 1000], uni = UNI, slots = SLOTS, keys = KEYS, names = NAMES } = {}) {
  const BOOKS = uni.length * slots.length * 6, PLAIN = uni.length * slots.length, { a, n: Y } = YEARS(d), S = sets.length * BOOKS * 2, spyL = F64(d.E); spyM.forEach((x, e) => { spyL[e] = Math.log(1 + x); });
  const out = { years: F32(S * Y), dd: F32(S), capped: F64(sets.length * BOOKS), plain: F32(sets.length * PLAIN * d.E), spy: spyL }, next = new Int32Array(new SharedArrayBuffer(4));
  await Promise.all(Array.from({ length: workers }, () => spawn({ d, sets, out, next, part: { kind: 'sweep', uni, slots } })));
  const spyY = new Float64Array(Y), mY = new Float64Array(Y); for (let e = 0; e < d.E; e++) { spyY[d.year[e] - a] += spyL[e]; mY[d.year[e] - a]++; }
  const sum = (s, y0, y1) => { let v = 0; for (let y = y0; y < y1; y++) v += out.years[s * Y + y]; return v; }, months = (y0, y1) => { let v = 0; for (let y = y0; y < y1; y++) v += mY[y]; return v; };
  const ann = (l, y0, y1) => Math.exp(l * 12 / months(y0, y1)) - 1, spyS = (y0, y1) => { let v = 0; for (let y = y0; y < y1; y++) v += spyY[y]; return v; };
  const all = new Float32Array(S); for (let s = 0; s < S; s++) all[s] = ann(sum(s, 0, Y), 0, Y);
  const sorted = Float32Array.from(all).sort(), q = (p) => sorted[Math.min(S - 1, Math.floor(p * S))], spyAll = ann(spyS(0, Y), 0, Y), share = (f) => { let c = 0; for (let s = 0; s < S; s++) if (f(s)) c++; return c / S; };
  const label = (s) => { const k = Math.floor(s / 2), c = Math.floor(k / BOOKS), x = decodeBook(k % BOOKS); return { merkmale: sets[c].map((i) => names[keys[i]]), liste: uni[x.u], titel: slots[x.n], gewicht: WEIGHT[x.w], puffer: x.b === 1, marktphase: REGIME[s % 2] }; };
  const topBy = (val, n) => { const buf = new Float32Array(S); for (let s = 0; s < S; s++) buf[s] = val(s); const cut = Float32Array.from(buf).sort()[S - n]; const r = []; for (let s = 0; s < S; s++) if (buf[s] >= cut) r.push(s); return r.sort((x, y) => buf[y] - buf[x] || x - y).slice(0, n); };
  const med = (v) => { const z = v.slice().sort((x, y) => x - y); return z[Math.floor(z.length / 2)]; };
  const sp = split - a, early = topBy((s) => sum(s, 0, sp), 1000), late = (s) => ann(sum(s, sp, Y), sp, Y), lateAll = new Float32Array(S); for (let s = 0; s < S; s++) lateAll[s] = late(s);
  const spyLate = ann(spyS(sp, Y), sp, Y), distribution = { depots: S, median: q(0.5), p90: q(0.9), p99: q(0.99), p999: q(0.999), max: sorted[S - 1], spy: spyAll, vorSpy: share((s) => all[s] > spyAll), ab20: Math.round(share((s) => all[s] >= 0.2) * S), ab25: Math.round(share((s) => all[s] >= 0.25) * S), ab30: Math.round(share((s) => all[s] >= 0.3) * S) };
  const best = topBy((s) => all[s], 15).map((s) => ({ ...label(s), cagr: all[s], maxDd: out.dd[s], gekapptOhnePhase: Math.exp(out.capped[Math.floor(s / 2)] * 12 / d.E) - 1, frueh: ann(sum(s, 0, sp), 0, sp), spaet: lateAll[s] }));
  const persistence = { grenze: split, fruehMedian: med(early.map((s) => ann(sum(s, 0, sp), 0, sp))), fruehSpy: ann(spyS(0, sp), 0, sp), spaetMedian: med(early.map(late)), spaetSpy: spyLate, spaetMedianAller: lateAll.slice().sort()[Math.floor(S / 2)], anteilVorSpy: early.filter((s) => late(s) > spyLate).length / early.length };
  // Auswahl nur aus Vorjahren
  const cache = new Map(), run = makeRunner(d, uni, slots), series = (s) => {
    const k = Math.floor(s / 2), c = Math.floor(k / BOOKS), id = k % BOOKS; if (!cache.has(c)) { const z = new Float32Array(BOOKS * d.E * 2); run(sets[c], (i, e, r, _, bps) => { z[(i * d.E + e) * 2] = r; z[(i * d.E + e) * 2 + 1] = regimeReturn(d.on[e], e === 0 ? 0 : d.on[e - 1], r, bps); }); cache.set(c, z); if (cache.size > 400) cache.delete(cache.keys().next().value); }
    const z = cache.get(c); return (e) => z[(id * d.E + e) * 2 + (s % 2)];
  };
  const wf = { W1: [], W2: [], W3: [], W4: [] }, idx = [], picks = [];
  for (let y = first - a; y < Y; y++) {
    const es = []; for (let e = 0; e < d.E; e++) if (d.year[e] - a === y) es.push(e); idx.push(...es);
    const ret = topBy((s) => sum(s, 0, y), Math.max(...mix)), steady = topBy((s) => { let c = 0; for (let k = 0; k < y; k++) if (out.years[s * Y + k] > spyY[k]) c++; return c + 0.1 * Math.max(-4, Math.min(4, sum(s, 0, y) / y)); }, mix[0]);
    picks.push({ jahr: a + y, bestes: label(ret[0]) });
    for (const [k, l] of [['W1', ret.slice(0, 1)], ['W2', ret.slice(0, mix[0])], ['W3', ret.slice(0, mix[1])], ['W4', steady]]) { const acc = new Float64Array(es.length); for (const s of l.slice().sort((x, z) => x - z)) { const f = series(s); es.forEach((e, i) => { acc[i] += f(e) / l.length; }); } wf[k].push(...acc); }
  }
  const spyW = idx.map((e) => spyM[e]), walk = Object.fromEntries(Object.entries(wf).map(([k, r]) => [k, { cagr: cagr(r), maxDd: maxDd(r), spy: cagr(spyW), spyMaxDd: maxDd(spyW), p: bootstrapP(r.map((x, i) => Math.log(1 + x) - Math.log(1 + spyW[i])), 4999), reihe: r }]));
  // Zufallstest für den Besten
  const nP = sets.length * PLAIN, draws = blockDraws(d.E, reps), cuts = Array.from({ length: workers + 1 }, (_, i) => Math.round(nP * i / workers));
  const parts = await Promise.all(cuts.slice(0, -1).map((f, i) => spawn({ d: { E: d.E }, sets: [], out: { plain: out.plain }, next, part: { kind: 'rc', from: f, to: cuts[i + 1], draws } })));
  const bm = Math.max(...parts.map((p) => p.bm)), bt = Math.max(...parts.map((p) => p.bt)), hit = (j, b) => (draws.filter((_, i) => Math.max(...parts.map((p) => p.max[i][j])) >= b).length + 1) / (draws.length + 1);
  return { sets: sets.length, distribution, best, persistence, walk, picks, monate: idx.length, zufallstest: { depots: nP, ziehungen: reps, besterVorsprungJahr: Math.exp(bm * 12) - 1, pBester: hit(0, bm), pBesterStudentisiert: hit(1, bt) } };
}

/** Feste Faktor-Depots für die Charts: 20 Titel aus den 1.000 größten, gleich gewichtet, ohne Puffer. Nichts davon ist ausgewählt. */
export const FIXED = Object.freeze([
  ['momentum', 'Momentum', [['momentum12_1']]],
  ['quality', 'Quality', [['gpa'], ['roe'], ['fcfMargin'], ['equityToAssets'], ['accrualsLow']], 4],
  ['value', 'Value', [['earningsYield'], ['fcfYield'], ['bookToPrice']], 3],
  ['wachstum', 'Wachstum', [['revenueGrowthYoy'], ['revenueCagr3y']], 2],
  ['ruhig', 'Ruhige Aktien', [['lowVol']]],
  ['rueckkauf', 'Aktienrückkäufe', [['buyback']]],
  ['quality-momentum', 'Quality + Momentum', [['momentum12_1'], ['gpa', 'roe', 'fcfMargin', 'equityToAssets', 'accrualsLow']], 2],
  ['value-momentum', 'Value + Momentum', [['momentum12_1'], ['earningsYield', 'fcfYield', 'bookToPrice']], 2],
  ['multifaktor', 'Alle Faktoren', [['momentum12_1'], ['gpa', 'roe', 'fcfMargin', 'equityToAssets', 'accrualsLow'], ['earningsYield', 'fcfYield', 'bookToPrice'], ['lowVol']], 4],
]);

/** Verlauf fester Depots auf Wochenbasis (letzter Handelstag je Woche), nach Kosten, dazu Umschichtungen. */
export function curves(m, d, bench, n = 20) {
  const f = Object.fromEntries(KEYS.map((k, i) => [k, i])), week = (t) => Math.floor((Date.parse(m.dates[t]) / 864e5 + 3) / 7), t0 = d.ends[0], end = d.ends[d.E];
  const marks = []; for (let t = t0 + 1; t <= end; t++) if (t === end || week(t + 1) !== week(t)) marks.push(t);
  const books = [...FIXED.map(([id, name, groups, min]) => ({ id, name, groups, min: min || 1 })), { id: 'alle', name: 'Alle 1.000 gleich gewichtet', groups: null }], res = [];
  for (const b of books) {
    let nav = 1, prev = new Map(), umschlag = 0; const pts = [[m.dates[t0], 1]], monthly = [];
    for (let e = 0; e < d.E; e++) {
      const base = e * d.top, sc = []; let pick;
      if (!b.groups) pick = Array.from({ length: d.len[e] }, (_, j) => j);
      else {
        for (let j = 0; j < d.len[e]; j++) { const g = b.groups.map((ks) => { const v = ks.map((k) => d.pct[(base + j) * d.K + f[k]]).filter((x) => x === x); return v.length >= Math.ceil(ks.length * 0.8) || (ks.length === 3 && v.length === 3) ? v.reduce((x, y) => x + y, 0) / v.length : NaN; }).filter((x) => x === x); if (g.length >= b.min) sc.push([j, g.reduce((x, y) => x + y, 0) / g.length]); }
        pick = sc.sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, n).map((x) => x[0]);
      }
      const N = pick.length || 1, now = new Map(pick.map((j) => [d.sid[base + j], d.bps[base + j]])); let cost = 0;
      for (const [s, bp] of now) if (!prev.has(s)) { cost += bp / N; umschlag += 1 / N; } for (const [s, bp] of prev) if (!now.has(s)) cost += bp / (prev.size || 1);
      const t = d.ends[e], tn = d.ends[e + 1], pos = pick.map((j) => { const s = d.sid[base + j], o = s * m.T; let k = t + 1; while (k <= tn && !(m.o[o + k] > 0)) k++; return { s, o, k, o0: m.o[o + k] }; });
      for (const k of marks) if (k > t && k <= tn) {
        let v = 0; for (const x of pos) { let j = k; while (j >= x.k && !(m.c[x.o + j] > 0)) j--; const term = m.terminal[x.s]; v += j < x.k ? 1 : (m.c[x.o + j] / x.o0) * (term >= 0 && term <= k ? m.recovery[x.s] : 1); }
        pts.push([m.dates[k], nav * (1 - cost) * (v / N)]);
      }
      const g = pick.reduce((x, j) => x + d.ret[base + j], 0) / N; monthly.push(g - cost); nav *= 1 + g - cost; prev = now;
    }
    res.push({ id: b.id, name: b.name, points: pts.map(([x, v]) => [x, +v.toFixed(4)]), monthly, umschlagMonat: umschlag / d.E });
  }
  const s0 = valueAt(bench.SPY, m.dates[t0]);
  res.push({ id: 'spy', name: 'S&P 500 mit Dividenden (SPY)', points: [t0, ...marks].map((t) => [m.dates[t], +(valueAt(bench.SPY, m.dates[t]) / s0).toFixed(4)]) });
  return res;
}

async function main() {
  const a = parseArgs(process.argv), { m, bench, counts, diagnostics, bundleOf } = loadInputs(a), t0 = Date.now(), log = (x) => console.log(`BREIT ${x} (${Math.round((Date.now() - t0) / 1000)} s)`);
  const d = prepare(m, bundleOf), D = d.ends.map((t) => m.dates[t]), spyM = D.slice(1).map((x, i) => valueAt(bench.SPY, x) / valueAt(bench.SPY, D[i]) - 1);
  log(`Felder ${d.E} Monate, Listenlänge ${Math.min(...d.len)} bis ${Math.max(...d.len)}`);
  const kurven = curves(m, d, bench); fs.mkdirSync(a.out, { recursive: true });
  const kopf = { label: 'Forschung, nicht zertifiziert', version: VERSION, smoke: !!a.smoke, window: [D[0], D.at(-1)], data: counts, dataFingerprint: diagnostics.dataFingerprint };
  fs.writeFileSync(path.join(a.out, 'kurven.json'), JSON.stringify({ schema: 'backtest2-kurven-1.0.0', ...kopf, kurven }));
  for (const k of kurven) if (k.monthly) console.log('BREIT KURVE ' + JSON.stringify({ id: k.id, cagr: +cagr(k.monthly).toFixed(4), maxDdMonat: +maxDd(k.monthly).toFixed(4), umschlag: +k.umschlagMonat.toFixed(3), p: bootstrapP(k.monthly.map((x, i) => Math.log(1 + x) - Math.log(1 + spyM[i])), 4999) }));
  log('Kurven fertig');
  const sets = a.smoke ? combos().filter((_, i) => i % 100 === 0) : combos(), r = await search(d, spyM, { sets, ...(a.smoke ? { reps: 50 } : {}) });
  fs.writeFileSync(path.join(a.out, 'breitsuche.json'), JSON.stringify({ schema: 'backtest2-breitsuche-1.0.0', ...kopf, ...r }, null, 1));
  const short = (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v), { best, picks, walk, ...rest } = r;
  console.log('BREIT ERGEBNIS ' + JSON.stringify({ ...rest, positionsMonate: sets.length * d.E * 2 * 2 * 3 * 3 * SLOTS.reduce((x, y) => x + y, 0) }, short));
  for (const [k, v] of Object.entries(walk)) console.log(`BREIT WALK ${k} ` + JSON.stringify({ ...v, reihe: undefined }, short));
  for (const b of best) console.log('BREIT BESTE ' + JSON.stringify(b, short)); for (const x of picks) console.log('BREIT WAHL ' + JSON.stringify(x));
  log('fertig');
}
if (isMainThread && import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
