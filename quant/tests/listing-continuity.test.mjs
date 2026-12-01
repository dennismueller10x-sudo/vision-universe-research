/* =========================================================================
   LISTING-KONTINUITAET - ein Kuerzel ist keine Identitaet, auch nicht in
   der Kursreihe (03.10.2026).

   Gemessen: DINE trug 2010-05-11..2011-01-03 (um 12) und ab 2026-05-05
   (um 25) in einer veroeffentlichten Reihe, 15 Jahre ohne Kerze dazwischen;
   127 Reihen hatten eine Luecke ueber einem Jahr in ihren letzten 270
   Kerzen. Regel: nach mehr als 365 Kalendertagen ohne Kerze beginnt ein
   neues Listing; nur das juengste zaehlt. Kuerzere Luecken
   (Handelsaussetzungen) bleiben.
   ========================================================================= */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { guardPayload } from "../../scripts/market/guard-listing-continuity.mjs";
import { compactSeries } from "../../scripts/market/publish-discover-series.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SC = require(join(ROOT, "quant/engines/survivorship-control.js"));
const day = (d, n) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const reihe = (start, n, close) => Array.from({ length: n }, (_, i) => ({ date: day(start, i), close, adjustedClose: close, splitFactor: 1 }));

test("LC1 · nach mehr als einem Jahr ohne Kerze beginnt ein neues Listing", () => {
  const bars = [...reihe("2010-05-11", 40, 12), ...reihe("2026-05-05", 50, 25)];
  const seg = SC.currentListingSegment(bars);
  assert.equal(seg.bars.length, 50);
  assert.equal(seg.bars[0].date, "2026-05-05");
  assert.equal(seg.cut.droppedBars, 40);
  assert.equal(seg.cut.droppedTo, "2010-06-19");
  assert.ok(seg.cut.gapDays > 365);
});

test("LC2 · GEGENPROBE: Handelsaussetzungen bis zu einem Jahr bleiben, eine durchgehende Reihe bleibt unveraendert", () => {
  const halt = [...reihe("2024-01-02", 30, 10), ...reihe(day("2024-01-31", 365), 30, 9)];
  assert.equal(SC.currentListingSegment(halt).cut, null, "genau 365 Tage sind noch kein neues Listing");
  const durchgehend = reihe("2020-01-01", 500, 50);
  const seg = SC.currentListingSegment(durchgehend);
  assert.equal(seg.cut, null);
  assert.equal(seg.bars, durchgehend);
  assert.equal(SC.currentListingSegment([]).cut, null);
});

test("LC3 · die Arbeitsablage wird gekuerzt und der Schnitt vermerkt; ohne Luecke bleibt sie unberuehrt", () => {
  const p = { securityId: "ref_X", bars: [...reihe("2010-05-11", 40, 12), ...reihe("2026-05-05", 50, 25)], barCount: 90 };
  const next = guardPayload(p, "2026-10-03T00:00:00Z");
  assert.equal(next.bars.length, 50);
  assert.equal(next.barCount, 50);
  assert.equal(next.first, "2026-05-05");
  assert.equal(next.listingContinuity.droppedBars, 40);
  assert.equal(next.listingContinuity.engine, SC.VERSION);
  assert.equal(guardPayload({ bars: reihe("2020-01-01", 300, 5) }, "x"), null);
});

test("LC4 · die kompakte Discover-Reihe zeigt nur das juengste Listing", () => {
  const bars = [...reihe("2010-05-11", 200, 12), ...reihe("2026-05-05", 100, 25)];
  const c = compactSeries({ bars, provider: "tiingo" }, { securityId: "ref_X", ticker: "X" }, {});
  assert.equal(c.from, "2026-05-05");
  assert.equal(c.points.length, 100);
  assert.ok(c.points.every((p) => p[1] === 25), "ein Punkt der frueheren Firma ist im Chart");
});

