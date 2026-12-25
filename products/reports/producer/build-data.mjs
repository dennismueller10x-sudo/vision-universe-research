// Reports (/reports/): Datenstand für das Modul. Liest das Screener-Universum desselben Release-Baus, die Discover-Reihen
// und die Discover-Kursreihen und schreibt data.js (ein Skript, das window.VU_REPORT_DATA setzt) und status.json.
// Nie committet: Der Release-Bau ruft writeReportData auf (scripts/vu2/build-release.mjs), wie beim Screener.
//   node products/screener/producer/build-universe.mjs --out=/tmp/uni
//   node products/reports/producer/build-data.mjs --universe=/tmp/uni/universe-US_REAL.json --out=/tmp/reports-data
// Europa (20.12.2026): mit --europe=<universe-EUROPE.json> (products/screener/producer/build-europe.mjs) kommt ein eigener
// Block `europe` dazu. Die US-Spalten bleiben unverändert (US-Zeilen byte-gleich); reports/core.js hängt die Europa-Zeilen
// beim Laden an. Kurse und Beträge der Europa-Zeilen in Euro, Geschäftszahlen aus Fiscal.ai (in Euro umgerechnet).
// Es wird nichts erfunden: fehlt ein Wert, bleibt er null. Zwei Spalten sind eigene Rechnungen (pe1y, ps1y), siehe
// docs/publishing/HANDBUCH.md, Abschnitt Reports. Kurse erscheinen nur als Form ohne Kursniveau (spark).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const SCHEMA = 'vu-reports-data-1';

export function buildReportData({ root, uni, consumerDir, europe = null }) {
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
  // Logo vorhanden (1) oder nicht (0) laut discover/logos/index.json: ohne Logo zeigt der Report das Kürzel statt einer
  // Fehlanfrage (404) je Zeile (17.12.2026). Ohne Index bleibt die Spalte leer und der Report fragt wie bisher an.
  let logos = null;
  try { logos = JSON.parse(readFileSync(join(root, 'discover/logos/index.json'), 'utf8')).files || null; } catch { logos = null; }
  if (logos) cols.lg = cols.s.map((t) => (logos[t] ? 1 : 0));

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

  const out = {
    schema: SCHEMA, asOf: uni.asOf, fundamentalsAsOf: uni.fundamentalsAsOf,
    universe: { total: uni.count, shown: keep.length, minMcap: MIN_MCAP },
    quantComposite: uni.factorPublication, sectors: uni.dict.sectors, cols, spark, lists, themes, themeIcons
  };
  if (europe) out.europe = buildEuropeReportData({ root, eu: europe, COLS, minMcap: MIN_MCAP, logos });
  return out;
}

/* Europa-Block: dieselben Spalten wie US (gleiche Bedeutung, gleiche Einheiten: Anteile statt Prozent, Beträge roh), dazu
   rg (Region), co (Börsenland), cur (Anzeigewährung der Zeile, EUR), rc (Berichtswährung der Geschäftszahlen), eu (securityId),
   fr (Grund je fehlender Kennzahl, aus dem Screener-Erzeuger). Seit 21.12.2026 auch Quant-Faktoren (Quant Europa), RSI, Woche,
   laufendes Jahr (Euro-Schlüsse), relative Stärke (Rang gegen den DAX) und Sektor wie US aus der SIC-Zuordnung
   (discover/data/europe/classification.json über build-europe.mjs, row.sector; ohne Eintrag die Fiscal-Berichtsvorlage).
   Was es für Europa nicht gibt, bleibt null und wird im Report als Lücke gezeigt: Dividendenhistorie, Meldetermine.
   Grenze: Börsenwert ab 300 Mio. € (wie US in Dollar); Zeilen ohne Geschäftszahlen bleiben drin (Lücke statt Auslassung). */
function daxBlock(b) {
  const r = b && b.id === 'DAX' && b.returns;
  if (!r) return null;
  const share = (v) => (typeof v === 'number' && Number.isFinite(v) ? Number((v / 100).toPrecision(5)) : null);
  const out = { id: 'DAX', proxy: b.proxy || null, asOf: r.asOf || b.asOf || null, perf1m: share(r.r1m), perf3m: share(r.r3m), perf6m: share(r.r6m), perf1y: share(r.r1y) };
  return out.perf1y === null && out.perf6m === null && out.perf3m === null && out.perf1m === null ? null : out;
}

