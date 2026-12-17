/* =========================================================================
   VISION UNIVERSE — aktie/unternehmen.js       Unternehmensdaten für die Aktienanalyse

   Owner 13.12.2026: Die Company Intelligence (Meldungen, Termine, Veränderungen, Berichte aus den Originalquellen,
   Erzeuger scripts/company_intelligence/cli.py, Daten /company-intelligence/data/, geladen und geprüft über
   company-intelligence/api/contract.js) lebt nur noch in der Aktienanalyse /aktie/#/<T>/analyse. Dieses Modul macht
   aus einer geprüften Lieferung schlichte Zeilen für die Kapitel „Was gerade passiert“ und „Berichte und Quellen“.
   Nur Darstellung: keine eigene Zahl, nur Auswahl, Reihenfolge und deutsche Beschriftung.
   ========================================================================= */
(function (root) {
  "use strict";

  var SEC_ITEMS = { "1.01": "Wesentliche Vereinbarung", "1.02": "Vereinbarung beendet", "1.03": "Insolvenz / Zwangsverwaltung", "2.01": "Übernahme oder Verkauf", "2.03": "Neue finanzielle Verpflichtung", "2.04": "Änderung finanzieller Verpflichtungen", "2.05": "Umbau / Restrukturierung", "2.06": "Wesentliche Wertminderung", "3.01": "Hinweis zur Börsenzulassung", "3.02": "Ausgabe neuer Aktien", "3.03": "Änderung der Aktionärsrechte", "4.01": "Wechsel des Wirtschaftsprüfers", "4.02": "Hinweis zu früheren Abschlüssen", "5.02": "Vorstand, Aufsichtsrat oder Vergütung" };
  var NEWS_TYPES = { Earnings: "Zahlen", Guidance: "Ausblick", Operations: "Geschäft", Product: "Produkt", Management: "Management", "M&A": "Übernahme", Buyback: "Rückkauf", Dividend: "Dividende", Financing: "Finanzierung", Regulation: "Behörden", Contract: "Auftrag", Partnership: "Partnerschaft", Cybersecurity: "Cybersicherheit", Litigation: "Gericht", Bankruptcy: "Insolvenz", "Investor Day": "Investorentag", Conference: "Konferenz" };
  var METRICS = { revenue: "Umsatz", eps_diluted: "Gewinn je Aktie", gross_margin: "Bruttomarge", operating_margin: "Operative Marge", free_cash_flow: "Freier Cashflow", net_income: "Nettogewinn", revenue_growth: "Umsatzwachstum", total_debt: "Schulden", cash_and_equivalents: "Liquide Mittel" };
  var BASES = { PREVIOUS_QUARTER_YOY_GROWTH: "zum Vorquartal", PREVIOUS_YEAR: "zum Vorjahr", YEAR_AGO_QUARTER: "zum Vorjahresquartal" };
  var MATERIAL = { PRESENTATION: ["Folien", "Präsentation"], FINANCIAL_REPORT: ["Bericht", "Finanzbericht"], WEBCAST: ["Webcast", "Webcast"], REPLAY: ["Video", "Aufzeichnung"], CALL_RECORDING: ["Video", "Aufzeichnung"], COMPANY_TRANSCRIPT: ["Text", "Mitschrift des Ergebnisgesprächs"], PREPARED_REMARKS: ["Text", "Vorbereitete Aussagen des Managements"], SHAREHOLDER_LETTER: ["Brief", "Aktionärsbrief"], MANAGEMENT_COMMENTARY: ["Text", "Kommentar des Managements"], EARNINGS_WEBCAST: ["Webcast", "Ergebnis-Webcast"], EARNINGS_RELEASE: ["Zahlen", "Ergebnismeldung"], SEC_EARNINGS_EXHIBIT: ["Zahlen", "Ergebnismeldung"], SEC_PRIMARY_DOCUMENT: ["SEC", "Originalbericht"] };
  var ANNUAL = ["10-K", "20-F", "40-F"];
  var MONTHS = ["Jan.", "Feb.", "März", "Apr.", "Mai", "Juni", "Juli", "Aug.", "Sept.", "Okt.", "Nov.", "Dez."];

  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function safe(url) { var C = root.VUCompanyIntelligence; return C && C.safeLink ? C.safeLink(url) : null; }
  function dayOf(v) { var s = String(v || ""); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null; }
  /** 2026-10-29 → „29. Okt. 2026“ */
  function day(v) { var d = dayOf(v); return d ? Number(d.slice(8)) + ". " + MONTHS[Number(d.slice(5, 7)) - 1] + " " + d.slice(0, 4) : ""; }
  function period(x) {
    if (!x || !x.fiscalYear) return "";
    return x.fiscalQuarter === "FY" || x.periodType === "FY" ? "Geschäftsjahr " + x.fiscalYear : (x.fiscalQuarter ? x.fiscalQuarter + " " : "") + x.fiscalYear;
  }
  function dateOf(item) { return item.publishedAt || item.publishedDate || item.date || null; }
  function urlOf(item) { return item.canonicalUrl || item.earningsReleaseUrl || item.sourceUrl; }

  /** Meldung → {date, type, title, url, source, lang}. */
  function story(item) {
    var t = item.eventType, title, type;
    if (t === "EARNINGS_PUBLISHED" || t === "PERIODIC_REPORT_PUBLISHED") {
      title = (t === "EARNINGS_PUBLISHED" ? "Geschäftszahlen veröffentlicht" : "Finanzbericht eingereicht") + (period(item) ? " · " + period(item) : "");
      type = "Zahlen";
    } else if (t === "MATERIAL_SEC_EVENT") {
      title = (item.secItems || []).map(function (c) { return SEC_ITEMS[c]; }).filter(Boolean).join(" · ") || "Pflichtmeldung an die SEC";
      type = "SEC-Meldung";
    } else {
      title = item.headline || "Unternehmensmeldung";
      type = (item.categories || []).map(function (k) { return NEWS_TYPES[k]; }).filter(Boolean)[0] || "Meldung";
    }
    var src = t === "MATERIAL_SEC_EVENT" ? "SEC" : (item.provenance && item.provenance[0] && item.provenance[0].sourceName) || item.sourceName || "";
    var url = safe(urlOf(item));
    if (!src && url) { try { src = new URL(url).hostname.replace(/^www\./, ""); } catch (e) { src = ""; } }
    return { eventType: t || "NEWS", date: dayOf(dateOf(item)), type: type, title: title, url: url, source: src, lang: t === "NEWS" ? item.language || "en" : "de" };
  }

  function cancelled(e) { return ["CANCELLED", "CANCELED", "WITHDRAWN", "POSTPONED"].indexOf(e.eventStatus) >= 0 || ["CANCELLED", "CANCELED", "WITHDRAWN"].indexOf(e.status) >= 0; }
  function upcoming(e, now, today) {
    if (cancelled(e)) return false;
    if (e.startsAt) return isFinite(Date.parse(e.startsAt)) && Date.parse(e.startsAt) >= now;
    return (e.dateEnd || e.date || e.dateStart || "") >= today;
  }
  function eventKind(e) {
    return e.eventType === "EARNINGS_CALL" ? "Ergebnisgespräch" : e.eventType === "EARNINGS_SCHEDULED" ? "Quartalszahlen" : e.eventType === "EARNINGS_ESTIMATED" ? "Quartalszahlen (geschätzt)" : /teleconference|conference call/i.test(e.headline || "") ? "Telefonkonferenz" : "Investorenveranstaltung";
  }
  function eventDate(e) {
    if (e.confirmationStatus === "ESTIMATED") {
      var a = dayOf(e.dateStart), b = dayOf(e.dateEnd);
      return a && b && a.slice(0, 7) === b.slice(0, 7) ? Number(a.slice(8)) + ".–" + day(b) : day(a) + " – " + day(b);
    }
    if (e.startsAt) {
      var d = new Date(e.startsAt);
      try { return new Intl.DateTimeFormat("de-DE", { timeZone: "Europe/Berlin", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(d) + " Uhr"; } catch (x) { return day(e.startsAt); }
    }
    return day(e.date);
  }

  /** Zahl mit Einheit der Lieferung (keine Prozentveränderung von Beträgen: Owner 12.12.2026, „−8.201 %“ ergibt keinen Sinn). */
  function value(v, unit) {
    if (!isNum(v)) return "–";
    if (unit === "percent" || unit === "percentage_points") return v.toLocaleString("de-DE", { maximumFractionDigits: 1 }) + " %";
    var a = Math.abs(v), cur = unit === "USD" ? " $" : unit && /\/shares$/.test(unit) ? " " + (unit.split("/")[0] === "USD" ? "$" : unit.split("/")[0]) : unit ? " " + unit : "";
    var t = a >= 1e12 ? [1e12, " Bio."] : a >= 1e9 ? [1e9, " Mrd."] : a >= 1e6 ? [1e6, " Mio."] : [1, ""];
    return (v / t[0]).toLocaleString("de-DE", { maximumFractionDigits: 2 }) + t[1] + cur;
  }
  function direction(c) {
    if (c.metric === "revenue_growth") {
      if (c.current === c.previous) return "unverändert";
      /* Ein schwächerer Rückgang bleibt ein Rückgang; der Wechsel über null wird ausdrücklich benannt. */
      if (c.current < 0 && c.previous < 0) return c.current > c.previous ? "Rückgang schwächer" : "Rückgang stärker";
      if (c.current > 0 && c.previous < 0) return "wieder Wachstum";
      if (c.current < 0 && c.previous > 0) return "jetzt Rückgang";
      if (c.current === 0) return c.previous < 0 ? "kein Rückgang mehr" : "kein Wachstum mehr";
      if (c.previous === 0) return c.current > 0 ? "jetzt Wachstum" : "jetzt Rückgang";
      return c.current > c.previous ? "beschleunigt" : "verlangsamt";
    }
    if (c.metric === "gross_margin" || c.metric === "operating_margin") return c.absolute > 0 ? "ausgeweitet" : c.absolute < 0 ? "verringert" : "unverändert";
    return c.current > c.previous ? "gestiegen" : c.current < c.previous ? "gesunken" : "unverändert";
  }

  function docName(d) {
    var form = d.form || (String(d.label || "").match(/\b(?:10-[KQ]|20-F|40-F)\b/i) || [])[0];
    form = form ? form.toUpperCase() : null;
    var m = MATERIAL[d.type] || ["Doku", "Originalunterlage"];
    var name = d.type === "FINANCIAL_REPORT" && ANNUAL.indexOf(form) >= 0 ? "Jahresbericht" : d.type === "FINANCIAL_REPORT" && form === "10-Q" ? "Quartalsbericht" : m[1];
    var p = period(d);
    return { badge: form || m[0], title: name + (p ? " " + p : "") };
  }

  /**
   * Geprüfte Lieferung (VUCompanyIntelligence.load, state AVAILABLE) → Kapitelzeilen.
   * modules: Freigaben je Teil aus der Auslieferung (rollout.js eligibility); ohne Angabe gilt alles als frei.
   */
  function build(p, options) {
    options = options || {};
    var now = options.now == null ? Date.now() : options.now, today = new Date(now).toISOString().slice(0, 10), mods = options.modules || null;
    function on(k) { return !mods || mods[k] === true; }
    var seen = {}, out = { generatedAt: p.generatedAt || null, name: null, figures: [], figuresPeriod: null, figuresStale: false, profile: null, next: null, news: [], changes: [], docs: [], calls: [] };

    var pr = p.companyProfile;
    if (on("profile") && pr && pr.state === "AVAILABLE" && pr.companyId === p.companyId && pr.language === "de") out.profile = { text: pr.description, website: safe(pr.officialWebsite) };
    if (pr && pr.state === "AVAILABLE" && pr.companyId === p.companyId && pr.companyName) out.name = String(pr.companyName);

    if (on("aktuelles")) {
      var stories = [].concat(p.news || [], (p.materialEvents || []).filter(function (e) { return e.importance === "HIGH" || e.importance === "CRITICAL"; }),
        (p.earnings || []).filter(function (e) { return !e.isAmendment && (e.eventType === "EARNINGS_PUBLISHED" || e.eventType === "PERIODIC_REPORT_PUBLISHED"); }));
      stories = stories.filter(function (e) { var u = safe(urlOf(e)); if ((e.companyId && e.companyId !== p.companyId) || !u || seen[u]) return false; seen[u] = 1; return true; })
        .sort(function (a, b) { return String(dateOf(b) || "").localeCompare(String(dateOf(a) || "")); });
      var cut = new Date(now - 90 * 86400000).toISOString().slice(0, 10);
      out.news = stories.filter(function (e) { var d = dayOf(dateOf(e)); return d && d >= cut && d <= today; }).map(story);
    }

    if (on("nextEvent")) {
      var ev = (p.events || []).filter(function (e) { return upcoming(e, now, today) && (e.confirmationStatus === "CONFIRMED" || e.confirmationStatus === "ESTIMATED"); })
        .sort(function (a, b) { return String(a.startsAt || a.date || a.dateStart || "").localeCompare(String(b.startsAt || b.date || b.dateStart || "")); });
      var conf = ev.filter(function (e) { return e.confirmationStatus === "CONFIRMED"; }), first = conf[0] || ev[0];
      if (first) out.next = { kind: eventKind(first), date: eventDate(first), estimated: first.confirmationStatus === "ESTIMATED", period: period(first), url: safe(first.webcastUrl) || safe(first.sourceUrl) };
    }

    var f = p.latestFinancials;
    if (on("whatChanged") && f && f.state === "AVAILABLE") {
      var order = ["revenue_growth", "gross_margin", "free_cash_flow", "revenue", "net_income", "operating_margin", "eps_diluted", "cash_and_equivalents", "total_debt"];
      out.changes = (f.whatChanged || []).filter(function (c) { return METRICS[c.metric] && BASES[c.comparison] && isNum(c.previous) && isNum(c.current); })
        .sort(function (a, b) { return order.indexOf(a.metric) - order.indexOf(b.metric); }).slice(0, 4)
        .map(function (c) { var u = c.unit === "percentage_points" ? "percent" : c.unit; return { label: METRICS[c.metric], from: value(c.previous, u), to: value(c.current, u), word: direction(c), basis: BASES[c.comparison], up: c.current >= c.previous }; });
      out.period = period(f);
    }

    /* Zuletzt berichtete Zahlen der Lieferung (Freigabe „financials“). Die Aktienanalyse zeigt sie, wo keine SEC-Kennzahlen aus
       Discover vorliegen (Aktien nur aus dem Stamm); vorher zeigte sie die Discover-Anzeige. */
    if (on("financials") && f && f.state === "AVAILABLE" && f.metrics) {
      out.figures = ["revenue", "eps_diluted", "free_cash_flow", "gross_margin", "operating_margin", "net_income", "cash_and_equivalents", "total_debt"]
        .filter(function (k) { var m = f.metrics[k]; return m && m.current && isNum(m.current.value); })
        .map(function (k) { return { label: METRICS[k], value: value(f.metrics[k].current.value, f.metrics[k].current.unit) }; });
      out.figuresPeriod = period(f);
      out.figuresStale = f.stale === true;
    }

    if (on("documents")) {
      var docs = [], dseen = {};
      [].concat.apply([], (p.earningsBundles || []).map(function (b) { return (b.materials || []).map(function (d) { var x = {}; for (var k in d) x[k] = d[k]; if (!x.fiscalYear) { x.fiscalYear = b.fiscalYear; x.fiscalQuarter = b.fiscalQuarter; x.periodType = b.periodType; } return x; }); }))
        .concat(p.materials || [], (p.filings || []).filter(function (x) { return /^(?:10-[KQ]|20-F|40-F)$/.test(x.form || ""); }).map(function (x) { return { url: x.sourceUrl, type: "FINANCIAL_REPORT", form: x.form, filedAt: x.date, fiscalYear: x.fiscalYear, fiscalQuarter: x.fiscalQuarter, periodType: x.periodType }; }))
        .forEach(function (d) {
          var u = safe(d.url);
          if (!u || dseen[u] || d.type === "SEC_FACT_FILING_REFERENCE") return;
          dseen[u] = 1; var n = docName(d);
          docs.push({ badge: n.badge, title: n.title, url: u, date: dayOf(d.filedAt || (d.publicationDateStatus !== "NOT_PROVIDED" ? d.date : null)) });
        });
      docs.sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); });
      /* Je Art höchstens zwei, damit Jahresbericht, Quartalsbericht und Präsentation zusammen sichtbar sind. */
      var per = {};
      out.docs = docs.filter(function (d) { var k = d.title.split(" ")[0]; per[k] = (per[k] || 0) + 1; return per[k] <= 2; }).slice(0, 6);
    }

    if (on("calls")) {
      out.calls = (p.calls || []).filter(function (e) { return !upcoming(e, now, today) && !cancelled(e); })
        .map(function (e) { var u = safe(e.replayUrl) || safe(e.webcastUrl) || safe(e.transcriptUrl); return u ? { title: "Ergebnisgespräch" + (period(e) ? " " + period(e) : ""), url: u, date: dayOf(e.startsAt || e.date) } : null; })
        .filter(Boolean).sort(function (a, b) { return String(b.date || "").localeCompare(String(a.date || "")); }).slice(0, 2);
    }
    return out;
  }

  /** Alle Berichte einer Firma bei der SEC (EDGAR), aus der zehnstelligen CIK. */
  function edgarUrl(cik) { return /^\d{1,10}$/.test(String(cik || "")) ? "https://www.sec.gov/cgi-bin/browse-edgar?action=getcompany&CIK=" + ("0000000000" + cik).slice(-10) + "&type=&dateb=&owner=include&count=40" : null; }

  var api = { build: build, story: story, value: value, direction: direction, docName: docName, day: day, edgarUrl: edgarUrl };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.VUUnternehmen = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
