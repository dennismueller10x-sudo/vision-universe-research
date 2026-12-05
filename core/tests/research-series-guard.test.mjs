// Loeschschutz fuer Forschungsreihen (Teil B1, Steuerung 21.11.2026): die Umfangsfolge loescht keine Kursreihe, auf die
// Forschung verweist (scripts/market/lib/research-series.mjs, Quellen core/registry/research-series-sources.json).
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { researchSeriesIds, assertNoResearchSeries, loadSources } from "../../scripts/market/lib/research-series.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

test("RS-1 · die Quellen existieren und nennen die Faelle vom 17.11. (V10, Elliott M11-P6, Backtests)", () => {
  const ids = researchSeriesIds(ROOT);
  for (const id of ["ref_ALOT", "ref_HVII", "ref_AFBI", "ref_ANSC", "ref_GBTG", "ref_AACT"]) assert.ok(ids.has(id), id + " fehlt im Schutz");
  assert.ok(ids.size > 4000, "Rahmen der V10-Population fehlt? " + ids.size);
  const doc = loadSources(ROOT);
  assert.deepEqual(doc.guards, ["quant/data/market/discover-series-long/", "quant/data/market/discover-series/"]);
});

test("RS-2 · Abbruch vor dem Loeschen bei einer Forschungsreihe; gesichert oder fremd darf gehen", () => {
  const r = mkdtempSync(join(tmpdir(), "vu-rs-"));
  const put = (p, c) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), c); };
  put("core/registry/research-series-sources.json", JSON.stringify({ sources: [{ path: "a/frame.json" }, { glob: "t/*.test.mjs", mentions: "discover-series-long" }], securedIds: ["ref_SEC"] }));
  put("a/frame.json", '{"listings":[{"securityId":"ref_FROZEN"},{"securityId":"ref_SEC"}]}');
  put("t/x.test.mjs", 'const LONG="quant/data/market/discover-series-long"; const ID="ref_TESTED";');
  put("t/y.test.mjs", 'const ID="ref_NOTLONG";');
  assert.throws(() => assertNoResearchSeries(r, ["ref_FROZEN.json", "ref_OTHER.json"], "long"), (e) => e.code === "RESEARCH_SERIES_PROTECTED" && e.hits.length === 1);
  assert.throws(() => assertNoResearchSeries(r, ["ref_TESTED.json"], "long"), /RESEARCH_SERIES_PROTECTED/);
  assert.doesNotThrow(() => assertNoResearchSeries(r, ["ref_SEC.json", "ref_OTHER.json", "ref_NOTLONG.json"], "long"));
  assert.doesNotThrow(() => assertNoResearchSeries(r, [], "long"));
  put("core/registry/research-series-sources.json", JSON.stringify({ sources: [{ path: "a/fehlt.json" }] }));
  assert.throws(() => assertNoResearchSeries(r, ["ref_X.json"], "long"), /RESEARCH_SERIES_SOURCE_MISSING/, "fehlende Quelle: fail closed");
  rmSync(r, { recursive: true, force: true });
});

