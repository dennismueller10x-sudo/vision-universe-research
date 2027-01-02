#!/usr/bin/env node
/* Welche Firmen haben einen neuen Jahresbericht, den die Karte auf der Aktienseite noch nicht kennt?
   Quelle ist das Quartalsverzeichnis der SEC (form.idx, ein Abruf je Quartal) statt einer Abfrage je Firma.
   Eine Firma zaehlt, wenn ihr juengster Jahresbericht (10-K, 20-F, 40-F) seit --seit eingereicht wurde und nicht in aktie/berichte/<T>.json steht.
   Schreibt die Ticker mit Komma nach --out (Eingabe fuer auswahl-breit.mjs --nur); leer = nichts zu tun.
   Absender nur aus SEC_USER_AGENT. Aufruf: neu.mjs --out=<datei> [--seit=YYYY-MM-DD] [--heute=YYYY-MM-DD] [--bekannt] (nur Firmen, die schon eine Karte haben) */
import fs from "node:fs";
import path from "node:path";

export function zeilen(idx) {
  const z = [];
  for (const l of idx.split("\n")) {
    const m = /^(?:10-K|20-F|40-F)\s{2,}.*?\s(\d{1,10})\s+(\d{4}-?\d{2}-?\d{2})\s+edgar\/data\/\d+\/([\d-]{20})\.txt/.exec(l);
    if (m) z.push({ cik: m[1].padStart(10, "0"), e: m[2].replace(/^(\d{4})-?(\d{2})-?(\d{2})$/, "$1-$2-$3"), accn: m[3] });
  }
  return z;
}
export function quartale(heute, seit) {
  const q = (d) => Number(d.slice(0, 4)) * 4 + Math.floor((Number(d.slice(5, 7)) - 1) / 3), r = [];
  for (let i = q(seit); i <= q(heute); i++) r.push(Math.floor(i / 4) + "/QTR" + ((i % 4) + 1));
  return r;
}
/** Holt die Quartalsverzeichnisse der Reihe nach. holen(q) -> {status, text}.
    Die SEC antwortet auf ein noch nicht angelegtes Verzeichnis mit 403 (wie auf jeden fehlenden Pfad unter Archives).
    Fehlt nur das laufende Quartal in seinen ersten Tagen, gilt es als noch nicht angelegt: dann zaehlt das Vorquartal
    (wird nachgeholt, falls es nicht schon in der Liste stand). Eine echte Sperre (User-Agent, Ratenlimit) trifft auch
    das Vorquartal und bleibt ein Fehler; ebenso jedes aeltere fehlende Quartal. Ergebnis {texte, fehlt} oder {fehler}. */
export const SCHONFRIST_TAGE = 14;
export async function verzeichnisse(liste, holen, heute) {
  const jetzt = quartale(heute, heute)[0], beginn = jetzt.slice(0, 4) + "-" + String((Number(jetzt.slice(-1)) - 1) * 3 + 1).padStart(2, "0") + "-01";
  const jung = (Date.parse(heute) - Date.parse(beginn)) / 864e5 < SCHONFRIST_TAGE, vor = (q) => { const j = Number(q.slice(0, 4)), n = Number(q.slice(-1)); return n > 1 ? j + "/QTR" + (n - 1) : j - 1 + "/QTR4"; };
  const texte = new Map(), offen = [...liste];
  let fehlt = null;
  while (offen.length) {
    const q = offen.shift(), r = await holen(q);
    if (r.status === 200) { texte.set(q, r.text); continue; }
    if ((r.status === 403 || r.status === 404) && q === jetzt && jung && !fehlt) {
      fehlt = q;
      if (!texte.has(vor(q)) && !liste.includes(vor(q))) offen.push(vor(q));
      continue;
    }
    return { fehler: "Verzeichnis " + q + ": HTTP " + r.status };
  }
  if (fehlt && !texte.has(vor(fehlt))) return { fehler: "Verzeichnis " + fehlt + " fehlt und Vorquartal " + vor(fehlt) + " nicht geladen" };
  if (!texte.size) return { fehler: "kein Verzeichnis geladen" };
  return { texte: [...texte.values()], fehlt };
}
/** tickerZuCik: {T: cik}; bekannt: Map T -> Set der gezeigten Berichte. */
export function faellig(filings, tickerZuCik, bekannt, seit, nurBekannte) {
  const je = new Map();
  for (const f of filings) if (f.e >= seit && !(je.get(f.cik)?.e > f.e)) je.set(f.cik, f);
  const gezeigt = new Map();
  for (const [t, c] of Object.entries(tickerZuCik)) if (bekannt.has(t)) gezeigt.set(c, t);
  const aus = new Map();
  for (const [t, c] of Object.entries(tickerZuCik).sort()) {
    const f = je.get(c), k = gezeigt.get(c);
    if (!f || aus.has(c) || (k ? bekannt.get(k).has(f.accn) : nurBekannte)) continue;
    aus.set(c, k || t);
  }
  return [...aus.values()].sort();
}
if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const arg = (n, d = "") => (process.argv.find((a) => a.startsWith("--" + n + "=")) || "").slice(n.length + 3) || d;
  const ROOT = path.resolve(import.meta.dirname, "../../.."), lies = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8")), ua = process.env.SEC_USER_AGENT, out = arg("out");
  if (!ua || !out) { console.error("SEC_USER_AGENT oder --out fehlt"); process.exit(2); }
  const heute = arg("heute", new Date().toISOString().slice(0, 10)), seit = arg("seit", new Date(Date.parse(heute) - 120 * 864e5).toISOString().slice(0, 10));
  const map = lies("quant/data/universe/cik-map.json").byTicker, tc = {}, bekannt = new Map();
  const dir = path.join(ROOT, "discover/data/stocks/US_REAL"), universum = new Set();
  for (const f of fs.readdirSync(dir)) if (f.endsWith(".json")) universum.add(JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")).symbol);
  const ix = lies("aktie/berichte/index.json");
  for (const t of ix.ticker) {
    if (ix.gattungen?.[t]) continue;
    const c = map[t] || map[t.replace("-", ".")];
    if (c?.cik) { tc[t] = c.cik; bekannt.set(t, new Set(Object.keys(lies("aktie/berichte/" + t + ".json").berichte))); }
  }
  for (const [t, c] of Object.entries(map)) if (["RESOLVED", "PENDING_SUCCESSION_EVIDENCE"].includes(c.status) && universum.has(t) && !tc[t]) tc[t] = c.cik;
  const v = await verzeichnisse(quartale(heute, seit), async (q) => {
    const r = await fetch("https://www.sec.gov/Archives/edgar/full-index/" + q + "/form.idx", { headers: { "User-Agent": ua }, signal: AbortSignal.timeout(120000) });
    const text = r.ok ? await r.text() : "";
    await new Promise((x) => setTimeout(x, 500));
    return { status: r.status, text };
  }, heute);
  if (v.fehler) { console.error(v.fehler); process.exit(1); }
  if (v.fehlt) console.log("Verzeichnis " + v.fehlt + " noch nicht angelegt (SEC 403/404 am Quartalsanfang), Vorquartal zaehlt");
  const alle = v.texte.flatMap(zeilen);
  if (!alle.length) { console.error("Verzeichnis ohne 10-K: Format geaendert?"); process.exit(1); }
  const t = faellig(alle, tc, bekannt, seit, process.argv.includes("--bekannt"));
  fs.writeFileSync(out, t.join(","));
  console.log(alle.length + " Jahresberichte im Verzeichnis, neu fuer " + t.length + " Firmen (seit " + seit + ")");
}
