/* Titelseiten der Bereiche (/willkommen/bereich/#/<id>, Owner 31.12.2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const {BEREICHE}=require('../bereich/bereiche.js');
const W=require('../app.js');
const root=new URL('../../',import.meta.url);
const read=p=>readFileSync(new URL(p,root),'utf8');
const da=p=>existsSync(new URL(p,root));
const ids=Object.keys(BEREICHE);
const nav=read('assets/site-navigation.js');

test('Titelseiten: jeder Bereich von Home hat eine, dazu Insights und Academy; der Rahmen kennt dieselben',()=>{
  assert.deepEqual([...ids].sort(),[...Object.keys(W.AREAS),'insights','academy'].sort());
  const liste=nav.match(/TITEL_IDS = \[([^\]]+)\]/)[1].match(/[a-z]+/g);
  assert.deepEqual([...liste].sort(),[...ids].sort());
});

test('Titelseiten: Aufbau vollständig, Bilder hell und dunkel vorhanden, keine übrig',()=>{
  const genutzt=new Set();
  for(const [id,a] of Object.entries(BEREICHE)){
    assert(a.name&&a.titel&&a.text,id);assert.equal(a.buehne.length,3,id);assert(a.wege.length>=2&&a.wege.length<=6,id);assert.equal(a.fragen.length,3,id);
    assert(a.gruen.length===3&&Array.isArray(a.mehr),id);
    for(const n of [...a.buehne,...a.wege.map(w=>w[1])])for(const e of ['','-hell']){const f=`${id}-${n}${e}.webp`;genutzt.add(f);assert(da('assets/bereich/'+f),f);}
    if(a.zahlen&&a.zahlen.werte)assert.equal(a.zahlen.werte.length,3,id);
  }
  assert.deepEqual(readdirSync(new URL('assets/bereich/',root)).filter(f=>!genutzt.has(f)),[],'unbenutzte Bilder');
});

test('Titelseiten: Ziele sind Adressen der App, deren Seite es gibt; Videos sind die aktuellen Fassungen',()=>{
  const filme=read('willkommen/config/stories.json');
  for(const [id,a] of Object.entries(BEREICHE)){
    for(const h of [...a.wege.map(w=>w[3]),a.gruen[2],...a.mehr.map(m=>m[1])]){
      const pfad=h.split(/[?#]/)[0];
      assert(pfad.startsWith('/')&&!pfad.startsWith('//'),id+': '+h);
      assert(da(pfad.slice(1)+'index.html')||/^\/(insights|news)\//.test(pfad),id+': '+h);
    }
    if(a.video){assert(filme.includes(a.video[2]),id+': '+a.video[2]+' ist nicht die aktuelle Fassung');for(const e of ['.mp4','.jpg'])assert(da('assets/stories/'+a.video[2]+e),a.video[2]+e);}
  }
});

test('Titelseiten: keine „Weiter“-Kachel, kein Hinweistext am Ende, Wortwahl eingehalten',()=>{
  const alle=JSON.stringify(BEREICHE)+read('willkommen/bereich/app.js')+read('willkommen/bereich/index.html');
  assert.doesNotMatch(alle,/Anlageberatung|Totalverlust|Stand der Zahlen|>Weiter</);
  assert.doesNotMatch(JSON.stringify(BEREICHE),/Kursziel|Kaufsignal|Geheimtipp|risikolos|garantiert|für dich|passt zu dir|Smart Money|unterbewertet|schlägt den Markt/i);
  assert.equal(BEREICHE.supertrader.etikett,'Forschung');assert.equal(BEREICHE.elliott.etikett,'Experimentell');assert.equal(BEREICHE.portfolios.etikett,'Rechenmodell');
});

test('Titelseiten: Zahlen von heute lesen die Datei des Erzeugers; fehlt ein Wert, entfällt der Abschnitt',()=>{
  for(const id of ['technical','quant','elliott','supertrader']){const z=BEREICHE[id].zahlen;assert(z.url.startsWith('/'),id);assert.equal(z.lesen({}),null,id+': leere Daten');}
  const e=BEREICHE.elliott.zahlen.lesen({dataAsOf:'2026-12-30',applicable:{counted:5400,count:2,rows:[{dir:'BULLISH'},{dir:'BEARISH'}]}});
  assert.deepEqual(e.werte.map(w=>w[0]),['5.400','2','1']);assert.equal(e.stand,'2026-12-30');
});
