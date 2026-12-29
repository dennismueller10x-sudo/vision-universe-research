#!/usr/bin/env node
/* Prueft jede Aussage einer Auswertung: jeder Beleg {accn, zitat} muss woertlich im Bericht stehen.
   Aufruf: node scripts/research/berichte/pruefen.mjs <auswertung.json> [--ziel=<ordner>] [--sauber=<datei>]
   --sauber schreibt die Fassung ohne unbelegte Aussagen. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { zitatPruefer } from "./text.mjs";

const arg = (n) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3);
const ziel = arg("ziel") || path.join(os.homedir(), ".cache/vu-berichte");
const liste = [].concat(JSON.parse(fs.readFileSync(process.argv[2], "utf8")));
const cache = new Map();
const pruefer = (accn) => {
  if (!cache.has(accn)) {
    const p = path.join(ziel, "text", accn + ".txt");
    cache.set(accn, /^[\d-]+$/.test(accn) && fs.existsSync(p) ? zitatPruefer(fs.readFileSync(p, "utf8")) : () => false);
  }
  return cache.get(accn);
};
let ok = 0, schlecht = 0;
for (const f of liste) f.aussagen = f.aussagen.filter((a) => {
  const falsch = (a.belege || []).filter((b) => !pruefer(b.accn)(b.zitat));
  if (a.belege?.length && !falsch.length) { ok++; return true; }
  schlecht++;
  console.log("UNBELEGT " + (f.ticker || f.id) + " | " + a.titel + (falsch[0] ? " | " + falsch[0].accn + ": " + String(falsch[0].zitat).slice(0, 140) : " | ohne Beleg"));
  return false;
});
/* Verbindungen (Feld "netz", LESEREGELN Punkt 8): gleiches Zitatgebot. */
for (const f of liste) if (f.netz) f.netz = f.netz.filter((v) => {
  if (pruefer(String(v.accn))(v.zitat || "")) { ok++; return true; }
  schlecht++; console.log("UNBELEGT NETZ " + (f.ticker || f.id) + " | " + v.firma + " | " + String(v.zitat).slice(0, 140));
  return false;
});
if (arg("sauber")) fs.writeFileSync(arg("sauber"), JSON.stringify(liste, null, 1));
console.log("belegt " + ok + ", unbelegt " + schlecht);
process.exit(schlecht ? 1 : 0);
