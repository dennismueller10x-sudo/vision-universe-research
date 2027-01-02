import {readFile, writeFile, mkdir, cp, rm, readdir} from 'node:fs/promises';
import {readFileSync} from 'node:fs';
import {resolve, dirname, relative, isAbsolute} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {mitStrukturiertenDaten, llmsTxt} from './seo.mjs';
import {ratgeberSeiten} from './ratgeber.mjs';
// Hell und Dunkel ohne Wartezeit (Ladezeit-Monitor 25.12.2026: das blockierende <script src="/web/theme.js"> im <head> kostete
// www/ +210 ms und www/news/ +220 ms LCP). Vor dem ersten Bild läuft nur dieser Einzeiler inline (gemerkte Wahl als data-theme);
// die CSP erlaubt genau ihn über seinen Hash. Schalter und Menü setzt web/theme.js danach mit defer.
/** CSS ohne Kommentare; Zeichenketten ('…', "…") bleiben unberührt. Leerzeilen, die ein Kommentar hinterlässt, fallen weg. */
export function ohneCssKommentare(css){
  let out='',i=0;
  while(i<css.length){const ch=css[i];
    if(ch==='"'||ch==="'"){let j=i+1;while(j<css.length&&css[j]!==ch){if(css[j]==='\\')j++;j++;}out+=css.slice(i,j+1);i=j+1;continue;}
    if(ch==='/'&&css[i+1]==='*'){const e=css.indexOf('*/',i+2);i=e<0?css.length:e+2;continue;}
    out+=ch;i++;}
  return out.replace(/\n[ \t]*(?=\n)/g,'').replace(/^\n+/,'');
}
export const THEME_BOOT="(function(){try{var t=localStorage.getItem('vu-theme-v1');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}})()";
export const THEME_BOOT_HASH="'sha256-"+createHash('sha256').update(THEME_BOOT).digest('base64')+"'";
import {reportSeiten} from './report-mag7.mjs';
import {kiReport} from './report-ki2027.mjs';
import {ueberUnsSeite, vergleichHtml, uspHtml} from './ueber-uns.mjs';
import {WEITERE, RECHT, teilenTags} from './teilen.mjs';
import {baueEnglisch, EN_SEITEN, enUrl} from './en.mjs';

// Kurzadresse aus Videos und Beiträgen: führt zum jeweils aktuellen Report (302, weil das Ziel mit der nächsten Ausgabe wechselt).
const KURZADRESSEN = ['/aktienreport', '/aktienreport/', '/Aktienreport', '/Aktienreport/'].map((von) => [von, '/report/ki-trends-2027/']);
// Entfernte Seiten: die alte Adresse führt weiter, statt ins Leere zu laufen (Teilnahmebedingungen des beendeten Gewinnspiels, Owner 27.12.2026).
export const ENTFERNTE_SEITEN = [
  ['/instagram/teilnahmebedingungen', '/instagram/'],
  ['/instagram/teilnahmebedingungen/', '/instagram/'],
];
// Umleitungen der alten Shopify-Adressen (Cloudflare Pages _redirects, Reihenfolge zählt: erste Regel gewinnt).
export const ALTE_SHOP_ADRESSEN = [
  // Alte Report-Seiten mit Suchnachfrage (Search Console Okt./Nov. 2026) auf die passenden Ratgeber-Artikel.
  ['/products/aktienreport-spacex-der-jahrhundert-ipo', '/ratgeber/spacex-aktie/'],
  ['/products/aktienreport-ki-spezial', '/ratgeber/ki-aktien/'],
  ['/products/aktienreport-agentic-ai', '/ratgeber/ki-aktien/'],
  ['/pages/ki', '/ratgeber/ki-aktien/'],
  ['/pages/agentic-ai', '/ratgeber/ki-aktien/'],
  ['/blogs/*', '/news/'],
  ['/products/*', '/report/'],
  ['/collections/*', '/report/'],
  ['/pages/*', '/'],
  ['/cart', '/'],
  ['/cart/*', '/'],
  ['/account', '/'],
  ['/account/*', '/'],
  ['/search', '/'],
];

