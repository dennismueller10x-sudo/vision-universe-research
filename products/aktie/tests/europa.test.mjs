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
  assert.equal(a.direction, null, "Richtung des Szenario-Modells steht nicht als Zählung da");
  assert.equal(M.ewDocOf(ti, "ref_A_DE_XETR").applicable.rows[0].inv, null);
  assert.equal(a.share.count, 1);
  assert.equal(S.model.elliottOf(M.ewDocOf(ti, "ref_B_DE_XETR"), "ref_B_DE_XETR", null).countable, false);
  const c = M.ewDocOf(ti, "ref_C_DE_XETR");
  assert.equal(c.known, false);
  assert.match(c.skipped.text, /Wochenschlüsse/);
});

test("„Mehr wie …“: ähnliche Größe ohne Ländertrennung, andere Gattung derselben Firma nicht", () => {
  const rows = [{ securityId: "x", ticker: "X.DE", name: "X AG", fundamentals: { marketCap: { value: 100 } } }, { securityId: "y", ticker: "Y.DE", name: "Y AG", fundamentals: { marketCap: { value: 1e6 } } },
    { securityId: "z", ticker: "Z.DE", name: "Z AG", fundamentals: { marketCap: { value: 120 } } }, { securityId: "f", ticker: "F.PA", name: "F SA", fundamentals: { marketCap: { value: 100 } } },
    { securityId: "x3", ticker: "X3.DE", name: "X AG", fundamentals: { marketCap: { value: 101 } } }];
  assert.deepEqual(M.peersOf(rows, rows[0], 8).map((p) => p.ticker), ["F.PA", "Z.DE", "Y.DE"]);
});

test("Dieselbe Seite wie jede Aktie: Europa-Quellen laufen durch VUStockSheet.model.summarize", () => {
  const fd = JSON.parse(read("discover/data/europe/fundamentals/ref_SAP_DE_XETR.json"));
  const q = JSON.parse(read("quant/data/product/europe-quant-v1.json")), row = q.rows.find((r) => r.securityId === "ref_SAP_DE_XETR");
  const up = Array.from({ length: 260 }, (_, i) => [new Date(Date.UTC(2025, 0, 1) + i * 864e5).toISOString().slice(0, 10), 100 + i]);
  const x = { id: "ref_SAP_DE_XETR", ticker: "SAP.DE", name: row.name, venue: "Xetra", fd, row, price: { value: 359, date: up.at(-1)[0], changePct: 0.3 },
    tech: M.techOf(up, S.model.chartSummary), money: "EUR", elliott: { countable: false, word: "Keine Zählung", share: { count: 40, n: 401 } },
    href: (p) => SC.href(SC.fromEurope({ securityId: "ref_SAP_DE_XETR", ticker: "SAP.DE" }), p), compact: S.fmt.compact, peers: [{ securityId: "ref_SIE_DE_XETR", ticker: "SIE.DE", name: "SIEMENS AG", path: [1, 2], return12M: 5 }] };
  const v = M.patchView(S.model.summarize(M.sourcesOf(x, S.model.PROFILE_KEYS)), x, S.model);
  assert.equal(v.short, "SAP");
  assert.equal(v.price.currency, "EUR");
  assert.equal(v.chart.word, "Aufwärtstrend intakt");
  assert.ok(v.business && v.modules.fundamental, "Geschäft und Fundamental aus derselben Aktiendatei");
  assert.equal(v.modules.quant.of, Object.values(row.factors).filter((f) => typeof f.score === "number").length);
  assert.equal(v.modules.technical.word, "Aufwärtstrend intakt");
  assert.equal(v.modules.elliott.word, "Keine Zählung");
  assert.equal(v.modules.discover, undefined);
  assert.equal(v.modules.hedgefonds, undefined, "ohne Daten keine Kachel, wie bei US-Aktien");
  assert.ok(v.tracks.length >= 2);
  assert.match(v.facts[0].value, /€/);
  assert.equal(v.similar[0].name, "Siemens");
  assert.match(v.modules.quant.href, /ref_SAP_DE_XETR/, "Modul-Adresse aus dem Aktienkontext, nicht die US-Adresse");
  assert.equal(v.what, "", "ohne Kurzbeschreibung nur das Kürzel, wie bei US-Aktien ohne Angabe");
  assert.equal(v.sector, "", "ohne Eintrag in der Klassifikation keine Sektorzeile, wie bei US-Aktien ohne Angabe");
  /* Klassifikation wie discover/data/europe/classification.json (SEC-SIC wie die US-Aktien), hier als Vertragsbeispiel. */
  const classification = { schema: "vu-europe-classification-1", securities: { [x.id]: { sectorLabel: "Finanzen", industry: "Versicherungen" } } };
  const va = M.patchView(S.model.summarize(M.sourcesOf(x, S.model.PROFILE_KEYS)), { ...x, classification, karte: "Versicherer mit Fondshaus" }, S.model);
  assert.equal([va.sector, va.industry].join(" · "), "Finanzen · Versicherungen");
  assert.equal(va.what, "Versicherer mit Fondshaus");
  /* Gesperrter Analyse-Eingang: „Keine Aussage zum Trend“ wie eine US-Aktie ohne gültigen Stand. */
  const b = M.patchView(S.model.summarize(M.sourcesOf({ ...x, tech: null, blocked: true }, S.model.PROFILE_KEYS)), { ...x, tech: null }, S.model);
  assert.equal(b.modules.technical.word, "Keine Aussage zum Trend");
});

