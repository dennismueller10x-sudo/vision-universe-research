import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import { autoExpansion, QUELLE } from "../../scripts/market/record-auto-expansion.mjs";

/* Steuerung 01.01.2027: die Dauerregel legt ihre Freigabe selbst ab (EIGQ war ein echter Zugang ohne Freigabe). */
const uni = (...ids) => ({ actualSize: ids.length, securities: ids.map((id) => ({ securityId: id, ticker: id.slice(4) })) });
const base = { prevSha256: "x", run: "7", today: "2027-01-02", now: "2027-01-02T06:21:00Z" };

test("RA1 nur Zugaenge der Dauerregel, die nach der Eignung im Produkt stehen", () => {
  const d = autoExpansion({ ...base, expansion: { auto: { added: ["ref_EIGQ", "ref_FLEXV", "ref_OLD"] } },
    prevUniverse: uni("ref_OLD", "ref_GONE"), nextUniverse: uni("ref_OLD", "ref_EIGQ") });
  assert.deepEqual(d.membersAdded, ["ref_EIGQ"]);                 // FLEXV (When-issued) nicht im Produkt, OLD schon vorher
  assert.equal(d.quelle, QUELLE);
  assert.equal(d.id, "eligibility-expansion-auto-2027-01-02-7");
  assert.equal(d.generatedAt, base.now);
  assert.equal(d.productUniverseBefore, 2);
  assert.equal(d.productUniverseAfter, 2);
  assert.equal(d.evidence[0].ticker, "EIGQ");
});

test("RA2 kein Zugang ins Produkt, keine Freigabe", () => {
  assert.equal(autoExpansion({ ...base, expansion: { auto: { added: [] } }, prevUniverse: uni("ref_A"), nextUniverse: uni("ref_A") }), null);
  assert.equal(autoExpansion({ ...base, expansion: {}, prevUniverse: uni(), nextUniverse: uni("ref_A") }), null);
});

test("RA3 CLI schreibt nach --out-dir und ueberschreibt nie", () => {
  const d = mkdtempSync(join(tmpdir(), "ra-"));
  const f = (n, v) => { writeFileSync(join(d, n), JSON.stringify(v)); return join(d, n); };
  const args = ["scripts/market/record-auto-expansion.mjs", "--expansion", f("e.json", { auto: { added: ["ref_B"] } }),
    "--prev-eligibility", f("el.json", { decisions: [] }), "--prev-universe", f("p.json", uni("ref_A")),
    "--next-universe", f("n.json", uni("ref_A", "ref_B")), "--run", "9", "--today", "2027-01-02",
    "--now", "2027-01-02T06:21:00Z", "--out-dir", d];
  execFileSync(process.execPath, args);
  const doc = JSON.parse(readFileSync(join(d, "eligibility-expansion-auto-2027-01-02-9.json"), "utf8"));
  assert.deepEqual(doc.membersAdded, ["ref_B"]);
  assert.throws(() => execFileSync(process.execPath, args, { stdio: "pipe" }));
  assert.equal(readdirSync(d).filter((n) => n.startsWith("eligibility-expansion-auto-")).length, 1);
});
