/* 1T-Kopf der Discover-Aktienseite (Variante G, ADR-002: dieselbe Zahl in jeder Welt). Die Tagesbewegung steht mit zwei
   Stellen wie im gemeinsamen Aktienkopf von Quant und Technical (assets/stock-navigator.js): „+10,70 %“, nie „+10,7 %“.
   Befund 17.12.2026: scripts/quality/chart-worlds-qa.mjs war an einem Tag mit NVDA +10,7 % rot. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../ui/detail.js', import.meta.url), 'utf8');

test('1T-Kopf: Tagesbewegung immer mit zwei Stellen, Vorzeichen und Minuszeichen wie im gemeinsamen Kopf', () => {
  const fn = /  function prozentTag\(v\) \{[\s\S]*?\n  \}/.exec(src);
  assert.ok(fn, 'prozentTag fehlt');
  const ctx = {}; vm.runInNewContext(fn[0].trim() + '; this.f = prozentTag;', ctx);
  assert.equal(ctx.f(10.7), '+10,70 %');
  assert.equal(ctx.f(-0.5), '−0,50 %');
  assert.equal(ctx.f(0), '0,00 %');
  assert.equal(ctx.f(123.456), '+123,46 %');
  const at = src.indexOf('function tagG('), tag = src.slice(at, src.indexOf('\n    state.chartKopfLive();', at));
  assert.doesNotMatch(tag, /prozentGross\(/, 'der 1T-Kopf kuerzt nicht auf eine Stelle');
  assert.equal((tag.match(/prozentTag\(/g) || []).length, 2);
});
