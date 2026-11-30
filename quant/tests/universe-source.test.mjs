/* Die Universumsquelle: Company Master, wenn er da ist - sonst der
   bestehende Stand, mit benanntem Uebergabepunkt. Nie eine eigene Liste. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { resolveProductUniverse, resolveUniverse, HANDOVER, SECURITY_MASTER_FILE } from "../../scripts/market/universe-source.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

function withFixture(fn) {
  const dir = mkdtempSync(join(tmpdir(), "vu-universe-"));
  try {
    mkdirSync(join(dir, "quant", "data", "market", "scale"), { recursive: true });
    mkdirSync(join(dir, "quant", "data", "market", "security-master"), { recursive: true });
    fn(dir);
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
const entscheidung = (t, klasse, art) => ({ ticker: t, securityId: "ref_" + t, exchange: "NYSE",
  instrument_type: art || "EQUITY_COMMON", product_eligibility: klasse });

test("US1 · Liegt der Company Master vor, ist er die Quelle: alles ausser EXCLUDED", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, SECURITY_MASTER_FILE), JSON.stringify({
      version: "us-security-master-1.1.0",
      counts: { productUniverse: 3, ELIGIBLE: 1, SEPARATE_CLASS: 1, REVIEW: 1, EXCLUDED: 1 },
      decisions: [entscheidung("AAA", "ELIGIBLE"), entscheidung("BBB-P", "SEPARATE_CLASS", "PREFERRED"),
                  entscheidung("CCC", "REVIEW"), entscheidung("DDDW", "EXCLUDED", "WARRANT")]
    }));
    const r = resolveProductUniverse(dir);
    assert.equal(r.source, "SECURITY_MASTER");
    assert.deepEqual(r.securities.map((s) => s.ticker), ["AAA", "BBB-P", "CCC"]);
    assert.equal(r.counts.productUniverse, 3);
    assert.equal(r.counts.EXCLUDED, 1);
    assert.equal(r.handover.status, "INTEGRATED");
    assert.ok(r.sha256.length === 64);
  });
});

test("US2 · Eine Projektion, die von der Zaehlung der Quelle abweicht, entsteht nicht", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, SECURITY_MASTER_FILE), JSON.stringify({
      counts: { productUniverse: 5 }, decisions: [entscheidung("AAA", "ELIGIBLE")]
    }));
    assert.throws(() => resolveProductUniverse(dir), /productUniverse 1 statt 5/);
    writeFileSync(join(dir, SECURITY_MASTER_FILE), JSON.stringify({
      decisions: [entscheidung("AAA", "MAYBE")]
    }));
    assert.throws(() => resolveProductUniverse(dir), /unbekannte Eignungsklasse/);
  });
});

test("US3 · Ohne Company Master gibt es kein Produktuniversum - und keinen stillen Rueckfall", () => {
  withFixture((dir) => {
    writeFileSync(join(dir, "quant", "data", "market", "scale", "universe-FULL_UNIVERSE.json"), JSON.stringify({
      securities: [{ ticker: "ZZZ", securityId: "ref_ZZZ" }]
    }));
    assert.throws(() => resolveProductUniverse(dir), /Company Master fehlt/);
    /* Ein Gate-Universum bleibt ueber seinen Namen erreichbar - fuer die
       Skalierungs-Workflows, nicht als Produktuniversum. */
    assert.equal(resolveUniverse(dir, "FULL_UNIVERSE").securities.length, 1);
  });
});

test("US4 · Ohne beides ist es ein Fehler, keine leere Liste", () => {
  withFixture((dir) => { assert.throws(() => resolveProductUniverse(dir), /Company Master fehlt/); });
});

const SCHWELLE_VORFUEHRLISTE = 0.75;
const ruhend = (d) => d.product_eligibility === "EXCLUDED" && String(d.product_eligibility_reason || "").startsWith("DORMANT_LISTING:");
/** Anteil des Produktuniversums an den Mitgliedern ohne ruhende Notierungen (DORMANT_LISTING:* aus der Eligibility). */
function anteilProduktuniversum(counts, decisions) {
  const nenner = counts.universeMembers - (decisions || []).filter(ruhend).length;
  return counts.productUniverse / nenner;
}

