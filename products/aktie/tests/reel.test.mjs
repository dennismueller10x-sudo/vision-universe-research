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
    const r = veraltet({ stocks, done, heute: "2026-12-07" });
    assert.deepEqual(r.map((x) => x.ticker + ":" + x.grund), ["WEG:ohne Aktie", "ALT:älter als 12 Monate", "NEU:neues Geschäftsjahr"]);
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
