import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

/* Startseite (/) = Startbildschirm und Führung der App (Owner 28.12.2026). Diese Tests halten fest, was die Seite leicht macht:
   wenige kleine Dateien, keine Dauer-Animation, ohne JavaScript bleibt alles lesbar und jeder Weg ein normaler Link. */
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(join(root, p), 'utf8');
const css = read('assets/einstieg/einstieg.css'), html = read('index.html'), template = read('scripts/home/index.template.html');

test('index.html ist genau die Ausgabe des Generators', () => {
  const out = join(mkdtempSync(join(tmpdir(), 'home-')), 'index.html');
  execFileSync(process.execPath, [join(root, 'scripts/home/build-home.mjs'), '--out=' + out], { cwd: root });
  assert.equal(readFileSync(out, 'utf8'), html, 'neu bauen: node scripts/home/build-home.mjs');
  assert.doesNotMatch(html, /%%[A-Z0-9_]+%%/);
});

test('leicht: drei Skripte, keine Dauer-Animation, Bilder je Schema zusammen höchstens 600 KB', () => {
  assert.doesNotMatch(css, /infinite/);
  assert.deepEqual([...html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"/g)].map(m => m[1]).sort(), ['/assets/einstieg/einstieg.js', '/assets/pwa.js', '/assets/site-navigation.js']);
  assert.match(html, /<vu-navigation menu-only no-dock/);
  assert.match(html, /data-vu-menu-toggle/);
  const bilder = new Set([...(html + css).matchAll(/\/assets\/einstieg\/([a-z-]+\.webp)/g)].map(m => m[1]));
  assert.ok(bilder.size >= 8);
  // Je Handy eine helle und eine dunkle Aufnahme; geladen wird nur die sichtbare (display:none und loading="lazy").
  const hell = [...bilder].filter(b => b.endsWith('-hell.webp')), dunkel = [...bilder].filter(b => !b.endsWith('-hell.webp'));
  assert.deepEqual(hell.map(b => b.replace('-hell', '')).sort(), dunkel.filter(b => b !== 'erde.webp').sort());
  for (const satz of [hell, dunkel]) assert.ok(satz.reduce((n, b) => n + statSync(join(root, 'assets/einstieg', b)).size, 0) <= 600e3);
  for (const m of html.matchAll(/<img[^>]*\/assets\/einstieg\/[^>]*>/g)) assert.match(m[0], /loading="lazy"/, m[0]);
  assert.match(css, /prefers-reduced-motion/);
});

test('Einstieg: drei Sätze, vier Bilder der Führung, Wege als normale Links', () => {
  for (const t of ['Deine Aktien.', 'Deine Entscheidungen.', 'Unsere App.', 'Neu hier? App entdecken', 'Ich bin schon dabei', 'Kostenlos starten', 'Erst umsehen', 'Sparplan', 'ETFs', 'Förderung']) assert.ok(html.includes(t), t);
  assert.match(html, /href="\/konto\/registrieren\/\?plan=free"/);
  assert.match(html, /href="\/konto\/anmelden\/"/);
  assert.match(html, /href="\/willkommen\/"/);
  assert.equal((html.match(/<h1/g) || []).length, 1);
  for (const w of ['discover', 'quant', 'technical', 'fundamental', 'supertrader', 'hedgefonds', 'elliott', 'screener', 'vorsorge', 'preise', 'insights']) assert.ok(html.includes(`href="/${w}/"`), w);
  assert.doesNotMatch(template, /\d+,\d\d\s*€/, 'kein fester Pro-Preis');
});

test('Nur die installierte Web-App springt für Wiederkehrer auf Home, der Browser zeigt immer den Startbildschirm', () => {
  const m = html.match(/<script>(\(function\(\)\{try\{var l=localStorage[^<]+)<\/script>/);
  assert.ok(m, 'Weiche im Kopf');
  const run = ({ app = false, store = {}, search = '', hash = '' }) => {
    let ziel = null;
    new Function('localStorage', 'window', 'matchMedia', 'location', m[1])({ getItem: k => store[k] ?? null }, { navigator: {} }, () => ({ matches: app }), { search, hash, replace: u => { ziel = u; } });
    return ziel;
  };
  assert.equal(run({ store: { 'vu-einstieg-v1': '1' } }), null);
  assert.equal(run({ app: true }), null);
  assert.equal(run({ app: true, store: { 'vu-einstieg-v1': '1' } }), '/willkommen/');
  assert.equal(run({ app: true, store: { 'vu-account-session-v1': '1' } }), '/willkommen/');
  assert.equal(run({ app: true, store: { 'vu-einstieg-v1': '1' }, search: '?start' }), null);
});
