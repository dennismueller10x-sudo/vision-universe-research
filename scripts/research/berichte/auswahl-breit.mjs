#!/usr/bin/env node
/* Geschaeftsberichte lesen, grosser Lauf: die N groessten US-Firmen mit je den zwei neuesten 10-K (Forschung).
   Groesse = Kurs x verwaesserte Aktien, je CIK das groesste Papier; fehlt die Aktienzahl (Banken, Holdings), ersatzweise
   der groessere Wert aus Umsatz x 1,5 und mittlerem Tagesumsatz an der Boerse x 200.
   Auslaendische Emittenten (20-F/40-F) fallen heraus, weil sie keine zwei 10-K haben. Netz nur data.sec.gov.
   Aufruf: node scripts/research/berichte/auswahl-breit.mjs --out=<datei> [--n=1000] [--nur=AAPL,JPM] [--ohne=aktie/berichte/index.json] [--abstand=200]
   --alle=1: auch auslaendische Emittenten (20-F, 40-F) und Firmen mit nur einem Jahresbericht; ganz ohne Jahresbericht zaehlt der neueste 10-Q.
   --ohne laesst Firmen weg, die schon gelesen sind (Vergleich ueber die CIK). */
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
  /* Neue Dachgesellschaft noch nicht bestaetigt: die Jahresberichte liegen unter der bisherigen CIK, und genau die steht im Verzeichnis. */
  if (!c || !(c.status === "RESOLVED" || (arg("alle") && c.status === "PENDING_SUCCESSION_EVIDENCE"))) continue;
  const v = (k) => (typeof a?.[k] === "object" ? a[k]?.v : a?.[k]);
  const s = v("diluted_weighted_average_shares") || v("shares_outstanding"), wert = s && j.price?.value ? s * j.price.value : Math.max((v("revenue") || 0) * 1.5, (j.rawValues?.avgVolume60d || 0) * (j.price?.value || 0) * 200);
  if ((wert > 0 || arg("alle")) && !(je.get(c.cik)?.wert >= wert)) je.set(c.cik, { ticker: j.symbol, cik: c.cik, sektor: j.industry, wert: Math.round(wert) });
}
const ALLE = !!arg("alle"), JAHR = ["10-K", "10-KT", "20-F", "40-F"], FORMEN = ALLE ? [...JAHR, "10-Q"] : ["10-K"];
/* Neue Holding, Jahresberichte noch unter der alten CIK. */
const VORGAENGER = { XOM: "0000034088" };
const nur = arg("nur", "").split(",").filter(Boolean);
const ohne = new Set(arg("ohne") ? JSON.parse(fs.readFileSync(arg("ohne"), "utf8")).ticker.map((t) => cik[t]?.cik || cik[t.replace("-", ".")]?.cik) : []), abstand = Number(arg("abstand", "200"));
if (ohne.has(undefined)) { console.error("--ohne: Ticker ohne CIK"); process.exit(2); }
const reihe = [...je.values()].filter((x) => (!nur.length || nur.includes(x.ticker)) && !ohne.has(x.cik)).sort((a, b) => b.wert - a.wert), firmen = [], raus = [];
async function hole(datei) {
  for (let i = 0; ; i++) {
    const r = await fetch("https://data.sec.gov/submissions/" + datei, { headers: { "User-Agent": "research-client" }, signal: AbortSignal.timeout(30000) }).catch(() => null);
    if (r?.ok) return r.json();
    if (r?.status === 404) return null;
    if (i >= 3) throw new Error("data.sec.gov " + (r?.status || "Netz") + " " + datei);
    await wait(3000 * (i + 1));
  }
}
for (const w of reihe) {
  if (firmen.length >= N) break;
  const start = Date.now(), rows = [];
  const lies = (r, c) => r.form.forEach((form, i) => {
    if (!FORMEN.includes(form)) return;
    const accn = r.accessionNumber[i], doc = r.primaryDocument[i];
    rows.push({ typ: form, form, eingereicht: r.filingDate[i], periode: r.reportDate[i] || null, accn,
      url: "https://www.sec.gov/Archives/edgar/data/" + Number(c) + "/" + (doc ? accn.replace(/-/g, "") + "/" + doc : accn + ".txt") });
  });
  let m = null;
  for (const c of [w.cik, VORGAENGER[w.ticker]].filter(Boolean)) {
    const x = await hole("CIK" + c + ".json");
    m ||= x;
    if (!x) continue;
    lies(x.filings.recent, c);
    /* Banken melden so viel, dass der Vorjahresbericht auf einer aelteren Seite steht; nur bei Firmen mit mindestens einem 10-K. */
    for (const f of rows.filter((r) => /^10-K/.test(r.form)).length === 1 ? (x.filings.files || []).slice(0, 40) : []) {
      if (rows.filter((r) => /^10-K/.test(r.form)).length >= 2 || f.filingTo < "2024-06-01") break;
      await wait(abstand);
      const seite = await hole(f.name);
      if (seite) lies(seite, c);
    }
  }
  rows.sort((a, b) => (a.eingereicht < b.eingereicht ? 1 : -1));
  const nimm = ALLE ? [rows.filter((r) => JAHR.includes(r.form)).slice(0, 2), rows.slice(0, 1)].find((l) => l[0]?.eingereicht >= "2025-09-01") : rows.length >= 2 && rows[0].eingereicht >= "2025-09-01" && rows.slice(0, 2);
  if (nimm && !(ALLE && /blank check/i.test(m.sicDescription || ""))) firmen.push({ ...w, name: m.name, branche: m.sicDescription, gruppe: "breit", berichte: nimm });
  else raus.push(w.ticker);
  await wait(Math.max(0, abstand - (Date.now() - start)));
}
fs.writeFileSync(out, JSON.stringify({ schema: "vu-berichte-breit-1", erzeugt: new Date().toISOString(), firmen, ohneZwei10K: raus }, null, 1));
console.log(firmen.length + " Firmen, " + firmen.length * 2 + " Berichte, uebersprungen " + raus.length + "; kleinste " + firmen.at(-1)?.ticker + " " + firmen.at(-1)?.wert);
