// DIAG (nicht mergen): Vorwaermen (assets/site-navigation.js#warmCode) auf WebKit/iPhone 13, Monitor-Lauf 52393707855.
import {createRequire} from 'node:module';
import {createServer} from 'node:http';
import {createServer as createHttps} from 'node:https';
import {execFileSync} from 'node:child_process';
import {readFile,readdir,mkdir,copyFile,mkdtemp,stat} from 'node:fs/promises';
import {join,dirname,relative,extname} from 'node:path';
import {tmpdir} from 'node:os';
import {randomBytes} from 'node:crypto';
import {protectRelease,accessStateFor} from '../access-gate/build.mjs';
const require=createRequire(import.meta.url),pw=require('playwright');
const arg=n=>{const i=process.argv.indexOf(n);return i<0?null:process.argv[i+1];};
const release=arg('--release'),engine=arg('--engine')||'webkit';
const work=await mkdtemp(join(tmpdir(),'warm-diag-')),gated=join(work,'gated');
async function html(dir,base=dir){const f=[];for(const e of await readdir(dir,{withFileTypes:true})){const p=join(dir,e.name);if(e.isDirectory())f.push(...await html(p,base));else if(/\.html?$/i.test(e.name))f.push(relative(base,p));}return f;}
for(const pre of ['discover','aktie','quant','technical','elliott','screener','vorsorge','portfolios'])for(const file of await html(join(release,pre),release)){await mkdir(dirname(join(gated,file)),{recursive:true});await copyFile(join(release,file),join(gated,file));}
const password=randomBytes(32).toString('hex');await protectRelease({output:gated,password});
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.gz':'application/gzip'};
const server=createServer(async(req,res)=>{let p=decodeURIComponent(new URL(req.url,'http://x').pathname);if(p.endsWith('/'))p+='index.html';
 for(const root of [gated,release]){try{const f=join(root,p);if((await stat(f)).isFile()){res.writeHead(200,{'content-type':mime[extname(f)]||'application/octet-stream','cache-control':'no-cache'});res.end(await readFile(f));return;}}catch{}}
 res.writeHead(404);res.end();});
await new Promise(r=>server.listen(0,'127.0.0.1',r));const httpBase='http://127.0.0.1:'+server.address().port;
execFileSync('openssl',['req','-x509','-newkey','rsa:2048','-nodes','-days','1','-subj','/CN=localhost','-keyout',join(work,'k.pem'),'-out',join(work,'c.pem')],{stdio:'ignore'});
const tls=createHttps({key:await readFile(join(work,'k.pem')),cert:await readFile(join(work,'c.pem'))},(req,res)=>server.emit('request',req,res));
await new Promise(r=>tls.listen(0,'127.0.0.1',r));const httpsBase='https://localhost:'+tls.address().port;
const state=accessStateFor(password),out=[];
for(const [name,route,sw,gate,base] of [['https+huelle+route+sw',true,'allow',true,httpsBase],['https+huelle+sw',false,'allow',true,httpsBase],['https+huelle+route,ohne-sw',true,'block',true,httpsBase],['https+ohne-huelle+route+sw',true,'allow',false,httpsBase],['http+huelle+route+sw',true,'allow',true,httpBase]]){
  const browser=await pw[engine].launch({headless:true});const {defaultBrowserType,...dev}=pw.devices['iPhone 13'];
  const ctx=await browser.newContext({...dev,serviceWorkers:sw,ignoreHTTPSErrors:true});
  if(gate)await ctx.addInitScript(([k,v])=>{try{localStorage.setItem(k,v);}catch(e){}},['vu.research.access.v1',JSON.stringify(state)]);
  const page=await ctx.newPage();const r={name,phase:'laden',errors:[],console:[],failed:[],warmReq:[]};
  page.on('pageerror',e=>r.errors.push(r.phase+': '+String(e).slice(0,160)));
  page.on('console',m=>{if(m.type()==='error')r.console.push(r.phase+': '+m.text().slice(0,160));});
  page.on('requestfailed',q=>r.failed.push([r.phase,new URL(q.url()).pathname,q.failure()&&q.failure().errorText]));
  page.on('request',q=>{const u=new URL(q.url());if(/[?]v=|^\/(quant|technical|elliott|screener|vorsorge|portfolios)\/$/.test(u.pathname+u.search)&&r.phase!=='laden')r.warmReq.push(r.phase+' '+u.pathname);});
  if(route)await page.route('**/*',x=>x.continue());
  try{
    await page.goto(base+'/discover/',{waitUntil:'load'});await page.waitForTimeout(4000);
    r.phase='nach-aktion';await page.touchscreen.tap(195,700);await page.evaluate(()=>window.scrollBy(0,200));
    await page.waitForTimeout(18000);
    r.phase='nach-wechsel';await page.goto(base+'/discover/#/c/EUROPE/all',{waitUntil:'load'}).catch(()=>{});await page.goto(base+'/aktie/',{waitUntil:'load'});await page.waitForTimeout(4000);
  }catch(e){r.error=String(e).slice(0,300);}
  r.warmReq=r.warmReq.length;out.push(r);await browser.close();
}
console.log('WARMDIAG '+JSON.stringify(out.map(r=>({...r,console:r.console.filter(c=>!/Prefetch request denied/.test(c)).slice(0,20),errors:r.errors.slice(0,40),failed:r.failed.slice(0,40)}))));server.close();tls.close();
