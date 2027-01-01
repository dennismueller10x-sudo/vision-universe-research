// Strategie-Katalog: Gegentests auf künstlichen Daten mit bekanntem Ergebnis. Schreibt nichts ins Repository.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, setSecurity, setTerminal, finalize } from './market.mjs';
import { forwardReturn } from './merkmale.mjs';
import { KEYS, F, CATALOG, WORLDS, table, world, picksAt, simulate, runStrategy, everyone, loadMembership, membersAt, fundamentalMore, walkCatalog, stats } from './strategien.mjs';

const rng = (x) => () => { x = (x * 16807) % 2147483647; return x / 2147483647; };
const DATES = []; for (let d = Date.UTC(2007, 0, 2); DATES.length < 2350; d += 864e5) { const x = new Date(d); if (x.getUTCDay() % 6) DATES.push(x.toISOString().slice(0, 10)); }
const row = (y, v, lag = '02-20') => [y, 'FY', `${y}-12-31`, v, `${y + 1}-${lag}`, 'a' + y, 0];
const bundle = (i) => { const g = (f) => Array.from({ length: 10 }, (_, k) => row(2006 + k, f(k))); return { annual: { revenue: g((k) => 1e9 * (1 + i / 100) ** k), gross_profit: g((k) => 4e8 * (1 + i / 90) ** k), operating_income: g(() => 1e7 * (i + 1)), net_income: g((k) => 1e7 * (i + 1) + k), total_assets: g(() => 2e9), stockholders_equity: g(() => 1e9), total_debt: g((k) => 3e8 - k * 1e7), cash_and_equivalents: g(() => 1e8), operating_cash_flow: g(() => 2e7 * (i + 1)), free_cash_flow: g(() => 1e7 * (i + 1)), shares_outstanding: g(() => 1e7 * (60 - i)), dividends_paid: g(() => (i % 2 ? -1e6 * i : 0)), dividends_declared_per_share: g((k) => 1 + k * 0.1) } }; };
function market({ change = null, S = 60 } = {}) {
  const m = allocate(DATES, Array.from({ length: S }, (_, i) => 'ref_T' + i)), T = DATES.length, spy = Float64Array.from(DATES, (_, t) => 100 * 1.0003 ** t * (1 + 0.01 * Math.sin(t / 9)));
  for (let s = 0; s < S; s++) { const u = rng(100 + s), c = new Float64Array(T), o = new Float64Array(T); let p = 20 + s; for (let t = 0; t < T; t++) { o[t] = p; p *= 1 + 0.0003 + (s % 10) * 0.00006 + (u() - 0.5) * 0.03; if (change && t > change) p *= 1 + (s % 3 - 1) * 0.01; c[t] = p; } setSecurity(m, s, { o, h: c, l: c, c, rc: c, v: new Float64Array(T).fill(1e6 + s * 1e4) }); }
  setTerminal(m, 7, 1500, 1); for (const k of ['o', 'h', 'l', 'c', 'rc']) m[k].fill(NaN, 7 * T + 1501, 8 * T);
  return finalize(m, spy);
}
const bundles = Array.from({ length: 60 }, (_, i) => bundle(i)), W = { id: 'usa1000', top: 60, sizes: [5] };

test('Katalog: Kennungen eindeutig, nur bekannte Merkmale', () => {
  assert.equal(new Set(CATALOG.map((c) => c.id)).size, CATALOG.length); assert.equal(new Set(KEYS).size, KEYS.length); assert.equal(WORLDS.length, 4);
  for (const c of CATALOG) for (const k of [...c.g.flat(), ...(c.vor || []).flat(), ...(c.plus ? [c.plus] : [])]) assert.ok(k in F, c.id + ' ' + k);
});