export const root = fileURLToPath(new URL('../', import.meta.url));
// Story-Website (Owner 17.11.2026): Unterseiten neben index.html; Bilder, Stil und Skript unter web/.
// Marktbriefing (products/news/briefing/www.js): neueste Ausgabe unter marktbriefing/, Archiv unter marktbriefing/<sitzung>/.
// Der Tageslauf schreibt die Seiten; vor dem ersten Lauf gibt es keine, dann fehlen sie auch in Ausgabe und Sitemap.
export async function marktbriefingPages(base = root) {
  const dir = resolve(base, 'marktbriefing');
  let names = [];
  try { names = await readdir(dir); } catch { return []; }
  const pages = names.includes('index.html') ? ['marktbriefing/index.html'] : [];
  for (const n of names.filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().reverse()) {
    try { await readFile(resolve(dir, n, 'index.html')); pages.push(`marktbriefing/${n}/index.html`); } catch { /* ohne Seite kein Eintrag */ }
  }
  return pages;
}
// News-Artikel (Owner 23.11.2026): eine Seite je Artikel unter news/<slug>/, erzeugt von scripts/website/www-news.mjs.
// Sie sind ohne App und ohne Konto lesbar; die Liste entsteht wie beim Marktbriefing aus dem Ordner.
export async function newsArtikelPages(base = root) {
  const dir = resolve(base, 'news');
  let names = [];
  try { names = await readdir(dir, {withFileTypes: true}); } catch { return []; }
  const pages = [];
  for (const d of names.filter((x) => x.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
    try { await readFile(resolve(dir, d.name, 'index.html')); pages.push(`news/${d.name}/index.html`); } catch { /* ohne Seite kein Eintrag */ }
  }
  return pages;
}
export const SITE_PAGES = ['start/index.html','app/index.html','news/index.html','magazin/index.html','report/index.html',...['discover','fundamental','technical','supertrader','vorsorge','screener','atlas','quant','hedgefonds','elliott','portfolios','reports','reels'].map(id=>`produkte/${id}/index.html`)];
const esc = s => String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function validateConfig(config = {}) {
  const keys=['mode','liveFlowVerified','privacyReviewed','privacyHtmlPath'];
  if(Object.keys(config).some(k=>!keys.includes(k)))throw new Error('Unbekanntes Konfigurationsfeld. Keine Schlüssel oder fremden Formularaktionen verwenden.');
  const mode=config.mode||'closed';
  if(!['closed','test','controlled','public'].includes(mode))throw new Error('Unbekannter Formularmodus.');
  for(const n of ['liveFlowVerified','privacyReviewed'])if(config[n]!==undefined&&typeof config[n]!=='boolean')throw new Error('Freigaben müssen boolesch sein.');
  if(mode==='public'&&(config.liveFlowVerified!==true||config.privacyReviewed!==true||!config.privacyHtmlPath))throw new Error('Echter DOI-/Abmeldetest und freigegebener Datenschutz fehlen.');
  if(mode==='controlled'&&(config.privacyReviewed!==true||!config.privacyHtmlPath))throw new Error('Kontrollierter Hauptdomain-Test benötigt freigegebenen Datenschutz.');
  if(config.privacyReviewed===true&&!config.privacyHtmlPath)throw new Error('Pfad zu freigegebenen Datenschutzhinweisen fehlt.');
  return mode!=='closed';
}

// Google Analytics (Owner 17.11.2026): lädt nur nach Zustimmung im Cookie-Banner (web/consent.js).
// Die Mess-ID kommt aus LANDING_GA_ID; ohne ID bleibt die CSP ohne Google und es wird nichts geladen.
export function analyticsId(id = '') {
  if (!id) return '';
  if (!/^G-[A-Z0-9]{4,16}$/.test(id)) throw new Error('LANDING_GA_ID muss eine GA4-Mess-ID sein (G-…).');
  return id;
}

export async function build({output = resolve(root,'dist'), config = {}, production = false, gaId = ''} = {}) {
  const ready = validateConfig(config);
  const ga = analyticsId(gaId);
  if (production && config.mode === 'test') throw new Error('Testmodus darf nicht öffentlich veröffentlicht werden.');
  if (production && config.privacyReviewed !== true) throw new Error('Öffentliche Veröffentlichung blockiert: Datenschutzhinweise für Hosting/Brevo fehlen.');
  output = resolve(output);
  const rel = relative(root,output);
  if (!rel || rel.startsWith('..') || isAbsolute(rel) || !['dist','.preview','tests/output'].some(p => rel === p || rel.startsWith(p+'/'))) throw new Error('Ausgabe nur unter landing/dist, landing/.preview oder landing/tests/output.');
  // Only owned build directories may be replaced; never touch Research sources.
  await rm(output,{recursive:true,force:true});
  await mkdir(output,{recursive:true});
  for (const path of ['index.html','styles.css','legal.css','presentation.js','newsletter.js','impressum/index.html','datenschutz/index.html','newsletter/bestaetigen/index.html','newsletter/bestaetigt/index.html','newsletter/fehler/index.html','partner/index.html','partner/partner.css','partner/partner.js','instagram/index.html','instagram/instagram.css','instagram/robotaxi/index.html','instagram/energie/index.html','instagram/zonen/index.html','instagram/robotaxi-nebenwerte/index.html','instagram/ki-unterstuetzung/index.html']) {
    await mkdir(dirname(resolve(output,path)),{recursive:true});
    await cp(resolve(root,path),resolve(output,path));
  }
  for (const path of SITE_PAGES) { await mkdir(dirname(resolve(output,path)),{recursive:true}); await cp(resolve(root,path),resolve(output,path)); }
  const mbPages = await marktbriefingPages();
  try { await cp(resolve(root,'marktbriefing'),resolve(output,'marktbriefing'),{recursive:true}); } catch { /* vor dem ersten Lauf nur mb.css/mb.js oder nichts */ }
  const newsPages = await newsArtikelPages();
  for (const path of newsPages) { await mkdir(dirname(resolve(output,path)),{recursive:true}); await cp(resolve(root,path),resolve(output,path)); }
  await cp(resolve(root,'web'),resolve(output,'web'),{recursive:true});
  // Ladezeit (25.12.2026): die Stildateien tragen lange Erklärkommentare (site.css 4 KB gz). Auf dem Handy-Profil teilen sich CSS,
  // Schrift und LCP-Bild die Leitung, jedes Byte vor dem ersten Bild zählt. Ausgeliefert wird ohne Kommentare; die Quelle bleibt.
  for(const f of await readdir(resolve(output,'web'),{recursive:true}))if(f.endsWith('.css')){const p=resolve(output,'web',f);await writeFile(p,ohneCssKommentare(await readFile(p,'utf8')));}
  await cp(resolve(root,'assets'),resolve(output,'assets'),{recursive:true});
  await cp(resolve(root,'partner/media'),resolve(output,'partner/media'),{recursive:true});
  if (config.privacyHtmlPath) {
    const privacy = await readFile(resolve(root,config.privacyHtmlPath),'utf8');
    if (!/<html\b/i.test(privacy) || !/<html[^>]+lang=["']de["']/i.test(privacy) || !/<title>/i.test(privacy)) throw new Error('Datenschutzhinweise müssen ein vollständiges deutsches HTML-Dokument sein.');
    if (/data-policy-status=["']draft["']/i.test(privacy)) throw new Error('Die Vorschau-Datenschutzhinweise sind noch kein freigegebener Rechtstext.');
    if (config.mode === 'public' && /data-newsletter-release-scope=["']controlled["']/i.test(privacy)) throw new Error('Datenschutzfreigabe gilt ausschließlich für den kontrollierten Test.');
    await writeFile(resolve(output,'datenschutz/index.html'),privacy);
  }
  // Dasselbe Formular steht auf der Startseite und auf der Landingpage /start/ (Owner 17.11.2026); beide schalten gleich.
  const formState = page => {
    if(config.mode==='controlled')return page.replace('data-ready="false"','data-ready="false" data-controlled="true"');
    if(!ready)return page;
    return page.replace('data-ready="false"','data-ready="true" action="/api/newsletter/subscribe"').replace('<fieldset disabled>','<fieldset>')
      .replace('Aktuell können wir deine E-Mail-Adresse noch nicht entgegennehmen.','Anmeldung mit E-Mail-Bestätigung.')
      .replace('Die Anmeldung ist derzeit noch nicht freigeschaltet.','Nach dem Absenden prüfe dein Postfach und bestätige deine neue Anmeldung.')
      .replace(' aria-describedby="signup-status" novalidate',' aria-describedby="signup-status"');
  };
  let html = formState(await readFile(resolve(output,'index.html'),'utf8'));
  // Remove upstream Research-only navigation from the isolated static output.
  for (const path of ['index.html','impressum/index.html','datenschutz/index.html','newsletter/bestaetigen/index.html','newsletter/bestaetigt/index.html','newsletter/fehler/index.html']) {
    let page = path === 'index.html' ? html : await readFile(resolve(output,path),'utf8');
    page = page.replace('<link rel="stylesheet" href="/assets/site-navigation.css">','').replace('<vu-navigation></vu-navigation>','').replace('<script src="/assets/site-navigation.js"></script>','');
    if (path !== 'index.html') {
      const version=createHash('sha256').update(await readFile(resolve(output,'legal.css'))).digest('hex').slice(0,16);
      page=page.replace(/href="((?:\.\.\/)+legal\.css)"/g,`href="$1?v=${version}"`);
    }
    // Rechtstexte: Teilen-Angaben (Vorschaubild) nur im Bau einsetzen, die freigegebenen Quelldateien bleiben unverändert.
    const recht = WEITERE.find(([p]) => p === path && RECHT.has(p));
    if (recht) page = teilenTags(page, path, recht[3], recht[4]);
    if (path === 'index.html') html = page; else await writeFile(resolve(output,path),page);
  }

  if (production) html = html.replace('content="noindex, nofollow"','content="index, follow"');
  const formPolicy=ready?"'self'":"'none'";
  const gaHosts = ga ? {script:' https://www.googletagmanager.com', img:' https://*.google-analytics.com https://*.googletagmanager.com', connect:' https://*.google-analytics.com https://*.analytics.google.com https://*.googletagmanager.com'} : {script:'',img:'',connect:''};
  const csp = `default-src 'none'; script-src 'self' ${THEME_BOOT_HASH}${gaHosts.script}; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'${gaHosts.img}; media-src 'self'; font-src 'self'; connect-src 'self'${gaHosts.connect}; form-action ${formPolicy}; frame-src 'none'; base-uri 'none'; object-src 'none'`;
  // GitHub Pages does not apply _headers. Enforce supported CSP in HTML too.
  html=html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
  // Returning browsers must not combine new preview markup with old cached
  // controls/styles. Each changed file gets a new, deterministic asset URL.
  for(const [asset,attribute] of [['styles.css','href'],['presentation.js','src'],['assets/home/discover-swipe.js','src']]){
    const version=createHash('sha256').update(await readFile(resolve(output,asset))).digest('hex').slice(0,16);
    html=html.replace(`${attribute}="./${asset}"`,`${attribute}="./${asset}?v=${version}"`);
  }
  // Story-Website: Stil und Skript mit inhaltsabhängigen Adressen auf allen Seiten.
  const stamp={};for(const asset of ['web/site.css','web/site.js','web/home.css','web/home.js','web/sub.css','web/sub.js','web/consent.js','web/liste.css','web/news-artikel.css','web/ratgeber.css','web/ratgeber.js','web/report.css','web/report.js','web/ki-report.css','web/ki-report.js','newsletter.js'])stamp[asset]=createHash('sha256').update(await readFile(resolve(output,asset))).digest('hex').slice(0,16);
  for(const asset of ['marktbriefing/mb.css','marktbriefing/mb.js']){try{stamp[asset]=createHash('sha256').update(await readFile(resolve(output,asset))).digest('hex').slice(0,16);}catch{/* noch nicht vorhanden */}}
  const stampPage=(page,prefix)=>{for(const asset of Object.keys(stamp))page=page.replaceAll(`"${prefix}${asset}"`,`"${prefix}${asset}?v=${stamp[asset]}"`);return page;};
  html=stampPage(html,'./').replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`);
  // Ratgeber (scripts/ratgeber.mjs): Seiten und Startseiten-Balken aus landing/ratgeber-inhalt/.
  const ratgeber=ratgeberSeiten();
  // Über uns (scripts/ueber-uns.mjs, Owner 12.12.2026): gleicher Rahmen wie der Ratgeber, daher mit dessen Seiten gebaut.
  ratgeber.seiten.push(ueberUnsSeite(ratgeber.ctx));
  // Über-uns-Bausteine auf der Startseite (scripts/ueber-uns.mjs, Owner 17.12.2026): Alleinstellung und Vergleich.
  html=html.replace('<!--UU:usp-->',uspHtml('./')).replace('<!--UU:vergleich-->',vergleichHtml('./'));
  html=html.replace(/<!--RATGEBER:balken-->[\s\S]*?<!--\/RATGEBER:balken-->/,'<!--RATGEBER:balken-->'+ratgeber.balken+'<!--/RATGEBER:balken-->');
  html=mitStrukturiertenDaten('index.html',html);
  await writeFile(resolve(output,'index.html'),html);
  const llmsSeiten=[{pfad:'index.html',html}];
  const report=reportSeiten();
  const ki=kiReport();
  for(const path of [...SITE_PAGES,...mbPages,...newsPages]){
    let page=await readFile(resolve(output,path),'utf8');
    // /report/: Hinweis auf den Aktienreport im Web (Magnificent 7), sobald er freigegeben ist.
    if(path==='report/index.html'&&report.oeffentlich)page=page.replace('<!--NEWS:page--><section class="ahero pvhero"','<!--NEWS:page-->'+report.teaser('../')+'<section class="ahero pvhero"');
    // /report/: Spezial „KI-Beben 2027“ (scripts/report-ki2027.mjs) ganz oben, mit seinem Stil im Kopf.
    if(path==='report/index.html'&&ki.oeffentlich)page=page.replace('<!--NEWS:page-->','<!--NEWS:page-->'+ki.teaser('../')).replace('</head>',ki.kopfReport('../')+'</head>');
    if(path==='start/index.html')page=formState(page);
    // Der Sync-Lauf („Integrate shared navigation on new pages“) fügt die research-Navigation in neue Seiten ein. Auf www gibt
    // es /assets/site-navigation.* nicht (404); die Story-Seiten haben ihr eigenes Menü. Wie bei index.html hier entfernen.
    page=page.replace('<link rel="stylesheet" href="/assets/site-navigation.css">','').replace('<vu-navigation></vu-navigation>','').replace('<script src="/assets/site-navigation.js"></script>','');
    page=page.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
    if (production) page = page.replace('content="noindex, nofollow"','content="index, follow"');
    if (SITE_PAGES.includes(path)) { page = mitStrukturiertenDaten(path, page); llmsSeiten.push({pfad:path,html:page}); }
    else if (path === 'marktbriefing/index.html') llmsSeiten.push({pfad:path,html:page});
    await writeFile(resolve(output,path),stampPage(page,'../'.repeat(path.split('/').length-1)).replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`));
  }
  for(const r of ratgeber.seiten){
    let page=r.html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
    if (production) page = page.replace('content="noindex, nofollow"','content="index, follow"');
    page=stampPage(page,'../'.repeat(r.pfad.split('/').length-1)).replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`);
    await mkdir(dirname(resolve(output,r.pfad)),{recursive:true});
    await writeFile(resolve(output,r.pfad),page);
    llmsSeiten.push({pfad:r.pfad,html:page});
  }
  // Aktienreport im Web: Magnificent 7 (scripts/report-mag7.mjs). Für Suchmaschinen erst nach Owner-Freigabe
  // ("oeffentlich": true in landing/report-inhalt/mag7/start.json), bis dahin noindex und nicht in der Sitemap.
  for(const r of report.seiten){
    let page=r.html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
    if (production && report.oeffentlich) page = page.replace('content="noindex, nofollow"','content="index, follow"');
    page=stampPage(page,'../'.repeat(r.pfad.split('/').length-1)).replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`);
    await mkdir(dirname(resolve(output,r.pfad)),{recursive:true});
    await writeFile(resolve(output,r.pfad),page);
    if (report.oeffentlich) llmsSeiten.push({pfad:r.pfad,html:page});
  }
  // Aktienreport-Spezial „KI-Beben 2027“ (scripts/report-ki2027.mjs) samt PDF.
  for(const r of ki.seiten){
    let page=r.html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
    if (production && ki.oeffentlich) page = page.replace('content="noindex, nofollow"','content="index, follow"');
    page=stampPage(page,'../'.repeat(r.pfad.split('/').length-1)).replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`);
    await mkdir(dirname(resolve(output,r.pfad)),{recursive:true});
    await writeFile(resolve(output,r.pfad),page);
    if (ki.oeffentlich) llmsSeiten.push({pfad:r.pfad,html:page});
  }
  await cp(resolve(root,ki.pdf),resolve(output,ki.pdf));
  // Unbekannte Adressen: echte 404-Seite statt stiller Startseite (Cloudflare Pages liefert 404.html mit Status 404).
  // Die Seite bleibt immer noindex; Pfade sind absolut, daher Stempel mit Präfix "/".
  await writeFile(resolve(output,'404.html'),stampPage(ratgeber.fehler.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">'),'/').replace('<meta name="vu-ga" content="">',`<meta name="vu-ga" content="${ga}">`));
  // The partner presentation is shared by direct link only and stays out of search.
  let partner=await readFile(resolve(output,'partner/index.html'),'utf8');
  // Auch hier gibt es /assets/site-navigation.* auf www nicht (404 in der Konsole); die Seiten haben ihren eigenen Kopf.
  partner=partner.replace('<link rel="stylesheet" href="/assets/site-navigation.css">','').replace('<vu-navigation></vu-navigation>','').replace('<script src="/assets/site-navigation.js"></script>','');
  partner=partner.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
  for(const asset of ['partner.css','partner.js']){
    const version=createHash('sha256').update(await readFile(resolve(output,'partner',asset))).digest('hex').slice(0,16);
    partner=partner.replace(`"./${asset}"`,`"./${asset}?v=${version}"`);
  }
  await writeFile(resolve(output,'partner/index.html'),partner);
  // Instagram pages reuse the partner layout and media; each list is a subpage.
  for(const page of ['instagram/index.html','instagram/robotaxi/index.html','instagram/energie/index.html','instagram/zonen/index.html','instagram/robotaxi-nebenwerte/index.html','instagram/ki-unterstuetzung/index.html']){
    let html=(await readFile(resolve(output,page),'utf8')).replace('<link rel="stylesheet" href="/assets/site-navigation.css">','').replace('<vu-navigation></vu-navigation>','').replace('<script src="/assets/site-navigation.js"></script>','');
    html=html.replace('<head>','<head>\n  <meta http-equiv="Content-Security-Policy" content="'+esc(csp)+'">\n  <meta name="referrer" content="no-referrer">');
    for(const asset of ['partner/partner.css','partner/partner.js','instagram/instagram.css']){
      const version=createHash('sha256').update(await readFile(resolve(output,asset))).digest('hex').slice(0,16);
      const from=relative(dirname(resolve(output,page)),resolve(output,asset)).replaceAll('\\','/');
      const ref=from.startsWith('.')?from:'./'+from;
      html=html.replaceAll(`"${ref}"`,`"${ref}?v=${version}"`);
    }
    // Listen im Stil der Story-Website laden web/site.css, web/site.js und web/liste.css.
    html=stampPage(html,'../'.repeat(page.split('/').length-1));
    await writeFile(resolve(output,page),html);
  }
  await writeFile(resolve(output,'_headers'),`/*\n  Content-Security-Policy: ${csp}\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: no-referrer\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n${production?'':'  X-Robots-Tag: noindex, nofollow\n'}`);
  // Alte Shopify-Adressen (früherer Shop unter visionuniverse.de) dauerhaft umleiten, damit Suchmaschinen und KI-Suchen
  // die alten Aktienreport-Seiten ersetzen (docs/publishing/HANDBUCH.md §9). /policies/* bleibt: dort liegen echte Seiten.
  await writeFile(resolve(output,'_redirects'),[...KURZADRESSEN.map(([von,nach])=>`${von} ${nach} 302`),...ENTFERNTE_SEITEN.map(([von,nach])=>`${von} ${nach} 301`),...ALTE_SHOP_ADRESSEN.map(([von,nach])=>`${von} ${nach} 301`)].join('\n')+'\n');
  // Pages handles apex -> www in custom-domain settings, not _redirects.
  // Static aliases keep the existing Research legal links working later.
  for(const [alias,target] of [['legal-notice','impressum'],['privacy-policy','datenschutz']]){
    await mkdir(resolve(output,'policies',alias),{recursive:true});
    const legal=await readFile(resolve(output,target,'index.html'),'utf8');
    await writeFile(resolve(output,'policies',alias,'index.html'),legal.replaceAll('href="../','href="../../').replaceAll('src="../','src="../../'));
  }
  // Hell und Dunkel (Owner 24.12.2026): auf jeder Seite zuerst im <head> der Inline-Start THEME_BOOT (gemerkte Wahl vor dem ersten
  // Bild, ohne Abruf), dann web/theme.js mit defer (Schalter im Menü, blockiert das erste Bild nicht). Ein Durchgang über alle erzeugten Seiten, damit keine fehlt.
  // Eine Seite ist bewusst ohne jedes Skript (Newsletter-Bestätigung; build.test.mjs) und bleibt so: sie ist
  // immer hell (Hell ist der Standard, Owner 25.12.2026).
  const JAHR=Math.max(2026,new Date().getUTCFullYear()),RECHT_PFADE=['/impressum/','/datenschutz/','/policies/','/newsletter/'];
  const OHNE_SKRIPT=['/newsletter/bestaetigt/index.html'];
  const themeV=createHash('sha256').update(await readFile(resolve(output,'web/theme.js'))).digest('hex').slice(0,16);
  const alleSeiten=async dir=>{for(const e of await readdir(dir,{withFileTypes:true})){const p=resolve(dir,e.name);
    if(e.isDirectory())await alleSeiten(p);
    else if(e.name.endsWith('.html')){let t=await readFile(p,'utf8');const pfad=p.replaceAll('\\','/');
      // Jahr im Fuß: der Build setzt das laufende Jahr, damit zum Jahreswechsel nichts von Hand nachzuziehen ist. Rechtsseiten bleiben wie freigegeben.
      if(!RECHT_PFADE.some(r=>pfad.includes(r))){const neu=t.replaceAll('© 2026 Vision Universe',`© ${JAHR} Vision Universe`);if(neu!==t){t=neu;await writeFile(p,t);}}
      if(!t.includes('/web/theme.js')&&!OHNE_SKRIPT.some(o=>p.replaceAll('\\','/').endsWith(o)))await writeFile(p,t.replace(/<head>(\s*<meta http-equiv="Content-Security-Policy"[^>]*>)?/,m=>m+`\n  <script>${THEME_BOOT}</script>\n  <script src="/web/theme.js?v=${themeV}" defer></script>`));}}};
  await alleSeiten(output);
  // Englische Fassung unter /en/ samt Knopf DE/EN und hreflang auf allen Seiten (scripts/en.mjs, Wörterbuch landing/en/texte.json).
  const englisch=await baueEnglisch(output);
  if(englisch.fehlend.length||englisch.veraltet.length)console.warn(`Englische Fassung: ${englisch.fehlend.length} Texte ohne Übersetzung, ${englisch.veraltet.length} veraltete Skripttexte (node --test landing/tests/en.test.mjs).`);
  await writeFile(resolve(output,'.nojekyll'),'');
  // Suche (docs/publishing/HANDBUCH.md §9): llms.txt für KI-Suchen, IndexNow-Schlüssel (derselbe wie auf research, IndexNow
  // prüft ihn je Host unter /<schlüssel>.txt).
  await writeFile(resolve(output,'llms.txt'),llmsTxt(llmsSeiten));
  for (const f of (await readdir(root)).filter(f=>/^[0-9a-f]{32}\.txt$/.test(f))) await cp(resolve(root,f),resolve(output,f));
  await writeFile(resolve(output,'robots.txt'),production?'User-agent: *\nAllow: /\nSitemap: https://www.visionuniverse.de/sitemap.xml\n':'User-agent: *\nDisallow: /\n');
  // News mit Datum (Owner 12.12.2026): lastmod je Artikel aus products/insights/artikel, damit Google neue News schneller holt.
  const newsDatum={};for(const f of await readdir(resolve(root,'../products/insights/artikel')).catch(()=>[]))if(f.endsWith('.json')){const m=f.match(/^(\d{4}-\d{2}-\d{2})-(.+)\.json$/);if(m)newsDatum[`news/${m[2]}/index.html`]=m[1];}
  if (production) await writeFile(resolve(output,'sitemap.xml'),'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.visionuniverse.de/</loc></url>'+[...SITE_PAGES,...mbPages,...newsPages].map(p=>'<url><loc>https://www.visionuniverse.de/'+p.replace('index.html','')+'</loc>'+(newsDatum[p]?'<lastmod>'+newsDatum[p]+'</lastmod>':'')+'</url>').join('')+[...ratgeber.seiten,...(report.oeffentlich?report.seiten:[]),...(ki.oeffentlich?ki.seiten:[])].map(r=>'<url><loc>https://www.visionuniverse.de/'+r.pfad.replace('index.html','')+'</loc>'+(r.stand?'<lastmod>'+r.stand+'</lastmod>':'')+'</url>').join('')+EN_SEITEN.filter(p=>p!=='partner/index.html').map(p=>'<url><loc>https://www.visionuniverse.de'+enUrl(p)+'</loc></url>').join('')+'</urlset>');
  // Advanced-mode source contains binding names, never credential values.
  await cp(resolve(root,'server/newsletter.mjs'),resolve(output,'_worker.js'));
  await writeFile(resolve(output,'_routes.json'),JSON.stringify({version:1,include:['/api/*','/.newsletter-internal/*','/_worker*','/server/*'],exclude:[]}));
  const files = await readdir(output);
  return {newsletter:ready?'Eigene Formularoberfläche; geschützte Brevo-DOI-API':'BLOCKIERT: Newsletter-Anmeldung geschlossen',mode:production?'production':'preview',output,entries:files.length};
}
// Veröffentlichungsmodus: Für den Produktionszweig (Cloudflare: CF_PAGES_BRANCH=main) entscheidet landing/publication.json im
// Repository (Owner 23.11.2026: www öffentlich und für Suchmaschinen freigegeben). Vorschau-Zweige bleiben immer preview/noindex.
// Der Datenschutz-Gate bleibt: production ohne LANDING_PRIVACY_REVIEWED=true bricht den Bau ab.
export function publicationModeFor(env = {}, file = JSON.parse(readFileSync(resolve(root,'publication.json'),'utf8'))) {
  if (env.CF_PAGES_BRANCH === 'main' && ['preview','production'].includes(file.main)) return file.main;
  if (env.CF_PAGES_BRANCH && env.CF_PAGES_BRANCH !== 'main') return 'preview';
  return env.LANDING_PUBLICATION_MODE || 'preview';
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const configArg = args.find(a=>a.startsWith('--config='))?.slice(9);
  const outputArg = args.find(a=>a.startsWith('--out='))?.slice(6);
  try {
    const publicationMode=publicationModeFor(process.env);
    if(!['preview','production'].includes(publicationMode))throw new Error('Ungültiger Veröffentlichungsmodus.');
    const hasEnv=['NEWSLETTER_FORM_MODE','LANDING_PRIVACY_REVIEWED','LANDING_PRIVACY_HTML_PATH'].some(k=>process.env[k]);
    const config=configArg?JSON.parse(await readFile(resolve(configArg),'utf8')):hasEnv?{
      mode:process.env.NEWSLETTER_FORM_MODE||'closed',
      liveFlowVerified:process.env.NEWSLETTER_LIVE_VERIFIED==='true',
      privacyReviewed:process.env.LANDING_PRIVACY_REVIEWED==='true',
      privacyHtmlPath:process.env.LANDING_PRIVACY_HTML_PATH||''
    }:{};
    if(config.mode==='test'&&process.env.CF_PAGES_BRANCH==='main')throw new Error('Testformular auf main gesperrt.');
    console.log(JSON.stringify(await build({config,output:outputArg,gaId:process.env.LANDING_GA_ID||'',production:args.includes('--production')||publicationMode==='production'})));
  } catch (error) { console.error(error instanceof SyntaxError ? 'Konfiguration ist kein gültiges JSON/keine gültige URL.' : error.message); process.exitCode=1; }
}
