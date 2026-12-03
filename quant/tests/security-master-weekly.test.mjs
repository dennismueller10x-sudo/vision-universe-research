// Wöchentliche Aktualisierung von US-Wertpapierstamm und Firmennamen (vorbereitet, Zeitplan aus):
// Workflow-Abschaltung und ADR-005, Übernahme-Gate (fail closed), Erzeuger fail closed und idempotent.
import test from "node:test";
import { takteVon } from "../../scripts/core/schedule-registry.mjs";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync, writeFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { evaluateRefresh, compareMasters, DEFAULT_THRESHOLDS, APPROVED_CHANGES_SCHEMA, APPROVED_RECLASSIFICATIONS_SCHEMA } from "../../scripts/market/security-master-refresh-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF = join(ROOT, ".github", "workflows", "security-master-weekly.yml");
const SM = "quant/data/market/security-master";
const SIX = ["us-security-master.json", "summary.json", "reconciliation.json", "backfill-estimate.json", "company-names.json", "company-names-summary.json"].map((f) => `${SM}/${f}`);
const code = () => readFileSync(WF, "utf8").split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");

test("SMW-1 · Workflow: Zeitplan Mittwoch 09:41 UTC und workflow_dispatch, Commit manuell standardmaessig aus, geplant nur ohne Sonderrechte", () => {
  const c = code();
  // Neustart 04.11.2026 (Plan §6 Nr. 2): Zeitplan wieder an, damit der Stamm die 60-Tage-Grenze der SF8-Eingangspruefung nie erreicht.
  assert.deepEqual(takteVon("security-master-weekly.yml"), ["41 9 * * 3"], "Zeitplan im Register (Wecker)");
  assert.match(c, /^on:\n\s+workflow_dispatch:/m);
  assert.doesNotMatch(c, /^\s*(push|pull_request|workflow_run)\s*:/m, "kein weiterer automatischer Ausloeser");
  assert.equal((c.match(/^\s*- cron:/gm) || []).length, 0, "kein GitHub-Cron neben dem Wecker");
  assert.match(c, /commit:\n\s+description:[^\n]*\n\s+type: boolean\n\s+default: false/);
  assert.match(c, /allow_version_change:\n\s+description:[^\n]*\n\s+type: boolean\n\s+default: false/);
  // Ein geplanter Lauf hat keine Eingaben: weder Versionswechsel noch Sonderfreigabe, Commit nur bei Gate COMMIT.
  assert.match(c, /if: \(\(github\.event_name == 'schedule' \|\| inputs\.zeitplan != ''\) \|\| inputs\.commit == true\) && steps\.gate\.outputs\.decision == 'COMMIT'/);
  assert.match(c, /IN_ALLOW_VERSION: \$\{\{ inputs\.allow_version_change \}\}/);
  assert.match(c, /if \[ "\$IN_ALLOW_VERSION" = "true" \]/);
});

