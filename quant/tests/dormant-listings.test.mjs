// Ruhende Notierungen verlassen das Produktuniversum (scripts/market/apply-dormant-listings.mjs, Owner 29.11.2026).
// Jede Regel ausgeloest und nicht ausgeloest, mit eigener Eingabe; keine Produktionsdaten.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { spawnSync } from "node:child_process";
import { judgeDormant, judgeDormantCarried, applyDormant, assertPlausibleShare, indexConfig, isDormantReason,
         REASON_PREFIX, MAX_SHARE, CONFIG_FILE } from "../../scripts/market/apply-dormant-listings.mjs";
import { evaluate } from "../../scripts/core/eligibility-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const require = createRequire(import.meta.url);
const Staleness = require(join(ROOT, "core", "listing-staleness.js"));
const DQ = require(join(ROOT, "core", "data-quality.js"));
const TODAY = "2026-11-28";

/** n Handelstage bis 2026-11-27, die letzten `flat` mit gleichem Schluss `close`, davor steigend. */
function points(n, flat, close = 5.38) {
  const out = [];
  let d = new Date("2026-11-27T00:00:00Z");
  while (out.length < n) { const w = d.getUTCDay(); if (w && w < 6) out.unshift(d.toISOString().slice(0, 10)); d = new Date(d.getTime() - 864e5); }
  return out.map((day, i) => [day, i >= n - flat ? close : Number((close + 1 + (n - flat - i) * 0.01).toFixed(4))]);
}
const series = (pts, over = {}) => ({ schemaVersion: "discover-series-1.1.0", status: "CALCULATED", source: "tiingo", provider: "tiingo", securityId: "ref_X", ticker: "X",
  dataMode: "real", priceSeriesType: "SPLIT_ADJUSTED", currency: "USD", grain: "daily", publishBasis: "TEST", asOf: pts[pts.length - 1][0], points: pts, ...over });
const decision = (over = {}) => ({ ticker: "X", securityId: "ref_X", exchange: "NASDAQ", instrument_type: "EQUITY_COMMON", active_status: "ACTIVE",
  product_eligibility: "ELIGIBLE", product_eligibility_reason: "CONFIRMED_COMMON_STOCK", evidence_source: "SECURITY_MASTER", review_flags: [], ...over });

test("Schwellen stehen an einer Stelle (core/listing-staleness.js) und DQ-PX-6 zaehlt mit derselben", () => {
  assert.equal(Staleness.DEFAULTS.dormantMinRun, 30);
  assert.equal(Staleness.DEFAULTS.dormantBelowClose, 0.10);
  assert.deepEqual(Staleness.DORMANT_REASONS, ["FROZEN_CLOSE", "PENNY_PRICE"]);
  /* dieselbe Zaehlung: was dormancy() als toten Titel fuehrt, steht in DQ-PX-6 in der Klasse "30+", sonst unter seiner Laenge */
  const idx = Staleness.masterIndex({ rows: [{ baseline_security_id: "ref_A", active_status: "ACTIVE", ticker: "A" }, { baseline_security_id: "ref_B", active_status: "ACTIVE", ticker: "B" }] });
  const r = DQ.staleTails([{ securityId: "ref_A", points: points(60, 30) }, { securityId: "ref_B", points: points(60, 29) }], idx, Staleness, "daily");
  assert.deepEqual(r.histogram, { "30+": 1, "29": 1 });
  assert.equal(Staleness.dormancy(points(60, 30)).reason, "FROZEN_CLOSE");
  assert.equal(Staleness.dormancy(points(60, 29)), null);
  const src = readFileSync(join(ROOT, "scripts/market/apply-dormant-listings.mjs"), "utf8").split("=========================================================================")[2];
  assert.doesNotMatch(src, />=\s*30\b|<\s*0[.,]10?\b/, "keine zweite Schwelle im Skript");
});

