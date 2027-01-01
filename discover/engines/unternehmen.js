/* =========================================================================
   VISION UNIVERSE DISCOVER — unternehmen.js

   WAS MACHT DIE FIRMA, NICHT NUR DIE AKTIE?

   Ebene 2 beantwortet eine Frage, die Ebene 1 gar nicht stellt: nicht "wie
   läuft der Kurs", sondern "wie läuft das Unternehmen". Dafür braucht es
   Umsatz, Gewinn, Bewertung - und genau dort wird es in diesem Repository
   ehrlich schwierig.

   DIE DATENLAGE, UNGESCHÖNT

   Für die 498 realen Titel liefert der Anbieter Kurse, sonst nichts. Es
   gibt keine Fundamentaldaten, keine Analystenschätzungen und keine
   Bewertungskennzahlen - für 493 von ihnen nicht einmal den Kurs selbst.
   Was es gibt, sind SEC-Einreichungen für fünf Titel (die Golden Five);
   dort stehen Umsatz, Gewinn und Aktienzahl quartalsweise und
   nachvollziehbar.

   Daraus folgt die einzige Bauweise, die nicht lügt: Dieses Modul rechnet,
   was vorliegt, und sagt sonst, dass nichts vorliegt. Es gibt keinen
   Platzhalter, keine Schätzung, keinen Branchendurchschnitt als Ersatz
   und keine "typischen" Werte. Eine Seite, die für 493 Titel eine
   Wachstumsrate erfindet, wäre in einem Investmentprodukt der teuerste
   Fehler von allen - sie sähe aus wie Research.

   WAS HIER GERECHNET WIRD

   - Zwölfmonatswerte (TTM) aus den vier jüngsten Quartalen
   - Wachstum gegen die vier Quartale davor
   - Marge aus Gewinn und Umsatz
   - Kurs-Gewinn-Verhältnis, WO der Kurs ausgeliefert werden darf

   Die Definitionen folgen quant/engines/factors.js: dieselbe Kennzahl
   darf nicht zweimal verschieden heissen.
   ========================================================================= */
