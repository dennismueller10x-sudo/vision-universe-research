/* Themenzugehörigkeit nach Regel (Owner 06.12.2026): zwei Stufen, ein Feld je Aktie, kein Deckel. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Engine = require("../engines/theme-membership.js");

const themes = [{ id: "ki", tickers: ["AAA"] }, { id: "agrar", tickers: [] }];
const rules = { themes: {
  ki: { kernSic: ["9999"], affinSic: ["737"], begriffe: ["artificial intelligence", "\\bAI\\b"], ausschluss: ["ZZZ"] },
  agrar: { begriffe: ["agricultur"], ohneSic: ["60"], erweitertAb: 2 }
} };

test("Kern: Liste, Branchencode oder zwei Texttreffer bei passender Branche; erweitert: ein Texttreffer", () => {
  const r = Engine.classify({ themes, rules, tickers: ["AAA", "BBB", "CCC", "DDD", "EEE", "FFF", "ZZZ"],
    sic: { BBB: "9999", CCC: "7372", DDD: "2834", EEE: "7372", ZZZ: "9999" },
    text: { CCC: "An AI platform built on artificial intelligence.", DDD: "Uses AI and artificial intelligence in research.", EEE: "Software with AI features.", FFF: "A retail chain." } });
  const tier = (t) => { const m = (r.byTicker[t] || []).find((x) => x.id === "ki"); return m ? m.tier + ":" + m.grund : null; };
  assert.equal(tier("AAA"), "kern:liste");
  assert.equal(tier("BBB"), "kern:sic:9999");
  assert.equal(tier("CCC"), "kern:text:2");
  assert.equal(tier("DDD"), "erweitert:text:2", "zwei Treffer ohne passende Branche tragen nicht");
  assert.equal(tier("EEE"), "erweitert:text:1");
  assert.equal(tier("FFF"), null);
  assert.equal(tier("ZZZ"), null, "Ausschluss schlägt den Branchencode");
  assert.deepEqual(r.byTheme.ki, { kern: ["AAA", "BBB", "CCC"], erweitert: ["DDD", "EEE"] });
  assert.equal(r.version, Engine.VERSION);
});

test("ohneSic schließt eine Branche aus, erweitertAb hebt die Schwelle, Großschreibung zählt bei Kürzeln", () => {
  const r = Engine.classify({ themes, rules, tickers: ["BANK", "FARM", "EINS", "KLEIN"],
    sic: { BANK: "6022", FARM: "0100" },
    text: { BANK: "Agricultural loans and agricultural real estate.", FARM: "Agricultural products for agriculture.", EINS: "Sells to agricultural customers.", KLEIN: "We said hello, ai caramba." } });
  assert.equal(r.byTicker.BANK, undefined);
  assert.equal(r.byTicker.FARM[0].tier, "kern");
  assert.equal(r.byTicker.EINS, undefined, "ein Treffer genügt bei erweitertAb 2 nicht");
  assert.equal(r.byTicker.KLEIN, undefined, "\\bAI\\b trifft nur das großgeschriebene Kürzel");
});
