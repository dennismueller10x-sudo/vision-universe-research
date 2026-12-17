// Endlos-Animationen nur über Compositor-Eigenschaften (17.12.2026).
// Eine `infinite`-Animation, deren Keyframes box-shadow, background-position o. ä. ändern, zwingt den Hauptthread zu
// 60 Style- und Paint-Durchläufen je Sekunde, auch wenn das Element außerhalb des Bildes liegt. Gemessen: Discover-Startseite
// im Leerlauf 439 ms/s Hauptthread bei CPU 4x durch den Reel-Puls (box-shadow), nach Umbau auf ::before mit transform/opacity 5 ms/s.
// Neue Endlos-Animationen animieren nur transform, opacity, filter oder offset. Die Liste BEKANNT nennt bestehende
// Ausnahmen (meist kurzlebige Skelett-Schimmer oder www); sie darf nur kleiner werden.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url);
const ERLAUBT = new Set(['transform', 'opacity', 'filter', 'offset']);
const BEKANNT = new Set([
  'discover/discover.css#dx-pulse',
  'discover/discover.css#dx-shimmer',
  'discover/discover.css#dx-skeleton',
  'konto/konto.css#ka-shimmer',
  'landing/assets/home/home.css#hudspin',
  'landing/assets/home/home.css#flow',
  'landing/assets/home/home.css#livepulse',
  'landing/assets/home/home.css#hx-pulse',
  'landing/assets/home/home.css#filmpulse',
  'landing/web/home.css#vwpulse',
  'landing/web/home.css#vwshine',
  'landing/web/home.css#scr',
  'landing/web/ratgeber.css#rg-float',
  'landing/web/site.css#swipe',
  'landing/web/site.css#ascroll',
  'landing/web/site.css#mbtp',
  'quant/ui/quant.css#q-shimmer',
  'screener/screener.css#sc-sh',
  'technical/technical.css#tc-shim',
  'website2/site.css#draw',
  'website2/site.css#type',
]);

function befunde() {
  const files = execFileSync('git', ['ls-files', '*.css', '*.js'], { cwd: ROOT, encoding: 'utf8' }).trim().split('\n')
    .filter((f) => f && !/(^|\/)(data|node_modules|docs|tests?)\//.test(f));
  const out = [];
  for (const f of files) {
    const s = readFileSync(new URL(f, ROOT), 'utf8');
    if (!s.includes('infinite')) continue;
    const namen = new Set([...s.matchAll(/animation(?:-name)?\s*:\s*([a-zA-Z][\w-]*)[^;}"']*infinite/g)].map((m) => m[1]));
    for (const n of namen) {
      const m = new RegExp('@keyframes\\s+' + n + '\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)[^{}]*\\}').exec(s);
      if (!m) continue;
      const props = [...new Set([...m[1].matchAll(/([a-z-]+)\s*:/g)].map((x) => x[1]))].filter((p) => !ERLAUBT.has(p));
      if (props.length) out.push({ key: f + '#' + n, props });
    }
  }
  return out;
}

test('Endlos-Animationen ändern nur Compositor-Eigenschaften (bekannte Ausnahmen ausgenommen)', () => {
  const neu = befunde().filter((b) => !BEKANNT.has(b.key));
  assert.deepEqual(neu, [], 'Endlos-Animation mit Hauptthread-Eigenschaft: auf transform/opacity (z. B. ::before) umbauen');
});

test('Ausnahmeliste wird nur kleiner (behobene Einträge streichen)', () => {
  const da = new Set(befunde().map((b) => b.key));
  const alt = [...BEKANNT].filter((k) => !da.has(k));
  assert.deepEqual(alt, [], 'Eintrag ist behoben: aus BEKANNT streichen');
});

test('Reel-Puls in Discover und Aktie/www läuft über transform/opacity', () => {
  for (const [f, n] of [['discover/ui/reihen.css', 'dr-reel-pulse'], ['aktie/reel.css', 'ak-rx-pulse'], ['landing/web/reel/reel.css', 'ak-rx-pulse']]) {
    const s = readFileSync(new URL(f, ROOT), 'utf8');
    const kf = new RegExp('@keyframes\\s+' + n + '\\s*\\{((?:[^{}]*\\{[^{}]*\\})*)').exec(s);
    assert.ok(kf, f + ': Keyframes ' + n + ' fehlen');
    assert.doesNotMatch(kf[1], /box-shadow/, f + ': ' + n + ' animiert box-shadow');
  }
});
