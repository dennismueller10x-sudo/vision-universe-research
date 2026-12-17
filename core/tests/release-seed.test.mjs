/* Release-Bau und Datenzweig (CI #2862, 12.12.2026): Dateien, die nur im Datenzweig liegen (neu, in main unbekannt), legt
   scripts/ci/seed-data-branch.sh in den Arbeitsbaum und in .git/info/exclude (seed-hide.mjs). scripts/vu2/build-release.mjs
   nimmt sie ueber seededPaths() mit; vorher fehlten sie in jedem Release-Bau der Produkt-CI (404 auf EURUSD.recent.json). */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { seededPaths } from "../../scripts/vu2/build-release.mjs";
import { hide } from "../../scripts/ci/seed-hide.mjs";

test("RS-1 · neue Datenzweig-Dateien aus seed-hide stehen in seededPaths, bekannte und fremde Ausschluesse nicht", () => {
  const root = mkdtempSync(join(tmpdir(), "rs1-"));
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8" });
  git("init", "-q"); git("config", "user.email", "t@example.invalid"); git("config", "user.name", "t");
  mkdirSync(join(root, "dz/reihen"), { recursive: true });
  writeFileSync(join(root, "dz/reihen/index.json"), "{}");
  git("add", "-A"); git("commit", "-q", "-m", "x");
  writeFileSync(join(root, "dz/reihen/EURUSD.recent.json"), "{}");
  writeFileSync(join(root, ".git/info/exclude"), "# eigener Eintrag\n/fremd.json\n");
  writeFileSync(join(root, "fremd.json"), "{}");
  hide([{ path: "dz/reihen/", status: "OVERLAID" }], root);
  assert.match(readFileSync(join(root, ".git/info/exclude"), "utf8"), /# Datenzweig \(seed-data-branch\.sh\)/);
  assert.deepEqual(seededPaths(root), ["dz/reihen/EURUSD.recent.json"]);
});

test("RS-2 · buildRelease haengt seededPaths an git ls-files an", () => {
  const src = readFileSync(new URL("../../scripts/vu2/build-release.mjs", import.meta.url), "utf8");
  assert.match(src, /paths=tracked\.concat\(seededPaths\(root\)\.filter\(p=>!known\.has\(p\)\)\)/);
});
