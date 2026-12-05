/* Folgekette Marktpuls (Steuerung 05.12.2026, Vertrag MV).
   Der Marktpuls (movers) entsteht in multi-asset-data.yml und liest die Tagesreihen des Marktdaten-Refresh. Er lief nur im
   3-h-Wecker-Takt: lief der Refresh verspaetet oder als Neustart, zeigte die Seite stundenlang "movers UNAVAILABLE", bis jemand
   multi-asset-data von Hand startete (4.12. und 5.12.2026). Jetzt stoesst jeder gruene Refresh auf main den Datenlauf an -
   ueber workflow_run auf den Namen des Refresh, ohne neuen Cron (SZ), mit eigener Gruppe fuer nicht gruene Ausloeser.
   Die Auswahl wird hier nicht nur gelesen, sondern als Shell-Schritt mit den Ereignisdaten ausgefuehrt. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";

const wf = (f) => readFileSync(new URL("../../.github/workflows/" + f, import.meta.url), "utf8");
const MA = wf("multi-asset-data.yml");
const REFRESH_NAME = wf("market-data-refresh.yml").match(/^name: (.+)$/m)[1].trim();

test("MV-1 multi-asset-data folgt dem Marktdaten-Refresh per workflow_run (Name exakt, nur main, kein Cron)", () => {
  const m = MA.match(/\n  workflow_run:\n    workflows:\n      - "([^"]+)"\n    types: \[completed\]\n    branches: \[main\]\n/);
  assert.ok(m, "workflow_run-Ausloeser fehlt");
  assert.equal(m[1], REFRESH_NAME, "Name muss dem Refresh-Workflow gleichen, sonst feuert die Folge nie");
  assert.doesNotMatch(MA, /^\s+schedule:\s*$/m, "Takt nur ueber core/registry/schedule.json (Wecker)");
});

test("MV-2 nicht gruene Refresh-Laeufe verdraengen keinen wartenden Datenlauf (eigene Concurrency-Gruppe)", () => {
  const g = MA.match(/^  group: (.+)$/m)[1];
  assert.match(g, /github\.event_name == 'workflow_run' && github\.event\.workflow_run\.conclusion != 'success'\) && format\('multi-asset-data-ignoriert-\{0\}', github\.run_id\)/);
  assert.match(g, /format\('multi-asset-data-\{0\}', github\.ref_name\)/, "gruene Folge laeuft seriell mit dem Wecker-Takt");
  for (const job of ["contract", "marker"]) {
    const kopf = MA.match(new RegExp("\n  " + job + ":\n([\\s\\S]*?)\n    steps:"))[1];
    assert.match(kopf, /if: github\.event_name != 'workflow_run' \|\| github\.event\.workflow_run\.conclusion == 'success'/, job);
  }
});

/* Der Auswahl-Schritt des marker-Jobs, mit Ereignisdaten ausgefuehrt. */
function auswahl(env) {
  const block = MA.match(/      - name: Marker aus der Betreffzeile lesen\n[\s\S]*?        run: \|\n([\s\S]*?)\n\n  measure:/)[1];
  const script = block.split("\n").map((l) => l.replace(/^ {10}/, "")).join("\n");
  const dir = mkdtempSync(join(tmpdir(), "mv-"));
  try {
    const out = join(dir, "out");
    /* wie der Runner: bash --noprofile --norc -eo pipefail; jede env:-Variable ist gesetzt (leer, wenn der Ausdruck nichts liefert) */
    const leer = Object.fromEntries(["COMMIT_MESSAGE", "EVENT_NAME", "IN_PROBE", "IN_INGEST", "IN_INDEX", "IN_FREE", "IN_TRACKER", "WR_CONCLUSION"].map((k) => [k, ""]));
    execFileSync("bash", ["--noprofile", "--norc", "-eo", "pipefail", "-c", script], { env: { PATH: process.env.PATH, GITHUB_OUTPUT: out, ...leer, ...env }, stdio: "pipe" });
    return Object.fromEntries(readFileSync(out, "utf8").trim().split("\n").map((l) => l.split("=")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}

test("MV-3 gruener Refresh -> Daten holen und Marktpuls bauen; rot/abgebrochen -> nichts", () => {
  assert.equal(auswahl({ EVENT_NAME: "workflow_run", WR_CONCLUSION: "success" }).ingest, "true");
  for (const c of ["failure", "cancelled", "skipped", ""]) {
    const o = auswahl({ EVENT_NAME: "workflow_run", WR_CONCLUSION: c });
    assert.equal(o.ingest, "false", c);
    assert.equal(o.probe, "false", c);
  }
  /* bisherige Wege unveraendert */
  assert.equal(auswahl({ EVENT_NAME: "schedule" }).ingest, "true");
  assert.equal(auswahl({ EVENT_NAME: "workflow_dispatch", IN_INGEST: "true" }).ingest, "true");
  assert.equal(auswahl({ EVENT_NAME: "pull_request" }).ingest, "false");
});

test("MV-4 der Datenlauf veroeffentlicht bei der Folge auf main (ingest-Job, Marktpuls-Schritt, Ziel data/live)", () => {
  const ingest = MA.match(/\n  ingest:\n([\s\S]*?)\n  proof:/)[1];
  assert.match(ingest, /if: needs\.marker\.outputs\.ingest == 'true'/);
  assert.match(ingest, /node scripts\/market\/build-market-pulse\.mjs/);
  assert.match(ingest, /- name: Market Pulse in den Datenzweig \(nur main\)\n\s+if: github\.ref == 'refs\/heads\/main'/,
    "workflow_run laeuft auf dem Default-Zweig: github.ref ist refs/heads/main");
  const marker = MA.match(/\n  marker:\n([\s\S]*?)\n  measure:/)[1];
  assert.match(marker, /WR_CONCLUSION: \$\{\{ github\.event\.workflow_run\.conclusion \}\}/, "Ereignisdaten nur ueber env: (ADR-005)");
});

test("MV-5 Registry nennt die Folge (Kettenkopf-Ausnahme, Datenart-Zeitplan)", () => {
  const wb = JSON.parse(readFileSync(new URL("../registry/workflow-bundles.json", import.meta.url), "utf8"));
  const eintraege = JSON.stringify(wb);
  assert.match(eintraege, /home-refresh, multi-asset-data, pages-release/);
  const dom = JSON.parse(readFileSync(new URL("../registry/domains.json", import.meta.url), "utf8"));
  const mp = JSON.stringify(dom).match(/"id":"marketPulse"[^}]*"schedule":"([^"]+)"/)[1];
  assert.match(mp, /nach jedem gruenen Marktdaten-Refresh/);
});
