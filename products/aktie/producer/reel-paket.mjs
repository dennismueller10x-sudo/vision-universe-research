#!/usr/bin/env node
/* Aktualisierungs-Paket je Reel (Owner 09.12.2026: schnell und günstig aktualisieren, nichts falsch, veraltet oder doppelt).
   Statt ganze Berichte zu lesen, bekommt der Schreiber je Aktie ein kurzes Paket:
   - die SEC-Kennzahlen der Firma (jüngstes Jahr, jüngste Quartale, neun Monate) aus quant/data/sec/consumer (ohne Netz),
   - alle Meldungen seit dem Datenstand der Datei (data.sec.gov/submissions: 10-Q/10-K/20-F/6-K/8-K mit Items, Form 25 usw.)
     mit Adresse, die wesentlichen markiert (Übernahme, Verkauf, Delisting, Insolvenz, Chefwechsel, Fusion),
   - die offenen Beträge der Faktenprüfung (reel-fakten.mjs) und die Gattungen derselben Firma (reel-klassen.mjs).
   node products/aktie/producer/reel-paket.mjs NVDA MSFT [--out <ordner>] [--cache <ordner>] [--json]
   node products/aktie/producer/reel-paket.mjs --ereignisse [--seit 2026-12-01]   wesentliche Meldungen nach dem Stand aller Dateien
   Netz nur für data.sec.gov/submissions (User-Agent aus SEC_USER_AGENT, sonst ohne Kontakt). Schreibt nur nach --out/--cache. */
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { bundle, pruefe, neuesterBericht } from "./reel-fakten.mjs";
import { gruppen } from "./reel-klassen.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const STOCKS = join(ROOT, "discover", "data", "stocks", "US_REAL"), DIR = join(ROOT, "aktie", "reel-content");
const UA = process.env.SEC_USER_AGENT || "VisionUniverse research";

/* 8-K-Items, die den Text eines Reels ändern können (Form 8-K, General Instructions). */
export const ITEMS = {
  "1.01": "Wesentlicher Vertrag", "1.02": "Vertrag beendet", "1.03": "Insolvenz", "2.01": "Kauf oder Verkauf abgeschlossen",
  "2.02": "Ergebnis-Mitteilung", "2.05": "Restrukturierung", "2.06": "Wertminderung", "3.01": "Börsennotierung gefährdet oder beendet",
  "3.03": "Rechte der Aktionäre geändert", "5.01": "Kontrollwechsel", "5.02": "Vorstand oder Aufsichtsrat geändert",
  "5.03": "Satzung oder Geschäftsjahr geändert", "7.01": "Mitteilung (Reg FD)", "8.01": "Sonstiges Ereignis"
};
export const WESENTLICH = new Set(["1.03", "2.01", "3.01", "5.01", "2.05", "2.06"]);
const FORMEN = /^(10-K|10-Q|20-F|40-F|6-K|8-K|25|25-NSE|15-12[BG]|DEFM14A|PREM14A|SC 14D9|SC TO-T|S-4|F-4|NT 10-[KQ])(\/A)?$/;
const WESENTLICHE_FORM = /^(25|25-NSE|15-12[BG]|DEFM14A|PREM14A|SC 14D9|SC TO-T|S-4|F-4|NT 10-[KQ])$/;

export function meldungen(sub, seit) {
  const r = (sub && sub.filings && sub.filings.recent) || {}, out = [];
  for (let i = 0; i < (r.form || []).length; i++) {
    const form = r.form[i], datum = r.filingDate[i];
    if (datum <= seit || !FORMEN.test(form)) continue;
    const items = String(r.items[i] || "").split(",").map((x) => x.trim()).filter(Boolean);
    const accn = r.accessionNumber[i], cik = String(+sub.cik);
    out.push({ datum, form, periode: r.reportDate[i] || null, items: items.map((x) => x + (ITEMS[x] ? " " + ITEMS[x] : "")),
      wesentlich: WESENTLICHE_FORM.test(form.replace(/\/A$/, "")) || items.some((x) => WESENTLICH.has(x)),
      url: "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + accn.replace(/-/g, "") + "/" + (r.primaryDocument[i] || ""),
      index: "https://www.sec.gov/Archives/edgar/data/" + cik + "/" + accn.replace(/-/g, "") + "/" + accn + "-index.htm" });
  }
  return out.sort((a, b) => a.datum.localeCompare(b.datum));
}