test("LC5 · die veroeffentlichten Reihen ueberbruecken keine Luecke von mehr als einem Jahr", () => {
  for (const sub of ["discover-series", "discover-series-long"]) {
    const dir = join(ROOT, "quant/data/market", sub);
    if (!existsSync(dir)) continue;
    const schlecht = [];
    let geprueft = 0;
    for (const f of readdirSync(dir).filter((n) => n.endsWith(".json") && n !== "index.json")) {
      const pts = JSON.parse(readFileSync(join(dir, f), "utf8")).points;
      if (!Array.isArray(pts) || pts.length < 2) continue;
      geprueft++;
      for (let i = 1; i < pts.length; i++) {
        if ((Date.parse(pts[i][0]) - Date.parse(pts[i - 1][0])) / 864e5 > SC.LISTING_GAP_DAYS) { schlecht.push(f); break; }
      }
    }
    assert.ok(geprueft > 1000, sub + ": zu wenige Reihen geprueft");
    assert.deepEqual(schlecht.slice(0, 10), [], sub + ": " + schlecht.length + " Reihen ueberbruecken mehr als ein Jahr");
  }
});

test("LC6 · der Marktdaten-Lauf kuerzt nach der Reparatur und vor allen Ableitungen; der Push ersetzt gekuerzte Reihen", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/market-data-refresh.yml"), "utf8");
  const g = wf.indexOf("guard-listing-continuity.mjs"), r = wf.indexOf("repair-total-return-history.mjs"),
    f = wf.indexOf("build-market-factors.mjs"), d = wf.indexOf("build-discover-data.mjs"), push = wf.indexOf("sync-history-store.mjs --push");
  assert.ok(g > 0 && r > 0 && r < g && g < f && g < d && g < push, "Reihenfolge Reparatur < Schnitt < Ableitungen/Push");
  const sync = readFileSync(join(ROOT, "scripts/market/sync-history-store.mjs"), "utf8");
  assert.match(sync, /payload\.listingContinuity[\s\S]{0,400}currentListingSegment[\s\S]{0,400}putSeries/);
});

test("LC7 · der Bericht fuehrt jede je gekuerzte Reihe kumulativ - auch in Laeufen, die nichts mehr schneiden", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { spawnSync } = await import("node:child_process");
  const work = mkdtempSync(join(tmpdir(), "lc7-"));
  try {
    mkdirSync(join(work, "tiingo", "daily"), { recursive: true });
    /* Bereits gekuerzt (Vermerk vom 03.10.), heute keine Luecke mehr. */
    writeFileSync(join(work, "tiingo", "daily", "ref_AAPL.json"), JSON.stringify({ securityId: "ref_AAPL", bars: reihe("2026-05-05", 40, 25),
      listingContinuity: { gapDays: 5601, droppedBars: 40, droppedTo: "2011-01-03", keptFrom: "2026-05-05", at: "2026-10-03T05:32:19.444Z", previous: null } }));
    /* Neu zu kuerzen. */
    writeFileSync(join(work, "tiingo", "daily", "ref_MSFT.json"), JSON.stringify({ securityId: "ref_MSFT", bars: [...reihe("2010-01-04", 10, 9), ...reihe("2026-01-05", 30, 400)] }));
    const report = join(work, "report.json");
    const r = spawnSync(process.execPath, [join(ROOT, "scripts/market/guard-listing-continuity.mjs"), "--work-dir", work, "--report", report], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(readFileSync(report, "utf8"));
    assert.equal(out.seriesCut, 1);
    const ids = out.productUniverse.rows.map((x) => x[0]).sort();
    assert.deepEqual(ids, ["ref_AAPL", "ref_MSFT"], "eine frueher gekuerzte Reihe fehlt im Bericht");
    const col = out.productUniverse.columns.indexOf("firstCutAt");
    assert.equal(out.productUniverse.rows.find((x) => x[0] === "ref_AAPL")[col], "2026-10-03");
  } finally { rmSync(work, { recursive: true, force: true }); }
});

