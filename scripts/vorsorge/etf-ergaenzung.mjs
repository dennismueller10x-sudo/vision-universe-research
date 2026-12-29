#!/usr/bin/env node
/* Vorsorge · ETF-Ergaenzung (Owner 22.12.2026: „keine Luecken, Vanguard FTSE All-World muss vollstaendig rein“).

   Einige Emittenten (Vanguard, Invesco, Fidelity u. a.) sperren die Rechenzentren der GitHub-Runner; der Sammler im
   Datenlauf bekommt dort 403/406. Dieselben oeffentlichen Seiten antworten von anderswo normal. Dieses Skript laeuft
   ausserhalb von GitHub Actions (geplante Claude-Sitzung, woechentlich vor dem Datenlauf) und erhebt nur die Luecken:

     ziele    --universe <universe.json> --lauf <Sammlerstand des letzten Datenlaufs> --out <ziele.txt>
              EU-ETFs, bei denen der Lauf keinen Datensatz, keine Kosten, keine Risikoklasse, keine Ertragsverwendung
              oder keine Bestaende hat.
     filtern  --lauf <dir> --neu <dir> --out <dir>
              behaelt aus dem neuen Sammlerstand nur, was der Lauf nicht hat (fonds.json, bestaende.json.gz).
              Keine NAV-Reihen (bleiben privat).

   Der Datenlauf (vorsorge-etf-welt.yml, Schritt „ETF-Welt bauen“) liest den Zweig data/etf-ergaenzung vor seinem
   eigenen Sammlerstand; build-ucits.mjs fuehrt feldweise zusammen, der Lauf gewinnt, wo er Werte hat.
   Gleiche Abrufregeln wie der Sammler: eigener User-Agent, Abstand je Emittent, kein Umgehen von Sperren. */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";

const EU = /^(IE|LU|DE|FR|AT|NL|BE|ES|IT|PT|FI|SE|DK|NO|LI|GB|JE|GG|MT)/;
const J = (p) => existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : existsSync(p + ".gz") ? JSON.parse(gunzipSync(readFileSync(p + ".gz")).toString("utf8")) : null;

/** Felder, deren Fehlen einen ETF in der App ausblendet oder die Positionsliste leer laesst. */
export function luecken(f, b) {
  const l = [];
  if (!f) return ["datensatz"];
  if (f.ter == null && f.laufendeKosten == null) l.push("kosten");
  if (f.sri == null) l.push("risikoklasse");
  if (!f.ertragsverwendung) l.push("ertrag");
  if (!(b?.positionen?.length)) l.push("bestaende");
  return l;
}

export function ziele(universe, laufFonds, laufBest) {
  const byIsin = new Map(laufFonds.map((f) => [f.isin, f]));
  return universe.rows.map((r) => r.isin).filter((i) => EU.test(i) && luecken(byIsin.get(i), laufBest[i]).length);
}

/** Nur die Werte des neuen Stands, die dem Lauf fehlen. */
export function filtern(laufFonds, laufBest, neuFonds, neuBest) {
  const lauf = new Map(laufFonds.map((f) => [f.isin, f]));
  const fonds = [], best = {};
  for (const f of neuFonds) {
    const alt = lauf.get(f.isin);
    const vorher = luecken(alt, laufBest[f.isin]), nachher = luecken(f, neuBest[f.isin]);
    if (nachher.length >= vorher.length && vorher.every((x) => nachher.includes(x))) continue; // bringt nichts
    const { wertentwicklung, ...rest } = f; // NAV-Wertentwicklung nur, wenn der Lauf keine hat
    fonds.push(alt?.wertentwicklung ? rest : f);
    if (neuBest[f.isin]?.positionen?.length && !laufBest[f.isin]?.positionen?.length) best[f.isin] = neuBest[f.isin];
  }
  return { fonds, best };
}

function args(argv) { const o = {}; for (let i = 3; i < argv.length; i++) { const k = argv[i].replace(/^--/, ""); o[k] = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true"; } return o; }

function main() {
  const cmd = process.argv[2], a = args(process.argv);
  const lauf = J(join(a.lauf, "fonds.json")) || [], laufBest = J(join(a.lauf, "bestaende.json")) || {};
  const laufFonds = Array.isArray(lauf) ? lauf : lauf.fonds;
  if (cmd === "ziele") {
    const z = ziele(J(a.universe), laufFonds, laufBest);
    writeFileSync(a.out, z.join(","));
    console.log(`Ziele: ${z.length} EU-ETFs mit Luecken im Datenlauf`);
  } else if (cmd === "filtern") {
    const nf = J(join(a.neu, "fonds.json")) || [], nb = J(join(a.neu, "bestaende.json")) || {};
    const { fonds, best } = filtern(laufFonds, laufBest, Array.isArray(nf) ? nf : nf.fonds, nb);
    mkdirSync(a.out, { recursive: true });
    writeFileSync(join(a.out, "fonds.json"), JSON.stringify(fonds));
    writeFileSync(join(a.out, "bestaende.json.gz"), gzipSync(JSON.stringify(best)));
    writeFileSync(join(a.out, "README.md"), `# ETF-Ergaenzung\n\nErzeugt von scripts/vorsorge/etf-ergaenzung.sh am ${new Date().toISOString().slice(0, 10)}: ${fonds.length} Fonds, ${Object.keys(best).length} Bestandslisten.\nGelesen von .github/workflows/vorsorge-etf-welt.yml (Bau). Nicht von Hand aendern.\n`);
    console.log(`Ergaenzung: ${fonds.length} Fonds, ${Object.keys(best).length} Bestandslisten`);
  } else throw Error("ziele | filtern");
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
