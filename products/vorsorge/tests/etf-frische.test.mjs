/* Aktuelle ETF-Kurse (Owner 25.12.2026): Alter in Handelstagen, ehrliches Ende, Tagesplan der LS Exchange, NAV-Tageslauf, Kennzahl. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { letzterSchluss, alter, grenze, ehrlichesEnde, kennzahl, bestandKennzahl, istGeschlossen, MIN_ANTEIL, AKTUELL_TAGE } from "../../../scripts/vorsorge/lib/frische.mjs";
import { abrufPlan, nurSchluss, verbraucht, LS_TAGESBUDGET } from "../../../scripts/vorsorge/lsx-prices.mjs";
import { anfuegen, fortsetzen, frischeAnbieter } from "../../../scripts/vorsorge/etf-nav-tag.mjs";
import { makeHttp } from "../../../scripts/vorsorge/lib/issuers.mjs";
import { deTag, hsWaehrung } from "../../../scripts/vorsorge/lib/issuers-extra.mjs";
import { inspect } from "../../../scripts/ci/overlay-data-branch.mjs";
import { urteil } from "../../../scripts/vorsorge/etf-frische-pruefen.mjs";
const Health = createRequire(import.meta.url)("../../../core/health.js");
const lies = (p) => readFileSync(new URL("../../../" + p, import.meta.url), "utf8");

test("FR-1 · Alter in Handelstagen: Wochenende und Feiertage zaehlen nicht; Schluss der LS Exchange 23 Uhr Berlin", () => {
  assert.equal(letzterSchluss(new Date("2026-12-25T11:00:00Z")), "2026-12-23", "24. und 25.12. ohne Handel");
  assert.equal(letzterSchluss(new Date("2027-01-04T21:00:00Z")), "2026-12-30", "vor 23 Uhr zaehlt der Tag noch nicht, 31.12. und 1.1. zu");
  assert.equal(letzterSchluss(new Date("2027-01-04T22:17:00Z")), "2027-01-04", "Winter: 22:17 UTC liegt nach Schluss");
  assert.equal(letzterSchluss(new Date("2027-07-05T22:17:00Z")), "2027-07-05", "Sommer: 00:17 Berlin, Vortag abgeschlossen");
  assert.equal(alter("2026-12-18", "2026-12-21"), 1, "Freitag auf Montag");
  assert.equal(alter("2026-12-24", "2026-12-23"), 0);
  assert.equal(alter(null, "2026-12-23"), null);
  assert.equal(alter(grenze("2026-12-23"), "2026-12-23"), AKTUELL_TAGE);
});

test("FR-2 · ehrliches Ende: keine Werte nach heute, keine Fortschreibung am Feiertag; echter Wert am Handelstag bleibt", () => {
  const r = [["2026-12-23", 26.56], ["2026-12-24", 26.55], ["2026-12-25", 26.55], ["2026-12-28", 26.55]];
  assert.equal(ehrlichesEnde(r, "2026-12-25").at(-1)[0], "2026-12-24");
  assert.equal(ehrlichesEnde([["2026-12-22", 1], ["2026-12-23", 1]], "2026-12-25").at(-1)[0], "2026-12-23");
  assert.equal(ehrlichesEnde([...r].reverse(), "2026-12-25")[0][0], "2026-12-23", "wird sortiert");
});

test("FR-3 · LS Exchange: der laufende Handelstag ist kein Schlusskurs", () => {
  const r = [["2026-12-22", 1], ["2026-12-23", 1.2]];
  assert.equal(nurSchluss(r, new Date("2026-12-23T15:30:00Z")).at(-1)[0], "2026-12-22");
  assert.equal(nurSchluss(r, new Date("2026-12-23T22:17:00Z")).at(-1)[0], "2026-12-23");
});

/** Umfang wie gemessen am 25.12.2026: 210 A, 960 B, 335 ausgeblendet, 2.420 mit NAV. */
function welt() {
  const isins = [], rows = [], out = {};
  const add = (n, k, r) => { for (let i = 0; i < n; i++) { const id = k + i; isins.push(id); rows.push({ i: id, ...r }); out[id] = { id: 1, reihe: [["2027-01-01", 1]], perf: { stichtag: "2027-01-04" }, stand: "2027-01-04", abruf: "2027-01-04T22:20:00Z" }; } };
  add(210, "A", { ps: "kurs", vz: 1, v: 500 }); add(960, "B", { ps: "kurs", vz: 1, v: 20 }); add(335, "C", { ps: "kurs", vz: 0 }); add(2420, "N", { ps: "nav", vz: 1, v: 900 });
  return { isins, rows, out };
}
test("FR-4 · Tagesplan: nie ueber 600 Anfragen, Klasse A taeglich, sichtbare ETFs hoechstens zwei Handelstage alt", () => {
  const { isins, rows, out } = welt();
  const tage = ["2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-11", "2027-01-12", "2027-01-13", "2027-01-14", "2027-01-15", "2027-01-18"];
  tage.forEach((tag, n) => {
    const { todo, plan } = abrufPlan({ isins, out, rows, schluss: tag, heute: tag });
    assert.ok(todo.length <= LS_TAGESBUDGET, tag + ": " + todo.length);
    assert.equal(plan.A, 210);
    assert.ok(!todo.some((i) => i[0] === "N"), "Fonds mit NAV brauchen die LS-Reihe nicht");
    for (const i of todo) out[i] = { ...out[i], perf: { stichtag: tag }, stand: tag, abruf: tag + "T22:20:00Z" };
    if (n < 3) return;
    const max = (k) => Math.max(...isins.filter((i) => i[0] === k).map((i) => alter(out[i].perf.stichtag, tag)));
    assert.equal(max("A"), 0); assert.ok(max("B") <= 2, tag + " B " + max("B"));
    if (n >= 7) assert.ok(max("C") <= 7, tag + " C " + max("C"));
  });
  assert.equal(verbraucht(out, Date.parse("2027-01-19T01:17:00Z")), 600, "der Vollauf wenige Stunden spaeter kennt den Verbrauch");
});

