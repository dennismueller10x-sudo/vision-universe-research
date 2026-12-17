import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
/* Ladezeit 06.12.2026: Der Absatz im Kopf der Top-10-Reihe (LCP-Element der Discover-Startseite) ist hoechstens 0,6 s nach DOMContentLoaded und 3 s absolut versteckt,
   ohne JS nie, bei Fehlern und bei Schrift im Cache sofort sichtbar. prefers-reduced-motion darf das Zeigen nicht verhindern (das Skript haengt nicht an der Animation). */
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const css = readFileSync(new URL('../ui/reihen.css', import.meta.url), 'utf8');
const script = html.match(/<!-- dx-fw:[\s\S]*?-->\n<script>([\s\S]*?)<\/script>/)[1];

function run({fonts, store = {}, loading: ready = true, throwOnAdd = false} = {}) {
  const timers = [], frames = [], listeners = [], cls = new Set(); let setItem = null;
  const documentElement = {classList: {add: c => { if (throwOnAdd) throw new Error('x'); cls.add(c); }, remove: c => cls.delete(c)}};
  const w = {localStorage: {getItem: k => (k in store ? store[k] : null), setItem: (k, v) => { setItem = [k, v]; }}, setTimeout: (f, ms) => timers.push({f, ms})};
  vm.runInNewContext(script, {document: {documentElement, fonts, readyState: ready ? 'loading' : 'complete', addEventListener: (n, f) => listeners.push({n, f})}, window: w, Date});
  return {cls, timers, listeners, setItem: () => setItem};
}
const loading = () => { let ok, no; const p = new Promise((a, b) => { ok = a; no = b; }); return {fonts: {load: () => p}, ok, no}; };

test('versteckt wird nur mit JS: Klasse html.dx-fw wird vom Skript gesetzt, die Regel haengt an ihr', () => {
  assert.match(css, /\.dx-fw \.dp-home \.dr-sec--top10 \.dp-sh p\{visibility:hidden;animation:dx-fw-off 0s linear 3s forwards\}/);
  assert.ok(!/\.dp-sh p\{[^}]*visibility:hidden/.test(css.replace(/\.dx-fw[^{]*\{[^}]*\}/g, '')), 'keine Regel versteckt den Absatz ohne die Klasse');
  assert.ok(!/<html[^>]*dx-fw/.test(html), 'die Klasse steht nicht statisch im HTML');
});
test('Schrift kommt: Klasse faellt weg, Merker wird gesetzt', async () => {
  const l = loading(), r = run({fonts: l.fonts});
  assert.ok(r.cls.has('dx-fw')); l.ok(); await Promise.resolve(); await Promise.resolve();
  assert.ok(!r.cls.has('dx-fw')); assert.equal(r.setItem()[0], 'vu-inter-seen-v1');
});
test('Schrift kommt nie: 0,6 s nach DOMContentLoaded und 3 s absolut ist der Absatz da', () => {
  const l = loading(), r = run({fonts: l.fonts});
  assert.ok(r.timers.some(t => t.ms === 3000), 'absoluter Notanker 3 s');
  assert.equal(r.listeners.length, 1); assert.equal(r.listeners[0].n, 'DOMContentLoaded'); r.listeners[0].f();
  const cap = r.timers.find(t => t.ms === 600); assert.ok(cap, 'Deckel 0,6 s ab DOMContentLoaded');
  cap.f(); assert.ok(!r.cls.has('dx-fw')); assert.equal(r.setItem(), null, 'kein Merker ohne geladene Schrift');
});
test('Fehler in document.fonts, fehlendes document.fonts, Fehler beim Setzen: sofort sichtbar', async () => {
  const l = loading(), r1 = run({fonts: l.fonts}); l.no(); await Promise.resolve(); await Promise.resolve(); assert.ok(!r1.cls.has('dx-fw'));
  assert.ok(!run({fonts: undefined}).cls.has('dx-fw'), 'ohne document.fonts');
  assert.ok(!run({fonts: {load: () => { throw new Error('x'); }}}).cls.has('dx-fw'), 'load wirft');
  assert.ok(!run({fonts: loading().fonts, throwOnAdd: true}).cls.has('dx-fw'), 'classList wirft');
  const r5 = run({fonts: loading().fonts, loading: false}); assert.ok(r5.timers.some(t => t.ms === 600), 'Dokument schon geladen: Deckel 0,6 s ab Skript');
});
test('Schrift im Cache (Merker unter 10 min): nie versteckt; ein alter Merker zaehlt nicht', () => {
  assert.ok(!run({fonts: loading().fonts, store: {'vu-inter-seen-v1': String(Date.now() - 1000)}}).cls.has('dx-fw'));
  assert.ok(run({fonts: loading().fonts, store: {'vu-inter-seen-v1': String(Date.now() - 7e5)}}).cls.has('dx-fw'));
});
test('prefers-reduced-motion verhindert das Zeigen nicht: die Animation ist nur der zweite Anker, das Skript haengt nicht an ihr', () => {
  assert.match(readFileSync(new URL('../app.css', import.meta.url), 'utf8'), /prefers-reduced-motion:reduce\)\{\.dv2 \*\{[^}]*animation:none!important/);
  assert.ok(!/animationend|matchMedia|reduced/.test(script), 'Skript kennt keine Animation');
});
test('die Schrift ist vorgeladen (genau die Inter-Latin-Datei, woff2, crossorigin) und steht vor allen Stylesheets', () => {
  const m = html.match(/<link rel="preload" href="\/assets\/fonts\/inter-latin\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.ok(m); assert.ok(html.indexOf(m[0]) < html.indexOf('<link rel="stylesheet"'));
});
