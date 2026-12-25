// Datenschnappschuss für das Konzept der Jahresausgabe 2027: Themenkörbe und Trefferzahlen der zehn Listen.
//   node docs/publishing/ausgaben/2027-jahresausgabe-konzept/daten.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const hier = path.dirname(fileURLToPath(import.meta.url)), dir = path.resolve(hier, '../../../../discover/data/stocks/US_REAL');
const alle = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
const by = Object.fromEntries(alle.map((o) => [o.symbol, o]));
const KOERBE = {
  robotik: 'TSLA ISRG SYM TER ROK DE CGNX ZBRA NOVT SERV',
  ki: 'NVDA AVGO MU MSFT VRT GEV ANET AMD CRWV PLTR',
  auto: 'GOOGL UBER MBLY AUR TSLA HSAI PONY OUST',
  bio: 'LLY TEM RXRX SDGR ILMN VRTX CRSP ABSI',
};
const NAMEN = { MU: 'Micron', TSM: 'TSMC', VRT: 'Vertiv', GOOGL: 'Alphabet (Waymo)', AMD: 'AMD', ROK: 'Rockwell', DE: 'Deere', ZBRA: 'Zebra', CGNX: 'Cognex', CRWV: 'CoreWeave', PLTR: 'Palantir', UBER: 'Uber', AUR: 'Aurora', LLY: 'Eli Lilly', TEM: 'Tempus AI', RXRX: 'Recursion', VRTX: 'Vertex', MBLY: 'Mobileye', HSAI: 'Hesai', OUST: 'Ouster', SYM: 'Symbotic', MSFT: 'Microsoft', ISRG: 'Intuitive Surgical', TER: 'Teradyne', SERV: 'Serve Robotics', ANET: 'Arista', ILMN: 'Illumina', CRSP: 'CRISPR Therapeutics', SDGR: 'Schrödinger' };
const zeile = (t) => { const o = by[t], m = o.metrics; return { t, n: NAMEN[t] || o.companyName, was: o.was || '', r12: m.return12M, w: m.f_revenueGrowthTTM ?? null }; };
const m = (o) => o.metrics || {};
const LISTEN = [
  ['Dauerläufer', 'Umsatz, Marge und Kapitalrendite über Jahre stabil hoch', (o) => o.signals?.compounder],
  ['Wachstum mit Gewinn', 'Umsatz über 20 % (3 Jahre und zuletzt), Nettomarge über 10 %', (o) => m(o).f_revenueGrowth3y > 0.2 && m(o).f_revenueGrowthTTM > 0.2 && m(o).f_netMargin > 0.1],
  ['Viel freier Cashflow', 'Cashflow-Rendite über 8 %, Eigenkapitalrendite über 15 %, Umsatz wächst', (o) => m(o).f_fcfYield > 0.08 && m(o).f_revenueGrowthTTM > 0 && m(o).f_roe > 0.15],
  ['Niedriges KGV, wachsender Umsatz', 'KGV unter 15, Umsatz über 10 %', (o) => m(o).f_pe > 0 && m(o).f_pe < 15 && m(o).f_revenueGrowthTTM > 0.1],
  ['Weit unter dem Hoch, Geschäft wächst', 'mindestens 40 % unter dem 52-Wochen-Hoch, Marge und Umsatz über 10 %', (o) => m(o).distanceTo52wHigh < -0.4 && m(o).f_netMargin > 0.1 && m(o).f_revenueGrowthTTM > 0.1],
  ['Ruhige Werte', 'Schwankung unter 25 %, Kurs über 10 % im Plus, profitabel', (o) => m(o).volatility252d < 0.25 && m(o).return12M > 0.1 && m(o).f_netMargin > 0.05],
  ['Relative Stärke mit Wachstum', 'stärkste 5 % im Kursvergleich, Umsatz über 20 %', (o) => m(o).relativeStrengthPercentile > 95 && m(o).f_revenueGrowthTTM > 0.2],
];
// Umsatzreihen aus den Pflichtberichten (Geschäftsjahre) für die Schaubilder. mal5 = letztes Jahr geteilt durch das Jahr fünf davor.
const REIHEN = 'NVDA AVGO MU ANET VRT MSFT TSLA ISRG SYM TER ROK DE CGNX NOVT'.split(' ');
const reihe = (t) => { const j = by[t].fundamentals.journey.tracks, u = j.revenue.map((x) => [x.fy, x.v]), l = u[u.length - 1], a = u.find((x) => x[0] === l[0] - 5); return { t, n: NAMEN[t] || by[t].companyName, u, fcf: (j.free_cash_flow || []).map((x) => [x.fy, x.v]), g: (j.net_income || []).map((x) => [x.fy, x.v]), mal5: a ? l[1] / a[1] : null }; };
const asOf = by.NVDA.priceSeries.asOf;
const out = { snapshot: { kurse: asOf }, cards: {}, anzahl: alle.length,
  koerbe: Object.fromEntries(Object.entries(KOERBE).map(([k, v]) => [k, v.split(' ').map(zeile)])),
  reihen: Object.fromEntries(REIHEN.map((t) => [t, reihe(t)])),
  listen: LISTEN.map(([n, r, f]) => ({ n, r, z: alle.filter(f).length })) };
fs.writeFileSync(path.join(hier, 'data.js'), 'window.VU_DATA=' + JSON.stringify(out, null, 1) + ';\n' + fs.readFileSync(path.join(hier, 'heftplan.js'), 'utf8'));
console.log(asOf, alle.length, JSON.stringify(out.listen.map((l) => l.z)));
