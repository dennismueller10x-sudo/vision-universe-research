// Geprüfte Kurssprünge (providers/marketstack/europe-price-jump-reviews.json): synthetische Reihen für die Regeln,
// dazu die Prüfung, dass das Register auf den veröffentlichten Reihen angewendet ist (kein Anbieter-Aufruf).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { applyReviews, validRegister, jumpAt, run, REGISTER_REL } from "../europe-price-jump-review.mjs";

const require = createRequire(import.meta.url);
const EAI = require("../../../core/europe-analysis-input.js");
const ROOT = new URL("../../../", import.meta.url).pathname;

const file = (points, provenance = {}) => ({ securityId: "ref_X_DE_XETR", points, provenance });
const pts = [["2026-03-02", 0.3], ["2026-03-03", 0.28], ["2026-03-04", 0.56], ["2026-03-05", 0.5]];
const review = (o = {}) => ({ securityId: "ref_X_DE_XETR", date: "2026-03-04", factor: 2, verdict: "CONFIRMED_MARKET_MOVE", kind: "COMPANY_NEWS",
  sources: [{ publisher: "Beleg", url: "https://example.org/beleg" }], checkedAt: "2026-12-22", ...o });

test("Bestätigter Sprung mit Beleg wird als CONFIRMED_MARKET_MOVE geschrieben und von der Analyse gelesen", () => {
  const r = applyReviews(file(pts), [review()], 0.1);
  assert.deepEqual(r.applied, ["2026-03-04"]);
  const ev = r.file.provenance.priceJumps.events;
  assert.equal(ev.length, 1);
  assert.equal(ev[0].verdict, "CONFIRMED_MARKET_MOVE");
  assert.deepEqual(ev[0].review.sources, ["https://example.org/beleg"]);
  assert.deepEqual(EAI.confirmedMoveDates(r.file), ["2026-03-04"]);
  assert.deepEqual(r.file.points, pts, "Punkte bleiben unverändert");
});

test("Kein Eintrag ohne passenden Sprung, ohne Beleg oder bei UNRESOLVED", () => {
  assert.deepEqual(applyReviews(file(pts), [review({ factor: 1.5 })], 0.1).skipped[0].reason, "REVIEW_FACTOR_MISMATCH");
  assert.equal(applyReviews(file(pts), [review({ date: "2026-03-06" })], 0.1).applied.length, 0);
  const un = applyReviews(file(pts), [review({ verdict: "UNRESOLVED" })], 0.1);
  assert.equal(un.applied.length, 0);
  assert.equal(un.file.provenance.priceJumps, undefined);
  const reg = (r) => ({ schema: "vu-europe-price-jump-reviews-1", policy: { factorTolerance: 0.1 }, reviews: [r] });
  assert.throws(() => validRegister(reg(review({ sources: [] }))), /REVIEW_EVIDENCE_REQUIRED/);
  assert.throws(() => validRegister(reg(review({ sources: [{ url: "http://unsicher" }] }))), /REVIEW_EVIDENCE_REQUIRED/);
  assert.throws(() => validRegister(reg(review({ verdict: "SPLIT" }))), /REVIEW_VERDICT_INVALID/);
});

test("Am Ersatzplatz bestätigtes Ereignis geht vor; zweimal anwenden ändert nichts", () => {
  const venue = { version: "europe-gap-venue-fill-1", evaluatedAt: "2026-12-21", events: [{ date: "2026-03-04", factor: 2, verdict: "CONFIRMED_MARKET_MOVE", venue: "XFRA" }] };
  const r = applyReviews(file(pts, { priceJumps: venue }), [review()], 0.1);
  assert.equal(r.skipped[0].reason, "VENUE_CONFIRMED");
  assert.equal(r.file.provenance.priceJumps.events[0].venue, "XFRA");
  const once = applyReviews(file(pts), [review()], 0.1).file;
  assert.equal(applyReviews(once, [review()], 0.1).file, once);
});

test("Sprungfaktor auf der splitbereinigten Reihe", () => {
  assert.equal(Math.round(jumpAt(file(pts), "2026-03-04") * 100) / 100, 2);
  assert.equal(jumpAt(file(pts), "2026-03-02"), null);
});

test("Register gültig und auf den veröffentlichten Reihen angewendet (Hash-Bindung im Manifest)", () => {
  const reg = JSON.parse(readFileSync(ROOT + REGISTER_REL, "utf8"));
  const reviews = validRegister(reg);
  assert.ok(reviews.every((r) => r.verdict !== "CONFIRMED_MARKET_MOVE" || r.sources.length));
  const r = run({ root: ROOT, write: false });
  assert.deepEqual(r.pending, [], "nicht angewendet: node scripts/marketstack/europe-price-jump-review.mjs");
  assert.deepEqual(r.skipped.filter((s) => s.reason !== "VENUE_CONFIRMED"), []);
});