test("F1 toter Titel · 29 gleiche Schluesse bleiben, 30 gehen", () => {
  assert.equal(judgeDormant(decision(), series(points(120, 29)), TODAY), null);
  const j = judgeDormant(decision(), series(points(120, 30)), TODAY);
  assert.equal(j.next.product_eligibility, "EXCLUDED");
  assert.equal(j.next.product_eligibility_reason, "DORMANT_LISTING:FROZEN_CLOSE");
  assert.equal(j.rule, "DORMANT_LISTING:FROZEN_CLOSE");
  assert.deepEqual(j.next.review_flags, ["DORMANT_LISTING:FROZEN_CLOSE"]);
  assert.equal(j.next.evidence_source, "SECURITY_MASTER+DORMANT_LISTING");
  assert.equal(j.evidence.tailRun, 30); assert.equal(j.evidence.seriesTo, "2026-11-27"); assert.equal(j.evidence.previousEligibility, "ELIGIBLE");
  /* ganze Reihe eingefroren (ADEX: 270 von 270) */
  assert.equal(judgeDormant(decision(), series(points(270, 270)), TODAY).evidence.tailRun, 270);
  /* der Stamm spielt keine Rolle: auch INACTIVE-REVIEW und getrennte Klassen */
  for (const d of [decision({ product_eligibility: "REVIEW", active_status: "INACTIVE" }), decision({ product_eligibility: "SEPARATE_CLASS", instrument_type: "PREFERRED" })]) assert.ok(judgeDormant(d, series(points(120, 45)), TODAY));
  /* kurze Reihe (neu an der Boerse, 12 gleiche Schluesse) ist kein toter Titel */
  assert.equal(judgeDormant(decision(), series(points(12, 12)), TODAY), null);
});

test("F2 Pfennigwert · 0,0999 geht, 0,10 bleibt; zwischen 0,10 und 1 USD bleibt alles", () => {
  const mit = (c) => { const p = points(120, 1, c); return series(p); };
  const j = judgeDormant(decision(), mit(0.0999), TODAY);
  assert.equal(j.next.product_eligibility_reason, "DORMANT_LISTING:PENNY_PRICE");
  assert.equal(j.evidence.lastClose, 0.0999); assert.equal(j.evidence.belowClose, 0.10); assert.deepEqual(j.evidence.reasons, ["PENNY_PRICE"]);
  assert.equal(judgeDormant(decision(), mit(0.10), TODAY), null);
  for (const c of [0.1001, 0.5, 0.99, 1, 250]) assert.equal(judgeDormant(decision(), mit(c), TODAY), null, String(c));
  for (const c of [0.0001, 0.0099, 0.05]) assert.ok(judgeDormant(decision(), mit(c), TODAY), String(c));
  /* beides zugleich: der Endlauf nennt den Grund, der Beleg fuehrt beide */
  const beide = judgeDormant(decision(), series(points(120, 40, 0.02)), TODAY);
  assert.equal(beide.next.product_eligibility_reason, "DORMANT_LISTING:FROZEN_CLOSE");
  assert.deepEqual(beide.evidence.reasons, ["FROZEN_CLOSE", "PENNY_PRICE"]);
  /* Der Pfennigwert braucht einen Schluss, der den Vertrag der Reihe erfuellt (published-close.js, ADR-002): eine Reihe
     ohne Grundlage oder mit Stand in der Zukunft liefert keinen - dann zaehlt nur der Endlauf. */
  assert.equal(judgeDormant(decision(), series(points(120, 1, 0.05), { publishBasis: null }), TODAY), null);
  assert.equal(judgeDormant(decision(), mit(0.05), "2026-11-20"), null, "Stand nach dem Stichtag");
  assert.ok(judgeDormant(decision(), series(points(120, 30, 0.05), { publishBasis: null }), TODAY), "Endlauf gilt weiter");
});

