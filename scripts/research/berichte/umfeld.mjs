#!/usr/bin/env node
/* Fuer die Gegenpruefung: jede Aussage einer Auswertung mit dem Umfeld ihrer Zitate. Aufruf: umfeld.mjs <auswertung.json> [--ab=0] [--firmen=4] [--breite=450] [--ziel=<ordner>] */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normal } from "./text.mjs";
const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const ziel = arg("ziel", path.join(os.homedir(), ".cache/vu-breit")), w = Number(arg("breite", "450")), ab = Number(arg("ab", "0"));
const flach = (s) => normal(s).replace(/\s+/g, " ");
const alle = JSON.parse(fs.readFileSync(process.argv[2], "utf8"));
console.log(alle.length + " Firmen in der Datei");
for (const f of alle.slice(ab, ab + Number(arg("firmen", "4")))) {
  console.log("\n######## " + f.id + " " + f.name + "\nKURZ: " + f.kurz);
  const c = {};
  f.aussagen.forEach((a, i) => {
    console.log("\n[" + i + "] " + a.bereich + " " + a.jahr + " | " + a.titel + " | " + a.text);
    for (const b of a.belege) {
      const t = (c[b.accn] ||= flach(fs.readFileSync(path.join(ziel, "text", b.accn + ".txt"), "utf8"))), p = t.toLowerCase().indexOf(flach(b.zitat).trim().toLowerCase());
      console.log("  <" + b.accn + "> " + (p < 0 ? "NICHT GEFUNDEN" : t.slice(Math.max(0, p - w), p) + " >>>" + t.slice(p, p + b.zitat.length) + "<<< " + t.slice(p + b.zitat.length, p + b.zitat.length + w)));
    }
  });
}
