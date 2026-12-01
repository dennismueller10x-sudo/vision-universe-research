/* Gate fuer das Produktuniversum (Strang A, 05.11.2026): Vertragstest statt Pfad-Gate. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { evaluate } from "../../scripts/core/eligibility-gate.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const LIMITS = JSON.parse(readFileSync(join(ROOT, "core/registry/eligibility-gate.json"), "utf8")).limits;
const doc = (rows) => ({ counts: { universeMembers: rows.length }, decisions: rows.map(([id, s]) => ({ securityId: id, product_eligibility: s })) });
const uni = (n) => ({ actualSize: n });
const base = Array.from({ length: 1000 }, (_, i) => [`ref_T${i}`, i < 900 ? "ELIGIBLE" : "EXCLUDED"]);

test("EG-1 · unveraendert und kleine Bewegung: COMMIT", () => {
  assert.equal(evaluate({ prev: doc(base), next: doc(base), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS }).decision, "COMMIT");
  const next = base.map(([id, s], i) => [id, i < 5 ? "REVIEW" : s]);
  const r = evaluate({ prev: doc(base), next: doc(next), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS });
  assert.equal(r.decision, "COMMIT"); assert.equal(r.counted.statusChanges, 5); assert.equal(r.transitions["ELIGIBLE->REVIEW"], 5);
});

test("EG-2 · zu viele Wechsel, zu viele Ausschluesse, Universumssprung, Mitgliedschaft geaendert: BLOCKED", () => {
  const many = base.map(([id, s], i) => [id, i < 61 ? "REVIEW" : s]);
  assert.equal(evaluate({ prev: doc(base), next: doc(many), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS }).decision, "BLOCKED");
  const out = base.map(([id, s], i) => [id, i < 16 ? "EXCLUDED" : s]);
  assert.match(evaluate({ prev: doc(base), next: doc(out), prevUniverse: uni(900), nextUniverse: uni(884), limits: LIMITS }).failures.join(), /eligibleToExcluded 16/);
  assert.match(evaluate({ prev: doc(base), next: doc(base), prevUniverse: uni(900), nextUniverse: uni(920), limits: LIMITS }).failures.join(), /productUniverseDeltaPct/);
  assert.match(evaluate({ prev: doc(base), next: doc(base.slice(1)), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS }).failures.join(), /universeMembersChanged/);
});

test("EG-3 · Workflow: Ausgabe nach RUNNER_TEMP, Commit nur mit Gate COMMIT, folgt dem Security-Master-Lauf", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  assert.match(wf, /--out "\$RUNNER_TEMP\/elig\/out" --scale-out "\$RUNNER_TEMP\/elig\/scale"/);
  assert.match(wf, /if: \(github\.event_name == 'workflow_run' \|\| inputs\.commit == true\) && steps\.gate\.outputs\.decision == 'COMMIT'/);
  const smName = readFileSync(join(ROOT, ".github/workflows/security-master-weekly.yml"), "utf8").match(/^name:\s*(.+)$/m)[1].trim();
  assert.ok(wf.includes(`workflows: ['${smName}']`), "workflow_run haengt am Namen des Security-Master-Laufs");
  assert.match(wf, /github\.event\.workflow_run\.conclusion == 'success'/);
  assert.match(wf, /group: market-data-\$\{\{ github\.ref_name \}\}/);
  assert.match(wf, /scripts\/ci\/push-with-retry\.sh/);
  assert.doesNotMatch(wf, /^\s*(schedule|cron)\s*:/m, "kein eigener Zeitplan: der Takt kommt vom Security-Master-Lauf");
});

test("EG-4 · Freigabeliste: freigegebene Wechsel zaehlen nicht, Zielumfang exakt, ungenutzte Eintraege und fremder Vorstand sind rot", () => {
  const next = base.map(([id, s], i) => [id, i < 100 ? "EXCLUDED" : s]);
  const approval = { id: "t", prevSha256: "abc", productUniverseAfter: 800,
    changes: Array.from({ length: 100 }, (_, i) => ({ securityId: `ref_T${i}`, from: "ELIGIBLE", to: "EXCLUDED" })) };
  const ok = evaluate({ prev: doc(base), next: doc(next), prevUniverse: uni(900), nextUniverse: uni(800), limits: LIMITS, approval, prevSha256: "abc" });
  assert.equal(ok.decision, "COMMIT", ok.failures.join("; ")); assert.equal(ok.approval.applied, 100);
  assert.match(evaluate({ prev: doc(base), next: doc(next), prevUniverse: uni(900), nextUniverse: uni(800), limits: LIMITS, approval, prevSha256: "zzz" }).failures.join(), /anderen Vorstand/);
  const partly = base.map(([id, s], i) => [id, i < 90 ? "EXCLUDED" : s]);
  assert.match(evaluate({ prev: doc(base), next: doc(partly), prevUniverse: uni(900), nextUniverse: uni(810), limits: LIMITS, approval, prevSha256: "abc" }).failures.join(), /10 freigegebene Wechsel ungenutzt/);
  // ein anderer Wechsel desselben Titels ist nicht freigegeben
  const other = base.map(([id, s], i) => [id, i < 100 ? (i === 0 ? "REVIEW" : "EXCLUDED") : s]);
  const r = evaluate({ prev: doc(base), next: doc(other), prevUniverse: uni(900), nextUniverse: uni(801), limits: LIMITS, approval, prevSha256: "abc" });
  assert.equal(r.counted.statusChanges, 1); assert.equal(r.decision, "BLOCKED");
});

test("EG-5 · Workflow laeuft die vollstaendige Erzeugerkette (Namensschicht DEBT, Boersenverzeichnis) vor dem Gate", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  const a = wf.indexOf("node scripts/market/build-us-eligibility.mjs"), b = wf.indexOf("node scripts/market/apply-name-layer-class.mjs --classes DEBT"), c = wf.indexOf("node scripts/market/apply-exchange-directory.mjs"), g = wf.indexOf("node scripts/core/eligibility-gate.mjs");
  assert.ok(a > 0 && b > a && c > b && g > c, "Reihenfolge Erzeuger -> Namensschicht -> Boersenverzeichnis -> Gate");
  /* Beendete Notierungen (#2054): am 17.11.2026 zurueckgestellt, seit Teil B3 (21.11.2026) wieder in der Kette - nach dem
     Boersenverzeichnis und vor dem Gate. Die Sicherung vor dem Loeschen (B2a) prueft UF-6. */
  const e = wf.indexOf("node scripts/market/apply-ended-listings.mjs --eligibility \"$E/out/eligibility.json\"");
  assert.ok(e > c && g > e, "apply-ended-listings laeuft auf dem Probestand zwischen Boersenverzeichnis und Gate");
  assert.match(wf, /IN_APPROVED: \$\{\{ inputs\.approved_catchup \}\}/);
});

