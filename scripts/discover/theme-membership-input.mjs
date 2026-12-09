/* Eingaben der Themenzugehörigkeit (discover/engines/theme-membership.js), einmal für Erzeuger und Nachrechnung:
   redaktionelle Listen (themes.json), Regeln (theme-rules.json), SIC und Emittent je Ticker (SIC-Taxonomie) und die
   englische Geschäftsbeschreibung aus dem SEC-Jahresbericht (company-profiles.json). Fehlt eine Datendatei, bleibt
   ihr Beitrag leer; geraten wird nichts. */
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

export function loadThemeMembership(root) {
  const Engine = require(join(root, "discover", "engines", "theme-membership.js"));
  const rd = (p) => JSON.parse(readFileSync(p, "utf8"));
  const themes = rd(join(root, "discover", "config", "themes.json")).themes || [];
  const rules = rd(join(root, "discover", "config", "theme-rules.json"));
  const sic = {}, text = {}, issuer = {}, tickers = new Set();
  const taxPfad = join(root, "quant", "data", "product", "sic-peer-taxonomy-v1.json");
  if (existsSync(taxPfad)) {
    const tax = rd(taxPfad), c = tax.rowColumns || [], t = c.indexOf("ticker"), k = c.indexOf("sic4"), i = c.indexOf("issuerId");
    for (const r of tax.rows || []) {
      if (t < 0 || !r[t]) continue;
      tickers.add(r[t]);
      const code = Number(r[k]);
      if (k >= 0 && Number.isInteger(code) && code > 0) sic[r[t]] = String(code).padStart(4, "0");
      if (i >= 0 && r[i]) issuer[r[t]] = r[i];
    }
  }
  const profPfad = join(root, "company-intelligence", "config", "company-profiles.json");
  if (existsSync(profPfad)) {
    const profiles = rd(profPfad).profiles || {};
    for (const sym of Object.keys(issuer)) {
      const p = profiles[issuer[sym]];
      if (p && typeof p.description === "string" && p.description) text[sym] = p.description;
    }
  }
  for (const th of themes) for (const sym of th.tickers || []) tickers.add(sym);
  return Engine.classify({ themes, rules, tickers: [...tickers], sic, text });
}
