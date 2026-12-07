// Reports (/reports/): Vertrag des Moduls.
//   RP-1  Erzeuger: Schema, eigene Rechnung nur in Grenzen, Kurse nur als Form, nichts erfunden
//   RP-2  Rechenkern: Rezept filtert und sortiert, Link trägt das Rezept, Watchlist ist die gemeinsame Liste im Gerät
//   RP-3  Seite: Rahmen, Reihenfolge der Skripte, PDF-Regeln nur in #pdf, Release-Bau schreibt den Datenstand
//   RP-5  PDF nur im Leser der App (Owner 07.12.2026): Vollbild, kein Drucken, kein Speichern als Datei, kein Teilen
//   RP-4  Wortwahl: keine Empfehlung, kein Kursziel, kein Signal
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildReportData, SCHEMA } from '../producer/build-data.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (p) => readFileSync(join(root, p), 'utf8');

const COLS = ['s', 'n', 'ex', 'sec', 'idx', 'was', 'price', 'chg1d', 'mcap', 'revGrowth', 'niGrowthTtm', 'grossMargin', 'opMargin', 'netMargin',
  'roic', 'debtToEquity', 'fcfYield', 'pe', 'ps', 'pb', 'evEbitda', 'perf1m', 'perf3m', 'perf6m', 'perfYtd', 'perf1y', 'dist52wH', 'newHigh',
  'rsi14', 'rsPct', 'fQuality', 'fGrowth', 'fMomentum', 'fValue', 'fProfitability', 'fRisk'];
function universe() {
  const rows = [
    { s: 'NVDA', n: 'NVIDIA', mcap: 3e12, price: 100, pe: 30, ps: 20, niGrowthTtm: 0.5, revGrowth: 0.4, perf1y: 0.2, idx: ['NDX', 'SP500'], netMargin: 0.5 },
    { s: 'AAPL', n: 'Apple', mcap: 2.9e12, price: 200, pe: 28, ps: 8, niGrowthTtm: 0.05, revGrowth: 0.03, perf1y: 0.1, idx: ['NDX', 'SP500', 'DJIA'], netMargin: 0.25 },
    { s: 'ZZZQ', n: 'Wendepunkt', mcap: 5e9, price: 10, pe: 12, ps: 2, niGrowthTtm: 8, revGrowth: 0.1, perf1y: 0.3, idx: [], netMargin: 0.02 },
    { s: 'TINY', n: 'Kleinstwert', mcap: 1e8, price: 1, pe: 5, ps: 1, niGrowthTtm: 0.1, revGrowth: 0.1, perf1y: 0.1, idx: [], netMargin: 0.1 },
    { s: 'NOPX', n: 'Ohne Kurs', mcap: 4e9, price: null, pe: 9, ps: 1, niGrowthTtm: 0.1, revGrowth: 0.1, perf1y: 0.1, idx: [], netMargin: 0.1 }
  ];
  const cols = {};
  for (const k of COLS) cols[k] = rows.map((r) => (k in r ? r[k] : null));
  return { schema: 'vu-screener-universe-1.0.0', asOf: '2026-12-04', fundamentalsAsOf: '2026-12-03', count: rows.length, cols, dict: { sectors: ['Technologie'] }, factorPublication: { compositeAllowed: false } };
}
const data = buildReportData({ root, uni: universe() });

test('RP-1 · Erzeuger: Schema, Mindestgröße, eigene Rechnung nur in Grenzen, Kurse nur als Form', () => {
  assert.equal(data.schema, SCHEMA);
  assert.deepEqual(data.cols.s, ['NVDA', 'AAPL', 'ZZZQ'], 'unter 300 Mio. $ und ohne Kurs bleibt draußen');
  assert.deepEqual(data.universe, { total: 5, shown: 3, minMcap: 3e8 });
  // KGV vor einem Jahr = KGV × (1 + Gewinnwachstum) / (1 + Kurs 1 Jahr); bei Wachstum über 300 % kein Wert
  assert.equal(data.cols.pe1y[0], Number((30 * 1.5 / 1.2).toPrecision(5)));
  assert.equal(data.cols.pe1y[2], null, 'Gewinnschwellen-Jahr ergibt keinen Zerrwert');
  assert.equal(data.cols.ps1y[1], Number((8 * 1.03 / 1.1).toPrecision(5)));
  assert.equal(data.spark.length, 3);
  for (const s of data.spark) assert.ok(s === null || /^[0-9a-zA-Z]{32}$/.test(s), 'Kursform: 32 Zeichen ohne Kursniveau oder kein Wert');
  assert.ok(data.themeIcons['kuenstliche-intelligenz'], 'Themen-Icons aus assets/theme-icons.svg');
  assert.equal(data.quantComposite.compositeAllowed, false, 'Freigabe des Quant-Gesamtwerts wird durchgereicht, nicht gesetzt');
});

function core(storage = {}) {
  const win = { VU_REPORT_DATA: JSON.parse(JSON.stringify(data)), addEventListener() {}, localStorage: { getItem: (k) => (k in storage ? storage[k] : null), setItem: (k, v) => { storage[k] = v; } } };
  const ctx = vm.createContext({ window: win, localStorage: win.localStorage, document: { querySelector: () => null }, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    escape, unescape, encodeURIComponent, decodeURIComponent, getComputedStyle: () => ({}), console });
  for (const f of ['quant/engines/fx/currency-registry.js', 'quant/engines/fx/money-format.js', 'reports/core.js']) vm.runInContext(read(f), ctx);
  return win.VUR;
}

