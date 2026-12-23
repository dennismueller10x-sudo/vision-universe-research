// Entpackt das eingefrorene Buendel (README.md) in eine Wegwerf-Wurzel unter tmpdir.
// Rueckgabe: { dir: <tmp>/discover/data/europe, root: <tmp>, meta, cleanup }. Code und Regeln kommen aus dem Repository
// (loadBaseline(ROOT, dir) liest dort nur core/rights); die Datendateien kommen nur aus dem Buendel.
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { brotliDecompressSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";

const BUNDLE = new URL("./publication.json.br", import.meta.url);

export function mountEuropeBeforeParisMigration() {
  const { meta, files } = JSON.parse(brotliDecompressSync(readFileSync(BUNDLE)).toString("utf8"));
  const root = mkdtempSync(join(tmpdir(), "vu-eu-paris-fixture-"));
  for (const [rel, text] of Object.entries(files)) { const p = join(root, rel); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); }
  return { root, dir: join(root, meta.source), meta, cleanup: () => rmSync(root, { recursive: true, force: true }) };
}
