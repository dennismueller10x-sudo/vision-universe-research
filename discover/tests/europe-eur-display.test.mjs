/* Europa in Euro (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen. Dollar würde ich nur bei us
   Aktien verwenden“; „Falls jemand den us Dollar Schalter betätigt bei den Euro Aktien dann bleibt halt einfach Euro stehen.“).
   Prüft den zentralen FX-Layer (Notierungseinheit, Kurs je Tag, Region vor Vorliebe) und die Europa-Aktienseite darauf. */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const Fx=require('../../quant/engines/fx/index.js');
const Product=require('../engines/europe-product.js');
const Core=require('../../core/europe-market-data.js');

/* Synthetische EZB-Reihen: 1 EUR = x CHF / x GBP / x USD, je Tag verschieden, damit „Kurs des Tages“ prüfbar ist. */
const days=Array.from({length:60},(_,n)=>new Date(Date.UTC(2026,7,1+n*2)).toISOString().slice(0,10));
function layer(pref){
  const store=Fx.Rates.createStore();
  store.ingest('EUR','CHF',days.map((d,n)=>[d,0.90+n*0.001]),Fx.Providers.ingestMeta('ecb',{frequency:'DAILY'}));
  store.ingest('EUR','GBP',days.map((d,n)=>[d,0.85+n*0.001]),Fx.Providers.ingestMeta('ecb',{frequency:'DAILY'}));
  store.ingest('EUR','USD',days.map((d,n)=>[d,1.10+n*0.001]),Fx.Providers.ingestMeta('ecb',{frequency:'DAILY'}));
  const store2={getItem:()=>null,setItem:()=>{},removeItem:()=>{}};
  const L=Fx.Contract.createLayer({store,storage:store2});
  if(pref)L.setDisplayCurrency(pref);
  return L;
}

test('Registry: GBX ist Pence (Teiler 100), Groß-/Kleinschreibung zählt, Europa zeigt immer Euro',()=>{
  const R=Fx.Registry;
  assert.deepEqual(R.quoteUnit('GBX'),{unit:'GBX',currency:'GBP',divisor:100});
  assert.deepEqual(R.quoteUnit('GBp'),{unit:'GBX',currency:'GBP',divisor:100});
  assert.deepEqual(R.quoteUnit('GBP'),{unit:'GBP',currency:'GBP',divisor:1});
  assert.deepEqual(R.quoteUnit('CHF'),{unit:'CHF',currency:'CHF',divisor:1});
  assert.equal(R.quoteUnit(''),null);
  assert.equal(R.displayCurrencyForRegion('EUROPE','USD'),'EUR');
  assert.equal(R.displayCurrencyForRegion('EUROPE','EUR'),'EUR');
  assert.equal(R.displayCurrencyForRegion('US','USD'),'USD');
  assert.equal(R.displayCurrencyForRegion(undefined,'EUR'),'EUR');
});

test('Engine: CHF-Reihe Punkt für Punkt mit dem Kurs ihres Tages, nicht mit dem heutigen',()=>{
  const L=layer(),pts=[[days[0],90],[days[10],90],[days[20],90]];
  const r=L.engine.convertListingSeries(pts,'CHF','EUR');
  assert.equal(r.available,true);assert.equal(r.fxMethod,'DAILY_AT_DATE');assert.equal(r.quoteUnit,'CHF');assert.equal(r.displayCurrency,'EUR');
  [0,10,20].forEach((n,i)=>assert.ok(Math.abs(r.points[i][1]-90/(0.90+n*0.001))<1e-9));
  assert.notEqual(r.points[0][1],r.points[2][1],'gleicher CHF-Kurs, anderer Wechselkurs -> anderer Euro-Wert');
  assert.equal(r.lastRate.asOf,days[20]);
});

