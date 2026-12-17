import {test} from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';import {readFileSync} from 'node:fs';
const html=readFileSync(new URL('../../../quant/index.html',import.meta.url),'utf8'),code=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('window.__vuEarly'))[1];
/* Ladezeit 11.12.2026: zwei grosse Startseiten-Daten startet erst das Skript nach dem letzten Stylesheet (wenn die Stile da sind). */
const afterCss=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('__vuEarlyAfterCss')&&!m[1].includes('function early'))[1];
test('Faktor-Screening und Namensliste starten erst nach den Stylesheets',()=>{
 const head=html.slice(0,html.indexOf('</head>')),at=head.indexOf(afterCss),lastCss=head.lastIndexOf('rel="stylesheet"');
 assert.ok(at>lastCss,'Skript steht nach dem letzten Stylesheet');
 const calls=[],context={location:{hash:'#/',search:''},fetch:p=>{calls.push(p);return Promise.resolve({});},setTimeout(){}};context.window=context;vm.createContext(context);
 vm.runInContext(code,context);const early=calls.length;vm.runInContext(afterCss,context);
 assert.deepEqual(calls.slice(early),['/quant/data/product/factor-evidence-v1/screening.json.gz','/quant/data/product/universe-names-v1.json.gz']);
 assert.ok(!calls.slice(0,early).some(p=>/screening|universe-names/.test(p)),'nicht in der ersten Welle');
});
test('early data is bounded to its route, shared with the canonical loader and discarded after 30 s',()=>{
 for(const hash of ['#/aktie/NVDA','#/aktie/NVDA?tab=test','#/','#/aktien']){
  const calls=[],timers=[],context={location:{hash,search:''},fetch:(path,options)=>{calls.push(path);assert.equal(options.cache,'no-cache');return Promise.resolve({});},setTimeout:(fn,ms)=>{assert.equal(ms,30000);timers.push(fn);}};context.window=context;vm.createContext(context);vm.runInContext(code,context);vm.runInContext(code,context);vm.runInContext(afterCss,context);
  const stock=hash.startsWith('#/aktie/');assert.equal(calls.length,stock?5:hash==='#/'?8:1);assert.equal(calls.length,new Set(calls).size);
  for(const callback of timers)callback();assert.deepEqual(Object.keys(context.__vuEarly),[]);
 }
});
