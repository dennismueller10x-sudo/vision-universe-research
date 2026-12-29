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
import { readFileSync, writeFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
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
  if (!Number.isFinite(g.gewinnTTM)) fehlt.push("Gewinn TTM");
  if (!(price.value > 0)) fehlt.push("Schlusskurs");
  if (fehlt.length) return { ok: false, reason: "DATEN_FEHLEN", fehlt };
  const einheit = g.einheit === "eur_m" || g.einheit === "usd_m" ? 1e6 : 1;
  const uThen = betrag(umsatz.then.value, waehrung), uNow = betrag(umsatz.now.value, waehrung);
  const jahre = umsatz.now.fy - umsatz.then.fy, wachstum = prozent(umsatz.change.pct, 0);
  /* Verlust (Gewinn unter null) heißt Verlust, mit positivem Betrag; die negative Marge entfällt dann. */
  const verlust = g.gewinnTTM < 0, gewinnWort = verlust ? "Verlust" : "Gewinn";
  const gewinn = betrag(Math.abs(g.gewinnTTM) * einheit, waehrung);
  const marge = Number.isFinite(g.marge) && !verlust ? anteil(g.marge) : null;
  const fcf = Number.isFinite(doc.metrics?.f_fcfMargin) ? anteil(doc.metrics.f_fcfMargin) : null;
  const kgv = g.kgvStatus === "CALCULATED" && Number.isFinite(g.kgv) ? { show: zahl(g.kgv), say: sprechZahl(g.kgv) } : null;
  const kurs = betrag(price.value, waehrung);
  const hookText = hook && hook.text ? hook.text : `${name}: ${jahre} Jahre Geschäftszahlen in 40 Sekunden.`;
  const index = (meta.indexes || [])[0] || null;

  const s = [];
  const hw = hookText.replace(/\.$/, "").split(" ");
  s.push(`[[s1]] ${name}: ${hw.slice(0, -1).join(" ")} **${hw.at(-1)}.**`);
  s.push(`[[s2]] [[e:rev]] Umsatz ${jahre === 10 ? "vor zehn Jahren" : "im Geschäftsjahr {" + jahrWort(umsatz.then.fy) + "|" + umsatz.then.fy + "}"}: ${dsl(uThen)}. [[e:rev2]] Im Geschäftsjahr {${jahrWort(umsatz.now.fy)}|${umsatz.now.fy}}: ${dsl(uNow, true)}. [[e:grow]] Das sind ${dsl(wachstum, true)}.`);
  let s3 = `[[s3]] [[e:i1]] ${gewinnWort} der letzten zwölf Monate: ${dsl(gewinn, true)}.`;
  if (marge) s3 += ` [[e:i2]] Nettomarge: ${dsl(marge)}.`;
  if (fcf) s3 += ` [[e:i3]] Freier Cashflow: ${dsl(fcf)} vom Umsatz.`;
  s.push(s3);
  s.push(`[[s4]] [[e:price]] Schlusskurs am {${datumWort(price.date)}|${datum(price.date)}}: ${dsl(kurs, true)}.` + (kgv ? ` [[e:kgv]] Kurs-Gewinn-Verhältnis: ${dsl(kgv)}.` : ""));
  s.push(`[[s5]] Das sind Zahlen der **Vergangenheit.** [[e:kein]] Kein Ausblick, keine Empfehlung.`);
  s.push(`[[s6]] ${name} findest du in der {Wischn Juniwörs|Vision Universe} App. Bald verfügbar.`);
  const script = s.join("\n") + "\n";

  // Bezahlte Datenlieferanten stehen in keinem Bildtext und keiner Quellenzeile (Owner 29.12.2026, docs/legal/WORTWAHL.md Regel 5a).
  const quelleZahlen = doc.source?.provider === "FISCAL_AI" ? "Geschäftsberichte des Unternehmens, Stand " + datum(doc.asOf) : "SEC-Berichte des Unternehmens, Stand " + datum(doc.asOf || f.asOf);
  const quelleKurs = doc.source?.provider === "FISCAL_AI" ? "Tagesschlusskurs " + (meta.venue || "Xetra") + " vom " + datum(price.date) + ", unbereinigt" : "Tagesschlusskurs vom " + datum(price.date);
  const caption = [
    `${name} (${ticker}): ${hookText}`,
    "",
    `Umsatz Geschäftsjahr ${umsatz.then.fy}: ${uThen.show} · Geschäftsjahr ${umsatz.now.fy}: ${uNow.show} (${wachstum.show}).`,
    `${gewinnWort} letzte zwölf Monate (bis ${periode(g.zeitraum?.durch) || "zuletzt"}): ${gewinn.show}` + (marge ? `, Nettomarge ${marge.show}` : "") + (fcf ? `, freier Cashflow ${fcf.show} vom Umsatz` : "") + ".",
    `Schlusskurs ${datum(price.date)}: ${kurs.show}` + (kgv ? `, KGV ${kgv.show} (Kurs / Gewinn je Aktie der letzten zwölf Monate)` : "") + ".",
    "",
    `Quellen: Geschäftszahlen ${quelleZahlen}; Kurs: ${quelleKurs}.`,
    "Vergangene Zahlen, kein Ausblick. Keine Anlageberatung, keine Empfehlung.",
    index ? `#${name.replace(/\W+/g, "")} #${index.replace(/\W+/g, "")} #Aktien #Geschäftszahlen` : `#${name.replace(/\W+/g, "")} #Aktien #Geschäftszahlen`
  ].join("\n") + "\n";

  const data = { demo: false, name, ticker, currency: waehrung, index, kicker: `${name} · Geschäftszahlen`, hook: hookText,
    rev: { then: { fy: umsatz.then.fy, v: umsatz.then.value, show: uThen.show }, now: { fy: umsatz.now.fy, v: umsatz.now.value, show: uNow.show }, growth: wachstum.show, years: jahre },
    items: [{ k: gewinnWort + ", letzte 12 Monate", v: gewinn.show, s: g.zeitraum?.durch ? "bis " + periode(g.zeitraum.durch) : "" },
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

/* Europa in Euro (Owner 20.12.2026: „Europa-Aktien konsequent in Euro“). Nicht-Euro-Titel (CHF, GBX, DKK, SEK, NOK …) werden über den
   zentralen FX-Layer umgerechnet (products/screener/producer/build-europe.mjs#fxLayer, EZB-Referenzkurse aus dem Datenzweig wie die
   Aktienseite). Kurs mit dem Kurs des Kurstags; Umsatz und Gewinn mit dem EZB-Kurs desselben Tags (20.12.2026: so bleibt das
   Wachstum das des Geschäfts in der Berichtswährung und passt zum Aufhänger, statt Wechselkursbewegungen über zehn Jahre
   mitzuzählen). Fehlt der Tageskurs, bleibt das Reel in der Börsenwährung und das Storyboard nennt den Grund (keine halbe Umrechnung). */
export function inEuro(doc, fx) {
  const price = doc.price || {}, cur = price.currency;
  if (!cur || cur === "EUR") return { doc, umgerechnet: null };
  const f = doc.fundamentals || {}, g = doc.geschaeftszahlen || {};
  const fundCur = (f.units && f.units.revenue) || null;
  const conv = (value, date, from) => {
    if (!fx || !Number.isFinite(value) || !date) return null;
    const r = fx.regionSeries([[date, value]], from, "EUROPE");
    return r && r.available && r.points.length === 1 ? r.points[0][1] : null;
  };
  const rev = (f.compare?.rows || []).find((r) => r.metric === "revenue");
  const einheit = { eur_m: 1e6, chf_m: 1e6, gbx_m: 1e6, sek_m: 1e6, dkk_m: 1e6, nok_m: 1e6, usd_m: 1e6 }[g.einheit] || 1;
  const kurs = conv(price.value, price.date, cur);
  const then = rev?.then ? conv(rev.then.value, price.date, fundCur) : null, now = rev?.now ? conv(rev.now.value, price.date, fundCur) : null;
  const gewinn = conv(g.gewinnTTM * einheit, price.date, fundCur);
  const fehlt = [kurs === null && "Kurs " + price.date, rev && (then === null || now === null) && "Umsatz", Number.isFinite(g.gewinnTTM) && gewinn === null && "Gewinn"].filter(Boolean);
  if (fehlt.length) return { doc, umgerechnet: null, hinweis: `In ${cur} belassen: kein EZB-Referenzkurs für ${fehlt.join(", ")} (quant/data/market/fx/ecb, Datenzweig wie die Aktienseite).` };
  const kgv = g.kgvStatus === "CALCULATED" && Number.isFinite(g.kgv) ? g.kgv : null; /* Verhältnis, gleich in jeder Währung, solange Kurs und Gewinn umgerechnet sind */
  const out = JSON.parse(JSON.stringify(doc));
  out.price = { ...price, value: kurs, currency: "EUR", originalCurrency: cur, originalValue: price.value };
  if (rev) {
    const r2 = out.fundamentals.compare.rows.find((r) => r.metric === "revenue");
    r2.then.value = then; r2.now.value = now; r2.unit = "EUR"; /* change.pct bleibt: ein Kurs für beide Jahre */
  }
  out.geschaeftszahlen = { ...g, gewinnTTM: gewinn / 1e6, einheit: "eur_m", kgv };
  return { doc: out, umgerechnet: { von: cur, geschaeftszahlenVon: fundCur, quelle: "EZB-Referenzkurs vom " + price.date + " (zentraler FX-Layer)" } };
}

export function loadEurope(securityId, root = ROOT) {
  if (!/^ref_[A-Z0-9_]+$/.test(securityId)) throw Error("UNGUELTIGE_SECURITY_ID");
  const p = join(root, "discover/data/europe/fundamentals", securityId + ".json");
  if (!existsSync(p)) throw Error("KEINE_GESCHAEFTSZAHLEN:" + securityId);
  const doc = JSON.parse(readFileSync(p, "utf8"));
  const cat = JSON.parse(readFileSync(join(root, "discover/data/europe/catalog.json"), "utf8"));
  const s = (cat.securities || []).find((x) => x.securityId === securityId) || {};
  const l = (s.listings || [])[0] || {};
  const venue = VENUE[l.mic] || l.mic;
  return { doc, meta: { name: eigenname(s.name || doc.name, s.aliases), ticker: l.ticker || doc.ticker, indexes: (s.indexes || []).map((i) => i.index), venue, marketCap: doc.fundamentals?.valuation?.marketCap?.value ?? null } };
}
/* Der Europa-Katalog schreibt manche Namen in Großbuchstaben (ANGLO AMERICAN PLC): im Reel als Eigenname, Kürzel bis drei Buchstaben bleiben. */
export function eigenname(n, aliases = []) {
  const s = String(n || "");
  if (s !== s.toUpperCase()) return s;
  const alias = (aliases || []).find((a) => typeof a === "string" && a !== a.toUpperCase() && !/^[A-Z0-9]+\.[A-Z]+/.test(a));
  if (alias) return alias;
  /* Namen nur aus kurzen Wörtern bleiben (SAP SE, BASF SE); sonst: Füllwörter klein (de, et), Kürzel bis drei Buchstaben und
     Wörter ohne Vokal bleiben groß (SA, LVMH), übrige Wörter groß am Anfang (DEUTSCHE BANK -> Deutsche Bank). */
  if (!s.split(/\s+/).some((w) => w.replace(/[^\p{L}]/gu, "").length >= 5)) return s;
  const KLEIN = new Set(["DE", "DU", "DES", "ET", "LA", "LE", "Y", "DI", "DEL", "VAN", "VON", "OF", "AND", "THE", "FOR", "POUR", "UND"]);
  return s.split(" ").map((w, i) => i > 0 && KLEIN.has(w) ? w.toLowerCase() : w.replace(/[^\p{L}]/gu, "").length <= 3 || !/[AEIOUÄÖÜÉÈ]/.test(w) ? w : w[0] + w.slice(1).toLowerCase()).join(" ");
}
const VENUE = { XETR: "Xetra", XPAR: "Euronext Paris", XAMS: "Euronext Amsterdam", XSWX: "SIX", XMIL: "Borsa Italiana", XMAD: "BME", XBRU: "Euronext Brüssel", XCSE: "Nasdaq Kopenhagen", XWBO: "Wiener Börse", XSTO: "Nasdaq Stockholm", XLON: "London Stock Exchange", XHEL: "Nasdaq Helsinki", XOSL: "Oslo Børs", XLIS: "Euronext Lissabon" };

/** Alle Europa-Titel mit Geschäftszahlen (discover/data/europe/fundamentals): Storyboard je Titel, in Euro, ohne zu schreiben. */
export async function allEurope(root = ROOT) {
  const { fxLayer } = await import("../../../products/screener/producer/build-europe.mjs");
  const fx = fxLayer(root), dir = join(root, "discover/data/europe/fundamentals");
  const cat = JSON.parse(readFileSync(join(root, "discover/data/europe/catalog.json"), "utf8"));
  const bySec = new Map((cat.securities || []).map((x) => [x.securityId, x]));
  const out = [];
  for (const f of readdirSync(dir).filter((x) => /^ref_[A-Z0-9_]+\.json$/.test(x)).sort()) {
    const securityId = f.slice(0, -5), s = bySec.get(securityId) || {}, l = (s.listings || [])[0] || {};
    let doc; try { doc = JSON.parse(readFileSync(join(dir, f), "utf8")); } catch { continue; }
    const meta = { name: eigenname(s.name || doc.name, s.aliases), ticker: l.ticker || doc.ticker, indexes: (s.indexes || []).map((i) => i.index), venue: VENUE[l.mic] || l.mic };
    const eur = inEuro(doc, fx), r = eur.doc.price?.currency && eur.doc.price.currency !== "EUR" ? { ok: false, reason: "NICHT_IN_EURO", fehlt: ["Euro-Umrechnung"] } : buildStoryboard(eur.doc, meta);
    if (r.ok) r.storyboard.waehrung = eur.umgerechnet ? { anzeige: "EUR", ...eur.umgerechnet } : { anzeige: r.data.currency, hinweis: eur.hinweis || null };
    /* Börsenwert in Euro für die Reihenfolge (Kurs × Aktien in der Börsenwährung, umgerechnet wie der Kurs); ohne Euro-Kurs kein Rang. */
    const mc = doc.fundamentals?.valuation?.marketCap?.value ?? null, p0 = doc.price?.value, p1 = eur.doc.price?.value;
    const marketCap = mc === null ? null : eur.doc.price?.currency === "EUR" ? (doc.price?.currency === "EUR" ? mc : p0 > 0 && p1 > 0 ? mc * p1 / p0 : null) : null;
    out.push({ securityId, ticker: meta.ticker, name: meta.name, indexes: meta.indexes, marketCap, result: r, umgerechnet: eur.umgerechnet, hinweis: eur.hinweis || null });
  }
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = Object.fromEntries(process.argv.slice(2).map((a) => { const i = a.indexOf("="); return [a.replace(/^--/, "").slice(0, i < 0 ? undefined : i - 2), i < 0 ? true : a.slice(i + 1)]; }));
  if (!args.out) { console.error("--out=<Ordner> fehlt (das Werkzeug schreibt nie ins Repository)"); process.exit(2); }
  const out = resolve(args.out);
  if (out.startsWith(ROOT + "/discover") || out.startsWith(ROOT + "/quant") || out.startsWith(ROOT + "/social/data")) { console.error("Ausgabe nicht in erzeugte Daten"); process.exit(2); }
  /* EZB-Kurse wie die Aktienseite aus dem Datenzweig (fxReference, products/screener/producer/build-europe.mjs#fetchDataBranch);
     ohne Netz bleibt der Stand im Arbeitsbaum. */
  if ((args["alle-europa"] || args.security) && !process.env.CI && !process.env.VU_FX_OHNE_ABRUF) (await import("../../../products/screener/producer/build-europe.mjs")).fetchDataBranch(ROOT);
  if (args["alle-europa"]) {
    /* Alle Europa-Titel mit Geschäftszahlen: je Titel ein Ordner <out>/<securityId>/ und eine Übersicht <out>/europa.json. */
    const all = await allEurope();
    mkdirSync(out, { recursive: true });
    const rows = all.map((x) => ({ securityId: x.securityId, ticker: x.ticker, name: x.name, ok: x.result.ok, fehlt: x.result.fehlt || [], waehrung: x.result.ok ? x.result.data.currency : null, hinweis: x.hinweis }));
    for (const x of all.filter((y) => y.result.ok)) {
      const d = join(out, x.securityId); mkdirSync(d, { recursive: true });
      writeFileSync(join(d, "data.json"), JSON.stringify(x.result.data, null, 1) + "\n");
      writeFileSync(join(d, "script.txt"), x.result.script);
      writeFileSync(join(d, "caption.txt"), x.result.caption);
      writeFileSync(join(d, "storyboard.json"), JSON.stringify(x.result.storyboard, null, 1) + "\n");
    }
    writeFileSync(join(out, "europa.json"), JSON.stringify({ schema: "stock-reel-europe-batch-1", dryRun: true, titel: rows.length, ok: rows.filter((r) => r.ok).length, rows }, null, 1) + "\n");
    console.log(JSON.stringify({ out, titel: rows.length, ok: rows.filter((r) => r.ok).length, inEuro: rows.filter((r) => r.waehrung === "EUR").length }));
    process.exit(0);
  }
  if (args.security && !existsSync(join(ROOT, "discover/data/europe/fundamentals", String(args.security) + ".json"))) {
    console.error(JSON.stringify({ ok: false, reason: "KEINE_GESCHAEFTSZAHLEN", securityId: String(args.security), hinweis: "Für diese Aktie liegen keine Geschäftszahlen vor; ein Geschäftszahlen-Reel entsteht erst mit Daten." }));
    process.exit(1);
  }
  let { doc, meta } = args.security ? loadEurope(String(args.security)) : { doc: JSON.parse(readFileSync(String(args.doc), "utf8")), meta: {} };
  let eur = null;
  if (args.security) { const { fxLayer } = await import("../../../products/screener/producer/build-europe.mjs"); eur = inEuro(doc, fxLayer(ROOT)); doc = eur.doc; }
  const r = buildStoryboard(doc, meta);
  if (r.ok && eur && !eur.umgerechnet && doc.price?.currency !== "EUR") { console.error(JSON.stringify({ ok: false, reason: "NICHT_IN_EURO", hinweis: eur.hinweis })); process.exit(1); }
  if (r.ok && eur) r.storyboard.waehrung = eur.umgerechnet ? { anzeige: "EUR", ...eur.umgerechnet } : { anzeige: r.data.currency, hinweis: eur.hinweis || null };
  if (!r.ok) { console.error(JSON.stringify(r)); process.exit(1); }
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "data.json"), JSON.stringify(r.data, null, 1) + "\n");
  writeFileSync(join(out, "script.txt"), r.script);
  writeFileSync(join(out, "caption.txt"), r.caption);
  writeFileSync(join(out, "storyboard.json"), JSON.stringify(r.storyboard, null, 1) + "\n");
  writeFileSync(join(out, "words-estimate.json"), JSON.stringify(estimateWords(r.script)) + "\n");
  console.log(JSON.stringify({ out, woerter: r.storyboard.woerter, sekunden: r.storyboard.geschaetzteSprechdauerSekunden, wortwahl: r.storyboard.wortwahl }));
}
