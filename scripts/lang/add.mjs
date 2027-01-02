/* node scripts/lang/add.mjs <modul|common> <datei.json> [--hide "<selektor>"]
   Fügt { "Deutsch": "Englisch" } zum Wörterbuch hinzu; vorhandene Einträge werden ersetzt, Wert null löscht.
   Steht ein Text schon gleich im gemeinsamen Wörterbuch, wird er im Modul nicht doppelt geführt. */
import fs from "node:fs";
import { COMMON, moduleFile, read, writeCommon, writeModule, problem } from "./lib.mjs";
const [mod, file, ...rest] = process.argv.slice(2);
if (!mod || !file) { console.error("Aufruf: add.mjs <modul|common> <datei.json>"); process.exit(1); }
const add = JSON.parse(fs.readFileSync(file, "utf8")), common = read(COMMON), d = mod === "common" ? common : read(moduleFile(mod));
let n = 0, bad = 0;
for (const [de, en] of Object.entries(add)) {
  const k = de.replace(/[\s\u00A0\u202F]+/g, " ").trim();
  if (en === null) { delete d.texts[k]; continue; }
  const p = problem(k, en);
  if (p) { bad++; console.error(`${p}: ${k} -> ${en}`); continue; }
  if (mod !== "common" && common.texts[k] === en) continue;
  d.texts[k] = en; n++;
}
for (let i = 0; i < rest.length; i++) if (rest[i] === "--hide") d.hide = [...new Set([...(d.hide || []), rest[++i]])];
if (mod === "common") writeCommon(d); else writeModule(mod, d);
console.log(`${mod}: ${n} übernommen, ${bad} abgelehnt, ${Object.keys(d.texts).length} gesamt`);
