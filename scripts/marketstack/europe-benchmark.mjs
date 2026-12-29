#!/usr/bin/env node
/* Vergleichsindex Europa: DAX ueber den ETF-Proxy iShares Core DAX UCITS ETF (DE) (EXS1, Xetra).
 *
 * Owner 20.12.2026: „Vergleichsindex wäre der dax“. Indexstaende sind lizenzierte Daten (quant/config/multi-asset-
 * instruments.json, CAPABILITY_GAP); der ETF bildet den DAX ab und thesauriert, seine Schlusskurse sind deshalb eine
 * Gesamtrendite-Naeherung des Index. Kursquelle ist Marketstack wie fuer alle Europa-Reihen (core/rights/derived-
 * analytics.json: Vergleichsindex ausdruecklich erlaubt); der Lauf haengt am Tagesrefresh (1 Credit je Tag, beim
 * ersten Lauf bis 6 Seiten fuer die Historie ab 2010).
 *
 * „Geliefert“ heisst (verifyServed): Symbol EXS1.DE an XETR in EUR, mindestens 250 Schluesse, jeder Schluss auf einer
 * Xetra-Sitzung des Regelkalenders, letzter Schluss hoechstens 7 Kalendertage alt. Sonst wird nichts geschrieben und
 * der Bericht nennt den Grund; die Europa-Seiten zeigen dann keinen DAX-Vergleich (wie heute).
 *
 * Ausgabe: discover/data/europe/benchmark/dax.json (nur Datum und Schluss, wie die Aktienreihen) und die Bindung
 * manifest.benchmark {url, sha256, bytes}. Anhaengen nur nach dem letzten Schluss; ein veraenderter Schluss an einem
 * bereits veroeffentlichten Tag haelt die Reihe an (Grund im Bericht), statt sie still umzuschreiben.
 *
 * Aufruf (Schluessel nur in GitHub Actions):
 *   node scripts/marketstack/europe-benchmark.mjs --out discover/data/europe [--dry-run] [--now=ISO]
 */
import { readFile, writeFile, mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Calendar = require("../../core/europe-exchange-calendar.js");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const VERSION = "europe-benchmark-1";
export const BENCHMARK = Object.freeze({
  id: "DAX", name: "DAX", kind: "ETF_PROXY", url: "/discover/data/europe/benchmark/dax.json",
  proxy: Object.freeze({ providerSymbol: "EXS1.DE", mic: "XETR", currency: "EUR", isin: "DE0005933931", name: "iShares Core DAX UCITS ETF (DE)", distribution: "ACCUMULATING" }),
  historyFrom: "2010-01-01", initialPages: 6, dailyPages: 1, minCloses: 250, maxAgeDays: 7,
});
const sha = (b) => createHash("sha256").update(b).digest("hex");
const DAY = 86400000;

/** Pruefung „vom Anbieter geliefert“ (rein). rows: [{providerTicker, providerExchange, currency, date, close}] */
export function verifyServed(rows, points, now) {
  const reasons = [];
  const p = BENCHMARK.proxy;
  if (rows.some((r) => r.providerTicker !== p.providerSymbol)) reasons.push("SYMBOL_MISMATCH");
  if (rows.some((r) => r.providerExchange && r.providerExchange !== p.mic)) reasons.push("VENUE_MISMATCH");
  if (rows.some((r) => r.currency && r.currency !== p.currency)) reasons.push("CURRENCY_MISMATCH");
  if (points.length < BENCHMARK.minCloses) reasons.push("TOO_FEW_CLOSES");
  if (points.length) {
    const sessions = new Set(Calendar.sessions(p.mic, points[0][0], points.at(-1)[0]).map((x) => x.date));
    if (points.some((x) => !sessions.has(x[0]))) reasons.push("NON_SESSION_CLOSE");
    if ((Date.parse(now) - Date.parse(points.at(-1)[0] + "T00:00:00Z")) / DAY > BENCHMARK.maxAgeDays) reasons.push("STALE");
  }
  return { served: reasons.length === 0, reasons };
}

/** Neue Beobachtungen an die bisherige Reihe anhaengen (rein). Gleicher Tag mit anderem Schluss: Konflikt. */
export function appendCloses(previous, rows) {
  const out = previous ? previous.slice() : [], last = out.length ? out.at(-1)[0] : "";
  const have = new Map(out.map((x) => [x[0], x[1]]));
  const sorted = rows.filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.date) && r.close > 0).sort((a, b) => a.date.localeCompare(b.date));
  for (const r of sorted) {
    if (have.has(r.date)) { if (have.get(r.date) !== r.close) return { points: previous, conflict: r.date }; continue; }
    if (r.date <= last) continue;
    out.push([r.date, r.close]); have.set(r.date, r.close);
  }
  return { points: out, conflict: null };
}

