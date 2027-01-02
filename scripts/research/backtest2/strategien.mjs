#!/usr/bin/env node
/**
 * Backtest 2.0, Stufe 20 – Strategie-Katalog und Breitsuche in vier Aktienwelten. Forschung, nicht zertifiziert.
 * Protokoll: docs/research/backtest2/PROTOKOLL.md §4af (vor dem Lauf festgelegt).
 *
 * Welten: 1.000 größte US-Titel · S&P 500 (damalige Mitglieder laut SEC-Meldungen von SPY) · Nasdaq-100 (damalige Mitglieder
 * laut SEC-Meldungen von QQQ) · Nebenwerte (Rang 1.001 bis 2.500 nach Börsenwert).
 * Katalog: alle benannten Strategien in jeder Welt, zwei Depotgrößen, vier Umschichtungstage; alle Ergebnisse werden ausgegeben.
 * Breitsuche: 1 bis 4 aus allen Merkmalen; Urteil nur über Auswahl aus Vorjahren und Zufallstest.
 *
 *   node scripts/research/backtest2/strategien.mjs --work-dir D --delisted-dir D --delisted-raw-dir D --fundamentals D --insider F --sue F --out DIR [--teil katalog|suche] [--smoke]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { sideBps } from './engine.mjs';
import { valueAt, bootstrapP } from './search.mjs';
import { cagr, maxDd } from './zwanzig.mjs';
import { checkedCap } from './boersenwert.mjs';
import { FEATURES, monthEnds, priceFeatures, fundamentalFeatures, forwardReturn, pctRank, loadInputs, parseArgs } from './merkmale.mjs';
import { EXTRA, extraFeatures, combos, search, realityCheck, blockDraws } from './breitsuche.mjs';

const require = createRequire(import.meta.url), PIT = require('../../../quant/engines/pit-fundamental-history.js');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../../..');
export const VERSION = 'backtest2-strategien-1.1.0', FROM = '2010-12', CAP = 0.3, POOL = 2500, SHIFTS = [0, 5, 10, 15], FRESH_SUE = 100;
export const NEW = Object.freeze([
  ['mom12_7', 'Momentum vor 7 bis 12 Monaten'], ['restMom', 'Momentum ohne Marktanteil'], ['trendGuete', 'Gleichmäßiger Trend (90 Tage)'], ['langUmkehr', 'Verlierer der letzten 3 Jahre'],
  ['betaNiedrig', 'Geringe Marktabhängigkeit'], ['verlustKlein', 'Kleiner Rückschlag im letzten Jahr'], ['umsatzPlus', 'Steigender Handelsumsatz'], ['saison', 'Saisonmuster (gleicher Monat früher)'],
  ['branchenMom', 'Starke Branche'], ['momInBranche', 'Stärker als die eigene Branche'], ['ebitEvBranche', 'Günstiger als die eigene Branche'],
  ['roic', 'Rendite auf das eingesetzte Kapital'], ['ebitEv', 'Günstig nach Betriebsgewinn (EV/EBIT)'], ['opMarge', 'Operative Marge'], ['opMargePlus', 'Steigende operative Marge'], ['bruttoMargePlus', 'Steigende Bruttomarge'],
  ['gewinnPlus', 'Gewinnwachstum'], ['umsatzPreis', 'Günstig nach Umsatz'], ['gpEv', 'Bruttogewinn je Unternehmenswert'], ['dividende', 'Dividendenrendite'], ['ausschuettung', 'Dividende plus Rückkäufe'], ['dividendenJahre', 'Jahre mit steigender Dividende'],
  ['schuldenAb', 'Sinkende Schulden'], ['piotroski', 'Bilanz-Check nach Piotroski'], ['kapitalumschlag', 'Umsatz je Bilanzsumme'], ['fuePreis', 'Forschung je Börsenwert'], ['gewinnStetig', 'Stetige Gewinne'],
  ['ueberraschung', 'Gewinnüberraschung'], ['reaktion', 'Kursreaktion auf die letzten Zahlen'], ['insider', 'Käufe des Managements (6 Monate)'],
]);
export const KEYS = Object.freeze([...FEATURES, ...EXTRA, ...NEW].map((f) => f[0])), F = Object.freeze(Object.fromEntries(KEYS.map((k, i) => [k, i])));
export const NAMES = Object.freeze(Object.fromEntries([...FEATURES, ...EXTRA, ...NEW].map((f) => [f[0], f[1]])));
export const WORLDS = Object.freeze([
  { id: 'usa1000', name: '1.000 größte US-Firmen', bench: 'SPY', top: 1000, sizes: [20, 50], slots: [10, 20, 30, 50] },
  { id: 'sp500', name: 'S&P 500', bench: 'SPY', top: 520, sizes: [20, 50], slots: [10, 20, 30, 50] },
  { id: 'ndx', name: 'Nasdaq-100', bench: 'QQQ', top: 110, sizes: [10, 20], slots: [5, 10, 20, 30] },
  { id: 'neben', name: 'Nebenwerte', bench: 'IWM', top: 1500, sizes: [20, 50], slots: [10, 20, 30, 50] },
]);

const Q = ['gpa', 'roe', 'fcfMargin', 'equityToAssets', 'accrualsLow'], V = ['earningsYield', 'fcfYield', 'bookToPrice'], M = ['momentum12_1'];
/** Katalog. g: Merkmalsgruppen (Mittel der Mittel) · vor: erst die besten `keep` nach diesen Gruppen · hold: Monate je Umschichtung · trend: nur bei SPY über der 200-Tage-Linie · plus: Merkmal muss positiv sein. */
export const CATALOG = Object.freeze([
  ['momentum', 'Momentum', 'Kursstärke', { g: [M] }], ['momentum9', 'Momentum 9 Monate', 'Kursstärke', { g: [['mom9_1']] }], ['momentum6', 'Momentum 6 Monate', 'Kursstärke', { g: [['mom6_1']] }],
  ['momentum-mix', 'Momentum 6, 9 und 12 Monate', 'Kursstärke', { g: [['mom6_1', 'mom9_1', 'momentum12_1']] }], ['momentum-risiko', 'Momentum je Schwankung', 'Kursstärke', { g: [['momVol']] }], ['momentum-rest', 'Momentum ohne Marktanteil', 'Kursstärke', { g: [['restMom']] }],
  ['momentum-frueh', 'Momentum vor 7 bis 12 Monaten', 'Kursstärke', { g: [['mom12_7']] }], ['hoch52', 'Nahe am 52-Wochen-Hoch', 'Kursstärke', { g: [['high52']] }], ['trendguete', 'Gleichmäßiger Trend', 'Kursstärke', { g: [['trendGuete']] }],
  ['stetig', 'Stetiger Anstieg', 'Kursstärke', { g: [['stetig']] }], ['momentum-stetig', 'Momentum mit stetigem Anstieg', 'Kursstärke', { g: [['stetig']], vor: [M], keep: 0.1 }], ['momentum-trend', 'Momentum nur im Aufwärtsmarkt', 'Kursstärke', { g: [M], trend: true }],
  ['momentum-quartal', 'Momentum, vierteljährlich', 'Kursstärke', { g: [M], hold: 3 }], ['momentum-halbjahr', 'Momentum, halbjährlich', 'Kursstärke', { g: [M], hold: 6 }], ['momentum-ruhig', 'Momentum ohne Zockerwerte', 'Kursstärke', { g: [M], vor: [['lowVol', 'keineLotterie']], keep: 0.7 }],
  ['branchen', 'Starke Branchen', 'Branchen', { g: [M], vor: [['branchenMom']], keep: 0.2 }], ['in-branche', 'Stärkste der eigenen Branche', 'Branchen', { g: [['momInBranche']] }], ['branche-aktie', 'Starke Aktien in starken Branchen', 'Branchen', { g: [['branchenMom'], ['momInBranche']] }],
  ['umkehr1m', 'Verlierer des letzten Monats', 'Umkehr', { g: [['reversal1m']] }], ['umkehr3j', 'Verlierer der letzten 3 Jahre', 'Umkehr', { g: [['langUmkehr']] }], ['quality-dip', 'Rückschlag bei Qualität', 'Umkehr', { g: [['reversal1m']], vor: [Q], keep: 0.3 }], ['trend-dip', 'Rückschlag im Aufwärtstrend', 'Umkehr', { g: [['reversal1m']], vor: [M], keep: 0.2 }], ['saison', 'Saisonmuster', 'Umkehr', { g: [['saison']] }],
  ['quality', 'Quality', 'Qualität', { g: Q.map((k) => [k]), min: 4 }], ['gpa', 'Bruttogewinn je Bilanzsumme', 'Qualität', { g: [['gpa']] }], ['roic', 'Hohe Kapitalrendite', 'Qualität', { g: [['roic']] }], ['piotroski', 'Piotroski-Bilanzcheck', 'Qualität', { g: [['piotroski']] }], ['stetige-gewinne', 'Stetige Gewinne', 'Qualität', { g: [['gewinnStetig']] }],
  ['margen', 'Steigende Margen', 'Qualität', { g: [['opMargePlus'], ['bruttoMargePlus']], min: 2 }], ['cash', 'Saubere Gewinne', 'Qualität', { g: [['accrualsLow']] }], ['burggraben', 'Hohe Margen und Kapitalrendite', 'Qualität', { g: [['grossMargin'], ['opMarge'], ['roic'], ['gewinnStetig']], min: 4 }],
  ['value', 'Value', 'Bewertung', { g: V.map((k) => [k]), min: 3 }], ['ev-ebit', 'Günstig nach EV/EBIT', 'Bewertung', { g: [['ebitEv']] }], ['zauberformel', 'Zauberformel (Greenblatt)', 'Bewertung', { g: [['ebitEv'], ['roic']], min: 2 }], ['zauberformel-jahr', 'Zauberformel, jährlich', 'Bewertung', { g: [['ebitEv'], ['roic']], min: 2, hold: 12 }], ['fcf', 'Cash-Kühe (Free-Cashflow-Rendite)', 'Bewertung', { g: [['fcfYield']] }],
  ['umsatz', 'Günstig nach Umsatz', 'Bewertung', { g: [['umsatzPreis']] }], ['gp-ev', 'Bruttogewinn je Unternehmenswert', 'Bewertung', { g: [['gpEv']] }], ['value-branche', 'Günstiger als die Branche', 'Bewertung', { g: [['ebitEvBranche']] }], ['trending-value', 'Trending Value (O’Shaughnessy)', 'Bewertung', { g: [['rs6']], vor: [['earningsYield', 'fcfYield', 'bookToPrice', 'umsatzPreis', 'ebitEv', 'ausschuettung']], keep: 0.1 }], ['value-piotroski', 'Value mit guter Bilanz', 'Bewertung', { g: [['piotroski']], vor: [V], keep: 0.2 }], ['garp', 'Wachstum zum fairen Preis', 'Bewertung', { g: [['gewinnPlus'], ['revenueGrowthYoy'], ['earningsYield'], ['ebitEv']], min: 4 }],
  ['wachstum', 'Umsatzwachstum', 'Wachstum', { g: [['revenueGrowthYoy'], ['revenueCagr3y']], min: 2 }], ['rule40', 'Rule of 40', 'Wachstum', { g: [['ruleOf40']] }], ['gewinnwachstum', 'Gewinnwachstum', 'Wachstum', { g: [['gewinnPlus']] }], ['canslim', 'Wachstumsführer (nach CAN SLIM)', 'Wachstum', { g: [['gewinnPlus'], ['revenueGrowthYoy'], ['high52'], ['rs6'], ['ueberraschung']], min: 4 }], ['innovation', 'Forschungsstark', 'Wachstum', { g: [['fuePreis']] }], ['wachstum-momentum', 'Wachstum + Momentum', 'Wachstum', { g: [M, ['revenueGrowthYoy', 'revenueCagr3y']], min: 2 }], ['wachstum-profitabel', 'Profitables Wachstum', 'Wachstum', { g: [['revenueGrowthYoy'], ['gpa'], ['fcfMargin']], min: 3 }],
  ['rueckkauf', 'Aktienrückkäufe', 'Ausschüttung', { g: [['buyback']] }], ['dividende', 'Hohe Dividende', 'Ausschüttung', { g: [['dividende']], plus: 'dividende' }], ['dividenden-wachstum', 'Dividendenwachstum', 'Ausschüttung', { g: [['dividendenJahre'], ['gewinnStetig']], min: 2, plus: 'dividendenJahre' }], ['ausschuettung', 'Dividende plus Rückkäufe', 'Ausschüttung', { g: [['ausschuettung']] }], ['ausschuettung-momentum', 'Ausschüttung + Momentum', 'Ausschüttung', { g: [['ausschuettung'], M], min: 2 }], ['schuldenabbau', 'Dividende, Rückkäufe, weniger Schulden', 'Ausschüttung', { g: [['ausschuettung'], ['schuldenAb']], min: 2 }],
  ['ruhig', 'Ruhige Aktien', 'Risiko', { g: [['lowVol']] }], ['beta', 'Geringe Marktabhängigkeit', 'Risiko', { g: [['betaNiedrig']] }], ['konservativ', 'Konservative Formel (van Vliet)', 'Risiko', { g: [M, ['ausschuettung']], vor: [['lowVol']], keep: 0.5, min: 2 }], ['ruhig-quality', 'Ruhig + Quality', 'Risiko', { g: [['lowVol'], Q], min: 2 }], ['ruhig-momentum', 'Ruhig + Momentum', 'Risiko', { g: [['lowVol'], M], min: 2 }],
  ['ueberraschung', 'Gewinnüberraschung', 'Ereignis', { g: [['ueberraschung']] }], ['reaktion', 'Starke Reaktion auf Zahlen', 'Ereignis', { g: [['reaktion']] }], ['ueberraschung-momentum', 'Gewinnüberraschung + Momentum', 'Ereignis', { g: [['ueberraschung'], ['reaktion'], M], min: 3 }], ['insider', 'Käufe des Managements', 'Ereignis', { g: [['insider']], plus: 'insider' }], ['insider-value', 'Managementkäufe + Value', 'Ereignis', { g: [V], plus: 'insider' }], ['insider-momentum', 'Managementkäufe + Momentum', 'Ereignis', { g: [M], plus: 'insider' }], ['insider-quality', 'Managementkäufe + Quality', 'Ereignis', { g: [Q], plus: 'insider' }],
  ['quality-momentum', 'Quality + Momentum', 'Mischung', { g: [M, Q], min: 2 }], ['value-momentum', 'Value + Momentum', 'Mischung', { g: [M, V], min: 2 }], ['quality-value', 'Quality + Value', 'Mischung', { g: [Q, V], min: 2 }], ['qvm', 'Quality + Value + Momentum', 'Mischung', { g: [M, Q, V], min: 3 }], ['multifaktor', 'Alle Faktoren', 'Mischung', { g: [M, Q, V, ['lowVol']], min: 4 }], ['momentum-gpa', 'Momentum + Bruttogewinn', 'Mischung', { g: [M, ['gpa']], min: 2 }], ['momentum-rueckkauf', 'Momentum + Rückkäufe', 'Mischung', { g: [M, ['buyback']], min: 2 }], ['ideen', 'Momentum + Bruttogewinn + Rückkäufe', 'Mischung', { g: [M, ['gpa'], ['buyback']], min: 3 }], ['momentum-roic', 'Momentum bei hoher Kapitalrendite', 'Mischung', { g: [M], vor: [['roic']], keep: 0.3 }], ['gewinner-quality', 'Quality unter den Gewinnern', 'Mischung', { g: [Q], vor: [M], keep: 0.2 }],
  ['groesste', 'Die größten Firmen', 'Größe', { g: [['size']] }], ['kleinste', 'Die kleinsten der Liste', 'Größe', { g: [['size']], low: true }],
].map(([id, name, familie, o]) => Object.freeze({ id, name, familie, min: 1, hold: 1, ...o })));

