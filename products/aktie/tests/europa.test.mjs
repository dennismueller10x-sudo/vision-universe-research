/* Europäische Aktien auf /aktie/ (aktie/europa.js, Owner 21.12.2026): Adresse, Modell und Einbindung in die Aktienseite.
   Geprüft wird, dass jede Europa-Adresse genau ein Listing trifft, US-Kürzel nie als Europa gelten, und dass die Aussagen
   nur aus den veröffentlichten Europa-Daten kommen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const E = require(join(ROOT, "aktie", "europa.js"));
const S = require(join(ROOT, "assets", "vu-stock-sheet.js"));
const SC = require(join(ROOT, "core", "stock-context.js"));
const M = E.model;

test("Adresse: Kürzel und securityId treffen dasselbe Listing, US-Kürzel nie", () => {
  assert.deepEqual(M.resolve("SAP.DE"), { securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE" });
  assert.deepEqual(M.resolve("sap.de"), { securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE" });
  assert.deepEqual(M.resolve("VOD.L"), { securityId: "ref_VOD_L_XLON", ticker: "VOD.L" });
  assert.deepEqual(M.resolve("MAERSK-B.CO"), { securityId: "ref_MAERSK_B_CO_XCSE", ticker: "MAERSK-B.CO" });
  assert.deepEqual(M.resolve("ref_ALV_DE_XETR"), { securityId: "ref_ALV_DE_XETR", ticker: null });
  for (const us of ["NVDA", "BRK.B", "BRK-B", "BF.A", "SAP", "X.ZZ", "ref_FOO_ZZZZ", "", "../x"]) assert.equal(M.resolve(us), null, us);
  /* Jede Endung gehört zu genau einer Börse, und das Ergebnis besteht die Prüfung des Aktienkontexts. */
  for (const [suf, mic] of Object.entries(M.SUFFIX_MIC)) {
    const r = M.resolve("ABC." + suf);
    assert.equal(r.securityId, "ref_ABC_" + suf + "_" + mic);
    assert.equal(SC.fromEurope({ securityId: r.securityId, ticker: r.ticker }).securityId, r.securityId);
  }
});

test("Jede Aktie des Europa-Quant-Universums ist über ihr Kürzel erreichbar", () => {
  const q = JSON.parse(read("quant/data/product/europe-quant-v1.json"));
  const bad = q.rows.filter((r) => (M.resolve(r.ticker) || {}).securityId !== r.securityId);
  assert.deepEqual(bad.map((r) => r.ticker), []);
});

