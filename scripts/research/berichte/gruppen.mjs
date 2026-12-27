#!/usr/bin/env node
/* Teilt die Firmen des grossen Laufs in Lesegruppen: gruppen/<nnn>.txt mit je --je Kuerzeln, nach Lesestoff ausgeglichen.
   Ohne die bereits tief gelesenen Firmen. Mit --block=<n>: groesste Firmen zuerst (Marktwert aus
   auswahl.json), ausgeglichen nur innerhalb von je n Gruppen; Mantelgesellschaften (Branche „Blank Checks“) bleiben weg.
   Aufruf: gruppen.mjs --ziel=<ordner> [--je=12] [--block=20] [--ohne=AAPL,NVDA,TSLA] */
import fs from "node:fs";
import path from "node:path";
const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const ziel = arg("ziel"), je = Number(arg("je", "12")), ohne = new Set(arg("ohne", "").split(","));
const block = Number(arg("block", "0")), F = new Map(block ? JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8")).firmen.map((f) => [f.ticker, f]) : []);
const l = fs.readdirSync(path.join(ziel, "lesen")).map((f) => [f.slice(0, -3), fs.statSync(path.join(ziel, "lesen", f)).size]).filter(([t]) => !ohne.has(t) && !/blank check/i.test(F.get(t)?.branche || ""));
const nachGroesse = (a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1), g = [];
if (block) l.sort((a, b) => (F.get(b[0])?.wert || 0) - (F.get(a[0])?.wert || 0) || (a[0] < b[0] ? -1 : 1));
for (let von = 0, m = block ? block * je : l.length || 1; von < l.length; von += m) {
  const teil = l.slice(von, von + m).sort(nachGroesse), n = Math.ceil(teil.length / je), h = Array.from({ length: n }, () => []);
  teil.forEach((x, i) => h[Math.floor(i / n) % 2 ? n - 1 - (i % n) : i % n].push(x));
  g.push(...h);
}
const n = g.length;
fs.rmSync(path.join(ziel, "gruppen"), { recursive: true, force: true });
fs.mkdirSync(path.join(ziel, "gruppen")); fs.mkdirSync(path.join(ziel, "auswertung"), { recursive: true });
g.forEach((x, i) => fs.writeFileSync(path.join(ziel, "gruppen", String(i + 1).padStart(3, "0") + ".txt"), x.map((y) => y[0]).join("\n") + "\n"));
console.log(l.length + " Firmen in " + n + " Gruppen, Lesestoff je Gruppe " + Math.min(...g.map((x) => x.reduce((s, y) => s + y[1], 0))) + " bis " + Math.max(...g.map((x) => x.reduce((s, y) => s + y[1], 0))) + " Zeichen");
