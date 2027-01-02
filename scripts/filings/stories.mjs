#!/usr/bin/env node
/* Lesestoff fuer die Szene "Warum?" aller Aktienanalyse-Stories (aktie/reel-content/<T>.json): je Firma der Bericht und die
 * Ergebnismeldung zum juengsten Zeitraum, daraus woertliche Begruendungssaetze (statements.mjs#gruende). Meldet zugleich, ob die SEC
 * neuere Zahlen fuehrt als die Story (`neuer`). Nur lesend, oeffentliche Dokumente, kein Firecrawl, keine Credits.
 *
 *   SEC_USER_AGENT=... node scripts/filings/stories.mjs --out=/abs/dir --teil=1/2 [--tickers=NVDA,AAPL] [--abstand=280] [--minuten=130]
 *
 * Ergebnis: <dir>/<teil>.jsonl, eine Zeile je Aktie. 10-Q/10-K/20-F/40-F und 8-K (Item 2.02, EX-99); auslaendische Firmen: 6-K. */
import { readFileSync, writeFileSync, appendFileSync, readdirSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { paragraphs, mdna, gruende } from "./statements.mjs";
import { folder, exhibits } from "./build-statements.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", ".."), TAG = 864e5;
const tage = (a, b) => (Date.parse(a) - Date.parse(b)) / TAG;

/** Welche Dokumente gehoeren zum Datenstand, gibt es neuere? */
export function waehle(sub, datenstand) {
  const r = sub?.filings?.recent || {}, k = (r.form || []).map((form, i) => ({ form, filed: r.filingDate[i], period: r.reportDate[i] || null,
    accession: r.accessionNumber[i], doc: r.primaryDocument[i], items: String(r.items?.[i] || "").split(",") })).sort((a, b) => b.filed.localeCompare(a.filed));
  /* Ein Periodenende hoechstens 8 Tage vor der Einreichung ist keins: 20-F zum Boersengang (Stichtag der Transaktion) oder ein vertippter 10-Q. */
  const alle = k.filter((x) => /^(10-Q|10-K|20-F|40-F|10-KT|10-QT)$/.test(x.form) && x.period), berichte = alle.filter((x) => tage(x.filed, x.period) > 8), meldungen = k.filter((x) => x.form === "8-K" && x.items.includes("2.02"));
  const neuerBericht = berichte.find((x) => tage(x.period, datenstand) > 5);
  const neueMeldung = meldungen.find((x) => tage(x.filed, datenstand) > 100 && !berichte.some((b) => Math.abs(tage(b.period, datenstand)) <= 5 && tage(x.filed, b.filed) <= 3));
  const stichtag = neuerBericht ? neuerBericht.period : datenstand, neuer = neuerBericht ? neuerBericht.form + " " + neuerBericht.period : neueMeldung ? "8-K " + neueMeldung.filed : null;
  const bericht = berichte.find((x) => Math.abs(tage(x.period, stichtag)) <= 5) || alle.find((x) => /^10-[QK]$/.test(x.form) && !berichte.includes(x) && tage(x.filed, stichtag) > 0 && tage(x.filed, stichtag) <= 75) || null;
  const meldung = neueMeldung && !neuerBericht ? neueMeldung : meldungen.filter((x) => tage(x.filed, stichtag) > 0 && tage(x.filed, stichtag) <= 100).pop() || null;
  const nur6k = !(alle.length && /^10/.test(alle[0].form)) && !(bericht && /^10/.test(bericht.form)), zwischen = (von, bis) => nur6k ? k.filter((x) => x.form === "6-K" && tage(x.filed, stichtag) > von && tage(x.filed, stichtag) <= bis).slice(-8) : [];
  /* spaet: Halbjahreszahlen auslaendischer Firmen duerfen bis zu sechs Monate brauchen; nur gelesen, wenn vorher kein Grund gefunden wurde. */
  return { bericht, meldung, sechs: zwischen(0, 130), spaet: zwischen(130, 190),
    /* juengere Quartale auslaendischer Firmen: die SEC nennt zum 6-K kein Periodenende, es steht nur im Text (periodeAus). */
    juenger: nur6k && !neuer ? k.filter((x) => x.form === "6-K" && tage(x.filed, stichtag) > 95).slice(0, 24) : [], neuer, stichtag, letzte: k[0]?.filed || null };
}
const MONATE = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"], MON = MONATE.map((m) => m.slice(0, 3) + (m.length > 3 ? `(?:${m.slice(3)}${m === "september" ? "|t" : ""})?\\.?` : "")).join("|");
const monat = (w) => MONATE.findIndex((m) => m.slice(0, 3) === w.slice(0, 3).toLowerCase()) + 1;
/** Juengstes Periodenende, das eine Ergebnismeldung mindestens zweimal nennt ("three months ended September 30, 2026", "Q3 2026"), 5 bis 200 Tage vor der Einreichung. */
export function periodeAus(text, filed) {
  const n = {}, t = String(text).replace(/[\s\u00a0]+/g, " "), dazu = (j, m, d) => { const p = `${j}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`; if (!Number.isFinite(Date.parse(p))) return; const a = tage(filed, p); if (a >= 5 && a <= 200) n[p] = (n[p] || 0) + 1; };
  for (const x of t.matchAll(new RegExp(`\\bended (?:on )?(${MON}) (\\d{1,2}),? (20\\d\\d)`, "gi"))) dazu(x[3], monat(x[1]), x[2]);
  for (const x of t.matchAll(new RegExp(`\\bended (?:on )?(\\d{1,2})(?:st|nd|rd|th)? (${MON}),? (20\\d\\d)`, "gi"))) dazu(x[3], monat(x[2]), x[1]);
  const fest = () => Object.keys(n).filter((p) => n[p] >= 2).sort().pop() || null; const klar = fest(); if (klar) return klar;
  const Q = { first: 1, second: 2, third: 3, fourth: 4 }, ende = (j, q) => dazu(j, q * 3, q === 1 || q === 4 ? 31 : 30);
  for (const x of t.matchAll(/\b(first|second|third|fourth) quarter (?:of )?(20\d\d)/gi)) ende(x[2], Q[x[1].toLowerCase()]);
  for (const x of t.matchAll(/\b(?:Q([1-4]) ?|([1-4])Q ?)(?:20)?(\d\d)\b/g)) ende("20" + x[3], Number(x[1] || x[2]));
  const q = fest(); if (q) return q;
  /* Zuletzt Stichtage der Bilanz, nur Quartalsenden ("as of Sep 30, 2026"). */
  for (const x of t.matchAll(new RegExp(`\\bas (?:of|at) (?:(${MON}) (\\d{1,2})|(\\d{1,2}) (${MON})),? (20\\d\\d)`, "gi"))) { const m = monat(x[1] || x[4]), d = Number(x[2] || x[3]); if (m % 3 === 0 && d >= 30) dazu(x[5], m, d); }
  return fest();
}
const ERGEBNIS = /\b(?:three|six|nine|twelve)[- ]months?|quarter|half[- ]year|fiscal year/i;

