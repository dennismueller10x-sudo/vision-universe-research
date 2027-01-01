#!/usr/bin/env node
// Supertrader — Browser-QA (mobil 390 px und Desktop 1280 px).
//
// Startet einen statischen Server auf dem Repository (oder --site=<dir>),
// oeffnet alle Supertrader-Routen und prueft: keine Seiten-/Konsolenfehler,
// kein horizontaler Ueberlauf, Kerninhalt gerendert, mobile Bottom-Navigation
// sichtbar, Chart zeichnet auf der Strategy Lens. Screenshots nach --out.
//
// Aufruf: node scripts/supertrader/browser-qa.mjs [--site=.] [--out=qa] [--base=http://...] [--sf-candidates=<dir>] [--technical=<dir>]
// --sf-candidates: Ausgabe eines Kandidatenlaufs fuer die befuellte Pruefung; der Server liefert sie
// unter /supertrader/data/sf-candidates/. Ohne Daten muss jede Ansicht den gekennzeichneten Leerzustand zeigen.
// --technical: Ausgabe von scripts/technical/world/build-screener.mjs --out <dir> (meta.json + stock/); der Server liefert
// sie unter /technical/data/meta.json und /technical/data/stock/. Ohne Angabe gilt der committete Stand.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { szeneMitWiederholung, wiederholungNach } from '../quality/transient-5xx.mjs';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const SITE = path.resolve(args.site || '.');
const OUT = path.resolve(args.out || 'supertrader-qa');
fs.mkdirSync(OUT, { recursive: true });

function loadPlaywright() {
  const tries = [args.playwright, 'playwright', '/opt/node22/lib/node_modules/playwright'].filter(Boolean);
  for (const t of tries) { try { return createRequire(import.meta.url)(t); } catch { /* weiter */ } }
  throw new Error('playwright nicht gefunden (--playwright=<pfad>)');
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.gz': 'application/gzip', '.woff2': 'font/woff2', '.png': 'image/png', '.svg': 'image/svg+xml' };
const SF_DIR = args['sf-candidates'] ? path.resolve(args['sf-candidates']) : null;
const SF_PREFIX = '/supertrader/data/sf-candidates/';
const TW_DIR = args.technical ? path.resolve(args.technical) : null;
const TW_STOCK = '/technical/data/stock/';
function serve(root) {
  const server = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    let file = path.join(root, p);
    if (SF_DIR && p.startsWith(SF_PREFIX)) { file = path.join(SF_DIR, p.slice(SF_PREFIX.length)); if (!file.startsWith(SF_DIR)) { res.writeHead(403); return res.end(); } }
    else if (TW_DIR && (p === '/technical/data/meta.json' || p.startsWith(TW_STOCK))) { file = path.join(TW_DIR, p.slice('/technical/data/'.length)); if (!file.startsWith(TW_DIR)) { res.writeHead(403); return res.end(); } }
    else if (!file.startsWith(root)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r(server)));
}

