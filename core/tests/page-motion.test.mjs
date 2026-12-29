// K2 (Owner 07.11.2026, App-Gefuehl): Seitenwechsel gleiten vor/zurueck, Leiste bleibt stehen, Produktziele vorgeladen.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const css = readFileSync('assets/site-navigation.css', 'utf8');
const js = readFileSync('assets/site-navigation.js', 'utf8');

test('K2 · View Transitions nur ohne reduzierte Bewegung; Leiste und Kopf stehen', () => {
  const block = css.slice(css.indexOf('@media (prefers-reduced-motion:no-preference){\n  @view-transition'));
  assert.match(block, /@view-transition\{navigation:auto\}/);
  assert.match(block, /#vu-dock\{view-transition-name:vu-dock\}/);
  assert.match(block, /::view-transition-group\(vu-dock\),::view-transition-group\(vu-nav\)\{animation:none\}/);
  assert.match(block, /html::view-transition-new\(root\)\{animation:\.24s [^}]*vu-vt-in-right\}/);
  assert.match(css, /@media \(prefers-reduced-motion:reduce\)\{::view-transition-group\(\*\),::view-transition-old\(\*\),::view-transition-new\(\*\)\{animation:none!important\}\}/);
});

test('K2 · nur vorwaerts gleiten; zurueck (auch nach nativer App-Geste) und Neuladen ohne zweite Animation', () => {
  assert.match(js, /activation\.navigationType !== 'traverse' && activation\.navigationType !== 'reload'/);
  assert.match(js, /skip\(e\.viewTransition\); flag\(true\)/);
  assert.match(js, /addEventListener\('pagereveal', e => \{ if \(flag\(false\) && e\.viewTransition\) skip\(e\.viewTransition\); \}\)/);
});

test('K2 · ein abgebrochener Uebergang meldet keinen Fehler (ready.catch vor skipTransition)', () => {
  const line = js.split('\n').find(l => l.startsWith('    const skip = t =>'));
  assert.ok(line, 'skip-Helfer fehlt');
  const skip = new Function(line.replace(/^\s*const skip = /, 'return '))();
  const calls = [];
  skip({ready: {catch(fn) { calls.push('catch'); assert.equal(typeof fn, 'function'); fn(new Error('AbortError')); return this; }}, skipTransition() { calls.push('skip'); }});
  assert.deepEqual(calls, ['catch', 'skip'], 'ready.catch muss VOR skipTransition haengen (sonst bleibt die Ablehnung unbehandelt)');
  // Browser ohne ready: skipTransition laeuft trotzdem
  const none = []; skip({skipTransition() { none.push('skip'); }});
  assert.deepEqual(none, ['skip']);
});

test('K2 · Vorladen begrenzt: hoechstens 4 Ziele, nie Konto, nie bei Datensparen/2G, erst nach Ruhe', () => {
  assert.match(js, /urls\.slice\(0, 4\)/);
  assert.match(js, /!\/\^\\\/konto\\\/\/\.test\(u\.pathname\)/);
  assert.match(js, /c\.saveData \|\| \/\(\^\|-\)2g\$\/\.test/);
  assert.match(js, /not: \{href_matches: '\/konto\/\*'\}/);
  assert.match(js, /setTimeout\(\(\) => idle\(warm, \{timeout: 4000\}\), 3000\)/);
});

// Ladezeit-Monitor 25.12.2026 (Owner 27.12.2026): Das Vorwaermen der Produkt-Programme lief nach load + 6 s auf jeder Seite
// und brachte +26 bis +40 Requests ins erste Laden. Jetzt erst nach der ersten Nutzeraktion und nur fuer den Direktzugriff im Menue.
test('Vorwaermen des Programmcodes erst nach der ersten Nutzeraktion, nur Menue-Produkte', () => {
  assert.doesNotMatch(js, /setTimeout\(\(\) => idle\(warmCode[^)]*\), 6000\)/, 'kein Vorwaermen mehr per Zeitgeber nach load');
  assert.match(js, /const ACTIONS = \['pointerdown', 'touchstart', 'keydown', 'scroll', 'wheel'\];/);
  assert.match(js, /const laterCode = \(\) => ACTIONS\.forEach\(t => addEventListener\(t, firstAction, \{passive: true, capture: true\}\)\);/);
  const warm = js.match(/const WARM_PAGES = (\[[^\]]*\]);/);
  assert.ok(warm, 'WARM_PAGES fehlt');
  const pages = JSON.parse(warm[1].replaceAll("'", '"'));
  const quick = [...js.match(/<nav class="quick"[^>]*>(.*?)<\/nav>/)[1].matchAll(/href="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(pages, quick, 'vorgewaermt wird genau der Direktzugriff im Menue');
});

// Europa-QA WebKit/iPhone (Monitor-Lauf 52393707855): Ein Seitenwechsel mitten im Vorwaermen liess jeden restlichen Abruf als Fehler der
// Seite enden. Owner-Freigabe 29.12.2026 (docs/quality/ui-protection-revisions/vorwaermen-seitenwechsel-assets-site-navigation-js.json).
test('Vorwaermen haelt beim Start eines Seitenwechsels an und haengt seine Zuhoerer nur waehrend des Laufs an', () => {
  assert.match(js, /const quiet = u => fetch\(u, \{credentials: 'same-origin', priority: 'low', signal: stop \? stop\.signal : undefined\}\);/, 'Vorwaerm-Abrufe sind abbrechbar');
  const body = js.slice(js.indexOf('const warmCode = async () => {'), js.indexOf('/* Antippen laedt vor'));
  assert.match(body, /if \(e && e\.destination && e\.destination\.sameDocument\) return;/, 'Wechsel innerhalb der Seite halten nicht an');
  assert.match(body, /addEventListener\('beforeunload', halt\); if \(nav\) nav\.addEventListener\('navigate', halt\);/, 'Halt beim Start eines Seitenwechsels');
  assert.match(body, /\} finally \{\n\s*removeEventListener\('beforeunload', halt\); if \(nav\) nav\.removeEventListener\('navigate', halt\);/, 'Zuhoerer nur waehrend des Vorwaermens (bfcache)');
  assert.match(body, /for \(const page of WARM_PAGES\) \{\n\s*if \(halted\(\)\) return;/, 'nach dem Halt keine weitere Seite');
  assert.match(body, /i < refs\.length && !halted\(\); i \+= 3/, 'nach dem Halt keine weiteren Dateien');
  const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(ci, /QA_URL=http:\/\/127\.0\.0\.1:8798 QA_ENGINE=webkit-iphone13 QA_OUT=\S+ node scripts\/discover\/europe-continuity-live-qa\.mjs/, 'WebKit-Pruefung gegen den Release im Discover-Browserjob');
});
