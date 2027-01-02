// App-Ansichten auf Englisch für die Seiten unter /en/ (web/img/app/en/). Gleiche Namen und Breiten wie die deutschen Bilder.
//
//   node ../scripts/ci/static-server.mjs --port=8765 &      App aus dem Repo
//   node scripts/app-bilder-en.mjs [name …]                 alle oder einzelne
//
// Danach: node scripts/share-images.mjs --en (Bilder zum Teilen). Läuft lokal mit Playwright; die Bilder werden committet.
import { chromium } from 'playwright';
import { mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'), out = resolve(root, 'web/img/app/en'), base = process.env.APP || 'http://localhost:8765';
// Name: Adresse, größte Höhe der langen Ansicht in CSS-Pixeln
const SEITEN = { discover: ['/discover/', 3000], fundamental: ['/fundamental/', 1500], technical: ['/technical/', 1300], supertrader: ['/supertrader/', 2400], quant: ['/quant/', 2400], hedgefonds: ['/hedgefonds/', 1100], screener: ['/screener/', 1250], reports: ['/reports/', 2050], reels: ['/reels/', 3000], portfolios: ['/portfolios/', 2450], elliott: ['/elliott/', 850], ai: ['/ask/', 1250], apple: ['/aktie/#/AAPL', 1850] };
const nur = process.argv.slice(2), will = (n) => !nur.length || nur.includes(n);
await mkdir(out + '/kachel', { recursive: true });
const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
async function seite(adresse, width, height, deviceScaleFactor) {
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor, colorScheme: 'dark', serviceWorkers: 'block', isMobile: width < 700, hasTouch: width < 700 });
  await c.addInitScript(() => { localStorage.setItem('vu-lang-v1', 'en'); localStorage.setItem('vu-nav-kopf-hinweis', '1'); localStorage.setItem('vu-theme-default-v3', '1'); localStorage.setItem('vu-discover-theme-v1', 'dark'); });
  // Daten, die im Checkout fehlen, kommen von der öffentlichen Seite
  await c.route(base + '/**', async (r) => { const u = new URL(r.request().url()); if (r.request().isNavigationRequest() || existsSync(resolve(root, '..' + decodeURIComponent(u.pathname)))) return r.continue(); try { await r.fulfill({ response: await r.fetch({ url: 'https://research.visionuniverse.de' + u.pathname }) }); } catch { await r.continue().catch(() => {}); } });
  const p = await c.newPage();
  await p.goto(base + adresse, { waitUntil: 'load' }); await p.waitForTimeout(3500);
  await p.addStyleTag({ content: '.ak-statusline{display:none!important}' });
  return p;
}
const ende = (p) => p.context().close();
const arbeit = Object.entries(SEITEN).filter(([n]) => will(n)).map(([name, [adresse, hoch]]) => async () => {
  let p = await seite(adresse, 390, 844, 360 / 390);
  await p.screenshot({ path: `${out}/kachel/${name}.jpg`, type: 'jpeg', quality: 88 }); await ende(p);
  p = await seite(adresse, 390, 844, 2);
  // ohne Kopf und Leiste: die setzt die Website selbst darüber
  await p.addStyleTag({ content: 'vu-navigation,#vu-dock{display:none!important}' });
  for (let y = 0; y < hoch; y += 600) { await p.evaluate((v) => scrollTo(0, v), y); await p.waitForTimeout(150); }
  await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(500);
  const h = Math.min(hoch, await p.evaluate(() => document.documentElement.scrollHeight));
  await p.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 80, fullPage: true, clip: { x: 0, y: 0, width: 390, height: h } }); await ende(p);
  console.log(name, h);
});
if (will('web-desk')) arbeit.push(async () => { const p = await seite('/hedgefonds/', 1440, 900, 1); await p.screenshot({ path: out + '/web-desk.jpg', type: 'jpeg', quality: 86 }); await ende(p); });
if (will('web-ipad')) arbeit.push(async () => { const p = await seite('/technical/', 834, 1201, 600 / 834); await p.screenshot({ path: out + '/web-ipad.jpg', type: 'jpeg', quality: 86 }); await ende(p); });
if (will('dock')) arbeit.push(async () => { const p = await seite('/discover/', 390, 844, 2); await p.addStyleTag({ content: 'body{background:transparent!important}html{background:transparent!important}body>*:not(#vu-dock){visibility:hidden!important}' }); await p.screenshot({ path: out + '/dock.png', omitBackground: true, clip: { x: 0, y: 740, width: 390, height: 104 } }); await ende(p); });
let i = 0; await Promise.all([0, 1, 2].map(async () => { while (i < arbeit.length) await arbeit[i++](); }));
await browser.close();