test("FR-5 · NAV anfuegen: Ueberlappung muss passen, sonst ganze Reihe neu", () => {
  const alt = { art: "bereinigt", reihe: [["2026-12-21", 100], ["2026-12-22", 101]] };
  assert.deepEqual(anfuegen(alt, { art: "bereinigt", reihe: [["2026-12-22", 101], ["2026-12-23", 102]] }).reihe.at(-1), ["2026-12-23", 102]);
  assert.equal(anfuegen(alt, { art: "bereinigt", reihe: [["2026-12-22", 99], ["2026-12-23", 100]] }), null, "neu skaliert");
  assert.equal(anfuegen(alt, { art: "nav", reihe: [["2026-12-22", 101], ["2026-12-23", 102]] }), null, "andere Art");
  assert.equal(anfuegen(alt, { art: "bereinigt", reihe: [["2026-12-23", 102]] }), null, "keine Ueberlappung");
});

test("FR-6 · Fortsetzen aus dem Sammelabruf: nur mit Anteilswert vom Ende der Reihe und ohne Sprung (iShares MDAX, 22./23.12.2026)", () => {
  const alt = { art: "gesamtrendite", reihe: [["2026-12-22", 58550.5526]], roh: ["2026-12-22", 249.7206] };
  const z = fortsetzen(alt, "2026-12-23", 252.8477);
  assert.ok(Math.abs(z.reihe.at(-1)[1] / 59283.7457 - 1) < 1e-5, "gleich der Gesamtrendite des Anbieters");
  assert.deepEqual(z.roh, ["2026-12-23", 252.8477]);
  assert.equal(fortsetzen({ ...alt, roh: ["2026-12-21", 247.8] }, "2026-12-23", 252.8), null);
  assert.equal(fortsetzen(alt, "2026-12-23", 25.28), null, "Split oder andere Waehrung");
  assert.equal(fortsetzen(alt, "2026-12-22", 249.7), null, "nichts Neues");
  assert.equal(deTag("23.Dez 2026  "), "2026-12-23"); assert.equal(deTag("4.März 2027"), "2027-03-04"); assert.equal(deTag("–"), null);
  assert.equal(hsWaehrung([{ columnId: "DropDown_PriceCurrency", selected: "b", groups: [{ options: [{ value: "USD", id: "a" }] }, { options: [{ value: "GBP", id: "b" }] }] }]), "GBP");
});

