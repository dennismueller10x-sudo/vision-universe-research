import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const G = createRequire(import.meta.url)('../../assets/vu-gestures.js');
test('edge exclusive to first 20px and primary left pointer', () => {
  for (const x of [0, 10, 20]) assert.equal(G.edgeStart(x, true, 0), true);
  for (const x of [-1, 20.01, 80]) assert.equal(G.edgeStart(x, true, 0), false);
  assert.equal(G.edgeStart(10, false, 0), false); assert.equal(G.edgeStart(10, true, 2), false);
});
test('horizontal intent; vertical scroll, leftward movement and jitter', () => {
  assert.equal(G.intent(4, 5), 'pending'); assert.equal(G.intent(30, 10), 'back');
  assert.equal(G.intent(10, 30), 'cancel'); assert.equal(G.intent(-30, 0), 'cancel');
});
test('35% threshold inclusive, cancel always springs back; no velocity shortcut', () => {
  assert.equal(G.release(136.49, 390, false), false); assert.equal(G.release(136.5, 390, false), true);
  assert.equal(G.release(390, 390, true), false); assert.equal(G.release(0, 0, false), false);
});
test('sheet snap points and abort preserve previous detent', () => {
  assert.equal(G.sheetTarget(186, 844, false, false), 'close');
  assert.equal(G.sheetTarget(-102, 844, false, false), 'full');
  assert.equal(G.sheetTarget(10, 844, false, false), 'half');
  assert.equal(G.sheetTarget(400, 844, true, true), 'full');
  assert.equal(G.sheetTarget(-400, 844, false, true), 'half');
});
test('reduced motion removes settling animation without changing thresholds', () => {
  assert.equal(G.duration(true), 0); assert.equal(G.duration(false), 240);
  assert.equal(G.release(140, 390, false), true);
});
test('K1: native edge flag only from the iOS app user agent', () => {
  assert.equal(G.nativeEdge('Mozilla/5.0 (iPhone) VUApp/1 VUEdge/1'), true);
  assert.equal(G.nativeEdge('Mozilla/5.0 (Linux; Android) VUApp/1'), false);
  assert.equal(G.nativeEdge(''), false);
  // Ersatz, wenn die native Geste nicht greift: gleiche Regel wie VUEdgeRule (35 % oder schneller Wisch ab 10 %)
  assert.equal(G.edgeSwipe(140, 10, 900, 390), true); assert.equal(G.edgeSwipe(60, 5, 80, 390), true);
  for (const a of [[60, 5, 400, 390], [140, 200, 200, 390], [-140, 0, 100, 390], [20, 0, 10, 390]]) assert.equal(G.edgeSwipe(...a), false, a.join());
});
test('K1: nav state for the native gesture (Navigation API keys, home, sheet)', () => {
  const entries = [{key: 'a', index: 0}, {key: 'b', index: 1}, {key: 'c', index: 2}];
  const nav = {currentEntry: entries[1], entries: () => entries, canGoForward: true};
  assert.deepEqual(G.navState(nav, null, false, false), {type: 'vu:nav-state', back: true, forward: true, key: 'b', backKey: 'a', forwardKey: 'c'});
  const home = G.navState({currentEntry: entries[0], entries: () => entries, canGoForward: false, canGoBack: false}, null, false, true);
  assert.equal(home.back, false); assert.equal(home.backKey, null);
  const sheet = G.navState(nav, null, true, true);
  assert.equal(sheet.back, true); assert.equal(sheet.forward, false); assert.equal(sheet.key, 'b#sheet'); assert.equal(sheet.backKey, 'b');
  const old = G.navState(undefined, {href: 'https://research.visionuniverse.de/quant/#/aktie/NVDA'}, false, false);
  assert.equal(old.key, 'https://research.visionuniverse.de/quant/#/aktie/NVDA'); assert.equal(old.forward, false); assert.equal(old.backKey, null);
});
test('K4: Tipp-Gefuehl nur in der App; Fliesstext bleibt markierbar', async () => {
  const css = (await import('node:fs')).readFileSync(new URL('../../assets/vu-gestures.css', import.meta.url), 'utf8');
  const k4 = css.slice(css.indexOf('/* K4'));
  for (const line of k4.split('\n').filter(l => /^\[data|^@media/.test(l))) assert.match(line, /\[data-vu-gestures\]/);
  assert.match(k4, /touch-action:manipulation/);
  assert.match(k4, /:active\{opacity:\.62;transition:opacity 0s\}/);
  assert.doesNotMatch(k4, /(^|[,{\s])p[,{\s]|body\{[^}]*user-select:none/);
});
test('K5: nur deutliche, schnelle, waagrechte Wische wechseln den Tab', () => {
  assert.equal(G.swipeTab(-80, 10, 300), 1); assert.equal(G.swipeTab(90, -20, 300), -1);
  assert.equal(G.swipeTab(-60, 0, 300), 0, 'zu kurz');
  assert.equal(G.swipeTab(-100, 50, 300), 0, 'zu schraeg (Scrollen)');
  assert.equal(G.swipeTab(-200, 0, 900), 0, 'zu langsam (Ziehen/Lesen)');
  assert.equal(G.neighbour(['a', 'b', 'c'], 'b', 1), 'c'); assert.equal(G.neighbour(['a', 'b'], 'a', -1), null); assert.equal(G.neighbour(['a'], 'x', 1), null);
});

// Nachbau eines Browser-Verlaufs: history + location, mit location.replace und Traversieren.
function fakeWindow() {
  const list = [{url: '/willkommen/', state: null}]; let i = 0;
  const history = {get length() { return list.length; }, get state() { return list[i].state; },
    pushState(state, _t, url) { list.splice(i + 1); list.push({url: url || list[i].url, state}); i++; },
    replaceState(state, _t, url) { list[i] = {url: url || list[i].url, state}; }};
  return {win: {history, get location() { return {href: list[i].url}; }}, link(url) { list.splice(i + 1); list.push({url, state: null}); i++; }, replace(url) { list[i] = {url, state: null}; }, go(n) { i += n; }};
}
test('Zurueck ohne Navigation API (iOS vor 26.2): Verlauf ueber Produktgrenzen, Ersetzen, Zurueck, Vor', () => {
  const b = fakeWindow(), mem = {}, store = {getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = v; }};
  // Jede Seite ist ein neues Dokument: neuer Tracker, gleicher sessionStorage und Verlauf.
  const {pushState, replaceState} = b.win.history;
  const load = () => { Object.assign(b.win.history, {pushState, replaceState}); return G.historyTracker(b.win, store); };
  let t = load(); assert.equal(t.canGoBack, false); assert.equal(t.canGoForward, false);
  b.link('/quant/#/'); t = load(); assert.equal(t.canGoBack, true, 'erste Seite eines neuen Produkts hat ein Zurueck');
  b.link('/aktie/#/NVDA'); t = load(); assert.equal(t.entries().length, 3);
  b.replace('/aktie/#/AMD'); t = load(); assert.equal(t.entries().length, 3, 'location.replace haengt nichts an');
  assert.deepEqual(t.entries().map(e => e.url), ['/willkommen/', '/quant/#/', '/aktie/#/AMD']);
  b.win.history.replaceState(null, '', '/aktie/#/AMD/score'); assert.equal(t.currentEntry.index, 2, 'replaceState(null) der Seite verliert die Kennung nicht');
  b.go(-1); t = load(); assert.equal(t.currentEntry.index, 1); assert.equal(t.canGoForward, true);
  b.go(-1); t = load(); assert.equal(t.canGoBack, false); b.go(2); t = load(); assert.equal(t.canGoForward, false); assert.equal(t.canGoBack, true);
  b.go(-2); t = load(); b.link('/news/'); t = load(); assert.deepEqual(t.entries().map(e => e.url), ['/willkommen/', '/news/']);
  b.win.history.pushState({akSheet: 'x'}, ''); assert.equal(t.currentEntry.index, 2); assert.equal(b.win.history.state.akSheet, 'x');
});
test('Ohne Verlauf fuehrt Zurueck eine Ebene hoeher und nie auf dieselbe Seite', () => {
  assert.equal(G.parentPath('/quant/'), '/quant/'); assert.equal(G.parentPath('/aktie/'), '/willkommen/'); assert.equal(G.parentPath('/konto/anmelden/'), '/willkommen/');
});
test('Automatische Weiterleitungen ersetzen den Verlaufseintrag (sonst Zurueck-Falle)', async () => {
  const read = p => (fsRead(new URL('../../' + p, import.meta.url), 'utf8')), {readFileSync: fsRead} = await import('node:fs');
  assert.doesNotMatch(read('konto/konto.js'), /[^\w]go\('\/konto\/anmelden/);
  assert.match(read('mein-dashboard/dashboard.js'), /location\.replace\('\/konto\/anmelden\/\?next=/);
  assert.match(read('insights/marktbriefing/index.html'), /location\.replace\("\/willkommen\/#marktbriefing"\)/);
});
