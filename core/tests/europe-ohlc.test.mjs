// Europa: Eröffnung, Hoch und Tief neben dem Schluss (europe-ohlc-1). Owner 20.12.2026: „Ja, dann setzt das so um für einen Tag,
// das finde ich gut.“ Erzeuger: scripts/marketstack/europe-discover-refresh.mjs#ohlcRows; Durchreichung: core/europe-market-data.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import {join} from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=new URL('../../',import.meta.url).pathname;
const {ohlcRows,OHLC_POLICY}=await import(join(root,'scripts/marketstack/europe-discover-refresh.mjs'));
const obs=(d,o,h,l,c)=>({raw:{secret:'nie veröffentlichen'},normalized:{tradingDate:d,open:o,high:h,low:l,close:c}});
const POINTS=[['2026-12-16',179.08],['2026-12-17',183.34],['2026-12-18',187.2]];

test('OH1 Tageswerte nur für Tage mit exakt gleichem Schluss; nur normalisierte Zahlen, nichts aus der Rohantwort',()=>{
  const r=ohlcRows({points:POINTS,observations:[obs('2026-12-17',180,184,179.5,183.34),obs('2026-12-18',184,188.1,183.5,187.2),obs('2026-12-19',1,2,0.5,1.5)]});
  assert.equal(r.version,OHLC_POLICY.version);assert.deepEqual(r.columns,['date','open','high','low']);
  assert.deepEqual(r.rows,[['2026-12-17',180,184,179.5],['2026-12-18',184,188.1,183.5]]);
  assert.ok(!JSON.stringify(r).includes('nie veröffentlichen'));
  assert.equal(ohlcRows({points:POINTS,observations:[obs('2026-12-18',184,188.1,183.5,187.3)]}),null,'anderer Schluss');
});

test('OH2 ungültige Spannen, widersprüchliche Beobachtungen und ergänzte Schlusskurse bleiben ohne Tageswerte',()=>{
  assert.equal(ohlcRows({points:POINTS,observations:[obs('2026-12-18',184,186,183.5,187.2)]}),null,'Hoch unter dem Schluss');
  assert.equal(ohlcRows({points:POINTS,observations:[obs('2026-12-18',184,188,187.5,187.2)]}),null,'Tief über dem Schluss');
  assert.equal(ohlcRows({points:POINTS,observations:[obs('2026-12-18',null,188,183,187.2)]}),null,'unvollständig');
  assert.equal(ohlcRows({points:POINTS,observations:[obs('2026-12-18',184,188.1,183.5,187.2),obs('2026-12-18',185,188.1,183.5,187.2)]}),null,'Widerspruch');
  assert.equal(ohlcRows({points:POINTS,fillDates:['2026-12-18'],observations:[obs('2026-12-18',184,188.1,183.5,187.2)]}),null,'Fülltag: nur Schluss');
  const prev={version:'europe-ohlc-1',rows:[['2026-12-18',184,188.1,183.5]]};
  assert.equal(ohlcRows({previous:prev,points:POINTS,fillDates:['2026-12-18']}),null,'auch eine ältere Zeile fällt an einem Fülltag weg');
  assert.equal(ohlcRows({previous:prev,points:POINTS,observations:[obs('2026-12-18',184,188.1,183.5,187.2),obs('2026-12-18',185,188.1,183.5,187.2)]}),null,'Widerspruch löscht auch die ältere Zeile');
});

test('OH3 rollierend: ältere Zeilen bleiben, solange ihr Tag in der Reihe steht, höchstens 260 Sitzungen',()=>{
  const prev={version:'europe-ohlc-1',rows:[['2026-12-15',1,2,0.5],['2026-12-16',178,180,177,],['2026-12-16',178,180,177.5],['2026-12-17',180,184,179.5]].filter(r=>r.length===4)};
  const r=ohlcRows({previous:prev,points:POINTS,observations:[obs('2026-12-18',184,188.1,183.5,187.2)]});
  assert.deepEqual(r.rows.map(x=>x[0]),['2026-12-16','2026-12-17','2026-12-18'],'2026-12-15 steht nicht mehr in der Reihe');
  const pts=[],ob=[];for(let i=0;i<300;i++){const d=new Date(Date.UTC(2026,0,1)+i*864e5).toISOString().slice(0,10);pts.push([d,100+i]);ob.push(obs(d,100+i,101+i,99+i,100+i));}
  const big=ohlcRows({points:pts,observations:ob});
  assert.equal(big.rows.length,260);assert.equal(big.rows.at(-1)[0],pts.at(-1)[0]);assert.equal(big.maxSessions,260);
});

test('OH4 der Client reicht nur passende Zeilen durch, ohne Fülltage; ohne Tageswerte bleibt es bei null',()=>{
  const src=require('node:fs').readFileSync(join(root,'core/europe-market-data.js'),'utf8');
  assert.match(src,/ohlc: ohlcFor\(s\.ohlc, s\.points, points, s\.provenance && s\.provenance\.fill && s\.provenance\.fill\.dates\)/);
  assert.match(src,/function ohlcFor\(o, raw, shown, fillDates\)/);
});
