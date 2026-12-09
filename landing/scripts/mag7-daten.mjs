// Aktienreport „Magnificent 7“ (interaktiv auf www, Owner 07.12.2026): friert je Firma die Jahreszahlen (SEC, 10 Jahre),
// den Kursverlauf als Index (Serienregel Aktienreport: Index statt Dollar-Niveau) und die 13F-Meldungen großer Fonds ein.
// Kennzahlen zum Stichtag (Kurs, KGV, Marktwert, TTM) rechnet dieselbe Funktion wie im Ratgeber (zumStichtag), Stichtag =
// letzter Handelstag, für den alle sieben Kurse vorliegen. KGV früherer Jahre: Kurs am Geschäftsjahresende (Wochenreihe,
// split-bereinigt) durch den gemeldeten Gewinn je Aktie, dieser auf dieselbe Aktienbasis gebracht (Splits nach dem
// Meldedatum aus corporateActions der Kursreihe).
//   node landing/scripts/mag7-daten.mjs [--out DATEI]
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {zumStichtag} from './ratgeber-daten.mjs';

const landing = fileURLToPath(new URL('../', import.meta.url));
const repo = resolve(landing, '..');
const lies = (f) => JSON.parse(readFileSync(resolve(repo, f), 'utf8'));

export const MAG7 = [['NVDA', 'nvidia', 'NVIDIA'], ['AAPL', 'apple', 'Apple'], ['MSFT', 'microsoft', 'Microsoft'], ['AMZN', 'amazon', 'Amazon'],
  ['GOOGL', 'alphabet', 'Alphabet'], ['META', 'meta', 'Meta'], ['TSLA', 'tesla', 'Tesla']];

// 13F: alle gemeldeten Fonds je Aktie (hedgefonds/data/stocks, nach CUSIP) mit Namen aus hedgefonds/data/funds.
function fondsJeAktie() {
  const cusip = lies('hedgefonds/data/cusip-map.json'), jeTicker = {};
  // Alphabet: Klassen A (GOOGL) und C (GOOG) zusammen.
  for (const [c, x] of Object.entries(cusip)) {
    const t = x?.ticker === 'GOOG' ? 'GOOGL' : x?.ticker;
    if (MAG7.some(([m]) => m === t)) (jeTicker[t] ||= []).push(c);
  }
  const aktien = {};
  for (const f of readdirSync(resolve(repo, 'hedgefonds/data/stocks'))) {
    const d = lies(`hedgefonds/data/stocks/${f}`);
    for (const [t, cs] of Object.entries(jeTicker)) for (const c of cs) if (d[c]) (aktien[t] ||= []).push(...d[c].holders);
  }
  const namen = {};
  const name = (s) => (namen[s] ||= (() => { try { const f = lies(`hedgefonds/data/funds/${s}.json`); return {name: f.name, manager: f.manager || null, stichtag: f.reportDate}; } catch { return {name: s, manager: null, stichtag: null}; } })());
  return Object.fromEntries(Object.entries(aktien).map(([t, h]) => {
    // Ein Fonds mit beiden Alphabet-Klassen zählt einmal (Gewichte addiert).
    const m = new Map();
    for (const x of h) { const y = m.get(x.s); if (y) { y.w += x.w; y.v = (y.v || 0) + (x.v || 0); } else m.set(x.s, {...x}); }
    h = [...m.values()];
    const z = (st) => h.filter((x) => x.st === st).length;
    const top = [...h].sort((a, b) => b.w - a.w).slice(0, 8).map((x) => ({...name(x.s), anteil: x.w, status: x.st, aenderung: x.d}));
    return [t, {fonds: h.length, neu: z('new'), aufgestockt: z('added'), verringert: z('reduced'), verkauft: z('sold'), stichtag: top[0]?.stichtag || null, top}];
  }));
}

const r = (x, k = 2) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10 ** k) / 10 ** k);

