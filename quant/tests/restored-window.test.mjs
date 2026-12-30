/* Cache-Fehltreffer im Marktdaten-Refresh (30.12.2026).
 *
 * Lauf 52627830557: kein Cache, kalter Neuabruf, der Anbieter liefert fuer 39
 * Titel eine Rumpfhistorie, der Forschungsreihen-Schutz bricht ab. #3373 holt
 * deshalb bei Fehltreffer die dauerhafte Ablage. Lauf 52686743544: die Ablage
 * kommt ab 1990 zurueck, der lange Vorlauf hat eine andere Bereinigung, 386
 * statt 6 Titel mit unexplained_adjustment_step, 361 Aktienseiten fehlen.
 *
 * Vertrag: bei Fehltreffer zuerst die Ablage, dann auf das Abruffenster des
 * Imports kuerzen, dann erst abrufen; der Cache-Praefix laesst beide
 * verdorbenen Staende (v1 Rumpf, v2 lang) liegen.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { windowFor, trimWorkDir } from "../../scripts/market/trim-restored-window.mjs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const refresh = readFileSync(join(root, ".github", "workflows", "market-data-refresh.yml"), "utf8");
const step = (name) => {
  const start = refresh.indexOf(`      - name: ${name}`);
  assert.ok(start >= 0, "Schritt fehlt: " + name);
  const next = refresh.indexOf("\n      - name:", start + 1);
  return { start, body: refresh.slice(start, next < 0 ? refresh.length : next) };
};

function days(from, to) {
  const out = []; const d = new Date(from + "T00:00:00Z"); const end = new Date(to + "T00:00:00Z");
  while (d <= end) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d.setUTCDate(d.getUTCDate() + 1); }
  return out;
}
const series = (id, ticker, dates, level, extra = {}) => ({ ticker, securityId: id, provider: "tiingo", restoredFrom: "history-store", fetchedAt: "2026-12-29T23:00:00Z", ...extra,
  bars: dates.map((date) => ({ date, close: 100, adjClose: date < "2015-01-01" ? 100 * level : 100 })) });

test("RW-1 Fenster wie der Import: fullHistory ab initialFrom, sonst ab historyFrom", () => {
  const w = windowFor(root);
  const preview = JSON.parse(readFileSync(join(root, "quant", "config", "development-preview.json"), "utf8"));
  const initialFrom = JSON.parse(readFileSync(join(root, "quant", "config", "tiingo-universe.json"), "utf8")).fetch.initialFrom;
  assert.ok(w.size > 1000, "Umfang aufgeloest");
  assert.equal(w.get("ref_NVDA"), initialFrom);
  assert.equal(w.get("ref_XOM"), initialFrom);
  const andere = [...w.entries()].find(([id]) => !preview.discoverSeries.fullHistory.includes(id.replace(/^ref_/, "")));
  assert.equal(andere[1], preview.discoverSeries.historyFrom);
});

test("RW-2 aus der Ablage geholte lange Reihe faellt auf das Fenster zurueck, ohne Naht und ohne veraenderte Kerze", () => {
  const w = windowFor(root);
  const kurz = [...w.entries()].find(([, f]) => f !== w.get("ref_NVDA"))[0];
  const work = mkdtempSync(join(tmpdir(), "vu-rw-"));
  const dir = join(work, "tiingo", "daily"); mkdirSync(dir, { recursive: true });
  const lang = days("1990-01-02", "2026-12-29");
  writeFileSync(join(dir, "ref_NVDA.json"), JSON.stringify(series("ref_NVDA", "NVDA", lang, 0.7)));
  writeFileSync(join(dir, kurz + ".json"), JSON.stringify(series(kurz, kurz.slice(4), lang, 0.7)));
  writeFileSync(join(dir, "ref_ZZZZTEST.json"), JSON.stringify(series("ref_ZZZZTEST", "ZZZZTEST", lang, 0.7)));
  const t = trimWorkDir(root, work, w);
  assert.equal(t.trimmed, 2); assert.equal(t.outOfScope, 1);
  for (const id of ["ref_NVDA", kurz]) {
    const p = JSON.parse(readFileSync(join(dir, id + ".json"), "utf8"));
    assert.equal(p.bars[0].date >= w.get(id), true);
    assert.equal(p.first, p.bars[0].date); assert.equal(p.barCount, p.bars.length);
    assert.equal(p.last, "2026-12-29");
    assert.ok(p.bars.every((b) => b.adjClose === 100), "keine Kerze aus dem anders bereinigten Vorlauf");
  }
  assert.equal(JSON.parse(readFileSync(join(dir, "ref_ZZZZTEST.json"), "utf8")).bars.length, lang.length, "ausserhalb des Umfangs unveraendert");
  assert.equal(trimWorkDir(root, work, w).trimmed, 0, "idempotent");
});

test("RW-3 Workflow: Fehltreffer -> Ablage holen -> kuerzen -> erst dann abrufen; verdorbene Cache-Staende bleiben liegen", () => {
  const restore = step("Arbeitsablage aus dem letzten Lauf holen");
  assert.match(restore.body, /key: discover-market-cache-v3-\$\{\{ github\.run_id \}\}/);
  assert.match(restore.body, /restore-keys: \|\n\s+discover-market-cache-v3-\n/);
  assert.doesNotMatch(refresh, /discover-market-cache-(v2-)?\$\{\{/, "kein Schluessel mit altem Praefix");
  const pull = step("Arbeitsablage bei Cache-Fehltreffer aus der dauerhaften Ablage holen");
  assert.match(pull.body, /if: steps\.restore\.outputs\.cache-matched-key == ''/);
  assert.ok(pull.body.includes("sync-history-store.mjs --pull"));
  const trim = step("Arbeitsablage auf Abruffenster und Herkunft pruefen");
  assert.match(trim.body, /node scripts\/market\/trim-restored-window\.mjs/);
  assert.doesNotMatch(trim.body, /^\s+if:/m, "auch bei Cache-Treffer: ein aus der Ablage gefuellter Cache traegt denselben Mangel");
  const abruf = step("Tageskurse fuer das Produktuniversum (inkrementell) + kompakte Discover-Reihen").start;
  assert.ok(restore.start < pull.start && pull.start < trim.start && trim.start < abruf,
    "Cache -> Ablage holen -> kuerzen -> erst dann abrufen");
});

test("RW-4 zurueckgeholte Reihe ohne Herkunft gibt nur ihre letzte Kerze ab; eine mit Herkunft bleibt", () => {
  const w = windowFor(root);
  const work = mkdtempSync(join(tmpdir(), "vu-rw4-"));
  const dir = join(work, "tiingo", "daily"); mkdirSync(dir, { recursive: true });
  const d = days("2015-01-02", "2026-12-29");
  writeFileSync(join(dir, "ref_MSFT.json"), JSON.stringify(series("ref_MSFT", "MSFT", d, 1, { fetchedAt: undefined, updatedAt: null })));
  writeFileSync(join(dir, "ref_AAPL.json"), JSON.stringify(series("ref_AAPL", "AAPL", d, 1)));
  const t = trimWorkDir(root, work, w);
  assert.equal(t.provenanceRefetch, 1);
  const msft = JSON.parse(readFileSync(join(dir, "ref_MSFT.json"), "utf8"));
  assert.equal(msft.bars.length, d.length - 1); assert.equal(msft.last, d.at(-2));
  assert.equal(JSON.parse(readFileSync(join(dir, "ref_AAPL.json"), "utf8")).bars.length, d.length, "mit Herkunft unveraendert");
  /* Nach dem Abruf traegt die Reihe fetchedAt; ein zweiter Lauf nimmt nichts mehr weg. */
  writeFileSync(join(dir, "ref_MSFT.json"), JSON.stringify({ ...msft, fetchedAt: "2026-12-30T12:00:00Z" }));
  assert.equal(trimWorkDir(root, work, w).trimmed, 0);
});

