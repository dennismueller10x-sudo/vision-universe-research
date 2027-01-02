/* Sprachschalter DE/EN (assets/vu-lang.js, assets/lang/en.js, aktie/en/): Zahlen behalten ihren Wert, Regeln setzen richtig ein,
   Unbekanntes bleibt deutsch, und jede Übersetzung trägt dieselben Zahlen wie ihr deutscher Text. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createRequire } from "node:module";
import { problem } from "../../scripts/lang/lib.mjs";
const require = createRequire(import.meta.url), ROOT = new URL("../../", import.meta.url).pathname;
const L = require(ROOT + "assets/vu-lang.js");
require(ROOT + "assets/lang/en.js");
const D = globalThis.VULangData, T = L.translator();
T.add(D.texts);

test("LANG-1 Zahlen, Geld und Datum wechseln nur die Schreibweise", () => {
  for (const [de, en] of [["1.234,5", "1,234.5"], ["46,4 Mrd. $", "$46.4B"], ["−46,98 %", "−46.98%"], ["32,44 $", "$32.44"], ["30.12.2025", "Dec 30, 2025"], ["Dez 25", "Dec 25"], ["18 Mio. €", "€18M"],["05.01.90", "Jan 5, 1990"], ["1.016", "1,016"]]) assert.equal(L.numbers(de), en, de);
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
test("LANG-3b Ein Muster lässt keinen deutschen Rest stehen", () => {
  const t = L.translator(); t.add({ "{x} und {x}": "{x} and {x}", "Wächst": "Growing", "verdient dabei gut": "earning well" });
  assert.equal(t.say("Wächst und verdient dabei Geld"), null);
  assert.equal(t.say("Wächst und verdient dabei gut"), "Growing and earning well");
});
test("LANG-4 Platzhalter stimmen überein", () => {
  for (const [k, v] of Object.entries(D.texts)) {
    const n = k.split("{x}").length - 1, used = (v.match(/\{x\}/g) || []).length, idx = [...v.matchAll(/\{(\d)\}/g)].map((m) => +m[1]);
    assert.ok(idx.length ? idx.every((i) => i <= n) && !used : used === n, k);
  }
});
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
test("LANG-5 Firmentexte: Liste vollständig, gleiche Zahlen wie im Deutschen", () => {
  const files = fs.readdirSync(ROOT + "aktie/en").filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5)).sort();
  assert.deepEqual([...D.firms].sort(), files);
  /* Ziffernfolgen ohne Trennzeichen; Monatszahlen stehen im Englischen als Wort. */
  const digits = (s) => (s.match(/\d+/g) || []).map(Number).sort((a, b) => a - b);
  /* Teile um eine *Hervorhebung* stehen einzeln; die Wortstellung kann eine Zahl in den Nachbarteil schieben. */
  const part = (t, de) => { const f = [`${ROOT}aktie/reel-content/${t}.json`, `${ROOT}aktie/reel-content/europa/${t}.json`].find((x) => fs.existsSync(x)); return !!f && new RegExp("\\*\\s*" + esc(de) + "|" + esc(de) + "\\s*\\*").test(fs.readFileSync(f, "utf8")); };
  for (const t of files) for (const [de, en] of Object.entries(JSON.parse(fs.readFileSync(`${ROOT}aktie/en/${t}.json`, "utf8")).texts)) {
    const want = new Set(digits(L.numbers(de))), have = new Set(digits(en));
    for (const n of want) assert.ok(have.has(n) || part(t, de), `${t}: ${n} fehlt in „${en}“`);
    for (const n of have) assert.ok(want.has(n) || part(t, de), `${t}: ${n} zu viel in „${en}“`);
  }
});
test("LANG-6 Modul-Wörterbücher: lesbar, Platzhalter stimmen, jedes Modul der Liste hat eine Datei", () => {
  const src = fs.readFileSync(ROOT + "assets/vu-lang.js", "utf8"), mods = new Set([...src.match(/var MODULE = (\{.*?\});/s)[1].matchAll(/: "([a-z]+)"/g)].map((m) => m[1]));
  const files = fs.readdirSync(ROOT + "assets/lang/en").map((f) => f.replace(/\.js$/, ""));
  assert.deepEqual([...mods].sort(), files.sort());
  for (const f of files) {
    const g = {}; new Function("globalThis", fs.readFileSync(`${ROOT}assets/lang/en/${f}.js`, "utf8"))(g);
    for (const [k, v] of Object.entries(g.VULangMore[0].texts)) assert.equal(problem(k, v), null, `${f}: ${k}`);
  }
});
test("LANG-7 Auf Deutsch lädt nichts davon: nur die Navigation kennt den Übersetzer, und nur bei Englisch", () => {
  const nav = fs.readFileSync(ROOT + "assets/site-navigation.js", "utf8");
  assert.match(nav, /if \(lang === 'en' && document\.readyState === 'loading'/);
  assert.doesNotMatch(fs.readFileSync(ROOT + "aktie/index.html", "utf8") + fs.readFileSync(ROOT + "discover/index.html", "utf8"), /vu-lang\.js|lang\/en/);
});

test("LANG-8 Die Wortsuche in Technical versteht die englischen Beispielsätze", () => {
  const QT = createRequire(import.meta.url)("../../quant/engines/technical/query-text.js");
  const g = {}; new Function("globalThis", fs.readFileSync(`${ROOT}assets/lang/en/technical.js`, "utf8"))(g);
  const rules = g.VULangMore[0].ask;
  // gleiche Ersetzung wie VULang.ask in assets/vu-lang.js
  const ask = (s) => rules.reduce((t, r) => t.replace(new RegExp("(^|[^\\p{L}\\d])(?:" + r[0] + ")(?![\\p{L}\\d])", "giu"), (...a) => a[1] + r[1].replace(/\$(\d)/g, (x, i) => a[+i + 1] || "")), s);
  const both = [["Dreieck über der 200-Tage-Linie mit steigendem Volumen", "Triangle above the 200-day average with rising volume"],
    ["Bestätigter Ausbruch mit Volumenspitze und RSI unter 75", "Confirmed breakout with volume spike and RSI below 75"],
    ["Doppelboden oder Keil über der 50-Tage-Linie", "Double bottom or wedge above the 50-day average"],
    ["Golden Cross in den letzten 10 Tagen", "Golden cross in the last 10 days"]];
  for (const [de, en] of both) { const p = QT.parse(ask(en)); assert.ok(p.ok, en); assert.equal(p.canonical, QT.parse(de).canonical, en); }
  assert.equal(ask("aboveSma200 und rsi14 < 40"), "aboveSma200 und rsi14 < 40");
});