test("RS-3 · jede Loeschstelle fuer Reihen ausserhalb des Umfangs ruft den Schutz vor rmSync auf", () => {
  for (const f of ["scripts/market/publish-discover-series.mjs", "scripts/market/publish-long-series.mjs"]) {
    const src = readFileSync(join(ROOT, f), "utf8");
    const loesch = [...src.matchAll(/rmSync\(join\((outDir|OUT_DIR), name\)\)/g)].map((m) => m.index);
    const schutz = [...src.matchAll(/assertNoResearchSeries\(/g)].map((m) => m.index);
    assert.ok(loesch.length >= 2, f);
    for (const i of loesch) assert.ok(schutz.some((j) => j < i && i - j < 900), f + ": rmSync ohne vorherigen Loeschschutz (Position " + i + ")");
  }
});

test("RS-4 · die Bereinigung vom 17.11. waere am Schutz gestoppt", () => {
  const c = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/eligibility-cleanup-2026-11-17.json"), "utf8"));
  assert.throws(() => assertNoResearchSeries(ROOT, c.leave.map((x) => x.securityId + ".json"), "quant/data/market/discover-series-long/"), /RESEARCH_SERIES_PROTECTED/);
});

test("RS-5 · B2a: sichern, zuruecklesen, Manifest; geloescht wird nur Gesichertes mit gleichem Hash, nie mit Trockenlauf", async () => {
  const { backupFiles, manifest, plannedDeletions, PREFIX } = await import("../../scripts/market/backup-series.mjs");
  const r = mkdtempSync(join(tmpdir(), "vu-bk-"));
  const put = (p, c) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), c); };
  put("core/registry/research-series-sources.json", JSON.stringify({ sources: [] }));
  put("quant/data/market/discover-series-long/ref_IN.json", "{}"); put("quant/data/market/discover-series-long/ref_OUT.json", '{"a":1}');
  put("quant/data/market/discover-series-long/index.json", "{}"); put("quant/data/market/discover-series/ref_OUT.json", '{"b":2}');
  const plan = plannedDeletions(r, new Set(["ref_IN"]));
  assert.deepEqual(plan, ["quant/data/market/discover-series/ref_OUT.json", "quant/data/market/discover-series-long/ref_OUT.json"]);
  const store = new Map(), driver = { put: async (k, b) => { store.set(k, Buffer.from(b)); }, get: async (k) => store.get(k) || null };
  const entries = await backupFiles(driver, r, plan);
  assert.ok(store.has(PREFIX + "quant/data/market/discover-series-long/ref_OUT.json"));
  const mf = join(r, "m.json"); writeFileSync(mf, JSON.stringify(manifest(entries)));
  assert.doesNotThrow(() => assertNoResearchSeries(r, ["ref_OUT.json"], join(r, "quant/data/market/discover-series-long"), { manifestFile: mf }));
  assert.throws(() => assertNoResearchSeries(r, ["ref_IN.json"], join(r, "quant/data/market/discover-series-long"), { manifestFile: mf }), /SERIES_NOT_BACKED_UP/);
  put("quant/data/market/discover-series-long/ref_OUT.json", '{"a":2}');
  assert.throws(() => assertNoResearchSeries(r, ["ref_OUT.json"], join(r, "quant/data/market/discover-series-long"), { manifestFile: mf }), /Hash weicht ab/);
  writeFileSync(mf, JSON.stringify({ ...manifest(entries), dryRun: true }));
  assert.throws(() => assertNoResearchSeries(r, ["ref_OUT.json"], "quant/data/market/discover-series-long", { manifestFile: mf }), /Trockenlauf/);
  const bad = { put: async () => {}, get: async () => Buffer.from("anders") };
  await assert.rejects(backupFiles(bad, r, plan), /READBACK_MISMATCH/, "Lesetest");
  rmSync(r, { recursive: true, force: true });
});

test("RS-6 · B2b: fehlt die Reihe im Checkout, legt der Restore dieselben Bytes zurueck (Hash pruefen, nie ueberschreiben)", async () => {
  const { restore, backupIndex, BACKUP_DIR } = await import("../../scripts/market/restore-research-series.mjs");
  const { PREFIX, sha256 } = await import("../../scripts/market/backup-series.mjs");
  const r = mkdtempSync(join(tmpdir(), "vu-rr-"));
  const put = (p, c) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), c); };
  const L = "quant/data/market/discover-series-long/";
  put(L + "ref_STAY.json", '{"s":1}');
  const gone = '{"g":1}', store = new Map([[PREFIX + L + "ref_GONE.json", Buffer.from(gone)], [PREFIX + L + "ref_STAY.json", Buffer.from("alt")]]);
  const mf = { schema: "vu-series-backup-manifest-1", files: [
    { path: L + "ref_GONE.json", key: PREFIX + L + "ref_GONE.json", sha256: sha256(Buffer.from(gone)) },
    { path: L + "ref_STAY.json", key: PREFIX + L + "ref_STAY.json", sha256: sha256(Buffer.from("alt")) }] };
  put(BACKUP_DIR + "/2026-11-22-1.json", JSON.stringify(mf));
  put(BACKUP_DIR + "/2026-11-22-0.json", JSON.stringify({ ...mf, dryRun: true, files: [{ path: L + "ref_DRY.json", key: "x", sha256: "y" }] }));
  assert.ok(!backupIndex(r).has(L + "ref_DRY.json"), "Trockenlauf zaehlt nie");
  const res = await restore({ get: async (k) => store.get(k) || null }, r, r);
  assert.equal(res.restored, 1);
  assert.equal(readFileSync(join(r, L + "ref_GONE.json"), "utf8"), gone, "Bytes gleich, also sourceBytesHash gleich");
  assert.equal(readFileSync(join(r, L + "ref_STAY.json"), "utf8"), '{"s":1}', "eine Reihe des Checkouts wird nie ueberschrieben");
  rmSync(join(r, L + "ref_GONE.json"));
  await assert.rejects(restore({ get: async () => Buffer.from("falsch") }, r, r), /SERIES_RESTORE_HASH_MISMATCH/);
  rmSync(r, { recursive: true, force: true });
});

