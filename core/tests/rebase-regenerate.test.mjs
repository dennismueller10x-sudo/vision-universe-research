/* Neubau nach dem Rebase (Vertrag RB, Steuerung 28.11.2026).
   Lauf 46115731784 (SEC-Tageslauf) startete 06:15 auf dem alten Produktuniversum und schob um 06:29 Indizes und
   Aggregate daraus - ueber die Umfangsfolgen des Eignungslaufs von 06:25. Der Push liess bei einem Konflikt
   "Laufergebnis gewinnt", fuer abgeleitete Dateien falsch.

   Die Datenarten kommen aus der UF-Kette (einzige Wahrheit): PUSH_OWNED_PATHS des Folge-Schritts in
   security-master-eligibility.yml plus die Discover-Daten. Davon sind
     gemessen   discover-series*, intraday   - "Laufergebnis gewinnt" ist dort richtig (Kurse eines Laufs)
     abgeleitet alles andere (Universums-Indizes, Abdeckungs-Aggregate, Faehigkeiten, Namen, Discover)
   Vertrag:
   RB-1  die UF-Kette wird gelesen (die abgeleiteten Pfade enthalten Universum und Fundamentaldaten).
   RB-2  jeder Commit-Schritt eines anderen Workflows, der einen abgeleiteten UF-Pfad schreibt (ueber
         commit-and-push.sh oder push-with-retry.sh), nennt PUSH_REGENERATE_PATHS, die ihn abdecken, und PUSH_REGENERATE -
         oder steht in OFFEN. OFFEN darf nur kleiner werden: ein neuer Schritt ohne Neubau macht den Test rot, ein
         Eintrag, der inzwischen neu baut, ebenfalls (dann aus OFFEN streichen).
   RB-3  der SEC-Tageslauf (Anlass) baut mit denselben Erzeugern wie die Umfangsfolge neu.
   Nur Workflow-Text (TI-1). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF = join(ROOT, ".github/workflows");
const OWNER = "security-master-eligibility.yml";

/* Stand 29.11.2026: Schritte, die abgeleitete UF-Pfade noch ohne Neubau schreiben (Zahl = Anzahl gleichnamiger
   Schritte). Folge-PRs je Workflow; darf nur kleiner werden. */
const OFFEN = {
  "currency-fx-verify.yml#Berichte in den Zweig": 1,
  "europe-discover-refresh.yml#Commit producer-owned display artifacts": 1,
  "intraday-snapshots.yml#Commit und Push": 1,
  "market-data-refresh.yml#Commit und Push": 1,
  "multi-asset-data.yml#Bericht in den Zweig": 4,
  "pipeline-intraday.yml#Bericht in den Zweig": 1,
  "pipeline-weekly.yml#Commit und Push": 3,
  "research.yml#Veroeffentlichen": 1,
  "sec-consumer-fundamentals.yml#Commit und Push": 1,
  "sec-fundamentals-universe.yml#Messung committen": 1,
  "sec-fundamentals-universe.yml#Validierungsartefakte committen": 1,
  "security-master-weekly.yml#Commit (nur mit commit=true und Gate-Entscheidung COMMIT)": 1,
  "security-master-weekly.yml#Commit Metadaten-Korrektur (nur von Hand, Gate SKIP)": 1,
  "universe-master.yml#Ergebnis committen": 1
};

