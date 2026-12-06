// Ladezeit 06.12.2026 (ersetzt K3, Owner 07.11.2026, Tempo): Ein Chart-Deep-Link holt den veroeffentlichten Schluss (kleine Datei) per Preload aus dem <head>,
// das grosse Instrument-Dokument (by-ticker, ~115 KB uebertragen) aber nicht mehr: es startet mit app.js und konkurriert nicht mit Skripten und Kurs um die Leitung.
// Der Preload muss exakt die Adresse treffen, die die Seite spaeter mit fetch() liest, sonst laedt der Browser doppelt.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const require = createRequire(import.meta.url);
const M = require('../engine/model.js');
const Identity = require('../../core/identity.js');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app.js', import.meta.url), 'utf8');
const script = html.match(/<!-- Veroeffentlichter Schluss[^\n]*\n<script>([\s\S]*?)<\/script>/)[1];
const indexScript = html.match(/<script>(if\(!\/\^#[\s\S]*?index-v1\.json[\s\S]*?)<\/script>/)[1];

function run(code, hash, win = {}) {
  const appended = [];
  const document = {createElement: () => ({}), head: {appendChild: l => appended.push(l)}};
  vm.runInNewContext(code, {location: {hash}, document, decodeURIComponent, window: win, VUCore: win.VUCore});
  return appended;
}
const withCore = {VUCore: {Identity}};

test('Preload des veroeffentlichten Schlusses: Adresse gleich loadPublishedClose, Ticker wie parseRoute normalisiert', () => {
  assert.ok(app.includes('fetchJSON("/quant/data/market/discover-series/" + id + ".json")') && app.includes('global.VUCore.Identity.securityIdForTicker(ticker)'), 'app.js liest dieselbe Adresse');
  for (const [hash, t] of [['#/chart/NVDA', 'NVDA'], ['#/chart/brk.b/studio', 'BRK.B'], ['#chart/msft?x=1', 'MSFT']]) {
    const [l] = run(script, hash, withCore);
    assert.equal(l.href, '/quant/data/market/discover-series/' + Identity.securityIdForTicker(t) + '.json');
    assert.equal(M.parseRoute(hash).ticker, t);
    assert.equal(l.rel, 'preload'); assert.equal(l.as, 'fetch'); assert.equal(l.crossOrigin, 'anonymous');
  }
});

test('kein Preload ohne gueltigen Ticker oder ohne core/identity.js', () => {
  for (const hash of ['', '#/', '#/screener', '#/chart/', '#/chart/<script>', '#/chart/ABCDEFGHIJKLMN']) assert.equal(run(script, hash, withCore).length, 0, hash);
  assert.equal(run(script, '#/chart/NVDA', {}).length, 0, 'ohne VUCore kein Preload (keine eigene Identitaetsbildung)');
});

test('das Instrument-Dokument wird nicht mehr aus dem Kopf vorgeladen, index-v1.json nur ausserhalb der Chart-Ansicht', () => {
  assert.ok(!/technical-signals-v1\/by-ticker/.test(html), 'kein Instrument-Preload im Kopf');
  assert.deepEqual(run(indexScript, '#/chart/NVDA').length, 0, 'Chart-Deep-Link: kein index-v1.json-Preload');
  for (const hash of ['', '#/', '#/screener']) { const [l] = run(indexScript, hash); assert.equal(l.href, '/technical/data/index-v1.json', hash); assert.equal(l.as, 'fetch'); }
  assert.ok(!/<link rel="preload" as="fetch"[^>]*index-v1\.json/.test(html), 'kein statischer Preload mehr');
});

test('der Kopfkurs steht aus dem veroeffentlichten Schluss, bevor das Instrument-Dokument da ist', () => {
  const i = app.indexOf('publishedP.then(function (pub0)');
  assert.ok(i > 0, 'publishedP setzt den Kopfkurs frueh');
  assert.ok(i < app.indexOf('var headP = Promise.all([instrumentP, publishedP])'), 'vor dem gemeinsamen Warten');
  assert.match(app.slice(i, i + 400), /head\.setPrice\(\{ value: pub0\.value/);
});
