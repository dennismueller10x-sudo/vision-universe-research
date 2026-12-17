#!/usr/bin/env node
/* =========================================================================
   Erzeuger der Datenart shortData (core/registry/domains.json): Short-Daten je Aktie der Aktienseite.

     node products/aktie/producer/build-short-data.mjs [--out=quant/data/market/short] [--as-of=JJJJ-MM-TT]

   Liest drei öffentliche Quellen (products/aktie/producer/short-data.mjs) und das Aktienuniversum der Aktienseite
   (discover/data/stock-index/US_REAL.json, Aktienbasis aus discover/data/stocks/US_REAL/<T>.json, Splits aus
   quant/data/market/discover-series-long/<securityId>.json#corporateActions). Schreibt
     <out>/meta.json             Stand, Quellen, Zählungen
     <out>/rows/<shardKey>.json  {asOf, rows: {Kürzel: Zeile}}
   Nur im Datenzweig data/live (BRANCH_ONLY), Lauf: pipeline-daily.yml, Teil short.
   Bricht ohne Ausgabe ab, wenn eine Pflichtquelle (Short-Volumen, Short Interest) fehlt.
   ========================================================================= */
import { readFileSync, existsSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import * as SD from "./short-data.mjs";

const require = createRequire(import.meta.url);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const Identity = require("../../../core/identity.js");

export const FINRA_VOLUME_URL = (ymd) => "https://cdn.finra.org/equity/regsho/daily/CNMSshvol" + ymd + ".txt";
export const FINRA_SI_URL = "https://api.finra.org/data/group/otcMarket/name/consolidatedShortInterest";
export const NASDAQ_THRESHOLD_URL = (ymd) => "https://www.nasdaqtrader.com/dynamic/symdir/regsho/nasdaqth" + ymd + ".txt";
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const NYSE_THRESHOLD_URL = (iso, market) => {
  const [y, m, d] = iso.split("-");
  return "https://www.nyse.com/api/regulatory/threshold-securities/download?selectedDate=" + d + "-" + MON[Number(m) - 1] + "-" + y + "&market=" + encodeURIComponent(market);
};
const NYSE_MARKETS = { nyse: "NYSE", american: "NYSE American", arca: "NYSE Arca" };
const SI_FIELDS = ["symbolCode", "settlementDate", "currentShortPositionQuantity", "previousShortPositionQuantity", "daysToCoverQuantity", "averageDailyVolumeQuantity", "marketClassCode"];
const UA = { "User-Agent": "vision-universe-research-data/1.0" };

const ymd = (iso) => iso.replace(/-/g, "");
const isoOf = (d) => d.toISOString().slice(0, 10);
const addDays = (iso, n) => { const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };
const weekday = (iso) => new Date(iso + "T00:00:00Z").getUTCDay();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GET/POST mit Wiederholung bei Netz- und 5xx-Fehlern; 403/404 = es gibt die Datei nicht (Wochenende, Feiertag). */
async function request(fetchImpl, url, opts = {}, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetchImpl(url, { ...opts, headers: { ...UA, ...(opts.headers || {}) } });
      if (r.status === 403 || r.status === 404) return null;
      if (r.ok) return r;
      if (r.status < 500 && r.status !== 429) throw new Error("HTTP_" + r.status + " " + url);
    } catch (e) { if (i >= tries - 1) throw e; }
    if (i >= tries - 1) throw new Error("UNREACHABLE " + url);
    await sleep(800 * 2 ** i);
  }
}

/** Die jüngsten Handelstage mit FINRA-Datei (rückwärts ab asOf, höchstens 45 Kalendertage). */
export async function fetchVolume(fetchImpl, asOf, want = SD.VOLUME_DAYS) {
  const out = [];
  for (let iso = asOf, n = 0; out.length < want && n < 45; iso = addDays(iso, -1), n++) {
    if (weekday(iso) === 0 || weekday(iso) === 6) continue;
    const r = await request(fetchImpl, FINRA_VOLUME_URL(ymd(iso)));
    if (!r) continue;
    const p = SD.parseShortVolume(await r.text());
    if (p.date && p.rows.size > 1000) out.push(p);
  }
  return out;
}

