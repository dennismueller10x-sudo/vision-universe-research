#!/usr/bin/env node
/* Vorsorge · Anbieter-Probe fuer UCITS-ETFs (Altersvorsorgedepot, Stufe 2).

   Frage: Liefern Twelve Data und FMP (Free-Plan) die ETFs, die Marketstack in
   Stufe 1 nicht hatte, und warum fehlen sie bei Marketstack?

   Eingang: Bericht der Stufe 1 (docs/reports/vorsorge-etf-probe/report.json):
   alle Fokus-ISINs ohne Marketstack-Historie plus eine Stichprobe gefundener
   ISINs als Gegenprobe. Kuerzel und Name kommen aus der Xetra-Liste (privat).

   Je ISIN:
     Marketstack  /tickerslist?search=<ISIN|Kuerzel|Name>, /tickers/<Kuerzel>.DE,
                  /eod/latest mit <Kuerzel>.DE und <Kuerzel>.XETRA
     Twelve Data  /symbol_search (ISIN, Kuerzel), /time_series XETR ab 2000
     FMP          /stable/search-isin, /stable/search-symbol, /historical-price-eod/light <Kuerzel>.DE;
                  zusaetzlich /etf/info und /etf/holdings fuer drei Fonds
   Free-Plan-Grenzen: Twelve Data 8 Anfragen/Minute (Abstand 8 s), FMP hoechstens
   200 Anfragen je Lauf, Marketstack hoechstens 300 Anfragen je Lauf.

   Ausgabe: Bericht ohne Kurse (je ISIN und Anbieter: Symbol, Zeitraum, Anzahl
   Handelstage, groesste Luecke). Schluessel erscheinen nie in Bericht oder Log. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { loadXetra, seriesStats } from "./marketstack-etf-probe.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const PROBE_LIMITS = { marketstack: 300, twelveData: 140, fmp: 200, twelveDataSpacingMs: 8000, fmpSpacingMs: 400, sampleFound: 8, holdingsSymbols: ["SXR8", "SXRV", "VWCE"] };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = () => [process.env.MARKETSTACK_API_KEY, process.env.TWELVE_DATA_API_KEY, process.env.FMP_API_KEY].filter(Boolean);
export function redact(s, keys = KEYS()) {
  let out = String(s);
  for (const k of keys) if (k) out = out.split(k).join("[REDACTED]");
  return out.replace(/(access_key|apikey|api_key)=[^&\s"]*/gi, "$1=[REDACTED]");
}

/** Auswahl: fehlende Fokus-ISINs plus Stichprobe gefundener (je Gruppe verteilt). */
export function pickTargets(stage1, sample = PROBE_LIMITS.sampleFound) {
  const rows = Object.entries(stage1?.historie?.jeIsin || {});
  const missing = rows.filter(([, v]) => v.status !== "OK").map(([isin, v]) => ({ isin, rolle: "fehlt-bei-marketstack", gruppen: v.gruppen, anbieter: v.anbieter }));
  const found = rows.filter(([, v]) => v.status === "OK");
  const picked = [], seen = new Set();
  for (const g of ["scalable-capital", "trade-republic", "vergleich", "themen-stichprobe"]) {
    for (const [isin, v] of found) {
      if (picked.length >= sample) break;
      if (seen.has(isin) || !v.gruppen?.includes(g)) continue;
      if (picked.filter((p) => p.gruppen.includes(g)).length >= Math.ceil(sample / 4)) break;
      seen.add(isin); picked.push({ isin, rolle: "gegenprobe-gefunden", gruppen: v.gruppen, anbieter: v.anbieter, marketstack: { from: v.from, to: v.to, rows: v.rows } });
    }
  }
  return [...missing, ...picked];
}

/** Kursreihe [{date, close}] -> Kennzahlen ohne Kurse (rows, from, to, maxGapDays). */
export function stats(points) {
  const pts = points.filter((p) => p.date && Number.isFinite(p.close)).sort((a, b) => a.date.localeCompare(b.date));
  return seriesStats(pts.map((p) => [p.date, p.close]));
}

function makeClient(name, { base, keyParam, key, limit, spacingMs }) {
  let used = 0, last = 0;
  return {
    get used() { return used; },
    async get(path, params = {}) {
      if (!key) return { ok: false, error: "notConfigured" };
      if (used >= limit) return { ok: false, error: "budgetExhausted" };
      const wait = last + spacingMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now(); used++;
      const url = new URL(base + path);
      for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
      url.searchParams.set(keyParam, key);
      try {
        const r = await fetch(url, { headers: { "user-agent": "vision-universe-research (vorsorge provider probe)" }, signal: AbortSignal.timeout(45000) });
        const text = await r.text();
        let body; try { body = JSON.parse(text); } catch { body = null; }
        const apiErr = body && !Array.isArray(body) && (body.status === "error" || body.error || body["Error Message"]);
        if (!r.ok || apiErr) {
          const msg = body?.message || body?.error?.code || body?.error?.message || body?.["Error Message"] || text.slice(0, 160);
          return { ok: false, http: r.status, error: redact(typeof msg === "string" ? msg : JSON.stringify(msg)).slice(0, 220) };
        }
        return { ok: true, http: r.status, body };
      } catch (e) { return { ok: false, error: redact(e?.message || e).slice(0, 160) }; }
    },
  };
}

