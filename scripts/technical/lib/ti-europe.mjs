/* =========================================================================
   VU Technical Intelligence — Europa-Aktien fuer Elliott (Owner-Freigabe 20.12.2026: Marketstack- und
   Fiscal-Kurse fuer abgeleitete Analysen, core/rights/derived-analytics.json)

   Quelle: die veroeffentlichte Europa-Kurshistorie (discover/data/europe/manifest.json#history.MAX, sonst #series),
   derselbe Pfad wie Discover und Technical. Kein Anbieterabruf, keine zweite Preiswahrheit:
     - Splitbereinigung nur ueber core/europe-price-adjustment.js (ADR-002, in core/europe-analysis-input.js)
     - Wochenschluesse nur aus echten Wochen (letzte Kalendersitzung der Boerse vorhanden, core/europe-exchange-calendar.js)
     - Tore (zu kurz, Luecken, ungeklaerter Sprung, gesperrt) aus core/europe-analysis-input.js#weekly
     - Euro ueber den zentralen FX-Layer (quant/engines/fx, EZB-Referenzkurs je Tag, GBX -> GBP ueber die Registry)
   Schlusskurs-Reihe ohne Volumen und ohne Spanne, wie die US-Wochenreihe (discover-series-long).

   Schluessel ist die securityId (ref_SAP_DE_XETR): Europa-Kuerzel sind nicht eindeutig gegen US-Kuerzel (SAP, MRK).
   Ablage: v3/europe/<securityId>.json.gz (Form eines Shards) und v3/europe/index.json — US-Shards bleiben unberuehrt.
   ========================================================================= */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { ROOT } from "./ti-data.mjs";

const require = createRequire(import.meta.url);
const Canonical = require(join(ROOT, "quant/engines/technical/canonical-bars.js"));
export const EAI = require(join(ROOT, "core/europe-analysis-input.js"));

export const EUROPE_VERSION = "elliott-europe-1.0.0";
export const EUROPE_DIR = "discover/data/europe";
export const FX_DIR = "quant/data/market/fx/ecb";
export const EU_ID = /^ref_[A-Z0-9_]+_[A-Z0-9]{4}$/;

function readJson(path) { return JSON.parse(readFileSync(path, "utf8")); }

/** FX-Layer aus den veroeffentlichten EZB-Reihen (dieselben Dateien, die der Browser ueber VUFx.Bootstrap laedt). */
export function fxLayer(root = ROOT) {
  const Fx = require(join(ROOT, "quant/engines/fx/index.js"));   // Code aus dem Repo, Kurse aus root (Release-Bau, Tests)
  const dir = join(root, FX_DIR);
  if (!existsSync(dir)) return null;
  const store = Fx.Rates.createStore();
  for (const f of readdirSync(dir).filter((x) => /^EUR[A-Z]{3}\.json$/.test(x)).sort()) {
    const d = readJson(join(dir, f));
    if (d && d.base && d.quote && Array.isArray(d.points) && d.points.length) store.ingest(d.base, d.quote, d.points, Fx.Providers.ingestMeta(d.source || "ecb", { frequency: d.frequency || "DAILY" }));
  }
  const mem = new Map();
  return Fx.Contract.createLayer({ store, storage: { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) } });
}

/** Katalogzeilen (Name, Kuerzel, Boerse) je securityId. */
export function europeCatalog(root = ROOT) {
  const p = join(root, EUROPE_DIR, "catalog.json");
  if (!existsSync(p)) return new Map();
  const c = readJson(p), rows = Array.isArray(c) ? c : c.rows || c.securities || c.items || [];
  return new Map(rows.filter((r) => r && EU_ID.test(r.securityId || "")).map((r) => [r.securityId, r]));
}

/** Gepruefte Reihe einer Bindung (nur Pfade unter discover/data/europe/). */
function bound(root, binding) {
  const url = binding && typeof binding.url === "string" ? binding.url : "";
  if (!url.startsWith("/" + EUROPE_DIR + "/") || url.includes("..")) return null;
  const p = join(root, url.slice(1));
  return existsSync(p) ? readJson(p) : null;
}

/**
 * Wochenreihe einer Europa-Aktie in Euro, oder ein Grund.
 * @returns {{ok:true, series, info} | {ok:false, reason, text, detail}}
 */
export function europeWeekly(id, ctx) {
  const { root = ROOT, manifest, fx, catalog } = ctx;
  const no = (reason, detail) => ({ ok: false, reason, text: EAI.explain({ status: "NOT_AVAILABLE", reason, detail: detail || null, text: EAI.REASON_TEXT[reason] }) || EAI.REASON_TEXT[reason] || reason, detail: detail || null });
  if (!EU_ID.test(id)) return no("SERIES_UNAVAILABLE");
  const blocked = EAI.blockedReason(manifest, id);
  if (blocked) return no("PUBLICATION_BLOCKED", blocked);
  const binding = (manifest.history && manifest.history[id] && manifest.history[id].MAX) || (manifest.series && manifest.series[id]);
  const raw = binding ? bound(root, binding) : null;
  if (!raw || !Array.isArray(raw.points)) return no("SERIES_UNAVAILABLE");
  const cur = String(raw.quoteUnit || raw.currency || "").toUpperCase();
  let series = raw;
  if (cur !== "EUR") {
    const conv = fx ? fx.regionSeries(raw.points, cur, "EUROPE") : null;
    if (!conv || !conv.available || !Array.isArray(conv.points) || conv.points.length !== raw.points.length) return no("FX_UNAVAILABLE", cur || null);
    series = Object.assign({}, raw, { points: conv.points, ohlc: EAI.convertOhlc(raw, conv.points) });
  }
  const r = EAI.weekly(series, { securityId: id });
  if (r.status !== "READY") return Object.assign(no(r.reason, r.detail), { text: EAI.explain(r) || r.text });
  const rows = r.points.map(([date, c]) => ({ date, open: c, high: c, low: c, close: c, volume: null }));
  const s = Canonical.fromRows(rows, { instrumentId: id, exchange: EAI.micOf(id) || "EU", currency: "EUR", timeframe: "1W", priceSeriesType: "SPLIT_ADJUSTED",
    source: "europe-weekly-close", sourceRevision: rows[rows.length - 1].date, meta: { closeOnly: true } });
  const cat = catalog.get(id) || {};
  const ticker = cat.ticker || raw.ticker || raw.listingId || null;
  return { ok: true, series: s, info: { securityId: id, ticker, name: cat.name || cat.companyName || raw.name || ticker || id, mic: EAI.micOf(id), currency: "EUR", originalCurrency: cur || "EUR",
    converted: cur !== "EUR", closeOnly: true, missingWeeks: r.missingWeeks, splits: r.splits, from: r.from, to: r.to } };
}

/** Alle Kandidaten: jede Reihe des Manifests (gesperrte bekommen ihren Grund im Index). */
export function europeIds(manifest) { return Object.keys((manifest && manifest.series) || {}).filter((id) => EU_ID.test(id)).sort(); }
export function europeManifest(root = ROOT) { const p = join(root, EUROPE_DIR, "manifest.json"); return existsSync(p) ? readJson(p) : null; }
