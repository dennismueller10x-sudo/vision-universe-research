#!/usr/bin/env node
/* Vorsorge · Marketstack-ETF-Probe (Altersvorsorgedepot, Stufe 1).

   Frage: Wie viele der an Xetra handelbaren ETFs liefert Marketstack, wie weit
   reicht die Historie, und was geben die ETF-Endpunkte (/etflist, /etfholdings)
   fuer UCITS-Fonds her?

   Ablauf (eine Ausfuehrung, harte Credit-Grenze, keine Wiederholung des Laufs):
     1. Universum: offizielle Xetra-Instrumentenliste (Deutsche Boerse) im Runner
        laden, nur Instrument Type ETF. Die Liste bleibt privat (Owner-Entscheidung
        06.10.2026, docs/ETF_DATA_RIGHTS.md): sie wird nie committet, nur im
        privaten Speicher abgelegt; der Bericht nennt nur Anzahlen.
     2. Verzeichnis: /exchanges/XETR/tickers (Marketstack) und Abgleich ueber ISIN,
        sonst ueber das Xetra-Kuerzel (Konvention <Kuerzel>.DE wie Europe Discover).
     3. Historie: /eod ab 2000 fuer die Fokusliste (Erstattungslisten der Anbieter
        im Altersvorsorgedepot, Vergleichsfonds, Stichprobe Themen-ETFs von HANetf
        und VanEck). Kurse bleiben privat; der Bericht nennt je ISIN nur Datum von/bis,
        Anzahl Handelstage und die groesste Luecke.
     4. ETF-Endpunkte: eine Seite /etflist und /etfholdings fuer drei Fonds.

   Ausgabe:
     --private <Pfad ausserhalb des Repos>  Rohantworten, Universum, Kursreihen (privat)
     --report  <Datei>                      Bericht ohne Kurse und ohne Xetra-Felder
   Mit VU_HISTORY_S3_* in der Umgebung werden Universum und Kursreihen zusaetzlich
   privat unter v1/vorsorge/etf-probe/<Datum>/ abgelegt. */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { gzipSync } from "node:zlib";
import { createHash } from "node:crypto";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);

export const XETRA_PAGE = "https://www.xetra.com/xetra-en/instruments/instruments";
export const XETRA_CSV_FALLBACK = "https://www.xetra.com/resource/blob/1528/58337dda4ec26b96ea5333608fc7be81/data/t7-xetr-allTradableInstruments.csv";
export const LIMITS = { hardCap: 3000, defaultCredits: 1500, minQuotaRemaining: 5000, historyFrom: "2000-01-01", maxHistoryPages: 8, directoryPages: 12, holdingsFunds: 3, themeSamplePerIssuer: 8 };

const sha = (b) => createHash("sha256").update(b).digest("hex");
export const validIsin = (s) => /^[A-Z]{2}[A-Z0-9]{9}[0-9]$/.test(String(s || ""));

/** Xetra-CSV (Semikolon, zwei Kopfzeilen vor der Spaltenzeile) -> ETF-Zeilen. */
export function parseXetraCsv(text) {
  const lines = String(text).split(/\r?\n/);
  const h = lines.findIndex((l) => l.split(";").includes("ISIN") && l.includes("Instrument Type"));
  if (h < 0) throw Error("XETRA_HEADER_NOT_FOUND");
  const cols = lines[h].split(";"), at = (k) => cols.indexOf(k);
  const idx = { status: at("Product Status"), name: at("Instrument"), isin: at("ISIN"), wkn: at("WKN"), mnemonic: at("Mnemonic"), type: at("Instrument Type"), group: at("Product Assignment Group Description"), currency: at("Currency"), first: at("First Trading Date") };
  for (const [k, v] of Object.entries(idx)) if (v < 0) throw Error("XETRA_COLUMN_MISSING:" + k);
  const asOf = (lines.find((l) => l.startsWith("Date Last Update")) || "").split(";")[1] || null;
  const rows = [], types = {};
  for (const line of lines.slice(h + 1)) {
    const c = line.split(";");
    if (c.length < cols.length / 2) continue;
    types[c[idx.type]] = (types[c[idx.type]] || 0) + 1;
    if (c[idx.type] !== "ETF" || !validIsin(c[idx.isin])) continue;
    rows.push({ isin: c[idx.isin], wkn: c[idx.wkn], mnemonic: c[idx.mnemonic], name: c[idx.name], group: c[idx.group], currency: c[idx.currency], firstTradingDate: c[idx.first] || null, active: c[idx.status] === "Active" });
  }
  return { asOf, rows, types };
}

