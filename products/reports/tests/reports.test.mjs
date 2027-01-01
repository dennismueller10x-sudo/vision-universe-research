// Reports (/reports/): Vertrag des Moduls.
//   RP-1  Erzeuger: Schema, eigene Rechnung nur in Grenzen, Kurse nur als Form, nichts erfunden
//   RP-2  Rechenkern: Rezept filtert und sortiert, Link trägt das Rezept, Watchlist ist die gemeinsame Liste im Gerät
//   RP-3  Seite: Rahmen, Reihenfolge der Skripte, PDF-Regeln nur in #pdf, Release-Bau schreibt den Datenstand
//   RP-5  PDF nur im Leser der App (Owner 07.12.2026): Vollbild, kein Drucken, kein Speichern als Datei, kein Teilen
//   RP-4  Wortwahl: keine Empfehlung, kein Kursziel, kein Signal
//   RP-6  Stand heute (keine geschätzten Termine, Owner 14.12.2026), Dividende, Sektor als Grundmenge, Was auffällt, Ausgaben, Profilseiten
//   RP-7  Europa (20.12.2026): eigener Block, US-Zeilen unverändert, Euro je Zeile, Region/Index/Land als Grundmenge, DAX als Vergleich, Lücken
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildReportData, reportCalendar, SCHEMA } from '../producer/build-data.mjs';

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
const data = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten') }); // ohne SEC-Daten: Termine und Dividende leer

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
  assert.match(html, /<vu-navigation theme="light" theme-switch no-preview><\/vu-navigation><script>[^<]*data-theme[^<]*<\/script><script src="\/assets\/site-navigation\.js"><\/script>/);
  const order = ['/reports/data/data.js', '/reports/core.js', '/reports/app.js'].map((p) => html.indexOf('src="' + p));
  assert.ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2]);
  assert.match(read('reports/app.js'), /if \(!V\) \{[^}]*Reports sind gerade nicht erreichbar/, 'ohne Datenstand eine Meldung, kein Fehler');
  const pdf = read('reports/pdf.css').replace(/\/\*.*?\*\//gs, '').replace(/@(font-face|page)[^{]*\{[^}]*\}/g, '').replace(/@media[^{]*\{/g, '');
  for (const m of pdf.matchAll(/(^|\})\s*([^@{}][^{}]*)\{/g)) for (const sel of m[2].split(',')) if (sel.trim()) assert.ok(sel.trim().startsWith('#pdf'), 'PDF-Regel außerhalb von #pdf: ' + sel.trim());
  const rel = read('scripts/vu2/build-release.mjs');
  assert.match(rel, /writeReportData\(\{root,universe:resolve\(output,'screener\/data\/universe-US_REAL\.json'\),europe:resolve\(output,'screener\/data\/universe-EUROPE\.json'\),out:resolve\(output,'reports\/data'\)/);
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

test('RP-6 · Stand heute, Dividende, Sektor, Was auffällt, Ausgaben, Profile', () => {
  // Nur Vergangenes: jüngster Zeitraum Q3 (Ende 27.09., eingereicht 05.11.); keine Schätzung künftiger Termine
  const tmp = mkdtempSync(join(tmpdir(), 'vu-rp6-'));
  try {
    const dir = join(tmp, 'consumer'); mkdirSync(dir, { recursive: true });
    const q = [[2025, 'Q4', '2025-12-28', 1, '2026-11-05'], [2026, 'Q1', '2026-03-29', 1, '2026-11-05'], [2026, 'Q2', '2026-06-28', 1, '2026-11-05'], [2026, 'Q3', '2026-09-27', 1, '2026-11-05']];
    writeFileSync(join(dir, 'CIK1.json'), JSON.stringify({ tickers: ['AAPL'], quarterly: { revenue: q }, annual: { dividends_paid: [[2025, 'FY', '2025-12-28', -2e9, '2026-02-20']] } }));
    writeFileSync(join(dir, 'CIK2.json'), JSON.stringify({ tickers: ['ALT'], quarterly: { revenue: [[2019, 'Q1', '2019-03-31', 1, '2019-05-01']] }, annual: { dividends_paid: [[2018, 'FY', '2018-12-31', -1e9, '2019-02-20']] } }));
    const r = reportCalendar({ dir, tickers: ['AAPL', 'ALT'], asOf: '2026-12-04' });
    assert.equal(r.ago.AAPL, 29, 'gemeldet vor 29 Tagen (05.11.)');
    assert.equal(r.next, undefined, 'keine geschätzten Termine');
    assert.equal(r.div.AAPL, 2e9);
    assert.equal(r.div.ALT, undefined, 'alte Dividende zählt nicht');
  } finally { rmSync(tmp, { recursive: true, force: true }); }

  const V = core({ 'vu-discover-watchlist-v1': '[]' });
  for (const k of ['divYield', 'repAgo', 'perf1w', 'divYrs']) assert.ok(Array.isArray(V.C[k]) && V.C[k].length === 3, 'Spalte ' + k);
  assert.equal(V.C.repIn, undefined, 'keine Spalte mit geschätzten Terminen');
  assert.equal(V.F.repIn, undefined, 'kein Feld für geschätzte Termine');
  assert.ok(V.C.repAgo.every((v) => v === null) && V.C.divYield.every((v) => v === null), 'ohne SEC-Daten nichts erfunden');
  V.C.repAgo[1] = 2; V.C.sec = ['tech', 'tech', 'fin']; V.D.sectors = { tech: 'Technologie', fin: 'Finanzen' };
  assert.equal(V.fmt('repAgo', 2), 'Mi 02.12.');
  assert.equal(V.fmt('divYrs', 12), '12 Jahren');
  const base = { t: 'T', sub: '', c: ['repAgo'], s: ['repAgo', 1], n: 25, k: ['cover'] };
  assert.deepEqual(Array.from(V.run({ ...base, b: 'all', f: [['repAgo', 'lte', 7]] }).all, (i) => V.C.s[i]), ['AAPL'], 'feste Bedingung in Tagen');
  assert.deepEqual(Array.from(V.run({ ...base, b: 'sec:tech', f: [] }).all, (i) => V.C.s[i]).sort(), ['AAPL', 'NVDA'], 'Sektor als Grundmenge');
  assert.match(V.ruleText({ ...base, b: 'sec:fin', f: [] }), /^Sektor Finanzen/);
  const fx = V.facts({ ...base, b: 'all', s: ['perf1y', -1], f: [] }, V.run({ ...base, b: 'all', f: [] }));
  assert.ok(fx.some((t) => /Apple hat in den letzten 7 Tagen/.test(t)), 'Was auffällt nennt gerade gemeldete Zahlen');
  assert.ok(!fx.some((t) => /voraussichtlich/.test(t)), 'Was auffällt schätzt keine Termine');
  for (const t of fx) assert.ok(!/Empfehlung|Kursziel|\bSignal\b|kaufen|verkaufen/i.test(t), 'beschreibend: ' + t);
  const app = read('reports/app.js');
  assert.match(app, /localStorage\.setItem\('vu-rs-ed'/, 'Ausgaben liegen nur im Gerät');
  assert.ok(app.includes('rdkeep') && app.includes("'#/alle-themen'"), 'Ablegen im Leser, Seite mit allen Themen');
  assert.ok(!/Wann kommen Zahlen|geschätzt/.test(app), 'keine geschätzten Termine in der App');
  // Profilseiten: Unternehmensprofil aus der Aktienseite (aktie/reel-content), statisch, beschreibend
  const core_ = read('reports/core.js');
  assert.ok(core_.includes("'/aktie/reel-content/'") && /'profile'/.test(core_), 'Profilseite liest das Profil der Aktienseite');
  for (const t of ['So verdient es Geld', 'Geldquellen', 'Stärken', 'Risiken', 'Zuletzt passiert']) assert.ok(core_.includes(t), 'Profil zeigt ' + t);
  assert.match(core_, /keine Bewertung/, 'Profil ist beschreibend');
  assert.ok(app.includes('V.loadProfiles('), 'PDF wartet auf die Profile');
});

test('RP-Logo · Spalte lg aus discover/logos/index.json: ohne Logo keine Bildanfrage (kein 404 je Zeile)', () => {
  const files = JSON.parse(readFileSync(join(root, 'discover/logos/index.json'), 'utf8')).files;
  assert.deepEqual(data.cols.lg, data.cols.s.map((t) => (files[t] ? 1 : 0)));
  for (const f of ['reports/app.js', 'reports/core.js']) assert.match(readFileSync(join(root, f), 'utf8'), /C\.lg && C\.lg\[i\] === 0 \? '' : '<img src="\/discover\/logos\/files\//, f);
});

test('RP-7 · Europa: eigener Block, US unverändert, Euro je Zeile, Region und Land, DAX als Vergleich, ehrliche Lücken', () => {
  const fund = (o) => ({ mcap: 5e10, pe: 12, ps: 1.5, pb: 1.2, evEbitda: 6, fcfYield: 0.05, revGrowth: 0.04, niGrowthTtm: 0.1, netMargin: 0.08, divYld: 0.03, ...o });
  const row = (t, c, idx, f, x = {}) => ({ securityId: 'ref_' + t.replace('.', '_') + '_TEST', ticker: t, name: 'Firma ' + t, exchange: 'Xetra', exchangeCountry: c, country: c, currency: 'EUR', indexes: idx,
    price: 50, r1d: 1, r1m: 2, r3m: 3, r6m: 4, r1y: 10, fromHigh52w: -12, ...(f ? { fund: f, reportingCurrency: 'EUR', fundamentalsAsOf: '2026-12-19' } : {}), ...x });
  const rows = [row('AAA.DE', 'DE', ['DAX'], fund({ pe: 10 })), row('BBB.DE', 'DE', ['DAX'], fund({ pe: 20, divYld: null }), { fundReasons: { divYld: 'NO_DIVIDEND' } }),
    row('CCC.PA', 'FR', ['CAC 40'], fund({ pe: 8, mcap: 2e10 }), { reportingCurrency: 'USD' }), row('DDD.DE', 'DE', [], null), row('EEE.DE', 'DE', [], fund({ mcap: 1e8 }))];
  for (let k = 0; k < 9; k++) rows.push(row('D' + k + '.DE', 'DE', ['DAX'], fund({ pe: 30 + k }), { r1y: k }));
  const eu = { asOf: '2026-12-18', rows, currency: { fxSource: 'EZB' }, fundamentals: { source: 'Fiscal.ai' } };
  const both = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'), europe: eu });
  const usOnly = { ...both }; delete usOnly.europe;
  assert.equal(JSON.stringify(usOnly), JSON.stringify(data), 'US-Teil byte-gleich mit und ohne Europa');
  const E = both.europe;
  assert.deepEqual(E.cols.s.slice(0, 4), ['AAA.DE', 'BBB.DE', 'CCC.PA', 'DDD.DE'], 'unter 300 Mio. € fällt heraus, ohne Geschäftszahlen bleibt drin (Lücke)');
  assert.equal(E.cols.perf1y[0], 0.1, 'Prozent werden Anteile wie bei US');
  assert.equal(E.cols.divYield[0], 0.03); assert.equal(E.cols.divYield[1], null);
  assert.deepEqual(E.cols.fr[1], { divYld: 'NO_DIVIDEND' }, 'Grund der Lücke wird durchgereicht');
  assert.equal(E.cols.rc[2], 'USD', 'Berichtswährung je Zeile');
  for (const k of ['fQuality', 'rsi14', 'rsPct', 'perf1w', 'perfYtd', 'divYrs', 'repAgo', 'sec']) assert.ok(E.cols[k].every((v) => v === null), 'für Europa nichts erfunden: ' + k);
  assert.equal(E.countries.DE, 'Deutschland');

  const win = { VU_REPORT_DATA: JSON.parse(JSON.stringify(both)), addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const ctx = vm.createContext({ window: win, localStorage: win.localStorage, document: { querySelector: () => null }, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    escape, unescape, encodeURIComponent, decodeURIComponent, getComputedStyle: () => ({}), console });
  for (const f of ['quant/engines/fx/currency-registry.js', 'quant/engines/fx/money-format.js', 'reports/core.js']) vm.runInContext(read(f), ctx);
  const V = win.VUR, base = { t: 'T', sub: '', c: ['pe'], s: ['pe', 1], n: 25, k: ['cover'] };
  assert.deepEqual(Array.from(V.run({ ...base, b: 'us', f: [] }).all, (i) => V.C.s[i]).sort(), ['AAPL', 'NVDA', 'ZZZQ'], 'Alle US-Aktien bleibt US');
  assert.equal(V.run({ ...base, b: 'all', f: [] }).all.length, 16, 'Alle Aktien: US und Europa gemischt');
  assert.equal(V.run({ ...base, b: 'eu', f: [] }).all.length, 13);
  const dax = V.run({ ...base, b: 'DAX', f: [['pe', 'lte', 15]] });
  assert.deepEqual(Array.from(dax.all, (i) => V.C.s[i]), ['AAA.DE'], 'Rezept „DAX-Werte mit KGV unter 15“');
  assert.equal(dax.base, 11);
  assert.deepEqual(Array.from(V.run({ ...base, b: 'land:FR', f: [] }).all, (i) => V.C.s[i]), ['CCC.PA'], 'Börsenland als Grundmenge');
  assert.match(V.ruleText({ ...base, b: 'land:DE', f: [['mcap', 'gte', 10]] }), /^Börsenland Deutschland · Börsenwert ab 10 Mrd\. €/, 'Grenzen in Euro');
  const i0 = V.C.s.indexOf('AAA.DE'), u0 = V.C.s.indexOf('NVDA');
  assert.match(V.fmt('price', V.C.price[i0], i0), /€$/, 'Kurs in Euro je Zeile');
  assert.match(V.fmt('mcap', V.C.mcap[i0], i0), /Mrd\. €$/);
  assert.match(V.fmt('price', V.C.price[u0], u0), /\$$/, 'US-Zeile bleibt in Dollar');
  const fx = V.facts({ ...base, b: 'land:DE', s: ['perf1y', -1], f: [] }, V.run({ ...base, b: 'land:DE', f: [] }));
  assert.ok(fx.some((t) => /DAX-Werte im Median .*\(Ersatz: Median der Mitglieder, kein Indexstand/.test(t)), fx.join(' | '));
  assert.equal(E.dax, undefined, 'ohne benchmark.returns kein DAX-Block');
  /* Mit dax.json (Screener-Bau: benchmark.returns aus core/europe-stock-brief.js#daxReturns): eine Zahl über EXS1, kein Median. */
  const withDax = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'),
    europe: { ...eu, benchmark: { id: 'DAX', proxy: 'iShares Core DAX UCITS ETF (EXS1)', asOf: '2026-12-18', rows: 14, returns: { asOf: '2026-12-18', r1m: 1.5, r3m: 2, r6m: 4.25, r1y: 12.34 } } } });
  assert.deepEqual(withDax.europe.dax, { id: 'DAX', proxy: 'iShares Core DAX UCITS ETF (EXS1)', asOf: '2026-12-18', perf1m: 0.015, perf3m: 0.02, perf6m: 0.0425, perf1y: 0.1234 });
  const { europe: _e, ...usOnly2 } = withDax;
  assert.equal(JSON.stringify(usOnly2), JSON.stringify(data), 'US-Teil auch mit DAX-Block byte-gleich');
  const win2 = { VU_REPORT_DATA: JSON.parse(JSON.stringify(withDax)), addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
  const ctx2 = vm.createContext({ window: win2, localStorage: win2.localStorage, document: { querySelector: () => null }, btoa: (x) => Buffer.from(x, 'binary').toString('base64'), atob: (x) => Buffer.from(x, 'base64').toString('binary'),
    escape, unescape, encodeURIComponent, decodeURIComponent, getComputedStyle: () => ({}), console });
  for (const f of ['quant/engines/fx/currency-registry.js', 'quant/engines/fx/money-format.js', 'reports/core.js']) vm.runInContext(read(f), ctx2);
  const V2 = win2.VUR, fx2 = V2.facts({ ...base, b: 'land:DE', s: ['perf1y', -1], f: [] }, V2.run({ ...base, b: 'land:DE', f: [] }));
  assert.ok(fx2.some((t) => /der DAX \(über den ETF iShares Core DAX, EXS1\) \+12,3\s?% über ein Jahr, die Treffer im Median/.test(t)), fx2.join(' | '));
  assert.ok(!fx2.some((t) => /Median der Mitglieder/.test(t)), 'kein Median, wenn der EXS1-Wert vorliegt');
  assert.ok(fx.some((t) => /europäischen Aktien im Datenstand/.test(t)), 'Vergleich innerhalb der Region');
  const core_ = read('reports/core.js');
  assert.ok(!/noch keine Quant-Faktoren|europäischen Universum/.test(core_) && /EZB-Referenzkursen/.test(core_) && /Geschäftsberichte der Unternehmen über einen lizenzierten Datenanbieter/.test(core_) && !/Fiscal\.ai/.test(core_), 'Methodik nennt Art der Quelle (ohne Anbieternamen), Umrechnung und Lücken');
  assert.match(read('reports/app.js'), /DAX-Werte mit KGV unter 15/, 'fertiger Europa-Report');
});

/* Europa (Owner 21.12.2026): Quant-Faktoren, RSI, Woche, laufendes Jahr, relative Stärke gegen den DAX und Sektor aus dem
   Screener-Erzeuger (build-europe.mjs, products/screener/producer/europe-product-columns.mjs); fehlt ein Wert, bleibt er null. */
test('RP-8 · Europa: Quant, RSI, relative Stärke und Sektor werden durchgereicht, nichts erfunden', () => {
  const base = { ticker: 'SAP.DE', name: 'SAP SE', exchange: 'Xetra', exchangeCountry: 'DE', currency: 'EUR', indexes: ['DAX'], price: 187.2, r1y: -10 };
  const eu = { asOf: '2026-12-18', rows: [
    { ...base, securityId: 'ref_SAP_DE_XETR', quant: { fQuality: 54.29, fGrowth: 70.17, fMomentum: 59.24, fValue: 29.92, fProfitability: 76.64, fRevisions: null, fRisk: 21.91, fAvail: 6 },
      tech: { rsi14: 45.78, perf1w: 0.0223, perfYtd: -0.1015 }, rsPct: 60.65, sector: null },
    { ...base, ticker: 'ALV.DE', securityId: 'ref_ALV_DE_XETR', quant: null, tech: { rsi14: null }, rsPct: null, sector: 'fin' }] };
  const out = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'), europe: eu }).europe.cols;
  assert.deepEqual([out.fQuality[0], out.fMomentum[0], out.fRisk[0], out.rsi14[0], out.rsPct[0], out.perf1w[0], out.perfYtd[0], out.sec[0]], [54.29, 59.24, 21.91, 45.78, 60.65, 0.0223, -0.1015, null]);
  assert.deepEqual([out.fQuality[1], out.rsi14[1], out.rsPct[1], out.sec[1]], [null, null, null, 'fin']);
});

/* Owner 21.12.2026: Europa wie neu aufgenommene US-Aktien. „Alle Aktien“, Sektoren und Watchlist rechnen gemischt; Beträge
   europäischer Zeilen werden für Grenzen, Sortierung und Mediane mit dem einen EZB-Kurs (currency.compare) in US-Dollar verglichen,
   angezeigt bleiben sie in Euro. Ohne Vergleichskurs nehmen sie an Beträgen nicht teil. */
test('RP-9 · Gemischt: eine Basis für Beträge, Anzeige je Zeile, Sektor über beide Regionen, Watchlist mit Europa', () => {
  const row = (t, mcap, x = {}) => ({ securityId: 'ref_' + t.replace('.', '_') + '_TEST', ticker: t, name: 'Firma ' + t, exchange: 'Xetra', exchangeCountry: 'DE', currency: 'EUR', indexes: [],
    price: 50, r1y: 10, fund: { mcap, pe: 10 }, reportingCurrency: 'EUR', fundamentalsAsOf: '2026-12-19', ...x });
  const rows = [row('GRO.DE', 3e12, { sector: 'tech' }), row('MID.DE', 2.75e11), row('SML.DE', 2.6e8)];
  const eu = (cmp) => ({ asOf: '2026-12-18', rows, currency: { fxSource: 'EZB', ...(cmp ? { compare: { currency: 'USD', perUnit: { EUR: 1.1 }, asOf: '2026-12-18', source: 'ecb' } } : {}) } });
  const built = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'), europe: eu(true) });
  const { europe: E, ...us } = built;
  assert.equal(JSON.stringify(us), JSON.stringify(data), 'US-Teil des Datenstands unverändert');
  assert.deepEqual(E.compare, { currency: 'USD', perUnit: { EUR: 1.1 }, asOf: '2026-12-18', source: 'ecb' });
  assert.equal(E.universe.minMcap, Math.round(3e8 / 1.1), 'Mindestgröße 300 Mio. $ in Euro umgerechnet');
  assert.deepEqual(E.cols.s, ['GRO.DE', 'MID.DE'], '260 Mio. € sind unter 300 Mio. $ und fallen heraus');
  const load = (doc, st = {}) => {
    const win = { VU_REPORT_DATA: JSON.parse(JSON.stringify(doc)), addEventListener() {}, localStorage: { getItem: (k) => (k in st ? st[k] : null), setItem() {} } };
    const ctx = vm.createContext({ window: win, localStorage: win.localStorage, document: { querySelector: () => null }, btoa: (x) => Buffer.from(x, 'binary').toString('base64'), atob: (x) => Buffer.from(x, 'base64').toString('binary'),
      escape, unescape, encodeURIComponent, decodeURIComponent, getComputedStyle: () => ({}), console });
    for (const f of ['quant/engines/fx/currency-registry.js', 'quant/engines/fx/money-format.js', 'reports/core.js']) vm.runInContext(read(f), ctx);
    return win.VUR;
  };
  const V = load(built, { 'vu-discover-watchlist-v1': JSON.stringify(['AAPL']), 'vu.core.europe.watchlist.v1': JSON.stringify({ securityIds: ['ref_MID_DE_TEST', 'ref_FEHLT'] }) });
  const base = { t: 'T', sub: '', c: ['mcap'], s: ['mcap', -1], n: 25, k: ['cover'] }, sym = (r) => Array.from(r.all, (i) => V.C.s[i]);
  assert.deepEqual(sym(V.run({ ...base, b: 'all', f: [] })), ['GRO.DE', 'NVDA', 'AAPL', 'MID.DE', 'ZZZQ'], 'Sortierung nach Börsenwert in einer Basis: 3 Bio. € = 3,3 Bio. $');
  assert.deepEqual(sym(V.run({ ...base, b: 'all', f: [['mcap', 'gte', 3000]] })), ['GRO.DE', 'NVDA'], 'Grenze in Dollar, Europa umgerechnet');
  assert.deepEqual(sym(V.run({ ...base, b: 'all', f: [['mcap', 'gte', 300], ['mcap', 'lte', 2950]] })), ['AAPL', 'MID.DE'], '275 Mrd. € = 302,5 Mrd. $');
  assert.deepEqual(sym(V.run({ ...base, b: 'us', f: [] })), ['NVDA', 'AAPL', 'ZZZQ'], 'Alle US-Aktien als Option');
  assert.deepEqual(sym(V.run({ ...base, b: 'eu', f: [['mcap', 'gte', 2800]] })), ['GRO.DE'], 'Europa-Reiter rechnet weiter in Euro');
  assert.deepEqual(sym(V.run({ ...base, b: 'sec:tech', f: [] })), ['GRO.DE'], 'Sektor über beide Regionen');
  assert.deepEqual(sym(V.run({ ...base, b: 'wl', f: [] })), ['AAPL', 'MID.DE'], 'Watchlist mit europäischen Titeln');
  const g = V.C.s.indexOf('GRO.DE');
  assert.match(V.fmt('mcap', V.C.mcap[g], g), /Bio\. €$/, 'Anzeige in Euro');
  assert.match(V.ruleText({ ...base, b: 'all', f: [['mcap', 'gte', 10]] }), /^Alle Aktien · Börsenwert ab 10 Mrd\. \$/, 'Grenzen in der gemeinsamen Basis');
  V.run({ ...base, b: 'all', f: [] });
  assert.equal(V.val('mcap', g), 3e12 * 1.1); assert.equal(V.val('pe', g), 10, 'Quoten bleiben unverändert');
  assert.equal(V.grpName(g), V.D.sectors.tech || '', 'gemischt nach Sektor, nicht nach Land'); assert.notEqual(V.grpName(g), 'Deutschland');
  const V0 = load(buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'), europe: eu(false) }));
  assert.deepEqual(Array.from(V0.run({ ...base, b: 'all', f: [['mcap', 'gte', 1]] }).all, (i) => V0.C.s[i]), ['NVDA', 'AAPL', 'ZZZQ'], 'ohne Vergleichskurs keine Beträge für Europa');
  assert.match(read('reports/core.js'), /EZB-Referenzkurs vom/, 'Methodik nennt den Vergleichskurs');
});

/* Fehlercheck 25.12.2026: Xetra schloss am 23.12., Paris am 24.12.; „Stand 24.12.“ galt für beide. */
test('RP-10 · Stand je Auswahl, Hinweis auf gekürzte Discover-Listen, keine Spalte nur aus Strichen, Plus nur bei Veränderungen', () => {
  const row = (t, asOf, x = {}) => ({ securityId: 'ref_' + t.replace('.', '_') + '_TEST', ticker: t, name: 'Firma ' + t, exchange: 'Xetra', exchangeCountry: t.endsWith('.PA') ? 'FR' : 'DE', currency: 'EUR', indexes: t.endsWith('.DE') ? ['DAX'] : ['CAC 40'],
    price: 50, r1y: 10, asOf, fund: { mcap: 5e10, pe: 12, divYld: 0.03 }, reportingCurrency: 'EUR', ...x });
  const built = buildReportData({ root, uni: universe(), consumerDir: join(tmpdir(), 'vu-rp-keine-sec-daten'), europe: { asOf: '2026-12-24', rows: [row('AAA.DE', '2026-12-23'), row('CCC.PA', '2026-12-24')], currency: {} } });
  assert.deepEqual(built.europe.closes, ['2026-12-23', '2026-12-24']);
  const load = (doc) => {
    const win = { VU_REPORT_DATA: JSON.parse(JSON.stringify(doc)), addEventListener() {}, localStorage: { getItem: () => null, setItem() {} } };
    const ctx = vm.createContext({ window: win, localStorage: win.localStorage, document: { querySelector: () => null }, btoa: (x) => Buffer.from(x, 'binary').toString('base64'), atob: (x) => Buffer.from(x, 'base64').toString('binary'),
      escape, unescape, encodeURIComponent, decodeURIComponent, getComputedStyle: () => ({}), console });
    for (const f of ['quant/engines/fx/currency-registry.js', 'quant/engines/fx/money-format.js', 'reports/core.js']) vm.runInContext(read(f), ctx);
    return win.VUR;
  };
  const V = load({ ...built, lists: [{ id: 'hochs', title: 'Neue Jahreshochs', matched: 1259, symbols: ['NVDA', 'AAPL'] }, { id: 'ganz', title: 'Ganz', matched: 2, symbols: ['NVDA', 'AAPL'] }] });
  const base = { t: 'T', sub: '', c: ['pe', 'divGr'], s: ['pe', 1], n: 25, k: ['cover'], f: [] };
  assert.equal(V.stand(V.run({ ...base, b: 'DAX' }).rows), '23.12.2026');
  assert.equal(V.stand(V.run({ ...base, b: 'eu' }).rows), '23.12. bis 24.12.2026');
  const alt = JSON.parse(JSON.stringify(built)); delete alt.europe.closes;
  const A = load(alt);
  assert.equal(A.stand(A.run({ ...base, b: 'DAX' }).rows), '24.12.2026', 'älterer Datenstand ohne closes: ein Datum wie bisher');
  assert.match(V.listNote('list:hochs'), /^Grundlage: 2 Aktien .* nicht alle 1\.259 Aktien der Reihe\.$/);
  assert.equal(V.listNote('list:ganz'), ''); assert.equal(V.listNote('all'), '');
  const dax = V.run({ ...base, b: 'DAX' }).rows;
  assert.deepEqual(Array.from(V.withValue(['pe', 'divGr', 'divYield'], dax)), ['pe', 'divYield']);
  assert.equal(V.fmt('divYield', 0.049).replace(/\s/g, ' '), '4,9 %', 'eine Rendite ist ein Stand, keine Veränderung');
  assert.equal(V.fmt('perf1y', 0.049).replace(/\s/g, ' '), '+4,9 %');
  const js = read('reports/core.js') + read('reports/app.js');
  assert.doesNotMatch(js, /bisher nur bei Banken, Versicherern/, 'Sektoren liegen für alle Europa-Aktien vor');
  assert.match(read('reports/pdf.css'), /\.pod3\{[^}]*minmax\(0,1fr\)/, 'lange Namen schieben die dritte Kachel nicht aus der Seite');
});
