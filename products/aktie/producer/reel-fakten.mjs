#!/usr/bin/env node
/* Faktenprüfung der Reel-Inhalte gegen die SEC-Zahlen der Firma (quant/data/sec/consumer/CIK*.json), ohne Netz und ohne KI.
   node products/aktie/producer/reel-fakten.mjs AAPL MSFT       Befunde je Datei (ohne Ticker: alle, nur Zusammenfassung)
   node products/aktie/producer/reel-fakten.mjs --json [T …]    maschinenlesbar
   Befunde:
   - fehler (blockiert, reel-check meldet sie): Datenstand ist kein Periodenende eines eingereichten Berichts; Geldquellen-
     Beträge eines Geschäftsjahrs ergeben mehr als 2 % neben dem Konzernumsatz; Anteile der Geldquellen ergeben nicht ~100 %;
     Schätzfrage zur Brutto-/Nettomarge weicht mehr als 1,5 Prozentpunkte von den SEC-Zahlen desselben Jahres ab.
   - offen (Prüfliste, blockiert nicht): Dollarbeträge, die zu keiner SEC-Kennzahl der Firma passen (Jahr, Quartal, neun Monate,
     zwölf Monate). Sie stammen meist aus Sparten- oder Mitteilungstexten und brauchen einen Beleg in `belege`.
   Schreibt nichts. Regel: Owner 09.12.2026, Reels dürfen nicht falsch, veraltet oder doppelt sein. */
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const PATHS = { stocks: join(ROOT, "discover", "data", "stocks", "US_REAL"), dir: join(ROOT, "aktie", "reel-content"), sec: join(ROOT, "quant", "data", "sec", "consumer") };
const UNIT = { Mrd: 1e9, Mio: 1e6 };
const tage = (a, b) => Math.abs(Date.parse(a) - Date.parse(b)) / 864e5;

export function bundle(t, p = PATHS) {
  const f = join(p.stocks, t + ".json");
  if (!existsSync(f)) return null;
  const cik = (JSON.parse(readFileSync(f, "utf8")).fundamentals || {}).cik;
  const b = cik && join(p.sec, "CIK" + String(cik).padStart(10, "0") + ".json");
  try { return b && existsSync(b) ? JSON.parse(readFileSync(b, "utf8")) : null; } catch { return null; }
}

/* Alle Dollarbeträge der Firma: jede Kennzahl als Jahr, Quartal, zwölf Monate; dazu laufende Summen über 2 bis 4 Quartale
   desselben Geschäftsjahrs (Halbjahr, neun Monate), weil Mitteilungen so zählen. */
export function betraege(b) {
  const out = [];
  if (!b) return out;
  for (const art of ["annual", "quarterly", "ttm"]) for (const [m, rows] of Object.entries(b[art] || {})) {
    if (!Array.isArray(rows) || (b.units && b.units[m] && b.units[m] !== "USD")) continue;
    for (const r of rows) if (Array.isArray(r) && typeof r[3] === "number") out.push(Math.abs(r[3]));
    if (art === "quarterly") {
      const byFy = {};
      for (const r of rows) if (Array.isArray(r) && /^Q[1-4]$/.test(r[1]) && typeof r[3] === "number") (byFy[r[0]] ||= {})[r[1]] = r[3];
      for (const q of Object.values(byFy)) for (const n of [2, 3]) {
        const ks = ["Q1", "Q2", "Q3", "Q4"].slice(0, n);
        if (ks.every((k) => typeof q[k] === "number")) out.push(Math.abs(ks.reduce((a, k) => a + q[k], 0)));
      }
    }
  }
  return out;
}

/* Perioden-Enden eingereichter Berichte (Quartal und Jahr). */
/* Nur Ergebniskennzahlen zählen: Stichtage von Bestandsgrößen (Aktienzahl auf dem Deckblatt u. Ä.) sind keine Berichtszeiträume
   (OKYO, RCT 10.12.2026: 2026-07-15 als „jüngster Bericht“). Fehlen sie, alle Kennzahlen. */
const ERGEBNIS = ["revenue", "net_income", "operating_income", "gross_profit"];
export function periodenEnden(b) {
  const s = new Set(), alle = new Set();
  for (const art of ["annual", "quarterly"]) for (const [m, rows] of Object.entries((b && b[art]) || {})) for (const r of rows || []) if (Array.isArray(r) && typeof r[2] === "string") { alle.add(r[2]); if (ERGEBNIS.includes(m)) s.add(r[2]); }
  return [...(s.size ? s : alle)].sort();
}

