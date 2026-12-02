/* data-quality.mjs --sf8-reference-dir (02.12.2026): eine Testoption fuer SF9-E2E, keine neue Regel.
   Belegt wird: (1) ohne die Option liest DQ-SF8-8 wie bisher die committete Reihe - der Bericht ist byte-gleich mit dem
   Bericht, dessen Referenzverzeichnis genau diese Reihen sind; (2) die Option wirkt (eine abweichende Referenz faellt);
   (3) kein Workflow setzt sie - nur der E2E-Test. */
import "../../scripts/quant/lib/frozen-data.mjs"; /* eingefrorener Datenstand: Kandidaten und Reihen (Kindprozess erbt ihn) */
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, mkdtempSync, mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "..");
const SCRIPT = join(ROOT, "scripts/core/data-quality.mjs");
const SERIES = join(ROOT, "quant/data/market/discover-series");
const NOW = "2026-12-02T12:00:00Z";

/* Kleiner Ausschnitt des veroeffentlichten Kandidatenstands (je Strategie zwei Ansichten) im Temp-Verzeichnis: haelt das
   eingefrorene Buendel unter 2 MiB. Die uebrigen DQ-SF8-Regeln duerfen am Ausschnitt fallen - verglichen werden nur die
   Berichte mit und ohne Option und die Regel DQ-SF8-8. */
const PUBLISHED = join(ROOT, "supertrader/data/sf-candidates");
const SF8 = mkdtempSync(join(tmpdir(), "dq-sf8-"));
process.on("exit", () => rmSync(SF8, { recursive: true, force: true }));
for (const n of ["summary.json", "index.json"]) writeFileSync(join(SF8, n), readFileSync(join(PUBLISHED, n)));
mkdirSync(join(SF8, "strategy"));
const VIEWS = [];
for (const n of readdirSync(join(PUBLISHED, "strategy")).filter((f) => /^C\d{2}\.json$/.test(f))) {
  const f = JSON.parse(readFileSync(join(PUBLISHED, "strategy", n), "utf8"));
  f.views = (f.views || []).slice(0, 2); VIEWS.push(...f.views);
  writeFileSync(join(SF8, "strategy", n), JSON.stringify(f));
}

function dq(extra) {
  const r = spawnSync(process.execPath, [SCRIPT, "--only=sf8", "--json", "--now=" + NOW, "--sf8-dir=" + SF8, ...extra], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 26 });
  assert.ok(r.stdout.trim().startsWith("{"), r.stderr);
  return r.stdout;
}
const rule = (out, id) => JSON.parse(out).rules.find((x) => x.id === id);

test("DQ-REF-1: ohne --sf8-reference-dir ist der Bericht byte-gleich mit dem Bericht gegen die committeten Reihen", () => {
  assert.ok(existsSync(SERIES));
  assert.equal(dq([]), dq(["--sf8-reference-dir=" + SERIES]));
});

test("DQ-REF-2: die Option wirkt - eine Referenz mit anderem Schluss faellt in DQ-SF8-8, die Regel bleibt dieselbe", (t) => {
  if (!VIEWS.length) return t.skip("keine veroeffentlichten Ansichten");
  const ohne = rule(dq([]), "DQ-SF8-8");
  if (!ohne.checked) return t.skip("DQ-SF8-8 prueft am heutigen Stand nichts");
  const dir = mkdtempSync(join(tmpdir(), "dq-ref-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const ids = [...new Set(VIEWS.map((v) => v.securityId))];
  for (const n of ids.map((id) => id + ".json").filter((n) => existsSync(join(SERIES, n)))) {
    const s = JSON.parse(readFileSync(join(SERIES, n), "utf8"));
    if (Array.isArray(s.points) && s.points.length) { const last = s.points.at(-1); if (Array.isArray(last)) last[1] = Math.round(last[1] * 2 * 100) / 100; }
    writeFileSync(join(dir, n), JSON.stringify(s));
  }
  const mit = rule(dq(["--sf8-reference-dir=" + dir]), "DQ-SF8-8");
  assert.equal(mit.title, ohne.title);
  assert.equal(mit.checked, ohne.checked);
  assert.ok(mit.failed > ohne.failed, "verdoppelter Schluss muss als Abweichung fallen");
});

test("DQ-REF-3: kein Workflow setzt --sf8-reference-dir (nur der E2E-Test SF9)", () => {
  const dir = join(ROOT, ".github/workflows");
  const treffer = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f) && readFileSync(join(dir, f), "utf8").includes("sf8-reference-dir"));
  assert.deepEqual(treffer, []);
  assert.match(readFileSync(join(ROOT, "scripts/supertrader/tests/sf-sf9-e2e.test.mjs"), "utf8"), /--sf8-reference-dir="\$SF8_E2E_REF"/);
});
