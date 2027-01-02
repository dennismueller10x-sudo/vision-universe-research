import test from "node:test";
import assert from "node:assert/strict";
import { paragraphs, mdna, sentences, topicOf, score, pick, verbatim, deepLink } from "../statements.mjs";
import { latestFilings, exhibits, assemble, folder } from "../build-statements.mjs";
import { summarize, shape } from "../../firecrawl/fiscal-transcript-probe.mjs";

const REPORT = `<html><head><title>x</title></head><body><ix:header>versteckt due to 5%</ix:header>
<div>Item 2. Management’s Discussion and Analysis</div><div>12</div><div>Item 3. Quantitative</div>
<div><span>Item 2. </span><span>Management&#8217;s Discussion and Analysis of Financial Condition</span></div>
<p>Gross margin increased to 74.8% for the third quarter compared to 73.4% a year ago, due to improved mix from new products. Our results may differ.</p>
<table><tr><td>Revenue</td><td>115,800</td></tr></table>
<p>Data Center revenue increased 110% from a year ago, driven by U.S. demand for new systems.</p>
<p>Margins could decrease 5% as a result of events we cannot predict.</p>
<div>Item 3. Quantitative and Qualitative Disclosures</div><p>Interest increased 9% due to rates outside the discussion.</p></body></html>`;

