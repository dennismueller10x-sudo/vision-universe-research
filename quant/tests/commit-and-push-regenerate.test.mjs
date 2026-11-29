/* =========================================================================
   COMMIT-AND-PUSH: NEUBAU NACH DEM REBASE (Steuerung 28.11.2026)

   Lauf 46115731784 (SEC-Tageslauf, 28.11.2026): Start 06:15 auf dem alten
   Produktuniversum, Indizes und Aggregate daraus gebaut, Push 06:29 ueber
   die Umfangsfolgen des Eignungslaufs (06:25). commit-and-push.sh liess bei
   einem Konflikt "Laufergebnis gewinnt" - fuer abgeleitete Dateien falsch.

   CR1  Wettlauf mit Neubau-Angabe: die abgeleitete Datei entsteht aus dem
        neuen Universum, die eigene Messung des Laufs bleibt, beide Commits landen.
   CR2  Gegenprobe ohne Neubau-Angabe: der alte Stand des Laufs gewinnt (der Fehler vom 28.11.).
   CR3  Neubau scheitert: nichts wird geschoben.
   CR4  Zweig unbewegt: kein Neubau (kein Mehraufwand ohne Wettlauf).
   CR5  PUSH_REGENERATE_PATHS ohne PUSH_REGENERATE: Abbruch vor dem Push.
   Echt: ein lokales Remote, zwei Klone. Keine Live-Artefakte (TI-1).
   ========================================================================= */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { isolatedGitEnv } from "../../scripts/ci/isolated-git-env.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "scripts", "ci", "commit-and-push.sh");
const ENV = isolatedGitEnv({ GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t",
                             GIT_CONFIG_COUNT: "3", GIT_CONFIG_KEY_0: "gc.auto", GIT_CONFIG_VALUE_0: "0",
                             GIT_CONFIG_KEY_1: "maintenance.auto", GIT_CONFIG_VALUE_1: "false",
                             GIT_CONFIG_KEY_2: "gc.autoDetach", GIT_CONFIG_VALUE_2: "false", GITHUB_REF_NAME: "main" });
const git = (cwd, ...args) => {
  const r = spawnSync("git", args, { cwd, env: ENV, encoding: "utf8" });
  if (r.status !== 0) throw new Error("git " + args.join(" ") + ": " + r.stderr);
  return r.stdout.trim();
};
const schreibe = (dir, rel, obj) => { mkdirSync(dirname(join(dir, rel)), { recursive: true }); writeFileSync(join(dir, rel), JSON.stringify(obj, null, 2) + "\n"); };
const lies = (dir, rel) => JSON.parse(readFileSync(join(dir, rel), "utf8"));

const UNIVERSUM = "daten/scale/universe.json";      // Eingabe (schreibt der Eignungslauf)
const INDEX = "daten/universe/index.json";                  // abgeleitet aus Universum + Scherben
const SCHERBE = "daten/fundamentals/issuers/a.json";        // eigene Messung des SEC-Laufs
/* Erzeuger: Index = Universumsgroesse und Scherbenstand. NEUBAU_SCHEITERT simuliert einen Fehler. */
const ERZEUGER = `import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
if (process.env.NEUBAU_SCHEITERT) process.exit(3);
const u=JSON.parse(readFileSync("${UNIVERSUM}","utf8")), s=JSON.parse(readFileSync("${SCHERBE}","utf8"));
mkdirSync("daten/universe",{recursive:true});
writeFileSync("${INDEX}", JSON.stringify({titel:u.titel, scherbe:s.stand}, null, 2)+"\\n");`;
const NEUBAU = { PUSH_REGENERATE_PATHS: "daten/universe/ daten/fundamentals/", PUSH_REGENERATE: "node gen.mjs" };

