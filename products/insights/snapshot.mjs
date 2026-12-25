// Insights: friert die Vision-Universe-Daten eines Artikels ein (Kurs, Kennzahlen, Chart, 13F) und schreibt sie
// in das Feld "daten" der Artikeldatei. Ein Artikel zeigt immer den Stand seines Erscheinens; vorhandene Daten
// werden nicht überschrieben, außer mit --neu.
//   node products/insights/snapshot.mjs products/insights/artikel/<datei>.json [--neu]
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const file = path.resolve(process.argv[2] || '');
const A = JSON.parse(fs.readFileSync(file, 'utf8'));
if (A.daten && !process.argv.includes('--neu')) { console.error('Daten sind eingefroren (--neu zum Neubau).'); process.exit(1); }
const J = (p) => JSON.parse(fs.readFileSync(path.join(root, p), 'utf8'));
const has = (p) => fs.existsSync(path.join(root, p));
const r = (v, d = 4) => (v == null ? null : Math.round(v * 10 ** d) / 10 ** d);

const H = J('hedgefonds/data/hedgefonds.json');
const fundName = (id) => (H.funds || []).find((f) => f.id === id || f.slug === id)?.name || null;
function fonds(t) {
  for (const f of fs.readdirSync(path.join(root, 'hedgefonds/data/stocks'))) {
    if (f === 'index.json') continue;
    const x = Object.values(J(`hedgefonds/data/stocks/${f}`)).find((s) => s.ticker === t);
    if (!x) continue;
    const named = (list, art) => (list || []).map((h) => ({ name: fundName(h.s), art: art(h), wert: h.v, d: h.d ?? null })).filter((h) => h.name).slice(0, 4);
    return {
      stichtag: H.latestPeriod, quartal: H.latestPeriodLabel, anzahl: x.fundCount, ausgewertet: (H.funds || []).length || null, kaeufer: x.buyers, verkaeufer: x.sellersCount, wertUSD: x.valueUSD,
      genannt: [...named(x.holders, (h) => h.st || 'gehalten'), ...named(x.sellers, () => 'verkauft')],
    };
  }
  return null;
}

