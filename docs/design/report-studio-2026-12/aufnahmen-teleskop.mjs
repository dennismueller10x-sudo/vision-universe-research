// Bildschirmfotos und Beispiel-PDF der Teleskop-Oberfläche (index.html). Meldet JS-Fehler und PDF-Überlauf.
//   Ohne Server: --base=file://<pfad>/docs/design/report-studio-2026-12
//   node docs/design/report-studio-2026-12/aufnahmen-teleskop.mjs --out=<ordner>
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3) ?? d;
const out = arg('out');
const base = arg('base', 'http://127.0.0.1:8811');
if (!out) { console.error('--out=<ordner> fehlt'); process.exit(1); }
mkdirSync(out, { recursive: true });

const STATE = { wo: 'NDX', L: { dpe: 1, rev: 0 }, bw: null, n: 25, t: '' };
const b = await chromium.launch();
const errors = [];
const page = async (ctx) => { const p = await ctx.newPage(); p.on('pageerror', (e) => errors.push(String(e))); await p.goto(base + '/index.html#/'); await p.waitForSelector('.hero'); await p.evaluate(() => document.fonts.ready); return p; };
const go = async (p, v, s) => { await p.evaluate(([v, s]) => { location.hash = '#/' + v + '/' + window.VUR.enc(s); }, [v, s]); await p.waitForTimeout(1200); };
const shot = (p, name) => p.screenshot({ path: `${out}/${name}.jpg`, quality: 88 });

const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await page(phone);
await shot(p, 't-start');
await p.evaluate(() => window.scrollTo(0, 560)); await shot(p, 't-start-2');
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot(p, 't-pass-leer');
await go(p, 's', { wo: 'all', L: {}, bw: null, n: 25, t: '' }); await shot(p, 't-teleskop-leer');
await go(p, 's', STATE); await shot(p, 't-teleskop');
await p.evaluate(() => window.scrollTo(0, 330)); await shot(p, 't-linsen');
await go(p, 'e', STATE); await shot(p, 't-sternbild');
await p.evaluate(() => window.scrollTo(0, 470)); await shot(p, 't-sternbild-2');
await p.click('#keep'); await p.click('#develop'); await p.waitForTimeout(600); await shot(p, 't-entwickeln');
await p.waitForTimeout(1500); await shot(p, 't-pdf');
await p.goto(base + '/index.html#/'); await p.reload(); await p.waitForSelector('.hero');
await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight)); await shot(p, 't-pass');

const desk = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const d = await page(desk);
await go(d, 's', STATE); await shot(d, 't-desktop');
await go(d, 'e', STATE);
const over = await d.$$eval('#pdf .page .pad', (ps) => ps.map((e, i) => [i + 1, e.scrollHeight - e.clientHeight]).filter((x) => x[1] > 1));
if (over.length) errors.push('PDF-Überlauf (Seite, Pixel) ' + JSON.stringify(over));
const gap = await d.$eval('#pdf .page.cover', (pg) => pg.querySelector('.open').getBoundingClientRect().top - pg.querySelector('table').getBoundingClientRect().bottom);
if (gap < 4) errors.push('Deckblatt: Tabelle stößt an den Kasten (' + Math.round(gap) + ' px)');
await d.emulateMedia({ media: 'print' });
await d.pdf({ path: `${out}/teleskop-nasdaq-100.pdf`, preferCSSPageSize: true, printBackground: true, tagged: true });
const sheet = await b.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
const s = await page(sheet); await go(s, 'p', STATE); await s.emulateMedia({ media: 'print' });
await (await s.$('#pdf .page')).screenshot({ path: `${out}/t-pdf-deckblatt.jpg`, quality: 88 });

await b.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('ok');
