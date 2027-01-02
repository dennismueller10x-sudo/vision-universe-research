/* Unternehmens-Reel der Aktienseite (aktie/reel.js): Szenen aus der Aktiendatei, recherchierte Inhalte (aktie/reel-content),
   Wortwahl, Verzeichnis und die Einbindung in /aktie/. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { buildIndex } from "../producer/build-reel-index.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const R = createRequire(import.meta.url)(join(ROOT, "aktie", "reel.js"));
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const json = (p) => JSON.parse(read(p));
const DIR = join(ROOT, "aktie", "reel-content");
const files = readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json");

const detail = () => ({
  symbol: "TEST", companyName: "Test Holdings Inc", was: "Baut Prüfstände", sectorLabel: "Industrie", industry: "Maschinenbau", exchange: "NYSE",
  indexMemberships: [{ shortLabel: "S&P 500" }],
  fundamentals: { available: true, asOf: "2026-12-05",
    latest: { fiscalYear: 2025, annual: { revenue: { v: 1000e6 }, gross_profit: { v: 400e6 }, operating_income: { v: 150e6 }, net_income: { v: 100e6 } } },
    journey: { available: true, tracks: { revenue: [2021, 2022, 2023, 2024, 2025].map((fy, i) => ({ fy, v: 200e6 * (i + 1) })), net_income: [2023, 2024, 2025].map((fy, i) => ({ fy, v: (i - 1) * 50e6 })) } },
    story: { available: true, statements: [{ text: "Der Umsatz hat sich in 4 Jahren verfünffacht." }] },
    health: { available: true, categories: [{ id: "growth", grade: "Sehr stark", detail: "Umsatz +50 % pro Jahr" }, { id: "profitability", grade: "Stark", detail: "Nettomarge 10 % im Geschaeftsjahr 2025" }] },
    valuation: { marketCap: { value: 3e9 }, pe: { value: 30 }, relative: { peMedian: 20, label: "Höher als der breite Markt" } } }
});
const content = () => json("aktie/reel-content/AMZN.json");

test("RL-1 automatisches Reel: Szenen nur aus belegten Zahlen, Anfang Titel, Ende Firmenkarte", () => {
  const r = R.compose(detail(), null);
  assert.deepEqual(r.scenes.map((s) => s.kind), ["cover", "satz", "stats", "guess", "verlauf", "hundert", "check", "bewertung", "finale"]);
  assert.equal(r.short, "Test");
  assert.equal(r.deep, false);
  const g = r.scenes[3];
  assert.equal(g.antwort, 10, "Schätzfrage = Nettomarge");
  assert.deepEqual(r.scenes[5].rows.map((x) => x.keep), [40, 15, 10]);
  const q = r.scenes.at(-1).quiz;
  assert.equal(q.optionen[q.richtig], "1,0 Mrd. $");
  assert.ok(r.scenes.every((s) => ["dark", "lime", "white"].includes(s.theme)));
  assert.equal(r.scenes[6].items[1].text, "Nettomarge 10 % im Geschäftsjahr 2025");
});

test("RL-2 ohne Stoff kein Reel; Verlust: keine Schätzfrage zur Marge", () => {
  assert.equal(R.compose({ symbol: "X", companyName: "X" }, null), null);
  const d = detail(); d.fundamentals.latest.annual.net_income.v = -50e6;
  const r = R.compose(d, null);
  assert.ok(!r.scenes.some((s) => s.kind === "guess"));
  assert.match(r.scenes.find((s) => s.kind === "stats").items[1].label, /^Verlust/);
});

test("RL-3 recherchierte Inhalte vertiefen das Reel: Geldkarte, Geldquellen, Stärken, Kehrseite", () => {
  const d = detail(); d.symbol = "AMZN";
  const r = R.compose(d, content());
  assert.equal(r.deep, true);
  const kinds = r.scenes.map((s) => s.kind);
  for (const k of ["karte", "quellen", "list"]) assert.ok(kinds.includes(k), k);
  const karte = r.scenes.find((s) => s.kind === "karte");
  assert.equal(karte.items.reduce((a, s) => a + s.rev, 0), 100);
  assert.equal(karte.profit, true);
  assert.ok(r.belege.length >= 2);
  /* Eine ungültige Inhaltsdatei fällt auf das automatische Reel zurück, statt Falsches zu zeigen. */
  const bad = content(); bad.belege = [];
  assert.equal(R.compose(d, bad).deep, false);
});

test("RL-4 jede Inhaltsdatei ist gültig, trägt Belege und hält die Wortwahl ein", () => {
  assert.ok(files.length >= 1);
  for (const f of files) {
    const c = json("aktie/reel-content/" + f);
    assert.deepEqual(R.validateContent(c), [], f);
    assert.equal(c.ticker + ".json", f);
  }
  const c = content(); c.staerken[0].text = "Jetzt kaufen, das Kursziel liegt höher als gedacht.";
  assert.ok(R.validateContent(c).some((e) => /Wortwahl/.test(e)));
  const d = content(); d.geldquellen.items[0].anteil = 60;
  assert.ok(R.validateContent(d).some((e) => /Anteile/.test(e)));
});

