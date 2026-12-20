// EZB-Kurse für die Europa-Zeilen aus derselben Quelle wie die Aktienseite (Owner 20.12.2026): Datenart fxReference im
// Datenzweig (core/registry/data-branch.json). products/screener/producer/build-europe.mjs#fxLayer nimmt je Datei die Fassung
// des Zweigs (DATA_BRANCH_REF), wenn sie nicht älter ist als der Arbeitsbaum. Temporäres Git-Verzeichnis, kein Netz.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync } from 'node:child_process';
import { fxLayer, DATA_BRANCH_REF, FX_DIR } from '../../products/screener/producer/build-europe.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const git = (cwd, ...a) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...a], { cwd, stdio: 'pipe' }).toString().trim();
/* Pfad im Temp-Verzeichnis (geschrieben, nicht aus der Produktion gelesen). */
const FX = FX_DIR;
const serie = (last, rate) => ({ schema: 'vu-fx-series-1', base: 'EUR', quote: 'CHF', source: 'ecb', frequency: 'DAILY', last, points: [['2026-11-05', 0.93], ['2026-11-06', 0.9143], ...(last > '2026-11-06' ? [[last, rate]] : [])] });
const index = (asOf) => ({ schema: 'vu-fx-series-index-1.0.0', source: 'ecb', asOf, pairs: [{ base: 'EUR', quote: 'CHF', file: 'EURCHF.json', last: asOf }] });
function anlegen(dir, last) {
  mkdirSync(join(dir, FX), { recursive: true });
  writeFileSync(join(dir, FX, 'index.json'), JSON.stringify(index(last)));
  writeFileSync(join(dir, FX, 'EURCHF.json'), JSON.stringify(serie(last, 0.9293)));
}

test('FX-Quelle: Datenzweig vor eingefrorener main-Kopie, nie ein älterer Zweig; ohne Ref der Arbeitsbaum', () => {
  const dir = mkdtempSync(join(tmpdir(), 'vu-fx-src-'));
  try {
    git(dir, 'init', '-q');
    anlegen(dir, '2026-12-18'); git(dir, 'add', '-A'); git(dir, 'commit', '-qm', 'zweig');
    git(dir, 'update-ref', DATA_BRANCH_REF, 'HEAD');
    anlegen(dir, '2026-11-06'); git(dir, 'commit', '-qam', 'main');
    const pts = [['2026-12-18', 85.09]];
    const alt = fxLayer(dir, { ref: false });
    assert.deepEqual(alt.fxStand, { quelle: 'main', asOf: '2026-11-06' });
    assert.equal(alt.regionSeries(pts, 'CHF', 'EUROPE').available, false, 'eingefrorene Kopie: kein Kurs für den 18.12.');
    const neu = fxLayer(dir);
    assert.deepEqual(neu.fxStand, { quelle: 'data/live', asOf: '2026-12-18' });
    const eur = neu.regionSeries(pts, 'CHF', 'EUROPE');
    assert.equal(eur.available, true); assert.equal(eur.displayCurrency, 'EUR');
    assert.ok(Math.abs(eur.points[0][1] - 85.09 / 0.9293) < 1e-9);
    /* Zweig älter als der Arbeitsbaum (Lauf hat schon gesät): Arbeitsbaum gilt. */
    git(dir, 'update-ref', DATA_BRANCH_REF, 'HEAD');
    anlegen(dir, '2026-12-18');
    assert.deepEqual(fxLayer(dir).fxStand, { quelle: 'main', asOf: '2026-12-18' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('FX-Quelle: Datenart fxReference liegt im Datenzweig unter demselben Pfad, den fxLayer liest', () => {
  const reg = JSON.parse(readFileSync(join(ROOT, 'core/registry/data-branch.json'), 'utf8'));
  const fx = reg.domains.find((d) => d.id === 'fxReference');
  assert.equal(fx.phase, 'BRANCH_ONLY');
  assert.ok(fx.prefixes.includes(FX + '/'));
  assert.equal(DATA_BRANCH_REF, 'refs/remotes/origin/' + reg.branch);
});