const isNum = (x) => typeof x === 'number' && Number.isFinite(x), day = (d) => Date.parse(d + 'T00:00:00Z') / 864e5, iso = (n) => new Date(n * 864e5).toISOString().slice(0, 10);
const F32 = (n) => new Float32Array(new SharedArrayBuffer(n * 4)), I32 = (n) => new Int32Array(new SharedArrayBuffer(n * 4));

/** Weitere Kursmerkmale (nur Balken bis t). */
export function priceMore(m, s, t) {
  const base = s * m.T, k = []; for (let i = t; i >= 0 && k.length < 757; i--) if (m.c[base + i] > 0) k.push(i);
  if (k.length < 253 || k[0] !== t) return null;
  const c = (j) => m.c[base + k[j]], spy = (j) => m.spyClose[k[j]];
  let sx = 0, sy = 0, sxx = 0, sxy = 0, n = 0; const ex = [];
  for (let j = 0; j < 252; j++) { const y = Math.log(c(j) / c(j + 1)), x = Math.log(spy(j) / spy(j + 1)); if (!(isNum(x) && isNum(y))) continue; sx += x; sy += y; sxx += x * x; sxy += x * y; n++; ex.push([j, x, y]); }
  const vx = sxx / n - (sx / n) ** 2, beta = vx > 0 ? (sxy / n - sx * sy / n / n) / vx : null; let restMom = null;
  if (beta !== null) { const e = ex.filter((q) => q[0] >= 21).map(([, x, y]) => y - beta * x), a = e.reduce((p, q) => p + q, 0) / e.length, v = e.reduce((p, q) => p + (q - a) ** 2, 0) / e.length; restMom = v > 0 ? a / Math.sqrt(v) : null; }
  let tx = 0, ty = 0, txx = 0, txy = 0, tyy = 0; const N = 90; for (let j = 0; j < N; j++) { const x = -j, y = Math.log(c(j)); tx += x; ty += y; txx += x * x; txy += x * y; tyy += y * y; }
  const cov = txy / N - tx * ty / N / N, wx = txx / N - (tx / N) ** 2, wy = tyy / N - (ty / N) ** 2, slope = cov / wx, r2 = wy > 0 ? (cov * cov) / (wx * wy) : 0;
  let hi = 0, dd = 0; for (let j = 252; j >= 0; j--) { hi = Math.max(hi, c(j)); dd = Math.min(dd, c(j) / hi - 1); }
  let v20 = 0, v120 = 0; for (let j = 0; j < 120; j++) { const d = m.v[base + k[j]] * m.rc[base + k[j]]; v120 += d; if (j < 20) v20 += d; }
  return { mom12_7: c(147) / c(252) - 1, restMom, trendGuete: (Math.exp(slope * 252) - 1) * r2, langUmkehr: k.length >= 757 ? -(c(252) / c(756) - 1) : null, betaNiedrig: beta === null ? null : -beta, verlustKlein: dd, umsatzPlus: v120 > 0 ? (v20 / 20) / (v120 / 120) : null };
}