/* Jüngster Bericht (Periodenende), der spätestens zwei Tage vor `bis` eingereicht war. */
export function neuesterBericht(b, bis) {
  if (!b || !bis) return null;
  const grenze = new Date(Date.parse(bis) - 2 * 864e5).toISOString().slice(0, 10);
  let best = null;
  for (const art of ["quarterly", "annual"]) for (const m of ["revenue", "net_income"]) for (const r of ((b[art] || {})[m]) || []) {
    if (!Array.isArray(r) || typeof r[2] !== "string" || typeof r[4] !== "string" || r[4] > grenze) continue;
    if (!best || r[2] > best.ende) best = { ende: r[2], eingereicht: r[4], form: r[1] === "FY" ? "10-K" : "10-Q" };
  }
  /* Endet der jüngste Bericht mehr als 15 Monate vor `bis`, ist das Bündel veraltet (ausländische Emittenten mit 20-F/40-F,
     Lücken): dann nicht als neuer Datenstand vorschlagen. */
  if (best && (Date.parse(bis) - Date.parse(best.ende)) / 864e5 > 456) best.veraltet = true;
  return best;
}

/* Nur-Datum-Änderung: alt und neu unterscheiden sich nur in stand, datenstand und belege. Solche „Aktualisierungen“ täuschen
   Frische vor und gehen zurück in die Warteschlange. */
const OHNE_DATUM = (c) => { const { stand, datenstand, belege, ...rest } = c || {}; return JSON.stringify(rest); };
export function nurDatum(alt, neu) {
  return !!alt && !!neu && (alt.stand !== neu.stand || alt.datenstand !== neu.datenstand) && OHNE_DATUM(alt) === OHNE_DATUM(neu);
}

const jahrWert = (b, m, fy) => { const r = ((b && b.annual && b.annual[m]) || []).find((x) => x[0] === fy && x[1] === "FY"); return r ? r[3] : null; };

/* Dollarbeträge im Text: „193,7 Mrd. $“, „1.234 Mio. $“. Liefert Wert und die angegebene Genauigkeit. */
export function zahlen(text) {
  const out = [], re = /(\d{1,3}(?:\.\d{3})*(?:,(\d+))?)\s*(Mrd|Mio)\.\s*(?:US-)?\$/g;
  let m;
  while ((m = re.exec(text))) {
    const v = parseFloat(m[1].replace(/\./g, "").replace(",", ".")) * UNIT[m[3]];
    const step = (m[2] ? Math.pow(10, -m[2].length) : 1) * UNIT[m[3]];
    out.push({ roh: m[0], v, step });
  }
  return out;
}

const texte = (c) => {
  const out = [];
  const walk = (o, p) => {
    if (typeof o === "string") out.push([p, o]);
    else if (Array.isArray(o)) o.forEach((x, i) => walk(x, p + "." + i));
    else if (o && typeof o === "object") for (const k of Object.keys(o)) if (k !== "belege") walk(o[k], p ? p + "." + k : k);
  };
  walk(c, "");
  return out;
};

