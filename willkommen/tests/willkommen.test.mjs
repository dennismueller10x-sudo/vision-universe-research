import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,statSync} from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const W=require('../app.js');
const root=new URL('../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root),'utf8');
const stories=JSON.parse(read('willkommen/config/stories.json'));
const news=JSON.parse(read('willkommen/config/news.json'));

test('Highlights: Konfiguration gueltig, jede Story 15 bis 45 s',()=>{
  assert.deepEqual(W.validateStories(stories),[]);
  for(const s of stories.stories){const d=W.storyDuration(s);assert(d>=W.MIN_S&&d<=W.MAX_S,s.id+': '+d+' s');}
});

test('Highlights: validateStories erkennt Fehler',()=>{
  assert.deepEqual(W.validateStories({}),['stories fehlt']);
  const errors=W.validateStories({stories:[{id:'a',title:'A',product:'A',rev:1,slides:[{type:'card',title:'x',duration:60}]},{id:'a',title:'',rev:0,slides:[{type:'gif',duration:20,cta:{label:'x',href:'https://example.com'}}]}]}).join('\n');
  for(const part of ['ausserhalb','id doppelt','title fehlt','product fehlt','rev muss','type muss','cta braucht'])assert(errors.includes(part),part);
});

test('Neuigkeiten: Konfiguration gueltig, Sortierung angeheftet und neueste zuerst',()=>{
  assert.deepEqual(W.validateNews(news),[]);
  assert(W.validateNews({items:[{id:'x',date:'26.10.2026',title:'',text:'',link:{label:'a',href:'//evil.example'}}]}).length>=4);
  const sorted=W.sortNews([{id:'a',date:'2026-01-01'},{id:'b',date:'2026-03-01'},{id:'c',date:'2025-01-01',pinned:true},{id:'d',date:'2026-03-01'}]);
  assert.deepEqual(sorted.map(x=>x.id),['c','b','d','a']);
  assert.equal(W.formatDate('2026-10-05'),'5. Oktober 2026');
});

test('Zurück-Taste schließt das oberste Fenster und verlässt die Seite nicht',()=>{
  let stack=[null],b,leaving=false;
  const hist={get state(){return stack.at(-1);},pushState(s){stack.push(s);},back(){stack.pop();b.back();}};
  b=W.backStack(hist,()=>leaving);
  const closed=[];const open=n=>{const done=b.open(()=>{closed.push(n);done();});return done;};
  open('a');open('b');assert.equal(stack.length,3);
  hist.back();assert.deepEqual(closed,['b']);hist.back();assert.deepEqual(closed,['b','a']);assert.equal(stack.length,1);
  const done=open('c');done();done();assert.equal(stack.length,1,'mit Knopf geschlossen: Eintrag weg');assert.deepEqual(closed,['b','a']);
  open('d');hist.back();assert.equal(closed.at(-1),'d','danach zählt Zurück wieder');
  const link=open('e');leaving=true;link();assert.equal(stack.length,2,'ein Link verlässt die Seite: nicht dazwischen zurückgehen');
  assert(!/U\(\)\.popup\(\{/.test(read('willkommen/app.js')),'jedes Fenster geht über pop()');
});

test('Erklärvideo wird nicht beschnitten (9:16 auf schmaleren Bildschirmen)',()=>{
  assert.match(read('willkommen/app.css'),/\.wk-story-video\{[^}]*object-fit:contain/);
});

test('Gruss nach Tageszeit',()=>{
  assert.deepEqual([3,8,14,20].map(W.greeting),['Gute Nacht','Guten Morgen','Guten Tag','Guten Abend']);
});

test('Icons, Produktziele und lokale Medien existieren',()=>{
  const icons=read('assets/product-icons.svg');
  for(const s of stories.stories){
    if(s.icon!=='atlas')assert(icons.includes('id="'+s.icon+'"'),s.id+': Icon '+s.icon);
    for(const slide of s.slides)for(const file of [slide.src,slide.poster])
      if(file&&file.startsWith('/'))assert(existsSync(new URL(file.slice(1),root)),s.id+': '+file);
  }
  for(const [id,p] of Object.entries(W.AREAS)){
    if(id!=='atlas')assert(icons.includes('id="'+id+'"'),id+': Icon');
    for(const s of ['','-hell'])assert(existsSync(new URL('assets/einstieg/'+(p.bild||id)+s+'.webp',root)),id+': Bild der App'+s);
    if(p.video)assert(stories.stories.some(s=>s.id===p.video),id+': Video '+p.video);
    for(const href of [p.href,...p.sub.map(x=>x[1])])assert(existsSync(new URL(href.split(/[#?]/)[0].slice(1)+'index.html',root)),id+': '+href);
  }
});

test('Seite laedt Navigation, Stil und Skript; keine Produktwelt wird veraendert',()=>{
  const html=read('willkommen/index.html');
  for(const part of ['<vu-navigation','/assets/site-navigation.js','/willkommen/app.css','<script src="/willkommen/app.js"></script>','id="wk-highlights"','id="wk-products"'])assert(html.includes(part),part);
  assert(!/Neu bei Vision Universe/.test(html+read('willkommen/app.js')),'der Verweis am Seitenende ist entfernt (Owner 31.12.2026)');
});

test('Videos: versionierter Name, Rezept im Studio, hoechstens 6 MB',()=>{
  for(const s of stories.stories)for(const slide of s.slides){
    if(slide.type!=='video'||!slide.src.startsWith('/assets/stories/'))continue;
    const m=slide.src.match(/^\/assets\/stories\/([a-z0-9-]+)-v(\d+)\.mp4$/);
    assert(m,s.id+': Name <id>-v<version>.mp4 erwartet: '+slide.src);
    const recipe=JSON.parse(read('studio/stories/'+m[1]+'/story.json'));
    assert.equal(recipe.id,m[1]);assert.equal(String(recipe.version),m[2],s.id+': Version im Rezept passt nicht zur Datei');
    assert(statSync(new URL(slide.src.slice(1),root)).size<=6e6,s.id+': Video groesser als 6 MB');
    assert(recipe.voice&&existsSync(new URL('studio/stories/'+m[1]+'/'+recipe.voice.file,root)),s.id+': Erklaervideos haben einen Sprecher (voice im Rezept)');
  }
});

// Home nach dem freigegebenen Prototyp „App-Einstieg“ (Owner 28.12.2026).
const visibleText=(html,code)=>[html.replace(/<script[\s\S]*?<\/script>|<!--[\s\S]*?-->|<[^>]+>/g,' '),...(code.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm,'').match(/'[^'\n]*'/g)||[])].join(' ');
test('Home: Aufbau des Prototyps, alle Bereiche erreichbar',()=>{
  const html=read('willkommen/index.html'),code=read('willkommen/app.js');
  const order=['id="wk-stage"','id="wk-hero-play"','id="wk-all"','id="wk-goal"','id="wk-products"','id="wk-watch"','id="wk-highlights"','id="wk-groups"'].map(x=>html.indexOf(x));
  assert(order.every((v,i)=>v>0&&(!i||v>order[i-1])),'Reihenfolge der Abschnitte');
  for(const part of ['/assets/vu-ui.css?v=vu-ui-1.4.0','/assets/vu-ui.js?v=vu-ui-1.4.0','href="/mein-dashboard/"','href="/willkommen/start/"','id="wk-flash"'])assert(html.includes(part),part);
  const main=html.slice(html.indexOf('<main'),html.indexOf('</main>'));
  assert(!/style="/.test(main)&&!/\son[a-z]+=/.test(main),'keine Inline-Styles und -Handler im Inhalt');
  assert.equal((html.match(/<h1/g)||[]).length,1);
  // gemeinsame Bausteine statt eigener: Fenster, Logo, Hinweis; Aktien öffnen das Vorschau-Fenster des Rahmens und tragen einen normalen Link
  for(const part of ['U().popup(','pop({','U().closeSheet(','U().logo('])assert(code.includes(part),part);
  assert(code.includes('data-vu-stock="')&&code.includes('data-vu-stock-name="')&&code.includes('class="wk-st wk-tap" href="'));
  // 13 Bereiche, jeder in genau einer Gruppe; die Bühne zeigt eine Auswahl davon
  const ids=W.GROUPS.flatMap(g=>g.areas);
  assert.equal(ids.length,13);assert.deepEqual([...ids].sort(),Object.keys(W.AREAS).sort());
  assert.equal(W.STAGE.length,6);for(const id of W.STAGE)assert(W.AREAS[id],id);
  assert.match(W.AREAS.elliott.kurz,/Experimentell/);assert.match(W.AREAS.elliott.text,/Experimentell/);
  assert(code.includes("'/news/'"));
  // Jeder Bereich öffnet seine Titelseite (Owner 31.12.2026, willkommen/bereich/)
  assert(code.includes("BEREICH = '/willkommen/bereich/#/'"));
  for(const link of ["BEREICH + 'insights'","BEREICH + 'academy'","BEREICH + id"])assert(code.includes(link),link);
  // dieselben Konto-Aufrufe wie bisher
  const calls=[...code.matchAll(/A\.get\('([^']+)'/g)].map(m=>m[1]).sort();
  assert.deepEqual([...new Set(calls)],['/v1/me','/v1/session','/v1/watchlist']);
  assert(!/A\.(post|patch)\(/.test(code)&&!/sessionStorage/.test(code),'schreibt nichts ins Konto');
});

test('Home: Leitsatz ohne Renditeversprechen, Risikohinweis nur im Menü',()=>{
  const html=read('willkommen/index.html');
  assert.match(html,/<h1>Mach mehr aus deinem Vermögen\.<\/h1>/);
  // Owner 30.12.2026: keine rechtlichen Hinweise am Seitenende; der Satz steht im Menü „Rechtliches & Infos“
  assert.doesNotMatch(html,/Anlageberatung|Totalverlust|Daten &amp; Hinweise/);
  assert.match(read('assets/site-navigation.js'),/Keine Anlageberatung[^"]*Aktien können bis zum Totalverlust fallen\./);
  const text=visibleText(html,read('willkommen/app.js')).toLowerCase();
  for(const word of ['mehr rendite','bessere rendite','mehr gewinn','schlage den markt','geld verdienen','garantiert','sicher reich'])assert(!text.includes(word),word);
});

test('Home: nichts Erfundenes, Wortwahl nach docs/legal/WORTWAHL.md',()=>{
  const text=visibleText(read('willkommen/index.html'),read('willkommen/app.js')).toLowerCase();
  // Funktionen des Prototyps, die es nicht gibt, stehen nicht auf der Seite (auch nicht als Platzhalter)
  for(const word of ['tagesrunde','punkte','stufe ','abzeichen','schätz mal','quiz','community','deine woche','in folge','wochenkarte'])assert(!text.includes(word),'nicht vorhanden: '+word);
  const legal=JSON.parse(read('assets/legal-notices.json'));
  const avoid=(legal.wording||[]).flatMap(w=>String(w.avoid||'').replace(/\([^)]*\)/g,'').split(/,| \/ /)).map(a=>a.trim().toLowerCase()).filter(a=>a.length>3);
  assert(avoid.length>10);
  for(const a of [...avoid,'für dich'])assert(!new RegExp('(^|[^a-zäöüß])'+a.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|[^a-zäöüß])').test(text),'vermeiden: '+a);
});

test('Marktbriefing: alle Szenen über das Menü, nur mit gueltiger Datei vom Generator',()=>{
  const b=JSON.parse(read('willkommen/config/marktbriefing.json'));
  assert.equal(W.validBriefing(b),true,'Datei aus products/news/briefing/build.mjs');
  const list=[W.briefingStory(b)];
  assert.equal(list[0].id,'marktbriefing');assert.equal(list[0].kind,'briefing');assert.equal(list[0].stamp,b.session);
  assert.equal(list[0].slides.length,b.screens.length);
  for(const s of list[0].slides){assert.match(s.image,/^https:\/\/www\.visionuniverse\.de\/marktbriefing\/\d{4}-\d{2}-\d{2}\/bildschirm-\d{2}\.jpg$/);assert.equal(s.cta.href,b.url);}
  // fremde Ziele und Bilder werden nicht angezeigt
  assert.equal(W.validBriefing({...b,url:'https://example.com/'}),false);
  assert.equal(W.validBriefing({...b,screens:[{title:'x',image:'https://example.com/a.jpg'}]}),false);
  assert.equal(W.validBriefing(null),false);
  assert.equal(W.validBriefing({...b,schema:'x'}),false);
  // Menue „Insights → Marktbriefing“ oeffnet die Story auf Home
  assert.match(read('willkommen/app.js'),/location\.hash === '#marktbriefing'/);
  assert.match(read('products/insights/module.json'),/"Marktbriefing", "\/insights\/marktbriefing\/"/);
  assert.match(read('insights/marktbriefing/index.html'),/url=\/willkommen\/#marktbriefing/);
});

test('Hinweis auf Home: Datei gültig, erscheint nur aktiv, nicht geschlossen und bis zum letzten Tag (Owner 31.12.2026)',()=>{
  const c=JSON.parse(read('willkommen/config/hinweis.json'));
  assert.deepEqual(W.validateHinweis(c),[]);
  assert(read('assets/product-icons.svg').includes('id="'+c.icon+'"'),'Icon');
  assert(existsSync(new URL(c.href.split(/[#?]/)[0].slice(1)+'index.html',root)),'Ziel');
  const an={...c,aktiv:true,bis:'2027-01-10'};
  assert.equal(W.hinweisZeigen(an,'2027-01-10',null),true);
  assert.equal(W.hinweisZeigen(an,'2027-01-11',null),false,'abgelaufen');
  assert.equal(W.hinweisZeigen(an,'2027-01-01',c.id),false,'geschlossen');
  assert.equal(W.hinweisZeigen(an,'2027-01-01','altes-thema'),true,'neues Thema erscheint wieder');
  assert.equal(W.hinweisZeigen({...an,aktiv:false},'2027-01-01',null),false);
  for(const falsch of [{href:'//evil.example'},{href:'https://evil.example'},{titel:'x'.repeat(35)},{text:''},{id:'A B'},{bis:'10.01.2027'}])assert(W.validateHinweis({...an,...falsch}).length,JSON.stringify(falsch));
});
