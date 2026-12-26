// Marktbriefing: lädt die veröffentlichten Artefakte, rechnet das Briefing (engine.js) und schreibt
//   news/marktbriefing/data/latest.json, news/marktbriefing/data/archive/<sitzung>.json,
//   news/marktbriefing/index.html und news/marktbriefing/<sitzung>/index.html.
//
//   node products/news/briefing/build.mjs                        liest Daten aus dem Repo, schreibt ins Repo
//   node products/news/briefing/build.mjs --data <ordner>        liest Daten aus <ordner> (z. B. Checkout von data/live)
//   node products/news/briefing/build.mjs --out <ordner>         schreibt in <ordner> (Tests)
//   node products/news/briefing/build.mjs --radar <datei>        Themen Dritter und Termine (Radar), sonst products/news/radar/<sitzung>.json
//   node products/news/briefing/build.mjs --now <ISO>            fester Zeitpunkt (Tests)
//   node products/news/briefing/build.mjs --www <landing-ordner>  schreibt zusätzlich die Seite für www.visionuniverse.de:
//        <landing>/marktbriefing/index.html (Produktseite) und <landing>/marktbriefing/<sitzung>/index.html (Ausgabe);
//        Kopf, Menü und Fuß aus <landing>/news/index.html. Mit --pdf zusätzlich PDF, Titelbild und Karten als Bilder im
//        Ordner der Ausgabe, dazu echte Handy-Bildschirme der Ausgabe (bildschirm-NN.jpg, screens.mjs; Playwright nötig).
//
// Ist das Briefing nicht frisch (engine: fresh.ok = false), wird nichts geschrieben; Exit-Code 3 mit Begründung.
// Handelsfreier Tag der US-Börse (Wochenende, Feiertag laut quant/config/market-calendar.json, XNYS): meldet der Market
// Pulse eine solche Sitzung, entsteht keine Ausgabe. Ausgaben handelsfreier Tage im Zielordner werden entfernt und
// latest.json steht wieder auf der letzten echten Sitzung aus dem Archiv (Exit 0).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../../..');
const require = createRequire(import.meta.url);
const Engine = require('./engine.js');
const Render = require('./render.js');
const Www = require('./www.js');
const DayView = require('../../../core/day-view.js');
export const CALENDAR = JSON.parse(fs.readFileSync(path.join(root, 'quant/config/market-calendar.json'), 'utf8'));

export const MEGACAPS = ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'META', 'AVGO', 'GOOGL', 'ORCL'];
export const SERIES = ['SPY', 'QQQ', 'DIA', 'IWM', 'FEZ', 'EEM', 'N225', 'US2Y', 'US5Y', 'US10Y', 'US30Y', 'DE10Y', 'XAUUSD', 'XAGUSD', 'BTCUSD'];

function arg(name) { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] : null; }
function readJson(file) { return fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null; }

/* CIK je Ticker aus der SEC-Zuordnung des Repos (quant/data/universe/cik-map.json). */
let cikMap = null;
function cikFor(dataRoot, ticker) {
  if (!cikMap) cikMap = (readJson(path.join(dataRoot, 'quant/data/universe/cik-map.json')) || {}).byTicker || {};
  const e = cikMap[ticker];
  const cik = e && (typeof e === 'string' ? e : e.cik);
  return cik ? path.join(dataRoot, 'quant/data/sec/consumer', 'CIK' + String(cik).padStart(10, '0') + '.json') : null;
}

