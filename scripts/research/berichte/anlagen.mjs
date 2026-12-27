#!/usr/bin/env node
/* Manche Firmen (Wells Fargo, IBM, Watsco, U.S. Bancorp, Progressive) lagern Lagebericht und Bilanz in die Anlage 13 aus.
   Haengt sie an text/<accn>.txt an und legt sie zusaetzlich als text/<accn>-ex13.txt ab. Absender nur aus SEC_USER_AGENT.
   Aufruf: anlagen.mjs --ziel=<ordner> (nach holen.mjs --klartext) */
import fs from "node:fs";
import path from "node:path";
import { klartext } from "./text.mjs";

/* Verzeichnisseite einer Einreichung -> Adressen der Anlagen 13 (Hauptdokument der Anlage, keine Bilder). */
export function ex13(html, basis) {
  return [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map((m) => m[1]).filter((r) => />\s*EX-13(\.\d+)?\s*</i.test(r))
    .map((r) => (r.match(/href="([^"]+\.(?:htm|html|txt))"/i) || [])[1]).filter(Boolean).map((h) => new URL(h.replace(/^\/ix\?doc=/, ""), basis).href);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const ziel = (process.argv.find((a) => a.startsWith("--ziel=")) || "").slice(7), ua = process.env.SEC_USER_AGENT;
  if (!ua || !ziel) { console.error("SEC_USER_AGENT oder --ziel fehlt"); process.exit(2); }
  const hole = async (u) => { await new Promise((r) => setTimeout(r, 400)); const r = await fetch(u, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(r.status + " " + u); return r.text(); };
  let fehlt = 0;
  for (const f of JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8")).firmen) for (const b of f.berichte.slice(0, 2)) {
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
