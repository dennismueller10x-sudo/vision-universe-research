#!/usr/bin/env node
/* Vorsorge · Wochenpruefung der nachgeschlagenen ETF-Werte (Owner 01.01.2027: „jeder einzelne ETF muss aktuell gehalten werden“).
   Ablauf und Regeln: products/vorsorge/WOCHENPRUEFUNG.md.

   plan     Was ist diese Woche faellig? Toplisten, Kosten ohne Datenlauf (nur aus der Recherche), alte Positionslisten, alte Kurse.
   kosten   Kosten an der hinterlegten Quelle nachpruefen, soweit sie ein frei abrufbares PDF eines Anbieters oder Dokumentendienstes ist.
            Steht der Wert dort weiter bei den Kosten, wird nur `geprueft` erneuert. Abweichungen werden gemeldet, nie automatisch uebernommen.
            Eine Anfrage nach der anderen; antwortet ein Host mit 401/403/429, ist er fuer diesen Lauf beendet.

   node scripts/vorsorge/etf-wochenpruefung.mjs plan   --daten <vorsorge/data/ucits> [--out plan.json] [--heute 2027-01-07] [--menge 80]
   node scripts/vorsorge/etf-wochenpruefung.mjs kosten --daten <...> [--schreiben true] [--max 400] [--out kosten.json] */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { makeHttp } from "./lib/issuers.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const RECH = join(ROOT, "products/vorsorge/producer/recherche/etf-recherche.json"), TOP = join(ROOT, "products/vorsorge/producer/recherche/etf-toplisten.json");
/** Kosten gelten nach so vielen Tagen als faellig; Toplisten nach einer Woche. */
export const KOSTEN_TAGE = 28, TOP_WOCHE = 6, LISTE_TAGE = 35;
/** Keine automatischen Abrufe: gesperrte Anbieter, Boersen ohne Erlaubnis und Fondsportale (docs/ETF_DATA_RIGHTS.md). Diese Werte schlaegt die Sitzung einzeln nach. */
const NICHT_AUTOMATISCH = /(^|\.)(vanguard|fidelity|fidelityinternational|wisdomtree|pimco|pictet|bny|morganstanley|justetf|extraetf|onvista|borsaitaliana|finect|trackinsight|dasinvestment|ultramarin|stockanalysis|morningstar|analizy)\./i;
const tage = (a, b) => (a ? Math.round((Date.parse(b) - Date.parse(a)) / 864e5) : null);
const host = (u) => { try { return new URL(u).hostname; } catch { return null; } };
export const automatisch = (url) => { const h = host(url); return !!h && !NICHT_AUTOMATISCH.test("." + h); };

/** Steht der Kostenwert im Dokument in der Naehe eines Kostenworts? true / false / null (keine Kostenstelle gefunden). */
export function kostenBestaetigt(text, ter) {
  const t = String(text || "").replace(/\s+/g, " "), re = /(laufende kosten|verwaltungsgeb|gesamtkostenquote|\bTER\b|ongoing (charge|cost)|management fees|total expense|frais de gestion|frais courants|spese correnti|commissioni di gestione)/gi;
  let gefunden = false;
  // Manche Dokumente runden auf eine Stelle („0,9 %“) und nennen den genauen Wert als Betrag je 10.000 EUR („86 EUR“).
  const gerundet = new RegExp(`(^|\\D)${ter.toFixed(1).replace(".", "[.,]")}\\s?%[^%]{0,120}?\\D${Math.round(ter * 100)} (EUR|€)`);
  for (const m of t.matchAll(re)) if (gerundet.test(t.slice(m.index, m.index + 320))) return true;
  for (const m of t.matchAll(re)) for (const z of t.slice(m.index, m.index + 320).matchAll(/(\d{1,2}[.,]\d{1,3})\s?%/g)) {
    gefunden = true; if (Math.abs(Number(z[1].replace(",", ".")) - ter) < 0.0051) return true;
  }
  return gefunden ? false : null;
}

export function ladeDaten(dir) {
  const L = JSON.parse(readFileSync(join(dir, "liste.json"), "utf8")), d = {};
  for (const f of readdirSync(join(dir, "d"))) Object.assign(d, JSON.parse(readFileSync(join(dir, "d", f), "utf8")));
  return L.rows.map((r) => Object.fromEntries(L.fields.map((k, i) => [k, r[i]]))).filter((r) => r.vz).map((r) => ({ ...r, d: d[r.i] || {} }));
}
/** Kosten, die allein aus der Recherche stammen: der Bau schreibt dann `tgp`. */
export function plan(rows, rech, top, heute, menge = 80) {
  const kosten = rows.filter((r) => r.d.tgp && rech[r.i]?.ter != null).map((r) => ({ isin: r.i, name: r.n, anbieter: r.el, ter: rech[r.i].ter, geprueft: rech[r.i].geprueft || rech[r.i].stand || null, quelle: rech[r.i].quelle || null, auto: automatisch(rech[r.i].quelle) }))
    .sort((a, b) => String(a.geprueft || "").localeCompare(String(b.geprueft || "")) || a.name.localeCompare(b.name));
  const faellig = kosten.filter((k) => !(tage(k.geprueft, heute) < KOSTEN_TAGE)), hand = kosten.filter((k) => !k.auto);
  const alt = {}, listen = rows.filter((r) => r.hn && !(tage(r.d.hstand, heute) <= LISTE_TAGE));
  for (const r of listen) { const k = (r.el || "-") + " · " + (r.d.hart || "eigen"); (alt[k] ||= []).push(r.i + " " + (r.d.hstand || "ohne Datum")); }
  return { heute,
    toplisten: Object.entries(top).map(([k, f]) => ({ k, fonds: f.fonds, quelle: f.quelle, stand: f.stand, geprueft: f.geprueft, faellig: !(tage(f.geprueft, heute) < TOP_WOCHE) })),
    kosten: { gesamt: kosten.length, automatisch: kosten.length - hand.length, faellig: faellig.length, aelteste: kosten[0]?.geprueft || null,
      dieseWoche: hand.slice(0, menge) }, // von Hand: die am laengsten ungeprueften zuerst, so kommt jeder Fonds reihum dran
    alteListen: { anzahl: listen.length, jeAnbieter: alt },
    alteKurse: rows.filter((r) => r.st && tage(r.st, heute) > 8).map((r) => [r.i, r.n, r.st]) };
}

