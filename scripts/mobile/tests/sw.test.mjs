import {test} from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const SAT=Date.UTC(2026,10,21,12,0,0), WED_OPEN=Date.UTC(2026,10,18,15,0,0), WED_NIGHT=Date.UTC(2026,10,19,2,0,0);
const source=readFileSync(new URL('../../../sw.js',import.meta.url),'utf8');
function runtime(start){
 const handlers={}, stores=new Map();const networkOptions=[];let now=start||SAT,online=true,calls=0,version='v1';const statuses=[],waits=[],requests=[];
 let kill=false;const network=async(request,options)=>{if(request==='/sw-kill.json')return new Response(JSON.stringify({kill}));networkOptions.push(options);requests.push(request);calls++;if(!online)throw Error('offline');const status=statuses.length?statuses.shift():200;if(status===0)throw Error('netz');return new Response(version,{status,headers:{'cache-control':'public,max-age=600'}});};
 const key=r=>typeof r==='string'?new URL(r,'https://example.test').href:r.url;
 const caches={open:async name=>{if(!stores.has(name))stores.set(name,new Map());const m=stores.get(name);return {match:async r=>m.get(key(r))?.clone(),put:async(r,v)=>m.set(key(r),v.clone()),delete:async r=>m.delete(key(r)),keys:async()=>[...m.keys()].map(url=>({url})),addAll:async paths=>{for(const p of paths)m.set(key(p),await network());}};},keys:async()=>[...stores.keys()],delete:async n=>stores.delete(n),match:async r=>{for(const m of stores.values())if(m.has(key(r)))return m.get(key(r)).clone();}};
 const self={registration:{unregister:async()=>{self.unregistered=true;}},location:{origin:'https://example.test'},navigator:{get onLine(){return online;}},clients:{claim:async()=>{}},skipWaiting:async()=>{},addEventListener:(n,fn)=>handlers[n]=fn};
 class Clock extends Date{static now(){return now;}}
 vm.runInNewContext(source,{self,caches,fetch:network,URL,Response,Headers,Date:Clock,setTimeout:(fn,ms)=>{waits.push(ms);Promise.resolve().then(fn);return 0;}});
 async function event(name,request){let response;const waits=[];handlers[name]({request,respondWith:r=>response=r,waitUntil:p=>waits.push(p)});return {response:response?await response:undefined,done:()=>Promise.all(waits)};}
 return {self,event,stores,networkOptions,statuses,waits,requests,get calls(){return calls;},advance:n=>now+=n,offline:()=>online=false,version:v=>version=v,setKill:v=>kill=v};
}
const req=(path,extra={})=>({url:'https://example.test'+path,method:'GET',mode:'cors',cache:'default',...extra});
test('SW revalidates public assets, expires data, excludes account and preserves offline fallback',async()=>{
 const r=runtime();await (await r.event('install')).done();
 let e=await r.event('fetch',req('/assets/test.js?v=fixture'));assert.equal(await e.response.text(),'v1');await e.done();
 r.version('v2');e=await r.event('fetch',req('/assets/test.js?v=fixture'));assert.equal(await e.response.text(),'v1');await e.done();
 e=await r.event('fetch',req('/assets/test.js?v=fixture'));assert.equal(await e.response.text(),'v2');await e.done();
 e=await r.event('fetch',req('/quant/data/test.json'));await e.done();assert.equal(r.networkOptions.at(-1).cache,'no-cache');const calls=r.calls;
 r.version('v3');e=await r.event('fetch',req('/quant/data/test.json'));assert.equal(await e.response.text(),'v2');assert.equal(r.calls,calls);
 e=await r.event('fetch',req('/quant/data/test.json',{cache:'no-cache'}));assert.equal(await e.response.text(),'v3');await e.done();
 for(const path of ['/konto/profile.json','/v1/me','/assets/a.js?token=secret'])assert.equal((await r.event('fetch',req(path))).response,undefined);
 // Unversioniertes JS/CSS: nur durchgereicht (einmaliger Neuversuch bei 502/503/504), nie gespeichert.
 for(const path of ['/assets/unversioned.js','/assets/unversioned.css']){e=await r.event('fetch',req(path));assert.equal(await e.response.text(),'v3');assert(!r.stores.get('vu-shell-e5-v2').has('https://example.test'+path),path);}
 r.stores.set('unrelated-app',new Map());r.stores.set('vu-shell-v1',new Map());await (await r.event('activate')).done();assert(r.stores.has('unrelated-app'));assert(!r.stores.has('vu-shell-v1'));
 r.advance(30001);r.offline();await assert.rejects(r.event('fetch',req('/quant/data/test.json')),/offline/);
 e=await r.event('fetch',req('/other-page/',{mode:'navigate'}));assert.equal(await e.response.text(),'v1');await e.done();
});

