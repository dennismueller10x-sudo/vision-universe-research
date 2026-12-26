// Druckt eine HTML-Datei dieses Ordners als PDF. Aufruf: node pdf.mjs <html> <pdf> [korrektur.json]
import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import fs from 'node:fs';
const {chromium}=createRequire('/')('playwright');
const [html,pdf,json]=process.argv.slice(2);
const b=await chromium.launch(),p=await b.newPage();
if(json)await p.addInitScript(`window.KORREKTUR=${fs.readFileSync(json,'utf8')}`);
await p.goto(pathToFileURL(fs.realpathSync(html)).href);await p.evaluate(()=>window.fertig);await p.evaluate(()=>document.fonts.ready.then(()=>1));
await p.pdf({path:pdf,preferCSSPageSize:true,printBackground:true});await b.close();