export async function run({ root = ROOT, out, now = new Date().toISOString(), apiKey, fetchImpl, dryRun = false }) {
  if (!out) throw Error("EXPLICIT_OUTPUT_REQUIRED");
  const dir = resolve(out), manifestPath = join(dir, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const file = join(dir, "benchmark", "dax.json");
  const previous = existsSync(file) ? JSON.parse(await readFile(file, "utf8")) : null;
  const from = previous ? previous.points.at(-1)[0] : BENCHMARK.historyFrom, to = now.slice(0, 10);
  const report = { version: VERSION, now, benchmark: BENCHMARK.id, proxy: BENCHMARK.proxy.providerSymbol, from, requests: 0, written: false, reasons: [] };
  if (dryRun) return { ...report, plan: { pages: previous ? BENCHMARK.dailyPages : BENCHMARK.initialPages } };
  if (!apiKey) throw Error("MARKETSTACK_API_KEY fehlt");
  const { createAuditAdapter } = require("../../providers/marketstack/audit-adapter.js");
  // Gemeinsame Credit-Abrechnung wie im Refresh: ohne sie verweigert der Client jede Anfrage (budgetUnverified).
  // Die Abrechnungsdatei liegt privat im Temp-Verzeichnis, nie in der öffentlichen Ausgabe.
  const { createEuropeBudget } = await import("./europe-credits.mjs");
  const pages = previous ? BENCHMARK.dailyPages : BENCHMARK.initialPages, maxCredits = (pages + 1) * 2;
  const priv = await mkdtemp(join(tmpdir(), "vu-europe-benchmark-"));
  const budget = createEuropeBudget(join(priv, "credits.json"), { maxCredits, targetCredits: maxCredits, hardCap: maxCredits, runId: "europe-benchmark-" + now.slice(0, 10) });
  const api = createAuditAdapter({ apiKey, fetchImpl, sharedBudget: budget, maxCredits, maxRequests: maxCredits, maxRetries: 1, timeoutMs: 90000, cacheTtlMs: 0 });
  const p = BENCHMARK.proxy;
  let res;
  try {
    res = await api.getHistoricalEOD({ securityId: "benchmark:DAX", listingId: "marketstack:XETR:" + p.providerSymbol, providerTicker: p.providerSymbol, mic: p.mic, currency: p.currency, isin: p.isin },
    { from, to, limit: 1000, maxPages: previous ? BENCHMARK.dailyPages : BENCHMARK.initialPages });
  } finally { budget.close(); await rm(priv, { recursive: true, force: true }); }
  report.requests = res.pages ?? res.rawPages?.length ?? 1;
  if (!res.ok) { report.reasons.push("PROVIDER_" + String(res.reason || "REQUEST_FAILED")); return report; }
  const rows = (res.data || []).map((o) => o.normalized || o).map((n) => ({ providerTicker: n.providerTicker, providerExchange: n.providerExchange, currency: n.currency, date: n.tradingDate, close: n.close }));
  const merged = appendCloses(previous?.points, rows.filter((r) => r.date <= to));
  if (merged.conflict) { report.reasons.push("CLOSE_CONFLICT:" + merged.conflict); return report; }
  const check = verifyServed(rows, merged.points, now);
  report.closes = merged.points.length; report.lastDate = merged.points.at(-1)?.[0] ?? null;
  if (!check.served) { report.reasons.push(...check.reasons); return report; }
  const data = { schema: "vu-europe-benchmark-1", version: VERSION, benchmark: BENCHMARK.id, name: BENCHMARK.name, kind: BENCHMARK.kind,
    proxy: { ...p }, provider: "MARKETSTACK", rightsRef: "core/rights/derived-analytics.json", basis: "RAW_UNADJUSTED", currency: p.currency,
    servedVerifiedAt: now, from: merged.points[0][0], to: merged.points.at(-1)[0], points: merged.points };
  const bytes = JSON.stringify(data) + "\n";
  if (bytes.includes("access_key")) throw Error("PRIVATE_EVIDENCE_DISCLOSURE");
  await mkdir(dirname(file), { recursive: true }); await writeFile(file, bytes);
  manifest.benchmark = { id: BENCHMARK.id, kind: BENCHMARK.kind, proxy: p.providerSymbol, url: BENCHMARK.url, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) };
  await writeFile(manifestPath, JSON.stringify(manifest) + "\n");
  return { ...report, written: true };
}

function arg(name, def) { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); if (a) return a.slice(name.length + 3); const i = process.argv.indexOf("--" + name); return i > 0 && process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : def; }

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const r = await run({ out: arg("out", join(ROOT, "discover/data/europe")), now: arg("now", new Date().toISOString()), apiKey: process.env.MARKETSTACK_API_KEY, dryRun: process.argv.includes("--dry-run") })
    .catch((e) => { console.error(e.message); process.exit(1); });
  // Nur Zaehlungen und Daten, keine Kurse.
  console.log(`DAX-Vergleichsindex (${r.proxy}): ${r.written ? "geschrieben" : "nicht geschrieben"}, Anfragen ${r.requests}, Schluesse ${r.closes ?? "-"}, letzter Tag ${r.lastDate ?? "-"}${r.reasons.length ? ", Gruende " + r.reasons.join(", ") : ""}`);
}
