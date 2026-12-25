// /preise/ ohne Tarifdaten: kein Etikett „Interner Testpreis“ und keine leere Vergleichstabelle (preise/preise.js#noPlans).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const js = readFileSync(new URL('../../preise/preise.js', import.meta.url), 'utf8');

async function seite(konto) {
  const els = {};
  const el = (id) => els[id] ||= new Proxy({ id, hidden: false, style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} } }, {
    get: (t, k) => k in t ? t[k] : k === 'parentNode' || k === 'firstChild' ? el(id + '.' + k) : k === 'querySelectorAll' ? () => [] : k === 'querySelector' ? () => null : () => undefined,
    set: (t, k, v) => { t[k] = v; return true; },
  });
  const document = { body: el('body'), getElementById: el, querySelector: (s) => el(s), querySelectorAll: (s) => [el(s)], createElement: () => el('neu'), addEventListener() {}, documentElement: el('html'), readyState: 'complete' };
  const window = { VUAccount: konto, VUKonto: konto, addEventListener() {}, location: { search: '', href: '', pathname: '/preise/' } };
  window.window = window; window.document = document;
  vm.runInNewContext(js, new Proxy(window, { has: (t, k) => k in t || k in globalThis, get: (t, k) => k in t ? t[k] : globalThis[k] }));
  await new Promise((r) => setTimeout(r, 5));
  return els;
}

test('Preise nicht ladbar oder Konto-System fehlt: Etikett und Tabelle sind weg', async () => {
  const fehler = { ok: false, status: 503, data: null };
  for (const konto of [undefined, { available: () => true, get: async () => fehler, me: async () => fehler }]) {
    const els = await seite(konto);
    assert.equal(els['pr-test-tag']?.hidden, true, 'Etikett sichtbar');
    assert.equal(els['pr-table.parentNode']?.hidden, true, 'Tabelle sichtbar');
  }
});
