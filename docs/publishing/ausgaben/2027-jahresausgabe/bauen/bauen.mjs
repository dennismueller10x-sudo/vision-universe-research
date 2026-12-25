// Baut die Jahresausgabe: Seiten, ausgabe.json, fakten.json und data.js aus den Modulen in bauen/.
//   node docs/publishing/ausgaben/2027-jahresausgabe/bauen/bauen.mjs [--nur id,id]   danach: node docs/publishing/system/build.mjs docs/publishing/ausgaben/2027-jahresausgabe --out <tmp>
import fs from 'node:fs';
import path from 'node:path';
import { hier, json } from './bausteine.mjs';
import { PORTRAETS, NEBENWERTE } from './portraets.mjs';
import { SEITEN, QUELLEN } from './heft.mjs';
const ziel = path.resolve(hier, '..'), nurArg = process.argv.indexOf('--nur'), nur = nurArg > 0 ? process.argv[nurArg + 1].split(',') : null;
const seiten = nur ? SEITEN.filter((s) => nur.some((n) => s.id.startsWith(n)) || s.id === 'impressum' || s.id === 'quellen') : SEITEN;
fs.rmSync(path.join(ziel, 'seiten'), { recursive: true, force: true }); fs.mkdirSync(path.join(ziel, 'seiten'));
const ids = new Set(SEITEN.map((s) => s.id));
if (ids.size !== SEITEN.length) throw new Error('doppelte Seiten-ID');
const nr = Object.fromEntries(SEITEN.map((s, i) => [s.id, String(i + 1)]));
for (const s of seiten) fs.writeFileSync(path.join(ziel, 'seiten', `${s.id}.html`), s.html.replace(/\{\{seite:([a-z0-9-]+)\}\}/g, (m, id) => { if (!nr[id]) throw new Error(`${s.id}: unbekannte Seite ${id}`); return nr[id]; }) + '\n');
const q = { ...QUELLEN };
for (const t of [...Object.keys(PORTRAETS), ...NEBENWERTE.map((x) => x[0])]) { const r = json(`aktie/reel-content/${t}.json`), b = (r.belege || []).find((x) => /10-K|Jahresbericht|20-F/.test(x.titel)) || r.belege[0]; q[`p-${t.toLowerCase()}`] = { medium: b.titel.replace(/\s*\(SEC\)/, ''), titel: b.titel, datum: `abgerufen ${b.abgerufen.split('-').reverse().join('.')}`, url: b.url, status: 'geprueft' }; }
const benutzt = new Set(seiten.flatMap((s) => s.q || []));
for (const id of benutzt) if (!q[id]) throw new Error('Quelle fehlt: ' + id);
// Kurzform für das Verzeichnis: ein Eintrag je Zeile, voller Titel und Link stehen in fakten.json
for (const id of benutzt) { const x = q[id], m = String(x.datum).match(/(\d{1,2})\.20(\d\d)/), d = m ? `${m[1].padStart(2, '0')}/${m[2]}` : String(x.datum).match(/20\d\d/)?.[0] || ''; q[id] = { ...x, kurz: `${x.medium.replace(/\s*\(.*$/, '').replace(/:? (Jahresbericht|Form 10-K).*$/, '').replace(/^SEC: Meldungen von /, '').replace('Vision Universe', 'Vision Univ.').replace(/ über (SEC|NPR|Fortune).*$/, '').replace(/[,:/].*$/, '').trim().slice(0, 15).trim()} ${d}` }; }
fs.writeFileSync(path.join(ziel, 'fakten.json'), '{\n "quellen": {\n' + Object.entries(q).filter(([k]) => benutzt.has(k)).map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + '\n },\n "zitate": {}\n}\n');
const kopf = { reihe: 'Aktienjahr 2027', pdf: 'aktienjahr-2027.pdf', nummer: 2027, ohneNr: true, datum: '2026-12-25', datumText: 'Jahresausgabe', kw: 52, redaktionsschlussText: '25.12.2026', datenstandText: 'Donnerstag, 24.12.2026', datenstandKurz: '24.12.' };
fs.writeFileSync(path.join(ziel, 'ausgabe.json'), '{\n' + Object.entries(kopf).map(([k, v]) => ` ${JSON.stringify(k)}: ${JSON.stringify(v)}`).join(',\n') + ',\n "seiten": [\n' + seiten.map((s) => '  ' + JSON.stringify({ id: s.id, quellen: s.q && s.q.length ? [...new Set(s.q)] : false, ...(s.toc ? { toc: s.toc } : {}), ...(s.weiss ? { weissraum: false } : {}) })).join(',\n') + '\n ]\n}\n');
fs.writeFileSync(path.join(ziel, 'data.js'), 'window.VU_DATA={"snapshot":{"kurse":"2026-12-24"},"cards":{}};\n');
console.log(seiten.length, 'Seiten');