test("Lagebericht: Inhaltsverzeichnis zaehlt nicht, das naechste Item beendet ihn", () => {
  const body = mdna(paragraphs(REPORT));
  assert.ok(body.some((p) => p.startsWith("Gross margin increased")));
  assert.ok(!body.some((p) => p.includes("outside the discussion") || p.includes("versteckt")));
});
test("nur begruendende Saetze, woertlich, keine Moeglichkeitsform", () => {
  const paras = paragraphs(REPORT), got = pick(mdna(paras));
  assert.deepEqual(got.map((s) => s.topic).sort(), ["margin", "revenue"]);
  for (const s of got) assert.ok(verbatim(s.text, paras));
  assert.equal(verbatim("Gross margin increased to 75.8%", paras), false);
});
test("Satztrennung haelt Abkuerzungen zusammen; Thema folgt dem Satzanfang", () => {
  assert.equal(sentences("Sales in the U.S. increased 5% due to price. Costs fell.").length, 2);
  assert.equal(topicOf("Gross margin increased 2% due to higher revenue."), "margin");
  assert.equal(topicOf("Revenue is expected to be $130 billion, driven by demand."), "outlook");
  assert.equal(score("This statement contains forward-looking revenue growth of 5% due to demand."), 0);
});
test("Fast-Doppel erscheinen einmal, je Thema gilt eine Obergrenze", () => {
  const a = "Revenue increased 10% from a year ago, driven by strong demand for our cloud services.";
  assert.equal(pick([a, a.replace("strong", "very strong")]).length, 1);
  const many = ["Europe software licences", "Asian hardware shops", "advertising clicks", "pharmacy visits", "airline tickets"].map((x, i) => `Revenue rose ${i + 3}%, led by ${x}.`);
  assert.ok(pick(many, { perTopic: 2 }).length <= 2);
});
test("Einreichungen: juengster Bericht, Ergebnismeldung nur mit Item 2.02, Anlagen EX-99", () => {
  const recent = { form: ["8-K", "10-Q", "8-K", "10-K"], filingDate: ["2026-12-10", "2026-12-09", "2026-11-17", "2026-02-20"], reportDate: ["", "2026-10-25", "2026-11-17", "2026-01-25"],
    accessionNumber: ["a", "b-1-2", "c", "d"], primaryDocument: ["1", "2", "3", "4"], items: ["5.02", "", "2.02,9.01", ""] };
  const f = latestFilings({ filings: { recent } });
  assert.equal(f.report.form + f.report.accession, "10-Qb-1-2"); assert.equal(f.release.accession, "c");
  assert.equal(folder("0001045810", "1-2-3"), "https://www.sec.gov/Archives/edgar/data/1045810/123/");
  assert.deepEqual(exhibits('<tr><td>2</td><td><a href="/x/pr.htm">pr.htm</a></td><td>EX-99.1</td></tr><tr><td><a href="/x/y.htm">y</a></td><td>8-K</td></tr>'), [{ type: "EX-99.1", file: "pr.htm" }]);
});
test("Ergebnis: jede Aussage hat Dokument und Link auf die Stelle", () => {
  const r = assemble({ ticker: "T", cik: "1", name: "T", docs: [{ kind: "report", form: "10-Q", period: "p", filed: "f", url: "https://x/y.htm", html: REPORT }] });
  assert.equal(r.statements.length, 2);
  for (const s of r.statements) { assert.ok(r.docs[s.doc]); assert.match(s.url, /^https:\/\/x\/y\.htm#:~:text=/); }
  assert.ok(deepLink("u", "a-b c").endsWith("a%2Db%20c"));
});
test("Mitschrift-Stichprobe gibt weder Wortlaut noch Namen aus", () => {
  const body = { speakers: [{ speaker: 1, name: "Erika Beispiel", speakerType: "management" }, { speaker: 2, name: "Max Frage", speakerType: "analyst" }],
    transcript: { paragraphs: [{ speaker: 1, text: "Gross margin was 74.9% and exceeded our guidance due to better product mix." }, { speaker: 2, text: "Revenue grew 20% due to strong demand, can you explain that for us?" }] } };
  const s = summarize(body), out = JSON.stringify(s);
  assert.equal(s.statements, 1); assert.deepEqual(s.topics, { margin: 1 });
  assert.ok(!/Erika|Max|74\.9|product mix/.test(out)); assert.match(shape({ "Erika Beispiel": 1 }), /<id>/);
});
test("Margen- und Umsatz-Ausblick stehen nebeneinander; P&L. beendet einen Satz", () => {
  const got = pick(["We expect revenue to grow approximately 75% year-over-year next fiscal year.", "Total revenue is expected to be $130 billion, plus or minus 3 percent.", "Gross margins are expected to be between 71% and 72% in the fourth quarter."], { perTopic: 2 });
  assert.ok(got.some((s) => /71%/.test(s.text)) && got.some((s) => /revenue/i.test(s.text)));
  assert.equal(sentences("Now the rest of the P&L. Gross margins were 74.8%.").length, 2);
});

test("gruende: Ueberschrift, Rueckverweis und Aufzaehlung gehoeren zum Satz, Moeglichkeiten nicht", async () => {
  const { gruende } = await import("../statements.mjs");
  const g = gruende(["Cost of revenue", "Cost of revenue increased $2.1 billion for the three months ended September 30, 2026. The increase was primarily due to higher memory prices.",
    "Net income increased $118 million, driven by:", "•", "• higher electric rates of $80 million;", "• lower interest expense.", "We may see lower revenue due to tariffs."]);
  assert.equal(g.length, 2);
  assert.equal(g[0].kopf, "Cost of revenue"); assert.match(g[0].davor, /\$2\.1 billion/);
  assert.match(g[1].text, /driven by: higher electric rates of \$80 million; lower interest expense\.$/);
});

test("stories: Bericht zum Datenstand, neuere Zahlen werden gemeldet", async () => {
  const { waehle } = await import("../stories.mjs");
  const sub = (a) => ({ filings: { recent: { form: a.map((x) => x[0]), filingDate: a.map((x) => x[1]), reportDate: a.map((x) => x[2]), accessionNumber: a.map((_, i) => "a" + i), primaryDocument: a.map(() => "d.htm"), items: a.map((x) => x[3] || "") } } });
  const alt = waehle(sub([["10-Q", "2026-11-01", "2026-09-30"], ["8-K", "2026-10-28", "2026-10-28", "2.02,9.01"], ["10-Q", "2026-08-01", "2026-06-30"]]), "2026-09-30");
  assert.equal(alt.neuer, null); assert.equal(alt.bericht.accession, "a0"); assert.equal(alt.meldung.accession, "a1");
  assert.equal(waehle(sub([["10-Q", "2026-12-20", "2026-11-30"], ["10-Q", "2026-09-20", "2026-08-31"]]), "2026-08-31").neuer, "10-Q 2026-11-30");
  assert.equal(waehle(sub([["8-K", "2026-12-18", "2026-12-18", "2.02"], ["10-Q", "2026-09-28", "2026-08-31"]]), "2026-08-31").neuer, "8-K 2026-12-18");
  const boersengang = waehle(sub([["6-K", "2026-12-31", ""], ["6-K", "2026-09-10", ""], ["20-F", "2026-08-20", "2026-08-14"]]), "2026-06-30");
  assert.equal(boersengang.neuer, null, "20-F zum Boersengang ist kein neuer Bericht"); assert.deepEqual([boersengang.sechs.length, boersengang.spaet.length, boersengang.bericht], [1, 1, null]);
  const vertippt = waehle(sub([["10-Q", "2026-10-29", "2026-10-29"], ["10-Q", "2026-07-30", "2026-06-30"]]), "2026-09-30");
  assert.equal(vertippt.neuer, null, "vertipptes Periodenende ist kein neuer Bericht"); assert.equal(vertippt.bericht.accession, "a0"); assert.equal(vertippt.sechs.length, 0);
});

test("6-K: ein juengeres Quartal wird am Periodenende im Text erkannt und ersetzt die alten Gruende", async () => {
  const { periodeAus, firma } = await import("../stories.mjs");
  assert.equal(periodeAus("three months ended September 30, 2026 and nine months ended 30 September 2026, nine months ended September 30, 2025", "2026-10-28"), "2026-09-30");
  assert.equal(periodeAus("Results for the third quarter of 2026. In Q3 2026 revenue rose.", "2026-10-28"), "2026-09-30");
  assert.equal(periodeAus("Three months ended Sep 30, 2026 and nine months ended Sept. 30, 2026", "2026-10-28"), "2026-09-30", "abgekürzter Monat");
  assert.equal(periodeAus("CET1 as of Sep 30, 2026. Assets as of September 30, 2026. Shares as of October 20, 2026, as of October 20, 2026", "2026-10-28"), "2026-09-30");
  assert.equal(periodeAus("in the quarter ended September 30, 2026", "2026-10-28"), null, "eine einzelne Nennung genuegt nicht");
  assert.equal(periodeAus("year ended December 31, 2025, year ended December 31, 2025", "2026-10-28"), null, "zu alt");
  const satz = "Revenue for the three months ended September 30, 2026 increased by 12% to $120 million, primarily due to higher demand from cloud customers in Europe.";
  const html = "<p>Results</p><p>" + satz + "</p><p>The nine months ended September 30, 2026 are shown below.</p><p>" + "Table text. ".repeat(900) + "</p>";
  const sub = { filings: { recent: { form: ["6-K", "20-F"], filingDate: ["2026-10-28", "2026-03-12"], reportDate: ["", "2025-12-31"], accessionNumber: ["0001-26-2", "0001-26-1"], primaryDocument: ["sechs.htm", "jahr.htm"], items: ["", ""] } } };
  const r = await firma({ t: "XX", cik: 1, ds: "2025-12-31" }, async (u) => u.includes("submissions") ? JSON.stringify(sub) : u.includes("sechs.htm") ? html : "<p>leer</p>");
  assert.equal(r.neuer, "6-K 2026-09-30"); assert.equal(r.stichtag, "2026-09-30"); assert.ok(r.gruende.some((g) => g.s === satz)); assert.equal(r.docs.length, 1, "Hauptdokument nur einmal");
});

test("gruende: umgebrochene Druckzeilen werden ein Satz, Ueberschriften bleiben getrennt", async () => {
  const { gruende, verbinde } = await import("../statements.mjs");
  const z = ["Operating income", "Operating income was USD 1.9 billion, down 59%, mainly due to a partial", "impairment charge of USD 1.9 billion on one asset and higher", "investments in research.", "Net income"];
  assert.deepEqual(verbinde(z).length, 3);
  assert.equal(gruende(z)[0].text, "Operating income was USD 1.9 billion, down 59%, mainly due to a partial impairment charge of USD 1.9 billion on one asset and higher investments in research.");
});

test("gruende: deutsche Mitteilung mit Rückverweis bekommt den Satz davor", async () => {
  const { gruende } = await import("../statements.mjs");
  const g = gruende(["Ertragslage", "Der Personalaufwand lag bei 15,1 Mio. €. Der Anstieg ist vor allem auf höhere Löhne und mehr Mitarbeiter zurückzuführen."]);
  assert.equal(g.length, 1); assert.equal(g[0].topic, "costs"); assert.match(g[0].davor, /15,1 Mio/);
});

test("europa: KI-Zusammenfassung vor der Mitteilung ist kein Beleg", async () => {
  const { ohneKi } = await import("../europa.mjs");
  assert.deepEqual(ohneKi(["Titel", "AI SummaryClose", "X", "Erfundener Satz.", "Disclaimer*", "Echte Mitteilung."]), ["Titel", "Echte Mitteilung."]);
  assert.deepEqual(ohneKi(["Titel", "Text"]), ["Titel", "Text"]);
});
