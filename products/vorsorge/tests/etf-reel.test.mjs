// ETF-Reel (vorsorge/ui/etf-reel.js): Szenen aus liste.json und Detaildatei, Wortwahl ohne Empfehlung.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
globalThis.VUReel = require("../../../aktie/reel.js");
const ER = require("../../../vorsorge/ui/etf-reel.js");
const R = globalThis.VUReel;

function serie(jahre) { // woechentlich, +8 % pro Jahr, Einbruch im dritten Jahr
  const w = [], n = jahre * 52; let v = 100;
  for (let i = 0; i < n; i++) { v *= i > 104 && i < 120 ? 0.98 : 1.0015; w.push(v); }
  return { von: "2018-01-05", bis: new Date(Date.parse("2018-01-05") + (n - 1) * 7 * 864e5).toISOString().slice(0, 10), w };
}
const r = { i: "IE00TEST0001", n: "Test MSCI World UCITS ETF (Acc)", el: "Test", kl: "Aktien", t: 0.2, ev: "T", hn: 1400, ix: "MSCI World", vz: 1, av: true, kgv: 22, pa5: 9.4 };
const d = { serie: serie(8), top10: 26.3, pstand: "2026-12-21",
  h: [["APPLE INC", 5.8], ["NVIDIA CORP", 3.7], ["MICROSOFT CORP", 3.7], ["AMAZON COM INC", 3], ["BROADCOM INC", 2.1], ["X", 1]],
  la: [["Vereinigte Staaten", 73], ["Japan", 5.6], ["Vereinigtes Königreich", 3.5], ["Ohne Angabe", 1]], se: [["Technologie", 31], ["Finanzen", 16]] };
const rows = [r, { ...r, i: "IE00TEST0002", n: "Billig MSCI World UCITS ETF", t: 0.12 }].concat(Array.from({ length: 60 }, (_, k) => ({ i: "X" + k, vz: 1, kl: "Aktien", kgv: 15 + k / 5 })));

test("ER-1 Reel hat Zeitreise, Jahre, Sparplan, Quiz und ETF-Karte", () => {
  const reel = ER.compose(r, d, null, rows);
  const kinds = reel.scenes.map((s) => s.kind);
  assert.deepEqual(kinds.slice(0, 4), ["cover", "weg", "jahre", "sparplan"]);
  for (const k of ["guess", "hundert", "welt", "list", "kgv", "finale"]) assert.ok(kinds.includes(k), k);
  assert.equal(reel.short, "Test MSCI World");
  assert.equal(reel.kartenName, "ETF-Karte");
  const fin = reel.scenes.at(-1);
  assert.equal(fin.quiz.optionen[fin.quiz.richtig], "USA");
  assert.equal(reel.scenes.find((s) => s.kind === "welt").tracks[0].rows.some((x) => x.name === "Ohne Angabe"), false);
  assert.ok(/1 von|von/.test(R.RENDER.jahre(reel.scenes.find((s) => s.kind === "jahre"), {})));
});

test("ER-2 Tiefpunkt und Erholung werden aus der Reihe gemessen", () => {
  const w = ER.weg(d.serie);
  assert.ok(w.tief.pct < -20 && w.tief.pct > -35);
  assert.ok(w.tief.monate >= 1);
  const sp = ER.sparplan(d.serie, 100);
  assert.equal(sp.ein, sp.monate * 100);
});

test("ER-3 günstigerer ETF auf denselben Index wird beschrieben", () => {
  const list = ER.compose(r, d, null, rows).scenes.find((s) => s.kind === "list");
  assert.ok(list.items.some((x) => /Gleicher Index/.test(x.kurz) && /0,12 %/.test(x.text)));
});

test("ER-4 Szenen rendern; keine Empfehlungswörter; zu wenig Daten = kein Reel", () => {
  const reel = ER.compose(r, d, null, rows);
  ER.register(R);
  const html = reel.scenes.filter((s) => s.kind !== "finale" && s.kind !== "guess").map((s) => R.RENDER[s.kind](s, { track: 0, seen: {} }, reel)).join(" ");
  const text = (html.replace(/<[^>]+>/g, " ") + " " + reel.fine + " " + JSON.stringify(reel.scenes)).replace(/keine Anlageberatung und keine Empfehlung/g, "");
  assert.equal(R.BANNED.test(text), false, String(text.match(R.BANNED)));
  assert.match(reel.fine, /keine Anlageberatung/);
  assert.equal(ER.compose({ i: "X", n: "Leer" }, {}, null, []), null);
});

