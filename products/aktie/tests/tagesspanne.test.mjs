/* 1T ohne Kurse im Tagesverlauf (Europa): Tagesspanne statt Einzelbalken (assets/vu-tagesspanne.js, Owner 22.12.2026).
   Eingänge nur aus der Fixture fixtures/tagesspanne/sessions.json (TI-1: keine Live-Daten). */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const T = require("../../../assets/vu-tagesspanne.js");
const S = JSON.parse(readFileSync(new URL("./fixtures/tagesspanne/sessions.json", import.meta.url), "utf8"));
const read = (p) => readFileSync(new URL("../../../" + p, import.meta.url), "utf8");
const W = 358, H = 220; /* 390-px-Handy: Chartbreite und Höhe wie assets/vu-chart.js#size */

const overlaps = (a, b) => a.side === b.side && a.row === b.row && a.left < b.left + b.width && b.left < a.left + a.width;

test("VOW.DE: Spur von Tief bis Hoch, Eröffnung → Schluss grün, Marken in der richtigen Reihenfolge", () => {
  const L = T.layout(S["VOW.DE"], W, H);
  assert.equal(L.dir, "up");
  assert.equal(L.color, T.COLORS.up);
  assert.ok(L.x0 < L.x1);
  const m = Object.fromEntries(L.markers.map((k) => [k.kind, k.x]));
  assert.ok(m.prev < L.x0, "Vortag 64,65 liegt unter dem Tief 64,70: links der Spur");
  assert.equal(m.open, L.x0, "Eröffnung = Tief");
  assert.equal(m.close, L.x1, "Schluss = Hoch");
  assert.deepEqual([L.fill.from, L.fill.to], [m.open, m.close]);
});

test("Beschriftungen: Tief, Hoch, Eröffnung, Schluss, Vortag, keine überdeckt eine andere, alle im Bild", () => {
  for (const key of ["VOW.DE", "SAP.DE", "minus"]) {
    for (const w of [W, 700]) {
      const L = T.layout(S[key], w, w < 560 ? H : 300);
      const names = L.labels.map((l) => l.name).join(" · ");
      for (const n of ["Tief", "Hoch", "Eröffnung", "Schluss", "Vortag"]) assert.ok(names.includes(n), key + ": " + n + " fehlt");
      L.labels.forEach((a, i) => L.labels.slice(i + 1).forEach((b) => assert.ok(!overlaps(a, b), key + ": " + a.name + " überdeckt " + b.name)));
      L.labels.forEach((l) => { assert.ok(l.left >= 0 && l.left + l.width <= w, key + ": " + l.name + " ragt hinaus"); assert.ok(l.nameY > 0 && l.valueY < L.noteY[0] - 12); });
    }
  }
  const vow = T.layout(S["VOW.DE"], W, H);
  assert.ok(vow.labels.some((l) => l.name === "Tief · Eröffnung"), "gleiche Werte werden eine Beschriftung");
});

test("Minus: Abschnitt rot; nur Schluss: kein erfundenes Eröffnung/Hoch/Tief", () => {
  const d = T.layout(S.minus, W, H);
  assert.equal(d.dir, "down");
  assert.equal(d.color, T.COLORS.down);
  const f = T.layout(S.nurSchluss, W, H);
  assert.equal(f.ohlc, false);
  assert.deepEqual(f.markers.map((m) => m.kind).sort(), ["close", "prev"]);
  assert.ok(!f.labels.some((l) => /Tief|Hoch|Eröffnung/.test(l.name)));
  assert.match(f.note.join(" "), /^Schlusskurs am 21\.12\./);
});

test("Hinweis ehrlich und freundlich, auf dem Handy zweizeilig, breit einzeilig", () => {
  assert.deepEqual(T.layout(S["SAP.DE"], W, H).note, ["Tagesspanne am 21.12.", "Kurse im Tagesverlauf gibt es für diese Börse nicht"]);
  assert.deepEqual(T.layout(S["SAP.DE"], 700, 300).note, ["Tagesspanne am 21.12. · Kurse im Tagesverlauf gibt es für diese Börse nicht"]);
});

test("draw: SVG in der Höhe des Charts plus die Faktenzeile wie bisher", () => {
  const mkNode = (tag) => ({ tag, attrs: {}, children: [], style: {}, parentNode: null, textContent: "",
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k]; },
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; },
    removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; } });
  const doc = { createElementNS: (ns, t) => mkNode(t), createElement: (t) => mkNode(t) };
  const el = mkNode("div"); el.ownerDocument = doc;
  const v = T.draw(el, S["SAP.DE"], { w: W, h: H }, null);
  const [svg, facts] = el.children;
  assert.equal(svg.tag, "svg");
  assert.equal(svg.attrs.height, String(H));
  assert.equal(svg.attrs["data-range"], "1T");
  assert.equal(svg.attrs["data-view"], "tagesspanne");
  assert.match(svg.attrs["aria-label"], /Tief 187,10 €, Hoch 190,32 €, Eröffnung 187,38 €, Schluss 190,16 €, Vortag 187,20 €/);
  assert.equal(facts.className, "k-fl k-g8 k-xs k-b7 k-mt4");
  assert.deepEqual(facts.children.map((c) => c.textContent), ["Eröffnung 187,38 €", "Hoch 190,32 €", "Tief 187,10 €", "Schluss 190,16 €", "Vortag 187,20 €"]);
  v.dispose();
  assert.equal(el.children.length, 0);
});

test("Einbindung: nur Europa-1T ruft die Tagesspanne; US-1T bleibt bei assets/vu-day-chart.js", () => {
  const eu = read("aktie/europa.js"), html = read("aktie/index.html"), sheet = read("assets/vu-stock-sheet.js");
  assert.match(eu, /VUAktieTagesspanne/);
  assert.doesNotMatch(eu, /Tageskerze|kein Verlauf im Tag/);
  assert.ok(html.indexOf("/assets/vu-tagesspanne.js") > 0 && html.indexOf("/assets/vu-tagesspanne.js") < html.indexOf("/aktie/europa.js"));
  assert.match(sheet, /DC\.mount\(el, \{ symbol: ticker/, "US-Aktien: 1T unverändert über vu-day-chart.js");
});