test('Engine: GBX wird erst durch 100 geteilt, dann von GBP in EUR umgerechnet',()=>{
  const r=layer().engine.convertListingSeries([[days[5],1234]],'GBX','EUR');
  assert.equal(r.available,true);assert.equal(r.divisor,100);assert.equal(r.nativeCurrency,'GBP');
  assert.ok(Math.abs(r.points[0][1]-12.34/(0.85+5*0.001))<1e-9);
});

test('Engine: Euro-Reihe geht unverändert durch; fehlt ein Tageskurs, gilt die Reihe als nicht umgerechnet',()=>{
  const L=layer(),pts=[[days[1],101.25],[days[2],99.5]];
  const same=L.engine.convertListingSeries(pts,'EUR','EUR');
  assert.equal(same.fxMethod,'IDENTITY');assert.deepEqual(same.points,pts);
  const alt=L.engine.convertListingSeries([['1990-01-02',10],[days[1],10]],'CHF','EUR');
  assert.equal(alt.available,false);assert.equal(alt.reason,'incompleteConversion');
  assert.equal(L.engine.convertListingSeries([[days[1],10]],'SEK','EUR').available,false,'ohne SEK-Reihe keine Umrechnung');
});

test('Schalter: mit Dollar gewählt bleibt Europa in Euro; US folgt der Wahl',()=>{
  const L=layer('USD'),pts=[[days[3],50]];
  assert.equal(L.preference.get(),'USD');
  const eu=L.regionSeries(pts,'CHF','EUROPE');
  assert.equal(eu.displayCurrency,'EUR');assert.ok(Math.abs(eu.points[0][1]-50/(0.90+3*0.001))<1e-9);
  assert.equal(L.regionSeries([[days[3],80]],'EUR','EUROPE').points[0][1],80,'Euro-Aktie bleibt Euro, auch im Dollar-Modus');
  const us=L.regionSeries([[days[3],100]],'USD','US');
  assert.equal(us.displayCurrency,'USD');assert.equal(us.points[0][1],100);
});

/* Europa-Aktienseite: dieselbe synthetische Aktie einmal in EUR (unverändert) und einmal in CHF (in Euro angezeigt). */
const id='fixture_EUTEST_XSWX',listingId='fixture_listing_EUTEST_XSWX',now='2026-10-08T12:00:00Z';
const rights={display:true,commercial:true,evidenceRef:'SYNTHETIC_TEST_RIGHTS_ONLY',dataPaths:['IDENTITY','RAW_EOD']};
const sha=v=>createHash('sha256').update(v).digest('hex');
function setup(currency,fx){
  const points=Array.from({length:30},(_,n)=>[new Date(Date.UTC(2026,9,6-(29-n)*2)).toISOString().slice(0,10),100+n/10]);
  const companyId='fixture_issuer_europe',isin='CH0038863350',providerSymbol='EUTEST.SW',mic='XETR';
  const dimensions={securityId:id,listingId,companyId,isin,providerSymbol,mic,currency};
  const identityAdmission={...dimensions,version:'europe-discover-identity-2.0.0',status:'UNIVERSE_IDENTITY_READY',assetType:'EQUITY',issuerBinding:'SECURITY_SCOPED_OFFICIAL_ISSUER',
    securityKey:'ISIN:'+isin,active:true,localListingPlausible:true,issuerCountry:'CH',duplicateResolved:true,evidenceRefs:[{verified:true,sha256:sha('synthetic official identity')}]};
  const proof={...dimensions,version:'europe-discover-close-chart-1',evidenceRef:{verified:true,sha256:sha('synthetic close proof')},pointsSha256:sha(JSON.stringify(points)),
    sourceInputSha256:sha('i'),immutableExclusionsSha256:sha('e'),evaluatedAt:now,observationCount:points.length,firstDate:points[0][0],lastDate:points.at(-1)[0],sessionLag:1,
    calendarSource:'SYNTHETIC',calendarSourceSha256:sha('c'),calendarProof:{evaluatedAt:now,verified:true,mic,sourceSha256:sha('c'),coverageFrom:'2026-01-01',coverageTo:'2026-12-31',
      expectedLastCompletedSession:'2026-10-07',nextScheduledSession:{date:'2026-10-08',close:'2026-10-08T15:30:00Z'}},priceBasis:'RAW_UNADJUSTED',quoteUnit:currency,
    quoteBasis:{...dimensions,quoteUnit:currency,kind:'PROVIDER_EXPLICIT_QUOTE_CURRENCY',sourceSha256:sha('q'),providerCurrencyObservationSha256:sha('o'),contractSchemaSha256:sha('s')},
    criticalIssues:[],reasonCodes:[],chartStatus:'CHART_LIMITED',segments:[points]};
  const catalog={securities:[{region:'EUROPE',securityId:id,companyId,isin,ticker:'EUTEST',name:'Synthetic Swiss Equity',instrumentId:'fixture_instrument',aliases:['EUTEST.SW'],
    acceptance:'DISCOVER_ONLY',primaryListingId:listingId,identityAdmission,listings:[{listingId,providerSymbol,mic,currency,country:'CH',ticker:'EUTEST',identityAdmission,discoverChart:proof,
      latest:{status:'DELAYED',date:proof.lastDate},adjustment:{status:'ADJUSTMENT_INVALID'},priceQuality:{status:'INVALID',volumeValid:false}}]}]};
  const storage={getItem:()=>null,setItem:()=>{}};
  const client=Core.create({usClient:{},catalog,rights,audience:'public',now,loadSeries:async r=>({...r,currency,points,provenance:{evidenceRef:'SYNTHETIC'}})});
  return {points,product:Product.create({client,watchlist:Core.createWatchlist({storage,catalog}),securityRefs:[id],audience:'public',now,fx})};
}
const fxFor=L=>({series:async(points,quote)=>L.regionSeries(points,quote,'EUROPE')});

