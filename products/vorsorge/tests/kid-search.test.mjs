import test from "node:test";
import assert from "node:assert/strict";
import { sriSchaetzung, avAusSchaetzung, VEV_GRENZEN } from "../producer/build-ucits.mjs";
import { readEptSri, kidCandidates, eptSources } from "../../../scripts/vorsorge/lib/kid-search.mjs";

test("EPT: ISIN und SRI aus den Feldnummern, Trenner erkannt, ungueltige Zeilen verworfen", () => {
  const csv = "00010_Portfolio_Identifying_Data|00030_Name|01090_SRI|07100_Ongoing\nIE00B4L5Y983|Fonds A|4|0,002\nLU0000000000|kaputt|9|\nXX|zu kurz|3|\nIE00BK5BQT80|Fonds B|5|";
  const m = readEptSri(csv, { id: "t" });
  assert.equal(m.size, 2);
  assert.equal(m.get("IE00BK5BQT80").laufendeKosten, null);
  assert.deepEqual(m.get("IE00B4L5Y983"), { sri: 4, laufendeKosten: 0.2, quelle: "t" });
  assert.equal(readEptSri("00010;01090\nIE00BK5BQT80;5").get("IE00BK5BQT80").sri, 5);
  assert.equal(readEptSri("ISIN,SRI\nIE00BK5BQT80,5").size, 0, "ohne EPT-Feldnummern nichts raten");
});

test("KID-Kandidaten: Emittent zuerst, dann allgemeine Portale; EPT-Quellen sind https", () => {
  const c = kidCandidates("IE00BK5BQT80", "jpmorgan");
  assert.match(c[0].id, /^emittent:jpmorgan/);
  assert.ok(c.length >= 2 && c.every((x) => x.url.startsWith("https://") && x.url.includes("IE00BK5BQT80")));
  assert.ok(kidCandidates("IE00BK5BQT80", null).every((x) => !x.id.startsWith("emittent:")));
  assert.ok(eptSources().every((s) => (s.url || s.page).startsWith("https://")));
});

test("EPT v2.1 (ISIN in 00030) und EMT v4 (SRI in 04010, Kosten 07100 als Anteil -> Prozent)", () => {
  const ept = "00010_Portfolio_Manufacturer_Name;00030_Portfolio_Identifying_Data;01090_SRI\nBlackRock;IE00B4L5Y983;4";
  assert.equal(readEptSri(ept).get("IE00B4L5Y983").sri, 4);
  const emt = [["00010_Portfolio_Identifying_Data", "04010_SRI", "07100_Ongoing_Costs"], ["IE00B4L5Y983", "4", "0.0007"]];
  assert.deepEqual(readEptSri(emt, { id: "e" }).get("IE00B4L5Y983"), { sri: 4, laufendeKosten: 0.07, quelle: "e" });
});

function reihe(wochen, vol) {
  // deterministische Wochenreihe mit Wochenschwankung vol/sqrt(52)
  const s = vol / Math.sqrt(52); let p = 100; const out = [];
  for (let i = 0; i < wochen; i++) { p *= Math.exp(i % 2 ? s : -s); out.push(["2021-01-01", +p.toFixed(4)]); }
  return out.map((x, i) => [new Date(Date.UTC(2021, 0, 1) + i * 7 * 864e5).toISOString().slice(0, 10), x[1]]);
}

test("SRI-Schaetzung nach PRIIPs-Grenzen; zu kurze Reihe ergibt nichts", () => {
  assert.deepEqual(VEV_GRENZEN, [0.5, 5, 12, 20, 30, 80]);
  assert.equal(sriSchaetzung(reihe(260, 0.15)).k, 4);
  assert.equal(sriSchaetzung(reihe(260, 0.03)).k, 2);
  assert.equal(sriSchaetzung(reihe(260, 0.4)).k, 6);
  assert.equal(sriSchaetzung(reihe(30, 0.15)), null);
});

test("AV aus Schaetzung: nur mit Abstand zur Grenze, Hebel/Krypto bleibt offen", () => {
  assert.equal(avAusSchaetzung({ k: 4, vol: 15 }, "MSCI World"), true);
  assert.equal(avAusSchaetzung({ k: 6, vol: 40 }, "Nasdaq"), false);
  assert.equal(avAusSchaetzung({ k: 5, vol: 29 }, "Emerging"), null);
  assert.equal(avAusSchaetzung({ k: 4, vol: 15 }, "Bitcoin ETN"), null);
});

test("Ertragsverwendung vereinheitlicht (deutsch/englisch, Umlaut, Kurzformen)", async () => {
  const { evNorm } = await import("../producer/build-ucits.mjs");
  for (const x of ["thesaurierend", "Thesaurierend", "Capitalisation", "Accumulating", "ACC", "Reinvestment"]) assert.equal(evNorm(x), "T", x);
  for (const x of ["ausschüttend", "Ausschüttend", "ausschuettend", "Distribution", "Distributing", "DIST", "Quarterly", "Semi-Annually"]) assert.equal(evNorm(x), "A", x);
  for (const x of [null, "", "None", "Capitalisation and/or distribution"]) assert.equal(evNorm(x), null, String(x));
});

test("Fondsvolumen aus Kurzschreibweise (SPDR-Fondsliste)", async () => {
  const { aumWert } = await import("../../../scripts/vorsorge/lib/issuers.mjs");
  assert.deepEqual(aumWert("$6,26 M"), { wert: 6260000, waehrung: "USD" });
  assert.deepEqual(aumWert("€1.234,50 M"), { wert: 1234500000, waehrung: "EUR" });
  assert.deepEqual(aumWert("JPY ¥  12,3 B"), { wert: 12300000000, waehrung: "JPY" });
  assert.equal(aumWert("-"), null);
});

test("Recherche fuellt nur Luecken; vollstaendig verlangt Klasse, Kosten, Ertrag, Wertentwicklung (ausser jung), Region bei Aktien", async () => {
  const { mitRecherche, vollstaendig } = await import("../producer/build-ucits.mjs");
  const rq = { sri: 4, ter: 0.2, ertrag: "T", quelle: "https://example.org/kid.pdf", stand: "2026-12-01" };
  const g = mitRecherche({ isin: "X", sri: 3, ter: null }, rq, "X");
  assert.equal(g.sri, 3, "Datenlauf hat Vorrang");
  assert.equal(g.ter, 0.2);
  assert.equal(g.ertragsverwendung, "thesaurierend");
  assert.equal(mitRecherche(null, { sri: 9 }, "Y").sri, undefined, "ungueltige Klasse verworfen");
  const r = { s: 4, t: 0.2, ev: "T", p: { "1J": 5 }, kl: "Aktien", re: "welt" };
  assert.equal(vollstaendig(r), true);
  assert.equal(vollstaendig({ ...r, re: null }), false);
  assert.equal(vollstaendig({ ...r, t: null }), false);
  assert.equal(vollstaendig({ ...r, p: { "1J": null }, au: "2020-01-01" }), false);
  assert.equal(vollstaendig({ ...r, p: { "1J": null }, au: new Date().toISOString().slice(0, 10) }), true, "junger Fonds ohne Wertentwicklung");
  assert.equal(vollstaendig({ ...r, s: null, sx: 5, kl: "Anleihen", re: null }), true);
  const neu = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  assert.equal(vollstaendig({ ...r, p: { "1J": null }, au: null }, neu), true, "laut KID nach diesem Datum aufgelegt");
  assert.equal(vollstaendig({ ...r, p: { "1J": null }, au: null }), false);
});
