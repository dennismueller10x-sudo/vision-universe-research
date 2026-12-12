// Reports (/reports/): Datenstand für das Modul. Liest das Screener-Universum desselben Release-Baus, die Discover-Reihen
// und die Discover-Kursreihen und schreibt data.js (ein Skript, das window.VU_REPORT_DATA setzt) und status.json.
// Nie committet: Der Release-Bau ruft writeReportData auf (scripts/vu2/build-release.mjs), wie beim Screener.
//   node products/screener/producer/build-universe.mjs --out=/tmp/uni
//   node products/reports/producer/build-data.mjs --universe=/tmp/uni/universe-US_REAL.json --out=/tmp/reports-data
// Es wird nichts erfunden: fehlt ein Wert, bleibt er null. Zwei Spalten sind eigene Rechnungen (pe1y, ps1y), siehe
// docs/publishing/HANDBUCH.md, Abschnitt Reports. Kurse erscheinen nur als Form ohne Kursniveau (spark).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SCHEMA = 'vu-reports-data-1';

export function buildReportData({ root, uni, consumerDir }) {
  const COLS = ['s', 'n', 'ex', 'sec', 'idx', 'was', 'price', 'chg1d', 'mcap', 'revGrowth', 'niGrowthTtm', 'grossMargin', 'opMargin', 'netMargin',
    'roic', 'debtToEquity', 'fcfYield', 'pe', 'ps', 'pb', 'evEbitda', 'perf1m', 'perf3m', 'perf6m', 'perfYtd', 'perf1y', 'dist52wH', 'newHigh',
    'rsi14', 'rsPct', 'fQuality', 'fGrowth', 'fMomentum', 'fValue', 'fProfitability', 'fRisk',
    'perf1w', 'fcfMargin', 'roe', 'divGr', 'divYrs', 'payout'];
  const MIN_MCAP = 3e8; // ab 300 Mio. $ Börsenwert: hält die Datei klein und Kleinstwerte mit Zerrwerten draußen

  const c = uni.cols;
  const keep = [];
  for (let i = 0; i < uni.count; i++) if (c.mcap[i] != null && c.mcap[i] >= MIN_MCAP && c.price[i] != null) keep.push(i);
  const r4 = (v) => (typeof v === 'number' ? Number(v.toPrecision(5)) : v);
  const cols = {};
  for (const k of COLS) cols[k] = keep.map((i) => (c[k] ? r4(c[k][i]) : null));

  // Eigene Rechnung: Bewertung vor einem Jahr aus heutiger Kennzahl, Wachstum (TTM) und Kursveränderung (1 Jahr).
  // KGV vor 1 J. = KGV × (1 + Gewinnwachstum TTM) / (1 + Kurs 1 J.); KUV entsprechend mit Umsatzwachstum.
  // Näherung: Veränderungen der Aktienzahl bleiben unberücksichtigt. Nur bei positivem Gewinn heute und im Vorjahr
  // und nur bei Wachstum zwischen -75 % und +300 % (Gewinnschwellen-Jahre ergäben Zerrwerte); sonst null.
  const prior = (mult, growth, perf) => (mult > 0 && growth != null && growth > -0.75 && growth < 3 && perf != null && perf > -0.95
    ? r4(mult * (1 + growth) / (1 + perf)) : null);
  cols.pe1y = keep.map((i) => prior(c.pe[i], c.niGrowthTtm[i], c.perf1y[i]));
  cols.ps1y = keep.map((i) => prior(c.ps[i], c.revGrowth[i], c.perf1y[i]));

  // Dividendenrendite und Berichtstermine aus den SEC-Verbraucherdaten (quant/data/sec/consumer, ein Satz je CIK)
  const rep = reportCalendar({ root, dir: consumerDir, tickers: cols.s, asOf: uni.asOf });
  cols.divYield = keep.map((i, k) => { const d = rep.div[cols.s[k]]; return d > 0 && c.mcap[i] > 0 ? r4(d / c.mcap[i]) : null; });
  cols.repAgo = cols.s.map((t) => rep.ago[t] ?? null);
  cols.repIn = cols.s.map((t) => rep.next[t] ?? null);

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

  // Themen in der Reihenfolge von Discover (discover/themes.js): [Reihe, Name, Symbol]
  const themes = [];
  for (const m of readFileSync(join(root, 'discover/themes.js'), 'utf8').matchAll(/\[\d+, '([^']+)', '([^']+)', '[^']*', '[^']*', '[^']*', '[^']*', '(thema-[^']+)'/g)) {
    if (lists.some((l) => l.id === m[3])) themes.push([m[3], m[2], m[1]]);
  }

  // Themen-Icons aus assets/theme-icons.svg (dieselben wie in Discover): id -> [viewBox, Inhalt]
  const themeIcons = {};
  for (const m of readFileSync(join(root, 'assets/theme-icons.svg'), 'utf8').matchAll(/<symbol id="([^"]+)" viewBox="([^"]+)">(.*?)<\/symbol>/gs)) themeIcons[m[1]] = [m[2], m[3]];

  return {
    schema: SCHEMA, asOf: uni.asOf, fundamentalsAsOf: uni.fundamentalsAsOf,
    universe: { total: uni.count, shown: keep.length, minMcap: MIN_MCAP },
    quantComposite: uni.factorPublication, sectors: uni.dict.sectors, cols, spark, lists, themes, themeIcons
  };
}