test("Nicht beurteilt: schon ausgeschlossen, ohne Reihe, Wochenreihe, Ausnahme", () => {
  const tot = series(points(120, 60));
  assert.equal(judgeDormant(decision({ product_eligibility: "EXCLUDED" }), tot, TODAY), null);
  assert.equal(judgeDormant(decision(), null, TODAY), null);
  assert.equal(judgeDormant(decision(), { points: [] }, TODAY), null);
  assert.equal(judgeDormant(decision(), { ...tot, grain: "weekly" }, TODAY), null);
  assert.equal(judgeDormant(decision(), tot, TODAY, new Map([["ref_X", {}]])), null);
  assert.ok(judgeDormant(decision(), tot, TODAY, new Map([["ref_Y", {}]])));
});

test("Rueckkehr · mit Reihe entscheidet jeder Lauf neu; ohne Reihe traegt F3, bis eine Ausnahme oder eine Reihe kommt", () => {
  const prevDead = decision({ product_eligibility: "EXCLUDED", product_eligibility_reason: "DORMANT_LISTING:FROZEN_CLOSE" });
  const prevPenny = decision({ product_eligibility: "EXCLUDED", product_eligibility_reason: "DORMANT_LISTING:PENNY_PRICE" });
  const fresh = decision(); // build-us-eligibility rechnet jede Zeile neu: der Titel waere wieder ELIGIBLE
  const run = (prev, s, exempt = new Map()) => applyDormant([fresh], { series: new Map(s ? [["ref_X", s]] : []), previous: new Map([["ref_X", prev]]), today: TODAY, exempt });
  /* Handel wieder aufgenommen: ein neuer Schluss, Endlauf 1 -> zurueck im Produkt */
  const wieder = points(120, 40); wieder.push(["2026-11-28", 5.61]);
  let r = run(prevDead, series(wieder, { asOf: "2026-11-28" }));
  assert.equal(r.changes.length, 0); assert.equal(r.decisions[0].product_eligibility, "ELIGIBLE");
  /* Kurs wieder bei 0,10: zurueck; bei 0,0999 bleibt er draussen */
  r = run(prevPenny, series(points(120, 1, 0.10)));
  assert.equal(r.decisions[0].product_eligibility, "ELIGIBLE");
  r = run(prevPenny, series(points(120, 1, 0.0999)));
  assert.equal(r.decisions[0].product_eligibility_reason, "DORMANT_LISTING:PENNY_PRICE"); assert.equal(r.changes[0].rule, "DORMANT_LISTING:PENNY_PRICE");
  /* Reihe entfernt (Umfangsfolge, privat gesichert): F3 haelt den Titel mit seinem Grund */
  r = run(prevDead, null);
  assert.equal(r.decisions[0].product_eligibility, "EXCLUDED"); assert.equal(r.decisions[0].product_eligibility_reason, "DORMANT_LISTING:FROZEN_CLOSE");
  assert.equal(r.changes[0].rule, "DORMANT_LISTING:CARRIED"); assert.equal(r.changes[0].evidence.seriesRemoved, true);
  /* Ausnahmeliste: der naechste Lauf nimmt ihn wieder auf - mit und ohne Reihe */
  const exempt = new Map([["ref_X", { securityId: "ref_X" }]]);
  r = run(prevDead, null, exempt);
  assert.equal(r.decisions[0].product_eligibility, "ELIGIBLE"); assert.deepEqual([...r.exemptUsed], ["ref_X"]);
  assert.equal(run(prevDead, series(points(120, 60)), exempt).decisions[0].product_eligibility, "ELIGIBLE");
  /* F3 traegt nur den eigenen Grund: ein anderer Ausschluss von vorher (beendete Notierung, Nicht-Aktie) wird nicht fortgeschrieben */
  for (const why of ["CONFIRMED_LISTING_ENDED:MASTER_INACTIVE", "CONFIRMED_NON_EQUITY:ETF"]) assert.equal(judgeDormantCarried(fresh, decision({ product_eligibility: "EXCLUDED", product_eligibility_reason: why }), null), null);
  assert.equal(judgeDormantCarried(fresh, decision(), null), null, "vorher im Produkt");
  assert.equal(judgeDormantCarried(fresh, null, null), null);
  assert.ok(isDormantReason("DORMANT_LISTING:PENNY_PRICE")); assert.ok(!isDormantReason("CONFIRMED_LISTING_ENDED:MASTER_INACTIVE"));
});

