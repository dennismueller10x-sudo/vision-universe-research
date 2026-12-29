// Zurueck und Vor in der App-Huelle: echtes app/www, Website im Iframe, nativer Handler vuNav nachgestellt (wie iOS).
// Je Route: Start -> Route -> zurueck (Start) -> vor (Route). Dazu mehrere Ebenen, Fenster, Menue und Reel.
// Beide Welten: mit Navigation API und ohne (iOS vor 26.2). Kein Server noetig; alles kommt aus dem Repository.
//   node app/scripts/back-navigation-browser.mjs [--routes=/a/,/b/#/x] [--only=api|alt]
import {createRequire} from 'node:module';
import {readFile, stat} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
const {chromium} = createRequire(import.meta.url)('playwright');
const arg = (k, d) => process.argv.find(a => a.startsWith('--' + k + '='))?.slice(k.length + 3) || d;
const root = fileURLToPath(new URL('../../', import.meta.url)), ORIGIN = 'https://research.visionuniverse.de', START = '/willkommen/';
const ROUTES = arg('routes', '/discover/#/,/discover/#/welten,/quant/,/quant/#/aktie/NVDA,/technical/#/,/fundamental/#/ranglisten,/supertrader/strategies/,/elliott/#/NVDA,/hedgefonds/#/investoren,/screener/?view=results,/vorsorge/#/etfs,/portfolios/#/quant,/insights/,/insights/magazin/,/reports/#/themen,/reels/,/analysten/,/news/,/ask/,/aktie/#/NVDA,/academy/,/infos/,/technical/ideen/,/supertrader/,/preise/,/etf/,/,/konto/tarife/').split(',');
const OHNE_LEISTE = /^\/(preise|etf|status|konto\/(tarife|kuendigen))\/|^\/$/;   // Ausnahmen der Grundregel, scripts/NAVIGATION.md
const TYPES = {js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', html: 'text/html; charset=utf-8', json: 'application/json', svg: 'image/svg+xml', png: 'image/png', webp: 'image/webp', woff2: 'font/woff2'};
async function serve(route, base) {
  let path = decodeURIComponent(new URL(route.request().url()).pathname); if (path.endsWith('/')) path += 'index.html';
  try {
    if ((await stat(base + path)).isDirectory()) return await route.fulfill({status: 301, headers: {location: path + '/'}});
    const body = await readFile(base + path);
    return await route.fulfill({body, contentType: TYPES[path.split('.').pop()] || 'application/octet-stream'});
  } catch { return route.fulfill({status: 404, body: '404', contentType: 'text/html'}); }
}
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--no-sandbox']});
async function app(api, run) {
  const ctx = await browser.newContext({viewport: {width: 390, height: 844}, isMobile: true, hasTouch: true, serviceWorkers: 'block', userAgent: 'Mozilla/5.0 (iPhone) VUApp/1 VUEdge/1'});
  await ctx.addInitScript(withApi => {
    if (!withApi) Object.defineProperty(window, 'navigation', {value: undefined, configurable: true});
    if (location.host !== 'localhost') return;
    globalThis.Capacitor = {isNativePlatform: () => true, Plugins: {}};
    globalThis.VUNative = {App: {addListener: (n, fn) => { if (n === 'backButton') globalThis.__back = fn; }, minimizeApp: () => { globalThis.__min = (globalThis.__min || 0) + 1; }}};
    globalThis.webkit = {messageHandlers: {vuNav: {postMessage: m => { if (m.type === 'state') globalThis.__state = m; }}}};
  }, api);
  await ctx.route('**/*', r => {
    const u = new URL(r.request().url());
    if (u.host === 'localhost') return serve(r, root + 'app/www');
    return u.origin === ORIGIN ? serve(r, root) : r.abort();
  });
  const page = await ctx.newPage(); page.setDefaultTimeout(12000);
  try {
    await page.goto('https://localhost/'); await page.waitForFunction(() => globalThis.__vuReady);
    await page.evaluate(() => { const b = document.getElementById('skip-login'); if (!b.hidden) b.click(); });
    const frame = await (await page.waitForSelector('#v-start iframe', {state: 'attached'})).contentFrame();
    const at = () => frame.url().replace(ORIGIN, '');
    const settle = async () => { let last = null, same = 0; for (let i = 0; i < 60 && same < 4; i++) { const now = at() + await frame.evaluate(() => document.readyState !== 'loading' && document.documentElement.hasAttribute('data-vu-gestures')).catch(() => i); same = now === last && now.endsWith('true') ? same + 1 : 0; last = now; await page.waitForTimeout(120); } };
    const t = {
      page, frame, at, settle, state: () => page.evaluate(() => globalThis.__state),
      swipe: async dir => { const s = await t.state(); assert(s[dir], `Geste ${dir} gesperrt auf ${at()}`); await page.evaluate(d => VUAppNav.go(d), dir); await settle(); },
      open: async href => { await frame.evaluate(u => { const a = document.createElement('a'); a.href = u; document.body.append(a); a.click(); }, href); await settle(); },
    };
    await frame.waitForURL(ORIGIN + START); await settle(); await run(t);
  } finally { await ctx.close(); }
}
const jobs = [], failed = [];
for (const api of [true, false]) {
  const mode = api ? 'api' : 'alt'; if (arg('only', mode) !== mode) continue;
  for (const route of ROUTES) jobs.push([`${mode} ${route}`, api, async t => {
    await t.open(route); const there = t.at(); assert.notEqual(there, START);
    const knopf = t.frame.locator('vu-navigation .vu-back:visible, .vu-back-float:visible'); await knopf.first().waitFor(); assert.equal(await knopf.count(), 1, 'genau ein Zurueck-Knopf');
    if (!OHNE_LEISTE.test(there)) await t.frame.locator('#vu-dock').waitFor({state: 'attached'});
    await knopf.click(); await t.settle(); assert.equal(t.at(), START, 'Knopf zurueck'); await t.swipe('forward'); assert.equal(t.at(), there);
    await t.swipe('back'); assert.equal(t.at(), START, 'zurueck'); await t.swipe('forward'); assert.equal(t.at(), there, 'vor');
  }]);
  jobs.push([`${mode} vier Ebenen zurueck und vor`, api, async t => {
    const path = [t.at()]; for (const h of ['/quant/#/', '/quant/#/aktien', '/aktie/#/NVDA', '/technical/#/muster']) { await t.open(h); path.push(t.at()); }
    for (let i = 3; i >= 0; i--) { await t.swipe('back'); assert.equal(t.at(), path[i]); }
    assert.equal((await t.state()).back, false);
    for (let i = 1; i <= 4; i++) { await t.swipe('forward'); assert.equal(t.at(), path[i]); }
  }]);
  jobs.push([`${mode} Konto ohne Anmeldung ist keine Falle`, api, async t => {
    await t.open('/mein-dashboard/'); await t.page.waitForFunction(() => !document.getElementById('v-account').hidden);
    await t.page.evaluate(() => VUAppNav.go('back')); await t.frame.waitForURL(ORIGIN + START);
  }]);
  jobs.push([`${mode} Android-Zurueck: Verlauf, auf dem Start minimieren`, api, async t => {
    await t.open('/news/'); await t.page.evaluate(() => globalThis.__back()); await t.settle(); assert.equal(t.at(), START);
    assert.equal(await t.page.evaluate(() => globalThis.__min || 0), 0);
    await t.page.evaluate(() => globalThis.__back()); await t.page.waitForFunction(() => globalThis.__min === 1);
  }]);
  // Owner 29.12.2026: Home -> Suche -> NVIDIA -> News; Leiste unten und Knopf im Kopf muessen auf jedem Schritt tragen.
  jobs.push([`${mode} Aktie und News: Leiste und Zurueck-Knopf`, api, async t => {
    const knopf = t.frame.locator('vu-navigation .vu-back'), leiste = t.frame.locator('#vu-dock a[data-id=home]');
    assert.equal(await knopf.count(), 0, 'kein Knopf auf Home');
    await t.open('/aktie/#/NVDA'); await knopf.waitFor(); await leiste.waitFor();
    await t.frame.evaluate(() => document.querySelector('#vu-dock').shadowRoot.querySelector('a[data-id=news]').click()); await t.settle();
    assert.equal(t.at(), '/insights/'); await knopf.waitFor(); await leiste.waitFor();
    await knopf.click(); await t.settle(); assert.equal(t.at(), '/aktie/#/NVDA');
    await knopf.click(); await t.settle(); assert.equal(t.at(), START);
    await t.swipe('forward'); assert.equal(t.at(), '/aktie/#/NVDA');
    await t.frame.evaluate(() => document.querySelector('#vu-dock').shadowRoot.querySelector('a[data-id=home]').click()); await t.settle(); assert.equal(t.at(), START);
  }]);
  // Greift die native Geste nicht, erreicht die Beruehrung die Seite; bricht WebKit sie ab (touchcancel), hat die native gegriffen.
  jobs.push([`${mode} Randwischen ohne native Geste`, api, async t => {
    await t.open('/quant/#/'); const cdp = await t.page.context().newCDPSession(t.page), touch = (type, x) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints: x === null ? [] : [{x, y: 420}]});
    const here = t.at();
    await touch('touchStart', 6); await touch('touchMove', 90); await touch('touchMove', 240); await touch('touchCancel', null); await t.settle(); assert.equal(t.at(), here, 'abgebrochen');
    await touch('touchStart', 6); await touch('touchMove', 90); await touch('touchMove', 240); await touch('touchEnd', null); await t.settle(); assert.equal(t.at(), START, 'gewischt');
  }]);
  jobs.push([`${mode} Seite antwortet nicht: die Huelle holt den Nutzer zurueck`, api, async t => {
    await t.frame.evaluate(() => { location.href = '/gibt-es-nicht-xyz'; }); await t.frame.waitForURL('**/gibt-es-nicht-xyz');
    await t.page.evaluate(() => VUAppNav.go('back')); await t.frame.waitForURL(ORIGIN + START, {timeout: 8000});
  }]);
  jobs.push([`${mode} Menue schliesst zuerst`, api, async t => {
    await t.open('/quant/#/'); const here = t.at();
    await t.frame.evaluate(() => { const n = document.querySelector('vu-navigation'); n.openMenu(); }); await t.page.waitForTimeout(200);
    await t.swipe('back'); assert.equal(t.at(), here); assert.equal(await t.frame.locator('vu-navigation[open]').count(), 0);
    await t.swipe('back'); assert.equal(t.at(), START);
  }]);
  jobs.push([`${mode} Aktie: Fenster und Reel`, api, async t => {
    await t.open('/aktie/#/NVDA');
    // Fenster wie die Seite selbst: Verlaufseintrag, VUUI, Aufraeumen ueber vu-sheet-close
    await t.frame.evaluate(() => {
      const d = document.createElement('div'); d.innerHTML = VUUI.sheet('t-sheet', 'Test', '<p>x</p>'); const el = d.firstChild; document.body.append(el);
      history.pushState({akSheet: 'test'}, ''); el.addEventListener('vu-sheet-close', () => { if (history.state && history.state.akSheet === 'test') history.back(); }); VUUI.openSheet(el);
    });
    await t.page.waitForTimeout(400); await t.swipe('back');
    assert.equal(t.at(), '/aktie/#/NVDA'); assert.equal(await t.frame.locator('#t-sheet:visible').count(), 0, 'Fenster zu');
    await t.open('/aktie/#/NVDA/analyse');
    const reel = t.frame.locator('[data-ak-reel]').first(); await reel.waitFor({state: 'attached'}); await reel.evaluate(b => b.click());
    await t.frame.locator('.vr').waitFor(); await t.page.waitForTimeout(500); await t.swipe('back');
    assert.equal(await t.frame.locator('.vr').count(), 0, 'Reel zu'); assert.equal(t.at(), '/aktie/#/NVDA/analyse');
    await t.swipe('back'); assert.equal(t.at(), '/aktie/#/NVDA');
    await t.swipe('back'); assert.equal(t.at(), START, 'kein leerer Schritt nach dem Fenster');
  }]);
}
const total = jobs.length;
await Promise.all(Array.from({length: Number(arg('parallel', 6))}, async () => { for (let j; (j = jobs.shift());) { try { await app(j[1], j[2]); } catch (e) { failed.push(j[0]); console.error('FEHLER', j[0], String(e.message).split('\n').slice(0, 6).join(' ')); } } }));
await browser.close();
console.log(`Zurueck/Vor in der App-Huelle: ${total - failed.length}/${total}`); process.exitCode = failed.length ? 1 : 0;
