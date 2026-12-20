#!/usr/bin/env node
/**
 * Aktien-Reel „Geschäftszahlen“ als Probelauf: Daten, Sprechtext, Untertitel, Caption und
 * Storyboard aus der Aktiendatei des Produkts - für US- wie für deutsche/europäische Aktien.
 * Keine Netzanfrage, kein HeyGen-Aufruf, nichts wird veröffentlicht. Schreibt nur nach --out.
 *
 *   node studio/reels/tools/stock_storyboard.mjs --security=ref_SAP_DE_XETR --out=/tmp/reel-sap
 *   node studio/reels/tools/stock_storyboard.mjs --doc=pfad/zur/aktiendatei.json --out=/tmp/reel-x
 *
 * Europa liest discover/data/europe/fundamentals/<securityId>.json (Fiscal.ai über Firecrawl,
 * Form der US-Aktiendatei) und Name/Index aus discover/data/europe/catalog.json.
 * Ausgabe: data.json (Vorlage templates/aktie-geschaeftszahlen), script.txt (Skript-DSL von
 * build_script.py), caption.txt, storyboard.json (Szenen, Quellen, Wortzahl, Kosten),
 * words-estimate.json (geschätzte Wortzeiten, nur für die Vorschau ohne Stimme).
 * Wortwahl: docs/legal/WORTWAHL.md - beschreibend, keine Empfehlung, kein Kursziel, kein Ausblick.
 */
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

/* ------------------------------------------------------------ Zahlwörter */
const EINS = ["null", "eins", "zwei", "drei", "vier", "fünf", "sechs", "sieben", "acht", "neun", "zehn", "elf", "zwölf",
  "dreizehn", "vierzehn", "fünfzehn", "sechzehn", "siebzehn", "achtzehn", "neunzehn"];
const ZEHNER = ["", "", "zwanzig", "dreißig", "vierzig", "fünfzig", "sechzig", "siebzig", "achtzig", "neunzig"];
function unter100(n) {
  if (n < 20) return EINS[n];
  const e = n % 10, z = Math.floor(n / 10);
  return e ? (e === 1 ? "ein" : EINS[e]) + "und" + ZEHNER[z] : ZEHNER[z];
}
function unter1000(n) {
  const h = Math.floor(n / 100), r = n % 100;
  return (h ? (h === 1 ? "" : EINS[h]) + "hundert" : "") + (r ? unter100(r) : "");
}
/** Ganze Zahl als deutsches Zahlwort (bis unter eine Milliarde), z. B. 187 -> "hundertsiebenundachtzig". */
export function zahlwort(n) {
  n = Math.round(Math.abs(n));
  if (n === 0) return "null";
  if (n === 1) return "eins";
  const mio = Math.floor(n / 1e6), tsd = Math.floor((n % 1e6) / 1000), rest = n % 1000;
  const teile = [];
  if (mio) teile.push(mio === 1 ? "eine Million" : unter1000(mio) + " Millionen");
  if (tsd) teile.push((tsd === 1 ? "ein" : unter1000(tsd)) + "tausend");
  if (rest) teile.push(unter1000(rest));
  return teile.join(" ").replace(/tausend (\S)/, "tausend$1");
}
/** Dezimalzahl gesprochen: 20,8 -> "zwanzig Komma acht", 26,59 -> "sechsundzwanzig Komma fünf neun". */
export function sprechZahl(x, stellen = 1) {
  const s = Math.abs(x).toFixed(stellen), [g, d] = s.split(".");
  const ganz = zahlwort(Number(g)), dez = (d || "").replace(/0+$/, "");
  return (x < 0 ? "minus " : "") + ganz + (dez ? " Komma " + [...dez].map((c) => EINS[Number(c)]).join(" ") : "");
}
const WAEHRUNG = { EUR: { zeichen: "€", wort: "Euro", mrd: "Milliarden Euro", mio: "Millionen Euro" },
  USD: { zeichen: "$", wort: "Dollar", mrd: "Milliarden Dollar", mio: "Millionen Dollar" },
  CHF: { zeichen: "CHF", wort: "Franken", mrd: "Milliarden Franken", mio: "Millionen Franken" } };
