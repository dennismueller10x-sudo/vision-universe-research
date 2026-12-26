#!/usr/bin/env node
/* Vorsorge · Positionslisten von Anbietern mit Zielgruppen-Abfrage (UBS, L&G, First Trust).

   Owner-Freigabe 23.12.2026: Die Seiten fragen vor den Daten nach Land und Anlegertyp; wir bestaetigen
   "Deutschland / Privatanleger" (nie "professionell"). Kein Captcha, kein Login, keine 403-Umgehung, ehrlicher
   User-Agent, eine Anfrage nach der anderen mit Pause. Die Listen sind dieselben, die Privatanleger auf der
   Fondsseite als Datei herunterladen.

     UBS          Fondsliste und Bestaende ueber die GraphQL-Schnittstelle der ETF-Seite (Token je Lauf)
     L&G          Zielgruppe setzen (Cookie), Fondsseite lesen, dort verlinkte Fundholdings.csv
     First Trust  Fondsliste aus der Produktseite, Bestaende als JSON (fund-holdings)

   Aufruf: node scripts/vorsorge/bestaende-zielgruppe.mjs --universe <universe.json> --out <dir> [--nur ubs,lg,ft]
   Schreibt bzw. ergaenzt <dir>/bestaende.json.gz im Sammlerformat ({isin: {stand, positionen[]}}); vorhandene
   Listen anderer Quellen bleiben, unsere neuen gewinnen nur, wenn sie Positionen haben. */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { gzipSync, gunzipSync } from "node:zlib";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const UA = "VisionUniverseResearch/1.0 (+https://research.visionuniverse.de)";
const PAUSE = 3000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const zahl = (s) => { if (s == null || s === "") return null; const t = String(s).trim(); const n = Number(/,\d+$/.test(t) || /\.\d{3}(,|$)/.test(t) ? t.replace(/\./g, "").replace(",", ".") : t.replace(/,/g, "")); return isFinite(n) ? n : null; };

