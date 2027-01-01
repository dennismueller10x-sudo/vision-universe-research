#!/usr/bin/env node
/* Vorsorge · Universum aller in Deutschland handelbaren ETFs aus dem ESMA-Register FIRDS.

   Quelle: ESMA Financial Instruments Reference Data System (FULINS_C, Organismen fuer
   gemeinsame Anlagen), oeffentlich und kostenlos (registers.esma.europa.eu). Ein Eintrag
   je ISIN und Handelsplatz; wir fassen je ISIN zusammen.

   Auswahl: CFI-Klasse CE (boersengehandelte Fonds) sowie CI mit "ETF" im Namen
   (einige aktive ETFs sind so gemeldet), gehandelt an mindestens einem deutschen Platz.

   Handelsplaetze (MIC):
     HAMN  LS Exchange (Hamburg)   -> handelt Trade Republic
     MUND  gettex (Muenchen)        -> handelt Scalable Capital (neben Xetra)
     XETA/XETU Xetra
     XGAT  Tradegate
   Alle anderen deutschen Plaetze (Frankfurt, Stuttgart, Duesseldorf, Berlin, Hannover,
   Muenchen) zaehlen als "weitere deutsche Boerse".

   Aufruf: node scripts/vorsorge/ucits-universe.mjs --out <datei.json> [--file <FULINS_C.xml|.zip>]
           node scripts/vorsorge/ucits-universe.mjs --pruefe <universe.json>   (taugt der Stand als Rueckfall?)
*/
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { inflateRawSync } from "node:zlib";

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []));

const SOLR = "https://registers.esma.europa.eu/solr/esma_registers_firds_files/select";
export const VENUES = {
  HAMN: "lsx", MUND: "gettex", XETA: "xetra", XETU: "xetra", XGAT: "tradegate",
};
const DE_OTHER = new Set(["FRAA", "FRAB", "FRAU", "FRAV", "STUB", "STUF", "STUA", "STUC", "STUE", "DUSB", "DUSD", "DUSC", "HAMB", "HAMQ", "HAND", "HANB", "MUNB", "MUNC", "BERA", "BERB", "BERC", "EQTA", "EQTB", "EQTC", "EQTD", "BTFE", "XBER"]);

/** Erste Datei eines ZIP (FIRDS liefert genau eine) entpacken. */
export function unzipFirst(buf) {
  if (buf.readUInt32LE(0) !== 0x04034b50) throw Error("ZIP_HEADER");
  const method = buf.readUInt16LE(8);
  let size = buf.readUInt32LE(18);
  const nameLen = buf.readUInt16LE(26), extraLen = buf.readUInt16LE(28);
  const start = 30 + nameLen + extraLen;
  if (size === 0 || size === 0xffffffff) {
    // Groesse steht im Zentralverzeichnis
    const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    const cd = buf.readUInt32LE(eocd + 16);
    size = buf.readUInt32LE(cd + 20);
  }
  const data = buf.subarray(start, start + size);
  return method === 0 ? data : inflateRawSync(data);
}

const unesc = (s) => s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'");

/** FIRDS-XML -> Map ISIN -> {name, kurz, cfi, waehrung, lei, mics:Set} */
export function parseFirds(xml) {
  const out = new Map();
  const re = /<RefData>([\s\S]*?)<\/RefData>/g;
  let m;
  while ((m = re.exec(xml))) {
    const r = m[1];
    const isin = /<Id>([A-Z]{2}[A-Z0-9]{9}\d)<\/Id>/.exec(r)?.[1];
    if (!isin) continue;
    const cfi = /<ClssfctnTp>(\w+)</.exec(r)?.[1] || "";
    const venue = /<TradgVnRltdAttrbts><Id>(\w+)<\/Id>/.exec(r)?.[1];
    let e = out.get(isin);
    if (!e) {
      e = { name: unesc(/<FullNm>([\s\S]*?)<\/FullNm>/.exec(r)?.[1] || ""), kurz: unesc(/<ShrtNm>([\s\S]*?)<\/ShrtNm>/.exec(r)?.[1] || ""), cfi, waehrung: /<NtnlCcy>(\w+)</.exec(r)?.[1] || null, lei: /<Issr>(\w+)<\/Issr>/.exec(r)?.[1] || null, mics: new Set() };
      out.set(isin, e);
    }
    if (venue) e.mics.add(venue);
    const nm = unesc(/<FullNm>([\s\S]*?)<\/FullNm>/.exec(r)?.[1] || "");
    if (nm && nm !== e.name && namePunkte(nm) > namePunkte(e.name)) e.name = nm;
  }
  return out;
}

/** Jeder Handelsplatz meldet seinen eigenen Namen; lesbare Langnamen (Kleinbuchstaben, wenige Abkuerzungspunkte) gewinnen. */
export function namePunkte(n) {
  const s = String(n || "");
  return (/[a-z]/.test(s) ? 40 : 0) - 6 * (s.match(/\./g) || []).length - 3 * (s.match(/\b[A-Z][a-z]{0,3}\./g) || []).length + Math.min(s.length, 60) / 3;
}

