import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

/* Startseite ohne Fußbereich, wie in der App (Owner 01.01.2027). Der Kündigungslink (§ 312k BGB) bleibt ohne Anmeldung erreichbar:
   auf der Anmeldeseite (einen Tipp hinter dem Start) und unter /preise/; das Menü mit Impressum und Datenschutz bleibt im Kopf. */
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');

test('Unter dem Startbildschirm steht nichts', () => {
  for (const f of ['index.html', 'scripts/home/index.template.html']) assert.doesNotMatch(read(f), /<footer|Alle Bereiche|es-ft/, f);
  assert.doesNotMatch(read('assets/einstieg/einstieg.css'), /es-ft/);
});

test('Kündigungslink und Menü bleiben erreichbar', () => {
  for (const f of ['konto/anmelden/index.html', 'preise/index.html']) assert.match(read(f), /href="\/konto\/kuendigen\/"[^>]*>Verträge hier kündigen/, f);
  assert.match(read('index.html'), /data-vu-menu-toggle/);
  assert.match(read('index.html'), /href="\/konto\/anmelden\/"/);
});
