/* WK: Worker-Kontingent (17.12.2026). Rechnung gegen das Free-Kontingent, Alarm ab 70 %, Stufe-2-Bedingung unter 50 %, nur Abfrage. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {beurteile, kontoId, QUERY, KONTINGENT, ALARM_ANTEIL, STUFE2_ANTEIL} from '../worker-kontingent.mjs';

const zeile = (date, scriptName, requests) => ({sum: {requests}, dimensions: {date, scriptName}});
const HEUTE = '2026-12-17';

test('WK-1 Baseline 10.-16.12.: gruen, Spitze 13.12. mit 8,7 %, Stufe 2 nach Kontingent moeglich; heute zaehlt nicht', () => {
  const rows = [zeile('2026-12-13', 'vu-live', 5485), zeile('2026-12-13', 'vu-intraday-waker', 1455), zeile('2026-12-13', 'vu-account', 852),
    zeile('2026-12-13', 'vision-universe-social', 651), zeile('2026-12-13', 'vu-ask', 214), zeile('2026-12-16', 'vu-live', 3411),
    zeile(HEUTE, 'vu-live', 99999)];
  const u = beurteile(rows, {heute: HEUTE});
  assert.equal(u.ergebnis, 'success');
  assert.deepEqual(u.spitze, {tag: '2026-12-13', aufrufe: 8657, anteil: 0.08657});
  assert.equal(u.stufe2Erlaubt, true);
  assert.equal(HEUTE in u.tage, false, 'der laufende UTC-Tag ist unvollstaendig');
  assert.equal(u.skripte['vu-live']['2026-12-13'], 5485);
});

test('WK-2 Alarm ueber 70 %, Stufe 2 gesperrt ab 50 %, leere Analytics ist rot', () => {
  assert.equal(KONTINGENT, 100000); assert.equal(ALARM_ANTEIL, 0.7); assert.equal(STUFE2_ANTEIL, 0.5);
  const hoch = beurteile([zeile('2026-12-15', 'vu-live', 70001)], {heute: HEUTE});
  assert.equal(hoch.ergebnis, 'failure'); assert.match(hoch.grund, /2026-12-15 70001 \(70\.0 %\)/); assert.equal(hoch.stufe2Erlaubt, false);
  const grenze = beurteile([zeile('2026-12-15', 'vu-live', 70000)], {heute: HEUTE});
  assert.equal(grenze.ergebnis, 'success');
  const mittel = beurteile([zeile('2026-12-15', 'vu-live', 50000)], {heute: HEUTE});
  assert.equal(mittel.ergebnis, 'success'); assert.equal(mittel.stufe2Erlaubt, false, '50 % ist nicht unter 50 %');
  assert.equal(beurteile([], {heute: HEUTE}).ergebnis, 'failure');
});

test('WK-3 nur Abfrage, Konto-ID nur aus dem Endpunkt-Host, Zeitplan und Alarm verdrahtet', () => {
  assert.doesNotMatch(QUERY, /mutation/i);
  assert.equal(kontoId({VU_HISTORY_S3_ENDPOINT: 'https://' + 'a'.repeat(32) + '.r2.cloudflarestorage.com'}), 'a'.repeat(32));
  const wf = readFileSync(new URL('../../../.github/workflows/monitor.yml', import.meta.url), 'utf8');
  const job = wf.slice(wf.indexOf('\n  worker-kontingent:'), wf.indexOf('\n  # --- vorsorge'));
  assert.match(job, /ALARM_SOURCE: worker-kontingent/);
  assert.doesNotMatch(job, /VU_HISTORY_S3_(BUCKET|ACCESS_KEY_ID|SECRET_ACCESS_KEY|REGION)/, 'nur der Endpunkt-Host');
  assert.match(wf, /worker_kontingent\) \[ "\$SCHEDULE" = '23 6 \* \* \*' \] && v=true ;;/);
  const reg = JSON.parse(readFileSync(new URL('../../../core/registry/schedule.json', import.meta.url), 'utf8'));
  const list = reg.entries;
  assert.ok(list.some((e) => e.id === 'monitor-worker-kontingent' && e.cron === '23 6 * * *' && e.inputs.pruefung === 'worker-kontingent'));
});
