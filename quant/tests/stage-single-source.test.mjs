/* EINE Schwellenquelle für Profil, Liste, Sätze und Kachel (Owner 30.11.2026, Befund der Prüfung vom 29.11.).
   Die Stufe einer Eigenschaft ist die der Engine: quant/engines/factor-evidence.js BANDS (factor-band-2.0.0), gezählt aus dem
   RANG des Werts unter den bewerteten Aktien derselben Eigenschaft - die Skala der Methodik-Seite (25 · 45 · 75 · 90).
   Vorher legte das Profil der Aktienseite dieselben Grenzen auf den Profilwert selbst („74 Mittel“ neben „stark“ in der Liste).
   Kein Score, kein Rang, keine Formel ändert sich; geprüft wird nur, dass die Darstellung keine zweite Skala führt. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const read = (f) => readFileSync(join(ROOT, f), "utf8");
const FE = require("../engines/factor-evidence.js");
const PV = require("../engines/plain-verdict.js");
const VM = require("../app/view-model.js");
const UI = require(join(ROOT, "assets", "vu-ui.js"));
const STOCK = read("quant/app/page-stock.js"), PAGES = read("quant/app/pages.js"), METHOD = read("quant/app/page-method.js");

test("die Grenzen stehen in der Engine; View-Model, Profil-Marken und Methodik-Seite nennen dieselben", () => {
  const mins = FE.BANDS.map((b) => b.min).filter((m) => m > 0).sort((a, b) => a - b);
  assert.deepEqual(mins, [25, 45, 75, 90]);
  for (const b of FE.BANDS) assert.equal(VM.BAND_MIN[b.id], b.min, b.id);
  assert.deepEqual(UI.PROFILE.marks, mins);
  assert.match(METHOD, /<b>Rang 0 %<\/b><b>25<\/b><b>45<\/b><b>75<\/b><b>90<\/b>/, "die Methodik-Seite nennt die Skala als Rang");
  /* Das Wort der Stufe: VUUI.PROFILE.stage, gelesen an der unteren Grenze der Engine-Stufe. */
  assert.deepEqual(FE.BANDS.map((b) => UI.PROFILE.stage(VM.BAND_MIN[b.id])), ["Sehr stark", "Stark", "Mittel", "Schwach", "Sehr schwach"]);
});

test("Stufe aus dem Rang, nicht aus dem Wert: 74 kann stark sein, 57 Mittelfeld (NVDA am 27.11.2026)", () => {
  /* Werte und Positionen wie im Artefakt: Ruhig 74,15 auf Rang 77,1; Kurs 56,73 auf Rang 55,1. */
  const risk = VM.factorView({ id: "risk", state: "AVAILABLE", score: 74.15, position: 77.1, positionUniverse: 4863, components: [] });
  const momentum = VM.factorView({ id: "momentum", state: "AVAILABLE", score: 56.73, position: 55.1, positionUniverse: 4863, components: [] });
  assert.deepEqual([risk.band, risk.tone], ["STRONG", "good"]);
  assert.deepEqual([momentum.band, momentum.tone], ["NEUTRAL", "neutral"]);
  assert.equal(UI.PROFILE.stage(Math.round(risk.score)), "Mittel", "so stand es vorher im Profil: die Grenzen auf dem Wert");
  /* Liste (proCon) und Zähler (plain-verdict) lesen dieselbe Stufe. */
  const pc = VM.proCon([risk, momentum]);
  assert.deepEqual([pc.pro.map((i) => i.factorId), pc.middle.map((i) => i.factorId), pc.con.length], [["risk"], ["momentum"], 0]);
  const u = PV.urteil([risk, momentum]);
  assert.deepEqual([u.stark, u.mittel, u.schwach], [1, 1, 0]);
  /* Ohne Rang keine Stufe - und nichts, was als stark oder schwach gezählt wird. */
  const ohne = VM.factorView({ id: "risk", state: "AVAILABLE", score: 91, components: [] });
  assert.deepEqual([ohne.band, ohne.tone], [null, "unknown"]);
});

