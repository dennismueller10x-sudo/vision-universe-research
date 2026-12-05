// Rendert die Hochformat-Präsentation als PDF und prüft Überlauf und Bilder.
//   python3 -m http.server 8811 --directory docs/design/report-studio-2026-12
//   node docs/design/report-studio-2026-12/praesentation/pdf.mjs --out=<ordner> [--bilder]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';

const { chromium } = createRequire(import.meta.url)('playwright');
const arg = (k, d) => process.argv.find((a) => a.startsWith('--' + k + '='))?.slice(k.length + 3) ?? d;
const out = arg('out');
if (!out) { console.error('--out=<ordner> fehlt'); process.exit(1); }
mkdirSync(out, { recursive: true });

const b = await chromium.launch();
const p = await b.newPage({ viewport: { width: 794, height: 1123 }, deviceScaleFactor: 1.5 });
await p.goto(arg('base', 'http://127.0.0.1:8811') + '/praesentation/index.html');
await p.waitForLoadState('networkidle');
await p.evaluate(() => document.fonts.ready);
const over = await p.$$eval('.page .pad', (ps) => ps.map((e, i) => [i + 1, e.scrollHeight - e.clientHeight]).filter((x) => x[1] > 1));
const broken = await p.$$eval('img', (is) => is.filter((i) => !i.naturalWidth).map((i) => i.src));
await p.emulateMedia({ media: 'print' });
await p.pdf({ path: out + '/Report-Studio-Konzept.pdf', preferCSSPageSize: true, printBackground: true });
if (process.argv.includes('--bilder')) {
  const pages = await p.$$('.page');
  for (let i = 0; i < pages.length; i++) await pages[i].screenshot({ path: `${out}/seite-${i + 1}.jpg`, quality: 80 });
}
await b.close();
if (over.length || broken.length) { console.error('Überlauf (Seite, Pixel):', JSON.stringify(over), 'fehlende Bilder:', broken); process.exit(1); }
console.log('ok');
