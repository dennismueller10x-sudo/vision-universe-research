/* ETF-Welt (18.12.2026): Universum aus ESMA FIRDS, Index-Gruppen, Quant-Regel (mindestens 50 % Abdeckung), Erzeuger.
   Schreibt nur in ein temporaeres Verzeichnis (--out). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { parseFirds, isEtf, toUniverse } from "../../../scripts/vorsorge/ucits-universe.mjs";
import { weekly } from "../../../scripts/vorsorge/lsx-prices.mjs";
import { shardOf, QUANT_MIN_COVER, quantSichtbar, pickName, shortName, packWeekly, issuerOf } from "../producer/build-ucits.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
const require = createRequire(import.meta.url);
const T = require(join(ROOT, "vorsorge/engines/ucits-taxonomy.js"));

const rec = (isin, name, cfi, mic) => `<RefData><FinInstrmGnlAttrbts><Id>${isin}</Id><FullNm>${name}</FullNm><ShrtNm>${name.slice(0, 12).toUpperCase()}</ShrtNm><ClssfctnTp>${cfi}</ClssfctnTp><NtnlCcy>EUR</NtnlCcy></FinInstrmGnlAttrbts><Issr>LEI0000000000000001</Issr><TradgVnRltdAttrbts><Id>${mic}</Id></TradgVnRltdAttrbts></RefData>`;
const XML = [
  rec("IE00B5BMR087", "iShares Core S&amp;P 500 UCITS ETF USD (Acc)", "CEOIEU", "HAMN"),
  rec("IE00B5BMR087", "iShares Core S&amp;P 500 UCITS ETF USD (Acc)", "CEOIEU", "XETA"),
  rec("IE00BFMXXD54", "Vanguard S&amp;P 500 UCITS ETF (USD) Accumulating", "CEOGEU", "MUND"),
  rec("IE00B53SZB19", "iShares NASDAQ 100 UCITS ETF", "CIOGEU", "HAMN"),
  rec("DE0005557508", "Deutsche Telekom AG", "ESVUFR", "XETA"),
  rec("IE00B4L5Y983", "iShares Core MSCI World UCITS ETF", "CEOIEU", "XPAR"),
].join("\n");

test("UC-1 · FIRDS: ETF-Erkennung und Handelsplaetze (HAMN = Trade Republic, MUND = Scalable)", () => {
  const m = parseFirds(XML);
  assert.equal(m.get("IE00B5BMR087").mics.size, 2);
  assert.equal(isEtf(m.get("DE0005557508")), false, "Aktie ist kein ETF");
  assert.equal(isEtf(m.get("IE00B53SZB19")), true, "CI mit ETF im Namen zaehlt");
  const rows = toUniverse(m);
  const by = Object.fromEntries(rows.map((r) => [r.isin, r]));
  assert.equal(by.IE00B5BMR087.lsx, true); assert.equal(by.IE00B5BMR087.xetra, true);
  assert.equal(by.IE00BFMXXD54.gettex, true); assert.equal(by.IE00BFMXXD54.lsx, false);
  assert.ok(!by.IE00B4L5Y983, "nur in Paris gehandelt: nicht im deutschen Universum");
  assert.equal(by.IE00B5BMR087.name, "iShares Core S&P 500 UCITS ETF USD (Acc)");
});

test("UC-2 · Index-Gruppen: gleicher Index verschiedener Anbieter, abgewandelte Indizes getrennt", () => {
  const k = (n) => T.classify(n).indexKey;
  assert.equal(k("iShares Core S&P 500 UCITS ETF"), "sp500");
  assert.equal(k("Vanguard S&P 500 UCITS ETF"), "sp500");
  assert.equal(k("Invesco EQQQ NASDAQ-100 UCITS ETF"), "nasdaq100");
  assert.equal(k("Amundi Nasdaq-100 UCITS ETF"), "nasdaq100");
  assert.equal(k("Xtrackers MSCI World UCITS ETF 1C"), "msci-world");
  assert.notEqual(k("iShares S&P 500 Information Technology Sector UCITS ETF"), "sp500", "Sektor-Variante");
  assert.notEqual(k("Xtrackers S&P 500 2x Leveraged Daily Swap UCITS ETF"), "sp500", "Hebel");
  assert.notEqual(k("iShares MSCI World Small Cap UCITS ETF"), "msci-world", "Nebenwerte");
});

test("UC-3 · Quant-Durchschnitt erst ab 50 % Abdeckung; der ETF bleibt immer gelistet", () => {
  assert.equal(QUANT_MIN_COVER, 50);
  assert.equal(quantSichtbar(67, 67), true);
  assert.equal(quantSichtbar(50, 50), true);
  assert.equal(quantSichtbar(49, 49.99), false);
  assert.equal(quantSichtbar(0, 80), false);
});

test("UC-4 · Namen: Boersen-Kurznamen werden durch den ESMA-Namen ersetzt, Anbieter erkannt", () => {
  assert.equal(pickName("XTR.DAX 1C", "XTRACKERS DAX UCITS ETF 1C"), "Xtrackers DAX UCITS ETF 1C");
  assert.equal(pickName("iShares Core DAX UCITS ETF (DE)", "ISHARES CORE DAX"), "iShares Core DAX UCITS ETF (DE)");
  assert.equal(shortName("iShares Core S&P 500 UCITS ETF USD (Acc)"), "iShares Core S&P 500");
  assert.equal(issuerOf("Vanguard FTSE All-World UCITS ETF")[1], "Vanguard");
});

test("UC-5 · Kursreihen: Wochenwerte relativ zu 10000, gleiche Shard-Zuordnung wie die Oberflaeche", () => {
  const p = packWeekly([["2025-01-06", 100], ["2025-01-07", 101], ["2025-01-13", 110], ["2025-01-20", 120]]);
  /* je Woche der letzte Wert (06./07.01. -> 07.01.), Basis 10000 */
  assert.deepEqual(p, { von: "2025-01-07", bis: "2025-01-20", w: [10000, 10891, 11881] });
  assert.ok(Array.isArray(weekly([[Date.UTC(2025, 0, 6), 100], [Date.UTC(2025, 0, 13), 101]])));
  const ui = readFileSync(join(ROOT, "vorsorge/ui/etfwelt.js"), "utf8");
  assert.match(ui, /h \* 31 \+ isin\.charCodeAt\(i\)\) >>> 0; return String\(h % SHARDS\)/);
  assert.equal(shardOf("IE00B5BMR087").length, 3);
});

