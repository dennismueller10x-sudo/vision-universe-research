// Momentum-Depot: Gegentests auf künstlichen Daten. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, finalize } from './market.mjs';
import { table, WORLDS, CATALOG } from './strategien.mjs';
import { forward, digest, TITEL } from './momentum-depot.mjs';

const DATES = []; for (let d = Date.UTC(2007, 0, 2); DATES.length < 1100; d += 864e5) { const x = new Date(d); if (x.getUTCDay() % 6) DATES.push(x.toISOString().slice(0, 10)); }
const end = DATES.findLastIndex((d, i) => DATES[i + 1] && DATES[i + 1].slice(0, 7) !== d.slice(0, 7)), dates = DATES.slice(0, end + 1);
function setup(upTo = dates.length) {
  const D = dates.slice(0, upTo), m = allocate(D, Array.from({ length: 40 }, (_, i) => 'ref_T' + i)); let x = 5; const u = () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
  for (let s = 0; s < 40; s++) {
    const c = new Float64Array(upTo), o = new Float64Array(upTo); let p = 30;
    for (let t = 0; t < dates.length; t++) { const q = p; p *= 1 + s * 0.00005 + (u() - 0.5) * 0.002; if (t < upTo) { o[t] = q; c[t] = p; } }
    setSecurity(m, s, { o, h: c, l: c, c, rc: c, v: new Float64Array(upTo).fill(1e6) });
  }
  const shares = { annual: { shares_outstanding: [[2009, 'FY', '2009-12-31', 1e7, '2010-02-20', 'a', 0]], revenue: [[2009, 'FY', '2009-12-31', 1e8, '2010-02-20', 'a', 0]] } };
  return [finalize(m, Float64Array.from(D, (_, t) => 100 * 1.0002 ** t)), () => shares];
}
const ends = dates.filter((d, i) => !dates[i + 1] || dates[i + 1].slice(0, 7) !== d.slice(0, 7)), start = ends.at(-3), opt = { from: start.slice(0, 7), openLast: true };
const go = (m, b) => forward(m, table(m, b, opt), { spyAt: (d) => m.spyClose[m.dates.indexOf(d)], start });

test('Liste am Stichtag: die 20 stärksten Titel, Prüfsumme nachrechenbar und stabil', () => {
  const [m, b] = setup(), r = go(m, b);
  assert.equal(r.stichtag, dates.at(-1)); assert.equal(r.momentum.titel, TITEL); assert.equal(r.momentum.monate.length, 2); assert.equal(r.alle.length, WORLDS.length * CATALOG.length);
  assert.deepEqual(new Set(r.momentum.liste.map((x) => x.ticker)), new Set(Array.from({ length: 20 }, (_, i) => 'T' + (39 - i))));
  assert.equal(r.momentum.pruefsumme, digest(r.stichtag, r.momentum.liste.map((x) => 'ref_' + x.ticker))); assert.equal(go(m, b).gesamtPruefsumme, r.gesamtPruefsumme);
});

test('Erster Stichtag: Liste ohne Renditen', () => {
  const [m, b] = setup(dates.indexOf(start) + 1), r = go(m, b); assert.equal(r.stichtag, start); assert.equal(r.momentum.titel, TITEL); assert.equal(r.momentum.monate.length, 0);
});

test('Ohne neuen Monatsschluss gibt es keinen Eintrag', () => {
  const [m, b] = setup(); assert.throws(() => forward(m, table(m, b, opt), { spyAt: () => 1, start: '2099-01-31' }), /NOCH_KEIN_STICHTAG/);
});