/** Anbieter grob aus dem Xetra-Kurznamen (nur fuer die Themen-Stichprobe und Anzahlen). */
export function issuerOf(name) {
  const n = String(name || "").toUpperCase();
  const rules = [["HANETF", /^HAN/], ["VANECK", /^VAN(ECK|E[.-])/], ["ISHARES", /^(ISH|IS[ .])/], ["XTRACKERS", /^(XTR|X\(IE\)|XT[.-]|X\.)/], ["VANGUARD", /^(VANG|V\.)/], ["AMUNDI", /^(AIS|AMUNDI|AM[.-])/], ["INVESCO", /^INV/], ["SPDR", /^(SPDR|SSSPDR|SS|SSGA)/], ["WISDOMTREE", /^(WISDOMTREE|WT )/], ["UBS", /^UBS/], ["BNP", /^BNP/], ["JPMORGAN", /^JPM/], ["HSBC", /^HSBC/], ["GLOBAL X", /^(GLX|GL )/], ["FRANKLIN", /^FRK/], ["FIDELITY", /^FID/], ["DEKA", /^(DEKA|DK)/]];
  for (const [id, re] of rules) if (re.test(n)) return id;
  return "ANDERE";
}

/** Verzeichniszeilen (normalisiert) gegen das Xetra-Universum. */
export function matchDirectory(universe, directoryRows) {
  const byIsin = new Map(), bySymbol = new Map();
  for (const r of directoryRows) {
    const n = r.normalized || r;
    if (validIsin(n.isin)) byIsin.set(n.isin, n.providerTicker);
    if (n.providerTicker) bySymbol.set(String(n.providerTicker).toUpperCase(), n.providerTicker);
  }
  const out = new Map();
  for (const e of universe) {
    const conv = (e.mnemonic + ".DE").toUpperCase();
    if (byIsin.has(e.isin)) out.set(e.isin, { providerTicker: byIsin.get(e.isin), via: "ISIN" });
    else if (bySymbol.has(conv)) out.set(e.isin, { providerTicker: bySymbol.get(conv), via: "KUERZEL" });
  }
  return out;
}

/** Kennzahlen einer Tagesreihe ohne Kurswerte. */
export function seriesStats(points) {
  const d = points.map((p) => p[0]).filter(Boolean).sort();
  if (!d.length) return { rows: 0, from: null, to: null, maxGapDays: null };
  let gap = 0;
  for (let i = 1; i < d.length; i++) gap = Math.max(gap, (Date.parse(d[i]) - Date.parse(d[i - 1])) / 864e5);
  return { rows: d.length, from: d[0], to: d.at(-1), maxGapDays: gap };
}

export function focusSet(lists, universe) {
  const want = new Map();
  for (const a of lists.anbieter) for (const isin of a.isins) want.set(isin, [...(want.get(isin) || []), a.id]);
  for (const isin of lists.zusatz.isins) want.set(isin, [...(want.get(isin) || []), "vergleich"]);
  for (const brand of ["HANETF", "VANECK"]) {
    universe.filter((e) => issuerOf(e.name) === brand).slice(0, LIMITS.themeSamplePerIssuer)
      .forEach((e) => want.set(e.isin, [...(want.get(e.isin) || []), "themen-stichprobe"]));
  }
  return want;
}

async function fetchText(url) {
  const r = await fetch(url, { headers: { "user-agent": "vision-universe-research (vorsorge etf probe)" } });
  if (!r.ok) throw Error("HTTP_" + r.status + ":" + url);
  return r.text();
}
export async function loadXetra() {
  let url = XETRA_CSV_FALLBACK;
  try {
    const page = await fetchText(XETRA_PAGE);
    const m = page.match(/\/resource\/blob\/\d+\/[0-9a-f]+\/data\/t7-xetr-allTradableInstruments\.csv/);
    if (m) url = "https://www.xetra.com" + m[0];
  } catch { /* Rueckfall auf die bekannte Adresse */ }
  const text = await fetchText(url);
  return { url, text, ...parseXetraCsv(text) };
}

function args(argv) {
  const o = {};
  for (let i = 2; i < argv.length; i++) { const k = argv[i].replace(/^--/, ""); const v = argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[++i] : "true"; o[k] = v; }
  return o;
}

