/* Zahlen und Wörter der Reihen (Fehlercheck 25.12.2026): Rangreihen haben keine Trefferzahl, „1 Aktie“ steht in der Einzahl, der Hinweis auf
   fehlende Kennzahlen gilt nicht für „Heute im Blick“, „Nr. 1“ stammt aus der Reihe selbst, die Suche kennt deutsche Themenwörter. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const lies = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const Reihen = require("../engines/reihen.js");
const Klartext = require("../engines/klartext.js");

test("Rangreihe heißt „Rangliste“, eine Filterreihe nennt ihre Zahl, 1 steht in der Einzahl", () => {
  const avail = { "momentum-leaders": 2549, "fallen-angels": 259, "selten": 1 };
  assert.equal(Reihen.countText(avail, "momentum-leaders"), "Rangliste");
  assert.equal(Reihen.countText(avail, "fallen-angels"), "259 Aktien");
  assert.equal(Reihen.countText(avail, "selten"), "1 Aktie");
  assert.equal(Reihen.countText(avail, "gibt-es-nicht"), "");
  assert.equal(Reihen.countNoun(2549), "2.549 Aktien");
});

test("Hinweis auf fehlende Kennzahlen: mit Tausenderpunkt, nicht bei „Heute im Blick“", () => {
  assert.equal(Reihen.coverageNote("im-blick", 2521), null);
  assert.equal(Reihen.coverageNote("fallen-angels", 0), null);
  assert.equal(Reihen.coverageNote("fallen-angels", 1234), "1.234 Titel sind für diese Reihe nicht entscheidbar (fehlende Kennzahl).");
  assert.equal(Reihen.coverageNote("fallen-angels", 1), "1 Titel ist für diese Reihe nicht entscheidbar (fehlende Kennzahl).");
});

test("„Nr. 1“ einer Strategie ist die erste Karte der Reihe selbst (meta.rows.first)", () => {
  assert.match(lies("scripts/discover/build-discover-data.mjs"), /first: row\.cards\[0\] \? row\.cards\[0\]\.symbol : null/, "der Erzeuger schreibt die erste Karte der Reihe mit");
  assert.doesNotMatch(lies("discover/ui/v3.js"), /dataset\.nr1/, "Nr. 1 nicht mehr aus den entdoppelten Startseitenflächen");
});

test("Suche: deutsche Wörter finden die Themenwelt, kurze nur als ganzes Wort", () => {
  const g = { VUDiscover: {}, QuantShell: { el() {} }, document: {} };
  g.window = g;
  vm.runInNewContext(lies("discover/ui/search.js"), g);
  const hit = g.VUDiscover.Search.themeHit, t = (slug) => ({ slug, title: "Defense & Aerospace", short: "Defense", line: "" });
  assert.equal(hit(t("defense-aerospace"), "rüstung"), true);
  assert.equal(hit(t("defense-aerospace"), "rüst"), true);
  assert.equal(hit(t("raumfahrt"), "rüstung"), false);
  assert.equal(hit(t("kuenstliche-intelligenz"), "ki"), true);
  assert.equal(hit(t("elektromobilitaet"), "e"), true, "Titeltreffer bleibt wie bisher");
});

test("Märkte: jeder Reiter hat sein eigenes Sprungziel", () => {
  const js = lies("discover/ui/v3.js"), block = js.match(/var BLOCKS7 = ([\s\S]*?\]\]\]);/);
  const ids = vm.runInNewContext(block[1]).map((b) => b[0]);
  assert.deepEqual([...ids], ["energie", "edelmetalle", "krypto", "zinsen", "devisen"]);
  const tabs = [...js.matchAll(/\['(aktien|energie|edelmetalle|krypto|zinsen|devisen)', ?'[^']+'\]/g)].map((m) => m[1]);
  assert.ok(tabs.length >= 4, "Reiter gefunden");
  for (const id of tabs) assert.ok(id === "aktien" || ids.includes(id), id);
});

test("Karussell auf der Startseite hält das senkrechte Scrollen nicht auf", () => {
  assert.doesNotMatch(lies("discover/ui/reihen.css"), /overscroll-behavior:contain/);
});

test("Abstand zum Jahreshoch nennt seine Basis: US misst gegen das Tageshoch, Europa gegen den höchsten Schluss", () => {
  const s = { symbol: "TST", companyName: "Test", signals: { nearHigh: true, momentumLeader: true }, metrics: { distanceTo52wHigh: -0.019, return6M: 0.6 } };
  assert.match(Klartext.karte(s, {}).zusatz, /^Nur 1,9\s% unter dem Jahreshoch \(Tageshoch\)$/);
  assert.match(Klartext.karte({ ...s, rawValues: { basis: "close" } }, {}).zusatz, /^Nur 1,9\s% unter dem Jahreshoch$/);
});
