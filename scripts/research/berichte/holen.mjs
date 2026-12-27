#!/usr/bin/env node
/* Laedt die Berichte der Abrufliste (auswahl.mjs) von www.sec.gov. Wiederaufnehmbar: Vorhandenes wird uebersprungen.
   Absender nur aus SEC_USER_AGENT (Fair Access der SEC: Name und Kontakt); ohne ihn bricht der Lauf ab.
   Hoechstens zwei Abrufe je Sekunde. Rohtexte bleiben ausserhalb des Repos (Vorgabe ~/.cache/vu-berichte).
   Aufruf: SEC_USER_AGENT="Name Kontakt" node scripts/research/berichte/holen.mjs [--liste=<datei>] [--ziel=<ordner>] [--klartext] [--abstand=<ms>]
   --klartext speichert nur den Text (text/<accn>.txt) statt der grossen Rohdatei und ruft bis zu viermal je Sekunde ab. */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { klartext } from "./text.mjs";

const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const ziel = arg("ziel", path.join(os.homedir(), ".cache/vu-berichte")), liste = arg("liste", path.join(ziel, "auswahl.json"));
const ua = process.env.SEC_USER_AGENT;
if (!ua) { console.error("SEC_USER_AGENT fehlt"); process.exit(2); }
const nurText = process.argv.includes("--klartext"), abstand = Number(arg("abstand", nurText ? "250" : "500"));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const { firmen } = JSON.parse(fs.readFileSync(liste, "utf8"));
const roh = path.join(ziel, nurText ? "text" : "roh");
fs.mkdirSync(roh, { recursive: true });
let neu = 0, da = 0; const fehler = [];
aussen: for (const f of firmen) for (const b of f.berichte) {
  const datei = path.join(roh, b.accn + (nurText || b.url.endsWith(".txt") ? ".txt" : ".htm"));
  if (fs.existsSync(datei)) { da++; continue; }
  for (let i = 0; i < 3; i++) {
    const start = Date.now();
    let status = 0;
    try {
      const r = await fetch(b.url, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(60000) });
      status = r.status;
      if (r.ok) { let buf = Buffer.from(await r.arrayBuffer()); if (nurText) buf = Buffer.from(klartext(buf.toString("utf8"))); fs.writeFileSync(datei + ".tmp", buf); fs.renameSync(datei + ".tmp", datei); neu++; }
    } catch (e) { status = e.name; }
    await wait(Math.max(0, abstand - (Date.now() - start)));
    if (status === 200) break;
    if (status === 403 || status === 429) { fehler.push(status + " " + b.url); console.error("SEC lehnt ab (" + status + "), Lauf endet."); break aussen; }
    if (i === 2 || status === 404) { fehler.push(status + " " + b.url); break; }
    await wait(3000 * (i + 1));
  }
  if (neu && neu % (nurText ? 200 : 25) === 0) console.log(neu + " geladen");
}
console.log("Neu " + neu + ", schon da " + da + ", Fehler " + fehler.length);
fehler.forEach((x) => console.log("  " + x));
/* Grosser Lauf: einzelne fehlende Dateien (unter 1 %) stoppen nicht, eine Ablehnung der SEC immer. */
const hart = fehler.some((x) => /^(403|429) /.test(x)) || fehler.length > (nurText ? 0.01 * (neu + da) : 0);
process.exit(hart ? 1 : 0);
