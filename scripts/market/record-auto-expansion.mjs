#!/usr/bin/env node
/* =========================================================================
   VISION UNIVERSE — scripts/market/record-auto-expansion.mjs

   FREIGABE DER DAUERREGEL (Steuerung 01.01.2027)

   Die Dauerregel (expand-us-universe --auto, Schnellweg) nimmt neue Titel auf, und das Eignungs-Gate laesst genau die
   Zugaenge durch, die der Lauf selbst nennt (expansion.json -> auto.added). Der Abgleich der Fundamentalschicht
   (scripts/quant/sec/reconciliation.py#freigegebene_zugaenge) erkennt einen Zugang aber nur an einer Freigabe unter
   docs/data/security-master/eligibility-expansion-*.json. Bis 01.01.2027 legte die Dauerregel keine ab: jeder echte Zugang
   (EIGQ, 30.12.2026) machte den Abgleich rot, bis jemand von Hand eine Freigabe schrieb.

   Dieser Erzeuger schreibt die Freigabe des Laufs: eligibility-expansion-auto-<Tag>-<Lauf>.json mit den Zugaengen der
   Dauerregel, die nach dem Lauf im Produktuniversum stehen (und vorher nicht). Ein Zugang, den die Eignung nicht ins
   Produkt nimmt (z. B. eine When-issued-Zeile), steht nicht darin. Nichts wird entschieden, nur abgeschrieben; die Datei
   ist unveraenderlich (vorhanden = Abbruch ohne Schreiben, kein Neubau nach einem Rebase).

   node scripts/market/record-auto-expansion.mjs --expansion <expansion.json> --prev-eligibility <eligibility.json>
     --prev-universe <universe-ELIGIBLE_US_EQUITY.json> --next-universe <...> --run <id> --today <YYYY-MM-DD>
     [--now <ISO>] [--out-dir docs/data/security-master]
   Ausgabe: JSON {file, membersAdded}; file = null, wenn der Lauf keinen Titel ins Produkt genommen hat.
   ========================================================================= */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const SCHEMA = "vu-eligibility-catchup-1";
export const QUELLE = "DAUERREGEL";   /* gleichlautend in scripts/quant/sec/reconciliation.py#DAUERREGEL_QUELLE */

const ids = (u) => new Set(((u && u.securities) || []).map((x) => x.securityId));
const size = (u) => (u && Number.isInteger(u.actualSize) ? u.actualSize : ids(u).size);

/** Reine Funktion: Freigabe-Dokument oder null (kein Zugang ins Produkt). */
export function autoExpansion({ expansion, prevUniverse, nextUniverse, prevSha256, run, today, now }) {
  const auto = (expansion && expansion.auto) || null;
  if (!auto || !Array.isArray(auto.added)) return null;
  const vorher = ids(prevUniverse), nachher = ids(nextUniverse);
  const membersAdded = auto.added.filter((id) => nachher.has(id) && !vorher.has(id)).sort();
  if (!membersAdded.length) return null;
  const id = `eligibility-expansion-auto-${today}-${run}`;
  const byId = new Map(((nextUniverse && nextUniverse.securities) || []).map((x) => [x.securityId, x]));
  return {
    schema: SCHEMA, id, quelle: QUELLE, generatedAt: now, prevSha256,
    sourceRun: `security-master-eligibility.yml Lauf ${run} (Dauerregel expand-us-universe --auto, Eignungs-Gate COMMIT) am ${today}`,
    decidedBy: "Dauerregel (Steuerung 18.11.2026: Neuemissionen gehoeren ins Produkt; SEC-Abgleich an derselben Boersenfamilie, "
      + "Grenze autoMembersAdded aus core/registry/eligibility-gate.json). Geschrieben von scripts/market/record-auto-expansion.mjs.",
    productUniverseBefore: size(prevUniverse), productUniverseAfter: size(nextUniverse),
    counts: { changes: 0, leaveProduct: 0, enterProduct: membersAdded.length, membersAdded: membersAdded.length },
    changes: [], membersAdded,
    evidence: membersAdded.map((m) => ({ securityId: m, ticker: (byId.get(m) || {}).ticker || null,
      note: "Zugang der Dauerregel (expansion.json auto.added), nach der Eignung im Produktuniversum." })),
    note: "Nur die Zugaenge der Dauerregel. Die uebrigen Wechsel desselben Laufs sind nicht Teil dieser Freigabe."
  };
}

function main(argv) {
  const o = {};
  for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, "")] = argv[i + 1];
  for (const k of ["expansion", "prev-eligibility", "prev-universe", "next-universe", "run", "today"]) if (!o[k]) throw Error(`--${k} fehlt`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(o.today)) throw Error("--today erwartet YYYY-MM-DD");
  if (!/^[0-9A-Za-z_-]+$/.test(o.run)) throw Error("--run: nur Buchstaben, Ziffern, - und _");
  const j = (p) => JSON.parse(readFileSync(resolve(p), "utf8"));
  const doc = autoExpansion({ expansion: j(o.expansion), prevUniverse: j(o["prev-universe"]), nextUniverse: j(o["next-universe"]),
    prevSha256: createHash("sha256").update(readFileSync(resolve(o["prev-eligibility"]))).digest("hex"),
    run: o.run, today: o.today, now: o.now || new Date().toISOString() });
  if (!doc) { console.log(JSON.stringify({ file: null, membersAdded: [] })); return 0; }
  const file = join(resolve(o["out-dir"] || join(ROOT, "docs/data/security-master")), doc.id + ".json");
  if (existsSync(file)) throw Error(`${file} existiert schon (Freigaben sind unveraenderlich)`);
  writeFileSync(file, JSON.stringify(doc, null, 1) + "\n");
  console.log(JSON.stringify({ file: file.replace(ROOT + "/", ""), membersAdded: doc.membersAdded }));
  return 0;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try { process.exitCode = main(process.argv.slice(2)); } catch (e) { console.error("ABBRUCH: " + e.message); process.exitCode = 2; }
}
