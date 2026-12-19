import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, existsSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { zahlwort, sprechZahl, betrag, jahrWort, datumWort, wortwahlVerstoesse, buildStoryboard, estimateWords } from "../../../studio/reels/tools/stock_storyboard.mjs";

const doc = { securityId: "ref_X_DE_XETR", ticker: "X.DE", name: "Beispiel SE", asOf: "2026-12-19",
  source: { provider: "FISCAL_AI" }, price: { value: 187.2, date: "2026-12-18", currency: "EUR" },
  hook: { text: "Der Gewinn wächst schneller als der Umsatz." },
  fundamentals: { compare: { rows: [{ metric: "revenue", then: { fy: 2015, value: 20793000000 }, now: { fy: 2025, value: 36800000000 }, change: { pct: 0.7698 } }] } },
  geschaeftszahlen: { gewinnTTM: 8207, einheit: "eur_m", marge: 0.2084, kgv: 26.59, kgvStatus: "CALCULATED", zeitraum: { durch: "FY2026Q3" } },
  metrics: { f_fcfMargin: 0.2287 } };

test("Zahlwörter, Euro-Beträge, Jahr und Datum auf Deutsch", () => {
  assert.equal(zahlwort(187), "hundertsiebenundachtzig");
  assert.equal(zahlwort(36), "sechsunddreißig");
  assert.equal(zahlwort(2025), "zweitausendfünfundzwanzig");
  assert.equal(sprechZahl(20.8), "zwanzig Komma acht");
  assert.deepEqual(betrag(36.8e9, "EUR"), { show: "36,8 Mrd. €", say: "sechsunddreißig Komma acht Milliarden Euro" });
  assert.deepEqual(betrag(187.2, "EUR"), { show: "187,20 €", say: "hundertsiebenundachtzig Euro zwanzig" });
  assert.equal(betrag(5e9, "USD").show, "5,0 Mrd. $");
  assert.equal(jahrWort(2015), "zweitausendfünfzehn");
  assert.equal(datumWort("2026-12-18"), "achtzehnten Dezember");
  assert.equal(datumWort("2026-03-01"), "ersten März");
});

test("Storyboard für eine deutsche Aktie: Euro, Quellen, Wortwahl, keine Kosten ohne Freigabe", () => {
  const r = buildStoryboard(doc, { name: "Beispiel SE", ticker: "X.DE", indexes: ["DAX"], venue: "Xetra" });
  assert.equal(r.ok, true);
  assert.equal(r.data.currency, "EUR");
  assert.equal(r.data.rev.now.show, "36,8 Mrd. €");
  assert.match(r.script, /\{sechsunddreißig Komma acht Milliarden Euro\|\*\*36,8 Mrd\. €\*\*\}/);
  assert.match(r.script, /\[\[s1\]\][\s\S]*\[\[s6\]\]/);
  assert.match(r.caption, /Fiscal\.ai/);
  assert.match(r.caption, /Xetra/);
  assert.match(r.caption, /Keine Anlageberatung/);
  assert.equal(r.storyboard.wortwahl.ok, true);
  assert.equal(r.storyboard.dryRun, true);
  assert.ok(!/kursziel/i.test(r.script));
  assert.equal(estimateWords(r.script).length, r.storyboard.woerter);
});

test("Fehlende Zahlen brechen ab, verbotene Wörter werden gefunden", () => {
  assert.deepEqual(buildStoryboard({ ...doc, price: {} }).fehlt, ["Schlusskurs"]);
  assert.ok(wortwahlVerstoesse("Jetzt kaufen, Kursziel 300 €").length >= 2);
  assert.deepEqual(wortwahlVerstoesse("Keine Anlageberatung, keine Empfehlung, kein Kursziel."), []);
});

test("Werkzeug schreibt nur nach --out und verweigert erzeugte Datenordner", () => {
  const root = join(import.meta.dirname, "..", "..", "..");
  const tool = join(root, "studio/reels/tools/stock_storyboard.mjs");
  const dir = mkdtempSync(join(tmpdir(), "reel-")), docPath = join(dir, "doc.json");
  writeFileSync(docPath, JSON.stringify(doc));
  const out = join(dir, "out"), r = spawnSync(process.execPath, [tool, "--doc=" + docPath, "--out=" + out], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  for (const f of ["data.json", "script.txt", "caption.txt", "storyboard.json", "words-estimate.json"]) assert.ok(existsSync(join(out, f)), f);
  assert.equal(JSON.parse(readFileSync(join(out, "data.json"), "utf8")).currency, "EUR");
  const bad = spawnSync(process.execPath, [tool, "--doc=" + docPath, "--out=" + join(root, "discover", "x", "..", "data", "y")], { encoding: "utf8" });
  assert.notEqual(bad.status, 0);
  assert.equal(spawnSync(process.execPath, [tool, "--doc=" + docPath], { encoding: "utf8" }).status, 2);
});