const short = (rows, pick) => (Array.isArray(rows) ? rows : []).slice(0, 8).map(pick);

async function probeMarketstack(ms, t) {
  const out = {};
  for (const [label, search] of [["isin", t.isin], ["kuerzel", t.mnemonic], ["name", t.nameSearch]]) {
    if (!search) continue;
    const r = await ms.get("/tickerslist", { search, limit: 50 });
    out["suche_" + label] = r.ok ? { treffer: r.body?.pagination?.total ?? r.body?.data?.length ?? 0, beispiele: short(r.body?.data, (d) => [d.ticker, d.stock_exchange?.acronym || d.stock_exchange?.mic || d.exchange, d.name].filter(Boolean).join(" | ")) } : { fehler: r.error, http: r.http };
  }
  if (t.mnemonic) {
    const r = await ms.get("/tickers/" + encodeURIComponent(t.mnemonic + ".DE"));
    out.ticker_DE = r.ok ? { gefunden: true, name: r.body?.name || r.body?.data?.name || null } : { fehler: r.error, http: r.http };
    for (const sym of [t.mnemonic + ".DE", t.mnemonic + ".XETRA", t.mnemonic + ".F"]) {
      const e = await ms.get("/eod/latest", { symbols: sym });
      const row = e.ok ? (e.body?.data || [])[0] : null;
      out["eodLatest_" + sym.split(".")[1]] = e.ok ? (row ? { datum: String(row.date || "").slice(0, 10), boerse: row.exchange || null } : { leer: true }) : { fehler: e.error, http: e.http };
    }
  }
  return out;
}

async function probeTwelveData(td, t) {
  const out = {};
  let best = null;
  for (const [label, symbol] of [["isin", t.isin], ["kuerzel", t.mnemonic]]) {
    if (!symbol) continue;
    const r = await td.get("/symbol_search", { symbol, outputsize: 30 });
    const data = r.ok ? r.body?.data || [] : [];
    out["suche_" + label] = r.ok ? { treffer: data.length, beispiele: short(data, (d) => [d.symbol, d.mic_code, d.exchange, d.currency, d.instrument_type].join(" | ")) } : { fehler: r.error, http: r.http };
    best ||= data.find((d) => d.mic_code === "XETR") || null;
  }
  const symbol = best?.symbol || t.mnemonic;
  if (symbol) {
    const r = await td.get("/time_series", { symbol, mic_code: "XETR", interval: "1day", start_date: "2000-01-01", outputsize: 5000, order: "ASC" });
    out.historie = r.ok
      ? { symbol, waehrung: r.body?.meta?.currency || null, ...stats((r.body?.values || []).map((v) => ({ date: String(v.datetime).slice(0, 10), close: Number(v.close) }))) }
      : { symbol, fehler: r.error, http: r.http };
  }
  return out;
}

async function probeFmp(fmp, t) {
  const out = {};
  const r1 = await fmp.get("/search-isin", { isin: t.isin });
  out.suche_isin = r1.ok ? { treffer: (r1.body || []).length, beispiele: short(r1.body, (d) => [d.symbol, d.name, d.exchange || d.exchangeShortName].filter(Boolean).join(" | ")) } : { fehler: r1.error, http: r1.http };
  if (t.mnemonic) {
    const r2 = await fmp.get("/search-symbol", { query: t.mnemonic });
    out.suche_kuerzel = r2.ok ? { treffer: (r2.body || []).length, beispiele: short(r2.body, (d) => [d.symbol, d.exchange || d.exchangeFullName, d.currency].filter(Boolean).join(" | ")) } : { fehler: r2.error, http: r2.http };
    const de = (r1.ok ? r1.body : []).find((d) => /\.DE$/.test(d.symbol))?.symbol || t.mnemonic + ".DE";
    const r3 = await fmp.get("/historical-price-eod/light", { symbol: de, from: "2000-01-01" });
    const rows = r3.ok ? (Array.isArray(r3.body) ? r3.body : r3.body?.historical || []) : [];
    out.historie = r3.ok ? { symbol: de, ...stats(rows.map((p) => ({ date: String(p.date).slice(0, 10), close: Number(p.price ?? p.close) }))) } : { symbol: de, fehler: r3.error, http: r3.http };
  }
  return out;
}

function verdict(entry) {
  const hasHist = (h) => h && h.rows > 0;
  return {
    marketstack: entry.rolle === "gegenprobe-gefunden" || Object.entries(entry.marketstack || {}).some(([k, v]) => k.startsWith("eodLatest_") && v.datum),
    twelveData: hasHist(entry.twelveData?.historie),
    fmp: hasHist(entry.fmp?.historie),
  };
}

function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) { const k = argv[i].replace(/^--/, ""); const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true"; o[k] = v; }
  return o;
}

