/* Nachlauf fuer Titel ohne neuen Handelstag (Steuerung 02.12.2026).
   Am 01.12.2026 lieferte Tiingo die Tagesschluesse erst ab etwa 23:05 UTC;
   der Abruf ab 22:31 liess 3.636 von 5.790 Titeln auf dem Vortag stehen.
   Geprueft wird die Regel (lib/eod-nachlauf.mjs) und, ueber die echte
   Kommandozeile, dass der Import genau die fehlenden Titel einmal neu fragt. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,mkdirSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {entscheideNachlauf,STANDARD} from '../../scripts/market/lib/eod-nachlauf.mjs';
const require=createRequire(import.meta.url),Store=require('../engines/market-store.js');
const source=new URL('../../',import.meta.url);

const sitzung={state:'AVAILABLE',date:'2026-12-01'};
function lage(fehlend,gesamt){
 const securities=[],perSecurity={},stand={};
 for(let i=0;i<gesamt;i++){const id='ref_T'+i;securities.push({securityId:id});
  const fehlt=i<fehlend;perSecurity[id]=fehlt?{ok:true,added:0,reason:'keineNeuenTage'}:{ok:true,added:1};stand[id]=fehlt?'2026-11-30':'2026-12-01';}
 return {securities,perSecurity,lastStoredDate:id=>stand[id]};
}
const um=iso=>new Date(iso);

test('NL-1: ueber 5 Prozent ohne die geschlossene Sitzung -> genau diese Titel nach 30 Minuten',()=>{
 const e=entscheideNachlauf({...lage(3636,5790),session:sitzung,now:um('2026-12-01T23:29:11Z')});
 assert.equal(e.nachlauf,true);assert.equal(e.ids.length,3636);assert.equal(e.startAt,'2026-12-01T23:59:11.000Z');
 assert.equal(e.endeAt,'2026-12-02T00:59:11.000Z');assert.ok(e.ids.every(id=>Number(id.slice(5))<3636));
});
test('NL-2: ein normaler Tag (33 von 5.792, 30.11.) loest keinen Nachlauf aus',()=>{
 const e=entscheideNachlauf({...lage(33,5792),session:sitzung,now:um('2026-12-01T23:38:00Z')});
 assert.equal(e.nachlauf,false);assert.equal(e.grund,'UNTER_SCHWELLE');assert.equal(e.fehlend,33);
});
test('NL-3: ein Feiertag ist keine Luecke - die geschlossene Sitzung ist dann der Vortag',()=>{
 const l=lage(5988,5996);/* 26.11.: alle "keine neuen Tage", aber alle stehen auf der letzten Sitzung */
 const e=entscheideNachlauf({...l,lastStoredDate:()=>'2026-11-25',session:{state:'AVAILABLE',date:'2026-11-25'},now:um('2026-11-26T23:31:00Z')});
 assert.equal(e.nachlauf,false);assert.equal(e.fehlend,0);
});
test('NL-4: nie in den Morgen - nach 00:15 UTC des Folgetags beginnt kein Nachlauf (SEC 06:15, Eignung 06:20)',()=>{
 /* 24.11.: der Abruf lief erst am 25.11. um 05:17 */
 const e=entscheideNachlauf({...lage(3000,5800),lastStoredDate:()=>'2026-11-21',session:{state:'AVAILABLE',date:'2026-11-24'},now:um('2026-11-25T06:17:02Z')});
 assert.equal(e.nachlauf,false);assert.equal(e.grund,'ZU_SPAET');
 const knapp=entscheideNachlauf({...lage(3000,5800),session:sitzung,now:um('2026-12-01T23:46:00Z')});
 assert.equal(knapp.nachlauf,false,'Start 00:16 liegt nach der Grenze 00:15');
 const geradeNoch=entscheideNachlauf({...lage(3000,5800),session:sitzung,now:um('2026-12-01T23:45:00Z')});
 assert.equal(geradeNoch.nachlauf,true);assert.equal(geradeNoch.startAt,'2026-12-02T00:15:00.000Z');
});
test('NL-5: ohne geschlossene Sitzung (Kalender fehlt) wird nichts nachgefragt',()=>{
 const e=entscheideNachlauf({...lage(3000,5800),session:{state:'BLOCKED',reason:'CALENDAR_UNAVAILABLE'},now:um('2026-12-01T23:00:00Z')});
 assert.equal(e.nachlauf,false);assert.equal(e.grund,'KEINE_GESCHLOSSENE_SITZUNG');
});
test('NL-6: Fehler, Ablehnungen und gar nicht gefragte Titel zaehlen nicht als "spaet geliefert"',()=>{
 const l=lage(0,100);for(let i=0;i<50;i++)l.perSecurity['ref_T'+i]={ok:false,reason:'notFound'};
 const e=entscheideNachlauf({...l,lastStoredDate:()=>'2026-11-30',session:sitzung,now:um('2026-12-01T23:00:00Z')});
 assert.equal(e.nachlauf,false);assert.equal(e.fehlend,0);
 assert.deepEqual(STANDARD,{schwelle:0.05,warteMinuten:30,spaetesterStartUtc:'00:15',laufzeitMinuten:60});
});

