import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
/* Ladezeit 06.12.2026: Der Seitenkopf von quant/index.html leitet die alten Links #/aktie/<T>/chartbild und #/aktie/<T>/technik sofort nach /elliott/#/<T> weiter,
   mit derselben Regel wie quant/app/app.js#canonicalElliott (elliott=1 wird zu ansicht=profi, elliott faellt weg). Vorher lud /quant/ zuerst Stile, Buendel und Daten (~14 Anfragen). */
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../app/app.js', import.meta.url), 'utf8');
const script = html.match(/<script>\(function\(\)\{try\{\n \/\* Ladezeit 06\.12\.2026: Alte Links[\s\S]*?\}catch\(e\)\{\}\}\)\(\);<\/script>/)[0].replace(/^<script>|<\/script>$/g, '');
function early(hash) {
  const calls = {replace: [], fetch: []};
  vm.runInNewContext(script, {location: {hash, replace: u => calls.replace.push(u)}, fetch: (...a) => { calls.fetch.push(a[0]); return {catch() {}}; }, window: {}, setTimeout() {}, URLSearchParams, decodeURIComponent, encodeURIComponent});
  return calls;
}
/* Die Regel aus app.js ausfuehren: canonicalElliott mit einem Routen-Objekt, wie es parse() liefert. */
const canon = new Function('URLSearchParams', 'encodeURIComponent', app.match(/function canonicalElliott\(r\) \{[\s\S]*?\n  \}/)[0] + '; return canonicalElliott;')(URLSearchParams, encodeURIComponent);
test('alte Chartbild- und Technik-Links gehen im Kopf nach /elliott/ (gleiches Ziel wie canonicalElliott)', () => {
  for (const [hash, ticker, params] of [['#/aktie/NVDA/chartbild', 'NVDA', ''], ['#/aktie/nvda/technik', 'NVDA', ''], ['#/aktie/NVDA/technik?elliott=1&x=2', 'NVDA', 'elliott=1&x=2'], ['#/aktie/BRK.B/chartbild?ansicht=profi', 'BRK.B', 'ansicht=profi']]) {
    const c = early(hash);
    assert.equal(c.replace.length, 1, hash);
    assert.equal(c.replace[0], canon({ticker, params: new URLSearchParams(params)}), hash);
    assert.equal(c.fetch.length, 0, 'kein Vorab-Abruf der Aktien-Daten: ' + hash);
  }
});
test('andere Routen bleiben unberuehrt: kein Redirect, die Vorab-Abrufe laufen', () => {
  for (const hash of ['', '#/', '#/aktie/NVDA', '#/aktie/NVDA/chart', '#/aktie/NVDA/chartbildx', '#/aktie/<x>/chartbild', '#/aktie/ABCDEFGHIJKLM/technik', '#/aktien']) {
    const c = early(hash);
    assert.equal(c.replace.length, 0, hash);
    assert.ok(c.fetch.length >= 1, 'product-language wird vorab geholt: ' + hash);
  }
});