test("Belegte Ticker-Wiederverwendung wird nie umgestuft; ausgeschlossene Zeilen bleiben unberuehrt", () => {
  const ds = [decision(), decision({ ticker: "Q", securityId: "ref_Q" }), decision({ ticker: "E", securityId: "ref_E", product_eligibility: "EXCLUDED", product_eligibility_reason: "CONFIRMED_NON_EQUITY:ETF" })];
  const tot = (id) => [id, series(points(120, 60), { securityId: id })];
  const r = applyDormant(ds, { series: new Map(["ref_X", "ref_Q", "ref_E"].map(tot)), today: TODAY, reuseIds: new Map([["ref_Q", {}]]) });
  assert.deepEqual(r.changes.map((c) => c.securityId), ["ref_X"]);
  assert.equal(r.skippedReuse, 1); assert.equal(r.judged, 1);
  assert.equal(r.decisions[2], ds[2]);
  assert.deepEqual(r.changes[0].from, { productEligibility: "ELIGIBLE", reason: "CONFIRMED_COMMON_STOCK" });
  assert.deepEqual(r.changes[0].to, { productEligibility: "EXCLUDED", reason: "DORMANT_LISTING:FROZEN_CLOSE" });
});

test("Sicherung · mehr als 10 % ruhend ist kein Markt: Abbruch; Fortschreibungen zaehlen nicht mit", () => {
  const mk = (n, rule) => Array.from({ length: n }, () => ({ rule }));
  assert.equal(MAX_SHARE, 0.10);
  assert.equal(assertPlausibleShare(mk(100, REASON_PREFIX + "FROZEN_CLOSE"), 1000), 100);
  assert.throws(() => assertPlausibleShare(mk(101, REASON_PREFIX + "FROZEN_CLOSE"), 1000), /DORMANT_LISTINGS_IMPLAUSIBLE/);
  assert.equal(assertPlausibleShare(mk(500, REASON_PREFIX + "CARRIED").concat(mk(3, REASON_PREFIX + "PENNY_PRICE")), 1000), 3);
});

test("Konfiguration · Schalter und Ausnahmeliste, fail closed; der committete Stand ist gueltig", () => {
  const doc = JSON.parse(readFileSync(join(ROOT, CONFIG_FILE), "utf8"));
  const cfg = indexConfig(doc);
  assert.equal(typeof cfg.enabled, "boolean"); assert.ok(cfg.exempt instanceof Map);
  assert.deepEqual(indexConfig(null), { enabled: false, exempt: new Map() });
  const ok = { securityId: "ref_X", ticker: "X", reason: "Handel am 01.12.2026 wieder aufgenommen", since: "2026-12-01", sources: ["https://www.sec.gov/x"] };
  assert.equal(indexConfig({ schemaVersion: "dormant-listings-1.0.0", enabled: true, exempt: [ok] }).exempt.get("ref_X").ticker, "X");
  for (const bad of [{ ...ok, securityId: "X" }, { ...ok, reason: "kurz" }, { ...ok, since: "bald" }, { ...ok, sources: [] }, { ...ok, sources: ["http://x"] }, { ...ok, ticker: "" }])
    assert.throws(() => indexConfig({ schemaVersion: "dormant-listings-1.0.0", enabled: true, exempt: [bad] }), /DORMANT_LISTINGS_CONFIG_INVALID/);
  assert.throws(() => indexConfig({ schemaVersion: "dormant-listings-1.0.0", enabled: true, exempt: [ok, ok] }), /doppelt/);
  assert.throws(() => indexConfig({ schemaVersion: "x", enabled: true, exempt: [] }), /DORMANT_LISTINGS_CONFIG_INVALID/);
  assert.throws(() => indexConfig({ schemaVersion: "dormant-listings-1.0.0", enabled: "ja", exempt: [] }), /DORMANT_LISTINGS_CONFIG_INVALID/);
});