test("LC8 · Paritaet veroeffentlichter Setup-Staende: nur belegt korrigierte Reihen und nur Staende vor dem Schnitt sind ausgenommen", async () => {
  const { seriesRevisions, revisedSincePublication } = await import("../../scripts/quant/build-setup-backtest.mjs");
  const rev = seriesRevisions({ generatedAt: "2026-10-03T05:32:19Z", productUniverse: { columns: ["securityId", "ticker", "gapDays", "droppedBars", "droppedTo", "keptFrom", "firstCutAt"],
    rows: [["ref_FEXD", "FEXD", 528, 415, "2024-08-27", "2026-02-06", "2026-10-03"]] } });
  assert.equal(revisedSincePublication(rev, "ref_FEXD", "2026-10-02"), true);
  /* Gegenprobe: ein Stand NACH dem Schnitt und jeder andere Titel bleiben in der Paritaet. */
  assert.equal(revisedSincePublication(rev, "ref_FEXD", "2026-10-05"), false);
  assert.equal(revisedSincePublication(rev, "ref_AAPL", "2026-10-02"), false);
  assert.equal(revisedSincePublication(seriesRevisions(null), "ref_FEXD", "2026-10-02"), false);
  /* Alter Bericht ohne Spalte: Stichtag des Berichts. */
  const alt = seriesRevisions({ generatedAt: "2026-10-03T05:32:19Z", productUniverse: { columns: ["securityId"], rows: [["ref_FEXD"]] } });
  assert.equal(revisedSincePublication(alt, "ref_FEXD", "2026-10-03"), true);
});

test("LC9 · Paritaet: der Vermerk in der Reihe belegt den Schnitt auch fuer Titel ausserhalb des Produktuniversums (OZON, 30.11.2026)", async () => {
  const { seriesMarkCutAt, seriesRevisions, revisedSincePublication } = await import("../../scripts/quant/build-setup-backtest.mjs");
  /* Der Bericht fuehrt den ausgeschiedenen Titel nicht mehr ... */
  const rev = seriesRevisions({ generatedAt: "2026-11-30T23:40:44Z", productUniverse: { columns: ["securityId", "firstCutAt"], rows: [] } });
  const titel = "ref_" + "OZON", firstCut = new Date(Date.UTC(2026, 9, 3, 5, 32, 19)).toISOString(), lastRun = new Date(Date.UTC(2026, 10, 30, 23, 40, 44)).toISOString();
  const dayBefore = new Date(Date.UTC(2026, 9, 2)).toISOString().slice(0, 10);
  assert.equal(revisedSincePublication(rev, titel, dayBefore), false);
  /* ... der Vermerk in der Reihe nennt den Tag des ERSTEN Schnitts, auch nach spaeteren Laeufen (previous). */
  const mark = { gapDays: 900, droppedBars: 400, at: lastRun, previous: { gapDays: 900, droppedBars: 400, at: firstCut } };
  assert.equal(seriesMarkCutAt({ bars: [], listingContinuity: mark }), firstCut.slice(0, 10));
  /* Gegenprobe: ohne Vermerk keine Ausnahme - jede Abweichung bleibt ein Fehler. */
  assert.equal(seriesMarkCutAt({ bars: [] }), null);
  assert.equal(seriesMarkCutAt(null), null);
  assert.equal(seriesMarkCutAt({ listingContinuity: { gapDays: 1 } }), null, "Vermerk ohne Tag belegt nichts");
  /* Die Nachrechnung nimmt nur Staende bis zum Schnitt aus und weist sie eigens aus. */
  const src = (await import("node:fs")).readFileSync(new URL("../../scripts/quant/build-setup-backtest.mjs", import.meta.url), "utf8");
  assert.match(src, /r\.daily\.seriesCutAt && h\.asOf <= r\.daily\.seriesCutAt\) \{ parityRevised\+\+; parityRevisedBySeriesMark\+\+; continue; \}/);
  assert.match(src, /excludedBySeriesMark: parityRevisedBySeriesMark/);
});

