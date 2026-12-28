#!/usr/bin/env node
/* Alle Tests rund um das Musterdepot „Bericht plus Kurs“ in Euro, fuer die Liste auf /portfolios/#/bericht (Owner-Freigabe 28.12.2026: alles zeigen, auch
   was schlechter lief). Abgeschlossene Studien mit festem Zeitraum: einmal gebaut, Ergebnis products/portfolios/producer/bericht-tests.json.
   Eingabe: Artefakte der Laeufe (PROTOKOLL.md, Folgetests L, P, R, S, U), FRED-Reihen, French-Faktoren, EZB-Kurse. Regeln werden hier nicht gerechnet.
   Aufruf: build-bericht-tests.mjs --kombi= --wenige= --regeln= --laufen= --makro= --reihen= --french= --ecb= */
import fs from "node:fs";
import path from "node:path";
import { parseEcbHist } from "../../../scripts/vorsorge/lib/performance.mjs";
import { kursAm } from "./build-bericht-kurs.mjs";
import * as Q from "../../../scripts/research/gross/quote.mjs";
const START = 10000, r1 = (x) => Math.round(x * 1000) / 10;
/** Endwert, Jahresrendite und groesster Rueckgang in Euro aus Monatsrenditen in Dollar. */
export function euro(tage, netto, usd) { let w = START, h = w, t = 0; netto.forEach((x, i) => { w *= (1 + x) * kursAm(usd, tage[i]) / kursAm(usd, tage[i + 1]); h = Math.max(h, w); t = Math.min(t, w / h - 1); }); return { endwert: Math.round(w), jahr: r1((w / START) ** (12 / netto.length) - 1), rueck: r1(t) }; }
/** Nur Jahresrendite in Dollar bekannt: Endwert und Jahresrendite in Euro sind exakt, der Rueckgang bleibt in Dollar. */
export function ausDollar(jahr, tief, tage, usd) { const n = tage.length - 1, w = (1 + jahr) ** (n / 12) * kursAm(usd, tage[0]) / kursAm(usd, tage[n]); return { endwert: Math.round(START * w), jahr: r1(w ** (12 / n) - 1), rueck: r1(tief), dollar: true }; }
const S = { S1: "Leitzins steigt", S2: "Zinskurve steht verkehrt", S3: "Aufschlag für Firmenkredite steigt", S4: "Arbeitslosigkeit steigt", S5: "Inflation steigt stark", S6: "Zehnjahreszins steigt", S7: "Gesamtmarkt unter seinem 10-Monats-Schnitt", S8: "Je mehr Warnzeichen, desto weniger Aktien", S9: "Markt schwach und ein Warnzeichen: ganz raus" };
const R = { R1: "Zinsen steigen: halb Tagesgeld", R2: "Zinsen steigen: S&P 500 statt Depot", R3: "Ölpreis steigt: halb Tagesgeld", R4: "Ölpreis steigt: S&P 500 statt Depot", R5: "Zinsen oder Öl steigen: S&P 500", R6: "Zinsen steigen: ohne zinsempfindliche Aktien", R7: "Ölpreis steigt: ohne ölempfindliche Aktien", R8: "Zinsen steigen: nur mit starkem Cashflow" };
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n) => (process.argv.find((x) => x.startsWith("--" + n + "=")) || "").slice(n.length + 3), J = (n) => JSON.parse(fs.readFileSync(arg(n), "utf8")), usd = [...parseEcbHist(fs.readFileSync(arg("ecb"), "utf8")).get("USD")].sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const K = J("kombi").kurve, tage = [K[0][0], ...K.map((k) => k[1])], W = J("wenige"), reihe = (x) => { if (x.reihe.length !== K.length || x.reihe.some(([m], i) => m !== K[i][0])) throw new Error("Monate passen nicht: " + x.name); return euro(tage, x.reihe.map((y) => y[1]), usd); };
  const alle = [...W.ergebnis, ...W.nachbarn], finde = (n) => { const x = alle.find((y) => y.name === n); if (!x) throw new Error("Fehlt: " + n); return x; };
  const anzahl = [5, 8, 10, 12, 15, 20, 30, 50].map((n) => ["Die " + n + " besten, jeden Monat neu", reihe(finde([10, 20, 30, 50].includes(n) ? "jeden Monat die besten " + n : "die besten " + n))]).concat([10, 20, 30, 50].map((n) => ["Höchstens " + n + ", jede bleibt bis Raus", reihe(finde(n + " Plätze, halten bis zum Verkauf"))]),
    [["Die 10 besten, dreifache Kosten", reihe(finde("die besten 10, dreifache Kosten"))], ["Die 10 besten, einen Monat später", (() => { const x = finde("die besten 10, einen Monat spaeter"), o = K.length - x.reihe.length; if (o < 0 || o > 1 || x.reihe.some(([m], i) => m !== K[i + o][0])) throw new Error("Monate passen nicht: Verzug"); return euro(tage.slice(o), x.reihe.map((y) => y[1]), usd); })()]]);
  const r = Object.fromEntries(Q.REIHEN.map((k) => [k, Q.monatlich(fs.readFileSync(path.join(arg("reihen"), k + ".csv"), "utf8"))])), M = Q.markt(fs.readFileSync(arg("french"), "utf8")), plus = (m, k) => { const d = new Date(m + "-15T00:00:00Z"); d.setUTCMonth(d.getUTCMonth() + k); return d.toISOString().slice(0, 7); };
  for (const x of K) { const m = x[1].slice(0, 7); if (!M.has(m)) M.set(m, { markt: x[4], geld: r.TB3MS.get(plus(m, -1)) / 1200 }); }
  const L = K.map((x) => ({ aktien: x[2], geld: M.get(x[1].slice(0, 7)).geld })), z = K.map((x) => Q.quoten(Q.zeichen(plus(x[1].slice(0, 7), -1), r, M)));
  const lage = Object.entries(S).map(([k, n]) => [n + (k < "S8" ? ": halb Tagesgeld" : ""), euro(tage, Q.mitQuote(L, z.map((y) => y[k])), usd)]).concat(J("makro").ergebnis.map((x) => [R[x.regel.slice(0, 2)], ausDollar(x.bahn.jahr, x.bahn.tief, tage, usd)]));
  const D = (x) => ausDollar(x.depot.jahr, x.depot.tiefsterRueckgang, tage, usd), RG = J("regeln").ergebnis, LF = J("laufen").ergebnis, rg = (b, k) => D(RG.find((x) => x.bereich.startsWith(b) && x.regel.startsWith(k)));
  const regeln = [["Rein, wenn der Kurs stark auf den Bericht reagiert", rg("Rang 1 bis", "L2")], ["Rein, wenn das Geschäft schneller wuchs als der Kurs", rg("Rang 1 bis", "L3")], ["Dieselbe Regel bei kleineren Aktien (Platz 1.001 bis 2.000)", rg("Rang 1.001", "L1")], ["Starker Bericht: bleibt trotz schwachem Kurs", D(LF.find((x) => x.regel.startsWith("P1")))], ["Raus nur nach schwachem Bericht", D(LF.find((x) => x.regel.startsWith("P2")))]];
  const e = { schema: "bericht-kurs-tests-1", quelle: "scripts/research/gross/PROTOKOLL.md, Folgetests L, P, R, S, U", von: tage[0], bis: tage.at(-1), startwert: START, grundregel: euro(tage, K.map((x) => x[2]), usd), sp500: euro(tage, K.map((x) => x[4]), usd), bestanden: 0,
    gruppen: [["Weniger Aktien", anzahl], ["Vorsichtiger bei Zinsen, Inflation und Öl", lage], ["Andere Regeln für Rein und Raus", regeln]].map(([titel, l]) => ({ titel, zeilen: l.map(([name, x]) => [name, x.endwert, x.jahr, x.rueck, x.dollar ? 1 : 0]) })) };
  fs.writeFileSync(new URL("./bericht-tests.json", import.meta.url), JSON.stringify(e, null, 1) + "\n"); console.log(JSON.stringify(e.grundregel), JSON.stringify(e.sp500)); for (const g of e.gruppen) for (const x of g.zeilen) console.log(x.join(" | "));
}
