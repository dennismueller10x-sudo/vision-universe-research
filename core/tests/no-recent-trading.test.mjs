/* Kein aktueller Handel (core/listing-staleness.js#noRecentTrading, QA 25.12.2026): A1OS, PSAN, HHFA. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const S = require("../listing-staleness.js");
const EuropeQuant = require("../../quant/engines/europe-quant.js");
const reihe = (n, flach) => Array.from({ length: n }, (_, i) => [S.addDays("2026-12-23", i - n + 1), i >= n - flach ? 21.6 : 20 + (i % 7) / 10]);

test("fortgeschriebener Kurs ab 15 Sitzungen, wenig gehandelte Titel bleiben", () => {
  const r = S.noRecentTrading(reihe(60, 21), { today: "2026-12-25" });
  assert.equal(r.code, "FLAT_CLOSE");
  assert.equal(r.text, "Kein aktueller Handel: Kurs seit 03.12.2026 unverändert");
  assert.equal(S.noRecentTrading(reihe(60, 9), { today: "2026-12-25" }), null);
});
test("beendete Reihe; Feiertage und ein fehlender Vergleichstag loesen nichts aus", () => {
  const p = reihe(60, 1);
  assert.equal(S.noRecentTrading(p, { today: "2027-01-15" }).code, "SERIES_ENDED");
  assert.match(S.noRecentTrading(p, { today: "2027-01-15" }).text, /letzter Kurs vom 23\.12\.2026/);
  assert.equal(S.noRecentTrading(p, { today: "2027-01-04" }), null);
  assert.equal(S.noRecentTrading(p), null);
  assert.equal(S.noRecentTrading([]), null);
});
test("Quant Europa: kein Score aus einem fortgeschriebenen Kurs, mit Grund", () => {
  const p = reihe(420, 21), a = EuropeQuant.assess({ points: p, sessions: p.map((x) => x[0]) });
  assert.equal(a.eligible, false);
  assert.deepEqual(a.reasons.map((r) => r.code), ["NO_RECENT_TRADING"]);
  assert.equal(EuropeQuant.assess({ points: reihe(420, 9), sessions: p.map((x) => x[0]) }).eligible, true);
});
