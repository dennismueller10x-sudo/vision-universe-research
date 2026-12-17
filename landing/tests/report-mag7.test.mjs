// Aktienreport Magnificent 7 im Web (scripts/report-mag7.mjs): Platzhalter, Serienregeln, Sichtbarkeit bis zur Freigabe.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync, readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {reportSeiten, FORMATE} from '../scripts/report-mag7.mjs';

const landing = fileURLToPath(new URL('../', import.meta.url));
const {seiten, oeffentlich, ctx} = reportSeiten();

test('RM-1: Startseite und jede Firma mit Report werden gebaut, alle Platzhalter gefüllt', () => {
  assert.ok(seiten.find((s) => s.pfad === 'report/magnificent-7/index.html'));
  for (const t of Object.keys(ctx.reports)) assert.ok(seiten.find((s) => s.pfad === `report/magnificent-7/${ctx.reports[t].slug}/index.html`), t);
  for (const s of seiten) assert.ok(!/\{\{|undefined|NaN/.test(s.html), s.pfad);
});

test('RM-2: Daten für alle sieben, Kurse als Index (Start = 100), ein gemeinsamer Stichtag', () => {
  const {daten} = ctx;
  assert.equal(daten.firmen.length, 7);
  for (const f of daten.firmen) {
    for (const k of ['j1', 'j5', 'j10']) assert.equal(f.kurs[k][0][1], 100, `${f.ticker} ${k}`);
    assert.equal(f.kennzahlen.kursStand <= daten.stand, true);
    assert.ok(f.jahre.umsatz.length >= 10, f.ticker);
  }
});

test('RM-3: kein Kursziel, keine Empfehlungsworte (docs/legal/WORTWAHL.md)', () => {
  for (const s of seiten) {
    const text = s.html.replace(/<[^>]+>/g, ' ');
    assert.ok(!/Kursziel|Kaufempfehlung|unterbewertet|Schnäppchen|spricht dafür|spricht dagegen|wir empfehlen/i.test(text), s.pfad);
    assert.match(text, /Keine Anlageberatung/);
  }
});

test('RM-4: Sichtbarkeit hängt am Schalter oeffentlich (index nur in Produktion, Sitemap, Hinweis auf /report/)', () => {
  for (const s of seiten) assert.match(s.html, /<meta name="robots" content="noindex, nofollow">/);
  const build = readFileSync(resolve(landing, 'scripts/build.mjs'), 'utf8');
  assert.match(build, /production && report\.oeffentlich/);
  assert.match(build, /report\.oeffentlich\?report\.seiten:\[\]/);
  assert.match(build, /report\/index\.html'&&report\.oeffentlich/);
  assert.equal(typeof oeffentlich, 'boolean');
});

test('RM-7: alle sieben Firmen haben einen Report mit eigenem Teilen-Bild', () => {
  assert.equal(Object.keys(ctx.reports).length, 7);
  for (const s of seiten) assert.match(s.html, /og:image" content="https:\/\/www\.visionuniverse\.de\/assets\/share\/report-magnificent-7/, s.pfad);
});

test('RM-5: jedes Bild existiert, Fotos mit Bildnachweis', () => {
  for (const s of seiten) {
    for (const [, src] of s.html.matchAll(/src="(?:\.\.\/)+(web\/img\/[^"]+)"/g)) assert.ok(existsSync(resolve(landing, src)), src);
    const fotos = (s.html.match(/<figure class="mr-foto/g) || []).length, nachweise = (s.html.match(/Bild: /g) || []).length;
    assert.ok(nachweise >= fotos, s.pfad);
  }
});

test('RM-6: Formate', () => {
  assert.equal(FORMATE.bio2(3.35e12), '3,35 Bio. $');
  assert.equal(FORMATE.spct0(-0.24), '−24 %');
  assert.equal(FORMATE.zeitraum({bis: '2026-07-26'}), 'Aug. 2025 bis Juli 2026');
});