/* Neuerer Bericht laut SEC-Meldungsliste (nicht laut Zahlen-Bündel, das erst mit dem 10-Q nachzieht; NVDA 10.12.2026:
   Ergebnis per 8-K am 17.11., 10-Q erst am 9.12.). Neuer: ein Periodenbericht mit Periode nach dem Datenstand, oder eine
   Ergebnis-Mitteilung (8-K Item 2.02, 6-K) mehr als 100 Tage nach dem Datenstand (die zum Datenstand selbst kommt früher). */
const PERIODISCH = /^(10-Q|10-K|20-F|40-F)(\/A)?$/;
export function neuereMeldung(sub, datenstand) {
  const r = (sub && sub.filings && sub.filings.recent) || {};
  if (!datenstand) return null;
  const grenze = new Date(Date.parse(datenstand) + 100 * 864e5).toISOString().slice(0, 10), nach = new Date(Date.parse(datenstand) + 4 * 864e5).toISOString().slice(0, 10);
  for (let i = 0; i < (r.form || []).length; i++) {
    const form = r.form[i], datum = r.filingDate[i], periode = r.reportDate[i] || "";
    /* Periode = Einreichungstag ist ein Eintragsfehler der Firma (SAH, 29.10.2026), kein neuer Bericht. */
    if (PERIODISCH.test(form) && periode > nach && periode < datum) return { datum, form, periode };
    if (/^8-K/.test(form) && String(r.items[i] || "").split(",").includes("2.02") && datum > grenze) return { datum, form: "8-K 2.02", periode: null };
  }
  return null;
}

async function submissions(cik, cache) {
  const id = String(cik).padStart(10, "0"), f = join(cache, "CIK" + id + ".json"), heute = new Date().toISOString().slice(0, 10);
  if (existsSync(f)) { const j = JSON.parse(readFileSync(f, "utf8")); if (j._abgerufen === heute) return j; }
  for (let v = 0; v < 3; v++) {
    const res = await fetch("https://data.sec.gov/submissions/CIK" + id + ".json", { headers: { "User-Agent": UA, "Accept": "application/json" } });
    if (res.ok) { const j = await res.json(); j._abgerufen = heute; writeFileSync(f, JSON.stringify(j)); await new Promise((r) => setTimeout(r, 120)); return j; }
    await new Promise((r) => setTimeout(r, 1000 * (v + 1)));
  }
  return null;
}

/* Kennzahlen aus dem SEC-Bündel: jüngstes Geschäftsjahr und die jüngsten Quartale. */
export function kennzahlen(b) {
  if (!b) return null;
  const M = ["revenue", "gross_profit", "operating_income", "net_income", "operating_cash_flow", "cash_and_equivalents", "long_term_debt", "total_debt"];
  const row = (art, m, pick) => { const rows = ((b[art] || {})[m] || []).filter((r) => Array.isArray(r)); return pick(rows); };
  const jahr = {}, quartale = {};
  for (const m of M) {
    const a = row("annual", m, (r) => r.filter((x) => x[1] === "FY").slice(-2));
    if (a.length) jahr[m] = a.map((x) => ({ gj: x[0], ende: x[2], wert: x[3], eingereicht: x[4] }));
    const q = row("quarterly", m, (r) => r.slice(-5));
    if (q.length) quartale[m] = q.map((x) => ({ gj: x[0], q: x[1], ende: x[2], wert: x[3] }));
  }
  return { name: b.name, jahr, quartale };
}

