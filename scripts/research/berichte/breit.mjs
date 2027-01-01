#!/usr/bin/env node
/* Grosser Lauf: Rohberichte -> text/<accn>.txt und lesen/<ticker>.md. Aufruf: breit.mjs --ziel=<ordner> [--teil=0/4] [--knapp]
   Hat eine Firma nur einen Bericht (Auswahl mit --alle), entsteht der Lesestoff aus diesem allein.
   --knapp: halber Lesestoff plus Partnersaetze (kleine Firmen, alles in einem Lesegang). */
import fs from "node:fs";
import path from "node:path";
import { klartext, abschnitte } from "./text.mjs";
import { lesestoff } from "./lesestoff.mjs";

const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const ziel = arg("ziel"), [teil, von] = arg("teil", "0/1").split("/").map(Number);
if (!ziel || !(von > 0)) { console.error("--ziel fehlt oder --teil ungueltig"); process.exit(2); }
const { firmen } = JSON.parse(fs.readFileSync(path.join(ziel, "auswahl.json"), "utf8"));
for (const d of ["text", "lesen"]) fs.mkdirSync(path.join(ziel, d), { recursive: true });
const status = [];
firmen.forEach((f, i) => {
  if (i % von !== teil) return;
  const t = f.berichte.slice(0, 2).map((b) => {
    const fertig = path.join(ziel, "text", b.accn + ".txt");
    if (fs.existsSync(fertig)) return fs.readFileSync(fertig, "utf8");
    const p = ["htm", "txt"].map((e) => path.join(ziel, "roh", b.accn + "." + e)).find((x) => fs.existsSync(x));
    if (!p) return null;
    const s = klartext(fs.readFileSync(p, "utf8"));
    fs.writeFileSync(path.join(ziel, "text", b.accn + ".txt"), s);
    return s;
  });
  const id = f.ticker || "CIK" + Number(f.cik);
  if (!t[0] || (f.berichte[1] && !t[1])) { status.push({ id, fehlt: true }); return; }
  const a = abschnitte(t[0]), b = f.berichte[1] ? abschnitte(t[1]) : {}, l = lesestoff(f, f.berichte[0], f.berichte[1], a, b, t[0], t[1] || "", process.argv.includes("--knapp") ? { faktor: 0.5, partner: 3500 } : {});
  fs.writeFileSync(path.join(ziel, "lesen", id + ".md"), l.text);
  status.push({ id, zeichen: l.text.length, text: t.map((x) => x?.length || 0), items: Object.fromEntries(["1", "1A", "7", "8"].map((k) => [k, a[k]?.length || 0])), zahl: l.zahl });
});
fs.writeFileSync(path.join(ziel, "status-" + teil + ".json"), JSON.stringify(status));
console.log("Teil " + teil + ": " + status.length + " Firmen, fehlend " + status.filter((x) => x.fehlt).length + ", duenn " + status.filter((x) => !x.fehlt && x.zeichen < 8000).map((x) => x.id).join(","));
