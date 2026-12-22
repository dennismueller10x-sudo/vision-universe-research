// Europa 1T „Letzter Handelstag“ und 1W aus fünf Handelstagen (Owner 20.12.2026: „Ja, dann setzt das so um für einen Tag,
// das finde ich gut.“). Die US-Regeln (Intraday-Gate vor Daten, Variante G) bleiben unverändert.
import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const E=require('../engines/europe-detail.js');
const Ranges=require('../../quant/engines/chart-ranges.js');

const WOCHE=[['2026-12-10',178.5],['2026-12-11',183.1],['2026-12-14',184.9],['2026-12-15',184.2],['2026-12-16',179.08],['2026-12-17',183.34],['2026-12-18',187.2]];

test('ELT1 letzter Handelstag ohne Tagesbalken: Schluss und Veränderung zum Vortagesschluss, kein Eröffnung/Hoch/Tief',()=>{
  const t=E.lastSession(WOCHE);
  assert.equal(t.date,'2026-12-18');
  assert.equal(t.close,187.2);
  assert.equal(t.previousDate,'2026-12-17');
  assert.equal(t.previousClose,183.34);
  assert.equal(t.change,3.86);
  assert.ok(Math.abs(t.changePct-(187.2/183.34-1)*100)<1e-9);
  assert.equal(t.ohlc,false);assert.equal(t.fill,false);
  assert.equal(t.open,null);assert.equal(t.high,null);assert.equal(t.low,null);
  assert.equal(E.lastSession([]),null);
  const einer=E.lastSession([['2026-12-18',10]]);
  assert.equal(einer.close,10);assert.equal(einer.previousClose,null);assert.equal(einer.changePct,null);
});

test('ELT2 Eröffnung, Hoch, Tief nur aus einem gültigen Tagesbalken desselben Tages mit demselben Schluss',()=>{
  const bar={date:'2026-12-18',open:184,high:188.1,low:183.5,close:187.2};
  const t=E.lastSession(WOCHE,{bar});
  assert.equal(t.ohlc,true);
  assert.deepEqual([t.open,t.high,t.low,t.close],[184,188.1,183.5,187.2]);
  assert.equal(E.lastSession(WOCHE,{bar:{...bar,date:'2026-12-17'}}).ohlc,false,'anderer Tag');
  assert.equal(E.lastSession(WOCHE,{bar:{...bar,high:186}}).ohlc,false,'Hoch unter dem Schluss');
  assert.equal(E.lastSession(WOCHE,{bar:{...bar,low:187.5}}).ohlc,false,'Tief über der Eröffnung');
  assert.equal(E.lastSession(WOCHE,{bar:{...bar,close:187.3}}).ohlc,false,'anderer Schluss als die Reihe');
  assert.equal(E.lastSession(WOCHE,{bar:{...bar,open:null}}).ohlc,false,'unvollständig');
});

test('ELT3 ergänzter Schlusskurs (provenance.fill): nur Schluss und Veränderung, auch wenn ein Balken mitkäme',()=>{
  const bar={date:'2026-12-18',open:184,high:188.1,low:183.5,close:187.2};
  const t=E.lastSession(WOCHE,{fillDates:['2026-12-18'],bar});
  assert.equal(t.fill,true);assert.equal(t.ohlc,false);
  assert.equal(t.open,null);assert.equal(t.high,null);assert.equal(t.low,null);
  assert.equal(t.close,187.2);assert.equal(t.change,3.86);
  assert.equal(E.lastSession(WOCHE,{fillDates:['2026-12-17']}).fill,false,'nur der letzte Tag zählt');
  // Die Füllung aus der Herkunft der Reihe (europe-close-fill-1), wie die Seite sie bekommt.
  const cf=E.closeFill({fill:{closeOnly:true,dates:['2026-12-18']}},WOCHE);
  assert.equal(E.lastSession(WOCHE,{fillDates:cf.dates}).fill,true);
});

