// Reels auf www (landing/web/reel/): derselbe Player wie in der App und Szenen aus dem aktuellen Reel-Inhalt.
// Neu erzeugen: node landing/scripts/reels.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { REEL_TICKERS } from '../../landing/scripts/reels.mjs';

const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const HINT = 'node landing/scripts/reels.mjs ausführen und landing/web/reel/ mit committen';

test('WR-1 · www-Player und -Stil sind dieselben Dateien wie in der App', () => {
  assert.equal(read('landing/web/reel/reel.js'), read('aktie/reel.js'), 'reel.js weicht ab: ' + HINT);
  assert.equal(read('landing/web/reel/reel.css'), read('aktie/reel.css'), 'reel.css weicht ab: ' + HINT);
});

test('WR-2 · www-Reels stammen aus dem aktuellen Reel-Inhalt', () => {
  const box = {};
  vm.runInNewContext(read('landing/web/reel/data.js'), { globalThis: box });
  const reels = box.VUWwwReels;
  assert.ok(reels, 'data.js setzt keine Reels');
  for (const t of REEL_TICKERS) {
    const r = reels[t], content = JSON.parse(read(`aktie/reel-content/${t}.json`));
    assert.ok(r && r.scenes.length >= 5, `${t}: zu wenige Szenen`);
    assert.equal(r.ticker, t);
    assert.equal(r.stand, content.stand, `${t}: Reel-Inhalt geändert (${content.stand}): ${HINT}`);
  }
});

test('WR-3 · Startseite und Produktseite öffnen genau diese Reels', () => {
  for (const p of ['landing/index.html', 'landing/produkte/reels/index.html']) {
    const cfg = JSON.parse(/data-reels='([^']+)'/.exec(read(p))[1]);
    assert.deepEqual(cfg.reels.map(r => r.ticker), REEL_TICKERS, p);
    for (const r of cfg.reels) assert.match(read(p), new RegExp(`data-reel="${r.id}"`), p);
  }
});
