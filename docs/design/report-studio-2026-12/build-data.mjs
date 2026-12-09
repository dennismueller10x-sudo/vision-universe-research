// Report Studio (Konzept 12/2026): eingefrorener Datenschnappschuss für den Prototyp.
// Liest das Screener-Universum (lokal gebaut, nicht eingecheckt) und die Discover-Reihen, schreibt data.js.
//   node products/screener/producer/build-universe.mjs --out=/tmp/uni
//   node docs/design/report-studio-2026-12/build-data.mjs --universe=/tmp/uni/universe-US_REAL.json
// Es wird nichts erfunden: fehlt ein Wert, bleibt er null. Zwei Spalten sind eigene Rechnungen (pe1y, ps1y), siehe README.
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
const uni = JSON.parse(readFileSync(arg('universe'), 'utf8'));
const out = arg('out') || join(here, 'data.js');

const COLS = ['s', 'n', 'ex', 'sec', 'idx', 'was', 'price', 'chg1d', 'mcap', 'revGrowth', 'niGrowthTtm', 'grossMargin', 'opMargin', 'netMargin',
  'roic', 'debtToEquity', 'fcfYield', 'pe', 'ps', 'pb', 'evEbitda', 'perf1m', 'perf3m', 'perf6m', 'perfYtd', 'perf1y', 'dist52wH', 'newHigh',
  'rsi14', 'rsPct', 'fQuality', 'fGrowth', 'fMomentum', 'fValue', 'fProfitability', 'fRisk'];
const MIN_MCAP = 3e8; // Prototyp: ab 300 Mio. $ Börsenwert, hält die Datei klein

const c = uni.cols;
const keep = [];
for (let i = 0; i < uni.count; i++) if (c.mcap[i] != null && c.mcap[i] >= MIN_MCAP && c.price[i] != null) keep.push(i);
const r4 = (v) => (typeof v === 'number' ? Number(v.toPrecision(5)) : v);
const cols = {};
for (const k of COLS) cols[k] = keep.map((i) => r4(c[k][i]));

// Eigene Rechnung: Bewertung vor einem Jahr aus heutiger Kennzahl, Wachstum (TTM) und Kursveränderung (1 Jahr).
// KGV vor 1 J. = KGV × (1 + Gewinnwachstum TTM) / (1 + Kurs 1 J.); KUV entsprechend mit Umsatzwachstum.
// Näherung: Veränderungen der Aktienzahl bleiben unberücksichtigt. Nur bei positivem Gewinn heute und im Vorjahr
// und nur bei Wachstum zwischen -75 % und +300 % (Gewinnschwellen-Jahre ergäben Zerrwerte); sonst null.
const prior = (mult, growth, perf) => (mult > 0 && growth != null && growth > -0.75 && growth < 3 && perf != null && perf > -0.95
  ? r4(mult * (1 + growth) / (1 + perf)) : null);
cols.pe1y = keep.map((i) => prior(c.pe[i], c.niGrowthTtm[i], c.perf1y[i]));
cols.ps1y = keep.map((i) => prior(c.ps[i], c.revGrowth[i], c.perf1y[i]));

// Kursverlauf je Aktie (ein Jahr) als Form ohne Kursniveau: 32 Punkte, je 0 bis 61 zwischen Tief und Hoch, ein Zeichen je Punkt.
const { securityIdForTicker } = createRequire(import.meta.url)(join(root, 'core/identity.js'));
const A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
const spark = cols.s.map((t) => {
  const f = join(root, 'quant/data/market/discover-series', securityIdForTicker(t) + '.json');
  if (!existsSync(f)) return null;
  const p = (JSON.parse(readFileSync(f, 'utf8')).points || []).map((x) => x[1]).filter((v) => typeof v === 'number');
  if (p.length < 40) return null;
  const mn = Math.min(...p), mx = Math.max(...p);
  let o = '';
  for (let i = 0; i < 32; i++) o += A62[Math.round(((p[Math.round(i * (p.length - 1) / 31)] - mn) / (mx - mn || 1)) * 61)];
  return o;
});

const inUni = new Set(cols.s);
const rowDir = join(root, 'discover/data/rows/US_REAL');
const lists = [];
for (const f of readdirSync(rowDir).sort()) {
  const r = JSON.parse(readFileSync(join(rowDir, f), 'utf8'));
  if (!Array.isArray(r.cards)) continue;
  const symbols = r.cards.map((x) => x.symbol).filter((s) => inUni.has(s));
  if (symbols.length < 5) continue;
  lists.push({ id: r.rowId, title: r.title, sub: r.subtitle, rule: r.rule || null, matched: r.coverage?.matched ?? null, symbols });
}

// Themen-Icons aus assets/theme-icons.svg (dieselben wie in Discover): id -> [viewBox, Inhalt]
const themeIcons = {};
for (const m of readFileSync(join(root, 'assets/theme-icons.svg'), 'utf8').matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)">(.*?)<\/symbol>/gs)) themeIcons[m[1]] = [m[2], m[3]];

const data = {
  schema: 'vu-report-studio-prototyp-1', asOf: uni.asOf, fundamentalsAsOf: uni.fundamentalsAsOf,
  universe: { total: uni.count, shown: keep.length, minMcap: MIN_MCAP },
  quantComposite: uni.factorPublication, sectors: uni.dict.sectors, cols, spark, lists, themeIcons
};
writeFileSync(out, 'window.VU_REPORT_DATA=' + JSON.stringify(data) + ';\n');
console.log(`${keep.length} von ${uni.count} Titeln, ${lists.length} Discover-Reihen -> ${out} (${(readFileSync(out).length / 1024).toFixed(0)} KiB)`);
