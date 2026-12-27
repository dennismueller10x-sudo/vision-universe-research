#!/usr/bin/env node
/* Alle Jahresberichte (10-K, 10-K405) seit 2008 je Firma nacheinander holen, Messwerte zum Vorjahr rechnen, Text verwerfen (Forschung).
   Firmen: heutiges Produktuniversum plus verschwundene Firmen des Registers v13 (mit CIK). Protokoll: BACKTEST.md.
   Absender nur aus SEC_USER_AGENT. Wiederaufnehmbar: vorhandene Firmen in der Ausgabe werden uebersprungen.
   --art=kunden: statt der Messwerte je Bericht die Stellen mit Grosskunden (kunden.mjs, Protokoll DOMINO.md), dazu amtlicher Name und fruehere Namen.
   Aufruf: historie.mjs --out=<datei> --teil=0/12 [--art=kunden] [--abstand=1500] [--limit=n] | historie.mjs --liste */
import fs from "node:fs";
import path from "node:path";
import { klartext } from "./text.mjs";
import { bericht, vergleich } from "./merkmale.mjs";
import { kundenStellen } from "./kunden.mjs";

const ROOT = path.resolve(import.meta.dirname, "../../.."), lies = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
export function firmen() {
  const map = lies("quant/data/universe/cik-map.json").byTicker, s = new Set();
  const heute = new Set(fs.readdirSync(path.join(ROOT, "quant/data/market/discover-series-long")).filter((f) => f.startsWith("ref_")).map((f) => f.slice(4, -5)));
  for (const [t, c] of Object.entries(map)) if (c.status === "RESOLVED" && heute.has(t.replace(/[.-]/g, "_"))) s.add(c.cik);
  const n = s.size, r = lies("docs/quant-recovery/v13/delisted/register-1.0.0.json"), ix = Object.fromEntries(r.columns.map((c, i) => [c, i]));
  for (const z of r.rows) if (z[ix.status] === "QUALIFIED" && z[ix.cik]) s.add(String(z[ix.cik]).padStart(10, "0"));
  return { ciks: [...s].sort(), heute: n };
}
/** Vorjahresbericht: der juengste, der 270 bis 460 Tage frueher eingereicht wurde. */
export const vorjahr = (liste, i) => { for (let j = i - 1; j >= 0; j--) { const d = (Date.parse(liste[i].e) - Date.parse(liste[j].e)) / 864e5; if (d >= 270) return d <= 460 ? j : -1; } return -1; };

async function main() {
  const arg = (n, d) => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
  const F = firmen();
  if (process.argv.includes("--liste")) return console.log(F.ciks.length + " Firmen, davon heute gelistet " + F.heute);
  const nurKunden = arg("art", "historie") === "kunden", ua = process.env.SEC_USER_AGENT, out = arg("out"), [teil, von] = arg("teil", "0/1").split("/").map(Number), abstand = Number(arg("abstand", "1500"));
  if (!ua || !out || !(von > 0)) { console.error("SEC_USER_AGENT, --out oder --teil fehlt"); process.exit(2); }
  const da = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, "utf8")).firmen : {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
  let naechster = 0, abrufe = 0, fehler = 0, seit = Date.now();
  async function hole(url, json) {
    for (let i = 0; i < 4; i++) {
      const w = naechster - Date.now(); naechster = Math.max(Date.now(), naechster) + abstand; if (w > 0) await wait(w);
      let st = 0;
      try { const r = await fetch(url, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(90000) }); st = r.status; abrufe++; if (r.ok) return json ? await r.json() : await r.text(); } catch (e) { st = e.name; }
      if (st === 404) return null;
      if (st === 403) { console.error("SEC lehnt ab (403), Lauf endet."); speichern(); process.exit(1); }
      await wait((st === 429 ? 60000 : 4000) * (i + 1));
    }
    fehler++; return null;
  }
  const speichern = () => { fs.writeFileSync(out + ".tmp", JSON.stringify({ schema: nurKunden ? "vu-berichte-kunden-1" : "vu-berichte-historie-1", teil, von, firmen: da })); fs.renameSync(out + ".tmp", out); };
  const meine = F.ciks.filter((_, i) => i % von === teil).slice(0, Number(arg("limit", "1e9")));
  let n = 0;
  for (const cik of meine) {
    if (da[cik]) continue;
    const x = await hole("https://data.sec.gov/submissions/CIK" + cik + ".json", true), liste = [];
    const nimm = (r) => r.form.forEach((form, i) => { if ((form === "10-K" || form === "10-K405") && r.filingDate[i] >= "2008-01-01") liste.push({ a: r.accessionNumber[i], e: r.filingDate[i], d: r.primaryDocument[i] }); });
    if (x) { nimm(x.filings.recent); for (const f of x.filings.files || []) if (f.filingTo >= "2008-01-01") { const s = await hole("https://data.sec.gov/submissions/" + f.name, true); if (s) nimm(s); } }
    liste.sort((a, b) => (a.e < b.e ? -1 : 1));
    const mess = [], zeilen = [];
    if (nurKunden) {
      for (const b of liste) {
        const roh = await hole("https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + (b.d ? b.a.replace(/-/g, "") + "/" + b.d : b.a + ".txt"));
        try { if (roh) zeilen.push({ e: b.e, k: kundenStellen(klartext(roh)) }); } catch { /* unlesbarer Bericht: keine Stelle */ }
      }
      da[cik] = { berichte: liste.length, namen: x ? [x.name, ...(x.formerNames || []).map((n) => n.name)].filter(Boolean) : [], zeilen };
      if (++n % 25 === 0) { speichern(); console.log(`${Object.keys(da).length}/${meine.length} Firmen, ${abrufe} Abrufe, ${fehler} Fehler, ${Math.round((Date.now() - seit) / 60000)} min`); }
      continue;
    }
    /* Nur Berichte laden, die Teil eines Paares sind. */
    const noetig = new Set(); liste.forEach((_, i) => { const j = vorjahr(liste, i); if (j >= 0) { noetig.add(i); noetig.add(j); } });
    for (let i = 0; i < liste.length; i++) {
      if (!noetig.has(i)) continue;
      const b = liste[i], roh = await hole("https://www.sec.gov/Archives/edgar/data/" + Number(cik) + "/" + (b.d ? b.a.replace(/-/g, "") + "/" + b.d : b.a + ".txt"));
      try { mess[i] = roh ? bericht(klartext(roh)) : null; } catch { mess[i] = null; }
      const j = vorjahr(liste, i);
      if (mess[i]) zeilen.push({ e: b.e, n: mess[i].n, zweifel: +mess[i].zweifel, schwaeche: +mess[i].schwaeche, ...(j >= 0 && mess[j] ? vergleich(mess[i], mess[j]) : {}) });
      if (j > 0) mess[j - 1] = null;
    }
    da[cik] = { berichte: liste.length, zeilen };
    if (++n % 25 === 0) { speichern(); console.log(`${Object.keys(da).length}/${meine.length} Firmen, ${abrufe} Abrufe, ${fehler} Fehler, ${Math.round((Date.now() - seit) / 60000)} min`); }
  }
  speichern();
  const z = Object.values(da).flatMap((f) => f.zeilen);
  console.log(`FERTIG ${Object.keys(da).length} Firmen, ${z.length} Berichte, ${z.filter((q) => (nurKunden ? q.k.length : q.aehnlich != null)).length} ${nurKunden ? "mit Stellen" : "Vergleiche"}, ${fehler} Fehler`);
  if (fehler > 0.01 * abrufe) process.exit(1);
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) await main();
