import test from "node:test";
import assert from "node:assert/strict";
import { bericht, vergleich } from "./merkmale.mjs";
import { vorjahr, firmen } from "./historie.mjs";
import { sichtbar, studie, auswerten, holm, gegen } from "./textstudie.mjs";

const satz = (i) => `The company number${"abcdefghij"[i % 10]} sells product${"klmnopqrst"[(i * 7) % 10]} and service${"uvwxyzabcd"[(i * 3) % 10]} to customers in many regions of the world.`;
const text = (extra = "") => "Item 1. Business\n" + Array.from({ length: 200 }, (_, i) => satz(i)).join("\n") + "\nItem 1A. Risk Factors\n" + Array.from({ length: 60 }, (_, i) => satz(i + 3)).join("\n") + extra + "\nItem 7. Management's Discussion\n" + Array.from({ length: 60 }, (_, i) => satz(i + 5)).join("\n") + "\nItem 9A. Controls\nWe identified a material weakness in internal control.\nItem 10. Directors\nNone.";
test("Messwerte: gleicher Text = 1, neue belastende Saetze zaehlen", () => {
  const a = bericht(text()), b = bericht(text("\nA lawsuit alleging severe losses and defaults was filed against our Texas refinery during autumn.".repeat(1)));
  const g = vergleich(a, a); assert.equal(g.aehnlich, 1); assert.equal(g.neueRisiken, 0); assert.equal(g.laenge, 0); assert.equal(g.last, 0);
  const v = vergleich(b, a); assert.ok(v.aehnlich < 1 && v.neueRisiken > 0 && v.last > 0 && v.laenge > 0);
  assert.equal(a.schwaeche, true); assert.equal(a.zweifel, false); assert.equal(bericht("kurz"), null);
});
test("Vorjahr: juengster Bericht mit 270 bis 460 Tagen Abstand", () => {
  const l = ["2010-02-20", "2011-02-20", "2011-06-01", "2012-02-20", "2014-02-20"].map((e) => ({ e }));
  assert.deepEqual(l.map((_, i) => vorjahr(l, i)), [-1, 0, -1, 1, -1]);
});
test("Kein Blick in die Zukunft: erst am Tag nach der Einreichung, hoechstens 456 Tage", () => {
  const z = [{ e: "2015-02-10", aehnlich: 0.9 }, { e: "2016-02-10", aehnlich: 0.8 }];
  assert.equal(sichtbar(z, "2015-02-10"), null); assert.equal(sichtbar(z, "2016-02-10").aehnlich, 0.9); assert.equal(sichtbar(z, "2016-02-29").aehnlich, 0.8); assert.equal(sichtbar(z, "2017-12-29"), null);
});
function markt(vorteil) {
  const dates = []; for (let d = Date.UTC(2010, 0, 1); d < Date.UTC(2020, 0, 1); d += 864e5) if (![0, 6].includes(new Date(d).getUTCDay())) dates.push(new Date(d).toISOString().slice(0, 10));
  const S = 100, T = dates.length, n = S * T, m = { dates, S, T, o: new Float64Array(n), h: new Float64Array(n), c: new Float64Array(n), rc: new Float64Array(n).fill(50), adv: new Float64Array(n).fill(1e9), rank: new Uint16Array(n).fill(1), sma200: new Float64Array(n), terminal: new Int32Array(S).fill(-1), recovery: new Float32Array(S).fill(1) };
  let x = 7; const z = () => ((x = (x * 48271) % 2147483647) / 2147483647 - 0.5);
  for (let s = 0; s < S; s++) { let p = 100; for (let t = 0; t < T; t++) { m.o[s * T + t] = p; p *= 1 + z() * 0.02 + vorteil * (s / S - 0.5); m.c[s * T + t] = m.h[s * T + t] = p; } }
  const zeilen = (s) => Array.from({ length: 11 }, (_, j) => ({ e: 2009 + j + "-02-01", aehnlich: s / S, aehnlichMda: s / S, aehnlichRisiko: s / S, neueRisiken: 1 - s / S, last: -s / S, laenge: -s / S, zweifel: +(s < 6), schwaeche: 0 }));
  const st = studie(m, zeilen, () => null); return auswerten(st, st.monate.map(() => 0.005));
}
test("Eingebauter Vorteil wird gefunden, reiner Zufall nicht", () => {
  const j = markt(0.002), n = markt(0); assert.ok(j.zeilen.every((x) => x.bestanden && x.abstand > 0.05)); assert.ok(j.zeilen[0].obenUnten.abstand > j.zeilen[0].abstand); assert.ok(j.warnungen.zweifel.abstand < 0);
  assert.ok(n.zeilen.every((x) => !x.bestanden)); assert.equal(n.zeilen[0].jahre, 10);
});
test("Holm, Vergleich mit Luecken, Firmenliste", () => {
  assert.deepEqual(holm([0.01, 0.04, 0.03]).map((x) => +x.toFixed(2)), [0.03, 0.06, 0.06]);
  assert.equal(gegen([0.1, null], [0, 0], ["2010-01-29", "2010-02-26"]).monate, 1);
  const f = firmen(); assert.ok(f.ciks.length > 5000 && f.heute < f.ciks.length && f.ciks.every((c) => /^\d{10}$/.test(c)));
});