test("UC-6 · Erzeuger: ETF ohne Anbieterdaten bleibt gelistet (Basisstufe), Quant nie unter 50 %", () => {
  const dir = mkdtempSync(join(tmpdir(), "vu-ucits-"));
  try {
    const uni = { schema: "vu-vorsorge-ucits-universe-1.0.0", stand: "2026-12-17", rows: toUniverse(parseFirds(XML)) };
    writeFileSync(join(dir, "u.json"), JSON.stringify(uni));
    execFileSync(process.execPath, [join(ROOT, "products/vorsorge/producer/build-ucits.mjs"), "--universe", join(dir, "u.json"), "--out", join(dir, "out"), "--sprung-pruefen", "false"], { stdio: "pipe" });
    const L = JSON.parse(readFileSync(join(dir, "out/liste.json"), "utf8"));
    const rows = L.rows.map((r) => Object.fromEntries(L.fields.map((k, i) => [k, r[i]])));
    assert.deepEqual(rows.map((r) => r.i).sort(), ["IE00B53SZB19", "IE00B5BMR087", "IE00BFMXXD54"]);
    for (const r of rows) assert.ok(r.q == null || r.qc >= 50, r.i);
    assert.equal(rows.find((r) => r.i === "IE00B5BMR087").tr, true);
    assert.equal(rows.find((r) => r.i === "IE00BFMXXD54").sc, true);
    assert.equal(L.regeln.quantMinAbdeckung, 50);
    assert.ok(existsSync(join(dir, "out/start.json")) && existsSync(join(dir, "out/d", shardOf("IE00B5BMR087") + ".json")));
    const raw = readFileSync(join(dir, "out/liste.json"), "utf8") + readFileSync(join(dir, "out/start.json"), "utf8");
    assert.doesNotMatch(raw, /xetraErsterHandel|mnemonic/i, "keine Xetra-Referenzdaten");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("UC-7 · Kursreihen: Splits werden herausgerechnet, echte Schwankungen nicht", async () => {
  const { splitBereinigt } = await import("../../../scripts/vorsorge/lsx-prices.mjs");
  const a = splitBereinigt([["2025-12-10", 1160], ["2025-12-11", 1170], ["2025-12-12", 11.8], ["2025-12-15", 12]]);
  assert.deepEqual(a.splits, [["2025-12-12", "100:1"]]);
  assert.equal(a.s[0][1], 11.6);
  const b = splitBereinigt([["2020-03-10", 100], ["2020-03-11", 58]]);
  assert.deepEqual(b.splits, [], "-42 % ist ein Kurssturz, kein Split");
  assert.equal(pickName("Invesco S&amp;P 500 UCITS ETF", null), "Invesco S&P 500 UCITS ETF");
});

test("LS-Kurse: Vorlauf behaelt Reihen, Abruf beginnt bei Luecken, 'fehlt' erst nach 28 Tagen erneut", async () => {
  const { mergeVorlauf, abrufPlan } = await import("../../../scripts/vorsorge/lsx-prices.mjs");
  const neu = { A: { fehler: "HTTP_403" }, B: { id: 2, reihe: [["2026-12-20", 1]], stand: "2026-12-21" } };
  const alt = { A: { id: 1, reihe: [["2026-12-10", 1]], stand: "2026-12-14" }, B: { id: 2, reihe: [["2026-12-01", 1]], stand: "2026-12-07" }, C: { fehlt: true, stand: "2026-12-20" }, D: { fehlt: true, stand: "2026-10-01" } };
  const m = mergeVorlauf([neu, alt]);
  assert.equal(m.A.stand, "2026-12-14", "Fehler ueberschreibt keine vorhandene Reihe");
  assert.equal(m.B.stand, "2026-12-21");
  const plan = (isins, o) => abrufPlan({ isins, out: o, schluss: "2026-12-28", heute: "2026-12-29" }).todo;
  assert.deepEqual(plan(["A", "B", "C", "D", "E"], m), ["D", "E", "A", "B"]);
  assert.deepEqual(plan(["B"], { B: { ...m.B, abruf: "2026-12-28T22:20:00Z" } }), [], "Schlusskurs liegt schon vor");
});

test("Klasse aus eindeutigem Namen schlaegt Aktienkorb synthetischer ETFs; Kanada und Developed haben Region", () => {
  const aktienKorb = { klassen: { Aktien: 100 } };
  assert.equal(T.classify("Amundi Smart Overnight Return UCITS ETF Acc", aktienKorb).klasse, "Geldmarkt");
  assert.equal(T.classify("Invesco EUR AAA CLO UCITS ETF (Acc)", aktienKorb).klasse, "Anleihen");
  assert.equal(T.classify("UBS CMCI Composite SF UCITS ETF USD acc", aktienKorb).klasse, "Rohstoffe");
  assert.equal(T.classify("DWS Strategic Balance UCITS ETF C", aktienKorb).klasse, "Multi-Asset");
  assert.equal(T.classify("Expat Slovenia SBI TOP UCITS ETF", aktienKorb).klasse, "Aktien");
  assert.equal(T.classify("Pacer Global Cash Cows Dividend UCITS ETF", aktienKorb).klasse, "Aktien");
  assert.equal(T.classify("VanEck Mortgage REIT Income UCITS ETF").klasse, "Immobilien");
  assert.equal(T.classify("iShares MSCI Canada UCITS ETF").region, "kanada");
  assert.equal(T.classify("VanEck Morningstar Developed Markets Dividend Leaders UCITS ETF").region, "welt");
});
