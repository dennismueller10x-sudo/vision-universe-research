/* Story im Chart (Owner 20./21.12.2026): eine Chartansicht für Technical und die Ideen-Seite.
   Statische Prüfung: sieben Schritte auf dem Technical-Chart, Start über #/chart/<T>?story=1, Ideen-Seite ohne eigene Chart-Bühne
   und ohne zweite Zone; die Technical-Karte der Ideen-Engine zeigt keine Kursmarken mehr. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../app.js", import.meta.url), "utf8");
const ideen = readFileSync(new URL("../ideen/index.html", import.meta.url), "utf8");

test("Story: sieben Schritte auf dem Chart mit 5 Jahren, Linien, Formation, Zonen, Volumen/RSI, Wendemarken, Kurz gesagt", () => {
  for (const t of ["Langfristig · ", "Trend · 1 Jahr", "\"Formation\"", "\"Zonen\"", "\"Volumen und Schwung\"", "\"Was es dreht\"", "\"Kurz gesagt\""]) assert.ok(app.includes("t: " + (t.startsWith("\"") ? t : "\"" + t)), "Schritt fehlt: " + t);
  assert.match(app, /range: "5Y", on: \["avg", "zones"\]/);
  assert.match(app, /if \(X\.story && !X\.st\.frozenSince\) global\.setTimeout/);
  assert.match(app, /story: route\.params && route\.params\.story/);
  assert.match(app, /function smaLast\(src, period, back\)/, "Story rechnet Linien direkt aus der Reihe");
});

test("Ideen-Seite: keine eigene Chart-Bühne, keine zweite Zone, Link auf die Story im Technical-Chart", () => {
  assert.match(ideen, /href="\/technical\/#\/chart\/\$\{T\}\?story=1"/);
  for (const id of ['id="tc"', 'id="src"', 'id="zt"', 'id="why"']) assert.ok(!ideen.includes(id), "Abschnitt noch da: " + id);
  assert.ok(!/\$\{chart\(x,W,H,st\)\}/.test(ideen), "eigener Chart noch gezeichnet");
  assert.ok(!app.includes('rows.push(["Zone der Methode"'), "Technical zeigt noch die Zone der Ideen-Engine");
});
