/* Sprachschalter DE/EN (assets/vu-lang.js, assets/lang/en.js, aktie/en/): Zahlen behalten ihren Wert, Regeln setzen richtig ein,
   Unbekanntes bleibt deutsch, und jede Übersetzung trägt dieselben Zahlen wie ihr deutscher Text. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url), ROOT = new URL("../../", import.meta.url).pathname;
const L = require(ROOT + "assets/vu-lang.js");
require(ROOT + "assets/lang/en.js");
const D = globalThis.VULangData, T = L.translator();
T.add(D.texts);

test("LANG-1 Zahlen, Geld und Datum wechseln nur die Schreibweise", () => {
  for (const [de, en] of [["1.234,5", "1,234.5"], ["46,4 Mrd. $", "$46.4B"], ["−46,98 %", "−46.98%"], ["32,44 $", "$32.44"], ["30.12.2025", "Dec 30, 2025"], ["Dez 25", "Dec 25"], ["18 Mio. €", "€18M"], ["1.016", "1,016"]]) assert.equal(L.numbers(de), en, de);
});
test("LANG-2 Muster, Aufzählungen und Sätze", () => {
  assert.equal(T.say("1 Jahr · seit 30.12.2025"), "1 year · since Dec 30, 2025");
  assert.equal(T.say("KGV 15,6, Markt 19,6."), "P/E 15.6, market 19.6.");
  assert.equal(T.say("Platz 29 · Stärkste Aktien im Dow Jones"), "Rank 29 · Strongest stocks in the Dow Jones");
  assert.equal(T.say("STÄRKSTE AKTIEN IM DOW JONES"), "STRONGEST STOCKS IN THE DOW JONES");
});
test("LANG-3 Unbekanntes bleibt deutsch und wird gemeldet, nie halb übersetzt", () => {
  const s = "Zum Kurs von morgen gibt es keinen Eintrag";
  assert.equal(T.say(s), null);
  assert.ok(T.missing().includes(s));
});
test("LANG-4 Platzhalter stimmen überein", () => {
  for (const [k, v] of Object.entries(D.texts)) {
    const n = k.split("{x}").length - 1, used = (v.match(/\{x\}/g) || []).length, idx = [...v.matchAll(/\{(\d)\}/g)].map((m) => +m[1]);
    assert.ok(idx.length ? idx.every((i) => i <= n) && !used : used === n, k);
  }
});
test("LANG-5 Firmentexte: Liste vollständig, gleiche Zahlen wie im Deutschen", () => {
  const files = fs.readdirSync(ROOT + "aktie/en").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual([...D.firms].sort(), files);
  /* Ziffernfolgen ohne Trennzeichen; Monatszahlen stehen im Englischen als Wort. */
  const digits = (s) => (s.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
  for (const t of files) for (const [de, en] of Object.entries(JSON.parse(fs.readFileSync(`${ROOT}aktie/en/${t}.json`, "utf8")).texts)) {
    const want = new Set(digits(L.numbers(de))), have = new Set(digits(en));
    for (const n of want) assert.ok(have.has(n), `${t}: ${n} fehlt in „${en}“`);
    for (const n of have) assert.ok(want.has(n), `${t}: ${n} zu viel in „${en}“`);
  }
});
