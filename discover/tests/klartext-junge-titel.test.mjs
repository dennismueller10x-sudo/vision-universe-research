import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
const require = createRequire(import.meta.url);
const Klartext = require("../engines/klartext.js");

/* HYNE am 04.12.2026: 252 Tagesschluesse - Kurszahlen bis 6 Monate und eine Fuehrerschaftszahl, aber kein Zwoelfmonatskurs und
   keine Abschluesse. Keine Geschichte der Engine passt; die Karte hat dann keine Aussage und gehoert nicht in eine Reihe. */
const JUNG = {
  symbol: "JUNG", discoveryEligible: true,
  metrics: { return1M: -0.07, return3M: 0.059, return6M: 0.084, return12M: null, maxDrawdown252d: null, trendAlignment: 0.5,
             leadershipScore: 41, momentumScore: 37.8, relativeStrengthScore: 59.2 },
  signals: { new52WeekHigh: false, nearHigh: false, marketLeader: false, momentumLeader: false, relativeStrengthLeader: false,
             breakout: false, trendIntact: false }
};

test("KJ-1 junger Titel ohne Zwoelfmonatskurs und ohne Abschluesse: die Engine liefert keine Aussage (kein erfundener Satz)", () => {
  const k = Klartext.karte(JUNG, { rowId: "thema-banken-fintech" });
  assert.equal(k.story, null);
  assert.equal(k.storyId, null);
});

test("KJ-2 der Erzeuger laesst Titel ohne Aussage aus den Karten der Reihe (Trefferzahl unveraendert), damit verify-discover-data keine Karte ohne Aussage findet", () => {
  const src = readFileSync(new URL("../../scripts/discover/build-discover-data.mjs", import.meta.url), "utf8");
  assert.match(src, /const darstellbar = bereinigt\.filter\(\(s\) => !!Klartext\.karte\(s, \{ rowId: config\.id \}\)\.story\);[\s\S]*?const auswahl = darstellbar\.slice/);
  /* matched und members zaehlen weiter die ganze Reihe (der Titel gehoert dazu, er hat nur keine Karte) */
  assert.match(src, /matched: bereinigt\.length/);
  /* Ränge und Zugehörigkeiten bleiben die der ganzen Reihe (Memberships ändern sich nicht) */
  assert.match(src, /row\.members\.forEach\(\(symbol, index\) => \{\s*if \(index >= MEMBERSHIP_RANK_LIMIT\) return;/);
  assert.match(src, /rankingReason\(s, config, platz\.get\(s\), bereinigt\.length, scoreKey\)/);
});

test("KJ-3 mit Zwoelfmonatskurs bekommt derselbe Titel wieder eine Aussage (kein Dauerausschluss)", () => {
  const alt = JSON.parse(JSON.stringify(JUNG));
  alt.metrics.return12M = 0.12;
  const k = Klartext.karte(alt, { rowId: "thema-banken-fintech" });
  assert.ok(k.story, "mit 12M-Zahl passt mindestens eine Geschichte");
});