let letzte = 0;
async function hol(url, opt = {}) {
  const warte = letzte + PAUSE - Date.now(); if (warte > 0) await sleep(warte);
  letzte = Date.now();
  const r = await fetch(url, { ...opt, headers: { "User-Agent": UA, ...(opt.headers || {}) }, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw Error(`HTTP ${r.status} ${url.slice(0, 80)}`);
  return r;
}

/* ------------------------------------------------------------------ UBS */
const UBS_REF = "https://www.ubs.com/de/de/assetmanagement/funds/etf.html";
const UBS_GQL = "https://www.ubs.com/app/HA4/api/graphql/";
const UBS_SEG = { sgmtKey: "etf.emwh", locale: "de_DE_RETL" };
const UBS_KOPF = { Referer: UBS_REF, locale: UBS_SEG.locale };
async function ubsPost(token, operationName, variables, query) {
  const r = await hol(UBS_GQL, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", ...UBS_KOPF }, body: JSON.stringify({ operationName, variables, query }) });
  return r.json();
}
export function ubsTabelle(d) {
  const t = d?.data?.getConstituentsExcel?.etfFundHoldingsLargestConstituents;
  const blocks = Array.isArray(t) ? t : t ? [t] : [];
  const out = []; let stand = null;
  for (const b of blocks) {
    const rows = b.row || []; stand = stand || b.date || null;
    const head = rows.find((r) => r.type === "header");
    if (!head) continue;
    const pos = (re) => head.cell.find((c) => re.test(c.data || ""))?.position;
    const pName = pos(/^Wertpapier|Name|Security/i), pIsin = pos(/^ISIN/i), pW = pos(/Gewicht|Weight/i);
    if (pName == null || pW == null) continue;
    for (const r of rows) {
      if (r.type === "header") continue;
      const cell = (p) => r.cell.find((c) => c.position === p)?.data ?? null;
      const w = zahl(cell(pW)); if (!(w > 0)) continue;
      out.push({ name: cell(pName), isin: /^[A-Z]{2}[A-Z0-9]{10}$/.test(cell(pIsin) || "") ? cell(pIsin) : null, ticker: null, gewicht: w, land: null, sektor: null, klasse: null });
    }
  }
  return { stand: stand ? String(stand).slice(0, 10) : null, positionen: out };
}
async function ubs(isins, log) {
  const token = (await (await hol("https://www.ubs.com/app/HA4/api/api/token-service/get-token", { headers: UBS_KOPF })).json()).token;
  const liste = await ubsPost(token, "allEtfFundsList", UBS_SEG, "query allEtfFundsList($sgmtKey: String!, $locale: String!) { allEtfFundsList(sgmtKey: $sgmtKey, locale: $locale) { etfFundList { instId isin } } }");
  const map = new Map((liste?.data?.allEtfFundsList?.etfFundList || []).map((f) => [f.isin, f.instId]));
  log(`UBS: ${map.size} Anteilsklassen`);
  const Q = "query GetConstituentsExcelv2($instId: String!, $sgmtKey: String!, $locale: String!) { getConstituentsExcel(instId: $instId, sgmtKey: $sgmtKey, locale: $locale) { etfFundHoldingsLargestConstituents { date row { type position cell { data position } } } } }";
  const out = {};
  for (const isin of isins) {
    const id = map.get(isin); if (!id) continue;
    try { const b = ubsTabelle(await ubsPost(token, "GetConstituentsExcelv2", { instId: String(id), ...UBS_SEG }, Q)); if (b.positionen.length) out[isin] = b; } catch (e) { log(`UBS ${isin}: ${e.message}`); }
  }
  return out;
}

/* ------------------------------------------------------------------ L&G */
const LG = "https://fundcentres.landg.com";
export function lgCsv(text) {
  const zeilen = String(text).split(/\r?\n/);
  const stand = /Basket Trade Date,?\s*(\d{4}-\d{2}-\d{2})/.exec(text)?.[1] || null;
  const k = zeilen.findIndex((z) => /^Security Description,/i.test(z));
  if (k < 0) return { stand, positionen: [] };
  const spalten = zeilen[k].split(","), iW = spalten.findIndex((s) => /Weight/i.test(s)), iI = spalten.findIndex((s) => /^ISIN$/i.test(s));
  const out = [];
  for (const z of zeilen.slice(k + 1)) {
    const f = z.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((x) => x.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')) || [];
    if (f.length < spalten.length) break;
    const w = Number(f[iW]); if (!(w > 0)) continue;
    out.push({ name: f[0].replace(/&amp;/g, "&"), isin: /^[A-Z]{2}[A-Z0-9]{10}$/.test(f[iI]) ? f[iI] : null, ticker: null, gewicht: Math.round(w * 1e8) / 1e6, land: null, sektor: null, klasse: null });
  }
  return { stand, positionen: out };
}
async function lg(isins, log) {
  const r = await hol(`${LG}/srp/audience/set?audience=150&remember_me=true&ut=de-private&jr=DE`, { redirect: "manual" });
  const cookie = (r.headers.getSetCookie?.() || []).map((c) => c.split(";")[0]).join("; ");
  const liste = await (await hol(`${LG}/srp/api/fund-centre/48?audience=150&language=3`)).json();
  const pfad = new Map();
  const lauf = (o) => { if (Array.isArray(o)) o.forEach(lauf); else if (o && typeof o === "object") { if (Array.isArray(o.data) && typeof o.data[0] === "string" && /^[A-Z]{2}[A-Z0-9]{10}$/.test(o.data[2] || "")) pfad.set(o.data[2], o.data[0]); Object.values(o).forEach(lauf); } };
  lauf(liste);
  log(`L&G: ${pfad.size} Anteilsklassen`);
  const out = {};
  for (const isin of isins) {
    let p = pfad.get(isin); if (!p) continue;
    try {
      const m = /href="([^"]*)"/.exec(p); if (m) p = m[1];
      const html = await (await hol(p.startsWith("http") ? p : LG + p, { headers: { Cookie: cookie } })).text();
      // Die Seite verlinkt Fundholdings.csv oder (neuere Fonds, 26.12.2026) Fundholdings.pdf; unter beiden Namen liefert
      // fundcentres.landg.com dieselbe Korbdatei als CSV. Mehrere Klassen auf einer Seite: die Datei mit dieser ISIN.
      const ids = [...new Set([...html.matchAll(/documents-id\/([0-9a-f-]{36})\/Fundholdings\.(csv|pdf)/gi)].map((m) => m[1] + "/Fundholdings." + m[2].toLowerCase()))];
      let fallback = null;
      for (const id of ids) {
        const text = await (await hol(`${LG}/srp/documents-id/${id}`)).text();
        const b = lgCsv(text); if (!b.positionen.length) continue;
        if (new RegExp("ETF Trading ID,?\\s*" + isin).test(text)) { out[isin] = b; fallback = null; break; }
        fallback = fallback || b;
      }
      if (!out[isin] && fallback) out[isin] = fallback;
    } catch (e) { log(`L&G ${isin}: ${e.message}`); }
  }
  return out;
}

/* ------------------------------------------------------------------ First Trust */
const FT = "https://www.ftglobalportfolios.com";
export function ftJson(d) {
  const out = [];
  for (const h of d?.fund_holdings_info || []) {
    const s = h.security_info || {}, w = zahl(h.value); if (!(w > 0)) continue;
    out.push({ name: s.security_name || s.issuer_name, isin: /^[A-Z]{2}[A-Z0-9]{10}$/.test(s.ISIN || "") ? s.ISIN : null, ticker: s.Custom || null, gewicht: w, land: s.country || null, sektor: s.classifications?.["1"] || null, klasse: s.asset_class || null });
  }
  // Buffer- und Optionsfonds (Optionen statt Aktien): keine Positionsliste im Sinne der App
  const aktien = out.filter((p) => !p.klasse || /equity/i.test(p.klasse)).reduce((a, p) => a + p.gewicht, 0);
  return { stand: d?.as_at_date || null, positionen: aktien >= 50 ? out : [] };
}
async function ft(isins, log) {
  const html = await (await hol(`${FT}/de/retail/Products/`)).text();
  const raw = /<script id="srpdata-products"[^>]*>([\s\S]*?)<\/script>/.exec(html)?.[1] || "{}";
  const data = JSON.parse(raw.replace(/,\s*([}\]])/g, "$1"));
  const id = new Map(); for (const f of data.funds || []) for (const s of f.shareclasses || []) if (s.isin) id.set(s.isin, f.id);
  log(`First Trust: ${id.size} Anteilsklassen`);
  const out = {}, cache = new Map();
  for (const isin of isins) {
    const fid = id.get(isin); if (!fid) continue;
    try {
      if (!cache.has(fid)) cache.set(fid, ftJson(await (await hol(`${FT}/srp/api/fund-holdings/1/?fund_id=${fid}&language=en_GB`)).json()));
      if (cache.get(fid).positionen.length) out[isin] = cache.get(fid);
    } catch (e) { log(`First Trust ${isin}: ${e.message}`); }
  }
  return out;
}

