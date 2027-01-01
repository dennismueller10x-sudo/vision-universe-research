// Einstieg der App (Owner 28.12.2026): Startbildschirm und Führung vor der Anmeldung, aus derselben Quelle wie research.visionuniverse.de/.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {withMarkup} from '../scripts/einstieg.mjs';
import {startFlow} from '../www/js/start-flow.js';

const html = fs.readFileSync(new URL('../www/index.html', import.meta.url), 'utf8'), main = fs.readFileSync(new URL('../www/js/main.js', import.meta.url), 'utf8');
const auth = signedIn => ({state: () => ({signedIn}), restore: async () => ({signedIn})});

test('Markup in index.html ist die Ausgabe des Erzeugers', () => {
  assert.equal(withMarkup(html), html, 'neu einsetzen: node app/scripts/einstieg.mjs');
  assert.ok(html.includes('id="einstieg"'));
});
test('bei jedem Start der App, mit und ohne Sitzung (Owner 29.12.2026); im Browser direkt die Seite', async () => {
  for (const signedIn of [true, false]) assert.deepEqual(await startFlow({native: true, auth: auth(signedIn)}), {signedIn, gate: !signedIn, view: 'einstieg'});
  assert.equal((await startFlow({native: false, auth: auth(false)})).view, 'start');
});
test('jede Wahl hat ein Ziel in der App; mit Sitzung führt jede auf Home', () => {
  const ziele = new Set([...html.matchAll(/data-es="(neu|anmelden|dabei|umsehen)"/g)].map(m => m[1]));
  assert.deepEqual([...ziele].sort(), ['anmelden', 'dabei', 'neu', 'umsehen']);
  assert.match(main, /addEventListener\('es:ziel', event => \{\s*event\.preventDefault\(\);/);
  assert.match(main, /if \(!signedIn && \(event\.detail === 'anmelden' \|\| event\.detail === 'dabei'\)\) \{ show\('account'\); return; \}/);
  assert.doesNotMatch(main, /einstiegBekannt|vu\.einstieg\.v1/);
});
test('immer dunkel (Owner 31.12.2026): dunkle Bilder im Bundle, Rand und Statusleiste ziehen mit und gehen danach zurück', () => {
  assert.doesNotMatch(html, /einstieg\/[a-z]+-hell\.webp/);
  assert.match(html, /class="es-bg" src="einstieg\/erde\.webp"/);
  assert.match(fs.readFileSync(new URL('../www/app.css', import.meta.url), 'utf8'), /html\.einstieg-offen,html\.einstieg-offen body\{background:#02040a\}/);
  assert.match(main, /einstiegRahmen\(name === 'einstieg'\);/);
  assert.match(main, /setStyle\?\.\(\{style: an \? 'DARK' : 'DEFAULT'\}\)/);
});