export async function paket(t, { cache = join(tmpdir(), "vu-sec-submissions") } = {}) {
  mkdirSync(cache, { recursive: true });
  const c = JSON.parse(readFileSync(join(DIR, t + ".json"), "utf8"));
  const d = existsSync(join(STOCKS, t + ".json")) ? JSON.parse(readFileSync(join(STOCKS, t + ".json"), "utf8")) : null;
  const cik = d && d.fundamentals && d.fundamentals.cik, b = bundle(t);
  const seit = c.datenstand || (c.stand ? new Date(Date.parse(c.stand) - 120 * 864e5).toISOString().slice(0, 10) : "2025-01-01");
  const sub = cik ? await submissions(cik, cache) : null;
  const g = gruppen().find((x) => x.haupt === t || x.kopien.includes(t));
  return { ticker: t, firma: (sub && sub.name) || (d && d.companyName), cik: cik || null, frueherNamen: ((sub && sub.formerNames) || []).slice(0, 3).map((x) => x.name),
    tickerBeiSec: (sub && sub.tickers) || [], boerse: (sub && sub.exchanges) || [], stand: c.stand, datenstand: c.datenstand || null,
    gattungen: g ? { haupt: g.haupt, kopien: g.kopien } : null,
    neuesterBericht: neuesterBericht(b, new Date().toISOString().slice(0, 10)), meldungenSeitDatenstand: sub ? meldungen(sub, seit) : null, kennzahlen: kennzahlen(b), pruefung: pruefe(c, b), inhalt: c };
}

const md = (p) => {
  const z = (v) => typeof v === "number" ? (Math.abs(v) >= 1e9 ? (v / 1e9).toFixed(2) + " Mrd." : (v / 1e6).toFixed(1) + " Mio.") : "–";
  const L = ["# " + p.ticker + " – " + (p.firma || "") + " (CIK " + p.cik + ")", "Datei: stand " + p.stand + ", datenstand " + (p.datenstand || "fehlt") +
    (p.gattungen ? "; Gattungen: Haupt " + p.gattungen.haupt + ", Kopien " + p.gattungen.kopien.join(", ") + " (nur die Hauptdatei schreiben, dann reel-klassen.mjs --sync)" : ""),
    (p.neuesterBericht && p.neuesterBericht.veraltet ? "**SEC-Zahlen veraltet** (jüngster Bericht im Bündel endet " + p.neuesterBericht.ende + "; ausländischer Emittent oder Lücke): datenstand aus dem jüngsten gelesenen 20-F/40-F/6-K bestimmen, nie dieses Datum eintragen; Zahlen unten nicht als aktuell verwenden.\n" : p.neuesterBericht ? "**Neuer datenstand: " + p.neuesterBericht.ende + "** (" + p.neuesterBericht.form + ", eingereicht " + p.neuesterBericht.eingereicht + "); Zahlen dieses Zeitraums verwenden, nicht eines älteren Quartals.\n" : "") + "SEC: Ticker " + p.tickerBeiSec.join(", ") + " · Börse " + p.boerse.join(", ") + (p.frueherNamen.length ? " · früher: " + p.frueherNamen.join("; ") : ""), "", "## Meldungen seit dem Datenstand"];
  if (!p.meldungenSeitDatenstand) L.push("(SEC-Liste nicht abrufbar)");
  else if (!p.meldungenSeitDatenstand.length) L.push("keine");
  for (const m of p.meldungenSeitDatenstand || []) L.push("- " + (m.wesentlich ? "**WESENTLICH** " : "") + m.datum + " " + m.form + (m.periode ? " (Periode " + m.periode + ")" : "") + (m.items.length ? " – " + m.items.join("; ") : "") + (m.items.some((x) => x.startsWith("5.02")) ? " – LESEN: Wechsel an der Spitze? (Chef/Finanzchef gehört in den Text)" : "") + " – " + m.url + (/^(8-K|6-K)/.test(m.form) ? " (Anlagen wie EX-99.1: " + m.index + ")" : ""));
  L.push("", "## SEC-Kennzahlen (USD)");
  for (const [m, rows] of Object.entries((p.kennzahlen && p.kennzahlen.jahr) || {})) L.push("- " + m + " Jahr: " + rows.map((r) => "GJ" + r.gj + " (bis " + r.ende + ") " + z(r.wert)).join(" · "));
  for (const [m, rows] of Object.entries((p.kennzahlen && p.kennzahlen.quartale) || {})) L.push("- " + m + " Quartale: " + rows.map((r) => r.gj + r.q + " (bis " + r.ende + ") " + z(r.wert)).join(" · "));
  const w = p.inhalt.warum;
  L.push("", "## Warum?", w ? "vorhanden zu " + w.periode + "; mit neuem Datenstand die Gründe neu schreiben (Skill 4c)" : p.inhalt.warumOffen ? "offen: " + p.inhalt.warumOffen : "fehlt: Gründe hinter den jüngsten Zahlen eintragen (Skill 4c)");
  L.push("", "## Prüfung", ...p.pruefung.fehler.map((x) => "- FEHLER " + x), ...p.pruefung.offen.map((x) => "- offen (Beleg nötig oder ersetzen) " + x), "", "## Inhalt", "```json", JSON.stringify(p.inhalt), "```");
  return L.join("\n");
};

