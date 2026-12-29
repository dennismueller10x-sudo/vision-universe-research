/* Fiscal-Schluesselsuche: Zuordnung aus company/list ohne Netz, nur mit eingebauten Zeilen (keine Live-Daten). */
import test from "node:test";
import assert from "node:assert/strict";
import { normName, rowOf, matchTargets, markdown, abdeckung, abdeckungMarkdown } from "../fiscal-key-search.mjs";
import { CREDITS } from "../fiscal-sample-test.mjs";

const list = [
  { companyKey: "XETR_1U1X", displayNameEnglish: "1&1 AG", primaryListing: { ticker: "1U1X", operatingMic: "XETR", isin: null, tradingStatus: "active" }, availableDatasets: ["financials"] },
  { companyKey: "BME_TEF", displayNameEnglish: "Telefonica, S.A.", primaryListing: { ticker: "TEF", operatingMic: "XMAD", isin: "ES0178430E18" } },
  { companyKey: "XLUX_APAM", displayNameEnglish: "Aperam S.A.", primaryListing: { ticker: "APAM", operatingMic: "XLUX", isin: null } },
  { companyKey: "XETR_OTHER", displayNameEnglish: "Andere Firma AG", primaryListing: { ticker: "SYT", operatingMic: "XETR" } },
].map(rowOf);

const targets = [
  { securityId: "a", ticker: "1U1.DE", name: "1&amp;1 AG", isin: "DE0005545503", mic: "XETR", companyKey: "XETR_1U1" },
  { securityId: "b", ticker: "TEF.MC", name: "TELEFONICA SA", isin: "ES0178430E18", mic: "XMAD", companyKey: "BME_TEF" },
  { securityId: "c", ticker: "APAM.AS", name: "APERAM", isin: "LU0569974404", mic: "XAMS", companyKey: "XAMS_APAM" },
  { securityId: "d", ticker: "SYT.DE", name: "Softing AG", isin: "DE0005178008", mic: "XETR", companyKey: "XETR_SYT" },
  { securityId: "e", ticker: "ZZZ.DE", name: "Niemand AG", isin: null, mic: "XETR", companyKey: "XETR_ZZZ" },
];

test("normName entfernt Rechtsform, Akzente und Satzzeichen", () => {
  assert.equal(normName("TELEFONICA SA"), "telefonica");
  assert.equal(normName("Telefónica, S.A."), "telefonica");
  assert.equal(normName("1&amp;1 AG"), normName("1&1 AG"));
  assert.equal(normName("Aperam S.A."), normName("APERAM"));
});

test("Zuordnung: ISIN vor Name, Name allein ist Kandidat ohne Vorschlag, Ticker allein nur Hinweis", () => {
  const m = Object.fromEntries(matchTargets(targets, list).map((x) => [x.securityId, x]));
  assert.equal(m.b.candidates[0].basis, "ISIN");
  assert.equal(m.b.proposal, null, "gleicher Schluessel wie bisher: kein Vorschlag");
  assert.equal(m.c.candidates[0].companyKey, "XLUX_APAM");
  assert.equal(m.c.candidates[0].basis, "NAME_TICKER");
  assert.equal(m.c.proposal, "XLUX_APAM");
  assert.equal(m.a.candidates[0].basis, "NAME");
  assert.equal(m.a.proposal, null, "nur Name ohne Ticker: Owner entscheidet");
  assert.equal(m.d.candidates[0].basis, "MIC_TICKER");
  assert.equal(m.d.proposal, null);
  assert.deepEqual(m.e.candidates, []);
});

test("company/list kostet im Ledger 0 Credits; Bericht ohne Kurse", () => {
  assert.equal(CREDITS["company/list"], 0);
  const md = markdown({ pages: 1, rows: list.length, withIsin: 1, credits: 0, matches: matchTargets(targets, list) });
  assert.match(md, /XLUX_APAM/);
  assert.match(md, /kein Treffer/);
});

test("Abdeckung (--alle): heutiger Schluessel im Verzeichnis, Vorschlag oder nicht vorhanden; Bericht ohne Kurse", () => {
  const rows = abdeckung([...targets, { securityId: "f", ticker: "OFF.DE", name: "Aus AG", mic: "XETR", companyKey: null },
    { securityId: "g", ticker: "TEF.MC", name: "TELEFONICA SA", isin: "ES0178430E18", mic: "XMAD", companyKey: "XMAD_TEF" }], list);
  const by = Object.fromEntries(rows.map((r) => [r.securityId, r.code]));
  assert.equal(by.b, "LISTED");
  assert.equal(by.g, "OTHER_KEY_PROPOSED");
  assert.equal(by.a, "NOT_IN_DIRECTORY");
  assert.equal(by.e, "NOT_IN_DIRECTORY");
  assert.equal(by.f, "KEY_DISABLED");
  const md = abdeckungMarkdown({ pages: 1, rowsTotal: list.length, credits: 0, rows });
  assert.match(md, /LISTED 1/);
  assert.doesNotMatch(md, /close|price/i);
});