test('SW cache bound preserves the offline shell and refuses no-store requests',async()=>{
 const r=runtime();await (await r.event('install')).done();
 for(let i=0;i<165;i++)await (await r.event('fetch',req('/discover/logos/'+i+'.png'))).done();
 const assets=r.stores.get('vu-shell-e5-v2');assert.equal(assets.size,160);assert(assets.has('https://example.test/offline.html'));
 assert.equal((await r.event('fetch',req('/quant/data/test.json',{cache:'no-store'}))).response,undefined);
});

test('open market: public data never from cache and never stored (no stale live price)',async()=>{
 const r=runtime(WED_OPEN);await (await r.event('install')).done();
 let e=await r.event('fetch',req('/quant/data/market/intraday/index.json'));assert.equal(await e.response.text(),'v1');await e.done();
 assert.equal(r.stores.get('vu-shell-e5-v2-data')?.size||0,0);
 r.version('v2');e=await r.event('fetch',req('/quant/data/market/intraday/index.json'));assert.equal(await e.response.text(),'v2');
 assert.equal(r.networkOptions.at(-1).cache,'no-cache');
 r.advance(1000);r.version('v3');e=await r.event('fetch',req('/technical/data/index-v1.json'));assert.equal(await e.response.text(),'v3');
});

test('closed market: fresh 2 min from cache, 2-30 min stale-while-revalidate, then network',async()=>{
 const r=runtime(WED_NIGHT);await (await r.event('install')).done();
 let e=await r.event('fetch',req('/quant/data/test.json'));await e.done();const c0=r.calls;
 r.version('v2');r.advance(60000);e=await r.event('fetch',req('/quant/data/test.json'));assert.equal(await e.response.text(),'v1');assert.equal(r.calls,c0);
 r.advance(300000);e=await r.event('fetch',req('/quant/data/test.json'));assert.equal(await e.response.text(),'v1');await e.done();assert.equal(r.calls,c0+1);
 e=await r.event('fetch',req('/quant/data/test.json',{cache:'no-cache'}));assert.equal(await e.response.text(),'v2');await e.done();
 r.version('v3');r.advance(1900000);e=await r.event('fetch',req('/quant/data/test.json'));assert.equal(await e.response.text(),'v3');
});

test('content-hash assets are cache-first and never refetched',async()=>{
 const r=runtime();await (await r.event('install')).done();
 let e=await r.event('fetch',req('/assets/app.js?v=0123456789abcdef'));await e.done();const c=r.calls;
 r.version('v2');e=await r.event('fetch',req('/assets/app.js?v=0123456789abcdef'));assert.equal(await e.response.text(),'v1');await e.done();assert.equal(r.calls,c);
});

test('account, login, payment, gate, api, authorized and credentialed requests are never intercepted',async()=>{
 const r=runtime();await (await r.event('install')).done();
 for(const p of ['/konto/assets/a.png','/mein-dashboard/app.js?v=0123456789abcdef','/v1/me','/api/history.json','/checkout/x.js?v=0123456789abcdef','/stripe/x.png','/assets/login.js?v=0123456789abcdef','/assets/protected/x.png','/company-intelligence/data/x.json','/quant/data/protected/x.json','/assets/gate.js?v=0123456789abcdef'])assert.equal((await r.event('fetch',req(p))).response,undefined,p);
 assert.equal((await r.event('fetch',req('/assets/a.png',{headers:new Headers({authorization:'Bearer x'})}))).response,undefined);
 assert.equal((await r.event('fetch',req('/quant/data/a.json',{credentials:'include'}))).response,undefined);
 assert.equal(r.stores.get('vu-shell-e5-v2')?.has('https://example.test/konto/assets/a.png')||false,false);
});