test('RP-2 · Rechenkern: Rezept filtert und sortiert, Link trägt das Rezept, Watchlist aus dem Gerät', () => {
  const V = core({ 'vu-discover-watchlist-v1': JSON.stringify(['AAPL', 'FEHLT']) });
  const r = { t: 'Test', sub: '', b: 'NDX', f: [['netMargin', 'gte', 30]], c: ['pe'], s: ['pe', 1], n: 25, k: ['cover'] };
  const res = V.run(r);
  assert.equal(res.base, 2);
  assert.deepEqual(Array.from(res.all, (i) => V.C.s[i]), ['NVDA'], 'Nettomarge ab 30 %');
  assert.deepEqual(Array.from(V.run({ ...r, b: 'all', f: [] }).all, (i) => V.C.s[i]), ['ZZZQ', 'AAPL', 'NVDA'], 'aufsteigend nach KGV');
  assert.deepEqual(JSON.parse(JSON.stringify(V.dec(V.enc(r)))), r, 'Rezept übersteht den Link');
  assert.ok(V.enc(r).length < 300 && /^[A-Za-z0-9_-]+$/.test(V.enc(r)));
  assert.deepEqual(Array.from(V.watchlist()), ['AAPL'], 'nur Titel im Datenstand');
  assert.deepEqual(Array.from(V.run({ ...r, b: 'wl', f: [] }).all, (i) => V.C.s[i]), ['AAPL']);
  assert.equal(core().watchlist().length, 0, 'ohne Watchlist keine erfundene Vorgabe');
  assert.match(V.ruleText(r), /Nasdaq-100 · Nettomarge ab 30/);
  assert.equal(V.fmt('mcap', 3e12) + ' | ' + V.fmt('price', 100) + ' | ' + V.limit('mcap', 10), '3,00 Bio. $ | 100,00 $ | 10 Mrd. $', 'Beträge über den gemeinsamen Formatierer');
});

test('RP-3 · Seite: Rahmen, Skript-Reihenfolge, PDF-Regeln nur in #pdf, Release-Bau schreibt den Datenstand', () => {
  const html = read('reports/index.html');
  assert.match(html, /<vu-navigation theme="dark" no-preview><\/vu-navigation><script src="\/assets\/site-navigation\.js"><\/script>/);
  const order = ['/reports/data/data.js', '/reports/core.js', '/reports/app.js'].map((p) => html.indexOf('src="' + p));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.match(read('reports/app.js'), /if \(!V\) \{[^}]*Reports sind gerade nicht erreichbar/, 'ohne Datenstand eine Meldung, kein Fehler');
  const pdf = read('reports/pdf.css').replace(/\/\*.*?\*\//gs, '').replace(/@(font-face|page)[^{]*\{[^}]*\}/g, '').replace(/@media[^{]*\{/g, '');
  for (const m of pdf.matchAll(/(^|\})\s*([^@{}][^{}]*)\{/g)) for (const sel of m[2].split(',')) if (sel.trim()) assert.ok(sel.trim().startsWith('#pdf'), 'PDF-Regel außerhalb von #pdf: ' + sel.trim());
  const rel = read('scripts/vu2/build-release.mjs');
  assert.match(rel, /writeReportData\(\{root,universe:resolve\(output,'screener\/data\/universe-US_REAL\.json'\),out:resolve\(output,'reports\/data'\)/);
  assert.match(read('.gitignore'), /^reports\/data\/$/m, 'der Datenstand entsteht im Release-Bau und wird nie committet');
});

test('RP-4 · Wortwahl: keine Empfehlung, kein Kursziel, kein Signal', () => {
  for (const f of ['reports/app.js', 'reports/core.js', 'reports/index.html']) {
    const t = read(f).replace(/keine Empfehlung|Keine Anlageberatung, keine Empfehlung|kein Kursziel|keine Kursziele/gi, '');
    assert.ok(!/Empfehlung|Kursziel|Kaufsignal|Verkaufssignal|\bSignal\b|kaufenswert|unterbewertet|Geheimtipp/i.test(t), f + ': Wortwahl nach docs/legal/WORTWAHL.md');
  }
});

test('RP-5 · PDF nur im Vollbild-Leser der App: kein Drucken, kein Speichern als Datei, kein Teilen', () => {
  const app = read('reports/app.js'), css = read('reports/app.css'), pdf = read('reports/pdf.css'), core = read('reports/core.js');
  assert.ok(!/window\.print\(|navigator\.share|clipboard|download=/.test(app + core), 'kein Druck-, Teilen- oder Download-Weg');
  assert.ok(!/PDF sichern|Link teilen|Als PDF</.test(app), 'keine Knöpfe zum Sichern oder Teilen');
  assert.match(css, /@media print\{body>\*\{display:none!important\}html,body\{[^}]*\}body::after\{content:"[^"]*in der App/, 'Druck zeigt nur einen Hinweis');
  assert.ok(!/@media print/.test(pdf), 'pdf.css hat kein Druck-Layout mehr');
  assert.match(css, /body\.pv #pdf\{[^}]*position:fixed;inset:0;z-index:2147483000/, 'Leser deckt den ganzen Bildschirm samt Kopf und Dock');
  assert.match(css, /body\.pv #pdf \.rd-zm a\{pointer-events:none\}/, 'Verweise in den Seiten führen im Leser nicht weg');
  for (const id of ['rdx', 'rdp', 'rdn', 'rdtrack']) assert.ok(app.includes(id), 'Leser-Teil ' + id);
  assert.ok(!/In der App öffnen|Rezept dieses Reports/.test(core), 'keine Hinweise für weitergegebene PDFs');
});
