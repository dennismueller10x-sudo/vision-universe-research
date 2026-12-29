#!/usr/bin/env node
/* Baut die Befunde der Gegenpruefung ein: auswertung/<nnn>.json + pruefung/<nnn>.json -> fertig/<nnn>.json.
   Eine Korrektur gilt nur, wenn Titel und Nummer passen und alle Zitate woertlich im Bericht stehen; sonst wird sie als OFFEN gemeldet.
   Aufruf: uebernehmen.mjs --ziel=<ordner> [--nur=001,002] */
import fs from "node:fs";
import path from "node:path";
import { zitatPruefer } from "./text.mjs";

export function einbauen(firmen, pruefung, belegt) {
  const s = { geprueft: pruefung.geprueft, falsch: 0, ungenau: 0, ersetzt: 0, geloescht: 0, offen: [] }, weg = new Set();
  for (const k of pruefung.beanstandet || []) {
    s[k.urteil === "falsch" ? "falsch" : "ungenau"]++;
    const f = firmen.find((x) => x.id === k.id), offen = (g) => s.offen.push(k.id + " [" + k.index + "] " + g);
    if (!f) { offen("Firma fehlt"); continue; }
    if (k.index === -1) {
      if (!k.text_neu) { offen("Kurztext ohne neuen Text"); continue; }
      f.kurz = k.text_neu; s.ersetzt++; continue;
    }
    const a = f.aussagen[k.index]?.titel === k.titel ? f.aussagen[k.index] : f.aussagen.find((x) => x.titel === k.titel);
    if (!a) { offen("Titel nicht gefunden: " + k.titel); continue; }
    if (k.aktion === "loeschen") { weg.add(a); s.geloescht++; continue; }
    const b = k.beleg_neu?.length ? k.beleg_neu : a.belege, fehlt = b.find((x) => !belegt(x.accn, x.zitat));
    if (!k.text_neu || fehlt) { offen(fehlt ? "Zitat nicht im Bericht: " + fehlt.zitat.slice(0, 100) : "kein neuer Text"); continue; }
    a.titel = k.titel_neu || a.titel; a.text = k.text_neu; a.belege = b.map(({ accn, zitat }) => ({ accn, zitat })); a.korrigiert = k.urteil; s.ersetzt++;
  }
  for (const f of firmen) f.aussagen = f.aussagen.filter((a) => !weg.has(a));
  return s;
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3), ziel = arg("ziel"), nur = arg("nur").split(",").filter(Boolean);
  const lies = (...p) => JSON.parse(fs.readFileSync(path.join(ziel, ...p), "utf8")), sum = { gruppen: 0, firmen: 0, aussagen: 0, geprueft: 0, falsch: 0, ungenau: 0, ersetzt: 0, geloescht: 0, offen: 0 };
  fs.mkdirSync(path.join(ziel, "fertig"), { recursive: true });
  for (const d of fs.readdirSync(path.join(ziel, "pruefung")).filter((x) => /^[\w-]+\.json$/.test(x) && (!nur.length || nur.includes(x.slice(0, -5))))) {
    const firmen = lies("auswertung", d), c = new Map(), belegt = (accn, z) => {
      if (!/^[\d-]+$/.test(accn)) return false;
      const p = path.join(ziel, "text", accn + ".txt");
      if (!c.has(accn)) c.set(accn, fs.existsSync(p) ? zitatPruefer(fs.readFileSync(p, "utf8")) : () => false);
      return c.get(accn)(z);
    };
    const n = firmen.reduce((s, f) => s + f.aussagen.length, 0), s = einbauen(firmen, lies("pruefung", d), belegt);
    if (s.geprueft !== n) s.offen.push("geprueft " + s.geprueft + " von " + n);
    fs.writeFileSync(path.join(ziel, "fertig", d), JSON.stringify(firmen, null, 1));
    sum.gruppen++; sum.firmen += firmen.length; sum.aussagen += firmen.reduce((x, f) => x + f.aussagen.length, 0);
    for (const k of ["geprueft", "falsch", "ungenau", "ersetzt", "geloescht"]) sum[k] += s[k]; sum.offen += s.offen.length;
    s.offen.forEach((x) => console.log("OFFEN " + d + " " + x));
  }
  console.log(JSON.stringify(sum));
}
