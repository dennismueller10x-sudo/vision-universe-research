/* Reel-Inhalte für deutsche und europäische Aktien (aktie/reel-content/europa/, products/aktie/producer/reel-europa.mjs):
   Kürzel mit Börsensuffix, securityId aus dem Europa-Katalog, Prüfung gegen die Fiscal.ai-Zahlen statt SEC, eigenes Verzeichnis. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync, readdirSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { plan, check, veraltet, buildIndex, katalog, PATHS } from "../producer/reel-europa.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));

function fixture() {
  const tmp = mkdtempSync(join(tmpdir(), "reel-europa-")), europe = join(tmp, "europe"), dir = join(tmp, "europa");
  mkdirSync(join(europe, "fundamentals"), { recursive: true }); mkdirSync(dir);
  const sec = (t, id, idx) => ({ securityId: id, name: t + " AG", ticker: t, indexes: idx.map((index) => ({ index })), listings: [{ ticker: t }] });
  writeFileSync(join(europe, "catalog.json"), JSON.stringify({ securities: [sec("AAA.DE", "ref_AAA_DE_XETR", ["DAX"]), sec("BBB.DE", "ref_BBB_DE_XETR", ["MDAX"]), sec("CCC.PA", "ref_CCC_PA_XPAR", []), sec("DDD.DE", "ref_DDD_DE_XETR", ["DAX"])] }));
  const fund = (id, fy, rev, q, cap) => writeFileSync(join(europe, "fundamentals", id + ".json"), JSON.stringify({ fundamentals: { latestFiscalYear: fy,
    latest: { fiscalYear: fy, annual: { revenue: { v: rev, end: fy + "-12-31" }, net_income: { v: rev / 10 } }, ttm: { revenue: { v: rev, end: q } } }, valuation: { marketCap: { value: cap } } } }));
  fund("ref_AAA_DE_XETR", 2025, 10e9, "2026-09-30", 5e9); fund("ref_BBB_DE_XETR", 2025, 2e9, "2026-09-30", 50e9); fund("ref_CCC_PA_XPAR", 2025, 3e9, "2026-09-30", 90e9); fund("ref_DDD_DE_XETR", 2025, 1e9, "2026-09-30", 1e9);
  return { tmp, europe, dir };
}
const inhalt = (t, id, extra = {}) => ({ ...JSON.parse(readFileSync(join(ROOT, "aktie", "reel-content", "AMZN.json"), "utf8")), ticker: t, securityId: id, stand: "2026-12-21", datenstand: "2026-09-30",
  segmente: { gj: 2025, einheit: "Mrd. €", items: [{ name: "Eins", icon: "box", umsatz: 6, text: "Erste Sparte mit 6 Mrd. €." }, { name: "Zwei", icon: "box", umsatz: 4, text: "Zweite Sparte mit 4 Mrd. €." }] },
  geldquellen: undefined, schaetzfrage: undefined,
  zuletzt: [{ datum: "2026-11-05", art: "ergebnis", text: "Die Firma meldet die Zahlen zum dritten Quartal 2026.", beleg: [0] }], ...extra });

test("RE-1 Kürzel mit Börsensuffix sind gültig, US-Kürzel unverändert", () => {
  const c = inhalt("SAP.DE", "ref_SAP_DE_XETR");
  assert.deepEqual(R.validateContent(c).filter((e) => /ticker/.test(e)), []);
  for (const bad of ["SAP.", "sap.de", "SAP.DEUT", ".DE"]) assert.ok(R.validateContent({ ...c, ticker: bad }).some((e) => /ticker/.test(e)), bad);
  assert.deepEqual(R.validateContent({ ...c, ticker: "BRK-B" }).filter((e) => /ticker/.test(e)), []);
});

test("RE-2 Warteschlange: DAX zuerst, dann MDAX, dann Rest; je Gruppe Börsenwert; erledigte nicht", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.dir, "DDD.DE.json"), "{}");
    assert.deepEqual(plan(f).map((r) => r.ticker), ["AAA.DE", "BBB.DE", "CCC.PA"]);
  } finally { rmSync(f.tmp, { recursive: true, force: true }); }
});

test("RE-3 Prüfung: securityId, Euro-Einheit, Sparten-Summe gegen Fiscal.ai, Datenstand", () => {
  const f = fixture(), kat = katalog(f.europe), w = (c) => writeFileSync(join(f.dir, c.ticker + ".json"), JSON.stringify(c));
  try {
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR"));
    assert.deepEqual(check("AAA.DE", { ...f, kat }), []);
    w(inhalt("AAA.DE", "ref_FALSCH"));
    assert.ok(check("AAA.DE", { ...f, kat }).some((e) => /securityId/.test(e)));
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR", { segmente: { ...inhalt("X", "y").segmente, einheit: "Mrd. $" } }));
    assert.ok(check("AAA.DE", { ...f, kat }).some((e) => /Mrd\. €/.test(e)));
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR", { burggraben: undefined, zuletzt: undefined }));
    assert.deepEqual(check("AAA.DE", { ...f, kat }).filter((e) => /vollständig/.test(e)).length, 2, "Burggraben und Zuletzt sind Pflicht");
    w(inhalt("BBB.DE", "ref_BBB_DE_XETR"));
    assert.ok(check("BBB.DE", { ...f, kat }).some((e) => /Sparten-Umsätze/.test(e)), "10 Mrd. € Sparten gegen 2 Mrd. € Konzern");
    w(inhalt("BBB.DE", "ref_BBB_DE_XETR", { segmente: { ...inhalt("X", "y").segmente, ohneSummenabgleich: "Versicherer: Sparten nach Beiträgen, Konzern nach IFRS-Umsatz." } }));
    assert.deepEqual(check("BBB.DE", { ...f, kat }), []);
    w(inhalt("ZZZ.DE", "ref_ZZZ_DE_XETR"));
    assert.ok(check("ZZZ.DE", { ...f, kat }).some((e) => /nicht im Europa-Universum/.test(e)));
  } finally { rmSync(f.tmp, { recursive: true, force: true }); }
});

test("RE-3b Berichtswährung Pfund, begründet fehlende Felder, Auslassliste", () => {
  const f = fixture(), kat = katalog(f.europe), w = (c) => writeFileSync(join(f.dir, c.ticker + ".json"), JSON.stringify(c));
  try {
    const p = join(f.europe, "fundamentals", "ref_AAA_DE_XETR.json");
    writeFileSync(p, JSON.stringify({ ...JSON.parse(readFileSync(p, "utf8")), fetch: { currency: "GBP" } }));
    const seg = inhalt("X", "y").segmente;
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR", { segmente: { ...seg, einheit: "Mrd. £" } }));
    assert.deepEqual(check("AAA.DE", { ...f, kat }), []);
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR"));
    assert.ok(check("AAA.DE", { ...f, kat }).some((e) => /Berichtswährung GBP/.test(e)));
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR", { segmente: undefined, ohneFelder: { segmente: "Die Firma berichtet nur ein Segment ohne Aufteilung." } }));
    assert.deepEqual(check("AAA.DE", { ...f, kat }), []);
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR", { burggraben: undefined, ohneFelder: { burggraben: "Der Burggraben ist nie entbehrlich, auch mit Grund." } }));
    assert.ok(check("AAA.DE", { ...f, kat }).some((e) => /burggraben fehlt/.test(e)));
    const ausgelassen = join(f.tmp, "ausgelassen.json");
    writeFileSync(ausgelassen, JSON.stringify({ aktien: { "BBB.DE": "Mantel" } }));
    assert.deepEqual(plan({ ...f, ausgelassen }).map((r) => r.ticker), ["DDD.DE", "CCC.PA"]);
  } finally { rmSync(f.tmp, { recursive: true, force: true }); }
});

test("RE-4 Veraltet: ohne Aktie vorn, neues Geschäftsjahr, neues Quartal nach 60 Tagen, Alter", () => {
  const f = fixture(), w = (c) => writeFileSync(join(f.dir, c.ticker + ".json"), JSON.stringify(c));
  try {
    w(inhalt("AAA.DE", "ref_AAA_DE_XETR"));
    w(inhalt("BBB.DE", "ref_BBB_DE_XETR", { datenstand: "2026-06-30" }));
    w(inhalt("CCC.PA", "ref_CCC_PA_XPAR", { segmente: { ...inhalt("X", "y").segmente, gj: 2024 } }));
    w(inhalt("DDD.DE", "ref_DDD_DE_XETR", { stand: "2026-05-01", datenstand: "2026-03-31" }));
    w(inhalt("WEG.DE", "ref_WEG_DE_XETR"));
    const r = veraltet({ ...f, heute: "2026-12-21" }).map((x) => x.ticker + ":" + x.grund);
    assert.deepEqual(r, ["WEG.DE:ohne Aktie", "CCC.PA:neues Geschäftsjahr", "BBB.DE:neuer Bericht", "DDD.DE:neuer Bericht"]);
    assert.deepEqual(veraltet({ ...f, heute: "2026-11-01" }).map((x) => x.ticker + ":" + x.grund).filter((x) => /BBB/.test(x)), [], "Quartal erst 32 Tage alt");
  } finally { rmSync(f.tmp, { recursive: true, force: true }); }
});

test("RE-5 Verzeichnis: Kürzel und securityId; US-Werkzeuge sehen den Europa-Ordner nicht", () => {
  const f = fixture();
  try {
    writeFileSync(join(f.dir, "AAA.DE.json"), JSON.stringify(inhalt("AAA.DE", "ref_AAA_DE_XETR")));
    const { index, errors } = buildIndex(f.dir);
    assert.deepEqual(errors, []);
    assert.deepEqual(index.tickers, { "AAA.DE": "2026-12-21" });
    assert.deepEqual(index.securityIds, { ref_AAA_DE_XETR: "AAA.DE" });
  } finally { rmSync(f.tmp, { recursive: true, force: true }); }
  const us = readdirSync(join(ROOT, "aktie", "reel-content")).filter((x) => x.endsWith(".json") && x !== "index.json");
  assert.ok(us.every((x) => !/\.[A-Z]{1,3}\.json$/.test(x)), "keine Europa-Datei im US-Ordner");
});

test("RE-6 committete Europa-Inhalte: gültig, im Universum, Verzeichnis aktuell", () => {
  if (!existsSync(PATHS.dir)) return;
  const kat = katalog(), files = readdirSync(PATHS.dir).filter((x) => x.endsWith(".json") && x !== "index.json");
  for (const x of files) assert.deepEqual(check(x.slice(0, -5), { kat }), [], x);
  const { index, errors } = buildIndex();
  assert.deepEqual(errors, []);
  if (files.length) assert.equal(readFileSync(join(PATHS.dir, "index.json"), "utf8"), JSON.stringify(index, null, 1) + "\n", "node products/aktie/producer/reel-europa.mjs --index");
});