test("LC10 · Paritaet: ein je berichteter Schnitt bleibt bekannt, auch wenn der Titel das Produktuniversum verlaesst", async () => {
  const { rememberedRevisions, cutRows } = await import("../../scripts/quant/build-setup-backtest.mjs");
  const { readFileSync, readdirSync } = await import("node:fs");
  const cfg = new URL("../../quant/config/", import.meta.url);
  const files = readdirSync(cfg).filter((f) => /^listing-cut-evidence-.*\.json$/.test(f));
  assert.ok(files.length >= 1, "eingefrorener Beleg fehlt");
  for (const f of files) {
    const e = JSON.parse(readFileSync(new URL(f, cfg), "utf8"));
    assert.equal(e.frozen, true);
    assert.match(e.source.sha256, /^[0-9a-f]{64}$/); assert.ok(e.source.commit && e.source.generatedAt && e.source.file);
    const rows = cutRows(e);
    assert.equal(rows.length, e.rows.length); assert.ok(rows.length > 0);
    for (const [id, at] of rows) { assert.match(id, /^ref_/); assert.match(at, /^\d{4}-\d{2}-\d{2}$/); assert.ok(at <= e.source.generatedAt.slice(0, 10), id + ": Schnitt nach dem Bericht"); }
  }
  /* Gedaechtnis: fruehester Tag gewinnt, kaputte Zeilen zaehlen nicht, nichts geht verloren. */
  const a = "ref_A", b = "ref_B", early = new Date(Date.UTC(2026, 9, 3)).toISOString().slice(0, 10), late = new Date(Date.UTC(2026, 10, 30)).toISOString().slice(0, 10);
  const m = rememberedRevisions([[[a, late], [b, late]], [[a, early]], [[null, early], [b, "kein Datum"], ["ref_C"]], null]);
  assert.deepEqual([...m.entries()].sort(), [[a, early], [b, late]]);
  assert.equal(rememberedRevisions(null).size, 0);
  assert.deepEqual(cutRows({ columns: ["ticker"], rows: [["X"]] }), [], "ohne Spalten kein Beleg");
  /* Die Nachrechnung schreibt ihr Gedaechtnis in den Stand und liest es beim naechsten Lauf wieder. */
  const src = readFileSync(new URL("../../scripts/quant/build-setup-backtest.mjs", import.meta.url), "utf8");
  assert.match(src, /remembered\.has\(r\.securityId\) && h\.asOf <= remembered\.get\(r\.securityId\)\) \{ parityRevised\+\+; parityRevisedByMemory\+\+; continue; \}/);
  assert.match(src, /revisedSeries: \[\.\.\.remembered\.entries\(\)\]/);
  assert.match(src, /\.parity \|\| \{\}\)\.revisedSeries \|\| \[\]/);
});