async function siProbe(fetchImpl, iso) {
  const body = { limit: 1, fields: ["symbolCode"], compareFilters: [{ compareType: "EQUAL", fieldName: "settlementDate", fieldValue: iso }] };
  const r = await request(fetchImpl, FINRA_SI_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  return r ? Number(r.headers.get("record-total")) || 0 : 0;
}

/** Stichtage des Short Interest: um den 15. und das Monatsende (FINRA verschiebt auf den Handelstag davor). */
export function siCandidates(asOf, months = 5) {
  const out = [];
  const [y0, m0] = asOf.split("-").map(Number);
  for (let k = 0; k < months; k++) {
    const first = new Date(Date.UTC(y0, m0 - 1 - k, 1)), y = first.getUTCFullYear(), m = first.getUTCMonth() + 1;
    const mm = String(m).padStart(2, "0");
    const last = isoOf(new Date(Date.UTC(y, m, 0)));
    for (const anchor of [last, y + "-" + mm + "-15"]) {
      if (anchor > asOf) continue;
      const days = [];
      for (let iso = anchor; days.length < 3; iso = addDays(iso, -1)) if (weekday(iso) !== 0 && weekday(iso) !== 6) days.push(iso);
      out.push(days);
    }
  }
  return out;
}

export async function fetchShortInterest(fetchImpl, asOf, want = SD.SI_POINTS) {
  const out = [];
  for (const days of siCandidates(asOf)) {
    if (out.length >= want) break;
    for (const iso of days) {
      const total = await siProbe(fetchImpl, iso);
      if (!total) continue;
      const rows = [];
      for (let offset = 0; offset < total; offset += 5000) {
        const body = { limit: 5000, offset, fields: SI_FIELDS, compareFilters: [{ compareType: "EQUAL", fieldName: "settlementDate", fieldValue: iso }] };
        const r = await request(fetchImpl, FINRA_SI_URL, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
        const part = r ? await r.json() : [];
        if (!Array.isArray(part)) throw new Error("FINRA_SI_FORMAT");
        rows.push(...part);
        if (part.length < 5000) break;
      }
      if (rows.length < total * 0.98) throw new Error("FINRA_SI_INCOMPLETE " + iso + " " + rows.length + "/" + total);
      out.push({ date: iso, rows });
      break;
    }
  }
  return out;
}

/** Threshold-Listen je Handelstag (Tage aus der FINRA-Reihe). Eine fehlende Liste ist null, nie "leer". */
export async function fetchThreshold(fetchImpl, dates) {
  const out = [];
  for (const iso of dates.slice(0, SD.THRESHOLD_DAYS)) {
    const lists = {};
    const nasdaq = await request(fetchImpl, NASDAQ_THRESHOLD_URL(ymd(iso))).catch(() => null);
    lists.nasdaq = nasdaq ? SD.parseThreshold(await nasdaq.text()) : null;
    for (const [k, market] of Object.entries(NYSE_MARKETS)) {
      const r = await request(fetchImpl, NYSE_THRESHOLD_URL(iso, market)).catch(() => null);
      lists[k] = r ? SD.parseThreshold(await r.text()) : null;
    }
    out.push({ date: iso, lists });
  }
  return out;
}

function readJson(path) { return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null; }

/** Aktien der Aktienseite mit Aktienbasis und Splits. */
export function loadUniverse(root) {
  const idx = readJson(join(root, "discover/data/stock-index/US_REAL.json"));
  if (!idx || !Array.isArray(idx.symbols)) throw new Error("DISCOVER_INDEX_MISSING");
  const out = new Map();
  for (const t of idx.symbols) {
    const d = readJson(join(root, "discover/data/stocks/US_REAL", t + ".json"));
    const mc = d && d.fundamentals && d.fundamentals.valuation && d.fundamentals.valuation.marketCap;
    let splits = [];
    if (mc && mc.shares && !mc.splitFaktor) {
      const long = readJson(join(root, "quant/data/market/discover-series-long", Identity.securityIdForTicker(t) + ".json"));
      splits = (long && long.corporateActions && Array.isArray(long.corporateActions.splits)) ? long.corporateActions.splits : [];
    }
    out.set(t, mc && mc.shares ? { shares: mc.shares, sharesEnd: mc.sharesEnd, splitFactorApplied: !!mc.splitFaktor, splits } : {});
  }
  return out;
}

export async function run({ root = ROOT, out = SD.OUT_DIR, asOf = isoOf(new Date()), fetchImpl = globalThis.fetch, log = console.log } = {}) {
  const universe = loadUniverse(root);
  const volume = await fetchVolume(fetchImpl, asOf);
  if (!volume.length) throw new Error("FINRA_VOLUME_MISSING");
  const si = await fetchShortInterest(fetchImpl, asOf);
  if (!si.length) throw new Error("FINRA_SHORT_INTEREST_MISSING");
  const threshold = await fetchThreshold(fetchImpl, volume.map((v) => v.date));
  const { rows, counts } = SD.buildRows({ universe, volume, threshold, si });
  const shards = SD.shard(rows, Identity.shardKey);
  const dir = resolve(root, out);
  rmSync(join(dir, "rows"), { recursive: true, force: true });
  mkdirSync(join(dir, "rows"), { recursive: true });
  for (const [k, part] of Object.entries(shards)) {
    if (!/^[A-Z0-9_]{1,2}$/.test(k)) throw new Error("SHARD_KEY_INVALID " + k);
    writeFileSync(join(dir, "rows", k + ".json"), JSON.stringify({ schemaVersion: SD.SCHEMA, asOf: volume[0].date, rows: part }));
  }
  const meta = {
    schemaVersion: SD.SCHEMA,
    generatedAt: new Date().toISOString(),
    asOf: volume[0].date,
    shortInterestAsOf: si[0].date,
    label: "Short-Daten (Angaben Dritter: FINRA, Nasdaq, NYSE). Keine Empfehlung.",
    sources: {
      shortVolume: { name: "FINRA Reg SHO Daily Short Sale Volume", dates: volume.map((v) => v.date), note: "Anteil der als Leerverkauf gemeldeten Umsätze an FINRA-Meldestellen; enthält Market-Maker-Geschäfte." },
      shortInterest: { name: "FINRA Consolidated Short Interest", dates: si.map((s) => s.date), note: "Offene Short-Position zum Stichtag, zweimal im Monat, mit Days to Cover." },
      threshold: { name: "Reg SHO Threshold Lists (Nasdaq, NYSE, NYSE American, NYSE Arca)", dates: threshold.map((t) => t.date),
        lists: Object.fromEntries(Object.keys(threshold[0] ? threshold[0].lists : {}).map((k) => [k, threshold[0].lists[k] ? threshold[0].lists[k].size : null])) },
      shares: { name: "Aktienbasis der Discover-Aktiendatei (SEC, split-bestätigt)", path: "discover/data/stocks/US_REAL/<T>.json#fundamentals.valuation.marketCap" }
    },
    levels: SD.LEVELS,
    pressure: { label: "Short-Druck 0–100: Rang unter den US-Aktien mit Short-Quote und Days to Cover. Beschreibung, keine Empfehlung, kein Quant-Faktor.",
      weights: SD.PRESSURE_WEIGHTS, bands: SD.PRESSURE_BANDS, parts: { q: "Short-Quote", d: "Days to Cover", g: "Veränderung zum Stichtag davor", v: "Short-Anteil am Umsatz, Ø 20 Tage" } },
    shardBy: "core/identity.js#shardKey",
    counts: { ...counts, shards: Object.keys(shards).length }
  };
  writeFileSync(join(dir, "meta.json"), JSON.stringify(meta, null, 1) + "\n");
  log("SHORT_DATA " + JSON.stringify({ asOf: meta.asOf, shortInterestAsOf: meta.shortInterestAsOf, ...meta.counts }));
  return meta;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const a = process.argv.find((x) => x.startsWith("--" + k + "=")); return a ? a.slice(k.length + 3) : undefined; };
  run({ out: arg("out") || SD.OUT_DIR, asOf: arg("as-of") || isoOf(new Date()) }).catch((e) => { console.error(String(e && e.stack || e)); process.exit(1); });
}
