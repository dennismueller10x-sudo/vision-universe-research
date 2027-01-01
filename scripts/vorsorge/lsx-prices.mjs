#!/usr/bin/env node
/* Vorsorge · Tageskurse aller ETFs an der LS Exchange (Handelsplatz von Trade Republic).

   Quelle: oeffentliche Chart-Daten der LS-Webseite (ls-tc.de), Mittelkurs in Euro ab
   Handelsbeginn an der LS Exchange (fruehestens 2020). Owner 18.12.2026: Nutzung mit
   geringem Risiko akzeptiert; behutsam abfragen (Abstand je Anfrage).

   Das ist eine Kursreihe, keine NAV-Gesamtrendite: Ausschuettungen sind bei
   ausschuettenden ETFs nicht enthalten. Wo der Anbieter eine NAV-Reihe liefert, hat
   diese Vorrang (etf-collector).

   Menge (25.12.2026): Am 25.12. sperrte die LS nach 849 Abrufen (HTTP 403). Seitdem hoechstens 600 Anfragen je Tag,
   gezaehlt ueber alle Laeufe der letzten 20 Stunden (Feld abruf), eine nach der anderen. 403/429: sofort Schluss.
   Einen Sammelabruf oder "nur die letzten Tage" bietet die Schnittstelle nicht: je Anfrage ein Papier mit ganzer Reihe
   (series=history) oder nur dem laufenden Tag (series=intraday).
   Reihenfolge (abrufPlan): Geholt wird zuerst, wer die LS-Reihe wirklich braucht (kein NAV vom Anbieter), sonst steht ein
   ETF nur als Reserve an.

   Aufruf: node scripts/vorsorge/lsx-prices.mjs --universe <universe.json> --out <dir>
           [--liste liste.json --start start.json] [--budget 600] [--isins A,B] [--spacing-ms 1200] [--limit N]
           [--resume true] [--cache vorlauf1.json,vorlauf2.json] [--max-minutes 60]
   Ausgabe: <dir>/kurse.json { isin: { id, name, stand, abruf, perf, reihe:[[datum, kurs]] (Wochenwerte), tage? } }
              tage: Tageswerte, nur bei Anbietern mit taeglichem Anteilswert ohne Reihe (lib/punkte.mjs)
            <dir>/lauf.json  { gesperrtAm, anfragen, plan }
*/
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { performance as perf } from "./lib/performance.mjs";
import { makeHttp } from "./lib/issuers.mjs";
import { letzterSchluss, ehrlichesEnde, alter, AKTUELL_TAGE } from "./lib/frische.mjs";
import { PUNKT_ANBIETER } from "./lib/punkte.mjs";

export const LS_TAGESBUDGET = 600, FENSTER_STUNDEN = 20;

const BASE = "https://www.ls-tc.de/_rpc/json";

export async function lsxLookup(http, isin) {
  const hits = await http.req(`${BASE}/.lstc/instrument/search/main?q=${isin}&localeId=2`);
  const h = (hits || []).find((x) => x.isin === isin);
  return h ? { id: h.instrumentId || h.id, name: h.displayname, wkn: h.wkn || null, kategorie: h.categorySymbol } : null;
}

export async function lsxHistory(http, id) {
  const d = await http.req(`${BASE}/instrument/chart/dataForInstrument?instrumentId=${id}&marketId=1&quotetype=mid&series=history&type=mountain&localeId=2`);
  const data = d?.series?.history?.data || [];
  return data.filter((p) => p && p[1] > 0).map(([t, v]) => [new Date(t).toISOString().slice(0, 10), +v.toFixed(6)]);
}

/** Aktiensplits der Boersennotiz herausrechnen: ein Sprung auf ein ganzzahliges Verhaeltnis (uebliche Verhaeltnisse 2:1 bis 1000:1, +-12 %)
 *  zwischen zwei Punkten ist ein Split, keine Wertentwicklung. Frueheren Werte werden mit dem Faktor skaliert. */