async function pruefeKosten(rows, rech, { max, heute }) {
  const http = makeHttp({ spacingMs: 1500, timeoutMs: 30000, sperreSofort: true }), zu = new Set(), docs = new Map(), erg = { bestaetigt: [], abweichend: [], unklar: [], gesperrt: [] };
  const offen = plan(rows, rech, {}, heute).kosten.automatisch ? rows.filter((r) => r.d.tgp && rech[r.i]?.ter != null && automatisch(rech[r.i].quelle)) : [];
  for (const r of offen.sort((a, b) => String(rech[a.i].geprueft || "").localeCompare(String(rech[b.i].geprueft || ""))).slice(0, max)) {
    const e = rech[r.i], h = host(e.quelle); if (zu.has(h)) { erg.gesperrt.push([r.i, h]); continue; }
    try {
      if (!docs.has(e.quelle)) {
        const buf = await http.req(e.quelle, { as: "buffer", retries: 0 });
        const pdf = buf.subarray(0, 5).toString("latin1") === "%PDF-", p = pdf ? spawnSync("pdftotext", ["-layout", "-", "-"], { input: buf, maxBuffer: 2e7 }) : null;
        docs.set(e.quelle, p && p.status === 0 ? p.stdout.toString("utf8") : null);
      }
      const t = docs.get(e.quelle), ok = t ? kostenBestaetigt(t, e.ter) : null;
      // Sammeldokumente nennen viele Fonds: nur zaehlen, wenn die ISIN darin steht.
      erg[t && ok && t.includes(r.i) ? "bestaetigt" : ok === false && t.includes(r.i) ? "abweichend" : "unklar"].push([r.i, r.n, e.ter, e.quelle]);
    } catch (x) { if (/HTTP_(401|403|429)/.test(x.message)) { zu.add(h); erg.gesperrt.push([r.i, h]); } else erg.unklar.push([r.i, r.n, e.ter, e.quelle, x.message]); }
  }
  return erg;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [was, ...rest] = process.argv.slice(2), a = Object.fromEntries(rest.reduce((l, x, i, all) => (x.startsWith("--") ? [...l, [x.slice(2), all[i + 1]]] : l), []));
  const heute = a.heute || new Date().toISOString().slice(0, 10), datei = JSON.parse(readFileSync(RECH, "utf8")), rows = ladeDaten(a.daten || join(ROOT, "vorsorge/data/ucits"));
  let out;
  if (was === "plan") {
    out = plan(rows, datei.eintraege, JSON.parse(readFileSync(TOP, "utf8")).fonds, heute, Number(a.menge || 80));
    console.log(`Toplisten faellig: ${out.toplisten.filter((t) => t.faellig).length} von ${out.toplisten.length}. Kosten nur aus Recherche: ${out.kosten.gesamt} (automatisch pruefbar ${out.kosten.automatisch}), aelter als ${KOSTEN_TAGE} Tage: ${out.kosten.faellig}, aelteste ${out.kosten.aelteste}.`);
    console.log(`Positionslisten aelter als ${LISTE_TAGE} Tage: ${out.alteListen.anzahl} (${Object.entries(out.alteListen.jeAnbieter).map(([k, v]) => k + " " + v.length).join(", ")}). Kurse aelter als 8 Tage: ${out.alteKurse.length}.`);
  } else if (was === "kosten") {
    out = await pruefeKosten(rows, datei.eintraege, { max: Number(a.max || 400), heute });
    if (a.schreiben === "true") { for (const [i] of out.bestaetigt) datei.eintraege[i].geprueft = heute; writeFileSync(RECH, JSON.stringify(datei, null, 1) + "\n"); }
    console.log(Object.entries(out).map(([k, v]) => `${k}: ${v.length}`).join(", ")); for (const x of out.abweichend) console.log("ABWEICHEND", ...x);
  } else { console.error("plan | kosten"); process.exit(1); }
  if (a.out) writeFileSync(a.out, JSON.stringify(out, null, 1) + "\n");
}
