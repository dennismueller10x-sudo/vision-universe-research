#!/usr/bin/env node
/* Geschaeftsberichte lesen, Pilot: waehlt 50 Firmen und schreibt die Abrufliste (Forschung, kein Produktartefakt).
   Tief: AAPL, NVDA, TSLA (alle 10-K, 10-Q der letzten zwei Jahre). Breit: 47 Firmen mit den zwei neuesten 10-K,
   davon beendete Notierungen aus BEENDET, der Rest geschichtet nach Branche und Umsatz (fester Hash, kein Zufall).
   Netz nur data.sec.gov/submissions. Aufruf: node scripts/research/berichte/auswahl.mjs --out=<datei> */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const out = (process.argv.find((a) => a.startsWith("--out=")) || "").slice(6);
if (!out) { console.error("--out=<datei> fehlt"); process.exit(2); }
const ROOT = path.resolve(import.meta.dirname, "../../..");
const TIEF = ["AAPL", "NVDA", "TSLA"];
/* CIK und erwarteter Namensteil; stimmt der Name nicht, bricht der Lauf ab. */
const BEENDET = [["886158", /bed bath|butterfly/i], ["719739", /svb financial/i], ["84129", /rite aid/i], ["1592058", /party city/i],
  ["1353283", /splunk/i], ["768835", /big lots/i], ["1008654", /tupperware/i], ["1813756", /wework/i]];
const BREIT = 47;
const hash = (s) => crypto.createHash("sha256").update("berichte-pilot-1:" + s).digest("hex");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(url) {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { headers: { "User-Agent": "research-client" } });
    if (r.ok) return r.json();
    if (i >= 3 || r.status === 404) throw new Error(r.status + " " + url);
    await wait(2000 * (i + 1));
  }
}
async function meldungen(cik, alle) {
  const j = await get("https://data.sec.gov/submissions/CIK" + String(cik).padStart(10, "0") + ".json");
  const teile = [j.filings.recent];
  if (alle) for (const f of j.filings.files || []) { await wait(250); teile.push(await get("https://data.sec.gov/submissions/" + f.name)); }
  const rows = [];
  for (const r of teile) r.form.forEach((form, i) => {
    const typ = /^10-K(405)?$/.test(form) ? "10-K" : form === "10-Q" ? "10-Q" : null;
    if (!typ) return;
    const accn = r.accessionNumber[i], doc = r.primaryDocument[i];
    rows.push({ typ, form, eingereicht: r.filingDate[i], periode: r.reportDate[i] || null, accn,
      url: "https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + (doc ? accn.replace(/-/g, "") + "/" + doc : accn + ".txt") });
  });
  rows.sort((a, b) => (a.eingereicht < b.eingereicht ? 1 : -1));
  return { name: j.name, frueher: (j.formerNames || []).map((x) => x.name), sic: j.sic, branche: j.sicDescription, rows };
}

const cikMap = JSON.parse(fs.readFileSync(path.join(ROOT, "quant/data/universe/cik-map.json"), "utf8")).byTicker;
const dir = path.join(ROOT, "discover/data/stocks/US_REAL");
const schichten = new Map();
for (const f of fs.readdirSync(dir)) {
  if (!f.endsWith(".json")) continue;
  const j = JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")), t = j.symbol, c = cikMap[t];
  const jahr = j.fundamentals?.latest?.annual, u = jahr && (typeof jahr.revenue === "object" ? jahr.revenue?.v : jahr.revenue);
  if (!t || TIEF.includes(t) || !c || c.status !== "RESOLVED" || !j.industry || !(u >= 0)) continue;
  /* Umsatzklassen in Mio. $: der Boersenwert fehlt gerade bei kleinen Titeln. */
  const gross = u >= 1e10 ? "gross" : u >= 1e9 ? "mittel" : u >= 1e8 ? "klein" : "sehr klein";
  const k = j.industry + "|" + gross;
  if (!schichten.has(k)) schichten.set(k, []);
  schichten.get(k).push({ ticker: t, cik: c.cik, sektor: j.industry, groesse: gross });
}
/* Reihum je Umsatzklasse, darin je Runde eine andere Branche. */
const klassen = ["gross", "mittel", "klein", "sehr klein"].map((g) => {
  const l = [...schichten.entries()].filter(([k]) => k.endsWith("|" + g)).sort((a, b) => (hash(a[0]) < hash(b[0]) ? -1 : 1))
    .map(([, x]) => x.sort((a, b) => (hash(a.ticker) < hash(b.ticker) ? -1 : 1)));
  const q = [];
  for (let i = 0; i < 20; i++) for (const x of l) if (x[i]) q.push(x[i]);
  return q;
});
const warteschlange = [];
for (let i = 0; i < 100; i++) for (const q of klassen) if (q[i]) warteschlange.push(q[i]);

const firmen = [], ciks = new Set();
for (const t of TIEF) {
  const m = await meldungen(cikMap[t].cik, true), grenze = new Date(Date.now() - 730 * 864e5).toISOString().slice(0, 10);
  firmen.push({ ticker: t, cik: cikMap[t].cik, name: m.name, branche: m.branche, gruppe: "tief",
    berichte: m.rows.filter((r) => r.typ === "10-K" || r.eingereicht >= grenze) });
  ciks.add(cikMap[t].cik);
}
for (const [cik, muster] of BEENDET) {
  const m = await meldungen(cik, true);
  if (![m.name, ...m.frueher].some((x) => muster.test(x))) throw new Error("CIK " + cik + " gehoert zu " + m.name);
  const b = m.rows.filter((r) => r.typ === "10-K").slice(0, 2);
  if (b.length === 2) firmen.push({ ticker: null, cik: cik.padStart(10, "0"), name: m.name, branche: m.branche, gruppe: "beendet", berichte: b });
  await wait(250);
}
for (const w of warteschlange) {
  if (firmen.length >= TIEF.length + BREIT) break;
  if (ciks.has(w.cik)) continue;
  ciks.add(w.cik);
  await wait(250);
  const m = await meldungen(w.cik, false), b = m.rows.filter((r) => r.typ === "10-K").slice(0, 2);
  if (b.length < 2 || b[0].eingereicht < "2025-06-01") continue;
  firmen.push({ ...w, name: m.name, branche: m.branche, gruppe: "breit", berichte: b });
}
fs.writeFileSync(out, JSON.stringify({ schema: "vu-berichte-pilot-1", erzeugt: new Date().toISOString(), firmen }, null, 1));
const n = firmen.reduce((s, f) => s + f.berichte.length, 0);
console.log(firmen.length + " Firmen, " + n + " Berichte");
for (const f of firmen) console.log([f.gruppe, f.ticker || "-", f.name, f.sektor || f.branche, f.groesse || "", f.berichte.length].join(" | "));