const DAY = 864e5;
const isoDay = (s) => Date.parse(s + 'T00:00:00Z');
/* Berichtstermine je Ticker. Gemeldet: Einreichdatum des jüngsten Quartals- oder Jahresberichts (filed des jüngsten
   Zeitraums; ältere Zeiträume tragen das Datum der letzten Wiederholung und taugen nicht als Termin). Nächster Termin,
   geschätzt: Ende des nächsten Quartals (Ende desselben Quartals im Vorjahr + 364 Tage) plus der Abstand zwischen
   Quartalsende und Einreichung beim jüngsten Bericht (Jahresbericht 20 Tage länger als ein Quartalsbericht). Keine Termine des Unternehmens, nur der eigene Rhythmus; null, wenn
   die Schätzung vor dem Datenstand liegt (überfällig) oder Daten fehlen. Dividende: gezahlte Dividenden des letzten
   Geschäftsjahres (Betrag). */
export function reportCalendar({ root, dir: dirIn, tickers, asOf }) {
  const want = new Set(tickers), ago = {}, next = {}, div = {};
  const dir = dirIn || join(root, 'quant/data/sec/consumer');
  if (!existsSync(dir)) return { ago, next, div };
  const now = isoDay(asOf);
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    let d; try { d = JSON.parse(readFileSync(join(dir, f), 'utf8')); } catch { continue; }
    const ts = (d.tickers || []).filter((t) => want.has(t));
    if (!ts.length) continue;
    const q = (d.quarterly && (d.quarterly.revenue || d.quarterly.net_income)) || [];
    const a = (d.annual && d.annual.dividends_paid) || [];
    const lastA = a.length ? a[a.length - 1] : null;
    const dv = lastA && typeof lastA[3] === 'number' && now - isoDay(lastA[2]) < 550 * DAY ? Math.abs(lastA[3]) : null;
    let gone = null, est = null;
    if (q.length) {
      const L = q[q.length - 1], end = isoDay(L[2]), filed = isoDay(L[4]);
      if (filed - end < 200 * DAY) gone = Math.round((now - filed) / DAY);
      const nextQ = { Q1: 'Q2', Q2: 'Q3', Q3: 'Q4', Q4: 'Q1', FY: 'Q1' }[L[1]];
      const prev = [...q].reverse().find((r) => r[1] === nextQ && isoDay(r[2]) < end);
      if (gone != null) {
        const nEnd = prev ? isoDay(prev[2]) + 364 * DAY : end + 91 * DAY, lagL = filed - end, yearEnd = (x) => x === 'Q4' || x === 'FY';
        const lag = yearEnd(nextQ) && !yearEnd(L[1]) ? Math.min(lagL + 20 * DAY, 90 * DAY) : !yearEnd(nextQ) && yearEnd(L[1]) ? Math.max(lagL - 20 * DAY, 25 * DAY) : lagL;
        const e = Math.round((nEnd + lag - now) / DAY);
        if (nEnd > end && e >= 0 && e <= 120) est = e;
      }
    }
    for (const t of ts) { if (gone != null) ago[t] = gone; if (est != null) next[t] = est; if (dv) div[t] = dv; }
  }
  return { ago, next, div };
}

export async function writeReportData({ root, universe, out, log = console.log }) {
  const uni = JSON.parse(readFileSync(universe, 'utf8'));
  if (uni.schema !== 'vu-screener-universe-1.0.0' || !uni.cols) throw Error('UNIVERSE_SCHEMA');
  const data = buildReportData({ root, uni });
  mkdirSync(out, { recursive: true });
  const file = join(out, 'data.js');
  writeFileSync(file, 'window.VU_REPORT_DATA=' + JSON.stringify(data) + ';\n');
  const status = { schema: SCHEMA, state: 'AVAILABLE', asOf: data.asOf, count: data.universe.shown, lists: data.lists.length, bytes: readFileSync(file).length };
  writeFileSync(join(out, 'status.json'), JSON.stringify(status));
  log(`${status.count} von ${uni.count} Titeln, ${status.lists} Discover-Reihen -> ${file} (${(status.bytes / 1024).toFixed(0)} KiB)`);
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  if (!arg('universe') || !arg('out')) { console.error('--universe=<universe-US_REAL.json> und --out=<ordner> fehlen'); process.exit(1); }
  await writeReportData({ root, universe: arg('universe'), out: arg('out') });
}
