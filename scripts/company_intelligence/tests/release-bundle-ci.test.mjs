import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { bundleDiscover, KEEP_SEPARATE } from '../../mobile/bundle-discover.mjs';
import { stageProduction } from '../production-release.mjs';

// 07.11.2026: Seit E5 steckte rollout.js im Discover-Buendel. stageProduction schreibt aber nur
// die Einzeldatei um (Generation bzw. Kill-Switch) - die Seite lief mit veralteter erwarteter
// Generation ("derzeit nicht verfuegbar", Gate fail-closed) bzw. trotz geschlossenem Gate weiter.
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
// 13.12.2026: Company Intelligence steht nur noch in der Aktienanalyse (/aktie/#/<T>/analyse).
// Discover traegt keine CI-Module mehr; die Aktienseite liest rollout.js als eigenes Skript.
const CI_MODULES = ['company-intelligence/config/rollout.js', 'company-intelligence/api/contract.js', 'company-intelligence/ui/stock-section.js'];

function release() {
  const out = mkdtempSync(join(tmpdir(), 'ci-release-bundle-'));
  for (const p of ['discover/index.html', 'discover/ui/detail.js', 'company-intelligence/config/rollout.js', 'company-intelligence/api/contract.js']) {
    mkdirSync(dirname(join(out, p)), { recursive: true });
    copyFileSync(join(ROOT, p), join(out, p));
  }
  // Die Aktienseite wie sie die CI-Module einbindet (Aktien-index): eigene Skripte, ohne Versionsanhang.
  mkdirSync(join(out, 'aktie'), { recursive: true });
  writeFileSync(join(out, 'aktie', 'index.html'), '<script src="/company-intelligence/api/contract.js"></script>\n<script src="/company-intelligence/config/rollout.js"></script>\n');
  return out;
}

test('RB-1 · Discover buendelt und laedt keine Company-Intelligence-Module mehr; detail.js bleibt eigenes Skript', async () => {
  const out = release();
  try {
    const chunks = await bundleDiscover({ root: ROOT, output: out });
    assert.ok(chunks.length > 0, 'es entstehen weiterhin Buendel');
    for (const c of chunks) for (const p of [...CI_MODULES, 'discover/ui/detail.js']) assert.ok(!c.inputs.includes(p), c.path + ' enthaelt ' + p);
    const html = readFileSync(join(out, 'discover/index.html'), 'utf8');
    for (const p of CI_MODULES) assert.ok(!html.includes('/' + p), p + ' steht nicht mehr in Discover');
    assert.ok(KEEP_SEPARATE.test('/discover/ui/detail.js'));
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test('RB-2 · der Kill-Switch von stageProduction erreicht den Rollout der Aktienanalyse und stempelt das Tag', async () => {
  const out = release();
  try {
    await bundleDiscover({ root: ROOT, output: out });
    const result = await stageProduction(null, out, { enabled: false });
    assert.equal(result.status, 'PRODUCTION_GATE_CLOSED');
    assert.match(readFileSync(join(out, 'company-intelligence/config/rollout.js'), 'utf8'), /const config = \{stage:0,productionOff:true,/);
    assert.match(readFileSync(join(out, 'aktie', 'index.html'), 'utf8'), /<script src="\/company-intelligence\/config\/rollout\.js\?v=[a-f0-9]+"/);
  } finally { rmSync(out, { recursive: true, force: true }); }
});