/* Die echte Kommandozeile: erster Abruf leer, zweiter liefert den Tag. */
function fixture(t){
 const root=mkdtempSync(join(tmpdir(),'vu-eod-nachlauf-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 for(const path of ['providers','quant/engines','quant/config','core','scripts/market/ingest-tiingo.mjs','scripts/market/preview-scope.mjs','scripts/market/publish-discover-series.mjs','scripts/market/lib','scripts/market/universe-source.mjs']){mkdirSync(join(root,path.includes('.mjs')?'scripts/market':path),{recursive:true});cpSync(new URL(path,source),join(root,path),{recursive:true});}
 const configPath=join(root,'quant/config/tiingo-universe.json'),config=JSON.parse(readFileSync(configPath));config.securities=config.securities.filter(s=>s.ticker==='AAPL');writeFileSync(configPath,JSON.stringify(config));
 const zaehler=join(root,'requests.txt'),antworten=join(root,'responses.json');
 /* Mittwoch 09.09.2026, 22:00 UTC: Sitzung geschlossen, Grenze 10.09. 00:15. */
 const preload=join(root,'fixture.mjs');writeFileSync(preload,`import {readFileSync,appendFileSync,existsSync} from 'node:fs';const RealDate=Date;globalThis.Date=class extends RealDate{constructor(...args){super(...(args.length?args:['2026-09-09T22:00:00Z']));}static now(){return new RealDate('2026-09-09T22:00:00Z').getTime();}};globalThis.fetch=async(url)=>{const n=existsSync(${JSON.stringify(zaehler)})?readFileSync(${JSON.stringify(zaehler)},'utf8').split('\\n').filter(Boolean).length:0;appendFileSync(${JSON.stringify(zaehler)},String(url)+'\\n');const r=JSON.parse(readFileSync(${JSON.stringify(antworten)},'utf8'));return new Response(JSON.stringify(r[Math.min(n,r.length-1)]),{status:200,headers:{'content-type':'application/json'}});};`);
 const store=Store.createMarketStore({root,providerId:'tiingo'}),id=config.securities[0].securityId;
 store.mergeBars(id,[{date:'2026-09-08',open:100,high:102,low:99,close:101,volume:1000}]);
 function run(responses,extra){writeFileSync(antworten,JSON.stringify(responses));return spawnSync(process.execPath,['--import',preload,join(root,'scripts/market/ingest-tiingo.mjs'),...extra],{env:{...process.env,TIINGO_API_KEY:'test-only-not-a-credential'},encoding:'utf8',timeout:20000});}
 const anfragen=()=>existsSync(zaehler)?readFileSync(zaehler,'utf8').split('\n').filter(Boolean).length:0;
 return {store,id,run,anfragen};
}
const bar=date=>({date:date+'T00:00:00.000Z',open:100,high:102,low:99,close:101,volume:1000,adjOpen:100,adjHigh:102,adjLow:99,adjClose:101,adjVolume:1000,splitFactor:1,divCash:0});

test('NL-CLI-1: mit --nachlauf fragt der Import den spaet gelieferten Titel einmal neu und speichert den Tag',t=>{
 const f=fixture(t),r=f.run([[bar('2026-09-08')],[bar('2026-09-08'),bar('2026-09-09')]],['--nachlauf','--nachlauf-wartezeit=0']);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.match(r.stdout,/NACHLAUF: 1 von 1 ohne 2026-09-09/);
 assert.equal(f.anfragen(),2,r.stdout);assert.equal(f.store.lastStoredDate(f.id),'2026-09-09');
});
test('NL-CLI-2: ohne --nachlauf bleibt es bei einer Anfrage (Gegenprobe)',t=>{
 const f=fixture(t),r=f.run([[bar('2026-09-08')],[bar('2026-09-08'),bar('2026-09-09')]],[]);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.doesNotMatch(r.stdout,/NACHLAUF/);
 assert.equal(f.anfragen(),1);assert.equal(f.store.lastStoredDate(f.id),'2026-09-08');
});
test('NL-CLI-3: liefert auch der Nachlauf nichts, gibt es keinen dritten Versuch und keinen Fehler',t=>{
 const f=fixture(t),r=f.run([[bar('2026-09-08')]],['--nachlauf','--nachlauf-wartezeit=0']);
 assert.equal(r.status,0,r.stdout+r.stderr);assert.equal(f.anfragen(),2);assert.equal(f.store.lastStoredDate(f.id),'2026-09-08');
});
