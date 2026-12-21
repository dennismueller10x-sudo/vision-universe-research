import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const E=require('../engines/europe-detail.js');
const Klartext=require('../engines/klartext.js');

/* Tagesschlussreihe: jeder Werktag ein Jahr lang, Kurs steigt linear von 100 auf 120; eine Lücke im Juni. */
function series({from='2025-12-18',to='2026-12-18',gap=['2026-06-01','2026-06-20'],start=100,end=120}={}){
  const out=[],a=Date.parse(from),b=Date.parse(to);
  for(let t=a;t<=b;t+=86400000){const d=new Date(t),day=d.getUTCDay(),iso=d.toISOString().slice(0,10);
    if(day===0||day===6||(gap&&iso>=gap[0]&&iso<=gap[1]))continue;out.push([iso,+(start+(end-start)*(t-a)/(b-a)).toFixed(4)]);}
  return out;
}

test('ED1 Kennzahlen in US-Form aus der Europa-Schlussreihe (Stichtag, 7-Tage-Toleranz, Jahresspanne)',()=>{
  const p=series(),r=E.metricsFromCloses(p),last=p.at(-1)[1];
  assert.equal(r.asOf,'2026-12-18');
  const at=d=>p.find(x=>x[0]===d)[1];
  assert.equal(r.metrics.return12M,+(last/at('2025-12-18')-1).toFixed(6));
  assert.equal(r.metrics.return1M,+(last/at('2026-11-18')-1).toFixed(6));
  assert.equal(r.metrics.distanceTo52wHigh,0);
  assert.ok(r.metrics.distanceTo52wLow>0.19&&r.metrics.distanceTo52wLow<0.21);
  for(const k of ['return1M','return3M','return6M','return12M','distanceTo52wHigh','distanceTo52wLow'])assert.equal(r.metricStatus[k],'CALCULATED',k);
});

test('ED2 Lücke am Stichtag: nächster echter Schluss innerhalb von 7 Tagen, sonst leer (nichts wird aufgefüllt)',()=>{
  // 6 Monate vor dem 18.12. ist der 18.06.: Lücke bis 20.06. -> 22.06. (Montag, 4 Tage) zählt.
  const p=series(),r=E.metricsFromCloses(p);
  assert.equal(r.metrics.return6M,+(p.at(-1)[1]/p.find(x=>x[0]==='2026-06-22')[1]-1).toFixed(6));
  // Lücke vom 01.06. bis 05.07.: 18.06. hat keinen Schluss in 7 Tagen -> leer.
  const wide=E.metricsFromCloses(series({gap:['2026-06-01','2026-07-05']}));
  assert.equal(wide.metrics.return6M,null);
  assert.equal(wide.metricStatus.return6M,'INSUFFICIENT_HISTORY');
  // Kürzer als ein Jahr: keine 12-Monats-Rendite und keine Jahresspanne.
  const short=E.metricsFromCloses(series({from:'2026-06-01',gap:null}));
  assert.equal(short.metrics.return12M,null);
  assert.equal(short.metrics.distanceTo52wHigh,null);
});

test('ED3 enrich trägt Klartext, Zeitachse, Jahresspanne, Pfad und Indizes aus denselben Engines wie US',()=>{
  const p=series(),stock={securityId:'ref_X_DE_XETR',symbol:'X.DE',companyName:'X AG',region:'EUROPE',priceBasis:'RAW_UNADJUSTED',metrics:{leadershipScore:null},fundamentals:{available:false}};
  const d=E.enrich(stock,{points:p,indexes:[{index:'SDAX',asOf:'2026-10-08'},{index:'DAX',asOf:'2026-10-08'},{index:'DAX'}]});
  assert.notEqual(d,stock);assert.equal(stock.zeitachse,undefined,'Eingabe bleibt unverändert');
  assert.deepEqual(d.zeitachse,Klartext.zeitachse(d));
  assert.deepEqual(d.jahresspanne,Klartext.jahresspanne(d));
  assert.deepEqual(d.plain,Klartext.karte(d,{}));
  assert.ok(d.plain.story,'Klartext-Aussage vorhanden');
  assert.deepEqual(d.performancePath.map(x=>x.label),['12M','6M','3M','1M','heute']);
  assert.equal(d.high52w.engineVersion,'high52w-1.0.0');
  assert.equal(d.signals.new52WeekHigh,true);
  assert.deepEqual(d.indexMemberships.map(x=>x.shortLabel),['DAX','SDAX'],'Leitindex zuerst, keine Doppelten');
  assert.ok(d.indexMemberships.every(x=>x.weight===null),'Katalog führt kein Gewicht: nichts erfunden');
  assert.equal(d.performanceAcrossGaps,true);
  assert.equal(d.europeDetailVersion,E.VERSION);
  assert.equal(d.metrics.leadershipScore,null,'keine Quant-Kennzahl erfunden');
});

