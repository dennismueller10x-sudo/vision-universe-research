/* Prüfung 25.12.2026 (Aktienseite): Beträge tragen ihre Berichtswährung, Zeiträume heißen, was sie sind, und ein Urteil über mehrere
   Jahre steht nicht neben einer gegenteiligen jüngsten Zahl ohne Zeitangabe. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const read = (p) => readFileSync(join(ROOT, p), "utf8");
const M = require(join(ROOT, "assets", "vu-stock-sheet.js")).model;
const R = require(join(ROOT, "aktie", "reel.js"));
const EU = require(join(ROOT, "aktie", "europa.js")).model;

const jahre = (vs, last = 2025) => vs.map((v, i) => ({ fy: last - vs.length + 1 + i, v }));
const cat = (id, grade, value, fy = 2025) => ({ id, grade, value, evidence: { periodEnd: { fy } } });
const detail = (o = {}) => ({ symbol: "TST", companyName: "Test Inc", price: { value: 50 },
  geschaeftszahlen: { status: "CALCULATED", quelle: "SEC_CONSUMER", basis: "TTM", einheit: "usd_m", umsatzTTM: 330e3, umsatzWachstum: 0.06, marge: 0.3, zeitraum: { bis: "2026-09-30" }, ...o.g },
  fundamentals: { available: true, latestFiscalYear: 2025, units: { revenue: "DKK", net_income: "DKK", operating_income: "DKK", ...o.units },
    latest: { fiscalYear: 2025, annual: { revenue: { v: 309e9 }, net_income: { v: 102e9 }, operating_income: { v: 128e9 } } },
    health: { available: true, horizon: { years: 10 }, categories: [cat("growth", "Stark", 0.11), cat("profitability", "Sehr stark", 0.33)], ...o.health },
    valuation: { marketCap: { value: 200e9, currency: "USD" } },
    journey: { available: true, tracks: { revenue: jahre(o.rev || [232e9, 290e9, 309e9]), net_income: jahre([84e9, 101e9, 102e9]) } } } });

test("WZ-1 Beträge aus dem Bericht stehen in der Berichtswährung, der Kurs in Dollar", () => {
  const v = M.summarize({ ticker: "TST", detail: detail() });
  assert.equal(v.money, "DKK"); assert.deepEqual(v.tracks.map((t) => t.money), ["DKK", "DKK"]);
  assert.equal(v.facts[0].value, "330,0 Mrd. DKK"); assert.equal(v.price.currency, "USD");
  const usd = detail(); usd.fundamentals.units = { revenue: "USD" };
  assert.equal(M.summarize({ ticker: "TST", detail: usd }).facts[0].value, "330,0 Mrd. $");
  assert.equal(M.reportCur({ geschaeftszahlen: { einheit: "gbp_m" } }), "GBP"); assert.equal(M.reportCur(null), "USD");
  assert.equal(M.reportCur({ fundamentals: { units: { revenue: "TWD", net_income: "USD" } } }, "net_income"), "USD", "je Reihe ihre eigene Einheit");
});

test("WZ-2 Reel: Bericht in der Berichtswährung, Börsenwert in der Kurswährung, keine Marge über zwei Währungen", () => {
  const r = R.compose(detail()), s = (k) => r.scenes.find((x) => x.kind === k);
  assert.deepEqual(s("stats").items.map((x) => x.big), ["309 Mrd. DKK", "102 Mrd. DKK", "200 Mrd. $"]);
  assert.match(s("guess").frage, /^Von 100 DKK Umsatz/); assert.equal(s("guess").einheit, "DKK");
  assert.match(s("hundert").title, /100 DKK/); assert.equal(s("hundert").cur, "DKK"); assert.equal(s("verlauf").tracks[0].cur, "DKK");
  assert.ok(r.scenes.at(-1).quiz.optionen.every((o) => / DKK$/.test(o)));
  assert.ok(!JSON.stringify(r.scenes.filter((x) => x.kind !== "stats")).includes("$"));
  const gemischt = R.compose(detail({ units: { net_income: "USD" } }));
  assert.ok(!gemischt.scenes.some((x) => x.kind === "guess"), "Gewinn in USD, Umsatz in DKK: keine Quote");
  const eur = R.compose(detail({ units: { revenue: "EUR", net_income: "EUR", operating_income: "EUR" }, g: { quelle: "FISCAL_AI" } }));
  assert.match(eur.scenes.find((x) => x.kind === "guess").frage, /Von 100 € Umsatz: Wie viele Euro bleiben/);
  assert.match(eur.quelle, /Geschäftsberichten/); assert.equal(r.quelle, undefined, "US-Reel: Quelle bleibt die SEC");
  assert.match(read("aktie/reel.js"), /reel\.quelle \|\| "Zahlen aus Pflichtmeldungen an die US-Börsenaufsicht/);
});

test("WZ-3 Geschäftsjahr heißt nicht „zwölf Monate“", () => {
  const d = detail({ g: { basis: "FY", zeitraum: { fy: 2024 }, umsatzWachstum: 0.34 } }), v = M.summarize({ ticker: "TST", detail: d });
  assert.match(v.business.sentence, /zuletzt \+34 % im Geschäftsjahr 2024\./); assert.doesNotMatch(v.business.sentence, /zwölf Monaten/);
  assert.equal(v.facts[0].label, "Umsatz Geschäftsjahr 2024");
  assert.equal(M.summarize({ ticker: "TST", detail: detail() }).facts[0].label, "Umsatz 12 Monate");
});

test("WZ-4 Urteil über mehrere Jahre und jüngste Veränderung getrennt, mit Zeitraum", () => {
  const v = M.summarize({ ticker: "TST", detail: detail({ g: { umsatzWachstum: -0.08 } }) });
  assert.equal(v.business.sentence, "Wächst und verdient sehr gut. Umsatz +11 % pro Jahr über 10 Jahre, zuletzt −8 % in zwölf Monaten.");
});

test("WZ-5 Marge mit Vorzeichenwechsel: beide Zeiträume im Satz, Stufe unverändert; Fundamental, Discover und Aktienseite gleich", () => {
  const verlust = detail({ g: { marge: 0.085 }, health: { categories: [cat("growth", "Stark", 0.12), cat("profitability", "Negativ", -0.004)] } });
  assert.deepEqual(M.businessVerdict(verlust), { text: "Wächst und machte im Geschäftsjahr 2025 Verlust, zuletzt mit Gewinn", kind: "weak", label: "Negativ" });
  const gewinn = detail({ g: { marge: -0.02 }, health: { categories: [cat("growth", "Stark", 0.12), cat("profitability", "Solide", 0.05)] } });
  assert.equal(M.businessVerdict(gewinn).text, "Wächst und verdiente im Geschäftsjahr 2025 solide, zuletzt mit Verlust"); assert.equal(M.businessVerdict(gewinn).label, "Solide");
  assert.equal(M.businessVerdict(detail()).text, "Wächst und verdient sehr gut");
  const src = read("fundamental/app.js"), body = src.slice(src.indexOf("  function business(raw) {"), src.indexOf("  /* Umsatzwachstum der jüngsten Periode"));
  const business = new Function("GRADE_KIND", "GROW_TXT", "PROF_TXT", body + "; return business;")(M.F_GRADE, M.F_GROW, M.F_PROF);
  const kern = (s) => s.slice(s.indexOf("var z = d.geschaeftszahlen, prof"), s.indexOf("return { text: F_GROW"));
  for (const d of [verlust, gewinn, detail()]) assert.deepEqual(business(d), M.businessVerdict(d));
  assert.equal(kern(read("discover/ui/overview.js")), kern(read("assets/vu-stock-sheet.js")));
});

test("WZ-6 Unbrauchbares Zwölf-Monats-Wachstum entfällt: Bewertungsgewinne im Umsatz, fehlende Vergleichsquartale; Versicherer in Europa", () => {
  const src = read("fundamental/app.js"), body = src.slice(src.indexOf("  function ttmGrowth(raw) {"), src.indexOf("  /* Umsatz über mehrere Jahre und zuletzt"));
  const ttm = new Function("isNum", body + "; return ttmGrowth;")((v) => typeof v === "number" && isFinite(v));
  const faelle = [[detail({ rev: [-20720e6, 185522e6, 176651e6, 220297e6], g: { umsatzTTM: 282886, umsatzWachstum: 1.12 } }), null],
    [detail({ rev: [4689e6, 488e6, 1240e6], g: { umsatzTTM: 2375.3, umsatzWachstum: 71.4 } }), null],
    [detail({ rev: [20e9, 60e9], g: { umsatzTTM: 130e3, umsatzWachstum: 1.17 } }), 1.17], [detail(), 0.06]];
  for (const [d, soll] of faelle) { assert.equal(M.recentGrowth(d), soll); assert.equal(ttm(d), soll); }
  const fd = { fundamentals: detail().fundamentals, geschaeftszahlen: { ...detail().geschaeftszahlen, umsatzWachstum: -0.21 } };
  const quelle = (industry) => EU.sourcesOf({ id: "ref_X", ticker: "X.DE", name: "X SE", fd, classification: { schema: "vu-europe-classification-1", securities: { ref_X: { sectorLabel: "Finanzen", industry } } } }, []);
  assert.equal(quelle("Versicherungen").detail.geschaeftszahlen.umsatzWachstum, null); assert.equal(quelle("Versicherungen").detail.geschaeftszahlen.umsatzTTM, 330e3);
  assert.equal(quelle("Banken").detail.geschaeftszahlen.umsatzWachstum, -0.21); assert.equal(fd.geschaeftszahlen.umsatzWachstum, -0.21, "Quelle bleibt unverändert");
});

test("WZ-7 Nächste Zone ist die nähere; junge Börsengänge tragen nur ihren echten Beginn", () => {
  const m = { support: { lo: 329, hi: 335 }, resistance: { lo: 350, hi: 355 } };
  assert.equal(M.nearestZone(m, 345.5).word, "Widerstand"); assert.equal(M.nearestZone(m, 337).word, "Unterstützung");
  assert.equal(M.nearestZone(m, 352).inside, "Widerstand"); assert.equal(M.nearestZone({}, 5), null);
  const r = { pct: -8, label: "1 Jahr · seit 13.10.2026", since: "seit 13.10.2026" };
  assert.equal(M.rangeLabel("1J", r, "2026-10-13", "2026-12-24").label, "Seit 13.10.2026");
  assert.equal(M.rangeLabel("1J", r, "2025-12-24", "2026-12-24").label, r.label); assert.equal(M.rangeLabel("Max", r, "2026-10-13", "2026-12-24").label, r.label);
  assert.equal(M.rangeLabel("1W", r, "2026-12-21", "2026-12-24").label, r.label, "Feiertagswoche ist kein junger Börsengang");
});

test("WZ-8 Kurznamen enden nicht mit „&“, „-“ oder Komma", () => {
  for (const [n, s] of [["JPMorgan Chase & Co", "JPMorgan Chase"], ["Eli Lilly & Co", "Eli Lilly"], ["Coty Inc - Class A", "Coty"], ["Johnson & Johnson", "Johnson & Johnson"]]) assert.equal(M.shortName(n), s);
});

test("WZ-9 Fenster: Short-Direktlink öffnet, Hedgefonds wartet auf seine Datei, Zurück schließt das Fenster", () => {
  const app = read("aktie/app.js");
  assert.match(app, /mod === "short" && st\.view\.shortData/); assert.match(app, /if \(!st\.settled && \(mod === "hedgefonds" \|\| mod === "technical"\)\) return;/);
  assert.match(app, /pushState\(\{ akSheet: id \}/); assert.match(app, /addEventListener\("popstate"/);
  assert.doesNotMatch(app, /">Urteil wie im Modul: Kurs/);
  const tc = new Function("return " + app.slice(app.indexOf("function titleCase(s)"), app.indexOf("\n", app.indexOf("function titleCase(s)"))))();
  assert.equal(tc("STÄRKSTE AKTIEN IM S&P 500"), "Stärkste Aktien im S&P 500"); assert.equal(tc("KI-GEWINNER"), "KI-Gewinner");
});

test("WZ-10 Discover: Berichtsbeträge in der Berichtswährung, Kurs in Dollar; Zeitraum im Satz", () => {
  const O = require(join(ROOT, "discover", "ui", "overview.js"));
  const nvo = { region: "US", fundamentals: { units: { revenue: "DKK" } } };
  assert.equal(O.cur(nvo), "DKK"); assert.equal(O.kursCur(nvo), "USD"); assert.equal(O.cur({ fundamentals: {} }), "USD");
  assert.equal(O.cur({ region: "EUROPE", fundamentals: { currency: "CHF" } }), "CHF");
  const g = (basis) => ({ basis, umsatzWachstum: 0.2, zeitraum: { fy: 2024 } });
  assert.equal(O.wachstumsSatz({ value: 0.11 }, { years: 10 }, g("TTM")).replace(/\u00a0/g, " "), " · Umsatz +11 % pro Jahr über 10 Jahre, zuletzt +20 % in 12 Monaten");
  assert.match(O.wachstumsSatz(null, {}, g("FY")), /^ · Umsatz \+20.% im GJ 2024$/);
});

test("WZ-11 Fundamental: Satz und Fakten nennen ihren Zeitraum, Beträge die Berichtswährung", () => {
  const src = read("fundamental/app.js");
  assert.match(src, /\[growthFact\(co\.raw\)/); assert.match(src, /Umsatz ' \+ \(nm\.basis === 'TTM' \? 'der letzten zwölf Monate'/);
  assert.doesNotMatch(src, /'von 100 € Umsatz bleiben '/);
});

test("WZ-12 Analyse: Kapitel zählen durch, auch wenn eines fehlt; Versicherungssparten heißen nicht Umsatz", () => {
  const app = read("aktie/app.js");
  assert.doesNotMatch(app, /anSec\("[^"]+", "0\d"/); assert.match(app, /replace\("%NR%", "0" \+ \(\+\+nr\)\)/);
  assert.match(app, /volumen \? "Geschäftsvolumen" : praemien \? "Gebuchte Prämien" : "Umsatz"/);
});