export function bauen() {
  const fonds = fondsJeAktie(), quelle = {};
  for (const [t] of MAG7) {
    const d = lies(`discover/data/stocks/US_REAL/${t}.json`);
    quelle[t] = {d, kurz: lies(`quant/data/market/discover-series/${d.securityId}.json`).points, lang: lies(`quant/data/market/discover-series-long/${d.securityId}.json`)};
  }
  const stand = Object.values(quelle).map((q) => q.kurz.at(-1)[0]).sort()[0];
  const ctx = quelle.NVDA.d.fundamentals.valuation.context;
  const firmen = MAG7.map(([t, slug, name]) => {
    const {d, kurz, lang} = quelle[t], j = d.fundamentals.journey.tracks;
    const reihe = (k) => (j[k] || []).map((x) => [x.fy, x.v]);
    const k = zumStichtag(d, kurz, stand);
    // Index (Start = 100) statt Dollar-Niveau (Serienregel): ein Jahr täglich, fünf und zehn Jahre wöchentlich.
    const index = (p) => p.map(([x, v]) => [x, r(v / p[0][1] * 100, 1)]);
    const jahr = kurz.filter(([x]) => x <= stand && x > `${Number(stand.slice(0, 4)) - 1}${stand.slice(4)}`);
    const wochen = lang.points.filter(([x]) => x <= stand);
    const ab = (n) => wochen.filter(([x]) => x > `${Number(stand.slice(0, 4)) - n}${stand.slice(4)}`);
    const splits = lang.corporateActions?.splits || [];
    const preisAm = (tag) => wochen.filter(([x]) => x <= tag).at(-1)?.[1];
    const kgvJahre = (j.eps_diluted || []).filter((e) => e.end >= `${Number(stand.slice(0, 4)) - 11}`).map((e) => {
      const f = splits.filter(([tag]) => tag > e.filed).reduce((a, [, x]) => a * x, 1), p = preisAm(e.end);
      return [e.fy, e.v > 0 && p ? r(p / (e.v / f), 1) : null];
    });
    return {ticker: t, slug, name, firma: d.companyName, sektor: d.sector || null,
      kennzahlen: {kurs: k.kurs, kursStand: k.kursStand, kgv: k.kgv, gewinnJeAktie: k.gewinnJeAktie, marktwertUSD: k.marktwertUSD, umsatzUSD: k.umsatzUSD,
        gewinnUSD: k.gewinnUSD, marge: k.marge, umsatzWachstum: k.umsatzWachstum, cashflowUSD: k.cashflowUSD, investitionenUSD: k.investitionenUSD,
        freeCashflowUSD: k.freeCashflowUSD, barUSD: k.barUSD, schuldenUSD: k.schuldenUSD, nettoschuldenUSD: k.nettoschuldenUSD, aktienAnzahl: k.aktienAnzahl,
        dividendenRendite: k.dividendenRendite, rendite12m: k.rendite12m, zeitraum: k.zeitraum,
        kuv: k.umsatzUSD ? r(k.marktwertUSD / k.umsatzUSD, 1) : null, fcfRendite: k.freeCashflowUSD != null ? r(k.freeCashflowUSD / k.marktwertUSD, 4) : null},
      // Gewinn je Aktie auf die heutige Aktienbasis (Splits nach dem Meldedatum herausgerechnet), sonst springt die Reihe bei jedem Split.
      jahre: {umsatz: reihe('revenue'), gewinn: reihe('net_income'), fcf: reihe('free_cash_flow'), cashflow: reihe('operating_cash_flow'),
        eps: (j.eps_diluted || []).map((e) => [e.fy, r(e.v / splits.filter(([tag]) => tag > e.filed).reduce((a, [, x]) => a * x, 1), 3)]), kgv: kgvJahre},
      kurs: {j1: index(jahr), j5: index(ab(5)), j10: index(ab(10))},
      fonds: fonds[t] || null};
  });
  return {schema: 'vu-report-mag7-1', stand, markt: {kgvMedian: ctx.peMedian, kuvMedian: r(ctx.psMedian, 2), anzahl: ctx.peCount},
    quelle: 'Vision Universe Datenbank (SEC-Berichte, Schlusskurse), 13F-Meldungen über hedgefonds/data', firmen};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv.includes('--out') ? resolve(process.argv[process.argv.indexOf('--out') + 1]) : resolve(landing, 'report-inhalt/mag7/daten.json');
  const d = bauen();
  writeFileSync(out, JSON.stringify(d) + '\n');
  for (const f of d.firmen) console.log(`${f.ticker.padEnd(5)} ${f.jahre.umsatz.length} Jahre, ${f.kennzahlen.kurs} $ am ${f.kennzahlen.kursStand}, KGV ${f.kennzahlen.kgv} (Jahre ${f.jahre.kgv.map((x) => x[1]).join('/')}), 1J ${f.kurs.j1.at(-1)[1]}, Fonds ${f.fonds?.fonds} (neu ${f.fonds?.neu}, +${f.fonds?.aufgestockt}, −${f.fonds?.verringert})`);
}
