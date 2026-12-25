/* =========================================================================
   VISION UNIVERSE DISCOVER — fundamental-projection.js

   Die Bausteine, die aus einem Lesemodell der Fundamentals-Engine
   (discover/engines/fundamentals.js#fromBundle) die ausgelieferten Felder
   eines Titels machen: Aktienbasis und Bewertung (valuation), Karten-Hook,
   Bewertung im Vergleich zum Median eines Universums und der
   Fundamentals-Block der Aktienseite. Bis 19.12.2026 standen sie in
   scripts/discover/build-discover-data.mjs; herausgeloest, damit die
   europaeischen Geschaeftszahlen (scripts/firecrawl/europe-fundamentals.mjs)
   dieselbe Logik nutzen statt einer Kopie. Fuer US-Titel unveraendert.
   ========================================================================= */
(function (global) {
  "use strict";
  const isNode = (typeof module !== "undefined" && module.exports);
  const Fundamentals = isNode ? require("./fundamentals.js") : global.VUDiscover.Fundamentals;
  const Unternehmen = isNode ? require("./unternehmen.js") : global.VUDiscover.Unternehmen;
  const Contract = isNode ? require("./contract.js") : global.VUDiscover.Contract;
  const isNum = (x) => typeof x === "number" && Number.isFinite(x);
  const VERSION = "fundamental-projection-1.1.0";

/* AKTIENBASIS DER BEWERTUNG

   Marktkapitalisierung, KUV und FCF-Rendite verbinden den US-Kurs mit einer
   SEC-Aktienzahl, das KGV den Kurs mit einem Gewinn je Aktie. Beides ist nur
   richtig, wenn Aktienzahl und Waehrung zu dem Papier passen, das an der
   US-Boerse gehandelt wird. Gemessen am 29.09.2026 war das nicht immer so:

     Chewy        100 Aktien (SEC-Reihe "ausstehend" endet vor dem Boersengang
                  2019) -> 1 827 $ Marktkapitalisierung
     Hinge Health ausstehende Aktien 0 -> keine Marktkapitalisierung, obwohl die
                  verwaesserte Aktienzahl (54,6 Mio., 2025) vorliegt
     TSMC         25,9 Mrd. Stammaktien in Taiwan x ADR-Kurs (1 ADR = 5 Aktien),
                  Zahlen in TWD -> 11,7 Bio. $ und ein KGV aus TWD-Gewinnen
     LATAM        ADR = 2 000 Aktien -> 30 Bio. $, KGV 21 175
     Tempus AI    verwaesserte Aktienzahl in Tausend gemeldet -> 15 Mio. $

   Deshalb: (1) die AKTUELLSTE belegte Aktienzahl, nicht blind die erste
   Reihe; veraltete Reihen (mehr als 400 Tage vor dem letzten Geschaeftsjahr)
   gelten nicht. (2) Zurueckhalten statt falsch zeigen, wenn die Aktienbasis
   nicht zum Papier passt - mit Grund in marketCapReason:
     NON_USD_REPORTING        Berichtswaehrung nicht USD
     FOREIGN_FILER            keine Quartalszahlen (typisch 20-F) und US-Tages-
                              umsatz unter 0,1 % der rechnerischen Kapitalisierung
     IMPLAUSIBLE_SHARE_BASIS  Tagesumsatz unter 0,002 % oder ueber 100 % der
                              Kapitalisierung, oder mehr als 7 Bio. $
   Das ADR-Verhaeltnis selbst liegt in keiner Quelle dieses Repositorys vor;
   es wird nicht geraten. */
const SHARE_BASIS = { staleDays: 400, minTurnover: 2e-5, foreignMinTurnover: 1e-3, maxTurnover: 1, maxMarketCap: 7e12 };
/* (3) Splits (Owner 24.11.2026, CrowdStrike): Die Jahreszahl stammt oft von VOR einem Split, der Kurs ist von danach
   (CRWD: 250,6 Mio. Aktien zum 31.01.2026, Split 4:1 am 02.07.2026 -> Boersenwert 52 statt 209 Mrd. $). Deshalb zaehlt
   auch die ausstehende Aktienzahl aus dem juengsten Quartalsbericht, und nur EINDEUTIGE Splits (glattes Verhaeltnis
   wie 2:1, 25:1 oder 1:10) nach dem Stichtag der Aktienzahl werden eingerechnet. Faktoren des Anbieters fuer
   Abspaltungen (HON 0,9535, FDX 1,241, CMCSA 1,067) aendern die Aktienzahl nicht und bleiben aussen vor. */
function glatterSplit(f) {
  if (!isNum(f) || f <= 0 || f === 1) return false;
  const r = f >= 1 ? f : 1 / f;
  return r >= 1.99 && Math.abs(r - Math.round(r)) < 0.002;
}
function splitsNach(splits, stichtag) {
  let faktor = 1;
  for (const [tag, f] of Array.isArray(splits) ? splits : []) if (String(tag) > String(stichtag) && glatterSplit(f)) faktor *= f;
  return faktor;
}
/* Liegt nach dem Stichtag der Jahreszahl ein eindeutiger Split, gilt die ausstehende Aktienzahl aus einem Quartalsbericht
   NACH dem Split - aber nur, wenn sie das Split-Verhaeltnis bestaetigt (+-15 %). Sonst bleibt alles wie bisher: Faktoren
   ohne Folgebericht (EMBJ, Split im November) oder Aenderungen des ADR-Verhaeltnisses (AZN) werden nicht geraten.
   Gemessen 24.11.2026 (Vorher/Nachher im PR): CRWD 52 -> 214 Mrd. $, APH 95 -> 191, BKNG 4,6 -> 108, CVNA 15 -> 76. */
function splitBestaetigt(model, gemeldet, splits) {
  const relevant = (Array.isArray(splits) ? splits : []).filter(([tag, f]) => String(tag) > String(gemeldet.end) && glatterSplit(f));
  if (!relevant.length) return null;
  const letzter = relevant.map(([tag]) => String(tag)).sort().pop();
  const faktor = relevant.reduce((x, [, f]) => x * f, 1);
  const quartale = (model.quarterly && model.quarterly.shares_outstanding) || [];
  const q = quartale.filter((r) => r && isNum(r.v) && r.v > 0 && r.end && String(r.end) >= letzter).pop();
  if (!q) {
    /* 25.12.2026 (Alight 1:20, Marqeta 1:4): kein Deckblattwert, aber der juengste Quartalsbericht nach dem Split ergibt
       aus Gewinn und Gewinn je Aktie dieselbe Aktienzahl (+-25 %). */
    const n = aktienAusQuartal(model);
    if (!n || String(n.end) < letzter || Math.abs(n.v / (gemeldet.v * faktor) - 1) > EPS_CHECK.splitTolerance) return null;
    return Object.assign({}, gemeldet, { v: gemeldet.v * faktor, splitFaktor: faktor, splitTag: letzter });
  }
  const erwartet = gemeldet.v * faktor;
  if (Math.abs(q.v / erwartet - 1) > 0.15) return null;
  return Object.assign({}, q, { splitFaktor: faktor, splitTag: letzter });
}
/* Schutz gegen Teilzahlen (Audit 09.12.2026): Bei mehreren Aktienklassen nennt das 10-Q-Deckblatt oft nur die
   boersennotierte Klasse (Mobileye: 252 Mio. Klasse A von 813 Mio.). Liegt die Quartalszahl unter 60 % der juengsten
   verwaesserten Jahreszahl (umgerechnet um eindeutige Splits dazwischen), zaehlt sie nicht. Kapitalerhoehungen nach
   oben bleiben erlaubt. */
const SHARE_PARTIAL_FLOOR = 0.6;
/* GEWINN JE AKTIE DER LETZTEN ZWOELF MONATE (25.12.2026)

   Das TTM-EPS der SEC-Konsumschicht ist die Summe von vier Quartalswerten. Liegt ein Aktiensplit im Fenster, stehen
   darin zwei Aktienbasen nebeneinander, und das vierte Quartal (Jahreswert minus neun Monate) wird unsinnig:
     Booking  165,57 $ (Jahr 2025, vor dem Split 25:1) minus 4,86 $ (neun Monate, nach dem Split) = 160,71 $ -> KGV 0,9
     Alight   -5,87 $ minus -81,82 $ = +75,95 $ -> KGV 0,15 trotz einer Milliarde Verlust
     Amphenol 0,72 und 1,37 $ (vor dem Split) neben 0,79 $ (danach) -> KGV 15,7 statt 32
   Behoben wird es hier und nicht in der SEC-Pipeline, weil die Split-Faktoren (ADR-002, corporateActions.splits) erst hier
   vorliegen. Pruefgroesse je Quartal ist die Aktienzahl, die Gewinn / Gewinn je Aktie ergibt; Massstab ist das juengste
   Quartal. Passt ein Quartal nicht, gilt der Reihe nach:
     1. ein eindeutiger Split zwischen Quartalsende und juengstem Quartal erklaert es -> EPS durch den Faktor
     2. der Quartalsgewinn war falsch zerlegt, das EPS passt zum Jahr (TSCO, HRB, FCX) -> EPS bleibt
     3. der Quartalsgewinn ist durch das Jahr bestaetigt -> EPS = Quartalsgewinn / Aktien des juengsten Quartals
     4. sonst: EPS nicht verwendbar, KGV zurueckgehalten (EPS_BASIS_UNCLEAR)
   Emittenten mit mehreren Gattungen (IBKR, TKO, SYM) bleiben unveraendert: ihre Quartale passen untereinander.
   Rueckgabe { status: "OK" | "ADJUSTED" | "UNCLEAR", v, steps } oder null (kein TTM-EPS oder zu wenige Quartale). */
const EPS_CHECK = { tolerance: 1.6, splitTolerance: 0.25, minEps: 0.05, annualTolerance: 0.02 };
function passt(ni, eps, ref) {
  if (!isNum(ni) || !isNum(eps)) return false;
  /* EPS wird auf Cent gemeldet: der Vergleich laeuft mit einem Cent Spielraum. */
  const soll = ni / ref, frei = 0.0101;
  if (Math.abs(soll - eps) <= frei) return true;
  const x = eps / soll;
  return x > 0 && x <= EPS_CHECK.tolerance && x >= 1 / EPS_CHECK.tolerance;
}
/* EPS x Aktien des Jahres taugt nur als Zeuge, wenn es selbst in der Naehe des Jahresgewinns liegt (NRC meldete 50 statt 0,50 $). */
function passtJahr(ni, x) { return isNum(ni) && ni !== 0 && x / ni > 1 / 3 && x / ni < 3; }
/* Aktienzahl, die der juengste Quartalsbericht selbst ergibt (Gewinn / Gewinn je Aktie). */
function aktienAusQuartal(model) {
  const e = ((model.quarterly && model.quarterly.eps_diluted) || []).slice(-1)[0];
  if (!e || !isNum(e.v) || Math.abs(e.v) < 0.1) return null;
  const n = ((model.quarterly && model.quarterly.net_income) || []).find((x) => x.end === e.end);
  return n && isNum(n.v) && n.v / e.v > 0 ? { v: n.v / e.v, end: e.end } : null;
}
function epsTtm(model, splits) {
  const t = model.ttm && model.ttm.eps_diluted, qe = (model.quarterly && model.quarterly.eps_diluted) || [], qn = (model.quarterly && model.quarterly.net_income) || [];
  if (!t || !isNum(t.v) || qe.length < 4) return null;
  const niOf = (end) => { const r = qn.find((x) => x.end === end); return r && isNum(r.v) ? r.v : null; };
  const q = qe.slice(-4).map((r) => ({ end: r.end, fy: r.fy, eps: r.v, ni: niOf(r.end) }));
  if (q[3].end !== t.end || q.some((r) => r.ni === null || !isNum(r.eps))) return null;
  /* Massstab, der Reihe nach: aktuelle Aktienzahl (wenn seit dem juengsten Quartal kein Split lag), juengstes Quartal,
     mittleres Quartal. Vorzugsdividenden (Boeing) verzerren ein einzelnes Quartal; mehrere Gattungen (IBKR) die Aktienzahl. */
  const end = q[3].end, spaeter = splitsZwischen(splits, end, null);
  const s = currentShares(model, splits), jetzt = s ? (splitBestaetigt(model, s, splits) || s).v : null;
  const ausEps = q.filter((r) => Math.abs(r.eps) >= EPS_CHECK.minEps && r.ni / r.eps > 0).map((r) => r.ni / r.eps);
  const massstab = [];
  if (jetzt !== null && spaeter === 1) massstab.push(jetzt);
  if (ausEps.length) massstab.push(ausEps[ausEps.length - 1]);
  /* Das mittlere Quartal nur ohne Split im Fenster, sonst waere der alte Massstab wieder moeglich. */
  if (ausEps.length && splitsZwischen(splits, q[0].end, end) === 1) massstab.push(ausEps.slice().sort((x, y) => x - y)[Math.floor(ausEps.length / 2)]);
  if (!massstab.length) return null;
  /* Vorzugsdividenden (REITs, Gray, Boeing): der Gewinn je Aktie liegt je Quartal um einen etwa gleichen Betrag unter
     Gewinn / Aktien. Das ist richtig gemeldet und kein Fehler. */
  if (jetzt !== null && spaeter === 1 && splitsZwischen(splits, q[0].end, end) === 1) {
    const d = q.map((r) => r.ni / jetzt - r.eps), mittel = d.reduce((x, y) => x + y, 0) / 4;
    if (Math.min(...d) > 0 && Math.max(...d) - Math.min(...d) <= 0.5 * mittel + 0.03) return { status: "OK", v: t.v, ref: jetzt, steps: [] };
  }
  const laeufe = massstab.map((ref) => epsMitMassstab(model, splits, q, t.v, ref, end));
  const best = laeufe.find((r) => r.status === "OK") || laeufe.find((r) => r.status === "ADJUSTED") || laeufe[0];
  if (best.status === "UNCLEAR" || spaeter === 1) return best;
  /* Split nach dem juengsten Quartal: der Kurs ist schon umgestellt, der Bericht nicht. Nur wenn die aktuelle Aktienzahl es bestaetigt. */
  if (jetzt !== null && Math.abs(jetzt / (best.ref * spaeter) - 1) <= EPS_CHECK.splitTolerance)
    return { status: "ADJUSTED", v: best.v / spaeter, ref: best.ref * spaeter, steps: best.steps.concat([{ end, rule: "SPLIT", factor: spaeter }]) };
  if (jetzt !== null && Math.abs(jetzt / best.ref - 1) <= EPS_CHECK.splitTolerance) return best;
  return { status: "UNCLEAR", v: null, ref: best.ref, steps: best.steps };
}
function epsMitMassstab(model, splits, q, eps, ref, refEnd) {
  const annual = (m, fy) => { const r = ((model.annual && model.annual[m]) || []).find((x) => x.fy === fy); return r && isNum(r.v) ? r.v : null; };
  const qn = model.quarterly.net_income || [], niSum = q.reduce((x, r) => x + r.ni, 0), steps = [];
  /* Summe und Gewinn der zwoelf Monate passen schon zueinander: nichts zu tun. */
  if (Math.abs(eps) >= EPS_CHECK.minEps && passt(niSum, eps, ref)) return { status: "OK", v: eps, ref, steps };
  let unclear = false, sum = 0;
  q.forEach((r) => {
    if (passt(r.ni, r.eps, ref)) { sum += r.eps; return; }
    const f = splitsZwischen(splits, r.end, refEnd);
    if (f !== 1 && passt(r.ni, r.eps / f, ref) && Math.abs((r.ni / (r.eps / f)) / ref - 1) <= EPS_CHECK.splitTolerance) { sum += r.eps / f; steps.push({ end: r.end, rule: "SPLIT", factor: f }); return; }
    const jahr = qn.filter((x) => x.fy === r.fy && isNum(x.v)), rest = jahr.filter((x) => x.end !== r.end).reduce((x, y) => x + y.v, 0);
    const voll = jahr.length === 4, aNi = annual("net_income", r.fy), aEps = annual("eps_diluted", r.fy), aSh = annual("diluted_weighted_average_shares", r.fy);
    const zeugen = !voll ? [] : [aNi === null ? null : aNi - rest, aEps === null || aSh === null || !passtJahr(aNi, aEps * aSh) ? null : aEps * aSh - rest];
    if (zeugen.some((n) => n !== null && passt(n, r.eps, ref))) { sum += r.eps; steps.push({ end: r.end, rule: "EPS_CONFIRMED" }); return; }
    if (voll && aNi !== null && Math.abs(aNi - rest - r.ni) <= EPS_CHECK.annualTolerance * Math.max(Math.abs(aNi), Math.abs(r.ni))) { sum += r.ni / ref; steps.push({ end: r.end, rule: "NET_INCOME" }); return; }
    unclear = true;
  });
  if (unclear) return { status: "UNCLEAR", v: null, ref, steps };
  const geaendert = steps.some((x) => x.rule !== "EPS_CONFIRMED");
  /* Gegenprobe: die reparierte Summe muss zum Gewinn der zwoelf Monate passen (IonQ bleibt sonst unklar). */
  if (geaendert && !passt(niSum, sum, ref)) return { status: "UNCLEAR", v: null, ref, steps };
  return geaendert ? { status: "ADJUSTED", v: sum, ref, steps } : { status: "OK", v: eps, ref, steps };
}
function splitsZwischen(splits, von, bis) {
  let f = 1;
  for (const [tag, x] of Array.isArray(splits) ? splits : []) if (String(tag) > String(von) && (bis === null || String(tag) <= String(bis)) && glatterSplit(x)) f *= x;
  return f;
}
/* Das Lesemodell mit geprueftem TTM-EPS. Ohne Befund kommt dasselbe Objekt zurueck. */
function mitGeprueftemEps(model, splits) {
  const p = model && model.ttm ? epsTtm(model, splits) : null;
  if (!p || p.status === "OK") return model;
  const ttm = Object.assign({}, model.ttm);
  if (p.status === "ADJUSTED") ttm.eps_diluted = Object.assign({}, ttm.eps_diluted, { v: p.v, derived: true });
  else delete ttm.eps_diluted;
  return Object.assign({}, model, { ttm, epsCheck: { status: p.status, reported: model.ttm.eps_diluted.v, steps: p.steps } });
}

function quartalsAktien(model, splits) {
  const rows = model.quarterly && model.quarterly.shares_outstanding;
  const q = rows && rows.length ? rows[rows.length - 1] : null;
  if (!q || !isNum(q.v) || q.v <= 0 || !q.end) return null;
  const dil = model.annual.diluted_weighted_average_shares;
  const ref = dil && dil.length ? dil[dil.length - 1] : null;
  if (ref && isNum(ref.v) && ref.v > 0 && ref.end) {
    const faktor = (Array.isArray(splits) ? splits : [])
      .filter(([tag, f]) => String(tag) > String(ref.end) && String(tag) <= String(q.end) && glatterSplit(f))
      .reduce((x, [, f]) => x * f, 1);
    if (q.v < SHARE_PARTIAL_FLOOR * ref.v * faktor) {
      /* Ausser der Bericht bestaetigt die kleinere Zahl selbst (Honeywell nach der Zusammenlegung 2026: 317 Mio. laut
         Deckblatt und laut Gewinn je Aktie, 643 Mio. im letzten Jahresbericht). Mobileye bleibt draussen. */
      const n = aktienAusQuartal(model);
      if (!n || Math.abs((Date.parse(n.end) - Date.parse(q.end)) / 864e5) > 45 || Math.abs(n.v / q.v - 1) > 0.15) return null;
    }
  }
  return q;
}
function currentShares(model, splits) {
  const pick = (rows) => (rows && rows.length ? rows[rows.length - 1] : null);
  /* Audit 09.12.2026: auch die ausstehende Aktienzahl aus dem juengsten Quartalsbericht (Deckblatt 10-Q) zaehlt; bei
     gleichem Stichtag gewinnt sie (Reihenfolge, stabile Sortierung). Vorher nur die Jahreszahl: 36 von 56 geprueften
     Titeln hatten einen veralteten Boersenwert (HBAN nach der Veritex-Uebernahme 1,57 statt 2,02 Mrd. Aktien). */
  const cands = [quartalsAktien(model, splits), pick(model.annual.shares_outstanding), pick(model.annual.diluted_weighted_average_shares)]
    .filter((r) => r && isNum(r.v) && r.v > 0 && r.end);
  if (!cands.length) return null;
  cands.sort((a, b) => String(b.end).localeCompare(String(a.end)));
  const best = cands[0];
  const years = model.years || [];
  const fyEnd = (model.annual.revenue && model.annual.revenue.length ? model.annual.revenue[model.annual.revenue.length - 1].end : null)
             || (years.length ? String(years[years.length - 1]) + "-12-31" : null);
  if (fyEnd && (Date.parse(fyEnd) - Date.parse(best.end)) / 864e5 > SHARE_BASIS.staleDays) return null;
  return best;
}
/* opts (Europa, 19.12.2026): priceCurrency - Waehrung des Kurses (Standard USD); ein Bericht in anderer Waehrung wird
   zurueckgehalten (USD: NON_USD_REPORTING wie bisher, sonst REPORTING_CURRENCY_MISMATCH). foreignCheck - die
   Auslandsemittenten-Regel (FOREIGN_FILER, ADR-Verhaeltnis unbekannt) gilt nur fuer US-Zweitnotierungen; fuer eine
   Heimatnotierung (Xetra-Kurs zu Konzernzahlen) ist sie aus (false). */
function shareBasis(model, preis, avgDollarVolume, splits, opts) {
  const o = opts || {};
  const priceCurrency = o.priceCurrency || "USD";
  const currency = model.units && (model.units.revenue || model.units.net_income || model.units.stockholders_equity || model.units.total_assets) || null;
  /* Heimatnotierung (foreignCheck false, Europa 20.12.2026): die gemeldeten Aktien SIND die gehandelten Aktien, der
     Boersenwert (Kurs x Aktien) braucht die Berichtswaehrung nicht. AstraZeneca und HSBC berichten in USD und notieren
     in London: Boersenwert in GBP, Kennzahlen gegen Gewinn und Umsatz nur mit einem belegten Wechselkurs (valuationOf).
     Eine US-Zweitnotierung (ADR, Verhaeltnis unbekannt) bleibt zurueckgehalten wie bisher. */
  const fremd = !!(currency && currency !== priceCurrency);
  if (fremd && o.foreignCheck !== false) return { ok: false, reason: ({ USD: "NON_USD_REPORTING" })[priceCurrency] || "REPORTING_CURRENCY_MISMATCH", currency };
  const gemeldet = currentShares(model, splits);
  if (!gemeldet) return { ok: false, reason: "NO_CURRENT_SHARE_COUNT" };
  const aktien = splitBestaetigt(model, gemeldet, splits) || gemeldet;
  const mcap = preis * aktien.v;
  const turnover = isNum(avgDollarVolume) && mcap > 0 ? avgDollarVolume / mcap : null;
  const foreign = o.foreignCheck !== false && !(model.coverage && model.coverage.ttmThrough);
  if (foreign && (turnover === null || turnover < SHARE_BASIS.foreignMinTurnover)) return { ok: false, reason: "FOREIGN_FILER", aktien };
  if (mcap > SHARE_BASIS.maxMarketCap || (turnover !== null && (turnover < SHARE_BASIS.minTurnover || turnover > SHARE_BASIS.maxTurnover)))
    return { ok: false, reason: "IMPLAUSIBLE_SHARE_BASIS", aktien };
  return { ok: true, aktien, currency: fremd ? priceCurrency : (currency || priceCurrency), reportingCurrency: fremd ? currency : null };
}

function peAusKompakt(model, g) {
  const t = g.epsBasis === "TTM" && model.ttm && model.ttm.eps_diluted ? model.ttm.eps_diluted : null, basis = t ? "TTM" : g.basis;
  return { value: g.kgv, basis, eps: g.gewinnJeAktie, period: t ? { von: null, bis: t.end || null, durch: t.through || null } : g.zeitraum, calculation: "Kurs / Gewinn je Aktie (" + basis + ")" };
}
const FX_MIN_PE = 3;
function valuationOf(model, g, preis, avgDollarVolume, splits, opts) {
  const out = { available: false, basis: g.basis || null };
  if (!isNum(preis) || preis <= 0) { out.reason = "NO_PRICE"; return out; }
  const M = 1e6;
  const basis = shareBasis(model, preis, avgDollarVolume, splits, opts);

  if (!basis.ok) {
    out.marketCapReason = basis.reason;
    out.peReason = basis.reason === "NO_CURRENT_SHARE_COUNT" ? g.kgvStatus : basis.reason;
    if (basis.reason === "NO_CURRENT_SHARE_COUNT" && g.kgvStatus === "CALCULATED" && isNum(g.kgv)) { delete out.peReason; out.pe = peAusKompakt(model, g); }
    out.available = !!out.pe;
    out.price = preis;
    return out;
  }
  const aktien = basis.aktien;
  out.marketCap = { value: preis * aktien.v, shares: aktien.v, sharesFy: aktien.fy, sharesEnd: aktien.end };
  /* Waehrung des Boersenwerts = Waehrung des Kurses (nur wenn der Aufrufer sie nennt; US-Dateien bleiben byte-gleich). */
  if (opts && opts.priceCurrency) out.marketCap.currency = basis.currency;
  if (aktien.splitFaktor) { out.marketCap.splitFaktor = aktien.splitFaktor; out.marketCap.splitTag = aktien.splitTag; }
  /* Berichtswaehrung ungleich Kurswaehrung (Heimatnotierung): Gewinn, Umsatz und Cashflow werden mit EINEM belegten Kurs
     des Bewertungstags in die Kurswaehrung umgerechnet (opts.fx: { rate, from, to, date, source }). Ohne ihn: nur der
     Boersenwert, die Kennzahlen bleiben mit Grund zurueckgehalten - nie Pfund gegen Dollar geteilt. */
  let k = 1;
  if (basis.reportingCurrency) {
    const fx = opts && opts.fx;
    if (fx && isNum(fx.rate) && fx.rate > 0 && fx.from === basis.reportingCurrency && fx.to === basis.currency) {
      k = fx.rate;
      out.fx = { from: fx.from, to: fx.to, rate: fx.rate, date: fx.date || null, source: fx.source || null };
    } else {
      out.marketCapOnly = true;
      out.peReason = out.psReason = "REPORTING_CURRENCY_MISMATCH";
      out.available = true;
      out.price = preis;
      return out;
    }
  }
  const fxNote = k !== 1 ? ", " + basis.reportingCurrency + " in " + basis.currency + " zum Kurs vom " + (out.fx.date || "Bewertungstag") : "";
  if (isNum(g.umsatzTTM) && g.umsatzTTM > 0) out.ps = { value: (preis * aktien.v) / (g.umsatzTTM * M * k), basis: g.basis, period: g.zeitraum, calculation: "Kurs x Aktien / Umsatz (" + g.basis + fxNote + ")" };
  const fcf = (model.ttm.free_cash_flow && isNum(model.ttm.free_cash_flow.v)) ? { v: model.ttm.free_cash_flow.v, basis: "TTM", through: model.ttm.free_cash_flow.through }
            : (model.annual.free_cash_flow && model.annual.free_cash_flow.length) ? Object.assign({ basis: "FY" }, model.annual.free_cash_flow[model.annual.free_cash_flow.length - 1]) : null;
  if (fcf) out.fcfYield = { value: fcf.v * k / (preis * aktien.v), basis: fcf.basis, through: fcf.through || null, fy: fcf.fy || null, calculation: "Free Cashflow (" + fcf.basis + fxNote + ") / (Kurs x Aktien)" };
  /* Mit Wechselkurs, oder wenn der Kompaktblock nur wegen der Notierungseinheit zurueckhielt (GBX gegen GBP, Reindex
     einer Datei von vor dem 20.12.2026): KGV aus dem Gewinn je Aktie. */
  if (k !== 1 || (g.kgvStatus === "REPORTING_CURRENCY_MISMATCH" && !basis.reportingCurrency && opts && opts.priceCurrency)) {
    const eps = isNum(g.gewinnJeAktie) ? g.gewinnJeAktie * k : null;
    if (isNum(eps) && eps > 0) out.pe = { value: preis / eps, basis: g.basis, eps, period: g.zeitraum, calculation: "Kurs / Gewinn je Aktie (" + g.basis + fxNote + ")" };
    else out.peReason = "SOURCE_MISSING";
    /* Aktienbasis eines Berichts in Fremdwaehrung pruefen (BP, 20.12.2026): Fiscal fuehrt Aktienzahl und Gewinn je Aktie
       mancher 20-F-Filer je ADS (1 ADS = 6 Aktien), der Kurs ist der je Aktie - Boersenwert ein Sechstel, KGV 2. Ein KGV
       unter FX_MIN_PE ist bei einer Heimatnotierung ein Zeichen fuer diese Verwechslung: zurueckhalten statt falsch zeigen. */
    if (basis.reportingCurrency && out.pe && out.pe.value < FX_MIN_PE) {
      return { available: false, basis: g.basis || null, marketCapReason: "IMPLAUSIBLE_SHARE_BASIS", peReason: "IMPLAUSIBLE_SHARE_BASIS", price: preis };
    }
  } else if (g.kgvStatus === "CALCULATED" && isNum(g.kgv)) out.pe = peAusKompakt(model, g);
  else out.peReason = g.kgvStatus;
  out.available = !!(out.pe || out.ps || out.fcfYield || (opts && opts.priceCurrency && out.marketCap));
  out.price = preis;
  return out;
}

/* Der Einstieg in die Geschichte: EIN belegter Satz, EINE Zahl. */
function fundamentalHook(model, sig) {
  const story = Fundamentals.story(model);
  const bevorzugt = ["revenue_doubled", "profit_faster", "turned_profitable", "margin_up", "shares_down", "revenue_up", "fcf_up"];
  for (const id of bevorzugt) {
    const s = (story.statements || []).find((x) => x.id === id);
    if (s) return { id: s.id, text: s.text, metric: s.evidence.metric, from: s.evidence.periodStart.fy, to: s.evidence.periodEnd.fy,
                    valueStart: s.evidence.valueStart, valueEnd: s.evidence.valueEnd, source: s.evidence.source, asOf: s.evidence.asOf };
  }
  if (sig.revenueGrowth3y && isNum(sig.revenueGrowth3y.value)) {
    const g = sig.revenueGrowth3y;
    return { id: "revenue_cagr_3y", text: "Umsatz " + (g.value >= 0 ? "+" : "") + Math.round(g.value * 100) + " % pro Jahr über drei Jahre",
             metric: "revenue", from: g.evidence.periodStart.fy, to: g.evidence.periodEnd.fy, valueStart: g.evidence.valueStart, valueEnd: g.evidence.valueEnd,
             source: g.evidence.source, asOf: g.evidence.asOf };
  }
  return null;
}


/* Bewertung im Vergleich: der Median eines Universums als Massstab. Die US-Seiten vergleichen mit dem US-Universum
   ("der breite Markt"), die europaeischen mit dem Median der europaeischen Titel mit Geschaeftszahlen
   (wording EUROPE). */
const WORDING = {
  US: { hoch: "Deutlich höher bewertet als der breite Markt", niedrig: "Günstiger bewertet als der breite Markt", mittel: "Im Bereich des breiten Markts" },
  EUROPE: { hoch: "Deutlich höher bewertet als der europäische Markt", niedrig: "Günstiger bewertet als der europäische Markt", mittel: "Im Bereich des europäischen Markts" }
};
const CONTEXT_RULE = "deutlich höher: KGV > 1,5 × Median; günstiger: KGV < 0,67 × Median; sonst im Bereich des Markts";
function valuationContext(pesIn, pssIn) {
  const pes = pesIn.filter((x) => isNum(x) && x > 0 && x < 500).sort((a, b) => a - b);
  const pss = pssIn.filter((x) => isNum(x) && x > 0 && x < 500).sort((a, b) => a - b);
  const median = (arr) => arr.length ? arr[Math.floor(arr.length / 2)] : null;
  return { peMedian: median(pes), psMedian: median(pss), peCount: pes.length, psCount: pss.length, rule: CONTEXT_RULE };
}
function applyRelative(b, context, wording) {
  if (!b || !b.available) return b;
  const w = WORDING[wording || "US"];
  const pm = context && context.peMedian;
  if (b.pe && isNum(pm) && pm > 0) {
    const x = b.pe.value / pm;
    b.relative = { peVsMedian: x, peMedian: pm, universeCount: context.peCount,
                   label: b.pe.value <= 0 ? "Kein Gewinn" : x > 1.5 ? w.hoch : x < 0.67 ? w.niedrig : w.mittel,
                   stufe: b.pe.value <= 0 ? "negativ" : x > 1.5 ? "hoch" : x < 0.67 ? "niedrig" : "mittel" };
  } else if (b.peReason) {
    b.relative = { label: null, stufe: null, reason: b.peReason };
  }
  return b;
}

/* Kennzahlen, Signale, Bewertung und Hook eines Titels - die Reihenfolge von build-discover-data.mjs#attachFundamentals.
   o: sector, price, priceStatus, finanz, avgDollarVolume, splits, priceCurrency, foreignCheck, quelle.
   Rueckgabe roh (ungerundet); der Aufrufer rundet mit Contract.shippedNumber. */
function aktienBasis(model, preis, avgDollarVolume, splits) {
  const b = isNum(preis) && preis > 0 ? shareBasis(model, preis, isNum(avgDollarVolume) ? avgDollarVolume : null, splits || []) : { ok: false, reason: "NO_PRICE" };
  const out = b.ok ? { v: b.aktien.v } : { v: null, reason: b.reason };
  const e = model.epsCheck ? model.epsCheck.status : (epsTtm(model, splits) || {}).status;
  if (e) out.epsStatus = e;
  /* Geschaeftsjahr von vor einem Split: nur umrechnen, wenn die aktuelle Aktienzahl den Faktor bestaetigt. */
  const last = (m) => { const r = (model.annual[m] || []).slice(-1)[0]; return r && isNum(r.v) ? r : null; };
  const fe = last("eps_diluted"), fn = last("net_income");
  if (b.ok && fe && fn && fe.end === fn.end && fe.v !== 0) {
    const f = splitsZwischen(splits, fe.end, null), n = fn.v / fe.v;
    if (f !== 1 && n > 0 && Math.abs(b.aktien.v / (n * f) - 1) <= EPS_CHECK.splitTolerance) out.fyEpsFaktor = 1 / f;
  }
  return out;
}
function project(model, o) {
  o = o || {};
  if (!o.priceCurrency) model = mitGeprueftemEps(model, o.splits);
  const fopts = { sector: o.sector || null };
  const stale = Fundamentals.staleness(model);
  if (stale.stale) {
    return { stale, omitted: { all: { reason: stale.reason, detail: "Jüngstes Geschäftsjahr " + stale.fiscalYear + " (Ende " + stale.end + "), " + stale.ageYears + " Jahre alt" } } };
  }
  const sig = Fundamentals.signals(model, fopts);
  const v = (x) => (x && isNum(x.value)) ? x.value : null;
  const revRows = model.annual.revenue || [];
  const m = {};
  m.f_revenue = revRows.length ? revRows[revRows.length - 1].v : null;
  m.f_revenueGrowth3y = v(sig.revenueGrowth3y);
  m.f_revenueGrowth10y = v(sig.revenueGrowth10y);
  m.f_netMargin = v(sig.netMargin);
  m.f_fcfMargin = v(sig.fcfMargin);
  m.f_earningsAcceleration = v(sig.earningsAcceleration);
  m.f_marginExpansion3y = v(sig.marginExpansion3y);
  const latest = Fundamentals.latest(model, fopts);
  m.f_roe = latest.derived && isNum(latest.derived.roe) ? latest.derived.roe : null;
  const uo = { preis: o.price, preisStatus: o.priceStatus, veraltet: stale, finanz: !!o.finanz };
  if (o.priceCurrency) uo.preisWaehrung = o.priceCurrency;
  if (o.priceDate) uo.preisDatum = o.priceDate;
  if (o.quelle) uo.quelle = o.quelle;
  /* US-Titel: Gewinn je Aktie und Dividendenrendite mit der geprueften Aktienbasis (Europa: core/europe-fundamentals.js). */
  if (!o.priceCurrency) uo.aktienBasis = aktienBasis(model, o.price, o.avgDollarVolume, o.splits);
  const g = Unternehmen.ausConsumerBundle(model, uo);
  m.f_revenueGrowthTTM = isNum(g.umsatzWachstum) ? g.umsatzWachstum : null;
  /* Bewertung: Kurs x Aktien gegen Umsatz/FCF, Kurs gegen Gewinn je Aktie.
     Basis (TTM oder FY) steht dran; nichts wird gemischt. */
  const preis = o.price;
  const bewertung = valuationOf(model, g, preis, isNum(o.avgDollarVolume) ? o.avgDollarVolume : null, o.splits || [],
    { priceCurrency: o.priceCurrency, foreignCheck: o.foreignCheck, fx: o.fx || null });
  m.f_pe = bewertung.pe ? bewertung.pe.value : null;
  m.f_ps = bewertung.ps ? bewertung.ps.value : null;
  m.f_fcfYield = bewertung.fcfYield ? bewertung.fcfYield.value : null;
  return { stale: null, sig, omitted: sig.omitted && Object.keys(sig.omitted).length ? sig.omitted : null, metrics: m,
           valuation: bewertung, kompakt: g,
           signals: { compounder: !!(sig.compounder && sig.compounder.value === true), turnaround: !!(sig.turnaround && sig.turnaround.value === true),
                      netCash: !!(sig.netCash && sig.netCash.value === true) } };
}

/* Der Fundamentals-Block der Aktienseite (ohne den Fall "kein Modell"). */
function detail(model, o) {
  const compare = Fundamentals.compare(model);
  const journey = Fundamentals.journey(model);
  const story = Fundamentals.story(model);
  const health = Fundamentals.health(model);
  const latest = Fundamentals.latest(model);
  const pvf = o.priceRange ? Fundamentals.priceVsFundamentals(model, o.priceRange.start, o.priceRange.end) : { available: false };
  return {
    available: true, version: Fundamentals.VERSION, source: model.source, asOf: model.asOf, cik: model.cik,
    capabilities: o.capabilities,
    fiscalYears: model.years, latestFiscalYear: model.years[model.years.length - 1] || null,
    ttmThrough: (model.coverage && model.coverage.ttmThrough) || null,
    units: model.units,
    compare, journey, story, health, latest,
    valuation: Object.assign({ context: o.context || null }, o.valuation || { available: false }),
    priceVsFundamentals: pvf
  };
}

  const api = { VERSION, SHARE_BASIS, glatterSplit, splitsNach, splitBestaetigt, quartalsAktien, epsTtm, mitGeprueftemEps, aktienBasis, EPS_CHECK, currentShares, shareBasis, valuationOf,
                fundamentalHook, WORDING, valuationContext, applyRelative, project, detail };
  if (isNode) module.exports = api;
  else {
    global.VUDiscover = global.VUDiscover || {};
    global.VUDiscover.FundamentalProjection = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