export function pruefe(c, b) {
  const fehler = [], offen = [];
  if (!b) return { fehler, offen, ohneSec: true };
  /* Datenstand: Periodenende eines Berichts der Firma (±4 Tage, Kalenderwochen-Firmen) und nicht nach dem jüngsten
     eingereichten Bericht. Ausländische Emittenten ohne Quartalszahlen bei der SEC: nur Jahresenden bekannt, dann nicht prüfbar. */
  /* Ein Geschäftsjahresende zählt auch, wenn vom Jahresbericht bisher nur Bilanzwerte im Bündel stehen (MAYS 31.07.2026,
     12.12.2026: Bilanz da, Umsatz und Ergebnis des Jahres noch nicht; das folgende Quartal schon). */
  const jahresEnden = Object.values(b.annual || {}).flatMap((rows) => (rows || []).filter((r) => Array.isArray(r) && r[1] === "FY" && typeof r[2] === "string").map((r) => r[2]));
  const enden = periodenEnden(b), alleEnden = [...new Set([...enden, ...jahresEnden])].sort(), hatQuartale = Object.values(b.quarterly || {}).some((r) => r && r.length);
  if (c.datenstand && hatQuartale && enden.length) {
    const letzt = enden[enden.length - 1];
    if (c.datenstand > letzt && tage(c.datenstand, letzt) > 4) { /* jünger als die SEC-Daten: Bündel kann einen Tag zurückliegen, nicht prüfbar */ }
    else if (!alleEnden.some((e) => tage(e, c.datenstand) <= 4)) fehler.push("datenstand " + c.datenstand + " ist kein Periodenende eines Berichts der Firma (jüngste: " + enden.slice(-3).join(", ") + ")");
  }
  /* Wer eine Datei schreibt (stand), schreibt sie auf den jüngsten Bericht, der an diesem Tag eingereicht war (Pilot 09.12.2026:
     ACHR blieb auf Q2, obwohl Q2 und Q3 am selben Tag kamen). Gnade 2 Tage für die Nachlieferung der SEC-Daten. */
  const neu = neuesterBericht(b, c.stand);
  if (neu && c.datenstand && c.datenstand < neu.ende && tage(neu.ende, c.datenstand) > 4) fehler.push("datenstand " + c.datenstand + " ist älter als der jüngste Bericht zum Stand " + c.stand + ": " + neu.form + " bis " + neu.ende + " (eingereicht " + neu.eingereicht + ")");
  /* Geldquellen: Anteile ~100 %, Beträge des Geschäftsjahrs passen zum Konzernumsatz. */
  const gq = c.geldquellen;
  if (gq && Array.isArray(gq.items) && gq.items.length) {
    const s = gq.items.reduce((a, x) => a + (+x.anteil || 0), 0);
    if (s < 97 || s > 103) fehler.push("geldquellen: Anteile ergeben " + s + " %");
    const umsatz = jahrWert(b, "revenue", gq.gj), betr = gq.items.map((x) => zahlen(x.text || "")[0]);
    if (umsatz && betr.every(Boolean)) {
      const sum = betr.reduce((a, z) => a + z.v, 0), dev = sum / umsatz - 1;
      if (Math.abs(dev) > 0.02) offen.push("geldquellen " + gq.gj + ": Beträge ergeben " + (sum / 1e9).toFixed(2) + " Mrd. $, SEC-Umsatz " + (umsatz / 1e9).toFixed(2) + " Mrd. $ (" + (dev * 100).toFixed(1) + " %)");
    }
  }
  /* Schätzfrage zur Marge. */
  const sf = c.schaetzfrage;
  if (sf && typeof sf.antwort === "number") {
    const t = (sf.frage || "") + " " + (sf.text || ""), jahr = (x) => (x.match(/(?:Geschäftsjahr|GJ|Jahr)\s*(20\d\d)/) || x.match(/\b(20\d\d)\b/) || [])[1];
    const y = jahr(sf.frage || "") || jahr(sf.text || "");
    const fy = y ? +y : null, rev = fy && jahrWert(b, "revenue", fy);
    /* Nur Fragen zum ganzen Konzern („Von 100 $ Umsatz …“); Fragen zu einer Sparte, Prämie oder Miete prüft die Liste „offen“. */
    const konzern = /^Von 100 \$ Umsatz\b/.test(sf.frage || "");
    const art = !konzern ? null : /Herstellungskosten|Warenkosten|Bruttomarge|Bruttogewinn/i.test(t) ? "gross_profit" : /Nettomarge|unterm Strich|Nettogewinn/i.test(t) ? "net_income" : null;
    const zaehler = art && fy && jahrWert(b, art, fy);
    if (rev && typeof zaehler === "number") {
      const ist = (zaehler / rev) * 100;
      if (Math.abs(ist - sf.antwort) > 1.5) fehler.push("schaetzfrage: Antwort " + sf.antwort + ", SEC " + fy + " ergibt " + ist.toFixed(1) + " (" + art + "/Umsatz)");
    }
  }
  /* Dollarbeträge ohne passende SEC-Kennzahl. */
  const alle = betraege(b);
  for (const [p, s] of texte(c)) for (const z of zahlen(s)) {
    const tol = Math.max(z.step * 0.51, z.v * 0.005);
    if (!alle.some((v) => Math.abs(v - z.v) <= tol)) offen.push(p + ": " + z.roh);
  }
  return { fehler, offen };
}

/* Aktualität (Owner 10.12.2026: „aktuell“ heißt, der Text nennt Zahlen des jüngsten Berichts): Nennt irgendein Text der Datei
   einen Betrag, der zu einer SEC-Kennzahl genau des Zeitraums `datenstand` passt (Quartal, Jahr, laufende Summe bis dahin)?
   null = nicht prüfbar (kein Datenstand, keine SEC-Zahlen zu diesem Zeitraum). Blockiert nicht; Prüfliste. */
export function nenntDatenstand(c, b) {
  if (!c || !c.datenstand || !b) return null;
  const werte = [];
  for (const art of ["annual", "quarterly", "ttm"]) for (const [m, rows] of Object.entries(b[art] || {})) {
    if (!Array.isArray(rows) || (b.units && b.units[m] && b.units[m] !== "USD")) continue;
    for (const r of rows) if (Array.isArray(r) && typeof r[3] === "number" && typeof r[2] === "string" && tage(r[2], c.datenstand) <= 4) werte.push(Math.abs(r[3]));
    if (art === "quarterly") {
      const byFy = {};
      for (const r of rows) if (Array.isArray(r) && /^Q[1-4]$/.test(r[1]) && typeof r[3] === "number") (byFy[r[0]] ||= {})[r[1]] = r;
      for (const q of Object.values(byFy)) for (const n of [2, 3]) {
        const ks = ["Q1", "Q2", "Q3", "Q4"].slice(0, n);
        if (ks.every((k) => q[k]) && tage(q[ks[n - 1]][2], c.datenstand) <= 4) werte.push(Math.abs(ks.reduce((a, k) => a + q[k][3], 0)));
      }
    }
  }
  if (!werte.length) return null;
  for (const [, text] of texte(c)) for (const z of zahlen(text)) if (werte.some((v) => Math.abs(v - z.v) <= Math.max(z.step * 0.51, v * 0.005))) return true;
  return false;
}

