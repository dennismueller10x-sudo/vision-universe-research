/* Ladezeit-Monitor 28.12.2026 (Lauf 52223001503, Technical-Start CLS 0,150 nach #3292 „Schrift und Dichte mobil“): am Handy war die
   Schiene „Muster im Markt“ bis zu den Belegen 0 px hoch (min-height:0) und der Platzhalter des Marktkoerpers 21 px hoeher als der
   neue Inhalt; beim Fuellen sprangen die Bloecke darunter um 141 px und 21 px. Nur Darstellung, keine Rechnung. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync("technical/app.js", "utf8");
const css = readFileSync("technical/technical.css", "utf8");
const mobile = css.match(/@media \(max-width:719px\)\{\.tk \.tk-form-ic\{height:44px\}[^\n]*\}/);

test("Technical-Start: die Muster-Schiene entsteht leer und wird erst nach den Belegen gefuellt", () => {
  assert.match(app, /var forms = el\("div", \{ class: "tk-rail tk-forms", role: "list", "aria-label": "Muster im Markt" \}\);/);
  assert.match(app, /loadEvidence\(\)\.then\(function \(E\) \{\n\s*put\(forms, MUSTER_GRID\.map/);
});

test("Technical-Start am Handy: Platz der Muster-Schiene und des Marktkoerpers bleibt reserviert", () => {
  assert.ok(mobile, "Handy-Regel fuer die Muster-Kacheln");
  const forms = mobile[0].match(/\.tk \.tk-rail\.tk-forms\{min-height:(\d+)px\}/), skel = mobile[0].match(/\.tk \.tk-markt-skel\{height:(\d+)px\}/);
  assert.ok(forms && +forms[1] >= 130, "Muster-Schiene reserviert ihre Hoehe (gemessen 141 px)");
  assert.ok(skel && +skel[1] <= 90, "Platzhalter des Marktkoerpers nicht hoeher als der Inhalt (gemessen 83 px)");
});