// Europa (Owner 20.12.2026: deutsche und europäische Aktien „genau wie die US-Aktien“): Kürzel mit Börsensuffix (ALV.DE, NESN.SW)
// ohne US-Aktiendatei. Kurs und Kursveränderung in Euro aus dem Screener-Europa-Universum (products/screener/producer/build-europe.mjs,
// zentraler FX-Layer, EZB-Kurse aus dem Datenzweig wie die Aktienseite), Geschäftszahlen aus der Europa-Aktiendatei (Fiscal.ai),
// Vergleich mit dem DAX über den ETF-Proxy EXS1 wie die Aktienseite (core/europe-stock-brief.js#daxComparison); fehlt dax.json, der
// gleich gewichtete Durchschnitt der Leitindex-Werte (nicht der Indexstand). Fehlendes bleibt null („keine Daten“).
const istEuropa = (t) => /\.[A-Z]{1,3}$/.test(t) && !has(`discover/data/stocks/US_REAL/${t}.json`);
let europa = null;
async function europaDaten(t) {
  if (!europa) {
    const { buildEurope, fxLayer, fetchDataBranch } = await import('../screener/producer/build-europe.mjs');
    const Brief = createRequire(import.meta.url)('../../core/europe-stock-brief.js');
    /* EZB-Kurse wie die Aktienseite aus dem Datenzweig (fxReference); ohne Netz bleibt der Stand im Arbeitsbaum. */
    if (!process.env.CI && !process.env.VU_FX_OHNE_ABRUF) fetchDataBranch(root);
    const fx = fxLayer(root), u = await buildEurope({ root, fx });
    europa = { u, Brief, ix: Brief.indexRows(u.rows), fx };
  }
  const { u, Brief, ix, fx } = europa, row = Brief.resolve(ix, t);
  if (!row) throw Error(`${t}: keine Europa-Aktie im Universum (discover/data/europe)`);
  const fp = `discover/data/europe/fundamentals/${row.securityId}.json`, doc = has(fp) ? J(fp) : null;
  const b = Brief.brief(row, doc, u.rows), f = b.fundamentals, ref = b.reference;
  const sp = ['series-long', 'series'].map((d) => `discover/data/europe/${d}/${row.securityId}.json`).find(has);
  let pts = sp ? J(sp).points : [];
  if (b.converted && fx) { const c = fx.regionSeries(pts, b.originalCurrency, 'EUROPE'); pts = c && c.available && c.points.length === pts.length ? c.points : []; }
  const p100 = (v) => (v == null ? null : r(v / 100));
  return {
    name: row.name === row.name.toUpperCase() ? Brief.shortName(row.name) : row.name, region: 'EUROPE', securityId: row.securityId, waehrung: b.currency, ...(b.converted ? { originalWaehrung: b.originalCurrency } : {}),
    boerse: Brief.venue(row.mic), indizes: b.indexes, kursStand: b.asOf, kurs: b.price, r1m: p100(b.r1m), r12m: p100(b.r1y), abstandHoch: p100(b.fromHigh52w),
    kgv: f.available ? f.pe : null, kuv: null, wachstum: f.available ? r(f.revenueGrowth) : null, nettomarge: f.available ? r(f.netMargin) : null, fcfMarge: f.available ? r(f.fcfMargin) : null,
    marktwert: f.available && f.marketCapCurrency === 'EUR' ? f.marketCap : null, umsatzTTM: f.available && f.currency === 'EUR' ? f.revenueTTM : null, ttmBis: f.available ? f.ttmThrough : null, fundStand: f.available ? f.asOf : null,
    zahlenQuelle: f.available ? f.source : null, zahlenWaehrung: f.available ? f.currency : null,
    gesundheit: (doc?.fundamentals?.health?.categories || []).map((c) => [c.label.replace('Profitabilitaet', 'Profitabilität'), c.grade]),
    vergleich: ref.kind === 'DAX_ETF_PROXY' ? { index: 'DAX', art: ref.kind, r1m: p100(ref.r1m), r12m: p100(ref.r1y), relativ12m: p100(ref.rel1y), beta: ref.beta1y, stand: ref.asOf, methode: ref.method }
      : ref.available ? { index: ref.index, r1m: p100(ref.r1m), r12m: p100(ref.r1y), werte: ref.members, methode: ref.method } : { index: ref.index, r1m: null, r12m: null, werte: 0, methode: null },
    rs: null, trend: null, trendStand: null,
    logo: b.logoKey && has(`discover/logos/files/${b.logoKey}.png`) ? `/discover/logos/files/${b.logoKey}.png` : null,
    serie: pts.slice(-130).map(([dt, v]) => [dt, r(v, 2)]), fonds: null,
  };
}

A.daten = { commit: execSync('git rev-parse HEAD', { cwd: root }).toString().trim(), aktien: {} };
for (const t of A.ticker) {
  if (istEuropa(t)) { A.daten.aktien[t] = await europaDaten(t); continue; }
  const d = J(`discover/data/stocks/US_REAL/${t}.json`), mt = d.metrics, f = d.fundamentals || {};
  const pts = J(`quant/data/market/discover-series/${d.securityId}.json`).points;
  const sh = `technical/data/stock/${t.slice(0, 2)}.json`, ts = has(sh) ? J(sh).stocks[t] : null;
  A.daten.aktien[t] = {
    name: d.companyName, kursStand: pts.at(-1)[0], kurs: d.price.value, r1m: r(mt.return1M), r12m: r(mt.return12M), abstandHoch: r(mt.distanceTo52wHigh),
    kgv: mt.f_pe ?? null, kuv: r(mt.f_ps, 2), wachstum: r(mt.f_revenueGrowthTTM), nettomarge: r(mt.f_netMargin), fcfMarge: r(mt.f_fcfMargin),
    marktwert: f.valuation?.marketCap?.value ?? null, umsatzTTM: f.latest?.ttm?.revenue?.v ?? null, ttmBis: f.ttmThrough ?? null, fundStand: f.asOf ?? null,
    gesundheit: (f.health?.categories || []).map((c) => [c.label.replace('Profitabilitaet', 'Profitabilität'), c.grade]),
    rs: r(d.ranks?.relativeStrengthPercentile, 0), trend: ts?.structure ?? null, trendStand: ts?.asOf ?? null,
    logo: has(`discover/logos/files/${t}.png`) ? `/discover/logos/files/${t}.png` : null,
    serie: pts.slice(-130).map(([dt, v]) => [dt, r(v, 2)]), fonds: fonds(t),
  };
}
fs.writeFileSync(file, JSON.stringify(A, null, 1) + '\n');
console.log(`${path.basename(file)}: Daten für ${A.ticker.join(', ')} eingefroren (Commit ${A.daten.commit.slice(0, 10)}).`);