async function main() {
  const a = args(process.argv);
  const maxCredits = Number(a["max-credits"] || LIMITS.defaultCredits);
  if (!Number.isInteger(maxCredits) || maxCredits < 1 || maxCredits > LIMITS.hardCap) throw Error("CREDIT_CAP_INVALID");
  const reportPath = resolve(a.report || join(ROOT, "docs/reports/vorsorge-etf-probe/report.json"));
  const lists = JSON.parse(readFileSync(join(ROOT, "products/vorsorge/avd/erstattungslisten.json"), "utf8"));
  const today = new Date().toISOString().slice(0, 10);

  const xetra = await loadXetra();
  const universe = xetra.rows;
  const focus = focusSet(lists, universe);
  const uniByIsin = new Map(universe.map((e) => [e.isin, e]));
  const report = {
    schema: "vu-vorsorge-etf-probe-1", erstellt: new Date().toISOString(), forschung: "Forschung, nicht veroeffentlicht",
    universum: { quelle: "Xetra-Instrumentenliste (privat gespeichert, nicht veroeffentlicht)", stand: xetra.asOf, instrumentTypen: xetra.types, etf: universe.length, etfAktiv: universe.filter((e) => e.active).length,
      etfJeAnbieter: universe.reduce((m, e) => ((m[issuerOf(e.name)] = (m[issuerOf(e.name)] || 0) + 1), m), {}),
      etfJeWaehrung: universe.reduce((m, e) => ((m[e.currency] = (m[e.currency] || 0) + 1), m), {}) },
    fokus: { anzahl: focus.size, nichtAnXetra: [...focus.keys()].filter((i) => !uniByIsin.has(i)) },
  };

  if (a["dry-run"] === "true") {
    report.lauf = { modus: "DRY_RUN", geplanteCreditsHoechstens: LIMITS.directoryPages + focus.size * LIMITS.maxHistoryPages + 20 + 20 * LIMITS.holdingsFunds };
    mkdirSync(dirname(reportPath), { recursive: true }); writeFileSync(reportPath, JSON.stringify(report, null, 1) + "\n");
    console.log(JSON.stringify(report.lauf)); return;
  }

  const apiKey = process.env.MARKETSTACK_API_KEY;
  if (!apiKey) throw Error("MARKETSTACK_API_KEY_NOT_CONFIGURED");
  const { privateRoot } = await import("../marketstack/europe-ingestion.mjs");
  const { createEuropeBudget } = await import("../marketstack/europe-credits.mjs");
  const { usageLedger } = await import("../marketstack/europe-discover-refresh.mjs");
  const { createAuditAdapter } = require("../../providers/marketstack/audit-adapter.js");
  const priv = privateRoot(resolve(a.private || ""));
  mkdirSync(join(priv, "raw"), { recursive: true, mode: 0o700 });
  writeFileSync(join(priv, "xetra-etf-universe.json"), JSON.stringify({ asOf: xetra.asOf, url: xetra.url, sha256: sha(xetra.text), rows: universe }), { mode: 0o600 });

  const budget = createEuropeBudget(join(priv, "credits.json"), { maxCredits, targetCredits: maxCredits, hardCap: LIMITS.hardCap, runId: "vorsorge-etf-probe-" + today });
  const usage = usageLedger();
  let seq = 0;
  const api = createAuditAdapter({ apiKey, sharedBudget: budget, maxCredits, maxRequests: LIMITS.hardCap, maxRetries: 1, timeoutMs: 90000, cacheTtlMs: 0, minIntervalMs: 250,
    onResponse: async (r) => { usage.record(r.usageHeaders, r.retrievedAt); writeFileSync(join(priv, "raw", "r" + String(++seq).padStart(5, "0") + ".json.gz"), gzipSync(Buffer.from(r.rawText)), { mode: 0o600 }); } });
  const reserveOk = () => usage.quotaRemaining === null || usage.quotaRemaining > LIMITS.minQuotaRemaining;
  const fehler = (res) => (res.reason || "FEHLER") + (res.providerErrorType ? ":" + res.providerErrorType : "") + (res.status ? ":HTTP" + res.status : "");

  // 2. Verzeichnis
  const dir = await api.listExchangeTickers("XETR", { maxPages: LIMITS.directoryPages });
  const dirRows = dir.ok ? dir.data : [];
  const matched = matchDirectory(universe, dirRows);
  report.verzeichnis = dir.ok
    ? { zeilen: dir.uniqueCount, vollstaendig: dir.complete === true, mitIsin: dirRows.filter((r) => validIsin(r.normalized.isin)).length, assetTypen: dirRows.reduce((m, r) => ((m[r.normalized.assetType || "unbekannt"] = (m[r.normalized.assetType || "unbekannt"] || 0) + 1), m), {}),
        etfGefunden: matched.size, etfGefundenUeberIsin: [...matched.values()].filter((m) => m.via === "ISIN").length, etfAbdeckung: +(matched.size / Math.max(1, universe.length)).toFixed(4),
        abdeckungJeAnbieter: universe.reduce((m, e) => { const k = issuerOf(e.name); m[k] = m[k] || { etf: 0, gefunden: 0 }; m[k].etf++; if (matched.has(e.isin)) m[k].gefunden++; return m; }, {}) }
    : { fehler: fehler(dir) };

  // 3. Historie fuer die Fokusliste
  const reihen = {}, series = {};
  for (const [isin, gruppen] of focus) {
    const e = uniByIsin.get(isin);
    if (!e) { reihen[isin] = { gruppen, status: "NICHT_AN_XETRA" }; continue; }
    if (!reserveOk()) { reihen[isin] = { gruppen, status: "QUOTA_RESERVE" }; continue; }
    const providerTicker = matched.get(isin)?.providerTicker || e.mnemonic + ".DE";
    const res = await api.getHistoricalEOD({ providerTicker, mic: "XETR" }, { from: LIMITS.historyFrom, to: today, limit: 1000, maxPages: LIMITS.maxHistoryPages });
    if (!res.ok) { reihen[isin] = { gruppen, anbieter: issuerOf(e.name), kuerzelImVerzeichnis: matched.has(isin), status: fehler(res) }; if (/budget|quota|auth/i.test(res.reason || "")) break; continue; }
    const pts = res.data.map((o) => [o.normalized.tradingDate, o.normalized.close, o.normalized.adjustedClose, o.normalized.volume]).filter((p) => p[0] && Number.isFinite(p[1]));
    series[isin] = { providerTicker, mic: "XETR", currency: "EUR", basis: "RAW_UNADJUSTED_CLOSE_PLUS_PROVIDER_ADJ_CLOSE", columns: ["date", "close", "adjClose", "volume"], points: pts };
    const xetraErsterHandel = e.firstTradingDate;
    reihen[isin] = { gruppen, anbieter: issuerOf(e.name), kuerzelImVerzeichnis: matched.has(isin), status: "OK", vollstaendig: res.complete === true, ...seriesStats(pts),
      adjCloseVorhanden: pts.some((p) => Number.isFinite(p[2])), xetraErsterHandel, historieAbXetraStartJahre: pts.length ? +((Date.parse(pts.at(-1)[0]) - Date.parse(pts[0][0])) / 3.156e10).toFixed(1) : 0 };
  }
  writeFileSync(join(priv, "series.json"), JSON.stringify(series), { mode: 0o600 });
  const ok = Object.values(reihen).filter((r) => r.status === "OK");
  report.historie = { angefragt: Object.keys(reihen).length, mitDaten: ok.length, medianJahre: ok.length ? ok.map((r) => r.historieAbXetraStartJahre).sort((x, y) => x - y)[Math.floor(ok.length / 2)] : null,
    aktuellBis: ok.map((r) => r.to).sort().at(-1) || null, jeIsin: reihen };

  // 4. ETF-Endpunkte
  const etfl = await api.listETFs({ maxPages: 1 });
  report.etfEndpunkte = { etflist: etfl.ok ? { zeilen: (etfl.data || []).length, beispiele: (etfl.data || []).slice(0, 5).map((r) => r.ticker || r.symbol || null), ucitsImNamen: (etfl.data || []).filter((r) => /UCITS/i.test(JSON.stringify(r))).length } : { fehler: fehler(etfl) }, holdings: {} };
  for (const isin of ["IE00B5BMR087", "IE00B53SZB19", "IE00BK5BQT80"].slice(0, LIMITS.holdingsFunds)) {
    const e = uniByIsin.get(isin); if (!e || !reserveOk()) continue;
    const t = matched.get(isin)?.providerTicker || e.mnemonic + ".DE";
    const h = await api.getETFHoldings(t, {});
    report.etfEndpunkte.holdings[isin] = h.ok ? { ticker: t, positionen: (h.data?.holdings || h.data || []).length ?? null, berichtsdatum: h.data?.reportDate ?? null } : { ticker: t, fehler: fehler(h) };
  }

  const st = budget.status(); budget.close();
  report.lauf = { anfragen: st.requests, reservierteCredits: st.estimatedCredits, creditGrenze: maxCredits, ...usage.summary() };

  // Privater Speicher (optional)
  if (process.env.VU_HISTORY_S3_BUCKET) {
    const { createS3DriverFromEnv } = await import("../market/storage/s3-driver.mjs");
    const s3 = createS3DriverFromEnv(process.env), prefix = `v1/vorsorge/etf-probe/${today}/`;
    for (const f of ["xetra-etf-universe.json", "series.json"]) await s3.put(prefix + f + ".gz", gzipSync(readFileSync(join(priv, f))), { contentType: "application/gzip" });
    report.privaterSpeicher = { praefix: prefix, dateien: ["xetra-etf-universe.json.gz", "series.json.gz"] };
  }
  mkdirSync(dirname(reportPath), { recursive: true });
  writeFileSync(reportPath, JSON.stringify(report, null, 1) + "\n");
  console.log(JSON.stringify({ etf: universe.length, verzeichnis: report.verzeichnis.etfGefunden ?? report.verzeichnis.fehler, historie: report.historie.mitDaten + "/" + report.historie.angefragt, credits: report.lauf }));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(String(e?.message || e)); process.exit(1); });