export function buildEuropeReportData({ root, eu, COLS, minMcap, logos = null }) {
  /* Vergleichskurs EUR -> USD (EZB, build-europe.mjs currency.compare): gemischte Reports vergleichen Beträge in US-Dollar
     (reports/core.js#val). Die Grenze von 300 Mio. $ gilt damit für beide Regionen in einer Basis; ohne Kurs 300 Mio. €. */
  const cmp = eu.currency && eu.currency.compare;
  const compare = cmp && cmp.currency === 'USD' && cmp.perUnit && cmp.perUnit.EUR > 0 ? { currency: 'USD', perUnit: { EUR: cmp.perUnit.EUR }, asOf: cmp.asOf || null, source: cmp.source || null } : null;
  const minEur = compare ? Math.round(minMcap / compare.perUnit.EUR) : minMcap;
  const keep = (eu.rows || []).filter((r) => typeof r.price === 'number' && !(r.fund && typeof r.fund.mcap === 'number' && r.fund.mcap < minEur));
  const r4 = (v) => (typeof v === 'number' ? Number(v.toPrecision(5)) : v);
  const pct = (v) => (typeof v === 'number' ? r4(v / 100) : null);
  const F = (r, k) => (r.fund && typeof r.fund[k] === 'number' ? r4(r.fund[k]) : null);
  /* Quant Europa, Technik auf Schlusskursen, relative Staerke gegen den DAX und Sektor aus dem Screener-Erzeuger
     (build-europe.mjs ueber products/screener/producer/europe-product-columns.mjs, Owner 21.12.2026). */
  const Q = (r, k) => (r.quant && typeof r.quant[k] === 'number' ? r4(r.quant[k]) : null);
  const T = (r, k) => (r.tech && typeof r.tech[k] === 'number' ? r4(r.tech[k]) : null);
  const MAP = {
    s: (r) => r.ticker, n: (r) => r.name, ex: (r) => r.exchange || null, sec: (r) => r.sector || null, idx: (r) => r.indexes || [], was: () => null,
    price: (r) => r4(r.price), chg1d: (r) => pct(r.r1d), mcap: (r) => F(r, 'mcap'), perf1m: (r) => pct(r.r1m), perf3m: (r) => pct(r.r3m), perf6m: (r) => pct(r.r6m),
    perfYtd: (r) => T(r, 'perfYtd'), perf1y: (r) => pct(r.r1y), dist52wH: (r) => pct(r.fromHigh52w), newHigh: () => null, rsi14: (r) => T(r, 'rsi14'),
    rsPct: (r) => (typeof r.rsPct === 'number' ? r4(r.rsPct) : null), perf1w: (r) => T(r, 'perf1w'),
    fQuality: (r) => Q(r, 'fQuality'), fGrowth: (r) => Q(r, 'fGrowth'), fMomentum: (r) => Q(r, 'fMomentum'), fValue: (r) => Q(r, 'fValue'),
    fProfitability: (r) => Q(r, 'fProfitability'), fRisk: (r) => Q(r, 'fRisk')
  };
  const cols = {};
  for (const k of COLS) cols[k] = keep.map((r) => (MAP[k] ? MAP[k](r) : F(r, k)));
  const prior = (mult, growth, perf) => (mult > 0 && growth != null && growth > -0.75 && growth < 3 && perf != null && perf > -0.95 ? r4(mult * (1 + growth) / (1 + perf)) : null);
  cols.pe1y = keep.map((r, k) => prior(cols.pe[k], cols.niGrowthTtm[k], cols.perf1y[k]));
  cols.ps1y = keep.map((r, k) => prior(cols.ps[k], cols.revGrowth[k], cols.perf1y[k]));
  cols.divYield = keep.map((r) => F(r, 'divYld')); // |gezahlte Dividende, zwölf Monate oder GJ| / Börsenwert heute, in Euro; veraltet = null (core/europe-fundamentals.js)
  cols.repAgo = keep.map(() => null);
  if (logos) cols.lg = cols.s.map((t) => (logos[t] ? 1 : 0));
  cols.rg = keep.map(() => 'EUROPE');
  cols.co = keep.map((r) => r.exchangeCountry || r.country || null);
  cols.cur = keep.map(() => 'EUR');
  cols.rc = keep.map((r) => r.reportingCurrency || null);
  cols.eu = keep.map((r) => r.securityId);
  cols.fr = keep.map((r) => (r.fundReasons && Object.keys(r.fundReasons).length ? r.fundReasons : null));
  // Kursform aus der Europa-Tagesreihe (ein Jahr, ohne Kursniveau, wie US)
  const A62 = '0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ';
  const from = new Date(Date.parse(eu.asOf + 'T00:00:00Z') - 365 * 864e5).toISOString().slice(0, 10);
  const spark = keep.map((r) => {
    const f = join(root, 'discover/data/europe/series', r.securityId + '.json');
    if (!existsSync(f)) return null;
    let pts; try { pts = JSON.parse(readFileSync(f, 'utf8')).points || []; } catch { return null; }
    const p = pts.filter((x) => x[0] >= from && typeof x[1] === 'number').map((x) => x[1]);
    if (p.length < 40) return null;
    const mn = Math.min(...p), mx = Math.max(...p);
    let o = '';
    for (let i = 0; i < 32; i++) o += A62[Math.round(((p[Math.round(i * (p.length - 1) / 31)] - mn) / (mx - mn || 1)) * 61)];
    return o;
  });
  const { ENUM_LABELS } = createRequire(import.meta.url)(join(root, 'screener/engine/fields.js'));
  const countries = { ...ENUM_LABELS.country, LU: 'Luxemburg', IE: 'Irland', JE: 'Jersey' };
  const seen = [...new Set(cols.co.filter(Boolean))].sort();
  return {
    asOf: eu.asOf, fundamentalsAsOf: keep.map((r) => r.fundamentalsAsOf).filter(Boolean).sort().pop() || null,
    universe: { total: (eu.rows || []).length, shown: keep.length, minMcap: minEur, currency: 'EUR' },
    ...(compare ? { compare } : {}),
    source: eu.fundamentals && eu.fundamentals.source || null, fxSource: eu.currency && eu.currency.fxSource || null,
    /* DAX-Vergleich über den ETF-Proxy EXS1 (eine Wahrheit mit Aktienseite, KI und Insights: core/europe-stock-brief.js#daxReturns
       über build-europe.mjs, benchmark.returns). Anteile statt Prozent wie die übrigen Spalten. Fehlt dax.json, fehlt das Feld:
       reports/core.js nimmt dann den beschrifteten Ersatz (Median der DAX-Mitglieder, kein Indexstand). */
    ...(daxBlock(eu.benchmark) ? { dax: daxBlock(eu.benchmark) } : {}),
    countries: Object.fromEntries(seen.map((c) => [c, countries[c] || c])),
    /* Tag des letzten Schlusses je Zeile: Börsen schließen an Feiertagen verschieden (24.12.: Xetra zu, Paris offen). Eine
       Angabe für alle wäre für einen Teil falsch; reports/core.js#stand nennt den Zeitraum der gezeigten Zeilen. */
    closes: keep.map((r) => r.asOf || eu.asOf || null), cols, spark
  };
}

