/* Audit 21.11.2026: Darstellungs-Timing in live-production-qa.mjs ist begrenzt wiederholbar, echte Inhaltspruefungen bleiben
   unmittelbar und unveraendert. Quelltext-Vertrag (kein Browser): jede Abwartefunktion steht VOR der unveraenderten Pruefung. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

const src = readFileSync(fileURLToPath(new URL('../live-production-qa.mjs', import.meta.url)), 'utf8');

test('eventually wartet hoechstens 10 x 500 ms und gibt nur den Wert zurueck (keine Pruefung)', () => {
 assert.match(src, /async function eventually\(read,\{tries=10,delayMs=500\}=\{\}\)/);
 assert.doesNotMatch(src.match(/async function eventually[\s\S]*?\n\}/)[0], /assert|throw/);
});
test('Ueberlauf, Navigation und Kapitel-Links werden erst abgewartet, dann unveraendert geprueft', () => {
 assert.match(src, /await eventually\(async\(\)=>!\(await page\.evaluate\(\(\)=>document\.documentElement\.scrollWidth>innerWidth\)\)\);assert\.equal\(await page\.evaluate\(\(\)=>document\.documentElement\.scrollWidth>innerWidth\),false\)/);
 assert.match(src, /await chapterSettled\(page\);assert\.equal\(await page\.locator\('vu-navigation'\)\.count\(\),1\);assert\(await chapter\.locator\('a'\)\.count\(\)>0\)/);
});

/* Zehnte Abschaltung 14.12.2026 (Pages-Lauf 49245367568): die Aktienanalyse zeigt das Kapitel schon im Laden; TSLA zaehlte
   2 von 3 Datenpfaden, der dritte war noch unterwegs. Gezaehlt und geprueft wird erst nach chapterSettled. */
test('Datenpfade und Kapiteltext werden erst nach dem fertigen Kapitel geprueft', () => {
 const loop = src.slice(src.indexOf("{waitUntil:'domcontentloaded'});await showChapter(page);"), src.indexOf('assertConsumerResponses(responses,ticker)'));
 assert.match(loop, /^\{waitUntil:'domcontentloaded'\}\);await showChapter\(page\);[\s\S]*await chapterSettled\(page\);\n  const chapter=/);
 assert.ok(loop.indexOf('await chapterSettled(page)') < loop.indexOf("includes('derzeit nicht verfügbar')"));
});

/* Achte Abschaltung 09.12.2026 (Pages-Lauf 48302748119): Kapitel nach showChapter neu eingehaengt, noch im Laden, 5 s zu kurz.
   chapterSettled wird aus dem Quelltext geladen und mit einer Fake-Seite ausgefuehrt (kein Browser). */
function loadChapterSettled(showChapter) {
 const fn = src.match(/async function chapterSettled[\s\S]*?\n\}/)[0];
 return new Function('showChapter', fn + '\nreturn chapterSettled;')(showChapter);
}
const timeout = () => Object.assign(new Error('Timeout 15000ms exceeded'), {name: 'TimeoutError'});
function fakePage(results) {
 const calls = [];
 return {calls, waitForFunction: async (f, arg, opts) => { calls.push(opts.timeout); const r = results.shift(); if (r instanceof Error) throw r; return true; }};
}

test('chapterSettled: wartet auf Navigation, fertiges Kapitel (aria-busy=false) und Links, hoechstens 3 x 15 s', () => {
 const fn = src.match(/async function chapterSettled[\s\S]*?\n\}/)[0];
 assert.match(fn, /attempts=3/);
 assert.match(fn, /\{timeout:15000\}/);
 assert.match(fn, /querySelectorAll\('vu-navigation'\)\.length===1/);
 assert.match(fn, /getAttribute\('aria-busy'\)==='false'&&c\.querySelector\('a'\)/);
 assert.doesNotMatch(fn, /assert/);
});
test('chapterSettled: neu eingehaengtes Kapitel -> erneut sichtbar machen und weiter warten (Lauf 48302748119)', async () => {
 let shown = 0;
 const page = fakePage([timeout(), true]);
 await loadChapterSettled(async () => { shown++; })(page);
 assert.deepEqual(page.calls, [15000, 15000]);
 assert.equal(shown, 1);
});
test('chapterSettled: dauerhaft falscher Zustand faellt nach 3 Versuchen ohne eigenen Fehler auf die unveraenderte Pruefung durch', async () => {
 let shown = 0;
 const page = fakePage([timeout(), timeout(), timeout(), true]);
 await loadChapterSettled(async () => { shown++; })(page);
 assert.equal(page.calls.length, 3);
 assert.equal(shown, 2);
});
test('chapterSettled: jeder andere Fehler sofort (kein Wiederholen)', async () => {
 const page = fakePage([Object.assign(new Error('Target closed'), {name: 'Error'})]);
 await assert.rejects(loadChapterSettled(async () => {})(page), /Target closed/);
 assert.equal(page.calls.length, 1);
 const page2 = fakePage([timeout()]);
 await assert.rejects(loadChapterSettled(async () => { throw new Error('PAGE_CRASH'); })(page2), /PAGE_CRASH/);
});
test('chapterSettled: Sichtbarmachen im Wiederholungsfall ist selbst begrenzt; sein Timeout faellt ebenfalls auf die Pruefung durch', async () => {
 const page = fakePage([timeout()]);
 await loadChapterSettled(async () => { throw timeout(); })(page);
 assert.equal(page.calls.length, 1);
});
test('Navigation: nur TimeoutError wird wiederholt (3 Versuche), alles andere sofort', () => {
 const g = src.match(/async function gotoWithRetry[\s\S]*?\n\}/)[0];
 assert.match(g, /attempts=3/);
 assert.match(g, /e\?\.name!=='TimeoutError'\)throw e/);
});
test('Screenshot ist Kosmetik (3 Versuche, dann ohne Bild); der Bericht nennt es', () => {
 assert.match(src, /async function shoot\(page,path\)\{\n for\(let i=0;i<3;i\+\+\)/);
 assert.match(src, /status:'PASS',screenshot,consumerRequests/);
});
test('Inhaltspruefungen bleiben sofort: Text, Seitenfehler, Antworten, Manifest-Hashes, geschlossenes Gate', () => {
 for (const needle of ["includes('derzeit nicht verfügbar'),ticker)", 'assert.deepEqual(errors,[])', 'assertConsumerResponses(responses,ticker)',
  'assert.equal(bytes.length,meta.bytes,path)', "createHash('sha256').update(bytes).digest('hex'),meta.sha256,path)", "assert.equal(await closed.locator('.ci-company-intelligence').count(),0)", "assert.equal(release.sourceCommit,expectedSha,'WRONG_PRODUCTION_COMMIT')"])
  assert.ok(src.includes(needle), needle);
});
