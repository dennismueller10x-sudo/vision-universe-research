// Themen der europaeischen Aktien (Owner 01.01.2027): securityId -> Themen-IDs wie die Spalte th der US-Zeilen.
// Branchenregel kernSic (discover/config/theme-rules.json) auf den SIC-Code der gepflegten Klassifikation, dazu die
// gepruefte Liste add/remove (discover/config/europe-themes.json). Kein Modell, kein Anbieterabruf.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export const SOURCE = 'discover/config/europe-themes.json';
const read = (root, path) => JSON.parse(readFileSync(join(root, path), 'utf8'));

export function europeThemes({ root = process.cwd(), source = read(root, SOURCE), rules = read(root, 'discover/config/theme-rules.json').themes, entries = read(root, 'discover/config/europe-classification.json').entries } = {}) {
  if (source.schema !== 'vu-europe-themes-source-1') throw new Error('EUROPE_THEMES_SCHEMA_INVALID');
  const known = new Set(Object.values(entries).map((e) => e.ticker));
  for (const [id, t] of Object.entries(source.themes)) {
    if (!rules[id]) throw new Error('EUROPE_THEME_UNKNOWN:' + id);
    for (const x of [...t.add, ...t.remove]) if (!known.has(x)) throw new Error('EUROPE_THEME_TICKER_UNKNOWN:' + id + ':' + x);
  }
  const out = new Map();
  for (const [securityId, e] of Object.entries(entries)) {
    out.set(securityId, Object.keys(rules).filter((id) => {
      const t = source.themes[id] || { add: [], remove: [] };
      return t.add.includes(e.ticker) || ((rules[id].kernSic || []).includes(String(e.sic4)) && !t.remove.includes(e.ticker));
    }));
  }
  return out;
}
