/** Regelkalender Europa ueber die ganze veroeffentlichte Historie (Nachtrag 20.12.2026):
 *  - kein veroeffentlichter Schluss liegt auf einem Tag, den der Kalender als geschlossen fuehrt (sonst wird die Reihe
 *    fuer Tagesrefresh und Lueckenlauf ungueltig: INVALID_OR_NON_SESSION_POINT),
 *  - die historischen Schliessungen (Xetra, Wiener Boerse) sind an den Reihen belegt: an keinem dieser Tage ein Schluss. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const Calendar = require('../europe-exchange-calendar.js');
const root = new URL('../../', import.meta.url);
const read = (p) => JSON.parse(readFileSync(new URL(p, root), 'utf8'));

test('jeder veroeffentlichte Schluss liegt auf einer Sitzung seines Handelsplatzes; historische Schliessungen ohne Schluss', () => {
  const manifest = read('discover/data/europe/manifest.json'), catalog = read('discover/data/europe/catalog.json');
  const closesOn = new Map();
  for (const s of catalog.securities) {
    const mic = s.listings[0].mic, long = read(manifest.history[s.securityId].MAX.url.slice(1));
    if (!long.points.length) continue;
    const sessions = new Set(Calendar.sessions(mic, long.points[0][0], long.points.at(-1)[0]).map((x) => x.date));
    const off = long.points.filter((p) => !sessions.has(p[0])).map((p) => p[0]);
    assert.deepEqual(off, [], s.securityId + ' Schluss an einem Kalender-Feiertag');
    for (const p of long.points) { const k = mic + ' ' + p[0]; closesOn.set(k, (closesOn.get(k) || 0) + 1); }
  }
  const historical = {
    XETR: ['2011-10-03', '2016-10-03', '2018-10-03', '2019-10-03', '2015-05-25', '2021-05-24'],
    XWBO: ['2018-01-05', '2018-05-10', '2018-05-21', '2018-05-31', '2019-08-15', '2018-11-01', '2017-12-08', '2022-06-06', '2016-12-30']
  };
  for (const [mic, days] of Object.entries(historical)) for (const d of days) {
    if (d === '2018-01-05') continue; // Kontrolltag: Freitag vor Dreikoenig ist eine Sitzung
    assert.equal(Calendar.sessions(mic, d, d).length, 0, mic + ' ' + d + ' geschlossen');
    assert.equal(closesOn.get(mic + ' ' + d) || 0, 0, mic + ' ' + d + ' ohne Schluss');
  }
  // Heute gilt: Xetra handelt am 3. Oktober und Pfingstmontag, Wien am Pfingstmontag (seit 2023).
  for (const [mic, d] of [['XETR', '2025-10-03'], ['XETR', '2026-05-25'], ['XWBO', '2026-05-25'], ['XWBO', '2026-01-06']]) assert.equal(Calendar.sessions(mic, d, d).length, 1, mic + ' ' + d);
  assert.equal(Calendar.sessions('XWBO', '2018-01-05', '2018-01-05').length, 1);
});
