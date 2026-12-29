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
test('nur beim ersten Start ohne Sitzung; danach die Maske, mit Sitzung Home', async () => {
  assert.equal((await startFlow({native: true, auth: auth(false), bekannt: false})).view, 'einstieg');
  assert.equal((await startFlow({native: true, auth: auth(false), bekannt: true})).view, 'account');
  assert.equal((await startFlow({native: true, auth: auth(true), bekannt: false})).view, 'start');
  assert.equal((await startFlow({native: false, auth: auth(false), bekannt: false})).view, 'start');
});
test('jede Wahl hat ein Ziel in der App, „gesehen“ steht im nativen Speicher', () => {
  const ziele = new Set([...html.matchAll(/data-es="(neu|anmelden|dabei|umsehen)"/g)].map(m => m[1]));
  assert.deepEqual([...ziele].sort(), ['anmelden', 'dabei', 'neu', 'umsehen']);
  assert.match(main, /addEventListener\('es:ziel', event => \{\s*event\.preventDefault\(\);/);
  assert.match(main, /nativePreferences\(n, 'vu\.einstieg\.v1'\)/);
});