test("RW-5 ohne Herkunft wird nur EINMAL gekuerzt: holt der Import den Titel nicht, verliert die Reihe keine weitere Kerze", () => {
  const w = windowFor(root);
  const work = mkdtempSync(join(tmpdir(), "vu-rw5-"));
  const dir = join(work, "tiingo", "daily"); mkdirSync(dir, { recursive: true });
  const d = days("2015-01-02", "2026-12-29");
  writeFileSync(join(dir, "ref_MSFT.json"), JSON.stringify(series("ref_MSFT", "MSFT", d, 1, { fetchedAt: undefined, updatedAt: null })));
  trimWorkDir(root, work, w);
  const erst = JSON.parse(readFileSync(join(dir, "ref_MSFT.json"), "utf8"));
  assert.equal(erst.bars.length, d.length - 1);
  assert.equal(erst.provenanceRefetchFrom, d.at(-1));
  /* zweiter und dritter Lauf ohne Import dazwischen (Abruf fehlgeschlagen, Titel gesperrt) */
  assert.equal(trimWorkDir(root, work, w).trimmed, 0);
  assert.equal(trimWorkDir(root, work, w).provenanceRefetch, 0);
  assert.equal(JSON.parse(readFileSync(join(dir, "ref_MSFT.json"), "utf8")).bars.length, d.length - 1, "genau eine Kerze, nicht mehr");
});