test("EG-6 · Die committete Freigabeliste passt zum committeten Vorstand und ist vollstaendig belegt", async () => {
  const { createHash } = await import("node:crypto");
  const c = JSON.parse(readFileSync(join(ROOT, "docs/data/security-master/eligibility-catchup-2026-11.json"), "utf8"));
  const prevBytes = readFileSync(join(ROOT, "quant/data/market/security-master/eligibility.json"));
  const sha = createHash("sha256").update(prevBytes).digest("hex");
  if (sha !== c.prevSha256) return; // Vorstand seit der Liste uebernommen oder neu gebaut: die Liste gilt dann nicht mehr (Gate prueft)
  const prev = JSON.parse(prevBytes.toString("utf8"));
  const pm = new Map(prev.decisions.map((d) => [d.securityId, d.product_eligibility]));
  assert.equal(c.changes.length, c.counts.changes);
  for (const ch of c.changes) assert.equal(pm.get(ch.securityId), ch.from, ch.securityId);
  assert.ok(c.changes.every((ch) => ch.reasonAfter), "jeder Wechsel mit Grund");
});

test("EG-7 · Zugaenge zur Mitgliedschaft nur mit Freigabe je securityId; fehlende freigegebene Zugaenge und Abgaenge bleiben rot", () => {
  const plus = [...base, ["ref_NEU1", "ELIGIBLE"], ["ref_NEU2", "ELIGIBLE"]];
  const ohne = evaluate({ prev: doc(base), next: doc(plus), prevUniverse: uni(900), nextUniverse: uni(902), limits: LIMITS });
  assert.match(ohne.failures.join(), /universeMembersChanged 2 > 0/);
  const approval = { id: "t", prevSha256: "x", changes: [], membersAdded: ["ref_NEU1", "ref_NEU2"], productUniverseAfter: 902 };
  const mit = evaluate({ prev: doc(base), next: doc(plus), prevUniverse: uni(900), nextUniverse: uni(902), limits: LIMITS, approval, prevSha256: "x" });
  assert.equal(mit.decision, "COMMIT", mit.failures.join());
  assert.equal(mit.counted.universeMembersChanged, 0);
  assert.equal(mit.approval.membersAdded, 2);
  const teil = evaluate({ prev: doc(base), next: doc([...base, ["ref_NEU1", "ELIGIBLE"]]), prevUniverse: uni(900), nextUniverse: uni(901), limits: LIMITS,
    approval: { ...approval, productUniverseAfter: 901 }, prevSha256: "x" });
  assert.match(teil.failures.join(), /freigegebene Zugaenge fehlen \(ref_NEU2\)/);
  const weg = evaluate({ prev: doc(base), next: doc([...base.slice(1), ["ref_NEU1", "ELIGIBLE"], ["ref_NEU2", "ELIGIBLE"]]), prevUniverse: uni(900), nextUniverse: uni(901),
    limits: LIMITS, approval: { ...approval, productUniverseAfter: 901 }, prevSha256: "x" });
  assert.match(weg.failures.join(), /universeMembersChanged 1 > 0/, "ein Abgang bleibt rot, auch mit freigegebenen Zugaengen");
});

