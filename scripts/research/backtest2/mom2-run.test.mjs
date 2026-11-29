/* Forschungsplan 29.11.2026: Lauf der Urteilszellen (scripts/research/backtest2/mom2-run.mjs). Spielzeugdaten (TI-1).
   - Der Rauchtest gibt keine Rendite-, Sharpe- oder Ueberschusszahlen aus.
   - Der Final-Modus verweigert ohne Protokoll.
   - French-Faktoren werden je Monat gelesen; Urteilsstufen nach §4g. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allocate, setSecurity, finalize } from './market.mjs';
import { study, diagnostics, frenchFactors, verdict, CELLS } from './mom2-run.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
function calendar(T, start) { const out = []; let d = new Date(start + 'T00:00:00Z'); while (out.length < T) { const w = d.getUTCDay(); if (w && w < 6) out.push(d.toISOString().slice(0, 10)); d = new Date(d.getTime() + 864e5); } return out; }
let seed = 11; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };

function toyMarket(S = 80, T = 1400) {
  const m = allocate(calendar(T, '2007-01-02'), Array.from({ length: S }, (_, s) => 'ref_S' + s));
  for (let s = 0; s < S; s++) {
    const c = new Float64Array(T); c[0] = 20 + s; for (let t = 1; t < T; t++) c[t] = c[t - 1] * (1 + 0.0003 * (s % 7 - 3) + rnd() * 0.02);
    setSecurity(m, s, { o: c, h: c, l: c, c, rc: c, v: new Float64Array(T).fill(1e6 + s * 1e4) });
  }
  return finalize(m, Float64Array.from({ length: T }, (_, t) => 100 + t * 0.01));
}
function factorsFor(m) { const f = new Map(); for (const d of m.dates) { const k = d.slice(0, 7); if (!f.has(k)) f.set(k, { mkt: rnd() * 0.08, smb: rnd() * 0.04, hml: rnd() * 0.04, rf: 0.001 }); } return f; }

test('Rauchtest-Diagnose enthaelt keine Rendite-, Sharpe- oder Ueberschusszahlen', () => {
  const m = toyMarket(), st = study(m, { bundleOf: () => null, factors: factorsFor(m), wantReturns: false });
  assert.ok(st.months.length > 24);
  const dg = diagnostics(st, m, new Set(['ref_S1']));
  const text = JSON.stringify(dg);
  for (const verboten of ['top"', 'excess', 'sharpe', 'Mean', 'cagr', 'return']) assert.ok(!text.toLowerCase().includes(verboten.toLowerCase()), 'Diagnose verraet ' + verboten);
  const y = Object.values(dg)[0];
  assert.ok(y.universe > 0 && 'laterDelistedShare' in y && 'resmom12_1' in y.cells);
});

test('Final-Modus ohne Protokoll: Abbruch vor jedem Laden', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mom2-'));
  const r = spawnSync(process.execPath, [path.join(HERE, 'mom2-run.mjs'), '--mode', 'final', '--work-dir', dir, '--fundamentals', dir, '--french-zip', dir, '--out', dir], { encoding: 'utf8' });
  fs.rmSync(dir, { recursive: true, force: true });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /FINAL_WITHOUT_PROTOCOL/);
});

test('French-Faktoren je Monat in Dezimal', () => {
  const csv = 'Header\n,Mkt-RF,SMB,HML,RF\n201001,  -3.36,   0.38,   0.31,   0.00\n201002,   3.40,   1.18,   3.19,   0.00\n\n Annual Factors\n';
  const data = Buffer.from(csv, 'latin1'), name = Buffer.from('F.CSV');
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(0, 8); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26); h.writeUInt16LE(0, 28);
  const f = frenchFactors(Buffer.concat([h, name, data]));
  assert.deepEqual(f.get('2010-01'), { mkt: -0.0336, smb: 0.0038, hml: 0.0031, rf: 0 });
  assert.equal(f.size, 2);
  assert.ok(zlib);
});

test('Urteilsstufen nach §4g', () => {
  const proto = { alpha: 0.05, alphaEw: 0.10, minDsr: 0.95, alphaHint: 0.10 };
  const gut = { holmP: 0.01, pRaw: 0.004, holdoutMean: 0.002, fullMean: 0.003, pEw: 0.05, ewMean: 0.001, dsr: 0.97, stressMean: 0.001, recoverySignsPositive: true };
  assert.equal(verdict(gut, proto), 'KANDIDAT_VORWAERTSBESTAETIGUNG');
  assert.equal(verdict({ ...gut, dsr: 0.5, holmP: 0.2, pRaw: 0.08 }, proto), 'HINWEIS');
  assert.equal(verdict({ ...gut, holdoutMean: -0.001 }, proto), 'NICHT_NACHGEWIESEN');
  assert.deepEqual(CELLS, ['resmom12_1', 'conservative', 'fip12_1']);
});
