// Logik der Hedgefonds-Oberfläche (hedgefonds/app.js), aus der Quelle gelesen: die Datei ist ein Browser-Modul ohne Export.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const js = readFileSync(new URL("../../../hedgefonds/app.js", import.meta.url), "utf8");
const fn = (name) => { const m = js.match(new RegExp("\\n  function " + name + "\\([^]*?\\n  }\\n|\\n  function " + name + "\\([^\\n]*}\\n")); assert.ok(m, name); return m[0]; };
const { nextDeadline, periodDeadline, manyWord } = new Function(["filingDay", "nextDeadline", "periodDeadline", "manyWord"].map(fn).join("") + "return { nextDeadline, periodDeadline, manyWord };")();
const iso = (d) => [d.getFullYear(), ("0" + (d.getMonth() + 1)).slice(-2), ("0" + d.getDate()).slice(-2)].join("-");

test("Meldefrist 13F: Wochenende und Presidents' Day schieben auf den nächsten Werktag", () => {
  assert.equal(iso(periodDeadline("2026-09-30")), "2026-11-16", "14.11.2026 ist ein Samstag");
  assert.equal(iso(periodDeadline("2026-12-31")), "2027-02-16", "14.02.2027 Sonntag, 15.02. Presidents' Day");
  assert.equal(iso(periodDeadline("2026-06-30")), "2026-08-14", "Werktag bleibt");
  assert.equal(iso(periodDeadline("2026-03-31")), "2026-05-15");
  assert.equal(iso(nextDeadline(new Date(2026, 11, 25))), "2027-02-16");
  assert.equal(iso(nextDeadline(new Date(2026, 10, 15))), "2026-11-16", "am Wochenende läuft die Frist noch");
});

test("M10: Viele/Einige/Wenige misst den Anteil an den erfassten Fonds", () => {
  assert.equal(manyWord(17, 76)[1], "Viele");
  assert.equal(manyWord(5, 76)[1], "Einige");
  assert.equal(manyWord(1, 76)[1], "Wenige");
  assert.equal(manyWord(3, 0)[1], "Wenige", "ohne Bestand keine Übertreibung");
  assert.doesNotMatch(js, /holders\.length >= 100/);
});

test("M11: ausgestiegene Fonds zeigen den Wert der Aktie im Vorquartal, nicht das Gesamtdepot", () => {
  assert.match(fn("soldRow"), /val: usd\(h\.v\)/);
  assert.doesNotMatch(js, /val: usd\(f\.totalValueUSD\), chg: U\.verdict\("weak", "Verkauft"\)/);
});
