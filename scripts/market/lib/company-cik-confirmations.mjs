/* =========================================================================
   VISION UNIVERSE - scripts/market/lib/company-cik-confirmations.mjs

   Laedt die belegten Firmennummern (quant/config/company-cik-confirmations.json)
   fuer die Namensschicht. Fehlt die Datei unter root, gibt es keine
   Bestaetigung (leere Map); jeder Formfehler bricht ab (fail closed).
   ========================================================================= */
import { readFileSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const Identity = require(join(ROOT, "core", "identity.js"));

export const SCHEMA = "company-cik-confirmations-1.0.0";
export const FILE = "quant/config/company-cik-confirmations.json";

const fail = (why) => { throw new Error("CIK_CONFIRMATIONS_INVALID: " + why); };

/** Geprueftes Register -> Map securityId -> CIK. Wirft bei jedem Formfehler. */
export function indexCikConfirmations(doc) {
  if (!doc || doc.schemaVersion !== SCHEMA || !Array.isArray(doc.records)) fail("Schema");
  const map = new Map();
  for (const r of doc.records) {
    if (!r.ticker || !Identity.consistent(r.ticker, r.securityId)) fail("securityId " + r.securityId + " zu " + r.ticker);
    if (!/^\d{10}$/.test(r.cik || "") || Number(r.cik) === 0) fail("CIK " + r.ticker);
    if (map.has(r.securityId)) fail("doppelt " + r.ticker);
    const m = /^https:\/\/(?:www\.)?sec\.gov\/Archives\/edgar\/data\/(\d+)\//.exec((r.evidence && r.evidence.url) || "");
    if (!m || m[1].padStart(10, "0") !== r.cik) fail("Beleg ist keine SEC-Meldung derselben CIK: " + r.ticker);
    map.set(r.securityId, r.cik);
  }
  return map;
}

/**
 * Register unter root, ergaenzt um bereits belegte CIKs (known: Register belegter
 * Doppelzeilen). Widersprechen sich die beiden Register, bricht der Lauf ab.
 */
export function withCikConfirmations(known, root = ROOT) {
  const map = new Map(known);
  const file = join(root, FILE);
  if (!existsSync(file)) return map;
  for (const [id, cik] of indexCikConfirmations(JSON.parse(readFileSync(file, "utf8")))) {
    if (map.has(id) && map.get(id) !== cik) fail(id + " widerspricht dem Doppelzeilen-Register");
    map.set(id, cik);
  }
  return map;
}
