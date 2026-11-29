#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — drift-check.mjs

   PASST DER EINGECHECKTE STAND NOCH ZU SEINEM ERZEUGER?

   In der Woche vom 23. bis 28.11.2026 trat viermal dasselbe Muster auf: Ein
   eingecheckter Datenstand passte nicht mehr zu seinem Erzeuger (Vorsorge
   quality.json, landing/ nach dem Logo-Lauf, Survivorship-Inventar, ein
   Shard) und fiel erst auf, als ein fremder PR rot wurde. Dieser Lauf sucht
   die Abweichung selbst, jeden Tag, ohne dass jemand einen PR oeffnet.

   Je Eintrag in core/registry/drift-checks.json (checks), Art "rebuild" (Standard):
     1. den Erzeuger mit seinem Befehl laufen lassen (offline, ohne Schluessel),
     2. die Pfade mit dem eingecheckten Stand vergleichen (git status; JSON-
        Dateien ohne die Zeitfelder ignoreKeys, Dateien in ignoreFiles gar nicht),
     3. den Arbeitsbaum zurueckstellen (git checkout / git clean nur in den Pfaden).

   Art "follow": Folgeartefakte, die erst in der Materialisierung nachbauen (Survivorship-Inventar): geprueft wird nur, ob das
   Artefakt den sha256 seiner Quelle nennt (scripts/quant/lib/follow-artifact.mjs, Frist 6 h), ohne Neubau.

   NUR LESEND: kein Commit, kein Push, kein Anbieterabruf. Die Abweichung
   wird als Bericht (--out) und als Text ausgegeben; Exit 1, wenn eine
   Abweichung oder ein Fehler vorliegt. Den Alarm (Issue mit Erzeuger und
   Datei) macht scripts/ci/pipeline-alarm.mjs im Workflow.

   Aufruf:
     node scripts/core/drift-check.mjs [--out=<Datei>] [--detail=<Textdatei>] [--only=<id,id>]
                                       [--registry=<Datei>] [--root=<Verzeichnis>]
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { followState, sha256File } from "../quant/lib/follow-artifact.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));

function git(root, args, opt = {}) {
  const r = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, ...opt });
  if (r.error) throw r.error;
  return r;
}

/** Entfernt die Zeitfelder (auf jeder Ebene) und gibt die Struktur stabil sortiert als Text zurueck. */
export function normalizedJson(text, ignoreKeys = []) {
  const drop = new Set(ignoreKeys);
  const walk = (v) => {
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") {
      const out = {};
      for (const k of Object.keys(v).sort()) if (!drop.has(k)) out[k] = walk(v[k]);
      return out;
    }
    return v;
  };
  return JSON.stringify(walk(JSON.parse(text)));
}

/** Geaenderte, neue oder fehlende Dateien in den Pfaden gegenueber HEAD (git status, ohne ignorierte). */
export function changedFiles(root, paths) {
  const r = git(root, ["status", "--porcelain=v1", "-z", "-uall", "--", ...paths]);
  if (r.status !== 0) throw new Error("git status fehlgeschlagen: " + (r.stderr || "").trim());
  return r.stdout.split("\0").filter(Boolean).map((e) => ({ code: e.slice(0, 2), file: e.slice(3) }));
}

/** Ist die Datei nach Abzug von ignoreFiles und ignoreKeys wirklich anders als in HEAD? */
export function realDifference(root, entry, check) {
  if ((check.ignoreFiles || []).includes(entry.file)) return null;
  const isNew = entry.code.includes("?") || entry.code.includes("A");
  const gone = entry.code.includes("D");
  if (isNew) return { file: entry.file, art: "neu" };
  if (gone) return { file: entry.file, art: "fehlt" };
  if (/\.json$/.test(entry.file) && (check.ignoreKeys || []).length) {
    const head = git(root, ["show", "HEAD:" + entry.file]);
    if (head.status === 0) {
      try {
        if (normalizedJson(head.stdout, check.ignoreKeys) === normalizedJson(readFileSync(join(root, entry.file), "utf8"), check.ignoreKeys)) return null;
      } catch { /* kein gueltiges JSON: gilt als Abweichung */ }
    }
  }
  return { file: entry.file, art: "anders" };
}

const pick = (obj, path) => String(path).split(".").reduce((v, k) => (v == null ? v : v[k]), obj);

/** Folge-Pruefung (mode "follow"): Nennt das Folgeartefakt noch den Stand seiner Quelle? Dieselbe Regel wie in den Tests
    (scripts/quant/lib/follow-artifact.mjs): passt der sha256 nicht, ist das bis maxHours "wartet auf die Materialisierung" und danach Drift. */
