/* Discover-Detailseite, Europa 1T: dieselbe Tagesspanne wie /aktie/ (assets/vu-tagesspanne.js), keine eigene Tageskerze mehr.
   Eingang nur aus der Fixture fixtures/tagesspanne/vow-2026-12-21.json (TI-1: keine Live-Daten). */
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';

const require=createRequire(import.meta.url);
const T=require('../../assets/vu-tagesspanne.js');
const t=JSON.parse(readFileSync(new URL('./fixtures/tagesspanne/vow-2026-12-21.json',import.meta.url),'utf8'));
const detail=readFileSync(new URL('../ui/detail.js',import.meta.url),'utf8');
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');

function fakeDoc(){
  const node=(tag)=>({tag,attrs:{},children:[],style:{},parentNode:null,textContent:'',
    setAttribute(k,v){this.attrs[k]=String(v);},getAttribute(k){return this.attrs[k];},
    appendChild(c){c.parentNode=this;this.children.push(c);return c;},removeChild(c){this.children=this.children.filter((x)=>x!==c);}});
  const doc={createElementNS:(ns,n)=>node(n),createElement:(n)=>node(n)};
  const el=node('div');el.ownerDocument=doc;return el;
}

test('DTS-1 · Discover ruft das Modul der Aktienseite, ohne eigene Kerze und ohne „kein Verlauf im Tag“',()=>{
  assert.match(detail,/function tagesSpanne\(t, mass, waehrung\) \{[\s\S]{0,200}global\.VUAktieTagesspanne/);
  assert.match(detail,/var svg = tagesSpanne\(t, mass, waehrung\);/);
  assert.doesNotMatch(detail,/function tagesKerze\(|dx-lasttag-koerper|kein Verlauf im Tag/);
  assert.ok(html.indexOf('/assets/vu-tagesspanne.js')>0&&html.indexOf('/assets/vu-tagesspanne.js')<html.indexOf('/discover/ui/detail.js'),'Modul vor detail.js');
});

test('DTS-2 · Aufruf wie in Discover: Anzeigewährung, keine Faktenzeile (Discover hat eigene Kacheln), Chartgröße',()=>{
  const el=fakeDoc(), money=(v)=>v.toFixed(2).replace('.',',')+' €';
  const v=T.draw(el,t,{w:358,h:300},null,{facts:false,className:'dx-range-chart dx-lasttag-svg',money});
  assert.equal(el.children.length,1,'nur das SVG');
  assert.equal(v.svg.attrs.height,'300');
  assert.match(v.svg.attrs.class,/ak-tsp dx-range-chart dx-lasttag-svg/);
  assert.equal(v.svg.attrs['data-direction'],'up');
  const texte=v.svg.children.filter((c)=>c.tag==='text').map((c)=>c.textContent);
  assert.ok(texte.includes('Tief · Eröffnung')&&texte.includes('64,70 €'));
  assert.ok(texte.includes('Schluss')&&texte.includes('66,55 €'));
  assert.ok(texte.includes('Tagesspanne am 21.12.'));
  assert.ok(texte.includes('Kurse im Tagesverlauf gibt es für diese Börse nicht'));
  assert.equal(v.svg.children.filter((c)=>c.tag==='path').length,0,'keine Linie im Tag');
});