test('Kein Blick in die Zukunft: geänderte spätere Kurse ändern kein früheres Merkmal', () => {
  const cut = 1400, a = market(), b = market({ change: cut }), opt = { from: '2010-12', insider: { ref_T3: [['2011-03-01', 'x', 5e5]] }, sue: { ref_T4: [['2011-02-10', 2]] }, sicOf: (s) => String(3500 + (s % 4) * 100) };
  const ta = table(a, (s) => bundles[s], opt), tb = table(b, (s) => bundles[s], opt); let n = 0;
  ta.months.forEach((mo, e) => { if (mo.t > cut) return; const q = new Map(tb.months[e].rows.map((r) => [r.s, r])); for (const r of mo.rows) { assert.deepEqual([...r.f], [...q.get(r.s).f]); n++; } });
  assert.ok(n > 300); const mo = ta.months.find((x) => x.date > '2011-03-01' && x.date < '2011-04-05'), f = (s, k) => mo.rows.find((r) => r.s === s).f[F[k]];
  assert.ok(f(3, 'insider') > 1); assert.equal(f(5, 'insider'), 0); assert.equal(f(4, 'ueberraschung'), 2); assert.ok(Number.isFinite(f(4, 'reaktion'))); assert.ok(Number.isNaN(f(5, 'ueberraschung')));
  for (const k of KEYS) if (!['fuePreis', 'langUmkehr', 'bruttoMargePlus'].includes(k)) assert.ok(mo.rows.some((r) => Number.isFinite(r.f[F[k]])), 'leer: ' + k);
});

test('Meldedaten gelten erst nach der Einreichung; Kennzahlen von Hand nachgerechnet', () => {
  const x = fundamentalMore(bundles[9], '2012-02-20', 5e9), y = fundamentalMore(bundles[9], '2012-02-21', 5e9); // Jahr 2011 wurde am 20.02.2012 gemeldet
  assert.ok(Math.abs(x.umsatzPreis - 1e9 * 1.09 ** 4 / 5e9) < 1e-9); assert.ok(Math.abs(y.umsatzPreis - 1e9 * 1.09 ** 5 / 5e9) < 1e-9);
  assert.ok(Math.abs(y.ebitEv - 1e8 / (5e9 + 2.5e8 - 1e8)) < 1e-9); assert.ok(Math.abs(y.roic - 1e8 / (1e9 + 2.5e8 - 1e8)) < 1e-9); assert.ok(Math.abs(y.dividende - 9e6 / 5e9) < 1e-12); assert.equal(y.dividendenJahre, 5); assert.ok(Math.abs(y.schuldenAb - 1e7 / 2e9) < 1e-12);
});

test('Depotrechnung: Renditen, Kosten und Verlauf stimmen mit einer einfachen Nachrechnung überein', () => {
  const m = market(), tab = table(m, (s) => bundles[s]), d = world(m, tab, W), st = CATALOG.find((c) => c.id === 'momentum'), r = runStrategy(m, d, st, 5, { curve: true });
  let old = new Map(), nav = 1;
  for (let e = 0; e < d.E; e++) {
    const mo = tab.months[e], top = mo.rows.filter((x) => Number.isFinite(x.f[F.momentum12_1])).sort((x, y) => y.f[F.momentum12_1] - x.f[F.momentum12_1]).slice(0, 5); assert.deepEqual(new Set(picksAt(d, st, e, 5).map((i) => d.sid[i])), new Set(top.map((x) => x.s)));
    const now = new Map(top.map((x) => [x.s, 0.2])); let cost = 0; for (const s of new Set([...old.keys(), ...now.keys()])) cost += Math.abs((now.get(s) || 0) - (old.get(s)?.[0] || 0)) * (top.find((x) => x.s === s)?.bps ?? old.get(s)[1]);
    const g = top.reduce((a, x) => a + 0.2 * forwardReturn(m, x.s, mo.t, mo.tn), 0); assert.ok(Math.abs(r.monthly[e] - (g - cost)) < 1e-9); nav *= 1 + g - cost;
    old = new Map(top.filter((x) => !(m.terminal[x.s] >= 0 && m.terminal[x.s] <= mo.tn)).map((x) => [x.s, [0.2 * (1 + forwardReturn(m, x.s, mo.t, mo.tn)) / (1 + g), x.bps]]));
  }
  assert.ok(Math.abs(r.pts.at(-1)[1] / nav - 1) < 0.02); assert.ok(r.pts.length > d.E * 4); assert.equal(r.pts.at(-1)[0], DATES[d.ends[d.E]]); assert.ok(r.pts.every((p, i) => !i || p[0] > r.pts[i - 1][0]));
  const y = Array.from(d.year), z = stats(r, y, r.monthly, r.monthly); assert.equal(z.jahreVorn, 0); assert.ok(Math.abs(z.cagr - z.bench) < 1e-12);
});

