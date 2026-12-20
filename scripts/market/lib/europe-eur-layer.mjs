/* =========================================================================
   VISION UNIVERSE — europe-eur-layer.mjs          (Currency Layer, Europa in Euro)

   Ein FX-Layer fuer die Erzeuger, die europaeische Kursreihen fuer die Anzeige in Euro umrechnen
   (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen“): Screener-Europa
   (products/screener/producer/build-europe.mjs) und die Watchlist-Uebersicht (scripts/watchlist/build-summary.mjs).
   Quelle sind die EZB-Referenzkurse aus quant/data/market/fx/ecb (vorhandener Datenlauf, kein neuer Anbieter),
   gerechnet wird ueber den zentralen Layer (quant/engines/fx: regionSeries = Einheit, dann Punkt fuer Punkt der
   EZB-Kurs des Tages; nur vollstaendig oder gar nicht). Fehlt der Index, gibt es keinen Layer (null): die Aktien
   bleiben dann in der Boersenwaehrung.
   ========================================================================= */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const Fx = require('../../../quant/engines/fx/index.js');

/** @returns {object|null} Layer mit regionSeries(points, currency, 'EUROPE') oder null ohne EZB-Index. */
export function ecbEuroLayer(root) {
  const dir = join(root, 'quant/data/market/fx/ecb');
  const store = Fx.Rates.createStore();
  let index = null;
  try { index = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')); } catch { return null; }
  for (const pair of index.pairs || []) {
    if (pair.base !== 'EUR' || !pair.file) continue;
    try {
      const d = JSON.parse(readFileSync(join(dir, pair.file), 'utf8'));
      if (Array.isArray(d.points) && d.points.length) store.ingest('EUR', pair.quote, d.points, Fx.Providers.ingestMeta(d.source || 'ecb', { frequency: d.frequency || 'DAILY' }));
    } catch { /* Paar ohne lesbare Reihe: Aktien dieser Waehrung bleiben in der Boersenwaehrung */ }
  }
  return Fx.Contract.createLayer({ store, storage: null });
}
