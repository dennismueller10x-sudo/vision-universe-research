/* pages-frei.sh mit einem Fake-gh: frei nur ohne offenen Dispatch-Lauf, API-Fehler nie als frei (Steuerung 23.11.2026). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, chmodSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "pages-frei.sh");

/** antworten: Liste je Aufruf: {runs:[...]} (Erfolg) oder {fehler:true} oder {roh:"..."}; der letzte Eintrag gilt weiter. */
function lauf(antworten, max = 0, { dow = "6", hm = "1200", pr = null, dateien = null, mainNeu = [], basisFehler = null } = {}) {
  const dir = mkdtempSync(join(tmpdir(), "vu-pf-"));
  try {
    const plan = join(dir, "plan.json"), log = join(dir, "calls.log"), sleeps = join(dir, "sleeps.log");
    writeFileSync(plan, JSON.stringify(antworten)); writeFileSync(log, ""); writeFileSync(sleeps, "");
    writeFileSync(join(dir, "gh"), `#!/usr/bin/env node
const fs=require("fs");const a=process.argv.slice(2);
fs.appendFileSync(${JSON.stringify(log)},a.join(" ")+"\\n");
if(a.join(" ").includes("/files")){const f=JSON.parse(fs.readFileSync(${JSON.stringify(plan)}.replace("plan.json","dateien.json")));if(f===null){process.stderr.write("gh: HTTP 500\\n");process.exit(1);}process.stdout.write(f.join("\\n")+(f.length?"\\n":""));process.exit(0);}
const cmd=a.join(" ");const dir=${JSON.stringify(plan)}.replace("plan.json","");const bf=JSON.parse(fs.readFileSync(dir+"basis.json"));
if(/\\/pulls\\/\\d+ /.test(cmd+" ")&&!cmd.includes("/files")){if(bf.fehler==="kopf"){process.stderr.write("gh: HTTP 500\\n");process.exit(1);}process.stdout.write("KOPF1234\\n");process.exit(0);}
if(cmd.includes("/compare/main...")){if(bf.fehler==="basis"){process.stderr.write("gh: HTTP 500\\n");process.exit(1);}process.stdout.write("BASIS5678\\n");process.exit(0);}
if(cmd.includes("/compare/BASIS5678...main")){if(bf.fehler==="neu"){process.stderr.write("gh: HTTP 500\\n");process.exit(1);}process.stdout.write(bf.neu.join("\\n")+(bf.neu.length?"\\n":""));process.exit(0);}
const q=JSON.parse(fs.readFileSync(${JSON.stringify(plan)}));const r=q.length>1?q.shift():q[0];fs.writeFileSync(${JSON.stringify(plan)},JSON.stringify(q));
if(r.fehler){process.stderr.write("gh: HTTP 500\\n");process.exit(1);}
process.stdout.write(r.roh!==undefined?r.roh:JSON.stringify({workflow_runs:r.runs}));
`);
    writeFileSync(join(dir, "dateien.json"), JSON.stringify(dateien));
    writeFileSync(join(dir, "basis.json"), JSON.stringify({ neu: mainNeu, fehler: basisFehler }));
    // Fake-date: nur Wochentag (%u) und Uhrzeit (%H%M) sind einstellbar, alles andere echt (Testhilfe, kein Schalter des Skripts)
    writeFileSync(join(dir, "date"), `#!/bin/sh\ncase "$*" in *%u*) echo ${dow};; *%H%M*) echo ${hm};; *) exec /bin/date "$@";; esac\n`); chmodSync(join(dir, "date"), 0o755);
    chmodSync(join(dir, "gh"), 0o755);
    writeFileSync(join(dir, "sleep.sh"), `#!/bin/sh\necho "$1" >> ${sleeps}\nsleep 0.02\n`); chmodSync(join(dir, "sleep.sh"), 0o755);
    const r = spawnSync("bash", [SCRIPT, ...(pr ? ["--pr", String(pr)] : []), String(max)], { encoding: "utf8", timeout: 20000, env: { ...process.env, PATH: dir + ":" + process.env.PATH, PAGES_FREI_SLEEP: join(dir, "sleep.sh") } });
    return { ...r, calls: readFileSync(log, "utf8").trim().split("\n").filter(Boolean), sleeps: readFileSync(sleeps, "utf8").trim().split("\n").filter(Boolean) };
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const run = (status, id = 1, created_at = new Date(Date.now() - 10 * 60_000).toISOString().replace(/\.\d+Z$/, "Z")) => ({ id, status, created_at });
const takt = (status, id = 1) => ({ ...run(status, id), head_commit: { message: "Pages-Release-Marker: refresh (Lauf 46194315409)" } });

test("PF-1 ohne Dispatch-Laeufe oder nur abgeschlossene: frei (Exit 0), eine REST-Abfrage auf die Dispatch-Laeufe von pages-release", () => {
  for (const runs of [[], [run("completed")]]) {
    const r = lauf([{ runs }]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /frei/);
    assert.equal(r.calls.length, 1);
    assert.match(r.calls[0], /pages-release\.yml\/runs\?event=workflow_dispatch/);
  }
});
test("PF-2 ein WARTENDER Dispatch-Lauf (queued, waiting, pending) belegt den Wartesteckplatz: Exit 1, Lauf wird genannt; ein laufender (in_progress) blockiert nicht (24.11.2026)", () => {
  assert.equal(lauf([{ runs: [run("in_progress", 5)] }]).status, 0, "laufend: kann nicht verdraengt werden");
  for (const s of ["queued", "waiting", "pending"]) {
    const r = lauf([{ runs: [run("completed", 1), run(s, 42)] }]);
    assert.equal(r.status, 1, s);
    assert.match(r.stderr, new RegExp(`42 ${s}`));
  }
});
test("PF-2b ein LAUFENDER Dispatch mit Marker 'refresh' (Auslieferung eines Refresh-Takts) blockiert (29.11.2026, Takt 21:17 vom 28.11. durch Merge abgebrochen); andere laufende Dispatches blockieren weiter nicht", () => {
  const r = lauf([{ runs: [takt("in_progress", 46194315)] }]);
  assert.equal(r.status, 1, r.stdout);
  assert.match(r.stderr, /46194315 in_progress/);
  // der Marker steht im Commit-Titel; Recovery/Notfall-Dispatches ohne Marker bleiben nicht blockierend
  assert.equal(lauf([{ runs: [{ ...run("in_progress", 9), head_commit: { message: "Notfall: Recovery" } }] }]).status, 0);
  assert.equal(lauf([{ runs: [run("in_progress", 9)] }]).status, 0, "ohne head_commit wie bisher frei");
  // abgeschlossener Takt-Dispatch blockiert nicht; Warten bis er fertig ist
  assert.equal(lauf([{ runs: [takt("completed", 3)] }]).status, 0);
  const w = lauf([{ runs: [takt("in_progress", 8)] }, { runs: [takt("completed", 8)] }], 5);
  assert.equal(w.status, 0, w.stderr);
});
test("PF-3 mit Wartezeit: wird frei, sobald der Dispatch-Lauf fertig ist (Exit 0 nach Warten)", () => {
  const r = lauf([{ runs: [run("pending", 7)] }, { runs: [run("completed", 7)] }], 5);
  assert.equal(r.status, 0, r.stderr);
  assert.ok(r.sleeps.length >= 1, "hat gewartet");
});
test("PF-4 Fehler sind nie 'frei': API-Fehler und unlesbare Antwort enden mit Exit 2", () => {
  assert.equal(lauf([{ fehler: true }]).status, 2);
  assert.equal(lauf([{ roh: "<html>" }]).status, 2);
});
test("PF-5 ein einzelner API-Fehler beim Warten wird wiederholt, nicht als frei gewertet", () => {
  const r = lauf([{ fehler: true }, { runs: [run("pending")] }, { runs: [] }], 5);
  assert.equal(r.status, 0, r.stderr);
});

/* ---------- Boersenfenster (Steuerung 23.11.2026): Mo-Fr 13:30 <= UTC < 21:00, nur fuer Merges mit Pfaden, die pages-release ausloesen ---------- */
const frei = { runs: [] };
const mitPfad = ["landing/scripts/ratgeber.mjs", "docs/x.md"], nurDoku = ["docs/a.md", "scripts/ci/pages-frei.sh", "scripts/ci/tests/pages-frei.test.mjs", "CLAUDE.md", "news/tests/x.test.mjs"];
test("PF-6 Boersenfenster: Merge mit Produkt-Pfad (Mo-Fr 13:30-20:59 UTC) endet mit Exit 1 und dem Grund Boersenfenster; Grenzen 13:29 frei, 13:30 und 20:59 gesperrt, 21:00 frei", () => {
  for (const [hm, erwartet] of [["1329", 0], ["1330", 1], ["1424", 1], ["2059", 1], ["2100", 0]]) {
    const r = lauf([frei], 0, { dow: "1", hm, pr: 9, dateien: mitPfad });
    assert.equal(r.status, erwartet, `${hm}: ${r.stderr}`);
    if (erwartet === 1) assert.match(r.stderr, /Boersenfenster.*PR 9.*landing\/scripts\/ratgeber\.mjs/);
  }
});
test("PF-7 Boersenfenster: Doku-, Test- und scripts/ci-Pfade sind ausgenommen (weiter nur die Dispatch-Pruefung); Dispatch belegt bleibt Exit 1", () => {
  assert.equal(lauf([frei], 0, { dow: "3", hm: "1500", pr: 9, dateien: nurDoku }).status, 0);
  assert.equal(lauf([{ runs: [run("pending", 5)] }], 0, { dow: "3", hm: "1500", pr: 9, dateien: nurDoku }).status, 1);
});
test("PF-8 Wochenende und alle Tage Mo-Fr ausserhalb des Fensters: kein Boersenfenster (Sa/So 15:00, Fr 21:00, Mo 07:00)", () => {
  for (const [dow, hm] of [["6", "1500"], ["7", "1500"], ["5", "2100"], ["1", "0700"]]) assert.equal(lauf([frei], 0, { dow, hm, pr: 9, dateien: mitPfad }).status, 0, `${dow} ${hm}`);
  for (const dow of ["1", "2", "3", "4", "5"]) assert.equal(lauf([frei], 0, { dow, hm: "1500", pr: 9, dateien: mitPfad }).status, 1, `Tag ${dow}`);
});
test("PF-9 Boersenfenster ohne --pr: Inhalt unbekannt, Exit 1 (kein Umgehen ohne PR-Nummer); Dateiliste nicht lesbar oder leer: Exit 2", () => {
  const r = lauf([frei], 0, { dow: "2", hm: "1400" });
  assert.equal(r.status, 1); assert.match(r.stderr, /PR-Nummer fehlt/);
  assert.equal(lauf([frei], 0, { dow: "2", hm: "1400", pr: 9, dateien: null }).status, 2);
  assert.equal(lauf([frei], 0, { dow: "2", hm: "1400", pr: 9, dateien: [] }).status, 2);
});

/* ---------- Basis-Pruefung (Steuerung 29.11.2026, Anlass PG-1 nach #2493): main hat seit der PR-Basis Vertrags-/Testdateien geaendert -> Exit 1 ---------- */
test("PF-10 Vertrags- oder Testdateien neu auf main seit der Basis: Exit 1 mit Hinweis, auch am Wochenende und ohne pages-release-Bezug", () => {
  for (const d of ["core/registry/product-contracts.json", "core/tests/x.test.mjs", "quant/tests/y.test.mjs", "tests/z.mjs", ".github/workflows/ci.yml", "scripts/ci/pages-frei.sh"]) {
    const r = lauf([frei], 0, { dow: "6", hm: "1200", pr: 9, dateien: nurDoku, mainNeu: ["quant/data/a.json", d] });
    assert.equal(r.status, 1, d);
    assert.match(r.stderr, /Branch von main aktualisieren und Gate neu abwarten.*PR 9.*BASIS5678/);
    assert.ok(r.stderr.includes(d), d);
  }
});
test("PF-11 reine Datencommits, Doku und Produktcode auf main loesen die Basis-Pruefung nicht aus; ohne Aenderungen frei", () => {
  for (const neu of [[], ["quant/data/a.json", "social/data/audit-log.json", "company-intelligence/release-marker.json", "docs/x.md", "quant/engines/y.js", "core/registry-notes.md"]]) {
    const r = lauf([frei], 0, { dow: "6", hm: "1200", pr: 9, dateien: nurDoku, mainNeu: neu });
    assert.equal(r.status, 0, r.stderr);
  }
});
test("PF-12 Basis-Pruefung: unlesbarer Kopf, Basis oder Aenderungsliste ist Exit 2, nie frei; ohne --pr entfaellt sie", () => {
  for (const f of ["kopf", "basis", "neu"]) assert.equal(lauf([frei], 0, { dow: "6", hm: "1200", pr: 9, dateien: nurDoku, basisFehler: f }).status, 2, f);
  const r = lauf([frei], 0, { dow: "6", hm: "1200", mainNeu: ["core/tests/x.test.mjs"] });
  assert.equal(r.status, 0, r.stderr);
  assert.ok(!r.calls.some((c) => c.includes("compare")), "ohne --pr keine Basis-Abfrage");
});

test("PF-11 Geister-Lauf (08.12.2026): ein Dispatch, der seit mehr als 6 h nur queued ist, blockiert nicht; frisch queued, waiting und pending blockieren weiter", () => {
  const alt = new Date(Date.now() - 11 * 3600_000).toISOString().replace(/\.\d+Z$/, "Z");
  assert.equal(lauf([{ runs: [run("queued", 47900089937, alt)] }]).status, 0);
  assert.equal(lauf([{ runs: [run("queued", 47900089937, alt), run("queued", 5)] }]).status, 1);
  for (const s of ["waiting", "pending"]) assert.equal(lauf([{ runs: [run(s, 6, alt)] }]).status, 1, s);
});