test("Kurzname: Rechtsform weg, Großschreibung als Eigenname", () => {
  assert.equal(M.euShort("VODAFONE GROUP PUBLIC LIMITED COMPANY"), "Vodafone");
  assert.equal(M.euShort("CEWE Stiftung & Co. KGaA"), "CEWE Stiftung");
  assert.equal(M.euShort("MERCK Kommanditgesellschaft auf Aktien"), "Merck");
  assert.equal(M.euShort("Münchener Rückversicherungs-Gesellschaft Aktiengesellschaft in München"), "Münchener Rückversicherungs-Gesellschaft");
});

test("Seite: Europa-Adressen gehen vor der US-Normalisierung; aktie/europa.js zeichnet nichts Eigenes", () => {
  const app = read("aktie/app.js"), html = read("aktie/index.html"), eu = read("aktie/europa.js");
  assert.match(app, /if \(euRoute\(\)\) return null;/, "SAP.DE oder VOD.L werden nie zu SAP-DE/VOD-L umgeschrieben");
  assert.match(app, /showEurope\(eu\.raw, eu\.mod\)/);
  assert.match(app, /reel-content\/europa\//, "Reel-Inhalte Europa wie bei US-Aktien");
  assert.match(app, /VUAktieEuropa\.drawDay\(el, st\.eu\.session, size\)/, "1T = letzter Handelstag (Owner 20.12.2026), nicht grau");
  assert.match(eu, /lastSession\(points, \{ fillDates/);
  assert.ok(html.indexOf("/aktie/europa.js") > 0 && html.indexOf("/aktie/europa.js") < html.indexOf("/aktie/app.js"), "europa.js vor app.js");
  assert.doesNotMatch(eu, /innerHTML|k-tile|k-sh|<h2/, "keine eigene Darstellung: Kopf, Kacheln und Fenster kommen aus aktie/app.js");
  assert.doesNotMatch(eu + app, /Europa · Übersicht|Zurück zu den europäischen Aktien|"Europäische Aktie/);
  assert.match(eu, /vu\.core\.europe\.watchlist\.v1/);
  const ds = read("discover/ui/europe.js");
  assert.match(ds, /location\.replace\('\/aktie\/#\/'/, "alte Discover-Adresse #/s/EUROPE/<id> leitet auf /aktie/ um");
});

test("Freigabe je Aktie: eine gesperrte Europa-Aktie zeigt Grund statt Kurs und Chart (wie die Europa-Liste)", () => {
  const manifest = { publication: { blocked: [
    { securityId: "ref_A1OS_DE_XETR", ticker: "A1OS.DE", reasonClass: "DELISTED" },
    { securityId: "ref_X_DE_XETR", ticker: "X.DE", reasonClass: "UNBEKANNT" }] } };
  assert.deepEqual(M.blockedOf(manifest, "ref_A1OS_DE_XETR"), { securityId: "ref_A1OS_DE_XETR", ticker: "A1OS.DE", reasonClass: "DELISTED",
    message: "Für diese Aktie liegen derzeit keine geprüften aktuellen Kurse vor.", reason: "Grund: Die Aktie wird nach einem Delisting nicht mehr an der Börse gehandelt." });
  assert.equal(M.blockedOf(manifest, "ref_X_DE_XETR").reasonClass, "ADMISSION_CHECK_FAILED", "unbekannte Grundklasse: nie ohne Grund");
  assert.equal(M.blockedOf(manifest, "ref_SAP_DE_XETR"), null);
  assert.equal(M.blockedOf({}, "ref_SAP_DE_XETR"), null);
  /* Dieselben Sätze wie Discover (discover/engines/europe-product.js). */
  const product = read("discover/engines/europe-product.js");
  assert.ok(product.includes("const WITHHELD='" + M.WITHHELD + "'"));
  for (const cls of ["PROVIDER_DATA_UNAVAILABLE", "PRICE_DISCONTINUITY_UNRESOLVED", "PRICES_NOT_CURRENT", "ADMISSION_CHECK_FAILED", "DELISTED"])
    assert.ok(product.includes(cls + ":'" + M.blockedOf({ publication: { blocked: [{ securityId: "i", reasonClass: cls }] } }, "i").reason + "'"), cls);
  const app = read("aktie/app.js"), eu = read("aktie/europa.js");
  assert.match(eu, /getJSON\(PATHS\.manifest\)/, "das Verzeichnis entscheidet vor jedem Kurs");
  assert.match(eu, /EUROPE_MANIFEST_REQUIRED/, "ohne Verzeichnis keine Freigabe");
  assert.match(app, /if \(res\.blocked\) \{ st\.pending = null; blank\(/, "gesperrt: nur Name und Grund, kein Kurs, kein Chart");
});
