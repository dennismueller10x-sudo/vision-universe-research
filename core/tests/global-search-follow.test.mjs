/* Globale Suche zieht nach dem Rebase nach (Vertrag GS, Steuerung 11.12.2026).
   GLOBAL.json (globale Suche) und home.json (Startseite) fassen die US-Suche (Discover-Erzeuger) und die
   Europa-Veroeffentlichung (eigener Erzeuger) zusammen. Am 10.12. setzte der Marktdaten-Refresh (1d4fd1fcbb) nach dem
   Europa-Hand-Lauf neu auf, loeste den Konflikt in GLOBAL.json nach eigenem Stand auf und schob eine Suche aus dem
   alten Europa-Katalog (asOf, catalogSha256); producer-ownership.test.mjs wurde auf main rot.
   Vertrag:
   GS-1  jeder Commit-Schritt (push-with-retry.sh oder commit-and-push.sh), der GLOBAL.json schreibt (git add oder
         PUSH_OWNED_PATHS mit dem Discover-Datenverzeichnis, seinem search-Ordner oder der Datei selbst), nennt PUSH_REGENERATE_PATHS, die
         GLOBAL.json abdecken, und einen PUSH_REGENERATE mit global-search-index.mjs oder build-discover-data.mjs - oder
         steht in OFFEN. OFFEN darf nur kleiner werden.
   GS-2  der Europa-Lauf und der Marktdaten-Refresh erfuellen GS-1 (Anlass).
   Nur Workflow-Text (TI-1). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF = join(ROOT, ".github/workflows");
const GLOBAL = "discover" + "/data/search/GLOBAL.json"; // Pfadname im Workflow-Text, gelesen wird kein Artefakt
const ERZEUGER = /global-search-index\.mjs|build-discover-data\.mjs/;

/* Stand 11.12.2026: Schritte, die GLOBAL.json noch ohne Neubau nach dem Rebase schreiben (Zahl = Anzahl gleichnamiger
   Schritte). Ein Konflikt in GLOBAL.json bricht dort den Push ab (kein eigener Stand), er schiebt also keine veraltete
   Suche still; Folge-PRs je Workflow, darf nur kleiner werden. */
const OFFEN = {
  "pipeline-weekly.yml#Commit und Push": 2,
  "security-master-eligibility.yml#Umfangsfolgen - Reihen ausserhalb des Umfangs entfernen (Erzeuger, kein Abruf)": 1
};

const flat = (t) => t.replace(/\\\n\s*/g, " ");
const ohneKommentar = (s) => s.split("\n").filter((l) => !/^\s*#/.test(l)).join("\n");
const deckt = (pfad) => { const p = pfad.replace(/\/$/, ""); return GLOBAL === p || GLOBAL.startsWith(p + "/"); };

function befunde() {
  const offen = {}, ohne = [], erfuellt = [];
  for (const datei of readdirSync(WF).filter((n) => /\.ya?ml$/.test(n)).sort()) {
    for (const roh of flat(readFileSync(join(WF, datei), "utf8")).split(/\n {6}- name: /).slice(1)) {
      const s = ohneKommentar(roh);
      if (!/commit-and-push\.sh|push-with-retry\.sh/.test(s)) continue;
      const name = roh.split("\n")[0].trim();
      const schreibt = [...s.matchAll(/(git add[^\n]*|for pfad in[^\n]*|PUSH_OWNED_PATHS[:=][^\n]*)/g)].map((m) => m[1]).join(" ");
      const tokens = [...schreibt.matchAll(/(!?)(discover\/data(?:\/[\w.\-\/]*)?)/g)].filter((m) => !m[1]).map((m) => m[2]);
      if (!tokens.some(deckt)) continue;
      const pfade = ((s.match(/PUSH_REGENERATE_PATHS:\s*"([^"]+)"/) || [])[1] || "").split(/\s+/).filter((x) => x && !x.startsWith("!"));
      const befehl = (s.match(/PUSH_REGENERATE:\s*"([^"]+)"/) || [])[1] || "";
      const key = datei + "#" + name;
      if (pfade.some(deckt) && ERZEUGER.test(befehl)) erfuellt.push(key);
      else { offen[key] = (offen[key] || 0) + 1; ohne.push(key); }
    }
  }
  return { offen, ohne, erfuellt };
}

test("GS-1 · wer GLOBAL.json schreibt, baut die globale Suche nach dem Rebase neu (OFFEN darf nur kleiner werden)", () => {
  const { offen, ohne } = befunde();
  for (const [key, n] of Object.entries(offen)) assert.ok((OFFEN[key] || 0) >= n, "neuer Schritt ohne Neubau der globalen Suche: " + key + " (alle: " + JSON.stringify(offen) + ")");
  for (const [key, n] of Object.entries(OFFEN)) assert.equal(offen[key] || 0, n, "OFFEN veraltet (baut inzwischen neu oder entfallen): " + key + " - Eintrag anpassen");
});

test("GS-2 · Europa-Lauf und Marktdaten-Refresh bauen die globale Suche nach dem Rebase neu", () => {
  const { erfuellt } = befunde();
  for (const key of ["europe-discover-refresh.yml#Commit producer-owned display artifacts", "market-data-refresh.yml#Commit und Push"]) assert.ok(erfuellt.includes(key), key);
});