export function isEtf(e) {
  if (e.cfi.startsWith("CE")) return true;
  return e.cfi.startsWith("CI") && /\bETF\b|UCITS ET|\bETFS\b/i.test(e.name + " " + e.kurz);
}

export function toUniverse(map) {
  const rows = [];
  for (const [isin, e] of map) {
    if (!isEtf(e)) continue;
    const flags = { lsx: false, gettex: false, xetra: false, tradegate: false, weitereDE: false };
    for (const mic of e.mics) { if (VENUES[mic]) flags[VENUES[mic]] = true; else if (DE_OTHER.has(mic)) flags.weitereDE = true; }
    if (!Object.values(flags).some(Boolean)) continue;
    rows.push({ isin, name: e.name, kurz: e.kurz, cfi: e.cfi, waehrung: e.waehrung, lei: e.lei, ...flags });
  }
  rows.sort((a, b) => a.isin.localeCompare(b.isin));
  return rows;
}

/** Abruf mit zwei Wiederholungen: Das ESMA-Register antwortet zeitweise mit 502 und einer HTML-Seite. */
export async function holen(url, lesen, { pausen = [20e3, 60e3], abruf = fetch } = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await abruf(url, { signal: AbortSignal.timeout(180e3) });
      if (!r.ok) throw Error("FIRDS_HTTP_" + r.status);
      return await lesen(r);
    } catch (e) {
      if (i >= pausen.length) throw e;
      console.log("ESMA-Abruf fehlgeschlagen, neuer Versuch:", e.message);
      await new Promise((f) => setTimeout(f, pausen[i]));
    }
  }
}
/** Rueckfall auf das letzte Verzeichnis: vollstaendig und hoechstens 16 Tage alt (ESMA veroeffentlicht woechentlich). */
export const RUECKFALL_TAGE = 16;
export function rueckfallOk(u, heute = new Date().toISOString().slice(0, 10)) {
  const t = u && u.stand ? (Date.parse(heute) - Date.parse(u.stand)) / 864e5 : NaN;
  return !!u && u.schema === "vu-vorsorge-ucits-universe-1.0.0" && Array.isArray(u.rows) && u.rows.length > 3000 && t >= 0 && t <= RUECKFALL_TAGE;
}

async function latestFile() {
  const to = new Date().toISOString().slice(0, 10), from = new Date(Date.now() - 21 * 864e5).toISOString().slice(0, 10);
  const q = `${SOLR}?q=*&fq=file_type:FULINS&fq=publication_date:%5B${from}T00:00:00Z%20TO%20${to}T23:59:59Z%5D&wt=json&rows=500`;
  const d = await holen(q, (r) => r.json());
  const files = d.response.docs.filter((x) => /^FULINS_C_/.test(x.file_name)).sort((a, b) => b.publication_date.localeCompare(a.publication_date));
  if (!files.length) throw Error("FIRDS_KEINE_DATEI");
  const date = files[0].publication_date.slice(0, 10);
  return files.filter((f) => f.publication_date.slice(0, 10) === date);
}

async function main() {
  if (args.pruefe) {
    const u = JSON.parse(readFileSync(args.pruefe, "utf8")), ok = rueckfallOk(u);
    console.log("Rueckfall", u.stand, u.rows?.length, ok ? "ok" : "zu alt oder unvollstaendig");
    process.exit(ok ? 0 : 1);
  }
  if (!args.out) { console.error("--out fehlt"); process.exit(2); }
  let xmls = [], stand;
  if (args.file) {
    const b = readFileSync(args.file);
    xmls.push((args.file.endsWith(".zip") ? unzipFirst(b) : b).toString("utf8"));
    stand = /(\d{8})/.exec(args.file)?.[1]?.replace(/(\d{4})(\d\d)(\d\d)/, "$1-$2-$3") || null;
  } else {
    const files = await latestFile();
    stand = files[0].publication_date.slice(0, 10);
    for (const f of files) {
      xmls.push(await holen(f.download_link, async (r) => unzipFirst(Buffer.from(await r.arrayBuffer())).toString("utf8")));
      console.log("geladen", f.file_name);
    }
  }
  const map = new Map();
  for (const x of xmls) for (const [k, v] of parseFirds(x)) { const e = map.get(k); if (e) for (const mic of v.mics) e.mics.add(mic); else map.set(k, v); }
  const rows = toUniverse(map);
  const count = (k) => rows.filter((r) => r[k]).length;
  const out = { schema: "vu-vorsorge-ucits-universe-1.0.0", stand, quelle: "ESMA FIRDS FULINS_C", anzahl: rows.length, plaetze: { lsx: count("lsx"), gettex: count("gettex"), xetra: count("xetra"), tradegate: count("tradegate") }, rows };
  mkdirSync(dirname(args.out), { recursive: true });
  writeFileSync(args.out, JSON.stringify(out));
  console.log("ETFs", rows.length, out.plaetze);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