test("FR-7 · Sperre eines Anbieters: nach dem ersten 403 keine weitere Anfrage; 429 wird im Tageslauf nicht wiederholt", async () => {
  let n = 0;
  const http = { get count() { return n; } };
  const adapter = { index: async () => { n++; return new Map(); }, nav: async (h, isin) => { n++; if (isin === "X1") throw Error("HTTP_403"); return { art: "nav", reihe: [["2026-12-22", 1], ["2026-12-23", 2]] }; } };
  const liste = ["X0", "X1", "X2", "X3"].map((isin) => ({ isin, nav: { art: "nav", waehrung: "USD", reihe: [["2026-12-22", 1]] }, fonds: {} }));
  const { neu, bericht } = await frischeAnbieter("xtrackers", liste, { http, heute: "2026-12-25", adapter });
  assert.equal(n, 3); assert.equal(bericht.gestoppt, "HTTP_403");
  assert.deepEqual([...neu.keys()], ["X0"]); assert.equal(neu.get("X0").waehrung, "USD", "Waehrung bleibt erhalten");
  const f = globalThis.fetch; let r = 0;
  globalThis.fetch = async () => { r++; return { ok: false, status: 429 }; };
  try { await assert.rejects(makeHttp({ spacingMs: 0, sperreSofort: true }).req("https://beispiel.invalid/"), /HTTP_429/); assert.equal(r, 1); } finally { globalThis.fetch = f; }
});

test("FR-8 · Kennzahl, Alarm und Systemzustand: unter 95 % aktueller Kurse eingeschraenkt", () => {
  const z = (n, st, x = {}) => Array.from({ length: n }, () => ({ ps: "nav", vz: 1, st, ...x }));
  const gut = kennzahl([...z(97, "2026-12-22"), ...z(3, "2026-11-30"), ...z(50, "2020-01-02", { vz: 0 })], "2026-12-23");
  assert.equal(gut.anteil, 0.97); assert.equal(gut.mitKurs, 100, "ausgeblendete ETFs zaehlen nicht"); assert.equal(gut.aeltester, 17);
  const schlecht = kennzahl([...z(94, "2026-12-22"), ...z(6, "2026-12-15", { ps: "kurs" })], "2026-12-23");
  const liste = (f, m = 100) => ({ frische: f, anzahl: { mitWertentwicklung: m } });
  assert.equal(urteil(liste(gut)).alarm, false); assert.equal(urteil(liste(schlecht)).alarm, true); assert.equal(urteil({ anzahl: {} }).alarm, true);
  assert.equal(urteil(liste(gut, 89), liste(gut, 100)).geschrumpft, true); assert.equal(urteil(liste(gut, 95), liste(gut, 100)).geschrumpft, false);
  const d = JSON.parse(lies("core/registry/domains.json")).domains.find((x) => x.id === "vorsorgeEtfWelt");
  assert.equal(d.share.min, MIN_ANTEIL);
  const bewerte = (frisch) => Health.evaluate({ domains: [{ ...d, activation: undefined }] }, { [d.artifact]: { ok: true, data: { generatedAt: "2026-12-25", frische: { frisch, mitKurs: 3834 }, rows: Array(3500).fill(0) } } }, { now: new Date("2026-12-25T12:00:00Z") }).domains[0];
  assert.equal(bewerte(3813).status, "OK"); assert.equal(bewerte(3500).status, "DEGRADED"); assert.match(bewerte(3500).warnings.join(), /91,?\.?3 %/);
  // Alte Kurse sind ein Alarm, nie ein Grund, die ETF-Liste aus der Auslieferung zu nehmen.
  const ausliefern = (x) => inspect(Buffer.from(JSON.stringify({ generatedAt: "2026-12-25", rows: Array(3500).fill(0), ...x })), d).ok;
  assert.equal(ausliefern({}), true, "Artefakt vor der Kennzahl"); assert.equal(ausliefern({ frische: { frisch: 0, mitKurs: 3834 } }), true);
});