test("EG-8 · Erweiterung rechnet die Eignung gegen die Mitgliedsdatei im Repo-Pfad (verify-company-master prueft den gespeicherten Pfad)", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  assert.match(wf, /echo "ELIG_UNIVERSE=quant\/data\/market\/scale\/universe-FULL_UNIVERSE\.json"/);
  assert.doesNotMatch(wf, /ELIG_UNIVERSE=\$X\//, "kein Runner-Pfad als Mitgliedsdatei");
});

test("EG-9 · Erweiterung baut den Stamm mit dem Standard-Bestand im Repo (kein --baseline auf einen Runner-Pfad)", () => {
  const wf = readFileSync(join(ROOT, ".github/workflows/security-master-eligibility.yml"), "utf8");
  assert.doesNotMatch(wf, /--baseline "\$X\//, "Stamm-Abgleich speichert sonst den Runner-Pfad (SM60/SM62)");
  const cp = wf.indexOf('cp "$X/scale/universe-FULL_UNIVERSE.json" quant/data/market/scale/universe-FULL_UNIVERSE.json');
  const build1 = wf.indexOf('--out "$X/next1"');
  assert.ok(cp > 0 && build1 > cp, "erst in den Repo-Pfad kopieren, dann den Stamm bauen");
});

test("EG-10 · Tickerwechsel (ADR-009): registrierter Austausch Vorgaenger -> Nachfolger zaehlt nicht, jeder andere Wechsel schon", () => {
  const succ = { ref_T0: { from: "ref_T0", fromTicker: "T0", to: "ref_NEU", toTicker: "NEU", cik: "0000000007" } };
  const ciks = { T0: { cik: "0000000007" }, NEU: { cik: "0000000007" } };
  const swapped = base.map(([id, s]) => [id === "ref_T0" ? "ref_NEU" : id, s]);
  const r = evaluate({ prev: doc(base), next: doc(swapped), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS, successions: succ, cikByTicker: ciks });
  assert.equal(r.decision, "COMMIT"); assert.equal(r.counted.universeMembersChanged, 0);
  assert.deepEqual(r.successionReplacements, [{ from: "ref_T0", to: "ref_NEU" }]);
  // Ohne Register ist derselbe Austausch ein Abgang plus Zugang.
  assert.equal(evaluate({ prev: doc(base), next: doc(swapped), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS }).decision, "BLOCKED");
  // Ein fremder Zugang neben dem Austausch zaehlt weiter.
  const plus = [...swapped, ["ref_ANDERS", "EXCLUDED"]];
  const r2 = evaluate({ prev: doc(base), next: doc(plus), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS, successions: succ, cikByTicker: ciks });
  assert.equal(r2.counted.universeMembersChanged, 1); assert.equal(r2.decision, "BLOCKED");
  // Regel "gleiche CIK": fuehrt die CIK-Karte den neuen Ticker unter einer anderen oder keiner CIK, ist das Gate rot.
  const r3 = evaluate({ prev: doc(base), next: doc(swapped), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS, successions: succ,
                        cikByTicker: { T0: { cik: "0000000007" }, NEU: { cik: "0000000008" } } });
  assert.equal(r3.decision, "BLOCKED"); assert.match(r3.failures.join(" "), /CIK von NEU ist 0000000008/);
  assert.equal(evaluate({ prev: doc(base), next: doc(swapped), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS, successions: succ }).decision, "BLOCKED");
});

test("EG-11 · Dauerregel: genannte Zugaenge bis autoMembersAdded zaehlen nicht, alles andere schon", () => {
  assert.equal(LIMITS.autoMembersAdded, 25);
  const neu = Array.from({ length: 25 }, (_, i) => `ref_N${i}`);
  const next = [...base, ...neu.map((id) => [id, "ELIGIBLE"])];
  const r = evaluate({ prev: doc(base), next: doc(next), prevUniverse: uni(900), nextUniverse: uni(905), limits: LIMITS, autoAdded: { added: neu } });
  assert.equal(r.decision, "COMMIT", r.failures.join()); assert.equal(r.counted.universeMembersChanged, 0); assert.equal(r.autoMembersAdded, 25);
  // Ohne Nennung bleibt jeder Zugang ein Mitgliederwechsel.
  assert.equal(evaluate({ prev: doc(base), next: doc(next), prevUniverse: uni(900), nextUniverse: uni(905), limits: LIMITS }).decision, "BLOCKED");
  // Ein nicht genannter Zugang neben den genannten zaehlt weiter.
  const plus = [...next, ["ref_FREMD", "ELIGIBLE"]];
  const r2 = evaluate({ prev: doc(base), next: doc(plus), prevUniverse: uni(900), nextUniverse: uni(906), limits: LIMITS, autoAdded: { added: neu } });
  assert.equal(r2.counted.universeMembersChanged, 1); assert.equal(r2.decision, "BLOCKED");
  // Ueber der Grenze, genannt aber nicht angekommen, oder ein Abgang: rot.
  const viele = [...neu, "ref_N25"];
  const r3 = evaluate({ prev: doc(base), next: doc([...next, ["ref_N25", "ELIGIBLE"]]), prevUniverse: uni(900), nextUniverse: uni(906), limits: LIMITS, autoAdded: { added: viele } });
  assert.match(r3.failures.join(), /autoMembersAdded 26 > 25/);
  const r4 = evaluate({ prev: doc(base), next: doc(base), prevUniverse: uni(900), nextUniverse: uni(900), limits: LIMITS, autoAdded: { added: ["ref_WEG"] } });
  assert.match(r4.failures.join(), /Zugaenge der Dauerregel fehlen/);
  const r5 = evaluate({ prev: doc(base), next: doc(next.slice(1)), prevUniverse: uni(900), nextUniverse: uni(904), limits: LIMITS, autoAdded: { added: neu } });
  assert.match(r5.failures.join(), /universeMembersChanged 1 > 0/);
});

test("EG-NE · Rueckfall belegter Nicht-Aktie (Fall ATLCL, 30.11.2026): EXCLUDED:CONFIRMED_NON_EQUITY -> ELIGIBLE haelt an, mit Freigabe nicht", () => {
  const row = (id, s, r) => ({ securityId: id, product_eligibility: s, product_eligibility_reason: r });
  const d = (rows) => ({ counts: { universeMembers: rows.length }, decisions: rows });
  const rest = base.map(([id, s]) => row(id, s, s === "ELIGIBLE" ? "US_COMMON_EQUITY_ON_PRIMARY_VENUE" : "UNCONFIRMED:LISTING_INACTIVE"));
  const prev = d([...rest, row("ref_ATLCL", "EXCLUDED", "CONFIRMED_NON_EQUITY:DEBT"), row("ref_ETFX", "EXCLUDED", "CONFIRMED_NON_EQUITY:ETF")]);
  const next = d([...rest, row("ref_ATLCL", "ELIGIBLE", "US_COMMON_EQUITY_ON_PRIMARY_VENUE"), row("ref_ETFX", "EXCLUDED", "CONFIRMED_NON_EQUITY:ETF")]);
  const r = evaluate({ prev, next, prevUniverse: uni(900), nextUniverse: uni(901), limits: LIMITS });
  assert.equal(r.decision, "BLOCKED", "ein einzelner Rueckfall liegt unter allen Grenzen und muss trotzdem anhalten");
  assert.match(r.failures.join(), /Rueckfall belegter Nicht-Aktie.*ref_ATLCL \(CONFIRMED_NON_EQUITY:DEBT\)/);
  /* ein anderer Wiederaufnahme-Grund (z. B. Notierung wieder aktiv) bleibt ohne Freigabe moeglich */
  const prev2 = d([...rest, row("ref_X", "EXCLUDED", "UNCONFIRMED:LISTING_INACTIVE")]), next2 = d([...rest, row("ref_X", "ELIGIBLE", "US_COMMON_EQUITY_ON_PRIMARY_VENUE")]);
  assert.equal(evaluate({ prev: prev2, next: next2, prevUniverse: uni(900), nextUniverse: uni(901), limits: LIMITS }).decision, "COMMIT");
  /* mit Freigabeliste fuer genau diesen Wechsel: COMMIT */
  const approval = { id: "t", prevSha256: "x", productUniverseAfter: 901, changes: [{ securityId: "ref_ATLCL", from: "EXCLUDED", to: "ELIGIBLE" }] };
  assert.equal(evaluate({ prev, next, prevUniverse: uni(900), nextUniverse: uni(901), limits: LIMITS, approval, prevSha256: "x" }).decision, "COMMIT");
});
