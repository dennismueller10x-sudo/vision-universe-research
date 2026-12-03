/* Veroeffentlicher und Boersenfenster (Steuerung 28.11.2026), Vertragstest PW.
   Am Fr 27.11. 16:47-17:59 UTC lief company-intelligence-profile-source (72 min). pages-release zaehlte den laufenden Lauf als
   "Veroeffentlicher" und machte jeden Takt zum Voll-Release (15-20 min statt ~4); die Auslieferung lag 15-25 min hinter dem
   Repository, der Intraday-Waechter war sechsmal rot (RUNBOOK §14). Ausgeloest hatte es #2456 (Takt 03:47 -> 16:47 UTC).
   Vertrag: Die Liste der Veroeffentlicher steht nur im Schritt "Veroeffentlicher seit dem Basis-Paket?" von pages-release.yml
   (einzige Wahrheit, hier gelesen, nicht nachgepflegt). Ein Workflow, dessen LAUFENDER Lauf dort zaehlt, darf im Boersenfenster
   (Mo-Fr 13:30-21:30 UTC, RUNBOOK §14) keinen Termin in core/registry/schedule.json haben. Geprueft wird der Start; ein Lauf, der
   davor beginnt und ins Fenster reicht, faellt nicht darunter (Dauer steht nicht im Register). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRegistry } from "../../scripts/core/schedule-registry.mjs";
import { leseCron, cronTrifft } from "../../worker-waker/src/zeitplan.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const WF = readFileSync(join(ROOT, ".github/workflows/pages-release.yml"), "utf8");
const REG = loadRegistry(ROOT);

/* Der Schritt steht im Job intraday-schnell. */
const JOB = WF.slice(WF.indexOf("\n  intraday-schnell:\n"), WF.indexOf("\n  deploy-schnell:\n"));
const PUBLISHERS = (JOB.match(/for wf in ([a-z0-9 -]+); do/) || [])[1]?.trim().split(/\s+/) || [];
/* Workflows mit eigener Regel (if/elif "$wf" = name): ihr LAUFENDER Lauf zaehlt nicht. */
const OHNE_LAUFT_NOCH = new Set([...JOB.matchAll(/(?:if|elif) \[ "\$wf" = ([a-z0-9-]+) \]/g)].map((m) => m[1]));
const ZAEHLT_LAUFEND = PUBLISHERS.filter((w) => !OHNE_LAUFT_NOCH.has(w));

const WOCHE = Date.UTC(2026, 10, 30); // Montag 30.11.2026 00:00 UTC
function imBoersenfenster(zeitMs) {
  const d = new Date(zeitMs), tag = d.getUTCDay(), min = d.getUTCHours() * 60 + d.getUTCMinutes();
  return tag >= 1 && tag <= 5 && min >= 13 * 60 + 30 && min < 21 * 60 + 30;
}
function startsImFenster(cron) {
  const c = leseCron(cron), treffer = [];
  for (let m = 0; m < 7 * 24 * 60; m++) { const t = WOCHE + m * 60000; if (imBoersenfenster(t) && cronTrifft(c, t)) treffer.push(new Date(t).toISOString().slice(0, 16)); }
  return treffer;
}

test("PW-1 · die Liste der Veroeffentlicher wird aus pages-release.yml gelesen (liest der Test noch das Richtige?)", () => {
  for (const w of ["company-intelligence-profile-source", "company-intelligence-refresh", "pages-release-marker"]) assert.ok(PUBLISHERS.includes(w), w + " fehlt in der Liste");
  assert.ok(OHNE_LAUFT_NOCH.has("company-intelligence-refresh") && OHNE_LAUFT_NOCH.has("company-intelligence-profile-source"));
  assert.ok(ZAEHLT_LAUFEND.length > 0 && !ZAEHLT_LAUFEND.includes("company-intelligence-profile-source"));
});

test("PW-2 · die Fenster-Pruefung erkennt den Fall vom 27.11. (16:47 UTC taeglich liegt im Fenster, 03:47 nicht)", () => {
  assert.ok(startsImFenster("47 16 * * *").length === 5, "Mo-Fr je ein Start");
  assert.equal(startsImFenster("47 3 * * *").length, 0);
  assert.equal(startsImFenster("30 21 * * *").length, 0, "21:30 gehoert nicht mehr zum Fenster");
  assert.equal(startsImFenster("29 13 * * *").length, 0);
});