test("RS-7 · B2b: Forschungslaeufe legen die Kopien in den Checkout, die festgenagelten Loader bleiben unberuehrt", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/research.yml"), "utf8");
  assert.match(wf, /restore-research-series\.mjs --out "\$GITHUB_WORKSPACE"/, "Elliott-Registry holt fehlende Reihen zurueck");
  for (const f of ["quant/engines/research-weekly-loader.cjs", "quant/engines/weekly-real-adapter.cjs"])
    assert.doesNotMatch(readFileSync(join(ROOT, f), "utf8"), /restore-research-series|VU_RESEARCH_SERIES_DIR/, f + " bleibt unveraendert");
});

test("RS-8 · B3: jede Reihe der Bereinigung vom 21.11. liegt byte-gleich im Forschungs-Fixture", async () => {
  const { RESEARCH_SERIES_FIXTURE } = await import("../../scripts/quant/lib/data-fixture.mjs");
  const c = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/eligibility-cleanup-2026-11-21.json"), "utf8"));
  /* Zustandsabhaengig (05.12.2026): ein Abgang, der wieder im Produktuniversum steht (TCBIO), hat wieder eine LEBENDE Reihe, die der
     Marktdaten-Refresh taeglich fortschreibt - byte-gleich mit dem Einfrierstand kann sie nicht bleiben. Fuer ihn zaehlt nur, dass die
     eingefrorene Kopie im Fixture liegt (unten, n). Die Pflicht "eingefroren" gilt fuer jeden Titel, der draussen ist. */
  const imUniversum = new Set(JSON.parse(readFileSync(join(ROOT, "quant/data/market/scale/universe-ELIGIBLE_US_EQUITY.json"), "utf8"))
    .securities.map((s) => s.securityId));
  let n = 0;
  for (const { securityId } of c.leave) for (const d of ["quant/data/market/discover-series", "quant/data/market/discover-series-long"]) {
    const repo = join(ROOT, d, securityId + ".json"), fx = join(ROOT, RESEARCH_SERIES_FIXTURE, d, securityId + ".json");
    if (existsSync(repo) && imUniversum.has(securityId)) assert.ok(existsSync(fx), "Wiederkehrer ohne eingefrorene Kopie: " + d + "/" + securityId);
    else if (existsSync(repo)) assert.ok(existsSync(fx) && readFileSync(repo).equals(readFileSync(fx)), "nicht eingefroren: " + d + "/" + securityId);
    if (existsSync(fx)) n++;
  }
  assert.ok(n >= c.leave.length, "Fixture haelt mindestens eine Reihe je Titel (" + n + ")");
});

test("RS-9 · Vor dem Commit einer Eignung: jede Forschungsreihe eines Abgangs liegt im Fixture, sonst Abbruch (22.11.2026)", async () => {
  const { notFrozen } = await import("../../scripts/market/check-research-frozen.mjs");
  const r = mkdtempSync(join(tmpdir(), "vu-rf-"));
  const put = (p, c) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), c); };
  put("quant/data/market/discover-series-long/ref_OLD.json", "{}");
  put("quant/data/market/discover-series/ref_OLD.json", "{}");
  const prev = { securities: [{ securityId: "ref_OLD", ticker: "OLD" }, { securityId: "ref_KEEP", ticker: "KEEP" }] };
  const next = { securities: [{ securityId: "ref_KEEP", ticker: "KEEP" }] };
  assert.equal(notFrozen(r, prev, next, new Set(["ref_OLD"])).length, 2, "Abgang mit Forschungsreihe ohne Fixture");
  assert.equal(notFrozen(r, prev, next, new Set()).length, 0, "keine Forschungsreihe: nichts zu tun");
  put("quant/tests/fixtures/research-series/quant/data/market/discover-series-long/ref_OLD.json", "{}");
  put("quant/tests/fixtures/research-series/quant/data/market/discover-series/ref_OLD.json", "{}");
  assert.equal(notFrozen(r, prev, next, new Set(["ref_OLD"])).length, 0, "eingefroren");
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  const a = wf.indexOf("node scripts/market/check-research-frozen.mjs"), c = wf.indexOf("- name: Commit (nur mit commit=true und Gate COMMIT)");
  assert.ok(a > 0 && c > a, "Pruefung steht vor dem Commit");
  rmSync(r, { recursive: true, force: true });
});