const ANBIETER = { ubs: [ubs, /\bUBS\b/i], lg: [lg, /\bL&G\b|LEGAL & GENERAL|LGIM/i], ft: [ft, /FIRST TRUST/i] };

async function main() {
  const a = Object.fromEntries(process.argv.slice(2).reduce((x, v, i, all) => (v.startsWith("--") ? [...x, [v.slice(2), all[i + 1]]] : x), []));
  if (!a.universe || !a.out) throw Error("--universe und --out noetig");
  const uni = JSON.parse(readFileSync(a.universe, "utf8")).rows;
  const nur = (a.nur || "ubs,lg,ft").split(",");
  const ziel = join(a.out, "bestaende.json.gz"); mkdirSync(a.out, { recursive: true });
  const best = existsSync(ziel) ? JSON.parse(gunzipSync(readFileSync(ziel)).toString("utf8")) : {};
  for (const k of nur) {
    const [fn, re] = ANBIETER[k];
    const isins = uni.filter((r) => re.test(`${r.name} ${r.kurz}`)).map((r) => r.isin);
    let neu = {};
    try { neu = await fn(isins, console.log); } catch (e) { console.log(`${k}: ${e.message}`); }
    for (const [i, b] of Object.entries(neu)) best[i] = b;
    console.log(`${k}: ${Object.keys(neu).length} Positionslisten von ${isins.length} ETFs im Universum`);
  }
  writeFileSync(ziel, gzipSync(JSON.stringify(best)));
  console.log(`Bestandslisten gesamt: ${Object.keys(best).length}`);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
