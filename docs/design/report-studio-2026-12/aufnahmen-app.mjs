// Bildschirmfotos und Beispiel-PDF der Reports-Oberfläche (index.html). Meldet JS-Fehler, fehlende Bilder und PDF-Überlauf.
//   node docs/design/report-studio-2026-12/aufnahmen-app.mjs --out=<ordner> --base=file://<pfad>/docs/design/report-studio-2026-12
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3) ?? d;
const out = arg('out'), base = arg('base');
if (!out || !base) { console.error('--out=<ordner> und --base=file://… fehlen'); process.exit(1); }
mkdirSync(out, { recursive: true });

const STATE = { wo: 'NDX', L: { dpe: 1, rev: 0 }, bw: null, n: 25, t: '' };
const b = await chromium.launch();
const errors = [];
const page = async (ctx) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript(() => { window.Date.now = () => 1796428800000; }); // fester Tag: derselbe Report des Tages in jeder Aufnahme
  await p.goto(base + '/index.html#/'); await p.waitForSelector('.varsw'); await p.evaluate(() => document.fonts.ready);
  return p;
};
const go = async (p, v, s) => { await p.evaluate(([v, s]) => { location.hash = '#/' + v + '/' + window.VUR.enc(s); }, [v, s]); await p.waitForTimeout(1100); };
const top = (p, y) => p.evaluate((y) => { document.querySelector('#view').scrollTop = y; }, y);
const shot = async (p, name) => { await p.waitForTimeout(700); await p.screenshot({ path: `${out}/${name}.jpg`, quality: 90 }); };

const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const p = await page(phone);
await shot(p, 'a-start');
await top(p, 560); await shot(p, 'a-start-2');
await top(p, 1150); await shot(p, 'a-start-3');
await go(p, 'b', { wo: 'all', L: {}, bw: null, n: 25, t: '' }); await shot(p, 'a-bauen-leer');
await go(p, 'b', STATE); await shot(p, 'a-bauen');
await p.click('[data-sheet=add]'); await shot(p, 'a-bedingung');
await p.evaluate(() => document.querySelector('#sheetbg').click());
await p.click('[data-sheet=lens]'); await shot(p, 'a-staerke');
await p.evaluate(() => document.querySelector('#sheetbg').click());
await p.click('[data-sheet=wo]'); await shot(p, 'a-ort');
await go(p, 'r', STATE); await shot(p, 'a-report');
await top(p, 520); await shot(p, 'a-report-2');
await top(p, 1250); await shot(p, 'a-report-3');
await top(p, 0); await p.click('#keep'); await p.click('.act a.btn'); await p.waitForTimeout(500); await p.screenshot({ path: `${out}/a-setzen.jpg`, quality: 90 });
await p.waitForTimeout(1500); await shot(p, 'a-pdf');
await go(p, 'r', { wo: 'list:thema-ki', L: {}, bw: 'wachstum', n: 30, t: 'KI' }); await shot(p, 'a-thema');
for (const k of ['A', 'B', 'C']) { await p.evaluate(() => { location.hash = '#/'; }); await p.waitForSelector('.varsw'); await p.click('[data-var=' + k + ']'); await top(p, 0); await shot(p, 'a-kopf-' + k.toLowerCase()); }
await p.click('[data-var=A]');

const desk = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const d = await page(desk);
await go(d, 'r', STATE); await shot(d, 'a-desktop');
const over = await d.$$eval('#pdf .page .pad', (ps) => ps.map((e, i) => [i + 1, e.scrollHeight - e.clientHeight]).filter((x) => x[1] > 1));
if (over.length) errors.push('PDF-Überlauf (Seite, Pixel) ' + JSON.stringify(over));
await d.emulateMedia({ media: 'print' });
await d.pdf({ path: `${out}/report-nasdaq-100.pdf`, preferCSSPageSize: true, printBackground: true, tagged: true });
const sheet = await b.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
const s = await page(sheet); await go(s, 'r', STATE); await s.emulateMedia({ media: 'print' });
const pages = await s.$$('#pdf .page');
for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: `${out}/a-pdf-${i + 1}.jpg`, quality: 88 });

await b.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
console.log('ok');