async function main() {
  const a = args(process.argv);
  const stage1 = JSON.parse(readFileSync(resolve(ROOT, a.stage1 || "docs/reports/vorsorge-etf-probe/report.json"), "utf8"));
  const targets = pickTargets(stage1);
  const xetra = await loadXetra();
  const byIsin = new Map(xetra.rows.map((r) => [r.isin, r]));
  for (const t of targets) {
    const x = byIsin.get(t.isin);
    t.mnemonic = x?.mnemonic || null;
    t.xetraErsterHandel = x?.firstTradingDate || null;
    t.nameSearch = x?.name ? x.name.replace(/[^A-Za-z0-9 ]/g, " ").split(/\s+/).filter((w) => w.length > 2).slice(0, 3).join(" ") : null;
  }
  console.log(`Ziele: ${targets.length} (fehlend ${targets.filter((t) => t.rolle === "fehlt-bei-marketstack").length})`);
  if (a["dry-run"] === "true") { console.log(targets.map((t) => `${t.isin} ${t.mnemonic} ${t.rolle}`).join("\n")); return; }

  const ms = makeClient("marketstack", { base: "https://api.marketstack.com/v2", keyParam: "access_key", key: process.env.MARKETSTACK_API_KEY, limit: PROBE_LIMITS.marketstack, spacingMs: 250 });
  const td = makeClient("twelve-data", { base: "https://api.twelvedata.com", keyParam: "apikey", key: process.env.TWELVE_DATA_API_KEY, limit: PROBE_LIMITS.twelveData, spacingMs: PROBE_LIMITS.twelveDataSpacingMs });
  const fmp = makeClient("fmp", { base: "https://financialmodelingprep.com/stable", keyParam: "apikey", key: process.env.FMP_API_KEY, limit: PROBE_LIMITS.fmp, spacingMs: PROBE_LIMITS.fmpSpacingMs });

  const results = [];
  // Twelve Data ist der Engpass (8/min); die drei Anbieter laufen je ISIN parallel.
  for (const t of targets) {
    const [m, tw, f] = await Promise.all([
      t.rolle === "fehlt-bei-marketstack" ? probeMarketstack(ms, t) : Promise.resolve(null),
      probeTwelveData(td, t), probeFmp(fmp, t),
    ]);
    const entry = { isin: t.isin, kuerzel: t.mnemonic, rolle: t.rolle, gruppen: t.gruppen, anbieter: t.anbieter, xetraErsterHandel: t.xetraErsterHandel, marketstack: m || t.marketstack, twelveData: tw, fmp: f };
    entry.ergebnis = verdict(entry);
    results.push(entry);
    console.log(`${t.isin} ${t.mnemonic || "-"} ms=${entry.ergebnis.marketstack} td=${entry.ergebnis.twelveData} fmp=${entry.ergebnis.fmp}`);
  }

  const etf = {};
  for (const s of PROBE_LIMITS.holdingsSymbols) {
    const info = await fmp.get("/etf/info", { symbol: s + ".DE" });
    const hold = await fmp.get("/etf/holdings", { symbol: s + ".DE" });
    const tdEtf = await td.get("/etfs/world/composition", { symbol: s, mic_code: "XETR" });
    etf[s] = {
      fmpInfo: info.ok ? { felder: Object.keys((Array.isArray(info.body) ? info.body[0] : info.body) || {}).slice(0, 30) } : { fehler: info.error, http: info.http },
      fmpHoldings: hold.ok ? { positionen: (hold.body || []).length } : { fehler: hold.error, http: hold.http },
      twelveDataComposition: tdEtf.ok ? { felder: Object.keys(tdEtf.body?.etf?.composition || tdEtf.body || {}).slice(0, 20) } : { fehler: tdEtf.error, http: tdEtf.http },
    };
  }

  const sum = (rolle, key) => results.filter((r) => r.rolle === rolle && r.ergebnis[key]).length;
  const n = (rolle) => results.filter((r) => r.rolle === rolle).length;
  const report = {
    schema: "vu-vorsorge-etf-provider-probe-1",
    erstellt: new Date().toISOString(),
    forschung: "Forschung, nicht veroeffentlicht",
    hinweis: "Keine Kurse; je Anbieter nur Symbol, Zeitraum, Anzahl Handelstage und groesste Luecke.",
    zusammenfassung: Object.fromEntries(["fehlt-bei-marketstack", "gegenprobe-gefunden"].map((r) => [r, { anzahl: n(r), marketstackNachpruefung: sum(r, "marketstack"), twelveData: sum(r, "twelveData"), fmp: sum(r, "fmp") }])),
    anfragen: { marketstack: ms.used, twelveData: td.used, fmp: fmp.used },
    etfEndpunkte: etf,
    jeIsin: results,
  };
  const outFile = resolve(ROOT, a.report || "docs/reports/vorsorge-etf-probe/provider-probe.json");
  mkdirSync(dirname(outFile), { recursive: true });
  writeFileSync(outFile, redact(JSON.stringify(report, null, 1)) + "\n");
  console.log(JSON.stringify(report.zusammenfassung), JSON.stringify(report.anfragen));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(redact(e?.message || e)); process.exit(1); });
