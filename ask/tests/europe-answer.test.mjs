/* KI und Europa-Aktien (Owner 20.12.2026: deutsche und europäische Aktien „genau wie die US-Aktien“):
   das Modell kennt Europa und nennt die Heimatnotierung (ALV.DE) oder den Firmennamen; die Übersetzung lässt beides durch;
   die Seite lädt die gemeinsame Kurzform (core/europe-stock-brief.js) und Europa nur, wenn eine Aktie nicht im US-Universum steht. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { translate } from "../../workers/vu-ask/src/translate.mjs";
import { SYSTEM_PROMPT } from "../../workers/vu-ask/src/catalog.mjs";

const read = (p) => readFileSync(new URL("../../" + p, import.meta.url), "utf8");
const stock = (tickers) => translate({ kind: "stock", understood: "", tickers, show: [], chartbild: false, filters: [], limit: 25, missing: [], notes: [],
  sort: { field: "none", dir: "desc" }, supertrader: { strategy: "NONE", mode: "none" } });

test("Prompt: Europa im Universum, Heimatnotierung mit Suffix, kein US-ADR für deutsche Firmen", () => {
  assert.match(SYSTEM_PROMPT, /europaeische Aktien \(rund 750 Titel/);
  assert.match(SYSTEM_PROMPT, /ALV\.DE \(Allianz\)/);
  assert.match(SYSTEM_PROMPT, /SAP\.DE, nicht SAP/);
});

test("Übersetzung: Börsenkürzel mit Suffix und Firmennamen bleiben, US-Kürzel unverändert, Unsinn fällt weg", () => {
  assert.deepEqual(stock(["ALV.DE", "nesn.sw", "NVDA", "BRK.B"]).tickers, ["ALV.DE", "NESN.SW", "NVDA", "BRK.B"]);
  assert.deepEqual(stock(["Allianz", "Deutsche  Bank", "Nestlé"]).tickers, ["ALLIANZ", "DEUTSCHE BANK", "NESTLÉ"]);
  assert.deepEqual(stock(["<script>", "", "a".repeat(60)]).tickers, []);
});

test("Seite: Kurzform vor der App geladen, Europa-Universum und Aktiendatei als Quellen, Euro und Leitindex", () => {
  const html = read("ask/index.html");
  assert.ok(html.indexOf("/core/europe-stock-brief.js") > 0 && html.indexOf("/core/europe-stock-brief.js") < html.indexOf("/ask/app.js"));
  const app = read("ask/app.js");
  assert.match(app, /\/screener\/data\/universe-EUROPE\.json/);
  assert.match(app, /\/discover\/data\/europe\/fundamentals\//);
  assert.match(app, /if \(!eu\) return stockAnswer\(mount, r, ds, sig, ti, info, question, gapText\);/, "ohne Europa-Aktie läuft der US-Weg unverändert");
});
