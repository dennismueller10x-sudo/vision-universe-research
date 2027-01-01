// Rechnet gedrehte Handys als scharfe PNG (4-fach) vor: gedrehte Bilder im PDF zeigen viele Leseprogramme sonst zackig.
// Aufruf: node telefon.mjs <screenshot> <bild/ziel.png> <breite pt> <hoehe pt> <grad> [aufloesung]
import {createRequire} from 'node:module';import fs from 'node:fs';
const {chromium}=createRequire('/')('playwright');const [q,z,w,h,g]=process.argv.slice(2);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:900,height:1100},deviceScaleFactor:+(process.argv[7]||4)});
await p.setContent(`<body style="margin:0;background:transparent"><div id="r" style="display:inline-block;padding:44pt"><div style="width:${w}pt;height:${h}pt;box-sizing:border-box;border-radius:40pt;padding:7pt;background:linear-gradient(135deg,#8d9196,#2a2c30 18%,#17181a 60%,#6c7075);transform:rotate(${g}deg);box-shadow:0 14pt 30pt rgba(0,0,0,.55)"><div style="height:100%;border-radius:33.5pt;overflow:hidden;background:#000;position:relative;box-shadow:0 0 0 1.6pt #000"><div style="height:27pt"></div><i style="position:absolute;left:50%;top:8pt;width:64pt;height:15pt;margin-left:-32pt;border-radius:9pt;background:#17181a"></i><img src="data:image/png;base64,${fs.readFileSync(q).toString('base64')}" style="display:block;width:100%"></div></div></div>`);
await p.waitForTimeout(300);await p.locator('#r').screenshot({path:z,omitBackground:true});await b.close();
