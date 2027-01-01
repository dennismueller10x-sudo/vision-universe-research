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
  assert.match(r.caption, /Geschäftsberichte des Unternehmens, Stand/);
  assert.doesNotMatch(r.caption + JSON.stringify(r.storyboard.quellen || []), /Fiscal|Firecrawl|Marketstack/, "kein Datenlieferant im Bildtext (Owner 29.12.2026)");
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

test("Europa in Euro: Nicht-Euro-Titel über den zentralen FX-Layer umgerechnet, sonst kein halbes Reel", async () => {
  const { inEuro } = await import("../../../studio/reels/tools/stock_storyboard.mjs");
  /* FX-Layer als Attrappe mit der Schnittstelle des zentralen Layers (regionSeries): 1 CHF = 1,05 €, ein Tag ohne Kurs. */
  const fx = { regionSeries: (pts, from) => pts[0][0] === "2026-12-18" && from === "CHF" ? { available: false } : { available: true, points: pts.map(([d, v]) => [d, from === "CHF" ? v * (d < "2020" ? 0.7 : 1.05) : v]) } };
  const chf = { ...doc, price: { value: 80, date: "2026-12-17", currency: "CHF" }, fundamentals: { units: { revenue: "CHF" }, compare: { rows: [{ metric: "revenue", then: { fy: 2015, end: "2015-12-31", value: 1e10 }, now: { fy: 2025, end: "2025-12-31", value: 2e10 }, change: { pct: 1 } }] } },
    geschaeftszahlen: { ...doc.geschaeftszahlen, einheit: "chf_m", gewinnTTM: 1000, zeitraum: { bis: "2026-09-30", durch: "FY2026Q3" } } };
  const e = inEuro(chf, fx);
  assert.equal(e.doc.price.currency, "EUR");
  assert.equal(e.doc.price.value, 84);
  assert.equal(e.doc.geschaeftszahlen.gewinnTTM, 1050);
  assert.equal(e.doc.geschaeftszahlen.einheit, "eur_m");
  assert.equal(e.umgerechnet.von, "CHF");
  /* Umsatz beider Jahre mit dem Kurs des Kurstags: das Wachstum bleibt das des Geschäfts (+100 %), nicht Geschäft plus Wechselkurs. */
  const rev = e.doc.fundamentals.compare.rows[0];
  assert.deepEqual([rev.then.value, rev.now.value, rev.change.pct], [1.05e10, 2.1e10, 1]);
  assert.equal(buildStoryboard(e.doc, { name: "Beispiel AG" }).data.price.show, "84,00 €");
  const stale = inEuro({ ...chf, price: { ...chf.price, date: "2026-12-18" } }, fx);
  assert.equal(stale.umgerechnet, null);
  assert.match(stale.hinweis, /In CHF belassen: kein EZB-Referenzkurs für Kurs 2026-12-18/);
  assert.equal(inEuro(doc, fx).doc, doc, "Euro-Titel unverändert");
});

test("Verlust heißt Verlust (kein fehlender Gewinn), Katalognamen in Großbuchstaben als Eigenname", async () => {
  const { eigenname } = await import("../../../studio/reels/tools/stock_storyboard.mjs");
  const r = buildStoryboard({ ...doc, geschaeftszahlen: { ...doc.geschaeftszahlen, gewinnTTM: -412, marge: -0.05, kgvStatus: "NEGATIVE_EARNINGS" } }, { name: "Beispiel SE" });
  assert.equal(r.ok, true);
  assert.match(r.script, /Verlust der letzten zwölf Monate: \{vierhundertzwölf Millionen Euro\|\*\*412 Mio\. €\*\*\}/);
  assert.ok(!/Nettomarge/.test(r.script));
  assert.equal(r.data.items[0].k, "Verlust, letzte 12 Monate");
  assert.equal(r.storyboard.wortwahl.ok, true);
  assert.equal(eigenname("DEUTSCHE BANK AKTIENGESELLSCHAFT"), "Deutsche Bank Aktiengesellschaft");
  assert.equal(eigenname("SAP SE"), "SAP SE");
  assert.equal(eigenname("NESTLÉ S.A.", ["NESN.SW", "NESTLÉ S.A.", "Nestlé S.A."]), "Nestlé S.A.");
  assert.equal(eigenname("INDUSTRIA DE DISEÑO TEXTIL, S.A."), "Industria de Diseño Textil, S.A.");
});

test("Alle Europa-Titel mit Geschäftszahlen: Storyboard je Titel in Euro oder ein benannter Grund, SAP und Allianz bereit", async () => {
  const { allEurope } = await import("../../../studio/reels/tools/stock_storyboard.mjs");
  const all = await allEurope();
  assert.ok(all.length >= 500, "Europa-Titel mit Geschäftszahlen");
  for (const x of all) {
    if (x.result.ok) { assert.equal(x.result.data.currency, "EUR", x.securityId); assert.equal(x.result.storyboard.wortwahl.ok, true, x.securityId); }
    else assert.ok((x.result.fehlt || []).length > 0, x.securityId);
  }
  for (const id of ["ref_SAP_DE_XETR", "ref_ALV_DE_XETR"]) assert.equal(all.find((x) => x.securityId === id).result.ok, true, id);
  /* Titel ohne Geschäftszahlen bekommen kein Reel statt eines Platzhalters: allEurope liest nur Titel mit Projektion,
     loadEurope verweigert ohne sie. Nicht an Nestlé festgemacht (Fiscal-Lauf 51009159145 hat Nestlé am 22.12.2026 nachgefüllt). */
  const { loadEurope } = await import("../../../studio/reels/tools/stock_storyboard.mjs");
  const leer = mkdtempSync(join(tmpdir(), "reel-ohne-zahlen-"));
  assert.throws(() => loadEurope("ref_NESN_SW_XSWX", leer), /KEINE_GESCHAEFTSZAHLEN:ref_NESN_SW_XSWX/);
  assert.ok(all.every((x) => x.result.ok || (x.result.fehlt || []).length > 0), "kein Platzhalter");
});
