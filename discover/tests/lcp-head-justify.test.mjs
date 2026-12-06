import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
/* Ladezeit 06.12.2026: Der Kopf der Top-10-Reihe ist das LCP-Element der Discover-Startseite. Sein Text steht im Blocksatz, damit die Textflaeche nicht von der
   Schrift abhaengt (Ersatzschrift schmaler als Inter: erst 10752, nach dem Tausch 11036 px2, zweiter Kandidat erst beim Zeichnen, LCP 3,7-4,7 s). */
const css = readFileSync(new URL('../ui/reihen.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
test('LCP-Kopf der Top-10-Reihe: Blocksatz, und der statische Platz traegt dieselben Klassen', () => {
  assert.match(css, /\.dp-home \.dr-sec--top10 \.dp-sh p\{text-align:justify\}/);
  assert.match(html, /<section class="dr-sec dr-sec--top10 dr-slot" data-static-top[^>]*><!--top10-head-->/, 'statischer Platz hat dr-sec--top10');
  assert.match(html, /<div class="v2-journey dr-home dp-home"><section class="dr-sec dr-sec--top10/, 'der Platz liegt in .dp-home');
});
