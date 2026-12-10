// Delivery-only concatenation. Preserve script order, lazy group boundaries and
// the separately budgeted app/home/detail/themes files. No canonical artifacts.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {createHash} from 'node:crypto';
export const KEEP_SEPARATE=/^\/(?:company-intelligence\/(?:config\/rollout|api\/contract|ui\/stock-section)|discover\/ui\/detail)\.js$/;
export async function bundleDiscover({root,output,readSource = p => readFile(resolve(root,p),'utf8')}) {
 const page=resolve(output,'discover/index.html');
 let html=await readFile(page,'utf8');const chunks=[],sources=new Map();
 const source=p=>{if(!sources.has(p))sources.set(p,Promise.resolve().then(()=>readSource(p)));return sources.get(p);};
 const maxChunk=256*1024;
 const templates=[...html.matchAll(/<template id="(dx-(?:start|lazy-[a-z-]+))">([\s\S]*?)<\/template>/g)];
 for(const template of templates){
  let body=template[2],run=[],number=0,previousEnd=0,runBytes=0;
  async function flush(){
   if(run.length>1){
    const paths=run.map(t=>t[1].slice(1));
    for(const p of paths)if(!/^(?:assets|core|quant|discover|company-intelligence)\/[A-Za-z0-9/_.-]+\.js$/.test(p))throw Error('INVALID_DISCOVER_BUNDLE_INPUT');
    const code=(await Promise.all(paths.map(async p=>'/* '+p+' */\n'+await source(p)))).join('\n;\n');
    const name='discover/delivery/'+template[1]+'-'+(++number)+'.js',v=createHash('sha256').update(code).digest('hex').slice(0,16);
    await mkdir(dirname(resolve(output,name)),{recursive:true});await writeFile(resolve(output,name),code);
    body=body.replace(run[0][0],'<script src="/'+name+'?v='+v+'"></script>');
    for(const t of run.slice(1))body=body.replace(t[0],'');
    chunks.push({path:name,inputs:paths,bytes:Buffer.byteLength(code)});
   }
   run=[];runBytes=0;
  }
  for(const tag of template[2].matchAll(/<script src="([^"]+)"><\/script>/g)){
   const gap=template[2].slice(previousEnd,tag.index).replace(/<!--[\s\S]*?-->/g,'').trim();
   if(gap)await flush();
   previousEnd=tag.index+tag[0].length;
   // Eigenstaendig bleiben: die separat budgetierten Discover-Dateien und die Consumer-Module von
   // Company Intelligence. Der Release-Schritt stageProduction schreibt rollout.js je Release um
   // (Generation, Kill-Switch), versionConsumerAssets stempelt diese Tags; in einem Buendel
   // erreichte beides sie nicht (07.11.2026: PRODUCTION_GENERATION_MISMATCH, "derzeit nicht
   // verfuegbar", Gate fail-closed geschlossen).
   if(/^\/discover\/(app|home|detail|themes)\.js$/.test(tag[1])||KEEP_SEPARATE.test(tag[1]))await flush();else {
    const path=tag[1].slice(1);if(!/^(?:assets|core|quant|discover|company-intelligence)\/[A-Za-z0-9/_.-]+\.js$/.test(path))throw Error('INVALID_DISCOVER_BUNDLE_INPUT');
    const size=Buffer.byteLength(await source(path));
    if(run.length&&runBytes+size>maxChunk)await flush();
    run.push(tag);runBytes+=size;
   }
  }
  await flush();html=html.replace(template[0],template[0].replace(template[2],body));
 }
 // Vorladen der Startbuendel ERST NACH DEM ERSTEN BILD (Ladezeit 06.12.2026). Geschichte: Ein Preload im Kopf (21.11.) startete alle vier Buendel
 // (~300 KB uebertragen) zusammen mit CSS, Schrift und dem parserblockierenden site-navigation.js; die 1,6-Mbit/s-Leitung wird ohne Rangfolge geteilt,
 // der Inhalt stand erst nach ~2,0 s (Live-LCP 3,46 s). fetchpriority="low" half live nicht (der Rand ordnet nicht nach Prioritaet, Messung 06.12.
 // 07:21). Ganz ohne Preload (#2686) sank das LCP auf 1,68 s, aber vu-home-drawn kam 0,2-0,4 s spaeter. Jetzt: ein kleines Kopfskript haengt
 // die Preloads im zweiten Animationsbild ein, also direkt nach dem ersten Bild. CSS, Schrift und Navigation haben die Leitung bis dahin allein;
 // die Buendel starten, bevor das Parse-Ende sie sonst anstoesst. Labor (Live-Dateien, Zugangshuelle, HTTP/2, Moto-G 4x, 5 Laeufe, Median):
 // ohne Preload LCP 1612 ms / drawn 4253 ms, Kopf-Preload 2044 / 3683, nach dem ersten Bild 1608 / 3969.
 const startUrls=chunks.filter(c=>/^discover\/delivery\/dx-start-\d+\.js$/.test(c.path)).map(c=>{
  const tag=html.match(new RegExp('<script src="(/'+c.path.replace(/[.]/g,'\\.')+'\\?v=[0-9a-f]+)"></script>'));
  return tag?tag[1]:null;
 }).filter(Boolean);
 // Jede Adresse steht als l.href="...": Der Release-Schritt scripts/vu2/release-id.mjs stempelt nach dem Verkleinern jedes src/href mit dem
 // Hash der AUSGELIEFERTEN Bytes neu (?v=). Eine JSON-Liste erreichte er nicht; Preload und <script> trugen dann verschiedene ?v=, und jedes
 // Startbuendel lud zweimal (Live 10.12.2026: 2 x ~567 KB dekodiert, vu-home-drawn 4,87 s). So tragen beide denselben Stempel.
 if(startUrls.length&&!/data-dx-preload/.test(html)){
  const script='<script data-dx-preload>requestAnimationFrame(function(){requestAnimationFrame(function(){var d=document,l,p=function(){l.rel="preload";l.as="script";d.head.appendChild(l)};'
   +startUrls.map(u=>'l=d.createElement("link");l.href="'+u+'";p();').join('')+'})})</script>';
  const at=html.indexOf('</head>');
  if(at>=0)html=html.slice(0,at)+script+html.slice(at);
 }
 await writeFile(page,html);return chunks;
}