test('ELT4 1W: die letzten fünf Handelstage als echte Schlüsse plus der Schluss davor (sechs Punkte)',()=>{
  const w=E.lastWeek(WOCHE);
  assert.equal(w.available,true);assert.equal(w.sessions,5);
  assert.deepEqual(w.points,WOCHE.slice(-6));
  assert.equal(w.from,'2026-12-11');assert.equal(w.to,'2026-12-18');
  // Feiertagswoche: fünf Handelstage reichen über mehr als sieben Kalendertage und bleiben fünf echte Schlüsse.
  const fest=[['2026-12-21',1],['2026-12-22',2],['2026-12-23',3],['2026-12-28',4],['2026-12-29',5],['2026-12-30',6]];
  const f=E.lastWeek(fest);
  assert.equal(f.available,true);assert.equal(f.points.length,6);assert.equal(f.from,'2026-12-21');
  // Lücke: sechs Schlüsse über mehr als 14 Kalendertage sind keine Woche.
  const luecke=[['2026-11-20',1],['2026-12-14',2],['2026-12-15',3],['2026-12-16',4],['2026-12-17',5],['2026-12-18',6]];
  assert.equal(E.lastWeek(luecke).available,false);
  assert.match(E.lastWeek(luecke).message,/fehlen Schlusskurse/);
  assert.equal(E.lastWeek(WOCHE.slice(-5)).available,false,'zu kurz');
  // Nichts wird erfunden: jeder Punkt stammt aus der Reihe.
  for(const p of w.points)assert.ok(WOCHE.some(q=>q[0]===p[0]&&q[1]===p[1]));
});

test('ELT5 US unverändert: das Intraday-Gate steht weiter vor den Daten, 1T entsteht nie aus Tagesschlüssen',()=>{
  const eod=WOCHE.map(([date,close])=>({date,close}));
  const aus=Ranges.selectRange('1D',{eod,intraday:[]},{gates:{}});
  assert.equal(aus.ok,false);assert.equal(aus.reason,'gateDisabled');
  const an=Ranges.selectRange('1D',{eod,intraday:[]},{gates:{ENABLE_LIVE_MARKET_DATA:true}});
  assert.equal(an.ok,false);assert.equal(an.reason,'noIntradayData');
  const detail=readFileSync(new URL('../ui/detail.js',import.meta.url),'utf8');
  // Der Europa-Pfad hängt an der Region; außerhalb Europas bleibt 1T der Tagesverlauf (zeichneIntraday, Variante G).
  assert.match(detail,/function europaLetzterTag\(state\) \{\s*var E = D\.EuropeDetail;\s*if \(!state \|\| !state\.detail \|\| state\.detail\.region !== "EUROPE"/);
  assert.match(detail,/if \(europaTag\) eintag = \{ id: "1D", label: "1T", available: true, message: "", europe: true \};/);
  assert.match(detail,/if \(state\.range === "1D"\) \{ if \(eintag\.europe\) zeichneLetzterTag\(state, chartBox, paneHost, controls\); else zeichneIntraday\(state, chartBox, paneHost, controls\); return; \}/);
  assert.match(detail,/function europaWoche\(state\) \{[\s\S]{0,80}state\.detail\.region === "EUROPE"/);
  // Tageswerte (europe-ohlc-1) aus der Reihe: nur die Zeile des letzten Tages, mit dem Schluss der Reihe; lastSession prüft sie.
  assert.match(detail,/ohlc: data\.ohlc \|\| null \}/);
  assert.match(detail,/state\.europeOhlc = loaded\.ohlc \|\| null;/);
  assert.match(detail,/var bar = zeile \? \{ date: zeile\[0\], open: zeile\[1\], high: zeile\[2\], low: zeile\[3\], close: letzt\[1\] \} : null;/);
  // Der Europa-1T zeichnet keine Linie: die Tagesspanne aus assets/vu-tagesspanne.js (Owner 22.12.2026), kein Pfad im Tag.
  const spanne=detail.slice(detail.indexOf('function tagesSpanne('),detail.indexOf('function ueberblickUS('));
  assert.match(spanne,/VUAktieTagesspanne/);
  assert.doesNotMatch(readFileSync(new URL('../../assets/vu-tagesspanne.js',import.meta.url),'utf8'),/createElementNS\(ns, "path"|mk\("path"/);
  assert.doesNotMatch(detail.slice(detail.indexOf('function zeichneLetzterTag('),detail.indexOf('function tagesSpanne(')),/VUDayChart|renderIntraday|gemeinsamerChart/);
});