function wettlauf({ env = NEUBAU, eignungZuerst = true, scheitert = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), "vu-cap-"));
  const remote = join(root, "remote.git");
  git(root, "init", "-q", "--bare", "-b", "main", remote);
  const seed = join(root, "seed");
  git(root, "clone", "-q", remote, seed);
  writeFileSync(join(seed, "gen.mjs"), ERZEUGER + "\n");
  schreibe(seed, UNIVERSUM, { titel: 6001 });
  schreibe(seed, SCHERBE, { stand: "alt" });
  spawnSync("node", ["gen.mjs"], { cwd: seed, env: ENV });
  git(seed, "add", "-A"); git(seed, "commit", "-q", "-m", "basis"); git(seed, "push", "-q", "origin", "HEAD:main");
  const eignung = join(root, "eignung"), sec = join(root, "sec");
  git(root, "clone", "-q", remote, eignung); git(root, "clone", "-q", remote, sec);
  if (eignungZuerst) {
    /* 06:25: der Eignungslauf landet zuerst - neues Universum, Index neu gebaut. */
    schreibe(eignung, UNIVERSUM, { titel: 5996 });
    spawnSync("node", ["gen.mjs"], { cwd: eignung, env: ENV });
    git(eignung, "add", "-A"); git(eignung, "commit", "-q", "-m", "Eignung"); git(eignung, "push", "-q", "origin", "HEAD:main");
  }
  /* 06:15-06:29: der SEC-Lauf hat eine neue Scherbe und baut den Index auf dem alten Universum. */
  schreibe(sec, SCHERBE, { stand: "neu" });
  spawnSync("node", ["gen.mjs"], { cwd: sec, env: ENV });
  const r = spawnSync("bash", [SCRIPT, "SEC daily", "daten/fundamentals", "daten/universe"],
    { cwd: sec, env: Object.assign({}, ENV, env, scheitert ? { NEUBAU_SCHEITERT: "1" } : {}), encoding: "utf8" });
  const pruef = join(root, "pruef");
  git(root, "clone", "-q", remote, pruef);
  return { root, r, pruef, log: git(pruef, "log", "--format=%s") };
}
const weg = (w) => rmSync(w.root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });

test("CR1 · Wettlauf mit Neubau: Index aus dem neuen Universum, eigene Scherbe bleibt, beide Commits landen", () => {
  const w = wettlauf();
  try {
    assert.equal(w.r.status, 0, w.r.stdout + w.r.stderr);
    assert.match(w.r.stdout, /Neubau in den eigenen Commit uebernommen/);
    assert.deepEqual(w.log.split("\n"), ["SEC daily", "Eignung", "basis"]);
    assert.deepEqual(lies(w.pruef, INDEX), { titel: 5996, scherbe: "neu" });
    assert.equal(lies(w.pruef, SCHERBE).stand, "neu");
    assert.equal(lies(w.pruef, UNIVERSUM).titel, 5996);
  } finally { weg(w); }
});

test("CR2 · Gegenprobe ohne Neubau: der alte Stand des Laufs gewinnt (Fehler vom 28.11.2026)", () => {
  const w = wettlauf({ env: {} });
  try {
    assert.equal(w.r.status, 0, w.r.stdout + w.r.stderr);
    assert.equal(lies(w.pruef, INDEX).titel, 6001, "ohne Neubau traegt der Index das alte Universum");
  } finally { weg(w); }
});

test("CR3 · Neubau scheitert: nichts wird geschoben", () => {
  const w = wettlauf({ scheitert: true });
  try {
    assert.notEqual(w.r.status, 0);
    assert.match(w.r.stdout + w.r.stderr, /Neubau gescheitert/);
    assert.equal(w.log.split("\n")[0], "Eignung");
    assert.equal(lies(w.pruef, SCHERBE).stand, "alt");
  } finally { weg(w); }
});

test("CR4 · Zweig unbewegt: kein Neubau", () => {
  const w = wettlauf({ eignungZuerst: false });
  try {
    assert.equal(w.r.status, 0, w.r.stdout + w.r.stderr);
    assert.doesNotMatch(w.r.stdout, /Neubau/);
    assert.deepEqual(lies(w.pruef, INDEX), { titel: 6001, scherbe: "neu" });
  } finally { weg(w); }
});

test("CR5 · Pfade ohne Erzeuger: Abbruch vor dem Push", () => {
  const w = wettlauf({ env: { PUSH_REGENERATE_PATHS: "daten/universe/" } });
  try {
    assert.notEqual(w.r.status, 0);
    assert.match(w.r.stdout + w.r.stderr, /ohne PUSH_REGENERATE/);
    assert.equal(w.log.split("\n")[0], "Eignung");
  } finally { weg(w); }
});
