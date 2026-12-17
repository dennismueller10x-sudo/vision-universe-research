import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const src = readFileSync(new URL("../app/chart.js", import.meta.url), "utf8");

test("RS-1 der Relay startet auch bei abgeschlossenem Vortags-Snapshot, wenn heute eine Sitzung läuft", () => {
  /* ohne den Relay entsteht keine Strom-Reihe: intradayView sieht keine heutigen Punkte, der Kopf bleibt der Vortagesschluss
     (Drei-Welten-Beleg 07.12.2026, NVDA 138,81 gegen live 129,32) */
  assert.match(src, /if \(st\.intraday && \(!st\.intraday\.snapshot\.regularComplete \|\| \(heute\(\) && st\.intraday\.snapshot\.sessionDate < heute\(\)\)\)\) startRelay\(\);/);
});

test("RS-2 die Bedingung bleibt eng: kein Relay ohne laufende heutige Sitzung und nie ohne Snapshot", () => {
  const m = /if \(st\.intraday && \(([^;]*)\)\) startRelay\(\);/.exec(src);
  assert.ok(m, "Bedingung vor startRelay gefunden");
  assert.match(m[1], /heute\(\)/, "heute() muss gesetzt sein");
  assert.match(m[1], /sessionDate < heute\(\)/);
  /* der alte Fall (Sitzung läuft, Snapshot unvollständig) bleibt */
  assert.match(m[1], /!st\.intraday\.snapshot\.regularComplete/);
});
