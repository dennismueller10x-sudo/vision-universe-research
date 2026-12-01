#!/usr/bin/env node
/* Eingefrorener Beleg fuer gekuerzte Titel, die das Produktuniversum verlassen (Steuerung 01.12.2026, Quants Vorschlag zu #2565).

   Anlass: Der Listing-Schutz-Bericht (quant/data/market/listing-continuity-v1.json) fuehrt nur Titel des Produktuniversums. Scheidet
   ein gekuerzter Titel aus (OZON, Bereinigung ruhender Notierungen 30.11.2026), verschwindet seine Zeile, und die Nachrechnung
   veroeffentlichter Setup-Staende kennt den Tag des ersten Schnitts nicht mehr (Test 287, Nachtstopp der Materialisierung).
   Der Beleg wurde bisher von Hand eingefroren (quant/config/listing-cut-evidence-2026-11-27.json). Dieser Erzeuger tut es im
   Eignungslauf selbst, in der Umfangsfolge, BEVOR der naechste Marktlauf den Bericht neu schreibt.

   Er friert nur ein: keine Eignungsentscheidung, keine Zahl im Produktuniversum, kein Abruf. Eingabe ist der COMMITTETE Bericht (HEAD,
   also der Stand vor dem Austritt) und das neue Produktuniversum; ausgeschiedene Titel (securityId nicht mehr im Universum) mit Schnitt,
   die noch in keinem Beleg stehen, werden in eine neue Datei quant/config/listing-cut-evidence-<Tag>.json geschrieben. Die Datei traegt
   Commit, Quelldatei und Pruefsumme des Berichts, aus dem die Zeilen stammen (wie der von Hand eingefrorene Beleg), und ist danach unveraenderlich:
   bestehende Belege werden nie angefasst, ein zweiter Lauf am selben Tag schreibt eine weitere Datei (-2, -3 ...). Ohne neue Titel entsteht nichts
   (idempotent, auch nach einem Rebase).

   Aufruf: node scripts/market/freeze-listing-cut-evidence.mjs [--write] [--root <dir>] [--today YYYY-MM-DD] [--ref <commit>]
   Ohne --write nur Anzeige (Exit 0). --ref liest den Bericht aus einem frueheren Commit statt aus HEAD (Nachtrag, z. B. der Stand
   vor dem Eignungslauf 30.11.: abb9cacb50~1 bzw. 645ff026e9; dort ist schon alles belegt, siehe Test LF5).
   Exit 2 = Eingabe fehlt oder unlesbar (Bericht nicht committet, Universum leer): fail closed. ACHTUNG: Im Umfangsfolgen-Schritt von
   security-master-eligibility.yml bricht Exit 2 den ganzen Schritt ab, auch Discover-Neubau und die Stilllegung der Quellen
   bleiben dann aus (set -e). Das ist gewollt: lieber ein lauter Abbruch als eine Umfangsfolge mit Halbstand. */
import { readFileSync, readdirSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const REPORT = "quant/data/market/listing-continuity-v1.json";
export const UNIVERSE = "quant/data/market/scale/universe-ELIGIBLE_US_EQUITY.json";
export const CONFIG_DIR = "quant/config";
export const SCHEMA = "listing-cut-evidence-1.0.0";

const sha256 = (buf) => createHash("sha256").update(buf).digest("hex");

/** Ausgeschiedene Titel des Berichts, die noch kein Beleg nennt: Zeilen im Spaltenformat des Berichts. */
export function departedRows(report, universeIds, frozenIds) {
  const block = (report && report.productUniverse) || {};
  const cols = block.columns || [];
  const iId = cols.indexOf("securityId"), iCut = cols.indexOf("firstCutAt");
  if (iId < 0 || iCut < 0) return { columns: cols, rows: [] };
  const rows = (block.rows || []).filter((r) => typeof r[iId] === "string" && r[iCut] && !universeIds.has(r[iId]) && !frozenIds.has(r[iId]));
  return { columns: cols, rows };
}

export function frozenIdsOf(root) {
  const dir = join(root, CONFIG_DIR), ids = new Set();
  if (!existsSync(dir)) return ids;
  for (const f of readdirSync(dir).filter((x) => /^listing-cut-evidence-.*\.json$/.test(x))) {
    const e = JSON.parse(readFileSync(join(dir, f), "utf8"));
    const i = (e.columns || []).indexOf("securityId");
    if (i >= 0) for (const r of e.rows || []) ids.add(r[i]);
  }
  return ids;
}

const git = (root, args) => execFileSync("git", args, { cwd: root, encoding: "buffer", maxBuffer: 256 * 1024 * 1024 });

export function freeze(root, { today, write = false, ref = "HEAD" } = {}) {
  const day = today || new Date().toISOString().slice(0, 10);
  // Der Bericht, wie er committet ist (Stand vor dem Austritt), nicht der Arbeitsbaum.
  let blob;
  try { blob = git(root, ["show", ref + ":" + REPORT]); } catch (e) { throw new Error("REPORT_NOT_COMMITTED: " + REPORT + " @ " + ref); }
  const report = JSON.parse(blob.toString("utf8"));
  const commit = git(root, ["log", "-1", "--format=%H", ref, "--", REPORT]).toString("utf8").trim();
  if (!commit) throw new Error("REPORT_COMMIT_UNKNOWN");
  const universe = JSON.parse(readFileSync(join(root, UNIVERSE), "utf8"));
  const universeIds = new Set((universe.securities || []).map((s) => s.securityId));
  if (!universeIds.size) throw new Error("UNIVERSE_EMPTY");
  const { columns, rows } = departedRows(report, universeIds, frozenIdsOf(root));
  if (!rows.length) return { written: null, count: 0, ids: [] };
  const iId = columns.indexOf("securityId");
  const ids = rows.map((r) => r[iId]).sort();
  let file = null;
  if (write) {
    const dir = join(root, CONFIG_DIR);
    mkdirSync(dir, { recursive: true });
    let name = `listing-cut-evidence-${day}.json`, n = 1;
    while (existsSync(join(dir, name))) name = `listing-cut-evidence-${day}-${++n}.json`;
    const doc = {
      schemaVersion: SCHEMA,
      purpose: "Eingefrorener Beleg: gekuerzte Titel, die am " + day + " das Produktuniversum verliessen, mit dem Tag des ersten Schnitts. Der laufende Bericht (listing-continuity-v1.json) fuehrt nur Titel des Produktuniversums; die Nachrechnung veroeffentlichter Setup-Staende braucht den Tag des ersten Schnitts weiter. Vom Eignungslauf selbst eingefroren (scripts/market/freeze-listing-cut-evidence.mjs).",
      source: { file: REPORT, commit, generatedAt: report.generatedAt, sha256: sha256(blob), engine: report.engine },
      frozen: true,
      columns,
      rows,
    };
    writeFileSync(join(dir, name), JSON.stringify(doc, null, 1) + "\n");
    file = CONFIG_DIR + "/" + name;
  }
  return { written: file, count: rows.length, ids };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const arg = (n) => { const a = process.argv.find((x) => x.startsWith("--" + n + "=")); return a ? a.slice(n.length + 3) : undefined; };
  try {
    const r = freeze(arg("root") || process.cwd(), { today: arg("today"), write: process.argv.includes("--write"), ref: arg("ref") || "HEAD" });
    console.log(r.count ? `Beleg ${r.written || "(nur Anzeige)"}: ${r.count} ausgeschiedene Titel mit Schnitt: ${r.ids.join(", ")}` : "kein ausgeschiedener Titel ohne Beleg");
  } catch (e) { console.error("::error::" + e.message); process.exit(2); }
}