test('Aktienseite: CHF-Aktie steht in Euro (Kurs, Chart, Jahreshoch, Karte, lange Reihe) und nennt die Börsenwährung',async()=>{
  const L=layer('USD'),s=setup('CHF',fxFor(L)),d=(await s.product.detail(id)).data;
  const expected=L.engine.convertListingSeries(s.points,'CHF','EUR').points;
  assert.equal(d.currency,'EUR');assert.equal(d.originalCurrency,'CHF');
  assert.deepEqual(d.priceSeries.points,expected);
  assert.equal(d.price.value,expected.at(-1)[1]);
  assert.equal(d.rawValues.high52w===null||d.rawValues.high52w<=Math.max(...expected.map(p=>p[1])),true);
  assert.match(d.basisLabel,/umgerechnet aus CHF/);
  assert.deepEqual(d.nativeClose,{date:s.points.at(-1)[0],value:s.points.at(-1)[1],currency:'CHF'});
  const card=(await s.product.browse({offset:0,limit:8})).data.cards[0];
  assert.equal(card.currency,'EUR');assert.equal(card.originalCurrency,'CHF');assert.deepEqual(card.priceSeries.points,expected);
  const series=(await s.product.series({region:'EUROPE',securityId:id})).data;
  assert.equal(series.currency,'EUR');assert.equal(series.originalCurrency,'CHF');assert.deepEqual(series.points,expected);
});

test('Aktienseite: Euro-Aktie mit und ohne FX-Layer byte-gleich; ohne Kurse bleibt CHF stehen',async()=>{
  const plain=(await setup('EUR',null).product.detail(id)).data,withFx=(await setup('EUR',fxFor(layer('USD'))).product.detail(id)).data;
  assert.equal(JSON.stringify(withFx),JSON.stringify(plain));
  const empty=Fx.Contract.createLayer({store:Fx.Rates.createStore(),storage:{getItem:()=>null,setItem:()=>{}}});
  const native=(await setup('CHF',fxFor(empty)).product.detail(id)).data;
  assert.equal(native.currency,'CHF');assert.equal(native.originalCurrency,undefined);
});
