/* Core · Verfuegbarkeits-Manifest des Aktien-Navigators (scripts/core/stock-availability.mjs, VU3 Stufe 2.1). */
import "../../scripts/quant/lib/frozen-data.mjs"; /* eingefrorener Datenstand (scripts/quant/lib/frozen-data.mjs, 22.11.2026) */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { writeAvailability, buildShards, collectEvidence, AVAILABILITY_DIR, SHARD_BUDGET } from "../../scripts/core/stock-availability.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SC = require(join(ROOT, "core", "stock-context.js"));

test("Bestand · Manifest aus den veroeffentlichten Artefakten, nur in --out, im Budget", () => {
  const out = mkdtempSync(join(tmpdir(), "vu-avail-"));
  try {
    const r = writeAvailability({ root: ROOT, out });
    assert.deepEqual(r.skipped, {});
    assert.ok(r.counts.discover.US > 1000 && r.counts.discover.EUROPE > 100 && r.counts.quant.US > 1000 && r.counts.supertrader.US > 100 && r.counts.fundamental.US > 1000, JSON.stringify(r.counts));
    const files = readdirSync(out);
    assert.equal(files.length, r.shards);
    for (const f of files) assert.ok(readFileSync(join(out, f)).length <= SHARD_BUDGET, f);
    const state = (ctx) => {
      const doc = JSON.parse(readFileSync(join(out, SC.availabilityShard(ctx) + ".json"), "utf8"));
      assert.equal(doc.shard, SC.availabilityShard(ctx));
      return Object.fromEntries(SC.availability(ctx, doc).map((m) => [m.product, m.state]));
    };
    const nvda = state(SC.fromUs("NVDA"));
    assert.equal(nvda.discover, "available");
    assert.equal(nvda.quant, "available");
    assert.equal(nvda.fundamental, "available");
    /* Fundamental nur mit SEC-Zahlen in der Discover-Datei. Das Beispiel kommt aus den Daten (frueher fest ACU;
       seit dem SEC-Lauf vom 08.11.2026 hat ACU Fundamentaldaten): ein Titel mit Discover-Seite ohne Fundamentaldaten. */
    const ev = collectEvidence(ROOT).evidence, fu = new Set(ev.fundamental.US);
    const ohneFu = ev.discover.US.find((t) => !fu.has(t));
    assert.ok(ohneFu, "kein Titel mit Seite und ohne Fundamentaldaten");
    const acu = state(SC.fromUs(ohneFu));
    assert.deepEqual([acu.discover, acu.fundamental], ["available", "unavailable"], ohneFu);
    const sapDe = state(SC.parse("/discover/#/s/EUROPE/ref_SAP_DE_XETR").ctx);
    assert.equal(sapDe.discover, "available");
    /* Quant Europa (Momentum und Risiko): nur bewertete Titel (eligible) gelten als verfuegbar; Supertrader nie (nur Schattenlauf). */
    const qe = JSON.parse(readFileSync(join(ROOT, "quant/data/product/europe-quant-v1.json"), "utf8"));
    const sapRow = qe.rows.find((x) => x.securityId === "ref_SAP_DE_XETR");
    assert.equal(sapDe.quant, sapRow && sapRow.eligible === true ? "available" : "unavailable");
    assert.equal(sapDe.supertrader, "unavailable");
    assert.equal(r.counts.quant.EUROPE, qe.rows.filter((x) => x.eligible === true).length);
    const notEligible = qe.rows.find((x) => x.eligible !== true);
    if (notEligible) assert.equal(state(SC.fromEurope({ securityId: notEligible.securityId })).quant, "unavailable", notEligible.securityId);
    /* Supertrader nur mit Seite UND Daten. Das Beispiel kommt aus den Daten selbst (frueher fest AAL;
       seit dem frischen Kandidatenlauf 04.11.2026 hat AAL Daten): ein Titel mit Discover-Seite ohne Supertrader-Daten. */
    const { evidence } = collectEvidence(ROOT);
    const st = new Set(evidence.supertrader.US);
    const ohne = evidence.discover.US.find((t) => !st.has(t));
    assert.ok(ohne, "kein Titel mit Seite und ohne Supertrader-Daten");
    assert.equal(state(SC.fromUs(ohne)).discover, "available");
    assert.equal(state(SC.fromUs(ohne)).supertrader, "unavailable");
    assert.equal(state(SC.fromUs(evidence.supertrader.US[0])).supertrader, "available");
    /* Die Seite der 13 Methoden liest sf-candidates/ticker: ein Kuerzel mit Eintrag dort und Seite ist belegt (Klickentwurf 17.11.2026). */
    const sfDir = join(ROOT, "supertrader/data/sf-candidates/ticker");
    if (existsSync(sfDir)) {
      const sf = readdirSync(sfDir).filter((f) => f.endsWith(".json")).flatMap((f) => JSON.parse(readFileSync(join(sfDir, f), "utf8")).views || []).map((v) => v.ticker)
        .find((t) => existsSync(join(ROOT, "supertrader/stock", t, "index.html")) && !existsSync(join(ROOT, "supertrader/data/stock", t + ".json")));
      if (sf) assert.equal(state(SC.fromUs(sf)).supertrader, "available", sf);
    }
    /* Ein Name je Aktie (VU3-Finalisierung): der Anzeigename des Security-Masters steht im Ausschnitt. */
    const master = JSON.parse(readFileSync(join(ROOT, "quant/data/market/security-master/company-names.json"), "utf8")).rows.find((x) => x.ticker === "PLTR");
    const pl = JSON.parse(readFileSync(join(out, SC.availabilityShard(SC.fromUs("PLTR")) + ".json"), "utf8"));
    assert.equal(pl.names.PLTR, master.displayName);
    assert.ok(r.named > 5000, "zu wenige Namen: " + r.named);
  } finally { rmSync(out, { recursive: true, force: true }); }
});

test("Regel · belegtes Modul mit leerer Liste ist 'unavailable', fehlende Quelle bleibt 'unknown'", () => {
  const shards = buildShards({ discover: { US: ["NVDA"] }, quant: { US: ["AAPL"] } });
  const nv = shards.NV;
  assert.deepEqual(nv.modules.quant.US, []);
  const st = Object.fromEntries(SC.availability(SC.fromUs("NVDA"), nv).map((m) => [m.product, m.state]));
  assert.equal(st.discover, "available");
  assert.equal(st.quant, "unavailable");
  assert.equal(st.supertrader, "unknown", "keine Quelle -> kein Urteil");
  assert.equal(shards.ZZ, undefined);
});

test("Release · build-release.mjs schreibt das Manifest nur in die Auslieferung und faellt neutral aus", () => {
  const src = readFileSync(join(ROOT, "scripts", "vu2", "build-release.mjs"), "utf8");
  assert.match(src, /writeAvailability\(\{root,out:resolve\(output,AVAILABILITY_DIR\)\}\)/);
  assert.match(src, /STOCK_AVAILABILITY_SKIPPED/);
  assert.equal(AVAILABILITY_DIR, SC.availabilityUrl(SC.fromUs("NVDA")).slice(1, -"NV.json".length));
});
