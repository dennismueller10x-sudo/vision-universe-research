/* Themen der europäischen Aktien (Owner 01.01.2027): jede Aktie ist zugeordnet, die Liste nennt nur bekannte Themen und Titel. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { europeThemes } from '../../scripts/discover/europe-themes.mjs';
const entries = JSON.parse(readFileSync('discover/config/europe-classification.json', 'utf8')).entries, themes = europeThemes();
const by = Object.fromEntries(Object.entries(entries).map(([id, e]) => [e.ticker, themes.get(id)]));

test('jede europäische Aktie hat mindestens ein Thema', () => {
  assert.equal(themes.size, Object.keys(entries).length);
  assert.deepEqual(Object.keys(by).filter((t) => !by[t].length), []);
});
test('bekannte Firmen stehen im erwarteten Thema', () => {
  for (const [ticker, theme] of [['RHM.DE', 'defense-aerospace'], ['MC.PA', 'luxus-premium'], ['ALV.DE', 'versicherungen'], ['SAP.DE', 'software-it-dienstleistungen'], ['ASML.AS', 'halbleiter-chips'], ['DBK.DE', 'banken-fintech'], ['BMW.DE', 'mobilitaet'], ['VNA.DE', 'immobilien-reits'], ['NOVO-B.CO', 'pharma-wirkstoffforschung']]) assert.ok(by[ticker].includes(theme), ticker + ' ' + theme + ': ' + by[ticker]);
});
test('unbekannte Themen und Titel brechen ab', () => {
  const base = { schema: 'vu-europe-themes-source-1' };
  assert.throws(() => europeThemes({ source: { ...base, themes: { gibtsnicht: { add: [], remove: [] } } } }), /THEME_UNKNOWN/);
  assert.throws(() => europeThemes({ source: { ...base, themes: { ki: { add: ['XXX.DE'], remove: [] } } } }), /TICKER_UNKNOWN/);
});
test('der Screener führt die Themen auch für Europa', () => {
  const src = readFileSync('screener/engine/adapters.js', 'utf8'); createRequire(import.meta.url)('../../screener/engine/adapters.js');
  assert.match(src, /th: Array\.isArray\(r\.themes\)/);
});
