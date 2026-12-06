// Alarme per E-Mail und Kursschwellen im Konto (/konto/einstellungen/#alarme, konto/alarme.js): Modell, Eingabe, Schalter, Wortwahl.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require = createRequire(import.meta.url);
const A = require('../alarme.js');
const read = p => readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
const CONSENT = {version: 'vu-alarm-mail-v1', text: 'Wortlaut'};

test('Schalter aus (ausgeliefert): keine Anfrage, Abschnitt bleibt verborgen; an: erst /v1/alerts, bei 404 nichts weiter', async () => {
  const src = read('konto/alarme.js'), html = read('konto/einstellungen/index.html');
  assert.match(src, /^ {2}var ALARME_KONTO = false;$/m, 'ausgeliefert: aus');
  assert.ok(html.includes('<section class="ka-card ka-st" id="alarme" hidden'), 'im HTML verborgen');
  assert.match(html, /<script src="\/konto\/alarme\.js"><\/script>/);
  const calls = [];
  const api = answer => ({available: () => true, message: s => s, get: async p => { calls.push(p); return answer(p); }});
  const doc = {getElementById: () => { throw new Error('darf nicht zeichnen'); }};
  const saved = globalThis.VUAccount;
  try {
    globalThis.VUAccount = api(() => ({ok: true, data: {}}));
    assert.equal(await A.start(doc), false, 'Vorgabe aus');
    assert.equal(await A.start(doc, {enabled: false}), false);
    assert.deepEqual(calls, [], 'aus: keine Anfrage an die Konto-API');
    globalThis.VUAccount = api(() => ({ok: false, status: 404, state: 'ALERTS_NOT_ACTIVATED'}));
    assert.equal(await A.start(doc, {enabled: true}), false, 'Worker aus: Abschnitt bleibt verborgen');
    assert.deepEqual(calls, ['/v1/alerts'], 'nach 404 keine weitere Anfrage');
    globalThis.VUAccount = {available: () => false};
    assert.equal(await A.start(doc, {enabled: true}), false, 'Konten aus');
  } finally { globalThis.VUAccount = saved; }
});

test('Modell: Zustellweg E-Mail je Alarm-Art, Satz zum Zustand, Titel der Watchlist ohne Dubletten', () => {
  const none = A.model({email: {available: true, address: 'n@example.test', types: {}, consent: CONSENT}, thresholds: [], limits: {thresholds: 100}}, {items: []});
  assert.equal(none.email.status, 'Kein Alarm per E-Mail eingeschaltet.');
  assert.deepEqual(none.email.rows.map(r => r.key), ['PRICE_THRESHOLD', 'PRICE_MOVE', 'PRICE_EVENT', 'EARNINGS', 'SUPERTRADER_SIGNAL', 'QUANT_CHANGE', 'FUND_13F', 'ELLIOTT_CHANGE']);
  assert.ok(none.email.rows.every(r => r.on === false));
  const on = A.model({email: {available: true, address: 'n@example.test', types: {PRICE_MOVE: true, WATCHLIST_NEWS: true}, consent: CONSENT}, limits: {thresholds: 100}},
    {items: [{instrumentId: 'vu_b', ticker: 'NVDA'}, {instrumentId: 'vu_a', ticker: 'AAPL'}, {instrumentId: 'vu_b', ticker: 'NVDA'}, {instrumentId: 'vu_c', ticker: null}]});
  assert.equal(on.email.status, 'Sammelmail an n@example.test, höchstens eine am Tag.');
  assert.deepEqual(on.email.rows.filter(r => r.on).map(r => r.key), ['PRICE_MOVE'], 'unbekannte Art zaehlt nicht');
  assert.deepEqual(on.titles, [{instrumentId: 'vu_a', ticker: 'AAPL'}, {instrumentId: 'vu_b', ticker: 'NVDA'}]);
  assert.equal(on.limit, 100);
  const notReady = A.model({email: {available: false, types: {PRICE_MOVE: true}}}, null);
  assert.match(notReady.email.status, /noch nicht eingerichtet/);
  assert.deepEqual(A.model(null, null).thresholds, []);
});

