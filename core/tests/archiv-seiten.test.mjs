// Stillgelegte Seiten sagen selbst, dass sie Archiv sind, und stehen nicht im Suchindex.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const lies = (p) => readFileSync(new URL('../../' + p + '/index.html', import.meta.url), 'utf8');

test('macro, guide, etf: Archiv-Balken mit Weg zum Nachfolger, noindex', () => {
  for (const [seite, ziel] of [['macro', '/discover/#/maerkte'], ['guide', '/discover/'], ['etf', '/vorsorge/']]) {
    const html = lies(seite), balken = /<p class="vu-archiv" role="note"[^>]*>[\s\S]*?<\/p>/.exec(html);
    assert.ok(balken, seite + ' ohne Archiv-Balken');
    assert.match(balken[0], /eingestellt/);
    assert.ok(balken[0].includes('href="' + ziel), seite + ' ohne Link zum Nachfolger');
    assert.match(html, /<meta name="robots" content="noindex/);
  }
});

test('budget: sagt, dass es den Bereich nicht mehr gibt, noindex', () => {
  const html = lies('budget');
  assert.match(html, /Eingestellt\./);
  assert.match(html, /<meta name="robots" content="noindex/);
});