test('kill switch file wipes vu-shell caches, unregisters and passes everything through',async()=>{
 const r=runtime();await (await r.event('install')).done();
 let e=await r.event('fetch',req('/assets/test.js?v=fixture'));await e.done();assert(r.stores.get('vu-shell-e5-v2').size>1);
 r.setKill(true);e=await r.event('activate');await e.done();
 assert(!r.stores.has('vu-shell-e5-v2'));assert(r.self.unregistered);
 assert.equal((await r.event('fetch',req('/assets/test.js?v=fixture'))).response,undefined);
});

test('kill switch off keeps caching; version bump removes older vu-shell caches',async()=>{
 const r=runtime();await (await r.event('install')).done();r.setKill(false);
 r.stores.set('vu-shell-e5-v1',new Map());r.stores.set('vu-shell-e5-v1-data',new Map());await (await r.event('activate')).done();
 assert(!r.stores.has('vu-shell-e5-v1')&&!r.stores.has('vu-shell-e5-v1-data')&&r.stores.has('vu-shell-e5-v2'));assert(!r.self.unregistered);
});

/* Kurzlebige 502/503/504 vom Rand (Befund 07.12.2026): genau ein Neuversuch nach 1,5 s, nie gespeichert. */
test('5xx: Daten, Assets, Navigation und /__research/content werden bei 502/503/504 einmal nach 1,5 s neu geholt',async()=>{
 for(const [path,extra] of [['/quant/data/a.json'],['/assets/b.js?v=0123456789abcdef'],['/discover/',{mode:'navigate'}],['/__research/content/supertrader/index.html'],['/core/identity.js']]){
  for(const code of [502,503,504]){
   const r=runtime();await (await r.event('install')).done();const c0=r.calls;r.statuses.push(code,200);
   const e=await r.event('fetch',req(path,extra));assert.equal(e.response.status,200,path+' '+code);assert.equal(r.calls-c0,2,path);assert.deepEqual(r.waits,[1500]);await e.done();
  }
 }
});
test('5xx: dauerhafter 503 -> genau ein Neuversuch, Antwort bleibt 503 und wird nie gespeichert; 4xx und 500 nie wiederholt',async()=>{
 const r=runtime(WED_NIGHT);await (await r.event('install')).done();const c0=r.calls;r.statuses.push(503,503);
 let e=await r.event('fetch',req('/quant/data/x.json'));assert.equal(e.response.status,503);await e.done();assert.equal(r.calls-c0,2);
 assert(!(r.stores.get('vu-shell-e5-v2-data')?.has('https://example.test/quant/data/x.json')));
 for(const code of [404,401,403,500]){const s=runtime();await (await s.event('install')).done();const c=s.calls;s.statuses.push(code,200);
  e=await s.event('fetch',req('/assets/c.png'));assert.equal(e.response.status,code);assert.equal(s.calls-c,1,String(code));assert.deepEqual(s.waits,[]);await e.done();}
 // Netzfehler beim Neuversuch: die erste Antwort bleibt (keine Offline-Seite fuer einen erreichbaren Rand).
 const n=runtime();await (await n.event('install')).done();n.statuses.push(503,0);e=await n.event('fetch',req('/discover/',{mode:'navigate'}));assert.equal(e.response.status,503);
});
test('5xx: offener Markt bleibt ohne Cache; EXCLUDE, Anmeldung, Live-Parameter und no-store bleiben unberuehrt',async()=>{
 const r=runtime(WED_OPEN);await (await r.event('install')).done();r.statuses.push(503,200);
 const e=await r.event('fetch',req('/quant/data/market/intraday/index.json'));assert.equal(e.response.status,200);assert.equal(r.networkOptions.at(-1).cache,'no-cache');await e.done();
 assert.equal(r.stores.get('vu-shell-e5-v2-data')?.size||0,0);
 for(const p of ['/konto/a.json','/v1/me','/discover/live/im-blick-US_REAL.json?t=12','/assets/a.js?token=x'])assert.equal((await r.event('fetch',req(p))).response,undefined,p);
 assert.equal((await r.event('fetch',req('/quant/data/a.json',{cache:'no-store'}))).response,undefined);
 assert.equal((await r.event('fetch',req('/quant/data/a.json',{credentials:'include'}))).response,undefined);
});
test('5xx: der Neuversuch nutzt die Originalanfrage (dasselbe Request-Objekt mit Headern, credentials und mode), keine neue aus der URL',async()=>{
 for(const path of ['/__research/content/supertrader/index.html','/core/identity.js']){
  const r=runtime();await (await r.event('install')).done();r.requests.length=0;r.statuses.push(503,200);
  const original=req(path,{mode:'same-origin',credentials:'same-origin',headers:new Headers({accept:'text/html','x-probe':'1'})});
  const e=await r.event('fetch',original);assert.equal(e.response.status,200);
  assert.equal(r.requests.length,2,path);
  for(const sent of r.requests){assert.equal(sent,original,'identisches Request-Objekt');assert.equal(sent.headers.get('x-probe'),'1');assert.equal(sent.mode,'same-origin');assert.equal(sent.credentials,'same-origin');}
  assert.deepEqual(r.networkOptions.slice(-2),[undefined,undefined],'keine geaenderten Optionen');
 }
});

