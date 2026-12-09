import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {approvedNonEquityPrune,universeChanges,loadAdmissions} from '../universe-regression.mjs';
import {recordRun,admittedChanges,WINDOW_DAYS} from '../../market/record-eligibility-admissions.mjs';
const cid='iss_cik_0000007789',common={symbol:'ASB',instrumentId:'vu_eedf5a6036188e'},note={symbol:'ASBA',instrumentId:'vu_47fcc13d40f235'};
const master={...note,issuerId:cid,cik:'0000007789',securityClass:'DEBT',productEligibility:'EXCLUDED',productEligibilityReason:'CONFIRMED_NON_EQUITY:DEBT'};
test('exact same-owner non-equity Master exclusion permits pruning, never a new mapping',()=>{
 assert(approvedNonEquityPrune(cid,[common,note],[common],[master]));
 for(const alteration of [{issuerId:'iss_cik_0000320193'},{cik:'0000320193'},{productEligibility:'ELIGIBLE'},{securityClass:'EQUITY_COMMON'},{productEligibilityReason:'UNCONFIRMED'},{instrumentId:'vu_00000000000000'}])
  assert(!approvedNonEquityPrune(cid,[common,note],[common],[{...master,...alteration}]));
 assert(!approvedNonEquityPrune(cid,[common,note],[common],[]));
 assert(!approvedNonEquityPrune(cid,[common,note],[common],[master,{...master}]));
 assert(!approvedNonEquityPrune(cid,[common,note],[],[master]));
 assert(!approvedNonEquityPrune(cid,[common,note],[{...common,instrumentId:'vu_11111111111111'}],[master]));
 assert(!approvedNonEquityPrune(cid,[common,note],[common,{symbol:'NEW',instrumentId:'vu_11111111111111'}],[master]));
});
test('publication accepts the observed Master cleanup but refuses unexplained listing loss',()=>{
 const root=mkdtempSync(join(tmpdir(),'ci-identity-prune-')),old=join(root,'old'),current=join(root,'current');
 const write=(base,path,value)=>{const p=join(base,path);mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,JSON.stringify(value));};
 try{
  const oldPath=`snapshots/old/${cid}.json`,newPath=`snapshots/new/${cid}.json`;
  const payload={companyId:cid,news:[],latestFinancials:{state:'UNAVAILABLE'}};
  write(old,'index.json',{generation:'old'});write(old,'manifest.json',{assets:{[oldPath]:{}}});
  write(old,oldPath,{...payload,listings:[common,note]});
  write(current,'manifest.json',{generation:'new',eligibility:{[cid]:{}}});write(current,newPath,{...payload,listings:[common]});
  const result=universeChanges(current,old,{masterRows:[master]});assert.equal(result.identityRemappings,0);assert.deepEqual(result.approvedNonEquityPrunes,[{issuer:cid,removedListings:1}]);
  assert.throws(()=>universeChanges(current,old,{masterRows:[]}),/UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING/);
  // Diagnose: Emittent und Notierungen vorher/nachher am Fehler, die Meldung bleibt der reine Code
  const logged=[];const orig=console.error;console.error=(...a)=>logged.push(a.join(' '));
  try{universeChanges(current,old,{masterRows:[]});assert.fail('muss werfen');}catch(error){
   console.error=orig;assert.match(logged.join('\n'),/^IDENTITY_REMAPPING_DETAIL \{.*"issuer":"/);
   assert.equal(error.message,'UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING');
   assert.deepEqual(error.detail,{remappedIssuers:1,issuers:[{issuer:cid,before:[common.symbol,note.symbol].sort(),after:[common.symbol]}]});
  }
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('beendete Notierung (Teil B3, CONFIRMED_LISTING_ENDED) erklaert den Abgang einer Notierung, sonst nichts',()=>{
 const ended={...master,securityClass:'EQUITY_COMMON',productEligibilityReason:'CONFIRMED_LISTING_ENDED:MASTER_INACTIVE'};
 assert(approvedNonEquityPrune(cid,[common,note],[common],[ended]));
 assert(approvedNonEquityPrune(cid,[common,note],[common],[{...ended,productEligibilityReason:'CONFIRMED_LISTING_ENDED:ACQUISITION'}]));
 // Ticker-Wiederverwendung mit SEC-Beleg (apply-exchange-directory.mjs#judgeTickerReuse, ANSS 06.12.2026)
 assert(approvedNonEquityPrune(cid,[common,note],[common],[{...ended,productEligibilityReason:'CONFIRMED_LISTING_ENDED:TICKER_REUSED'}]));
 for(const alteration of [{issuerId:'iss_cik_0000320193'},{cik:'0000320193'},{productEligibility:'ELIGIBLE'},{productEligibilityReason:'CONFIRMED_LISTING_ENDED:OTHER'},{productEligibilityReason:'UNCONFIRMED:LISTING_INACTIVE'},{instrumentId:'vu_00000000000000'}])
  assert(!approvedNonEquityPrune(cid,[common,note],[common],[{...ended,...alteration}]));
 // Ruhende Notierung (Owner 29.11.2026, scripts/market/apply-dormant-listings.mjs): toter Titel und Pfennigwert sind erklaert, sonst nichts
 for(const reason of ['DORMANT_LISTING:FROZEN_CLOSE','DORMANT_LISTING:PENNY_PRICE'])assert(approvedNonEquityPrune(cid,[common,note],[common],[{...ended,productEligibilityReason:reason}]));
 for(const reason of ['DORMANT_LISTING:CARRIED','DORMANT_LISTING:OTHER','DORMANT_LISTING:'])assert(!approvedNonEquityPrune(cid,[common,note],[common],[{...ended,productEligibilityReason:reason}]));
 // Verbleibende Notierung muss unveraendert sein: Neuzugang oder ID-Wechsel bleibt gesperrt, ebenso Abgang ALLER Notierungen
 assert(!approvedNonEquityPrune(cid,[common,note],[common,{symbol:'NEW',instrumentId:'vu_11111111111111'}],[ended]));
 assert(!approvedNonEquityPrune(cid,[common,note],[{...common,instrumentId:'vu_11111111111111'}],[ended]));
 assert(!approvedNonEquityPrune(cid,[common,note],[],[ended]));
});

test('belegte Nachfolge (SUCCEEDED, Nachfolger beim selben Emittenten) erklaert nur den Ersatz, nie Wachstum oder fremde Umbelegung',async()=>{
 const {approvedSuccession}=await import('../universe-regression.mjs');
 const oldL={symbol:'ANY',instrumentId:'vu_aaaaaaaaaaaaaa'},newL={symbol:'DRK',instrumentId:'vu_bbbbbbbbbbbbbb'};
 const reg=[{fromTicker:'ANY',toTicker:'DRK',cik:'0000007789'}];
 const pred={...oldL,issuerId:cid,cik:'0000007789',productEligibility:'EXCLUDED',productEligibilityReason:'CONFIRMED_LISTING_ENDED:SUCCEEDED',securityClass:'EQUITY_COMMON'};
 const succ={...newL,issuerId:cid,cik:'0000007789',productEligibility:'ELIGIBLE',productEligibilityReason:'US_COMMON_EQUITY_ON_PRIMARY_VENUE',securityClass:'EQUITY_COMMON'};
 assert(approvedSuccession(cid,[oldL],[newL],[pred,succ],reg));
 for(const [name,r] of Object.entries({'ohne Register':[],'falsche CIK':[{...reg[0],cik:'0000320193'}],'anderes Ziel':[{...reg[0],toTicker:'XXX'}],'anderer Vorgaenger':[{...reg[0],fromTicker:'ZZZ'}]}))
  assert(!approvedSuccession(cid,[oldL],[newL],[pred,succ],r),name);
 for(const [name,rows] of Object.entries({
  'Nachfolger ohne issuerId':[pred,{...succ,issuerId:null}],'Nachfolger anderer Emittent':[pred,{...succ,issuerId:'iss_cik_0000320193'}],
  'Nachfolger nicht im Produkt':[pred,{...succ,productEligibility:'REVIEW'}],'Vorgaenger anderer Grund':[{...pred,productEligibilityReason:'CONFIRMED_LISTING_ENDED:MASTER_INACTIVE'},succ],
  'Vorgaenger noch zugelassen':[{...pred,productEligibility:'ELIGIBLE'},succ],'Vorgaenger anderer Emittent':[{...pred,issuerId:'iss_cik_0000320193'},succ],'Master fehlt':[]}))
  assert(!approvedSuccession(cid,[oldL],[newL],rows,reg),name);
 assert(!approvedSuccession(cid,[oldL],[newL,{symbol:'EXTRA',instrumentId:'vu_cccccccccccccc'}],[pred,succ],reg),'Wachstum');
 assert(!approvedSuccession(cid,[oldL],[],[pred,succ],reg),'alle weg ist Emittenten-Abgang, kein Ersatz');
 assert(!approvedSuccession(cid,[oldL],[oldL],[pred,succ],reg),'nichts geaendert');
 // Zusammenspiel: SUCCEEDED ist auch als reiner Abgang einer von mehreren Notierungen erklaert
 assert(approvedNonEquityPrune(cid,[common,note],[common],[{...master,securityClass:'EQUITY_COMMON',productEligibilityReason:'CONFIRMED_LISTING_ENDED:SUCCEEDED'}]));
});

test('Veroeffentlichung akzeptiert den belegten Kuerzelwechsel und verweigert ihn ohne Nachfolger im Master',()=>{
 const root=mkdtempSync(join(tmpdir(),'ci-succession-')),old=join(root,'old'),current=join(root,'current');
 const write=(base,path,value)=>{const p=join(base,path);mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,JSON.stringify(value));};
 try{
  const a={symbol:'ANY',instrumentId:'vu_aaaaaaaaaaaaaa'},b={symbol:'DRK',instrumentId:'vu_bbbbbbbbbbbbbb'};
  const oldPath=`snapshots/old/${cid}.json`,newPath=`snapshots/new/${cid}.json`,payload={companyId:cid,news:[],latestFinancials:{state:'UNAVAILABLE'}};
  write(old,'index.json',{generation:'old'});write(old,'manifest.json',{assets:{[oldPath]:{}}});write(old,oldPath,{...payload,listings:[a]});
  write(current,'manifest.json',{generation:'new',eligibility:{[cid]:{}}});write(current,newPath,{...payload,listings:[b]});
  const rows=[{...a,issuerId:cid,cik:'0000007789',productEligibility:'EXCLUDED',productEligibilityReason:'CONFIRMED_LISTING_ENDED:SUCCEEDED'},{...b,issuerId:cid,cik:'0000007789',productEligibility:'ELIGIBLE'}];
  const reg=[{fromTicker:'ANY',toTicker:'DRK',cik:'0000007789'}];
  const result=universeChanges(current,old,{masterRows:rows,successions:reg});
  assert.equal(result.identityRemappings,0);assert.deepEqual(result.approvedSuccessions,[{issuer:cid,removedListings:['ANY'],addedListings:['DRK']}]);
  assert.throws(()=>universeChanges(current,old,{masterRows:[rows[0]],successions:reg}),/UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING/);
  assert.throws(()=>universeChanges(current,old,{masterRows:rows,successions:[]}),/UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('loadSuccessions liest das echte Register (ADR-009): ANY->DRK und fünf weitere, TCBI ausgenommen sobald retirePredecessor:false',async()=>{
 const {loadSuccessions}=await import('../universe-regression.mjs');
 const list=loadSuccessions();
 assert.ok(list.some(e=>e.fromTicker==='ANY'&&e.toTicker==='DRK'&&e.cik==='0001591956'));
 assert.ok(list.every(e=>e.retirePredecessor!==false));
});

test('belegter Zuwachs (Steuerung 05.12.2026): neue Notierung beim selben Emittenten nur mit Master-Zeile und Eintrag im Eignungs-Commit',async()=>{
 const {approvedAddition}=await import('../universe-regression.mjs');
 const own={symbol:'TXCP',instrumentId:'vu_f0d3bce4e8662d'},neu={symbol:'TCBIO',instrumentId:'vu_3ea36736b0ea9a'};
 const tc='iss_cik_0001077428',row={...neu,issuerId:tc,cik:'0001077428',productEligibility:'SEPARATE_CLASS',productEligibilityReason:'CONFIRMED_SEPARATE_CLASS:PREFERRED',securityClass:'PREFERRED'};
 const adm=[{ticker:'TCBIO',to:'SEPARATE_CLASS',from:'EXCLUDED'}];
 assert(approvedAddition(tc,[own],[own,neu],[row],adm));
 assert(approvedAddition(tc,[own],[own,{...neu}],[{...row,productEligibility:'ELIGIBLE'}],[{...adm[0],to:'ELIGIBLE'}]),'ELIGIBLE ebenso');
 for(const [name,a] of Object.entries({'ohne Eignungs-Eintrag':[],'anderes Kuerzel':[{...adm[0],ticker:'XXX'}],'anderes Ziel':[{...adm[0],to:'ELIGIBLE'}]}))
  assert(!approvedAddition(tc,[own],[own,neu],[row],a),name);
 for(const [name,rows] of Object.entries({'Master fehlt':[],'anderer Emittent':[{...row,issuerId:'iss_cik_0000320193'}],'andere CIK':[{...row,cik:'0000320193'}],
  'nicht im Produkt':[{...row,productEligibility:'REVIEW'}],'ausgeschlossen':[{...row,productEligibility:'EXCLUDED'}],'andere ID':[{...row,instrumentId:'vu_11111111111111'}],'doppelt':[row,{...row}]}))
  assert(!approvedAddition(tc,[own],[own,neu],rows,adm),name);
 assert(!approvedAddition(tc,[own],[neu],[row],adm),'Ersatz statt Zuwachs');
 const weg={symbol:'TXCP-OLD',instrumentId:'vu_22222222222222'};
 assert(!approvedAddition(tc,[own,weg],[own,neu],[row],adm),'Zuwachs und Abgang gemischt bleibt gesperrt');
 assert(!approvedAddition(tc,[own],[{...own,instrumentId:'vu_11111111111111'},neu],[row],adm),'bisherige Notierung wechselt die ID');
 assert(!approvedAddition(tc,[],[neu],[row],adm),'neuer Emittent ist keine Umbelegung');
 assert(!approvedAddition(tc,[own],[own],[row],adm),'nichts geaendert');
});

test('Veroeffentlichung akzeptiert den belegten Zuwachs und verweigert ihn ohne Eignungs-Eintrag',()=>{
 const root=mkdtempSync(join(tmpdir(),'ci-addition-')),old=join(root,'old'),current=join(root,'current');
 const write=(base,path,value)=>{const p=join(base,path);mkdirSync(join(p,'..'),{recursive:true});writeFileSync(p,JSON.stringify(value));};
 try{
  const tc='iss_cik_0001077428',a={symbol:'TXCP',instrumentId:'vu_f0d3bce4e8662d'},b={symbol:'TCBIO',instrumentId:'vu_3ea36736b0ea9a'};
  const oldPath=`snapshots/old/${tc}.json`,newPath=`snapshots/new/${tc}.json`,payload={companyId:tc,news:[],latestFinancials:{state:'UNAVAILABLE'}};
  write(old,'index.json',{generation:'old'});write(old,'manifest.json',{assets:{[oldPath]:{}}});write(old,oldPath,{...payload,listings:[a]});
  write(current,'manifest.json',{generation:'new',eligibility:{[tc]:{}}});write(current,newPath,{...payload,listings:[a,b]});
  const rows=[{...a,issuerId:tc,cik:'0001077428',productEligibility:'ELIGIBLE'},{...b,issuerId:tc,cik:'0001077428',productEligibility:'SEPARATE_CLASS'}];
  const adm=[{ticker:'TCBIO',to:'SEPARATE_CLASS',from:'EXCLUDED'}];
  const result=universeChanges(current,old,{masterRows:rows,successions:[],admissions:adm});
  assert.equal(result.identityRemappings,0);assert.deepEqual(result.approvedAdditions,[{issuer:tc,addedListings:['TCBIO']}]);
  assert.throws(()=>universeChanges(current,old,{masterRows:rows,successions:[],admissions:[]}),/UNEXPLAINED_PUBLIC_IDENTITY_REMAPPING/);
 }finally{rmSync(root,{recursive:true,force:true});}
});

test('Aufnahmen seit der Vergleichsgeneration: auch aus frueheren Eignungslaeufen, nie davor, eine Datei mit Fenster (Nacharbeit A)',()=>{
 const root=mkdtempSync(join(tmpdir(),'ci-admissions-')),ledgerPath=join(root,'ledger.json'),recPath=join(root,'rec.json');
 try{
  const rec=(at,changes)=>({generatedAt:at,changes});
  const early=rec('2026-12-01T06:00:00Z',[{ticker:'OLD',from:'EXCLUDED',to:{productEligibility:'ELIGIBLE'}}]);
  const first=rec('2026-12-04T07:29:00Z',[{ticker:'TCBIO',securityId:'ref_TCBIO',from:{productEligibility:'EXCLUDED'},to:{productEligibility:'SEPARATE_CLASS'},rule:'R'},
   {ticker:'GONE',from:'ELIGIBLE',to:'EXCLUDED'},{ticker:'SAME',from:'ELIGIBLE',to:'ELIGIBLE'}]);
  assert.deepEqual(admittedChanges(first).map(a=>[a.ticker,a.to]),[['TCBIO','SEPARATE_CLASS']]);
  let L=recordRun(null,early,{run:'1',now:'2026-12-01T06:00:00Z'});
  L=recordRun(L,first,{run:'2',now:'2026-12-04T07:30:00Z'});
  assert.equal(recordRun(L,first,{run:'2',now:'2026-12-04T07:30:00Z'}).runs.length,2,'ein Lauf steht hoechstens einmal');
  assert.equal(recordRun(L,rec('2026-12-04T09:00:00Z',[]),{run:'3',now:'2026-12-04T09:00:00Z'}).runs.length,2,'ohne Aufnahme kein Eintrag');
  /* der spaetere Lauf hat die Reconciliation neu geschrieben: TCBIO steht nur noch in der Datei */
  writeFileSync(ledgerPath,JSON.stringify(L));
  writeFileSync(recPath,JSON.stringify(rec('2026-12-05T15:48:00Z',[{ticker:'OXLCZ',from:'ELIGIBLE',to:'EXCLUDED'}])));
  const t=(o)=>loadAdmissions({ledger:ledgerPath,reconciliation:recPath,now:'2026-12-06T06:00:00Z',...o}).map(a=>a.ticker).sort();
  assert.deepEqual(t({since:'2026-12-03T00:00:00Z'}),['TCBIO'],'Lauf seit der Vergleichsgeneration zaehlt');
  assert.deepEqual(t({since:'2026-12-04T08:00:00Z'}),[],'Lauf vor der Vergleichsgeneration zaehlt nicht');
  assert.deepEqual(t({since:'2026-11-30T00:00:00Z'}),['OLD','TCBIO']);
  assert.deepEqual(t({}),[],'ohne Vergleichsdatum nur die heutige Reconciliation (fail closed)');
  /* Fenster: auch bei sehr altem Vergleichsdatum zaehlen nur Laeufe der letzten windowDays */
  const late=new Date(Date.parse('2026-12-01T06:00:00Z')+(WINDOW_DAYS+1)*86400000).toISOString();
  assert.deepEqual(t({since:'2026-01-01T00:00:00Z',now:late}),['TCBIO'],'Lauf ausserhalb des Fensters zaehlt nicht');
  /* Wachstum: aeltere Laeufe fasst der Erzeuger zusammen, nichts geht verloren, und sie zaehlen nie als Beleg */
  const C=recordRun(L,rec(late,[{ticker:'NEU',from:'REVIEW',to:'ELIGIBLE'}]),{run:'9',now:late});
  assert.deepEqual(C.runs.map(r=>r.sourceRun),['2','9']);
  assert.equal(C.compacted.runs,1);assert.deepEqual(C.compacted.admissions.map(a=>a.ticker),['OLD']);
  const D=recordRun(C,rec(late,[]),{run:'10',now:new Date(Date.parse(late)+(WINDOW_DAYS+1)*86400000).toISOString()});
  assert.equal(D.runs.length,0);assert.equal(D.compacted.runs,3);assert.deepEqual(D.compacted.admissions.map(a=>a.ticker),['NEU','OLD','TCBIO']);
  writeFileSync(ledgerPath,JSON.stringify(D));
  assert.deepEqual(t({since:'2026-01-01T00:00:00Z',now:D.compacted.to}),[],'zusammengefasste Laeufe zaehlen nie');
  writeFileSync(ledgerPath,JSON.stringify({...L,schema:'anders'}));
  assert.deepEqual(t({since:'2026-12-03T00:00:00Z'}),[],'fremdes Schema zaehlt nicht');
 }finally{rmSync(root,{recursive:true,force:true});}
});
