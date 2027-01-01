// Fundamentalspalten der europaeischen Screener-Zeilen (Owner 20.12.2026: „Die gesamte Infrastruktur steht ja schon.
// Man muss das ja jetzt einfach nur in die Hülle reingeben.“).
//
// Quelle: die committeten Anzeige-Projektionen discover/data/europe/fundamentals/<securityId>.json (Fiscal.ai,
// normalisiert ueber discover/engines/fiscal-fundamentals.js + fundamental-projection.js; keine Rohdaten, kein Abruf).
// Betraege und Bewertung in Euro ueber core/europe-fundamentals.js (zentraler FX-Layer, EZB-Referenzkurse).
// Rechnung je Spalte: dieselbe Funktion wie fuer US-Aktien (build-universe.mjs#fundamentalValues, #catalogColumns),
// damit jede Spalte in beiden Regionen dieselbe Bedeutung hat. Abweichungen (dokumentiert in screener/engine/fields.js
// und docs/VU_DISCOVER_ARCHITECTURE.md):
//   - Betraege (Boersenwert, Umsatz, Kasse, Schulden, FCF, EPS) in Euro statt US-Dollar.
//   - Verhaeltnisse (Wachstum, Margen, Renditen) wie berichtet, in der Berichtswaehrung.
//   - Kennzahlen aus dem Fundamental-Katalog (Piotroski, Dividendenwachstum, Dividendenjahre) brauchen Vorjahreswerte aller
//     Bilanzposten; die Projektion fuehrt sie nur fuer Umsatz, Gewinn, Cashflow, EPS, Kasse, Schulden und Aktien. Was
//     sich daraus nicht rechnen laesst, bleibt leer (NOT_REPORTED), statt geschaetzt zu werden.
//   - Banken, Versicherer, Kapitalmarkt (Fiscal-Vorlage Financials, Insurance, Capital Markets): EV-Kennzahlen leer wie
//     FIN_NA bei US-Banken (SIC).
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { fundamentalValues, catalogColumns, FIN_NA_COLUMNS } from './build-universe.mjs';

const require = createRequire(import.meta.url);
const EuropeFundamentals = require('../../../core/europe-fundamentals.js');
const Catalog = require('../../../fundamental/engine/catalog.js');

/** Spalten (Namen wie im US-Universum, plus divYld = Dividendenrendite), in dieser Reihenfolge im Objekt `fund` je Zeile. */
export const FUND_COLUMNS = ['mcap', 'ev', 'revGrowth', 'revCagr3', 'revCagr10', 'epsGrowth', 'epsCagr3', 'niGrowthTtm', 'fcfGrowth', 'marginExp3y',
  'grossMargin', 'opMargin', 'netMargin', 'fcfMargin', 'roe', 'roa', 'roic', 'cashConversion', 'curRatio', 'intCov', 'altZ', 'pioF', 'divGr', 'divYrs',
  'payout', 'debtToEquity', 'netDebtEbitda', 'cash', 'totalDebt', 'netCash', 'revenue', 'fcf', 'eps', 'pe', 'peg', 'ps', 'pb', 'evSales', 'evEbitda',
  'pFcf', 'fcfYield', 'divYld'];
const FIN_TEMPLATES = new Set(['Financials', 'Insurance', 'Capital Markets']);
const FIN_CATALOG_COLUMNS = ['curRatio', 'intCov', 'altZ', 'pioF', 'payout'];
const HISTORY_COLUMNS = ['pioF', 'divGr', 'divYrs'];
function round(v) { return typeof v === 'number' && Number.isFinite(v) ? Number(v.toPrecision(5)) : null; }

/**
 * Fundamentalwerte einer Zeile aus Projektion p, Kurs in Euro (price, asOf) und Umrechner conv.
 * Rueckgabe { fund: {spalte: wert}, reasons: {spalte: grund}, reportingCurrency, converted } oder null ohne Geschaeftszahlen.
 */