test('ED4 Fundamentaldaten je Aktie nur aus der passenden Datei (US-Form), fehlend = Abschnitte fallen weg',()=>{
  const nvda=JSON.parse(readFileSync(new URL('../data/stocks/US_REAL/NVDA.json',import.meta.url),'utf8'));
  const doc={securityId:'ref_X_DE_XETR',fundamentals:nvda.fundamentals,hook:nvda.hook,geschaeftszahlen:nvda.geschaeftszahlen,was:'Versicherer'};
  const base={securityId:'ref_X_DE_XETR',symbol:'X.DE',region:'EUROPE'};
  const d=E.enrich(base,{points:series(),fundamentalsDoc:doc});
  assert.equal(d.fundamentals,nvda.fundamentals);assert.equal(d.hook,nvda.hook);assert.equal(d.was,'Versicherer');
  assert.equal(E.fundamentalsFrom({...doc,securityId:'ref_OTHER'},'ref_X_DE_XETR'),null,'fremde Datei wird verworfen');
  assert.equal(E.fundamentalsFrom(null,'ref_X_DE_XETR'),null);
  assert.equal(E.enrich(base,{points:series()}).hook,undefined);
});

test('ED5 Europa-Seite: Titelseite wie US, keine grauen Platzhalter, Kopf C04 in Euro',()=>{
  const ov=readFileSync(new URL('../ui/overview.js',import.meta.url),'utf8');
  assert.match(ov,/if \(\(d\.region !== "EUROPE" \|\| d\.europeDetailVersion\) && D\.Reihen && D\.ReihenUI\) return renderTitel/);
  assert.match(ov,/d\.region === "EUROPE" && !text && !chips && !d\.sector\) return ""/);
  const eu=readFileSync(new URL('../ui/europe.js',import.meta.url),'utf8');
  assert.match(eu,/if\(profi\)\{profi\.append\(states,basis\);\}/,'Quant-/Technik-Hinweise und Basiszahlen stehen in „Alle Kennzahlen“');
  assert.match(eu,/\/discover\/data\/europe\/fundamentals\//);
  const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
  assert.ok(html.indexOf('/discover/engines/europe-detail.js')>html.indexOf('/discover/engines/high52w.js'),'nach high52w.js geladen');
  assert.ok(html.indexOf('/discover/engines/europe-detail.js')>html.indexOf('/discover/engines/klartext.js'));
});

test('ED6 ungeklärter Sprung über eine Lücke (> 25 %): Renditen über die Lücke und Jahresspanne bleiben leer',()=>{
  const p=series().map(([d,v])=>[d,d>'2026-06-20'?v*2:v]);
  assert.deepEqual(E.gapJumps(p),['2026-06-22']);
  const r=E.metricsFromCloses(p);
  assert.equal(r.metrics.return12M,null);assert.equal(r.metricStatus.return12M,'UNEXPLAINED_GAP_JUMP');
  assert.equal(r.metrics.distanceTo52wHigh,null);
  assert.ok(typeof r.metrics.return1M==='number','Rendite nach der Lücke bleibt');
  assert.deepEqual(E.gapJumps(series()),[],'gewöhnliche Lücke ohne Sprung');
  const detail=readFileSync(new URL('../ui/detail.js',import.meta.url),'utf8');
  assert.match(detail,/state\.detail\.performanceAcrossGaps === true && !!D\.EuropeDetail && D\.EuropeDetail\.gapJumps\(sel\.points\)\.length === 0/);
});

