/* NEU-Etikett: firstSeen aus der frueheren Fassung (Reihen.carryFirstSeen). Reine Regel, ohne Live-Daten.
   Anlass 26.12.2026: Die Feiertags-Bar vom 25.12. wurde aus der Preiswahrheit entfernt (#3271), der Stand ist wieder der 24.12.;
   ein uebernommenes firstSeen 2026-12-25 laege nach dem Stand und hielt das Datentor (v3.test.mjs) an. */
import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const Reihen = require("../engines/reihen.js");

test("carryFirstSeen: ein Datum nach dem Stand gehoert zu einer zurueckgenommenen Sitzung und gilt nicht weiter", () => {
  assert.equal(Reihen.carryFirstSeen("2026-12-25", "2026-12-24"), null);
  assert.equal(Reihen.carryFirstSeen("2026-12-24", "2026-12-24"), "2026-12-24");
  assert.equal(Reihen.carryFirstSeen("2026-12-10", "2026-12-24"), "2026-12-10");
  assert.equal(Reihen.carryFirstSeen(null, "2026-12-24"), null);
  assert.equal(Reihen.carryFirstSeen(undefined, "2026-12-24"), null);
});