test("RL-5 das Verzeichnis passt zu den Dateien", () => {
  const { index, errors } = buildIndex();
  assert.deepEqual(errors, []);
  assert.deepEqual(json("aktie/reel-content/index.json"), index, "node products/aktie/producer/build-reel-index.mjs");
});

test("RL-6 Einbindung: Seite lädt Baustein und Stil, Adresse #/<T>/reel, Texte ohne Empfehlung", () => {
  const html = read("aktie/index.html"), app = read("aktie/app.js"), js = read("aktie/reel.js");
  assert.match(html, /\/aktie\/reel\.css/); assert.match(html, /\/aktie\/reel\.js/);
  assert.ok(html.indexOf("/aktie/reel.js") < html.indexOf("/aktie/app.js"));
  assert.match(app, /m\[2\] === "reel"/); assert.match(app, /data-ak-reel/);
  assert.match(app, /data-ak-reel="warum"/); assert.match(app, /openReel\(n\.getAttribute\("data-ak-reel"\)\)/); assert.match(app, /start: Math\.max\(0, ab\)/);
  assert.match(js, /keine Anlageberatung und keine Empfehlung/);
  assert.match(read("aktie/reel.css"), /prefers-reduced-motion/);
});

test("RL-7 Aktualisierung: veraltete Inhalte erkennen, Aufräumen vorn, sonst größter Börsenwert zuerst", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { veraltet } = await import("../producer/reel-queue.mjs");
  const tmp = mkdtempSync(join(tmpdir(), "reel-veraltet-")), stocks = join(tmp, "stocks"), done = join(tmp, "done");
  mkdirSync(stocks); mkdirSync(done);
  const stock = (t, fy, cap = 0) => writeFileSync(join(stocks, t + ".json"), JSON.stringify({ symbol: t, fundamentals: { latest: { fiscalYear: fy }, valuation: { marketCap: { value: cap } } } }));
  const inhalt = (t, stand, gj) => writeFileSync(join(done, t + ".json"), JSON.stringify({ ticker: t, stand, ...(gj ? { segmente: { gj } } : {}) }));
  try {
    stock("NEU", 2026, 1e9); inhalt("NEU", "2026-12-06", 2025);
    stock("OK", 2025); inhalt("OK", "2026-12-06", 2025);
    stock("ALT", 2025, 5e9); inhalt("ALT", "2025-10-01", null);
    inhalt("WEG", "2026-12-06", 2025);
    writeFileSync(join(done, "index.json"), "{}");
    const r = veraltet({ stocks, done, sec: join(tmp, "sec"), heute: "2026-12-07" });
    // Ohne SEC-Bündel und ohne Datenstand: neu recherchieren (Owner 09.12.2026).
    assert.deepEqual(r.map((x) => x.ticker + ":" + x.grund), ["WEG:ohne Aktie", "ALT:ohne Datenstand", "NEU:neues Geschäftsjahr", "OK:ohne Datenstand"]);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("RL-7b Aktualität: ein neuer Quartals- oder Jahresbericht (nach 21 Tagen Gnade) macht ein Reel veraltet", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { veraltet, letzterBericht } = await import("../producer/reel-queue.mjs");
  const tmp = mkdtempSync(join(tmpdir(), "reel-bericht-")), stocks = join(tmp, "stocks"), done = join(tmp, "done"), sec = join(tmp, "sec");
  mkdirSync(stocks); mkdirSync(done); mkdirSync(sec);
  const stock = (t, cik, cap) => writeFileSync(join(stocks, t + ".json"), JSON.stringify({ symbol: t, fundamentals: { cik, latest: { fiscalYear: 2025 }, valuation: { marketCap: { value: cap } } } }));
  const bundle = (cik, rows) => writeFileSync(join(sec, "CIK" + cik + ".json"), JSON.stringify({ quarterly: { revenue: rows }, annual: { revenue: [[2025, "FY", "2025-12-31", 1, "2026-02-20", "a", 0]] } }));
  const inhalt = (t, datenstand) => writeFileSync(join(done, t + ".json"), JSON.stringify({ ticker: t, stand: "2026-12-01", datenstand, segmente: { gj: 2025 } }));
  try {
    stock("Q3", "0000000001", 3e9); bundle("0000000001", [[2026, "Q3", "2026-09-30", 1, "2026-11-05", "b", 0]]); inhalt("Q3", "2026-06-30");
    stock("AKT", "0000000002", 2e9); bundle("0000000002", [[2026, "Q3", "2026-09-30", 1, "2026-11-05", "b", 0]]); inhalt("AKT", "2026-09-30");
    stock("GNADE", "0000000003", 1e9); bundle("0000000003", [[2026, "Q3", "2026-09-30", 1, "2026-11-30", "b", 0]]); inhalt("GNADE", "2026-06-30");
    const r = veraltet({ stocks, done, sec, heute: "2026-12-07" });
    assert.deepEqual(r.map((x) => x.ticker + ":" + x.grund), ["Q3:neuer Bericht"], "AKT ist aktuell; GNADE: Bericht erst 7 Tage alt");
    assert.deepEqual(r[0].bericht, { ende: "2026-09-30", eingereicht: "2026-11-05", form: "10-Q" });
    assert.equal(letzterBericht({ quarterly: { revenue: [[2026, "Q4", "2026-09-26", 1, "2026-11-03"]] }, annual: { revenue: [[2026, "FY", "2026-09-26", 1, "2026-11-03"]] } }, "2026-12-01").form, "10-K");
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("RL-8 Wochenplan: Aktualisierung und neue Aktien gemeinsam nach Börsenwert, Ausgelassene nie, höchstens n", async () => {
  const { mkdtempSync, mkdirSync, writeFileSync, rmSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { plan } = await import("../producer/reel-queue.mjs");
  const tmp = mkdtempSync(join(tmpdir(), "reel-plan-")), stocks = join(tmp, "stocks"), done = join(tmp, "done"), skip = join(tmp, "skip.json");
  mkdirSync(stocks); mkdirSync(done);
  const stock = (t, fy, cap) => writeFileSync(join(stocks, t + ".json"), JSON.stringify({ symbol: t, fundamentals: { latest: { fiscalYear: fy }, valuation: { marketCap: { value: cap } } } }));
  const inhalt = (t, gj) => writeFileSync(join(done, t + ".json"), JSON.stringify({ ticker: t, stand: "2026-12-06", segmente: { gj } }));
  try {
    stock("KLEINALT", 2026, 1e8); inhalt("KLEINALT", 2025);
    stock("GROSSALT", 2026, 9e11); inhalt("GROSSALT", 2025);
    stock("MITTELNEU", 2025, 5e10);
    stock("KLEINNEU", 2025, 2e8);
    stock("SPAC", 2025, 3e12);
    inhalt("WEG", 2025);
    writeFileSync(skip, JSON.stringify({ aktien: { SPAC: "SPAC" } }));
    const p = plan(3, { stocks, done, skip, heute: "2026-12-07" });
    assert.deepEqual(p.aufraeumen.map((r) => r.ticker), ["WEG"]);
    assert.deepEqual(p.recherche.map((r) => r.ticker + ":" + r.art), ["GROSSALT:aktualisieren", "MITTELNEU:neu", "KLEINNEU:neu"]);
    assert.equal(p.offen, 4);
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});

test("RL-9 eine Firma, ein Inhalt: Aktiengattungen derselben Firma (gleiche CIK) haben denselben Reel-Inhalt", async () => {
  const { gruppen } = await import("../producer/reel-klassen.mjs");
  const ab = gruppen().filter((g) => g.abweichend.length);
  assert.deepEqual(ab.map((g) => g.haupt + "→" + g.abweichend.join(",")), [], "node products/aktie/producer/reel-klassen.mjs --sync");
});

test("RL-10 Faktenprüfung: Beträge, Datenstand, Geldquellen-Anteile und Margen-Schätzfrage gegen die SEC-Zahlen (feste Bündel)", async () => {
  const { pruefe, zahlen } = await import("../producer/reel-fakten.mjs");
  assert.deepEqual(zahlen("193,7 Mrd. $ und 1.234 Mio. $").map((z) => z.v), [193.7e9, 1234e6]);
  const b = { units: { revenue: "USD", gross_profit: "USD" },
    annual: { revenue: [[2025, "FY", "2025-12-31", 1000e6, "2026-02-20", "a", 0]], gross_profit: [[2025, "FY", "2025-12-31", 400e6, "2026-02-20", "a", 0]] },
    quarterly: { revenue: [[2026, "Q1", "2026-03-31", 200e6, "x", "b", 0], [2026, "Q2", "2026-06-30", 250e6, "x", "c", 0], [2026, "Q3", "2026-09-30", 300e6, "x", "d", 0]] } };
  const c = { datenstand: "2026-09-30", geldquellen: { gj: 2025, items: [{ anteil: 60, text: "Geräte. 600 Mio. $." }, { anteil: 40, text: "Dienste. 400 Mio. $." }] },
    schaetzfrage: { frage: "Von 100 $ Umsatz: Wie viel blieb 2025 nach den Herstellungskosten?", antwort: 40, einheit: "$", text: "" },
    staerken: [{ text: "Neun Monate 2026: 750 Mio. $ Umsatz, 1,0 Mrd. $ im Jahr 2025, 123 Mio. $ Sondereffekt." }] };
  const ok = pruefe(c, b);
  assert.deepEqual(ok.fehler, []);
  assert.deepEqual(ok.offen, ["geldquellen.items.0.text: 600 Mio. $", "staerken.0.text: 123 Mio. $"], "400 Mio. $ = Bruttogewinn, 750 Mio. $ = drei Quartale, 1,0 Mrd. $ = Jahr");
  const falsch = pruefe({ ...c, datenstand: "2026-08-15", schaetzfrage: { ...c.schaetzfrage, antwort: 55 }, geldquellen: { ...c.geldquellen, items: [{ anteil: 70, text: "" }, { anteil: 40, text: "" }] } }, b);
  assert.equal(falsch.fehler.length, 3, falsch.fehler.join("; "));
  /* Geschrieben am 01.12.2026, aber nur auf Q2, obwohl Q3 seit dem 10.11. eingereicht war (Pilot 09.12.2026, ACHR). */
  const b2 = { ...b, quarterly: { revenue: b.quarterly.revenue.map((r, i) => [...r.slice(0, 4), i < 2 ? "2026-08-10" : "2026-11-10", ...r.slice(5)]) } };
  assert.match(pruefe({ ...c, stand: "2026-12-01", datenstand: "2026-06-30" }, b2).fehler.join(), /älter als der jüngste Bericht/);
  assert.deepEqual(pruefe({ ...c, stand: "2026-11-11", datenstand: "2026-06-30" }, b2).fehler, [], "Bericht erst einen Tag alt");
  /* Jahresende nur mit Bilanzwerten (MAYS 12.12.2026): Datenstand gilt, auch wenn danach schon ein Quartal kam. */
  const b3 = { ...b, annual: { ...b.annual, assets: [[2026, "FY", "2026-12-31", 9e9, "2027-02-20", "e", 0]] },
    quarterly: { revenue: [...b.quarterly.revenue, [2027, "Q1", "2027-03-31", 210e6, "2027-05-01", "f", 0]] } };
  assert.deepEqual(pruefe({ ...c, stand: "2027-04-01", datenstand: "2026-12-31" }, b3).fehler, []);
  /* Der Bestand (jede Datei unter aktie/reel-content gegen die committeten SEC-Bündel) ist ein Querschnitt über erzeugte Daten:
     ein nachgereichter 10-Q im SEC-Lauf machte ihn rot und damit jeden fremden PR (AIAI, 23.12.2026, #3227). Dieselbe Prüfung,
     unverändert, steht in core/tests/state/reel-fakten.test.mjs: streng auf main, im Zeitplan (Alarm-Issue) und in jedem PR,
     der Reel-Inhalte, die Prüfung oder ihre Eingangsdaten berührt (scripts/ci/state-gate.mjs). */
});

test("RL-11 Aktualisierungs-Paket: Meldungen seit dem Datenstand, wesentliche markiert", async () => {
  const { meldungen } = await import("../producer/reel-paket.mjs");
  const sub = { cik: "123", filings: { recent: { form: ["8-K", "10-Q", "4", "8-K", "25-NSE"], filingDate: ["2026-11-20", "2026-11-05", "2026-11-04", "2026-09-01", "2026-12-01"],
    reportDate: ["2026-11-19", "2026-09-30", "", "", ""], items: ["2.01,9.01", "", "", "2.02", ""], accessionNumber: ["0001-26-1", "0001-26-2", "0001-26-3", "0001-26-4", "0001-26-5"],
    primaryDocument: ["a.htm", "q.htm", "f.xml", "b.htm", "c.xml"] } } };
  const m = meldungen(sub, "2026-09-30");
  assert.deepEqual(m.map((x) => x.datum + " " + x.form + (x.wesentlich ? " !" : "")), ["2026-11-05 10-Q", "2026-11-20 8-K !", "2026-12-01 25-NSE !"]);
  assert.equal(m[1].url, "https://www.sec.gov/Archives/edgar/data/123/0001261/a.htm");
  assert.equal(m[1].index, "https://www.sec.gov/Archives/edgar/data/123/0001261/0001-26-1-index.htm", "Index führt zur Anlage EX-99.1");
});

test("RL-12 Kein vorgetäuschter Stand: veraltetes SEC-Bündel und Nur-Datum-Änderungen werden erkannt", async () => {
  const { neuesterBericht, nurDatum } = await import("../producer/reel-fakten.mjs");
  const alt = { annual: { revenue: [[2011, "FY", "2011-12-31", 5e6, "2012-03-01"]] } };
  assert.equal(neuesterBericht(alt, "2026-12-09").veraltet, true, "Bündel endet 2011: nicht als neuer Datenstand vorschlagen");
  const frisch = { quarterly: { revenue: [[2026, "Q3", "2026-09-30", 5e6, "2026-11-05"]] } };
  assert.equal(neuesterBericht(frisch, "2026-12-09").veraltet, undefined);
  const a = { ticker: "X", stand: "2026-08-01", datenstand: "2026-06-30", hook: "h", belege: [{ url: "u" }] };
  assert.equal(nurDatum(a, { ...a, stand: "2026-12-09", datenstand: "2026-09-30", belege: [{ url: "v" }] }), true);
  assert.equal(nurDatum(a, { ...a, stand: "2026-12-09", datenstand: "2026-09-30", hook: "neu" }), false);
  assert.equal(nurDatum(a, { ...a }), false, "unverändert ist keine Nur-Datum-Änderung");
});

test("RL-Z Zeitreise: Story-Satz und Diagramm zeigen denselben Zeitraum (sonst kein Satz)", () => {
  const elf = Array.from({ length: 11 }, (_, i) => 2015 + i);
  const d = detail();
  d.fundamentals.journey.tracks.revenue = elf.map((fy, i) => ({ fy, v: 100e6 * (i + 1) }));
  d.fundamentals.story = { available: true, horizon: { years: 10, from: 2015, to: 2025 }, statements: [{ text: "Der Umsatz hat sich in 10 Jahren auf das 11-Fache gesteigert." }] };
  const v = R.compose(d, null).scenes.find((s) => s.kind === "verlauf");
  assert.equal(v.title, "Der Umsatz hat sich in 10 Jahren auf das 11-Fache gesteigert.");
  assert.deepEqual([v.tracks[0].points[0].fy, v.tracks[0].points.at(-1).fy], [2015, 2025], "Balken von–bis = Horizont des Satzes");
  // Horizont-Anfang fehlt in der Reihe: lieber neutraler Titel als ein Widerspruch zur Grafik
  d.fundamentals.journey.tracks.revenue = elf.slice(3).map((fy, i) => ({ fy, v: 100e6 * (i + 1) }));
  const w = R.compose(d, null).scenes.find((s) => s.kind === "verlauf");
  assert.equal(w.title, "Umsatz seit 2018");
});

test("RL-13 Geschäftsjahr: Aktiendatei oder das folgende, wenn sie nachhinkt; älter oder weiter voraus blockiert", async () => {
  const { gjFehler } = await import("../producer/reel-check.mjs");
  assert.equal(gjFehler("segmente", 2025, 2025, 2026), null);
  assert.equal(gjFehler("segmente", 2026, 2025, 2026), null, "Aktiendatei hinkt ein Jahr nach (DEO, AMX)");
  assert.match(gjFehler("segmente", 2024, 2025, 2026), /nicht das Geschäftsjahr/);
  assert.match(gjFehler("segmente", 2027, 2025, 2026), /nicht das Geschäftsjahr/);
  assert.match(gjFehler("geldquellen", 2027, 2026, 2026), /nicht das Geschäftsjahr/, "nicht in der Zukunft");
});

test("RL-14 Aktualität: neuere SEC-Meldung erkennen, Zahlen des Datenstands im Text, Stichtage von Bestandsgrößen zählen nicht", async () => {
  const { neuereMeldung } = await import("../producer/reel-paket.mjs");
  const { nenntDatenstand, periodenEnden } = await import("../producer/reel-fakten.mjs");
  const sub = (form, filingDate, reportDate, items = "") => ({ filings: { recent: { form: [form], filingDate: [filingDate], reportDate: [reportDate], items: [items] } } });
  assert.equal(neuereMeldung(sub("10-Q", "2026-12-09", "2026-10-25"), "2026-07-26").periode, "2026-10-25", "NVDA: neuer 10-Q");
  assert.equal(neuereMeldung(sub("8-K", "2026-11-17", "2026-11-17", "2.02,9.01"), "2026-07-26").form, "8-K 2.02", "Ergebnis-Mitteilung vor dem 10-Q");
  assert.equal(neuereMeldung(sub("8-K", "2026-08-26", "2026-08-26", "2.02"), "2026-07-26"), null, "Mitteilung zum Datenstand selbst");
  assert.equal(neuereMeldung(sub("10-Q", "2026-08-26", "2026-07-26"), "2026-07-26"), null);
  assert.equal(neuereMeldung(sub("10-Q", "2026-10-29", "2026-10-29"), "2026-09-30"), null, "SAH: Einreichungstag als Periode eingetragen");
  const b = { quarterly: { revenue: [[2027, "Q1", "2026-04-26", 81.6e9, "2026-05-20"], [2027, "Q2", "2026-07-26", 96.2e9, "2026-08-26"]] }, annual: { shares: [[2026, "FY", "2026-08-20", 24e9, "2026-08-26"]] } };
  assert.deepEqual(periodenEnden(b), ["2026-04-26", "2026-07-26"]);
  assert.equal(nenntDatenstand({ datenstand: "2026-07-26", satz: "Umsatz im Quartal 96,2 Mrd. $." }, b), true);
  assert.equal(nenntDatenstand({ datenstand: "2026-07-26", satz: "Halbjahr: 177,8 Mrd. $ Umsatz." }, b), true, "laufende Summe Q1+Q2");
  assert.equal(nenntDatenstand({ datenstand: "2026-07-26", satz: "Im Geschäftsjahr 215,9 Mrd. $ Umsatz." }, b), false, "nur Jahreszahl: veraltet");
});

test("RL-15 Geschäftsmodell, Burggraben und Zuletzt passiert: drei Fälle, Belege, Ablauf nach 183 Tagen, Stärken behaupten nie mehr", () => {
  const base = () => { const c = Object.assign(content(), { stand: "2026-12-10" }); delete c.burggraben; delete c.geschaeft; delete c.zuletzt; return c; };
  const titel = (c) => R.compose(detail(), c, "2026-12-12").scenes.filter((s) => s.kind === "list")[0].title;
  assert.equal(titel(base()), "Worin Test stark ist", "ohne Einordnung: neutraler Titel");

  const klar = Object.assign(base(), {
    geschaeft: { schritte: [{ icon: "users", titel: "Kunden", text: "Firmen bestellen Prüfstände." }, { icon: "box", titel: "Produkt", text: "Geräte und Software." }, { icon: "loop", titel: "Wiederkehrend", text: "Wartungsverträge über Jahre." }], beleg: [0] },
    burggraben: { fall: "klar", arten: ["wechselkosten"], satz: "Wer einmal umgestellt hat, wechselt nur mit großem Aufwand.", vergleich: [{ name: "Firma A", text: "Bietet nur Geräte ohne Software an." }, { name: "Firma B", text: "Kleiner, vor allem in Europa tätig." }], beleg: [0, 1] },
    zuletzt: [{ datum: "2026-11-20", art: "chefwechsel", text: "Neue Finanzchefin seit 20.11.2026.", beleg: [1] }, { datum: "2026-01-05", art: "uebernahme", text: "Kauf eines Zulieferers abgeschlossen.", beleg: [0] }]
  });
  assert.deepEqual(R.validateContent(klar), []);
  const r = R.compose(detail(), klar, "2026-12-12"), kinds = r.scenes.map((s) => s.kind);
  assert.ok(kinds.indexOf("geschaeft") === kinds.indexOf("satz") + 1, "Geschäftsmodell direkt nach dem Satz");
  assert.ok(kinds.includes("graben") && kinds.indexOf("graben") < kinds.indexOf("list"));
  assert.equal(titel(klar), "Was Test schwer angreifbar macht");
  const z = r.scenes.find((s) => s.kind === "zuletzt");
  assert.equal(z.items.length, 1, "Eintrag älter als 183 Tage verschwindet");
  assert.equal(z.items[0].datum, "20.11.2026");
  assert.equal(R.compose(detail(), Object.assign(base(), { zuletzt: [klar.zuletzt[1]] }), "2026-12-12").scenes.some((s) => s.kind === "zuletzt"), false);

  const keiner = Object.assign(base(), { burggraben: { fall: "keiner", satz: "Viele Anbieter fördern dasselbe Öl, der Preis entscheidet.", worauf: [{ icon: "drop", titel: "Ölpreis", text: "Bestimmt den Umsatz je Barrel." }, { icon: "coin", titel: "Kosten je Barrel", text: "Entscheidet, was übrig bleibt." }], beleg: [0] } });
  assert.deepEqual(R.validateContent(keiner), []);
  assert.equal(titel(keiner), "Was Test mitbringt");
  assert.equal(titel(Object.assign(base(), { burggraben: { fall: "nische", satz: "Stark in einer kleinen Nische mit wenigen Anbietern.", beleg: [0] } })), "Worin Test sich abhebt");

  const fehler = (patch) => R.validateContent(Object.assign(base(), patch)).join(" | ");
  assert.match(fehler({ burggraben: { fall: "klar", satz: "Ein Satz, der lang genug ist für die Prüfung.", beleg: [0] } }), /mindestens eine Art/);
  assert.match(fehler({ burggraben: { fall: "klar", arten: ["marke"], satz: "Ein Satz, der lang genug ist für die Prüfung.", beleg: [0] } }), /vergleich: 2 bis 3/);
  assert.match(fehler({ burggraben: { fall: "keiner", arten: ["marke"], satz: "Ein Satz, der lang genug ist für die Prüfung.", worauf: keiner.burggraben.worauf, beleg: [0] } }), /bei „keiner“ leer/);
  assert.match(fehler({ burggraben: { fall: "stark", satz: "Ein Satz, der lang genug ist für die Prüfung.", beleg: [0] } }), /klar, nische oder keiner/);
  assert.match(fehler({ burggraben: { fall: "nische", arten: ["groesse"], satz: "Ein Satz, der lang genug ist für die Prüfung.", beleg: [0] } }), /arten\[0\]/);
  assert.match(fehler({ burggraben: { fall: "nische", satz: "Ein Satz, der lang genug ist für die Prüfung.", beleg: [99] } }), /Beleg 99 gibt es nicht/);
  assert.match(fehler({ burggraben: { fall: "nische", satz: "Ein Satz, der lang genug ist für die Prüfung." } }), /Nummer des Belegs fehlt/);
  assert.match(fehler({ geschaeft: { schritte: klar.geschaeft.schritte.slice(0, 2), beleg: [0] } }), /genau 3/);
  assert.match(fehler({ zuletzt: [{ datum: "2026-12-11", art: "ergebnis", text: "Quartal nach dem Stand gemeldet.", beleg: [0] }] }), /nicht nach dem Stand/);
  assert.match(fehler({ zuletzt: [{ datum: "2026-12-01", art: "gerücht", text: "Ein Ereignis ohne passende Art.", beleg: [0] }] }), /art:/);
  assert.match(fehler({ burggraben: { fall: "nische", satz: "Eine große Chance für Anleger in dieser Nische.", beleg: [0] } }), /Wortwahl/);
});

test("RL-16 Burggraben gegen die Zahlen: „keiner“ bei hoher Marge und „klar“ bei Verlust brauchen eine Begründung", async () => {
  const { grabenFehler } = await import("../producer/reel-check.mjs");
  assert.match(grabenFehler({ fall: "keiner" }, 100, 25), /Nettomarge 25 %/);
  assert.equal(grabenFehler({ fall: "keiner" }, 100, 5), null);
  assert.equal(grabenFehler({ fall: "keiner", begruendung: "Rohstoffpreis auf Rekordhoch, Marge im Mehrjahresschnitt niedrig." }, 100, 25), null);
  assert.match(grabenFehler({ fall: "klar" }, 100, -3), /Verlust/);
  assert.equal(grabenFehler({ fall: "nische" }, 100, -3), null);
  assert.equal(grabenFehler(undefined, 100, 25), null);
});

test("RL-17 Warum?: Gründe gehören zum Datenstand, Zitat mit Sprecher und Datum, Szene verschwindet nach 270 Tagen", async () => {
  const { warumFehler } = await import("../producer/reel-check.mjs");
  const { ohneWarum } = await import("../producer/reel-queue.mjs");
  const base = () => { const c = Object.assign(content(), { stand: "2026-12-10", datenstand: "2026-09-30" }); delete c.warum; delete c.warumOffen; return c; };
  const punkt = { icon: "pct", frage: "Warum stieg die Bruttomarge?", antwort: "Mehr Software im Verkaufsmix: 40 % nach 38 % im Vorjahresquartal.", original: "Gross margin increased primarily due to a chance shift to software.", beleg: [0] };
  const zitat = { text: "Die Nachfrage nach unserer Software trug das Quartal.", original: "There is a chance demand for software carried the quarter.", sprecher: "Erika Muster", rolle: "Finanzchefin", datum: "2026-10-28", beleg: [1] };
  const gut = Object.assign(base(), { warum: { periode: "2026-09-30", punkte: [punkt], zitat } });
  assert.deepEqual(R.validateContent(gut), [], "Wortwahl prüft die Übersetzung, nicht den englischen Wortlaut");
  const s = R.compose(detail(), gut, "2026-12-12").scenes.find((x) => x.kind === "warum");
  const z = R.compose(detail(), gut, "2026-12-12").scenes.find((x) => x.kind === "zitat");
  assert.equal(s.bis, "30.09.2026"); assert.equal(z.datum, "28.10.2026"); assert.equal(z.uebersetzt, true);
  assert.equal(JSON.stringify(z).includes("chance"), false, "Wortlaut bleibt in der Datei");
  const da = (heute) => R.compose(detail(), gut, heute).scenes.some((x) => x.kind === "warum");
  assert.equal(da("2027-06-27"), true); assert.equal(da("2027-06-28"), false, "271 Tage nach dem Periodenende");
  const fehler = (w) => R.validateContent(Object.assign(base(), { warum: { ...gut.warum, ...w } })).join(" | ");
  assert.match(fehler({ periode: "2026-06-30" }), /muss dem Datenstand entsprechen/);
  assert.match(fehler({ periode: "2026-12-31" }), /höchstens bis zum Stand/);
  const auslage = Object.assign(base(), { datenstand: "2025-12-31", warum: gut.warum });
  assert.deepEqual(R.validateContent(auslage), [], "jüngeres Quartal aus dem 6-K ist erlaubt");
  const { warumAlt } = await import("../producer/reel-queue.mjs"), alt = warumAlt({ heute: "2099-01-01" });
  assert.ok(alt.length > 1000 && alt.every((r) => r.periode < "2099")); assert.ok(alt[0].marketCap >= alt[1].marketCap);
  assert.match(fehler({ punkte: [] }), /1 bis 3/);
  assert.match(fehler({ punkte: [{ ...punkt, frage: "Die Bruttomarge stieg" }] }), /Warum …/);
  assert.match(fehler({ punkte: [{ ...punkt, beleg: undefined }] }), /Nummer des Belegs/);
  assert.match(fehler({ zitat: { ...zitat, datum: "2026-09-01" } }), /Telefonkonferenz/);
  assert.match(fehler({ zitat: { ...zitat, sprecher: "" } }), /sprecher/);
  assert.equal(warumFehler(gut), null);
  assert.match(warumFehler({ warum: { punkte: [{ ...punkt, original: undefined }] } }), /Wortlaut der Firma/);
  assert.match(warumFehler({ warum: { punkte: [{ ...punkt, original: "Gross margin was 40 percent." }] } }), /Wortlaut der Firma/);
  assert.match(warumFehler({ warum: { punkte: [punkt, punkt] } }), /doppelt/);
  assert.match(warumFehler({ stand: "2027-01-03", datenstand: "2026-09-30" }), /warum fehlt/);
  assert.equal(warumFehler({ stand: "2026-12-13" }), null, "Bestand füllt sich mit dem nächsten Bericht");
  assert.equal(warumFehler({ stand: "2027-01-03", warumOffen: "Der Bericht nennt nur Zahlen, keine Gründe." }), null);
  const offen = ohneWarum().slice(0, 50);
  for (let i = 1; i < offen.length; i++) assert.ok(offen[i - 1].marketCap >= offen[i].marketCap, "größter Börsenwert zuerst");
});

test("RL-10 Europa in der Warteschlange: Titel mit Geschäftszahlen nach Börsenwert, bereit zuerst, Grund bei den übrigen", async () => {
  const { europa } = await import("../producer/reel-queue.mjs");
  const all = await europa();
  assert.ok(all.length >= 500);
  const bereit = all.filter((r) => r.bereit);
  assert.ok(bereit.length >= 400);
  assert.deepEqual(all.slice(0, bereit.length), bereit, "bereit zuerst");
  for (let i = 1; i < bereit.length; i++) assert.ok(bereit[i - 1].marketCap >= bereit[i].marketCap, "nach Börsenwert");
  for (const r of all.filter((x) => !x.bereit)) assert.ok(r.fehlt.length > 0, r.securityId);
  const sap = all.find((r) => r.securityId === "ref_SAP_DE_XETR");
  assert.equal(sap.bereit, true);
  assert.equal(sap.href, "/discover/#/s/EUROPE/ref_SAP_DE_XETR");
});

test("RL-K Kurs-Szenen (Owner 24.12.2026): Zeitreise, Jahr für Jahr, Sparplan aus der Kursreihe, höchstens 20 Jahre", () => {
  // Wochenschlüsse 2000 bis 2026, danach Tagesschlüsse; +10 % je Jahr, Einbruch 2008.
  const pts = [];
  let v = 10, t = Date.parse("2000-01-07");
  while (t < Date.parse("2026-01-01")) { const y = new Date(t).getUTCFullYear(); v *= y === 2008 ? 0.99 : 1.0018; pts.push([new Date(t).toISOString().slice(0, 10), +v.toFixed(4)]); t += 7 * 864e5; }
  for (t = Date.parse("2026-01-02"); t <= Date.parse("2026-12-18"); t += 864e5) { v *= 1.0003; pts.push([new Date(t).toISOString().slice(0, 10), +v.toFixed(4)]); }
  const r = R.compose(detail(), null, "2026-12-24", { points: pts, cur: "$" });
  const kinds = r.scenes.map((s) => s.kind);
  assert.deepEqual(kinds.slice(kinds.indexOf("verlauf"), kinds.indexOf("verlauf") + 4), ["verlauf", "weg", "jahre", "sparplan"]);
  assert.equal(r.scenes.find((s) => s.kind === "verlauf").name, "Umsatz und Gewinn", "nur eine „Zeitreise“ im Reel");
  const w = r.scenes.find((s) => s.kind === "weg");
  assert.equal(w.name, "Die Zeitreise");
  assert.equal(w.theme, "dark");
  assert.ok(w.w.von >= Date.parse("2006-12-17"), "höchstens 20 Jahre");
  assert.ok(w.w.tief && w.w.tief.pct < -30, "Einbruch 2008 erkannt");
  assert.ok(w.w.punkte.length < 1100, "Tagesschlüsse auf Wochen verdichtet");
  const html = R.RENDER.weg(w, {});
  assert.match(html, /Aus 10\.000 \$ wurden/);
  assert.match(html, /US-Dollar gerechnet, nur Kursentwicklung ohne Dividenden/);
  const j = r.scenes.find((s) => s.kind === "jahre");
  assert.equal(j.lauf, true, "Kurse bis 18.12.: 2026 läuft noch und zählt nicht als volles Jahr");
  assert.equal(j.n, 19, "volle Jahre 2007 bis 2025");
  assert.match(R.RENDER.jahre(j, {}), /laufendes Jahr bis heute/);
  assert.equal(j.worst.y, 2008);
  const sp = r.scenes.find((s) => s.kind === "sparplan").sp;
  assert.equal(sp.ein, sp.monate * 100);
  assert.match(R.RENDER.sparplan(r.scenes.find((s) => s.kind === "sparplan"), {}), /100 \$ jeden Monat/);
  assert.equal(r.kurs, true);
  assert.match(R.RENDER.finale(r.scenes.at(-1), { seen: {}, answer: 0 }, r), /kein verlässlicher Hinweis auf die Zukunft/);
  for (const s of r.scenes) { const m = R.BANNED.exec(JSON.stringify(s)); assert.equal(m, null, s.kind + ": " + (m && m[0])); }
  // Euro-Reihe (Europa) und ohne Reihe
  const eu = R.compose(detail(), null, "2026-12-24", { points: pts, cur: "€" });
  assert.match(R.RENDER.weg(eu.scenes.find((s) => s.kind === "weg"), {}), /Aus 10\.000 € wurden/);
  assert.ok(!R.compose(detail(), null).scenes.some((s) => s.kind === "weg"));
  // zu kurze Reihe: keine Kurs-Szenen
  assert.ok(!R.compose(detail(), null, null, { points: pts.slice(-60), cur: "$" }).scenes.some((s) => s.kind === "weg"));
});
