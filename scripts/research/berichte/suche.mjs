#!/usr/bin/env node
/* Sucht in beiden Jahresberichten einer Firma. Aufruf: suche.mjs <TICKER> <regex> [--n=6] [--breite=220] [--ziel=<ordner>] */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const [t, muster] = process.argv.slice(2).filter((a) => !a.startsWith("--")), ziel = arg("ziel", path.join(os.homedir(), ".cache/vu-breit"));
const f = JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8")).firmen.find((x) => x.ticker === t);
if (!f || !muster) { console.error("Firma unbekannt oder Muster fehlt"); process.exit(2); }
const re = new RegExp(muster, "gi"), n = Number(arg("n", "6")), w = Number(arg("breite", "220"));
f.berichte.slice(0, 2).forEach((b, i) => {
  const s = fs.readFileSync(path.join(ziel, "text", b.accn + ".txt"), "utf8"), m = [...s.matchAll(re)];
  console.log("== " + (i ? "ALT " : "NEU ") + b.accn + " bis " + b.periode + ": " + m.length + " Treffer");
  for (const x of m.slice(0, n)) console.log("  ... " + s.slice(Math.max(0, x.index - w), x.index + x[0].length + w).replace(/\n/g, " | "));
});