test("RW-6 Ende zu Ende: zurueckgeholt ohne Herkunft -> INVALID_SIGNAL_PROVENANCE; nach dem Neuabruf (mergeBars mit Import-Meta) besteht das Signal Herkunft und Zeitstempel", () => {
  const MarketStore = require(join(root, "quant", "engines", "market-store.js"));
  const Signal = require(join(root, "quant", "api", "market-signal-contract.js"));
  const w = windowFor(root);
  const work = mkdtempSync(join(tmpdir(), "vu-rw6-"));
  const dir = join(work, "tiingo", "daily"); mkdirSync(dir, { recursive: true });
  const d = days("2015-01-02", "2026-12-29");
  const bar = (date) => ({ date, securityId: "ref_MSFT", open: 100, high: 101, low: 99, close: 100, adjustedClose: 100, volume: 1000, splitFactor: 1, dividend: 0 });
  /* so legt sync-history-store --pull eine Reihe in eine leere Arbeitsablage: nur Kurse, Ticker, ID, Anbieter, Deklaration */
  writeFileSync(join(dir, "ref_MSFT.json"), JSON.stringify({ ticker: "MSFT", securityId: "ref_MSFT", provider: "tiingo", adjustmentStatus: "adjusted",
    updatedAt: null, restoredFrom: "history-store", bars: d.map(bar) }));
  const publishBasis = "Erklaerung des Eigentuemers vom 2026-09-13";
  const opts = () => ({ ticker: "MSFT", recipes: [], now: new Date(Date.now() + 60000).toISOString() });
  const vorher = JSON.parse(readFileSync(join(dir, "ref_MSFT.json"), "utf8"));
  assert.equal(Signal.build({ ...vorher, publishBasis }, opts()).reason, "INVALID_SIGNAL_PROVENANCE", "Kontrolle: der Mangel ist nachgestellt");
  trimWorkDir(root, work, w);
  /* der Import holt die abgegebene Kerze mit seinem Meta (ingest-tiingo.mjs, store.mergeBars) */
  const store = MarketStore.createMarketStore({ root, providerId: "tiingo", workingDir: work, calendar: false });
  store.mergeBars("ref_MSFT", [bar(d.at(-1))], { ticker: "MSFT", name: "Microsoft", exchange: "NASDAQ", mic: "XNAS", currency: "USD",
    adjustmentStatus: "adjusted", adjustmentClaim: null, fetchedAt: new Date().toISOString() });
  const nachher = store.readBars("ref_MSFT", "working");
  assert.equal(nachher.currency, "USD"); assert.equal(nachher.exchange, "NASDAQ"); assert.equal(nachher.mic, "XNAS");
  assert.ok(nachher.fetchedAt && nachher.updatedAt);
  assert.equal(nachher.bars.length, d.length); assert.equal(nachher.last, d.at(-1));
  const r = Signal.build({ ...nachher, publishBasis }, opts());
  assert.ok(!["INVALID_SIGNAL_PROVENANCE", "INVALID_SIGNAL_SNAPSHOT_TIME", "INVALID_SIGNAL_HISTORY"].includes(r.reason),
    "Herkunft und Zeitstempel gueltig nach dem Neuabruf: " + JSON.stringify(r).slice(0, 200));
  assert.equal(trimWorkDir(root, work, w).trimmed, 0, "mit Herkunft nimmt ein weiterer Lauf nichts");
});