test("SMW-2 · Workflow: ADR-005, keine Secrets, keine Eingabe im Shell-Text, nur kostenfreie Quellen", () => {
  const c = code();
  assert.match(c, /ref: \$\{\{ github\.ref \}\}/);
  assert.match(c, /group: market-data-\$\{\{ github\.ref_name \}\}/);
  assert.match(c, /scripts\/ci\/push-with-retry\.sh/);
  assert.doesNotMatch(c, /secrets\./, "keine Secrets: weder Tiingo-Metadaten noch Kursabrufe");
  for (const block of c.split(/\n\s+run: \|/).slice(1)) assert.doesNotMatch(block.split(/\n\s+- (name|uses):/)[0], /\$\{\{\s*(inputs|github\.event)\./, "Eingaben nur ueber env:");
  assert.doesNotMatch(c, /--tiingo\b/, "keine Tiingo-Metadatenabfragen");
  assert.doesNotMatch(c, /--include-new-tickers/, "neue Anbieter-Ticker bleiben zurueckgehalten (Lizenz)");
  assert.doesNotMatch(c, /build-us-eligibility|apply-name-layer|apply-exchange-directory/, "keine Universumsaenderung");
  /* Discover folgt dem neuen Namensstand im selben Lauf (Steuerung 25.11.2026, Vertrag NF in
     core/tests/name-discover-follow.test.mjs): nach dem Namens-Commit, vor dem Push. */
  const bau = c.indexOf("\n          node scripts/discover/build-discover-data.mjs\n");
  assert.ok(bau > c.indexOf("git add $PUSH_OWNED_PATHS") && bau < c.indexOf("scripts/ci/push-with-retry.sh \"", bau), "Discover-Neubau nach dem Namens-Add, vor dem Push");
  assert.match(c, /build-us-security-master\.mjs --require-provider/);
  assert.match(c, /--stamp "\$\{heute\}T00:00:00Z"/, "fester Zeitstempel je Lauftag (idempotent)");
  const gate = c.indexOf("security-master-refresh-gate.mjs"), commit = c.indexOf("push-with-retry.sh");
  assert.ok(gate > 0 && gate < commit, "Gate vor dem Commit");
});

test("SMW-3 · Workflow: committet genau die sechs Dateien der beiden registrierten Erzeuger", () => {
  const c = code();
  const owned = (c.match(/PUSH_OWNED_PATHS: ([^\n]+)/) || [])[1].trim().split(/\s+/);
  assert.deepEqual(owned.sort(), [...SIX].sort());
  assert.match(c, /git add \$PUSH_OWNED_PATHS/);
  assert.doesNotMatch(c, /git add (-A(?! discover\/data\n)|\.|quant\/data\/market\/security-master\/?\s)/, "nie das ganze Verzeichnis (eligibility.json gehoert einem anderen Erzeuger)");
  assert.match(c, /git add -A discover\/data\n/, "Discover-Neubau wird mitcommittet (NF)");
  const reg = JSON.parse(readFileSync(join(ROOT, "core", "registry", "domains.json"), "utf8")).domains;
  const sm = reg.find((d) => d.id === "usSecurityMaster"), cn = reg.find((d) => d.id === "companyNames");
  assert.ok(sm && /build-us-security-master\.mjs/.test(sm.producer) && /security-master-weekly\.yml/.test(sm.workflow));
  assert.ok(cn && /build-company-names\.mjs/.test(cn.producer) && /security-master-weekly\.yml/.test(cn.workflow));
  /* Die Produkteignung ist nicht Teil dieses Laufs: sie hat ihren eigenen Workflow (security-master-eligibility.yml,
     ausgeloest nach diesem Lauf, mit eigenem Gate), und dieser Lauf schreibt eligibility.json nie (siehe oben). */
  const elig = reg.find((d) => d.id === "securityMaster");
  assert.equal(elig.workflow, "security-master-eligibility.yml", "Produkteignung laeuft in ihrem eigenen Workflow");
  assert.ok(existsSync(join(ROOT, ".github", "workflows", elig.workflow)), "Workflow der Produkteignung fehlt");
  assert.doesNotMatch(c, /eligibility\.json/, "der Wochenlauf schreibt die Produkteignung nicht");
});

/* ------------------------------------------------------------------ Gate */
const row = (id, over = {}) => ({ ticker: id, canonical_id: `tiingo:NYSE:${id}:2000-01-01`, exchange: "NYSE", instrument_type: "EQUITY_COMMON", active_status: "ACTIVE", eligible_us_equity: true, baseline_member: true, baseline_security_id: `ref_${id}`, ...over });
const master = (rows, over = {}) => ({ version: "us-security-master-1.3.0", generatedAt: "2026-10-21T00:00:00Z", rowsDelivered: rows.length, rows, ...over });
const summary = (n = 3, raw = 100000) => ({ status: "OK", headline: { BASELINE_COUNT: n, BASELINE_ACCOUNTED_FOR: n, RAW_US_PROVIDER_CANDIDATES: raw, NEW_ELIGIBLE_ADDITIONS: 0 } });
const recon = (status = "FETCHED") => ({ providerFetch: { status }, invariants: { destructiveViolations: 0 } });
const names = (rows) => ({ rows: rows.map(([id, name]) => ({ securityId: `ref_${id}`, inProductUniverse: true, companyName: name })) });
const IDS = ["AAA", "BBB", "CCC"];
const base = () => ({ prevMaster: master(IDS.map((i) => row(i))), nextMaster: master(IDS.map((i) => row(i)), { generatedAt: "2026-10-28T00:00:00Z" }), prevSummary: summary(), nextSummary: summary(), nextReconciliation: recon(),
  prevNames: names(IDS.map((i) => [i, i + " Inc"])), nextNames: names(IDS.map((i) => [i, i + " Inc"])) });
const run = (inp, o = {}) => evaluateRefresh(inp, { today: "2026-10-28", ...o });

test("SMW-4 · Gate: unveraenderter, junger Stand = SKIP (idempotent, kein Datenwachstum); alt = COMMIT; fachliche Aenderung = COMMIT", () => {
  const r = run(base());
  assert.equal(r.pass, true, JSON.stringify(r.failures)); assert.equal(r.decision, "SKIP_NO_MATERIAL_CHANGE");
  const old = base(); old.prevMaster.generatedAt = "2026-10-01T00:00:00Z";
  assert.equal(run(old).decision, "COMMIT", "spaetestens nach maxAgeDays (Frische fuer Status und Tageslauf)");
  const ch = base(); ch.nextMaster.rows[0].active_status = "INACTIVE";
  const rc = run(ch); assert.equal(rc.decision, "COMMIT"); assert.equal(rc.report.counts.deactivations, 1);
  const nm = base(); nm.nextNames.rows[1].companyName = "BBB Holdings Corp";
  const rn = run(nm); assert.equal(rn.decision, "COMMIT"); assert.equal(rn.report.names.nameChangeCount, 1);
});

test("SMW-5 · Gate fail closed: Anbieterliste, Abgleich, Mengen, Identitaet, Version, Namen, fehlende Eingaben", () => {
  const blocked = (mut, o, re) => { const x = base(); mut(x); const r = run(x, o); assert.equal(r.pass, false, re); assert.equal(r.decision, "BLOCKED"); assert.ok(r.failures.some((f) => re.test(f)), `${re} in ${JSON.stringify(r.failures)}`); };
  blocked((x) => { x.nextSummary.status = "BASELINE_ONLY"; }, {}, /^G1/);
  blocked((x) => { x.nextReconciliation.providerFetch.status = "NOT_FETCHED"; }, {}, /^G1/);
  blocked((x) => { x.nextSummary.headline.BASELINE_ACCOUNTED_FOR = 2; }, {}, /^G2/);
  blocked((x) => { x.nextReconciliation.invariants.destructiveViolations = 1; }, {}, /^G2/);
  blocked((x) => { x.nextSummary.headline.RAW_US_PROVIDER_CANDIDATES = 90000; }, {}, /^G3/);
  blocked((x) => { x.nextMaster.rowsDelivered = -60; }, {}, /^G4/);
  blocked((x) => { x.nextMaster.rows.pop(); }, {}, /^G5 1 Bestands-securityIds fehlen/);
  blocked((x) => { x.nextMaster.rows[0].baseline_security_id = "ref_aaa"; x.prevMaster.rows[0].baseline_security_id = "ref_aaa"; }, {}, /^G5 .*core\/identity/);
  blocked((x) => { x.nextMaster.rows[1].canonical_id = x.nextMaster.rows[0].canonical_id; }, {}, /^G6/);
  blocked((x) => { x.nextMaster.rows.forEach((r) => { r.active_status = "INACTIVE"; }); }, { thresholds: { maxDeactivations: 2 } }, /^G7 3 aktiv/);
  blocked((x) => { x.nextMaster.rows.forEach((r) => { r.instrument_type = "PREFERRED"; }); }, { thresholds: { maxInstrumentTypeChanges: 2 } }, /^G7 3 Instrumenttyp/);
  blocked((x) => { x.nextMaster.rows.forEach((r, k) => { r.canonical_id = `tiingo:NASDAQ:X${k}:2020-01-01`; }); }, { thresholds: { maxCanonicalIdChanges: 2 } }, /^G7 3 canonical_id/);
  blocked((x) => { x.nextMaster.rows.forEach((r) => { r.eligible_us_equity = false; }); }, { thresholds: { maxEligibilityFlips: 2 } }, /^G7 3 Eignung/);
  blocked((x) => { x.nextMaster.rows.forEach((r) => { r.ticker = r.ticker + "X"; }); }, { thresholds: { maxTickerChanges: 2 } }, /^G7 3 Tickerwechsel/);
  blocked((x) => { x.nextMaster.version = "us-security-master-1.4.0"; }, {}, /^G8/);
  blocked((x) => { x.nextNames.rows.pop(); }, {}, /^G9/);
  blocked((x) => { x.nextNames.rows.forEach((r) => { r.companyName = null; }); }, { thresholds: { maxNamesCoverageDrop: 2 } }, /^G9 Namensabdeckung/);
  blocked((x) => { x.nextNames = undefined; x.prevNames = names([]); }, {}, /^G10/);
  const none = evaluateRefresh({}, { today: "2026-10-28" }); assert.equal(none.decision, "BLOCKED");
  // Review: ungueltige Grenzen und fehlende Zeilen blockieren statt still durchzulassen
  for (const bad of [{ maxDeactivations: "x" }, { maxAgeDays: null }, { maxRowsDrop: -1 }, { maxNameChanges: Infinity }]) blocked(() => {}, { thresholds: bad }, /^G10 ungültige Grenzen/);
  blocked((x) => { delete x.prevMaster.rowsDelivered; }, {}, /^G10 Stamm/);
  blocked((x) => { x.nextMaster.rows = null; }, {}, /^G10 Stamm/);
  // CLI: jeder Ausgang schreibt eine Entscheidung, auch bei unlesbaren Grenzen und einer Ausnahme
  const d = mkdtempSync(join(tmpdir(), "smw-gate-"));
  try {
    const gate = (args) => { const out = join(d, "out-" + Math.random().toString(36).slice(2)); writeFileSync(out, ""); const r = spawnSync(process.execPath, [join(ROOT, "scripts/market/security-master-refresh-gate.mjs"), ...args], { encoding: "utf8", env: { ...process.env, GITHUB_OUTPUT: out } }); return { status: r.status, output: readFileSync(out, "utf8") }; };
    writeFileSync(join(d, "t.json"), "nicht json");
    for (const args of [["--prev", d, "--next", d], ["--prev", d, "--next", d, "--thresholds", join(d, "t.json")]]) {
      const r = gate(args); assert.equal(r.status, 4); assert.equal(r.output, "decision=BLOCKED\n");
    }
  } finally { rmSync(d, { recursive: true, force: true }); }
  // bekannte Doppelung bleibt ausgewiesen, blockiert aber nicht; Versionswechsel mit ausdruecklicher Freigabe zulaessig
  const dup = base(); dup.prevMaster.rows.push(row("AAA")); dup.nextMaster.rows.push(row("AAA"));
  assert.equal(run(dup).pass, true);
  const v = base(); v.nextMaster.version = "us-security-master-1.4.0"; const rv = run(v, { allowVersionChange: true });
  assert.equal(rv.pass, true); assert.equal(rv.decision, "COMMIT");
  assert.equal(DEFAULT_THRESHOLDS.maxAgeDays, 21);
});

test("SMW-6 · Gate: Tickerwechsel, Delistings und Reaktivierungen je stabiler securityId nachvollziehbar", () => {
  const p = master([row("AAA"), row("BBB", { active_status: "INACTIVE" })]), n = master([row("AAA", { ticker: "AAB", canonical_id: "tiingo:NYSE:AAB:2026-10-01" }), row("BBB")]);
  const c = compareMasters(p, n);
  assert.deepEqual(c.tickerChanges, [{ securityId: "ref_AAA", from: "AAA", to: "AAB" }]);
  assert.equal(c.canonicalIdChanges.length, 1); assert.equal(c.reactivations.length, 1); assert.deepEqual(c.lostIds, []);
});

/* ------------------------------------------------------------- Erzeuger */
const tmp = () => mkdtempSync(join(tmpdir(), "smw-"));
const producer = (args) => spawnSync(process.execPath, [join(ROOT, "scripts/market/build-us-security-master.mjs"), ...args], { encoding: "utf8", cwd: ROOT });

test("SMW-7 · Erzeuger: --require-provider bricht ohne Anbieterliste ab (Exit 3), schreibt nichts; ungueltiger --stamp Exit 2", () => {
  const d = tmp();
  try {
    const r = producer(["--offline", "--require-provider", "--out", join(d, "out"), "--work-dir", join(d, "work")]);
    assert.equal(r.status, 3, r.stderr + r.stdout);
    assert.ok(!existsSync(join(d, "out")) || readdirSync(join(d, "out")).length === 0, "nichts geschrieben");
    assert.ok(!existsSync(join(d, "work")) || readdirSync(join(d, "work")).length === 0);
    assert.equal(producer(["--offline", "--stamp", "gestern", "--out", join(d, "o2")]).status, 2);
  } finally { rmSync(d, { recursive: true, force: true }); }
});

test("SMW-8 · Erzeuger: derselbe Lauf mit derselben Anbieterliste und --stamp ergibt bitgleiche Dateien (idempotent)", () => {
  const d = tmp();
  try {
    const m = JSON.parse(readFileSync(join(ROOT, SM, "us-security-master.json"), "utf8"));
    const csv = ["ticker,exchange,assetType,priceCurrency,startDate,endDate", ...m.rows.map((r) => [r.ticker, r.exchange || "", r.asset_type || "", r.currency || "", r.start_date || "", r.end_date || ""].join(","))].join("\n") + "\n";
    writeFileSync(join(d, "list.csv"), csv);
    const out = join(d, "out"), work = join(d, "work");
    const args = ["--from-csv", join(d, "list.csv"), "--require-provider", "--today", "2026-10-28", "--stamp", "2026-10-28T00:00:00Z", "--out", out, "--work-dir", work];
    assert.equal(producer(args).status, 0);
    const first = Object.fromEntries(readdirSync(out).sort().map((f) => [f, readFileSync(join(out, f), "utf8")]));
    assert.equal(producer(args).status, 0);
    for (const f of Object.keys(first)) assert.equal(readFileSync(join(out, f), "utf8"), first[f], `${f} bitgleich`);
    const s = JSON.parse(first["summary.json"]); assert.equal(s.status, "OK"); assert.equal(s.generatedAt, "2026-10-28T00:00:00Z");
  } finally { rmSync(d, { recursive: true, force: true }); }
});

// ── G7-Sonderfreigabe für den einmaligen Klassifiziererwechsel (Owner P1/P3, 28.10.2026) ─────────────────────────────
const SHA = "a".repeat(64);
const approval = (over = {}) => ({ schema: APPROVED_CHANGES_SCHEMA, fromVersion: "us-security-master-1.1.0", toVersion: "us-security-master-1.3.0", prevMasterSha256: SHA,
  instrumentTypeChanges: [], eligibilityFlips: [], ...over });
// 30 Vorzugsaktien wechseln den Typ und verlieren die Eignung: ohne Freigabe über G7 (25), mit genau dieser Freigabe zulässig
const switchCase = () => {
  const ids = Array.from({ length: 30 }, (_, i) => `P${String(i).padStart(2, "0")}`);
  const x = base();
  x.prevMaster = master([...IDS, ...ids].map((i) => row(i)), { version: "us-security-master-1.1.0" });
  x.nextMaster = master([...IDS.map((i) => row(i)), ...ids.map((i) => row(i, { instrument_type: "PREFERRED", eligible_us_equity: false }))], { generatedAt: "2026-10-28T00:00:00Z" });
  x.prevSummary = summary(33); x.nextSummary = summary(33);
  const ok = approval({ instrumentTypeChanges: ids.map((i) => ({ securityId: `ref_${i}`, from: "EQUITY_COMMON", to: "PREFERRED" })), eligibilityFlips: ids.map((i) => ({ securityId: `ref_${i}`, from: true, to: false })) });
  return { x, ids, ok };
};

test("SMW-9 · Sonderfreigabe: nimmt genau die belegten Wechsel aus G7, gebunden an Version und Ausgangsstamm; keine generelle Lockerung", () => {
  const { x, ids, ok } = switchCase(), o = { allowVersionChange: true, prevMasterSha256: SHA };
  // ohne Freigabe: G7 für Typ und Eignung
  const plain = run(x, { allowVersionChange: true });
  assert.equal(plain.pass, false); assert.deepEqual(plain.failures.filter((f) => /^G7/.test(f)), ["G7 30 Instrumenttyp-Wechsel (Grenze 25)"]);
  // mit genau dieser Freigabe: zulässig, Zählung bleibt im Bericht vollständig
  const r = run(x, { ...o, approvedChanges: ok });
  assert.equal(r.pass, true, r.failures.join("|")); assert.equal(r.decision, "COMMIT");
  assert.equal(r.report.counts.instrumentTypeChanges, 30); assert.equal(r.report.counts.eligibilityFlips, 30);
  assert.deepEqual(r.report.approval.applied, { instrumentTypeChanges: 30, eligibilityFlips: 30 });
  assert.deepEqual(r.report.approval.unused, { instrumentTypeChanges: 0, eligibilityFlips: 0 });
  const fails = (approved, opts = o) => { const z = run(x, { ...opts, approvedChanges: approved }); assert.equal(z.pass, false); return z.failures.join("|"); };
  // Bindung: Versionsfreigabe, Quell-/Zielversion, SHA-256, Schema
  assert.match(fails(ok, { prevMasterSha256: SHA }), /G8 Sonderfreigabe nur zusammen/);
  assert.match(fails({ ...ok, fromVersion: "us-security-master-1.2.0" }), /G8 Sonderfreigabe gilt für/);
  assert.match(fails({ ...ok, toVersion: "us-security-master-1.4.0" }), /G8 Sonderfreigabe gilt für/);
  assert.match(fails(ok, { allowVersionChange: true, prevMasterSha256: "b".repeat(64) }), /anderen Ausgangsstamm/);
  assert.match(fails(ok, { allowVersionChange: true, prevMasterSha256: null }), /anderen Ausgangsstamm/);
  assert.match(fails({ ...ok, schema: "x" }), /G10 Sonderfreigabe/);
  assert.match(fails({ ...ok, eligibilityFlips: null }), /G10 Sonderfreigabe/);
  // Einträge streng: kein Umdeuten von Typen, keine Doppelungen
  assert.match(fails({ ...ok, eligibilityFlips: ok.eligibilityFlips.map((c) => ({ ...c, from: "true" })) }), /G10 Sonderfreigabe: ungültiger Eintrag/);
  assert.match(fails({ ...ok, instrumentTypeChanges: ok.instrumentTypeChanges.map((c) => ({ ...c, to: ["PREFERRED"] })) }), /G10 Sonderfreigabe: ungültiger Eintrag/);
  assert.match(fails({ ...ok, instrumentTypeChanges: [...ok.instrumentTypeChanges, ok.instrumentTypeChanges[0]] }), /G10 Sonderfreigabe: doppelte securityId/);
  assert.match(fails({ ...ok, instrumentTypeChanges: [...ok.instrumentTypeChanges, null] }), /G10 Sonderfreigabe: ungültiger Eintrag/);
  // exakt (securityId, from, to): anderes Ziel oder andere Richtung zählt weiter
  const wrongTo = { ...ok, instrumentTypeChanges: ok.instrumentTypeChanges.map((c) => ({ ...c, to: "TEST_SECURITY" })) };
  assert.match(fails(wrongTo), /^G7 30 .*ohne die freigegebenen/m);
  const wrongDir = { ...ok, eligibilityFlips: ok.eligibilityFlips.map((c) => ({ ...c, from: false, to: true })) };
  const rw = run(x, { ...o, approvedChanges: wrongDir }); // 30 ungedeckte Eignungswechsel zählen wieder (Grenze 50 → hier noch zulässig)
  assert.deepEqual(rw.report.approval.applied.eligibilityFlips, 0); assert.equal(rw.report.approval.unused.eligibilityFlips, 30);
  assert.match(fails(wrongDir, { ...o, thresholds: { ...DEFAULT_THRESHOLDS, maxEligibilityFlips: 25 } }), /G7 30 Eignungswechsel \(Grenze 25, ohne die freigegebenen\)/);
  // nicht belegte Wechsel zählen gegen die unveränderten Grenzen: 5 freigegebene weniger → 25 bleiben zulässig, 4 weniger → 26 blockiert
  const part = (n) => ({ ...ok, instrumentTypeChanges: ok.instrumentTypeChanges.slice(n), eligibilityFlips: ok.eligibilityFlips.slice(n) });
  assert.equal(run(x, { ...o, approvedChanges: part(25) }).pass, true);
  assert.match(fails(part(26)), /G7 26/);
  // andere Wechselarten bleiben unberührt (z. B. Deaktivierungen über der Grenze)
  const y = switchCase(); for (const i of ids) y.x.nextMaster.rows.find((r) => r.ticker === i).active_status = "DELISTED";
  const rd = run(y.x, { ...o, approvedChanges: y.ok, thresholds: { ...DEFAULT_THRESHOLDS, maxDeactivations: 25 } });
  assert.equal(rd.pass, false); assert.ok(rd.failures.some((f) => /^G7 30/.test(f) && !/ohne die freigegebenen/.test(f)), rd.failures.join("|"));
  // Wiederverwendung im nächsten Wochenlauf (gleiche Version): G8
  const again = switchCase(); again.x.prevMaster.version = "us-security-master-1.3.0";
  const ra = run(again.x, { ...o, approvedChanges: again.ok });
  assert.equal(ra.pass, false); assert.ok(ra.failures.some((f) => /G8 Sonderfreigabe gilt für/.test(f)), ra.failures.join("|"));
  // Grenzen selbst unverändert
  assert.deepEqual([DEFAULT_THRESHOLDS.maxInstrumentTypeChanges, DEFAULT_THRESHOLDS.maxEligibilityFlips], [25, 50]);
});

test("SMW-10 · Goldener Fall am committeten Stamm: 1.1.0 → 1.3.0 = 138 Typ- und 138 Eignungswechsel, Freigabedatei deckt genau diese ab", async (t) => {
  const { reclassify, buildEvidence, approvedChanges, listsMarkdown } = await import("../../scripts/market/security-master-v130-evidence.mjs");
  const bytes = readFileSync(join(ROOT, SM, "us-security-master.json")), prev = JSON.parse(bytes.toString("utf8"));
  const committed = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/v130-approved-changes.json"), "utf8"));
  const { createHash } = await import("node:crypto"), sha = createHash("sha256").update(bytes).digest("hex");
  if (committed.prevMasterSha256 !== sha) return t.skip("Stamm seit der Freigabe geändert: sie gilt dann ohnehin nicht mehr (G8)");
  const next = reclassify(prev, JSON.parse(readFileSync(join(ROOT, "quant/data/market/scale/universe-FULL_UNIVERSE.json"), "utf8")).securities);
  const ev = buildEvidence({ prevBytes: bytes, prev, next });
  assert.equal(ev.counts.instrumentTypeChanges, 138); assert.equal(ev.counts.eligibilityFlips, 138);
  assert.equal(ev.counts.canonicalIdChanges, 0); assert.equal(ev.counts.backtestable.lost, 127); assert.equal(ev.counts.backtestable.gained, 0);
  assert.deepEqual(approvedChanges(ev), committed, "Freigabedatei = Erzeugerausgabe");
  // Nachweis und Listen sind ein datierter Stand (Langreihen, Eignung und Fundstellen wachsen mit den Datenläufen); aus Stamm
  // und Engine reproduzierbar und hier verglichen sind die Wechsel selbst und die Menge der entfallenden IDs
  const snap = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/v130-switch-evidence.json"), "utf8"));
  assert.equal(snap.inputs.masterSha256, sha);
  assert.deepEqual(snap.instrumentTypeChanges, JSON.parse(JSON.stringify(ev.instrumentTypeChanges)));
  assert.deepEqual(snap.eligibilityFlips, JSON.parse(JSON.stringify(ev.eligibilityFlips)));
  assert.deepEqual(snap.backtestableLost.map((x) => x.securityId), ev.backtestableLost.map((x) => x.securityId));
  assert.ok(typeof listsMarkdown(ev) === "string");
  assert.ok(ev.backtestableLost.every((x) => x.identityConsistent && !x.inDiscoverUniverse));
  const cmp = compareMasters(prev, next);
  assert.equal(cmp.instrumentTypeChanges.length, 138); assert.ok(cmp.eligibilityFlips.every((f) => f.from === true && f.to === false));
});

test("SMW-11 · Zählabgleich 138 / 127 / 133 aus den committeten Eingaben reproduzierbar (Erzeugerausgabe = committete Datei)", async (t) => {
  const { reclassify, countReconciliation } = await import("../../scripts/market/security-master-v130-evidence.mjs");
  const bytes = readFileSync(join(ROOT, SM, "us-security-master.json")), prev = JSON.parse(bytes.toString("utf8"));
  const committed = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/v130-count-reconciliation.json"), "utf8"));
  const { createHash } = await import("node:crypto");
  if (committed.inputs.masterSha256 !== createHash("sha256").update(bytes).digest("hex")) return t.skip("Stamm seit dem Nachweis geändert (G8)");
  const next = reclassify(prev, JSON.parse(readFileSync(join(ROOT, "quant/data/market/scale/universe-FULL_UNIVERSE.json"), "utf8")).securities);
  const rec = countReconciliation({ prevBytes: bytes, prev, next });
  assert.deepEqual(rec, committed, "Abgleich = Erzeugerausgabe");
  // je securityId (Gate): 138 Typ, 138 Eignung, dieselben IDs; je Zeile: 149 Typzeilen (11 inaktive Zweitzeilen), 138 Eignungszeilen
  assert.equal(rec.perSecurityId.instrumentTypeChanges, 138); assert.equal(rec.perSecurityId.eligibilityFlips, 138); assert.equal(rec.perSecurityId.sameIdsForTypeAndEligibility, true);
  assert.equal(rec.perRow.instrumentTypeRowChanges, 149); assert.equal(rec.perRow.eligibilityRowsTrueToFalse, 138); assert.equal(rec.perRow.eligibilityRowsFalseToTrue, 0); assert.equal(rec.perRow.unpairedRows, 0);
  // zwei verschiedene 127: → PREFERRED (116 + 11 Zwei-Zeilen-IDs) und entfallend backtestfähig (116 PREFERRED + 11 TEST_SECURITY)
  assert.equal(rec.twoDifferent127.equityCommonToPreferredIds, 127); assert.equal(rec.twoDifferent127.backtestableLost, 127); assert.equal(rec.twoDifferent127.overlap, 116);
  // die frühere Angabe 133 ist aus keiner dieser Zählungen reproduzierbar; ihre eigene Herleitung ergibt 137
  assert.equal(rec.claim133.reproducibleFromCommittedInputs, false); assert.equal(rec.claim133.derivationArithmetic, 137);
});

test("SMW-11 · Metadaten-Korrektur nur von Hand mit commit, nie geplant, nur bei bestandenem Gate (SKIP)", () => {
  const c = code();
  assert.match(c, /metadaten_korrektur:\n\s+description:[^\n]*\n\s+type: boolean\n\s+default: false/);
  assert.match(c, /if: inputs\.zeitplan == '' && inputs\.commit == true && inputs\.metadaten_korrektur == true && steps\.gate\.outputs\.decision == 'SKIP_NO_MATERIAL_CHANGE'/);
});

// Umklassifizierung bei gleicher Version (Steuerung 03.12.2026, Lauf 46853480969: 106 Titel EQUITY_COMMON -> ETF)
const etfCase = (n = 30) => {
  const ids = Array.from({ length: n }, (_, i) => `E${String(i).padStart(2, "0")}`);
  const x = base();
  x.prevMaster = master([...IDS, ...ids].map((i) => row(i)));
  x.nextMaster = master([...IDS.map((i) => row(i)), ...ids.map((i) => row(i, { instrument_type: "ETF", eligible_us_equity: false }))], { generatedAt: "2026-10-28T00:00:00Z" });
  x.prevSummary = summary(3 + n); x.nextSummary = summary(3 + n);
  const ok = { schema: APPROVED_RECLASSIFICATIONS_SCHEMA, version: "us-security-master-1.3.0", prevMasterSha256: SHA,
    reclassifications: ids.map((i) => ({ securityId: `ref_${i}`, ticker: i, from: "EQUITY_COMMON", to: "ETF", eligibility: { from: true, to: false }, evidence: { source: "NASDAQTRADER_SYMBOL_DIRECTORY", ref: "nasdaqtraded.txt" } })) };
  return { x, ids, ok };
};

test("SMW-12 · Umklassifizierungsfreigabe: genau die gelisteten Typwechsel bei gleicher Version, sonst nichts", () => {
  const { x, ok } = etfCase(), o = { prevMasterSha256: SHA };
  const plain = run(x);
  assert.deepEqual(plain.failures, ["G7 30 Instrumenttyp-Wechsel (Grenze 25)"]);
  const r = run(x, { ...o, approvedReclassifications: ok });
  assert.equal(r.pass, true, r.failures.join("|")); assert.equal(r.decision, "COMMIT");
  assert.equal(r.report.counts.instrumentTypeChanges, 30, "Bericht zählt weiter vollständig");
  assert.deepEqual(r.report.reclassification.applied, { instrumentTypeChanges: 30, eligibilityFlips: 30 });
  assert.deepEqual(r.report.reclassification.counted, { instrumentTypeChanges: 0, eligibilityFlips: 0 });
  const fails = (approved, opts = o) => { const z = run(x, { ...opts, approvedReclassifications: approved }); assert.equal(z.pass, false); return z.failures.join("|"); };
  // nicht gelistet zählt gegen die unveränderten Grenzen: 4 gelistet weniger -> 26 rot, 5 weniger -> 25 zulässig
  const part = (n) => ({ ...ok, reclassifications: ok.reclassifications.slice(n) });
  assert.match(fails(part(26)), /^G7 26 Instrumenttyp-Wechsel \(Grenze 25, ohne die freigegebenen\)$/);
  assert.equal(run(x, { ...o, approvedReclassifications: part(25) }).pass, true);
  // exakt: anderes Ziel greift nicht; Eignung nur zusammen mit dem getroffenen Typwechsel
  assert.match(fails({ ...ok, reclassifications: ok.reclassifications.map((c) => ({ ...c, to: "PREFERRED" })) }), /G7 30 Instrumenttyp/);
  const noElig = run(x, { ...o, approvedReclassifications: { ...ok, reclassifications: ok.reclassifications.map((c) => ({ ...c, eligibility: null })) }, thresholds: { ...DEFAULT_THRESHOLDS, maxEligibilityFlips: 25 } });
  assert.ok(noElig.failures.includes("G7 30 Eignungswechsel (Grenze 25, ohne die freigegebenen)"), noElig.failures.join("|"));
  // Bindung: gleiche Version, Ausgangsstamm, Schema; nicht mit Sonderfreigabe; strenge Einträge
  const v = etfCase(); v.x.nextMaster.version = "us-security-master-1.4.0";
  assert.match(run(v.x, { allowVersionChange: true, ...o, approvedReclassifications: v.ok }).failures.join("|"), /G8 Umklassifizierungsfreigabe nur ohne Versionswechsel/);
  assert.match(fails({ ...ok, version: "us-security-master-1.1.0" }), /G8 Umklassifizierungsfreigabe gilt für/);
  assert.match(fails(ok, { prevMasterSha256: "b".repeat(64) }), /anderen Ausgangsstamm/);
  assert.match(fails(ok, { prevMasterSha256: null }), /anderen Ausgangsstamm/);
  assert.match(fails({ ...ok, schema: "x" }), /G10 Umklassifizierungsfreigabe unlesbar/);
  assert.match(fails(ok, { ...o, approvedChanges: approval() }), /G10 Umklassifizierungsfreigabe nicht zusammen/);
  for (const bad of [{ ticker: "E01" }, { evidence: { source: "", ref: "x" } }, { eligibility: { from: true, to: true } }, { from: "ETF" }])
    assert.match(fails({ ...ok, reclassifications: [{ ...ok.reclassifications[0], ...bad }, ...ok.reclassifications.slice(1)] }), /G10 Umklassifizierungsfreigabe: ungültiger Eintrag/, JSON.stringify(bad));
  assert.match(fails({ ...ok, reclassifications: [...ok.reclassifications, ok.reclassifications[0]] }), /doppelte securityId/);
  // andere Wechselarten bleiben unberührt
  const y = etfCase(); for (const r of y.x.nextMaster.rows.filter((r) => r.ticker.startsWith("E"))) r.active_status = "INACTIVE";
  const rd = run(y.x, { ...o, approvedReclassifications: y.ok, thresholds: { ...DEFAULT_THRESHOLDS, maxDeactivations: 25 } });
  assert.ok(rd.failures.includes("G7 30 aktiv → inaktiv (Delistings) (Grenze 25)"), rd.failures.join("|"));
  assert.deepEqual([DEFAULT_THRESHOLDS.maxInstrumentTypeChanges, DEFAULT_THRESHOLDS.maxEligibilityFlips], [25, 50]);
});

test("SMW-13 · Freigabedatei 02.12.2026: 106 Einträge, jeder mit unabhängigem ETF-Beleg; Workflow nur über Dateinamen", async () => {
  const { parseNasdaqDirectory } = await import("../../scripts/market/build-security-master-reclassification-list.mjs");
  const d = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/refresh-reclassification-2026-12-02.json"), "utf8"));
  assert.equal(d.schema, APPROVED_RECLASSIFICATIONS_SCHEMA); assert.equal(d.version, "us-security-master-1.3.0");
  assert.match(d.prevMasterSha256, /^[0-9a-f]{64}$/);
  assert.equal(d.reclassifications.length, 106); assert.equal(d.unbelegt.length, 0);
  assert.equal(d.reclassifications.filter((x) => x.eligibility).length, 105);
  const head = "Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|Financial Status|CQS Symbol|NASDAQ Symbol|NextShares";
  for (const x of d.reclassifications) {
    assert.deepEqual([x.from, x.to], ["EQUITY_COMMON", "ETF"], x.ticker);
    assert.equal(x.securityId, `ref_${x.ticker}`);
    assert.deepEqual(x.evidence.provider.assetType, { from: "Stock", to: "ETF" }, x.ticker);
    if (x.evidence.source === "NASDAQTRADER_SYMBOL_DIRECTORY") {
      const e = parseNasdaqDirectory(head + "\n" + x.evidence.line).by.get(x.ticker);
      assert.ok(e && e.etf === "Y" && e.test === "N" && e.name === x.evidence.name, x.ticker);
    } else {
      assert.equal(x.evidence.source, "SEC_COMPANY_TICKERS_MF", x.ticker);
      assert.match(x.evidence.ref, /CIK \d+, Serie S\d{9}, Klasse C\d{9}/, x.ticker);
    }
  }
  const c = code();
  assert.match(c, /umklassifizierung:\n\s+description:[^\n]*\n\s+type: string\n\s+default: ''/);
  assert.match(c, /IN_UMKLASS: \$\{\{ inputs\.umklassifizierung \}\}/);
  assert.match(c, /--approved-reclassifications "docs\/data\/security-master\/\$IN_UMKLASS"/);
});

test("SMW-14 · Erzeuger der Umklassifizierungsliste: nur Ziel ETF mit unabhängigem Beleg, alles andere unbelegt", async () => {
  const { buildReclassifications, parseNasdaqDirectory } = await import("../../scripts/market/build-security-master-reclassification-list.mjs");
  const ids = ["E00", "E01", "E02", "E03", "E04"];
  const prev = master(ids.map((i) => row(i, { asset_type: "Stock" })));
  const next = master([row("E00", { instrument_type: "ETF", eligible_us_equity: false, asset_type: "ETF" }), row("E01", { instrument_type: "ETF", eligible_us_equity: false, asset_type: "ETF" }),
    row("E02", { instrument_type: "ETF", eligible_us_equity: false, asset_type: "ETF" }), row("E03", { instrument_type: "PREFERRED", eligible_us_equity: false }), row("E04", { instrument_type: "ETF", eligible_us_equity: false, asset_type: "ETF" })]);
  const directory = parseNasdaqDirectory(["Nasdaq Traded|Symbol|Security Name|Listing Exchange|Market Category|ETF|Round Lot Size|Test Issue|Financial Status|CQS Symbol|NASDAQ Symbol|NextShares",
    "Y|E00|Alpha Buffer ETF|Z| |Y|100|N||E00|E00|N", "Y|E02|Beta Inc. Common Stock|N| |N|100|N||E02|E02|N", "Y|E03|Gamma ETF|Z| |Y|100|N||E03|E03|N", "Y|E04|Delta Test ETF|Z| |Y|100|Y||E04|E04|N", "File Creation Time: 1202202618:02|||||"].join("\n"));
  const secMf = new Map([["E01", { cik: 1, seriesId: "S000000001", classId: "C000000001" }], ["E02", { cik: 2, seriesId: "S000000002", classId: "C000000002" }]]);
  const d = buildReclassifications({ prev, next, prevSha256: SHA, directory, secMf, sourceRun: "t", decidedBy: "t" });
  assert.deepEqual(d.reclassifications.map((x) => [x.ticker, x.evidence.source]), [["E00", "NASDAQTRADER_SYMBOL_DIRECTORY"], ["E01", "SEC_COMPANY_TICKERS_MF"]]);
  // E02: Verzeichnis sagt Stammaktie (SEC-Treffer zählt dann nicht); E03: Ziel nicht ETF; E04: Testemission
  assert.deepEqual(d.unbelegt.map((x) => x.ticker), ["E02", "E03", "E04"]);
  assert.throws(() => buildReclassifications({ prev, next: { ...next, version: "us-security-master-1.4.0" }, prevSha256: SHA, directory, sourceRun: "t", decidedBy: "t" }), /Versionswechsel/);
});

test("SMW-15 · Nach einem uebernommenen Stamm stoesst der Lauf die Materialisierung an, sonst nie (Steuerung 03.12.2026)", () => {
  const c = code();
  assert.match(c, /^permissions:\n\s+contents: write\n\s+actions: write/m);
  const commit = c.indexOf("- name: Commit (nur mit commit=true und Gate-Entscheidung COMMIT)\n        id: commit\n");
  const step = c.indexOf("- name: Folgen - Materialisierung neu anstossen");
  assert.ok(commit > 0 && step > commit, "Anstoss nach dem Commit-Schritt");
  const body = c.slice(step, c.indexOf("\n      - name:", step + 10));
  assert.match(body, /if: steps\.commit\.outputs\.uebernommen == 'ja' && github\.ref == 'refs\/heads\/main'/);
  assert.match(body, /gh workflow run product-intelligence-materialization\.yml --ref main -f force=true/);
  assert.match(body, /select\(\.status=="queued" or \.status=="in_progress"/, "kein zweiter Anstoss neben einem offenen Lauf");
  const commitBody = c.slice(commit, step);
  assert.ok(commitBody.indexOf('echo "uebernommen=ja" >> "$GITHUB_OUTPUT"') > commitBody.indexOf('push-with-retry.sh'), "Marke erst nach dem Push");
  assert.match(commitBody, /if git diff --cached --quiet; then echo "unveraendert"; exit 0; fi/, "unveraendert: keine Marke");
});