const SPLITS = [2, 3, 4, 5, 6, 8, 10, 15, 20, 25, 30, 40, 50, 100, 200, 250, 500, 1000];
export function splitBereinigt(series) {
  const s = series.map((p) => [p[0], p[1]]), splits = [];
  for (let i = s.length - 1; i > 0; i--) {
    const r = s[i][1] / s[i - 1][1];
    if (r > 0.55 && r < 1.8) continue;
    const n = r < 1 ? 1 / r : r, k = SPLITS.reduce((b, x) => (Math.abs(n / x - 1) < Math.abs(n / b - 1) ? x : b), 2);
    if (Math.abs(n / k - 1) > 0.12) continue;
    const f = r < 1 ? 1 / k : k;
    for (let j = 0; j < i; j++) s[j][1] = +(s[j][1] * f).toFixed(6);
    splits.push([s[i][0], r < 1 ? k + ":1" : "1:" + k]);
  }
  return { s, splits };
}

/** Wochenwerte (letzter Wert je ISO-Woche) fuer Kurven in der App. */
export function weekly(series) {
  const out = [];
  for (const p of series) {
    const d = new Date(p[0] + "T00:00:00Z"), wk = Math.floor((d.getTime() / 864e5 + 3) / 7);
    if (out.length && out[out.length - 1].wk === wk) out[out.length - 1] = { wk, p }; else out.push({ wk, p });
  }
  return out.map((x) => x.p);
}

/** Vorlaeufe zusammenfuehren (neueste zuerst uebergeben): je ISIN gewinnt ein Eintrag mit Reihe, darunter der juengste Stand. */
export function mergeVorlauf(list) {
  const out = {};
  for (const k of list) for (const [isin, v] of Object.entries(k || {})) {
    const a = out[isin];
    if (!a || (!a.reihe && v.reihe) || (a.reihe && v.reihe && (v.abruf || v.stand || "") > (a.abruf || a.stand || "")) || (!a.reihe && !v.reihe && !a.id && v.id)) out[isin] = v;
  }
  return out;
}

/** Nur Schlusskurse: der Wert des laufenden Handelstags zaehlt erst nach Schluss der LS Exchange (23 Uhr Berlin). */
export const nurSchluss = (series, jetzt = new Date()) => {
  const zu = letzterSchluss(jetzt), heute = new Date(jetzt).toISOString().slice(0, 10);
  return ehrlichesEnde(series, heute).filter(([d]) => d <= zu || d < heute);
};

/** Anfragen, die in den letzten 20 Stunden schon gestellt wurden (alle Laeufe zusammen, aus den Vorlaeufen). */
export const verbraucht = (out, jetzt = Date.now()) => Object.values(out).filter((v) => v?.abruf && jetzt - Date.parse(v.abruf) < FENSTER_STUNDEN * 3600e3).length;

/** Abrufplan eines Tages.
    neu  noch keine Reihe (hoechstens 50 je Tag, je zwei Anfragen)
    A    ohne NAV, sichtbar und viel gesehen: ab 100 Mio. Euro oder in einer Reihe der Startseite -> jeden Tag
    B    ohne NAV, sichtbar -> der aelteste Abruf zuerst, das ganze uebrige Budget
    C    ohne NAV, in der App ausgeblendet, oder ohne Handel seit 20 Tagen -> 50 je Tag
    E    vom Anbieter mit taeglichen Anteilswerten fortgesetzt (anteilswerte der Liste, lib/punkte.mjs): zaehlt wie D,
         nach 20 Handelstagen wie B, damit die LS-Reihe nachkommt; stockt der Anbieter, sofort wieder A oder B
    D    mit NAV (Reserve, falls der Anbieter ausfaellt) -> nur, was uebrig bleibt
    rows: Zeilen der letzten Liste als Objekte (i, ps, vz, v); anteilswerte: ISIN -> letzter Anteilswert; schluss: letzter Handelsschluss. */
