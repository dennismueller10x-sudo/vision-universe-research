/* Speicherfehler-Diagnose per Fetch-Vorlader (Steuerung 04.12.2026). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync,mkdtempSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url)),require=createRequire(import.meta.url);
const {install}=require('../storage-fetch-diag.cjs');
const ENV={VU_HISTORY_S3_ENDPOINT:'https://acct123.r2.example-storage.com',VU_HISTORY_S3_BUCKET:'secret-bucket-name',VU_HISTORY_S3_ACCESS_KEY_ID:'AKIAEXAMPLEKEY1234',VU_HISTORY_S3_SECRET_ACCESS_KEY:'sEcReT/value+123456'};
const tick=()=>new Promise(r=>setTimeout(r,30));
function stub(handler){const calls=[];const f=async(url,init)=>{calls.push(String(url));return handler(url,init);};return {f,calls};}
test('SD-1 a 403 from the storage host is logged once, redacted, and the response is unchanged',async()=>{
  const lines=[],body='<Error><Code>AccessDenied</Code><Message>Denied for secret-bucket-name key AKIAEXAMPLEKEY1234 at https://acct123.r2.example-storage.com/x</Message></Error>';
  const s=stub(()=>new Response(body,{status:403}));const w=install({env:ENV,fetch:s.f,log:l=>lines.push(l),file:null});
  const got=await w('https://acct123.r2.example-storage.com/secret-bucket-name/history/refresh/good.json?X-Amz-Signature=abc',{method:'PUT'});
  assert.equal(got.status,403);assert.equal(await got.text(),body);
  await tick();assert.equal(lines.length,1);
  assert.match(lines[0],/^DRIVER_ERROR source=fetch method=PUT path=history\/refresh\/good\.json status=403/);
  assert.match(lines[0],/AccessDenied/);
  for(const secret of ['secret-bucket-name','AKIAEXAMPLEKEY1234','acct123','sEcReT','X-Amz-Signature'])assert.ok(!lines[0].includes(secret),secret);
});
test('SD-2 network errors are logged and rethrown unchanged',async()=>{
  const lines=[],err=Object.assign(new TypeError('fetch failed'),{cause:{code:'ECONNRESET'}});
  const s=stub(()=>{throw err;});const w=install({env:ENV,fetch:s.f,log:l=>lines.push(l),file:null});
  await assert.rejects(()=>w('https://acct123.r2.example-storage.com/b/k',{method:'PUT'}),e=>e===err);
  await tick();assert.equal(lines.length,1);assert.match(lines[0],/status=none name=TypeError code=ECONNRESET/);
});
test('SD-3 404, success and foreign hosts stay silent; the preload never throws',async()=>{
  const lines=[];const s=stub((u)=>String(u).includes('missing')?new Response('',{status:404}):new Response('ok',{status:200}));
  const w=install({env:ENV,fetch:s.f,log:l=>lines.push(l),file:null});
  await w('https://acct123.r2.example-storage.com/b/missing');await w('https://acct123.r2.example-storage.com/b/ok');
  const other=stub(()=>new Response('bad',{status:500}));const w2=install({env:ENV,fetch:other.f,log:l=>lines.push(l),file:null});
  await w2('https://elsewhere.example.org/x');await tick();assert.equal(lines.length,0);
  const bad=stub(()=>new Response('bad',{status:500}));const w3=install({env:ENV,fetch:bad.f,log:()=>{throw new Error('log broken');},file:null});
  const r=await w3('https://acct123.r2.example-storage.com/b/k');assert.equal(r.status,500);
});
test('SD-4 at most 40 lines per process and the file receives the same lines',async()=>{
  const dir=mkdtempSync(join(tmpdir(),'sd4-')),file=join(dir,'d.txt'),lines=[];
  const s=stub(()=>new Response('x',{status:500}));const w=install({env:ENV,fetch:s.f,log:l=>lines.push(l),file});
  for(let i=0;i<60;i++)await w('https://acct123.r2.example-storage.com/b/k'+i);
  await tick();assert.equal(lines.length,40);assert.equal(readFileSync(file,'utf8').trim().split('\n').length,40);
});
test('SD-5 workflow wires the preload around refresh-run without touching it and uploads the file',()=>{
  const wf=readFileSync(join(here,'../../../.github/workflows/company-intelligence-refresh.yml'),'utf8');
  assert.match(wf,/VU_DRIVER_DIAG=1 VU_DRIVER_DIAG_FILE="\$RUNNER_TEMP\/driver-diag\.txt"/);
  assert.match(wf,/--require \$GITHUB_WORKSPACE\/scripts\/company_intelligence\/storage-fetch-diag\.cjs/);
  assert.match(wf,/\$\{\{ runner\.temp \}\}\/ci-refresh\/driver-diag\.txt/);   // im Artefaktverzeichnis, sonst verschiebt sich die Artefaktwurzel
  assert.doesNotMatch(wf,/\$\{\{ runner\.temp \}\}\/driver-diag\.txt/);
  assert.ok(existsSync(join(here,'../storage-fetch-diag.cjs')));
});
test('SD-6 Artefaktwurzel: health.json und blocked-by-operator.json werden in beiden Lagen gelesen (Befund 05.12.2026)',async()=>{
 const {execFileSync}=await import('node:child_process');
 const {unzipFirst}=await import('../backlog-slo.mjs');
 const dir=mkdtempSync(join(tmpdir(),'sd6-'));
 for(const layout of ['flat','nested']){
  const base=join(dir,layout);mkdirSync(join(base,'ci-refresh'),{recursive:true});
  const target=layout==='flat'?join(base,'health.json'):join(base,'ci-refresh','health.json');
  writeFileSync(target,JSON.stringify({layout}));
  const zip=join(dir,layout+'.zip');
  execFileSync('zip',['-q','-r',zip,layout==='flat'?'health.json':'ci-refresh/health.json'],{cwd:base});
  assert.equal(JSON.parse(unzipFirst(zip,['health.json','ci-refresh/health.json'],1<<20)).layout,layout);
  assert.throws(()=>unzipFirst(zip,['nope.json'],1<<20));
 }
});
