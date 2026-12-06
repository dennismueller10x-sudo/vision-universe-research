/* Themenzugehörigkeit am echten Stand: Regeldatei, Eingaben und ausgelieferte Daten passen zusammen. Die Regel selbst
   prüft theme-membership.test.mjs auf Fixtures. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { loadThemeMembership } from "../../scripts/discover/theme-membership-input.mjs";

const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const Engine = require("../engines/theme-membership.js");
const readJSON = (p) => JSON.parse(readFileSync(join(root, p), "utf8"));

test("Regeldatei: jede Themenwelt hat eine Regel, Ausdrücke sind gültig, die redaktionelle Liste bleibt im Kern", () => {
  const cfg = readJSON("discover/config/themes.json").themes, r = readJSON("discover/config/theme-rules.json");
  assert.equal(r.schemaVersion, "vu-theme-rules-1.0.0");
  assert.deepEqual(Object.keys(r.themes).sort(), cfg.map((t) => t.id).sort());
  for (const [id, rule] of Object.entries(r.themes)) {
    for (const b of rule.begriffe || []) assert.doesNotThrow(() => new RegExp(b), id + ": " + b);
    for (const s of (rule.kernSic || []).concat(rule.affinSic || [], rule.ohneSic || [])) assert.match(s, /^\d{2,4}$/, id + ": " + s);
    assert.ok((rule.kernSic || []).length || (rule.begriffe || []).length, id + " hat weder Branchencode noch Begriffe");
  }
  const m = loadThemeMembership(root);
  for (const t of cfg) {
    const kern = new Set(m.byTheme[t.id].kern), aus = new Set(r.themes[t.id].ausschluss || []);
    for (const s of t.tickers) assert.ok(kern.has(s) || aus.has(s), s + " fehlt im Kern von " + t.id);
    assert.equal(m.byTheme[t.id].erweitert.filter((s) => kern.has(s)).length, 0, t.id + ": Kern und erweitert überschneiden sich");
  }
});

test("Ausgelieferte Daten: Aktien tragen die Stufe, Themenreihen zählen alle Mitglieder", { skip: !existsSync(join(root, "discover/data/meta.json")) }, () => {
  const m = loadThemeMembership(root);
  /* Ohne festes Kürzel: die erste Aktie des größten Themas, die eine Detailseite hat. */
  const cfg = readJSON("discover/config/themes.json").themes, liste = cfg.find((t) => t.id === "ki").tickers.length;
  const sym = m.byTheme.ki.kern.find((s) => existsSync(join(root, "discover/data/stocks/US_REAL", s + ".json")));
  const stock = readJSON("discover/data/stocks/US_REAL/" + sym + ".json");
  assert.ok(stock.themes.length && stock.themes.every((t) => t.tier === "kern" || t.tier === "erweitert"));
  assert.deepEqual(stock.themes.map((t) => t.id).sort(), m.byTicker[sym].map((x) => x.id).sort());
  const ki = readJSON("discover/data/rows/US_REAL/thema-ki.json");
  assert.equal(ki.themeMembers.rule, Engine.VERSION);
  assert.ok(ki.themeMembers.kern >= ki.coverage.matched && ki.coverage.matched >= ki.coverage.returned);
  assert.ok(ki.coverage.returned <= 50 && ki.themeMembers.kern > liste / 2, "KI zählt alle Mitglieder des Kerns");
  const meta = readJSON("discover/data/meta.json");
  assert.equal(meta.editorial.themeRule.version, Engine.VERSION);
});