(function (global) {
  "use strict";

  var isNode = (typeof module !== "undefined" && module.exports);
  var ENGINE_VERSION = "discover-unternehmen-1.0.0";

  /* Warum eine Kennzahl fehlt, ist eine Auskunft - kein leeres Feld. */
  var STATUS = {
    CALCULATED: "CALCULATED",
    SOURCE_MISSING: "SOURCE_MISSING",
    WITHHELD_REDISTRIBUTION: "WITHHELD_REDISTRIBUTION",
    INSUFFICIENT_HISTORY: "INSUFFICIENT_HISTORY",
    /* Gewinne und Dividenden in einer anderen Waehrung als der US-Kurs:
       ein Verhaeltnis daraus waere eine Zahl ohne Bedeutung. */
    NON_USD_REPORTING: "NON_USD_REPORTING",
    /* Neu an der Boerse: nur Quartale, kein Geschaeftsjahr, keine zwoelf Monate */
    QUARTER_ONLY: "QUARTER_ONLY",
    /* Juengstes Geschaeftsjahr aelter als zwei Jahre (Fundamentals.staleness): keine Auskunft ueber heute.
       Audit 08.12.2026: MS zeigte FY2014 als Zahlen mit KGV zum heutigen Kurs, WFC FY2019 (308 Titel). */
    STALE_FUNDAMENTALS: "STALE_FUNDAMENTALS",
    /* Europa (20.12.2026): Ausschuettungen eines Geschaeftsjahrs, nach dessen Ende schon die naechste Saison vorbei ist
       (dividendePeriodeVeraltet). Die Rendite steht dann nur noch als dividendenRenditeVeraltet mit Zeitraum da. */
    DIVIDEND_PERIOD_STALE: "DIVIDEND_PERIOD_STALE"
  };

  /* Dividendenrendite Europa (20.12.2026, MBG.DE 11,7 %): "gezahlte Dividende" der Kapitalflussrechnung im Geschaeftsjahr
     N sind die Ausschuettungen WAEHREND N - bei Jahreszahlern die Dividende fuer N-1 (Hauptsaison April bis Juni). Die
     Rendite traegt deshalb ihren Zeitraum (dividendenZeitraum: GJ oder zwoelf Monate). Liegt der Kurstag mehr als 180 Tage
     nach dem Ende dieses Geschaeftsjahrs, ist die naechste Saison vorbei und noch nicht in den Daten: die Zahl ist eine
     Ausschuettung alt (Mercedes: 4,30 EUR aus dem Fruehjahr 2025 gegen den Kurs von Dezember 2026). Dann Status
     DIVIDEND_PERIOD_STALE, dividendenRendite null (Verbraucher ohne Statuspruefung, etwa Vorsorge, sehen nichts), und
     die Aktienseite zeigt den Wert als dividendenRenditeVeraltet ausdruecklich als veraltet. Zwoelfmonats-Dividenden aus
     Quartalen (Abbildung 1.2.0) veralten so nicht. */
  var DIVIDENDE_SAISON_TAGE = 180;
  function dividendePeriodeVeraltet(fyEnde, preisDatum) {
    var a = Date.parse(fyEnde), c = Date.parse(preisDatum);
    if (isNaN(a) || isNaN(c)) return false;
    return (c - a) / 864e5 > DIVIDENDE_SAISON_TAGE;
  }
  /* Zeitraum an eine berechnete Rendite schreiben und Veraltetes umsetzen (Abruf und Reindex). */
  function dividendeVerorten(g, dz, preisDatum) {
    if (!g || g.dividendenRenditeStatus !== STATUS.CALCULATED || !dz) return g;
    g.dividendenZeitraum = dz;
    if (dz.art === "GJ" && dividendePeriodeVeraltet(dz.bis, preisDatum)) {
      g.dividendenRenditeVeraltet = g.dividendenRendite;
      g.dividendenRendite = null;
      g.dividendenRenditeStatus = STATUS.DIVIDEND_PERIOD_STALE;
    }
    return g;
  }

  function isNum(v) { return typeof v === "number" && Number.isFinite(v); }
  function round(v, n) {
    if (!isNum(v)) return null;
    var f = Math.pow(10, n === undefined ? 4 : n);
    return Math.round(v * f) / f;
  }

  /**
   * Zwölf Monate aus Quartalen.
   *
   * Summiert wird über die vier jüngsten abgeschlossenen Quartale, und
   * zwar über `periodEnd` sortiert - nicht über das Einreichungsdatum. Ein
   * nachgereichtes Quartal darf die Reihenfolge nicht verschieben.
   *
   * @param {Array} fakten  SEC-Fakten eines Titels (metricId, periodEnd, value)
   * @param {string} metrik
   * @param {number} [versatz] 0 = jüngste vier, 4 = die vier davor
   */
  function zwoelfMonate(fakten, metrik, versatz) {
    versatz = versatz || 0;
    var reihe = fakten
      .filter(function (f) { return f.metricId === metrik && isNum(f.value); })
      .sort(function (a, b) { return a.periodEnd < b.periodEnd ? 1 : -1; });

    /* Ein Quartal kann mehrfach vorkommen (Original und Restatement). Die
       jüngste Fassung je periodEnd gewinnt - das ist dieselbe Regel wie
       in der Faktorenengine. */
    var proPeriode = [];
    var gesehen = Object.create(null);
    for (var i = 0; i < reihe.length; i++) {
      if (gesehen[reihe[i].periodEnd]) continue;
      gesehen[reihe[i].periodEnd] = true;
      proPeriode.push(reihe[i]);
    }

    var fenster = proPeriode.slice(versatz, versatz + 4);
    if (fenster.length < 4) return null;
    var summe = 0;
    for (var j = 0; j < fenster.length; j++) summe += fenster[j].value;
    return { wert: summe, von: fenster[3].periodEnd, bis: fenster[0].periodEnd };
  }

  /** Der jüngste Einzelwert einer Kennzahl (z. B. Aktienzahl). */
  function letzterWert(fakten, metrik) {
    var reihe = fakten
      .filter(function (f) { return f.metricId === metrik && isNum(f.value); })
      .sort(function (a, b) { return a.periodEnd < b.periodEnd ? 1 : -1; });
    return reihe.length ? reihe[0].value : null;
  }

  function wachstum(jetzt, vorher) {
    if (!isNum(jetzt) || !isNum(vorher) || vorher === 0) return null;
    /* Von einem Verlust auf einen Gewinn ist kein Prozentwert, sondern
       eine Wende - eine Wachstumsrate waere hier eine Zahl ohne Sinn. */
    if (vorher < 0) return null;
    return jetzt / vorher - 1;
  }

  /**
   * Aus SEC-Fakten wird ein Unternehmensbild.
   *
   * @param {Array} fakten   canonical facts eines Titels
   * @param {object} [opt]   { preis, preisStatus, waehrung }
   */
  function ausSecFakten(fakten, opt) {
    opt = opt || {};
    if (!fakten || !fakten.length) {
      return leer(STATUS.SOURCE_MISSING, "Für diesen Titel liegen keine Geschäftszahlen vor.");
    }

    var umsatz = zwoelfMonate(fakten, "revenue", 0);
    var umsatzVor = zwoelfMonate(fakten, "revenue", 4);
    var gewinn = zwoelfMonate(fakten, "netIncome", 0);
    var gewinnVor = zwoelfMonate(fakten, "netIncome", 4);
    var aktien = letzterWert(fakten, "sharesOutstanding");

    if (!umsatz || !gewinn) {
      return leer(STATUS.INSUFFICIENT_HISTORY,
        "Es liegen weniger als vier abgeschlossene Quartale vor.");
    }

    /* Kurs-Gewinn-Verhaeltnis nur dort, wo der Kurs auch gezeigt werden
       darf. Sonst waere die Kennzahl eine Ruecktuer zum Kursniveau: aus
       KGV und Gewinn je Aktie liesse sich der Kurs zurueckrechnen. */
    var gewinnJeAktie = (isNum(aktien) && aktien > 0) ? gewinn.wert / aktien : null;
    var kgv = null, kgvStatus = STATUS.SOURCE_MISSING;
    if (!isNum(opt.preis)) {
      kgvStatus = opt.preisStatus === STATUS.WITHHELD_REDISTRIBUTION
        ? STATUS.WITHHELD_REDISTRIBUTION : STATUS.SOURCE_MISSING;
    } else if (!isNum(gewinnJeAktie) || gewinnJeAktie <= 0) {
      kgvStatus = STATUS.SOURCE_MISSING;
    } else {
      kgv = opt.preis / gewinnJeAktie;
      kgvStatus = STATUS.CALCULATED;
    }

    return {
      engineVersion: ENGINE_VERSION,
      quelle: "SEC_CANONICAL",
      status: STATUS.CALCULATED,
      zeitraum: { von: umsatz.von, bis: umsatz.bis },
      umsatzTTM: round(umsatz.wert, 2),
      gewinnTTM: round(gewinn.wert, 2),
      einheit: "usd_m",
      umsatzWachstum: round(wachstum(umsatz.wert, umsatzVor && umsatzVor.wert), 4),
      gewinnWachstum: round(wachstum(gewinn.wert, gewinnVor && gewinnVor.wert), 4),
      marge: round(umsatz.wert > 0 ? gewinn.wert / umsatz.wert : null, 4),
      gewinnJeAktie: round(gewinnJeAktie, 4),
      kgv: round(kgv, 2),
      kgvStatus: kgvStatus,
      dividendenRendite: null,
      dividendenRenditeStatus: STATUS.SOURCE_MISSING,
      message: null
    };
  }

  /**
   * Dasselbe Bild aus dem kompakten Consumer-Bundle der SEC-Pipeline
   * (discover/engines/fundamentals.js, fromBundle). Zwoelfmonatswerte
   * kommen aus der TTM-Schicht des Bundles (vier juengste Standalone-
   * Quartale, benannt "durch FYxxxxQn"); das Wachstum vergleicht mit den
   * vier Quartalen davor, wenn acht vorliegen - sonst Geschaeftsjahr gegen
   * Vorjahr, und die Basis steht dran. Annual und TTM werden nie gemischt.
   *
   * @param {object} model  Fundamentals.fromBundle(bundle)
   * @param {object} [opt]  { preis, preisStatus }
   */
  /* Waehrung einer Bundle-Einheit ("USD/shares" -> "USD"), sonst null. */
  function waehrungVon(einheit) {
    return einheit ? String(einheit).split("/")[0].toUpperCase() : null;
  }
  /* Die Waehrung, in der das Unternehmen Gewinn und Umsatz meldet. Nicht
     die der EPS-Einheit: die ist bei manchen Filern falsch getaggt (VRNS
     "AFN/shares" bei Gewinn und Umsatz in USD; SBS, VIPS, KB "USD/shares"
     bei Gewinn in BRL, CNY, KRW). */
  function berichtswaehrung(model) {
    var u = (model && model.units) || {};
    return waehrungVon(u.net_income) || waehrungVon(u.revenue);
  }
  /* Ein Verhaeltnis zum Dollarkurs nur, wenn Gewinn je Aktie, Gewinn und
     Umsatz alle in USD stehen - jede Abweichung haelt es zurueck. */
  function nurDollar(model, preisWaehrung) {
    var u = (model && model.units) || {}, soll = preisWaehrung || "USD";
    return [u.eps_diluted, u.net_income, u.revenue].every(function (e) { var w = waehrungVon(e); return w === null || w === soll; });
  }

  /* Nur Quartale: jüngstes Quartal mit Umsatz und Ergebnis, dazu das gleiche Quartal des Vorjahres, wenn es vorliegt. */
  function ausQuartal(q, ttm) {
    if (ttm && ttm.revenue && ttm.net_income) return null; /* Zwölfmonatswerte gehen vor, siehe unten */
    var r = (q.revenue || []).slice(), n = (q.net_income || []).slice();
    if (!r.length || !n.length) return null;
    var lr = r[r.length - 1], ln = null;
    for (var i = 0; i < n.length; i++) if (n[i].end === lr.end) ln = n[i];
    if (!ln || !isNum(lr.v) || !isNum(ln.v)) return null;
    function vorjahr(reihe) {
      for (var j = 0; j < reihe.length; j++) if (reihe[j].fp === lr.fp && reihe[j].fy === lr.fy - 1) return reihe[j];
      return null;
    }
    var rv = vorjahr(r), nv = vorjahr(n);
    return {
      engineVersion: ENGINE_VERSION,
      quelle: "SEC_CONSUMER",
      status: STATUS.QUARTER_ONLY,
      basis: "Q",
      quartal: { fy: lr.fy, fp: lr.fp, end: lr.end },
      zeitraum: { von: null, bis: lr.end, durch: null },
      umsatzTTM: null,
      gewinnTTM: null,
      umsatzQuartal: round(lr.v / 1e6, 2),
      gewinnQuartal: round(ln.v / 1e6, 2),
      einheit: "usd_m",
      umsatzWachstum: null,
      gewinnWachstum: null,
      umsatzWachstumQuartal: rv ? round(wachstum(lr.v, rv.v), 4) : null,
      gewinnWachstumQuartal: nv ? round(wachstum(ln.v, nv.v), 4) : null,
      marge: null,
      gewinnJeAktie: null,
      kgv: null,
      kgvStatus: STATUS.SOURCE_MISSING,
      dividendenRendite: null,
      dividendenRenditeStatus: STATUS.SOURCE_MISSING,
      asOf: null,
      message: "Neu an der Börse: Es liegen nur Quartalszahlen vor, noch kein Geschäftsjahr und keine zwölf Monate. Vision Universe zeigt das jüngste Quartal als Quartal."
    };
  }

  /* KGV, das nachweislich nicht stimmen kann (25.12.2026): positiver Gewinn je Aktie bei Verlust, ein Gewinn je Aktie unter
     einem halben Cent (Rundungsrest), oder ohne Quartalspruefung mehr als das Dreifache neben Boersenwert / Gewinn. */
  var KGV_ABWEICHUNG = 3, MIN_EPS = 0.005, MAX_DIVIDENDENRENDITE = 0.5;
  function kgvUnmoeglich(gewinn, eps, aktien, epsStatus) {
    if ((isNum(gewinn) && gewinn <= 0) || eps < MIN_EPS) return true;
    if (!isNum(gewinn) || epsStatus === "OK" || epsStatus === "ADJUSTED" || !isNum(aktien)) return false;
    var x = eps / (gewinn / aktien);
    return x > KGV_ABWEICHUNG || x < 1 / KGV_ABWEICHUNG;
  }
  function ausConsumerBundle(model, opt) {
    opt = opt || {};
    if (!model) {
      return leer(STATUS.SOURCE_MISSING, "Für diesen Titel liegen keine Geschäftszahlen vor.");
    }
    var M = 1e6;
    var ttm = model.ttm || {};
    var q = model.quarterly || {};
    var a = model.annual || {};
    if (!model.years || !model.years.length) {
      /* Neu an der Boerse: weder ein Geschaeftsjahr noch zwoelf Monate. Das jüngste Quartal wird als Quartal gezeigt,
         nie als Zwölfmonatswert (Steuerung 18.11.2026, SpaceX). */
      return ausQuartal(q, ttm) || leer(STATUS.SOURCE_MISSING, "Für diesen Titel liegen keine Geschäftszahlen vor.");
    }
    function jahr(metrik, fy) {
      var reihe = a[metrik] || [];
      for (var i = 0; i < reihe.length; i++) if (reihe[i].fy === fy) return reihe[i];
      return null;
    }
    function summe(reihe, von, bis) { /* Indizes [von, bis) in einer aufsteigenden Quartalsreihe */
      var s = 0; for (var i = von; i < bis; i++) s += reihe[i].v; return s;
    }
    var latestFy = model.years[model.years.length - 1];
    var basis, zeitraum, umsatz, gewinn, umsatzVor, gewinnVor;
    if (ttm.revenue && ttm.net_income && isNum(ttm.revenue.v) && isNum(ttm.net_income.v)) {
      basis = "TTM";
      umsatz = ttm.revenue.v; gewinn = ttm.net_income.v;
      zeitraum = { von: null, bis: ttm.revenue.end, durch: ttm.revenue.through || null };
      var qr = q.revenue || [], qn = q.net_income || [];
      if (qr.length >= 8 && qn.length >= 8) {
        umsatzVor = summe(qr, qr.length - 8, qr.length - 4);
        gewinnVor = summe(qn, qn.length - 8, qn.length - 4);
        zeitraum.von = qr[qr.length - 5].end;   /* Ende des Quartals vor dem TTM-Fenster */
      } else {
        /* Ohne acht Quartale gibt es kein TTM-Wachstum. Ein Vergleich TTM
           gegen ein Geschaeftsjahr waere eine Vermischung - also keiner. */
        umsatzVor = null; gewinnVor = null;
      }
    } else {
      var r = jahr("revenue", latestFy), n = jahr("net_income", latestFy);
      if (!r || !n) return leer(STATUS.INSUFFICIENT_HISTORY, "Es liegen keine vollständigen Jahreszahlen vor.");
      basis = "FY";
      umsatz = r.v; gewinn = n.v;
      zeitraum = { von: null, bis: r.end, fy: latestFy };
      if (opt.veraltet && opt.veraltet.stale) {
        return leer(STATUS.STALE_FUNDAMENTALS, "Die jüngsten Jahreszahlen stammen aus dem Geschäftsjahr " + latestFy +
          " (Ende " + r.end + "). Vision Universe zeigt sie nicht als aktuelle Geschäftszahlen.");
      }
      var rv = jahr("revenue", latestFy - 1), nv = jahr("net_income", latestFy - 1);
      umsatzVor = rv ? rv.v : null; gewinnVor = nv ? nv.v : null;
    }
    var aktienReihe = a.shares_outstanding && a.shares_outstanding.length ? a.shares_outstanding
                    : (a.diluted_weighted_average_shares || []);
    var aktien = aktienReihe.length ? aktienReihe[aktienReihe.length - 1].v : null;
    /* Gepruefte Aktienbasis des Aufrufers (fundamental-projection.js#aktienBasis, 25.12.2026): opt.aktienBasis = { v } oder
       { reason }. Vorher rechnete diese Stelle mit der juengsten gemeldeten Zahl, auch wenn sie von 2019 stammte (Warner
       Music: 1 060 Aktien, Gewinn je Aktie 699 056 $), in Tausend gemeldet war (Dillard's, Hub Group) oder von vor einem
       Split (Booking). Ohne Angabe bleibt alles beim Alten. */
    var geprueft = opt.aktienBasis || null;
    if (geprueft) aktien = isNum(geprueft.v) && geprueft.v > 0 ? geprueft.v : null;
    var ttmEps = ttm.eps_diluted && isNum(ttm.eps_diluted.v) ? ttm.eps_diluted.v : null, fyEps = jahr("eps_diluted", latestFy);
    /* Rechnet der Block mit dem Geschaeftsjahr (kein TTM-Umsatz: JPM, NEE), das EPS aber mit zwoelf Monaten, steht das in
       epsBasis; vorher trug das KGV die falsche Zeitangabe. */
    var epsBasis = ttmEps !== null ? "TTM" : basis;
    var gewinnJeAktie = ttmEps !== null ? ttmEps
                      : (basis === "FY" && fyEps) ? fyEps.v * (geprueft && isNum(geprueft.fyEpsFaktor) ? geprueft.fyEpsFaktor : 1)
                      : (isNum(aktien) && aktien > 0 ? gewinn / aktien : null);
    /* Der Kurs ist ein US-Dollar-Kurs. Meldet das Unternehmen in einer
       anderen Waehrung (20-F-Filer: ASML in EUR, ABEV in BRL), teilte das
       KGV Dollar durch Euro oder Real - ASML stand am 13.10.2026 mit KGV
       70,83 da, AKO-A mit 0,08. Dieselbe Regel wie die Bewertung im Build
       (build-discover-data.mjs, shareBasis: NON_USD_REPORTING): zurueckhalten,
       nicht umrechnen - ADR-Verhaeltnis und Wechselkurs der Periode liegen
       hier nicht vor. */
    /* Europa (19.12.2026): opt.preisWaehrung nennt die Waehrung des Kurses (Xetra: EUR). Dann gilt dieselbe Regel
       gegen diese Waehrung; ohne Angabe bleibt alles beim Dollar. */
    var preisWaehrung = opt.preisWaehrung || "USD";
    /* Grund der Zurueckhaltung: beim Dollarkurs wie bisher NON_USD_REPORTING, sonst REPORTING_CURRENCY_MISMATCH. */
    var fremdGrund = ({ USD: STATUS.NON_USD_REPORTING })[preisWaehrung] || "REPORTING_CURRENCY_MISMATCH";
    var waehrung = berichtswaehrung(model);
    var fremd = !nurDollar(model, preisWaehrung);
    var kgv = null, kgvStatus = STATUS.SOURCE_MISSING;
    if (!isNum(opt.preis)) {
      kgvStatus = opt.preisStatus === STATUS.WITHHELD_REDISTRIBUTION ? STATUS.WITHHELD_REDISTRIBUTION : STATUS.SOURCE_MISSING;
    } else if (fremd) {
      kgvStatus = fremdGrund;
    } else if (geprueft && geprueft.epsStatus === "UNCLEAR" && ttmEps === null && basis === "TTM") {
      kgvStatus = "EPS_BASIS_UNCLEAR"; gewinnJeAktie = null;
    } else if (!isNum(gewinnJeAktie) || gewinnJeAktie <= 0) {
      kgvStatus = STATUS.SOURCE_MISSING;
    } else if (geprueft && kgvUnmoeglich(epsBasis === basis ? gewinn : ttm.net_income && isNum(ttm.net_income.v) ? ttm.net_income.v : null, gewinnJeAktie, aktien, epsBasis === "TTM" ? geprueft.epsStatus : null)) {
      kgvStatus = "EPS_BASIS_UNCLEAR"; gewinnJeAktie = null;
    } else { kgv = opt.preis / gewinnJeAktie; kgvStatus = STATUS.CALCULATED; }
    /* Dividendenrendite: gezahlte Dividende (FY) zu Marktwert (Kurs x Aktien).
       Dieselbe Waehrungsregel wie beim KGV. */
    var divRow = jahr("dividends_paid", latestFy);
    var divRendite = null, divStatus = STATUS.SOURCE_MISSING;
    /* Europa: Zwoelfmonats-Dividenden aus Quartalen gehen vor; sonst Geschaeftsjahr mit Zeitraum (dividendeVerorten). */
    var divZeitraum = divRow ? { art: "GJ", fy: latestFy, bis: divRow.end } : null;
    if (opt.preisWaehrung && basis === "TTM" && ttm.dividends_paid && isNum(ttm.dividends_paid.v)) {
      divRow = ttm.dividends_paid; divZeitraum = { art: "TTM", bis: ttm.dividends_paid.end };
    }
    if (divRow && fremd) {
      divStatus = fremdGrund;
    } else if (divRow && geprueft && aktien === null) {
      divStatus = geprueft.reason || "NO_CURRENT_SHARE_COUNT";
    } else if (divRow && isNum(opt.preis) && isNum(aktien) && aktien > 0 && opt.preis > 0) {
      divRendite = Math.abs(divRow.v) / (opt.preis * aktien); divStatus = STATUS.CALCULATED;
      if (geprueft && divRendite > MAX_DIVIDENDENRENDITE) { divRendite = null; divStatus = "IMPLAUSIBLE_YIELD"; }
    }
    var ergebnis = {
      engineVersion: ENGINE_VERSION,
      quelle: opt.quelle || "SEC_CONSUMER",
      status: STATUS.CALCULATED,
      basis: basis,
      zeitraum: zeitraum,
      umsatzTTM: round(umsatz / M, 2),
      gewinnTTM: round(gewinn / M, 2),
      einheit: preisWaehrung.toLowerCase() + "_m",
      umsatzWachstum: round(wachstum(umsatz, umsatzVor), 4),
      gewinnWachstum: round(wachstum(gewinn, gewinnVor), 4),
      marge: round(umsatz > 0 ? gewinn / umsatz : null, 4),
      gewinnJeAktie: round(gewinnJeAktie, 4),
      kgv: round(kgv, 2),
      kgvStatus: kgvStatus,
      dividendenRendite: round(divRendite, 4),
      dividendenRenditeStatus: divStatus,
      asOf: model.asOf || null,
      message: null
    };
    /* Gewinn ueber Umsatz (Audit 08.12.2026, 107 Titel). Bei Finanzfirmen (opt.finanz: SIC 6000-6499, 6700-6797)
       liefert das SEC-Konzept "Revenues" oft nur einen Teil der Ertraege (BKU: 25 Mio. Umsatz bei 274 Mio. Gewinn,
       Marge 1 107 %): Umsatz, Umsatzwachstum und Marge tragen keine Auskunft. Sonst ist meist ein Einmalertrag der
       Grund (BYND Umschuldung, AD Verkauf an T-Mobile): der Umsatz stimmt, nur eine Marge ueber 100 % sagt nichts
       ueber das Geschaeft. Ein negativer Umsatz ist immer unplausibel. Gewinn und KGV bleiben. */
    if (geprueft && epsBasis !== basis && kgv !== null) ergebnis.epsBasis = epsBasis;
    if (umsatz < 0 || (umsatz > 0 && gewinn > umsatz && opt.finanz)) {
      ergebnis.umsatzTTM = null; ergebnis.umsatzWachstum = null; ergebnis.marge = null;
      ergebnis.umsatzStatus = "IMPLAUSIBLE_REVENUE";
    } else if (umsatz > 0 && gewinn > umsatz) {
      ergebnis.marge = null;
      ergebnis.margeStatus = "PROFIT_ABOVE_REVENUE";
    }
    /* Nur wo sie den Grund traegt: Titel mit US-Berichten bleiben Byte fuer
       Byte, wie sie waren. */
    if (fremd && waehrung && waehrung !== preisWaehrung) ergebnis.berichtswaehrung = waehrung;
    /* Europa (20.12.2026): die Berichtswaehrung steht immer dran, auch wenn sie der Kurswaehrung gleicht. Sonst las die
       Aktienseite (discover/ui/detail.js, "sonst Euro") Lonza-Zahlen in CHF als Euro. US (ohne opt.preisWaehrung): unveraendert. */
    else if (opt.preisWaehrung && waehrung) ergebnis.berichtswaehrung = waehrung;
    if (opt.preisWaehrung) dividendeVerorten(ergebnis, divZeitraum, opt.preisDatum);
    return ergebnis;
  }

  function leer(status, message) {
    return {
      engineVersion: ENGINE_VERSION, quelle: null, status: status,
      zeitraum: null, umsatzTTM: null, gewinnTTM: null, einheit: null,
      umsatzWachstum: null, gewinnWachstum: null, marge: null,
      gewinnJeAktie: null, kgv: null, kgvStatus: status,
      dividendenRendite: null, dividendenRenditeStatus: status,
      message: message
    };
  }

  var api = {
    ENGINE_VERSION: ENGINE_VERSION, STATUS: STATUS,
    ausSecFakten: ausSecFakten, ausConsumerBundle: ausConsumerBundle, leer: leer, berichtswaehrung: berichtswaehrung,
    zwoelfMonate: zwoelfMonate, wachstum: wachstum,
    dividendePeriodeVeraltet: dividendePeriodeVeraltet, dividendeVerorten: dividendeVerorten
  };

  if (isNode) module.exports = api;
  else {
    global.VUDiscover = global.VUDiscover || {};
    global.VUDiscover.Unternehmen = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