const zahl = (x, d = 1) => new Intl.NumberFormat("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).format(x);
/** Betrag in Landeswährung: Anzeige ("36,8 Mrd. €") und gesprochen ("sechsunddreißig Komma acht Milliarden Euro"). */
export function betrag(wert, waehrung) {
  const w = WAEHRUNG[waehrung] || { zeichen: waehrung, wort: waehrung, mrd: "Milliarden " + waehrung, mio: "Millionen " + waehrung };
  const abs = Math.abs(wert);
  if (abs >= 1e9) return { show: zahl(wert / 1e9) + " Mrd. " + w.zeichen, say: sprechZahl(wert / 1e9) + " " + w.mrd };
  if (abs >= 1e6) return { show: zahl(wert / 1e6, 0) + " Mio. " + w.zeichen, say: zahlwort(wert / 1e6) + " " + w.mio };
  const ganz = Math.floor(abs), cent = Math.round((abs - ganz) * 100);
  return { show: zahl(wert, 2) + " " + w.zeichen, say: (wert < 0 ? "minus " : "") + zahlwort(ganz) + " " + w.wort + (cent ? " " + zahlwort(cent) : "") };
}
export const prozent = (p, d = 1) => ({ show: (p > 0 ? "+" : p < 0 ? "−" : "") + zahl(Math.abs(p) * 100, d) + " %",
  say: (p < 0 ? "minus " : "") + sprechZahl(Math.abs(p) * 100, d) + " Prozent" });
const anteil = (p, d = 1) => ({ show: zahl(p * 100, d) + " %", say: sprechZahl(p * 100, d) + " Prozent" });
/** Jahr gesprochen: 2025 -> "zweitausendfünfundzwanzig". */
export const jahrWort = (y) => "zweitausend" + (y % 1000 ? unter1000(y % 1000) : "");
const ORDINAL = { 1: "ersten", 2: "zweiten", 3: "dritten", 7: "siebten", 8: "achten" };
const MONATE = ["Januar", "Februar", "März", "April", "Mai", "Juni", "Juli", "August", "September", "Oktober", "November", "Dezember"];
/** Datum gesprochen: "2026-12-18" -> "achtzehnten Dezember". */
export function datumWort(iso) {
  const d = Number(iso.slice(8, 10)), m = Number(iso.slice(5, 7));
  const tag = ORDINAL[d] || (d < 20 ? unter100(d) + "ten" : unter100(d) + "sten");
  return tag + " " + MONATE[m - 1];
}
const dsl = (x, bold) => "{" + x.say + "|" + (bold ? "**" + x.show + "**" : x.show) + "}";

/* ------------------------------------------------------------- Wortwahl */
const VERBOTEN = [/kauf(en|empfehlung|signal|zone|gelegenheit)/i, /verkauf(en|ssignal)/i, /empfehl/i, /kursziel|zielkurs|kurspotenzial/i,
  /garantiert|risikolos|todsicher/i, /unterbewertet|schnäppchen|zu billig/i, /geheimtipp|top-pick|gewinner-aktie/i,
  /einstieg|stop-?loss|\bstopp\b/i, /\bsignal\b/i, /passt zu dir|für dein depot|geeignet für dich/i, /schlägt den markt|outperform/i];
/** Liefert die Treffer verbotener Wörter (docs/legal/WORTWAHL.md); „keine Anlageberatung/Empfehlung“ ist erlaubt. */
export function wortwahlVerstoesse(text) {
  const t = String(text).replace(/keine (anlageberatung|empfehlung|kaufempfehlung)/gi, "").replace(/kein kursziel/gi, "");
  return VERBOTEN.filter((re) => re.test(t)).map((re) => re.source);
}

/* ------------------------------------------------------------- Aufbau */
const kurzName = (n) => String(n || "").replace(/\s+(Aktiengesellschaft|AG|SE|KGaA|N\.V\.|S\.A\.|plc|Inc\.?|Corporation|Corp\.?)$/i, "").replace(/\s+(SE|AG)\s*&\s*Co\.?\s*KGaA$/i, "").trim();
/** "FY2026Q3" -> "Q3 des Geschäftsjahrs 2026". */
const periode = (p) => { const m = /^FY(\d{4})Q([1-4])$/.exec(p || ""); return m ? "Q" + m[2] + " des Geschäftsjahrs " + m[1] : (p || ""); };
const datum = (iso) => iso ? iso.slice(8, 10) + "." + iso.slice(5, 7) + "." + iso.slice(0, 4) : "";

/**
 * Baut das Storyboard aus einer Aktiendatei (Form der US-Aktiendatei: fundamentals, hook,
 * geschaeftszahlen, metrics, price). meta: { name, ticker, indexes, venue }.
 */
export function buildStoryboard(doc, meta = {}) {
  const f = doc.fundamentals || {}, g = doc.geschaeftszahlen || {}, hook = doc.hook || null, price = doc.price || {};
  const waehrung = price.currency || (f.units && String(f.units.revenue || "").slice(0, 3)) || "USD";
  const name = kurzName(meta.name || doc.name || doc.ticker), ticker = meta.ticker || doc.ticker;
  const umsatz = (f.compare?.rows || []).find((r) => r.metric === "revenue");
  const fehlt = [];
  if (!umsatz?.then?.value || !umsatz?.now?.value) fehlt.push("Umsatzvergleich (compare.revenue)");
  if (!(g.gewinnTTM > 0) && g.gewinnTTM !== 0) fehlt.push("Gewinn TTM");
  if (!(price.value > 0)) fehlt.push("Schlusskurs");
  if (fehlt.length) return { ok: false, reason: "DATEN_FEHLEN", fehlt };
  const einheit = g.einheit === "eur_m" || g.einheit === "usd_m" ? 1e6 : 1;
  const uThen = betrag(umsatz.then.value, waehrung), uNow = betrag(umsatz.now.value, waehrung);
  const jahre = umsatz.now.fy - umsatz.then.fy, wachstum = prozent(umsatz.change.pct, 0);
  const gewinn = betrag(g.gewinnTTM * einheit, waehrung);
  const marge = Number.isFinite(g.marge) ? anteil(g.marge) : null;
  const fcf = Number.isFinite(doc.metrics?.f_fcfMargin) ? anteil(doc.metrics.f_fcfMargin) : null;
  const kgv = g.kgvStatus === "CALCULATED" && Number.isFinite(g.kgv) ? { show: zahl(g.kgv), say: sprechZahl(g.kgv) } : null;
  const kurs = betrag(price.value, waehrung);
  const hookText = hook && hook.text ? hook.text : `${name}: ${jahre} Jahre Geschäftszahlen in 40 Sekunden.`;
  const index = (meta.indexes || [])[0] || null;

  const s = [];
  const hw = hookText.replace(/\.$/, "").split(" ");
  s.push(`[[s1]] ${name}: ${hw.slice(0, -1).join(" ")} **${hw.at(-1)}.**`);
  s.push(`[[s2]] [[e:rev]] Umsatz ${jahre === 10 ? "vor zehn Jahren" : "im Geschäftsjahr {" + jahrWort(umsatz.then.fy) + "|" + umsatz.then.fy + "}"}: ${dsl(uThen)}. [[e:rev2]] Im Geschäftsjahr {${jahrWort(umsatz.now.fy)}|${umsatz.now.fy}}: ${dsl(uNow, true)}. [[e:grow]] Das sind ${dsl(wachstum, true)}.`);
  let s3 = `[[s3]] [[e:i1]] Gewinn der letzten zwölf Monate: ${dsl(gewinn, true)}.`;
  if (marge) s3 += ` [[e:i2]] Nettomarge: ${dsl(marge)}.`;
  if (fcf) s3 += ` [[e:i3]] Freier Cashflow: ${dsl(fcf)} vom Umsatz.`;
  s.push(s3);
  s.push(`[[s4]] [[e:price]] Schlusskurs am {${datumWort(price.date)}|${datum(price.date)}}: ${dsl(kurs, true)}.` + (kgv ? ` [[e:kgv]] Kurs-Gewinn-Verhältnis: ${dsl(kgv)}.` : ""));
  s.push(`[[s5]] Das sind Zahlen der **Vergangenheit.** [[e:kein]] Kein Ausblick, keine Empfehlung.`);
  s.push(`[[s6]] ${name} findest du in der {Wischn Juniwörs|Vision Universe} App. Bald verfügbar.`);
  const script = s.join("\n") + "\n";

  const quelleZahlen = doc.source?.provider === "FISCAL_AI" ? "Fiscal.ai (über Firecrawl), Stand " + datum(doc.asOf) : "SEC-Berichte des Unternehmens, Stand " + datum(doc.asOf || f.asOf);
  const quelleKurs = doc.source?.provider === "FISCAL_AI" ? "Tagesschlusskurs " + (meta.venue || "Xetra") + " vom " + datum(price.date) + " (Marketstack), unbereinigt" : "Tagesschlusskurs vom " + datum(price.date);
  const caption = [
    `${name} (${ticker}): ${hookText}`,
    "",
    `Umsatz Geschäftsjahr ${umsatz.then.fy}: ${uThen.show} · Geschäftsjahr ${umsatz.now.fy}: ${uNow.show} (${wachstum.show}).`,
    `Gewinn letzte zwölf Monate (bis ${periode(g.zeitraum?.durch) || "zuletzt"}): ${gewinn.show}` + (marge ? `, Nettomarge ${marge.show}` : "") + (fcf ? `, freier Cashflow ${fcf.show} vom Umsatz` : "") + ".",
    `Schlusskurs ${datum(price.date)}: ${kurs.show}` + (kgv ? `, KGV ${kgv.show} (Kurs / Gewinn je Aktie der letzten zwölf Monate)` : "") + ".",
    "",
    `Quellen: Geschäftszahlen ${quelleZahlen}; Kurs: ${quelleKurs}.`,
    "Vergangene Zahlen, kein Ausblick. Keine Anlageberatung, keine Empfehlung.",
    index ? `#${name.replace(/\W+/g, "")} #${index.replace(/\W+/g, "")} #Aktien #Geschäftszahlen` : `#${name.replace(/\W+/g, "")} #Aktien #Geschäftszahlen`
  ].join("\n") + "\n";

  const data = { demo: false, name, ticker, currency: waehrung, index, kicker: `${name} · Geschäftszahlen`, hook: hookText,
    rev: { then: { fy: umsatz.then.fy, v: umsatz.then.value, show: uThen.show }, now: { fy: umsatz.now.fy, v: umsatz.now.value, show: uNow.show }, growth: wachstum.show, years: jahre },
    items: [{ k: "Gewinn, letzte 12 Monate", v: gewinn.show, s: g.zeitraum?.durch ? "bis " + periode(g.zeitraum.durch) : "" },
      marge && { k: "Nettomarge", v: marge.show, s: "Gewinn / Umsatz" },
      fcf && { k: "Freier Cashflow", v: fcf.show, s: "vom Umsatz" }].filter(Boolean),
    price: { show: kurs.show, date: datum(price.date) }, kgv: kgv ? kgv.show : null };

  const gesprochen = script.replace(/\[\[.*?\]\]/g, " ").replace(/\{([^|}]*)\|[^}]*\}/g, "$1").replace(/\*\*/g, "");
  const woerter = gesprochen.split(/\s+/).filter(Boolean).length;
  const verstoesse = wortwahlVerstoesse(script + "\n" + caption);
  /* Kosten laut docs/studio/HEYGEN_API.md und studio/reels/README.md (Stand 21.10.2026). */
  const sekunden = Math.round(woerter / 2.6);
  const storyboard = { version: "stock-reel-storyboard-1", dryRun: true, generatedFrom: { securityId: doc.securityId || null, ticker, asOf: doc.asOf || null, source: doc.source || null },
    format: "Reel 9:16, Vorlage studio/reels/templates/aktie-geschaeftszahlen", currency: waehrung,
    scenes: [
      { id: "s1", titel: "Hook", text: hookText },
      { id: "s2", titel: "Umsatz", text: `${uThen.show} → ${uNow.show} (${wachstum.show})` },
      { id: "s3", titel: "Was zählt", text: data.items.map((i) => i.k + " " + i.v).join(" · ") },
      { id: "s4", titel: "Kurs", text: `${kurs.show} (${datum(price.date)})` + (kgv ? ` · KGV ${kgv.show}` : "") },
      { id: "s5", titel: "Einordnung", text: "Zahlen der Vergangenheit. Kein Ausblick, keine Empfehlung." },
      { id: "s6", titel: "App", text: `${name} in der Vision Universe App · bald verfügbar` }],
    woerter, geschaetzteSprechdauerSekunden: sekunden,
    kosten: { stimmeUsd: [0.1, 0.15], hinweis: "Ein Stimm-Aufruf (HeyGen /v3/voices/speech, Helmut, eleven_v3) etwa 0,10 bis 0,15 USD; Grafik, Ton und Schnitt lokal ohne Kosten. Optionale Hintergrund-Clips etwa 0,10 USD je 5 s (768p). Avatar-Video wird nicht verwendet.", optionaleClipsUsdJe5s: 0.1 },
    wortwahl: { ok: verstoesse.length === 0, verstoesse },
    quellen: [quelleZahlen, quelleKurs],
    freigaben: ["Owner prüft Text (Schritt 3)", "Owner gibt Stimm-Kosten frei (Schritt 4)", "Veröffentlichen nur im Approval Center durch den Owner"] };
  return { ok: true, data, script, caption, storyboard };
}

