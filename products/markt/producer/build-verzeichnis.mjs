#!/usr/bin/env node
// Aktienverzeichnis der Seite „Aktien“ (/markt/, Owner 01.01.2027): alle US- und Europa-Aktien mit kurzem Namen, Themen, Branche,
// Land, Index, Schlusskurs und Tagesveraenderung, sortiert nach Wichtigkeit. Entsteht bei der Veroeffentlichung aus den beiden
// Screener-Universen derselben Auslieferung (scripts/vu2/build-release.mjs); nichts davon wird committet, kein Anbieterabruf.
// Wichtigkeit ist eine reine Sortierung nach Groesse, Handel und Indexzugehoerigkeit, keine Bewertung der Aktie:
//   USA:    0,6*log10(Boersenwert in Euro) + 0,4*(log10(Tagesumsatz)+1,9), Dow-Mitglied +0,12
//   Europa: log10(Boersenwert in Euro), DAX +0,55, Euro Stoxx 50 +0,2, sonst -0,1 (Tagesumsatz liegt fuer Europa nicht vor)
// Aufruf: node products/markt/producer/build-verzeichnis.mjs --us=<universe-US_REAL.json> --europe=<universe-EUROPE.json> --out=<ordner>
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { NAMES, LEGAL, NOT_TWINS } from './namen.mjs';
const require = createRequire(import.meta.url);
const Identity = require('../../../core/identity.js');
const Reihen = require('../../../discover/engines/reihen.js');

export const SCHEMA = 'vu-aktien-verzeichnis-1';
/* Spalten einer Zeile; k = Adresse auf /aktie/ (US: Kuerzel, Europa: securityId), z = 1: Zweitnotiz, nur ueber die Suche. */
export const FIELDS = ['k', 't', 'n', 'co', 'sec', 'ix', 'th', 'p', 'd', 'm', 'i', 'z'];
const num = (v) => typeof v === 'number' && Number.isFinite(v), sig = (v, n) => (num(v) ? Number(v.toPrecision(n)) : null);