test("LC11 · Gedaechtnis der Paritaet: Herkunft je Eintrag, nie aus sich selbst; ein Titel ohne Beleg im Bericht ist ein Alarm, kein Stopp", async () => {
  const { memoryWithOrigin, cutRows, REPORT_ORIGIN } = await import("../../scripts/quant/build-setup-backtest.mjs");
  const ev = [{ file: "listing-cut-evidence-2026-11-27.json", rows: [["ref_A", "2026-09-10"], ["ref_B", "2026-09-24"]] }];
  const report = { at: "2026-12-01", rows: [["ref_C", "2026-10-01"]] };
  /* Neu aufnehmen: nur aus Belegen und dem laufenden Bericht, mit Herkunft. */
  let r = memoryWithOrigin({ evidence: ev, report, previous: [] });
  assert.deepEqual([...r.memory.entries()].sort(), [["ref_A", { at: "2026-09-10", origin: "listing-cut-evidence-2026-11-27.json" }], ["ref_B", { at: "2026-09-24", origin: "listing-cut-evidence-2026-11-27.json" }], ["ref_C", { at: "2026-10-01", origin: "listing-continuity-v1.json 2026-12-01" }]]);
  assert.deepEqual(r.rejected, []); assert.deepEqual(r.unfrozen, []);
  /* Nie aus sich selbst: ein Eintrag des vorigen Artefakts ohne Herkunft und ohne Beleg/Bericht wird nicht uebernommen. */
  r = memoryWithOrigin({ evidence: ev, report, previous: [["ref_X", "2026-09-10"], ["ref_Y", "2026-09-10", "frei erfunden"], ["ref_Z", "2026-09-10", "listing-cut-evidence-2099-01-01.json"]] });
  assert.ok(!r.memory.has("ref_X") && !r.memory.has("ref_Y") && !r.memory.has("ref_Z"));
  assert.deepEqual(r.rejected.map((x) => x.id + ":" + x.reason).sort(), ["ref_X:NO_ORIGIN", "ref_Y:ORIGIN_INVALID", "ref_Z:ORIGIN_INVALID"]);
  /* Stand vor der Haertung (2 Spalten) wandert mit Herkunft aus Beleg oder Bericht in das neue Format. */
  r = memoryWithOrigin({ evidence: ev, report, previous: [["ref_A", "2026-09-10"], ["ref_C", "2026-10-01"]] });
  assert.equal(r.memory.get("ref_A").origin, "listing-cut-evidence-2026-11-27.json"); assert.equal(r.memory.get("ref_C").origin, "listing-continuity-v1.json 2026-12-01");
  /* Verlaesst ein Titel den Bericht ohne eingefrorenen Beleg: Eintrag bleibt (kein Stopp), steht aber in unfrozen (Alarm). */
  r = memoryWithOrigin({ evidence: ev, report: { at: "2026-12-02", rows: [] }, previous: [["ref_C", "2026-10-01", "listing-continuity-v1.json 2026-12-01"]] });
  assert.equal(r.memory.get("ref_C").at, "2026-10-01"); assert.deepEqual(r.unfrozen, ["ref_C"]); assert.deepEqual(r.rejected, []);
  /* Der fruehere Tag gewinnt samt seiner Herkunft, das Gedaechtnis waechst nur. */
  r = memoryWithOrigin({ evidence: ev, report: { at: "2026-12-01", rows: [["ref_A", "2026-11-30"]] }, previous: [] });
  assert.deepEqual(r.memory.get("ref_A"), { at: "2026-09-10", origin: "listing-cut-evidence-2026-11-27.json" });
  assert.ok(REPORT_ORIGIN.test("listing-continuity-v1.json 2026-12-01") && !REPORT_ORIGIN.test("listing-continuity-v1.json"));
  /* Die echten Dateien: jeder Eintrag des veroeffentlichten Stands hat eine gueltige Herkunft (Beleg-Datei da und nennt die ID, Berichtsform)
     oder - Stand vor der Haertung - Beleg bzw. Bericht nennt die ID. Ein Titel nur noch ohne Beleg ist KEIN Fehler (Alarm statt Stopp). */
  const cfg = join(ROOT, "quant/config");
  const files = readdirSync(cfg).filter((f) => /^listing-cut-evidence-.*\.json$/.test(f)).sort();
  const evid = new Map(files.map((f) => [f, new Set(cutRows(JSON.parse(readFileSync(join(cfg, f), "utf8"))).map((x) => x[0]))]));
  const lc = JSON.parse(readFileSync(join(ROOT, "quant/data/market/listing-continuity-v1.json"), "utf8"));
  const cur = new Set(cutRows(lc.productUniverse).map((x) => x[0]));
  const setup = JSON.parse(readFileSync(join(ROOT, "quant/data/product/setup-backtest-v1.json"), "utf8"));
  const schlecht = [];
  for (const [id, at, origin] of setup.parity.revisedSeries) {
    if (origin === undefined) { if (![...evid.values()].some((s) => s.has(id)) && !cur.has(id)) schlecht.push(id + " ohne Herkunft"); continue; }
    const ok = (evid.has(origin) && evid.get(origin).has(id)) || REPORT_ORIGIN.test(origin);
    if (!ok) schlecht.push(id + " Herkunft " + origin);
  }
  assert.deepEqual(schlecht, [], "Gedaechtnis-Eintrag mit ungueltiger Herkunft");
});
