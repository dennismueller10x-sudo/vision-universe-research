/* Folgekette nach einer Universumsaenderung (Lehre vom 05.11.2026, docs/neustart/A-infrastruktur.md).
   Aendert sich das Produktuniversum (eligibility.json), muessen die Erzeuger aller Artefakte, deren Umfang
   die oeffentliche Hygienepruefung am Produktuniversum misst, im selben Lauf nachziehen. Sonst ist main bis
   zum naechsten Datenlauf rot (131 ETFs in Discover-Reihen, Intraday und Technical-Signalen).
   Vertrag:
   - UF-1: nur security-master-eligibility.yml schreibt eligibility.json (ein Erzeuger, eine Folgekette).
   - UF-2: jedes Verzeichnis, das assert-public-data-hygiene.mjs am Produktumfang misst, zieht die Folgekette nach:
           es gehoert zu PUSH_OWNED_PATHS des Folge-Schritts, oder (technical-signals-v1) der Lauf stoesst die
           Materialisierung an. Eine neue umfangsgepruefte Datenart ohne Folge macht diesen Test rot.
   - UF-3: der Folge-Schritt laeuft nach jeder uebernommenen Eignung, ruft die Erzeuger (kein Abruf) und
           endet mit der Hygienepruefung.
   - UF-4: Andere Workflows, die eligibility.json nur lesen, sind erlaubt (kein falscher Alarm). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF_DIR = join(ROOT, ".github/workflows");
const ELIG = "quant/data/market/security-master/eligibility.json";
const OWNER = "security-master-eligibility.yml";
const HYGIENE = readFileSync(join(ROOT, "scripts/market/assert-public-data-hygiene.mjs"), "utf8");
const OWNER_SRC = readFileSync(join(WF_DIR, OWNER), "utf8");

/** Schritte eines Workflows grob in Bloecke ab "- name:" zerlegen. */
function steps(src) {
  const out = [];
  const re = /^ {6}- name: (.+)$/gm;
  const marks = [...src.matchAll(re)];
  marks.forEach((m, i) => out.push({ name: m[1].trim(), body: src.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : src.length) }));
  return out;
}
function ownedPaths(body) {
  const m = body.match(/PUSH_OWNED_PATHS:\s*(.+)$/m);
  return m ? m[1].trim().split(/\s+/) : [];
}
/** Schreibt dieser Workflow eligibility.json? (eigene Pfade oder git add) */
function writesEligibility(src) {
  for (const s of steps(src)) {
    if (ownedPaths(s.body).includes(ELIG)) return true;
    if (/git add[^\n]*security-master\/eligibility\.json/.test(s.body)) return true;
  }
  return false;
}
/** Verzeichnisse, die die Hygienepruefung am aufgeloesten Produktumfang misst. */
function scopedDirs() {
  const dirs = [];
  const re = /const (\w+) = join\(root, ((?:"[^"]+",?\s*)+)\);/g;
  const decls = [...HYGIENE.matchAll(re)];
  decls.forEach((d, i) => {
    const block = HYGIENE.slice(d.index, i + 1 < decls.length ? decls[i + 1].index : HYGIENE.length);
    if (!/resolveScope\(/.test(block)) return;
    const parts = [...d[2].matchAll(/"([^"]+)"/g)].map((x) => x[1]);
    dirs.push(parts.join("/") + "/");
  });
  return dirs;
}

const FOLLOW = steps(OWNER_SRC).find((s) => /^Umfangsfolgen - Reihen/.test(s.name));
const DISPATCH = steps(OWNER_SRC).find((s) => /^Umfangsfolgen - Materialisierung/.test(s.name));

test("UF-1 · nur security-master-eligibility.yml schreibt das Produktuniversum", () => {
  const writers = readdirSync(WF_DIR).filter((f) => /\.ya?ml$/.test(f))
    .filter((f) => writesEligibility(readFileSync(join(WF_DIR, f), "utf8")));
  assert.deepEqual(writers, [OWNER], "ein zweiter Schreiber von eligibility.json braucht dieselbe Folgekette");
});

test("UF-2 · jedes am Produktumfang gepruefte Verzeichnis zieht nach einer Universumsaenderung nach", () => {
  const dirs = scopedDirs();
  assert.ok(dirs.length >= 4, `Hygiene-Parser findet zu wenig umfangsgepruefte Verzeichnisse: ${dirs.join(", ")}`);
  assert.ok(dirs.includes("quant/data/product/technical-signals-v1/"), dirs.join(", "));
  assert.ok(FOLLOW, `${OWNER}: Schritt "Umfangsfolgen - Reihen …" fehlt`);
  const owned = ownedPaths(FOLLOW.body);
  const ohneFolge = dirs.filter((d) => {
    if (owned.some((p) => d.startsWith(p) || p.startsWith(d))) return false;
    if (d === "quant/data/product/technical-signals-v1/") {
      return !(DISPATCH && /gh workflow run product-intelligence-materialization\.yml/.test(DISPATCH.body));
    }
    return true;
  });
  assert.deepEqual(ohneFolge, [], "umfangsgepruefte Datenart ohne Folge im Eignungslauf: Erzeuger in den Umfangsfolgen-Schritt aufnehmen");
});

test("UF-3 · der Folge-Schritt laeuft nach jeder uebernommenen Eignung, nutzt die Erzeuger und prueft am Ende", () => {
  assert.ok(FOLLOW);
  assert.match(FOLLOW.body, /if: steps\.commit\.outputs\.changed == 'true'/);
  const erzeuger = [
    "scripts/universe/build-company-master.mjs",
    "scripts/universe/build-universe-indexes.mjs",
    "scripts/market/build-capability-matrix.mjs",
    "scripts/vu2/build-product-capabilities.mjs",
    "scripts/market/publish-discover-series.mjs --prune-only",
    "scripts/market/publish-long-series.mjs --prune-only",
    "scripts/market/ingest-intraday.mjs --index-only",
    "scripts/discover/build-discover-data.mjs",
    "scripts/discover/verify-discover-data.mjs",
  ];
  for (const e of erzeuger) assert.ok(FOLLOW.body.includes("node " + e), `Folge-Schritt ruft ${e} nicht`);
  assert.ok(FOLLOW.body.indexOf("assert-public-data-hygiene.mjs") > FOLLOW.body.indexOf("build-discover-data.mjs"),
    "Hygienepruefung muss nach den Erzeugern laufen");
  assert.match(FOLLOW.body, /scripts\/ci\/push-with-retry\.sh/);
  assert.ok(DISPATCH && /steps\.folgen\.outcome == 'success'/.test(DISPATCH.body), "Materialisierung nur nach erfolgreicher Folge");
  /* Verbraucher ausserhalb der Hygienepruefung: Vorsorge las Reihen ausgeschiedener ETFs aus den Discover-Reihen (05.11.2026) */
  const vorsorge = steps(OWNER_SRC).find((s) => /^Umfangsfolgen - Vorsorge/.test(s.name));
  assert.ok(vorsorge && /gh workflow run research\.yml[^\n]*-f teil=etf-universum[^\n]*nur_zusatz=true/.test(vorsorge.body), "Vorsorge-Ingest fehlt in der Folgekette");
  assert.match(vorsorge.body, /steps\.folgen\.outcome == 'success'/);
});

test("UF-4 · der Parser erkennt Schreiber, nicht Leser", () => {
  const leser = "    steps:\n      - name: lesen\n        run: |\n          python3 -c 'open(\"quant/data/market/security-master/eligibility.json\")'\n";
  const schreiber = "    steps:\n      - name: schreiben\n        env:\n          PUSH_OWNED_PATHS: quant/data/market/security-master/eligibility.json\n        run: git add $PUSH_OWNED_PATHS\n";
  const add = "    steps:\n      - name: add\n        run: git add quant/data/market/security-master/eligibility.json\n";
  assert.equal(writesEligibility(leser), false);
  assert.equal(writesEligibility(schreiber), true);
  assert.equal(writesEligibility(add), true);
});

test("UF-5 · nach der Umfangsfolge misst der Teil deckung Abnahme und Fundamentalschicht-Abgleich neu (Steuerung 19.11.2026)", () => {
  const s = steps(OWNER_SRC).find((x) => /pipeline-weekly/.test(x.body) && /deckung/.test(x.name));
  assert.ok(s, "kein Schritt, der pipeline-weekly Teil deckung anstoesst");
  assert.match(s.body, /if: steps\.folgen\.outcome == 'success'/, "nur nach erfolgreicher Umfangsfolge");
  assert.match(s.body, /gh workflow run pipeline-weekly\.yml --ref main -f teil=deckung/);
  const weekly = readFileSync(join(WF_DIR, "pipeline-weekly.yml"), "utf8");
  assert.match(weekly, /scripts\/diagnose\/coverage-delta\.mjs/, "deckung erklaert jede Abweichung je Titel vor dem Commit");
  assert.match(weekly, /python3 scripts\/quant\/cli\.py reconcile/, "deckung rechnet den Fundamentalschicht-Abgleich neu");
  assert.match(weekly, /Auf eine laufende Materialisierung warten[\s\S]*product-intelligence-materialization\.yml/,
    "deckung wartet auf eine laufende Materialisierung (sonst Halbstand in der Regressionssuite, Lauf 44473651117)");
});

test("UF-6 · die Umfangsfolge sichert jede zu loeschende Reihe privat, bevor sie loescht (Teil B2a)", () => {
  const s = steps(OWNER_SRC).find((x) => /--prune-only/.test(x.body));
  assert.ok(s, "kein Loeschschritt");
  const b = s.body, sichern = b.indexOf("scripts/market/backup-series.mjs --plan"), manifest = b.indexOf("VU_SERIES_BACKUP_MANIFEST=");
  for (const prune of ["publish-discover-series.mjs --prune-only", "publish-long-series.mjs --prune-only"]) {
    const i = b.indexOf(prune);
    assert.ok(sichern >= 0 && manifest > sichern && i > manifest, prune + " ohne vorherige Sicherung und Manifest");
  }
  assert.match(b, /VU_HISTORY_S3_BUCKET/, "ohne Speicherzugang keine Sicherung");
});

test("UF-7 · nur Umfangsfolgen: committete Eignung, keine Neuberechnung und kein Abruf; die Neuberechnung bleibt fail closed (21.11.2026)", () => {
  const st = steps(OWNER_SRC), by = (re) => st.find((x) => re.test(x.name));
  const nur = /!\(github\.event_name == 'workflow_dispatch' && !inputs\.zeitplan && inputs\.umfangsfolgen == true && inputs\.erweiterung == '' && inputs\.neuzugaenge != true && inputs\.approved_catchup != true\)/;
  assert.match(by(/^Neuer Stand/).body, nur, "Neuer Stand laeuft bei reinem Nachziehen nicht (kein Verzeichnisabruf)");
  assert.match(by(/^Gate/).body, nur, "Gate laeuft bei reinem Nachziehen nicht");
  assert.match(by(/^Ergebnis/).body, nur, "ohne Gate keine Fehlmeldung");
  const folgen = st.find((x) => /--prune-only/.test(x.body));
  assert.match(folgen.body, /inputs\.umfangsfolgen == true/, "der Folge-Schritt laeuft mit umfangsfolgen");
  assert.doesNotMatch(folgen.body, /RUNNER_TEMP\/elig\//, "der Folge-Schritt liest nicht den neu gerechneten Stand");
  /* Eine Erweiterung, die Dauerregel oder eine Freigabeliste rechnen immer neu und gehen durchs Gate. */
  assert.match(by(/^Erweiterung/).body, /inputs\.erweiterung != '' \|\| inputs\.neuzugaenge == true \|\| github\.event_name == 'workflow_run'/);
});

test("UF-8 · die Umfangsfolge legt Quellen ausgeschiedener Emittenten still, im selben Lauf (Steuerung 30.11.2026)", () => {
  assert.ok(FOLLOW);
  const aufruf = "python3 scripts/company_intelligence/retire_exited_sources.py --apply";
  const lauf = FOLLOW.body.split("run: |")[1] || "";
  assert.ok(lauf.includes(aufruf), "Folge-Schritt ruft retire_exited_sources.py nicht");
  // nach dem Company Master (load_universe liest quant/data/universe/instruments) und vor dem Commit
  assert.ok(lauf.indexOf(aufruf) > lauf.indexOf("scripts/universe/verify-company-master.mjs"), "nach dem Company Master");
  assert.ok(lauf.indexOf(aufruf) < lauf.indexOf("git commit -q -m"), "vor dem Commit der Umfangsfolge");
  // sources.json wird auch von Hand geaendert: nicht "Lauf gewinnt" (PUSH_OWNED_PATHS), sondern Neubau nach dem Rebase (RB-Vertrag)
  assert.ok(!ownedPaths(FOLLOW.body).includes("company-intelligence/config/sources.json"), "sources.json darf nicht zu PUSH_OWNED_PATHS gehoeren");
  assert.match(FOLLOW.body, /PUSH_REGENERATE_PATHS: "company-intelligence\/config\/sources\.json"/);
  assert.match(FOLLOW.body, /PUSH_REGENERATE: "python3 scripts\/company_intelligence\/retire_exited_sources\.py --apply"/);
  assert.ok(lauf.lastIndexOf(aufruf) > lauf.indexOf("git pull -q --rebase origin \"${GITHUB_REF_NAME}\"\n            node scripts/discover/build-discover-data.mjs"), "Stilllegung nach dem Rebase erneut (idempotent)");
  // der Erzeuger legt nur still: kein Loeschen, kein Abruf, kein Schreiben ausserhalb von sources.json
  const code = readFileSync(join(ROOT, "scripts/company_intelligence/retire_exited_sources.py"), "utf8").replace(/"""[\s\S]*?"""/g, "");
  assert.doesNotMatch(code, /urllib|requests|\.unlink\(|\.pop\(|\bdel \w/, "keine Abrufe, kein Loeschen");
  assert.equal([...code.matchAll(/write_text/g)].length, 1, "genau ein Schreibzugriff");
});

test("UF-9 · die Umfangsfolge friert den Beleg gekuerzter Titel ein, vor dem Commit und nach dem Rebase erneut (Steuerung 01.12.2026)", () => {
  assert.ok(FOLLOW);
  const lauf = FOLLOW.body.split("run: |")[1] || "";
  const aufruf = "node scripts/market/freeze-listing-cut-evidence.mjs --write";
  const alle = [...lauf.matchAll(new RegExp(aufruf.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "g"))].map((m) => m.index);
  assert.equal(alle.length, 2, "einmal vor dem Commit, einmal nach dem Rebase");
  assert.ok(alle[0] > lauf.indexOf("scripts/universe/verify-company-master.mjs"), "nach dem Company Master");
  assert.ok(alle[0] < lauf.indexOf("scripts/market/backup-series.mjs"), "vor dem Loeschen der Reihen, bevor der naechste Marktlauf den Bericht neu schreibt");
  assert.ok(alle[0] < lauf.indexOf("git commit -q -m"), "vor dem Commit der Umfangsfolge");
  assert.ok(alle[1] > lauf.indexOf("git pull -q --rebase origin \"${GITHUB_REF_NAME}\"\n            node scripts/discover/build-discover-data.mjs"), "nach dem Rebase erneut");
  assert.ok(alle[1] < lauf.indexOf("git commit -q --amend --no-edit"), "vor dem Amend");
  // nur neue Belegdateien werden aufgenommen; bestehende (eingefrorene) bleiben unangetastet
  assert.equal([...lauf.matchAll(/git ls-files --others --exclude-standard -- 'quant\/config\/listing-cut-evidence-\*\.json'/g)].length, 2);
  // der Beleg ist unveraenderlich: kein "Lauf gewinnt", kein Neubau nach dem Rebase (BAs PUSH_REGENERATE bleibt unveraendert)
  assert.ok(!ownedPaths(FOLLOW.body).some((p) => p.startsWith("quant/config")), "quant/config gehoert nicht zu PUSH_OWNED_PATHS");
  assert.match(FOLLOW.body, /PUSH_REGENERATE: "python3 scripts\/company_intelligence\/retire_exited_sources\.py --apply"/);
  // der Erzeuger entscheidet nichts ueber die Eignung: der Folge-Schritt ruft ihn, er liest nicht den neu gerechneten Stand
  assert.doesNotMatch(lauf.slice(alle[0], alle[0] + 200), /RUNNER_TEMP\/elig/);
});