export function shortName(ticker, name, europe) {
  if (NAMES[ticker]) return NAMES[ticker];
  let n = String(name || ticker).replace(/ Class [A-Z]$/, '').replace(/^"|"$/g, '');
  n = n.replace(/\([^)]*\)/g, ' ').replace(/`/g, '’');
  n = europe ? n.replace(LEGAL, ' ') : n.replace(/\s+(?:Inc\b.*|Public Ltd|Corp New|Corporation Ltd|L P|& Co(?:s|mpany)?)\s*$/, '').replace(/\s+(?:Group |Technology Group )?Holdings?$/, '');
  n = n.replace(/\s+/g, ' ').replace(/^[\s,.&-]+|[\s,.&-]+$/g, '');
  if (europe) n = n.replace(/^Koninklijke /, '').replace(/\s+(?:Group|Holdings?)$/i, '');
  if (europe && n === n.toUpperCase() && n.length > 4) n = n.toLowerCase().replace(/(^|[\s\-&.(’'])(\p{L})/gu, (_, a, b) => a + b.toUpperCase()).replace(/’S\b|'S\b/g, '’s');
  return n.slice(0, 44) || ticker;
}
export function importance(a) {
  if (a.europe) return num(a.mcap) && a.mcap > 0 ? Math.log10(a.mcap) + (a.ix.includes('DAX') ? 0.55 : a.ix.some((x) => /STOXX50/.test(String(x).toUpperCase().replace(/[^A-Z0-9]/g, ''))) ? 0.2 : -0.1) : 0;
  if (!(a.turnover > 0)) return num(a.mcap) && a.mcap > 0 ? 0.6 * Math.log10(a.mcap) : 0;
  const t = Math.log10(a.turnover) + 1.9, base = a.mcap > 0 ? Math.log10(a.mcap) : t;
  return 0.6 * base + 0.4 * t + (a.ix.includes('DJIA') ? 0.12 : 0);
}
/** Gleiche Firma an zwei Boersen: Vergleichsschluessel aus dem kurzen Namen. */
const twinKey = (n) => n.replace(LEGAL, ' ').toLowerCase().replace(/\b(holdings?|group|se|nv|ag|plc|adr|sa)\b/g, '').replace(/[^\p{L}\d]/gu, '');

export function build({ us, europe, strategies = [] }) {
  if (us.schema !== 'vu-screener-universe-1.0.0' || europe.schema !== 'vu-screener-europe-1') throw new Error('UNIVERSE_SCHEMA_INVALID');
  const fx = europe.currency?.compare?.perUnit?.EUR;
  if (!(fx > 0)) throw new Error('EURUSD_MISSING');
  const c = us.cols, list = [];
  c.s.forEach((s, i) => list.push({ k: s, t: s, n: shortName(s, c.n[i], false), co: c.co[i] || 'US', sec: c.sec[i] || null, ix: c.idx[i] || [], th: c.th[i] || [], p: c.price[i], d: num(c.chg1d[i]) ? c.chg1d[i] * 100 : null,
    mcap: num(c.mcap[i]) ? c.mcap[i] / fx : null, turnover: c.dollarVol[i], i: null }));
  for (const r of europe.rows) list.push({ europe: true, k: r.securityId, t: r.ticker, n: shortName(r.ticker, r.name, true), co: r.country || null, sec: r.sector || null, ix: r.indexes || [], th: r.themes || [], p: r.price, d: num(r.r1d) ? r.r1d : null,
    mcap: r.fund && num(r.fund.mcap) ? r.fund.mcap : null, i: r.isin || null });
  for (const a of list) a.w = importance(a);
  list.sort((a, b) => b.w - a.w || (a.k < b.k ? -1 : 1));
  /* Je Firma eine Zeile: Die Heimatboerse geht vor der US-Notierung (Novo Nordisk in Kopenhagen vor dem ADR), sonst die wichtigere.
     Die Zeile steht an der besten Stelle der Gruppe; die uebrigen Notierungen findet nur die Suche. */
  const groups = new Map();
  for (const a of list) { const key = NOT_TWINS.includes(a.t) ? a.k : twinKey(a.n); (groups.get(key) || groups.set(key, []).get(key)).push(a); }
  for (const g of groups.values()) { const main = g.find((a) => a.europe) || g[0]; g.forEach((a) => { a.z = a === main ? 0 : 1; }); main.w = g[0].w; if (g.length > 1 && !main.mcap) main.mcap = g.find((a) => a.mcap)?.mcap || null; }
  for (const a of list) if (a.t === 'GOOG') a.z = 1;
  list.sort((a, b) => b.w - a.w || a.z - b.z || (a.k < b.k ? -1 : 1));
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
  const rows = list.filter((a) => num(a.p) && a.p > 0).map((a) => [a.k, a.t, a.n, a.co, a.sec, a.ix, a.th, sig(a.p, 6), num(a.d) ? Math.round(a.d * 100) / 100 : null, a.mcap ? sig(a.mcap / 1e9, 4) : null, a.i, a.z]);
  return { schema: SCHEMA, asOf: { us: date(us.asOf), europe: date(europe.asOf) }, count: rows.filter((r) => !r[11]).length, fields: FIELDS, strategies, rows };
}

/** Strategien der Discover-Startseite fuer die Suche: nur Reihen mit Treffern, Themen laufen ueber die Themenliste. */
export async function strategies(root) {
  const path = join(root, 'discover/data/meta.json');
  if (!existsSync(path)) return [];
  const meta = JSON.parse(await readFile(path, 'utf8')), u = (meta.rows || []).find((r) => r.universeId === 'US_REAL');
  return (u ? u.rows : []).filter((r) => r.returned > 0 && !/^thema-/.test(r.rowId)).map((r) => [r.rowId, Reihen.title(r.rowId, r.title)]);
}
export async function writeVerzeichnis({ root = process.cwd(), us, europe, out, log = console.log }) {
  const read = async (p) => JSON.parse(await readFile(p, 'utf8'));
  const data = build({ us: await read(us), europe: await read(europe), strategies: await strategies(root) });
  for (const r of data.rows) if (!r[0].startsWith('ref_') && !Identity.securityIdForTicker(r[0])) throw new Error('IDENTITY_MISSING:' + r[0]);
  await mkdir(out, { recursive: true });
  const bytes = Buffer.from(JSON.stringify(data));
  await writeFile(join(out, 'aktien.json'), bytes);
  log(`geschrieben: ${join(out, 'aktien.json')} (${data.count} Aktien, ${data.rows.length} Notierungen, ${(bytes.length / 1024).toFixed(0)} KiB)`);
  return { count: data.count, rows: data.rows.length, bytes: bytes.length, asOf: data.asOf };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3), root = arg('root') || process.cwd();
  console.log(JSON.stringify(await writeVerzeichnis({ root, us: arg('us') || join(root, 'screener/data/universe-US_REAL.json'), europe: arg('europe') || join(root, 'screener/data/universe-EUROPE.json'), out: resolve(arg('out') || join(root, 'markt/data')) })));
}
