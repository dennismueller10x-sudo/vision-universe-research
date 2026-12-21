/* Europa-Aktien im Chart Studio (Owner-Freigabe 20.12.2026): Adresse, Währung, Laden mit Prüfsumme, Euro und ehrliche Tore.
   Synthetische Reihen und ein Stub-Fetch; keine Produktionsdaten, kein Netz. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { createHash } from "node:crypto";

const require = createRequire(import.meta.url);
const M = require("../engine/model.js");
const Europe = require("../engine/europe.js");
const EAI = require("../../core/europe-analysis-input.js");
const Cal = require("../../core/europe-exchange-calendar.js");

test("Europa · Adresse #/chart/EUROPE/<securityId>, US-Adressen unverändert", () => {
  assert.deepEqual(M.parseRoute("#/chart/EUROPE/ref_SAP_DE_XETR"), { view: "chart", ticker: "ref_SAP_DE_XETR", region: "EUROPE", tab: "chart", params: {} });
  assert.equal(M.parseRoute("#/chart/EUROPE/ref_ALV_DE_XETR/signale").tab, "signals");
  assert.equal(M.parseRoute("#/chart/EUROPE/ref_ALV_DE_XETR/studio").tab, "studio");
  assert.equal(M.parseRoute("#/chart/EUROPE/SAP.DE").ticker, null, "nur die securityId, nie ein Kürzel");
  assert.deepEqual(M.parseRoute("#/chart/NVDA"), { view: "chart", ticker: "NVDA", tab: "chart", params: {} });
  assert.equal(M.parseRoute("#/chart/nvda/signale").ticker, "NVDA");
  assert.equal(M.chartHref("ref_SAP_DE_XETR"), "#/chart/EUROPE/ref_SAP_DE_XETR");
  assert.equal(M.chartHref("NVDA"), "#/chart/NVDA");
  assert.equal(Europe.isEuropeId("ref_SAP_DE_XETR"), true);
  assert.equal(Europe.isEuropeId("SAP"), false);
});

test("Europa · Kurse in Euro, US bleibt Dollar", () => {
  try {
    M.useCurrency("EUR");
    assert.equal(M.unit(), " €");
    assert.match(M.price(187.2), /187,20 €$/);
  } finally { M.useCurrency("USD"); }
  assert.equal(M.unit(), " $");
  assert.match(M.price(187.2), /\$$/);
});

/* ---- Laden über einen Stub-Fetch (Prüfsumme über die Rohbytes wie Discover) */
const ID = "ref_SAP_DE_XETR", GB = "ref_AZN_L_XLON";
function sessions(mic, from, to) { return Cal.sessions(mic, from, to).map((s) => s.date); }
function seriesDoc(id, mic, cur) {
  const days = sessions(mic, "2021-01-04", "2024-12-30");
  return { securityId: id, listingId: "marketstack:" + mic + ":" + (id === ID ? "SAP.DE" : "AZN.L"), currency: cur, quoteUnit: cur, points: days.map((d, i) => [d, 100 + i * 0.03 + Math.sin(i / 9)]), provenance: { fill: { dates: [] } } };
}
function site(extra = {}) {
  const files = {}, manifest = { publicationAllowed: true, series: {}, history: {}, publication: { blocked: extra.blocked || [] } };
  for (const [id, mic, cur] of [[ID, "XETR", "EUR"], [GB, "XLON", "GBX"]]) {
    const url = "/discover/data/europe/series/" + id + ".json", bytes = Buffer.from(JSON.stringify(seriesDoc(id, mic, cur)));
    files[url] = bytes;
    manifest.series[id] = { url, sha256: extra.badHash === id ? "0".repeat(64) : createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
  }
  files["/discover/data/europe/manifest.json"] = Buffer.from(JSON.stringify(manifest));
  files["/discover/data/search/GLOBAL.json"] = Buffer.from(JSON.stringify({ entries: [{ region: "EUROPE", securityId: ID, n: "SAP SE", displaySymbol: "SAP.DE", mic: "XETR", currency: "EUR" }] }));
  return (url) => {
    const b = files[url];
    return Promise.resolve(b ? { ok: true, status: 200, json: () => Promise.resolve(JSON.parse(b)), arrayBuffer: () => Promise.resolve(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) } : { ok: false, status: 404 });
  };
}

test("Europa · Euro-Aktie lädt READY: Tagesbalken, Wochenschlüsse, Kürzel aus dem Listing", async () => {
  const E = Europe.create({ fetch: site(), fx: null, EAI });
  const r = await E.load(ID);
  assert.equal(r.state, "READY");
  assert.equal(r.ticker, "SAP.DE");
  assert.equal(r.input.closeOnly, true, "ohne OHLC-Zeilen nur Schlusskurse");
  assert.equal(r.input.rows.length, EAI.RULES.dailyBars);
  assert.ok(Array.isArray(r.weekly) && r.weekly.length >= 160);
  assert.equal(r.original, null);
  assert.equal(r.entry.n, "SAP SE");
});

test("Europa · Fremdwährung nur über den FX-Layer; ohne Umrechnung ehrlich nicht verfügbar", async () => {
  const none = await Europe.create({ fetch: site(), fx: null, EAI }).load(GB);
  assert.equal(none.state, "NOT_AVAILABLE");
  assert.equal(none.reason, "FX_UNAVAILABLE");
  const half = (points) => Promise.resolve({ available: true, points: points.map((p) => [p[0], p[1] / 100 * 1.17]) });
  const ok = await Europe.create({ fetch: site(), fx: half, EAI }).load(GB);
  assert.equal(ok.state, "READY");
  assert.equal(ok.original, "GBX");
  assert.ok(Math.abs(ok.series.points[0][1] - seriesDoc(GB, "XLON", "GBX").points[0][1] / 100 * 1.17) < 1e-9);
  const partial = (points) => Promise.resolve({ available: true, points: points.slice(1) });
  assert.equal((await Europe.create({ fetch: site(), fx: partial, EAI }).load(GB)).reason, "FX_UNAVAILABLE", "unvollständige Umrechnung zählt nicht");
});

test("Europa · gesperrte Aktie und falsche Prüfsumme zeigen keinen Chart", async () => {
  const b = await Europe.create({ fetch: site({ blocked: [{ securityId: ID, reasonClass: "DELISTED" }] }), fx: null, EAI }).load(ID);
  assert.equal(b.state, "NOT_AVAILABLE");
  assert.equal(b.reason, "PUBLICATION_BLOCKED");
  const h = await Europe.create({ fetch: site({ badHash: ID }), fx: null, EAI }).load(ID);
  assert.equal(h.state, "ERROR");
  assert.match(h.reason, /HASH_MISMATCH/);
  assert.equal((await Europe.create({ fetch: site(), fx: null, EAI }).load("SAP.DE")).reason, "INVALID_ID");
});
