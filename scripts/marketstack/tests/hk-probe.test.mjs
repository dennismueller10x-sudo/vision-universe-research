import test from 'node:test';
import assert from 'node:assert/strict';
import { runProbe, summarizeSeries, weekdaysBetween, markdown, MAX_REQUESTS } from '../hk-probe.mjs';

const KEY = 'test-key-123';
function fakeFetch({ rejectSymbol = null, quota = 90000 } = {}) {
  const calls = [];
  const days = s => { const out = []; for (let t = Date.parse('2016-01-04'); out.length < 2500; t += 86400000) { const d = new Date(t).getUTCDay(); if (d && d < 6) out.push(new Date(t).toISOString().slice(0, 10)); } return s === '1810.XHKG' ? out.filter((_, i) => i % 50) : out; };
  const fetchImpl = async url => {
    const u = new URL(url); calls.push(u.pathname + '?' + u.searchParams.toString());
    const headers = new Map([['x-quota-limit', '100000'], ['x-quota-remaining', String(quota - calls.length)], ['x-increment-usage', '1']]);
    const res = body => ({ status: body.error ? 422 : 200, headers: { get: k => headers.get(k) ?? null }, text: async () => JSON.stringify(body) });
    if (u.pathname.endsWith('/exchanges/XHKG')) return res({ name: 'Hong Kong Stock Exchange', mic: 'XHKG', country: 'Hong Kong' });
    if (u.pathname.endsWith('/tickerslist')) return res({ data: [{ ticker: '1810.XHKG', name: 'Xiaomi', stock_exchange: { mic: 'XHKG' } }] });
    const sym = u.searchParams.get('symbols');
    if (sym === rejectSymbol) return res({ error: { code: 'no_valid_symbols_provided', type: 'no_valid_symbols_provided' } });
    const all = days(sym), off = Number(u.searchParams.get('offset')), lim = Number(u.searchParams.get('limit'));
    return res({ pagination: { limit: lim, offset: off, count: Math.min(lim, all.length - off), total: all.length }, data: all.slice(off, off + lim).map(date => ({ date: date + 'T00:00:00+0000', close: 1 })) });
  };
  return { fetchImpl, calls };
}

test('weekdays and gap summary', () => {
  assert.equal(weekdaysBetween('2026-12-14', '2026-12-20'), 5);
  const s = summarizeSeries(['2026-01-02', '2026-01-05'], ['2026-01-02', '2026-01-05', '2026-01-06']);
  assert.equal(s.missingVsReference, 0);
  const t = summarizeSeries(['2026-01-02', '2026-01-06'], ['2026-01-02', '2026-01-05', '2026-01-06']);
  assert.equal(t.missingVsReference, 1);
});

test('never more than 10 requests, no prices or key in the result', async () => {
  const { fetchImpl, calls } = fakeFetch();
  const r = await runProbe({ apiKey: KEY, fetchImpl, to: '2026-12-14', manifestPath: '/nonexistent', sleep: async () => {} });
  assert.ok(calls.length <= MAX_REQUESTS);
  assert.equal(r.requestsUsed, calls.length);
  const txt = JSON.stringify(r) + markdown(r);
  assert.ok(!txt.includes(KEY));
  assert.ok(!/"close"|"open"|"high"|"low"/.test(txt));
  assert.equal(r.exchange.mic, 'XHKG');
  assert.equal(r.search.rows, 1);
  assert.ok(r.series['1810.XHKG'].missingVsReference > 0 || r.terminalReason === 'REQUEST_CAP_REACHED');
});

test('provider rejection is recorded, quota reserve stops the probe', async () => {
  const { fetchImpl } = fakeFetch({ rejectSymbol: '9880.XHKG' });
  const r = await runProbe({ apiKey: KEY, fetchImpl, to: '2026-12-14', manifestPath: '/nonexistent', sleep: async () => {} });
  assert.match(String(r.series['9880.XHKG'].error), /no_valid_symbols_provided/);
  const low = fakeFetch({ quota: 4000 });
  const q = await runProbe({ apiKey: KEY, fetchImpl: low.fetchImpl, to: '2026-12-14', manifestPath: '/nonexistent', sleep: async () => {} });
  assert.equal(q.terminalReason, 'QUOTA_RESERVE_REACHED');
  assert.equal(low.calls.length, 1);
});
