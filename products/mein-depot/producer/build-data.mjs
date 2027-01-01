// Mein Depot (/mein-depot/): baut aus vorhandenen Artefakten EINE Datei (data.json), die die Seite vorab lädt. Alles Weitere
// rechnet der Browser. Es gibt bewusst keine Datei je Aktie: ein Einzelabruf würde verraten, was jemand besitzt.
// Keine neue Kurswahrheit: die Bewegung ist letzter zu vorletztem Punkt der veröffentlichten Tagesreihe (wie mein-dashboard/today.js).
//   node products/mein-depot/producer/build-data.mjs --out=/tmp/mein-depot [--ucits=<ordner vorsorge/data/ucits>]
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SCHEMA = 'vu-mein-depot-1';
export const TOP = 25; // Positionen je ETF; der Rest wird als „nicht einzeln gezeigt“ ausgewiesen
const HEBEL = /\b-?[2-5]x\b|leverag|hebel|\bshort\b(?!.*(dur|term|bond|matur))|inverse/i;
const json = (p) => JSON.parse(readFileSync(p, 'utf8'));
const day = (d) => String(d || '').slice(0, 10) || null;
const r2 = (v) => Math.round(v * 100) / 100;

/** Zahlen zur Tagesreihe: Tagesbewegung, ein Monat (21 Handelstage), Abstand zum Jahreshoch (alles in %),
 *  seit = Handelstage seit der letzten mindestens so starken Bewegung in dieselbe Richtung. */
export function bewegung(points) {
  const p = (points || []).filter((x) => x && Number.isFinite(x[1]) && x[1] > 0);
  if (p.length < 2) return null;
  const n = p.length - 1, c = (i) => p[i][1] / p[i - 1][1] - 1, chg = c(n);
  let seit = 0;
  if (chg !== 0) for (let i = n - 1; i > 0; i--) { seit++; if (chg > 0 ? c(i) >= chg : c(i) <= chg) break; if (i === 1) seit = n; }
  const jahr = p.slice(-252).map((x) => x[1]);
  return { d: day(p[n][0]), chg: r2(chg * 100), m1: n >= 21 ? r2((p[n][1] / p[n - 21][1] - 1) * 100) : null, hoch: r2((p[n][1] / Math.max(...jahr) - 1) * 100), seit };
}