/* Programmcache (24.12.2026): Code mit Inhaltshash aus jedem Produktverzeichnis und die Originaldokumente der Zugangsmaske sind
   cache-first in einem eigenen Cache; Konto und Dashboard bleiben unberuehrt, Daten und Seiten ohne Hash ebenso. */
test('Programmcache: gestempelter Code jedes Produkts und /__research/content/*.html?v=<Hash> cache-first, eigener Cache',async()=>{
 const r=runtime();await (await r.event('install')).done();
 const paths=['/aktie/app.js?v=0123456789abcdef','/vorsorge/app.css?v=0123456789abcdef','/core/identity.js?v=0123456789abcdef','/willkommen/app.js?v=0123456789abcdef','/__research/content/discover/index.html?v=0123456789abcdef','/__research/content/aktie/index.html?v=0123456789abcdef'];
 for(const p of paths){let e=await r.event('fetch',req(p));assert.equal(await e.response.text(),'v1',p);await e.done();}
 const c=r.calls;r.version('v2');
 for(const p of paths){const e=await r.event('fetch',req(p));assert.equal(await e.response.text(),'v1',p);await e.done();}
 assert.equal(r.calls,c,'kein Netz beim zweiten Abruf');
 const code=r.stores.get('vu-shell-e5-v2-code');assert.equal(code.size,paths.length);const n0=code.size;
 assert(!r.stores.get('vu-shell-e5-v2').has('https://example.test/aktie/app.js?v=0123456789abcdef'),'nicht im Bildercache');
 // Neuladen des Nutzers (reload/no-cache) geht ans Netz; ohne Hash, mit kurzem Stempel oder weiteren Parametern nie in den Programmcache.
 let e=await r.event('fetch',req('/aktie/app.js?v=0123456789abcdef',{cache:'reload'}));assert.equal(await e.response.text(),'v2');await e.done();
 for(const p of ['/aktie/app.js','/aktie/app.js?v=7','/__research/content/discover/index.html','/aktie/app.js?v=0123456789abcdef&t=1']){e=await r.event('fetch',req(p));if(e.response)await e.response.text();await e.done();assert(!code.has('https://example.test'+p),p);}
 // Konto, Dashboard und Login-Seiten bleiben auch mit Hash unberuehrt; /willkommen/ nur Code, keine Daten.
 for(const p of ['/konto/konto.js?v=0123456789abcdef','/mein-dashboard/dashboard.js?v=0123456789abcdef','/willkommen/data.json'])assert.equal((await r.event('fetch',req(p))).response,undefined,p);
 for(const p of ['/__research/content/konto/index.html?v=0123456789abcdef','/__research/content/konto/passwort/index.html?v=0123456789abcdef','/__research/content/mein-dashboard/index.html?v=0123456789abcdef']){e=await r.event('fetch',req(p));if(e.response)await e.response.text();await e.done();assert(!code.has('https://example.test'+p),p+' nie gespeichert');}
 e=await r.event('fetch',req('/__research/content/willkommen/index.html?v=0123456789abcdef'));await e.response.text();await e.done();assert(code.has('https://example.test/__research/content/willkommen/index.html?v=0123456789abcdef'));
 // Versionswechsel raeumt den Programmcache nicht ab (gleicher Praefix), fremde und alte Caches wie bisher.
 r.stores.set('vu-shell-v1',new Map());await (await r.event('activate')).done();assert(r.stores.has('vu-shell-e5-v2-code'));assert(!r.stores.has('vu-shell-v1'));
});