async function main() {
  const { chromium } = loadPlaywright();
  let server = null, base = args.base;
  if (!base) { server = await serve(SITE); base = `http://127.0.0.1:${server.address().port}`; }
  const signals = JSON.parse(fs.readFileSync(path.join(SITE, 'supertrader/data/signals.json'), 'utf8'));
  const registry = JSON.parse(fs.readFileSync(path.join(SITE, 'supertrader/data/registry.json'), 'utf8'));
  const hasPortfolio = fs.existsSync(path.join(SITE, 'supertrader/data/portfolio.json'));
  let lensSymbol = null;
  for (const st of Object.values(signals.strategies)) { if (st.open[0]) { lensSymbol = st.open[0].symbol; break; } }
  const routes = [
    // App-Konzept 2 (14.11.2026): die Startseite beginnt mit dem Trichter „Muster erkannt · Regel erfüllt · Plan fertig“ (vorher Überschrift h1.st-x-lt).
    ['home', '/supertrader/', '.st-k-funnel'],
    ['signals', '/supertrader/treffer/', '.st-r-chips button'],
    ['signals-redirect', '/supertrader/signals/?method=DONCHIAN_TURTLE', '.st-r-chips button[aria-pressed="true"][data-v="DONCHIAN_TURTLE"]'],
    ['signals-canslim', '/supertrader/treffer/?method=CANSLIM', '.st-r-row[data-partial], .st-r .vu-blank'],
    ['strategies', '/supertrader/strategies/', 'h1.st-x-lt'],
    ['backtests', '/supertrader/forschung/', '.st-btrow'],
    ['backtests-redirect', '/supertrader/backtests/', '.st-btrow'],
    // App-Konzept 2: je Methode eine Kachel, die ihre Quellen im Fenster öffnet (vorher Aufklappzeile .st-r-acc).
    ['sources', '/supertrader/sources/', '.st-k-srcm'],
    ...registry.strategies.map((s) => [`strategy-${s.slug}`, `/supertrader/strategies/${s.slug}/`, '.st-r h1.vu-lt, .st-r .st-x-hero h1']),
  ];
  if (lensSymbol) routes.push(['lens', `/supertrader/stock/${lensSymbol}/`, '.st-r-sig']);
  const csSym = signals.partialChecks?.CANSLIM?.candidates?.[0]?.symbol;
  // Teilpruefung steht hinter vollstaendigen Modellen; sichtbar als eigener Tab.
  if (csSym) routes.push(['lens-partial', `/supertrader/stock/${csSym}/`, '.st-critlist']);
  // Unbekanntes Kuerzel fuer den Leerzustand: es muss in einem Abschnitt der Verfuegbarkeit liegen, den es gibt
  // (core/data/stock-availability/<zwei Zeichen>.json), sonst ist der Abruf des Abschnitts ein 404 und die Pruefung
  // misst den fehlenden Abschnitt statt des Leerzustands. 30.11.2026: ZZK schied als letzter Titel des Abschnitts ZZ aus,
  // das feste Kuerzel ZZZZ lief danach ins Leere. Gewaehlt wird nach der Auslieferung, nie nach einer festen Liste.
  const unknownSymbol = (() => {
    const dir = path.join(SITE, 'core/data/stock-availability');
    const shards = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^[A-Z]{2}\.json$/.test(f)).map((f) => f.slice(0, 2)).sort().reverse() : [];
    for (const shard of shards) {
      const body = fs.readFileSync(path.join(dir, shard + '.json'), 'utf8');
      for (const tail of ['ZZ', 'ZQ', 'QZ', 'QQ']) if (!body.includes('"' + shard + tail + '"')) return shard + tail;
    }
    // Ohne ausgelieferten Ordner (Monitor gegen Produktion): der Abschnitt eines Titels mit offenem Signal existiert,
    // weil der Titel im Universum steht; fuenf Zeichen mit ZQZ am Ende traegt kein gelisteter Titel.
    const real = Object.values(signals.strategies).flatMap((st) => (st.open || []).map((x) => String(x.symbol || ''))).find((t) => /^[A-Z]{2}/.test(t));
    return real ? real.slice(0, 2) + 'ZQZ' : 'ZZZZ';
  })();
  routes.push(['lens-empty', `/supertrader/stock/?s=${unknownSymbol}`, '.st-r-answer']);
  // Supertrader 8.0: quellentreue Research-Kandidaten (Start, Methoden, Strategie- und Aktienansicht)
  const sfSummaryFile = SF_DIR ? path.join(SF_DIR, 'summary.json') : path.join(SITE, 'supertrader/data/sf-candidates/summary.json');
  const SF = fs.existsSync(sfSummaryFile) ? JSON.parse(fs.readFileSync(sfSummaryFile, 'utf8')) : null;
  const sfTop = SF ? Object.values(SF.top).flat() : [];
  const sfModel = sfTop.find((r) => r.s === 'MODELED_TRADE_PLAN') || sfTop[0];
  const sfCid = SF ? (SF.strategies.find((x) => x.counts.byStage.MODELED_TRADE_PLAN) || SF.strategies[0]).candidateId : 'C03';
  // Regulär (Owner-Freigabe 29.10.2026): die Ansichten sind ohne Schalter da; ohne veroeffentlichten Datenlauf zeigt jede
  // den gekennzeichneten Leerzustand (geprueft auf denselben Routen), nie erfundene Kandidaten
  // ST02 (#1446): in der Kandidatenliste steht je Kandidat eine kompakte Zeile .sf-r (Stufe als Urteil, gleiche Daten wie die Karte).
  // App-Konzept 2 (14.11.2026): die Zeile ist eine Kachel (.sf-r.sf-t), die ihre Angaben im Fenster öffnet (SHEET_PROBE unten).
  routes.push(['sf-strategy', `/supertrader/strategies/?sf=${sfCid}`, SF ? '#sf .sf-r.sf-t' : '#sf .sf-empty']);
  routes.push(['sf-strategy-empty', '/supertrader/strategies/?sf=C10', SF ? '#sf .sf-card, #sf .sf-r, #sf .sf-empty' : '#sf .sf-empty']);
  routes.push(['sf-stock', `/supertrader/stock/?s=${encodeURIComponent(sfModel ? sfModel.t : 'AAPL')}#sf`, '.st-r-answer']);
  routes.push(['sf-stock-none', `/supertrader/stock/?s=${unknownSymbol}`, '.st-r-answer']);
  // App-Konzept 2: die drei Stufen stehen als Trichter mit den Zahlen des Kandidatenstands (vorher Ablauf-Leiste .st-flow in derselben Karte).
  const SF_ROUTE_SELECTOR = SF ? { home: '.st-x-today .st-k-fn[data-stage]', strategies: '.st-x-mr2' } : { home: '.st-r .vu-blank', strategies: '.st-r .vu-blank' };
  // Runde 12: Modelldepot VU Trendfolge 52W - Methode mit Marktampel/Rangliste, Einzelwert mit Status
  const t52file = path.join(SITE, 'supertrader/data/trend52.json');
  if (fs.existsSync(t52file)) {
    const t52 = JSON.parse(fs.readFileSync(t52file, 'utf8'));
    routes.push(['strategy-trend52-model', '/supertrader/strategies/vu-trendfolge-52w/', '.st-mphead']);
    const sym = t52.portfolio.positions[0]?.symbol || t52.prepared.candidates[0]?.symbol;
    if (sym) routes.push(['lens-trend52', `/supertrader/stock/${sym}/`, '.st-research']);
  }
  if (fs.existsSync(path.join(SITE, 'supertrader/data/replay.json'))) routes.push(['replay', '/supertrader/beispiel/', '.st-demo-banner']);
  const watchSym = (signals.strategies.DONCHIAN_TURTLE?.open || []).find((x) => !x.entry)?.symbol;
  if (watchSym) routes.push(['lens-watch', `/supertrader/stock/${watchSym}/`, '.st-r-sig']);
  const posSym = Object.values(signals.strategies).flatMap((st) => st.open).find((x) => x.entry)?.symbol;
  if (posSym) routes.push(['lens-position', `/supertrader/stock/${posSym}/`, '.st-r-sig']);
  // Vorbereitetes Setup (Plan, noch kein Modelleinstieg) unabhaengig davon, welcher Zustand in 'lens' zuerst steht:
  // beide Zustaende des Ein-/Ausstiegsblocks werden immer geprueft (ILMN 22.10.2026 lag nur zufaellig in 'lens').
  const openAll = Object.values(signals.strategies).flatMap((st) => st.open);
  const prepSym = openAll.find((x) => !x.entry && x.plan && x.plan.trigger && openAll.every((y) => y.symbol !== x.symbol || !y.entry))?.symbol;
  if (prepSym) routes.push(['lens-prepared', `/supertrader/stock/${prepSym}/`, '.st-r-sig']);
  const reSym = (() => { for (const id of Object.keys(signals.strategies)) { try { const l = JSON.parse(fs.readFileSync(path.join(SITE, 'supertrader/data/ledger', id + '.json'), 'utf8')); const s = [...l.open, ...l.closed].find((x) => x.discovery?.kind === 'RULE_VERSION_REASSESSMENT'); if (s) return s.symbol; } catch { /* kein Ledger */ } } return null; })();
  if (reSym) routes.push(['lens-reassessed', `/supertrader/stock/${reSym}/`, '.st-r-tl']);

  // Technischer Zustand derselben Aktie (assets/st-technical.js): mit Modell, ohne Modell, eingefroren, Kurssprung; Hell und Dunkel.
  const twMetaFile = TW_DIR ? path.join(TW_DIR, 'meta.json') : path.join(SITE, 'technical/data/meta.json');
  const TW = fs.existsSync(twMetaFile) ? JSON.parse(fs.readFileSync(twMetaFile, 'utf8')) : null;
  const TW_PUBLISHED = !!(TW && TW.stock && Array.isArray(TW.stock.shards));
  const twRead = (t) => { if (!TW_PUBLISHED) return null; const k = createRequire(import.meta.url)(path.join(SITE, 'core/identity.js')).shardKey(t); const f = path.join(TW_DIR || path.join(SITE, 'technical/data'), 'stock', k + '.json'); return TW.stock.shards.includes(k) && fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')).stocks[t] || null : null; };
  const techRoutes = [];
  const lensTech = openAll.map((x) => x.symbol).find((t) => { const r = twRead(t); return r && r.templates.concat(r.goals).some((f) => f.status === 'FULL' || f.status === 'NEAR'); }) || lensSymbol;
  if (lensTech) techRoutes.push(['tech-lens', `/supertrader/stock/${lensTech}/`, lensTech]);
  if (TW_PUBLISHED) {
    const all = TW.stock.shards.flatMap((k) => { const f = path.join(TW_DIR || path.join(SITE, 'technical/data'), 'stock', k + '.json'); return fs.existsSync(f) ? Object.values(JSON.parse(fs.readFileSync(f, 'utf8')).stocks) : []; });
    const inSt = new Set(openAll.map((x) => x.symbol));
    const frozen = all.find((r) => r.frozenSince), jump = all.find((r) => r.fresh && r.dq.some((d) => /^PRICE_JUMP/.test(d.code)));
    const many = all.find((r) => r.fresh && r.formations.length > 4 && !inSt.has(r.s));
    if (frozen) techRoutes.push(['tech-frozen', `/supertrader/stock/?s=${encodeURIComponent(frozen.s)}`, frozen.s]);
    if (jump) techRoutes.push(['tech-jump', `/supertrader/stock/?s=${encodeURIComponent(jump.s)}`, jump.s]);
    if (many) techRoutes.push(['tech-nomodel', `/supertrader/stock/?s=${encodeURIComponent(many.s)}`, many.s]);
  }
  techRoutes.slice().forEach((r) => techRoutes.push([r[0] + '-dark', r[1], r[2], 'dark']));
  /* Redesign 2027 (ST08): das Chartbild steht in Technical, Perspektive „Chart“ (C05); die Aktienseite zeigt keinen eigenen Technical-Abschnitt mehr. */
  void techRoutes;

  const browser = await chromium.launch({ executablePath: args.chromium || undefined });
  const pw = loadPlaywright();
  const iphone = pw.devices && pw.devices['iPhone 14'] ? { ...pw.devices['iPhone 14'] } : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true };
  delete iphone.defaultBrowserType;
  const viewports = [['mobile', iphone, true], ['desktop', { viewport: { width: 1280, height: 900 }, deviceScaleFactor: 1 }, false]];
  const failures = [];
  const report = [];
  for (const [vpName, vp, isMobile] of viewports) {
    const ctx = await browser.newContext(vp);
    // Research-Zugangsmaske: der Smoke geht den echten geschuetzten Weg. Zuerst
    // wird geprueft, dass die Maske ohne Login schuetzt - auch gegen einen aus
    // dem oeffentlichen Pruefwert gebauten Browserzustand -, dann wird ueber das
    // Formular mit dem Passwort aus RESEARCH_ACCESS_PASSWORD eingeloggt (nie geloggt).
    if (args['access-login']) {
      // Sichtbares Produkt: die neu gestaltete Startseite (.st-r-intro, ST01) oder ein
      // klassischer Kopf (.st-hero). Seit dem Redesign (#1361) hat die Startseite kein .st-hero
      // mehr; das Warten darauf liess den Login scheitern und die Schutzproben leer laufen. Die Startseite
      // zeigt heute ihre Ueberschrift als h1.st-x-lt (Tagesbild, st-redesign.js); sie gilt ebenfalls als Produkt.
      const PRODUCT = '.st-r-intro, .st-x-lt, .st-k-funnel, .st-hero';
      const pass = process.env.RESEARCH_ACCESS_PASSWORD || '';
      const p = await ctx.newPage();
      // Antworten der Login-Seite mit Status und Pfad (Befund 07.12.2026: drei Login-Fehlschläge ohne Status im Protokoll).
      const loginAntworten = [];
      p.on('response', (r) => { try { const u = new URL(r.url()); if (r.status() >= 400 && u.origin === new URL(base).origin && !/favicon/.test(u.pathname)) loginAntworten.push(r.status() + ' ' + u.pathname); } catch { /* keine Adresse */ } });
      await p.goto(base + '/supertrader/', { waitUntil: 'domcontentloaded' });
      await p.locator('#research-access-gate').waitFor({ timeout: 30000 });
      await p.waitForTimeout(1500);
      if (await p.locator(PRODUCT).count()) failures.push(`${vpName} Zugangsmaske: Produkt ohne Login sichtbar`);
      const cfg = JSON.parse(await p.locator('#research-access-settings').textContent());
      await p.evaluate((c) => localStorage.setItem(c.storageKey, JSON.stringify({ version: c.version, verifier: c.verifier, key: c.verifier, expiresAt: Date.now() + c.durationMs })), cfg);
      await p.reload({ waitUntil: 'domcontentloaded' });
      await p.waitForTimeout(2500);
      if (await p.locator(PRODUCT).count()) failures.push(`${vpName} Zugangsmaske: oeffentlicher Pruefwert oeffnet das Produkt`);
      // Gefaelschten Zustand entfernen, damit der Login wirklich ueber das Formular geht.
      await p.evaluate((c) => localStorage.removeItem(c.storageKey), cfg);
      await p.reload({ waitUntil: 'domcontentloaded' });
      if (!pass) failures.push(`${vpName} Zugangsmaske aktiv, aber kein Testpasswort (Secret RESEARCH_ACCESS_PASSWORD) verfuegbar`);
      else if (!(await p.locator('#research-password').count())) failures.push(`${vpName} Zugangsmaske: Formular nicht gefunden`);
      else {
        await p.locator('#research-password').fill(pass);
        await p.locator('#research-access-form button').click();
        // Nach dem Formular liegt der Schluessel im Speicher; die Maske laedt den Inhalt per fetch. Scheitert das an 502/503/504,
        // wird die Seite hoechstens zweimal neu geladen (5 s, 15 s). Ohne solchen 5xx bleibt der Login sofort rot, immer mit Status und Pfad.
        const a0 = loginAntworten.length;
        const lauf = await szeneMitWiederholung({
          lauf: () => p.locator(PRODUCT).first().waitFor({ timeout: 60000 }),
          fuenfxx: () => loginAntworten.slice(a0),
          neuLaden: () => p.reload({ waitUntil: 'domcontentloaded' }).catch(() => null),
        });
        const gesehen = loginAntworten.slice(a0);
        if (lauf.fehler) failures.push(`${vpName} Login ueber die Zugangsmaske fehlgeschlagen (Antworten: ${gesehen.length ? gesehen.join(', ') : 'keine ab 400'}${lauf.wiederholt ? `; ${lauf.wiederholt}x neu geladen` : ''}; ${String(lauf.fehler.message).split('\n')[0].slice(0, 120)})`);
        else if (lauf.wiederholt) console.log(`  ${vpName} Login: vorübergehend ${gesehen.join(', ')}, nach ${lauf.wiederholt}x Neuladen ok`);
      }
      await p.close();
    }
    for (const [name, url, selector, theme, techSym] of routes) {
      // Vorübergehende 5xx vom Rand (scripts/quality/transient-5xx.mjs, Steuerung 07.12.2026): Zeigt ein Aufruf http 502/503/504,
      // wird er höchstens zweimal neu geprüft (nach 5 s und 15 s). Ohne solchen 5xx bleibt jeder Befund sofort rot.
      for (let versuch = 0; ; versuch++) {
      const page = await ctx.newPage();
      if (theme) await page.addInitScript((t) => { try { localStorage.setItem('vu-discover-theme-v1', t); } catch (e) { /* ohne Speicher Hell */ } }, theme);
      const techRequests = [];
      page.on('request', (r) => { if (r.url().includes(TW_STOCK)) techRequests.push(r.url()); });
      const errors = [];
      page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
      // Fehlgeschlagene Antworten mit URL melden (Favicon ausgenommen); die URL-lose Konsolenmeldung
      // „Failed to load resource“ ist damit doppelt und wird nicht zusaetzlich gezaehlt.
      // Firmenlogo im Aktienkopf (assets/stock-navigator.js): fehlt die Datei, zeigt der Kopf das Monogramm - kein Fehler.
      // Ohne veroeffentlichten Datenlauf ist die fehlende Uebersicht (404) der erwartete Leerzustand.
      page.on('response', (r) => { if (r.status() >= 400 && !/favicon|site-navigation|live\.visionuniverse|\/discover\/logos\/files\//.test(r.url()) && !(!SF && r.status() === 404 && r.url().endsWith(SF_PREFIX + 'summary.json'))) errors.push(`http ${r.status()}: ${r.url()}`); });
      // ohne Datenstand fragt das Modul nur die Uebersicht an, keine Strategie- oder Aktiendatei
      page.on('request', (r) => { if (!SF && r.url().includes(SF_PREFIX) && !r.url().endsWith(SF_PREFIX + 'summary.json')) errors.push('Research-Daten ohne veroeffentlichten Stand angefragt: ' + r.url()); });
      page.on('console', (m) => { if (m.type() === 'error' && !/site-navigation|favicon|live\.visionuniverse|^Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
      page.on('requestfailed', (r) => { if (r.url().includes('/supertrader/')) errors.push('requestfailed: ' + r.url()); });
      const t0 = Date.now();
      await page.goto(base + url, { waitUntil: 'networkidle' });
      // ST03 (#1446): die bisherigen Angaben der Methode (u. a. Modelldepot-Kopf) stehen im Aufklapper „Weitere Angaben dieser Methode“.
      // Die Pruefung klappt ihn auf, wie ein Leser, und verlangt den Kopf danach sichtbar.
      if (name === 'strategy-trend52-model') { try { await page.waitForSelector('details.st-r-legacy-acc > summary', { timeout: 15000 }); await page.click('details.st-r-legacy-acc > summary'); } catch { errors.push('Aufklapper „Weitere Angaben dieser Methode“ fehlt'); } }
      try { await page.waitForSelector(selector, { timeout: 15000 }); } catch { errors.push(`selector ${selector} fehlt`); }
      if (SF_ROUTE_SELECTOR[name]) { try { await page.waitForSelector(SF_ROUTE_SELECTOR[name], { timeout: 15000 }); } catch { errors.push(`Research-Kandidaten ${SF_ROUTE_SELECTOR[name]} fehlen`); } }
      if (/^sf-|^lens$/.test(name)) { try { await page.waitForSelector('.st-r-answer, #sf .sf-card, #sf .sf-r, #sf .sf-empty', { timeout: 15000 }); } catch { /* Routen-Selektor meldet */ } }
      // Lens (VU3): Kursverlauf ueber den gemeinsamen Kurschart (assets/vu-chart.js); das Chartbild der Methode liegt dort hinter einer Aufklappzeile.
      if (name === 'replay') { try { await page.waitForSelector('.st-chart svg path', { timeout: 20000 }); } catch { errors.push('Chart nicht gezeichnet'); } }
      if (name === 'home') { try { await page.waitForSelector('.st-r-chart svg path.vu-chart-line', { timeout: 20000 }); } catch { errors.push('Chart nicht gezeichnet'); } }
      /* Firmennamen sind Eigennamen, keine Wortwahl der Oberfläche (z. B. „Federal Signal“, FSS): die Namen der verlinkten
         Aktien werden vor den Wortwahl-Prüfungen aus dem sichtbaren Text genommen. Eigene Texte (Methoden, Hinweise) bleiben geprüft. */
      const companyNames = await page.evaluate(() => [...new Set([...document.querySelectorAll('a[href*="/supertrader/stock/"] .st-k-nm > b')].map((b) => b.textContent.trim()).filter(Boolean))]);
      const withoutNames = (t) => companyNames.reduce((x, n) => x.split(n).join(' '), String(t || ''));
      const m = await page.evaluate((NAMES) => { const strip = (t) => NAMES.reduce((x, n) => x.split(n).join(' '), String(t || '')); return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        failedLoad: /konnte nicht geladen werden/.test(document.body.innerText),
        // Gemeinsames Dock der Vision-Universe-Shell (#vu-dock, Shadow DOM): bei jeder Breite unten, Home · Discover · [Universe] · News; der Universe-Knopf oeffnet das globale Menue.
        // Die Bereiche von Supertrader stehen als Reiter unter dem Kopf (vu-navigation, nav.tabs); der erste traegt den Produktnamen.
        // App-Konzept 2 (Prototyp #supertrader, Owner 15.11.2026): der Start traegt seine Reiter im Inhalt (<html data-vu-tabs="inhalt">):
        // Heute · Trader · Plan fertig · Musterdepots · Forschung (Sprungmarken), dahinter die uebrigen Bereiche; die Reiterzeile des Rahmens bleibt verborgen.
        // Menü im Kopf (Owner 22.11.2026): keine Reiterzeile und keine Reiter im Inhalt; oben links „Supertrader“ mit dem Bereich, das Dock unten wie überall.
        bottomNav: (() => { const n = document.querySelector('#vu-dock')?.shadowRoot?.querySelector('nav'), h = document.querySelector('vu-navigation')?.shadowRoot, t = h?.querySelector('nav.tabs'); if (!n || !t) return false;
          const r = n.getBoundingClientRect(), own = document.querySelector('main .stp-tabs'), vis = (x) => !!x && x.getClientRects().length > 0 && getComputedStyle(x).display !== 'none';
          return t.hidden && !vis(own) && h.querySelector('.world-name')?.textContent.trim() === 'Supertrader' && r.height > 0 && r.bottom <= innerHeight + 1 && r.bottom >= innerHeight - 40 && [...n.querySelectorAll('a')].map((a) => a.textContent.trim()).join('|') === 'Home|Aktien|Discover|News' && !!n.querySelector('button.menu'); })(),
        homeB: location.pathname === '/supertrader/' ? [...document.querySelectorAll('.st-q[data-q="B"]')].filter((e) => e.textContent.trim() === 'B-Setup').length : 0,
        researchSection: !!document.querySelector('.st-research, .vu-research') || /(Rückrechnung|Regel-Ergebnis), keine Prognose/i.test(document.body.innerText),
        researchInNear: [...document.querySelectorAll('.st-sec')].filter((x) => /Am nächsten an der Zone/.test(x.querySelector('h2')?.textContent || '')).some((x) => x.querySelector('.st-note-tag.research')),
        evBanner: !!document.querySelector('.st-r-belast'),
        fidBanner: !!document.querySelector('.st-r-fid, .st-fidban, .st-fid'),
        portfolioSec: [...document.querySelectorAll('h2')].some((x) => x.textContent === 'Modellportfolio' || x.textContent === 'Laufend nach Regel') && !!document.querySelector('.st-x-hero [data-depot], .st-mphead, .st-r-kv, .st-mp'),
        // Regelwechsel darf im Protokoll nicht wie ein zweites Marktereignis aussehen.
        tlDuplicates: (() => { const seen = new Set(); let d = 0; for (const li of document.querySelectorAll('.st-tl li, .st-r-tl li')) { if (li.dataset.kind === 'reassessed') continue; const k = li.textContent.trim(); if (seen.has(k)) d++; seen.add(k); } return d; })(),
        cardsWithoutPhase: [...document.querySelectorAll('.st-card2, .st-r-sig')].filter((c) => !c.querySelector('.st-phase, .vu-verdict')).length,
        buyTone: /jetzt kaufen|buy now|kaufempfehlung(?! |,)|kaufen sie/i.test(document.body.innerText.replace(/keine kauf- oder verkaufsempfehlung/ig, '')),
        textLen: document.body.innerText.length,
        // Ein vorbereitetes Setup darf nie eine Ausfuehrung zeigen.
        // Ein vorbereitetes Setup darf nie eine Ausfuehrung zeigen.
        preparedWithEntry: [...document.querySelectorAll('.st-r-sig')].filter((b) => /Wartet|Muster entsteht|Plan fertig/.test(b.querySelector('.vu-verdict')?.textContent || '') && /Aufnahme /.test(b.querySelector('.st-r-trkl')?.textContent || '')).length,
        plannedUnlabeled: [...document.querySelectorAll('.st-cells .c')].filter((c) => ['Zone', 'Ungültig'].includes(c.querySelector('.k')?.textContent) && !/geplant/.test(c.querySelector('.d')?.textContent || '')).length,
        lensPlanBottom: (() => { const n = document.querySelector('.st-r-sig .st-r-trk'); return n ? n.getBoundingClientRect().bottom : null; })(),
        ruleCard: !!document.querySelector('.st-assess'),
        freshness: !!document.querySelector('.st-fresh, .st-r-asof, .st-r-answer'),
        // Beobachtungsliste (Donchian) nie als „vorbereitet“ beschriftet
        watchAsPrepared: [...document.querySelectorAll('.st-card2, .st-lensblock, .st-r-sig')].filter((c) => /Donchian/.test(c.textContent) && (c.querySelector('.st-phase[data-p="prep"]') || /Vorbereitet/.test(c.querySelector('.vu-verdict')?.textContent || ''))).length,
        watchTile: !!document.querySelector('.st-kpi[data-p="watch"]'),
        // interne Regel-/Gate-Codes nicht im sichtbaren Text
        codes: (document.body.innerText.match(/\b(?:DON|KK|DAR|MIN|WEI|LC|PILOT)-[A-Z0-9-]+\b/g) || []).slice(0, 3),
        replayBanner: /kein aktueller Treffer/.test(document.body.innerText),
        // App-Konzept 2: das Beispiel lädt die gemeinsamen Bausteine (vu-ui) und endet mit der „Weiter“-Karte; Ergebnis und Einzelfall-Hinweis stehen in derselben Kachel.
        replayNext: !!document.querySelector('main .vu-next'),
        replayCaveat: [...document.querySelectorAll('.st-k-rout, .st-next')].some((b) => /vor Kosten nach \d+ Handelstag/.test(b.textContent) && /Ein Einzelfall – keine Aussage über die Methode\./.test(b.textContent)),
        // Kandidatenliste: die Research-Zeile mit Datenstand steht in der Kopfkachel über den Stufen-Kacheln.
        sfPreviewAbove: (() => { const p = document.querySelector('#sf.sf-view .sf-preview'), t = document.querySelector('#sf.sf-view .sf-k-steps, #sf.sf-view .sf-r-tiles, #sf.sf-view .sf-kpis'); return !document.querySelector('#sf.sf-view') || !t || !!(p && /Research, keine Empfehlung/.test(p.textContent) && (p.compareDocumentPosition(t) & Node.DOCUMENT_POSITION_FOLLOWING)); })(),
        partialAsSignal: /CAN-SLIM-(?:Signal|Treffer)(?! )/.test(document.body.innerText.replace(/kein(?:em|en)? CAN-SLIM-(?:Signal|Treffer)/gi, '')),
        /* Konzept „Das Rezept eines Profis“, Folie SX08: diese Wörter stehen in keiner Supertrader-Oberfläche mehr */
        recipeWording: strip(document.querySelector('main')?.innerText).match(/\bSignal\w*|Luft bis zum Stop|Einstiegschance\w*|schlägt den Markt|Kurz vor der Marke|Modell ist dabei|Modell steigt ein|Risiko je Kauf/)?.[0] ?? null,
        // quellentreue Research-Kandidaten: Stufe sichtbar, Plan nur im modellierten Ablauf, keine Signal-/Freigabesprache
        // kompakte Zeile .sf-r (ST02): Stufe als data-stage und sichtbares Urteil (.vu-verdict)
        sfCardsWithoutStage: [...document.querySelectorAll('.sf-card, .sf-row')].filter((c) => !c.querySelector('.sf-stage')).length
          + [...document.querySelectorAll('.sf-r')].filter((c) => !c.dataset.stage || !c.querySelector('.vu-verdict')).length,
        sfPlanOutsideModel: document.querySelectorAll('.sf-card:not([data-stage="MODELED_TRADE_PLAN"]) .sf-plan, .sf-r:not([data-stage="MODELED_TRADE_PLAN"]) .sf-plan').length,
        sfWording: [...document.querySelectorAll('.sf-host')].map((x) => strip(x.innerText).replace(/keine kauf- oder verkaufsempfehlung/ig, '')).join(' ').match(/\bsignal\w*|validiert\w*|jetzt kaufen|kaufsignal/i)?.[0] ?? null,
        sfEmptyState: !!document.querySelector('.sf-empty'),
        sfPresent: !!document.querySelector('.sf-host'),
        sfCandidates: document.querySelectorAll('.sf-card, .sf-row, .sf-r').length,
        // auch in zugeklappten Details (textContent): keine internen Regel- oder Datencodes
        sfCodes: ([...document.querySelectorAll('.sf-host')].map((x) => x.textContent).join(' ').match(/\b(?:DON|KK|DAR|MIN|WEI|WEIN|LC|PILOT|TUR|MOKA|RAS)-[A-Z0-9-]+\b|DATA_BLOCKED|[A-Z]{3,}_[A-Z_]{3,}/g) || []).slice(0, 3),
      }; }, companyNames);
      if (m.overflow > 1) errors.push(`horizontaler Ueberlauf ${m.overflow}px`);
      if (m.failedLoad) errors.push('Ladefehler-Zustand sichtbar');
      if (!m.bottomNav) errors.push('Dock fehlt oder steht nicht unten, oder die Reiter von Supertrader fehlen');
      if (m.buyTone) errors.push('Kaufaufforderungs-Ton gefunden');
      if (name === 'home' && m.homeB) errors.push(`${m.homeB} Darvas-B-Setups prominent auf der Startseite`);
      if (m.cardsWithoutPhase) errors.push(`${m.cardsWithoutPhase} Aktienkarten ohne Phasenabzeichen`);
      if (m.partialAsSignal) errors.push('Teiltreffer als CAN-SLIM-Signal bezeichnet');
      if (m.recipeWording) errors.push('Wortwahl (Folie SX08): „' + m.recipeWording + '“ sichtbar');
      if (m.watchAsPrepared) errors.push(`${m.watchAsPrepared} Donchian-Eintraege als „vorbereitet“ beschriftet (Beobachtungsliste)`);
      const researchIds = registry.strategies.filter((x) => x.evidence?.presentation === 'RESEARCH').map((x) => x.strategy_id);
      if (name === 'home' && researchIds.some((id) => signals.strategies[id]?.open?.length) && !m.researchSection) errors.push('Forschung/Modellbeobachtung fehlt auf der Startseite');
      if (name === 'home' && m.researchInNear) errors.push('Forschungsmethode als Einstiegschance hervorgehoben');
      if (/^strategy-(momentum|weinstein|darvas|minervini|donchian|can-slim|piotroski|greenblatt)/.test(name) && !m.evBanner) errors.push('Evidenz-Einstufung fehlt auf der Methodenseite');
      if ((['home', 'signals', 'lens', 'lens-watch', 'lens-position', 'backtests', 'replay', 'strategies'].includes(name) || /^strategy-|^sf-/.test(name)) && m.codes.length) errors.push('interne Codes sichtbar: ' + m.codes.join(', '));
      if (m.sfCardsWithoutStage) errors.push(`${m.sfCardsWithoutStage} Research-Kandidaten ohne Stufenabzeichen`);
      if (m.sfPlanOutsideModel) errors.push(`${m.sfPlanOutsideModel} Plan-Marken ausserhalb eines modellierten Ablaufs`);
      if (m.sfWording) errors.push(`Research-Ansicht mit unzulaessiger Sprache: ${m.sfWording}`);
      if (!SF && m.sfCandidates) errors.push(`${m.sfCandidates} Research-Kandidaten ohne veroeffentlichten Datenstand sichtbar`);
      if (m.sfCodes.length) errors.push('interne Codes in der Research-Ansicht: ' + m.sfCodes.join(', '));
      if (/^strategy-(momentum|weinstein|darvas|minervini|donchian|can-slim|piotroski|greenblatt)/.test(name) && !m.fidBanner) errors.push('Methodentreue fehlt auf der Methodenseite');
      if (hasPortfolio && /^strategy-(momentum|weinstein|darvas|minervini|donchian)/.test(name) && !m.portfolioSec) errors.push('Modellportfolio fehlt auf der Methodenseite');
      if (m.tlDuplicates) errors.push(`${m.tlDuplicates} doppelte Einträge im Protokoll`);
      if (name === 'replay' && !m.replayBanner) errors.push('Replay ohne Kennzeichnung „kein aktuelles Signal“');
      if (name === 'replay' && !m.replayNext) errors.push('Beispiel ohne „Weiter“-Karte (gemeinsame Bausteine nicht geladen)');
      if (name === 'replay' && !m.replayCaveat) errors.push('Beispiel: Ergebnis ohne „vor Kosten“ und Einzelfall-Hinweis in derselben Kachel');
      if (/^sf-strategy/.test(name) && !m.sfPreviewAbove) errors.push('Kandidatenliste: Research-Zeile mit Datenstand fehlt über den Stufen');
      if (['home', 'signals', 'lens'].includes(name) && !m.freshness) errors.push('Datenstand nicht sichtbar');
      if (m.preparedWithEntry) errors.push(`${m.preparedWithEntry} vorbereitete Setups zeigen einen Modelleinstieg`);
      if (m.plannedUnlabeled) errors.push(`${m.plannedUnlabeled} Schwellen ohne „geplant“/Datenstand`);
      if ((name === 'lens' || name === 'lens-position' || name === 'lens-prepared') && isMobile && !(m.lensPlanBottom !== null && m.lensPlanBottom <= vp.viewport.height - 64)) errors.push(`Ein-/Ausstiegsblock nicht ohne Scrollen sichtbar (unten ${Math.round(m.lensPlanBottom)}px, sichtbar bis ${vp.viewport.height - 64}px)`);
      if (/^strategy-(momentum|weinstein|darvas|minervini|greenblatt|donchian|can-slim|piotroski)/.test(name) && !m.ruleCard) errors.push('Drei Aussagen (Regel/Quellen/Historie) fehlen');
      // Technischer Zustand: Abschnitt da, Zustand passend zum Datenstand, keine Anfrage ohne genannte Scherbe, keine Codes.
      if (/^tech-/.test(name)) {
        try { await page.waitForSelector('#st-technical', { timeout: 15000 }); } catch { if (/^tech-/.test(name) || name === 'lens') errors.push('Technischer Zustand fehlt'); }
        const t = await page.evaluate(() => { const n = document.querySelector('#st-technical'); return n ? { state: n.dataset.state, text: n.innerText, all: n.textContent, links: [...n.querySelectorAll('a')].map((a) => a.getAttribute('href')), theme: document.documentElement.getAttribute('data-theme'), fits: n.querySelectorAll('.st-tech-fits li').length, kick: n.querySelector('.vu-eyebrow')?.textContent || '' } : null; });
        if (t) {
          const want = TW_PUBLISHED && techSym && twRead(techSym) ? 'AVAILABLE' : null;
          if (want && t.state !== want) errors.push(`Technischer Zustand ${t.state} statt ${want}`);
          if (!TW_PUBLISHED && t.state !== 'NOT_PUBLISHED') errors.push(`Technischer Zustand ohne Veroeffentlichung: ${t.state}`);
          if (!/Technical/.test(t.kick) || !/kein Supertrader-Signal/.test(t.kick)) errors.push('Technischer Zustand nicht als Technical gekennzeichnet');
          if (t.links.some((h) => !/^\/technical\/#\/chart\/[A-Z0-9-]+(\?(v|z)=[A-Za-z0-9%]+(&k=[a-z0-9,]+)?)?$/.test(h))) errors.push('Link nach Chart Studio unerwartet: ' + t.links.join(' '));
          if (t.state === 'AVAILABLE' && !t.links.length) errors.push('Kein Link nach Chart Studio');
          const codes = t.all.match(/\b[A-Z]{3,}_[A-Z_]{3,}\b|\b(?:FULL|NEAR|INCOMPLETE|DETECTED|CONFIRMED)\b/g);
          if (codes) errors.push('interne Codes im Technischen Zustand: ' + codes.slice(0, 3).join(', '));
          if (/kaufsignal|jetzt kaufen|kaufempfehlung/i.test(t.text.replace(/kein Kauf- oder Verkaufssignal/ig, ''))) errors.push('Signalsprache im Technischen Zustand');
          if (theme && t.theme !== theme) errors.push(`Thema ${t.theme} statt ${theme}`);
        }
        if (!TW_PUBLISHED && techRequests.length) errors.push('Technical-Scherbe ohne Veroeffentlichung angefragt: ' + techRequests[0]);
        if (TW_PUBLISHED && techRequests.length > 1) errors.push(`${techRequests.length} Technical-Scherben angefragt (erwartet hoechstens 1)`);
      }
      // App-Konzept 2: Tiefe öffnet sich im Fenster. Eine Kachel antippen muss ein Fenster mit Inhalt öffnen, Escape schließt es und gibt die Seite wieder frei.
      const SHEET_PROBE = { home: ['.st-k-funnel', /Muster erkannt/], signals: ['.st-x-trr', /Aktie öffnen/], strategies: ['.st-x-mr2', /Muster heute/], backtests: ['.st-btrow', /Pflichtprüfungen/], sources: ['.st-k-srcm', /Quelle/],
        // Kandidatenliste einer Methode: die Kachel eines Kandidaten öffnet „Warum erkannt“ und den Weg zur Aktie; ein modellierter Ablauf steht nur dort.
        'sf-strategy': ['#sf .sf-r.sf-t', /Warum erkannt[\s\S]*Aktie öffnen/] }[name];
      if (SHEET_PROBE && await page.locator(SHEET_PROBE[0]).count()) {
        try {
          await page.locator(SHEET_PROBE[0]).first().click();
          const sheet = page.locator('.vu-sheet-backdrop:not([hidden]) .vu-sheet-ui').last();
          await sheet.waitFor({ timeout: 8000 });
          await page.waitForTimeout(500);   // Einblenden abwarten, erst dann messen
          const s = await sheet.evaluate((n) => ({ text: n.innerText, right: n.getBoundingClientRect().right, bottom: n.getBoundingClientRect().bottom, over: n.scrollWidth - n.clientWidth, locked: document.documentElement.classList.contains('vu-sheet-open') }));
          if (!SHEET_PROBE[1].test(s.text)) errors.push('Fenster ohne erwarteten Inhalt ' + SHEET_PROBE[1]);
          if (s.over > 1 || s.right > vp.viewport.width + 1 || s.bottom > vp.viewport.height + 1) errors.push('Fenster ragt aus dem Bildschirm');
          if (!s.locked) errors.push('Seite hinter dem Fenster rollt weiter');
          if (name === 'sf-strategy') {
            // Marken des modellierten Ablaufs nur bei Stufe „Plan fertig“, mit Kennzeichnung und Hinweissatz im selben Block
            const plan = await sheet.evaluate((n) => { const p = n.querySelector('.sf-plan'), st = n.querySelector('[data-stage]')?.dataset.stage; return { has: !!p, stage: st, labelled: !p || (/Modellierter Ablauf \(hypothetisch\)/.test(p.textContent) && /Ungültig-Marke laut Methode/.test(p.textContent) && /Werte eines Forschungsmodells mit benannten Modellannahmen\. Keine Order, keine Empfehlung, keine Aussage zur Handelbarkeit\./.test(p.textContent)) }; });
            if (plan.has !== (plan.stage === 'MODELED_TRADE_PLAN')) errors.push('Fenster: Plan-Marken passen nicht zur Stufe ' + plan.stage);
            if (!plan.labelled) errors.push('Fenster: modellierter Ablauf ohne Kennzeichnung oder Hinweissatz');
            const codes = (s.text.match(/\b(?:DON|KK|DAR|MIN|WEI|WEIN|LC|PILOT|TUR|MOKA|RAS)-[A-Z0-9-]+\b|DATA_BLOCKED|[A-Z]{3,}_[A-Z_]{3,}/g) || []).slice(0, 3);
            if (codes.length) errors.push('interne Codes im Fenster: ' + codes.join(', '));
            if (/\bsignal\w*|validiert\w*|jetzt kaufen|kaufsignal/i.test(withoutNames(s.text).replace(/keine kauf- oder verkaufsempfehlung/ig, ''))) errors.push('Fenster der Kandidatenliste mit unzulaessiger Sprache');
          }
          const word = (withoutNames(s.text).match(/\bSignal\w*|Luft bis zum Stop|Einstiegschance\w*|schlägt den Markt|Risiko je Kauf/) || [])[0];
          if (word) errors.push('Wortwahl (Folie SX08) im Fenster: „' + word + '“');
          await page.keyboard.press('Escape');
          await page.waitForFunction(() => !document.querySelector('.vu-sheet-backdrop:not([hidden])') && !document.documentElement.classList.contains('vu-sheet-open'), null, { timeout: 5000 });
        } catch (e) { errors.push('Fenster öffnet oder schließt nicht: ' + String(e.message).split('\n')[0]); }
      }
      const shot = path.join(OUT, `${vpName}-${name}.png`);
      if (/^tech-/.test(name)) { const n = page.locator('#st-technical'); if (await n.count()) await n.scrollIntoViewIfNeeded(); }
      await page.screenshot({ path: shot, fullPage: name === 'home' || name === 'lens' || /^sf-|^tech-/.test(name) });
      const httpCodes = errors.map((e) => (/^http (\d{3}): /.exec(e) || [])[1]).filter(Boolean);
      const warte = wiederholungNach(httpCodes, versuch);
      if (warte !== null) {
        console.log(`  vorübergehend ${vpName} ${url}: ${errors.filter((e) => /^http \d{3}: /.test(e)).map((e) => e.replace(/^http (\d+): (https?:\/\/[^/]+)?/, '$1 ')).join(', ')}; neue Prüfung in ${warte / 1000} s`);
        await page.close();
        await new Promise((r) => setTimeout(r, warte));
        continue;
      }
      report.push({ viewport: vpName, route: url, ms: Date.now() - t0, errors, ...(versuch ? { wiederholt: versuch } : {}) });
      if (errors.length) failures.push(`${vpName} ${url}: ${errors.join(' | ')}${versuch ? ` (nach ${versuch} Wiederholung${versuch > 1 ? 'en' : ''})` : ''}`);
      else if (versuch) console.log(`  ${vpName} ${url}: nach ${versuch} Wiederholung${versuch > 1 ? 'en' : ''} ok`);
      await page.close();
      break;
      }
    }
    await ctx.close();
  }
  await browser.close();
  if (server) server.close();
  fs.writeFileSync(path.join(OUT, 'report.json'), JSON.stringify({ base, routes: routes.length, checks: report }, null, 2));
  console.log(`Supertrader Browser-QA: ${report.length} Seitenaufrufe, ${failures.length} Fehler`);
  for (const f of failures) console.log('  FAIL ' + f);
  process.exit(failures.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(1); });