const flat = (t) => t.replace(/\\\n\s*/g, " ");
const ownerSrc = flat(readFileSync(join(WF, OWNER), "utf8"));
const folge = ownerSrc.match(/- name: Umfangsfolgen - Reihen[\s\S]*?PUSH_OWNED_PATHS:\s*(.+)/);
const DISCOVER = "discover" + "/data/"; // nur als Pfadname im Workflow-Text, gelesen wird kein Artefakt
const UF = folge ? folge[1].trim().split(/\s+/).concat([DISCOVER]) : [];
const GEMESSEN = UF.filter((p) => /discover-series|\/intraday\//.test(p));
const ABGELEITET = UF.filter((p) => !GEMESSEN.includes(p));

function befunde() {
  const offen = {};
  const ohne = [];
  for (const datei of readdirSync(WF).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    if (datei === OWNER) continue;
    for (const s of flat(readFileSync(join(WF, datei), "utf8")).split(/\n {6}- name: /).slice(1)) {
      if (!/commit-and-push\.sh|push-with-retry\.sh/.test(s)) continue;
      const name = s.split("\n")[0].trim();
      const schreibt = [...s.matchAll(/(git add[^\n]*|commit-and-push\.sh[^\n]*|PUSH_OWNED_PATHS[:=][^\n]*)/g)].map((m) => m[1]).join(" ");
      const treffer = ABGELEITET.filter((p) => schreibt.includes(p.replace(/\/$/, "")));
      if (!treffer.length) continue;
      const pfade = ((s.match(/PUSH_REGENERATE_PATHS:\s*"([^"]+)"/) || [])[1] || "").split(/\s+/).filter((x) => x && !x.startsWith("!"));
      const befehl = (s.match(/PUSH_REGENERATE:\s*"([^"]+)"/) || [])[1] || "";
      const fehlt = treffer.filter((p) => !befehl || !pfade.some((c) => p.startsWith(c) || c.startsWith(p)));
      const key = datei + "#" + name;
      if (fehlt.length) { offen[key] = (offen[key] || 0) + 1; ohne.push(key + " " + fehlt.join(",")); }
    }
  }
  return { offen, ohne };
}

test("RB-1 · die abgeleiteten Pfade kommen aus der UF-Kette", () => {
  assert.ok(folge, "Folge-Schritt der Umfangsfolge in " + OWNER + " nicht gefunden");
  for (const ende of ["/universe/", "/fundamentals/"]) assert.ok(ABGELEITET.some((p) => p.endsWith(ende)), ende);
  assert.ok(ABGELEITET.includes(DISCOVER));
  assert.ok(GEMESSEN.length >= 2, "gemessene Pfade (Kursreihen) nicht erkannt");
});

test("RB-2 · wer abgeleitete UF-Pfade schreibt, baut nach dem Rebase neu (OFFEN darf nur kleiner werden)", () => {
  const { offen, ohne } = befunde();
  for (const [key, n] of Object.entries(offen)) {
    assert.ok((OFFEN[key] || 0) >= n, "neuer Schritt ohne Neubau nach dem Rebase: " + ohne.filter((x) => x.startsWith(key)).join(" | "));
  }
  for (const [key, n] of Object.entries(OFFEN)) {
    assert.equal(offen[key] || 0, n, "OFFEN veraltet (baut inzwischen neu oder entfallen): " + key + " - Eintrag anpassen");
  }
});

test("RB-3 · der SEC-Tageslauf baut mit den Erzeugern der Umfangsfolge neu", () => {
  const s = flat(readFileSync(join(WF, "sec-fundamentals-daily.yml"), "utf8"));
  const befehl = (s.match(/PUSH_REGENERATE:\s*"([^"]+)"/) || [])[1] || "";
  for (const erzeuger of ["build-company-master.mjs", "build-universe-indexes.mjs", "build-issuer-master.mjs", "verify-company-master.mjs", "cli.py universe-follow"]) {
    assert.ok(befehl.includes(erzeuger), "Neubau ohne " + erzeuger);
    assert.ok(ownerSrc.includes(erzeuger), erzeuger + " steht nicht in der Umfangsfolge - Rezepte laufen auseinander");
  }
  const pfade = ((s.match(/PUSH_REGENERATE_PATHS:\s*"([^"]+)"/) || [])[1] || "").split(/\s+/);
  for (const p of ABGELEITET.filter((x) => /\/(universe|fundamentals)\/$/.test(x))) assert.ok(pfade.includes(p), "Neubau deckt " + p + " nicht ab");
  assert.match(s, /scripts\/ci\/commit-and-push\.sh/);
});
