#!/usr/bin/env node
/* Schreibt die öffentliche Startseite (/index.html) aus scripts/home/index.template.html.
   Seit 28.12.2026 ist sie der Einstieg „Deine Aktien. Deine Entscheidungen. Unsere App.“ mit der Führung in vier Bildern
   (Markup: scripts/home/einstieg.mjs, dieselbe Quelle wie in der App). Sie zeigt keine Kurse und liest keine Produktdaten;
   eingesetzt werden nur der Einstieg, die Liste der Bereiche und der Kündigungslink (konto/config.js).
   Aufruf: node scripts/home/build-home.mjs [--out=datei] */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { cancelLinkItem } from './cancel-link.mjs';
import { einstieg } from './einstieg.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = p => readFileSync(join(root, p), 'utf8');
const out = (process.argv.find(a => a.startsWith('--out=')) || '').slice(6) || join(root, 'index.html');

const WORLDS = [['discover', 'Discover'], ['screener', 'Screener'], ['reports', 'Reports'], ['reels', 'Reels'], ['ask', 'KI'], ['fundamental', 'Fundamental'], ['technical', 'Technical'],
  ['quant', 'Quant'], ['elliott', 'Elliott'], ['supertrader', 'Supertrader'], ['hedgefonds', 'Hedgefonds'], ['portfolios', 'Portfolios'], ['vorsorge', 'Vorsorge']];
const values = {
  EINSTIEG: einstieg(),
  WORLDS: WORLDS.map(([id, name]) => `<li><a href="/${id}/">${name}</a></li>`).join(''),
  CANCEL_LINK: cancelLinkItem(read('konto/config.js'))
};
const html = read('scripts/home/index.template.html').replace(/%%([A-Z_]+)%%/g, (m, key) => {
  if (!(key in values)) throw new Error('Unbekannter Platzhalter ' + m);
  return values[key];
});
writeFileSync(out, html);
console.log('Startseite geschrieben: ' + out);
