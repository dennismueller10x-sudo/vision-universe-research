/* „Wer hängt an wem?“ (aktie/netz.js, products/aktie/producer/build-netz.mjs): Anzeige, Richtung der Verbindungen und der
   ausgelieferte Bestand (Verzeichnis = Dateien, jede Verbindung mit Zitat und Link, keine Empfehlungssprache). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { BASIS, firma } from "../producer/build-netz.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../../.."), DIR = join(ROOT, "aktie/netz");
const View = createRequire(import.meta.url)("../../../aktie/netz.js");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const D = { n: { AAA: "Alpha", BBB: "Beta <AG>", "x:C": "Gamma" }, k: { AAA: "Alpha", BBB: "Beta", "x:C": "Gamma" }, e: [
  ["AAA", 0, "BBB", 18, "Umsatz", 2025, "Alpha verkauft an Beta.", "B is <b> 18%", "https://www.sec.gov/a.htm", "2026-02-01", null, null],
  ["BBB", 1, "AAA", null, null, null, "Alpha liefert an Beta.", "A supplies", "https://example.com/x", "2026-03-01", "Beta, Meldung", null],
  ["AAA", 2, "x:C", null, null, null, "Alpha hält Aktien.", "holds shares", "https://example.com/y", null, "Alpha, Meldung", 1],
  ["AAA", 3, "x:C", null, null, null, "ohne Zitat", "", "https://example.com/z", null, null, null]] };
const B = new Set(["AAA", "BBB"]);

test("Datei je Firma: Richtung aus beiden Sichten, je Partner und Richtung einmal, nur mit Zitat und Link", () => {
  const a = firma("AAA", D, B), b = firma("BBB", D, B);
  assert.deepEqual(a.netz.map((z) => [z.n, z.g, z.p || null, z.t || null]), [["Beta <AG>", "ab", 18, "BBB"], ["Gamma", "bet", null, null]]);
  assert.deepEqual(b.netz.map((z) => [z.n, z.g, z.p || null]), [["Alpha", "zu", 18]]);
  assert.ok(View.valid(a, "AAA")); assert.ok(!View.valid(a, "BBB")); assert.ok(!View.valid({ ...a, netz: [{ ...a.netz[0], u: "javascript:1" }] }, "AAA"));
});
test("Anzeige: Überschrift, Netzbild, Beleg mit Zitat; alles maskiert", () => {
  const a = firma("AAA", D, B), b = firma("BBB", D, B), h = View.body(b), p = View.proof(b, b.netz[0]);
  assert.match(View.headline(b), /Alpha macht <mark>18 %<\/mark> des Umsatzes mit Beta &lt;AG&gt;\./);
  assert.match(View.headline(a), /^Alpha macht <mark>18 %/);
  assert.match(h, /Keine Empfehlung/); assert.match(h, /data-nw-t="AAA"/); assert.doesNotMatch(h + p + View.tile(b), /<AG>|is <b>/);
  assert.match(p, /Bericht von Alpha/); assert.match(p, /1\.2\.2026/); assert.match(p, /Alpha → Beta/);
  assert.match(View.proof(a, a.netz[1]), /angekündigt/); assert.match(View.tile(a), /2 Firmen/);
});
test("Netzbild: Hinweis zählt alle Knöpfe im Bild und erscheint nur, wenn welche fehlen", () => {
  const Z = (g, n) => Array.from({ length: n }, (_, i) => ({ n: g + i, g, s: "s", z: "z", u: "https://a.b" })), bild = (netz) => View.body({ schema: View.SCHEMA, ticker: "T", name: "T AG", netz });
  assert.doesNotMatch(bild([...Z("ab", 4), ...Z("zu", 5), ...Z("bet", 5)]), /im Bild, alle/);
  const viel = bild([...Z("ab", 30), ...Z("zu", 30)]);
  const knoepfe = viel.slice(viel.indexOf("<svg viewBox"), viel.indexOf('class="nw-hi"')).split("nw-kn ").length - 1;
  assert.match(viel, new RegExp(">" + knoepfe + " Verbindungen im Bild, alle 60"));
});
test("Laden: nur bei Eintrag im Verzeichnis, Fehler bleiben still", async () => {
  const rufe = [], get = (p) => { rufe.push(p); return Promise.resolve(p.endsWith("index.json") ? { schema: View.SCHEMA, ticker: ["AAA"] } : null); };
  assert.equal(await View.load("BBB", get), null); assert.equal(rufe.length, 1);
  assert.equal(await View.load("AAA", () => Promise.reject(new Error("weg"))), null);
});
test("Bestand: Verzeichnis = Dateien, jede Verbindung belegt, Sprünge führen zu vorhandenen Netzen", { skip: !existsSync(DIR) }, () => {
  const ix = JSON.parse(read("aktie/netz/index.json")), da = readdirSync(DIR).filter((f) => f !== "index.json").map((f) => f.slice(0, -5)).sort(), gibt = new Set(da);
  assert.deepEqual([...ix.ticker].sort(), da); assert.equal(ix.count, da.length);
  for (const t of da) {
    const r = JSON.parse(readFileSync(join(DIR, t + ".json"), "utf8"));
    assert.ok(View.valid(r, t), t);
    for (const z of r.netz) {
      if (z.t) assert.ok(gibt.has(z.t), t + " → " + z.t);
      if (z.p) assert.ok(z.p > 0 && z.p <= 100 && BASIS.includes(z.b), t + " " + z.n);
      assert.doesNotMatch(z.s, /kaufsignal|unterbewertet|überbewertet|wir empfehlen|kaufempfehlung|schnäppchen|geheimtipp/i, t);
    }
  }
});
test("Aktienseite: eingebunden, nach dem Geschäftsbericht und vor den Modulen", () => {
  const app = read("aktie/app.js"), html = read("aktie/index.html"), seite = app.slice(app.indexOf("function pageHtml("));
  assert.ok(seite.indexOf("ak-gb-slot") < seite.indexOf("ak-nw-slot") && seite.indexOf("ak-nw-slot") < seite.indexOf("ak-mods"));
  assert.match(html, /aktie\/netz\.css/); assert.match(app, /akSheet: "netz"/);
  assert.ok(html.indexOf("/aktie/netz.js") > 0 && html.indexOf("/aktie/netz.js") < html.indexOf("/aktie/app.js"));
});