const MAIN = process.argv[1] === fileURLToPath(import.meta.url);
if (MAIN) {
  const a = process.argv.slice(2), arg = (k) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : null; };
  const cache = arg("--cache") || join(tmpdir(), "vu-sec-submissions"), out = arg("--out");
  const ts = a.filter((x, i) => !x.startsWith("--") && !["--out", "--cache", "--seit"].includes(a[i - 1]));
  if (a.includes("--veraltet")) {
    /* Reels, zu denen die SEC einen neueren Bericht oder eine neuere Ergebnis-Mitteilung führt als ihr Datenstand. */
    const list = ts.length ? ts : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
    const treffer = [];
    mkdirSync(cache, { recursive: true });
    for (const t of list) {
      const c = JSON.parse(readFileSync(join(DIR, t + ".json"), "utf8")), d = existsSync(join(STOCKS, t + ".json")) ? JSON.parse(readFileSync(join(STOCKS, t + ".json"), "utf8")) : null;
      const cik = d && d.fundamentals && d.fundamentals.cik; if (!cik) continue;
      const sub = await submissions(cik, cache), n = sub && neuereMeldung(sub, c.datenstand);
      if (n) treffer.push({ ticker: t, datenstand: c.datenstand, ...n });
    }
    if (a.includes("--json")) console.log(JSON.stringify(treffer, null, 1));
    else { console.log(treffer.length + " Reels mit neuerem Bericht bei der SEC:"); for (const x of treffer) console.log(x.ticker.padEnd(7) + x.datenstand + " -> " + x.datum + " " + x.form + (x.periode ? " (Periode " + x.periode + ")" : "")); }
  } else if (a.includes("--ereignisse")) {
    /* Für Dateien, die schon aktuell sind: wesentliche Meldungen nach dem Stand der Datei. */
    const list = ts.length ? ts : readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
    const seitMin = arg("--seit") || "0000", treffer = [];
    for (const t of list) {
      const c = JSON.parse(readFileSync(join(DIR, t + ".json"), "utf8")), d = existsSync(join(STOCKS, t + ".json")) ? JSON.parse(readFileSync(join(STOCKS, t + ".json"), "utf8")) : null;
      const cik = d && d.fundamentals && d.fundamentals.cik; if (!cik) continue;
      mkdirSync(cache, { recursive: true });
      const sub = await submissions(cik, cache), seit = c.stand > seitMin ? c.stand : seitMin;
      const w = sub ? meldungen(sub, seit).filter((m) => m.wesentlich || m.items.some((x) => x.startsWith("5.02"))) : []; /* Chefwechsel zählen mit (Wochenlauf, Owner 10.12.2026) */
      if (w.length) treffer.push({ ticker: t, stand: c.stand, meldungen: w });
    }
    if (a.includes("--json")) console.log(JSON.stringify(treffer, null, 1));
    else { console.log(treffer.length + " Reels mit wesentlichen Meldungen nach ihrem Stand:"); for (const x of treffer) console.log(x.ticker.padEnd(7) + x.meldungen.map((m) => m.datum + " " + m.form + (m.items.length ? " " + m.items.join("/") : "")).join("; ")); }
  } else {
    for (const t of ts) {
      const p = await paket(t, { cache });
      const text = a.includes("--json") ? JSON.stringify(p, null, 1) : md(p);
      if (out) { mkdirSync(out, { recursive: true }); writeFileSync(join(out, t + (a.includes("--json") ? ".json" : ".md")), text + "\n"); } else console.log(text + "\n");
    }
  }
}