test('Haltedauer, Marktphase und Vorauswahl', () => {
  const m = market(), d = world(m, table(m, (s) => bundles[s]), W), base = CATALOG.find((c) => c.id === 'momentum'), q = runStrategy(m, d, { ...base, hold: 3 }, 5), one = runStrategy(m, d, base, 5); assert.ok(q.umschlag < one.umschlag * 0.7);
  d.on.fill(0); const off = runStrategy(m, d, { ...base, trend: true }, 5); assert.ok(off.monthly.every((x) => x === 0)); assert.equal(off.titel, 0);
  const st = { g: [['size']], vor: [['momentum12_1']], keep: 0.2, min: 1, hold: 1 }, p = picksAt(d, st, 3, 5), rank = (i) => d.pct[i * d.K + F.momentum12_1]; assert.ok(p.every((i) => rank(i) > 0.75));
  const e = everyone(d, 'cap')(0); assert.ok(Math.abs(e.reduce((a, x) => a + x.w, 0) - 1) < 1e-6);
});

test('Index-Mitglieder: echte SEC-Liste, Stichtag nie in der Zukunft', () => {
  const ids = ['ref_MSFT', 'ref_KO', 'ref_XOM', 'ref_TSLA'], m = { ids, S: 4, T: DATES.length, dates: DATES, c: new Float32Array(4 * DATES.length).fill(10) }, l = loadMembership(m, () => null);
  assert.ok(l.SPY.length > 5 && l.QQQ.length > 3); const at = membersAt(l.SPY, '2012-07-15'); assert.ok(at.date <= '2012-07-15'); assert.ok(at.members.has(0) && at.members.has(1) && at.members.has(2)); assert.ok(!at.members.has(3), 'Tesla kam erst Ende 2020 in den S&P 500'); assert.ok(at.total > 490 && at.total < 510); assert.equal(membersAt(l.SPY, '1990-01-01'), null);
});

test('Auswahl aus dem Katalog nutzt nur Vorjahre', () => {
  const year = Array.from({ length: 84 }, (_, e) => 2011 + Math.floor(e / 12)), A = { welt: 'w', id: 'a', monthly: year.map((y) => (y < 2016 ? 0.02 : -0.02)) }, B = { welt: 'w', id: 'b', monthly: year.map((y) => (y < 2016 ? 0 : 0.02)) }, r = walkCatalog([A, B], year, { first: 2016, k: 1 });
  assert.deepEqual(r.wahl[0], { jahr: 2016, wahl: ['w:a'] }); assert.ok(r.monthly.slice(0, 12).every((x) => x === -0.02));
});

test('Größe aus dem Indexgewicht: nur ohne glaubwürdige Meldung, S&P 500 vor dem gedeckelten Nasdaq-Gewicht, zwei Aktienlinien zählen zusammen', () => {
  const m = market(), b = bundles.slice(); b[5] = null; const plain = table(m, (s) => bundles[s], { from: '2012-06' }).months[0].rows, c0 = (s) => plain.find((r) => r.s === s).cap;
  const w = (f) => new Map(Array.from({ length: 20 }, (_, s) => [s, c0(s) / 1e6 * f(s)])), at = [{ date: '2012-03-31' }], opt = { from: '2012-06', cikOf: (s) => (s === 8 || s === 9 ? 'X' : 'C' + s) };
  const spy = [{ ...at[0], members: w((s) => (s === 8 || s === 9 ? 0.5 : 1)), total: 20 }], qqq = [{ ...at[0], members: w((s) => (s === 3 ? 0.01 : 1)), total: 20 }], r = table(m, (s) => b[s], { ...opt, member: { SPY: spy, QQQ: qqq } }).months[0].rows, c = (s) => r.find((x) => x.s === s);
  assert.equal(c(3).cap, c0(3)); assert.ok(Math.abs(c(5).cap / c0(5) - 1) < 1e-6); assert.equal(c(8).cap, c0(8)); assert.equal(c(8).teil, c0(8) / 2);
  const only = table(m, (s) => b[s], { ...opt, member: { QQQ: qqq } }).months[0].rows; assert.ok(Math.abs(only.find((x) => x.s === 3).cap / (c0(3) * 0.01) - 1) < 1e-6);
});
