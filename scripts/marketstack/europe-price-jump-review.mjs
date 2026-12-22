#!/usr/bin/env node
/* Geprüfte Kurssprünge der Europa-Reihen (providers/marketstack/europe-price-jump-reviews.json) in die veröffentlichten
 * Reihen schreiben. Kein Anbieter-Aufruf, keine Kosten.
 *
 * Der Kurslücken-Lauf (scripts/marketstack/europe-gap-venue-fill.mjs) bestätigt einen Sprung nur, wenn derselbe Sprung am
 * Ersatzplatz bei Marketstack steht (CONFIRMED_MARKET_MOVE). Was er nicht klären kann, bleibt gesperrt
 * (UNRESOLVED_PRICE_JUMP in Quant, Technical, Elliott). Dieses Register trägt die von Hand geprüften Fälle mit öffentlichem
 * Beleg nach: dieselbe Stelle (provenance.priceJumps), dasselbe Urteil, zusätzlich die Beleg-URLs (review). Die Punkte der
 * Reihe bleiben unverändert; core/europe-analysis-input.js#confirmedMoveDates liest das Ereignis ohne Sonderregel.
 *
 * Regeln:
 *   - nur verdict CONFIRMED_MARKET_MOVE mit mindestens einer Quelle (url) wird geschrieben; UNRESOLVED dokumentiert nur;
 *   - der Sprung muss in der Reihe genau so stehen: Verhältnis Schluss am Tag / Schluss davor (splitbereinigt wie
 *     jumpsFrom im Kurslücken-Lauf) innerhalb policy.factorTolerance um factor - sonst wird nichts geschrieben
 *     (Bericht REVIEW_FACTOR_MISMATCH / REVIEW_DATE_NOT_IN_SERIES);
 *   - ein Ereignis desselben Tages aus dem Kurslücken-Lauf bleibt stehen (Ersatzplatz geht vor);
 *   - geschrieben werden die 1-Jahres-Reihe (series/) und die lange Reihe (series-long/), wenn der Tag in ihr liegt,
 *     und die Hash-Bindungen im Manifest (manifest.series, manifest.history). Katalog und Punkte bleiben unverändert.
 *
 *   node scripts/marketstack/europe-price-jump-review.mjs            # anwenden
 *   node scripts/marketstack/europe-price-jump-review.mjs --check    # nur prüfen (Exit 1, wenn etwas fehlt)
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const Adjust = require("../../core/europe-price-adjustment.js");
const Isolation = require("../../core/europe-publication-isolation.js");
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const VERSION = "europe-price-jump-review-1";
export const REGISTER_REL = "providers/marketstack/europe-price-jump-reviews.json";
const sha = (b) => createHash("sha256").update(b).digest("hex");
const isDay = (d) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d);

/** Register prüfen; Rückgabe: geprüfte Einträge (alle), wirft bei Formfehlern. */
export function validRegister(reg) {
  if (!reg || reg.schema !== "vu-europe-price-jump-reviews-1" || !Array.isArray(reg.reviews)) throw Error("REVIEW_REGISTER_INVALID");
  const tol = reg.policy && reg.policy.factorTolerance;
  if (!(typeof tol === "number" && tol > 0 && tol <= 0.25)) throw Error("REVIEW_REGISTER_TOLERANCE_INVALID");
  const seen = new Set();
  for (const r of reg.reviews) {
    if (!r || typeof r.securityId !== "string" || !isDay(r.date) || !(typeof r.factor === "number" && r.factor > 0)) throw Error("REVIEW_ENTRY_INVALID");
    if (!["CONFIRMED_MARKET_MOVE", "UNRESOLVED"].includes(r.verdict)) throw Error("REVIEW_VERDICT_INVALID:" + r.securityId);
    if (r.verdict === "CONFIRMED_MARKET_MOVE" && !(Array.isArray(r.sources) && r.sources.length && r.sources.every((s) => s && /^https:\/\//.test(s.url))))
      throw Error("REVIEW_EVIDENCE_REQUIRED:" + r.securityId + ":" + r.date);
    const k = r.securityId + "|" + r.date;
    if (seen.has(k)) throw Error("REVIEW_DUPLICATE:" + k);
    seen.add(k);
  }
  return reg.reviews;
}

/** Verhältnis Schluss am Tag / Schluss davor auf der splitbereinigten Reihe (wie jumpsFrom), oder null. */
export function jumpAt(file, date) {
  const pts = Adjust.adjust(file.points, null, file.corporateActions).points;
  const i = pts.findIndex((p) => p[0] === date);
  if (i < 1) return null;
  return pts[i][1] / pts[i - 1][1];
}

/** Eine Reihe mit den bestätigten Einträgen ergänzen (rein). Rückgabe { file, applied: [date], skipped: [{date, reason}] }. */
export function applyReviews(file, reviews, tolerance) {
  const out = { file, applied: [], skipped: [] };
  if (!file || !Array.isArray(file.points) || !file.points.length) return out;
  const first = file.points[0][0], last = file.points.at(-1)[0];
  const old = file.provenance && file.provenance.priceJumps && Array.isArray(file.provenance.priceJumps.events) ? file.provenance.priceJumps : null;
  const events = old ? old.events.slice() : [];
  let changed = false, checkedAt = null;
  for (const r of reviews) {
    if (r.verdict !== "CONFIRMED_MARKET_MOVE" || r.securityId !== file.securityId) continue;
    if (r.date <= first || r.date > last) continue;
    const f = jumpAt(file, r.date);
    if (f === null) { out.skipped.push({ date: r.date, reason: "REVIEW_DATE_NOT_IN_SERIES" }); continue; }
    if (Math.abs(f / r.factor - 1) > tolerance) { out.skipped.push({ date: r.date, reason: "REVIEW_FACTOR_MISMATCH", factor: Math.round(f * 1e4) / 1e4 }); continue; }
    const at = events.findIndex((e) => e && e.date === r.date);
    if (at >= 0 && events[at].verdict === "CONFIRMED_MARKET_MOVE" && !events[at].review) { out.skipped.push({ date: r.date, reason: "VENUE_CONFIRMED" }); continue; }
    const ev = { date: r.date, factor: Math.round(f * 1e4) / 1e4, verdict: "CONFIRMED_MARKET_MOVE", venue: null,
      review: { version: VERSION, kind: r.kind || null, checkedAt: r.checkedAt || null, sources: r.sources.map((s) => s.url) } };
    if (at >= 0) { if (JSON.stringify(events[at]) === JSON.stringify(ev)) { out.applied.push(r.date); continue; } events[at] = ev; }
    else events.push(ev);
    changed = true;
    if (r.checkedAt && (!checkedAt || r.checkedAt > checkedAt)) checkedAt = r.checkedAt;
    out.applied.push(r.date);
  }
  if (changed) {
    events.sort((a, b) => a.date.localeCompare(b.date));
    out.file = { ...file, provenance: { ...file.provenance, priceJumps: { version: (old && old.version) || VERSION, evaluatedAt: (old && old.evaluatedAt) || checkedAt, events } } };
  }
  return out;
}

function readBound(root, binding) {
  const bytes = readFileSync(join(root, binding.url.slice(1)));
  if (sha(bytes) !== binding.sha256) throw Error("EUROPE_ARTIFACT_HASH_MISMATCH:" + binding.url);
  return JSON.parse(bytes.toString("utf8"));
}

/** Register auf die veröffentlichten Reihen anwenden. write=false: nur prüfen. */
export function run({ root = ROOT, write = true } = {}) {
  const reg = JSON.parse(readFileSync(join(root, REGISTER_REL), "utf8"));
  const reviews = validRegister(reg), tol = reg.policy.factorTolerance;
  const base = join(root, "discover/data/europe");
  const manifestPath = join(base, "manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  const catalog = readBound(root, manifest.catalog);
  const report = { applied: [], pending: [], skipped: [], unresolved: reviews.filter((r) => r.verdict === "UNRESOLVED").map((r) => r.securityId + ":" + r.date) };
  const ids = [...new Set(reviews.filter((r) => r.verdict === "CONFIRMED_MARKET_MOVE").map((r) => r.securityId))].sort();
  let dirty = false;
  for (const id of ids) {
    if (!manifest.series[id] || !manifest.history?.[id]?.MAX) { report.skipped.push({ securityId: id, reason: "SERIES_NOT_PUBLISHED" }); continue; }
    const targets = [["series", manifest.series[id]], ["long", manifest.history[id].MAX]];
    for (const [kind, binding] of targets) {
      const file = readBound(root, binding);
      const r = applyReviews(file, reviews, tol);
      for (const s of r.skipped) report.skipped.push({ securityId: id, kind, ...s });
      if (r.file === file) { for (const d of r.applied) report.applied.push(id + ":" + d + ":" + kind); continue; }
      for (const d of r.applied) (write ? report.applied : report.pending).push(id + ":" + d + ":" + kind);
      if (!write) continue;
      const bytes = JSON.stringify(r.file) + "\n";
      writeFileSync(join(root, binding.url.slice(1)), bytes);
      const bound = { url: binding.url, sha256: sha(bytes), bytes: Buffer.byteLength(bytes) };
      if (kind === "series") manifest.series[id] = bound;
      else for (const k of Object.keys(manifest.history[id])) if (manifest.history[id][k].url === binding.url) manifest.history[id][k] = bound;
      dirty = true;
    }
  }
  if (dirty) {
    Isolation.verify(manifest, catalog, sha);
    writeFileSync(manifestPath, JSON.stringify(manifest) + "\n");
  }
  return report;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const check = process.argv.includes("--check");
  const r = run({ write: !check });
  console.log(JSON.stringify(r, null, 1));
  if (check && r.pending.length) process.exit(1);
}