test("ER-5 ETF-Seite lädt Player und Reel", () => {
  const html = readFileSync(new URL("../../../vorsorge/index.html", import.meta.url), "utf8");
  assert.match(html, /aktie\/reel\.js[\s\S]*vorsorge\/ui\/etf-reel\.js[\s\S]*vorsorge\/app\.js/);
  assert.match(html, /aktie\/reel\.css/);
  assert.match(readFileSync(new URL("../../../vorsorge/ui/etfwelt.js", import.meta.url), "utf8"), /VUEtfReel/);
});

test("ER-6 auch junge ETFs ohne Kursreihe bekommen ein Reel (Kosten, Risiko)", () => {
  const jung = { i: "DE000TEST001", n: "Junger Fonds UCITS ETF", kl: "Aktien", t: 0.7, s: 4, vz: 1, au: "2026-11-18" };
  const reel = ER.compose(jung, {}, null, [jung]);
  assert.deepEqual(reel.scenes.map((s) => s.kind), ["cover", "kosten", "risiko", "finale"]);
  assert.match(R.RENDER.kosten(reel.scenes[1]), /70 €/);
  assert.match(R.RENDER.risiko(reel.scenes[2]), /Klassen bis 5/);
  assert.equal(reel.scenes[3].quiz.optionen[reel.scenes[3].quiz.richtig], "70 €");
});

