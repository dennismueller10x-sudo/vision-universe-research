#!/usr/bin/env node
/* Alarm (kein Code-Gate): ist index.html die Ausgabe von scripts/home/build-home.mjs? Seit 28.12.2026 (Startbildschirm der App)
   enthaelt die Seite keine Tageswerte mehr; abweichen kann sie nur durch eine Quelle, die ohne Neubau geaendert wurde (z. B. konto/config.js).
   Aufruf: node scripts/home/check-home-fresh.mjs   Exit 1 bei Abweichung (der Monitor wird rot, GitHub meldet es). Schreibt nichts. */
import { readFileSync, mkdtempSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const out = join(mkdtempSync(join(tmpdir(), "home-fresh-")), "index.html");
execFileSync(process.execPath, [join(root, "scripts/home/build-home.mjs"), "--out=" + out], { cwd: root, stdio: "pipe" });
const fresh = readFileSync(out, "utf8"), live = readFileSync(join(root, "index.html"), "utf8");
if (fresh === live) { console.log("Startseite entspricht dem Generator."); process.exit(0); }
console.error("ALARM Startseite: index.html weicht vom Generator ab. Neu bauen: node scripts/home/build-home.mjs (oder home-refresh.yml per workflow_dispatch).");
process.exit(1);
