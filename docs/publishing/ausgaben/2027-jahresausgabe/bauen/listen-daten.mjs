// Zehn Listen mit offener Regel. Ergebnis eingefroren in listen.json (Stichtag im Feld asOf).  node bauen/listen-daten.mjs
import fs from 'node:fs';
import path from 'node:path';
import { hier, repo, json } from './bausteine.mjs';
const dir = path.join(repo, 'discover/data/stocks/US_REAL');
const alle = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const m = (o) => o.metrics || {}, g = (o) => o.geschaeftszahlen || {};
const reel = (t) => { try { return json(`aktie/reel-content/${t}.json`); } catch { return null; } };
// Grundfilter: Bericht in Dollar (sonst sind Umsatz und Rang nicht vergleichbar), je Firma eine Aktienart, ohne HMY (Gewinn und Kurs in verschiedenen Währungen), Daten in Ordnung, Umsatz über 500 Mio. $, reger Handel. Damit fallen Kleinstwerte und Rechenfehler heraus.
const ok = alle.filter((o) => o.dataQuality === 'PASS' && o.discoveryEligible && g(o).status === 'CALCULATED' && g(o).umsatzTTM > 500 && (o.qualification?.avgDollarVolume20d || 0) > 2e7 && reel(o.symbol) && (o.price?.value ?? o.price) > 5 && g(o).umsatzWachstum < 5 && Math.abs(g(o).marge) < 0.9 && !g(o).berichtswaehrung && !['GOOG', 'BRK-A', 'HMY'].includes(o.symbol));
const cap = (o) => (g(o).kgv >= 3 ? g(o).kgv * g(o).gewinnTTM * 1e6 : 0); // Börsenwert = KGV mal Gewinn der letzten vier Quartale
// Alle Kürzel, die als Porträt, Nebenwert oder Aktienkarte im Heft stehen
const HEFT = new Set(fs.readdirSync(hier).filter((f) => /^(teil|text)-.*\.mjs$|^portraets\.mjs$/.test(f)).flatMap((f) => { const x = fs.readFileSync(path.join(hier, f), 'utf8'); return [...x.matchAll(/karten\(\[([^\]]*)\]/g), ...x.matchAll(/\[((?:'[A-Z]{1,5}',? ?)+)\]/g)].flatMap((m) => m[1].match(/[A-Z]{1,5}/g) || []).concat([...x.matchAll(/^  ([A-Z]{1,5}): \['/gm)].map((m) => m[1]), [...x.matchAll(/\['([A-Z]{1,5})', '/g)].map((m) => m[1])); }));
const L = [
  ['dauerlaeufer', 'Dauerläufer', 'Kapitalrendite über 20 %, Nettomarge über 15 %, Umsatz drei Jahre lang über 8 % im Schnitt gewachsen. Sortiert nach Umsatz.', (o) => m(o).f_roe > 0.2 && m(o).f_netMargin > 0.15 && m(o).f_revenueGrowth3y > 0.08 && g(o).marge > 0.15 && g(o).umsatzWachstum > 0.05, (o) => g(o).umsatzTTM],
  ['wachstum', 'Wachstum mit Gewinn', 'Umsatz über 25 % gewachsen, in den letzten vier Quartalen und im Schnitt über drei Jahre, Nettomarge über 10 %. Sortiert nach Wachstum.', (o) => m(o).f_revenueGrowth3y > 0.25 && g(o).umsatzWachstum > 0.25 && g(o).marge > 0.1, (o) => g(o).umsatzWachstum],
  ['cashflow', 'Viel freier Cashflow', 'Freier Cashflow über 8 % des Börsenwerts, Eigenkapitalrendite über 15 %, Umsatz wächst. Sortiert nach Umsatzwachstum.', (o) => m(o).f_fcfYield > 0.08 && m(o).f_fcfYield < 0.3 && m(o).f_roe > 0.15 && g(o).umsatzWachstum > 0 && g(o).marge > 0.05, (o) => g(o).umsatzWachstum],
  ['kgv', 'Niedriges KGV, wachsender Umsatz', 'KGV zwischen 5 und 15, Umsatz über 10 % gewachsen, Marge über 5 %. Sortiert nach Umsatzwachstum.', (o) => g(o).kgv >= 5 && g(o).kgv < 15 && g(o).umsatzWachstum > 0.1 && g(o).marge > 0.05, (o) => g(o).umsatzWachstum],
  ['rueckschlag', 'Weit unter dem Hoch, Geschäft wächst', 'Mindestens 35 % unter dem 52-Wochen-Hoch, Umsatz und Marge über 10 %. Sortiert nach Umsatz.', (o) => m(o).distanceTo52wHigh < -0.35 && g(o).umsatzWachstum > 0.1 && g(o).marge > 0.1, (o) => g(o).umsatzTTM],
  ['ruhe', 'Ruhige Werte', 'Schwankung unter 20 % im Jahr, Kurs auf Jahressicht im Plus, Nettomarge über 8 %. Sortiert nach der kleinsten Schwankung.', (o) => m(o).volatility252d > 0.08 && m(o).volatility252d < 0.2 && m(o).return12M > 0 && g(o).marge > 0.08, (o) => -m(o).volatility252d],
  ['staerke', 'Relative Stärke mit Wachstum', 'Kurs unter den stärksten 5 % des Marktes, Umsatz über 20 % gewachsen, Gewinn im Plus. Sortiert nach relativer Stärke.', (o) => m(o).relativeStrengthPercentile > 95 && g(o).umsatzWachstum > 0.2 && g(o).marge > 0.03 && m(o).return12M < 5, (o) => m(o).relativeStrengthPercentile],
  ['burggraben', 'Burggraben mit Marge', 'Unser Redaktions-Check sieht einen klaren Schutz vor Konkurrenz (Patente, Wechselkosten, Netzwerk), Nettomarge über 20 %. Sortiert nach Marge.', (o) => reel(o.symbol)?.burggraben?.fall === 'klar' && g(o).marge > 0.2 && g(o).umsatzWachstum > 0, (o) => g(o).marge],
  ['kleine', 'Kleine mit Tempo', 'Börsenwert zwischen 0,5 und 5 Milliarden Dollar, Umsatz über 15 % gewachsen, Nettomarge über 8 %. Sortiert nach Umsatzwachstum.', (o) => cap(o) > 5e8 && cap(o) < 5e9 && g(o).umsatzWachstum > 0.15 && g(o).marge > 0.08, (o) => g(o).umsatzWachstum],
  ['heft', 'Aus diesem Heft: wachsen und verdienen', 'Alle Aktien, die in diesem Heft vorgestellt werden. Umsatz über 15 % gewachsen, Nettomarge über 10 %. Sortiert nach Umsatzwachstum.', (o) => HEFT.has(o.symbol) && g(o).umsatzWachstum > 0.15 && g(o).marge > 0.1, (o) => g(o).umsatzWachstum],
];
const z = (o) => ({ t: o.symbol, n: o.companyName, was: o.was || reel(o.symbol)?.karte || '', w: g(o).umsatzWachstum, m: g(o).marge, k: g(o).kgv >= 3 ? g(o).kgv : null, c: cap(o), h: m(o).distanceTo52wHigh, v: m(o).volatility252d, r: m(o).return12M, f: m(o).f_fcfYield });
const out = { asOf: alle.find((o) => o.symbol === 'NVDA').priceSeries.asOf, geprueft: alle.length, basis: ok.length, listen: L.map(([id, n, regel, f, s]) => { const tr = ok.filter(f).sort((a, b) => s(b) - s(a)); return { id, n, regel, treffer: tr.length, top: tr.slice(0, 10).map(z) }; }) };
fs.writeFileSync(path.join(hier, 'listen.json'), JSON.stringify(out, null, 1) + '\n');
for (const l of out.listen) console.log(l.n, l.treffer, l.top.map((x) => `${x.t}|${x.n}|${(x.w * 100).toFixed(0)}|${(x.m * 100).toFixed(0)}|${x.k}`).join('; '));
console.log(out.basis, [...HEFT].length, [...HEFT].join(' '));
