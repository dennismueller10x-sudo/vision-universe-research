#!/usr/bin/env node
/* Geschaeftsberichte lesen, grosser Lauf: die N groessten US-Firmen mit je den zwei neuesten 10-K (Forschung).
   Groesse = Kurs x verwaesserte Aktien, je CIK das groesste Papier; fehlt die Aktienzahl, ersatzweise Umsatz x 1,5.
   Auslaendische Emittenten (20-F/40-F) fallen heraus, weil sie keine zwei 10-K haben. Netz nur data.sec.gov.
   Aufruf: node scripts/research/berichte/auswahl-breit.mjs --out=<datei> [--n=1000] */
import fs from "node:fs";
import path from "node:path";

const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
const out = arg("out"), N = Number(arg("n", "1000"));
if (!out || !(N > 0)) { console.error("--out=<datei> fehlt oder --n ungueltig"); process.exit(2); }
const ROOT = path.resolve(import.meta.dirname, "../../.."), dir = path.join(ROOT, "discover/data/stocks/US_REAL");
const cik = JSON.parse(fs.readFileSync(path.join(ROOT, "quant/data/universe/cik-map.json"), "utf8")).byTicker;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const je = new Map();
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith(".json")) continue;
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), c = cik[j.symbol], a = j.fundamentals?.latest?.annual;
  if (!c || c.status !== "RESOLVED" || !a) continue;
  const v = (k) => (typeof a[k] === "object" ? a[k]?.v : a[k]);
  const s = v("diluted_weighted_average_shares") || v("shares_outstanding"), wert = s && j.price?.value ? s * j.price.value : (v("revenue") || 0) * 1.5;
  if (wert > 0 && !(je.get(c.cik)?.wert >= wert)) je.set(c.cik, { ticker: j.symbol, cik: c.cik, sektor: j.industry, wert: Math.round(wert) });
}
const reihe = [...je.values()].sort((a, b) => b.wert - a.wert), firmen = [], raus = [];
async function meldung(c) {
  for (let i = 0; ; i++) {
    const r = await fetch("https://data.sec.gov/submissions/CIK" + c + ".json", { headers: { "User-Agent": "research-client" }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (r?.ok) return r.json();
    if (r?.status === 404) return null;
    if (i >= 3) throw new Error("data.sec.gov " + (r?.status || "Netz") + " CIK " + c);
    await wait(3000 * (i + 1));
  }
}
for (const w of reihe) {
  if (firmen.length >= N) break;
  const start = Date.now(), m = await meldung(w.cik), r = m?.filings.recent, rows = [];
  r?.form.forEach((form, i) => {
    if (form !== "10-K") return;
    const accn = r.accessionNumber[i], doc = r.primaryDocument[i];
    rows.push({ typ: "10-K", form, eingereicht: r.filingDate[i], periode: r.reportDate[i] || null, accn,
      url: "https://www.sec.gov/Archives/edgar/data/" + Number(w.cik) + "/" + (doc ? accn.replace(/-/g, "") + "/" + doc : accn + ".txt") });
  });
  rows.sort((a, b) => (a.eingereicht < b.eingereicht ? 1 : -1));
  if (rows.length >= 2 && rows[0].eingereicht >= "2025-09-01") firmen.push({ ...w, name: m.name, branche: m.sicDescription, gruppe: "breit", berichte: rows.slice(0, 2) });
  else raus.push(w.ticker);
  await wait(Math.max(0, 200 - (Date.now() - start)));
}
fs.writeFileSync(out, JSON.stringify({ schema: "vu-berichte-breit-1", erzeugt: new Date().toISOString(), firmen, ohneZwei10K: raus }, null, 1));
console.log(firmen.length + " Firmen, " + firmen.length * 2 + " Berichte, uebersprungen " + raus.length + "; kleinste " + firmen.at(-1)?.ticker + " " + firmen.at(-1)?.wert);