const DAY = 864e5;
const isoDay = (s) => Date.parse(s + 'T00:00:00Z');
/* Je Ticker aus den SEC-Verbraucherdaten: gemeldet = Tage seit der Einreichung des jüngsten Quartals- oder Jahresberichts
   (filed des jüngsten Zeitraums; ältere Zeiträume tragen das Datum der letzten Wiederholung). Keine Schätzung künftiger
   Termine (Owner 14.12.2026: Reports zeigen den Stand heute). Dividende: gezahlte Dividenden des letzten Geschäftsjahres
   (Betrag), nur wenn es höchstens 18 Monate zurückliegt. */
export function reportCalendar({ root, dir: dirIn, tickers, asOf }) {
  const want = new Set(tickers), ago = {}, div = {};
  const dir = dirIn || join(root, 'quant/data/sec/consumer');
  if (!existsSync(dir)) return { ago, div };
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
    let gone = null;
    if (q.length) { const L = q[q.length - 1], filed = isoDay(L[4]); if (filed - isoDay(L[2]) < 200 * DAY) gone = Math.round((now - filed) / DAY); }
    for (const t of ts) { if (gone != null) ago[t] = gone; if (dv) div[t] = dv; }
  }
  return { ago, div };
}

export async function writeReportData({ root, universe, europe = null, out, log = console.log }) {
  const uni = JSON.parse(readFileSync(universe, 'utf8'));
  if (uni.schema !== 'vu-screener-universe-1.0.0' || !uni.cols) throw Error('UNIVERSE_SCHEMA');
  // Europa ist optional: fehlt die Datei oder passt sie nicht, bleibt der Report US-only (nichts blockiert).
  let eu = null;
  if (europe && existsSync(europe)) { try { eu = JSON.parse(readFileSync(europe, 'utf8')); if (!Array.isArray(eu.rows)) eu = null; } catch { eu = null; } }
  const data = buildReportData({ root, uni, europe: eu });
  mkdirSync(out, { recursive: true });
  const file = join(out, 'data.js');
  writeFileSync(file, 'window.VU_REPORT_DATA=' + JSON.stringify(data) + ';\n');
  const status = { schema: SCHEMA, state: 'AVAILABLE', asOf: data.asOf, count: data.universe.shown, lists: data.lists.length, bytes: readFileSync(file).length };
  if (data.europe) status.europe = { count: data.europe.universe.shown, asOf: data.europe.asOf };
  writeFileSync(join(out, 'status.json'), JSON.stringify(status));
  log(`${status.count} von ${uni.count} Titeln, ${status.lists} Discover-Reihen -> ${file} (${(status.bytes / 1024).toFixed(0)} KiB)`);
  return status;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  if (!arg('universe') || !arg('out')) { console.error('--universe=<universe-US_REAL.json> und --out=<ordner> fehlen'); process.exit(1); }
  await writeReportData({ root, universe: arg('universe'), europe: arg('europe') || null, out: arg('out') });
}