test('E-Mail speichern: Einschalten traegt die bestaetigte Textfassung, Ausschalten nicht; nur bekannte Arten', () => {
  assert.deepEqual(A.emailPatch({PRICE_MOVE: true, NEWSLETTER: true}, CONSENT), {types: {PRICE_THRESHOLD: false, PRICE_MOVE: true, PRICE_EVENT: false, EARNINGS: false,
    SUPERTRADER_SIGNAL: false, QUANT_CHANGE: false, FUND_13F: false, ELLIOTT_CHANGE: false}, consent: 'vu-alarm-mail-v1'});
  assert.equal('consent' in A.emailPatch({}, CONSENT), false);
  assert.equal('consent' in A.emailPatch({PRICE_MOVE: true}, null), false, 'ohne Wortlaut keine Bestaetigung (der Worker lehnt ab)');
});

test('Kursschwelle: Eingabe mit Komma oder Punkt, Zahl > 0 mit Obergrenze; Zeile sagt aktiv oder ausgelöst mit Stichtag', () => {
  for (const [text, n] of [['200', 200], ['199,5', 199.5], ['199.5', 199.5], [' 1.234,56 ', 1234.56], ['0,0001', 0.0001], ['1000000', 1000000]]) assert.equal(A.parseValue(text), n, text);
  for (const bad of ['', ' ', '0', '-5', 'abc', '1e5', '1,2,3', '1000000,01', '12345678', '1,23456', null, undefined, '200 USD', '<b>']) assert.equal(A.parseValue(bad), null, String(bad));
  const active = A.thresholdLine({ticker: 'NVDA', direction: 'above', threshold: 200, currency: 'USD', active: true});
  assert.deepEqual([active.label, active.active], ['NVDA · Kurs über 200,00 USD', true]);
  assert.match(active.status, /einmal/);
  const fired = A.thresholdLine({ticker: 'NVDA', direction: 'below', threshold: 180, currency: 'USD', active: false, triggeredDate: '2026-11-26', triggeredClose: 175.5});
  assert.equal(fired.label, 'NVDA · Kurs unter 180,00 USD');
  assert.equal(fired.status, 'Ausgelöst am 26.11.2026 bei Schluss 175,50 USD. Ruht, bis du sie wieder aktivierst.');
});

test('Wortwahl und Oberfläche: beschreiben, keine Aufforderung; kein innerHTML; Split und einmaliges Auslösen stehen da', () => {
  const src = read('konto/alarme.js'), html = read('konto/einstellungen/index.html');
  const section = html.slice(html.indexOf('id="alarme"'), html.indexOf('id="ka-password"'));
  const texts = [...Object.values(A.TEXT), ...Object.values(A.MESSAGES), ...A.TYPES.flatMap(t => [t.title, t.sub]), section.replace(/<[^>]+>/g, ' ')].join(' ');
  assert.doesNotMatch(texts.replace(/keine Kauf- oder Verkaufsaufforderung/g, ''), /Signal|kaufen|verkaufen|Kauf|Empfehl|Chance|Kursziel|Einstieg|Stop-Loss|garantiert/i);
  assert.match(texts, /keine Kauf- oder Verkaufsaufforderung/);
  assert.match(texts, /Höchstens eine Sammelmail am Tag/); assert.match(texts, /Kein Newsletter/); assert.match(texts, /Abmeldelink/);
  assert.match(texts, /Bei einem Aktiensplit wird die Schwelle nicht umgerechnet/);
  assert.match(texts, /löst einmal aus und ruht dann, bis du sie wieder aktivierst/);
  assert.match(texts, /veröffentlichte Tagesschluss in der Währung des Listings/);
  assert.doesNotMatch(src, /innerHTML|insertAdjacentHTML|document\.write/);
  assert.match(src, /'\/aktie\/#\/' \+ encodeURIComponent\(t\.ticker\)/, 'Link zur Aktie');
  for (const id of ['alarme-status', 'alarme-email', 'alarme-consent', 'alarme-email-save', 'alarme-thresholds', 'alarme-threshold-form',
    'alarme-threshold-title', 'alarme-threshold-direction', 'alarme-threshold-value', 'alarme-threshold-status'])
    assert.ok(section.includes('id="' + id + '"'), id);
  // Der Zustellweg App (Formular „Benachrichtigungen“) bleibt, wie er war.
  assert.match(html, /data-notification="PRICE_EVENT"/);
});