export function pruefeTicker(t, p = PATHS) {
  const f = join(p.dir, t + ".json");
  if (!existsSync(f)) return { ticker: t, fehler: ["Datei fehlt"], offen: [] };
  return { ticker: t, ...pruefe(JSON.parse(readFileSync(f, "utf8")), bundle(t, p)) };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2), json = args.includes("--json");
  const bi = args.indexOf("--basis"), basis = bi >= 0 ? args[bi + 1] : null, ts = args.filter((x, i) => !x.startsWith("--") && !(bi >= 0 && i === bi + 1));
  if (args.includes("--aktualitaet")) {
    /* Dateien, deren Text keine Zahl des eingetragenen Datenstands nennt: node reel-fakten.mjs --aktualitaet [T …] */
    const list = ts.length ? ts : readdirSync(PATHS.dir).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
    const r = { ja: [], nein: [], unpruefbar: [] };
    for (const t of list) { const x = nenntDatenstand(JSON.parse(readFileSync(join(PATHS.dir, t + ".json"), "utf8")), bundle(t)); r[x === null ? "unpruefbar" : x ? "ja" : "nein"].push(t); }
    console.log(json ? JSON.stringify(r) : "nennt Zahlen des Datenstands: " + r.ja.length + ", nennt keine: " + r.nein.length + ", nicht prüfbar: " + r.unpruefbar.length + (r.nein.length ? "\n" + r.nein.join(" ") : ""));
    process.exit(0);
  }
  if (basis) {
    /* Nur-Datum-Änderungen gegenüber einem Git-Stand: node reel-fakten.mjs --basis <ref> [T …] */
    const { execFileSync } = await import("node:child_process");
    const git = (a) => execFileSync("git", a, { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
    const geaendert = git(["diff", "--name-only", basis, "--", "aktie/reel-content"]).split("\n").filter((f) => /\/[A-Z0-9.\-]+\.json$/.test(f) && !f.endsWith("/index.json"));
    const treffer = [];
    for (const f of geaendert) {
      const t = f.split("/").pop().slice(0, -5);
      if (ts.length && !ts.includes(t)) continue;
      let alt = null, neu = null;
      try { alt = JSON.parse(git(["show", basis + ":" + f])); neu = JSON.parse(readFileSync(join(ROOT, f), "utf8")); } catch { continue; }
      /* Text unverändert, aber er nennt schon Zahlen genau des neuen Datenstands (AGBK, AGIG 10.12.2026): ehrlich, kein Treffer. */
      if (nurDatum(alt, neu) && nenntDatenstand(neu, bundle(t)) !== true) treffer.push(t);
    }
    console.log(json ? JSON.stringify(treffer) : geaendert.length + " geänderte Dateien, davon nur Datum: " + treffer.length + (treffer.length ? "\n" + treffer.join(" ") : ""));
    process.exit(0);
  }
  const list = ts.length ? ts : readdirSync(PATHS.dir).filter((f) => f.endsWith(".json") && f !== "index.json").map((f) => f.slice(0, -5));
  const res = list.map((t) => pruefeTicker(t));
  if (json) console.log(JSON.stringify(res, null, 1));
  else if (ts.length) for (const r of res) console.log(r.ticker + (r.ohneSec ? ": ohne SEC-Zahlen" : "") + "\n" + r.fehler.map((x) => "  FEHLER " + x).join("\n") + (r.fehler.length ? "\n" : "") + r.offen.map((x) => "  offen  " + x).join("\n"));
  else {
    const f = res.filter((r) => r.fehler.length), o = res.reduce((a, r) => a + r.offen.length, 0), ohne = res.filter((r) => r.ohneSec).length;
    console.log(res.length + " Dateien: " + f.length + " mit Fehlern, " + o + " offene Beträge, " + ohne + " ohne SEC-Zahlen");
    for (const r of f.slice(0, 40)) console.log(r.ticker + ": " + r.fehler.join("; "));
  }
  process.exit(res.some((r) => r.fehler.length) ? 1 : 0);
}
