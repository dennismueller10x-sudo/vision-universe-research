#!/usr/bin/env node
/* „Aus dem Geschäftsbericht“ je Aktie: aus der gelesenen und gegengeprüften Auswertung (scripts/research/berichte) die Dateien
   der Aktienseite: aktie/berichte/<T>.json und index.json. Die Auswertung liegt privat (berichte/v1/auswertung/, Klartext nie
   ins Repo); öffentlich wird nur, was die Seite zeigt. Reihenfolge nach Gewicht, für die Pilotfirmen aus berichte-fassung.json.
   Balken: Vorher/Nachher-Paare (--balken), nur wenn beide Werte wörtlich in Text oder Zitat stehen; sonst bleibt es beim Text.
   Zweite Aktiengattung derselben Firma (gleiche CIK, z. B. GOOG): gleiche Karten unter ihrem Kürzel, im Verzeichnis unter "gattungen".
   Aufruf: build-berichte.mjs --auswertung=<breit.json> --auswahl=<auswahl.json>[,<weitere>] --balken=<ordner> [--ergaenzen] [--out=aktie/berichte] [--heute=YYYY-MM-DD] */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
const View = createRequire(import.meta.url)("../../../aktie/bericht.js");
const MONAT = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
const einheit = (s) => s.replace(/\d[\d.]*(?:,\d+)?/, "").trim();
const zahl = (s) => /\d[\d.]*(?:,\d+)?/.exec(s)?.[0];

