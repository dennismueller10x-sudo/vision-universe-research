/* Drift frueh erkennen (Steuerung 29.11.2026), Vertragstest DR.
   Viermal in einer Woche passte ein eingecheckter Datenstand nicht mehr zu seinem Erzeuger (Vorsorge quality.json, landing/
   nach dem Logo-Lauf, Survivorship-Inventar, ein Shard) und fiel erst auf, als ein fremder PR rot wurde.
   Vertrag: Jede Datenart aus core/registry/domains.json ist entweder in core/registry/drift-checks.json eine Pruefung (checks,
   Feld domain) oder mit Grund nicht offline reproduzierbar (notReproducible); der taegliche Job drift in core-ci.yml baut jede
   Pruefung mit ihrem Erzeuger neu und meldet Abweichungen, ohne etwas zu committen. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { runCheck, runFollow, normalizedJson, formatReport } from "../../scripts/core/drift-check.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const REG = JSON.parse(readFileSync(join(ROOT, "core/registry/drift-checks.json"), "utf8"));
const DOMAINS = JSON.parse(readFileSync(join(ROOT, "core/registry/domains.json"), "utf8")).domains.map((d) => d.id);
const CORE_CI = readFileSync(join(ROOT, ".github/workflows/core-ci.yml"), "utf8");

test("DR-1 · Register: eindeutige Pruefungen, Erzeuger und Pfade sind da, Befehle zeigen auf vorhandene Skripte", () => {
  assert.equal(REG.schema, "vu-drift-1");
  const ids = REG.checks.map((c) => c.id);
  assert.equal(new Set(ids).size, ids.length, "ids eindeutig");
  for (const c of REG.checks) {
    assert.ok(c.label && c.producer, c.id + ": Pflichtfelder");
    assert.ok(Array.isArray(c.paths) && c.paths.length > 0, c.id + ": paths");
    for (const p of c.paths) assert.ok(existsSync(join(ROOT, p)), c.id + ": Pfad fehlt: " + p);
    if (c.mode === "follow") {
      for (const f of [c.artifact, c.source, ...(c.changedAtFrom || []).map((r) => r.split("#")[0])]) assert.ok(existsSync(join(ROOT, f)), c.id + ": Datei fehlt: " + f);
      assert.ok(c.artifactShaPath && c.changedAtFrom && c.changedAtFrom.length, c.id + ": follow braucht artifactShaPath und changedAtFrom");
      assert.ok(c.paths.includes(c.artifact), c.id + ": das Artefakt steht in paths");
      continue;
    }
    assert.ok(Array.isArray(c.command) && c.command.length >= 2, c.id + ": Befehl");
    const script = c.command.find((a) => /\.(m?js|cjs|py)$/.test(a));
    assert.ok(script && existsSync(join(ROOT, script)), c.id + ": Erzeuger-Skript fehlt: " + script);
    assert.ok(c.producer.includes(script), c.id + ": producer nennt das Skript des Befehls");
    assert.ok(!c.command.some((a) => /^--(publish|push|commit)\b/.test(a)), c.id + ": nur lesend");
    for (const f of c.ignoreFiles || []) assert.ok(c.paths.some((p) => f === p || f.startsWith(p + "/")), c.id + ": ignoreFiles ausserhalb der Pfade: " + f);
  }
});

test("DR-2 · jede Datenart aus domains.json ist eine Pruefung oder mit Grund nicht offline reproduzierbar", () => {
  const covered = REG.checks.map((c) => c.domain).filter(Boolean);
  const not = Object.keys(REG.notReproducible);
  for (const d of covered) assert.ok(DOMAINS.includes(d), "Pruefung nennt unbekannte Datenart " + d);
  for (const d of not) assert.ok(DOMAINS.includes(d), "notReproducible nennt unbekannte Datenart " + d);
  for (const d of covered) assert.ok(!not.includes(d), d + " steht in checks und in notReproducible");
  const unsorted = DOMAINS.filter((d) => !covered.includes(d) && !not.includes(d));
  assert.deepEqual(unsorted, [], "neue Datenart in domains.json: Pruefung in drift-checks.json anlegen oder den Grund nennen, warum der Erzeuger nicht offline laeuft");
  for (const [d, reason] of Object.entries(REG.notReproducible)) assert.match(reason, /^(NETZ|R2|ZEIT|LOG|ABGELEITET|ANBIETER_EVIDENZ): .{8,}/, d + ": Grund mit Kategorie");
});

/* --- Der Laeufer in einem echten, kleinen Git-Repository ------------------------------------------------------------ */
function werkstatt(files) {
  const dir = mkdtempSync(join(tmpdir(), "drift-"));
  const g = (...a) => { const r = spawnSync("git", a, { cwd: dir, encoding: "utf8" }); assert.equal(r.status, 0, r.stderr); };
  g("init", "-q"); g("config", "user.email", "t@t"); g("config", "user.name", "t");
  for (const [f, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, f)), { recursive: true }); writeFileSync(join(dir, f), text); }
  g("add", "-A"); g("commit", "-qm", "basis");
  return { dir, g, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}
