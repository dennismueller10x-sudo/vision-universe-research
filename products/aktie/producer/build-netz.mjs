#!/usr/bin/env node
/* „Wer hängt an wem?“ je Aktie: aus den geprüften Verbindungen (scripts/research/netz, Entwurfsbau bau6.py → daten.json) die
   Dateien der Aktienseite: aktie/netz/<T>.json und index.json. Jede Verbindung trägt Satz, wörtliches Zitat, Quelle, Datum und Link;
   ohne Zitat oder https-Link bleibt sie weg. Eine Verbindung steht in den Dateien beider Firmen.
   Aufruf: build-netz.mjs --daten=<daten.json> --universum=<aktien.json: Liste der Kürzel> [--out=aktie/netz] [--heute=YYYY-MM-DD] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const View = createRequire(import.meta.url)("../../../aktie/netz.js");
/* Eintrag der Quelle: [Bericht von, Art, Partner, Prozent, Basis, Jahr, Satz, Zitat, URL, Datum, Quelle, angekündigt];
   Art 0 = Partner ist Kunde, 1 = Partner ist Lieferant, 2 = beteiligt an Partner, 3 = gemeinsame Firma. */
const VON = ["ab", "zu", "bet", "gem"], ZURUECK = ["zu", "ab", "geh", "gem"];
/* Prozent nur mit klarer Bezugsgröße; sonst steht die Zahl allein im Satz. */
export const BASIS = ["Umsatz", "US-Umsatz", "Miete", "Forderungen"];
export function verbindungen(id, D, bekannt = new Set()) {
  const je = new Map();
  D.e.forEach((e, i) => {
    const vorn = e[0] === id;
    if (!vorn && e[2] !== id) return;
    if (!e[6] || !e[7] || !/^https:\/\//.test(e[8] || "")) return;
    const a = vorn ? e[2] : e[0], g = (vorn ? VON : ZURUECK)[e[1]], z = { n: D.n[a], k: D.k[a], g, s: e[6], z: e[7], u: e[8], d: e[9] || null, w: D.n[e[0]], x: i };
    if (a !== id && bekannt.has(a)) z.t = a;
    if (e[3] && BASIS.includes(e[4])) Object.assign(z, { p: e[3], b: e[4], j: e[5] || null, m: vorn ? 1 : 0 });
    if (e[10]) z.q = e[10];
    if (e[11]) z.v = 1;
    const s = a + g, alt = je.get(s);
    if (!alt || (z.p || 0) > (alt.p || 0)) je.set(s, z);
  });
  const L = [...je.values()].sort((a, b) => (b.p || 0) - (a.p || 0) || !!b.q - !!a.q || (a.q ? a.x - b.x : 0) || a.n.localeCompare(b.n, "de"));
  for (const z of L) delete z.x;
  return L;
}
/* Zweite Aktiengattung derselben Firma: bekommt dieselben Verbindungen unter ihrem Kürzel. */
export const GATTUNG = { GOOG: "GOOGL", "MKC-V": "MKC", "BF-A": "BF-B", FOX: "FOXA", NWSA: "NWS", UA: "UAA", LEN: "LEN-B", "LEN-B": "LEN", LBTYA: "LBTYB", LBTYK: "LBTYB", TAP: "TAP-A", BIO: "BIO-B", MOG: "MOG-A", "MOG-B": "MOG-A", UHAL: "UHAL-B", "BRK-A": "BRK-B" };
export function firma(id, D, bekannt) { return { schema: View.SCHEMA, ticker: id, name: D.n[id], kurz: D.k[id], netz: verbindungen(id, D, bekannt) }; }
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d = "") => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d, lies = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
  const out = arg("out", "aktie/netz"), D = lies(arg("daten")), universum = new Set(lies(arg("universum")));
  const alle = [...new Set(D.e.flatMap((e) => [e[0], e[2]]))].filter((t) => universum.has(t) && verbindungen(t, D).length).sort(), bekannt = new Set(alle);
  fs.mkdirSync(out, { recursive: true });
  for (const f of fs.readdirSync(out)) if (f.endsWith(".json") && !bekannt.has(f.slice(0, -5))) fs.rmSync(path.join(out, f));
  let n = 0;
  for (const t of alle) {
    const r = firma(t, D, bekannt);
    if (!View.valid(r, t)) throw new Error(t + ": Datei nicht gueltig");
    n += r.netz.length; fs.writeFileSync(path.join(out, t + ".json"), JSON.stringify(r) + "\n");
  }
  for (const [neu, alt] of Object.entries(GATTUNG)) if (universum.has(neu) && bekannt.has(alt) && !bekannt.has(neu)) { fs.writeFileSync(path.join(out, neu + ".json"), JSON.stringify({ ...firma(alt, D, bekannt), ticker: neu }) + "\n"); alle.push(neu); }
  alle.sort();
  fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ schema: View.SCHEMA, generatedAt: arg("heute", new Date().toISOString().slice(0, 10)) + "T00:00:00Z", count: alle.length, ticker: alle }) + "\n");
  console.log(JSON.stringify({ firmen: alle.length, eintraege: n }));
}