/** „Kasse in Mio. Dollar“ mit reinen Zahlen → „Kasse“ mit „20,1 Mio. $“. */
export function ausgeschrieben(b) {
  const m = /^(.+) in (Mio\.|Mrd\.) Dollar$/.exec(b.was || "");
  if (!m || !b.werte.every((w) => Array.isArray(w) && typeof w[1] === "number")) return b;
  return { was: m[1], werte: b.werte.map((w) => [w[0], w[1].toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " " + m[2] + " $"]) };
}
/** Grund, warum ein Balkenpaar nicht erscheinen darf; null = in Ordnung. */
export function balkenFehler(b, a) {
  if (!b || typeof b.was !== "string" || !b.was || b.was.length > 40) return "Bezeichnung";
  const w = b.werte;
  if (!Array.isArray(w) || w.length < 2 || w.some((x) => !Array.isArray(x) || !x[0] || String(x[0]).length > 11 || typeof x[1] !== "string" || !zahl(x[1]))) return "Form";
  if (/[-−–]\s*\d/.test(w.map((x) => x[1]).join(" "))) return "negativ";
  if (new Set(w.map((x) => einheit(x[1]))).size !== 1 || !einheit(w[0][1])) return "Einheit";
  const n = w.map((x) => View.num(x[1])), max = Math.max(...n), min = Math.min(...n);
  if (!(min > 0)) return "nicht positiv";
  if ((max - min) / max < 0.03) return "kaum Unterschied";
  const de = a.titel + " " + a.text, en = a.belege.map((x) => x.zitat).join(" ");
  const steht = (t, z) => new RegExp("(^|[^\\d.,])" + z.replace(/[.]/g, "\\.") + "(?![\\d]|[.,]\\d)").test(t);
  for (const [, wert] of w) {
    const d = zahl(wert), v = View.num(wert), e = v.toLocaleString("en-US", { maximumFractionDigits: 6 });
    const mal = /Mrd/.test(wert) ? [1, 1e3, 1e6] : /Mio/.test(wert) ? [1, 1e3, 1e6, 1e-3] : [1];
    // Zitat in Mio. oder Tsd. (z. B. 24.103 fuer 24,1 Mrd.): auf die gezeigten Stellen gerundet gleich.
    const stellen = (d.split(",")[1] || "").length;
    const imZitat = steht(en, e) || (en.match(/\d[\d,]*(?:\.\d+)?/g) || []).some((s) => mal.some((m) => (Number(s.replace(/,/g, "")) / m).toFixed(stellen) === v.toFixed(stellen) && Number(s.replace(/,/g, "")) >= 1));
    if (!steht(de, d) && !imZitat) return "Wert " + wert + " nicht belegt";
  }
  return null;
}
/** {Zweitgattung: Kürzel mit Karte} für alle Aktien, deren Firma (CIK) schon eine Karte hat. */
export function gattungen(ticker, aktien, cik) {
  const c = (t) => (cik[t] || cik[t.replace("-", ".")])?.cik, mit = new Map(), hat = new Set(ticker), r = {};
  for (const t of ticker) if (c(t) && !mit.has(c(t))) mit.set(c(t), t);
  for (const t of [...aktien].sort()) if (!hat.has(t) && c(t) && mit.has(c(t))) r[t] = mit.get(c(t));
  return r;
}
export function firma(f, quelle, fassung, balken, melden = () => {}) {
  const fest = fassung[f.id], reihe = fest?.reihe || f.aussagen.map((a, i) => [a.gewicht ?? 2, i]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map((x) => x[1]);
  const berichte = {}, punkte = reihe.map((i, platz) => {
    const a = f.aussagen[i];
    if (!a || !a.belege?.length || !View.BEREICH[a.bereich]) throw new Error(`${f.id}#${i}: Punkt ohne Beleg oder Bereich`);
    for (const b of a.belege) {
      const q = quelle.get(b.accn);
      if (!q) throw new Error(`${f.id}#${i}: Bericht ${b.accn} unbekannt`);
      berichte[b.accn] = { form: /^(10-Q|20-F|40-F)/.exec(q.form)?.[1] || "10-K", eingereicht: q.eingereicht, periode: q.periode, url: q.url };
    }
    const p = { bereich: a.bereich, titel: fest?.titel?.[i] || a.titel, text: fest?.text?.[i] || a.text, zitate: a.belege.map((b) => [b.accn, b.zitat.trim()]) }, b = platz < 3 ? balken[f.id + "#" + i] || (a.balken && ausgeschrieben({ was: a.balken.was, werte: a.balken.werte || [a.balken.alt, a.balken.neu] })) : null;
    if (b) { const grund = balkenFehler(b, a); if (grund) melden(f.id + "#" + i, grund); else p.balken = { was: b.was, werte: b.werte }; }
    return p;
  });
  const neu = Object.values(berichte).sort((a, b) => (a.periode < b.periode ? 1 : -1))[0], [j, m] = neu.periode.split("-");
  const alt = Object.values(berichte).some((x) => x.periode < neu.periode);
  const stand = (neu.form === "10-Q" ? "Quartalsbericht" : "Jahresbericht") + " bis " + MONAT[+m - 1] + " " + j + (alt ? " · verglichen mit früheren Berichten" : "");
  return { schema: View.SCHEMA, ticker: f.id, stand, kurz: fest?.kurz || f.kurz, berichte, punkte };
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d = "") => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d, lies = (p) => JSON.parse(fs.readFileSync(p, "utf8"));
  const out = arg("out", "aktie/berichte"), quelle = new Map(), balken = {};
  for (const p of arg("auswahl").split(",")) for (const f of lies(p).firmen) for (const b of f.berichte) quelle.set(b.accn, b);
  if (arg("balken")) for (const p of fs.readdirSync(arg("balken")).filter((x) => /^aus-.*\.json$/.test(x)).sort()) for (const [k, b] of Object.entries(lies(path.join(arg("balken"), p)))) balken[k] = { was: b.was, werte: b.werte || [b.alt, b.neu] };
  const fassung = lies(path.join(import.meta.dirname, "berichte-fassung.json")), gruende = {}, ticker = [], dazu = process.argv.includes("--ergaenzen");
  fs.mkdirSync(out, { recursive: true });
  let punkte = 0, mitBalken = 0;
  const melden = (k, g) => { (gruende[g.replace(/ .*belegt/, " nicht belegt")] ||= []).push(k); };
  for (const f of arg("auswertung").split(",").flatMap(lies)) {
    if (!f.aussagen.length) continue;
    const r = firma(f, quelle, fassung, balken, melden);
    if (!View.valid(r, f.id)) throw new Error(f.id + ": Datei nicht gueltig");
    fs.writeFileSync(path.join(out, f.id + ".json"), JSON.stringify(r) + "\n");
    ticker.push(f.id); punkte += r.punkte.length; mitBalken += r.punkte.filter((p) => p.balken).length;
  }
  /* --ergaenzen: Firmen, die schon eine Karte haben und hier nicht vorkommen, bleiben stehen. */
  const da = dazu ? lies(path.join(out, "index.json")) : null;
  if (dazu) for (const t of da.ticker) if (!ticker.includes(t) && !da.gattungen?.[t]) ticker.push(t);
  const stocks = "discover/data/stocks/US_REAL", zweit = gattungen(ticker, fs.readdirSync(stocks).filter((f) => f.endsWith(".json")).map((f) => lies(path.join(stocks, f)).symbol), lies("quant/data/universe/cik-map.json").byTicker);
  /* Zweitgattung nicht mehr im Bestand: ihre Kopie faellt mit dem Verzeichniseintrag weg. */
  if (dazu) for (const t of Object.keys(da.gattungen || {})) if (!zweit[t] && !ticker.includes(t)) fs.rmSync(path.join(out, t + ".json"), { force: true });
  for (const [neu, alt] of Object.entries(zweit)) { fs.writeFileSync(path.join(out, neu + ".json"), JSON.stringify({ ...lies(path.join(out, alt + ".json")), ticker: neu }) + "\n"); ticker.push(neu); }
  fs.writeFileSync(path.join(out, "index.json"), JSON.stringify({ schema: View.SCHEMA, generatedAt: arg("heute", new Date().toISOString().slice(0, 10)) + "T00:00:00Z", count: ticker.length, ticker: ticker.sort(), gattungen: zweit }) + "\n");
  console.log(JSON.stringify({ firmen: ticker.length, punkte, mitBalken, verworfen: gruende }, null, 1));
}
