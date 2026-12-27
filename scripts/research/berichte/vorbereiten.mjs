#!/usr/bin/env node
/* Aus den Rohberichten (holen.mjs): Klartext, Abschnitte und je Firma der Vergleich der zwei neuesten 10-K (Item 1, 1A, 3, 7).
   Schreibt nur nach --ziel. Aufruf: node scripts/research/berichte/vorbereiten.mjs [--ziel=<ordner>] */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { klartext, abschnitte, neueSaetze, saetze } from "./text.mjs";

const ziel = (process.argv.find((a) => a.startsWith("--ziel=")) || "").slice(7) || path.join(os.homedir(), ".cache/vu-berichte");
const { firmen } = JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8"));
for (const d of ["text", "vergleich"]) fs.mkdirSync(path.join(ziel, d), { recursive: true });
const bericht = [];
for (const f of firmen) {
  const id = f.ticker || "CIK" + Number(f.cik), teile = [];
  for (const b of f.berichte) {
    const roh = ["htm", "txt"].map((e) => path.join(ziel, "roh", b.accn + "." + e)).find((p) => fs.existsSync(p));
    if (!roh) { bericht.push({ id, accn: b.accn, fehlt: true }); continue; }
    const text = klartext(fs.readFileSync(roh, "utf8")), a = abschnitte(text);
    fs.writeFileSync(path.join(ziel, "text", b.accn + ".txt"), text);
    bericht.push({ id, typ: b.typ, eingereicht: b.eingereicht, accn: b.accn, zeichen: text.length,
      items: Object.fromEntries(["1", "1A", "3", "7"].map((k) => [k, a[k]?.length || 0])) });
    if (b.typ === "10-K") teile.push({ b, a });
  }
  if (teile.length < 2) continue;
  const [neu, alt] = teile, o = { id, name: f.name, gruppe: f.gruppe, neu: neu.b, alt: alt.b, items: {} };
  for (const k of ["1", "1A", "3", "7"]) {
    if (!neu.a[k] || !alt.a[k]) { o.items[k] = null; continue; }
    const dazu = neueSaetze(neu.a[k], alt.a[k]), weg = neueSaetze(alt.a[k], neu.a[k]);
    o.items[k] = { saetzeNeu: saetze(neu.a[k]).length, saetzeAlt: saetze(alt.a[k]).length, dazu, weg };
  }
  fs.writeFileSync(path.join(ziel, "vergleich", id + ".json"), JSON.stringify(o, null, 1));
}
fs.writeFileSync(path.join(ziel, "vorbereitung.json"), JSON.stringify(bericht, null, 1));
const da = bericht.filter((x) => !x.fehlt);
console.log("Berichte " + da.length + ", fehlend " + (bericht.length - da.length) + ", ohne Risikokapitel " + da.filter((x) => x.typ === "10-K" && x.items["1A"] < 2000).length);