/** Weitere Fundamentalmerkmale: nur vor dem Stichtag Eingereichtes, Frische wie fundamentalFeatures (Aufrufer prüft). */
export function fundamentalMore(b, date, cap) {
  const asOf = iso(day(date) - 1), rows = {}, R = (k) => (rows[k] ||= PIT.visibleAnnual(b, k, asOf)), L = (k) => { const r = R(k)[0]; return r && isNum(r[3]) ? r[3] : null; };
  const P = (k) => { const a = R(k); return a[0] && a[1] && a[0][0] - a[1][0] === 1 && isNum(a[1][3]) ? a[1][3] : null; }, div = (x, y) => (isNum(x) && isNum(y) && y > 0 ? x / y : null), diff = (x, y) => (isNum(x) && isNum(y) ? x - y : null);
  const rev = L('revenue'), rev0 = P('revenue'), op = L('operating_income'), op0 = P('operating_income'), gp = L('gross_profit'), gp0 = P('gross_profit'), ni = L('net_income'), ni0 = P('net_income'), as = L('total_assets'), as0 = P('total_assets');
  const debt = L('total_debt'), debt0 = P('total_debt'), cash = L('cash_and_equivalents') ?? 0, eq = L('stockholders_equity'), ocf = L('operating_cash_flow'), fresh = (k) => { const r = R(k)[0], q = R('revenue')[0]; return r && q && r[0] === q[0] && isNum(r[3]) ? Math.abs(r[3]) : 0; };
  const ev = cap > 0 ? cap + (debt ?? 0) - cash : null, invested = eq !== null ? eq + (debt ?? 0) - cash : null, pay = fresh('dividends_paid'), back = fresh('share_repurchases');
  const sh = R('shares_outstanding'), cr = div(L('current_assets'), L('current_liabilities')), cr0 = div(P('current_assets'), P('current_liabilities')), tests = [
    ni === null ? null : ni > 0, ocf === null ? null : ocf > 0, diff(div(ni, as), div(ni0, as0)), diff(ocf, ni), diff(div(debt0, as0), div(debt, as)), diff(cr, cr0), PIT.changeOver(b, 'shares_outstanding', asOf, 1), diff(div(gp, rev), div(gp0, rev0)), diff(div(rev, as), div(rev0, as0))];
  let pass = 0, can = 0; tests.forEach((x, i) => { if (x === null || x === undefined) return; can++; if (i === 6 ? x <= 0.002 : typeof x === 'boolean' ? x : x > 0) pass++; });
  const dps = R('dividends_declared_per_share'); let years = 0; for (let i = 0; i + 1 < dps.length && dps[i][0] - dps[i + 1][0] === 1 && dps[i][3] > dps[i + 1][3] * 1.005; i++) years++;
  const roa = []; for (const r of R('net_income').slice(0, 5)) { const a = R('total_assets').find((q) => q[0] === r[0]); if (a && a[3] > 0) roa.push(r[3] / a[3]); }
  const mr = roa.reduce((x, y) => x + y, 0) / (roa.length || 1), sd = Math.sqrt(roa.reduce((x, y) => x + (y - mr) ** 2, 0) / (roa.length || 1));
  return {
    roic: op !== null && invested > 0.02 * (as ?? 0) ? Math.min(3, op / invested) : null, ebitEv: op !== null && ev > 0 ? op / ev : null, opMarge: div(op, rev), opMargePlus: diff(div(op, rev), div(op0, rev0)), bruttoMargePlus: diff(div(gp, rev), div(gp0, rev0)),
    gewinnPlus: ni0 > 0 && ni !== null ? Math.min(5, ni / ni0 - 1) : null, umsatzPreis: div(rev, cap), gpEv: gp !== null && ev > 0 ? gp / ev : null, dividende: cap > 0 ? pay / cap : null, ausschuettung: cap > 0 ? (pay + back) / cap : null, dividendenJahre: dps.length ? years : 0,
    schuldenAb: as0 > 0 && debt !== null && debt0 !== null ? -(debt - debt0) / as0 : null, piotroski: can >= 7 ? pass / can : null, kapitalumschlag: div(rev, as), fuePreis: cap > 0 && L('research_and_development') > 0 ? L('research_and_development') / cap : null, gewinnStetig: roa.length >= 4 && mr > 0 ? -sd / mr : null,
    shN: sh.length,
  };
}

