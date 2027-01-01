#!/usr/bin/env node
/* Lesestoff fuer die Szene "Warum?" der Europa-Stories (aktie/reel-content/europa/<Kuerzel>.json): liest genau die Ergebnis-Mitteilungen,
 * die in `belege` der Story stehen (Zeitraum = datenstand), und zieht daraus woertliche Begruendungssaetze (statements.mjs#gruende).
 * Je Adresse ein Abruf, je Anbieter hoechstens einer alle 1,5 Sekunden; 403/429/Anmeldung = Quelle auslassen, nichts umgehen. PDF braucht pdftotext.
 *
 *   node scripts/filings/europa.mjs --out=/abs/datei.jsonl [--tickers=SAP.DE,BMW.DE] [--alle] [--gleich=12]     (--alle: auch Stories, die "warum" schon haben) */
import { readFileSync, appendFileSync, readdirSync, writeFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname, isAbsolute, resolve } from "node:path";
import { tmpdir } from "node:os";
import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { paragraphs, gruende } from "./statements.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const ZEIT = { 1: /\bQ1\b|erste\w* quartal|first quarter|three.month|1Q|3M\b|dreimonat/i, 2: /\bH1\b|\bQ2\b|half|halbjahr|interim|six.month|6M\b|zweite\w* quartal|second quarter|1H|2Q|semes/i,
  3: /\bQ3\b|\b9M\b|nine.month|neun ?monat|dritte\w* quartal|third quarter|3Q|trading (?:update|statement)|quartalsmitteilung/i, 4: /\bFY|\bQ4\b|full.year|annual|geschäftsjahr|jahres|final results|preliminary|vorläufig/i };
/** Belege der Story zum Zeitraum des Datenstands, beste zuerst. */
export function quellen(c) {
  const [y, m] = c.datenstand.split("-").map(Number), q = Math.ceil(m / 3);
  return c.belege.map((b) => { const t = b.titel + " " + decodeURIComponent(b.url.replace(/%(?![0-9a-f]{2})/gi, "")); let n = 0;
    if (t.includes(String(y))) n += 1; else if (t.includes(String(y - 1))) n -= 2;
    if (ZEIT[q].test(b.titel)) n += 3; else if (Object.values(ZEIT).some((z) => z.test(b.titel))) n -= 2; /* anderer Zeitraum */
    if (/ergebnis|result|mitteilung|bericht|report|umsatz|sales|earnings|zahlen|statement/i.test(b.titel)) n += 1;
    return { titel: b.titel, url: b.url, n }; }).filter((x) => x.n >= 3).sort((a, b) => b.n - a.n).slice(0, 3);
}
const pdf = (buf) => new Promise((ok, no) => { const d = mkdtempSync(join(tmpdir(), "eu-")), f = join(d, "a.pdf"); writeFileSync(f, buf);
  execFile("pdftotext", ["-enc", "UTF-8", f, "-"], { maxBuffer: 6e7, timeout: 60000 }, (e, out) => { rmSync(d, { recursive: true, force: true }); e ? no(new Error("PDF nicht lesbar")) : ok(out); }); });
/* pdftotext: Leerzeile trennt Absaetze, Zeilen darin gehoeren zusammen. */
const ausPdf = (t) => t.split(/\n\s*\n|\f/).map((a) => a.replace(/-\n(?=[a-zäöü])/g, "").replace(/\s+/g, " ").trim()).filter(Boolean);
const naechster = new Map();
export async function lade(url) {
  const h = new URL(url).host, t = Math.max(Date.now(), naechster.get(h) || 0); naechster.set(h, t + 1500); if (t > Date.now()) await new Promise((r) => setTimeout(r, t - Date.now()));
  const r = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0 (compatible; research-reader/1.0)", Accept: "text/html,application/pdf,*/*" }, signal: AbortSignal.timeout(40000), redirect: "follow" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer()); if (buf.length > 4e7) throw new Error("zu gross");
  return buf.subarray(0, 5).toString("latin1") === "%PDF-" ? ausPdf(await pdf(buf)) : ohneKi(paragraphs(buf.toString("utf8")));
}
/* Investegate stellt der Mitteilung eine KI-Zusammenfassung voran; die ist kein Wortlaut der Firma und damit kein Beleg. */
export function ohneKi(p) {
  const a = p.findIndex((x) => /^AI Summary\s*Close/i.test(x)), b = p.findIndex((x, i) => i > a && /^Disclaimer\*/.test(x));
  return a < 0 ? p : b > a ? [...p.slice(0, a), ...p.slice(b + 1)] : [...p.slice(0, a), ...p.slice(a + 3)];
}
export async function firma(c) {
  const docs = [], g = [], fehler = [];
  for (const q of quellen(c)) { if (g.length >= 12) break;
    try { const p = await lade(q.url), x = gruende(p, { max: 12 }).filter((s) => !g.some((o) => o.s === s.text)); docs.push({ art: "mitteilung", form: q.titel, filed: null, period: c.datenstand, url: q.url, absaetze: p.length });
      for (const s of x) g.push({ d: docs.length - 1, t: s.topic, k: s.kopf, p: s.pfad || undefined, u: s.umfeld || undefined, v: s.davor || undefined, s: s.text }); } catch (e) { fehler.push(String(e.message).slice(0, 60) + " " + q.url); } }
  return { t: c.ticker, ds: c.datenstand, stichtag: c.datenstand, docs, gruende: g, ausfall: fehler.length ? fehler : undefined };
}
async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; }, out = arg("out");
  if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const D = join(ROOT, "aktie/reel-content/europa"), nur = new Set(arg("tickers", "").split(",").filter(Boolean)), da = new Set(existsSync(out) ? readFileSync(out, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l).t) : []);
  const alle = readdirSync(D).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => JSON.parse(readFileSync(join(D, f), "utf8"))).filter((c) => c.datenstand && !da.has(c.ticker) && (!nur.size || nur.has(c.ticker)) && (process.argv.includes("--alle") || !(c.warum || c.warumOffen)));
  let i = 0, mit = 0; const los = async () => { while (i < alle.length) { const c = alle[i++], r = await firma(c); appendFileSync(out, JSON.stringify(r) + "\n"); if (r.gruende.length) mit++; } };
  await Promise.all(Array.from({ length: Number(arg("gleich", "12")) }, los)); console.log(`Fertig: ${alle.length} Stories, ${mit} mit Gruenden`);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
