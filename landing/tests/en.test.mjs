// Englische Fassung unter /en/ (scripts/en.mjs, Wörterbuch en/texte.json).
// Rot bei fehlenden Übersetzungen: dieser Test läuft nur in der Landing-CI von Code-PRs. Datenläufe pushen direkt nach main und
// der Cloudflare-Bau ruft ihn nicht auf; dort bleibt ein neuer deutscher Text einfach deutsch stehen und der Build meldet ihn.
import test, {before, after} from 'node:test';
import assert from 'node:assert/strict';
import {readFile, readdir, rm, access, mkdir, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {build, root} from '../scripts/build.mjs';
import {EN_SEITEN, EN_SKRIPTE, baueEnglisch, enUrl, woerterbuch, zerlege, jpegHoehe, lese, schreibe} from '../scripts/en.mjs';

const out = resolve(root, 'tests/output/englisch'), SITE = 'https://www.visionuniverse.de';
const lies = (p) => readFile(resolve(out, p), 'utf8');
const urlVon = (p) => '/' + p.replace(/index\.html$/, '');
before(() => build({output: out, production: true, config: {mode: 'closed', privacyReviewed: true, privacyHtmlPath: 'legal-drafts/newsletter-public-2026-10-16.html'}, gaId: 'G-TEST1234'}));
after(() => rm(out, {recursive: true, force: true}));
const alle = async (dir = out) => (await Promise.all((await readdir(dir, {withFileTypes: true})).map((e) => e.isDirectory() ? alle(resolve(dir, e.name)) : e.name.endsWith('.html') ? [resolve(dir, e.name).slice(out.length + 1)] : []))).flat();

test('EN-1 · jeder Text der englischen Seiten und Skripte hat eine Übersetzung', async () => {
  // Noch einmal über die fertige Ausgabe: gleiches Ergebnis, und der Lauf ist wiederholbar.
  const vorher = await lies('en/index.html'), r = await baueEnglisch(out);
  assert.deepEqual(r.fehlend, [], 'landing/en/texte.json ergänzen (node landing/scripts/en.mjs --fehlend)');
  assert.deepEqual(r.veraltet, [], 'Text im Skript geändert: Abschnitt "skripte" in landing/en/texte.json nachziehen');
  assert.equal(await lies('en/index.html'), vorher);
  const deutsch = /[äöüßÄÖÜ]|\b(und|der|die|das|ist|nicht|mit|für|oder|eine|zum|zur|auf|wird|deine?|Aktien?)\b/;
  for (const d of EN_SKRIPTE) {
    const js = (await lies('en/' + d)).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    const rest = [...js.matchAll(/"([^"\n]*)"|'([^'\n]*)'/g)].map((m) => m[1] ?? m[2]).filter((t) => deutsch.test(t) && !/Börse|BFS Society/.test(t));
    assert.deepEqual(rest, [], d);
  }
});
test('EN-2 · fehlt ein Eintrag, baut die Seite trotzdem und der Text bleibt deutsch', async () => {
  const wb = woerterbuch(), k = 'Die App, die dir jede Aktie in einfachen Sätzen erklärt.';
  assert.ok(wb.texte[k]); delete wb.texte[k];
  const r = await baueEnglisch(out, {wb});
  assert.deepEqual(r.fehlend.map((x) => x.text), [k]); assert.ok((await lies('en/index.html')).includes(k));
  await baueEnglisch(out);
});
test('EN-3 · Kopf: Sprache, Adresse, hreflang auf beiden Fassungen, Sitemap, strukturierte Daten', async () => {
  const sitemap = await lies('sitemap.xml');
  for (const p of EN_SEITEN) {
    const en = await lies('en/' + p), de = await lies(p);
    assert.match(en, /<html lang="en"/, p); assert.match(de, /<html[^>]* lang="de"|<html lang="de"/, p);
    // Partnerseite: nur per Direktlink, auf Deutsch wie Englisch ohne canonical, noindex und nicht in der Sitemap
    const partner = p === 'partner/index.html';
    if (!partner) assert.ok(en.includes(`<link rel="canonical" href="${SITE}${enUrl(p)}">`), p + ': canonical');
    for (const h of [en, de]) for (const [l, u] of [['de', urlVon(p)], ['en', enUrl(p)], ['x-default', urlVon(p)]]) assert.equal(h.split(`<link rel="alternate" hreflang="${l}" href="${SITE}${u}">`).length, 2, `${p}: hreflang ${l}`);
    assert.doesNotMatch(en, /content="de_DE"|"inLanguage":"de/, p);
    assert.equal((en.match(/<meta name="robots" content="([^"]*)"/) || [])[1], (de.match(/<meta name="robots" content="([^"]*)"/) || [])[1], p);
    assert.equal(sitemap.includes(`<loc>${SITE}${enUrl(p)}</loc>`), !partner, p + ': Sitemap');
    for (const [, j] of en.matchAll(/<script type="application\/ld\+json"[^>]*>([^<]*)<\/script>/g)) JSON.parse(j);
  }
});
test('EN-4 · jede Seite hat genau einen Knopf zur anderen Sprache', async () => {
  for (const p of await alle()) {
    const html = await lies(p), m = [...html.matchAll(/<a class="langsw" href="([^"]+)"/g)].map((x) => x[1]);
    const ziel = p.startsWith('en/') ? urlVon(p.slice(3)) : EN_SEITEN.includes(p) ? enUrl(p) : '/en/';
    assert.deepEqual(m, [ziel], p);
  }
});
test('EN-5 · Verweise: englische Ziele, App mit lang=en, nichts Totes, keine News, kein Newsletter, keine Vorsorge', async () => {
  for (const p of EN_SEITEN) {
    const html = await lies('en/' + p), ids = new Set([...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]));
    assert.doesNotMatch(html, /<form\b|newsletter-form|produkte\/vorsorge|data-vid=|<video/, p);
    for (const [tag, href] of html.matchAll(/<a\b[^>]*\shref="([^"]+)"[^>]*>/g)) {
      if (tag.includes('langsw') || /^mailto:/.test(href)) continue;
      if (href.startsWith('#')) { assert.ok(ids.has(href.slice(1)), `${p}: ${href}`); continue; }
      if (href.startsWith('https://research.')) { assert.match(href, /\?(?:[^#]*&)?lang=en(#|$)/, `${p}: ${href}`); continue; }
      if (href.startsWith('https://')) continue;
      assert.match(href, /^\/(en\/|impressum\/|datenschutz\/)/, `${p}: ${href}`);
      await access(resolve(out, '.' + href.replace(/[?#].*$/, '') + 'index.html'));
    }
    for (const [, src] of html.matchAll(/\s(?:src|data-img)="([^"]+)"/g)) await access(resolve(out, '.' + src.replace(/\?.*$/, '')));
  }
});
test('EN-6 · deutsche Seiten bleiben bis auf Knopf und hreflang unverändert', async () => {
  for (const p of EN_SEITEN) {
    const de = await lies(p);
    assert.doesNotMatch(de, /\/en\/(?!")[^"]*\.(?:js|jpg)/, p);
    assert.equal(schreibe(lese(de)), de, p + ': der Leser erhält jedes Zeichen');
  }
  assert.match(await lies('index.html'), /href="#newsletter"/);
});
test('EN-7 · Zahlen: englische Schreibweise, nie gerundet', () => {
  const z = (t) => zerlege(t).werte;
  assert.deepEqual(z('2.385 von 24,6 Mrd. $ und 1.800 €, 26 %'), ['2,385', '$24.6B', '€1,800', '26%']);
  assert.deepEqual(z('Stand 23.12.2026, Start 1. Januar 2027'), ['Dec 23, 2026', 'January 1, 2027']);
  assert.deepEqual(zerlege('Nasdaq-100 und 13F, 200-Tage-Linie'), {muster: 'Nasdaq-100 und 13F, 200-Tage-Linie', werte: []});
});
test('EN-8 · App-Bilder: englisches Bild ersetzt das deutsche samt Höhe, sobald es da ist', async () => {
  assert.equal(jpegHoehe(await readFile(resolve(root, 'web/img/app/apple.jpg'))), 1833);
  // Platzhalter: ein anderes Bild mit anderer Höhe als „englisches“ Quant-Bild
  const ziel = resolve(out, 'web/img/app/en/quant.jpg'), vorher = await lies('en/produkte/quant/index.html'), echt = await readFile(ziel).catch(() => null);
  await mkdir(resolve(ziel, '..'), {recursive: true}); await writeFile(ziel, await readFile(resolve(root, 'web/img/app/apple.jpg')));
  await baueEnglisch(out);
  const html = await lies('en/produkte/quant/index.html'), start = await lies('en/index.html');
  assert.match(html, /src="\/web\/img\/app\/en\/quant\.jpg"/); assert.match(start, /src="\/web\/img\/app\/en\/quant\.jpg"[^>]*--H:1833/); assert.match(start, /data-apph='[^']*"quant":1833/);
  assert.doesNotMatch(await lies('produkte/quant/index.html'), /img\/app\/en\//);
  echt ? await writeFile(ziel, echt) : await rm(ziel); await baueEnglisch(out); assert.equal(await lies('en/produkte/quant/index.html'), vorher);
});
