// Insights: Themenkandidaten für den Tageslauf aus den Vision-Universe-Daten.
//   node products/insights/themen.mjs [--json]
// Liefert je Gruppe die größten Tagesbewegungen des letzten Handelstags (Schlusskurs), damit der Tageslauf einen Anlass hat:
//   gross    Marktwert ab 50 Mrd. $   (Tagesthema)
//   neben    Marktwert 2 bis 50 Mrd. $ (Nebenwert im Fokus)
// Aktien, über die Insights in den letzten 14 Tagen geschrieben hat, sind markiert. Das ist eine Vorauswahl, kein Urteil:
// ob ein Thema trägt, entscheidet die Recherche (Anlass in den Nachrichten, mindestens drei Quellen).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const dir = path.join(root, 'discover/data/stocks/US_REAL');
const J = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const artikel = fs.existsSync(path.join(root, 'insights/artikel.json')) ? J(path.join(root, 'insights/artikel.json')).artikel : [];
const grenze = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
const kuerzlich = new Set(artikel.filter((a) => a.datum >= grenze).flatMap((a) => a.ticker));

const alle = [];
for (const f of fs.readdirSync(dir)) {
  let d; try { d = J(path.join(dir, f)); } catch { continue; }
  const mcap = d.fundamentals?.valuation?.marketCap?.value ?? d.marketCap?.value ?? d.marketCap ?? null;
  const tag = d.changePercent?.value;
  if (typeof mcap !== 'number' || typeof tag !== 'number' || !d.price?.value) continue;
  alle.push({ t: d.symbol, name: d.companyName, sektor: d.sector || '', mcap, tag: Math.round(tag * 10) / 10, kurs: d.price.value, schon: kuerzlich.has(d.symbol) });
}
const top = (liste) => [...liste].sort((a, b) => Math.abs(b.tag) - Math.abs(a.tag)).slice(0, 12);
const gruppen = { gross: top(alle.filter((x) => x.mcap >= 50e9)), neben: top(alle.filter((x) => x.mcap >= 2e9 && x.mcap < 50e9)) };

// Europa (Owner 20.12.2026: deutsche und europäische Aktien „genau wie die US-Aktien“): größte Tagesbewegungen der Werte aus DAX,
// MDAX, TecDAX und den Leitindizes (core/europe-stock-brief.js#LEADING), Schlusskurs gegen den vorigen aus der veröffentlichten
// Europa-Reihe (discover/data/europe/series). Nur mit --europa, damit die US-Ausgabe unverändert bleibt. Kürzel mit Suffix (ALV.DE)
// gehen so in den Artikel (snapshot.mjs friert sie in Euro ein).
if (process.argv.includes('--europa')) {
  const { createRequire } = await import('node:module');
  const Brief = createRequire(import.meta.url)('../../core/europe-stock-brief.js');
  const cat = J(path.join(root, 'discover/data/europe/catalog.json')), blocked = new Set((J(path.join(root, 'discover/data/europe/manifest.json')).publication?.blocked || []).map((b) => b.securityId));
  const LEIT = new Set([...Brief.LEADING, 'MDAX', 'TecDAX']), eu = [];
  for (const s of cat.securities) {
    const idx = (s.indexes || []).map((i) => i.index), f = path.join(root, 'discover/data/europe/series', s.securityId + '.json');
    if (blocked.has(s.securityId) || !idx.some((i) => LEIT.has(i)) || !fs.existsSync(f)) continue;
    const pts = J(f).points || [];
    if (pts.length < 2 || !(pts.at(-2)[1] > 0)) continue;
    const t = s.listings?.[0]?.ticker || s.ticker;
    eu.push({ t, name: s.name, index: idx.find((i) => LEIT.has(i)), tag: Math.round((pts.at(-1)[1] / pts.at(-2)[1] - 1) * 1000) / 10, kurs: pts.at(-1)[1], waehrung: s.listings?.[0]?.currency || null, stand: pts.at(-1)[0], schon: kuerzlich.has(t) });
  }
  /* DAX und MDAX bevorzugt (21.12.2026): erst deren größte Bewegungen, dann die übrigen Leitindizes. */
  const vorn = (x) => x.index === 'DAX' || x.index === 'MDAX';
  gruppen.europa = [...top(eu.filter(vorn)), ...top(eu.filter((x) => !vorn(x)))].slice(0, 12);
}

if (process.argv.includes('--rotation')) {
  const { rotation } = await import('./rotation.mjs');
  const adir = path.join(root, 'products/insights/artikel'), istEuropa = (t) => /\.[A-Z]{1,3}$/.test(t) && !fs.existsSync(path.join(dir, t + '.json'));
  const r = rotation(fs.readdirSync(adir).filter((f) => f.endsWith('.json')).map((f) => J(path.join(adir, f))), istEuropa);
  if (process.argv.includes('--json')) console.log(JSON.stringify(r, null, 1));
  else console.log(r.europaLauf ? 'Europa-Lauf: ja (' + r.grund + '). Thema: eine deutsche oder europäische Aktie, DAX/MDAX bevorzugt (node products/insights/themen.mjs --europa).' : 'Europa-Lauf: nein (' + r.grund + ').');
  process.exit(0);
}

if (process.argv.includes('--json')) console.log(JSON.stringify(gruppen, null, 1));
else for (const [g, liste] of Object.entries(gruppen)) {
  if (g === 'europa') { console.log('\nEuropa (DAX, MDAX, TecDAX, Leitindizes): größte Tagesbewegungen'); for (const x of liste) console.log(`  ${x.t.padEnd(9)} ${(x.tag > 0 ? '+' : '') + x.tag}%`.padEnd(21) + `${x.index.padEnd(14)} ${x.name}${x.schon ? '  (schon in Insights)' : ''}`); continue; }
  console.log(`\n${g === 'gross' ? 'Große Werte (ab 50 Mrd. $)' : 'Nebenwerte (2 bis 50 Mrd. $)'}: größte Tagesbewegungen`);
  for (const x of liste) console.log(`  ${x.t.padEnd(6)} ${(x.tag > 0 ? '+' : '') + x.tag}%`.padEnd(18) + `${(x.mcap / 1e9).toFixed(0).padStart(5)} Mrd. $  ${x.name}${x.schon ? '  (schon in Insights)' : ''}`);
}
