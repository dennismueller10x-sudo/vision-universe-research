/* =========================================================================
   VISION UNIVERSE — europe-eur-layer.mjs          (Currency Layer, Europa in Euro)

   Ein FX-Layer fuer die Erzeuger, die europaeische Kursreihen fuer die Anzeige in Euro umrechnen
   (Owner 20.12.2026: „Und die Europa Aktien würde ich konsequent in Euro umrechnen“): Screener-Europa
   (products/screener/producer/build-europe.mjs) und die Watchlist-Uebersicht (scripts/watchlist/build-summary.mjs).
   Quelle sind die EZB-Referenzkurse aus quant/data/market/fx/ecb (vorhandener Datenlauf, kein neuer Anbieter),
   gerechnet wird ueber den zentralen Layer (quant/engines/fx: regionSeries = Einheit, dann Punkt fuer Punkt der
   EZB-Kurs des Tages; nur vollstaendig oder gar nicht). Fehlt der Index, gibt es keinen Layer (null): die Aktien
   bleiben dann in der Boersenwaehrung.

   Quelle wie bei der Aktienseite: die Datenart fxReference steht im Datenzweig (core/registry/data-branch.json,
   BRANCH_ONLY); Pages legt den Zweig ueber main (scripts/ci/overlay-data-branch.mjs), Laeufe saeen ihn mit
   scripts/ci/seed-data-branch.sh. Die Kopie in main ist eingefroren. Liegt der Zweig als Ref vor (DATA_BRANCH_REF, von
   fetchDataBranch geholt), gilt je Datei dieselbe Regel wie beim Ausliefern: die Fassung des Zweigs, wenn sie gueltig
   und nicht aelter ist; sonst der Arbeitsbaum. layer.fxStand nennt Quelle und Stand.
   ========================================================================= */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';

const require = createRequire(import.meta.url);
const Fx = require('../../../quant/engines/fx/index.js');

export const DATA_BRANCH_REF = 'refs/remotes/origin/data/live';
export const FX_DIR = 'quant/data/market/fx/ecb';

/** Holt den Datenzweig flach als DATA_BRANCH_REF (nur Baum, Dateien bei Bedarf). Für Werkzeuge außerhalb der Läufe. */
export function fetchDataBranch(root) {
  try {
    const branch = JSON.parse(readFileSync(join(root, 'core/registry/data-branch.json'), 'utf8')).branch;
    execFileSync('git', ['fetch', '--quiet', '--depth=1', '--filter=blob:none', 'origin', `refs/heads/${branch}:${DATA_BRANCH_REF}`], { cwd: root, stdio: 'ignore', timeout: 60000 });
    return true;
  } catch { return false; }
}
function branchFile(root, ref, path) {
  try { return execFileSync('git', ['show', `${ref}:${path}`], { cwd: root, encoding: 'utf8', maxBuffer: 256 << 20, stdio: ['ignore', 'pipe', 'ignore'] }); } catch { return null; }
}
function hasRef(root, ref) {
  try { execFileSync('git', ['rev-parse', '--verify', '-q', ref + '^{commit}'], { cwd: root, stdio: 'ignore' }); return true; } catch { return false; }
}
const parse = (text) => { try { return text ? JSON.parse(text) : null; } catch { return null; } };
const stand = (d) => (d && (d.last || d.asOf || (Array.isArray(d.points) && d.points.length ? d.points.at(-1)[0] : null))) || '';

/** FX-Layer über die EZB-Reihen (regionSeries(points, currency, 'EUROPE')) oder null ohne EZB-Index; layer.fxStand nennt
 *  Quelle und Stand. ref: false = nur Arbeitsbaum. */
export function ecbEuroLayer(root, { ref = DATA_BRANCH_REF } = {}) {
  const useRef = ref && hasRef(root, ref);
  const read = (name) => {
    const local = parse((() => { try { return readFileSync(join(root, FX_DIR, name), 'utf8'); } catch { return null; } })());
    const branch = useRef ? parse(branchFile(root, ref, `${FX_DIR}/${name}`)) : null;
    return branch && stand(branch) >= stand(local) ? { doc: branch, from: 'data/live' } : { doc: local, from: 'main' };
  };
  const idx = read('index.json'), index = idx.doc;
  if (!index) return null;
  const store = Fx.Rates.createStore();
  let last = '', from = idx.from;
  for (const pair of index.pairs || []) {
    if (pair.base !== 'EUR' || !pair.file) continue;
    const { doc: d, from: f } = read(pair.file);
    if (d && Array.isArray(d.points) && d.points.length) {
      store.ingest('EUR', pair.quote, d.points, Fx.Providers.ingestMeta(d.source || 'ecb', { frequency: d.frequency || 'DAILY' }));
      if (d.points.at(-1)[0] > last) last = d.points.at(-1)[0];
      if (f !== from) from = 'gemischt';
    } /* Paar ohne lesbare Reihe: Aktien dieser Währung bleiben in der Börsenwährung */
  }
  const layer = Fx.Contract.createLayer({ store, storage: null });
  layer.fxStand = { quelle: from, asOf: last || null };
  return layer;
}