test("PW-3 · kein Workflow, dessen laufender Lauf einen Voll-Release erzwingt, hat einen Termin im Boersenfenster", () => {
  for (const e of REG.entries) {
    const name = e.workflow.replace(/\.ya?ml$/, "");
    if (!ZAEHLT_LAUFEND.includes(name)) continue;
    const hits = startsImFenster(e.cron);
    assert.equal(hits.length, 0, e.id + " (" + e.cron + ") startet im Boersenfenster " + hits.slice(0, 2).join(", ") +
      ": sein laufender Lauf macht jeden Intraday-Takt zum Voll-Release (pages-release.yml, Schritt Veroeffentlicher)");
  }
});

/* profile-source im Boersenfenster (Steuerung 30.11.2026, Befund 17:22 UTC): Fehlschlag loest keinen Voll-Release aus, Erfolg nur ohne Marker. */
import { zaehlt } from "../../scripts/ci/profile-source-zaehlt.mjs";
const BASE = "2026-11-30T16:58:14Z";
const lauf = (conclusion, created, updated) => ({ status: "completed", conclusion, created_at: created, updated_at: updated });
const marker = (conclusion, updated) => ({ status: "completed", conclusion, created_at: updated, updated_at: updated, display_title: "Pages-Release-Marker (profile-source)" });
test("PW-5 · profile-source: ausserhalb des Fensters zaehlt jeder fertige Lauf nach dem Basis-Paket (wie bisher), im Fenster nur ein Erfolg ohne Marker", () => {
  const fehl = lauf("failure", "2026-11-30T16:47:09Z", "2026-11-30T17:22:00Z"), ok = lauf("success", "2026-11-30T16:47:09Z", "2026-11-30T17:40:00Z");
  const alt = lauf("success", "2026-11-30T12:00:00Z", "2026-11-30T12:50:00Z"), laeuft = { status: "in_progress", conclusion: null, created_at: "2026-11-30T16:47:09Z", updated_at: "2026-11-30T17:00:00Z" };
  assert.equal(zaehlt({ runs: [fehl], marker: [], baseAt: BASE, fenster: false }), 1, "ausserhalb: Fehlschlag zaehlt");
  assert.equal(zaehlt({ runs: [fehl, ok, alt, laeuft], marker: [], baseAt: BASE, fenster: false }), 2, "alt vor Basis und laufender zaehlen nicht");
  assert.equal(zaehlt({ runs: [fehl], marker: [], baseAt: BASE, fenster: true }), 0, "Fenster: Fehlschlag ist fail-closed, kein Voll-Release");
  assert.equal(zaehlt({ runs: [lauf("cancelled", "2026-11-30T16:47:09Z", "2026-11-30T17:22:00Z")], marker: [], baseAt: BASE, fenster: true }), 0, "Fenster: abgebrochen zaehlt nicht");
  assert.equal(zaehlt({ runs: [ok], marker: [marker("success", "2026-11-30T17:41:00Z")], baseAt: BASE, fenster: true }), 0, "Fenster: Erfolg mit Marker wartet bis 21:30 im Diff");
  assert.equal(zaehlt({ runs: [ok], marker: [], baseAt: BASE, fenster: true }), 1, "Fenster: Erfolg OHNE Marker bleibt Voll-Release (Rueckfall, nichts geht verloren)");
  assert.equal(zaehlt({ runs: [ok], marker: [marker("failure", "2026-11-30T17:41:00Z")], baseAt: BASE, fenster: true }), 1, "Marker gescheitert: Rueckfall");
  assert.equal(zaehlt({ runs: [ok], marker: [marker("success", "2026-11-30T15:00:00Z")], baseAt: BASE, fenster: true }), 1, "Marker eines frueheren Laufs gilt nicht");
});
test("PW-6 · pages-release.yml: Fenster wird mit imFenster() bestimmt, profile-source zaehlt ueber das Modul, der Marker von profile-source nicht im Fenster", () => {
  assert.match(JOB, /imFenster\(\)\?"ja":"nein"/);
  assert.match(JOB, /scripts\/ci\/profile-source-zaehlt\.mjs --runs=.*--marker=.*--base="\$BASE_AT" --fenster="\$FENSTER"/);
  assert.match(JOB, /elif \[ "\$wf" = pages-release-marker \]/);
  assert.match(JOB, /test\(\\"profile-source\\"\) \| not/);
  assert.ok(PUBLISHERS.includes("pages-release-marker") && PUBLISHERS.includes("company-intelligence-profile-source"), "beide bleiben Veroeffentlicher");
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
