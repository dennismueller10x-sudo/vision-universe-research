/* Formationen im Chart mit Preismarken und Gegenprobe (Owner 17.12.2026 Punkt 1 + 2; Design und Icon-Regel 19.12.2026).
   Statische Prüfung des Aufbaus: Ebene im Tageschart, Marken in Wortwahl „laut Methode“, Gegenprobe aus formation-evidence.json,
   Kacheln mit Icons, die ein Fenster öffnen, und die Desktop-Form auf dem Telefon (quant/app/chart.js, Option overview). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("technical/app.js", "utf8");
const css = readFileSync("technical/technical.css", "utf8");
const chart = readFileSync("quant/app/chart.js", "utf8");
const simple = app.slice(app.indexOf("function renderSimple("), app.indexOf("function zoneCard("));

test("Formationen: eigene Ebene, zu Beginn an, nur im Tageschart, ohne Trendlinien; ohne gültige die zuletzt erkannte blass", () => {
  assert.match(app, /var simple = \{[^}]*muster: true/);
  assert.match(simple, /tog\("muster", "Formationen"\)/);
  assert.match(simple, /var LAYER_KEYS = \["muster",/);
  assert.match(simple, /if \(simple\.muster && dailyGrain\) \{ var muNote = paintMuster\(/);
  assert.match(simple, /var MU = muAll\.filter\(function \(f\) \{ return f\.state !== "INVALIDATED"; \}\)\.slice\(0, 3\)/);
  assert.match(simple, /var MU_SKIP = \{ TRENDLINE: 1 \}/);
  assert.match(simple, /var MU_PAST = MU\.length \? \[\] : /);
  assert.match(simple, /"Gerade keine gültige Formation"/);
  assert.match(simple, /if \(past \|\| !isNum\(L\[0\]\)/, "keine Marken für eine ungültige Formation");
  assert.match(simple, /function zoneTurns\(\)/, "Was es dreht fällt auf die Zonen zurück");
});

test("Marken laut Methode: bestätigt/ungültig, kein Stopp- oder Kursziel-Wort", () => {
  for (const w of ["bestätigt über", "bestätigt unter", "ungültig unter", "ungültig über", "52W-Hoch ", "52W-Tief "]) assert.ok(simple.includes(`"${w}`), w);
  const shown = (simple.match(/"[^"]*"/g) || []).join(" ");
  for (const bad of ["Kursziel", "Stopp", "Stop-Loss", "Kaufpunkt", "Verlustgrenze", "Einstieg"]) assert.ok(!shown.includes(bad), bad);
  assert.match(simple, /Keine Vorhersage, keine Empfehlung\./);
});

test("Gegenprobe: Urteil aus formation-evidence.json, unter der Mindestzahl kein Urteil, mit Forschungs-Hinweis", () => {
  assert.match(simple, /evidence\.byType\[f\.type\]/);
  assert.match(simple, /if \(!e\.published\) return \["few", "zu wenige Fälle"\]/);
  assert.match(simple, /e\.significant && \(muUp\(f\) \? e\.excess20Mean > 0 : e\.excess20Mean < 0\) \? \["held", "hielt"\] : \["none", "kein Vorteil belegt"\]/);
  assert.match(simple, /Forschung, nicht zertifiziert\. Keine Aussage über die Zukunft\./);
});

test("Icon-Kacheln öffnen ein Fenster (Owner 19.12.2026), keine KI-Stempel", () => {
  for (const t of ["Gegenprobe", "Preismarken", "Was es dreht"]) assert.match(simple, new RegExp(`muTile\\("[a-z]+", "[a-z]", "${t}"`));
  assert.match(simple, /"aria-haspopup": "dialog", onclick: open/);
  assert.match(simple, /muChips, storyBar, host, guideHost, legend, togs, muTiles,/);
  assert.ok(!/KI[ -]?(zweifelt|unsicher|Blick)/.test(simple), "keine KI-Stempel");
  for (const c of [".tc-mu-tiles", ".tc-mu-tile", ".tc-mu-ic", ".tc-mu-chip", ".tc-layers .tc-mu-tag"]) assert.ok(css.includes(c), c);
});

test("Telefon: Desktop-Form mit Fingerzoom (overview: 2 nur aus Technical)", () => {
  assert.match(simple, /zoom: true, fx: false,[\s\S]{0,200}overview: 2,/);
  assert.match(chart, /function scale\(\) \{ return o\.overview > 1 && mobile\(\) && !st\.zoom \? o\.overview : 1; \}/);
  assert.match(chart, /quant-chart-1\.5\.0/);
});

test("Volumen und RSI von Anfang an, abschaltbar, mit Einordnung in Worten (Owner 20.12.2026)", () => {
  assert.match(app, /var simple = \{[^}]*vol: true, ind: \{ rsi: true \} \};/);
  assert.match(simple, /tog\("vol", "Volumen"\)/);
  assert.match(simple, /if \(simple\.vol\) \{ var vp = volPane\(g, daily\);/);
  assert.match(simple, /"überkauft \(über 70\)"/);
  assert.match(simple, /"deutlich mehr Handel als üblich"/);
  assert.ok(css.includes(".tc-vol--up") && css.includes(".tc-pane-word"));
});

test("Entwurf 19.12.: Zeitleiste und Kacheln direkt unter dem Chart, Schrift wächst mit der Desktop-Form, RSI in Produktfarbe", () => {
  const src = readFileSync(new URL("../app.js", import.meta.url), "utf8"), css = readFileSync(new URL("../technical.css", import.meta.url), "utf8");
  assert.match(src, /\[storyCap, navStrip, muTiles, panes\]\.forEach/);
  assert.match(src, /function paintNav\(g, rangeId, K\)/);
  assert.match(src, /var K = layerScale\(svg, g\)/);
  assert.match(src, /paintMuster\(layer, top, g, plotBottom, right, K\)/);
  assert.match(src, /class: q \? "" : "tc-pane-ln"/);
  assert.match(css, /\.tc-layers \.tc-mu-name\{font-size:calc\(11\.5px \* var\(--k,1\)\)/);
  assert.match(css, /\.tc-pane-svg \.tc-pane-ln\{stroke:#000\}/);
});

test("Entwurf 19.12.: vier Kacheln 2×2 mit „Chart erklären“, Preisschilder mit Wort", () => {
  const src = readFileSync(new URL("../app.js", import.meta.url), "utf8");
  assert.match(src, /class: "tc-mu-tile tc-explain-btn", onclick: startGuide/);
  assert.match(src, /!VT\.ChartExplain \|\| muTiles \? null/);
  assert.match(src, /w: L\[1\] === "on" \? "Bestätigung " : "Ungültig "/);
});