/** Geschätzte Wortzeiten (2,6 Wörter je Sekunde) für die Vorschau ohne Stimme. */
export function estimateWords(script) {
  const gesprochen = script.replace(/\[\[.*?\]\]/g, " ").replace(/\{([^|}]*)\|[^}]*\}/g, "$1").replace(/\*\*/g, "");
  let t = 0.2;
  return gesprochen.split(/\s+/).filter(Boolean).map((w) => { const d = 0.16 + 0.045 * w.length; const r = { word: w, start: +t.toFixed(3), end: +(t + d).toFixed(3) }; t += d + (/[.!?:]$/.test(w) ? 0.28 : 0.06); return r; });
}

export function loadEurope(securityId, root = ROOT) {
  if (!/^ref_[A-Z0-9_]+$/.test(securityId)) throw Error("UNGUELTIGE_SECURITY_ID");
  const p = join(root, "discover/data/europe/fundamentals", securityId + ".json");
  if (!existsSync(p)) throw Error("KEINE_GESCHAEFTSZAHLEN:" + securityId);
  const doc = JSON.parse(readFileSync(p, "utf8"));
  const cat = JSON.parse(readFileSync(join(root, "discover/data/europe/catalog.json"), "utf8"));
  const s = (cat.securities || []).find((x) => x.securityId === securityId) || {};
  const l = (s.listings || [])[0] || {};
  const venue = { XETR: "Xetra", XPAR: "Euronext Paris", XAMS: "Euronext Amsterdam", XSWX: "SIX", XMIL: "Borsa Italiana", XMAD: "BME", XBRU: "Euronext Brüssel", XCSE: "Nasdaq Kopenhagen", XWBO: "Wiener Börse", XSTO: "Nasdaq Stockholm", XLON: "London Stock Exchange", XHEL: "Nasdaq Helsinki", XOSL: "Oslo Børs", XLIS: "Euronext Lissabon" }[l.mic] || l.mic;
  return { doc, meta: { name: s.name || doc.name, ticker: l.ticker || doc.ticker, indexes: (s.indexes || []).map((i) => i.index), venue } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf("="); return [a.replace(/^--/, "").slice(0, i < 0 ? undefined : i - 2), i < 0 ? true : a.slice(i + 1)]; }));
  if (!args.out) { console.error("--out=<Ordner> fehlt (das Werkzeug schreibt nie ins Repository)"); process.exit(2); }
  const out = resolve(args.out);
  if (out.startsWith(ROOT + "/discover") || out.startsWith(ROOT + "/quant") || out.startsWith(ROOT + "/social/data")) { console.error("Ausgabe nicht in erzeugte Daten"); process.exit(2); }
  const { doc, meta } = args.security ? loadEurope(String(args.security)) : { doc: JSON.parse(readFileSync(String(args.doc), "utf8")), meta: {} };
  const r = buildStoryboard(doc, meta);
  if (!r.ok) { console.error(JSON.stringify(r)); process.exit(1); }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "data.json"), JSON.stringify(r.data, null, 1) + "\n");
  writeFileSync(join(out, "script.txt"), r.script);
  writeFileSync(join(out, "caption.txt"), r.caption);
  writeFileSync(join(out, "storyboard.json"), JSON.stringify(r.storyboard, null, 1) + "\n");
  writeFileSync(join(out, "words-estimate.json"), JSON.stringify(estimateWords(r.script)) + "\n");
  console.log(JSON.stringify({ out, woerter: r.storyboard.woerter, sekunden: r.storyboard.geschaetzteSprechdauerSekunden, wortwahl: r.storyboard.wortwahl }));
}
