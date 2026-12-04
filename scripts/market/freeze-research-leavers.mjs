#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — scripts/market/freeze-research-leavers.mjs

   EINFRIEREN IM SELBEN LAUF (Steuerung 04.12.2026)

   Bis zum 04.12. lief jeder Penny-Abgang mit Forschungsreihe gleich ab: Der
   Eignungslauf erkannte den Abgang, check-research-frozen brach vor dem Commit
   ab (RESEARCH_SERIES_NOT_FROZEN), ein Einfrier-PR folgte, dann ein neuer Lauf
   (03.12.: OPTT, FAMI, INV; 04.12.: AMOD). Dieser Erzeuger zieht den
   Einfrier-PR in den Lauf:

     1. Abgaenge mit Forschungsreihe ohne Kopie: notFrozen() aus
        check-research-frozen.mjs (dieselbe Rechnung wie die Pruefung).
     2. Einfrierliste als Beleg (schema vu-research-freeze-1, wie die Listen
        von Hand) unter docs/data/security-master/eligibility-auto-<Tag>-<Lauf>.json,
        Grund und Beleg je Titel aus der Reconciliation des Laufs.
     3. Kopien ueber den Erzeuger freeze-research-series-fixture.mjs (freezeSeries).

   Die Entscheidung trifft weiter der Eignungslauf (universe_eligibility.py,
   Quittungsdatei, unberuehrt); hier wird nur kopiert, nichts entschieden.
   check-research-frozen bleibt danach das Tor vor dem Commit.

   node scripts/market/freeze-research-leavers.mjs --prev-universe <F> --next-universe <F>
        [--reconciliation <F>] [--run <id>] [--today YYYY-MM-DD] [--root DIR]
   Ausgabe: JSON {titles, copied, kept, list}; list = Pfad der Liste relativ zur Wurzel oder null.
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { notFrozen } from "./check-research-frozen.mjs";
import { researchSeriesIds } from "./lib/research-series.mjs";
import { freezeSeries } from "../quant/freeze-research-series-fixture.mjs";

const DEFAULT_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const LIST_DIR = "docs/data/security-master";

/** Friert die Forschungsreihen aller Abgaenge ohne Kopie ein und schreibt die Einfrierliste. */
export function freezeLeavers(root, prevUniverse, nextUniverse, { reconciliation = null, run = "lokal", today, ids } = {}) {
  const missing = notFrozen(root, prevUniverse, nextUniverse, ids || researchSeriesIds(root));
  const byId = new Map();
  for (const m of missing) if (!byId.has(m.securityId)) byId.set(m.securityId, m.ticker);
  if (!byId.size) return { titles: 0, copied: 0, kept: 0, list: null };
  const changes = new Map(((reconciliation && reconciliation.changes) || []).map((c) => [c.securityId, c]));
  const leave = [...byId].sort(([a], [b]) => a.localeCompare(b)).map(([securityId, ticker]) => {
    const c = changes.get(securityId);
    const ev = c && c.evidence;
    return {
      ticker, securityId,
      reason: (c && (c.rule || (c.to && c.to.reason))) || "UNIVERSE_EXIT",
      evidence: "Eignungslauf " + run + (ev && ev.lastClose != null ? ", letzter Schluss " + ev.lastClose + " USD (" + ev.seriesTo + ")" : "")
    };
  });
  const day = today || new Date().toISOString().slice(0, 10);
  const id = "eligibility-auto-" + day + "-" + run;
  const list = LIST_DIR + "/" + id + ".json";
  const doc = {
    schema: "vu-research-freeze-1", id,
    zweck: "Einfrierliste aus dem Eignungslauf selbst (scripts/market/freeze-research-leavers.mjs, Steuerung 04.12.2026): Abgaenge mit Forschungsreihe ohne Kopie im Fixture. Nur die Forschungsreihen werden kopiert; die Entscheidung trifft der Eignungslauf.",
    sourceRun: String(run), leave
  };
  mkdirSync(join(root, LIST_DIR), { recursive: true });
  if (!existsSync(join(root, list))) writeFileSync(join(root, list), JSON.stringify(doc, null, 2) + "\n");
  return { titles: leave.length, ...freezeSeries(leave.map((x) => x.securityId), { root }), list };
}

function main(argv) {
  const arg = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
  if (!arg("--prev-universe") || !arg("--next-universe")) throw new Error("Aufruf: --prev-universe <F> --next-universe <F>");
  const j = (p) => JSON.parse(readFileSync(p, "utf8"));
  const rec = arg("--reconciliation");
  const out = freezeLeavers(arg("--root") || DEFAULT_ROOT, j(arg("--prev-universe")), j(arg("--next-universe")), {
    reconciliation: rec && existsSync(rec) ? j(rec) : null, run: arg("--run") || "lokal", today: arg("--today") || undefined });
  console.log(JSON.stringify(out));
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error(e.message); process.exitCode = 2; }
}
