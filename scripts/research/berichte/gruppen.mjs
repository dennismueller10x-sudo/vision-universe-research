#!/usr/bin/env node
/* Teilt die Firmen des grossen Laufs in Lesegruppen: gruppen/<nnn>.txt mit je --je Kuerzeln, nach Lesestoff ausgeglichen.
   Ohne die bereits tief gelesenen Firmen. Aufruf: gruppen.mjs --ziel=<ordner> [--je=12] [--ohne=AAPL,NVDA,TSLA] */
import fs from "node:fs";
import path from "node:path";
const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const ziel = arg("ziel"), je = Number(arg("je", "12")), ohne = new Set(arg("ohne", "").split(","));
const l = fs.readdirSync(path.join(ziel, "lesen")).map((f) => [f.slice(0, -3), fs.statSync(path.join(ziel, "lesen", f)).size]).filter(([t]) => !ohne.has(t)).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1));
const n = Math.ceil(l.length / je), g = Array.from({ length: n }, () => []);
l.forEach((x, i) => g[Math.floor(i / n) % 2 ? n - 1 - (i % n) : i % n].push(x));
fs.rmSync(path.join(ziel, "gruppen"), { recursive: true, force: true });
fs.mkdirSync(path.join(ziel, "gruppen")); fs.mkdirSync(path.join(ziel, "auswertung"), { recursive: true });
g.forEach((x, i) => fs.writeFileSync(path.join(ziel, "gruppen", String(i + 1).padStart(3, "0") + ".txt"), x.map((y) => y[0]).join("\n") + "\n"));
console.log(l.length + " Firmen in " + n + " Gruppen, Lesestoff je Gruppe " + Math.min(...g.map((x) => x.reduce((s, y) => s + y[1], 0))) + " bis " + Math.max(...g.map((x) => x.reduce((s, y) => s + y[1], 0))) + " Zeichen");
