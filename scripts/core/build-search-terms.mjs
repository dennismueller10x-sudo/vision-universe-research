#!/usr/bin/env node
/* Fachbegriffe für die Suche (core/search-terms.json). Liest NUR vorhandene, gepflegte Begriffsquellen und schreibt
 * keinen eigenen Erklärtext:
 *   screener/engine/fields.js        Kriterien mit realer Datenquelle (Name, Kurzname, Beschreibung, Stichwörter)
 *   technical/academy/content.json   Glossar der Strategie-Akademie
 *   academy/data/concepts.json       Concept Registry der Academy
 * Aufruf: node scripts/core/build-search-terms.mjs [--out <Datei>] [--check]
 * Der Vertragstest core/tests/search-terms.test.mjs prüft, dass die Datei zum Stand der Quellen passt. */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const require = createRequire(import.meta.url);
const json = (root, p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const uniq = (list) => [...new Set(list.filter((x) => typeof x === 'string' && x.trim()).map((x) => x.trim()))];

export function buildTerms(root = ROOT) {
  const Fields = require(join(root, 'screener/engine/fields.js'));
  const terms = [];
  for (const f of Fields.list({})) {
    if (!f.available) continue; // ohne reale Datenquelle kein Treffer
    terms.push({ t: f.label, d: f.desc || f.sub || '', k: uniq([f.short, f.en, f.sub, ...(f.keywords || [])]), g: 'Screener-Kriterium',
      href: '/screener/?view=build&kriterium=' + encodeURIComponent(f.id) });
  }
  for (const t of json(root, 'technical/academy/content.json').glossary)
    terms.push({ t: t.title, d: t.definition, k: uniq([t.id]), g: 'Glossar Technical', href: '/technical/#/akademie/glossar' });
  for (const [id, c] of Object.entries(json(root, 'academy/data/concepts.json').concepts))
    terms.push({ t: c.title, d: c.shortDefinition, k: uniq([id.replace(/-/g, ' ')]), g: 'Academy', href: '/academy/' });
  return { schema: 'vu-search-terms-1', producer: 'scripts/core/build-search-terms.mjs',
    sources: ['screener/engine/fields.js', 'technical/academy/content.json', 'academy/data/concepts.json'], count: terms.length, terms };
}
export const serialize = (doc) => JSON.stringify(doc) + '\n';

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2), at = args.indexOf('--out');
  const out = at >= 0 ? resolve(args[at + 1]) : join(ROOT, 'core/search-terms.json'), text = serialize(buildTerms());
  if (args.includes('--check')) { if (readFileSync(out, 'utf8') !== text) { console.error('core/search-terms.json ist veraltet: node scripts/core/build-search-terms.mjs'); process.exit(1); } }
  else writeFileSync(out, text);
  console.log(JSON.stringify({ out, count: JSON.parse(text).count, bytes: Buffer.byteLength(text) }));
}
