import test from "node:test";
import assert from "node:assert/strict";
import { einbauen } from "./uebernehmen.mjs";
test("Korrekturen: ersetzen, loeschen, Kurztext; unbelegtes bleibt offen und unveraendert", () => {
  const a = (titel) => ({ titel, text: "alt", belege: [{ accn: "1", zitat: "z" }] }), f = [{ id: "X", kurz: "k", aussagen: [a("A"), a("B"), a("C")] }];
  const s = einbauen(f, { geprueft: 3, beanstandet: [
    { id: "X", index: 0, titel: "A", urteil: "falsch", aktion: "loeschen" },
    { id: "X", index: 1, titel: "B", urteil: "ungenau", aktion: "ersetzen", titel_neu: "B2", text_neu: "neu" },
    { id: "X", index: 2, titel: "C", urteil: "falsch", aktion: "ersetzen", text_neu: "neu", beleg_neu: [{ accn: "1", zitat: "erfunden" }] },
    { id: "X", index: -1, titel: "", urteil: "ungenau", aktion: "ersetzen", text_neu: "kurz neu" },
  ] }, (_, z) => z === "z");
  assert.deepEqual(f[0].aussagen.map((x) => [x.titel, x.text]), [["B2", "neu"], ["C", "alt"]]);
  assert.equal(f[0].kurz, "kurz neu");
  assert.deepEqual([s.falsch, s.ungenau, s.ersetzt, s.geloescht, s.offen.length], [2, 2, 2, 1, 1]);
});
