import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const src = readFileSync(new URL('../global-live-qa.mjs', import.meta.url), 'utf8');

test('GQ-US US-Suchtreffer oeffnen die Aktien-Vorschau; die QA prueft sie und geht dann ueber die Lesezeichen-Route weiter (21.11.2026)', () => {
  /* v3.js openStock: ein US-Treffer oeffnet VUStockSheet und aendert den Hash NICHT. Die QA wartete 60 s auf #/s/US_REAL/<T>. */
  assert.match(src, /if\(region==='US_REAL'\)\{[^]*?\.vu-sheet-ui'\)\.filter\(\{hasText:id\}\)\.first\(\)\.waitFor\(\)/, 'Vorschau mit dem Kuerzel pruefen');
  assert.match(src, /keyboard\.press\('Escape'\)[^]*?waitFor\(\{state:'hidden'\}\)/, 'Vorschau schliessen, sonst verdeckt sie den Watchlist-Knopf');
  assert.match(src, /location\.hash=h;\},'#\/s\/'\+region\+'\/'\+id\)/, 'Lesezeichen-Route oeffnen');
  assert.ok(src.indexOf("if(region==='US_REAL')") < src.indexOf("waitForURL('**/#/s/'+region+'/'+id)"), 'erst Vorschau, dann URL-Pruefung');
});

test('GQ-SETTLE Seitenwechsel erst nach einer Ruhephase ohne offene Abrufe; Seitenfehler zaehlen weiter alle (24.12.2026)', () => {
  /* monitor 51560222893, webkit-iphone13: waitForLoadState('networkidle') ist nach dem ersten Leerlauf sofort erfuellt; das
     Vorladen der Lazy-Gruppen nach der Taste "/" lief noch, der Klick auf den Europa-Treffer brach es ab -> WebKit-Seitenfehler. */
  const settle = /async function settle\(\)\{([^\n]*)\}\n/.exec(src);
  assert.ok(settle, 'settle() vorhanden');
  assert.doesNotMatch(settle[1], /networkidle/, 'kein networkidle: gilt je Dokument nur einmal');
  assert.match(src, /page\.on\('request',r=>inflight\.add\(r\)\);page\.on\('requestfinished',r=>inflight\.delete\(r\)\);page\.on\('requestfailed',r=>inflight\.delete\(r\)\)/, 'offene Abrufe selbst zaehlen');
  assert.match(settle[1], /inflight\.size/);
  assert.match(settle[1], /QUIET_MS/, 'Ruhephase statt Momentaufnahme');
  assert.match(src, /QUIET_MS=(\d+)/);
  assert.ok(Number(/QUIET_MS=(\d+)/.exec(src)[1]) >= 1000, 'Ruhephase deckt die Timer zwischen Eingabe und Vorladen ab');
  // Vor jedem Wechsel, den die QA selbst ausloest: Europa-Treffer, zurueck nach /discover/, Watchlist, jedes Neuladen.
  assert.match(src, /await settle\(\);await hit\.click\(\);\s*await waitForAktie/);
  assert.match(src, /await settle\(\);await page\.goto\(origin\+'\/discover\/',/);
  assert.match(src, /await settle\(\);await page\.goto\(origin\+'\/discover\/#\/watchlist'\)/);
  assert.equal((src.match(/await page\.reload\(/g) || []).length, (src.match(/await settle\(\);await page\.reload\(/g) || []).length, 'vor jedem reload settle()');
  // Nicht abgeschwaecht: jeder Seitenfehler bleibt ein Fehler, kein Filter auf "access control checks".
  assert.match(src, /page\.on\('pageerror',e=>errors\.push\(String\(e\)\)\)/);
  assert.match(src, /assert\.deepEqual\(errors,\[\],'page errors'\)/);
  assert.doesNotMatch(src.replace(/\/\*[^]*?\*\//g, ''), /access control/);
});