function client(ua, abstand) {
  let last = 0;
  return async (url) => {
    for (let i = 0; ; i++) {
      const w = last + abstand - Date.now(); if (w > 0) await new Promise((r) => setTimeout(r, w));
      last = Date.now(); let status = 0;
      try { const res = await fetch(url, { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(60000) }); if (res.ok) return await res.text(); status = res.status; } catch (e) { status = e.name; }
      if (status === 403 || status === 429) { const e = new Error("SEC lehnt ab " + status); e.stopp = true; throw e; }
      if (i >= 2 || status === 404) throw new Error(`HTTP ${status} ${url}`);
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  };
}

export async function firma(x, get) {
  const sub = JSON.parse(await get(`https://data.sec.gov/submissions/CIK${String(x.cik).padStart(10, "0")}.json`)), w = waehle(sub, x.ds);
  let docs = [], gr = [];
  const nimm = (art, form, filed, period, url, html) => { const paras = paragraphs(html), lage = art === "bericht" ? mdna(paras) : paras, body = lage.length > 15 ? lage : paras;
    const g = gruende(body, art === "bericht" ? { max: 16 } : { max: 8, perTopic: 3 }).filter((s) => !gr.some((o) => o.text === s.text));
    docs.push({ art, form, filed, period, url, absaetze: body.length }); for (const s of g) gr.push({ d: docs.length - 1, t: s.topic, k: s.kopf, p: s.pfad || undefined, u: s.umfeld || undefined, v: s.davor || undefined, s: s.text }); return g.length; };
  const anlagen = async (f, n = 2) => { const base = folder(x.cik, f.accession); return exhibits(await get(`${base}${f.accession}-index.htm`)).slice(0, n).map((a) => ({ type: a.type, url: base + a.file })); };
  if (w.meldung) for (const a of await anlagen(w.meldung)) nimm("mitteilung", "8-K " + a.type, w.meldung.filed, w.stichtag, a.url, await get(a.url));
  if (w.bericht) { const url = folder(x.cik, w.bericht.accession) + w.bericht.doc; nimm("bericht", w.bericht.form, w.bericht.filed, w.bericht.period, url, await get(url)); }
  for (const f of [...w.sechs, ...w.spaet]) { if (gr.length >= 12 || (gr.length && w.spaet.includes(f))) break;
    let l = await anlagen(f, 4); if (!l.length) l = [{ type: "", url: folder(x.cik, f.accession) + f.doc }];
    for (const a of l) { const html = await get(a.url); if (html.length < 8000 || !ERGEBNIS.test(html)) continue; nimm("mitteilung", ("6-K " + a.type).trim(), f.filed, f.period, a.url, html); } }
  /* Neuestes zuerst; hat eine Meldung ein juengeres Periodenende, zaehlen nur noch die Dokumente dieses Zeitraums. */
  const neu = []; let bis = null;
  for (const f of w.juenger) { if (bis && tage(bis, f.filed) > 5) break;
    const l = await anlagen(f, 4); if (f.doc) l.push({ type: "", url: folder(x.cik, f.accession) + f.doc });
    for (const a of l) { if (!/\.(?:html?|txt)$/i.test(a.url)) continue; const html = await get(a.url); if (html.length < 8000 || !ERGEBNIS.test(html)) continue;
      const p = periodeAus(paragraphs(html).join(" "), f.filed); if (p && tage(p, w.stichtag) > 5) { neu.push({ a, f, p, html }); bis = bis || f.filed; } } }
  if (neu.length) { const p = neu.map((d) => d.p).sort().pop(); docs = []; gr = []; for (const d of neu) if (d.p === p) nimm("mitteilung", ("6-K " + d.a.type).trim(), d.f.filed, p, d.a.url, d.html);
    return { t: x.t, ds: x.ds, stichtag: p, neuer: "6-K " + p, docs, gruende: gr }; }
  return { t: x.t, ds: x.ds, stichtag: w.stichtag, neuer: w.neuer || undefined, docs, gruende: gr };
}

/** Alle Stories mit CIK; Zweitgattungen derselben Firma werden einmal geholt (groesster Boersenwert zuerst). */
export function liste(root = ROOT) {
  const D = join(root, "aktie/reel-content"), map = JSON.parse(readFileSync(join(root, "quant/data/universe/cik-map.json"), "utf8")).byTicker, da = new Set(), out = [];
  for (const f of readdirSync(D)) { if (!f.endsWith(".json") || f === "index.json") continue;
    const t = f.slice(0, -5), c = JSON.parse(readFileSync(join(D, f), "utf8")), p = join(root, "discover/data/stocks/US_REAL", f);
    const s = existsSync(p) ? JSON.parse(readFileSync(p, "utf8")).fundamentals : null, cik = s?.cik || map[t]?.cik; if (!cik || !c.datenstand) continue;
    out.push({ t, cik: Number(cik), ds: c.datenstand, cap: s?.valuation?.marketCap?.value || 0 }); }
  out.sort((a, b) => b.cap - a.cap || a.t.localeCompare(b.t));
  return out.filter((x) => { const k = x.cik + "|" + x.ds; if (da.has(k)) return false; da.add(k); return true; });
}

async function main() {
  const arg = (n, d) => { const a = process.argv.find((x) => x.startsWith(`--${n}=`)); return a ? a.slice(n.length + 3) : d; };
  const out = arg("out"); if (!out || !isAbsolute(out)) throw new Error("--out=/abs erforderlich");
  const ua = process.env.SEC_USER_AGENT; if (!ua) throw new Error("SEC_USER_AGENT fehlt");
  const [i, n] = arg("teil", "1/1").split("/").map(Number), nur = new Set(arg("tickers", "").split(",").map((s) => s.trim()).filter(Boolean)), ende = Date.now() + Number(arg("minuten", "130")) * 6e4;
  const alle = liste().filter((x) => !nur.size || nur.has(x.t)).filter((_, k) => k % n === i - 1), get = client(ua, Number(arg("abstand", "280")));
  mkdirSync(out, { recursive: true }); const datei = join(out, `teil-${i}.jsonl`); writeFileSync(datei, "");
  let ok = 0, leer = 0, neuer = 0, k = 0; const fehler = [];
  for (const x of alle) {
    if (Date.now() > ende) { console.log(`::warning::Zeit um, ${alle.length - k} Aktien offen`); break; } k++;
    try { const r = await firma(x, get); appendFileSync(datei, JSON.stringify(r) + "\n"); ok++; if (!r.gruende.length) leer++; if (r.neuer) neuer++; }
    catch (e) { fehler.push(x.t + ": " + String(e.message).slice(0, 120)); appendFileSync(datei, JSON.stringify({ t: x.t, ds: x.ds, fehler: String(e.message).slice(0, 160) }) + "\n"); if (e.stopp) { console.log("::error::" + e.message + ", Lauf endet"); break; } }
    if (k % 100 === 0) console.log(`${k}/${alle.length}: ${ok} gelesen, ${leer} ohne Gruende, ${neuer} mit neueren Zahlen, ${fehler.length} Fehler`);
  }
  console.log(`Fertig: ${ok} gelesen, ${leer} ohne Gruende, ${neuer} mit neueren Zahlen, ${fehler.length} Fehler`); fehler.slice(0, 60).forEach((f) => console.log("  " + f));
  if (!ok) process.exit(1);
}
if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) main().catch((e) => { console.error(String(e.message).slice(0, 200)); process.exit(1); });