test('ED7 ergänzte Schlusskurse (provenance.fill): Anzahl nur für Tage in der Reihe, Fußnote ohne Quellennamen',()=>{
  const p=series();
  const f=E.closeFill({fill:{closeOnly:true,dates:[p[3][0],p[4][0],'1999-01-04']}},p);
  assert.deepEqual(f,{closeOnly:true,count:2,dates:[p[3][0],p[4][0]]});
  assert.equal(E.closeFill({fill:{closeOnly:false,dates:[p[3][0]]}},p),null);
  assert.equal(E.closeFill(null,p),null);
  const s=E.enrich({securityId:'ref_X',region:'EUROPE',priceSeries:{points:p}},{points:p,provenance:{fill:{closeOnly:true,dates:[p[3][0]]}}});
  assert.equal(s.closeFill.count,1);
  assert.equal(E.enrich(s,{}).closeFill.count,1,'zweites enrich (Geschäftszahlen) behält die Kennzeichnung');
  const page=readFileSync(new URL('../detail.js',import.meta.url),'utf8');
  assert.doesNotMatch(page,/es wird nichts aufgefüllt/);
  assert.match(page,/europeFillNote\(detail\.closeFill, detail\.priceBasis\)/);
  assert.match(page,/die ganze Kursreihe stammt deshalb aus einer zweiten Quelle, nur mit Schlusskursen, ohne Hoch und Tief/,"zweiter Preisweg: ganze Reihe aus der zweiten Quelle, ohne Quellennamen");
  assert.match(page,/ohne Hoch und Tief/);
  assert.doesNotMatch(page,/Fiscal/);
});

test('ED8 Bewertung zum aktuellen Schluss: KGV, KUV, Börsenwert und Stufe neu, nur bei späterem Schluss in gleicher Währung',()=>{
  const fund={valuation:{available:true,price:100,marketCap:{value:1e9,shares:1e7},ps:{value:2},fcfYield:{value:0.05},pe:{value:20,eps:5},relative:{peMedian:16,stufe:'mittel',peVsMedian:1.25}}};
  const r=E.repriceValuation(fund,{value:100,date:'2026-12-18',currency:'EUR'},{value:130,date:'2026-12-21',currency:'EUR'}).valuation;
  assert.equal(r.pe.value,26);assert.ok(Math.abs(r.ps.value-2.6)<1e-9);assert.equal(r.marketCap.value,1.3e9);
  assert.ok(Math.abs(r.fcfYield.value-0.05/1.3)<1e-12);assert.equal(r.relative.stufe,'hoch');assert.equal(r.relative.peMedian,16,'Europa-Median bleibt');
  assert.equal(fund.valuation.pe.value,20,'Eingabe unverändert');
  assert.equal(E.repriceValuation(fund,{value:100,date:'2026-12-18'},{value:130,date:'2026-12-18'}),fund,'gleicher Tag: unverändert');
  assert.equal(E.repriceValuation(fund,{value:100,date:'2026-12-18',currency:'EUR'},{value:130,date:'2026-12-21',currency:'CHF'}),fund,'andere Währung: unverändert');
  /* London (20.12.2026): Börsenwert in GBP, Schluss in GBX (Pence); Bericht in USD, KGV mit Wechselkurs. Nur das Verhältnis zählt. */
  const lon={valuation:{available:true,price:136.52,marketCap:{value:136.52*1.55e9,shares:1.55e9,currency:'GBP'},pe:{value:25,eps:136.52/25},fx:{from:'USD',to:'GBP',rate:0.75}}};
  const l=E.repriceValuation(lon,{value:13652,date:'2026-12-18',currency:'GBX'},{value:14000,date:'2026-12-21',currency:'GBX'}).valuation;
  assert.ok(Math.abs(l.marketCap.value-140*1.55e9)<2,'Aktien × 140 GBP, nicht × 14 000 Pence');
  assert.ok(Math.abs(l.pe.value-25*14000/13652)<1e-9);
});

test('ED9 „Ebenfalls im <Index>“: Logo über logoKey der Karte, ohne logoKey Kürzel-Kachel ohne Logoabruf',()=>{
  const ui=readFileSync(new URL('../ui/europe.js',import.meta.url),'utf8');
  assert.match(ui,/U\.logo\(c\.logoKey\|\|c\.symbol,\{logo:Boolean\(c\.logoKey\)\}\)/);
  const product=readFileSync(new URL('../engines/europe-product.js',import.meta.url),'utf8');
  assert.match(product,/logoKey:data\.logoKey/,'Karten aus browse() tragen logoKey');
});
