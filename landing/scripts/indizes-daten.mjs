// Ratgeber „Was steckt drin?“: friert die Zusammensetzung großer Indizes ein, gemessen an je einem ETF, der den Index
// nachbildet (Pflichtmeldung SEC Form N-PORT, öffentlicher Teil, aus vorsorge/data/holdings). Schreibt
// landing/ratgeber-inhalt/indizes.json; die Seiten zeigen immer diesen Stand mit Datum.
//   node landing/scripts/indizes-daten.mjs [--out DATEI]
import {readFileSync, writeFileSync, readdirSync, existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';

const landing = fileURLToPath(new URL('../', import.meta.url));
const repo = resolve(landing, '..');

// Index → ETF, der ihn nachbildet (Kürzel an der US-Börse). Reihenfolge = Reihenfolge im Ratgeber.
export const INDIZES = [
  ['msci-world', 'URTH'], ['sp-500', 'IVV'], ['nasdaq-100', 'QQQ'], ['msci-acwi', 'ACWI'], ['msci-emerging-markets', 'EEM'],
  ['dax', 'DAX'], ['euro-stoxx-50', 'FEZ'], ['russell-2000', 'IWM'], ['msci-india', 'INDA'], ['msci-china', 'MCHI'],
];

// Lesbare Firmennamen: Großschreibung der Meldungen glätten, Rechtsformen am Ende kürzen.
// Bekannte Namen, die sich aus der Meldung nicht sauber ableiten lassen.
const NAMEN = {
  'Muenchener Rueckversicherungs-Gesellschaft in Muenchen': 'Münchener Rück', 'Muenchener Rueckversicherungs-Gesellschaft AG in Muenchen': 'Münchener Rück',
  'Deutsche Boerse': 'Deutsche Börse', 'Taiwan Semiconductor Manufacturing': 'TSMC', 'Hdfc Bank': 'HDFC Bank', 'Icici Bank': 'ICICI Bank',
  'Byd': 'BYD', 'Netease': 'NetEase', 'Eli Lilly & Company': 'Eli Lilly', 'Eli Lilly and': 'Eli Lilly', 'Mahindra and Mahindra': 'Mahindra & Mahindra',
  'Larsen and Toubro': 'Larsen & Toubro', 'LVMH Moet Hennessy Louis Vuitton': 'LVMH', 'Ping An Insurance (Group) of China': 'Ping An Insurance',
  'Hon Hai Precision Industry': 'Hon Hai (Foxconn)', 'JPMorgan Chase & Company': 'JPMorgan Chase', 'Ping An Insurance (Group) Company of China': 'Ping An Insurance', 'Jd.Com': 'JD.com', 'Basf': 'BASF', 'E.On': 'E.ON', 'Ntpc': 'NTPC', 'Ping An Insurance Company of China': 'Ping An Insurance', 'The Saudi National Bank SJSC': 'Saudi National Bank', 'Saudi Telecom Company SJSC': 'Saudi Telecom', 'Petroleo Brasileiro S.A. (Petrobras)': 'Petrobras', 'Core Scientific Inc': 'Core Scientific', 'Garrett Motion Inc': 'Garrett Motion', 'Merck &': 'Merck & Co.', 'Merck': 'Merck', 'Merck KGaA': 'Merck KGaA', "The People's Insurance Company of China": "People's Insurance (PICC)", 'Samsung Electro-Mechanics Co.,ltd': 'Samsung Electro-Mechanics', 'Banco Bilbao Vizcaya Argentaria': 'BBVA', 'JPMorgan Chase &': 'JPMorgan Chase', 'Meta Platforms': 'Meta',
  'Advanced Micro Devices': 'AMD', 'Micron Technology': 'Micron', 'Berkshire Hathaway': 'Berkshire Hathaway', 'Alibaba Group': 'Alibaba',
  'PDD': 'PDD (Temu)', 'Bayerische Motoren Werke': 'BMW', 'Mercedes-Benz Group': 'Mercedes-Benz', 'Rheinmetall': 'Rheinmetall',
};
const KLEIN = new Set(['and', 'of', 'the', 'de', 'la', 'du', 'des', 'der', 'und', 'y', 'e']);
export function firmenname(n) {
  let s = String(n || '').trim().replace(/\s+/g, ' ');
  if (s === s.toUpperCase()) s = s.toLowerCase().replace(/(^|[\s\-\/(&.])([a-zà-ÿ])/g, (m, a, b) => a + b.toUpperCase()).replace(/\b(\w+)\b/g, (w, x, i) => (i && KLEIN.has(w.toLowerCase()) ? w.toLowerCase() : w));
  s = s.replace(/,?\s+(Incorporated|Inc\.?|Corporation|Corp\.?|Company|Co\.,? Ltd\.?|Co\.|Ltd\.?|Limited|PLC|plc|N\.?V\.?|S\.?A\.?|SpA|S\.p\.A\.|AB|ASA|A\/S|Oyj|Holdings?)$/i, '')
    .replace(/,?\s+(Incorporated|Inc\.?|Corporation|Corp\.?|Co\.,? Ltd\.?|Ltd\.?|Limited|Holdings?)$/i, '')
    .replace(/ Aktiengesellschaft\.?$/i, '').replace(/ Aktiengesellschaft in Muenchen$/i, ' in Muenchen').replace(/ Class [A-C]$/i, '').replace(/,?\s+(AG|SE|SA|S\.A\.|NV|N\.V\.|Group|Company|Co)$/i, '').replace(/,?\s+(&|and)$/i, '').replace(/[,\s.]+$/, '');
  s = s.replace(/\bAg\b/g, 'AG').replace(/\bSe\b/g, 'SE').replace(/\bAsml\b/g, 'ASML').replace(/\bSap\b/g, 'SAP').replace(/\bNvidia\b/g, 'NVIDIA').replace(/\bAmd\b/g, 'AMD');
  // Reste der Meldungen: Rechtsformen in der Mitte, „ - New“, Gruppen-Klammern, Großbuchstaben-Wörter.
  s = s.replace(/\s+-\s+New$/i, '').replace(/,?\s+S\.A\.B\. de C\.V\.?$/i, '').replace(/\s+Co\.,\s*ltd\.?$/i, '').replace(/\s+(Ltd|Incorporation)\.?$/i, '')
    .replace(/\s+(SE|AG)\s*&\s*Co\.\s*KGaA$/i, '').replace(/ Kommanditgesellschaft auf Aktien$/i, ' KGaA').replace(/\s*\(Group\)/g, '')
    .replace(/\b([A-ZÄÖÜ]{5,})\b/g, (w) => (GROSS.has(w) ? w : w[0] + w.slice(1).toLowerCase()));
  return NAMEN[s] || s;
}
const GROSS = new Set(['NVIDIA', 'NAVER', 'CITIC', 'ASML', 'KGaA']);
const KEINE_AKTIE = /Cash Funds?|TREASURY|Treasury Bill|FUTURE|Money Market|Liquidity/i;

function etfDatei(symbol) {
  const dir = resolve(repo, 'vorsorge/data/holdings');
  for (const f of readdirSync(dir)) {
    if (!f.endsWith('.json')) continue;
    const h = JSON.parse(readFileSync(resolve(dir, f), 'utf8'));
    if ((h.listings || []).some((l) => l.symbol === symbol)) return h;
  }
  throw new Error(`Keine Bestandsliste für ${symbol}`);
}

// Kurzer, in der App gebräuchlicher Name, wenn die Aktie in der Datenbank steht (sonst der geglättete Meldungsname).
function appName(ticker) {
  const f = ticker && resolve(repo, `discover/data/stocks/US_REAL/${ticker}.json`);
  if (!f || !existsSync(f)) return null;
  const n = JSON.parse(readFileSync(f, 'utf8')).companyName;
  if (!n) return null;
  const k = n.replace(/ Class [A-C]$/, '').replace(/\.com$/, '').replace(/,? (Inc|Corp|Co)\.?$/, '');
  return firmenname(NAMEN[k] || k);
}

export function auszug(id, h) {
  const r = (x, k = 4) => (x == null ? null : Math.round(x * 10 ** k) / 10 ** k);
  const f = h.rowFields || ['ticker', 'name', 'weight', 'country', 'sector'];
  const pos = h.holdings.map((row) => Object.fromEntries(f.map((k, i) => [k, row[i]])));
  const sek = (h.exposures.sectors || []).filter((s) => s.key !== 'UNASSIGNED');
  const sekAnteil = sek.reduce((a, s) => a + s.weight, 0);
  return {
    id, etf: {symbol: h.listings[0].symbol, name: h.seriesName, anbieter: h.registrant},
    stichtag: h.asOf, veroeffentlicht: h.publishedAt, quelle: h.sourceUrl, positionen: h.positions,
    konzentration: {top1: r(h.concentration.top1), top10: r(h.concentration.top10), top20: r(h.concentration.top20)},
    laender: (() => { const c = (h.exposures.countries || []).filter((x) => x.weight > 0), s = c.reduce((a, x) => a + x.weight, 0); return c.slice(0, 12).map((x) => [x.key, r(x.weight / s)]); })(),
    // Branchen nur, wenn genug Gewicht zugeordnet ist (sonst wäre das Bild schief).
    branchen: sekAnteil > 0.6 ? sek.slice(0, 11).map((s) => [s.key, r(s.weight)]) : null,
    // Veränderung zum vorigen Quartal: Wechsel in den Top 10 (nur Aktien) und große Verschiebungen der Branchen.
    aenderungen: {von: h.changes?.from || null, bis: h.changes?.to || null, liste: (h.changes?.events || [])
      .filter(([art, , name, alt, neu]) => (/TOP_10$/.test(art) && !KEINE_AKTIE.test(name)) || (art === 'SECTOR_WEIGHT_CHANGED' && name !== 'UNASSIGNED' && neu <= 1))
      .map(([art, , name, alt, neu]) => (art === 'SECTOR_WEIGHT_CHANGED' ? ['branche', name, r(alt), r(neu)] : [art.startsWith('ENTERED') ? 'rein' : 'raus', firmenname(name)])).slice(0, 8)},
    top: (() => {
      const m = new Map();
      for (const p of pos) {
        if ((p.assetType && p.assetType !== 'EQUITY') || KEINE_AKTIE.test(p.name)) continue;
        const n = appName(p.ticker) || firmenname(p.name), x = m.get(n);
        if (x) x[1] += p.weight; else m.set(n, [n, p.weight, p.country || null, p.sector || null, p.ticker || null]);
      }
      return [...m.values()].sort((a, b) => b[1] - a[1]).map((x) => [x[0], r(x[1], 5), x[2], x[3], x[4]]);
    })(),
  };
}

export function bauen(erzeugt = new Date().toISOString().slice(0, 10)) {
  return {schema: 'vu-ratgeber-indizes-1', erzeugt, quelle: 'SEC Form N-PORT (öffentlicher Teil), über vorsorge/data/holdings', indizes: INDIZES.map(([id, sym]) => auszug(id, etfDatei(sym)))};
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = process.argv.includes('--out') ? resolve(process.argv[process.argv.indexOf('--out') + 1]) : resolve(landing, 'ratgeber-inhalt/indizes.json');
  const {indizes} = bauen();
  writeFileSync(out, JSON.stringify(bauen(), null, 1) + '\n');
  for (const i of indizes) console.log(`${i.id.padEnd(22)} ${i.etf.symbol.padEnd(5)} Stichtag ${i.stichtag}, ${i.positionen} Positionen, Top 10 ${(i.konzentration.top10 * 100).toFixed(1)} %, ${i.top[0][0]}`);
}