test("FR-9 · Ablauf: werktags nach Schluss, ein Runner fuer die LS, Alarm haengt an allen Jobs; ETF-Seite nennt das Datum", () => {
  const e = JSON.parse(lies("core/registry/schedule.json")).entries.find((x) => x.id === "vorsorge-etf-kurse");
  assert.equal(e.cron, "17 22 * * 1-5"); assert.equal(e.inputs.umfang, "kurse");
  const w = lies(".github/workflows/vorsorge-etf-welt.yml");
  assert.equal(w.split("lsx-prices.mjs --universe").length - 1, 1); assert.match(w, /--budget 600/); assert.doesNotMatch(w, /matrix:/);
  assert.match(w, /alarm:\n\s+needs: \[universum, emittenten, nav, kurse, bau\]/);
  const ui = lies("vorsorge/ui/etfwelt.js"), fn = /W\.standText = (function[\s\S]*?\n {2}\});/.exec(ui)[1];
  const standText = new Function("return " + fn)();
  assert.equal(standText("2026-12-23", { grenze: "2026-12-18" }), ". Stand 23.12.2026");
  assert.equal(standText("2026-12-10", { grenze: "2026-12-18" }), ". Kein aktueller Kurs, letzter Stand 10.12.2026");
  assert.equal(standText(null, null), "");
  assert.match(ui, /srcTxt \+= W\.standText\(d\.pstand, L\.meta\.frische\)/);
});

test("FR-10 · Positionslisten: Alter, fehlendes Datum und stehender Anbieter loesen den Alarm aus", () => {
  const l = (e, n, stand) => Array.from({ length: n }, () => ({ e, stand }));
  const gut = bestandKennzahl([...l("ishares", 90, "2026-12-28"), ...l("hsbc", 5, "2026-12-09")], "2026-12-30");
  assert.equal(gut.frisch, 90); assert.deepEqual(gut.stehend, []); assert.equal(gut.alt.hsbc.neuester, "2026-12-09");
  const steht = bestandKennzahl([...l("ishares", 300, "2026-12-28"), ...l("spdr", 12, null)], "2026-12-30");
  assert.equal(steht.ohneDatum, 12); assert.deepEqual(steht.stehend, ["spdr"]);
  const liste = { frische: kennzahl([{ ps: "nav", vz: 1, st: "2026-12-29" }], "2026-12-29"), anzahl: { mitWertentwicklung: 1, mitBestaenden: 100 } };
  assert.equal(urteil({ ...liste, bestaende: gut }).alarm, false);
  const u = urteil({ ...liste, bestaende: steht });
  assert.equal(u.alarmBestaende, true); assert.equal(u.alarmKurse, false); assert.match(u.text, /Stehende Anbieter: spdr/);
  assert.equal(urteil({ ...liste, bestaende: { ...gut, anteil: 0.89 } }).alarm, true);
  assert.equal(urteil({ ...liste, bestaende: gut }, { anzahl: { mitWertentwicklung: 1, mitBestaenden: 120 } }).geschrumpft, true, "Positionen verloren");
});

test("FR-11 · geschlossene Fonds: ohne Handelsplatz und ohne Kurs, Laufzeit-ETF nach Endmonat; duenn gehandelte bleiben", () => {
  const g = (o) => istGeschlossen({ st: "2026-12-07", n: "X", ...o }, "2026-12-30");
  assert.equal(g({ st: "2026-11-27" }), true, "BNP Easy Quality Europe");
  assert.equal(g({ st: "2026-12-28" }), false, "aktueller Kurs");
  assert.equal(g({ tr: true, n: "iShares S&P 500 3% Capped UCITS ETF" }), false);
  assert.equal(g({ tr: true, st: "2026-12-12", n: "iShares iBonds Dec 2026 Term E ETFS" }), true);
  assert.equal(g({ tr: true, st: "2026-12-07", n: "iShares iBonds Dec 2028 Term $ Corp" }), false);
  assert.equal(g({ st: null }), false);
});