export function abrufPlan({ isins, out, rows = [], anteilswerte = {}, start = new Set(), schluss, budget = LS_TAGESBUDGET, heute }) {
  const zeile = new Map(rows.map((r) => [r.i, r])), k = { neu: [], A: [], B: [], C: [], D: [] };
  let fortgesetzt = 0;
  const frist = new Date(Date.parse(heute) - 28 * 864e5).toISOString().slice(0, 10);
  const geholt = (v) => (v?.abruf ? letzterSchluss(new Date(v.abruf)) : v?.stand || "");
  for (const i of isins) {
    const v = out[i], r = zeile.get(i);
    if (v?.fehlt && (v.stand || "") > frist) continue;
    if (!v?.reihe) { k.neu.push(i); continue; }
    if (v.abruf && geholt(v) >= schluss) continue; // Schlusskurs des letzten Handelstags liegt schon vor
    if (r?.ps === "nav") { k.D.push(i); continue; }
    const ruht = alter(v.perf?.stichtag, v.stand || schluss);
    if (anteilswerte[i] && alter(anteilswerte[i], schluss) <= AKTUELL_TAGE) {
      fortgesetzt++; (r?.vz && alter(v.perf?.stichtag, schluss) > 20 ? k.B : k.D).push(i); continue;
    }
    if ((rows.length && !r?.vz) || ruht == null || ruht > 20) k.C.push(i);
    else if ((r.v || 0) >= 100 || start.has(i)) k.A.push(i);
    else k.B.push(i);
  }
  const folge = (a, b) => (geholt(out[a]) < geholt(out[b]) ? -1 : geholt(out[a]) > geholt(out[b]) ? 1 : (zeile.get(b)?.v || 0) - (zeile.get(a)?.v || 0));
  for (const l of [k.A, k.B, k.C, k.D]) l.sort(folge);
  const neu = k.neu.slice(0, Math.min(50, Math.floor(budget / 4))), todo = [...k.A, ...neu];
  let frei = Math.max(0, budget - k.A.length - 2 * neu.length);
  const c = k.C.slice(0, Math.min(50, frei)); frei -= c.length;
  const b = k.B.slice(0, frei); frei -= b.length;
  const d = k.D.slice(0, frei);
  return { todo: [...todo, ...b, ...c, ...d], plan: { neu: neu.length, A: k.A.length, B: b.length, Boffen: k.B.length, C: c.length, Coffen: k.C.length, D: d.length, E: fortgesetzt, budget, umlaufTageB: b.length ? Math.ceil(k.B.length / b.length) : null } };
}

const lies = (f) => { try { return JSON.parse(readFileSync(f, "utf8")); } catch { return null; } };

