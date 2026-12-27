import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,writeFile,mkdir,readdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {build,root,validateConfig,THEME_BOOT,THEME_BOOT_HASH} from '../scripts/build.mjs';
import {createHash} from 'node:crypto';

test('Ohne Einrichtung bleibt das Formular auch ohne JavaScript gesperrt',async()=>{
  const output=resolve(root,'tests/output/blocked');await build({output});
  const html=await readFile(resolve(output,'index.html'),'utf8');
  assert.match(html,/<fieldset disabled>/);assert.match(html,/data-ready="false"/);assert.doesNotMatch(html,/<form[^>]*action=/);
  assert.match(html,/noch nicht entgegennehmen/);assert.match(html,/noindex, nofollow/);
  assert.match(await readFile(resolve(output,'_headers'),'utf8'),/form-action 'none'/);
});
test('Hell/Dunkel blockiert das erste Bild nicht: Inline-Start mit CSP-Hash, theme.js mit defer (Ladezeit 25.12.2026)',async()=>{
  const output=resolve(root,'tests/output/theme');await build({output});
  assert.equal(THEME_BOOT_HASH,"'sha256-"+createHash('sha256').update(THEME_BOOT).digest('base64')+"'");
  for(const f of ['index.html','magazin/index.html','news/index.html','impressum/index.html']){
    const html=await readFile(resolve(output,f),'utf8');
    assert.ok(html.includes(`<script>${THEME_BOOT}</script>`),f+': Inline-Start fehlt');
    assert.match(html,/<script src="\/web\/theme\.js\?v=[0-9a-f]{16}" defer><\/script>/,f+': theme.js ohne defer');
    assert.doesNotMatch(html,/<script src="[^"]*theme\.js[^"]*"><\/script>/,f+': theme.js blockiert');
    const csp=html.match(/http-equiv="Content-Security-Policy" content="([^"]*)"/);if(csp)assert.ok(csp[1].replaceAll('&#39;',"'").includes(THEME_BOOT_HASH),f+': Hash fehlt in der CSP');
  }
  assert.ok((await readFile(resolve(output,'_headers'),'utf8')).includes(THEME_BOOT_HASH));
});
test('Ungültige oder unvollständige Konfiguration wird abgelehnt',()=>{
  for(const config of [{apiKey:'TEST-SECRET'}, {actionUrl:'https://evil.example/serve/id'}, {actionUrl:'https://test.sibforms.com/serve/TEST'}, {actionUrl:'/api/waitlist/signup',doubleOptInVerified:true,privacyReviewed:true,privacyHtmlPath:'privacy.html',sourceAttribute:'EMAIL'}])assert.throws(()=>validateConfig(config));
});
test('Öffentlicher Build benötigt passende geprüfte Datenschutzhinweise',async()=>{
  await assert.rejects(build({production:true,output:resolve(root,'tests/output/production-blocked')}),/Datenschutzhinweise/);
});
test('Freigegebenes Formular behält eigene Oberfläche und sendet ausschließlich zur eigenen API',async()=>{
  await mkdir(resolve(root,'tests/output'),{recursive:true});
  await writeFile(resolve(root,'tests/output/privacy-fixture.html'),'<!doctype html><html lang="de"><head><title>Nur Testfixture</title></head><body>Kein freigegebener Rechtstext</body></html>');
  const output=resolve(root,'tests/output/ready');
  await build({output,config:{mode:'public',liveFlowVerified:true,privacyReviewed:true,privacyHtmlPath:'tests/output/privacy-fixture.html'}});
  const html=await readFile(resolve(output,'index.html'),'utf8');
  assert.match(html,/action="\/api\/newsletter\/subscribe"/);
  assert.match(html,/name="EMAIL"/);assert.match(html,/name="OPT_IN"/);assert.doesNotMatch(html,/<iframe|sibforms|<fieldset disabled>|novalidate/);
  assert.match(await readFile(resolve(output,'_headers'),'utf8'),/form-action 'self'; frame-src 'none'/);
  const confirmed=await readFile(resolve(output,'newsletter/bestaetigt/index.html'),'utf8');assert.match(confirmed,/direkter Aufruf dieser Seite bestätigt keine Anmeldung/);assert.doesNotMatch(confirmed,/<script|token|\/api\//);

});
test('Build darf keine Research- oder beliebigen Verzeichnisse überschreiben',async()=>{
  for(const output of [root,resolve(root,'..'),'/tmp/landing-unowned'])await assert.rejects(build({output}),/Ausgabe nur/);
});
test('Kontrollierter Hauptdomain-Build lässt normale Besucher geschlossen und verlangt konkrete Freigabe',async()=>{
  assert.throws(()=>validateConfig({mode:'controlled'}),/Datenschutz/);
  await mkdir(resolve(root,'tests/output'),{recursive:true});
  await writeFile(resolve(root,'tests/output/privacy-controlled.html'),'<!doctype html><html lang="de"><head><title>Nur synthetische Freigabe</title></head><body>Test</body></html>');
  const output=resolve(root,'tests/output/controlled');
  await build({output,production:true,config:{mode:'controlled',privacyReviewed:true,privacyHtmlPath:'tests/output/privacy-controlled.html'}});
  const html=await readFile(resolve(output,'index.html'),'utf8');
  assert.match(html,/data-ready="false" data-controlled="true"/);assert.match(html,/<fieldset disabled>/);
  assert.doesNotMatch(html,/NEWSLETTER_TEST_ACCESS_HASH|#vu-test=/);assert.match(await readFile(resolve(output,'_headers'),'utf8'),/form-action 'self'/);
});
test('Partnerpräsentation bleibt eigenständig, ohne fremde Quellen und außerhalb der Suche',async()=>{
  const output=resolve(root,'tests/output/partner');await build({output});
  const html=await readFile(resolve(output,'partner/index.html'),'utf8');
  assert.match(html,/<meta name="robots" content="noindex, nofollow">/);assert.match(html,/Content-Security-Policy[^>]*media-src &#39;self&#39;/);
  assert.match(html,/partner\.css\?v=[0-9a-f]{16}/);assert.match(html,/partner\.js\?v=[0-9a-f]{16}/);
  assert.doesNotMatch(html,/(src|href)="https?:\/\/(?!(?:www|research)\.visionuniverse\.de\/)/);assert.doesNotMatch(html,/<iframe|<form/);
  for(const src of html.matchAll(/(?:src|poster)="\.\/(media\/[^"]+)"/g))await readFile(resolve(output,'partner',src[1]));
  assert.match(await readFile(resolve(output,'_headers'),'utf8'),/media-src 'self'/);
});
test('Teilnahmebedingungen des beendeten Gewinnspiels: Seite entfernt, alte Adresse leitet weiter, kein Link zeigt darauf (Owner 27.12.2026)',async()=>{
  const output=resolve(root,'tests/output/instagram-tnb');await build({output});
  await assert.rejects(readFile(resolve(output,'instagram/teilnahmebedingungen/index.html'),'utf8'),/ENOENT/);
  const redirects=(await readFile(resolve(output,'_redirects'),'utf8')).split('\n');
  for(const von of ['/instagram/teilnahmebedingungen','/instagram/teilnahmebedingungen/'])assert.ok(redirects.includes(`${von} /instagram/ 301`),von);
  await readFile(resolve(output,'instagram/index.html'),'utf8');
  const seiten=async dir=>(await Promise.all((await readdir(dir,{withFileTypes:true})).map(e=>e.isDirectory()?seiten(resolve(dir,e.name)):e.name.endsWith('.html')||e.name.endsWith('.xml')?[resolve(dir,e.name)]:[]))).flat();
  for(const datei of await seiten(output))assert.doesNotMatch(await readFile(datei,'utf8'),/teilnahmebedingungen/i,datei);
  // Die Newsletter-Bestätigung bleibt die eine Seite ohne jedes Skript.
  assert.doesNotMatch(await readFile(resolve(output,'newsletter/bestaetigt/index.html'),'utf8'),/<script/);
});
test('Instagram-Seiten: keine App-Links, nur eigene Quellen, Listen verlinkt',async()=>{
  const output=resolve(root,'tests/output/instagram');await build({output});
  for(const page of ['instagram/index.html','instagram/robotaxi/index.html','instagram/energie/index.html','instagram/zonen/index.html','instagram/robotaxi-nebenwerte/index.html','instagram/ki-unterstuetzung/index.html']){
    const html=await readFile(resolve(output,page),'utf8');
    assert.match(html,/<meta name="robots" content="noindex, nofollow">/);assert.match(html,/Content-Security-Policy/);
    assert.doesNotMatch(html,/research\.visionuniverse\.de|data-app|App öffnen<\/a>/);
    assert.doesNotMatch(html,/(src|href)="https?:\/\/(?!(?:www|konto)\.visionuniverse\.de\/|www\.instagram\.com\/app\.visionuniverse\/|www\.tiktok\.com\/@app\.visionuniverse)/);assert.doesNotMatch(html,/<iframe|<form/);
    assert.match(html,/App bald verfügbar/);
    if(/web\/site\.css/.test(html)){assert.match(html,/web\/site\.css\?v=[0-9a-f]{16}/);assert.match(html,/web\/liste\.css\?v=[0-9a-f]{16}/);assert.match(html,/href="\.\.\/\.\.\/#newsletter"/);}
    else{assert.match(html,/partner\.css\?v=[0-9a-f]{16}/);assert.match(html,/instagram\.css\?v=[0-9a-f]{16}/);}
    for(const m of html.matchAll(/(?:src|poster|href)="(\.{1,2}\/[^"?#]+\.(?:css|js|png|jpg|svg|mp4|woff2))(?:\?v=[0-9a-f]{16})?"/g))await readFile(resolve(output,dirname(page),m[1]));
  }
  const index=await readFile(resolve(output,'instagram/index.html'),'utf8');assert.match(index,/href="\.\/robotaxi\/"/);assert.match(index,/href="\.\/energie\/"/);assert.match(index,/href="\.\/zonen\/"/);assert.match(index,/href="\.\/robotaxi-nebenwerte\/"/);assert.match(index,/href="\.\/ki-unterstuetzung\/"/);
  const list=await readFile(resolve(output,'instagram/robotaxi/index.html'),'utf8');assert.equal((list.match(/<li>/g)||[]).length,10);assert.match(list,/keine Kauf- oder Verkaufsempfehlung/);
  const second=await readFile(resolve(output,'instagram/robotaxi-nebenwerte/index.html'),'utf8');assert.equal((second.match(/class="il-it"/g)||[]).length,10);assert.match(second,/keine Kauf- oder Verkaufsempfehlung/);assert.doesNotMatch(second,/<span class="tk">(TSLA|GOOGL|NVDA|AMZN|AAPL|MSFT)</);
  const ki=await readFile(resolve(output,'instagram/ki-unterstuetzung/index.html'),'utf8');assert.equal((ki.match(/class="il-it"/g)||[]).length,10);assert.match(ki,/keine Kauf- oder Verkaufsempfehlung/);assert.match(ki,/Schlusskurse 16\.11\.2026/);
});
test('Jedes Stylesheet und Skript unter web/ hat auf jeder Seite einen Versionsstempel (Owner 23.11.2026)',async()=>{
  // Ohne Stempel behält Safari eine alte Fassung bis zu 4 h im Speicher; so blieb ein Aufmacher auf dem iPhone verzerrt.
  const {build,newsArtikelPages,marktbriefingPages,SITE_PAGES}=await import('../scripts/build.mjs');
  const output=resolve(root,'tests/output/stempel');await build({output});
  const seiten=['index.html',...SITE_PAGES,...await marktbriefingPages(),...await newsArtikelPages()];
  for(const page of seiten){
    const html=await readFile(resolve(output,page),'utf8');
    for(const m of html.matchAll(/(?:src|href)="((?:\.\.\/|\.\/)*web\/[^"]+\.(?:css|js))(\?v=[0-9a-f]{16})?"/g))assert.ok(m[2],`${page}: ${m[1]} ohne Versionsstempel (Liste stamp in landing/scripts/build.mjs)`);
  }
});
test('Cookie-Einstellungen: was Datenschutz Abschnitt 8 zusagt, stimmt auf jeder gebauten Seite (LR-4)',async()=>{
  // Abschnitt 8: Widerruf im Fuß jeder Seite mit Cookie-Hinweis, als Link am Ende von Datenschutz und Impressum; Seiten ohne
  // Cookie-Hinweis laden Google Analytics nicht (Analytics lädt nur web/consent.js, das auch den Hinweis zeigt).
  const {build}=await import('../scripts/build.mjs');const {readdir}=await import('node:fs/promises');
  const output=resolve(root,'tests/output/cookie-link');await build({output,gaId:'G-TEST1234'});
  const seiten=[];const lauf=async dir=>{for(const e of await readdir(dir,{withFileTypes:true})){const p=resolve(dir,e.name);if(e.isDirectory())await lauf(p);else if(e.name.endsWith('.html'))seiten.push(p);}};await lauf(output);
  let mit=0;
  for(const p of seiten){
    const html=await readFile(p,'utf8'),name=p.slice(output.length+1);
    if(/web\/consent\.js/.test(html)){mit++;assert.match(html,/data-consent-open/,`${name}: Cookie-Hinweis ohne „Cookie-Einstellungen“ im Fuß`);}
    else assert.doesNotMatch(html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,''),/googletagmanager|google-analytics|gtag\(/,`${name}: Analytics ohne Cookie-Hinweis`);
  }
  assert.ok(mit>20);
  for(const [seite,ziel] of [['impressum/index.html','../#cookie-einstellungen'],['datenschutz/index.html','../#cookie-einstellungen'],['policies/legal-notice/index.html','../../#cookie-einstellungen'],['policies/privacy-policy/index.html','../../#cookie-einstellungen']])
    assert.ok((await readFile(resolve(output,seite),'utf8')).includes(`<a href="${ziel}">Cookie-Einstellungen</a>`),`${seite}: Link „Cookie-Einstellungen“ fehlt`);
  assert.match(await readFile(resolve(output,'index.html'),'utf8'),/data-consent-open/);
  assert.match(await readFile(resolve(output,'web/consent.js'),'utf8'),/location\.hash === "#cookie-einstellungen"/);
  for(const seite of ['datenschutz/index.html','../legal-drafts/newsletter-public-2026-10-16.html'])assert.match(await readFile(resolve(root,seite.startsWith('..')?seite.slice(3):seite),'utf8'),/vu-reel-karten-v1/);
  assert.match(await readFile(resolve(root,'web/reel/reel.js'),'utf8'),/CARDS_KEY = "vu-reel-karten-v1"/);
});