export function buildData({ root = ROOT, ucits = join(root, 'vorsorge/data/ucits'), fondsPath = join(root, 'products/mein-depot/producer/fonds.json') } = {}) {
  const { securityIdForTicker } = createRequire(import.meta.url)(join(root, 'core/identity.js'));
  const logos = existsSync(join(root, 'discover/logos/index.json')) ? json(join(root, 'discover/logos/index.json')).files || {} : {};
  const aktien = [], byTicker = new Map(), bySec = new Map();
  for (const e of json(join(root, 'discover/data/search/GLOBAL.json')).entries) {
    const eu = e.region === 'EUROPE';
    const f = eu ? join(root, 'discover/data/europe/series', e.securityId + '.json') : join(root, 'quant/data/market/discover-series', securityIdForTicker(e.ticker) + '.json');
    const b = existsSync(f) ? bewegung(json(f).points) : null, i = aktien.length;
    // [Kürzel, Name, ISIN, Datum, Tag %, Monat %, Abstand Jahreshoch %, seit, Logo 0/1, Seite]
    aktien.push([e.ticker, e.n, e.isin || null, b && b.d, b && b.chg, b && b.m1, b && b.hoch, b && b.seit, logos[e.logoKey || e.ticker] ? 1 : 0, '/discover/' + e.href]);
    if (!eu) byTicker.set(e.ticker, i);
    bySec.set(e.securityId, i);
  }
  const liste = json(join(ucits, 'liste.json')), F = Object.fromEntries(liste.fields.map((f, i) => [f, i])), det = {};
  for (const f of readdirSync(join(ucits, 'd'))) if (f.endsWith('.json')) Object.assign(det, json(join(ucits, 'd', f)));
  const namen = [], nameIdx = new Map(), etfs = [];
  const ref = (h) => {
    const sec = h[5] && /ref_[A-Za-z0-9_]+$/.exec(h[5]);
    if (sec && bySec.has(sec[0])) return bySec.get(sec[0]);
    if (h[2] && byTicker.has(h[2])) return byTicker.get(h[2]);
    const n = String(h[0] || '').trim(); // unbekannte Position: negativer Verweis in die Namensliste
    if (!nameIdx.has(n)) { nameIdx.set(n, namen.length); namen.push(n); }
    return -1 - nameIdx.get(n);
  };
  for (const r of liste.rows) {
    if (r[F.us] || !(r[F.tr] || r[F.sc] || r[F.xe] || r[F.tg])) continue;
    const d = det[r[F.i]] || {}, q = d.hsrc && det[d.hsrc] ? det[d.hsrc] : d;
    // Ersatz: null eigene Liste · "klasse" andere Anteilsklasse · sonst Ersatzliste. Optionen/Hebel („basis“) bekommen keine Durchsicht.
    const h = d.hart === 'basis' || HEBEL.test(r[F.n]) ? [] : (q.h || []).filter((x) => x[1] > 0).slice(0, TOP).map((x) => [ref(x), x[1]]);
    const p = d.perf && d.perf['1T'];
    etfs.push([r[F.i], r[F.wkn], r[F.n], r[F.t], p ? day(d.pstand) : null, p ? p.prozent : null, r[F.v], r[F.ix], r[F.kl], h.flat(), d.hart || null, day(q.hstand), r[F.ev] || null, Number(String(r[F.au] || '').slice(0, 4)) || null]);
  }
  const fonds = existsSync(fondsPath) ? json(fondsPath).fonds : [];
  const stand = aktien.map((a) => a[3]).filter(Boolean).sort().pop() || null;
  return { schema: SCHEMA, stand, etfStand: day(liste.generatedAt), aktien, namen, etfs, fonds };
}

/** Logos der 400 Aktien mit dem größten Gewicht in den ETFs, als ein Paket (base64). Der Rest zeigt sein Kürzel. */
export function buildLogos(data, { root = ROOT, max = 400 } = {}) {
  const g = new Map(), out = {};
  for (const e of data.etfs) for (let i = 0, k = Math.log(1 + (e[6] || 0)); i < e[9].length; i += 2) if (e[9][i] >= 0) g.set(e[9][i], (g.get(e[9][i]) || 0) + k * e[9][i + 1]);
  for (const [i] of [...g].sort((a, b) => b[1] - a[1] || a[0] - b[0])) {
    const t = data.aktien[i][0], f = join(root, 'discover/logos/files', t + '.png');
    if (Object.keys(out).length >= max) break;
    if (data.aktien[i][8] && existsSync(f)) out[t] = readFileSync(f).toString('base64');
  }
  return out;
}

export async function writeData({ root = ROOT, out, ucits }) {
  const data = buildData({ root, ...(ucits ? { ucits } : {}) });
  if (data.aktien.length < 1000 || data.etfs.length < 1000) throw Error('MEIN_DEPOT_DATA_TOO_SMALL');
  mkdirSync(out, { recursive: true });
  const text = JSON.stringify(data);
  const logos = buildLogos(data, { root });
  writeFileSync(join(out, 'data.json'), text);
  writeFileSync(join(out, 'logos.json'), JSON.stringify(logos));
  return { state: 'OK', stand: data.stand, aktien: data.aktien.length, etfs: data.etfs.length, fonds: data.fonds.length, logos: Object.keys(logos).length, bytes: Buffer.byteLength(text) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const arg = (k) => (process.argv.find((a) => a.startsWith(`--${k}=`)) || '').slice(k.length + 3);
  if (!arg('out')) { console.error('--out=<ordner> fehlt'); process.exit(1); }
  console.log(JSON.stringify(await writeData({ out: resolve(arg('out')), ucits: arg('ucits') ? resolve(arg('ucits')) : undefined })));
}
