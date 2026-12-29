// VISION UNIVERSE SCREENER — Universums-Artefakt
//
// Baut aus den bereits vorhandenen, echten Produktdaten eine kompakte,
// spaltenbasierte Tabelle fuer den Screener:
//
//   discover/data/stocks/US_REAL/*.json        Kurs, Technik, Momentum, SEC-Fundamentaldaten
//   quant/data/market/discover-series/*.json   1 Jahr Tagesschluss -> RSI, MACD, SMA50/200, 1W, YTD
//   quant/data/universe/instruments/*.json     Wertpapierstamm (Typ, Boerse, erster Handelstag)
//   quant/data/product/sic-peer-taxonomy-v1    SIC-Code je Emittent
//   quant/data/product/factor-evidence-v1      Quant-V2-Faktorevidenz je Faktor (0-100)
//   discover/config/company-recognition.json   redaktionelle Einzeiler (Was macht das Unternehmen)
//   quant/data/technical-intelligence/v3       Chartbild-Index (Ausblick, Kursstruktur, Elliott-Klarheit)
//   technical/data/screener-v1.json            Technical-Kennzahlen (ATR, ADX, Supertrend, Formationen ...), Erzeuger
//                                              scripts/technical/world/build-screener.mjs - hier nur uebernommen, nie neu gerechnet
//
// Es werden KEINE Werte erfunden. Fehlt eine Eingabe, steht in der Spalte null.
// Abgeleitete Kennzahlen (ROIC, EV/EBITDA, RSI ...) folgen den Formeln in
// FORMULAS; das Artefakt traegt sie mit, damit die Oberflaeche sie zeigt.
//
// Aufruf:  node products/screener/producer/build-universe.mjs [--root=.] [--out=screener/data]
import { readFile, readdir, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { MAJOR_GROUPS, DIVISIONS, SECTORS, SIC_SECTOR_VERSION, sectorForIssuer } from './sic.mjs';
import { createRequire } from 'node:module';
/* Formationsnamen aus dem Technical-Katalog (eine Quelle), ins Artefakt-Woerterbuch uebernommen. */
const FORMATION_LABELS = createRequire(import.meta.url)('../../../quant/engines/technical/technical-query.js').FORMATION_TYPES;
/* Kennzahlen aus dem Fundamental-Katalog (eine Rechnung fuer Fundamental-Seite und Screener). */
const Catalog = createRequire(import.meta.url)('../../../fundamental/engine/catalog.js');
import { projectHistory, consumerHistories } from '../../fundamental/producer/build-history.mjs';

export const SCHEMA = 'vu-screener-universe-1.0.0';
const UNIVERSE = 'US_REAL';

export const FORMULAS = {
  perf1w: 'Schlusskurs / Schlusskurs vor 5 Handelstagen - 1',
  perfYtd: 'Schlusskurs / letzter Schlusskurs des Vorjahres - 1',
  rsi14: 'RSI nach Wilder, 14 Tage, Tagesschluss',
  macdHist: '(MACD 12/26 - Signal 9) / Kurs',
  sma50vs200: 'SMA50 / SMA200 - 1 (Tagesschluss)',
  distEma21: 'Kurs / EMA21 - 1',
  bollB: '%B der Bollinger-Baender (20 Tage, 2 Standardabweichungen)',
  roa: 'Jahresueberschuss / Bilanzsumme (letztes Geschaeftsjahr)',
  roic: 'Operatives Ergebnis x (1 - Steuerquote) / (Eigenkapital + Finanzschulden - Kasse)',
  cashConversion: 'Operativer Cashflow / Jahresueberschuss (nur bei Gewinn)',
  curRatio: 'Umlaufvermoegen / kurzfristige Verbindlichkeiten (letztes Geschaeftsjahr)',
  intCov: 'Operatives Ergebnis / Zinsaufwand (letztes Geschaeftsjahr)',
  altZ: "Altman Z'' = 6,56 x Working Capital/Bilanzsumme + 3,26 x Gewinnruecklagen/Bilanzsumme + 6,72 x EBIT/Bilanzsumme + 1,05 x Eigenkapital/Verbindlichkeiten",
  pioF: 'Piotroski F-Score: 9 Pruefpunkte zu Ertrag, Verschuldung und Effizienz, je 1 Punkt',
  divGr: 'Dividende je Aktie / Vorjahr - 1 (beschlossene Dividende, sonst gezahlte Dividenden / verwaesserte Aktien)',
  divYrs: 'Geschaeftsjahre in Folge mit hoeherer Dividende je Aktie (split-bereinigt, ab Beginn der SEC-Daten)',
  payout: '(Dividenden + Aktienrueckkaeufe) / Free Cashflow',
  debtToEquity: 'Finanzschulden / Eigenkapital',
  netDebtEbitda: '(Finanzschulden - Kasse) / EBITDA',
  pb: 'Marktkapitalisierung / Eigenkapital',
  ev: 'Marktkapitalisierung + Finanzschulden - Kasse',
  evSales: 'Unternehmenswert / Umsatz (TTM)',
  evEbitda: 'Unternehmenswert / EBITDA (TTM, sonst Geschaeftsjahr)',
  pFcf: 'Marktkapitalisierung / Free Cashflow (TTM)',
  peg: 'KGV / (EPS-Wachstum p. a. ueber 3 Jahre in %) - historisch, keine Schaetzung',
  epsGrowth: 'Verwaesserter Gewinn je Aktie, letztes Geschaeftsjahr ggü. Vorjahr (nur bei positivem Vorjahr)',
  epsCagr3: 'CAGR des verwaesserten EPS ueber 3 Geschaeftsjahre (nur bei positiven Endpunkten)',
  fcfGrowth: 'Free Cashflow, letztes Geschaeftsjahr ggü. Vorjahr (nur bei positivem Vorjahr)',
  niGrowthTtm: 'Jahresueberschuss TTM ggü. Vorjahreszeitraum'
};

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
function round(v, digits = 5) {
  if (!Number.isFinite(v)) return null;
  return Number(v.toPrecision(digits));
}
const ratio = (a, b) => (num(a) !== null && num(b) !== null && b !== 0 ? a / b : null);
const growth = (now, then) => (num(now) !== null && num(then) !== null && then > 0 ? now / then - 1 : null);

function annual(fund, key) { return num(fund?.latest?.annual?.[key]?.v); }
function ttm(fund, key) { return num(fund?.latest?.ttm?.[key]?.v); }
function track(fund, key) { const t = fund?.journey?.tracks?.[key]; return Array.isArray(t) ? t.filter((p) => num(p.v) !== null) : []; }

// ---- Indikatoren aus der Tagesreihe -------------------------------------
function sma(values, n) { if (values.length < n) return null; let s = 0; for (let i = values.length - n; i < values.length; i++) s += values[i]; return s / n; }
function emaSeries(values, n) { if (values.length < n) return null; const k = 2 / (n + 1); let e = values.slice(0, n).reduce((a, b) => a + b, 0) / n; const out = new Array(n - 1).fill(null); out.push(e); for (let i = n; i < values.length; i++) { e = values[i] * k + e * (1 - k); out.push(e); } return out; }
function rsi(values, n = 14) {
  if (values.length < n + 1) return null;
  let g = 0, l = 0;
  for (let i = 1; i <= n; i++) { const d = values[i] - values[i - 1]; if (d > 0) g += d; else l -= d; }
  g /= n; l /= n;
  for (let i = n + 1; i < values.length; i++) { const d = values[i] - values[i - 1]; g = (g * (n - 1) + Math.max(d, 0)) / n; l = (l * (n - 1) + Math.max(-d, 0)) / n; }
  if (l === 0) return g === 0 ? 50 : 100;
  return 100 - 100 / (1 + g / l);
}
export function indicators(points) {
  const out = { perf1w: null, perfYtd: null, rsi14: null, macdHist: null, sma50vs200: null, distEma21: null, bollB: null };
  if (!Array.isArray(points) || points.length < 6) return out;
  const closes = points.map((p) => p[1]).filter((v) => num(v) !== null && v > 0);
  if (closes.length !== points.length) return out;
  const last = closes[closes.length - 1];
  out.perf1w = closes.length > 5 ? last / closes[closes.length - 6] - 1 : null;
  const lastDate = points[points.length - 1][0];
  const year = lastDate.slice(0, 4);
  let prevYearClose = null;
  for (let i = points.length - 1; i >= 0; i--) if (points[i][0].slice(0, 4) < year) { prevYearClose = points[i][1]; break; }
  out.perfYtd = prevYearClose ? last / prevYearClose - 1 : null;
  out.rsi14 = rsi(closes, 14);
  const e12 = emaSeries(closes, 12), e26 = emaSeries(closes, 26);
  if (e12 && e26 && closes.length >= 35) {
    const macd = e26.map((v, i) => (v === null ? null : e12[i] - v)).filter((v) => v !== null);
    const sig = emaSeries(macd, 9);
    if (sig) out.macdHist = (macd[macd.length - 1] - sig[sig.length - 1]) / last;
  }
  const s50 = sma(closes, 50), s200 = sma(closes, 200);
  out.sma50vs200 = s50 && s200 ? s50 / s200 - 1 : null;
  const e21 = emaSeries(closes, 21);
  out.distEma21 = e21 ? last / e21[e21.length - 1] - 1 : null;
  if (closes.length >= 20) {
    const w = closes.slice(-20), m = w.reduce((a, b) => a + b, 0) / 20;
    const sd = Math.sqrt(w.reduce((a, b) => a + (b - m) * (b - m), 0) / 20);
    out.bollB = sd > 0 ? (last - (m - 2 * sd)) / (4 * sd) : null;
  }
  return out;
}

// ---- Spalten --------------------------------------------------------------
// Reihenfolge = Reihenfolge im Artefakt. Text- und Listen-Spalten stehen vorn.
// Nur Spalten, die Feld-Registry (screener/engine/fields.js) oder Oberflaeche
// lesen: jede Spalte laedt jedes Telefon mit (SIC-Division und RS 12M las
// niemand und sind entfallen).
export const COLUMNS = [
  's', 'n', 'ex', 'co', 'cls', 'sec', 'sic2', 'ipo', 'idx', 'th', 'thx', 'was',
  'price', 'chg1d', 'mcap', 'ev', 'avgVol', 'dollarVol', 'beta', 'relVol',
  'revGrowth', 'revCagr3', 'revCagr10', 'epsGrowth', 'epsCagr3', 'niGrowthTtm', 'fcfGrowth', 'marginExp3y',
  'grossMargin', 'opMargin', 'netMargin', 'fcfMargin', 'roe', 'roa', 'roic', 'cashConversion',
  'curRatio', 'intCov', 'altZ', 'pioF', 'divGr', 'divYrs', 'payout',
  'debtToEquity', 'netDebtEbitda', 'cash', 'totalDebt', 'netCash', 'revenue', 'fcf', 'eps',
  'pe', 'peg', 'ps', 'pb', 'evSales', 'evEbitda', 'pFcf', 'fcfYield',
  'perf1w', 'perf1m', 'perf3m', 'perf6m', 'perfYtd', 'perf1y', 'rs6m', 'rsPct', 'momPct',
  'distSma20', 'distSma50', 'distSma100', 'distSma200', 'sma50vs200', 'distEma21', 'dist52wH', 'dist52wL', 'newHigh',
  'rsi14', 'macdHist', 'bollB', 'vol252', 'maxDd',
  'fQuality', 'fGrowth', 'fMomentum', 'fValue', 'fProfitability', 'fRevisions', 'fRisk', 'vq',
  'tiOut', 'tiStr', 'tiEw',
  'twAtr', 'twAdx', 'twSt', 'twPsar', 'twCloud', 'twAroon', 'twWr', 'twCmf', 'twStoch', 'twCci', 'twMfi', 'twSqz', 'twSpike', 'twObv', 'twForm', 'twFormC', 'twEma200', 'twDistEma200', 'twFormO',
  'stMeth', 'stV1', 'stStage', 'fAvail', 'nv',
  /* Alle Technical-Kriterien (Tageschart) auch im Hauptscreener (Owner 09.11.2026), aus technical/data/screener-v1.json uebernommen */
  'tqAboveSma150', 'tqSma150AboveSma200', 'tqSma50AboveSma150', 'tqDistSma150', 'tqSma200Rising', 'tqSma200Slope21', 'tqAboveEma20', 'tqAboveEma50', 'tqStructure', 'tqNewLow52w', 'tqNewHigh200w', 'tqDistHigh200w', 'tqRoc21', 'tqRoc63', 'tqRoc126', 'tqRoc252', 'tqConnorsRsi', 'tqZScore20', 'tqElderImpulse', 'tqVortexBull', 'tqHmaRising', 'tqDistChandelierLong', 'tqNewHigh20d', 'tqNewLow20d', 'tqChoppiness14', 'tqHistVol20', 'tqUlcer14', 'tqRs3m', 'tqRs6m', 'tqRsPositive', 'tqVolAboveAvg', 'tqInsideBar', 'tqNr7', 'tqCandleBullish', 'tqCandleBearish', 'tqCandleNeutral', 'tqFormationConfirmedUp', 'tqFormationConfirmedDown', 'tqGoldenCrossDays', 'tqDeathCrossDays', 'tqCrossAboveSma200Days', 'tqCrossBelowSma200Days', 'tqRsiExitOversoldDays', 'tqRsiExitOverboughtDays', 'tqNewHigh52wDays', 'tqFormationNewDays', 'tqCandleBullDays', 'tqCandleBearDays', 'tqHasVolume', 'tqFresh'
];
// Kennzahlen, die ihre Spalte leer laesst, als Tripel [spalte, wert, code, ...] (Owner 05.12.2026: nie ein
// leeres Feld ohne Erklaerung). Zwei Arten:
//   wert = null: die Zahl waere nicht aussagekraeftig (negativer Nenner, Schulden nicht gemeldet) - die Anzeige
//     schreibt nur den Grund, nie ein Minus oder eine 0 (LOSS, NEG_FCF, NEG_EQUITY, NEG_EBITDA, EPS_SHRINK,
//     NO_DEBT_REPORTED);
//   wert = Zahl: positive Naeherung, klar markiert (EST_NO_DEBT: EV mit nicht gemeldeten Schulden = 0;
//     EBITDA-Naeherungen aus ebitdaEstimate). Mehrere Gruende mit "+" verbunden.
// Die Spalten selbst (Filter, Ranglisten, Scores) bleiben unveraendert; Methodik fundamentals-debt-v1 gilt weiter.
// Banken und Versicherer (SIC-Bereiche der Registry-Branchen BANK und INSURER): Einlagen und Policen sind das
// Geschaeft, Zinsaufwand ist operativ; Unternehmenswert, EV/Umsatz, EV/EBITDA, Nettoschulden/EBITDA sind nicht definiert.
const FIN_NA_SIC = [[6020, 6036], [6099, 6099], [6111, 6111], [6141, 6141], [6153, 6153], [6159, 6163], [6311, 6399], [6411, 6411]];
export const FIN_NA_COLUMNS = ['ev', 'evSales', 'evEbitda', 'netDebtEbitda'];
// Kreditgeber (6199), Broker-Haendler (6211), Investmentgesellschaften/BDCs (6726): Zinsaufwand operativ, kein
// EBITDA aus dem Vorsteuerergebnis (SEC-Formel 1.5.2); EV/EBITDA und Nettoschulden/EBITDA tragen diesen Grund.
const LENDER_SIC = [6199, 6211, 6726];
export function lender(sic4) { return !!sic4 && LENDER_SIC.includes(Number(sic4)); }
export function bankOrInsurer(sic4) { const n = Number(sic4); return !!sic4 && FIN_NA_SIC.some(([a, b]) => n >= a && n <= b); }
export function negativeValues(row, x) {
  const out = [];
  const put = (col, v, code) => { if (row[col] === null && typeof v === 'number' && isFinite(v)) out.push(col, round(v), code); };
  const why = (col, code) => { if (row[col] === null) out.push(col, null, code); };
  if (row.eps !== null && row.eps < 0) why('pe', 'LOSS');
  if (row.eps === null && x.ni !== null) why('pe', 'NO_EPS');
  if (x.fcfTtm !== null && x.fcfTtm < 0) why('pFcf', 'NEG_FCF');
  if (x.equity !== null && x.equity < 0) { why('pb', 'NEG_EQUITY'); why('debtToEquity', 'NEG_EQUITY'); }
  if (x.ni !== null && x.ni < 0) why('cashConversion', 'LOSS');
  if (row.pe && row.pe > 0 && x.epsCagr3 !== null && x.epsCagr3 <= 0) why('peg', 'EPS_SHRINK');
  if (row.eps !== null && row.eps < 0) why('peg', 'LOSS');
  if (row.pe && row.pe > 0 && x.epsCagr3 === null) why('peg', 'NO_EPS_GROWTH');
  // Banken und Versicherer: Unternehmenswert und seine Verhaeltnisse sind nicht definiert (Spalten sind leer).
  if (x.finNa) for (const c of FIN_NA_COLUMNS) why(c, 'FIN_NA');
  if (x.lender) { why('evEbitda', 'LENDER_NA'); why('netDebtEbitda', 'LENDER_NA'); }
  // Ohne gemeldete Schulden (Bilanz sonst vorhanden, nicht Finanzsektor): Grund statt 0; der Unternehmenswert
  // rechnet mit 0 Schulden und ist als geschaetzt markiert. Banken: Einlagen sind das Geschaeft, kein EV.
  const est = x.totalDebt === null && x.cash !== null && row.sec !== 'fin';
  const debt = est ? 0 : x.totalDebt;
  const ev = x.ev !== null ? x.ev : (est && x.mcap ? x.mcap - x.cash : null);
  if (est) { why('totalDebt', 'NO_DEBT_REPORTED'); put('netCash', x.cash, 'EST_NO_DEBT'); put('ev', ev, 'EST_NO_DEBT'); }
  if (est && x.equity !== null && x.equity > 0) why('debtToEquity', 'NO_DEBT_REPORTED');
  if (est && ev !== null && x.revTtm && x.revTtm > 0) put('evSales', ev / x.revTtm, 'EST_NO_DEBT');
  // EBITDA gemeldet oder (fehlende Abschreibungen) geschaetzt (ebitdaEstimate).
  const eb = x.ebitda !== null ? { v: x.ebitda, est: null } : x.ebitdaEst || null;
  if (eb && eb.v < 0) { why('evEbitda', 'NEG_EBITDA'); why('netDebtEbitda', 'NEG_EBITDA'); }
  else if (eb && eb.v > 0) {
    const code = [est ? 'EST_NO_DEBT' : null, eb.est].filter(Boolean).join('+');
    if (code && ev !== null) put('evEbitda', ev / eb.v, code);
    if (code && debt !== null && x.cash !== null) put('netDebtEbitda', (debt - x.cash) / eb.v, code);
  }
  return out.length ? out : null;
}

// Kennzahlen aus dem Fundamental-Katalog (fundamental/engine/catalog.js#current): derselbe Wert wie auf der
// Fundamental-Seite, aus dem Kennzahlen-Buch der SEC-Verbraucherdatei. Leer nur mit Grund: FIN_NA (fuer Banken und
// Versicherer nicht definiert), NOT_REPORTED (Eingangswerte fehlen in den SEC-Meldungen), NO_SEC_DATA (fuer die
// Aktie liegt keine SEC-Verbraucherdatei vor, etwa ohne CIK).
export const CATALOG_COLUMNS = { curRatio: 'current_ratio', intCov: 'interest_coverage', altZ: 'altman_z', pioF: 'piotroski_f', divGr: 'dividend_growth', divYrs: 'dividend_streak', payout: 'shareholder_payout' };
export function catalogColumns(book) {
  const values = {}, reasons = [];
  for (const [col, id] of Object.entries(CATALOG_COLUMNS)) {
    const c = book ? Catalog.current(book, Catalog.BY_ID[id]) : null;
    const v = c && typeof c.v === 'number' && isFinite(c.v) ? c.v : null;
    values[col] = v;
    if (v === null) reasons.push(col, null, !book ? 'NO_SEC_DATA' : c && c.reason === 'FIN_NA' ? 'FIN_NA' : 'NOT_REPORTED');
  }
  return { values, reasons };
}

// EBITDA ohne gemeldete Abschreibungen (nur Anzeige, Owner 05.12.2026: Naeherung, klar markiert):
// operatives Ergebnis (TTM, sonst GJ) + Abschreibungen der im TTM-Fenster gemeldeten Quartale,
// auf vier Quartale hochgerechnet (EST_EBITDA_DA_QUARTERS; z. B. CrowdStrike meldet sie nur fuer Q2/Q3),
// ohne ein einziges Quartal das operative Ergebnis selbst als Untergrenze (EST_EBITDA_EBIT).
export function ebitdaEstimate(f, consumer) {
  const t = f?.latest?.ttm?.operating_income, oi = num(t?.v) ?? annual(f, 'operating_income');
  if (oi === null) return null;
  const m = /^FY(\d{4})Q([1-4])$/.exec(t?.through || '');
  const rows = m ? (consumer?.quarterly?.depreciation_and_amortization || []) : [];
  const last = m ? Number(m[1]) * 4 + Number(m[2]) : 0;
  const inWindow = rows.filter((r) => { const q = /^Q([1-4])$/.exec(r[1] || ''); const k = q ? r[0] * 4 + Number(q[1]) : NaN; return k > last - 4 && k <= last && typeof r[3] === 'number'; });
  if (inWindow.length) return { v: oi + inWindow.reduce((a, r) => a + r[3], 0) * 4 / inWindow.length, est: 'EST_EBITDA_DA_QUARTERS' };
  return { v: oi, est: 'EST_EBITDA_EBIT' };
}

// Margen, die Discover zurueckhaelt (Umsatz unter 50 Mio $, |Marge| > 150 %, Bilanzgeschaeft,
// Umsatzfragment): bei kleinem Umsatz und Marge im Band der Wert des letzten Geschaeftsjahres mit Grund,
// sonst nur der Grund (wert null). Codes SMALL_REVENUE,
// OUT_OF_BAND, FINANCIAL, REVENUE_FRAGMENT. Die Spalten selbst bleiben bei der Discover-Regel.
const MARGIN_SOURCES = [['grossMargin', 'gross_profit'], ['opMargin', 'operating_income'], ['netMargin', 'net_income'], ['fcfMargin', 'free_cash_flow']];
const OMITTED_CODE = { REVENUE_TOO_SMALL: 'SMALL_REVENUE', MARGIN_OUT_OF_BAND: 'OUT_OF_BAND', NOT_APPLICABLE_FINANCIAL: 'FINANCIAL', REVENUE_FRAGMENT_SUSPECTED: 'REVENUE_FRAGMENT' };
export function marginValues(row, f) {
  const rev = annual(f, 'revenue'), omitted = f?.latest?.omitted || {};
  if (!(rev > 0)) return [];
  const out = [];
  for (const [col, key] of MARGIN_SOURCES) {
    const x = annual(f, key);
    if (row[col] !== null || x === null) continue;
    const v = x / rev, why = omitted[col]?.reason;
    const code = OMITTED_CODE[why] || (rev < 50e6 ? 'SMALL_REVENUE' : Math.abs(v) > (col === 'grossMargin' ? 1 : 1.5) ? 'OUT_OF_BAND' : 'CHECK_FAILED');
    // Zahl nur, wenn sie aussagekraeftig ist (kleiner Umsatz, Marge im Band); sonst nur der Grund.
    if (isFinite(v)) out.push(col, code === 'SMALL_REVENUE' && Math.abs(v) <= 1.5 ? round(v) : null, code);
  }
  // Ohne Zeile "operatives Ergebnis" (Eli Lilly, J&J, Merck ...): EBIT = EBITDA - Abschreibungen (das EBITDA
  // dieser Emittenten ist Vorsteuerergebnis + Zinsaufwand + Abschreibungen, SEC-Formel 1.5.x), sonst die
  // Vorsteuermarge. Nicht fuer Finanzwerte; markiert als geschaetzt.
  if (row.opMargin === null && annual(f, 'operating_income') === null && row.sec !== 'fin' && !out.includes('opMargin')) {
    const ebitda = annual(f, 'ebitda'), da = annual(f, 'depreciation_and_amortization'), pretax = annual(f, 'pretax_income');
    if (ebitda !== null && da !== null) out.push('opMargin', round((ebitda - da) / rev), 'EST_EBIT_FROM_PRETAX');
    else if (pretax !== null) out.push('opMargin', round(pretax / rev), 'EST_PRETAX_MARGIN');
  }
  return out;
}

// Bruttomarge ohne gemeldete Herstellungskosten: Median der Branche (SIC-Hauptgruppe, mind. 5
// Titel mit Bruttomarge), Code EST_INDUSTRY_MEDIAN (Owner 05.12.2026: Naeherung, klar markiert).
// Nicht fuer Finanzwerte (dort gibt es keine Herstellungskosten).
export function grossMarginEstimates(cols, eligible) {
  const bySic = new Map();
  cols.grossMargin.forEach((v, i) => { if (v !== null && cols.sic2[i]) (bySic.get(cols.sic2[i]) || bySic.set(cols.sic2[i], []).get(cols.sic2[i])).push(v); });
  const median = new Map([...bySic].filter(([, a]) => a.length >= 5).map(([k, a]) => { a.sort((x, y) => x - y); const m = a.length >> 1; return [k, a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2]; }));
  let n = 0;
  for (const i of eligible) {
    const m = median.get(cols.sic2[i]);
    if (m === undefined || cols.grossMargin[i] !== null) continue;
    const nv = cols.nv[i] || [];
    if (nv.some((x, j) => j % 3 === 0 && x === 'grossMargin')) continue;
    cols.nv[i] = nv.concat(['grossMargin', round(m), 'EST_INDUSTRY_MEDIAN']); n++;
  }
  return n;
}

// Listen-Spalten (je Titel ein Array oder null), wie idx.
// nv: Werte, die eine Kennzahlenspalte leer laesst (negativer Nenner, geschaetzte
// Schulden), als Tripel [spalte, wert, code] (negativeValues). Nur die Anzeige
// liest sie (Owner 05.12.2026); Filter, Ranglisten und Scores lesen die Spalte.
// th/thx: Themenzugehoerigkeit nach Regel aus Discover (stock.themes, discover/engines/theme-membership.js):
// th = Kern, thx = Kern und erweiterter Kreis.
const LIST = new Set(['idx', 'th', 'thx', 'stMeth', 'stV1', 'nv']);
const TEXT = new Set(['s', 'n', 'ex', 'co', 'cls', 'sec', 'sic2', 'ipo', 'was', 'vq', 'tiOut', 'tiStr', 'tiEw', 'twForm', 'twFormC', 'twFormO', 'stStage', 'tqStructure', 'tqCandleBullish', 'tqCandleBearish', 'tqCandleNeutral', 'tqFormationConfirmedUp', 'tqFormationConfirmedDown']);

// CHARTBILD (Technical Intelligence)
// Nur Zustaende aus dem veroeffentlichten Index, keine eigene Berechnung. Ein
// Titel, dessen Chartbild mehr als TI_MAX_AGE_DAYS hinter dem juengsten Stand
// des Index liegt, bekommt null statt eines veralteten Zustands.
export const TI_MAX_AGE_DAYS = 28;
const TI_ENUMS = {
  outlook: ['BULLISH', 'BEARISH', 'NEUTRAL', 'MIXED'],
  structure: ['UPTREND_ADVANCING', 'CORRECTION_IN_UPTREND', 'DOWNTREND_ADVANCING', 'RALLY_IN_DOWNTREND', 'SIDEWAYS_RANGE', 'NO_CLEAR_TREND'],
  elliottApplicable: ['HIGH', 'MODERATE', 'LOW']
};
/** index.json.gz (vu-ti-api-3) -> Map(ticker -> { tiOut, tiStr, tiEw }) und Metadaten. */
export function technicalIntelligenceColumns(index, opts = {}) {
  const byTicker = new Map();
  const rows = Array.isArray(index?.rows) ? index.rows : [];
  const latest = rows.reduce((m, r) => (typeof r.asOf === 'string' && r.asOf > m ? r.asOf : m), '');
  /* Bezug: Baudatum (opts.now), sonst juengster Stand – ein insgesamt veralteter Index gilt sonst als frisch (Code-Review M3). */
  const ref = opts.now || latest;
  const cutoff = ref ? new Date(Date.parse(ref) - TI_MAX_AGE_DAYS * 864e5).toISOString().slice(0, 10) : '';
  let stale = 0;
  const pick = (k, v) => (TI_ENUMS[k].includes(v) ? v : null);
  for (const r of rows) {
    if (!r || typeof r.t !== 'string') continue;
    if (!r.asOf || r.asOf < cutoff || r.stale || r.withheld) { stale++; continue; }   // r.stale: unveraenderter Schlusskurs (tote Reihe)
    byTicker.set(r.t, { tiOut: pick('outlook', r.outlook), tiStr: pick('structure', r.structure), tiEw: pick('elliottApplicable', r.elliottApplicable) });
  }
  return { byTicker, meta: rows.length ? { schemaVersion: index.schemaVersion || null, generatedAt: index.generatedAt || null, asOf: latest || null, maxAgeDays: TI_MAX_AGE_DAYS, stale } : null };
}

/* Technical-Welt (technical/data/screener-v1.json): eine Definition je Kennzahl, gerechnet von den Technical-Engines
   (indicators.js, formations.js). Der Screener uebernimmt die Werte je Kuerzel; Titel, deren Technical-Stand aelter als
   TW_MAX_AGE_DAYS ist, bleiben leer (Missing != Zero). */
export const TW_MAX_AGE_DAYS = 7;
const TW_MAP = { twAtr: 'atrPct', twAdx: 'adx', twSt: 'supertrendUp', twPsar: 'psarUp', twCloud: 'aboveCloud', twAroon: 'aroonOsc', twWr: 'williamsR',
  twCmf: 'cmf20', twStoch: 'stochK', twCci: 'cci20', twMfi: 'mfi14', twSqz: 'bbSqueeze', twSpike: 'volSpike', twObv: 'obvRising', twForm: 'formationActive', twFormC: 'formationConfirmed', twFormO: 'formationOpen', twEma200: 'aboveEma200', twDistEma200: 'distEma200',
  /* Owner 09.11.2026: alle uebrigen Technical-Kriterien des Tagescharts (Katalog quant/engines/technical/technical-query.js) */
  tqAboveSma150: 'aboveSma150', tqSma150AboveSma200: 'sma150AboveSma200', tqSma50AboveSma150: 'sma50AboveSma150', tqDistSma150: 'distSma150', tqSma200Rising: 'sma200Rising', tqSma200Slope21: 'sma200Slope21', tqAboveEma20: 'aboveEma20', tqAboveEma50: 'aboveEma50', tqStructure: 'structure', tqNewLow52w: 'newLow52w', tqNewHigh200w: 'newHigh200w', tqDistHigh200w: 'distHigh200w', tqRoc21: 'roc21', tqRoc63: 'roc63', tqRoc126: 'roc126', tqRoc252: 'roc252', tqConnorsRsi: 'connorsRsi', tqZScore20: 'zScore20', tqElderImpulse: 'elderImpulse', tqVortexBull: 'vortexBull', tqHmaRising: 'hmaRising', tqDistChandelierLong: 'distChandelierLong', tqNewHigh20d: 'newHigh20d', tqNewLow20d: 'newLow20d', tqChoppiness14: 'choppiness14', tqHistVol20: 'histVol20', tqUlcer14: 'ulcer14', tqRs3m: 'rs3m', tqRs6m: 'rs6m', tqRsPositive: 'rsPositive', tqVolAboveAvg: 'volAboveAvg', tqInsideBar: 'insideBar', tqNr7: 'nr7', tqCandleBullish: 'candleBullish', tqCandleBearish: 'candleBearish', tqCandleNeutral: 'candleNeutral', tqFormationConfirmedUp: 'formationConfirmedUp', tqFormationConfirmedDown: 'formationConfirmedDown', tqGoldenCrossDays: 'goldenCrossDays', tqDeathCrossDays: 'deathCrossDays', tqCrossAboveSma200Days: 'crossAboveSma200Days', tqCrossBelowSma200Days: 'crossBelowSma200Days', tqRsiExitOversoldDays: 'rsiExitOversoldDays', tqRsiExitOverboughtDays: 'rsiExitOverboughtDays', tqNewHigh52wDays: 'newHigh52wDays', tqFormationNewDays: 'formationNewDays', tqCandleBullDays: 'candleBullDays', tqCandleBearDays: 'candleBearDays', tqHasVolume: 'hasVolume', tqFresh: 'fresh' };
export function technicalWorldColumns(art, opts = {}) {
  const byTicker = new Map();
  const cols = art && art.cols, n = cols && Array.isArray(cols.s) ? cols.s.length : 0;
  const ref = opts.now || (art && art.asOf) || '';
  const cutoff = ref ? new Date(Date.parse(ref) - TW_MAX_AGE_DAYS * 864e5).toISOString().slice(0, 10) : '';
  let stale = 0;
  for (let i = 0; i < n; i++) {
    if (!cols.asOf[i] || cols.asOf[i] < cutoff) { stale++; continue; }
    const row = {};
    for (const [k, src] of Object.entries(TW_MAP)) {
      const v = cols[src] ? cols[src][i] : null;
      row[k] = typeof v === 'boolean' ? (v ? 1 : 0) : Array.isArray(v) ? (v.length ? v.slice() : []) : typeof v === 'string' ? v : (typeof v === 'number' && Number.isFinite(v) ? v : null);
    }
    byTicker.set(cols.s[i], row);
  }
  return { byTicker, meta: n ? { schemaVersion: art.schemaVersion || null, asOf: art.asOf || null, versions: art.versions || null, maxAgeDays: TW_MAX_AGE_DAYS, stale } : null };
}
const TW_EMPTY = Object.fromEntries(Object.keys(TW_MAP).map((k) => [k, null]));

/* Supertrader-Methoden (Plan §7 Z5): je Kuerzel die Methoden des veroeffentlichten Kandidatenstands
   (supertrader/data/sf-candidates/index.json) ueber screenerColumns() aus Strang B - keine eigene Berechnung.
   stMeth: alle Methoden, stV1: davon V1 (C01, C02, C03, C08, C12), stStage: hoechste Stufe. Research, keine Empfehlung.
   Fail closed: ist der Stand unlesbar oder verletzt er den Vertrag, bleiben die Spalten leer (nie geraten). */
export function supertraderColumns(index, screenerColumns) {
  const sf = screenerColumns(index);
  const byTicker = new Map();
  for (const [t, x] of sf.byTicker) byTicker.set(t, { stMeth: x.methods.length ? x.methods.slice() : null, stV1: x.v1.length ? x.v1.slice() : null, stStage: x.stage });
  return { byTicker, meta: sf.meta, criteria: sf.criteria };
}
const ST_EMPTY = { stMeth: null, stV1: null, stStage: null };

// VALUATION_POLICY
// Marktkapitalisierung und alle Kennzahlen, die den Kurs mit einer SEC-Aktienzahl
// oder einem Pro-Aktie-Wert verbinden, sind nur belastbar, wenn die Aktienzahl
// dieselbe Gattung beschreibt, die an der US-Boerse gehandelt wird.
//  - FOREIGN_FILER: keine Quartalsberichte in XBRL (kein TTM-Stand) - typisch fuer
//    20-F-Einreicher - UND ein US-Tagesumsatz unter 0,1 % der rechnerischen
//    Marktkapitalisierung: das Muster eines ADR mit unbekanntem Verhaeltnis
//    (gemessen: BHP 0,047 %, LATAM 0,0001 %; ADP, ARM, WPM liegen darueber).
//  - NON_USD_REPORTING: Berichtswaehrung ist nicht USD; Kurs (USD) und Gewinn je
//    Aktie (Landeswaehrung) waeren gemischt.
//  - IMPLAUSIBLE_SHARE_BASIS: Tagesumsatz / Marktkapitalisierung unter 0,002 %
//    oder ueber 100 %, Marktkapitalisierung <= 0 oder ueber 7 Bio. USD - die Aktienbasis
//    passt nicht zum Papier (gemessen: Chewy 1.827 $, Tempus AI 15 Mio. $, Hinge Health 0 $).
// Betroffene Werte werden NICHT gezeigt (null), statt falsch zu sein. Waehrungs-
// neutrale Verhaeltnisse (Margen, Wachstum, Renditen, Verschuldungsgrad) bleiben.
export const MIN_TURNOVER = 2e-5;
export const FOREIGN_MIN_TURNOVER = 1e-3;
export const MAX_MARKET_CAP = 7e12;
export const MAX_TURNOVER = 1;
export const SHARE_BASIS_COLUMNS = ['mcap', 'ev', 'pe', 'peg', 'ps', 'pb', 'evSales', 'evEbitda', 'pFcf', 'fcfYield', 'eps'];
export const CURRENCY_COLUMNS = ['revenue', 'fcf', 'cash', 'totalDebt', 'netCash', 'eps'];

/** Themen-Kennungen einer Aktie aus Discover; wide=false nur Kern, wide=true Kern und erweiterter Kreis. */
function themeIds(themes, wide) {
  const ids = (Array.isArray(themes) ? themes : []).filter((t) => t && t.id && (wide || t.tier !== 'erweitert')).map((t) => t.id);
  return ids.length ? ids : null;
}
async function loadJson(path) { return JSON.parse(await readFile(path, 'utf8')); }

/* Fundamentalspalten einer Zeile aus dem Fundamentals-Block (Discover-Form: latest.annual/ttm/derived, journey.tracks),
   den Kennzahlen (metrics f_*), den Geschaeftszahlen und der Marktkapitalisierung. Eine Rechnung fuer US-Aktien (hier) und
   europaeische Aktien (build-europe.mjs, Betraege und Bewertung in Euro ueber core/europe-fundamentals.js), damit jede
   Spalte in beiden Regionen dieselbe Bedeutung hat. ctx: Zwischenwerte fuer negativeValues und den Rest der Zeile. */
export function fundamentalValues(f, m, gz, mcap, plausibleGross = (v) => v) {
  m = m || {};
  const cash = annual(f, 'cash_and_equivalents');
  const totalDebt = annual(f, 'total_debt');
  const equity = annual(f, 'stockholders_equity');
  const ev = mcap !== null && totalDebt !== null && cash !== null ? mcap + totalDebt - cash : null;
  const revTtm = ttm(f, 'revenue') ?? annual(f, 'revenue');
  const ebitda = ttm(f, 'ebitda') ?? annual(f, 'ebitda');
  const fcfTtm = ttm(f, 'free_cash_flow');
  const opInc = annual(f, 'operating_income'), pretax = annual(f, 'pretax_income'), tax = annual(f, 'income_tax_expense');
  const taxRate = pretax && pretax > 0 && tax !== null ? Math.min(Math.max(tax / pretax, 0), 0.5) : 0.21;
  const invested = equity !== null && totalDebt !== null && cash !== null ? equity + totalDebt - cash : null;
  const ni = annual(f, 'net_income'), ocf = annual(f, 'operating_cash_flow'), assets = annual(f, 'total_assets');
  const eps = track(f, 'eps_diluted'), fcf = track(f, 'free_cash_flow');
  const epsGrowth = eps.length >= 2 ? growth(eps.at(-1).v, eps.at(-2).v) : null;
  let epsCagr3 = null;
  if (eps.length >= 4) { const a = eps.at(-4).v, b = eps.at(-1).v; if (a > 0 && b > 0) epsCagr3 = Math.pow(b / a, 1 / 3) - 1; }
  const pe = num(m.f_pe);
  const values = {
    mcap, ev,
    revGrowth: num(m.f_revenueGrowthTTM), revCagr3: num(m.f_revenueGrowth3y), revCagr10: num(m.f_revenueGrowth10y),
    epsGrowth, epsCagr3, niGrowthTtm: num(gz?.gewinnWachstum),
    fcfGrowth: fcf.length >= 2 ? growth(fcf.at(-1).v, fcf.at(-2).v) : null,
    marginExp3y: num(m.f_marginExpansion3y),
    grossMargin: plausibleGross(num(f?.latest?.derived?.grossMargin)), opMargin: num(f?.latest?.derived?.operatingMargin), netMargin: num(f?.latest?.derived?.netMargin),
    fcfMargin: num(f?.latest?.derived?.fcfMargin), roe: num(f?.latest?.derived?.roe),
    roa: assets && assets > 0 ? ratio(ni, assets) : null,
    roic: invested && invested > 0 && opInc !== null ? (opInc * (1 - taxRate)) / invested : null,
    cashConversion: ni && ni > 0 ? ratio(ocf, ni) : null,
    debtToEquity: equity && equity > 0 ? ratio(totalDebt, equity) : null,
    netDebtEbitda: ebitda && ebitda > 0 && totalDebt !== null && cash !== null ? (totalDebt - cash) / ebitda : null,
    cash, totalDebt, netCash: cash !== null && totalDebt !== null ? cash - totalDebt : null, revenue: revTtm,
    fcf: fcfTtm ?? annual(f, 'free_cash_flow'), eps: ttm(f, 'eps_diluted') ?? annual(f, 'eps_diluted'),
    pe, peg: pe && pe > 0 && epsCagr3 && epsCagr3 > 0 ? pe / (epsCagr3 * 100) : null,
    ps: num(m.f_ps), pb: mcap && equity && equity > 0 ? mcap / equity : null,
    evSales: ev !== null && revTtm && revTtm > 0 ? ev / revTtm : null,
    evEbitda: ev !== null && ebitda && ebitda > 0 ? ev / ebitda : null,
    pFcf: mcap && fcfTtm && fcfTtm > 0 ? mcap / fcfTtm : null, fcfYield: num(m.f_fcfYield)
  };
  return { values, ctx: { cash, totalDebt, equity, ev, revTtm, ebitda, fcfTtm, ni, ocf, epsCagr3 } };
}
/** Spaltenrundung des Artefakts (Text- und Listenspalten unveraendert, Zahlen auf 5 signifikante Stellen). */
export function columnValue(c, v) { return TEXT.has(c) || LIST.has(c) ? (v ?? null) : (typeof v === 'number' ? round(v) : null); }

export async function buildUniverse({ root = process.cwd(), log = () => {} } = {}) {
  root = resolve(root);
  const stocksDir = join(root, 'discover/data/stocks', UNIVERSE);
  const files = (await readdir(stocksDir)).filter((f) => f.endsWith('.json')).sort();

  // Wertpapierstamm
  const instruments = new Map();
  for (const f of (await readdir(join(root, 'quant/data/universe/instruments'))).filter((x) => x.endsWith('.json'))) {
    for (const i of (await loadJson(join(root, 'quant/data/universe/instruments', f))).instruments || []) if (!instruments.has(i.symbol)) instruments.set(i.symbol, i);
  }
  // SIC
  const sicByTicker = new Map();
  try {
    const tax = await loadJson(join(root, 'quant/data/product/sic-peer-taxonomy-v1.json'));
    const c = tax.rowColumns;
    for (const r of tax.rows) sicByTicker.set(r[c.indexOf('ticker')], { sic4: r[c.indexOf('sic4')], div: r[c.indexOf('sicDivision')] });
  } catch (err) { log('SIC-Taxonomie fehlt: ' + err.message); }
  // Faktorevidenz
  const factors = new Map();
  let factorMeta = null;
  try {
    const dir = join(root, 'quant/data/product/factor-evidence-v1');
    for (const f of (await readdir(dir)).filter((x) => x.endsWith('.json.gz'))) {
      const shard = JSON.parse(gunzipSync(await readFile(join(dir, f))).toString('utf8'));
      if (!factorMeta) factorMeta = { methodologyVersion: shard.methodologyVersion, asOf: shard.asOf, publication: shard.publication };
      for (const [t, sec] of Object.entries(shard.securities || {})) factors.set(t, sec);
    }
  } catch (err) { log('Faktorevidenz fehlt: ' + err.message); }
  // Chartbild
  let ti = { byTicker: new Map(), meta: null };
  try { ti = technicalIntelligenceColumns(JSON.parse(gunzipSync(await readFile(join(root, 'quant/data/technical-intelligence/v3/index.json.gz'))).toString('utf8')), { now: new Date().toISOString().slice(0, 10) }); }
  catch (err) { log('Chartbild-Index fehlt: ' + err.message); }
  // Technical-Welt
  let tw = { byTicker: new Map(), meta: null };
  try { tw = technicalWorldColumns(await loadJson(join(root, 'technical/data/screener-v1.json')), { now: new Date().toISOString().slice(0, 10) }); }
  catch (err) { log('Technical-Datensatz fehlt: ' + err.message); }
  // Supertrader-Methoden
  let st = { byTicker: new Map(), meta: null, criteria: null };
  try {
    const { screenerColumns } = await import('../../../scripts/supertrader/source-faithful/product/screener-export.mjs');
    st = supertraderColumns(await loadJson(join(root, 'supertrader/data/sf-candidates/index.json')), screenerColumns);
  } catch (err) { log('Supertrader-Methoden fehlen: ' + err.message); }
  // Redaktionelle Einzeiler
  const themeTitles = {};
  try { for (const t of (await loadJson(join(root, 'discover/config/themes.json'))).themes || []) themeTitles[t.id] = t.title; } catch { /* optional */ }
  let recognition = { companies: {}, businessDescriptions: {} };
  try { recognition = await loadJson(join(root, 'discover/config/company-recognition.json')); } catch { /* optional */ }

  // Aeltere Geschaeftsjahre der SEC-Verbraucherdaten (Dividendenjahre wie auf der Fundamental-Seite)
  let histories = new Map();
  try { histories = await consumerHistories(join(root, 'quant/data/sec/consumer-history')); } catch (err) { log('Verbraucher-Historie fehlt: ' + err.message); }
  const cols = Object.fromEntries(COLUMNS.map((c) => [c, []]));
  // Offensichtlich unmoegliche Quellwerte werden nicht gezeigt, sondern gezaehlt.
  const sanitized = { grossMarginAbove100: 0, FOREIGN_FILER: 0, NON_USD_REPORTING: 0, IMPLAUSIBLE_SHARE_BASIS: 0 };
  const plausibleGross = (v) => { if (v !== null && v > 1) { sanitized.grossMarginAbove100++; return null; } return v; };
  const excluded = {};
  let asOf = null, fundamentalsAsOf = null, withSeries = 0;
  const noCogs = []; // Zeilen ohne Herstellungskosten (grossMarginEstimates)
  for (const file of files) {
    const d = await loadJson(join(stocksDir, file));
    const inst = instruments.get(d.symbol);
    if (!inst || inst.screenerEligible !== true) { const r = !inst ? 'NO_MASTER_RECORD' : (inst.securityType + ':' + inst.productEligibility); excluded[r] = (excluded[r] || 0) + 1; continue; }
    const f = d.fundamentals && d.fundamentals.available ? d.fundamentals : null;
    const m = d.metrics || {}, rv = d.rawValues || {};
    if (d.asOf && (!asOf || d.asOf > asOf)) asOf = d.asOf;
    if (f?.asOf && (!fundamentalsAsOf || f.asOf > fundamentalsAsOf)) fundamentalsAsOf = f.asOf;

    let series = null;
    const sp = d.priceSeries && d.priceSeries.path;
    if (sp && /^\/quant\/data\/market\/discover-series\/[A-Za-z0-9_.-]+\.json$/.test(sp)) {
      try { series = (await loadJson(join(root, sp.slice(1)))).points; withSeries++; } catch { series = null; }
    }
    const ind = indicators(series);

    const sic = sicByTicker.get(d.symbol);
    const sic4 = sic?.sic4 ? String(sic.sic4).padStart(4, '0') : null;
    const fe = factors.get(d.symbol);
    const fac = (id) => { const x = fe?.factors?.[id]; return x && x.state === 'AVAILABLE' ? num(x.score) : null; };

    const price = num(d.price?.value);
    // PLAUSIBILITAET DER AKTIENBASIS (siehe VALUATION_POLICY)
    const currency = f ? (f.units?.revenue || f.units?.net_income || f.units?.stockholders_equity || f.units?.total_assets || null) : null;
    const foreignFiler = !!f && !f.ttmThrough;
    const currencyOk = !f || currency === 'USD';
    // Nur die geprueft berechnete Discover-Bewertung. Kein Rueckgriff auf andere
    // Quellen: dort standen u. a. 0 $ (Hinge Health) und veraltete Aktienzahlen.
    let mcap = num(f?.valuation?.marketCap?.value);
    const dollarVolRaw = num(d.qualification?.avgDollarVolume20d);
    let vq = 'OK';
    const turnover = mcap && dollarVolRaw !== null ? dollarVolRaw / mcap : null;
    if (!currencyOk) vq = 'NON_USD_REPORTING';
    else if (foreignFiler && (turnover === null || turnover < FOREIGN_MIN_TURNOVER)) vq = 'FOREIGN_FILER';
    else if (mcap !== null && (mcap <= 0 || (dollarVolRaw !== null && (dollarVolRaw / mcap < MIN_TURNOVER || dollarVolRaw / mcap > MAX_TURNOVER)))) vq = 'IMPLAUSIBLE_SHARE_BASIS';
    else if (mcap && mcap > MAX_MARKET_CAP) vq = 'IMPLAUSIBLE_SHARE_BASIS';
    if (vq !== 'OK') { sanitized[vq] = (sanitized[vq] || 0) + 1; mcap = null; }
    const fv = fundamentalValues(f, m, d.geschaeftszahlen, mcap, plausibleGross);
    const { cash, totalDebt, equity, ev, revTtm, ebitda, fcfTtm, ni, ocf, epsCagr3 } = fv.ctx;
    const row = {
      s: d.symbol, n: d.companyName || d.symbol, ex: d.exchange || inst.exchange || null, co: inst.country || null,
      cls: inst.securityClass || null, sec: sic4 ? sectorForIssuer(sic4, d.symbol) : null, sic2: sic4 ? sic4.slice(0, 2) : null,
      ipo: inst.firstTradeDate || null,
      idx: Array.isArray(d.indexMemberships) && d.indexMemberships.length ? d.indexMemberships.map((x) => x.indexId).filter(Boolean) : null,
      th: themeIds(d.themes, false), thx: themeIds(d.themes, true),
      was: recognition.businessDescriptions?.[d.symbol] || recognition.companies?.[d.symbol]?.was || null,
      price, chg1d: num(d.changePercent?.value) !== null ? d.changePercent.value / 100 : null,
      ...fv.values, avgVol: num(rv.avgVolume20d), dollarVol: num(d.qualification?.avgDollarVolume20d), beta: num(rv.beta252d), relVol: num(rv.volumeRatio20over60),
      perf1w: ind.perf1w, perf1m: num(m.return1M), perf3m: num(m.return3M), perf6m: num(m.return6M), perfYtd: ind.perfYtd, perf1y: num(m.return12M),
      rs6m: num(m.relativeStrength6M), rsPct: num(m.relativeStrengthPercentile), momPct: num(m.momentumPercentile),
      distSma20: num(rv.distanceToSMA20), distSma50: num(rv.distanceToSMA50), distSma100: num(rv.distanceToSMA100), distSma200: num(rv.distanceToSMA200),
      sma50vs200: ind.sma50vs200, distEma21: ind.distEma21, dist52wH: num(m.distanceTo52wHigh), dist52wL: num(m.distanceTo52wLow),
      newHigh: typeof rv.newHigh52w === 'boolean' ? (rv.newHigh52w ? 1 : 0) : null,
      rsi14: ind.rsi14, macdHist: ind.macdHist, bollB: ind.bollB, vol252: num(m.volatility252d), maxDd: num(m.maxDrawdown252d),
      fQuality: fac('quality'), fGrowth: fac('growth'), fMomentum: fac('momentum'), fValue: fac('value'), fProfitability: fac('profitability'), fRevisions: fac('revisions'), fRisk: fac('risk')
    };
    /* Wie im Quant-Screener (quantV2.factorEvidence.availableFactors): Anzahl der Faktoren mit Wert; ohne Faktorevidenz leer. */
    { const fs7 = [row.fQuality, row.fGrowth, row.fMomentum, row.fValue, row.fProfitability, row.fRevisions, row.fRisk]; row.fAvail = factors.has(d.symbol) ? fs7.filter((v) => v !== null).length : null; }
    let ebitdaEst = null, consumer = null;
    const cik10 = f?.cik ? String(f.cik).padStart(10, '0') : null;
    if (cik10) consumer = await loadJson(join(root, 'quant/data/sec/consumer/CIK' + cik10 + '.json')).catch(() => null);
    if (ebitda === null && f?.cik && row.sec !== 'fin') ebitdaEst = ebitdaEstimate(f, consumer);
    const projected = consumer ? projectHistory(consumer, d.symbol, histories.get(cik10) || null) : null;
    if (projected) projected.sic4 = sic4; // wie products/fundamental/producer/build-history.mjs (Branche fuer FIN_NA und Nur-Branche-Kennzahlen)
    const cat = catalogColumns(projected ? Catalog.fromHistory(projected, d) : null);
    Object.assign(row, cat.values);
    const finNa = bankOrInsurer(sic4);
    if (finNa) for (const c of FIN_NA_COLUMNS) row[c] = null;
    row.nv = negativeValues(row, { finNa, lender: lender(sic4), price, mcap, ev: finNa ? null : ev, equity, totalDebt, cash, ebitda, ebitdaEst, fcfTtm, ni, ocf, epsCagr3, revTtm });
    if (vq !== 'OK') for (const c of SHARE_BASIS_COLUMNS) row[c] = null;
    if (!currencyOk) for (const c of CURRENCY_COLUMNS) row[c] = null;
    if (vq !== 'OK' || !currencyOk) row.nv = null;
    { const mv = marginValues(row, f); if (mv.length) row.nv = (row.nv || []).concat(mv); }
    if (cat.reasons.length) row.nv = (row.nv || []).concat(cat.reasons);
    if (row.grossMargin === null && annual(f, 'revenue') > 0 && annual(f, 'gross_profit') === null && annual(f, 'cost_of_revenue') === null && row.sec !== 'fin') noCogs.push(cols.s.length);
    row.vq = vq;
    Object.assign(row, ti.byTicker.get(d.symbol) || { tiOut: null, tiStr: null, tiEw: null });
    Object.assign(row, tw.byTicker.get(d.symbol) || TW_EMPTY);
    Object.assign(row, st.byTicker.get(d.symbol) || ST_EMPTY);
    for (const c of COLUMNS) {
      const v = row[c];
      cols[c].push(columnValue(c, v));
    }
  }
  const count = cols.s.length;
  const grossEstimated = grossMarginEstimates(cols, noCogs);
  const coverage = Object.fromEntries(COLUMNS.map((c) => [c, cols[c].filter((v) => v !== null).length]));
  log(`${count} Titel, ${withSeries} mit Tagesreihe, Bruttomarge geschaetzt (Branchenmedian) ${grossEstimated}`);
  return {
    schema: SCHEMA, universeId: UNIVERSE, universeLabel: 'US-Aktien', asOf, fundamentalsAsOf,
    generatedAt: new Date().toISOString(), count, excluded, sanitized,
    universeRule: 'Wertpapierstamm: screenerEligible (US-Stammaktien an der Primaerboerse); ETFs, separate Aktiengattungen und Titel in Pruefung sind ausgeschlossen.',
    sources: {
      prices: 'Tagesschluss des Kursdatenanbieters (discover/data/stocks, quant/data/market/discover-series)',
      fundamentals: 'SEC EDGAR companyfacts (fundamentals-1.2.0)',
      classification: 'SEC SIC-Code (sic-peer-taxonomy-1.0.0) + ' + SIC_SECTOR_VERSION,
      factors: factorMeta ? factorMeta.methodologyVersion : null,
      technicalIntelligence: ti.meta ? ti.meta.schemaVersion + ' (meist Wochenchart; Elliott experimentell, nicht in den Ausblick gewichtet)' : null,
      technicalWorld: tw.meta ? tw.meta.schemaVersion + ' (Technical-Produktwelt, Tageschart; Stand ' + tw.meta.asOf + ')' : null,
      supertrader: st.meta ? st.meta.version + ' (' + st.meta.label + '; Stand ' + st.meta.asOf + ')' : null
    },
    technicalIntelligence: ti.meta,
    technicalWorld: tw.meta,
    supertrader: st.meta ? { ...st.meta, criteria: st.criteria } : null,
    factorPublication: factorMeta ? { ...factorMeta.publication, asOf: factorMeta.asOf } : { compositeAllowed: false, rankingAllowed: false, reason: 'SOURCE_MISSING' },
    valuationPolicy: { minTurnover: MIN_TURNOVER, maxTurnover: MAX_TURNOVER, foreignMinTurnover: FOREIGN_MIN_TURNOVER, maxMarketCap: MAX_MARKET_CAP, withheld: SHARE_BASIS_COLUMNS },
    formulas: FORMULAS,
    dict: { sectors: SECTORS, majorGroups: MAJOR_GROUPS, divisions: DIVISIONS, formations: FORMATION_LABELS, themes: themeTitles },
    coverage, columns: COLUMNS, cols
  };
}

/** Spaltenauszug: dasselbe Artefakt (gleiches Schema, gleiche Zeilen und Reihenfolge) nur mit den genannten Spalten. */
export function universeSubset(data, columns, name) {
  const keep = data.columns.filter((c) => columns.includes(c));
  if (!keep.includes('s')) throw new Error('UNIVERSE_SUBSET_WITHOUT_S');
  const cols = {};
  for (const c of keep) cols[c] = data.cols[c];
  return { ...data, subset: name, columns: keep, cols };
}

/** Das Artefakt ohne Spalten - Inhalt der Kopfdatei universe-<id>.meta.json. */
export function universeMeta(data) {
  const { cols, ...meta } = data;
  void cols;
  return meta;
}

export async function writeUniverse({ root = process.cwd(), out, log = console.log } = {}) {
  const data = await buildUniverse({ root, log });
  const target = resolve(out || join(root, 'screener/data'));
  await mkdir(target, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(data));
  await writeFile(join(target, 'universe-' + UNIVERSE + '.json'), bytes);
  // Kopfdatei fuer den ersten Bildaufbau der Startansicht: dasselbe Artefakt
  // ohne `cols`, also dieselben Metadaten (Anzahl, Datenstand, Quellen) in
  // wenigen KB. Die Oberflaeche laedt das ganze Universum trotzdem sofort.
  const meta = Buffer.from(JSON.stringify(universeMeta(data)));
  await writeFile(join(target, 'universe-' + UNIVERSE + '.meta.json'), meta);
  // Spaltenauszug fuer /fundamental/ (Ladezeit 17.12.2026): dasselbe Artefakt mit den Spalten, die Fundamental liest
  // (fundamental/engine/catalog.js#UNIVERSE_COLUMNS), ~0,5 statt ~1,4 MB uebers Netz.
  const slim = Buffer.from(JSON.stringify(universeSubset(data, Catalog.UNIVERSE_COLUMNS, 'fundamental')));
  await writeFile(join(target, 'universe-' + UNIVERSE + '.fundamental.json'), slim);
  log(`geschrieben: ${join(target, 'universe-' + UNIVERSE + '.json')} (${(bytes.length / 1048576).toFixed(2)} MiB) + .meta.json (${(meta.length / 1024).toFixed(1)} KiB) + .fundamental.json (${(slim.length / 1048576).toFixed(2)} MiB)`);
  return { count: data.count, bytes: bytes.length, metaBytes: meta.length, fundamentalBytes: slim.length, asOf: data.asOf };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3);
  await writeUniverse({ root: arg('root') || process.cwd(), out: arg('out') });
}