test("die Aktienseite führt keine eigene Skala auf dem Profilwert", () => {
  assert.doesNotMatch(STOCK, /(?:score|\bv) *(?:>=|<) *(?:25|45|75|90)\b/, "keine Stufen-Grenze auf einem Wert");
  assert.doesNotMatch(STOCK, /PROFILE\.stage\((?:v|[a-z]+\.score)\)/, "kein Stufenwort aus dem Wert");
  assert.match(STOCK, /function stageKind\(f\) \{ return !f \|\| f\.state !== "AVAILABLE" \? "none" : f\.tone === "good" \? "strong" : f\.tone === "bad" \? "weak" : f\.tone === "neutral" \? "mid" : "none"; \}/);
  assert.match(STOCK, /function stageWord\(f\) \{[^}]*U\.PROFILE\.stage\(VM\.BAND_MIN\[f\.band\]\)/);
  /* Profil: Balken, Pille und vorgelesene Stufe aus der Stufe der Eigenschaft. */
  assert.match(STOCK, /stageKind\(by\[k\]\) === "strong" \? " is-hi" : ""/);
  assert.match(STOCK, /qk-pill--' \+ stageTone\(by\[k\]\)/);
  /* Sätze: „Stärke“ und „Schwäche“ nur, wenn die Stufe es trägt. */
  assert.match(STOCK, /topKind === "strong" \? "Stärke" : "Höchster Rang"/);
  assert.match(STOCK, /if \(lowKind === "weak"\) rows\.push\(\["Schwäche"/);
  assert.match(STOCK, /else if \(lowKind === "mid"\) rows\.push\(\["Niedrigster Rang"/);
  assert.doesNotMatch(STOCK, /rows\.push\(\["Schwäche", [^\n]*midSay/, "ein Wert im Mittelfeld heißt nie Schwäche");
  /* Der Erklärtext nennt die Regel mit den Grenzen der Engine statt „stark ab 75“. */
  assert.doesNotMatch(STOCK, /stark ab 75|schwach unter 45/);
  assert.match(STOCK, /"höher als " \+ VM\.BAND_MIN\.STRONG \+ " % der bewerteten Aktien bei dieser Eigenschaft, schwach: unter " \+ VM\.BAND_MIN\.NEUTRAL \+ " %"/);
});

test("zwei Grundgesamtheiten sind beschriftet: Rang je Eigenschaft und Platz des Gesamtwerts", () => {
  assert.match(STOCK, /" · Stufe nach Rang unter bis zu " \+ total\.toLocaleString\("de-DE"\)/);
  assert.match(STOCK, /Platz unter den " \+ m\.of\.toLocaleString\("de-DE"\) \+ " Aktien mit genug gemessenen Eigenschaften für einen Durchschnitt"/);
  assert.match(STOCK, /der Rang je Eigenschaft im Profil zählt dagegen jede Aktie mit diesem einen Wert, bis zu /);
  /* Owner 19.12.2026: Quant Score auf der Kachel, Erklärung nur im Hilfe-Knopf, kein Fließtext darunter. */
  assert.match(STOCK, /var label = w \? "Quant Score" : "Gesamtwert \(Durchschnitt\)"/);
  assert.match(STOCK, /Der Platz zählt die " \+ x\.of\.toLocaleString\("de-DE"\) \+ \(vm\.rankHref \? " europäischen" : " US-"\).*mit Quant Score, dieselbe Reihenfolge wie in der Rangliste dieser Region/);
  assert.match(STOCK, /\(help \? "" : '<p class="qk-mean-note">'/);
  assert.doesNotMatch(STOCK, /" · Rang unter " \+ total/);
});

test("Faktor-Landkarte der Startseite: das Erklärfenster nennt die Stufe nach dem Rang", () => {
  assert.doesNotMatch(PAGES, /PROFILE\.stage\(v\)/);
  assert.match(PAGES, /data-b="' \+ qpEsc\(\(rowBy\._dist && VM\.bandIn\(rowBy\._dist\[id\], v\)\) \|\| ""\)/);
  assert.match(PAGES, /U\(\)\.PROFILE\.stage\(VM\.BAND_MIN\[b\.dataset\.b\]\)/);
});
