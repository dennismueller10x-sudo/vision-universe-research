import { B, seite, voll, kopf, text, karte, zahl, raster, punkte, tabelle, block, klein, auftakt, balken, saeulen, kette, fuell, merke, zitat, nummern, mot } from './bausteine.mjs';
import { karten, faktoren, mrd, nm } from './aktien.mjs';
import { firma, reiheBar, cred } from './portraets.mjs';
const RUN = 'Titelthema Robotik', IM = B.h('roboter-frei.webp'), AUF = [mot('robotik-auftakt.jpg', B.h('cover-roboter-explosion.jpg'))[0], '50% 60%'];
const mini = (t, u) => { const b = reiheBar(firma(t).umsatz.slice(-6), { W: 60, H: 30, fs: 3.7, alle: false }); return `<div><div style="font-size:10.5pt;font-weight:900">${nm(t)}</div><div class="mu" style="font-size:7.8pt">${u} · ${b.e}</div>${b.svg}</div>`; };
// Aufgeschraubt: Roboter über den Bund, je vier Bauteile pro Seite. Punkte zeigen auf das Teil im Bild.
const TEILE = [
  { s: 0, i: 0, n: 1, t: 'Gehirn', x: 'Ein Rechner im Rumpf oder Kopf verarbeitet Bilder und plant die Bewegung, viele Male pro Sekunde.', a: 'Nvidia · Ambarella', p: [330, 120] },
  { s: 0, i: 1, n: 3, t: 'Muskeln', x: 'Elektromotoren mit Getriebe sitzen in jedem Gelenk. Sie müssen stark, leicht und leise sein.', a: 'Novanta · Allient · Regal Rexnord', p: [300, 480] },
  { s: 0, i: 2, n: 5, t: 'Gelenke', x: 'Lager halten Millionen Bewegungen aus. Schon ein Hauch Spiel macht die Hand ungenau.', a: 'Timken · RBC Bearings', p: [130, 800] },
  { s: 0, i: 3, n: 7, t: 'Magnete', x: 'Seltene Erden machen kleine Motoren kräftig. Der größte Teil der Verarbeitung sitzt in China.', a: 'MP Materials', p: [300, 1050] },
  { s: 1, i: 0, n: 2, t: 'Augen', x: 'Kameras und Laser messen den Raum. Daraus entsteht ein dreidimensionales Bild der Umgebung.', a: 'onsemi · Ouster · Cognex', p: [515, 215] },
  { s: 1, i: 1, n: 4, t: 'Energie', x: 'Akku und Leistungschips verteilen den Strom. Sie entscheiden, wie lange eine Schicht dauert.', a: 'Texas Instruments · STMicro', p: [510, 600] },
  { s: 1, i: 2, n: 6, t: 'Nerven', x: 'Sensoren melden Lage, Drehzahl und Druck. Ohne sie zerdrückt die Hand das Ei.', a: 'Allegro · Analog Devices · TE', p: [590, 850] },
  { s: 1, i: 3, n: 8, t: 'Der ganze Roboter', x: 'Einer muss alles zusammenbauen und die Software dazu schreiben. Das ist der schwerste Teil.', a: 'Tesla · Figure (nicht an der Börse)', p: [560, 1330] },
];
const schraub = (s) => { const WB = 82, q = WB / 792, X0 = s ? -41 : 155, Y0 = 6; // Mitte des Roboters liegt im Bund
  const P = (p) => [X0 + p[0] * q, Y0 + p[1] * q]; const bx = s ? 62 : 0, W = 82;
  return `<div style="position:relative;height:238mm"><img src="${IM}" alt="" style="position:absolute;left:${X0}mm;top:${Y0}mm;width:${WB}mm"><svg viewBox="0 0 196 238" style="position:absolute;left:0;top:0;width:196mm;height:238mm;overflow:visible">${TEILE.filter((t) => t.s === s).map((t) => { const [ax, ay] = P(t.p), y = 6 + t.i * 59, ex = s ? bx + 46 : W; return `<polyline points="${s ? bx + 0 : ex},${y} ${s ? bx - 5 : ex + 5},${y} ${ax.toFixed(1)},${ay.toFixed(1)}" fill="none" stroke="#000" stroke-width=".6"/><circle cx="${ax.toFixed(1)}" cy="${ay.toFixed(1)}" r="2.1" fill="#c8f531" stroke="#000" stroke-width=".6"/>`; }).join('')}</svg>${TEILE.filter((t) => t.s === s).map((t) => `<div style="position:absolute;left:${bx}mm;top:${6 + t.i * 59}mm;width:${W}mm;border-top:.6mm solid #000;padding-top:2.5mm"><div style="display:flex;gap:2.5mm;align-items:center"><span style="background:#000;color:var(--lime);font-weight:900;font-size:13pt;width:9mm;height:9mm;border-radius:50%;display:flex;align-items:center;justify-content:center;flex:none">${t.n}</span><span class="hm" style="font-size:19pt">${t.t}</span></div><div style="font-size:9.6pt;line-height:1.4;margin-top:2mm">${t.x}</div><div style="font-size:9.4pt;font-weight:900;margin-top:2mm;background:var(--lime);display:inline-block;padding:1mm 2mm">${t.a}</div></div>`).join('')}</div>`; };