async function main() {
  const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, all) => (x.startsWith("--") ? [...a, [x.slice(2), all[i + 1]]] : a), []));
  if (!args.out) throw Error("--out fehlt");
  mkdirSync(args.out, { recursive: true });
  const file = args.out + "/kurse.json";
  let isins = args.isins ? args.isins.split(",") : JSON.parse(readFileSync(args.universe, "utf8")).rows.filter((r) => r.lsx).map((r) => r.isin);
  if (args.limit) isins = isins.slice(0, +args.limit);
  // Vorlaeufe (--cache a.json,b.json, neueste zuerst; --resume true nimmt die eigene Ausgabe dazu): bereits geholte Reihen
  // bleiben erhalten, die LS-ID wird nicht erneut gesucht. So reicht ein Lauf mit wenigen Anfragen.
  const caches = [...(args.resume === "true" ? [file] : []), ...String(args.cache || "").split(",").filter(Boolean)].filter((f) => existsSync(f));
  const out = mergeVorlauf(caches.map(lies));
  const jetzt = new Date(), heute = jetzt.toISOString().slice(0, 10);
  const sperren = caches.map((f) => lies(f.replace(/kurse\.json$/, "lauf.json"))?.gesperrtAm).filter(Boolean).sort();
  const ruhe = sperren.length && jetzt - Date.parse(sperren.at(-1)) < FENSTER_STUNDEN * 3600e3 ? sperren.at(-1) : null;
  const budget = ruhe ? 0 : Math.max(0, Math.min(LS_TAGESBUDGET, +(args.budget || LS_TAGESBUDGET)) - verbraucht(out));
  const L = args.liste ? lies(args.liste) : null, rows = (L?.rows || []).map((r) => Object.fromEntries(L.fields.map((k, i) => [k, r[i]])));
  const start = new Set((args.start && existsSync(args.start) ? readFileSync(args.start, "utf8") : "").match(/\b[A-Z]{2}[A-Z0-9]{9}\d\b/g) || []);
  const { todo, plan } = args.isins ? { todo: isins.slice(0, budget), plan: { budget } } : abrufPlan({ isins, out, rows, anteilswerte: L?.anteilswerte || {}, start, schluss: letzterSchluss(jetzt), budget, heute });
  const mitTagen = new Set(rows.filter((r) => PUNKT_ANBIETER.has(r.e) && r.ps !== "nav").map((r) => r.i));
  const bis = Date.now() + 60000 * +(args["max-minutes"] || 60);
  console.log("Vorlauf", Object.values(out).filter((v) => v.reihe).length, "Reihen aus", caches.length, "Datei(en); Plan", JSON.stringify(plan), ruhe ? "· Sperre vom " + ruhe + ", heute kein Abruf" : "");
  let n = 0, fehler = 0, gesperrt = null;
  const http = makeHttp({ spacingMs: +(args["spacing-ms"] || 1200), timeoutMs: 30000, sperreSofort: true });
  for (const isin of todo) {
    if (gesperrt || Date.now() >= bis || http.count >= budget) break;
    const alt = out[isin], abruf = new Date().toISOString();
    try {
      const l = alt?.id ? { id: alt.id, name: alt.name, wkn: alt.wkn, kategorie: alt.kat } : await lsxLookup(http, isin);
      if (!l) { out[isin] = { fehlt: true, stand: heute, abruf }; continue; }
      const { s, splits } = splitBereinigt(nurSchluss(await lsxHistory(http, l.id)));
      // Leere Antwort verdraengt keine vorhandene Reihe.
      if (!s.length && alt?.reihe?.length) out[isin] = { ...alt, abruf };
      else out[isin] = { id: l.id, name: l.name, wkn: l.wkn, kat: l.kategorie, stand: heute, abruf, perf: s.length > 1 ? perf(s) : null, reihe: weekly(s), tage: mitTagen.has(isin) && s.length > 1 ? s : undefined, splits: splits.length ? splits : undefined };
    } catch (e) {
      fehler++;
      // 403/429 = die LS sperrt weitere Abrufe: sofort aufhoeren (nicht weiter anfragen, nichts umgehen); der Rest kommt aus dem Vorlauf.
      if (/HTTP_(403|429)/.test(e.message)) { gesperrt = e.message; }
      out[isin] = alt?.reihe ? { ...alt, ...(gesperrt ? {} : { abruf }) } : { ...(alt?.id ? { id: alt.id, name: alt.name, wkn: alt.wkn, kat: alt.kat } : {}), fehler: e.message };
    }
    if (++n % 100 === 0) { writeFileSync(file, JSON.stringify(out)); console.log(n, "von", todo.length, "Fehler", fehler); }
  }
  writeFileSync(file, JSON.stringify(out));
  writeFileSync(args.out + "/lauf.json", JSON.stringify({ zeit: jetzt.toISOString(), anfragen: http.count, gesperrtAm: gesperrt ? new Date().toISOString() : ruhe, plan }));
  const mitReihe = isins.filter((i) => out[i]?.reihe).length;
  console.log("fertig: abgerufen", n, "Anfragen", http.count, "Fehler", fehler, gesperrt ? "· LS sperrt (" + gesperrt + "), Abbruch" : "", "· mit Reihe", mitReihe, "von", isins.length);
}
if (import.meta.url === `file://${process.argv[1]}`) main().catch((e) => { console.error(e); process.exit(1); });
