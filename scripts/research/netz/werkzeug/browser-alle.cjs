// node browser.cjs <TICKER> : prüft offene Zitate im gerenderten Text
const SP=new Set(JSON.parse(require('fs').readFileSync(__dirname+'/gesperrt.json')));const {chromium}=require('playwright'),fs=require('fs');(async()=>{const g=process.argv[2],p=__dirname+'/alle/gep/aus-'+g+'.json',A=JSON.parse(fs.readFileSync(p));
const n=s=>s.toLowerCase().replace(/’/g,"'").replace(/[^a-z0-9$%]+/g,'').trim();
const U=[...new Set(A.filter(e=>!e.nach&&!e.url.includes('sec.gov')&&!SP.has(e.url)).map(e=>e.url))],T={};
const b=await chromium.launch({proxy:process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined}),c=await b.newContext();
let i=0;await Promise.all([...Array(6)].map(async()=>{while(i<U.length){const u=U[i++],q=await c.newPage();try{await q.goto(u,{timeout:18000,waitUntil:'domcontentloaded'});await q.waitForTimeout(7000);T[u]=n(await q.evaluate(()=>document.body.innerText))}catch(e){T[u]='';console.log('Fehler',u.slice(0,90),e.message.slice(0,90))}await q.close()}}));
await b.close();let k=0;for(const e of A)if(!e.nach&&T[e.url]&&T[e.url].includes(n(e.zitat))){e.nach='quelle';k++}
fs.writeFileSync(p,JSON.stringify(A));console.log(g,'neu bestätigt',k,'offen',A.filter(e=>!e.nach).map(e=>e.firma+(e.url.includes('sec.gov')?' (SEC)':'')).join(', '))})()