test("Aktienseite eines Europa-Listings: /aktie/#/<Kürzel>, Discover bleibt als Modul-Adresse", () => {
  assert.equal(SC.page(SC.fromEurope({ securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE" })), "/aktie/#/SAP.DE");
  assert.equal(SC.page(SC.fromEurope({ securityId: "ref_SAP_DE_XETR" })), "/aktie/#/ref_SAP_DE_XETR");
  assert.equal(SC.href(SC.fromEurope({ securityId: "ref_SAP_DE_XETR" }), "discover"), "/discover/#/s/EUROPE/ref_SAP_DE_XETR");
});

test("Technical-Urteil: Regel des Moduls (50/200-Tage-Linie) auf den Tagesschlüssen", () => {
  const up = Array.from({ length: 260 }, (_, i) => ["2026-01-" + String(i).padStart(3, "0"), 100 + i]);
  const t = M.techOf(up, S.model.chartSummary);
  assert.equal(t.word, "Aufwärtstrend intakt");
  assert.ok(t.dist200 > 0 && t.dist50 > 0);
  assert.equal(t.distHigh, 0);
  const down = up.map(([d], i) => [d, 400 - i]);
  assert.equal(M.techOf(down, S.model.chartSummary).word, "Abwärtstrend");
  assert.equal(M.techOf(up.slice(0, 150), S.model.chartSummary), null, "unter 200 Tagen keine Aussage");
});

test("Quant: Profil und Stufen je Eigenschaft, Quant Score oder sein Grund (nie erfunden)", () => {
  const row = { asOf: "2026-12-18", factors: { momentum: { score: 80, band: "STRONG" }, risk: { score: 40, band: "WEAK" }, quality: { state: "UNAVAILABLE" } },
    quantScore: null, quantScoreText: "Quant Score nicht verfügbar: belegt sind 47 % des Gewichts, nötig sind 60 %." };
  const q = M.quantOf(row, S.model.PROFILE_KEYS, S.model.STRONG_BANDS);
  assert.equal(q.word, "1 von 2 stark");
  assert.equal(q.profile.quality, null);
  assert.equal(q.score, null);
  assert.match(q.reason, /60 %/);
  const withScore = M.quantOf({ ...row, quantScore: { value: 75.8, place: 7, of: 399, band: "VERY_STRONG", bandLabel: "Sehr stark", weight: 0.81 } }, S.model.PROFILE_KEYS, S.model.STRONG_BANDS);
  assert.equal(withScore.score.place, 7);
  assert.equal(withScore.reason, null);
  assert.equal(M.quantOf({ factors: {} }, S.model.PROFILE_KEYS, S.model.STRONG_BANDS), null);
});

test("Elliott: zählbar nur mit Einstufung HIGH/MODERATE des Europa-Index, sonst „Keine Zählung“", () => {
  const ti = { reference: "2026-12-18", rows: [{ t: "ref_A_DE_XETR", tf: "1W", close: 10, elliott: "IMPULSE:3", elliottApplicable: "MODERATE", direction: "BULLISH", invalidation: 8 }, { t: "ref_B_DE_XETR", elliott: "FLAT:done", elliottApplicable: "LOW" }],
    skipped: [{ t: "ref_C_DE_XETR", text: "Es fehlen 8 Wochenschlüsse." }] };
  const a = S.model.elliottOf(M.ewDocOf(ti, "ref_A_DE_XETR"), "ref_A_DE_XETR", null);
  assert.equal(a.countable, true);
  assert.equal(a.wave, "3");
  assert.equal(a.share.count, 1);
  assert.equal(S.model.elliottOf(M.ewDocOf(ti, "ref_B_DE_XETR"), "ref_B_DE_XETR", null).countable, false);
  const c = M.ewDocOf(ti, "ref_C_DE_XETR");
  assert.equal(c.known, false);
  assert.match(c.skipped.text, /Wochenschlüsse/);
});

test("DAX-Vergleich und „Mehr wie …“ nur aus vorhandenen Reihen", () => {
  const days = Array.from({ length: 400 }, (_, i) => new Date(Date.UTC(2025, 11, 1) + i * 864e5).toISOString().slice(0, 10));
  const a = days.map((d, i) => [d, 100 + i * 0.1]), b = days.map((d) => [d, 50]);
  const c = M.daxCompare(a, b, 366);
  assert.equal(c.daxPct, 0);
  assert.ok(c.stockPct > 0);
  assert.equal(M.daxCompare(a.slice(-30), b, 366), null, "zu kurze Reihe: kein Vergleich");
  const rows = [{ securityId: "x", ticker: "X.DE", country: "DE", fundamentals: { marketCap: { value: 100 } } }, { securityId: "y", ticker: "Y.DE", country: "DE", fundamentals: { marketCap: { value: 1e6 } } },
    { securityId: "z", ticker: "Z.DE", country: "DE", fundamentals: { marketCap: { value: 120 } } }, { securityId: "f", ticker: "F.PA", country: "FR", fundamentals: { marketCap: { value: 100 } } }];
  assert.deepEqual(M.peersOf(rows, rows[0], 8).map((p) => p.ticker), ["F.PA", "Z.DE", "Y.DE"], "ohne Ländertrennung");
});

test("Kurzname: Rechtsform weg, Großschreibung als Eigenname", () => {
  assert.equal(M.euShort("VODAFONE GROUP PUBLIC LIMITED COMPANY"), "Vodafone");
  assert.equal(M.euShort("CEWE Stiftung & Co. KGaA"), "CEWE Stiftung");
  assert.equal(M.euShort("MERCK Kommanditgesellschaft auf Aktien"), "Merck");
  assert.equal(M.euShort("Münchener Rückversicherungs-Gesellschaft Aktiengesellschaft in München"), "Münchener Rückversicherungs-Gesellschaft");
});

test("Seite: Europa-Adressen gehen vor der US-Normalisierung an aktie/europa.js; ohne Europa-Daten kein leerer Bereich", () => {
  const app = read("aktie/app.js"), html = read("aktie/index.html"), eu = read("aktie/europa.js");
  assert.match(app, /if \(euRoute\(\)\) return null;/, "SAP.DE oder VOD.L werden nie zu SAP-DE/VOD-L umgeschrieben");
  assert.match(app, /E\.show\(eu\.raw, eu\.mod\)/);
  assert.ok(html.indexOf("/aktie/europa.js") > 0 && html.indexOf("/aktie/europa.js") < html.indexOf("/aktie/app.js"), "europa.js vor app.js");
  assert.match(eu, /Geldfluss, Insidern, Hedgefonds \(13F\) und Analysten/);
  assert.doesNotMatch(eu, /"Europäische Aktie/, "kein Europa-Sonderetikett auf der Seite");
  assert.doesNotMatch(eu, /data-vsk-heart/, "das US-Herz (Kürzel-Liste) gilt nicht für Europa");
  assert.match(eu, /vu\.core\.europe\.watchlist\.v1/);
});
