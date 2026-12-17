/* Startseite: nachgeladene Skriptgruppen (discover/ui/lazy.js) und die Aufteilung in index.html.
   Die Tests halten fest, WAS bedarfsgerecht geladen wird und dass der Rest der Seite nicht von diesen
   Modulen abhaengt - ohne Browser. Ein Browserlauf deckt scripts/discover/browser-qa.mjs ab. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync, existsSync} from 'node:fs';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname, join} from 'node:path';

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = path => readFileSync(join(root, path), 'utf8');
const html = read('discover/index.html');
const Lazy = require('../ui/lazy.js');

function template(id) {
  const match = html.match(new RegExp('<template id="' + id + '">([\\s\\S]*?)</template>'));
  assert.ok(match, 'Template fehlt: ' + id);
  return [...match[1].matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
}
const eager = template('dx-start');
const groups = Object.fromEntries(['detail', 'markets', 'daten', 'feed'].map(name => [name, template('dx-lazy-' + name)]));
const path = src => src.split('?')[0];

test('index.html: keine blockierenden Skripte ausser Navigation und PWA - alles andere steht in Templates', () => {
  const live = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<template[\s\S]*?<\/template>/g, '');
  const sources = [...live.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(sources, ['/assets/pwa.js', '/assets/site-navigation.js', '/assets/scroll-memory.js']);
});

test('jedes Skript der Templates existiert, und keines steht doppelt im Start', () => {
  for (const src of [...eager, ...Object.values(groups).flat()]) assert.ok(existsSync(join(root, path(src).slice(1))), src);
  assert.equal(new Set(eager).size, eager.length, 'Start: doppeltes Skript');
  for (const [name, list] of Object.entries(groups)) assert.equal(new Set(list).size, list.length, name + ': doppeltes Skript');
});

test('ein Skript ist entweder Start oder Gruppe - ausser dem geteilten Reihenabtastmodul', () => {
  const shared = new Set();
  const seen = new Map();
  for (const [name, list] of Object.entries(groups)) for (const src of list) {
    if (eager.includes(src)) assert.fail(src + ' steht im Start und in ' + name);
    if (seen.has(src)) shared.add(src);
    seen.set(src, name);
  }
  assert.deepEqual([...shared], ['/quant/engines/series-sampling.js']);
});

test('Start behaelt, was die Startseite zeichnet; die Detailroute wartet nicht im Start', () => {
  for (const must of ['/quant/ui/shell.js', '/quant/engines/realtime/freshness.js', '/quant/engines/realtime/source-state.js',
    '/discover/ui/live-hub.js', '/discover/ui/cards.js', '/discover/ui/microchart.js', '/discover/ui/artwork.js', '/discover/ui/logos.js',
    '/discover/ui/surfaces.js', '/discover/engines/fundamentals.js', '/discover/ui/search.js', '/discover/ui/global.js',
    '/discover/engines/global-universe.js', '/core/discover-universe.js', '/core/client.js', '/core/identity.js',
    '/discover/ui/markets.js', '/discover/ui/home-market.js', '/discover/themes.js', '/discover/home.js', '/discover/ui/featured.js',
    '/discover/ui/europe.js', '/discover/engines/europe-product.js', '/discover/engines/europe-bootstrap.js', '/discover/app.js']) {
    assert.ok(eager.some(src => path(src) === must), must + ' fehlt im Start');
  }
  for (const lazy of ['/discover/ui/detail.js', '/discover/detail.js', '/discover/ui/detail-fundamentals.js', '/company-intelligence/ui/stock-section.js',
    '/discover/ui/market-intelligence.js', '/discover/ui/market-barometer.js', '/discover/ui/market-detail.js', '/discover/ui/daten.js', '/discover/ui/feed.js', '/quant/ui/charts.js']) {
    assert.ok(!eager.some(src => path(src) === lazy), lazy + ' darf nicht im Start stehen');
  }
});

test('Reihenfolge im Start: lazy.js vor app.js, bootstrap zuletzt, Waehrungskern unveraendert', () => {
  const order = eager.map(path);
  assert.ok(order.indexOf('/discover/ui/lazy.js') >= 0 && order.indexOf('/discover/ui/lazy.js') < order.indexOf('/discover/ui/global.js'));
  assert.ok(order.indexOf('/discover/ui/lazy.js') < order.indexOf('/discover/app.js'));
  assert.equal(order.at(-1), '/discover/engines/europe-bootstrap.js');
  assert.equal(order.at(-2), '/discover/app.js');
  const detail = groups.detail.map(path);
  assert.ok(detail.indexOf('/quant/ui/charts.js') < detail.indexOf('/quant/ui/technical-chart.js'));
  assert.ok(detail.indexOf('/discover/ui/detail.js') < detail.indexOf('/discover/detail.js'));
  // Company Intelligence steht seit 13.12.2026 in der Aktienanalyse (/aktie/), nicht mehr in Discover.
  assert.ok(!detail.some((p) => p.startsWith('/company-intelligence/')));
  assert.ok(detail.indexOf('/quant/engines/series-sampling.js') < detail.indexOf('/discover/ui/detail.js'));
  const markets = groups.markets.map(path);
  assert.ok(markets.indexOf('/quant/engines/series-sampling.js') < markets.indexOf('/discover/ui/market-detail.js'));
});

test('jede Route aus app.js, die ein nachgeladenes Modul braucht, steht in Lazy.ROUTES', () => {
  const app = read('discover/app.js');
  assert.match(app, /D\.Lazy&&D\.Lazy\.forRoute\(parts\)/);
  for (const [route, name] of [['s', 'detail'], ['maerkte', 'markets'], ['daten', 'daten'], ['einzeln', 'feed']]) {
    assert.deepEqual(Lazy.ROUTES[route], [name]);
    assert.ok(groups[name].length > 0);
  }
  assert.deepEqual(Lazy.WARM.slice().sort(), Object.keys(groups).sort());
  // die Hash-Routen, die forRoute abdeckt, sind genau die, die app.js nicht als Startseite behandelt
  const nonHome = app.match(/!\/\^\(([^)]*)\)\$\/\.test\(parts\[0\]/)[1].split('|');
  for (const route of Object.keys(Lazy.ROUTES)) assert.ok(nonHome.includes(route), route);
  assert.match(html, new RegExp('\\^\\(' + nonHome.join('\\|') + '\\)\\$'), 'index.html entscheidet ueber die Startseiten-Route anders als app.js');
});

test('Startseiten-Skripte greifen auf nachgeladene Module nur aus Routen-Code zu', () => {
  // Module, die erst auf ihrer Route (oder im Vorladen) vorhanden sind, und die einzigen Dateien, die sie ansprechen duerfen.
  const lazyModules = {
    'Views.Detail|V.Detail|D.Detail': ['discover/app.js', 'discover/ui/europe.js'],
    'MarketDetail': ['discover/app.js'],
    'MarketIntelligence': ['discover/ui/markets.js'],
    'MarketBarometer': ['discover/ui/markets.js'],
    'D\\.Daten|\\.Daten\\b': ['discover/app.js'],
    'D\\.Feed|\\.Feed\\b': ['discover/app.js'],
    'VUMarketPulse': ['discover/ui/markets.js'],
    'QuantCharts': [],
    'VUChartRanges': [],
    'VUInstrumentDirectory': ['discover/app.js'],
    'DetailFundamentals': [],
    'VUCompanyIntelligence': [],
    'ChartHistory': []
  };
  for (const [pattern, allowed] of Object.entries(lazyModules)) {
    const re = new RegExp('(?:' + pattern + ')');
    for (const src of eager) {
      const file = path(src).slice(1);
      if (!existsSync(join(root, file)) || allowed.includes(file)) continue;
      const code = read(file).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(line => !/^\s*\/\//.test(line)).join('\n');
      const hits = code.split('\n').filter(line => re.test(line) && !/["'][^"']*(Daten|Feed|Detail)[^"']*["']\s*[,)]|text:|href|class:|aria-label/.test(line));
      assert.deepEqual(hits.map(h => h.trim().slice(0, 80)), [], file + ' greift auf nachgeladenes Modul ' + pattern + ' zu');
    }
  }
});

function fakeDocument(templates, options = {}) {
  const appended = [];
  return {
    appended,
    readyState: 'complete',
    head: { appendChild(node) { appended.push(node); setTimeout(() => (options.fail && options.fail(node.src) ? node.onerror() : node.onload()), 1); } },
    getElementById(id) {
      const list = templates[id.replace('dx-lazy-', '')];
      return list ? { content: { querySelectorAll: () => list.map(src => ({ getAttribute: () => src })) } } : null;
    },
    createElement: () => ({ remove() {} }),
    handlers: {},
    addEventListener(name, fn) { this.handlers[name] = fn; }
  };
}
import vm from 'node:vm';
function instance(templates, options = {}, hash = '', handlers = {}) {
  const document = fakeDocument(templates, options);
  const context = { document, location: { hash }, setTimeout, clearTimeout, module: { exports: {} }, navigator: {}, addEventListener(name, fn) { handlers[name] = fn; }, removeEventListener() {} };
  context.globalThis = context;
  vm.runInNewContext(read('discover/ui/lazy.js'), context);
  return { api: context.module.exports, document };
}

test('Lazy.load: Skripte in Reihenfolge, async=false, einmal pro Adresse, Query ignoriert', async () => {
  const { api, document } = instance({ a: ['/x/1.js', '/x/2.js?v=abc'], b: ['/x/2.js', '/x/3.js'] });
  await api.load('a');
  assert.deepEqual(document.appended.map(n => n.src), ['/x/1.js', '/x/2.js?v=abc']);
  assert.ok(document.appended.every(n => n.async === false));
  await Promise.all([api.load('a'), api.load('b')]);
  assert.deepEqual(document.appended.map(n => n.src), ['/x/1.js', '/x/2.js?v=abc', '/x/3.js'], '2.js darf nicht ein zweites Mal geladen werden');
});

test('Lazy.load: unbekannte Gruppe lehnt ab, ein Ladefehler wird beim naechsten Aufruf erneut versucht', async () => {
  const { api, document } = instance({ a: ['/x/1.js', '/x/2.js'] }, { fail: src => src === '/x/2.js' && failing });
  var failing = true;
  await assert.rejects(api.load('nope'), /LAZY_GROUP_UNKNOWN/);
  await assert.rejects(api.load('a'), /LAZY_SCRIPT_FAILED:\/x\/2\.js/);
  failing = false;
  await api.load('a');
  assert.deepEqual(document.appended.map(n => n.src), ['/x/1.js', '/x/2.js', '/x/2.js'], 'nur das fehlgeschlagene Skript wird wiederholt');
});

test('Lazy.forRoute: Startseite und unbekannte Routen laden nichts, Detail laedt die Detailgruppe', async () => {
  const { api, document } = instance({ detail: ['/d.js'], markets: ['/m.js'], daten: ['/n.js'], feed: ['/f.js'] });
  await api.forRoute([]);
  await api.forRoute(['welten']);
  assert.equal(document.appended.length, 0);
  await api.forRoute(['s', 'US_REAL', 'NVDA']);
  assert.deepEqual(document.appended.map(n => n.src), ['/d.js']);
  await api.forRoute(['maerkte', 'QQQ']);
  assert.deepEqual(document.appended.map(n => n.src), ['/d.js', '/m.js']);
});

test('Lazy.settled / onHome: Startseite wartet auf die ersten Karten, andere Routen nicht', async () => {
  const home = instance({}, {}, '');
  assert.equal(home.api.onHome(), true);
  assert.equal(instance({}, {}, '#/s/US_REAL/NVDA').api.onHome(), false);
  assert.equal(instance({}, {}, '#/maerkte').api.onHome(), false);
  assert.equal(instance({}, {}, '#/c/US_REAL/top-10').api.onHome(), false);
  const other = instance({}, {}, '#/welten');
  await Promise.race([other.api.settled(), new Promise((_, reject) => setTimeout(() => reject(new Error('settled haengt')), 3000))]);
});

test('Lazy.image setzt die Adresse erst nach settled', async () => {
  const { api } = instance({}, {}, '#/welten');
  const img = {};
  api.image(img, '/a.webp');
  assert.equal(img.src, undefined);
  await api.settled();
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal(img.src, '/a.webp');
});

test('App-Konzept 2: index.html rendert den Platzhalter der Aktie des Tages vor; der Kopf (Frage, Suche, Genres) entsteht in home.js', () => {
  const home = read('discover/home.js');
  const css = read('discover/ui/reihen.css');
  const reihen = read('discover/ui/reihen.js');
  // Prototyp „v-discover“: der erste Bildschirm ist die Aktie des Tages (520 px), kein Kopf mit Frage und Suche.
  const shell = html.match(/<div class="v2-home vu-ui">[\s\S]*?<\/main>/)[0];
  assert.match(shell, /<section class="dr-sec dr-bb dp-hero dp-hero--wait" data-static aria-label="Heute im Blick">/);
  assert.doesNotMatch(shell, /dv3-intro|<h1\b/, 'kein vorgerenderter Kopf mehr');
  assert.match(css, /\.dp-hero\{position:relative;height:520px;/, 'Platzhalter und Aktie des Tages sind gleich hoch');
  assert.match(reihen, /var bb = wait0 \|\| h\('section', 'dr-sec dr-bb dp-hero dp-hero--wait'/, 'reihen.js uebernimmt den Platzhalter');
  assert.match(read('discover/app.js'), /querySelector\('#v2-shell \.v2-home>\[data-static\]'\)/, 'app.js behaelt den vorgerenderten Platzhalter');
  // Der Kopf der Genre-Ansicht (Konzept „Reihe für Reihe“): Frage, Suche mit Atlas, Genre-Chips.
  for (const text of ['Was bewegt ', 'die Börse heute?', 'Alle', 'Kursbewegung', 'Unternehmen', 'Themen', 'Indizes', 'Aktie, Thema oder Frage …']) {
    assert.ok(home.includes(text), 'home.js ohne: ' + text);
  }
  for (const genre of ['alle', 'kursbewegung', 'unternehmen', 'themen', 'indizes']) assert.ok(home.includes("'" + genre + "'"), genre);
  assert.ok(home.includes("'#/reihen'"), 'Chip ▦ fuehrt zu Alle Reihen');
  for (const cls of ['dv3-intro', 'vu-ltag dv3-asof', 'vu-lt', 'vu-lead dr-genre-lead', 'v2-search-prompt', 'v2-search-arrow', 'dr-genres vu-chips', 'vu-chip', 'vu-chip dr-genres__all']) {
    assert.ok(home.includes("'" + cls + "'"), cls);
  }
  // Ohne Genre stehen Suche und Genres im Block „Alle N Reihen“ der Startseite.
  for (const g of ['kursbewegung', 'unternehmen', 'themen', 'indizes']) assert.ok(reihen.includes("['" + g + "'"), 'Genre im Block Alle Reihen: ' + g);
  assert.match(reihen, /class="v2-search-prompt dp-find"/);
  // Kopf durchsichtig ueber der Aktie des Tages und Reiter im Inhalt (assets/site-navigation.js liest die Schalter).
  assert.match(html, /h\.setAttribute\("data-vu-bleed",""\);h\.setAttribute\("data-vu-tabs","inhalt"\)/);
});

test('Redesign D01: kein Kopfbild mehr - nichts wird vorgeladen, die Skripte warten auf kein Bild', () => {
  assert.doesNotMatch(html, /hero-visuals\/discover\.webp/);
  assert.doesNotMatch(html, /STAGE_MS=/);
});

test('Lazy.watch: wer eine Aktienkarte oder einen Maerkte-Link beruehrt, bekommt die Gruppe sofort (ohne auf Ruhe zu warten)', async () => {
  const handlers = {};
  const { api, document } = instance({ detail: ['/d.js'], markets: ['/m.js'], daten: ['/n.js'], feed: ['/f.js'] }, {}, '', handlers);
  const link = href => ({ closest: () => ({ getAttribute: () => href }) });
  api.watch();
  assert.equal(document.appended.length, 0, 'ohne Eingabe wird nichts vorgeladen');
  assert.deepEqual(Array.from(api.routeOf(link('#/s/US_REAL/NVDA'))), ['s', 'US_REAL', 'NVDA']);
  assert.equal(api.routeOf(link('/quant/')), null);
  assert.equal(api.routeOf({}), null);
  handlers.pointerdown({ target: link('#/s/US_REAL/NVDA') });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(document.appended.map(n => n.src), ['/d.js']);
  handlers.mouseover({ target: link('#/maerkte/QQQ') });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.deepEqual(document.appended.map(n => n.src), ['/d.js', '/m.js']);
  handlers.mouseover({ target: link('#/welten') });
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(document.appended.length, 2, 'Startseiten-Ziele laden keine Gruppe');
});

test('Lazy.watch: Datensparmodus und 2G laden nichts im Voraus', () => {
  const handlers = {};
  const document = fakeDocument({ detail: ['/d.js'] });
  const context = { document, location: { hash: '' }, setTimeout, clearTimeout, module: { exports: {} }, navigator: { connection: { saveData: true } }, addEventListener(name, fn) { handlers[name] = fn; }, removeEventListener() {} };
  context.globalThis = context;
  vm.runInNewContext(read('discover/ui/lazy.js'), context);
  context.module.exports.watch();
  assert.deepEqual(Object.keys(handlers), []);
});

/* Startreihenfolge in index.html: das Skript im Kopf wird mit einem Mini-DOM ausgefuehrt. */
function runLoader(hash, { metaBody } = {}) {
  const source = html.match(/<script>(\(function\(w,d\)\{var home=[\s\S]*?)<\/script>/)[1];
  const calls = [], appended = [], listeners = {};
  const template = { content: { querySelectorAll: () => ['/a.js', '/b.js'].map(src => ({ getAttribute: () => src })) } };
  const meta = metaBody || { home: [{ universeId: 'US_REAL', chunks: ['/discover/data/home/US_REAL.json', '/discover/data/home/US_REAL.2.json'] }], realtime: { available: true, intraday: { index: '/quant/data/market/intraday/index.json' } } };
  const respond = url => ({ ok: true, url, clone: () => ({ json: async () => (url === '/discover/data/meta.json' ? meta : { pairs: [{ base: 'EUR', quote: 'USD', file: 'EURUSD.json' }] }) }) });
  const window = { fetch: (url, options) => { calls.push([url, options && options.cache]); return Promise.resolve(respond(url)); } };
  const document = {
    documentElement: {}, head: { appendChild: n => appended.push(n) },
    createElement: tag => ({ tag, setAttribute(k, v) { this[k] = v; } }),
    getElementById: id => (id === 'dx-start' ? template : null),
    addEventListener: (name, fn) => { listeners[name] = fn; }
  };
  const timers = [];
  vm.runInNewContext(source, { window, document, location: { hash }, setTimeout: (fn, ms) => timers.push([fn, ms]) });
  return { window, calls, appended, listeners, timers, original: window.fetch };
}
const tick = () => new Promise(resolve => setImmediate(resolve));

test('Startseite: meta.json und Kalender sofort, Skripte und Daten starten, sobald das Dokument gelesen ist', async () => {
  const { calls, appended, timers, window } = runLoader('');
  assert.deepEqual(calls, [['/discover/data/meta.json', 'no-cache'], ['/quant/config/market-calendar.json', 'no-cache']]);
  assert.equal(appended.filter(n => n.tag === 'link').length, 0, 'kein Kopfbild');
  assert.equal(timers.length, 0);
  assert.equal(appended.filter(n => n.tag === 'script').length, 0, 'vor dem Lesen startet nichts');
  window.__vuParsed(); await tick(); await tick();
  assert.deepEqual(appended.filter(n => n.tag === 'script').map(n => [n.src, n.async]), [['/a.js', false], ['/b.js', false]]);
  const urls = calls.map(c => c[0]);
  for (const url of ['/discover/data/home/US_REAL.json', '/quant/data/market/intraday/index.json', '/discover/live/im-blick-US_REAL.json',
    '/quant/config/fx-license.json', '/quant/data/market/fx/ecb/index.json', '/quant/data/market/fx/ecb/EURUSD.json']) assert.ok(urls.includes(url), url);
  // Ladezeit (10.12.2026): die Marktsektion steht weit unter den Postern und laedt ihre Daten erst nach Lazy.settled(); kein Vorladen im Kopf.
  for (const url of ['/quant/data/market/multi-asset/snapshot.json', '/quant/config/multi-asset.json']) assert.ok(!urls.includes(url), url + ' wird nicht vorgeladen');
  assert.equal(urls.filter(u => u === '/discover/data/home/US_REAL.json').length, 1);
  // Cache-Modi wie bei den spaeteren Aufrufen: loadJSON = no-cache, Verzeichnis und Wechselkurse = Standard
  const mode = Object.fromEntries(calls.map(c => [c[0], c[1]]));
  assert.equal(mode['/discover/data/home/US_REAL.json'], 'no-cache');
  assert.equal(mode['/quant/data/market/intraday/index.json'], undefined);
  assert.equal(mode['/quant/data/market/fx/ecb/EURUSD.json'], undefined);
});

test('Startseite: der spaetere fetch() derselben Adresse bekommt die vorgeholte Antwort - genau einmal', async () => {
  const { calls, window, appended } = runLoader('#/');
  const before = calls.length;
  const first = await window.fetch('/discover/data/meta.json', { cache: 'no-cache' });
  assert.equal(calls.length, before, 'kein zweiter Abruf');
  assert.equal(first.url, '/discover/data/meta.json');
  await window.fetch('/discover/data/meta.json', { cache: 'no-cache' });
  assert.equal(calls.length, before + 1, 'die zweite Anfrage geht normal ins Netz');
  await window.fetch('/other.json');
  assert.equal(calls.at(-1)[0], '/other.json');
  assert.equal(appended.length, 0, 'kein Kopfbild');
});

test('andere Routen: kein Kopfbild, keine vorgeholten Daten, fetch bleibt unveraendert, Skripte starten nach dem Lesen', async () => {
  for (const hash of ['#/s/US_REAL/NVDA', '#/maerkte', '#/s/EUROPE/ref_ALV_DE_XETR', '#/daten', '#/einzeln/US_REAL', '#/swipen', '#/watchlist', '#/settings', '#/thema/ki']) {
    const { calls, appended, window, original } = runLoader(hash);
    assert.deepEqual(calls, [], hash);
    assert.equal(window.fetch, original, hash + ': fetch darf nicht ersetzt werden');
    assert.equal(appended.filter(n => n.tag === 'link').length, 0, hash);
    assert.equal(appended.length, 0);
    window.__vuParsed();
    assert.deepEqual(appended.map(n => n.src), ['/a.js', '/b.js'], hash);
  }
});

test('Meta ohne Intraday-Freigabe: kein Verzeichnis-Abruf; fehlerhafte Meta bricht den Start nicht', async () => {
  const noRealtime = runLoader('', { metaBody: { home: [{ universeId: 'US_REAL', chunks: ['/discover/data/home/US_REAL.json'] }], realtime: { available: false } } });
  noRealtime.window.__vuParsed(); await tick(); await tick();
  assert.ok(!noRealtime.calls.some(c => /intraday\/index/.test(c[0])));
  const broken = runLoader('', { metaBody: {} });
  broken.window.__vuParsed(); await tick(); await tick();
  assert.equal(broken.appended.filter(n => n.tag === 'script').length, 2);
});

test('Tipp auf die vorgerenderte Suche vor dem Skriptstart wird gemerkt, spaeter nicht mehr', () => {
  const { listeners, window } = runLoader('');
  const target = { closest: selector => (selector === '[data-static] .v2-search-prompt' ? {} : null) };
  listeners.click({ target: { closest: () => null } });
  assert.equal(window.__vuSearchTap, undefined);
  listeners.click({ target });
  assert.equal(window.__vuSearchTap, 1);
  assert.match(read('discover/home.js'), /__vuSearchTap[\s\S]{0,80}ctx\.openSearch\(\)/);
});

test('Taste "/" vor dem Skriptstart wird ebenfalls gemerkt - nicht aber im Eingabefeld oder ohne vorgerenderten Kopf', () => {
  const body = html.match(/d\.addEventListener\("keydown"[\s\S]*?,true\);/)[0];
  const run = (key, tag, hasStatic) => {
    const state = { tap: undefined, prevented: false };
    const handlers = {};
    const document = { addEventListener: (name, fn) => { handlers[name] = fn; }, querySelector: () => (hasStatic ? {} : null) };
    vm.runInNewContext(body.replace(/^d\./, 'document.'), { document, w: state, window: state, d: document });
    handlers.keydown({ key, target: { tagName: tag }, preventDefault() { state.prevented = true; } });
    return state;
  };
  assert.equal(run('/', 'BODY', true).__vuSearchTap, 1);
  assert.equal(run('/', 'BODY', true).prevented, true);
  assert.equal(run('/', 'INPUT', true).__vuSearchTap, undefined, 'im Eingabefeld bleibt "/" ein Zeichen');
  assert.equal(run('a', 'BODY', true).__vuSearchTap, undefined);
  assert.equal(run('/', 'BODY', false).__vuSearchTap, undefined, 'nach dem Start uebernimmt search.js die Taste');
});

test('Lazy.settled auf der Startseite: erst nach vu-home-drawn - auch wenn das Ereignis vor dem ersten Aufruf kam', async () => {
  const early = instance({}, {}, '');
  early.document.handlers['vu-home-drawn']();
  await Promise.race([early.api.settled(), new Promise((_, reject) => setTimeout(() => reject(new Error('settled haengt')), 3000))]);

  const late = instance({}, {}, '');
  let done = false;
  late.api.settled().then(() => { done = true; });
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(done, false, 'ohne gezeichnete Karten bleibt die Seite nicht "zur Ruhe gekommen"');
  late.document.handlers['vu-home-drawn']();
  await new Promise(resolve => setTimeout(resolve, 400));
  assert.equal(done, true);
});

test('Lazy.watch: Vorladen im Leerlauf nur auf der Startseite', async () => {
  for (const [hash, expected] of [['', ['/d.js', '/m.js', '/n.js', '/f.js']], ['#/s/US_REAL/NVDA', []]]) {
    const handlers = {};
    const { api, document } = instance({ detail: ['/d.js'], markets: ['/m.js'], daten: ['/n.js'], feed: ['/f.js'] }, {}, hash, handlers);
    api.watch();
    handlers.keydown({ target: {} });
    if (!hash) document.handlers['vu-home-drawn']();
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.deepEqual(document.appended.map(n => n.src), expected, hash || 'Startseite');
  }
});

test('Lazy: Release-Stempel (?v= von detail.js) geht an die uebrigen Skripte; ohne Stempel bleiben Adressen unveraendert', async () => {
  const stamped = instance({ detail: ['/q/charts.js', '/discover/ui/detail.js?v=abc123def4567890'], markets: ['/m.js', '/x.js?v=keep'] });
  await stamped.api.load('detail'); await stamped.api.load('markets');
  assert.deepEqual(stamped.document.appended.map(n => n.src), ['/q/charts.js?v=abc123def4567890', '/discover/ui/detail.js?v=abc123def4567890', '/m.js?v=abc123def4567890', '/x.js?v=keep']);
  const plain = instance({ detail: ['/q/charts.js'] });
  await plain.api.load('detail');
  assert.deepEqual(plain.document.appended.map(n => n.src), ['/q/charts.js']);
});

test('Lazy: Ladefehler laedt die Seite genau einmal neu', async () => {
  const store = {}; let reloads = 0;
  const document = fakeDocument({ a: ['/x.js'] }, { fail: () => true });
  const context = { document, location: { hash: '', reload() { reloads++; } }, sessionStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    setTimeout, clearTimeout, module: { exports: {} }, navigator: {}, addEventListener() {}, removeEventListener() {} };
  context.globalThis = context;
  vm.runInNewContext(read('discover/ui/lazy.js'), context);
  await assert.rejects(context.module.exports.load('a'), /LAZY_SCRIPT_FAILED/);
  await assert.rejects(context.module.exports.load('a'), /LAZY_SCRIPT_FAILED/);
  assert.equal(reloads, 1);
});

test('Lazy.load waehrend des Parsens (readyState loading) wartet auf DOMContentLoaded und liest die Gruppe vollstaendig', async () => {
  const templates = { detail: ['/d1.js'] };
  const { api, document } = instance(templates);
  document.readyState = 'loading';
  const done = api.load('detail');
  await new Promise(resolve => setTimeout(resolve, 20));
  assert.equal(document.appended.length, 0, 'vor DOMContentLoaded darf nichts gelesen werden');
  templates.detail.push('/d2.js');          // der Parser liefert den Rest der Gruppe nach
  document.readyState = 'interactive';
  document.handlers.DOMContentLoaded();
  await done;
  assert.deepEqual(document.appended.map(n => n.src), ['/d1.js', '/d2.js']);
});

test('index.html: __vuParsed() steht hinter allen Templates, am Dokumentende', () => {
  const call = html.indexOf('window.__vuParsed&&window.__vuParsed()');
  for (const name of ['dx-start', 'dx-lazy-detail', 'dx-lazy-markets', 'dx-lazy-daten', 'dx-lazy-feed']) assert.ok(html.indexOf('<template id="' + name + '">') < call, name);
  assert.ok(call > html.lastIndexOf('</template>'));
  assert.equal(html.split('window.__vuParsed&&').length, 2);
});
