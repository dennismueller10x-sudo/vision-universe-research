/* Aktienanalyse · Berichte bei der SEC (aktie/unternehmen.js). Owner 17.12.2026: Company Intelligence ist abgeschaltet; das
   Kapitel „Berichte und Quellen“ zeigt nur noch den letzten Jahres- und Quartalsbericht aus den Geldfluss-Zeilen und den Link auf
   alle Meldungen bei der SEC. Keine neue Datenquelle, kein Laden aus /company-intelligence/. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const U = require("../../../aktie/unternehmen.js");
const read = (p) => readFileSync(new URL("../../../" + p, import.meta.url), "utf8");

/* Geldfluss-Zeile wie aus products/aktie/producer/build-geldfluss.py: je Zeitraum src = [Accession, Einreichung, Formular]. */
const ROW = { cik: "0001018724", periods: [
  { k: "fy2023", end: "2023-12-31", src: ["0001018724-24-000008", "2024-02-02", "10-K"] },
  { k: "fy2024", end: "2024-12-31", src: ["0001018724-25-000004", "2025-02-07", "10-K"] },
  { k: "fy2025", end: "2025-12-31", src: ["0001018724-26-000004", "2026-02-06", "10-K/A"] },
  { k: "ttm2026q3", end: "2026-09-30", src: ["0001018724-26-000123", "2026-10-31", "10-Q"] },
  { k: "x", end: "2026-09-30", src: null }
] };

test("UN-1 · letzter Jahres- und Quartalsbericht aus den Geldfluss-Zeilen, neuester zuerst, mit Link auf den Bericht bei der SEC", () => {
  assert.deepEqual(U.reports(ROW), [
    { kind: "quarter", form: "10-Q", filed: "2026-10-31", url: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000123/" },
    { kind: "annual", form: "10-K/A", filed: "2026-02-06", url: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000004/" }
  ]);
  assert.equal(U.day("2026-10-31"), "31.10.2026");
});

test("UN-2 · ohne Zeile, ohne CIK oder mit unbrauchbarer Quelle: keine Berichte (nichts geraten)", () => {
  assert.deepEqual(U.reports(null), []);
  assert.deepEqual(U.reports({ periods: ROW.periods }), []);
  assert.deepEqual(U.reports({ cik: "1018724", periods: [{ src: ["kaputt", "2026-01-01", "10-K"] }, { src: ["0001018724-26-000001", "gestern", "10-Q"] }, { src: ["0001018724-26-000002", "2026-01-01", "8-K"] }] }), []);
  assert.equal(U.filingUrl("x", "0001018724-26-000001"), null);
});

test("UN-3 · Link auf alle Meldungen bei der SEC aus der CIK", () => {
  assert.equal(U.edgarUrl("0001018724"), "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001018724&type=&dateb=&owner=include&count=40");
  assert.equal(U.edgarUrl(1018724), "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=0001018724&type=&dateb=&owner=include&count=40");
  assert.equal(U.edgarUrl("x"), null);
});

test("UN-4 · die Aktienseite lädt nichts mehr aus Company Intelligence; „Was gerade passiert“ entfällt", () => {
  const app = read("aktie/app.js"), html = read("aktie/index.html");
  assert.doesNotMatch(html, /company-intelligence/);
  assert.doesNotMatch(app, /VUCompanyIntelligence|company-intelligence|ci-company-intelligence|masterOnly/);
  assert.doesNotMatch(app, /function anNews\(|Was gerade <mark>/);
  assert.ok(html.indexOf("/aktie/unternehmen.js") > 0 && html.indexOf("/aktie/unternehmen.js") < html.indexOf("/aktie/app.js"));
  const i = app.indexOf("function anDocs("), docs = app.slice(i, app.indexOf("\n  }\n", i));
  assert.match(docs, /U\.reports\(st\.flow\)/, "Berichte aus den Geldfluss-Zeilen");
  assert.match(docs, /Alle Meldungen bei der SEC/);
  assert.match(docs, /anSec\("ak-an-docs", "04", "Quellen", "Berichte und <mark>Quellen\.<\/mark>"/);
});

test("UN-5 · jeder Link im Kapitel „Berichte und Quellen“ ist ein Tippziel von mindestens 44 px (auch Quellen des Reels)", () => {
  const css = read("aktie/app.css"), app = read("aktie/app.js");
  const i = app.indexOf("function anDocs("), docs = app.slice(i, app.indexOf("\n  }\n", i));
  const anchors = [...docs.matchAll(/'<a ([^>]*?)href=/g)].map((m) => (m[1].match(/class="([^"]+)"/) || [])[1] || null);
  assert.deepEqual(anchors.sort(), ["ak-an-doc k-tap", null].sort());
  const rule = (sel) => { const m = css.match(new RegExp(sel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\{([^}]*)\\}")); assert.ok(m, sel); return m[1]; };
  for (const sel of [".ak .ak-an-doc", ".ak .ak-an-bel a"]) {
    const r = rule(sel), h = Number((r.match(/(?:^|;)min-height:(\d+)px/) || [])[1]);
    assert.ok(h >= 44, sel + " min-height " + h);
    assert.match(r, /box-sizing:border-box/, sel);
  }
});