/** Damalige Indexmitglieder aus den SEC-Bestandsmeldungen der Indexfonds (INDEXPOP 1.2.0). Rückgabe je Fonds: [{ date, members: Map(s → Wert), total }]. */
export function loadMembership(m, cikOf, file = path.join(ROOT, 'docs/quant-recovery/v12/indexpop/register-1.2.0.json.gz'), funds = ['SPY', 'QQQ']) {
  const reg = JSON.parse(zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')), idx = new Map(m.ids.map((id, s) => [id, s])), byCik = new Map();
  for (let s = 0; s < m.S; s++) { const c = +cikOf(s); if (c) { if (!byCik.has(c)) byCik.set(c, []); byCik.get(c).push(s); } }
  const out = Object.fromEntries(funds.map((f) => [f, []])), at = (d) => { let lo = 0, hi = m.T; while (lo < hi) { const x = (lo + hi) >> 1; if (m.dates[x] <= d) lo = x + 1; else hi = x; } return lo - 1; };
  for (const sn of reg.snapshots) {
    if (!out[sn.fund]) continue; const t = at(sn.date); if (t < 0) continue;
    const live = (s) => { for (let k = t; k > t - 8 && k >= 0; k--) if (m.c[s * m.T + k] > 0) return true; return false; }, members = new Map(); let k = 0, total = 0;
    sn.cols.dk.forEach((d, i) => { k += d; total++; const id = sn.cols.id[i], v = sn.cols.v[i]; let s = id >= 0 ? idx.get(reg.securityIds[id]) : undefined; if (s !== undefined && !live(s)) s = undefined; if (s === undefined && reg.keys[k][1]) { const c = (byCik.get(+reg.keys[k][1]) || []).filter(live); if (c.length === 1) s = c[0]; } if (s !== undefined) members.set(s, (members.get(s) || 0) + v); });
    out[sn.fund].push({ date: sn.date, members, total });
  }
  for (const f of funds) out[f].sort((a, b) => (a.date < b.date ? -1 : 1)); return out;
}
export const membersAt = (list, date, maxAge = 430) => { const x = list.findLast((r) => r.date <= date); return x && day(date) - day(x.date) <= maxAge ? x : null; };

/** Rohmerkmale je Monat: größte 2.500 nach Börsenwert und alle Indexmitglieder. shift: Umschichtung so viele Sitzungen nach Ultimo. */
export function table(m, bundleOf, { from = FROM, pool = POOL, shift = 0, sicOf = () => null, cikOf = () => null, member = {}, insider = {}, sue = {}, openLast = false } = {}) {
  const all = monthEnds(m.dates, 2007).map((t) => t + shift).filter((t) => t < m.T), a0 = all.findIndex((t) => m.dates[t] >= from), ends = all.slice(a0), months = [], K = KEYS.length, E = ends.length - (openLast ? 0 : 1);
  const at = (d) => { let lo = 0, hi = m.T; while (lo < hi) { const x = (lo + hi) >> 1; if (m.dates[x] <= d) lo = x + 1; else hi = x; } return lo - 1; }, close = (s, t) => { for (let k = t; k > t - 6 && k >= 0; k--) if (m.c[s * m.T + k] > 0) return m.c[s * m.T + k]; return NaN; };
  for (let e = 0; e < E; e++) {
    const t = ends[e], tn = ends[e + 1], date = m.dates[t], caps = [], inIdx = {}, pruef = {};
    for (const [f, l] of Object.entries(member)) inIdx[f] = membersAt(l, date);
    for (let s = 0; s < m.S; s++) { const i = s * m.T + t; if (!(m.c[i] > 0)) continue; const isIn = Object.values(inIdx).some((x) => x && x.members.has(s)); if (m.rank[i] > 3000 && !isIn) continue; const { cap, grund } = checkedCap(m, s, t, bundleOf(s)); if (grund) pruef[grund] = (pruef[grund] || 0) + 1; if (cap > 0 || isIn) caps.push([s, cap > 0 ? cap : 0, 0, grund === 'AUSLAND']); }
    caps.sort((a, b) => b[1] - a[1] || a[0] - b[0]);
    const sp = inIdx.SPY?.members, lines = new Map(); for (const [s] of caps) { const c = cikOf(s); if (c) lines.set(c, (lines.get(c) || 0) + 1); }
    for (const x of [inIdx.SPY, inIdx.QQQ]) if (x) { const q = caps.filter(([s, c]) => c > 0 && x.members.get(s) > 0).map(([s, c]) => c / x.members.get(s)).sort((a, b) => a - b), f = q[q.length >> 1]; if (f) for (const r of caps) { if (x !== inIdx.SPY && sp?.has(r[0])) continue; const n = lines.get(cikOf(r[0])) || 1, g = x.members.get(r[0]) * f * n; if (g > 0 && !(r[1] / g > 1 / 4 && r[1] / g < 4)) { if (r[1]) pruef.GEWICHT = (pruef.GEWICHT || 0) + 1; r[2] = g; r[1] = 0; } } } // ohne glaubwürdige Meldung: Größe aus dem Indexgewicht
    caps.sort((a, b) => (b[1] || b[2] || 0) - (a[1] || a[2] || 0) || a[0] - b[0]);
    const rows = []; let pos = 0;
    for (const [s, cap0, est, fremd] of caps) {
      const isIn = Object.values(inIdx).some((x) => x && x.members.has(s)), place = !fremd && (cap0 > 0 || est > 0) ? pos++ : 99999; if (place >= pool && !isIn) continue;
      const r = tn === undefined ? 0 : forwardReturn(m, s, t, tn); if (!isNum(r)) continue;
      const cap = cap0 || est || 0, b = bundleOf(s), raw = m.rc[s * m.T + t], ff = fundamentalFeatures(b, date, raw), x = { ...(priceFeatures(m, s, t) || {}), ...(extraFeatures(m, s, t) || {}), ...(priceMore(m, s, t) || {}) };
      if (ff) { const k = ff.size > 0 && cap > 0 ? ff.size / cap : 1; for (const y of V) if (isNum(ff[y])) ff[y] *= k; Object.assign(x, ff, fundamentalMore(b, date, cap)); }
      x.size = cap || null;
      let sum = 0, n = 0; for (let q = a0 + e + 1 - 12; q > 0 && n < 10; q -= 12) { const c1 = close(s, all[q]), c0 = close(s, all[q - 1]); if (!(c1 > 0 && c0 > 0)) break; sum += Math.min(1, c1 / c0 - 1); n++; } if (n >= 3) x.saison = sum / n;
      const id = m.ids[s], last = (sue[id] || []).findLast((v) => v[0] < date);
      if (last && day(date) - day(last[0]) <= FRESH_SUE) { x.ueberraschung = Math.max(-10, Math.min(10, last[1])); const k = at(last[0]), c0 = close(s, k - 1), c1 = close(s, k + 1); if (k + 1 <= t && c0 > 0 && c1 > 0) x.reaktion = c1 / c0 - m.spyClose[k + 1] / m.spyClose[k - 1]; }
      const buys = (insider[id] || []).filter((v) => v[0] < date && day(date) - day(v[0]) <= 182 && Math.abs(v[2]) >= 0), who = new Set(buys.filter((v) => v[1]).map((v) => v[1])).size, val = buys.reduce((p, v) => p + v[2], 0); x.insider = who ? who + Math.min(0.99, cap > 0 ? (val / cap) * 100 : 0) : 0;
      rows.push({ s, place, cap, teil: cap / (lines.get(cikOf(s)) || 1), r, bps: sideBps(m.adv[s * m.T + t]) / 1e4, vol: x.vol, sic: String(sicOf(s) || '').slice(0, 2), x });
    }
    const g = new Map(); for (const r of rows) { if (!r.sic) continue; const q = g.get(r.sic) || { n: 0, m: 0, k: 0, v: 0 }; if (isNum(r.x.momentum12_1)) { q.n++; q.m += Math.min(2, r.x.momentum12_1); } if (isNum(r.x.ebitEv)) { q.k++; q.v += Math.max(-0.5, Math.min(0.5, r.x.ebitEv)); } g.set(r.sic, q); }
    for (const r of rows) { const q = g.get(r.sic); if (!q) continue; if (q.n >= 5) { r.x.branchenMom = q.m / q.n; if (isNum(r.x.momentum12_1)) r.x.momInBranche = r.x.momentum12_1 - q.m / q.n; } if (q.k >= 5 && isNum(r.x.ebitEv)) r.x.ebitEvBranche = r.x.ebitEv - q.v / q.k; }
    months.push({ t, tn, date, on: m.spyOn200[t], year: +m.dates[Math.min(t + 8, tn ?? t)].slice(0, 4), inIdx, pruef, rows: rows.map(({ x, ...r }) => ({ ...r, f: Float32Array.from(KEYS, (k) => (isNum(x[k]) ? x[k] : NaN)) })) });
  }
  return { ends, months, K };
}

/** Eine Welt als dichte Felder (Ränge innerhalb der Welt), passend zu makeRunner/search der Stufe 19. */
export function world(m, tab, w) {
  const E = tab.months.length, K = KEYS.length, N = E * w.top, fund = w.id === 'sp500' ? 'SPY' : w.id === 'ndx' ? 'QQQ' : null;
  const d = { E, K, top: w.top, S: m.S, ends: tab.ends, sid: I32(N).fill(-1), len: I32(E), pct: F32(N * K).fill(NaN), raw: new Float32Array(N * K).fill(NaN), ret: F32(N), bps: F32(N), inv: F32(N), cap: F32(N), on: new Uint8Array(new SharedArrayBuffer(E)), year: I32(E) };
  tab.months.forEach((mo, e) => {
    const list = mo.rows.filter((r) => (fund ? mo.inIdx[fund]?.members.has(r.s) : w.id === 'neben' ? r.place >= 1000 && r.place < 2500 : r.place < 1000)).slice().sort((a, b) => b.cap - a.cap).slice(0, w.top);
    d.len[e] = list.length; d.on[e] = mo.on; d.year[e] = mo.year;
    list.forEach((r, j) => { const i = e * w.top + j; d.sid[i] = r.s; d.ret[i] = r.r; d.bps[i] = r.bps; d.inv[i] = 1 / Math.max(0.1, r.vol || 0.5); d.cap[i] = r.teil || 1; d.raw.set(r.f, i * K); });
    for (let k = 0; k < K; k++) pctRank(list.map((r) => (r.f[k] === r.f[k] ? r.f[k] : null))).forEach((p, j) => { if (p !== null) d.pct[(e * w.top + j) * K + k] = p; });
  });
  return d;
}

/** Titel einer Katalog-Strategie am Monat e (beste zuerst). */
export function picksAt(d, st, e, n) {
  const base = e * d.top, score = (groups, min, j) => { let a = 0, c = 0; for (const ks of groups) { let s = 0, q = 0; for (const k of ks) { const v = d.pct[(base + j) * d.K + F[k]]; if (v === v) { s += v; q++; } } if (q >= Math.ceil(ks.length * 0.6)) { a += s / q; c++; } } return c >= min ? a / c : NaN; };
  let js = Array.from({ length: d.len[e] }, (_, j) => j); if (st.plus) js = js.filter((j) => d.raw[(base + j) * d.K + F[st.plus]] > 0);
  if (st.vor) { const q = js.map((j) => [j, score(st.vor, 1, j)]).filter((x) => x[1] === x[1]).sort((x, y) => y[1] - x[1] || x[0] - y[0]); js = q.slice(0, Math.max(n, Math.round(q.length * st.keep))).map((x) => x[0]); }
  return js.map((j) => [j, score(st.g, st.min, j) * (st.low ? -1 : 1)]).filter((x) => x[1] === x[1]).sort((x, y) => y[1] - x[1] || x[0] - y[0]).slice(0, n).map((x) => base + x[0]);
}

const week = (d) => Math.floor((day(d) + 3) / 7);
/** Führt ein Depot: Gewichte laufen zwischen den Umschichtungen mit, Kosten auf jede Gewichtsänderung. targets(e) → [{ s, w, bps }] oder null (halten). */
export function simulate(m, ends, E, targets, { curve = false } = {}) {
  let pos = new Map(), nav = 1; const monthly = [], capped = [], pts = curve ? [[m.dates[ends[0]], 1]] : null; let turn = 0, names = 0;
  for (let e = 0; e < E; e++) {
    const t = ends[e], tn = ends[e + 1], want = targets(e); let cost = 0;
    if (want) { const now = new Map(); for (const x of want) { const o = pos.get(x.s); cost += Math.abs(x.w - (o ? o.w : 0)) * x.bps; turn += Math.max(0, x.w - (o ? o.w : 0)); now.set(x.s, { w: x.w, bps: x.bps }); } for (const [s, o] of pos) if (!now.has(s)) cost += o.w * o.bps; pos = now; }
    let inv = 0, g = 0, gc = 0; const legs = []; for (const [s, o] of pos) { const r = forwardReturn(m, s, t, tn); inv += o.w; if (!isNum(r)) continue; legs.push([s, o.w, r]); g += o.w * r; gc += o.w * Math.min(CAP, r); }
    if (curve) for (let k = t + 1; k <= tn; k++) if (k === tn || week(m.dates[k + 1] ?? '2999-01-01') !== week(m.dates[k])) { if (k === tn && !(e === E - 1 || week(m.dates[k + 1] ?? '2999-01-01') !== week(m.dates[k]))) continue; let v = 1 - legs.reduce((a, x) => a + x[1], 0); for (const [s, w] of legs) { const o = s * m.T; let i = t + 1; while (i <= k && !(m.o[o + i] > 0)) i++; let j = k; while (j >= i && !(m.c[o + j] > 0)) j--; const term = m.terminal[s]; v += w * (i > k || j < i ? 1 : (m.c[o + j] / m.o[o + i]) * (term >= 0 && term <= k ? m.recovery[s] : 1)); } pts.push([m.dates[k], nav * (1 - cost) * v]); }
    monthly.push(g - cost); capped.push(gc - cost); nav *= 1 + g - cost; names += pos.size;
    const next = new Map(); for (const [s, w, r] of legs) { const v = (w * (1 + r)) / (1 + g); if (v > 0 && !(m.terminal[s] >= 0 && m.terminal[s] <= tn)) next.set(s, { w: v, bps: pos.get(s).bps }); } pos = next;
  }
  return { monthly, capped, pts, umschlag: turn / E, titel: names / E };
}
/** Zielbestand je Monat, der Reihe nach ab e = 0 aufzurufen: [{ i, s, bps, w }], [] = Geldmarkt, null = Bestand halten. */
function plan(d, st, n) {
  let was = true;
  return (e) => {
    const on = !st.trend || !!d.on[e]; if (!on) { was = false; return []; }
    if (e % st.hold && was) return null; was = true; const p = picksAt(d, st, e, n), w = 1 / Math.max(p.length, n / 2); return p.map((i) => ({ i, s: d.sid[i], bps: d.bps[i], w }));
  };
}
export const runStrategy = (m, d, st, n, opt) => simulate(m, d.ends, d.E, plan(d, st, n), opt);
/** Was das Depot nach der Entscheidung im Monat e wirklich hält; dieselbe Regel wie im Rückblick (seltene Umschichtung, Geldmarkt). */
export function heldAt(d, st, n, e) { const f = plan(d, st, n); let h = []; for (let x = 0; x <= e; x++) h = f(x) || h; return h; }
export const everyone = (d, kind) => (e) => { const b = e * d.top, n = d.len[e]; let tot = 0; for (let j = 0; j < n; j++) tot += kind === 'cap' ? d.cap[b + j] : 1; return Array.from({ length: n }, (_, j) => ({ s: d.sid[b + j], bps: d.bps[b + j], w: (kind === 'cap' ? d.cap[b + j] : 1) / tot })); };

const ann = (a) => (a.length ? cagr(a) : null), lg = (x) => Math.log(1 + Math.max(-0.999, x));
/** Kennzahlen gegen den eigenen Maßstab und SPY. */
export function stats(r, year, bench, spy) {
  const E = r.monthly.length, h = E >> 1, ys = [...new Set(year)], yr = (a, y) => a.reduce((p, x, i) => (year[i] === y ? p * (1 + x) : p), 1) - 1, mean = r.monthly.reduce((a, x) => a + x, 0) / E, sd = Math.sqrt(r.monthly.reduce((a, x) => a + (x - mean) ** 2, 0) / E);
  let hi = 0, dd = 0; for (const [, v] of r.pts || []) { hi = Math.max(hi, v); dd = Math.min(dd, v / hi - 1); }
  return { cagr: ann(r.monthly), gekappt: ann(r.capped), maxDd: r.pts ? dd : maxDd(r.monthly), schwankung: sd * Math.sqrt(12), haelfte1: ann(r.monthly.slice(0, h)), haelfte2: ann(r.monthly.slice(h)), letzte5: ann(r.monthly.slice(-60)), bench: ann(bench), jahreVorn: ys.filter((y) => yr(r.monthly, y) > yr(bench, y)).length, jahreVornSpy: ys.filter((y) => yr(r.monthly, y) > yr(spy, y)).length, jahre: ys.length, p: bootstrapP(r.monthly.map((x, i) => lg(x) - lg(bench[i])), 1999), umschlag: r.umschlag, titel: r.titel };
}

/** Auswahl unter den Katalog-Strategien nur aus der Vergangenheit: jedes Jahr die besten k nach den letzten `look` Jahren (0 = alle). */
export function walkCatalog(rows, year, { first = 2016, k = 3, look = 0 } = {}) {
  const ys = [...new Set(year)].filter((y) => y >= first), out = [], wahl = [];
  for (const y of ys) { const es = year.map((v, e) => (v < y && (!look || v >= y - look) ? e : -1)).filter((e) => e >= 0), now = year.map((v, e) => (v === y ? e : -1)).filter((e) => e >= 0), top = rows.map((r) => [r, es.reduce((a, e) => a + lg(r.monthly[e]), 0)]).sort((a, b) => b[1] - a[1]).slice(0, k).map((x) => x[0]); wahl.push({ jahr: y, wahl: top.map((r) => r.welt + ':' + r.id) }); for (const e of now) out.push([e, top.reduce((a, r) => a + r.monthly[e], 0) / k]); }
  return { idx: out.map((x) => x[0]), monthly: out.map((x) => x[1]), wahl };
}

/** Feste Mischungen mehrerer Depots, monatlich zurückgestellt; spy/qqq als Baustein erlaubt. */
export const BLENDS = Object.freeze([
  ['vier-stile', 'Vier Stile je ein Viertel (Momentum, Quality, Value, ruhig)', [['usa1000:momentum', 0.25], ['usa1000:quality', 0.25], ['usa1000:value', 0.25], ['usa1000:ruhig', 0.25]]],
  ['momentum-drei-welten', 'Momentum in drei Welten', [['usa1000:momentum', 1 / 3], ['sp500:momentum', 1 / 3], ['ndx:momentum', 1 / 3]]],
  ['kern30', '70 % S&P 500, 30 % Momentum', [['SPY', 0.7], ['usa1000:momentum', 0.3]]], ['kern50', '50 % S&P 500, 50 % Momentum', [['SPY', 0.5], ['usa1000:momentum', 0.5]]],
  ['momentum-rueckkauf-depots', 'Je zur Hälfte Momentum- und Rückkauf-Depot', [['usa1000:momentum', 0.5], ['usa1000:rueckkauf', 0.5]]], ['qqq-momentum', '50 % Nasdaq-100, 50 % Momentum', [['QQQ', 0.5], ['usa1000:momentum', 0.5]]],
]);

const loadEvents = (f) => (f && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).events || {} : {});
const round = (_, v) => (typeof v === 'number' ? +v.toFixed(4) : v);

