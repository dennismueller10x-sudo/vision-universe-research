/* Ladezeit-Monitor 28.12.2026 (Lauf 52223001503, nach #3292 „Schrift und Dichte mobil“): Quant-Start und Aktienseite zeichnen im
   Fruehstart (quant/app/stock-boot.js) auch die Bausteine vorab, die seit der kleineren Schrift das groesste Element im ersten Bild
   sind. Diese Tests halten Fruehstart und App (pages.js, page-stock.js, beide geschuetzt und nur gelesen) deckungsgleich. */
import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {quantHomeRest} from '../../scripts/vu2/build-release.mjs';
import {projectStockHead} from '../../scripts/vu2/stock-head-view.mjs';
const src=p=>readFileSync(new URL('../../'+p,import.meta.url),'utf8');
const pages=src('quant/app/pages.js'),ui=src('quant/app/ui.js'),boot=src('quant/app/stock-boot.js'),stockPage=src('quant/app/page-stock.js');
const appCss=src('quant/app/app.css'),stockCss=src('quant/app/stock.css');

test('Quant-Start: „Heute im Markt“ und die leere Landkarte werden aus pages.js und ui.js gefunden',()=>{
 const rest=quantHomeRest(pages,ui);
 assert.ok(rest,'Bausteine gefunden: sonst zeichnet der Fruehstart nur den alten Platzhalter');
 assert.deepEqual(rest.keys,['vu-discover-watchlist-v1','vu.quant.watchlist.v1']);
 assert.match(rest.map,/<a class="qp-tile qp-tap qp-empty" href="#\/aktien"><b class="qp-b8">Noch keine Aktien gemerkt<\/b><span class="qp-sm qp-mut">Merke dir Aktien/);
 assert.doesNotMatch(rest.map+rest.today,/qpEsc|X\.routes|' \+/);
 assert.equal((rest.today.match(/qp-boot-stat/g)||[]).length,3);
});

test('Nachbau von qpSh() und den Adressen entspricht pages.js und ui.js',()=>{
 const fn=pages.match(/function qpSh\(title, more, href, attrs\) \{[\s\S]*?\n  \}/);assert.ok(fn,'qpSh in pages.js');
 const qpSh=new Function('qpEsc',fn[0]+'\nreturn qpSh;')(s=>String(s));
 const routes=new Function(ui.match(/stocks: function \(\) \{ return "#\/aktien"; \},\n\s*method: function \(topic\) \{[^\n]*\},/)?.[0].replace(/^/,'return {').replace(/,$/,'};')||'return null;')();
 assert.ok(routes,'Adressen in ui.js');
 const rest=quantHomeRest(pages,ui);
 assert.ok(rest.map.startsWith(qpSh('Deine Faktor-Landkarte','Erklärung',routes.method('faktoren'))));
 assert.ok(rest.map.includes('href="'+routes.stocks()+'"'));
 assert.ok(rest.today.startsWith(qpSh('Heute im Markt')));
});

test('Unbekannte Bausteine ergeben keinen Rahmen (bisheriger Platzhalter bleibt)',()=>{
 assert.equal(quantHomeRest('',ui),null);assert.equal(quantHomeRest(pages,''),null);
 assert.equal(quantHomeRest(pages.replace('"Noch keine Aktien gemerkt"','" + x() + "').replace('Noch keine Aktien gemerkt','\' + x() + \''),ui),null);
});

test('Fruehstart: Rahmen nur mit Marktlage und nur bei leerer Merkliste; Platz der Kacheln wie gemessen',()=>{
 assert.match(boot,/if\(regime&&rest&&rest\.keys\)try\{emptyWatch=rest\.keys\.every\(/);
 assert.match(boot,/return Array\.isArray\(v\)&&!v\.length;/,'nur eine leere Liste gilt als leer, alles andere zeichnet den alten Platzhalter');
 assert.match(appCss,/\.qp \.qp-boot-stat\{height:121px\}/);
 assert.match(appCss,/\.q-home\.qk > \.qk-today-host\{min-height:121px\}/);
});

test('Profil-Kopf: Fruehstart und page-stock.js#profileCard schreiben dieselbe Zeile',()=>{
 assert.ok(stockPage.includes(`'<div class="qk-sh qv3-profile-h"><h2>Das Profil</h2><span>0–100' + (total ? " · Stufe nach Rang unter bis zu " + total.toLocaleString("de-DE") : "")`));
 assert.ok(stockPage.includes('var total = Math.max.apply(null, [0].concat(rated.map(function (f) { return f.rank && f.rank.total; })'));
 assert.ok(stockPage.includes('if (vm.factorState === "AVAILABLE" && o.rated >= 3) {'),'Profil erscheint ab drei bewerteten Eigenschaften');
 assert.ok(boot.includes(`sh.append(el('h2','','Das Profil'),el('span','','0–100'+(total?' · Stufe nach Rang unter bis zu '+total.toLocaleString('de-DE'):'')));`));
 assert.match(boot,/var prof=el\('div','qv3-profile qk-profile'\),sh=el\('div','qk-sh qv3-profile-h'\)/);
 assert.match(stockCss,/\.qd \.qv-stock \.qk-profile>\.qx-boot-profile\{height:490px;/);
});

test('Kopfdaten: profile nur, wenn die Seite das Profil zeigt; Basis ist die groesste Rang-Basis der verfuegbaren Eigenschaften',()=>{
 const stock={ticker:'FIX',state:'AVAILABLE',instrumentId:'vu_fixture',masterMemberId:'fixture-id',name:'Fixture AG',price:{state:'AVAILABLE',value:105,asOf:'2026-11-05'},chart:{state:'AVAILABLE',bars:[{date:'2026-11-04',close:100},{date:'2026-11-05',close:105}]}};
 const factors=[{state:'AVAILABLE',rank:{total:4000}},{state:'AVAILABLE',rank:{total:4753}},{state:'UNAVAILABLE',rank:{total:9999}},{state:'AVAILABLE'}];
 assert.deepEqual(projectStockHead(stock,null,{factorState:'AVAILABLE',overall:{rated:3},factors}).profile,{total:4753});
 assert.deepEqual(projectStockHead(stock,null,{factorState:'AVAILABLE',overall:{rated:3},factors:[{state:'AVAILABLE'}]}).profile,{total:null});
 assert.equal('profile' in projectStockHead(stock,null,{factorState:'AVAILABLE',overall:{rated:2},factors}),false);
 assert.equal('profile' in projectStockHead(stock,null,null),false);
 assert.equal(projectStockHead(stock,null,{factorState:'AVAILABLE',overall:{rated:3},factors}).questionClass,'qv3-step-q');
});

/* Profil früh (Owner-Freigabe 29.12.2026, Revision profil-frueh-quant-app-page-stock-js): page-stock.js zeichnet dieselbe Profil-Karte,
   sobald die Faktordaten da sind; nur US-Titel, nur ohne Rückgriff auf die Universumsverteilung, nur in den Platzhalter des Frühstarts. */
test('Profil früh: dieselbe Karte aus denselben Faktordaten, in den Platzhalter des Frühstarts', () => {
 assert.ok(stockPage.includes('if (early && !EU) earlyProfile(early, api, ticker, cssReady);'), 'früh nur für US-Titel mit Frühstart');
 const fn = stockPage.match(/function earlyProfile\(early, api, ticker, cssReady\) \{[\s\S]*?\n  \}\n/);
 assert.ok(fn, 'earlyProfile vorhanden');
 assert.match(fn[0], /Promise\.all\(\[api\.getFactorEvidence\(ticker\), cssReady\]\)/, 'wartet nur auf Faktordaten und Stile');
 assert.match(fn[0], /var vm = VM\.stock\(\{ ticker: ticker, factors: fx \}\);/, 'dasselbe Ansichtsmodell');
 assert.match(fn[0], /vm\.overall\.rated < 3\) return;/, 'dieselbe Schwelle wie verdictCard');
 assert.match(fn[0], /positionUniverse/, 'mit älterem Shard (Universumsverteilung nötig) bleibt es beim bisherigen Weg');
 assert.match(fn[0], /slot\.parentNode\.replaceWith\(profileCard\(vm, ticker, rec\.name \|\| null, rec\.industry \|\| null\)\);/, 'dieselbe Karte');
 assert.ok(stockPage.includes('return f.state === "AVAILABLE" && typeof f.position === "number" && isFinite(f.position) && !(typeof f.positionUniverse === "number" && isFinite(f.positionUniverse));'), 'gleiche Bedingung wie needsDistribution');
 assert.ok(boot.includes("view.record=record;"), 'Frühstart gibt Name, Branche und profile weiter');
});