const erzeuger = (writes) => `const fs=require('fs');const path=require('path');for(const [f,t] of Object.entries(${JSON.stringify(writes)})){fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,t)}`;
const pruefung = (extra = {}) => ({ id: "t", label: "t", producer: "erzeuger.cjs", command: ["node", "erzeuger.cjs"], paths: ["daten"], ignoreKeys: [], ignoreFiles: [], timeoutMinutes: 1, ...extra });

test("DR-3 · Neubau gleich dem Stand: kein Drift; der Arbeitsbaum bleibt sauber", () => {
  const w = werkstatt({ "daten/a.json": '{"x":1}\n', "erzeuger.cjs": erzeuger({ "daten/a.json": '{"x":1}\n' }) });
  try {
    const r = runCheck(w.dir, pruefung());
    assert.equal(r.ok, true, JSON.stringify(r)); assert.deepEqual(r.drift, []);
    assert.equal(spawnSync("git", ["status", "--porcelain"], { cwd: w.dir, encoding: "utf8" }).stdout, "");
  } finally { w.cleanup(); }
});

test("DR-4 · Abweichung (geaendert, neu) wird mit Datei gemeldet, danach ist der Baum zurueckgestellt, nichts committet", () => {
  const w = werkstatt({ "daten/a.json": '{"x":1}\n', "erzeuger.cjs": erzeuger({ "daten/a.json": '{"x":2}\n', "daten/neu.json": "{}\n" }) });
  try {
    const r = runCheck(w.dir, pruefung());
    assert.equal(r.ok, false);
    assert.deepEqual(r.drift.map((d) => d.art + ":" + d.file).sort(), ["anders:daten/a.json", "neu:daten/neu.json"]);
    assert.equal(spawnSync("git", ["status", "--porcelain"], { cwd: w.dir, encoding: "utf8" }).stdout, "", "Arbeitsbaum zurueckgestellt");
    assert.equal(spawnSync("git", ["rev-list", "--count", "HEAD"], { cwd: w.dir, encoding: "utf8" }).stdout.trim(), "1", "kein Commit");
    assert.match(formatReport([r]), /DRIFT t[\s\S]*anders: daten\/a\.json[\s\S]*Erzeuger neu laufen lassen/);
  } finally { w.cleanup(); }
});

test("DR-5 · Zeitfelder (ignoreKeys) und ignoreFiles sind keine Abweichung, ein echter Unterschied daneben schon", () => {
  const alt = '{"generatedAt":"a","werte":[1,2],"n":{"asOf":"x"}}\n', neuZeit = '{"generatedAt":"b","werte":[1,2],"n":{"asOf":"y"}}\n', neuWert = '{"generatedAt":"b","werte":[1,3],"n":{"asOf":"y"}}\n';
  assert.equal(normalizedJson(alt, ["generatedAt", "asOf"]), normalizedJson(neuZeit, ["generatedAt", "asOf"]));
  assert.notEqual(normalizedJson(alt, ["generatedAt", "asOf"]), normalizedJson(neuWert, ["generatedAt", "asOf"]));
  const w1 = werkstatt({ "daten/z.json": alt, "daten/meta.json": "{}\n", "erzeuger.cjs": erzeuger({ "daten/z.json": neuZeit, "daten/meta.json": '{"t":1}\n' }) });
  try {
    const r = runCheck(w1.dir, pruefung({ ignoreKeys: ["generatedAt", "asOf"], ignoreFiles: ["daten/meta.json"] }));
    assert.equal(r.ok, true, JSON.stringify(r));
  } finally { w1.cleanup(); }
  const w2 = werkstatt({ "daten/z.json": alt, "erzeuger.cjs": erzeuger({ "daten/z.json": neuWert }) });
  try {
    const r = runCheck(w2.dir, pruefung({ ignoreKeys: ["generatedAt", "asOf"] }));
    assert.equal(r.ok, false); assert.deepEqual(r.drift.map((d) => d.file), ["daten/z.json"]);
  } finally { w2.cleanup(); }
});