async function main() {
  const a = parseArgs(process.argv), inp = loadInputs(a), { m, bench, counts, diagnostics, bundleOf, cikOf } = inp, t0 = Date.now(), log = (x) => console.log(`STRAT ${x} (${Math.round((Date.now() - t0) / 1000)} s)`);
  const sic = JSON.parse(fs.readFileSync(path.join(a.fundamentals, 'index.json'), 'utf8')).issuers || {}, sicOf = (s) => sic[String(cikOf(s) || '').padStart(10, '0')]?.sic, insider = loadEvents(a.insider), sue = loadEvents(a.sue), member = loadMembership(m, cikOf);
  log(`Ereignisse: Insider ${Object.keys(insider).length} Titel, Gewinnüberraschung ${Object.keys(sue).length} Titel`); fs.mkdirSync(a.out, { recursive: true });
  for (const f of ['SPY', 'QQQ']) console.log('STRAT MITGLIEDER ' + f + ' ' + JSON.stringify(member[f].filter((x) => x.date >= '2010-06').map((x) => [x.date, x.members.size, x.total])));
  const opt = { sicOf, cikOf, member, insider, sue }, kopf = { label: 'Forschung, nicht zertifiziert', version: VERSION, smoke: !!a.smoke, data: counts, dataFingerprint: diagnostics.dataFingerprint };
  const benchPts = { ...bench, IWM: (await import('./data.mjs')).loadBenchmarks(ROOT, ['IWM']).IWM }, br = (k, ends, E) => Array.from({ length: E }, (_, e) => valueAt(benchPts[k], m.dates[ends[e + 1]]) / valueAt(benchPts[k], m.dates[ends[e]]) - 1);
  const rows = [], ds = {}, kurven = [], pruefung = [], teil = a.teil || 'alles'; let year, spy, qqq;
  for (const shift of a.smoke || teil === 'suche' ? [0] : SHIFTS) {
    const tab = table(m, bundleOf, { ...opt, shift }); log(`Merkmale Tag +${shift}: ${tab.months.length} Monate`);
    if (!shift) tab.months.forEach((mo, e) => { if (e % 24 && e !== tab.months.length - 1) return; console.log('STRAT PRUEFUNG ' + JSON.stringify({ date: mo.date, ...mo.pruef })); pruefung.push({ date: mo.date, pruef: mo.pruef, groesste: mo.rows.filter((r) => r.place < 30).map((r) => [m.ids[r.s], Math.round(r.cap / 1e9)]) }); });
    for (const w of WORLDS) {
      const d = world(m, tab, w), B = br(w.bench, d.ends, d.E), S = br('SPY', d.ends, d.E), yr = Array.from(d.year);
      if (!shift) {
        ds[w.id] = d; year = yr; spy = S; qqq = br('QQQ', d.ends, d.E); console.log(`STRAT WELT ${w.id} ` + JSON.stringify({ min: Math.min(...d.len), max: Math.max(...d.len), jeJahr: [...new Set(yr)].map((y) => d.len[yr.indexOf(y)]) }));
        if (teil === 'suche') continue;
        for (const k of ['gleich', 'cap']) { const r = simulate(m, d.ends, d.E, everyone(d, k), { curve: true }); rows.push({ welt: w.id, id: 'alle-' + k, name: k === 'cap' ? 'Alle nach Börsenwert' : 'Alle gleich gewichtet', familie: 'Kontrolle', n: w.top, ...stats(r, yr, B, S), monthly: r.monthly }); if (k === 'gleich') kurven.push({ welt: w.id, id: 'alle', punkte: r.pts }); }
      }
      for (const st of CATALOG) for (const n of w.sizes) {
        if (shift && n !== w.sizes[0]) continue; const r = runStrategy(m, d, st, n, { curve: !shift });
        if (!shift) { rows.push({ welt: w.id, id: st.id, name: st.name, familie: st.familie, n, ...stats(r, yr, B, S), tage: [ann(r.monthly)], monthly: r.monthly }); if (n === w.sizes[0]) kurven.push({ welt: w.id, id: st.id, punkte: r.pts }); }
        else rows.find((x) => x.welt === w.id && x.id === st.id && x.n === n).tage.push(ann(r.monthly));
      }
      if (!shift) log(`Katalog ${w.id}`);
    }
  }
  const E = year.length, iwm = br('IWM', ds.neben.ends, E);
  if (teil !== 'suche') {
  const test = rows.filter((r) => r.familie !== 'Kontrolle'), X = new Float32Array(test.length * E), own = (r) => (r.welt === 'ndx' ? qqq : r.welt === 'neben' ? iwm : spy); test.forEach((r, i) => { const b = own(r); r.monthly.forEach((x, e) => { X[i * E + e] = lg(x) - lg(b[e]); }); });
  const draws = blockDraws(E, 1999), rc = realityCheck(X, test.length, E, draws); test.forEach((r, i) => { let s = 0, q = 0; for (let e = 0; e < E; e++) { s += X[i * E + e]; q += X[i * E + e] ** 2; } const mu = s / E, tv = mu / Math.sqrt(Math.max(1e-12, q / E - mu * mu)); r.pKorrigiert = (rc.max.filter((z) => z[1] >= tv).length + 1) / (draws.length + 1); });
  const B20 = test.filter((r) => r.n === WORLDS.find((w) => w.id === r.welt).sizes[0]), wf = {};
  for (const [k, pool, o] of [['K1-alle', B20, { k: 1 }], ['K3-alle', B20, { k: 3 }], ['K10-alle', B20, { k: 10 }], ['K1-3J', B20, { k: 1, look: 3 }], ['K3-3J', B20, { k: 3, look: 3 }], ['K10-3J', B20, { k: 10, look: 3 }], ['K3-1J', B20, { k: 3, look: 1 }], ['K3-sp500', B20.filter((r) => r.welt === 'sp500'), { k: 3 }], ['K3-ndx', B20.filter((r) => r.welt === 'ndx'), { k: 3 }], ['K3-usa1000', B20.filter((r) => r.welt === 'usa1000'), { k: 3 }]]) {
    const r = walkCatalog(pool, year, o), sp = r.idx.map((e) => spy[e]), qq = r.idx.map((e) => qqq[e]); wf[k] = { cagr: ann(r.monthly), maxDd: maxDd(r.monthly), spy: ann(sp), qqq: ann(qq), pSpy: bootstrapP(r.monthly.map((x, i) => lg(x) - lg(sp[i])), 4999), pQqq: bootstrapP(r.monthly.map((x, i) => lg(x) - lg(qq[i])), 4999), wahl: r.wahl };
  }
  const part = (k) => (k === 'SPY' ? spy : k === 'QQQ' ? qqq : B20.find((r) => r.welt + ':' + r.id === k).monthly), blends = BLENDS.map(([id, name, p]) => { const q = p.map(([k, w]) => [part(k), w]), monthly = spy.map((_, e) => q.reduce((s, [r, w]) => s + w * r[e], 0)); return { id, name, cagr: ann(monthly), maxDd: maxDd(monthly), spy: ann(spy), p: bootstrapP(monthly.map((x, i) => lg(x) - lg(spy[i])), 4999), monthly }; });
  const D = ds.usa1000.ends.map((t) => m.dates[t]), out = { schema: 'backtest2-strategien-1.0.0', ...kopf, window: [D[0], D.at(-1)], monate: D, jahr: year, massstab: { SPY: { cagr: ann(spy), maxDd: maxDd(spy), monthly: spy }, QQQ: { cagr: ann(qqq), maxDd: maxDd(qqq), monthly: qqq }, IWM: { monthly: iwm }, RSP: { monthly: br('RSP', ds.sp500.ends, E) } }, pruefung, strategien: rows, auswahl: wf, mischungen: blends };
  out.massstab.RSP.cagr = ann(out.massstab.RSP.monthly); out.massstab.IWM.cagr = ann(out.massstab.IWM.monthly);
  fs.writeFileSync(path.join(a.out, 'strategien.json'), JSON.stringify(out, round)); fs.writeFileSync(path.join(a.out, 'strategie-kurven.json'), JSON.stringify({ ...kopf, kurven }, round));
  console.log('STRAT MASSSTAB ' + JSON.stringify(Object.fromEntries(Object.entries(out.massstab).map(([k, v]) => [k, v.cagr])), round));
  for (const [w, k] of [['usa1000', 'SPY'], ['sp500', 'SPY'], ['ndx', 'QQQ']]) { const c = rows.find((r) => r.welt === w && r.id === 'alle-cap').cagr, x = c - out.massstab[k].cagr; console.log(`STRAT KONTROLLE ${w} ${Math.abs(x) < 0.02 ? 'BESTANDEN' : 'NICHT_BESTANDEN'} ` + JSON.stringify({ nachBoersenwert: c, [k]: out.massstab[k].cagr, abstand: x }, round)); }
  for (const r of rows) console.log('STRAT ERG ' + JSON.stringify({ ...r, monthly: undefined, name: undefined, familie: undefined }, round)); for (const [k, v] of Object.entries(wf)) console.log(`STRAT WAHL ${k} ` + JSON.stringify(v, round)); for (const b of blends) console.log('STRAT MISCHUNG ' + JSON.stringify({ ...b, monthly: undefined }, round));
  log('Katalog fertig');
  }
  if (teil === 'katalog') return;
  // Breitsuche je Welt: 1 bis 4 aus allen Merkmalen. Der Markt wird nicht mehr gebraucht.
  for (const w of WORLDS) ds[w.id].raw = null; const sets = a.smoke ? combos(KEYS.length, 2).filter((_, i) => i % 40 === 0) : combos(KEYS.length, 4), breit = {};
  for (const w of WORLDS) {
    const { raw, ...d } = ds[w.id], r = await search(d, w.id === 'ndx' ? qqq : w.id === 'neben' ? iwm : spy, { sets, uni: [w.top], slots: w.slots, keys: KEYS, names: NAMES, reps: a.smoke ? 20 : 300 }); breit[w.id] = { massstab: w.bench, ...r }; ds[w.id] = null;
    const { best, picks, walk, ...rest } = r; console.log(`STRAT BREIT ${w.id} ` + JSON.stringify(rest, round)); for (const [k, v] of Object.entries(walk)) console.log(`STRAT BREITWAHL ${w.id} ${k} ` + JSON.stringify({ ...v, reihe: undefined }, round)); for (const b of best.slice(0, 5)) console.log(`STRAT BREITBESTE ${w.id} ` + JSON.stringify(b, round)); log('Breitsuche ' + w.id);
    fs.writeFileSync(path.join(a.out, 'breitsuche-welten.json'), JSON.stringify({ schema: 'backtest2-breitsuche-welten-1.0.0', ...kopf, sets: sets.length, welten: breit }, round));
  }
  log('fertig');
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