export function rowFundamentals(p, quote, conv) {
  if (!p || p.schema !== EuropeFundamentals.SCHEMA || !p.fundamentals || p.fundamentals.available !== true) return null;
  const e = EuropeFundamentals.toEur(p, conv);
  const f = e.projection.fundamentals;
  const v = EuropeFundamentals.valuation(p, e.projection, quote);
  /* Bewertung in Euro (core/europe-fundamentals.js#valuation) an die Stelle der Projektionswerte: dieselben Felder
     f_pe/f_ps/f_fcfYield, die der US-Bau aus Discover liest. */
  const m = { ...(p.metrics || {}), f_pe: v.pe ?? null, f_ps: v.ps ?? null, f_fcfYield: v.fcfYield ?? null };
  const fv = fundamentalValues(f, m, p.geschaeftszahlen, v.marketCap ?? null);
  const cat = catalogColumns(Catalog.fromDiscover({ fundamentals: f }));
  const fund = { ...fv.values, ...cat.values, divYld: v.dividendYield ?? null };
  const reasons = { ...v.reasons };
  /* Reihen ueber viele Jahre je Bilanzposten fehlen in der Projektion: keine Dividendenjahre und kein Dividendenwachstum
     (der Katalog zaehlte sonst 0 Jahre statt „nicht berichtet“). */
  for (const c of HISTORY_COLUMNS) fund[c] = null;
  /* Banken, Versicherer, Kapitalmarkt: wie FIN_NA (US: SIC) und die notFin-Kennzahlen des Katalogs. */
  if (FIN_TEMPLATES.has(p.fetch?.reportingTemplate)) for (const c of [...FIN_NA_COLUMNS, ...FIN_CATALOG_COLUMNS]) { fund[c] = null; reasons[c] = 'FIN_NA'; }
  const out = {};
  for (const c of FUND_COLUMNS) out[c] = round(fund[c]);
  const why = {};
  const COL_OF = { dividendYield: 'divYld', marketCap: 'mcap' };
  for (const [k0, r] of Object.entries(reasons)) { const k = COL_OF[k0] || k0; if (r && Object.hasOwn(out, k) && out[k] === null) why[k] = r; }
  return { fund: out, reasons: why, reportingCurrency: e.reportingCurrency, converted: e.converted };
}

/**
 * Haengt `fund` (und `fundReasons`, `reportingCurrency`, `fundamentalsAsOf`) an die Europa-Zeilen. Nur Zeilen in Euro
 * (Kurs umgerechnet oder Euro-Notierung) bekommen Bewertungen; ohne Euro-Kurs bleibt die Bewertung leer (NO_EUR_PRICE).
 * Rueckgabe: Abdeckung je Spalte und Zaehler fuer das Artefakt.
 */
export async function attachFundamentals(rows, { root, fx }) {
  const dir = join(root, 'discover/data/europe/fundamentals');
  const conv = EuropeFundamentals.converter(fx);
  let withData = 0, convertedFromOther = 0;
  const byCurrency = {};
  for (const r of rows) {
    const path = join(dir, r.securityId + '.json');
    if (!existsSync(path)) continue;
    let p;
    try { p = JSON.parse(await readFile(path, 'utf8')); } catch { continue; }
    if (p.securityId !== r.securityId) continue;
    const res = rowFundamentals(p, r.currency === 'EUR' ? { price: r.price, date: r.asOf } : null, conv);
    if (!res) continue;
    if (r.currency !== 'EUR') res.reasons.pe = res.reasons.pe || 'NO_EUR_PRICE';
    r.fund = res.fund;
    if (Object.keys(res.reasons).length) r.fundReasons = res.reasons;
    r.reportingCurrency = res.reportingCurrency;
    r.fundamentalsAsOf = p.asOf || null;
    withData++;
    if (res.converted) convertedFromOther++;
    byCurrency[res.reportingCurrency] = (byCurrency[res.reportingCurrency] || 0) + 1;
  }
  const coverage = Object.fromEntries(FUND_COLUMNS.map((c) => [c, rows.filter((r) => r.fund && r.fund[c] !== null).length]));
  return { withData, convertedFromOther, reportingCurrencies: byCurrency, coverage, columns: FUND_COLUMNS,
    source: 'Unternehmensberichte über discover/data/europe/fundamentals (Anzeige-Projektion, fiscal-fundamentals-1.1.0); Beträge in Euro (core/europe-fundamentals.js, EZB-Referenzkurse)' };
}