test("DR-6 · scheitert der Erzeuger oder ist der Baum vorher nicht sauber, ist das ein Fehler und kein stilles OK", () => {
  const w = werkstatt({ "daten/a.json": "{}\n", "erzeuger.cjs": "process.exit(3)" });
  try {
    const r = runCheck(w.dir, pruefung());
    assert.equal(r.ok, false); assert.match(r.error, /Exit 3/);
    writeFileSync(join(w.dir, "daten/a.json"), '{"schmutz":1}\n');
    const r2 = runCheck(w.dir, pruefung());
    assert.equal(r2.ok, false); assert.match(r2.error, /nicht sauber/);
  } finally { w.cleanup(); }
});

test("DR-7 · core-ci.yml: Job drift laeuft nur ueber Wecker/Handstart, nur lesend, meldet per pipeline-alarm", () => {
  const a = CORE_CI.indexOf("\n  drift:\n"), b = CORE_CI.indexOf("\n  live:\n");
  assert.ok(a > 0 && b > a, "Job drift fehlt");
  const job = CORE_CI.slice(a, b);
  assert.match(job, /if: \(inputs\.zeitplan != ''\) \|\| \(github\.event_name == 'workflow_dispatch' && !inputs\.zeitplan\)/, "nur im Takt oder per Handstart");
  assert.match(job, /node scripts\/core\/drift-check\.mjs/);
  assert.match(job, /ref: \$\{\{ github\.ref \}\}/);
  assert.match(job, /group: core-drift-\$\{\{ github\.ref_name \}\}/);
  assert.match(job, /node scripts\/ci\/pipeline-alarm\.mjs/);
  assert.match(job, /ALARM_SOURCE: drift-check/);
  assert.match(job, /RESULT_DRIFT: \$\{\{ steps\.drift\.outcome \}\}/);
  assert.match(job, /issues: write/);
  assert.ok(!/git (commit|push)|push-with-retry|contents: write/.test(job), "drift schreibt nichts ins Repository");
  assert.ok(!/\$\{\{ inputs\./.test(job.replace(/inputs\.zeitplan/g, "")), "Eingaben nur ueber env");
});

test("DR-8 · Folge-Pruefung: passt der sha256, ist es ok; passt er nicht, wartet es bis 6 h und ist danach Drift; ohne Hash (Altbestand) ok", () => {
  const sha = (t) => createHash("sha256").update(t).digest("hex");
  const w = werkstatt({
    "quelle.json": '{"stand":1}\n',
    "artefakt.json": JSON.stringify({ stamm: { sourceSha256: sha('{"stand":1}\n') } }),
    "eignung.json": '{"generatedAt":"2026-11-29T00:00:00Z"}\n'
  });
  const pruef = { id: "f", label: "f", producer: "x", mode: "follow", artifact: "artefakt.json", artifactShaPath: "stamm.sourceSha256", source: "quelle.json", changedAtFrom: ["eignung.json#generatedAt"], paths: ["artefakt.json"] };
  const jetzt = Date.parse("2026-11-29T03:00:00Z");
  try {
    assert.equal(runFollow(w.dir, pruef, jetzt).ok, true, "Hash passt");
    writeFileSync(join(w.dir, "quelle.json"), '{"stand":2}\n');
    const warten = runFollow(w.dir, pruef, jetzt); // Quelle seit 3 h neu
    assert.equal(warten.ok, true); assert.match(warten.note, /wartet auf die Materialisierung/);
    const stale = runFollow(w.dir, pruef, Date.parse("2026-11-29T07:00:00Z")); // seit 7 h
    assert.equal(stale.ok, false); assert.match(stale.drift[0].art, /folgt der Quelle nicht/); assert.equal(stale.drift[0].file, "artefakt.json");
    assert.match(formatReport([stale]), /DRIFT f[\s\S]*folgt der Quelle nicht/);
    writeFileSync(join(w.dir, "artefakt.json"), JSON.stringify({ stamm: {} }));
    assert.equal(runFollow(w.dir, pruef, Date.parse("2026-11-29T07:00:00Z")).ok, true, "Altbestand ohne Hash gilt wie in den Tests");
    assert.equal(runFollow(w.dir, { ...pruef, artifact: "fehlt.json" }, jetzt).ok, false, "fehlende Datei ist ein Fehler");
  } finally { w.cleanup(); }
});