export function runFollow(root, check, now = Date.now()) {
  const t0 = Date.now();
  const res = { id: check.id, label: check.label, producer: check.producer, domain: check.domain || null, ok: true, drift: [], error: null, seconds: 0, note: null };
  try {
    const artifact = JSON.parse(readFileSync(join(root, check.artifact), "utf8"));
    const changed = (check.changedAtFrom || []).map((ref) => { const [f, path] = ref.split("#"); return pick(JSON.parse(readFileSync(join(root, f), "utf8")), path); }).filter(Boolean).sort().pop() || null;
    const r = followState({ artifactSha: pick(artifact, check.artifactShaPath), currentSha: sha256File(join(root, check.source)), changedAt: changed, now, maxHours: check.maxHours });
    if (r.state === "STALE") { res.ok = false; res.drift.push({ file: check.artifact, art: "folgt der Quelle nicht: " + r.reason }); }
    else if (r.state === "WAITING") res.note = r.reason;
  } catch (e) { res.ok = false; res.error = String(e.message || e).slice(0, 400); }
  res.seconds = Math.round((Date.now() - t0) / 1000);
  return res;
}

/** Stellt nur die Pfade des Eintrags zurueck (nie den ganzen Baum). */
export function restore(root, paths) {
  git(root, ["checkout", "HEAD", "--", ...paths]);
  git(root, ["clean", "-fdq", "--", ...paths]);
}

export function runCheck(root, check, run = spawnSync) {
  const t0 = Date.now();
  const res = { id: check.id, label: check.label, producer: check.producer, domain: check.domain || null, ok: true, drift: [], error: null, seconds: 0 };
  try {
    const dirty = changedFiles(root, check.paths);
    if (dirty.length) throw new Error("Arbeitsbaum nicht sauber vor dem Neubau: " + dirty.slice(0, 3).map((d) => d.file).join(", "));
    const [cmd, ...args] = check.command;
    const r = run(cmd, args, { cwd: root, encoding: "utf8", maxBuffer: 256 * 1024 * 1024, timeout: (check.timeoutMinutes || 10) * 60000, env: { ...process.env, CI: "1" } });
    if (r.error || r.status !== 0) {
      res.ok = false;
      res.error = (r.error ? String(r.error.message) : "Exit " + r.status) + " · " + String(r.stderr || r.stdout || "").trim().split("\n").slice(-3).join(" | ").slice(0, 400);
    } else {
      for (const e of changedFiles(root, check.paths)) { const d = realDifference(root, e, check); if (d) res.drift.push(d); }
      if (res.drift.length) res.ok = false;
    }
  } catch (e) {
    res.ok = false; res.error = String(e.message || e).slice(0, 400);
  } finally {
    try { restore(root, check.paths); } catch (e) { res.ok = false; res.error = (res.error ? res.error + " · " : "") + "Zuruecksetzen fehlgeschlagen: " + e.message; }
    res.seconds = Math.round((Date.now() - t0) / 1000);
  }
  return res;
}

export function formatReport(results) {
  const lines = [];
  for (const r of results) {
    lines.push((r.ok ? "OK    " : "DRIFT ") + r.id.padEnd(14) + r.seconds + " s  " + r.producer);
    if (r.error) lines.push("      Fehler: " + r.error);
    if (r.note) lines.push("      Hinweis: " + r.note);
    for (const d of r.drift.slice(0, 12)) lines.push("      " + d.art + ": " + d.file);
    if (r.drift.length > 12) lines.push("      ... und " + (r.drift.length - 12) + " weitere");
    if (!r.ok) lines.push("      Behebung: Erzeuger neu laufen lassen (" + r.producer + "), die Dateien in einem eigenen PR committen; Befund im RUNBOOK §10.");
  }
  return lines.join("\n");
}

function main() {
  const argv = process.argv.slice(2);
  const arg = (n, d = null) => { const a = argv.find((x) => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : d; };
  const root = resolve(arg("root", join(HERE, "..", "..")));
  const registry = JSON.parse(readFileSync(resolve(arg("registry", join(root, "core/registry/drift-checks.json"))), "utf8"));
  const only = arg("only") ? new Set(arg("only").split(",")) : null;
  const checks = registry.checks.filter((c) => !only || only.has(c.id));
  if (only && checks.length !== only.size) { console.error("Unbekannte Pruefung in --only"); process.exit(2); }
  const results = checks.map((c) => { console.error("[drift] " + c.id + " ..."); return c.mode === "follow" ? runFollow(root, c) : runCheck(root, c); });
  const text = formatReport(results);
  console.log(text);
  const out = arg("out"); if (out) writeFileSync(out, JSON.stringify({ checkedAt: new Date().toISOString(), results }, null, 1) + "\n");
  const detail = arg("detail"); if (detail) writeFileSync(detail, text + "\n");
  process.exit(results.every((r) => r.ok) ? 0 : 1);
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
