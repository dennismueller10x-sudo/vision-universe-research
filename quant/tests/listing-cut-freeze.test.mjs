/* Eignungslauf friert den Beleg gekuerzter Titel selbst ein (Steuerung 01.12.2026, Quants Vorschlag zu #2565).
   Der OZON-Fall wird in einem kleinen Git-Repository nachgespielt: Der Bericht (HEAD) fuehrt den gekuerzten Titel, das neue
   Produktuniversum nicht mehr, kein Beleg nennt ihn -> eine neue Belegdatei mit Commit und Pruefsumme des Berichts. */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { freeze, departedRows, frozenIdsOf, REPORT, UNIVERSE } from "../../scripts/market/freeze-listing-cut-evidence.mjs";
import { memoryWithOrigin, cutRows } from "../../scripts/quant/build-setup-backtest.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const COLS = ["securityId", "ticker", "gapDays", "droppedBars", "droppedTo", "keptFrom", "firstCutAt"];
const zeile = (id, cut) => [id, id.slice(4), 10, 5, cut, cut, cut];
const TAG1 = "2026-09-10", TAG2 = "2026-10-03", HEUTE = "2026-12-01";

function werkstatt({ report, universe, belege = [] }) {
  const dir = mkdtempSync(join(tmpdir(), "freeze-"));
  const put = (f, o) => { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), typeof o === "string" ? o : JSON.stringify(o)); };
  const g = (...a) => execFileSync("git", a, { cwd: dir, encoding: "utf8" });
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  put(REPORT, { schemaVersion: "x", generatedAt: "2026-11-30T23:40:44.906Z", engine: "survivorship-control-1.1.0", productUniverse: { columns: COLS, rows: report } });
  put(UNIVERSE, { securities: universe.map((id) => ({ securityId: id })) });
  for (const [f, rows] of belege) put("quant/config/" + f, { schemaVersion: "listing-cut-evidence-1.0.0", frozen: true, columns: COLS, rows });
  g("add", "-A"); g("commit", "-qm", "basis");
  return { dir, g, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test("LF1 · OZON-Fall: ausgeschiedener Titel mit Schnitt wird eingefroren, mit Commit und Pruefsumme des committeten Berichts", () => {
  const w = werkstatt({ report: [zeile("ref_OZON", TAG1), zeile("ref_AAA", TAG2)], universe: ["ref_AAA", "ref_BBB"] });
  try {
    const r = freeze(w.dir, { today: HEUTE, write: true });
    assert.equal(r.count, 1); assert.deepEqual(r.ids, ["ref_OZON"]);
    assert.equal(r.written, "quant/config/listing-cut-evidence-" + HEUTE + ".json");
    const e = JSON.parse(readFileSync(join(w.dir, r.written), "utf8"));
    assert.equal(e.frozen, true); assert.deepEqual(e.columns, COLS); assert.deepEqual(e.rows, [zeile("ref_OZON", TAG1)]);
    assert.equal(e.source.file, REPORT);
    assert.equal(e.source.commit, w.g("rev-parse", "HEAD").trim());
    assert.equal(e.source.sha256, createHash("sha256").update(w.g("show", "HEAD:" + REPORT)).digest("hex"));
    /* das Gedaechtnis der Nachrechnung nimmt ihn mit Herkunft: der Beleg nennt die ID */
    const m = memoryWithOrigin({ evidence: [{ file: "listing-cut-evidence-" + HEUTE + ".json", rows: cutRows(e) }], report: { at: HEUTE, rows: [] }, previous: [] });
    assert.deepEqual(m.memory.get("ref_OZON"), { at: TAG1, origin: "listing-cut-evidence-" + HEUTE + ".json" });
    assert.deepEqual(m.unfrozen, []);
  } finally { w.cleanup(); }
});

test("LF2 · Gegenproben: im Universum, schon belegt, ohne Schnitt, nur Anzeige und zweiter Lauf schreiben nichts Neues", () => {
  const w = werkstatt({ report: [zeile("ref_IN", TAG1), zeile("ref_OLD", TAG1), ["ref_OHNE", "OHNE", 1, 1, null, null, null]], universe: ["ref_IN"],
    belege: [["listing-cut-evidence-2026-11-27.json", [zeile("ref_OLD", TAG1)]]] });
  try {
    assert.equal(freeze(w.dir, { today: HEUTE, write: true }).count, 0, "im Universum, schon belegt oder ohne Schnitt: nichts");
    assert.deepEqual(readdirSync(join(w.dir, "quant/config")), ["listing-cut-evidence-2026-11-27.json"], "bestehender Beleg unangetastet, keine neue Datei");
    const w2 = werkstatt({ report: [zeile("ref_X", TAG1)], universe: ["ref_Y"] });
    try {
      assert.equal(freeze(w2.dir, { today: HEUTE }).count, 1, "Anzeige zaehlt");
      assert.ok(!existsSync(join(w2.dir, "quant/config")), "ohne --write nichts geschrieben");
      assert.ok(freeze(w2.dir, { today: HEUTE, write: true }).written);
      assert.equal(freeze(w2.dir, { today: HEUTE, write: true }).count, 0, "zweiter Lauf (z. B. nach dem Rebase): idempotent");
      assert.equal(readdirSync(join(w2.dir, "quant/config")).length, 1);
    } finally { w2.cleanup(); }
  } finally { w.cleanup(); }
});

test("LF3 · gleicher Tag, neuer Austritt: weitere Datei (-2), die erste bleibt unveraendert; leeres Universum bricht ab (fail closed)", () => {
  const w = werkstatt({ report: [zeile("ref_A", TAG1)], universe: ["ref_Z"] });
  try {
    const erste = freeze(w.dir, { today: HEUTE, write: true }).written;
    const vorher = readFileSync(join(w.dir, erste), "utf8");
    writeFileSync(join(w.dir, REPORT), JSON.stringify({ generatedAt: "2026-12-01T00:00:00Z", engine: "e", productUniverse: { columns: COLS, rows: [zeile("ref_A", TAG1), zeile("ref_B", TAG2)] } }));
    w.g("commit", "-qam", "neuer Bericht");
    const zweite = freeze(w.dir, { today: HEUTE, write: true });
    assert.equal(zweite.written, "quant/config/listing-cut-evidence-" + HEUTE + "-2.json"); assert.deepEqual(zweite.ids, ["ref_B"]);
    assert.equal(readFileSync(join(w.dir, erste), "utf8"), vorher, "eingefroren heisst unveraenderlich");
    writeFileSync(join(w.dir, UNIVERSE), JSON.stringify({ securities: [] }));
    assert.throws(() => freeze(w.dir, { today: HEUTE }), /UNIVERSE_EMPTY/);
  } finally { w.cleanup(); }
});

test("LF4 · der Erzeuger friert nur ein: kein Abruf, keine Eignung, nur eine Schreibstelle (quant/config)", () => {
  const src = readFileSync(join(ROOT, "scripts/market/freeze-listing-cut-evidence.mjs"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(src, /fetch\(|https?:\/\/|eligibility|product_eligibility/, "kein Abruf, keine Eignungsentscheidung");
  assert.equal([...src.matchAll(/writeFileSync\(/g)].length, 1, "genau ein Schreibzugriff");
  assert.match(src, /CONFIG_DIR = "quant\/config"/);
  /* Dateiaufruf im echten Repository: ohne Austritt ohne Beleg entsteht nichts */
  const r = spawnSync("node", ["scripts/market/freeze-listing-cut-evidence.mjs"], { cwd: ROOT, encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(frozenIdsOf(ROOT).size > 0);
});

test("LF5 · Nachtrag der Titel vom 30.11.: --ref liest den Bericht vor dem Eignungslauf, alle Ausgeschiedenen sind schon belegt (OZON)", () => {
  /* Stand vor dem Eignungslauf 30.11. 21:08 (abb9cacb50): der letzte Commit davor, der den Bericht aenderte. Nur mit voller Historie. */
  const vor = spawnSync("git", ["rev-parse", "--verify", "-q", "abb9cacb50^{commit}"], { cwd: ROOT, encoding: "utf8" });
  if (vor.status !== 0) return; // flacher Checkout ohne Historie: nichts zu pruefen
  const bericht = execFileSync("git", ["log", "-1", "--format=%H", "abb9cacb50~1", "--", REPORT], { cwd: ROOT, encoding: "utf8" }).trim();
  const r = freeze(ROOT, { today: HEUTE, ref: bericht });
  assert.equal(r.count, 0, "alle Ausgeschiedenen (32, darunter OZON) stehen schon in listing-cut-evidence-2026-11-27.json: " + r.ids.join(","));
  const ids = frozenIdsOf(ROOT);
  assert.ok(ids.has("ref_OZON"), "OZON ist belegt");
  /* Gegenprobe: ohne die Belege waeren es 32 */
  const lc = JSON.parse(execFileSync("git", ["show", bericht + ":" + REPORT], { cwd: ROOT, encoding: "utf8", maxBuffer: 1e8 }));
  const u = new Set(JSON.parse(readFileSync(join(ROOT, UNIVERSE), "utf8")).securities.map((s) => s.securityId));
  const { rows } = departedRows(lc, u, new Set());
  assert.ok(rows.length >= 32 && rows.some((x) => x[0] === "ref_OZON"), "ohne Beleg waeren es mindestens die 32 vom 30.11.");
});
