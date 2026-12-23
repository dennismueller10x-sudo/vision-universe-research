// ETF-Reel (vorsorge/ui/etf-reel.js): Szenen aus liste.json und Detaildatei, Wortwahl ohne Empfehlung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.VUReel = require("../../../aktie/reel.js");
const ER = require("../../../vorsorge/ui/etf-reel.js");
const R = globalThis.VUReel;

function serie(jahre) { // woechentlich, +8 % pro Jahr, Einbruch im dritten Jahr
  const w = [], n = jahre * 52; let v = 100;
  for (let i = 0; i < n; i++) { v *= i > 104 && i < 120 ? 0.98 : 1.0015; w.push(v); }
  return { von: "2018-01-05", bis: new Date(Date.parse("2018-01-05") + (n - 1) * 7 * 864e5).toISOString().slice(0, 10), w };
}
const r = { i: "IE00TEST0001", n: "Test MSCI World UCITS ETF (Acc)", el: "Test", kl: "Aktien", t: 0.2, ev: "T", hn: 1400, ix: "MSCI World", vz: 1, av: true, kgv: 22, pa5: 9.4 };
const d = { serie: serie(8), top10: 26.3, pstand: "2026-12-21",
  h: [["APPLE INC", 5.8], ["NVIDIA CORP", 3.7], ["MICROSOFT CORP", 3.7], ["AMAZON COM INC", 3], ["BROADCOM INC", 2.1], ["X", 1]],
  la: [["Vereinigte Staaten", 73], ["Japan", 5.6], ["Vereinigtes Königreich", 3.5], ["Ohne Angabe", 1]], se: [["Technologie", 31], ["Finanzen", 16]] };
const rows = [r, { ...r, i: "IE00TEST0002", n: "Billig MSCI World UCITS ETF", t: 0.12 }].concat(Array.from({ length: 60 }, (_, k) => ({ i: "X" + k, vz: 1, kl: "Aktien", kgv: 15 + k / 5 })));

test("ER-1 Reel hat Zeitreise, Jahre, Sparplan, Quiz und ETF-Karte", () => {
  const reel = ER.compose(r, d, null, rows);
  const kinds = reel.scenes.map((s) => s.kind);
  assert.deepEqual(kinds.slice(0, 4), ["cover", "weg", "jahre", "sparplan"]);
  for (const k of ["guess", "hundert", "welt", "list", "kgv", "finale"]) assert.ok(kinds.includes(k), k);
  assert.equal(reel.short, "Test MSCI World");
  assert.equal(reel.kartenName, "ETF-Karte");
  const fin = reel.scenes.at(-1);
  assert.equal(fin.quiz.optionen[fin.quiz.richtig], "USA");
  assert.equal(reel.scenes.find((s) => s.kind === "welt").tracks[0].rows.some((x) => x.name === "Ohne Angabe"), false);
  assert.ok(/1 von|von/.test(R.RENDER.jahre(reel.scenes.find((s) => s.kind === "jahre"), {})));
});

test("ER-2 Tiefpunkt und Erholung werden aus der Reihe gemessen", () => {
  const w = ER.weg(d.serie);
  assert.ok(w.tief.pct < -20 && w.tief.pct > -35);
  assert.ok(w.tief.monate >= 1);
  const sp = ER.sparplan(d.serie, 100);
  assert.equal(sp.ein, sp.monate * 100);
});

test("ER-3 günstigerer ETF auf denselben Index wird beschrieben", () => {
  const list = ER.compose(r, d, null, rows).scenes.find((s) => s.kind === "list");
  assert.ok(list.items.some((x) => /Gleicher Index/.test(x.kurz) && /0,12 %/.test(x.text)));
});

test("ER-4 Szenen rendern; keine Empfehlungswörter; zu wenig Daten = kein Reel", () => {
  const reel = ER.compose(r, d, null, rows);
  ER.register(R);
  const html = reel.scenes.filter((s) => s.kind !== "finale" && s.kind !== "guess").map((s) => R.RENDER[s.kind](s, { track: 0, seen: {} }, reel)).join(" ");
  const text = (html.replace(/<[^>]+>/g, " ") + " " + reel.fine + " " + JSON.stringify(reel.scenes)).replace(/keine Anlageberatung und keine Empfehlung/g, "");
  assert.equal(R.BANNED.test(text), false, String(text.match(R.BANNED)));
  assert.match(reel.fine, /keine Anlageberatung/);
  assert.equal(ER.compose({ i: "X", n: "Leer" }, {}, null, []), null);
});

test("ER-5 ETF-Seite lädt Player und Reel", () => {
  const html = readFileSync(new URL("../../../vorsorge/index.html", import.meta.url), "utf8");
  assert.match(html, /aktie\/reel\.js[\s\S]*vorsorge\/ui\/etf-reel\.js[\s\S]*vorsorge\/app\.js/);
  assert.match(html, /aktie\/reel\.css/);
  assert.match(readFileSync(new URL("../../../vorsorge/ui/etfwelt.js", import.meta.url), "utf8"), /VUEtfReel/);
});

test("ER-6 auch junge ETFs ohne Kursreihe bekommen ein Reel (Kosten, Risiko)", () => {
  const jung = { i: "DE000TEST001", n: "Junger Fonds UCITS ETF", kl: "Aktien", t: 0.7, s: 4, vz: 1, au: "2026-11-18" };
  const reel = ER.compose(jung, {}, null, [jung]);
  assert.deepEqual(reel.scenes.map((s) => s.kind), ["cover", "kosten", "risiko", "finale"]);
  assert.match(R.RENDER.kosten(reel.scenes[1]), /70 €/);
  assert.match(R.RENDER.risiko(reel.scenes[2]), /Klassen bis 5/);
  assert.equal(reel.scenes[3].quiz.optionen[reel.scenes[3].quiz.richtig], "70 €");
});
