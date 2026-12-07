import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
/* 06.12.2026: Die Konzeptstudie ersetzt ihr ganzes Dokument per document.write durch die echte Discover-Startseite, die ihre eigene Navigation mitbringt.
   Eine vom Navigations-Workflow vorangestellte <vu-navigation> waere vergebens und liess core/tests/shell-navigation.test.mjs rot werden (Reiterzeile ohne Dock-Anforderung, main rot ab 17:37).
   Der Opt-out <meta name="vu-navigation" content="none"> (scripts/sync-navigation.mjs) haelt den Workflow davon ab, sie bei jedem Lauf wieder einzubauen. */
const html = readFileSync(new URL('../konzept/index.html', import.meta.url), 'utf8');
test('Konzeptstudie: Opt-out aus der Plattform-Navigation, keine eigene vu-navigation, laedt die echte Startseite', () => {
  assert.match(html, /<meta name="vu-navigation" content="none">/);
  assert.doesNotMatch(html, /<vu-navigation/);
  assert.doesNotMatch(html, /site-navigation\.(js|css)/);
  assert.match(html, /fetch\("\/discover\/index\.html"/);
});
