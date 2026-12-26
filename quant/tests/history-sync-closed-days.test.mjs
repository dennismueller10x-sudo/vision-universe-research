/* Ablage-Abgleich und handelsfreie Tage (26.12.2026).

   Tiingo lieferte am 25.12.2026 eine Kerze mit dem Vortagsschluss. Der MarketStore strich sie aus der Arbeitsablage,
   der Abgleich in die dauerhafte Ablage (appendSeries) sah danach nichts Neues und liess sie liegen. Dieser Test laeuft
   in einem eigenen Baum mit einem eigenen Kalender und liest keinen Live-Stand: der Probelauf zeigt, was gestrichen
   wuerde, und schreibt nichts; der echte Lauf streicht nur diese Kerze. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,mkdirSync,copyFileSync,writeFileSync} from 'node:fs';
import {join,dirname} from 'node:path';
import {tmpdir} from 'node:os';
import {spawnSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const {createHistoryStore}=require('../engines/history-store.js');
const Guard=require('../engines/zero-cost-guard.js');
const {createFsDriver}=await import('../../scripts/market/storage/fs-driver.mjs');
const root=new URL('../../',import.meta.url);
const TITEL='TST';

const FEIERTAG='2030-12-25';                                   /* Mittwoch, im eigenen Kalender ein Feiertag */
const TAGE=['2030-12-23','2030-12-24','2030-12-26'];             /* Mo, Di, Do */
const KALENDER={schemaVersion:'test',calendarId:'test',coverage:{from:'2030-01-01',to:'2030-12-31'},
  exchanges:{XNYS:{name:'Test',timezone:'America/New_York',
    sessions:{PRE:{start:'04:00',end:'09:30'},REGULAR:{start:'09:30',end:'16:00'},AFTER:{start:'16:00',end:'20:00'}},
    weekdays:[1,2,3,4,5],holidays:[FEIERTAG],earlyCloses:{}}}};

function baum(t){
  const dir=mkdtempSync(join(tmpdir(),'vu-sync-closed-'));t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const files=['scripts/market/sync-history-store.mjs','scripts/market/preflight-zero-cost.mjs','scripts/market/storage/fs-driver.mjs',
    'quant/engines/history-store.js','quant/engines/market-eod-gate.js','quant/engines/realtime/market-hours.js','quant/engines/bar-codec.js',
    'quant/engines/zero-cost-guard.js','quant/engines/survivorship-control.js','quant/config/tiingo-scale.json','scripts/market/benchmark-reference.mjs'];
  for(const f of files){mkdirSync(dirname(join(dir,f)),{recursive:true});copyFileSync(new URL(f,root),join(dir,f));}
  writeFileSync(join(dir,'quant/config/market-calendar.json'),JSON.stringify(KALENDER));
  const member={ticker:'TST',securityId:'ref_TST'};
  const universe=join(dir,'quant/data/market/scale/universe-TEST.json');mkdirSync(dirname(universe),{recursive:true});
  writeFileSync(universe,JSON.stringify({securities:[member]}));
  const workingDir=join(dir,'working'),cache=join(workingDir,'tiingo/daily/ref_TST.json');
  const bar=(date)=>({securityId:member.securityId,date,close:10,adjustedClose:10});
  const series=(dates)=>({ticker:'TST',securityId:'ref_TST',provider:'tiingo',bars:dates.map(bar)});
  /* Die dauerhafte Ablage wird ohne Kalender beschrieben: so liegt die Feiertagskerze darin wie am 25.12.2026. */
  const roh=createHistoryStore({driver:createFsDriver(join(dir,'durable')),provider:'tiingo',calendar:false});
  function run(extra=[]){
    const preflight=join(dir,'preflight.json');
    writeFileSync(preflight,JSON.stringify({generatedAt:new Date().toISOString(),operation:'BULK_UPLOAD',gate:'TEST',provider:'tiingo',
      market:'US',measured:true,offline:false,verdict:{verdict:Guard.ALLOWED},budgetForRun:{classAOperations:100,classBOperations:100}}));
    return spawnSync(process.execPath,[join(dir,files[0]),'--push','--gate','TEST','--work-dir',workingDir,'--report',join(dir,'report.json'),
      '--preflight',preflight,'--local-root',join(dir,'durable'),...extra],{encoding:'utf8',env:{PATH:process.env.PATH}});
  }
  function lokal(dates){mkdirSync(dirname(cache),{recursive:true});writeFileSync(cache,JSON.stringify(series(dates)));}
  return {roh,series,bar,run,lokal};
}

test('Probelauf zeigt die Kerze am handelsfreien Tag und schreibt nichts; der echte Lauf streicht nur sie', async (t) => {
  const b=baum(t);
  const mitFeiertag=[...TAGE.slice(0,2),FEIERTAG,TAGE[2]];
  await b.roh.putSeries(b.series(mitFeiertag));
  b.lokal(TAGE);
  const gestrichen=new RegExp('Handelsfreie Tage aus der Ablage gestrichen: 1 Titel - '+FEIERTAG+' \\(1\\)');

  let r=b.run(['--dry-run']);assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(r.stdout,gestrichen);
  assert.match(r.stdout,/Neue oder ersetzte Kerzen \(Probelauf\): 0 Titel - 0 neu, 0 ersetzt/);
  /* Je Datum die Kuerzel und je seltene Kerze der Vortag: hier wiederholt die Feiertagskerze den Vortag. */
  const detail=new RegExp(TITEL+' '+FEIERTAG+': close 10 vol - \\| Vortag '+TAGE[1]+': close 10 vol - \\| Wiederholung des Vortags');
  assert.match(r.stdout,detail);
  assert.deepEqual((await b.roh.getSeries(TITEL)).bars.map((x)=>x.date),mitFeiertag,'der Probelauf schreibt nichts');

  r=b.run();assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(r.stdout,gestrichen);
  assert.match(r.stdout,/Neue oder ersetzte Kerzen: 0 Titel - 0 neu, 0 ersetzt/);
  assert.deepEqual((await b.roh.getSeries(TITEL)).bars,TAGE.map(b.bar),'nur die Feiertagskerze faellt weg, alles andere bleibt zeichengleich');

  r=b.run();assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(r.stdout,/Handelsfreie Tage: keine Kerze in der Ablage/);
});

test('eine neue Kerze an einem Handelstag erscheint im Probelauf als neu, nicht als gestrichen', async (t) => {
  const b=baum(t);
  await b.roh.putSeries(b.series(TAGE.slice(0,2)));
  b.lokal(TAGE);
  const r=b.run(['--dry-run']);assert.equal(r.status,0,r.stdout+r.stderr);
  assert.match(r.stdout,/Handelsfreie Tage: keine Kerze in der Ablage/);
  assert.match(r.stdout,/Neue oder ersetzte Kerzen \(Probelauf\): 1 Titel - 1 neu, 0 ersetzt/);
});