test("RS-10 · Der Eignungslauf friert die Forschungsreihen seiner Abgaenge selbst ein, dann prueft er (04.12.2026)", async () => {
  const { notFrozen } = await import("../../scripts/market/check-research-frozen.mjs");
  const { freezeLeavers } = await import("../../scripts/market/freeze-research-leavers.mjs");
  const r = mkdtempSync(join(tmpdir(), "vu-rl-"));
  const put = (p, c) => { mkdirSync(dirname(join(r, p)), { recursive: true }); writeFileSync(join(r, p), c); };
  put("quant/data/market/discover-series/ref_OLD.json", '{"a":1}');
  put("quant/data/market/discover-series-long/ref_OLD.json", '{"b":2}');
  put("quant/data/market/discover-series/ref_GONE.json", "{}");
  const prev = { securities: [{ securityId: "ref_OLD", ticker: "OLD" }, { securityId: "ref_GONE", ticker: "GONE" }, { securityId: "ref_KEEP", ticker: "KEEP" }] };
  const next = { securities: [{ securityId: "ref_KEEP", ticker: "KEEP" }] };
  const ids = new Set(["ref_OLD"]);   // ref_GONE ist keine Forschungsreihe: wird nicht kopiert
  const reconciliation = { changes: [{ securityId: "ref_OLD", rule: "DORMANT_LISTING:PENNY_PRICE", evidence: { lastClose: 0.09, seriesTo: "2026-12-03" } }] };
  const tag = "2026-12-04", lauf = "123";
  const out = freezeLeavers(r, prev, next, { reconciliation, run: lauf, today: tag, ids });
  assert.deepEqual({ titles: out.titles, copied: out.copied, kept: out.kept }, { titles: 1, copied: 2, kept: 0 });
  assert.equal(out.list, `docs/data/security-master/eligibility-auto-${tag}-${lauf}.json`);
  const doc = JSON.parse(readFileSync(join(r, out.list), "utf8"));
  assert.equal(doc.schema, "vu-research-freeze-1");
  assert.deepEqual(doc.leave.map((x) => [x.securityId, x.reason]), [[[...ids][0], reconciliation.changes[0].rule]]);
  assert.equal(readFileSync(join(r, "quant/tests/fixtures/research-series/quant/data/market/discover-series-long/ref_OLD.json"), "utf8"), '{"b":2}', "byte-gleich");
  assert.equal(existsSync(join(r, "quant/tests/fixtures/research-series/quant/data/market/discover-series/ref_GONE.json")), false);
  assert.equal(notFrozen(r, prev, next, ids).length, 0, "danach besteht die Pruefung");
  assert.equal(freezeLeavers(r, prev, next, { run: lauf + "4", today: tag, ids }).list, null, "zweiter Lauf: nichts mehr einzufrieren, keine Liste");
  // Reihenfolge im Workflow: einfrieren, pruefen, committen; der Commit nimmt Kopien und Liste mit.
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  const f = wf.indexOf("node scripts/market/freeze-research-leavers.mjs"), a = wf.indexOf("node scripts/market/check-research-frozen.mjs"),
    c = wf.indexOf("- name: Commit (nur mit commit=true und Gate COMMIT)");
  assert.ok(f > 0 && a > f && c > a, "Einfrieren vor der Pruefung, beide vor dem Commit");
  const commit = wf.slice(c, wf.indexOf("- name: Umfangsfolgen"));
  assert.match(commit, /quant\/tests\/fixtures\/research-series/, "Commit nimmt die Kopien mit");
  assert.match(commit, /eligibility-auto-\*\.json/, "Commit nimmt die Einfrierliste mit");
  rmSync(r, { recursive: true, force: true });
});
