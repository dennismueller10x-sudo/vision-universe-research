/* Schnellweg-Auslieferung (Vertragstest PW). PW-1 bis PW-3, PW-5 und PW-6 galten den Veroeffentlichern von Company Intelligence
   im Boersenfenster (Steuerung 28./30.11.2026); mit der Abschaltung (Owner 17.12.2026) entfiel der Schritt "Veroeffentlicher seit
   dem Basis-Paket?" in pages-release.yml samt scripts/ci/profile-source-zaehlt.mjs. Es bleibt die Deploy-Frist (PW-4). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF = readFileSync(join(ROOT, ".github/workflows/pages-release.yml"), "utf8");

test("PW-1 · pages-release.yml kennt keine Veroeffentlicher-Pruefung mehr (Company Intelligence abgeschaltet)", () => {
  assert.doesNotMatch(WF, /Veroeffentlicher seit dem Basis-Paket|for wf in |profile-source-zaehlt/);
});

/* Deploy-Frist des Schnellwegs (Steuerung 30.11.2026): Am 30.11. hing "Deploy intraday fast path" 17:14:31-17:24:30 (10 min, bis zum
   Job-Timeout), die Auslieferung lag 15 min hinter dem Repository (Waechter 17:15 rot). Vertrag: eigene Frist (deploy-pages: timeout) kuerzer
   als der Job-Timeout; ein zweiter Versuch nur nach schnellem Scheitern, nie nach ausgeschoepfter Frist. */
const DEPLOY_JOB = WF.slice(WF.indexOf("\n  deploy-schnell:\n"), WF.indexOf("\n  indexnow:\n"));
test("PW-4 · deploy-schnell: Fristen unter dem Job-Timeout, zweiter Versuch auch nach ausgeschoepfter Frist (03.12.2026)", () => {
  const jobTimeout = Number((DEPLOY_JOB.match(/timeout-minutes: (\d+)/) || [])[1]);
  const fristen = [...DEPLOY_JOB.matchAll(/uses: actions\/deploy-pages@v4\s+with:\s+timeout: (\d+)/g)].map((m) => Number(m[1]));
  assert.equal(fristen.length, 2, "beide Deploy-Versuche haben eine eigene Frist");
  for (const f of fristen) assert.ok(f >= 120000 && f <= 300000, "Frist " + f + " ms: nicht kuerzer als 2 min und nicht laenger als 5 min");
  const wait = Math.max(...[...DEPLOY_JOB.matchAll(/echo "wait=(\d+)"/g)].map((m) => Number(m[1])));
  assert.ok((fristen[0] + fristen[1]) / 60000 + wait / 60 + 1 < jobTimeout, "beide Fristen + laengste Wartezeit + 1 min passen vor dem Job-Timeout (" + jobTimeout + " min)");
  assert.match(DEPLOY_JOB, /echo "retry=true" >> "\$GITHUB_OUTPUT"/, "zweiter Versuch immer, auch nach ausgeschoepfter Frist");
  assert.doesNotMatch(DEPLOY_JOB, /if \[ "\$d" -lt 90 \]; then echo "retry=true"/, "kein zweiter Versuch mehr nur nach schnellem Scheitern");
  assert.match(DEPLOY_JOB, /steps\.dauer\.outputs\.retry == 'true'/);
  assert.match(DEPLOY_JOB, /id: deployment2\n\s+if: steps\.dauer\.outputs\.retry == 'true'/);
  assert.doesNotMatch(DEPLOY_JOB.slice(DEPLOY_JOB.indexOf("id: deployment2")), /continue-on-error/, "scheitert auch der zweite Versuch, endet der Lauf rot");
});