export const robotikTeil = (P) => [
  voll('robotik-auftakt', `<div class="bleed" style="background:var(--lime)"></div><div style="position:absolute;left:0;right:0;top:0;height:209mm;background:url(${AUF[0]}) ${AUF[1]}/cover no-repeat"></div><div style="position:absolute;left:0;right:0;top:208mm;bottom:0;background:#000"></div><div style="position:absolute;left:14mm;top:22mm;width:100mm"><span style="background:#000;color:#fff;font-size:12pt;font-weight:900;padding:1.6mm 3.5mm">Titelthema</span><div style="font-size:21pt;font-weight:900;letter-spacing:-.04em;line-height:1;margin-top:8mm;width:62mm">Erst hat die KI<br>lesen gelernt.<br>Dann sprechen.<br>Jetzt lernt<br>sie gehen.</div></div><div style="position:absolute;left:14mm;right:14mm;top:198mm"><div style="font-size:78pt;font-weight:900;letter-spacing:-.065em;line-height:.84;color:#fff"><span style="background:#000;padding:2mm 3mm 0 0">DIE ROBOTER</span><br><span style="color:var(--lime)">KOMMEN</span></div><div style="font-size:14.5pt;font-weight:800;line-height:1.25;margin-top:5mm;color:#fff;max-width:160mm">Sie lernen sehen, greifen und verstehen. Damit verlässt die KI den Bildschirm und betritt unsere Welt.</div></div><span class="imgnote" style="right:14mm;top:8mm;color:#000">KI-Bild</span>`, { toc: { rubrik: 'Titelthema', titel: 'Die Roboter kommen' } }),
  P.these(RUN),
  ...P.warum(RUN),
  seite('robotik-schraub-1', RUN, `${kopf('Aufgeschraubt', 'Was in einem<br>Roboter steckt', '', { fs: 30 })}${schraub(0)}`, { q: ['vu'], toc: { rubrik: 'Titelthema', titel: 'Aufgeschraubt' }, just: 'flex-start', gap: '2mm' }),
  seite('robotik-schraub-2', RUN, `<div style="padding-left:62mm"><div class="sub" style="font-size:11pt">Acht Bauteile, acht Geschäfte. Unter jedem Teil stehen börsennotierte Firmen, die solche Technik herstellen. Belegt ist das Bauteil, nicht eine Lieferung an Tesla oder Figure.</div><div class="xs mu" style="margin-top:1mm">KI-Bild. Auswahl zur Recherche, keine Empfehlung.</div></div>${schraub(1)}`, { q: ['vu'], just: 'flex-start', gap: '3mm' }),
  ...P.stand(RUN, mini),
  ...P.plaetze(RUN, mini),
  ...P.portraets,
  ...P.rennen(RUN),
  P.bulle(RUN),
  P.app,
];
