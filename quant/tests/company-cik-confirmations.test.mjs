/* Belegte Firmennummern (quant/config/company-cik-confirmations.json): Titel,
   deren Boerse in der SEC-Liste anders heisst als im Stamm, bekommen nur mit
   Beleg derselben CIK ihren SEC-Namen und damit ihre Geschaeftszahlen.
   Anlass 02.01.2027: AIM ImmunoTech hiess "AEROSONIC CORP", Coherent und
   Fifth Third hatten keine Geschaeftszahlen. */
import "../../scripts/quant/lib/frozen-data.mjs";
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { FILE, indexCikConfirmations, withCikConfirmations } from "../../scripts/market/lib/company-cik-confirmations.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const CN = await import("../../scripts/market/build-company-names.mjs");
const doc = () => JSON.parse(readFileSync(join(root, FILE), "utf8"));
const FIELDS = ["cik", "name", "ticker", "exchange"];

test("CC1 · committetes Register ist gueltig und deckt die 27 Titel", () => {
  const map = indexCikConfirmations(doc());
  assert.equal(map.size, doc().records.length);
  assert.equal(map.get("ref_AIM"), "0000946644");
  assert.equal(map.get("ref_COHR"), "0000820318");
});

test("CC2 · Formfehler brechen ab: fremde CIK im Beleg, doppelt, falsche securityId, kein SEC-Beleg", () => {
  const kaputt = [
    (d) => { d.records[0].cik = "0000000009"; },
    (d) => { d.records.push({ ...d.records[0] }); },
    (d) => { d.records[0].securityId = "ref_FALSCH"; },
    (d) => { d.records[0].evidence.url = "https://example.com/a"; },
    (d) => { d.schemaVersion = "x"; }
  ];
  for (const f of kaputt) {
    const d = doc(); f(d);
    assert.throws(() => indexCikConfirmations(d), /CIK_CONFIRMATIONS_INVALID/);
  }
});

test("CC3 · Zusammen mit dem Doppelzeilen-Register; Widerspruch bricht ab, ohne Datei unveraendert", async () => {
  const belegt = await CN.registerCiks(root);
  const map = withCikConfirmations(belegt, root);
  assert.equal(map.size, belegt.size + doc().records.length);
  assert.throws(() => withCikConfirmations(new Map([["ref_AIM", "0000000009"]]), root), /widerspricht/);
  const leer = mkdtempSync(join(tmpdir(), "vu-cc-"));
  try { assert.deepEqual([...withCikConfirmations(belegt, leer)], [...belegt]); }
  finally { rmSync(leer, { recursive: true, force: true }); }
});

test("CC4 · Der Lauf nutzt das Register: AIM heisst AIM ImmunoTech und traegt seine CIK, ein fremder Eintrag nicht", async () => {
  const dir = mkdtempSync(join(tmpdir(), "vu-cc-"));
  const lauf = async (data) => {
    const secFile = join(dir, "sec.json");
    writeFileSync(secFile, JSON.stringify({ fields: FIELDS, data }));
    const { out } = await CN.buildCompanyNames({ root, secFile, dryRun: true });
    return (t) => out.rows.find((r) => r.ticker === t && r.inProductUniverse);
  };
  try {
    const richtig = await lauf([[946644, "AIM ImmunoTech Inc.", "AIM", "NYSE"], [820318, "COHERENT CORP.", "COHR", "NYSE"]]);
    assert.equal(richtig("AIM").companyName, "AIM ImmunoTech Inc.");
    assert.equal(richtig("AIM").cik, "0000946644");
    assert.equal(richtig("COHR").cik, "0000820318");
    /* Ticker neu vergeben: andere CIK, der Registereintrag wirkt nicht. */
    const fremd = await lauf([[9, "Andere Firma Corp", "AIM", "NYSE"]]);
    assert.notEqual(fremd("AIM").cik, "0000000009");
    assert.notEqual(fremd("AIM").companyName, "Andere Firma Corp");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