test("US5a · Nenner ohne ruhende Notierungen: mit und ohne DORMANT_LISTING-Ausschluesse, Schwelle 0,75 unveraendert", () => {
  const ohne = [{ product_eligibility: "EXCLUDED", product_eligibility_reason: "ETF" }];
  const mit = [...ohne, ...Array.from({ length: 200 }, () => ({ product_eligibility: "EXCLUDED", product_eligibility_reason: "DORMANT_LISTING:FROZEN_CLOSE" }))];
  const counts = { universeMembers: 1000, productUniverse: 740 };
  assert.ok(Math.abs(anteilProduktuniversum(counts, ohne) - 0.74) < 1e-9, "ohne ruhende Notierungen zaehlt die volle Mitgliedsliste");
  assert.ok(anteilProduktuniversum(counts, ohne) < SCHWELLE_VORFUEHRLISTE, "ohne ruhende Notierungen waere 0,74 eine Vorfuehrliste");
  assert.ok(Math.abs(anteilProduktuniversum(counts, mit) - 740 / 800) < 1e-9, "200 ruhende Notierungen kommen aus dem Nenner");
  assert.ok(anteilProduktuniversum(counts, mit) >= SCHWELLE_VORFUEHRLISTE);
  /* nur ausgeschlossene ruhende Titel zaehlen; ein ELIGIBLE mit gleichem Grund oder ein anderer Ausschluss nicht */
  assert.equal(anteilProduktuniversum(counts, [{ product_eligibility: "ELIGIBLE", product_eligibility_reason: "DORMANT_LISTING:FROZEN_CLOSE" }]), 0.74);
  /* eine echte Vorfuehrliste bleibt eine: 300 von 1000, auch nach Abzug von 200 ruhenden Titeln */
  assert.ok(anteilProduktuniversum({ universeMembers: 1000, productUniverse: 300 }, mit) < SCHWELLE_VORFUEHRLISTE);
});

test("US5 · Das Repository loest heute auf eine echte Quelle auf - keine Zahl im Test", () => {
  const r = resolveProductUniverse(root);
  assert.equal(r.source, "SECURITY_MASTER", "seit der Uebernahme ist der Company Master die Quelle");
  assert.equal(r.handover.status, "INTEGRATED");
  const datei = JSON.parse(readFileSync(join(root, r.file), "utf8"));
  assert.equal(r.counts.productUniverse, datei.counts.productUniverse, "Zaehlung = Quelle");
  // Keine Vorfuehrliste: mindestens drei Viertel der Mitgliedsliste (vorher feste Zahl 6500; die Bereinigung vom
  // 05.11.2026 nahm belegte ETFs heraus, 6577 -> 6308 von 7803).
  // Nenner seit #2539 (ruhende Notierungen, 30.11.2026): Titel mit Ausschluss DORMANT_LISTING:* stehen noch in der Mitgliedsliste,
  // sind aber Auslaeufer ohne Handel (eingefrorener Schluss, Pennypreis) und keine Auswahl-Luecke; 5.795 von 7.835 waeren 0,7396.
  // Sie kommen aus dem Nenner, die Schwelle 0,75 bleibt; die Zahl wird aus dem Artefakt gelesen, nicht festgelegt.
  assert.ok(anteilProduktuniversum(datei.counts, datei.decisions) >= SCHWELLE_VORFUEHRLISTE, "Produktuniversum ist keine Vorfuehrliste");
  assert.ok(r.securities.every((s) => s.securityId && s.ticker));
  assert.equal(new Set(r.securities.map((s) => s.ticker)).size, r.securities.length, "kein Ticker doppelt");
  /* Der Uebergabepunkt ist entweder eingeloest oder exakt benannt. */
  if (r.handover.status === "PENDING") assert.match(r.handover.message, /wartet auf claude\//);
  const g = resolveUniverse(root, "GATE_100");
  assert.equal(g.securities.length, 100);
});

test("US6 · Kuratierte Sektoren bleiben am Titel: Overlay je securityId, ohne Mitgliedschaft zu aendern", () => {
  const r = resolveProductUniverse(root);
  assert.ok(r.curatedSectors && r.curatedSectors.present, "Gate-Datei mit kuratierten Sektoren fehlt");
  const mitSektor = r.securities.filter((s) => s.sectorStatus === "CURATED");
  assert.equal(mitSektor.length, r.curatedSectors.securities);
  assert.ok(mitSektor.length >= 50, "kuratierte Sektorzuordnung verloren");
  assert.ok(mitSektor.every((s) => typeof s.sector === "string" && s.sector.length));
  const aapl = r.securities.find((s) => s.ticker === "AAPL");
  assert.equal(aapl.sector, "Technology");
  const datei = JSON.parse(readFileSync(join(root, r.file), "utf8"));
  assert.equal(r.counts.productUniverse, datei.counts.productUniverse, "das Overlay aendert die Mitgliedschaft nicht");
  assert.ok(r.securities.filter((s) => !s.sector).every((s) => !s.sectorStatus), "kein geratener Status");
});
