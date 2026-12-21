/* =========================================================================
   VISION UNIVERSE — europe-trading-currencies.mjs   (Currency Layer, O-3)

   Welche Handelswaehrungen fuehrt das europaeische Universum?

   Europa in Euro (Owner 20.12.2026: „Und die Europa Aktien würde ich
   konsequent in Euro umrechnen. Dollar würde ich nur bei us Aktien
   verwenden“): jede Boersenwaehrung des Europa-Katalogs braucht ein
   EZB-Paar gegen EUR. Die Antwort steht im Katalog (Erzeuger
   scripts/marketstack/europe-discover-publication.mjs), nicht in einer
   Liste: kommt Oslo (NOK) oder London (GBX -> GBP) hinzu, holt der
   naechste EZB-Lauf das Paar, ohne dass jemand etwas eintraegt.
   Notierungseinheiten in Unterwaehrungen (GBX) zaehlen als ihre Waehrung
   (quant/engines/fx/currency-registry.js#quoteUnit).
   ========================================================================= */
import { readFileSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

export const EUROPE_CATALOG = "discover/data/europe/catalog.json";

/** @returns {Map<string,{count:number,examples:string[]}>} Waehrung -> Anzahl Listings und Beispiele (ohne Datei: leer). */
export function europeTradingCurrencies(root, catalogPath = EUROPE_CATALOG) {
  const Registry = require(join(root, "quant", "engines", "fx", "currency-registry.js"));
  const out = new Map();
  const file = join(root, catalogPath);
  if (!existsSync(file)) return out;
  let catalog;
  try { catalog = JSON.parse(readFileSync(file, "utf8")); } catch { return out; }
  for (const s of catalog.securities || []) {
    for (const l of s.listings || []) {
      const unit = Registry.quoteUnit(l.quoteUnit || l.currency);
      if (!unit) continue;
      if (!out.has(unit.currency)) out.set(unit.currency, { count: 0, examples: [] });
      const e = out.get(unit.currency);
      e.count++;
      if (e.examples.length < 5) e.examples.push(l.ticker || s.ticker || s.securityId);
    }
  }
  return out;
}

export const EUROPE_FUNDAMENTALS = "discover/data/europe/fundamentals";

/** Berichtswaehrungen der Europa-Geschaeftszahlen (fetch.currency je Titeldatei, Erzeuger scripts/firecrawl/europe-fundamentals.mjs):
 *  Bank of Georgia (BGEO.L) berichtet in GEL, AstraZeneca in USD. Die EZB fuehrt nicht jede (GEL fehlt); der EZB-Bericht nennt sie
 *  dann unter currenciesMissing, und die Seite zeigt diese Zahlen ehrlich in der Berichtswaehrung statt umgerechnet. */
export function europeReportingCurrencies(root, dir = EUROPE_FUNDAMENTALS) {
  const Registry = require("../../../quant/engines/fx/currency-registry.js");
  const out = new Map();
  const base = join(root, dir);
  if (!existsSync(base)) return out;
  for (const f of readdirSync(base)) {
    if (!f.endsWith(".json") || f === "index.json") continue;
    let d;
    try { d = JSON.parse(readFileSync(join(base, f), "utf8")); } catch { continue; }
    const c = Registry.normalize(d && d.fetch && d.fetch.currency);
    if (!c) continue;
    if (!out.has(c)) out.set(c, { count: 0, examples: [] });
    const e = out.get(c);
    e.count++;
    if (e.examples.length < 5) e.examples.push(d.ticker || d.securityId);
  }
  return out;
}
