#!/usr/bin/env node
/* Manche Firmen (Wells Fargo, IBM, Watsco, U.S. Bancorp, Progressive) lagern Lagebericht und Bilanz in die Anlage 13 aus.
   Haengt sie an text/<accn>.txt an und legt sie zusaetzlich als text/<accn>-ex13.txt ab. Absender nur aus SEC_USER_AGENT.
   --form=40-F: kanadische Emittenten; dort stehen Geschaeft, Lagebericht und Bilanz in den Anlagen 99.x. Die Adresse des Berichts zeigt danach auf das Verzeichnis der Einreichung.
   Aufruf: anlagen.mjs --ziel=<ordner> [--form=40-F] [--abstand=400] (nach holen.mjs --klartext) */
import fs from "node:fs";
import path from "node:path";
import { klartext } from "./text.mjs";

/* Verzeichnisseite einer Einreichung -> Adressen der Anlagen 13 (Hauptdokument der Anlage, keine Bilder). */
export function ex13(html, basis, art = /^EX-13(\.\d+)?$/i) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]).filter((r) => [...r.matchAll(/>\s*(EX-[\w.()-]+)\s*</gi)].some((m) => art.test(m[1])))
    .map((r) => (r.match(/href="([^"]+\.(?:htm|html|txt))"/i) || [])[1]).filter(Boolean).map((h) => new URL(h.replace(/^\/ix\?doc=/, ""), basis).href);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const ziel = (process.argv.find((a) => a.startsWith("--ziel=")) || "").slice(7), ua = process.env.SEC_USER_AGENT;
  if (!ua || !ziel) { console.error("SEC_USER_AGENT oder --ziel fehlt"); process.exit(2); }
  const hole = async (u) => { await new Promise((r) => setTimeout(r, abstand)); const r = await fetch(u, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status + " " + u); return r.text(); };
  const form = (process.argv.find((a) => a.startsWith("--form=")) || "").slice(7), abstand = Number((process.argv.find((a) => a.startsWith("--abstand=")) || "").slice(10)) || 400;
  let fehlt = 0; const liste = JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8"));
  if (form) {
    /* 20-F mit duennem Hauptdokument (Ericsson): der Geschaeftsbericht steht dann in Anlage 13, 15 oder 99. */
    const groesse = (b) => { try { return fs.statSync(path.join(ziel, "text", b.accn + ".txt")).size; } catch { return Infinity; } };
    let n = 0, leer = 0;
    for (const f of liste.firmen) for (const b of f.berichte.filter((x) => x.form === form || (x.form === "20-F" && groesse(x) < 120000))) {
      const basis = b.url.slice(0, b.url.lastIndexOf("/") + 1), index = basis + b.accn + "-index.htm"; let t = "";
      try { for (const u of ex13(await hole(index), basis, /^EX-(99|1|13|15)(\.[\w.()-]+)?$/i).slice(0, 14)) { const s = klartext(await hole(u)); if (s.length > 15000) t += "\n\n" + s; } } catch (e) { if (/^(403|429) /.test(e.message)) throw e; }
      if (!t) { leer++; continue; }
      fs.appendFileSync(path.join(ziel, "text", b.accn + ".txt"), t); b.url = index; n++;
    }
    fs.writeFileSync(path.join(ziel, "auswahl.json"), JSON.stringify(liste, null, 1));
    console.log("Form " + form + ": " + n + " Berichte mit Anlagen, " + leer + " ohne"); process.exit(0);
  }
  for (const f of liste.firmen) for (const b of f.berichte.slice(0, 2)) {
    const basis = b.url.slice(0, b.url.lastIndexOf("/") + 1), l = ex13(await hole(basis + b.accn + "-index.htm"), basis);
    let t = "";
    for (const u of l) t += "\n\n" + klartext(await hole(u));
    console.log(f.ticker + " " + b.periode + " " + l.length + " Anlage(n) 13, " + t.length + " Zeichen");
    if (!t) { fehlt++; continue; }
    fs.appendFileSync(path.join(ziel, "text", b.accn + ".txt"), t);
    fs.writeFileSync(path.join(ziel, "text", b.accn + "-ex13.txt"), t);
  }
  process.exit(fehlt ? 1 : 0);
}
