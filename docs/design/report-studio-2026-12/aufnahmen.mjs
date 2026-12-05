// Erzeugt Beispiel-PDFs und Bildschirmfotos des Prototyps (Playwright/Chromium).
//   python3 -m http.server 8811 --directory docs/design/report-studio-2026-12
//   node docs/design/report-studio-2026-12/aufnahmen.mjs --out=<ordner> [--base=http://127.0.0.1:8811]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');

const arg = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3) ?? d;
const out = arg('out');
const base = arg('base', 'http://127.0.0.1:8811');
if (!out) { console.error('--out=<ordner> fehlt'); process.exit(1); }
mkdirSync(out, { recursive: true });

const b = await chromium.launch();
const errors = [];
const open = async (ctx, hash) => {
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.goto(base + '/index.html' + hash);
  await p.waitForSelector('#app *');
  await p.evaluate(() => document.fonts.ready);
  return p;
};

// Rezepte der Bibliothek einsammeln: Titel -> Adresse
const desk = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const lib = await open(desk, '#/');
const links = await lib.$$eval('a.rc', (as) => as.map((a) => [a.querySelector('.rc-t').textContent, a.getAttribute('href')]));
const href = (t) => links.find((l) => l[0].startsWith(t))[1];
await lib.screenshot({ path: out + '/desktop-bibliothek.jpg', quality: 88 });

const PDFS = [['Nasdaq-100', 'nasdaq-100-bewertung'], ['Fallen Angels', 'fallen-angels'], ['Quant-Faktor Qualität', 'quant-qualitaet']];
for (const [t, name] of PDFS) {
  const p = await open(desk, href(t));
  if (name === 'nasdaq-100-bewertung') await p.screenshot({ path: out + '/desktop-baukasten.jpg', quality: 88 });
  const over = await p.$$eval('#pdf .page .pad', (ps) => ps.map((e, i) => [i + 1, e.scrollHeight - e.clientHeight]).filter((x) => x[1] > 1));
  if (over.length) errors.push(name + ': Überlauf (Seite, Pixel) ' + JSON.stringify(over));
  await p.emulateMedia({ media: 'print' });
  await p.pdf({ path: `${out}/${name}.pdf`, preferCSSPageSize: true, printBackground: true, tagged: true });
  console.log(name, await p.$$eval('#pdf .page', (x) => x.length), 'Seiten');
  await p.close();
}

// Einzelne PDF-Seiten als Bild (für Präsentation und README)
const sheet = await b.newContext({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 2 });
for (const [t, name] of PDFS.slice(0, 2)) {
  const p = await open(sheet, href(t));
  await p.emulateMedia({ media: 'print' });
  const pages = await p.$$('#pdf .page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: `${out}/pdf-${name}-${i + 1}.jpg`, quality: 88 });
  await p.close();
}

// Handy
const phone = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
const pl = await open(phone, '#/');
await pl.screenshot({ path: out + '/handy-bibliothek.jpg', quality: 88 });
await pl.evaluate(() => document.querySelector('section.wrap').scrollIntoView());
await pl.screenshot({ path: out + '/handy-bibliothek-2.jpg', quality: 88 });
const pr = await open(phone, href('Nasdaq-100'));
await pr.screenshot({ path: out + '/handy-baukasten.jpg', quality: 88 });
await pr.evaluate(() => { document.querySelectorAll('.step')[2].scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
await pr.screenshot({ path: out + '/handy-kennzahlen.jpg', quality: 88 });
await pr.click('#seg [data-p=hits]');
await pr.screenshot({ path: out + '/handy-treffer.jpg', quality: 88 });
await pr.click('#seg [data-p=pdf]');
await pr.screenshot({ path: out + '/handy-pdf.jpg', quality: 88 });

await b.close();
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
