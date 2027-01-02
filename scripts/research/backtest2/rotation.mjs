#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 20 Teil C – Strategien mit ETFs: Branchen-, Länder-, Stil- und Anlageklassen-Rotation, Trendfilter, Hebel,
 * feste Mischungen und der Gegencheck mit echten Strategie-ETFs. Forschung, nicht zertifiziert. Protokoll: PROTOKOLL.md §4af.
 *
 * Wochen-Gesamtrenditen aus vorsorge/data/series (Fondskosten enthalten). Entscheidung zum letzten Wochenschluss im Monat, Ausführung
 * zum Schluss der Folgewoche, Kosten 12 bp je Seite. Geldmarkt: US-Tagesgeldsatz (EFFR). Hebel: nachgebaut aus Tageskursen seit
 * 1993 (SPY) und 1999 (QQQ), Finanzierung zum EFFR plus 0,5 Pp, Gebühr 0,9 % im Jahr.
 *
 *   node scripts/research/backtest2/rotation.mjs --out DIR
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadBenchmarks } from './data.mjs';
import { bootstrapP } from './search.mjs';
import { realityCheck, blockDraws } from './breitsuche.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
export const COST = 0.0012, FEE = 0.009, SPREAD = 0.005;
export const SETS = Object.freeze({
  Branchen: ['XLB', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLU', 'XLV', 'XLY'], 'Branchen fein': ['XLB', 'XLE', 'XLF', 'XLI', 'XLK', 'XLP', 'XLU', 'XLV', 'XLY', 'SMH', 'IBB', 'IGV', 'XBI', 'KRE', 'ITB', 'XRT', 'XME', 'GDX', 'VNQ'],
  Länder: ['SPY', 'EWG', 'EWU', 'EWC', 'EWA', 'EWH', 'EWJ', 'EWS', 'EWL', 'EWP', 'EWI', 'EWQ', 'EWZ', 'EWT', 'EWY'], Stile: ['SPY', 'QQQ', 'IWM', 'MDY', 'IWF', 'IWD', 'DIA'],
  Anlageklassen: ['SPY', 'QQQ', 'IWM', 'EFA', 'EEM', 'VNQ', 'TLT', 'IEF', 'LQD', 'TIP', 'GLD', 'DBC'], 'Aktien und Anleihen': ['SPY', 'EFA', 'EEM', 'IEF', 'TLT', 'AGG'], 'Nasdaq, S&P, Gold, Anleihen': ['QQQ', 'SPY', 'GLD', 'TLT'],
});
export const REAL = Object.freeze([['MTUM', 'Momentum (iShares)'], ['PDP', 'Momentum (Invesco Dorsey Wright)'], ['SPMO', 'Momentum im S&P 500 (Invesco)'], ['QUAL', 'Quality (iShares)'], ['USMV', 'Ruhige Aktien (iShares)'], ['SPLV', 'Ruhige Aktien im S&P 500'], ['VLUE', 'Value (iShares)'], ['COWZ', 'Cash-Kühe (Pacer)'], ['PKW', 'Aktienrückkäufe (Invesco)'], ['SCHD', 'Dividende (Schwab)'], ['VIG', 'Dividendenwachstum (Vanguard)'], ['NOBL', 'Dividenden-Aristokraten'], ['RSP', 'S&P 500 gleich gewichtet'], ['QQQ', 'Nasdaq-100']]);
/** Auswahl für die Seite „Rückblick“, vorab nach fester Regel: je Satz „12 Monate · beste 3“ ohne und mit Trendfilter, alle festen Mischungen,
 *  alle Trendregeln, echte Strategie-ETFs mit Kursen ab 2010. Der Vergleich mit allen 439 Varianten steht im Protokoll. */
const KURZ = { Branchen: 'den neun großen US-Branchen', 'Branchen fein': '19 US-Branchen', Länder: '15 Ländern', Stile: 'sieben US-Indizes', Anlageklassen: 'zwölf Anlageklassen', 'Aktien und Anleihen': 'sechs Aktien- und Anleihekörben', 'Nasdaq, S&P, Gold, Anleihen': 'Nasdaq, S&P 500, Gold und Anleihen' };
const NAME = { Branchen: 'Stärkste Branchen', 'Branchen fein': 'Stärkste aus 19 Branchen', Länder: 'Stärkste Länder', Stile: 'Stärkste US-Indizes', Anlageklassen: 'Stärkste Anlageklassen', 'Aktien und Anleihen': 'Aktien und Anleihen', 'Nasdaq, S&P, Gold, Anleihen': 'Nasdaq, S&P, Gold, Anleihen' };
export const SHOW = Object.freeze([
  ...Object.entries(KURZ).flatMap(([g, t], i) => [[`rot${i}`, NAME[g], 'Rotation', `Hält aus ${t} die drei mit der besten Rendite der letzten zwölf Monate.`, `${g}|12 Monate · beste 3`], [`rot${i}t`, `${NAME[g]} mit Trendfilter`, 'Rotation', `Hält aus ${t} die drei mit der besten Rendite der letzten zwölf Monate, aber nur, solange sie über ihrem 40-Wochen-Schnitt liegen. Sonst liegt das Geld bar.`, `${g}|12 Monate · beste 3 · Trendfilter`]]),
  ...[['SPY', 'S&P 500'], ['QQQ', 'Nasdaq-100'], ['IWM', 'Nebenwerte']].flatMap(([s, n]) => [[`trend${s}`, `${n} im Aufwärtstrend`, 'Trend', `Hält ${n === 'Nebenwerte' ? 'US-Nebenwerte' : 'den ' + n}, solange der Kurs über dem 40-Wochen-Schnitt liegt. Sonst liegt das Geld bar.`, `Trendfilter|${s} über 40-Wochen-Linie, sonst Geldmarkt`], [`zwoelf${s}`, `${n} bei gutem Jahr`, 'Trend', `Hält ${n === 'Nebenwerte' ? 'US-Nebenwerte' : 'den ' + n}, solange die letzten zwölf Monate mehr brachten als der Geldmarkt. Sonst liegt das Geld bar.`, `Trendfilter|${s} mit positiver 12-Monats-Rendite, sonst Geldmarkt`]]),
  ['dual', 'Dual Momentum', 'Trend', 'Hält US-Aktien oder Auslandsaktien, je nachdem, was zuletzt stärker war, und in schwachen Zeiten Anleihen (nach Gary Antonacci).', 'Trendfilter|Dual Momentum (Antonacci)'],
  ['faber', 'Fünf Anlageklassen', 'Trend', 'Hält bis zu fünf Anlageklassen, jede nur im Aufwärtstrend (nach Meb Faber).', 'Trendfilter|Fünf Anlageklassen mit Trendfilter (Faber)'],
  ['6040', '60 % Aktien, 40 % Anleihen', 'Feste Mischung', 'Hält dauerhaft 60 % S&P 500 und 40 % US-Staatsanleihen.', 'Feste Mischungen|60 % Aktien, 40 % Anleihen'], ['browne', 'Dauerdepot', 'Feste Mischung', 'Hält je ein Viertel Aktien, lange Anleihen, Gold und kurze Anleihen (nach Harry Browne).', 'Feste Mischungen|Dauerdepot (Browne)'],
  ['dalio', 'Allwetter', 'Feste Mischung', 'Hält 30 % Aktien, 55 % Anleihen, dazu Gold und Rohstoffe (nach Ray Dalio).', 'Feste Mischungen|Allwetter (Dalio)'], ['drittel', 'S&P 500, Nasdaq, Gold', 'Feste Mischung', 'Hält dauerhaft je ein Drittel S&P 500, Nasdaq-100 und Gold.', 'Feste Mischungen|Je ein Drittel S&P, Nasdaq, Gold'], ['n602020', 'Nasdaq 60, Anleihen 20, Gold 20', 'Feste Mischung', 'Hält dauerhaft 60 % Nasdaq-100, 20 % lange Anleihen und 20 % Gold.', 'Feste Mischungen|Nasdaq 60, Anleihen 20, Gold 20'],
  ...[['PDP', 'Momentum', 'Momentum (Invesco Dorsey Wright)'], ['PKW', 'Aktienrückkäufe', 'Aktienrückkäufe (Invesco)'], ['VIG', 'Dividendenwachstum', 'Dividendenwachstum (Vanguard)'], ['RSP', 'S&P 500 gleich gewichtet', 'S&P 500 gleich gewichtet'], ['QQQ', 'Nasdaq-100', 'Nasdaq-100']].map(([s, n, k]) => [`etf${s}`, `${n} (${s})`, 'Fertige ETFs', `Hält dauerhaft den börsengehandelten Fonds ${s}. Die Fondskosten sind enthalten.`, `Echte ETFs|${s} – ${k}`]),
]);
const day = (d) => Date.parse(d + 'T00:00:00Z') / 864e5, lg = (x) => Math.log(1 + x);

/** Gemeinsame Wochen: Freitage des SPY; fehlt ein Wert, gilt der letzte bekannte (höchstens 10 Tage alt). */
export function grid(series, weeks) { const out = {}; for (const [k, p] of Object.entries(series)) { let i = 0; out[k] = weeks.map((w) => { while (i + 1 < p.length && p[i + 1][0] <= w) i++; return p[i][0] <= w && day(w) - day(p[i][0]) <= 10 ? p[i][1] : NaN; }); } return out; }
export const monthlyMarks = (weeks) => weeks.map((w, i) => (i + 1 < weeks.length && weeks[i + 1].slice(0, 7) !== w.slice(0, 7) ? i : -1)).filter((i) => i >= 0);

/** Führt ein ETF-Depot auf Wochenbasis. target(i) → { TICKER: Gewicht }, Rest Geldmarkt; Ausführung eine Woche später. */
export function run(G, cash, weeks, from, target) {
  const marks = new Set(monthlyMarks(weeks)); let w = {}, next = null; const r = [];
  for (let i = from; i + 1 < weeks.length; i++) {
    let cost = 0; if (next) { for (const k of new Set([...Object.keys(w), ...Object.keys(next)])) cost += Math.abs((next[k] || 0) - (w[k] || 0)) * COST; w = next; next = null; }
    if (marks.has(i)) next = target(i);
    let g = 0, inv = 0; const q = {}; for (const [k, x] of Object.entries(w)) { const y = G[k][i + 1] / G[k][i] - 1, z = Number.isFinite(y) ? y : 0; g += x * z; inv += x; q[k] = x * (1 + z); } g += (1 - inv) * cash[i]; for (const k in q) w[k] = q[k] / (1 + g); if (!Object.keys(q).length) w = {};
    r.push((1 + g) * (1 - cost) - 1);
  }
  return r;
}
export function metrics(r, spy) {
  const W = 365.25 / 7, ann = (a) => Math.exp(a.reduce((s, x) => s + lg(x), 0) * W / a.length) - 1; let n = 0, hi = 0, dd = 0; for (const x of r) { n += lg(x); hi = Math.max(hi, n); dd = Math.min(dd, n - hi); } const h = r.length >> 1;
  return { jahre: +(r.length / W).toFixed(1), cagr: ann(r), spy: ann(spy), maxDd: Math.exp(dd) - 1, haelfte1: ann(r.slice(0, h)) - ann(spy.slice(0, h)), haelfte2: ann(r.slice(h)) - ann(spy.slice(h)), p: bootstrapP(r.map((x, i) => lg(x) - lg(spy[i])), 1999) };
}
/** Die besten k eines Satzes nach Rendite über `look` Monate; trend: nur Werte über dem eigenen 40-Wochen-Mittel, sonst Geldmarkt (oder `flucht`). */
export const rotate = (G, set, look, k, trend, flucht = null) => (i) => {
  const L = Math.round(look * 4.345), c = set.filter((s) => G[s][i - L] > 0 && G[s][i] > 0).map((s) => [s, G[s][i] / G[s][i - L] - 1]).sort((a, b) => b[1] - a[1]).slice(0, k), w = {};
  for (const [s] of c) { let a = 0, n = 0; for (let j = 0; j < 40; j++) if (G[s][i - j] > 0) { a += G[s][i - j]; n++; } const ok = !trend || (n === 40 && G[s][i] > a / 40), t = ok ? s : flucht && G[flucht][i] > 0 ? flucht : null; if (t) w[t] = (w[t] || 0) + 1 / k; } return w;
};
const above = (p, i, n = 40) => { let a = 0; for (let j = 0; j < n; j++) a += p[i - j]; return p[i] > a / n; };

/** Hebel auf Tagesbasis: L-fach, Finanzierung und Gebühr täglich; filter = nur über der 200-Tage-Linie (Signal Vortag), sonst Geldmarkt. */
export function leveraged(px, rate, L, filter, divYear) {
  const r = []; let was = 1; for (let t = 200; t + 1 < px.length; t++) {
    let on = 1; if (filter) { let a = 0; for (let j = 0; j < 200; j++) a += px[t - 1 - j][1]; on = px[t - 1][1] > a / 200 ? 1 : 0; }
    const dt = (day(px[t + 1][0]) - day(px[t][0])) / 365.25, f = rate(px[t][0]), x = on ? L * (px[t + 1][1] / px[t][1] - 1 + divYear * dt) - (L - 1) * (f + SPREAD) * dt - (L > 1 ? FEE * dt : 0) : f * dt; r.push([px[t + 1][0], (1 + Math.max(-0.999, x)) * (1 - (on !== was ? COST * L : 0)) - 1]); was = on;
  } return r;
}

async function main() {
  const out = process.argv[process.argv.indexOf('--out') + 1]; if (!process.argv.includes('--out')) throw new Error('--out fehlt');
  const syms = [...new Set([...Object.values(SETS).flat(), ...REAL.map((x) => x[0]), 'SHY', 'RSP', 'SSO', 'UPRO', 'QLD', 'TQQQ'])], S = loadBenchmarks(ROOT, syms), weeks = S.SPY.map((p) => p[0]), G = grid(S, weeks);
  const ma = (s) => JSON.parse(fs.readFileSync(path.join(ROOT, 'quant/data/market/multi-asset/series', s + '.json'), 'utf8')).points, effr = ma('US_EFFR'), rate = (d) => { let lo = 0, hi = effr.length; while (lo < hi) { const x = (lo + hi) >> 1; if (effr[x][0] <= d) lo = x + 1; else hi = x; } return lo ? effr[lo - 1][1] / 100 : 0.04; }, cash = weeks.map((w, i) => (i + 1 < weeks.length ? rate(w) * (day(weeks[i + 1]) - day(w)) / 365.25 : 0));
  const spyR = weeks.slice(0, -1).map((_, i) => G.SPY[i + 1] / G.SPY[i] - 1), res = [], ser = {}, add = (gruppe, name, from, target) => { const r = run(G, cash, weeks, from, target); res.push({ gruppe, name, ab: weeks[from], ...metrics(r, spyR.slice(from)) }); ser[gruppe + '|' + name] = { from, r, target }; }, start = (set, min, L = 53) => { let i = 0; while (set.filter((s) => G[s][i] > 0 && G[s][Math.max(0, i - L)] > 0).length < min || i < L) i++; return i; };
  // Raster: jede Kombination wird gerechnet
  for (const [g, set] of Object.entries(SETS)) { const from = start(set, Math.ceil(set.length * 0.6)); for (const look of [1, 3, 6, 9, 12]) for (const k of [1, 2, 3, 5]) if (k < set.length) for (const tr of [0, 1, 2]) add(g, `${look} Monate · beste ${k}${tr ? ' · Trendfilter' : ''}${tr === 2 ? ' mit Anleihen' : ''}`, from, rotate(G, set, look, k, tr > 0, tr === 2 ? 'IEF' : null)); add(g, 'alle gleich gewichtet', from, (i) => { const q = set.filter((s) => G[s][i] > 0); return Object.fromEntries(q.map((s) => [s, 1 / q.length])); }); }
  const fix = (name, w) => { const ks = Object.keys(w); add('Feste Mischungen', name, start(ks, ks.length, 0), () => ({ ...w })); };
  fix('60 % Aktien, 40 % Anleihen', { SPY: 0.6, IEF: 0.4 }); fix('Dauerdepot (Browne)', { SPY: 0.25, TLT: 0.25, GLD: 0.25, SHY: 0.25 }); fix('Allwetter (Dalio)', { SPY: 0.3, TLT: 0.4, IEF: 0.15, GLD: 0.075, DBC: 0.075 }); fix('Je ein Drittel S&P, Nasdaq, Gold', { SPY: 1 / 3, QQQ: 1 / 3, GLD: 1 / 3 }); fix('Nasdaq 60, Anleihen 20, Gold 20', { QQQ: 0.6, TLT: 0.2, GLD: 0.2 });
  for (const s of ['SPY', 'QQQ', 'IWM']) { const f = start([s], 1, 41); add('Trendfilter', s + ' über 40-Wochen-Linie, sonst Geldmarkt', f, (i) => (above(G[s], i) ? { [s]: 1 } : {})); add('Trendfilter', s + ' mit positiver 12-Monats-Rendite, sonst Geldmarkt', start([s], 1), (i) => (G[s][i] > G[s][i - 52] * (1 + rate(weeks[i])) ? { [s]: 1 } : {})); }
  add('Trendfilter', 'Dual Momentum (Antonacci)', start(['EFA', 'IEF'], 2), (i) => { const y = (s) => G[s][i] / G[s][i - 52] - 1, b = y('SPY') > y('EFA') ? 'SPY' : 'EFA'; return y('SPY') > rate(weeks[i]) ? { [b]: 1 } : { IEF: 1 }; });
  add('Trendfilter', 'Fünf Anlageklassen mit Trendfilter (Faber)', start(['SPY', 'EFA', 'IEF', 'VNQ', 'DBC'], 5, 41), (i) => Object.fromEntries(['SPY', 'EFA', 'IEF', 'VNQ', 'DBC'].filter((s) => above(G[s], i)).map((s) => [s, 0.2])));
  for (const [s, n] of REAL) { const f = start([s], 1, 0); add('Echte ETFs', `${s} – ${n}`, f, () => ({ [s]: 1 })); }
  const qqqR = weeks.slice(0, -1).map((_, i) => G.QQQ[i + 1] / G.QQQ[i] - 1); for (const x of res) { const f = weeks.indexOf(x.ab); if (G.QQQ[f] > 0) x.qqq = metrics(qqqR.slice(f), spyR.slice(f)).cagr; }
  // Zufallstest und Auswahl nur aus Vorjahren über das ganze Raster, gemeinsamer Zeitraum ab 2007
  const f0 = weeks.findIndex((w) => w >= '2006-12-20'), keys = Object.keys(ser).filter((k) => ser[k].from <= f0 && !k.startsWith('Echte') && !k.startsWith('Feste')), E = weeks.length - 1 - f0, X = new Float32Array(keys.length * E); keys.forEach((k, a) => { const r = ser[k].r.slice(f0 - ser[k].from); r.forEach((x, e) => { X[a * E + e] = lg(x) - lg(spyR[f0 + e]); }); });
  const draws = blockDraws(E, 999, 20270101, 1 / 26), rc = realityCheck(X, keys.length, E, draws), hit = (j, b) => (rc.max.filter((q) => q[j] >= b).length + 1) / (draws.length + 1), wf = {};
  for (const [nm, look, k] of [['bestes aller Vorjahre', 99, 1], ['10 beste aller Vorjahre', 99, 10], ['bestes der letzten 3 Jahre', 3, 1], ['10 beste der letzten 3 Jahre', 3, 10]]) { const r = [], b = []; for (let y = 2012; y <= 2026; y++) { const es = [], now = []; for (let e = 0; e < E; e++) { const yy = +weeks[f0 + e + 1].slice(0, 4); if (yy < y && yy >= y - look) es.push(e); if (yy === y) now.push(e); } const top = keys.map((_, a) => [a, es.reduce((s, e) => s + X[a * E + e], 0)]).sort((p, q) => q[1] - p[1]).slice(0, k).map((q) => q[0]); for (const e of now) { r.push(top.reduce((s, a) => s + Math.exp(X[a * E + e] + lg(spyR[f0 + e])) - 1, 0) / k); b.push(spyR[f0 + e]); } } wf[nm] = metrics(r, b); }
  // Hebel auf Tagesbasis
  const lev = []; for (const s of ['SPY', 'QQQ']) { const px = ma(s), w = S[s], n = (day(w.at(-1)[0]) - day(w[0][0])) / 365.25, p0 = px.findLast((p) => p[0] <= w[0][0]) || px[0], p1 = px.findLast((p) => p[0] <= w.at(-1)[0]), divYear = (Math.log(w.at(-1)[1] / w[0][1]) - Math.log(p1[1] / p0[1])) / n;
    for (const L of [1, 2, 3]) for (const fl of [0, 1]) { const r = leveraged(px, rate, L, fl, divYear), base = leveraged(ma(s), rate, 1, 0, divYear), for_ = (a, b) => { const q = r.filter((x) => x[0] > a && x[0] <= b); return q.reduce((z, x) => z * (1 + x[1]), 1) ** (365.25 / (day(q.at(-1)[0]) - day(q[0][0]))) - 1; }; let v = 1, hi = 1, dd = 0; for (const [, x] of r) { v *= 1 + x; hi = Math.max(hi, v); dd = Math.min(dd, v / hi - 1); } lev.push({ basis: s, hebel: L, trendfilter: !!fl, ab: r[0][0], bis: r.at(-1)[0], divYear, cagr: for_('0000', '9999'), ohneHebel: base.reduce((z, x) => z * (1 + x[1]), 1) ** (365.25 / (day(base.at(-1)[0]) - day(base[0][0]))) - 1, maxDd: dd, bis2009: for_('0000', '2009-12-31'), ab2010: for_('2009-12-31', '9999') }); } }
  const check = [['SSO', 'SPY', 2], ['UPRO', 'SPY', 3], ['QLD', 'QQQ', 2], ['TQQQ', 'QQQ', 3]].map(([e, b, L]) => { const a = S[e][0][0], z = S[e].at(-1)[0], yrs = (day(z) - day(a)) / 365.25, q = leveraged(ma(b), rate, L, 0, lev.find((x) => x.basis === b).divYear).filter((x) => x[0] > a && x[0] <= z); return { etf: e, ab: a, echt: (S[e].at(-1)[1] / S[e][0][1]) ** (1 / yrs) - 1, nachbau: q.reduce((v, x) => v * (1 + x[1]), 1) ** (1 / yrs) - 1 }; });
  const o = { schema: 'backtest2-rotation-1.0.0', label: 'Forschung, nicht zertifiziert', bis: weeks.at(-1), varianten: res.length, ergebnisse: res, zufallstest: { varianten: keys.length, ab: weeks[f0], pBesterStudentisiert: hit(1, rc.bt), pBester: hit(0, rc.bm), besterVorsprung: Math.exp(rc.bm * 52.18) - 1 }, auswahl: wf, hebel: lev, hebelPruefung: check };
  const mark = monthlyMarks(weeks).at(-1), i0 = weeks.indexOf('2010-12-31'), kurven = SHOW.map(([id, name, familie, regel, key]) => { const q = ser[key]; if (!q || q.from > i0) throw new Error('ETF_KURVE ' + key); let v = 1; return { id, name, familie, regel, punkte: [[weeks[i0], 1], ...q.r.slice(i0 - q.from).map((x, j) => [weeks[i0 + j + 1], (v *= 1 + x)])], bestand: Object.entries(q.target(mark)).sort((a, b) => b[1] - a[1]) }; });
  fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'etf-kurven.json'), JSON.stringify({ schema: 'backtest2-etf-kurven-1.0.0', label: o.label, stand: weeks[mark], kurven }, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v)));
  fs.writeFileSync(path.join(out, 'rotation.json'), JSON.stringify(o, (_, v) => (typeof v === 'number' ? +v.toFixed(5) : v), 1));
  const pc = (x) => (x * 100).toFixed(1).padStart(6); console.log(`${res.length} Varianten, bis ${o.bis}`); const show = (l) => l.forEach((x) => console.log(pc(x.cagr), 'SPY', pc(x.spy), 'QQQ', x.qqq === undefined ? '    –' : pc(x.qqq), 'DD', pc(x.maxDd), 'H1', pc(x.haelfte1), 'H2', pc(x.haelfte2), 'p', x.p.toFixed(3), x.ab, x.gruppe, '·', x.name));
  for (const g of Object.keys(SETS)) { const l = res.filter((x) => x.gruppe === g).sort((a, b) => (b.cagr - b.spy) - (a.cagr - a.spy)); console.log(`\n${g}: ${l.filter((x) => x.cagr > x.spy).length} von ${l.length} vor SPY, Median Abstand ${pc(l.map((x) => x.cagr - x.spy).sort((a, b) => a - b)[l.length >> 1])}`); show(l.slice(0, 3)); }
  for (const g of ['Trendfilter', 'Feste Mischungen', 'Echte ETFs']) { console.log('\n' + g); show(res.filter((x) => x.gruppe === g)); } console.log('\nZufallstest', JSON.stringify(o.zufallstest)); for (const [k, v] of Object.entries(wf)) console.log(k, pc(v.cagr), 'SPY', pc(v.spy), 'DD', pc(v.maxDd), 'p', v.p.toFixed(3));
  console.log('\nHebel'); for (const x of lev) console.log(x.basis, x.hebel + 'x', x.trendfilter ? 'Filter' : 'immer ', pc(x.cagr), 'DD', pc(x.maxDd), 'bis 2009', pc(x.bis2009), 'ab 2010', pc(x.ab2010), x.ab); console.log(JSON.stringify(check));
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