test("ER-F Die Firmen dahinter: Beitrag = Anteil × Kursveränderung, Quant-Wert, ohne Firmendaten keine Szene", async () => {
  const H = [["Apple", 580, "AAPL"], ["Nvidia", 500, "NVDA"], ["Microsoft", 450, "MSFT"], ["Amazon", 300, "AMZN"], ["Broadcom", 250, "AVGO"],
    ["Meta", 240, "META"], ["Alphabet", 230, "GOOGL"], ["Tesla", 200, "TSLA"], ["JPMorgan", 150, "JPM"]].concat(Array.from({ length: 40 }, (_, k) => ["F" + k, 52, "T" + k]));
  const firmen = { AAPL: { n: "Apple", r1: 30 }, NVDA: { n: "NVIDIA", r1: -20 }, MSFT: { n: "Microsoft", r1: 10 }, AMZN: { n: "Amazon.com", r1: 40 },
    AVGO: { n: "Broadcom", r1: 60 }, META: { n: "Meta", r1: 5 }, GOOGL: { n: "Alphabet", r1: 50 }, TSLA: { n: "Tesla", r1: 0 }, JPM: { n: "JPMorgan", r1: 20 } };
  for (let k = 0; k < 40; k++) firmen["T" + k] = { n: "F" + k, r1: 2 };
  const F = { kurs1j: "2026-12-24", firmen };
  const rq = { ...r, q: 64.9 }, dq = { ...d, h: H, fx: [58, 61, 69, 49, 74, null, 77] };
  const reel = ER.compose(rq, dq, null, rows, F);
  const s = reel.scenes.find((x) => x.kind === "firmen");
  assert.ok(s, "Szene fehlt");
  assert.equal(s.rows[0].name, "Apple"); // 5,8 % × 30 % = 1,74 Punkte
  assert.ok(Math.abs(s.rows[0].b - 1.74) < 1e-9);
  assert.deepEqual(s.rows.map((x) => x.name), ["Apple", "Broadcom", "Amazon.com", "Alphabet", "Microsoft"]);
  assert.equal(s.bremse.name, "Nvidia");
  assert.equal(s.quant.staerke, "Profitabilität");
  assert.ok(s.cov > 30);
  const kinds = reel.scenes.map((x) => x.kind);
  assert.ok(kinds.indexOf("firmen") > kinds.indexOf("welt") && kinds.indexOf("firmen") < kinds.indexOf("kosten"));
  ER.register(R);
  const html = R.RENDER.firmen(s, {});
  assert.doesNotMatch(html, /undefined|NaN/);
  assert.match(html, /in US-Dollar, ohne Dividenden/);
  assert.match(html, /seit Dezember 2025/);
  assert.equal(R.BANNED.test(html.replace(/<[^>]+>/g, " ")), false);
  // ohne Firmendaten, zu wenig Abdeckung oder kein Aktien-ETF: keine Szene
  assert.equal(ER.compose(rq, dq, null, rows).scenes.some((x) => x.kind === "firmen"), false);
  assert.equal(ER.compose(rq, { ...dq, h: H.slice(0, 3) }, null, rows, F).scenes.some((x) => x.kind === "firmen"), false);
  assert.equal(ER.compose({ ...rq, kl: "Anleihen" }, dq, null, rows, F).scenes.some((x) => x.kind === "firmen"), false);
  // Kursveränderung im Erzeuger: ein Jahr, Tagessprung > Faktor 2 zählt nicht
  const { kursJahr } = await import("../producer/build-ucits.mjs");
  const PC = require("../../../quant/engines/published-close.js");
  const pts = []; for (let t = Date.parse("2025-12-01"); t <= Date.parse("2026-12-24"); t += 864e5) pts.push([new Date(t).toISOString().slice(0, 10), 100 + (t - Date.parse("2025-12-01")) / 864e5 / 10]);
  const ser = { schemaVersion: "discover-series-1.1.0", dataMode: "real", source: "tiingo", provider: "tiingo", status: "CALCULATED", priceSeriesType: "SPLIT_ADJUSTED", grain: "daily", publishBasis: "x", currency: "USD", asOf: "2026-12-24", points: pts };
  const k = kursJahr(ser, "2026-12-25", PC);
  assert.equal(k.von, "2025-12-24"); assert.equal(k.bis, "2026-12-24");
  assert.ok(k.r1 > 35 && k.r1 < 36, String(k.r1)); // 102,3 -> 138,8
  const sprung = { ...ser, points: pts.map((x, i) => (i > 300 ? [x[0], x[1] * 3] : x)) };
  assert.equal(kursJahr(sprung, "2026-12-25", PC).sprung, true);
  assert.equal(k.sprung, false);
  assert.equal(kursJahr({ ...ser, points: pts.slice(200) }, "2026-12-25", PC), null); // deckt das Jahr nicht ab
  // Euro: Dollar +20 %, Dollar je Euro von 1,20 auf 1,00 -> in Euro +44 %; GBX wie GBP; ohne Kurs kein Wert
  const { inEuro, bestaetigt, kursJahrEuropa } = await import("../producer/build-ucits.mjs");
  const fx = { USD: [["2025-12-20", 1.2], ["2026-12-23", 1.0]], GBP: [["2025-12-20", 0.8], ["2026-12-23", 0.8]] };
  assert.equal(inEuro({ r1: 20, von: "2025-12-24", bis: "2026-12-24" }, "USD", fx), 44);
  assert.equal(inEuro({ r1: 10, von: "2025-12-24", bis: "2026-12-24" }, "GBX", fx), 10);
  assert.equal(inEuro({ r1: 10, von: "2025-12-24", bis: "2026-12-24" }, "EUR", {}), 10);
  assert.equal(inEuro({ r1: 10, von: "2025-12-24", bis: "2026-12-24" }, "SEK", fx), null);
  // zweite Quelle: LS Exchange bestätigt (MRNA 27,34 -> 235,13 €), widerspricht (Faktor 3 daneben)
  const lsx = [["2025-12-23", 27.34], ["2026-12-23", 235.125]];
  assert.equal(bestaetigt(760, lsx, "2025-12-24", "2026-12-24"), true);
  assert.equal(bestaetigt(2500, lsx, "2025-12-24", "2026-12-24"), false);
  assert.equal(bestaetigt(760, [], "2025-12-24", "2026-12-24"), false);
  const eu = kursJahrEuropa({ currency: "EUR", points: pts }, "2026-12-25");
  assert.ok(eu.r1 > 35 && eu.r1 < 36);
  // Europa im Reel: Position ohne US-Ticker über die securityId im Link
  const H2 = H.map((h, i) => (i === 0 ? ["SAP", 580, null, "Deutschland", "Technologie", "#/s/EUROPE/ref_SAP_DE_XETR"] : h));
  const F2 = { ...F, r1Waehrung: "EUR", eu: { ref_SAP_DE_XETR: { n: "SAP", r1: 30 } } };
  const s2 = ER.compose(rq, { ...dq, h: H2 }, null, rows, F2).scenes.find((x) => x.kind === "firmen");
  assert.equal(s2.rows[0].name, "SAP");
  assert.match(R.RENDER.firmen(s2, {}), /in Euro, ohne Dividenden/);
});
