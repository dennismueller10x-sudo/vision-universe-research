// Monatliche Aktualisierung des Ratgebers (Owner 07.12.2026, docs/publishing/HANDBUCH.md §9 „Aktualisierung“):
// friert alle Beispielwerte zu einem Stichtag neu ein (ratgeber-inhalt/daten.json), baut die Index-Seiten-Daten neu
// (ratgeber-inhalt/indizes.json) und schreibt einen Bericht, welche Zahlen im Text sich dadurch ändern.
//   node landing/scripts/ratgeber-aktualisieren.mjs [--stichtag JJJJ-MM-TT] [--trocken] [--bericht DATEI.md]
// --trocken schreibt nichts außer dem Bericht. Aussagen ohne Zahl („wertvollste Firma“, „fast verdreifacht“) prüft der
// Mensch bzw. die Monatssitzung anhand des Berichts; der Bericht listet dafür die betroffenen Artikel.
import {readFileSync, writeFileSync, readdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {einfrieren, fondsVerzug} from './ratgeber-daten.mjs';
import {bauen} from './indizes-daten.mjs';
import {platzhalter} from './ratgeber.mjs';

const landing = fileURLToPath(new URL('../', import.meta.url));
const inhalt = resolve(landing, 'ratgeber-inhalt');
const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);

// Alle Textstellen mit Platzhaltern, gefüllt mit altem und neuem Stand; nur geänderte kommen in den Bericht.
export function textAenderungen(alt, neu) {
  const out = [];
  for (const f of readdirSync(resolve(inhalt, 'artikel')).filter((x) => x.endsWith('.json')).sort()) {
    const roh = readFileSync(resolve(inhalt, 'artikel', f), 'utf8');
    const stellen = [...roh.matchAll(/"((?:[^"\\]|\\.)*\{\{(?:[^"\\]|\\.)*)"/g)].map((m) => JSON.parse(`"${m[1]}"`));
    for (const s of stellen) {
      let a, b;
      try { a = platzhalter(s, alt); } catch (e) { a = `(alt nicht berechenbar: ${e.message})`; }
      try { b = platzhalter(s, neu); } catch (e) { b = `(FEHLER: ${e.message})`; }
      if (a !== b) out.push({artikel: f.replace(/\.json$/, ''), alt: a.replace(/<[^>]+>/g, ''), neu: b.replace(/<[^>]+>/g, '')});
    }
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const altDaten = JSON.parse(readFileSync(resolve(inhalt, 'daten.json'), 'utf8'));
  const altIdx = JSON.parse(readFileSync(resolve(inhalt, 'indizes.json'), 'utf8'));
  const neuDaten = einfrieren({stichtag: arg('--stichtag'), alt: altDaten});
  const neuIdx = bauen();
  const t = textAenderungen(altDaten, neuDaten);
  const artikel = [...new Set(t.map((x) => x.artikel))];
  const idx = neuIdx.indizes.map((i) => {
    const a = altIdx.indizes.find((x) => x.id === i.id);
    return `| ${i.id} | ${a?.stichtag} → ${i.stichtag} | ${a?.top[0]?.[0]} → ${i.top[0][0]} | ${a ? (a.top.slice(0, 10).reduce((s, x) => s + x[1], 0) * 100).toFixed(1) : '–'} % → ${(i.top.slice(0, 10).reduce((s, x) => s + x[1], 0) * 100).toFixed(1)} % |`;
  });
  // Nur Fonds, die ein Artikel zeigt (Scion ist eingestellt und steht in keiner Grafik).
  const gezeigt = [...new Set(readdirSync(resolve(inhalt, 'artikel')).flatMap((f) =>
    [...readFileSync(resolve(inhalt, 'artikel', f), 'utf8').matchAll(/"typ":\s*"fonds13f",\s*"fonds":\s*\[([^\]]*)\]/g)]
      .flatMap((m) => JSON.parse(`[${m[1]}]`))))];
  const verzug = fondsVerzug(neuDaten, gezeigt);
  const bericht = [
    `# Ratgeber-Aktualisierung: Stand ${altDaten.stand} → ${neuDaten.stand}`, '',
    `- Aktien: ${Object.keys(neuDaten.aktien).length}, KGV-Median ${altDaten.markt?.kgvMedian} → ${neuDaten.markt?.kgvMedian}`,
    `- Indexverläufe bis ${neuDaten.indizes.bis} (vorher ${altDaten.indizes?.bis}), 13F-Stichtage: ${Object.values(neuDaten.fonds).map((f) => `${f.name} ${f.stichtag}`).join(', ')}`,
    ...verzug.map((v) => `- **13F veraltet:** ${v.name} Stichtag ${v.stichtag}, fällig wäre ${v.soll}. Quelle hedgefonds/data/funds/${v.id}.json prüfen (neue Meldestelle, CIK in products/hedgefonds/producer/fund_meta.py).`),
    `- Kursreihen junger Börsengänge: ${Object.entries(neuDaten.serien).map(([k, p]) => `${k} bis ${p.at(-1)[0]}`).join(', ') || 'keine'}`, '',
    `## Geänderte Zahlen im Text (${t.length} Stellen in ${artikel.length} Artikeln)`, '',
    'Diese Artikel bitte auch auf Aussagen ohne Zahl prüfen (Reihenfolgen, „wertvollste“, „fast verdreifacht“, „niedriger als der Markt“):', '',
    ...artikel.map((a) => `- ${a}`), '',
    ...t.flatMap((x) => [`**${x.artikel}**`, `- vorher: ${x.alt.slice(0, 400)}`, `- neu: ${x.neu.slice(0, 400)}`, '']),
    '## Index-Seiten', '', '| Index | Stichtag | größte Position | Top 10 |', '|---|---|---|---|', ...idx, '',
  ].join('\n');
  const ziel = arg('--bericht');
  if (ziel) writeFileSync(resolve(ziel), bericht); else console.log(bericht);
  if (!process.argv.includes('--trocken')) {
    writeFileSync(resolve(inhalt, 'daten.json'), JSON.stringify(neuDaten, null, 1) + '\n');
    writeFileSync(resolve(inhalt, 'indizes.json'), JSON.stringify(neuIdx, null, 1) + '\n');
    console.error(`geschrieben: daten.json (Stand ${neuDaten.stand}), indizes.json (${neuIdx.indizes.length} Indizes)`);
  }
}