export function loadInputs(dataRoot, { radarFile, now } = {}) {
  const ma = path.join(dataRoot, 'quant/data/market/multi-asset');
  const series = {}, intraday = {}, stocks = {}, sec = {};
  for (const s of SERIES) { const j = readJson(path.join(ma, 'series', s + '.json')); if (j) series[s] = j; }
  for (const s of ['QQQ', 'SPY']) { const j = readJson(path.join(ma, 'intraday', s + '.json')); if (j) intraday[s] = j; }
  for (const t of MEGACAPS) {
    const j = readJson(path.join(dataRoot, 'quant/data/market/discover-series/ref_' + t + '.json')); if (j) stocks[t] = j;
    const f = cikFor(dataRoot, t); const b = f && readJson(f); if (b) sec[t] = b;
  }
  const pulse = readJson(path.join(dataRoot, 'quant/data/market/intelligence/market-pulse.json'));
  const pulseHistory = readJson(path.join(dataRoot, 'quant/data/market/intelligence/market-pulse-history.json'));
  const session = pulse && pulse.movers && pulse.movers.session;
  const radarPath = radarFile || (session && path.join(root, 'products/news/radar', session + '.json'));
  const radar = radarPath ? readJson(radarPath) : null;
  // Wechselnde Themen: Technical-Kennzahlen, S&P-500-Rahmen und die Themen der letzten Ausgaben (Rotation).
  const tech = readJson(path.join(dataRoot, 'technical/data/screener-v1.json'));
  const sp500 = readJson(path.join(dataRoot, 'quant/data/market/index-membership/SP500.json'));
  const arch = path.join(dataRoot, 'news/marktbriefing/data/archive');
  const recentTopics = fs.existsSync(arch) ? fs.readdirSync(arch).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f) && (!session || f.slice(0, 10) < session)).sort().reverse().slice(0, 3)
    .map((f) => ((readJson(path.join(arch, f)) || {}).topics || {}).shown || []) : [];
  return { pulse, pulseHistory, series, intraday, stocks, sec, radar, editorial: radar && radar.editorial || null, now, tech, sp500, recentTopics };
}

export function writeBriefing(briefing, outRoot) {
  const base = path.join(outRoot, 'news/marktbriefing');
  const files = [];
  const put = (rel, text) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); files.push(f); };
  const json = JSON.stringify(briefing, null, 1) + '\n';
  put('data/latest.json', json);
  put('data/archive/' + briefing.session + '.json', json);
  const archive = fs.existsSync(path.join(base, 'data/archive'))
    ? fs.readdirSync(path.join(base, 'data/archive')).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort().reverse() : [briefing.session];
  put('index.html', Render.page(briefing, { canonical: '/news/marktbriefing/', archive }));
  put(briefing.session + '/index.html', Render.page(briefing, { canonical: '/news/marktbriefing/' + briefing.session + '/', archive }));
  return files;
}

/* Handelsfreie Tage (XNYS, core/day-view.js mit dem Börsenkalender des Repos). */
export function isTradingSession(day, calendar = CALENDAR) { return DayView.isTradingDay(day, calendar); }

/* Entfernt Ausgaben handelsfreier Tage aus outRoot und stellt latest.json auf die letzte echte Sitzung des Archivs.
   Gibt die Sitzung zurück, auf der latest.json danach steht (oder null ohne Archiv). */
export function repairClosedSessions(outRoot, calendar = CALENDAR) {
  const base = path.join(outRoot, 'news/marktbriefing'), arch = path.join(base, 'data/archive');
  const removed = [];
  if (fs.existsSync(arch)) for (const f of fs.readdirSync(arch)) {
    const d = f.slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}\.json$/.test(f) || isTradingSession(d, calendar)) continue;
    fs.rmSync(path.join(arch, f)); fs.rmSync(path.join(base, d), { recursive: true, force: true }); removed.push(d);
  }
  const latest = readJson(path.join(base, 'data/latest.json'));
  const days = fs.existsSync(arch) ? fs.readdirSync(arch).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)).sort() : [];
  const last = days[days.length - 1] || null;
  if (last && (removed.length || !latest || latest.session !== last)) {
    writeBriefing(readJson(path.join(arch, last + '.json')), outRoot);
  }
  return { session: last, removed };
}

/* Website: /marktbriefing/ ist die Produktseite (wie Magazin und Aktienreport), jede Ausgabe steht unter
   /marktbriefing/<sitzung>/ mit eigenem PDF und eigenen Bildern. Kopf, Menü und Fuß aus landing/news, Bausteine aus landing/report. */
