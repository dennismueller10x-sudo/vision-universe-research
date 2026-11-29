// Branchentrend des Tageslaufs (WEIN-SF-GROUP, Owner 29.11.2026). Synthetische Wochenreihen.
import test from 'node:test';
import assert from 'node:assert/strict';
import { groupTrendIndex, GROUP_TREND_RULES } from '../source-faithful/product/group-trend.mjs';

const weeks = (n, f) => { const out = []; let t = Date.UTC(2025, 0, 3); for (let k = 0; k < n; k++, t += 7 * 864e5) out.push({ date: new Date(t).toISOString().slice(0, 10), close: f(k) }); return out; };
const secs = (prefix, sic, n) => Array.from({ length: n }, (_, k) => ({ id: `${prefix}${k}`, meta: { sic4: sic } }));

test('GT-1: steigende Gruppe liegt über steigender 30-Wochen-Linie, fallende darunter', () => {
  const up = secs('U', '3571', 6), down = secs('D', '2911', 6), few = secs('F', '1000', 3), none = [{ id: 'X', meta: { sic4: null } }];
  const series = new Map([...up.map((s, k) => [s.id, weeks(60, (w) => 10 * (1.01 + k * 0.001) ** w)]), ...down.map((s, k) => [s.id, weeks(60, (w) => 50 * (0.99 - k * 0.001) ** w)]), ...few.map((s) => [s.id, weeks(60, (w) => 10 + w)])]);
  const m = groupTrendIndex([...up, ...down, ...few, ...none], (id) => series.get(id) ?? null, { decisionWeek: '2099-W01' });
  assert.equal(m.get('U0').label, 'ABOVE_RISING_MA30W');
  assert.equal(m.get('U0').group, 'SIC3:357');
  assert.equal(m.get('D0').label, 'BELOW_FALLING_MA30W');
  assert.equal(m.get('F0').label, 'INSUFFICIENT_HISTORY', 'weniger als 5 Mitglieder: keine Lage');
  assert.ok(!m.has('X'), 'ohne SIC keine Gruppe');
  assert.equal(GROUP_TREND_RULES.minMembers, 5);
});

test('GT-2: nur Wochen vor der Entscheidungswoche zählen (kausal)', () => {
  const up = secs('U', '3571', 6);
  const series = new Map(up.map((s) => [s.id, [...weeks(40, (w) => 10 * 1.01 ** w), ...weeks(80, (w) => 1e6).slice(40)]]));
  const all = groupTrendIndex(up, (id) => series.get(id), { decisionWeek: '2099-W01' });
  const early = groupTrendIndex(up, (id) => series.get(id), { decisionWeek: '2025-W42' });
  assert.notEqual(early.get('U0').week, all.get('U0').week);
  assert.ok(early.get('U0').week < '2025-W42');
});
