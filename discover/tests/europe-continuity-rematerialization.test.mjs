/** Independent public-artifact gates over every admitted listing. */
import test from 'node:test';import assert from 'node:assert/strict';import {readFile} from 'node:fs/promises';import {createHash} from 'node:crypto';import {createRequire} from 'node:module';
import '../../scripts/discover/tests/europe-chart-continuity.test.mjs';
import '../../scripts/discover/tests/europe-continuity-live-qa.test.mjs';
import '../../scripts/discover/tests/resolve-europe-live-release.test.mjs';
import '../../scripts/discover/tests/aktie-page-qa.test.mjs';
// The reviewed 449 (report of 12.10.2026) keep their original approved closes as prefix. Securities added later by the
// admission producer (manifest.universe.admitted, owner 19.12.2026) are not in that report; their proof is their own admission record.
const admittedIds=m=>new Set((m.universe?.admitted||[]).map(a=>a.securityId));
// Gefuellte Tage (europe-close-fill, provenance.fill) kommen nur hinzu und sind gekennzeichnet; ohne sie muessen die
// geprueften Originalschluesse byte-identisch bleiben, und eine Fuellung darf nur alte Segmentgrenzen schliessen.
// Rueckverlaengerung (scripts/firecrawl/europe-close-extend.mjs, provenance.fill.extension): Fiscal-Schluesse nur VOR dem ersten
// geprueften Schluss, gekennzeichnet in fill.dates; die gepruefte Historie selbst bleibt unberuehrt.
const extensionTo=series=>{const e=series.provenance?.fill?.extension;if(!e)return null;assert.equal(e.kind,'FISCAL_CLOSE_BACK_EXTENSION');assert.equal(e.closeOnly,true);return e.to;};
const fillOf=series=>{const f=series.provenance?.fill;if(!f)return new Set();assert.equal(f.closeOnly,true);assert.ok(['FISCAL_CLOSE_GAP_FILL','MARKETSTACK_VENUE_CLOSE_FILL'].includes(f.kind)||(f.kind===undefined&&f.extension));const d=new Set(f.dates);assert.equal(d.size,f.dates.length);for(const x of d)assert.ok(series.points.some(p=>p[0]===x),'fill date is a published point');return d;};
const withoutFill=(points,fill)=>points.filter(p=>!fill.has(p[0]));
const require=createRequire(import.meta.url),Ranges=require('../../core/chart-history.js'),root=new URL('../../',import.meta.url),read=async p=>JSON.parse(await readFile(new URL(p,root),'utf8')),hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
test('all 449 reviewed rematerialized histories preserve every original approved Close and hash-bound segment',async()=>{
 const catalog=await read('discover/data/europe/catalog.json'),manifest=await read('discover/data/europe/manifest.json'),report=await read('docs/reports/europe-continuity-449-20261012/europe_449_safe_history.json'),quality=await read('docs/reports/europe-continuity-449-20261012/europe_449_chart_quality.json');
 const added=admittedIds(manifest),reviewed=catalog.securities.filter(s=>!added.has(s.securityId));assert.equal(reviewed.length,449);assert.equal(catalog.securities.length,manifest.securityCount);assert.equal(report.rows.length,449);assert.deepEqual(new Set(report.rows.map(r=>r.securityId)),new Set(reviewed.map(s=>s.securityId)));assert.equal(report.quarantineReleased,0);assert.equal(report.fabricatedPrices,0);
 for(const s of reviewed){const l=s.listings.find(x=>x.listingId===s.primaryListingId),row=report.rows.find(r=>r.securityId===s.securityId),full=await read(manifest.history[s.securityId].MAX.url.slice(1)),window=l.discoverDisplay.ranges.MAX;assert.equal(l.discoverDisplay.version,'vu-discover-display-policy-2');assert.equal(window.truncated,false);assert.equal(hash(full.points),l.discoverChart.ranges.MAX.pointsSha256);assert.equal(hash(full.segments),l.discoverChart.ranges.MAX.segmentsSha256);// Nach einem Append-only-Refresh (manifest.refresh) bleiben die geprueften Schlusskurse vom 12.10. unveraendert als Praefix erhalten; danach nur neuere Tage.
  const fill=fillOf(full),own=withoutFill(full.points,fill),original=own.slice(0,row.barCount),appended=own.slice(row.barCount);assert.equal(row.retainedApprovedPercent,100);assert.equal(row.sourcePointsSha256,hash(original),s.securityId+' original approved closes unchanged');
  if(!manifest.refresh)assert.equal(row.barCount,own.length);else assert.ok(appended.every(p=>p[0]>original.at(-1)[0]),s.securityId+' only newer sessions appended');
  const starts=new Set(window.segmentStartDates),segments=[];for(const p of full.points){if(!segments.length||starts.has(p[0]))segments.push([]);segments.at(-1).push(p);}assert.deepEqual(segments.flat(),full.points);assert.equal(hash(segments),window.displaySegmentsSha256);const shape=segments.map(g=>({from:g[0][0],to:g.at(-1)[0],barCount:g.length}));
  if(fill.size){// Gefuellt: jede Segmentgrenze ist eine alte oder liegt nach dem Pruefstand; jede weggefallene alte Grenze ist durch einen gefuellten Vortag ueberbrueckt.
   const ext=extensionTo(full);if(ext){assert.ok(ext<own[0][0],s.securityId+' extension ends before the first reviewed close');assert.ok(full.points.filter(p=>p[0]<=ext).every(p=>fill.has(p[0])),s.securityId+' every extended day is marked');}
   const last=row.segments.at(-1),oldStarts=new Set(row.segments.map(g=>g.from));for(const d of window.segmentStartDates)assert.ok(oldStarts.has(d)||d>last.to||(ext&&d<=ext),s.securityId+' no new segment start inside the reviewed history');
   for(const g of row.segments.slice(1))if(!starts.has(g.from)){const i=full.points.findIndex(p=>p[0]===g.from);assert.ok(i>0&&fill.has(full.points[i-1][0]),s.securityId+' removed boundary '+g.from+' is bridged by a filled day');}
   for(const d of fill)if(!(ext&&d<=ext))assert.ok(own[0][0]<d&&d<own.at(-1)[0],s.securityId+' a filled day lies between two own closes');
   const q=quality.rows.find(x=>x.securityId===s.securityId);assert.ok(q,s.securityId);continue;}
  if(!manifest.refresh)assert.deepEqual(shape,row.segments);else{const n=row.segments.length,last=row.segments[n-1];assert.deepEqual(shape.slice(0,n-1),row.segments.slice(0,n-1));assert.equal(shape[n-1].from,last.from);assert.ok(shape[n-1].barCount>=last.barCount&&shape[n-1].to>=last.to);assert.ok(shape.slice(n).every(g=>g.from>last.to));}
  const q=quality.rows.find(x=>x.securityId===s.securityId),rank={CHART_BLOCKED:0,CHART_LIMITED:1,CHART_READY:2};
  // Ein Refresh darf die Darstellungsqualitaet nie verbessern (extendWindow), nur gleich lassen oder verschlechtern.
  if(!manifest.refresh){assert.equal(window.chartStatus,q.chartStatus);assert.equal(l.discoverDisplay.ranges['1Y'].chartStatus,q.oneYearChartStatus);}else assert.ok(rank[window.chartStatus]<=rank[q.chartStatus],s.securityId+' MAX quality never improves by extension');
 }
});
test('all449 offered ranges come from their real full series and source-specific quality',async()=>{
 const catalog=await read('discover/data/europe/catalog.json'),manifest=await read('discover/data/europe/manifest.json'),report=await read('docs/reports/europe-continuity-449-20261012/europe_449_range_availability.json');assert.equal(report.rows.length,449);
 const added=admittedIds(manifest);
 for(const s of catalog.securities){if(added.has(s.securityId)){
  // Admitted later: every offered long range is backed by the real full series and ends at its newest close.
  const full=await read(manifest.history[s.securityId].MAX.url.slice(1)),l=s.listings[0];assert.equal(hash(full.points),l.discoverChart.ranges.MAX.pointsSha256,s.securityId);
  const offered=Object.keys(manifest.history[s.securityId]).filter(range=>range!=='MAX'),win=l.discoverDisplay.ranges.MAX;
  for(const range of offered){assert.ok(Ranges.available(full.points,range),s.securityId+' '+range);assert.equal(Ranges.sliceRange(full.points,range).to,full.points.at(-1)[0]);}
  const starts=new Set(win.segmentStartDates),segments=[];for(const p of full.points.filter(p=>p[0]>=win.safeHistoryStart)){if(!segments.length||starts.has(p[0]))segments.push([]);segments.at(-1).push(p);}
  assert.equal(hash(segments),win.displaySegmentsSha256,s.securityId);
  continue;}const full=await read(manifest.history[s.securityId].MAX.url.slice(1)),row=report.rows.find(r=>r.securityId===s.securityId);for(const [range,r]of Object.entries(row.ranges)){if(!manifest.refresh){assert.equal(r.available,Ranges.available(full.points,range));const actual=Ranges.sliceRange(full.points,range);assert.equal(actual.from,r.from);assert.equal(actual.to,r.to);assert.equal(actual.points.length,r.barCount);}
  // Nach einem Refresh: ein angebotener Zeitraum bleibt angeboten und endet am neuesten veroeffentlichten Schlusskurs.
  else if(r.available){assert.ok(Ranges.available(full.points,range),s.securityId+' '+range);assert.equal(Ranges.sliceRange(full.points,range).to,full.points.at(-1)[0]);}}}
});
test('2G golden history reaches2010 without reintroducing the quarantined identity interval',async()=>{
 const catalog=await read('discover/data/europe/catalog.json'),manifest=await read('discover/data/europe/manifest.json'),s=catalog.securities.find(x=>x.securityId==='ref_2GB_DE_XETR'),full=await read(manifest.history[s.securityId].MAX.url.slice(1)),series={...full,points:withoutFill(full.points,fillOf(full))};assert.ok(series.points.length>=4092);if(!manifest.refresh)assert.equal(series.points.length,4092);assert.deepEqual(series.points[0],['2010-01-04',2.098]);assert.deepEqual(series.points[4091],['2026-10-09',57.75]);assert.ok(series.points.slice(4092).every(p=>p[0]>'2026-10-09'));assert.ok(!series.points.some(p=>p[0]>='2016-10-10'&&p[0]<='2017-02-28'));assert.ok(s.listings[0].discoverDisplay.ranges.MAX.segmentStartDates.includes('2017-03-01'));
});