test("Skript · ohne Schalter nur Messung (nichts geschrieben); mit --enable Eignung, Abgleich und Produktuniversum; Mitgliedschaft bleibt", () => {
  const dir = mkdtempSync(join(tmpdir(), "vu-dormant-"));
  try {
    const S = join(dir, "series"); mkdirSync(S);
    const rows = [["LIVE", points(120, 1, 12.5)], ["DEAD", points(120, 60)], ["PENNY", points(120, 2, 0.04)], ["EDGE", points(120, 29, 0.10)]];
    const decisions = rows.map(([t]) => decision({ ticker: t, securityId: "ref_" + t }));
    for (const [t, p] of rows) writeFileSync(join(S, "ref_" + t + ".json"), JSON.stringify(series(p, { securityId: "ref_" + t, ticker: t })));
    /* vorher schon bereinigt und ohne Reihe: bleibt draussen (F3) */
    decisions.push(decision({ ticker: "GONE", securityId: "ref_GONE" }));
    const prev = { decisions: decisions.map((d) => d.ticker === "GONE" ? { ...d, product_eligibility: "EXCLUDED", product_eligibility_reason: "DORMANT_LISTING:PENNY_PRICE" } : d) };
    const counts = { universeMembers: 5, ELIGIBLE: 5, SEPARATE_CLASS: 0, EXCLUDED: 0, REVIEW: 0, productUniverse: 5 };
    const files = { elig: join(dir, "eligibility.json"), recon: join(dir, "recon.json"), product: join(dir, "product.json"), prev: join(dir, "prev.json"), cfg: join(dir, "cfg.json"), report: join(dir, "report.json") };
    const write = () => {
      writeFileSync(files.elig, JSON.stringify({ counts, decisions }));
      writeFileSync(files.recon, JSON.stringify({ changes: [], totals: { changed: 0 } }));
      writeFileSync(files.product, JSON.stringify({ actualSize: 5, securities: decisions.map((d) => ({ ticker: d.ticker, securityId: d.securityId, productEligibility: "ELIGIBLE" })) }));
      writeFileSync(files.prev, JSON.stringify(prev));
      writeFileSync(files.cfg, JSON.stringify({ schemaVersion: "dormant-listings-1.0.0", enabled: false, exempt: [] }));
    };
    const run = (...extra) => spawnSync(process.execPath, [join(ROOT, "scripts/market/apply-dormant-listings.mjs"), "--eligibility", files.elig, "--reconciliation", files.recon,
      "--product-universe", files.product, "--series-dir", S, "--previous", files.prev, "--config", files.cfg, "--today", TODAY, "--report", files.report, ...extra], { encoding: "utf8" });
    write();
    const before = readFileSync(files.elig, "utf8");
    let r = run();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /nicht aktiv: nur Messung/);
    assert.equal(readFileSync(files.elig, "utf8"), before, "ohne Schalter bleibt die Eignung unveraendert");
    assert.equal(JSON.parse(readFileSync(files.report, "utf8")).changed, 3, "die Messung nennt trotzdem, was fiele");
    /* Sicherung: 2 von 4 beurteilten Titeln waeren ruhend -> Abbruch, nichts geschrieben */
    r = run("--enable");
    assert.equal(r.status, 3); assert.match(r.stderr, /DORMANT_LISTINGS_IMPLAUSIBLE/);
    assert.equal(readFileSync(files.elig, "utf8"), before);
    /* mit genug lebenden Titeln (30 weitere) greift die Regel */
    for (let i = 0; i < 30; i++) { const t = "L" + i; decisions.push(decision({ ticker: t, securityId: "ref_" + t })); writeFileSync(join(S, "ref_" + t + ".json"), JSON.stringify(series(points(120, 1, 20 + i), { securityId: "ref_" + t, ticker: t }))); }
    prev.decisions.push(...decisions.slice(5));
    Object.assign(counts, { universeMembers: 35, ELIGIBLE: 35, productUniverse: 35 });
    write();
    r = run("--enable");
    assert.equal(r.status, 0, r.stderr);
    const elig = JSON.parse(readFileSync(files.elig, "utf8")), by = new Map(elig.decisions.map((d) => [d.ticker, d]));
    assert.equal(elig.decisions.length, 35, "keine Zeile entfernt: die Mitgliedschaft bleibt");
    assert.equal(by.get("DEAD").product_eligibility_reason, "DORMANT_LISTING:FROZEN_CLOSE");
    assert.equal(by.get("PENNY").product_eligibility_reason, "DORMANT_LISTING:PENNY_PRICE");
    assert.equal(by.get("GONE").product_eligibility_reason, "DORMANT_LISTING:PENNY_PRICE");
    assert.equal(by.get("LIVE").product_eligibility, "ELIGIBLE"); assert.equal(by.get("EDGE").product_eligibility, "ELIGIBLE", "29 gleiche Schluesse bei genau 0,10");
    assert.deepEqual(elig.counts, { universeMembers: 35, ELIGIBLE: 32, SEPARATE_CLASS: 0, EXCLUDED: 3, REVIEW: 0, productUniverse: 32 });
    assert.deepEqual(elig.dormantListingsApplied.byRule, { "DORMANT_LISTING:FROZEN_CLOSE": 1, "DORMANT_LISTING:PENNY_PRICE": 1, "DORMANT_LISTING:CARRIED": 1 });
    assert.equal(elig.dormantListingsApplied.minRun, 30); assert.equal(elig.dormantListingsApplied.belowClose, 0.10);
    const recon = JSON.parse(readFileSync(files.recon, "utf8"));
    assert.equal(recon.changes.length, 3); assert.ok(recon.changes.every((c) => c.historyRetained === true && c.evidence && c.ruleVersion));
    const product = JSON.parse(readFileSync(files.product, "utf8"));
    assert.equal(product.actualSize, 32); assert.ok(!product.securities.some((s) => ["DEAD", "PENNY", "GONE"].includes(s.ticker)));
    /* das Gate sieht die Abgaenge als ELIGIBLE->EXCLUDED und zaehlt sie gegen seine Grenzen (hier 2 frische; GONE war schon draussen) */
    const g = evaluate({ prev, next: elig, limits: { statusChanges: 60, eligibleToExcluded: 1, productUniverseDeltaPct: 100, universeMembersChanged: 0 } });
    assert.equal(g.decision, "BLOCKED"); assert.equal(g.counted.eligibleToExcluded, 2);
    /* zweiter Lauf auf dem Ergebnis: nichts mehr zu tun (ausgeschlossene Zeilen bleiben) */
    assert.match(run("--enable").stdout, /Geaendert: 0 /);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("Kette · der Eignungslauf ruft die Regel nach den beendeten Notierungen und vor dem Gate; der Probelauf committet nicht", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  const ended = wf.indexOf("node scripts/market/apply-ended-listings.mjs"), dormant = wf.indexOf("node scripts/market/apply-dormant-listings.mjs"), gate = wf.indexOf("- name: Gate (fail closed)");
  assert.ok(ended > 0 && dormant > ended && gate > dormant);
  assert.match(wf, /IN_RUHENDE: \$\{\{ inputs\.ruhende_probe \}\}/);
  assert.match(wf, /"\$\{IN_RUHENDE:-\}" = "true" \] && \[ "\$\{IN_COMMIT:-\}" = "true" \]; then echo "::error::/);
  assert.doesNotMatch(wf.slice(dormant, gate), /\$\{\{ inputs\./, "Eingaben nur ueber env (ADR-005)");
  /* Verbraucher, die einen Abgang nur mit belegtem Grund annehmen, kennen den neuen Grund */
  assert.match(readFileSync(join(ROOT, "scripts/quant/sec/reconciliation.py"), "utf8"), /BELEGTE_ABGANGSGRUENDE = \([^)]*"DORMANT_LISTING:"/);
  assert.match(readFileSync(join(ROOT, "scripts/company_intelligence/universe-regression.mjs"), "utf8"), /\^DORMANT_LISTING:\(FROZEN_CLOSE\|PENNY_PRICE\)\$/);
});