// Alle Karten außer der ersten (die ist vorschau.png) als Bilder für „Ein Blick hinein“ und das Handy auf der Produktseite.
const ANCHOR = { agenda: 'ausblick', indices: 'indizes', context: 'einordnung', megacaps: 'schwergewichte', valuation: 'bewertung', breadth: 'marktbreite', rates: 'zinsen', movers: 'bewegungen', picture: 'marktbild' };
export async function writeWww(briefing, landingDir, { pdf = false } = {}) {
  const dir = path.join(landingDir, 'marktbriefing'), ed = path.join(dir, briefing.session);
  const chrome = Www.chromeFrom(fs.readFileSync(path.join(landingDir, 'news/index.html'), 'utf8'));
  const parts = Www.partsFrom(fs.readFileSync(path.join(landingDir, 'report/index.html'), 'utf8'));
  fs.mkdirSync(ed, { recursive: true });
  const files = [];
  const put = (rel, html) => { const f = path.join(dir, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, html); files.push(f); };
  const pdfName = 'marktbriefing-' + briefing.session + '.pdf';
  const peekIdx = briefing.cards.map((c, i) => i).filter((i) => i > 0);
  let havePdf = false;
  if (pdf) {
    // PDF und Bilder mit Playwright; fehlt es, entstehen die Seiten ohne beides.
    try {
      const { writePdf } = await import('./pdf.mjs');
      await writePdf(briefing, path.join(ed, pdfName), { png: ed, cards: peekIdx });
      fs.renameSync(path.join(ed, 'karte-01.png'), path.join(ed, 'vorschau.png'));
      havePdf = true;
      files.push(path.join(ed, pdfName));
    } catch (e) { console.error('PDF übersprungen: ' + e.message); }
  }
  const has = (f) => fs.existsSync(path.join(ed, f));
  if (has(pdfName)) havePdf = true;
  const archive = fs.readdirSync(dir).filter((f) => /^\d{4}-\d{2}-\d{2}$/.test(f) && fs.existsSync(path.join(dir, f, 'index.html')) || f === briefing.session).sort().reverse();
  // Archiv (Owner 23.11.2026): je Ausgabe ausgabe.json mit Schlagzeile; die Produktseite zeigt daraus Kacheln mit Teilen-Bild.
  fs.writeFileSync(path.join(ed, 'ausgabe.json'), JSON.stringify({ schema: 'vu-marktbriefing-ausgabe-1', session: briefing.session, title: Www.shareTitle(briefing), chips: Www.shareChips(briefing) }, null, 1) + '\n');
  files.push(path.join(ed, 'ausgabe.json'));
  const issues = archive.map((d) => { const j = readJson(path.join(dir, d, 'ausgabe.json')) || {}; return { session: d, title: j.title || null, thumb: fs.existsSync(path.join(dir, d, 'teilen.png')) ? 'teilen.png' : fs.existsSync(path.join(dir, d, 'vorschau.png')) ? 'vorschau.png' : null }; });
  put(briefing.session + '/index.html', Www.page(briefing, { chrome, archive, depth: 2, pdf: havePdf ? pdfName : null,
    image: has('teilen.png') ? '/marktbriefing/' + briefing.session + '/teilen.png' : has('vorschau.png') ? '/marktbriefing/' + briefing.session + '/vorschau.png' : null,
    imageSize: has('teilen.png') ? [1200, 630] : null }));
  // Echte Handy-Bildschirme der Ausgabe für die Produktseite (nur mit Playwright, wie PDF).
  if (pdf) {
    try {
      const { writeScreens, writeShare } = await import('./screens.mjs');
      files.push(...await writeScreens(path.join(ed, 'index.html'), ed));
      const list = (readJson(path.join(ed, 'bildschirme.json')) || { screens: [] }).screens;
      const by = (id) => (list.find((x) => x.id === id) || {}).file;
      files.push(await writeShare(ed, { title: Www.shareTitle(briefing), date: Www.shareDate(briefing), chips: Www.shareChips(briefing), shots: [by('start'), by('indizes'), by('marktbreite') || by('ausblick')].filter(Boolean) }));
      // Seiten mit dem Teilen-Bild neu schreiben (og:image)
      put(briefing.session + '/index.html', Www.page(briefing, { chrome, archive, depth: 2, pdf: havePdf ? pdfName : null, image: '/marktbriefing/' + briefing.session + '/teilen.png', imageSize: [1200, 630] }));
    }
    catch (e) { console.error('Bildschirme übersprungen: ' + e.message); }
  }
  // Bildschirme der Ausgabe (bildschirme.json aus screens.mjs): Auswahl nach Szene für Produktseite und Startseite.
  const shots = (readJson(path.join(ed, 'bildschirme.json')) || { screens: [] }).screens.filter((x) => has(x.file));
  const pick = (ids) => ids.map((id) => (shots.find((x) => x.id === id) || {}).file).filter(Boolean);
  if (briefing.session === archive[0]) {
    const cards = peekIdx.map((i) => ({ file: 'karte-' + String(i + 1).padStart(2, '0') + '.png', anchor: ANCHOR[briefing.cards[i].id] || 'start',
      title: briefing.cards[i].title, kicker: briefing.cards[i].kicker })).filter((c) => has(c.file));
    const film = fs.existsSync(path.join(dir, 'film/marktbriefing-film.mp4')) ? { src: 'film/marktbriefing-film.mp4', poster: 'film/poster.jpg' } : null;
    put('index.html', Www.productPage(briefing, { chrome, parts, archive, issues, film, pdf: havePdf ? pdfName : null,
      img: { share: has('teilen.png') ? 'teilen.png' : null, story0: has('vorschau.png') ? 'vorschau.png' : null, cover: has('titel.png') ? 'titel.png' : null, cards,
        pages: ['seite-02.png', 'seite-03.png', 'seite-04.png'].filter(has),
        screens: pick(['start', 'indizes', 'marktbreite', 'ausblick']) } }));
    const home = path.join(landingDir, 'index.html');
    if (fs.existsSync(home)) { const before = fs.readFileSync(home, 'utf8'), after = Www.withTeaser(before, briefing, { cover: has('titel.png') ? 'titel.png' : null, cards }); if (after !== before) { fs.writeFileSync(home, after); files.push(home); } }
    // App (research.visionuniverse.de/willkommen/): Story-Kreis „Briefing“ mit allen Szenen. Nur im Repo-Aufbau
    // (landing/ neben willkommen/); die Bilder liegen auf www, die App öffnet die ganze Ausgabe dort.
    const appCfg = path.join(landingDir, '..', 'willkommen', 'config');
    if (shots.length && fs.existsSync(appCfg)) {
      const f = path.join(appCfg, 'marktbriefing.json'), url = Www.SITE + '/marktbriefing/' + briefing.session + '/';
      fs.writeFileSync(f, JSON.stringify(Www.appStory(briefing, { url, pdf: havePdf ? url + pdfName : null, screens: shots.map((x) => ({ id: x.id, toc: x.toc, image: url + x.file })) }), null, 1) + '\n');
      files.push(f);
    }
  }
  return files;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dataRoot = path.resolve(arg('--data') || root);
  const outRoot = path.resolve(arg('--out') || root);
  const now = arg('--now') || new Date().toISOString();
  const inputs = loadInputs(dataRoot, { radarFile: arg('--radar'), now });
  const pulseSession = inputs.pulse && inputs.pulse.movers && inputs.pulse.movers.session;
  if (/^\d{4}-\d{2}-\d{2}$/.test(String(pulseSession)) && !isTradingSession(pulseSession)) {
    const r = repairClosedSessions(outRoot);
    console.log('Marktbriefing: ' + pulseSession + ' ist an der US-Börse handelsfrei, keine neue Ausgabe; latest.json steht auf ' + r.session +
      (r.removed.length ? '; entfernt: ' + r.removed.join(', ') : '') + '.');
    process.exit(0);
  }
  const briefing = Engine.buildBriefing(inputs);
  if (!briefing.fresh.ok) {
    console.error('Marktbriefing nicht frisch, nichts geschrieben: ' + briefing.fresh.problems.join('; '));
    process.exit(3);
  }
  // Zeitplan mit mehreren Versuchen: steht das Briefing dieser Sitzung schon im Datenzweig, nichts neu schreiben.
  const current = process.argv.includes('--skip-if-current') ? readJson(path.join(outRoot, 'news/marktbriefing/data/latest.json')) : null;
  if (current && current.session === briefing.session) {
    console.log('Marktbriefing ' + briefing.session + ' steht schon im Datenzweig, nichts geschrieben.');
    process.exit(0);
  }
  const files = writeBriefing(briefing, outRoot);
  if (arg('--www')) files.push(...await writeWww(briefing, path.resolve(arg('--www')), { pdf: process.argv.includes('--pdf') }));
  console.log('Marktbriefing ' + briefing.session + ': ' + briefing.cards.length + ' Karten (' +
    Object.entries(briefing.counts).map(([k, v]) => k + ' ' + v).join(', ') + '), ' + files.length + ' Dateien' +
    (briefing.dropped.length ? '; verworfen: ' + briefing.dropped.map((d) => d.reason).join('; ') : ''));
}
