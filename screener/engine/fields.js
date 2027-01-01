/* =========================================================================
   VISION UNIVERSE SCREENER — engine/fields.js

   DIE FILTERBIBLIOTHEK

   Jedes Kriterium ist genau einmal definiert. Oberflaeche, Suche,
   Query-Validierung, Why-Match, Tabellen-Spalten und Server-Adapter lesen
   dieselbe Definition.

   Einheiten der Rohwerte (so steht es auch im Universums-Artefakt):
     pct    Verhaeltnis (0.25 = 25 %)       usd   US-Dollar
     x      Vielfaches (KGV 18,2)            pp    Prozentpunkte (95,7)
     num    reine Zahl                        score 0-100
     count  Stueck                            year  Kalenderjahr

   available:false heisst: Es gibt fuer dieses Kriterium noch keine reale
   Datenquelle. Es steht sichtbar in der Bibliothek (Pro), ist aber nicht
   waehlbar - es wird nie simuliert.
   ========================================================================= */
(function (global) {
  'use strict';

  var GROUPS = [
    { id: 'company', label: 'Unternehmen', icon: 'building' },
    { id: 'size', label: 'Größe & Markt', icon: 'size' },
    { id: 'growth', label: 'Wachstum', icon: 'growth' },
    { id: 'quality', label: 'Qualität', icon: 'quality' },
    { id: 'balance', label: 'Bilanz', icon: 'balance', pro: true },
    { id: 'dividend', label: 'Dividende & Rückkäufe', icon: 'dividend' },
    { id: 'valuation', label: 'Bewertung', icon: 'valuation' },
    { id: 'momentum', label: 'Momentum', icon: 'momentum' },
    { id: 'technical', label: 'Technik', icon: 'technical' },
    { id: 'technicalWorld', label: 'Aus dem Technical-Screener', icon: 'technical' },
    { id: 'analysts', label: 'Analysten & Estimates', icon: 'analysts', pro: true },
    { id: 'vu', label: 'Vision Universe', icon: 'vu', pro: true }
  ];

  var NO_ESTIMATES = 'Für Analystenschätzungen ist noch keine lizenzierte Datenquelle angebunden.';
  var NO_SOURCE = 'Für diese Kennzahl liegt in Vision Universe noch keine belastbare Datenquelle vor.';
  var WITHHELD = 'Den Quant Score zeigen die Aktienseite in Quant und die Quant-Rangliste. Im Screener ist er noch kein Filter; einzelne Faktoren sind filterbar.';
  var NO_METHOD = 'Für diesen Score gibt es noch keine veröffentlichte Methodik. Er wird nicht simuliert.';

  function n(id, o) { o.id = id; o.kind = o.kind || 'number'; return o; }

  var FIELDS = [
    // ---------------- UNTERNEHMEN ----------------
    n('country', { col: 'co', group: 'company', kind: 'enum', label: 'Börsenland', en: 'Country', source: 'master',
      desc: 'Land der Primärbörse laut Wertpapierstamm. Das Universum umfasst US-Börsen und die europäischen Handelsplätze von Discover Europa (Kurse in Euro).', keywords: ['land', 'usa', 'country', 'deutschland', 'europa'] }),
    n('region', { col: 'co', group: 'company', kind: 'enum', label: 'Region', en: 'Region', source: 'master', derive: 'region',
      desc: 'Region der Primärbörse, abgeleitet aus dem Börsenland.', keywords: ['region', 'nordamerika'] }),
    n('exchange', { col: 'ex', group: 'company', kind: 'enum', label: 'Börse', en: 'Exchange', source: 'master',
      desc: 'Primärbörse, an der die Aktie gehandelt wird.', keywords: ['nasdaq', 'nyse', 'exchange'] }),
    n('sector', { col: 'sec', group: 'company', kind: 'enum', label: 'Sektor', en: 'Sector', source: 'classification',
      desc: 'Sektor, abgeleitet aus dem SIC-Code des Emittenten (Vision-Universe-Zuordnung sic-sector-1.1.0; Zahlungsdienstleister wie Visa und Mastercard als Finanzen). Kein GICS.', keywords: ['technologie', 'technology', 'branche', 'sector', 'tech'] }),
    n('industry', { col: 'sic2', group: 'company', kind: 'enum', label: 'Branche', en: 'Industry', source: 'classification',
      desc: 'SIC-Hauptgruppe (zweistellig) laut Meldung, z. B. „Elektronik und Halbleiter“.', keywords: ['industry', 'halbleiter', 'software', 'sic'] }),
    n('ipoYear', { col: 'ipo', group: 'company', kind: 'number', unit: 'year', label: 'Erster Handelstag (Jahr)', short: 'Börsengang', en: 'IPO Date', source: 'master', derive: 'year',
      desc: 'Jahr des ersten Handelstags laut Wertpapierstamm – ein Näherungswert für den Börsengang.', keywords: ['ipo', 'börsengang', 'listing'], domain: [1960, 2026, 1], presets: [['Seit 2020', 'gte', 2020], ['Seit 2015', 'gte', 2015], ['Vor 2000', 'lt', 2000]] }),
    n('companyType', { col: 'cls', group: 'company', kind: 'enum', label: 'Unternehmenstyp', en: 'Company Type', source: 'master',
      desc: 'Wertpapierklasse laut Stammdaten: Stammaktie, REIT, SPAC, Trust oder ADR.', keywords: ['reit', 'spac', 'adr', 'type'] }),
    n('index', { col: 'idx', group: 'company', kind: 'enum', multi: true, label: 'Indexmitglied', en: 'Index', source: 'master',
      desc: 'Mitgliedschaft in S&P 500, Nasdaq-100 oder Dow Jones laut Indexanbieter.', keywords: ['s&p', 'nasdaq-100', 'dow', 'index'] }),
    n('theme', { col: 'th', group: 'company', kind: 'enum', multi: true, since: '2026-12-06', label: 'Thema (Kern)', short: 'Thema', en: 'Theme', source: 'classification',
      desc: 'Themenwelt aus Discover, Kern: Das Geschäft hängt wesentlich am Thema (redaktionelle Liste, SEC-Branchencode oder tragender Bezug in der Geschäftsbeschreibung des Jahresberichts). Europa: Branchencode und geprüfte Liste. Eine Einordnung, keine Bewertung der Aktie.', keywords: ['thema', 'themenwelt', 'ki', 'künstliche intelligenz', 'theme', 'robotik', 'halbleiter'] }),
    n('themeWide', { col: 'thx', group: 'company', kind: 'enum', multi: true, since: '2026-12-06', label: 'Thema (Kern und erweiterter Kreis)', short: 'Thema erweitert', en: 'Theme (extended)', source: 'classification',
      desc: 'Themenwelt aus Discover, Kern und erweiterter Kreis: zusätzlich Firmen, deren Geschäftsbeschreibung im SEC-Jahresbericht das Thema deutlich nennt, ohne dass es das Geschäft trägt. Europa: wie Thema (Kern). Eine Einordnung, keine Bewertung der Aktie.', keywords: ['thema', 'themenwelt', 'erweitert', 'theme'] }),

    // ---------------- GRÖSSE & MARKT ----------------
    n('marketCap', { col: 'mcap', group: 'size', unit: 'usd', label: 'Marktkapitalisierung', short: 'Börsenwert', en: 'Market Cap', source: 'fundamentals', scale: 'log',
      desc: 'Kurs × ausstehende Aktien laut letztem Unternehmensbericht.', keywords: ['market cap', 'größe', 'small cap', 'large cap', 'mcap'],
      presets: [['Mega > 200 Mrd.', 'gt', 2e11], ['Large > 10 Mrd.', 'gt', 1e10], ['Mid 2–10 Mrd.', 'between', 2e9, 1e10], ['Small < 2 Mrd.', 'lt', 2e9], ['Micro < 300 Mio.', 'lt', 3e8]] }),
    n('enterpriseValue', { col: 'ev', group: 'size', unit: 'usd', label: 'Unternehmenswert (EV)', short: 'EV', en: 'Enterprise Value', source: 'fundamentals', scale: 'log', pro: true, formula: 'ev',
      desc: 'Marktkapitalisierung plus Finanzschulden minus Kasse. Nur wo die Verschuldung berichtet ist.', keywords: ['ev', 'enterprise'] }),
    n('price', { col: 'price', group: 'size', unit: 'usd', label: 'Kurs', en: 'Price', source: 'price', scale: 'log',
      desc: 'Letzter Tagesschlusskurs in US-Dollar; europäische Aktien in Euro (umgerechnet mit dem EZB-Referenzkurs vom Kursdatum). Filter und Sortierung vergleichen in US-Dollar: Euro-Kurse dafür mit dem EZB-Kurs EUR/USD umgerechnet.', keywords: ['preis', 'price', 'kurs'], presets: [['> 5 $', 'gt', 5], ['> 20 $', 'gt', 20], ['< 10 $', 'lt', 10]] }),
    n('avgVolume', { col: 'avgVol', group: 'size', unit: 'count', label: 'Ø Handelsvolumen (20 T.)', short: 'Ø Volumen', en: 'Average Volume', source: 'price', scale: 'log',
      desc: 'Durchschnittlich gehandelte Stückzahl der letzten 20 Handelstage.', keywords: ['volume', 'volumen', 'liquidität'], presets: [['> 500 Tsd.', 'gt', 5e5], ['> 1 Mio.', 'gt', 1e6]] }),
    n('dollarVolume', { col: 'dollarVol', group: 'size', unit: 'usd', label: 'Ø Handelsumsatz (20 T.)', short: 'Dollar-Volumen', en: 'Dollar Volume', source: 'price', scale: 'log',
      desc: 'Durchschnittlicher Tagesumsatz in US-Dollar – ein Maß für Liquidität.', keywords: ['dollar volume', 'liquidität', 'umsatz'], presets: [['> 10 Mio. $', 'gt', 1e7], ['> 100 Mio. $', 'gt', 1e8]] }),
    n('beta', { col: 'beta', group: 'size', unit: 'num', label: 'Beta (1 Jahr)', en: 'Beta', source: 'price', domain: [-1, 4, 0.05],
      desc: 'Wie stark die Aktie im letzten Jahr mit dem Gesamtmarkt geschwankt ist. 1 = wie der Markt.', keywords: ['beta', 'risiko'], presets: [['< 1', 'lt', 1], ['> 1,5', 'gt', 1.5]] }),

    // ---------------- WACHSTUM ----------------
    n('revenueGrowth', { col: 'revGrowth', group: 'growth', unit: 'pct', label: 'Umsatzwachstum (TTM)', short: 'Umsatz­wachstum', en: 'Revenue Growth', source: 'fundamentals', timeframe: 'TTM', domain: [-0.5, 1, 0.01], better: 1,
      desc: 'Umsatz der letzten zwölf Monate gegenüber dem Vorjahreszeitraum, laut Unternehmensberichten.', keywords: ['revenue', 'umsatz', 'sales', 'growth'], presets: [['> 10 %', 'gt', 0.1], ['> 20 %', 'gt', 0.2], ['> 50 %', 'gt', 0.5]] }),
    n('revenueCagr3', { col: 'revCagr3', group: 'growth', unit: 'pct', label: 'Umsatzwachstum p. a. (3 J.)', short: 'Umsatz CAGR 3J', en: 'Revenue CAGR', source: 'fundamentals', timeframe: '3Y', domain: [-0.3, 0.8, 0.01], better: 1,
      desc: 'Durchschnittliches jährliches Umsatzwachstum über drei Geschäftsjahre (CAGR).', keywords: ['revenue cagr', 'umsatz', 'cagr'], presets: [['> 10 %', 'gt', 0.1], ['> 20 %', 'gt', 0.2]] }),
    n('revenueCagr10', { col: 'revCagr10', group: 'growth', unit: 'pct', label: 'Umsatzwachstum p. a. (10 J.)', short: 'Umsatz CAGR 10J', en: 'Revenue CAGR 10Y', source: 'fundamentals', timeframe: '10Y', domain: [-0.2, 0.5, 0.01], pro: true, better: 1,
      desc: 'Durchschnittliches jährliches Umsatzwachstum über zehn Geschäftsjahre.', keywords: ['revenue cagr', 'langfristig'] }),
    n('epsGrowth', { col: 'epsGrowth', group: 'growth', unit: 'pct', label: 'EPS-Wachstum (Geschäftsjahr)', short: 'EPS-Wachstum', en: 'EPS Growth', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 1.5, 0.01], better: 1, formula: 'epsGrowth',
      desc: 'Verwässerter Gewinn je Aktie im letzten Geschäftsjahr gegenüber dem Vorjahr. Nur bei positivem Vorjahreswert.', keywords: ['eps', 'gewinn je aktie', 'earnings'], presets: [['> 15 %', 'gt', 0.15], ['> 25 %', 'gt', 0.25]] }),
    n('epsCagr3', { col: 'epsCagr3', group: 'growth', unit: 'pct', label: 'EPS-Wachstum p. a. (3 J.)', short: 'EPS CAGR 3J', en: 'EPS CAGR', source: 'fundamentals', timeframe: '3Y', domain: [-0.3, 1, 0.01], better: 1, formula: 'epsCagr3',
      desc: 'Jährliches Wachstum des verwässerten Gewinns je Aktie über drei Geschäftsjahre.', keywords: ['eps cagr', 'earnings'] }),
    n('netIncomeGrowth', { col: 'niGrowthTtm', group: 'growth', unit: 'pct', label: 'Gewinnwachstum (TTM)', short: 'Gewinn­wachstum', en: 'Net Income Growth', source: 'fundamentals', timeframe: 'TTM', domain: [-1, 2, 0.01], pro: true, better: 1, formula: 'niGrowthTtm',
      desc: 'Jahresüberschuss der letzten zwölf Monate gegenüber dem Vorjahreszeitraum.', keywords: ['net income', 'gewinn'] }),
    n('ebitdaGrowth', { group: 'growth', unit: 'pct', label: 'EBITDA-Wachstum', en: 'EBITDA Growth', source: 'fundamentals', available: false, reason: 'Die EBITDA-Historie ist noch nicht als Zeitreihe aufbereitet.', keywords: ['ebitda'] }),
    n('fcfGrowth', { col: 'fcfGrowth', group: 'growth', unit: 'pct', label: 'Free-Cashflow-Wachstum', short: 'FCF-Wachstum', en: 'Free Cash Flow Growth', source: 'fundamentals', timeframe: 'FY', domain: [-1, 2, 0.01], better: 1, formula: 'fcfGrowth',
      desc: 'Free Cashflow im letzten Geschäftsjahr gegenüber dem Vorjahr. Nur bei positivem Vorjahreswert.', keywords: ['fcf', 'free cash flow', 'cashflow'] }),
    n('marginExpansion', { col: 'marginExp3y', group: 'growth', unit: 'pp', label: 'Margenausweitung (3 J.)', short: 'Margen­ausweitung', en: 'Margin Expansion', source: 'fundamentals', timeframe: '3Y', domain: [-30, 30, 0.5], pro: true, better: 1,
      desc: 'Veränderung der operativen Marge über drei Geschäftsjahre in Prozentpunkten.', keywords: ['marge', 'margin expansion'] }),
    n('forwardRevenueGrowth', { group: 'growth', unit: 'pct', label: 'Erwartetes Umsatzwachstum', en: 'Forward Revenue Growth', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['forward revenue', 'erwartet', 'revenue'] }),
    n('forwardEpsGrowth', { group: 'growth', unit: 'pct', label: 'Erwartetes EPS-Wachstum', en: 'Forward EPS Growth', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['forward eps', 'erwartet'] }),

    // ---------------- QUALITÄT ----------------
    n('grossMargin', { col: 'grossMargin', group: 'quality', unit: 'pct', label: 'Bruttomarge', en: 'Gross Margin', source: 'fundamentals', timeframe: 'FY', domain: [0, 1, 0.01], better: 1,
      desc: 'Anteil des Umsatzes, der nach den direkten Herstellkosten bleibt.', keywords: ['gross margin', 'brutto', 'marge'], presets: [['> 40 %', 'gt', 0.4], ['> 60 %', 'gt', 0.6]] }),
    n('operatingMargin', { col: 'opMargin', group: 'quality', unit: 'pct', label: 'Operative Marge', en: 'Operating Margin', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 0.6, 0.01], better: 1,
      desc: 'Operatives Ergebnis im Verhältnis zum Umsatz.', keywords: ['operating margin', 'ebit', 'marge'], presets: [['> 0 %', 'gt', 0], ['> 15 %', 'gt', 0.15]] }),
    n('netMargin', { col: 'netMargin', group: 'quality', unit: 'pct', label: 'Nettomarge', en: 'Net Margin', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 0.5, 0.01], better: 1,
      desc: 'Jahresüberschuss im Verhältnis zum Umsatz.', keywords: ['net margin', 'netto', 'marge', 'profitabel'], presets: [['Profitabel', 'gt', 0], ['> 10 %', 'gt', 0.1]] }),
    n('fcfMargin', { col: 'fcfMargin', group: 'quality', unit: 'pct', label: 'Free-Cashflow-Marge', short: 'FCF-Marge', en: 'FCF Margin', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 0.5, 0.01], better: 1,
      desc: 'Free Cashflow im Verhältnis zum Umsatz.', keywords: ['fcf margin', 'cashflow', 'marge'], presets: [['> 0 %', 'gt', 0], ['> 15 %', 'gt', 0.15]] }),
    n('roe', { col: 'roe', group: 'quality', unit: 'pct', label: 'Eigenkapitalrendite (ROE)', short: 'ROE', en: 'ROE', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 0.6, 0.01], better: 1,
      desc: 'Jahresüberschuss im Verhältnis zum Eigenkapital.', keywords: ['roe', 'eigenkapitalrendite', 'return on equity'], presets: [['> 15 %', 'gt', 0.15], ['> 20 %', 'gt', 0.2]] }),
    n('roa', { col: 'roa', group: 'quality', unit: 'pct', label: 'Gesamtkapitalrendite (ROA)', short: 'ROA', en: 'ROA', source: 'fundamentals', timeframe: 'FY', domain: [-0.3, 0.3, 0.01], better: 1, formula: 'roa',
      desc: 'Jahresüberschuss im Verhältnis zur Bilanzsumme.', keywords: ['roa', 'return on assets'] }),
    n('roic', { col: 'roic', group: 'quality', unit: 'pct', label: 'Kapitalrendite (ROIC)', short: 'ROIC', en: 'ROIC', source: 'fundamentals', timeframe: 'FY', domain: [-0.3, 0.6, 0.01], better: 1, formula: 'roic',
      desc: 'Operatives Ergebnis nach Steuern im Verhältnis zum eingesetzten Kapital. Nur wo Schulden berichtet sind.', keywords: ['roic', 'return on invested capital', 'kapitalrendite'], presets: [['> 10 %', 'gt', 0.1], ['> 20 %', 'gt', 0.2]] }),
    n('cashConversion', { col: 'cashConversion', group: 'quality', unit: 'x', label: 'Cash Conversion', en: 'Cash Conversion', source: 'fundamentals', timeframe: 'FY', domain: [0, 3, 0.05], pro: true, better: 1, formula: 'cashConversion',
      desc: 'Operativer Cashflow je Dollar Gewinn. Über 1 heißt: der Gewinn kommt als Geld an.', keywords: ['cash conversion', 'cashflow'], presets: [['> 1', 'gt', 1]] }),
    n('interestCoverage', { col: 'intCov', group: 'quality', unit: 'x', label: 'Zinsdeckung', en: 'Interest Coverage', source: 'fundamentals', timeframe: 'FY', domain: [0, 50, 0.5], formula: 'intCov',
      desc: 'Operatives Ergebnis je Dollar Zinsaufwand im letzten Geschäftsjahr. Für Banken und Versicherer nicht definiert.', keywords: ['interest coverage', 'zinsdeckung', 'zins'], presets: [['> 3', 'gt', 3], ['> 10', 'gt', 10]] }),
    n('piotroski', { since: '2026-12-07', col: 'pioF', group: 'quality', unit: 'score', label: 'Piotroski F-Score', short: 'F-Score', en: 'Piotroski F-Score', source: 'fundamentals', timeframe: 'FY', domain: [0, 9, 1], pro: true, formula: 'pioF',
      desc: 'Rechengröße aus neun Prüfpunkten zu Ertrag, Verschuldung und Effizienz (Piotroski 2000), 0 bis 9 Punkte. Keine Einstufung. Für Banken und Versicherer nicht definiert.', keywords: ['piotroski', 'f-score', 'fscore'], presets: [['≥ 7', 'gte', 7], ['≤ 2', 'lte', 2]] }),

    // ---------------- BILANZ ----------------
    n('debtToEquity', { col: 'debtToEquity', group: 'balance', unit: 'x', label: 'Verschuldungsgrad (D/E)', short: 'Debt/Equity', en: 'Debt / Equity', source: 'fundamentals', domain: [0, 3, 0.05], better: -1, formula: 'debtToEquity',
      desc: 'Finanzschulden im Verhältnis zum Eigenkapital.', keywords: ['debt', 'schulden', 'verschuldung', 'd/e'], presets: [['< 0,5', 'lt', 0.5], ['< 1', 'lt', 1]] }),
    n('netDebtEbitda', { col: 'netDebtEbitda', group: 'balance', unit: 'x', label: 'Nettoverschuldung / EBITDA', short: 'Net Debt/EBITDA', en: 'Net Debt / EBITDA', source: 'fundamentals', domain: [-3, 6, 0.1], better: -1, formula: 'netDebtEbitda',
      desc: 'In wie vielen Jahren das operative Ergebnis die Nettoschulden tilgen könnte.', keywords: ['net debt', 'ebitda', 'schulden'], presets: [['< 2', 'lt', 2], ['Netto-Cash (< 0)', 'lt', 0]] }),
    n('currentRatio', { col: 'curRatio', group: 'balance', unit: 'x', label: 'Liquiditätsgrad (Current Ratio)', short: 'Current Ratio', en: 'Current Ratio', source: 'fundamentals', timeframe: 'FY', domain: [0, 5, 0.05], formula: 'curRatio',
      desc: 'Umlaufvermögen je Dollar kurzfristiger Verbindlichkeiten zum letzten Jahresstichtag. Für Banken und Versicherer nicht definiert.', keywords: ['current ratio', 'liquidität', 'liquiditätsgrad'], presets: [['> 1', 'gt', 1], ['> 2', 'gt', 2]] }),
    n('altmanZ', { since: '2026-12-07', col: 'altZ', group: 'balance', unit: 'num', label: "Altman Z''-Score", short: 'Altman Z', en: 'Altman Z-Score', source: 'fundamentals', timeframe: 'FY', domain: [-5, 15, 0.1], pro: true, formula: 'altZ',
      desc: "Rechengröße aus Working Capital, Gewinnrücklagen, EBIT und Eigenkapital je Bilanzsumme (Altman Z'', Buchwerte). Keine Einstufung. Für Banken und Versicherer nicht definiert.", keywords: ['altman', 'z-score', 'zscore'], presets: [['> 2,6', 'gt', 2.6], ['< 1,1', 'lt', 1.1]] }),
    n('dividendGrowth', { since: '2026-12-07', col: 'divGr', group: 'dividend', unit: 'pct', label: 'Dividendenwachstum', en: 'Dividend Growth', source: 'fundamentals', timeframe: 'FY', domain: [-0.5, 0.5, 0.01], formula: 'divGr',
      desc: 'Veränderung der Dividende je Aktie zum Vorjahr, letztes Geschäftsjahr.', keywords: ['dividend growth', 'dividendenwachstum', 'dividende'], presets: [['> 0 %', 'gt', 0], ['> 10 %', 'gt', 0.1]] }),
    n('dividendYield', { since: '2026-12-20', europeOnly: true, col: 'divYld', group: 'dividend', unit: 'pct', label: 'Dividendenrendite', en: 'Dividend Yield', source: 'fundamentals', timeframe: 'FY', domain: [0, 0.12, 0.0025], better: 1, formula: 'divYld',
      desc: 'Gezahlte Dividenden des letzten Geschäftsjahrs im Verhältnis zum Börsenwert (Kurs × Aktien), wie auf der Aktienseite. Heute für europäische Aktien (Geschäftszahlen aus den Geschäftsberichten, in Euro); für US-Aktien ist die Spalte noch nicht im Screener-Universum.', keywords: ['dividendenrendite', 'dividend yield', 'rendite', 'dividende', 'ausschüttung'], presets: [['> 2 %', 'gt', 0.02], ['> 3 %', 'gt', 0.03], ['> 5 %', 'gt', 0.05]] }),
    n('dividendStreak', { since: '2026-12-07', col: 'divYrs', group: 'dividend', unit: 'num', label: 'Jahre mit steigender Dividende', short: 'Dividendenjahre', en: 'Dividend Growth Streak', source: 'fundamentals', timeframe: 'FY', domain: [0, 20, 1], formula: 'divYrs',
      desc: 'Geschäftsjahre in Folge, in denen die Dividende je Aktie gestiegen ist (split-bereinigt). Gezählt ab Beginn der SEC-Daten (meist 2009); längere Reihen erscheinen gekappt.', keywords: ['dividend streak', 'dividendenaristokrat', 'dividende', 'jahre'], presets: [['≥ 5', 'gte', 5], ['≥ 10', 'gte', 10]] }),
    n('shareholderPayout', { since: '2026-12-07', col: 'payout', group: 'dividend', unit: 'pct', label: 'Ausschüttung an Aktionäre zum Free Cashflow', short: 'Ausschüttung/FCF', en: 'Shareholder Payout / FCF', source: 'fundamentals', timeframe: 'FY', domain: [0, 2, 0.01], formula: 'payout',
      desc: 'Dividenden und Aktienrückkäufe zusammen im Verhältnis zum Free Cashflow des letzten Geschäftsjahrs.', keywords: ['payout', 'ausschüttung', 'rückkauf', 'buyback', 'dividende'], presets: [['< 50 %', 'lt', 0.5], ['> 100 %', 'gt', 1]] }),
    n('cash', { col: 'cash', group: 'balance', unit: 'usd', label: 'Kasse', en: 'Cash', source: 'fundamentals', scale: 'log',
      desc: 'Zahlungsmittel laut letzter Bilanz.', keywords: ['cash', 'kasse', 'liquide mittel'] }),
    n('netCash', { col: 'netCash', group: 'balance', unit: 'usd', label: 'Netto-Cash', en: 'Net Cash', source: 'fundamentals', scale: 'signedlog', better: 1,
      desc: 'Kasse ohne kurzfristige Anlagen minus Finanzschulden. Positiv heißt: mehr Geld als Schulden.', keywords: ['net cash', 'netto'], presets: [['Netto-Cash > 0', 'gt', 0]] }),
    n('revenue', { col: 'revenue', group: 'size', unit: 'usd', label: 'Umsatz (TTM)', short: 'Umsatz', en: 'Revenue', source: 'fundamentals', timeframe: 'TTM', scale: 'log', pro: true,
      desc: 'Umsatz der letzten zwölf Monate laut Unternehmensberichten.', keywords: ['revenue', 'umsatz', 'sales'] }),
    n('freeCashFlow', { col: 'fcf', group: 'quality', unit: 'usd', label: 'Free Cashflow (TTM)', short: 'Free Cashflow', en: 'Free Cash Flow', source: 'fundamentals', timeframe: 'TTM', scale: 'signedlog', pro: true, better: 1,
      desc: 'Operativer Cashflow minus Investitionen der letzten zwölf Monate.', keywords: ['fcf', 'free cash flow', 'cashflow'], presets: [['Positiv', 'gt', 0]] }),
    n('eps', { col: 'eps', group: 'quality', unit: 'usd', label: 'Gewinn je Aktie (TTM, verwässert)', short: 'EPS (verw.)', en: 'EPS', source: 'fundamentals', timeframe: 'TTM', domain: [-5, 20, 0.05], pro: true, better: 1,
      desc: 'Verwässerter Gewinn je Aktie der letzten zwölf Monate.', keywords: ['eps', 'gewinn je aktie', 'earnings'], presets: [['Positiv', 'gt', 0]] }),
    n('totalDebt', { col: 'totalDebt', group: 'balance', unit: 'usd', label: 'Finanzschulden', en: 'Total Debt', source: 'fundamentals', scale: 'log', better: -1,
      desc: 'Kurz- und langfristige Finanzschulden laut letzter Bilanz.', keywords: ['debt', 'schulden'] }),

    // ---------------- BEWERTUNG ----------------
    n('pe', { col: 'pe', group: 'valuation', unit: 'x', label: 'KGV (TTM)', short: 'KGV', en: 'P/E', source: 'fundamentals', timeframe: 'TTM', domain: [0, 100, 0.5], better: -1,
      desc: 'Kurs geteilt durch den Gewinn je Aktie der letzten zwölf Monate. Nur bei Gewinn.', keywords: ['pe', 'p/e', 'kgv', 'price earnings'], presets: [['< 15', 'lt', 15], ['< 25', 'lt', 25], ['15–30', 'between', 15, 30]] }),
    n('forwardPe', { group: 'valuation', unit: 'x', label: 'Erwartetes KGV', en: 'Forward P/E', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['forward pe', 'forward p/e', 'kgv'] }),
    n('peg', { col: 'peg', group: 'valuation', unit: 'x', label: 'PEG (historisch)', short: 'PEG', en: 'PEG', source: 'fundamentals', domain: [0, 5, 0.05], pro: true, better: -1, formula: 'peg',
      desc: 'KGV geteilt durch das EPS-Wachstum der letzten drei Jahre. Historisch, keine Schätzung.', keywords: ['peg'], presets: [['< 1', 'lt', 1], ['< 2', 'lt', 2]] }),
    n('ps', { col: 'ps', group: 'valuation', unit: 'x', label: 'Kurs-Umsatz-Verhältnis (KUV)', short: 'KUV', en: 'Price / Sales', source: 'fundamentals', timeframe: 'TTM', domain: [0, 30, 0.1], better: -1,
      desc: 'Marktkapitalisierung im Verhältnis zum Umsatz der letzten zwölf Monate.', keywords: ['ps', 'p/s', 'kuv', 'price sales'], presets: [['< 2', 'lt', 2], ['< 5', 'lt', 5], ['< 10', 'lt', 10]] }),
    n('pb', { col: 'pb', group: 'valuation', unit: 'x', label: 'Kurs-Buchwert-Verhältnis (KBV)', short: 'KBV', en: 'Price / Book', source: 'fundamentals', domain: [0, 15, 0.1], better: -1,
      desc: 'Marktkapitalisierung im Verhältnis zum Eigenkapital.', keywords: ['pb', 'p/b', 'kbv', 'book'], presets: [['< 1', 'lt', 1], ['< 3', 'lt', 3]] }),
    n('evSales', { col: 'evSales', group: 'valuation', unit: 'x', label: 'EV / Umsatz', short: 'EV/Sales', en: 'EV / Sales', source: 'fundamentals', domain: [0, 30, 0.1], pro: true, better: -1, formula: 'evSales',
      desc: 'Unternehmenswert im Verhältnis zum Umsatz der letzten zwölf Monate.', keywords: ['ev sales', 'ev/sales'] }),
    n('evEbitda', { col: 'evEbitda', group: 'valuation', unit: 'x', label: 'EV / EBITDA', short: 'EV/EBITDA', en: 'EV / EBITDA', source: 'fundamentals', domain: [0, 50, 0.5], better: -1, formula: 'evEbitda',
      desc: 'Unternehmenswert im Verhältnis zum operativen Ergebnis vor Abschreibungen.', keywords: ['ev ebitda', 'ev/ebitda', 'ebitda'], presets: [['< 10', 'lt', 10], ['< 15', 'lt', 15]] }),
    n('pFcf', { col: 'pFcf', group: 'valuation', unit: 'x', label: 'Kurs / Free Cashflow', short: 'P/FCF', en: 'Price / FCF', source: 'fundamentals', timeframe: 'TTM', domain: [0, 100, 0.5], better: -1, formula: 'pFcf',
      desc: 'Marktkapitalisierung im Verhältnis zum Free Cashflow der letzten zwölf Monate.', keywords: ['p/fcf', 'price fcf', 'cashflow'], presets: [['< 15', 'lt', 15], ['< 25', 'lt', 25]] }),
    n('fcfYield', { col: 'fcfYield', group: 'valuation', unit: 'pct', label: 'Free-Cashflow-Rendite', short: 'FCF-Rendite', en: 'FCF Yield', source: 'fundamentals', timeframe: 'TTM', domain: [-0.1, 0.15, 0.005], better: 1,
      desc: 'Free Cashflow der letzten zwölf Monate im Verhältnis zur Marktkapitalisierung.', keywords: ['fcf yield', 'rendite', 'cashflow'], presets: [['> 3 %', 'gt', 0.03], ['> 5 %', 'gt', 0.05]] }),

    // ---------------- MOMENTUM ----------------
    n('perf1d', { col: 'chg1d', group: 'momentum', unit: 'pct', label: 'Performance 1 Tag', short: 'Perf. 1 Tag', en: 'Performance 1D', source: 'price', timeframe: '1D', domain: [-0.1, 0.1, 0.005], better: 1,
      desc: 'Kursveränderung am letzten Handelstag.', keywords: ['1d', 'heute', 'performance', 'tag'] }),
    n('perf1w', { col: 'perf1w', group: 'momentum', unit: 'pct', label: 'Performance 1 Woche', short: 'Perf. 1 Woche', en: 'Performance 1W', source: 'price', timeframe: '1W', domain: [-0.2, 0.2, 0.005], better: 1, formula: 'perf1w',
      desc: 'Kursveränderung über die letzten fünf Handelstage.', keywords: ['1w', 'woche', 'performance'] }),
    n('perf1m', { col: 'perf1m', group: 'momentum', unit: 'pct', label: 'Performance 1 Monat', short: 'Perf. 1 Monat', en: 'Performance 1M', source: 'price', timeframe: '1M', domain: [-0.3, 0.5, 0.01], better: 1,
      desc: 'Kursveränderung über einen Monat.', keywords: ['1m', 'monat', 'performance'] }),
    n('perf3m', { col: 'perf3m', group: 'momentum', unit: 'pct', label: 'Performance 3 Monate', short: 'Perf. 3 Monate', en: 'Performance 3M', source: 'price', timeframe: '3M', domain: [-0.5, 1, 0.01], better: 1,
      desc: 'Kursveränderung über drei Monate.', keywords: ['3m', 'performance'] }),
    n('perf6m', { col: 'perf6m', group: 'momentum', unit: 'pct', label: 'Performance 6 Monate', short: 'Perf. 6 Monate', en: 'Performance 6M', source: 'price', timeframe: '6M', domain: [-0.6, 1.5, 0.01], better: 1,
      desc: 'Kursveränderung über sechs Monate.', keywords: ['6m', 'performance', 'halbjahr'], presets: [['> 0 %', 'gt', 0], ['> 25 %', 'gt', 0.25], ['> 50 %', 'gt', 0.5]] }),
    n('perfYtd', { col: 'perfYtd', group: 'momentum', unit: 'pct', label: 'Performance seit Jahresbeginn', short: 'Perf. YTD', en: 'Performance YTD', source: 'price', timeframe: 'YTD', domain: [-0.6, 1.5, 0.01], better: 1, formula: 'perfYtd',
      desc: 'Kursveränderung seit dem letzten Schlusskurs des Vorjahres.', keywords: ['ytd', 'jahr', 'performance'] }),
    n('perf1y', { col: 'perf1y', group: 'momentum', unit: 'pct', label: 'Performance 1 Jahr', short: 'Perf. 1 Jahr', en: 'Performance 1Y', source: 'price', timeframe: '1Y', domain: [-0.7, 2, 0.01], better: 1,
      desc: 'Kursveränderung über zwölf Monate.', keywords: ['1y', '12m', 'jahr', 'performance'], presets: [['> 0 %', 'gt', 0], ['> 50 %', 'gt', 0.5]] }),
    n('relativeStrength', { col: 'rs6m', group: 'momentum', unit: 'pct', label: 'Relative Stärke (6 M.)', short: 'Rel. Stärke', en: 'Relative Strength', source: 'price', timeframe: '6M', domain: [-0.6, 1.5, 0.01], pro: true, better: 1,
      desc: 'Mehr- oder Minderrendite gegenüber dem Gesamtmarkt über sechs Monate.', keywords: ['relative strength', 'rs', 'relative stärke', 'outperformance'] }),
    n('relativeStrengthPct', { col: 'rsPct', group: 'momentum', unit: 'score', label: 'Relative Stärke (Perzentil)', short: 'RS-Perzentil', en: 'Relative Strength Percentile', source: 'price', domain: [0, 100, 1], pro: true, better: 1,
      desc: 'Rang der relativen Stärke im Universum: 90 heißt stärker als 90 % aller Aktien.', keywords: ['percentile', 'perzentil', 'rs rating', 'relative strength'], presets: [['Top 10 %', 'gte', 90], ['Top 20 %', 'gte', 80]] }),
    n('momentumPct', { col: 'momPct', group: 'momentum', unit: 'score', label: 'Momentum (Perzentil)', short: 'Momentum-Perzentil', en: 'Momentum Percentile', source: 'price', domain: [0, 100, 1], pro: true, better: 1,
      desc: 'Rang des Kursmomentums im Universum (Discover-Momentum-Score).', keywords: ['percentile', 'perzentil', 'momentum'] }),

    // ---------------- TECHNIK ----------------
    n('priceVsSma20', { col: 'distSma20', group: 'technical', unit: 'pct', label: 'Kurs vs. SMA20', en: 'Price vs SMA20', source: 'technical', domain: [-0.3, 0.3, 0.005], tech: 'sma', period: 20,
      desc: 'Abstand des Kurses zum gleitenden 20-Tage-Durchschnitt.', keywords: ['sma20', 'sma 20', 'gleitender durchschnitt', 'moving average'], presets: [['Über SMA20', 'gt', 0], ['Unter SMA20', 'lt', 0]] }),
    n('priceVsSma50', { col: 'distSma50', group: 'technical', unit: 'pct', label: 'Kurs vs. SMA50', en: 'Price vs SMA50', source: 'technical', domain: [-0.4, 0.4, 0.005], tech: 'sma', period: 50,
      desc: 'Abstand des Kurses zum gleitenden 50-Tage-Durchschnitt.', keywords: ['sma50', 'sma 50', 'gleitender durchschnitt'], presets: [['Über SMA50', 'gt', 0], ['Unter SMA50', 'lt', 0]] }),
    n('priceVsSma100', { col: 'distSma100', group: 'technical', unit: 'pct', label: 'Kurs vs. SMA100', en: 'Price vs SMA100', source: 'technical', domain: [-0.5, 0.5, 0.005], tech: 'sma', period: 100, pro: true,
      desc: 'Abstand des Kurses zum gleitenden 100-Tage-Durchschnitt.', keywords: ['sma100', 'sma 100'], presets: [['Über SMA100', 'gt', 0]] }),
    n('priceVsSma200', { col: 'distSma200', group: 'technical', unit: 'pct', label: 'Kurs vs. SMA200', en: 'Price vs SMA200', source: 'technical', domain: [-0.6, 0.8, 0.005], tech: 'sma', period: 200,
      desc: 'Abstand des Kurses zum gleitenden 200-Tage-Durchschnitt – der gängigste Trendfilter.', keywords: ['sma200', 'sma 200', '200', 'trend', 'gleitender durchschnitt'], presets: [['Über SMA200', 'gt', 0], ['Unter SMA200', 'lt', 0], ['0–10 % darüber', 'between', 0, 0.1]] }),
    n('sma50VsSma200', { col: 'sma50vs200', group: 'technical', unit: 'pct', label: 'SMA50 vs. SMA200', en: 'SMA50 vs SMA200', source: 'technical', domain: [-0.4, 0.4, 0.005], tech: 'cross', formula: 'sma50vs200',
      desc: 'Abstand des 50-Tage- zum 200-Tage-Durchschnitt. Positiv = „Golden Cross“-Zustand.', keywords: ['sma50', 'sma200', '200', 'golden cross', 'death cross'], presets: [['SMA50 über SMA200', 'gt', 0], ['SMA50 unter SMA200', 'lt', 0]] }),
    n('priceVsEma21', { col: 'distEma21', group: 'technical', unit: 'pct', label: 'Kurs vs. EMA21', en: 'Price vs EMA', source: 'technical', domain: [-0.3, 0.3, 0.005], tech: 'ema', period: 21, pro: true, formula: 'distEma21',
      desc: 'Abstand des Kurses zum exponentiellen 21-Tage-Durchschnitt.', keywords: ['ema', 'ema21', 'exponential'], presets: [['Über EMA21', 'gt', 0]] }),
    n('distance52wHigh', { col: 'dist52wH', group: 'technical', unit: 'pct', label: 'Abstand zum 52W-Hoch', short: '52W-Hoch', en: 'Distance from 52W High', source: 'technical', domain: [-0.8, 0, 0.005], tech: 'high', better: 1,
      desc: 'Wie weit der Kurs unter dem höchsten Tageskurs (Tageshoch) der letzten 52 Wochen liegt.', keywords: ['52w', '52 wochen', 'hoch', 'high', 'jahreshoch'], presets: [['Näher als 5 %', 'gt', -0.05], ['Näher als 10 %', 'gt', -0.1], ['Mehr als 30 % darunter', 'lt', -0.3]] }),
    n('distance52wLow', { col: 'dist52wL', group: 'technical', unit: 'pct', label: 'Abstand zum 52W-Tief', short: '52W-Tief', en: 'Distance from 52W Low', source: 'technical', domain: [0, 3, 0.01], tech: 'low',
      desc: 'Wie weit der Kurs über dem tiefsten Schlusskurs der letzten 52 Wochen liegt.', keywords: ['52w', 'tief', 'low', 'jahrestief'], presets: [['Näher als 10 %', 'lt', 0.1]] }),
    n('newHigh52w', { col: 'newHigh', group: 'technical', kind: 'bool', label: 'Neues 52W-Hoch', en: 'New 52W High', source: 'technical',
      desc: 'Der letzte Schlusskurs ist der höchste der letzten 52 Wochen.', keywords: ['52w', 'neues hoch', 'new high', 'jahreshoch'] }),
    n('rsi', { col: 'rsi14', group: 'technical', unit: 'num', label: 'RSI (14)', en: 'RSI', source: 'technical', domain: [0, 100, 1], tech: 'rsi', formula: 'rsi14',
      desc: 'Relative-Stärke-Index über 14 Tage. Über 70 gilt als überkauft, unter 30 als überverkauft.', keywords: ['rsi', 'überkauft', 'überverkauft', 'oszillator'], presets: [['< 70', 'lt', 70], ['< 30 (überverkauft)', 'lt', 30], ['40–70', 'between', 40, 70]] }),
    n('macd', { col: 'macdHist', group: 'technical', unit: 'pct', label: 'MACD-Histogramm', short: 'MACD', en: 'MACD', source: 'technical', domain: [-0.05, 0.05, 0.001], pro: true, formula: 'macdHist',
      desc: 'MACD (12/26) minus Signallinie (9), in Prozent des Kurses. Positiv = aufwärts gerichtetes Momentum.', keywords: ['macd', 'signal'], presets: [['MACD über Signal', 'gt', 0]] }),
    // Technical-Produktwelt (technical/data/screener-v1.json): dieselben Werte wie im Technical Screener, gerechnet auf
    // Tages-OHLCV mit den Technical-Engines; hier nur uebernommen. Fehlt ein Titel dort oder ist er aelter als 7 Tage: leer.
    n('atr', { col: 'twAtr', group: 'technical', unit: 'pct', label: 'ATR (14) in % des Kurses', short: 'ATR %', en: 'ATR', source: 'technicalWorld', domain: [0, 0.25, 0.005], better: -1,
      desc: 'Durchschnittliche Tagesspanne (Average True Range nach Wilder, 14 Tage) im Verhältnis zum Kurs – ein Maß für die übliche Schwankung.', keywords: ['atr', 'average true range', 'volatilität', 'spanne'], presets: [['< 3 %', 'lt', 0.03], ['> 6 %', 'gt', 0.06]] }),
    n('aboveEma200', { col: 'twEma200', group: 'technical', kind: 'bool', label: 'Kurs über EMA 200', short: 'Über EMA 200', en: 'Above EMA 200', source: 'technicalWorld',
      desc: 'Schluss über dem exponentiellen 200-Tage-Durchschnitt aus der Vollhistorie. Nur wenn der Startwert eingeschwungen ist (Fehlerschranke ≤ 0,1 % des Kurses); sonst leer.', keywords: ['ema 200', 'ema200', 'exponentieller durchschnitt', '200-tage-ema'] }),
    n('distEma200', { col: 'twDistEma200', group: 'technical', unit: 'pct', label: 'Abstand zur EMA 200', short: 'Abst. EMA 200', en: 'Distance to EMA 200', source: 'technicalWorld', domain: [-0.6, 1, 0.01],
      desc: 'Schluss im Verhältnis zur EMA 200 (Vollhistorie, eingeschwungen).', keywords: ['ema 200', 'abstand ema'], presets: [['über 0 %', 'gt', 0], ['0 bis 10 %', 'between', 0, 0.1]] }),
    n('adx', { col: 'twAdx', group: 'technical', unit: 'num', label: 'ADX (14) – Trendstärke', short: 'ADX', en: 'ADX', source: 'technicalWorld', domain: [0, 80, 1],
      desc: 'Average Directional Index nach Wilder: Stärke eines Trends unabhängig von der Richtung. Über 25 gilt als ausgeprägter Trend.', keywords: ['adx', 'trendstärke', 'trend'], presets: [['> 25 (starker Trend)', 'gt', 25], ['< 20 (trendlos)', 'lt', 20]] }),
    n('supertrendUp', { col: 'twSt', group: 'technical', kind: 'bool', label: 'Supertrend (10, 3) aufwärts', short: 'Supertrend ↑', en: 'Supertrend Up', source: 'technicalWorld',
      desc: 'Der Schluss liegt über der Supertrend-Linie (Mitte der Tagesspanne ± 3 ATR mit Nachziehregel).', keywords: ['supertrend', 'trendfolge'] }),
    n('psarUp', { col: 'twPsar', group: 'technical', kind: 'bool', label: 'Parabolic SAR aufwärts', short: 'SAR ↑', en: 'Parabolic SAR Up', source: 'technicalWorld', pro: true,
      desc: 'Der Parabolic SAR (Wilder, 0,02/0,2) liegt unter dem Kurs.', keywords: ['parabolic sar', 'sar', 'stop and reverse'] }),
    n('aboveCloud', { col: 'twCloud', group: 'technical', kind: 'bool', label: 'Kurs über der Ichimoku-Wolke', short: 'Über Wolke', en: 'Above Ichimoku Cloud', source: 'technicalWorld',
      desc: 'Schluss über beiden Wolkenlinien (Senkou A/B, 9/26/52, um 26 Tage verschoben; ohne die nicht kausale Chikou-Linie).', keywords: ['ichimoku', 'wolke', 'kumo', 'cloud'] }),
    n('stochK', { col: 'twStoch', group: 'technical', unit: 'num', label: 'Stochastik %K (14, 3)', short: 'Stochastik', en: 'Stochastic %K', source: 'technicalWorld', domain: [0, 100, 1],
      desc: 'Lage des Schlusskurses in der Spanne der letzten 14 Tage, geglättet. Über 80 überkauft, unter 20 überverkauft.', keywords: ['stochastik', 'stochastic', '%k'], presets: [['< 20', 'lt', 20], ['> 80', 'gt', 80]] }),
    n('cci20', { col: 'twCci', group: 'technical', unit: 'num', label: 'CCI (20)', en: 'CCI', source: 'technicalWorld', domain: [-300, 300, 5], pro: true,
      desc: 'Commodity Channel Index: Abstand des typischen Kurses zu seinem Mittel in Vielfachen der mittleren Abweichung.', keywords: ['cci', 'commodity channel index'], presets: [['< −100', 'lt', -100], ['> 100', 'gt', 100]] }),
    n('williamsR', { col: 'twWr', group: 'technical', unit: 'num', label: 'Williams %R (14)', short: 'Williams %R', en: 'Williams %R', source: 'technicalWorld', domain: [-100, 0, 1], pro: true,
      desc: 'Abstand des Schlusses zum 14-Tage-Hoch in Prozent der Spanne (−100 bis 0). Unter −80 überverkauft.', keywords: ['williams', '%r'], presets: [['< −80', 'lt', -80], ['> −20', 'gt', -20]] }),
    n('aroonOsc', { col: 'twAroon', group: 'technical', unit: 'num', label: 'Aroon-Oszillator (25)', short: 'Aroon', en: 'Aroon Oscillator', source: 'technicalWorld', domain: [-100, 100, 5], pro: true,
      desc: 'Aroon Up minus Aroon Down: wie frisch das letzte Hoch gegenüber dem letzten Tief ist.', keywords: ['aroon'], presets: [['> 50', 'gt', 50], ['< −50', 'lt', -50]] }),
    n('mfi14', { col: 'twMfi', group: 'technical', unit: 'num', label: 'Money Flow Index (14)', short: 'MFI', en: 'Money Flow Index', source: 'technicalWorld', domain: [0, 100, 1], pro: true,
      desc: 'Volumengewichteter RSI aus typischem Kurs × Volumen.', keywords: ['mfi', 'money flow'], presets: [['< 20', 'lt', 20], ['> 80', 'gt', 80]] }),
    n('cmf20', { col: 'twCmf', group: 'technical', unit: 'num', label: 'Chaikin Money Flow (20)', short: 'CMF', en: 'Chaikin Money Flow', source: 'technicalWorld', domain: [-1, 1, 0.01], pro: true,
      desc: 'Kaufdruck (> 0) oder Verkaufsdruck (< 0) aus Schlusslage in der Tagesspanne × Volumen, über 20 Tage.', keywords: ['cmf', 'chaikin', 'akkumulation', 'geldfluss'], presets: [['> 0', 'gt', 0], ['< 0', 'lt', 0]] }),
    n('bbSqueeze', { col: 'twSqz', group: 'technical', kind: 'bool', label: 'Bollinger-Enge', en: 'Bollinger Squeeze', source: 'technicalWorld',
      desc: 'Breite der Bollinger-Bänder im unteren 20-%-Perzentil der eigenen Historie – Ruhephase vor möglicher Bewegung.', keywords: ['squeeze', 'bollinger', 'enge'] }),
    n('volSpike', { col: 'twSpike', group: 'technical', kind: 'bool', label: 'Volumenspitze (≥ 2× Median)', short: 'Volumenspitze', en: 'Volume Spike', source: 'technicalWorld',
      desc: 'Tagesvolumen mindestens doppelt so hoch wie der Median der vorherigen 20 Tage.', keywords: ['volumen', 'spike', 'volumenspitze'] }),
    n('obvRising', { col: 'twObv', group: 'technical', kind: 'bool', label: 'OBV steigt (20 Tage)', short: 'OBV ↑', en: 'OBV Rising', source: 'technicalWorld', pro: true,
      desc: 'On-Balance-Volume höher als vor 20 Handelstagen.', keywords: ['obv', 'on balance volume'] }),
    n('chartPattern', { col: 'twForm', group: 'technical', kind: 'enum', multi: true, label: 'Chartformation (erkannt oder bestätigt)', short: 'Formation', en: 'Chart Pattern', source: 'technicalWorld',
      desc: 'Formationen aus dem Technical Screener: Dreiecke, Flaggen, Wimpel, Keile, Doppelböden/-tops, Schulter-Kopf-Schulter, Kanäle, Trendlinien, Ausbrüche, Kurslücken. Erkannt nur aus bestätigten Swing-Punkten, ohne Blick in die Zukunft.', keywords: ['formation', 'chartmuster', 'dreieck', 'flagge', 'keil', 'doppelboden', 'breakout', 'ausbruch', 'pattern'] }),
    n('chartPatternOpen', { col: 'twFormO', group: 'technical', kind: 'enum', multi: true, label: 'Chartformation offen (noch ohne Ausbruch)', short: 'Formation offen', en: 'Open Chart Pattern', source: 'technicalWorld', pro: true,
      desc: 'Erkannte Formationen, deren Ausbruch noch aussteht – etwa ein symmetrisches Dreieck mit offener Richtung oder ein vorläufiger Kanal aus vier Swing-Punkten.', keywords: ['formation offen', 'vor dem ausbruch', 'in bildung'] }),
    n('chartPatternConfirmed', { col: 'twFormC', group: 'technical', kind: 'enum', multi: true, label: 'Chartformation bestätigt', short: 'Formation bestätigt', en: 'Confirmed Chart Pattern', source: 'technicalWorld', pro: true,
      desc: 'Nur Formationen, deren Bestätigungsregel (z. B. Schluss über der Ausbruchslinie) erfüllt ist.', keywords: ['formation bestätigt', 'ausbruch bestätigt', 'confirmed'] }),
    n('bollinger', { col: 'bollB', group: 'technical', unit: 'num', label: 'Bollinger %B', en: 'Bollinger Bands', source: 'technical', domain: [-0.5, 1.5, 0.01], pro: true, formula: 'bollB',
      desc: 'Lage des Kurses in den Bollinger-Bändern (20/2): 0 = unteres, 1 = oberes Band.', keywords: ['bollinger', 'bands', 'bänder'], presets: [['Über oberem Band', 'gt', 1], ['Unter unterem Band', 'lt', 0]] }),
    n('volatility', { col: 'vol252', group: 'technical', unit: 'pct', label: 'Volatilität (1 Jahr)', short: 'Volatilität', en: 'Volatility', source: 'technical', domain: [0, 1.5, 0.01], better: -1,
      desc: 'Annualisierte Schwankungsbreite der Tagesrenditen über ein Jahr.', keywords: ['volatility', 'volatilität', 'schwankung', 'risiko'], presets: [['< 30 %', 'lt', 0.3], ['< 50 %', 'lt', 0.5]] }),
    n('relativeVolume', { col: 'relVol', group: 'technical', unit: 'x', label: 'Relatives Volumen', en: 'Relative Volume', source: 'technical', domain: [0, 3, 0.05],
      desc: 'Ø Volumen der letzten 20 Tage im Verhältnis zu den letzten 60 Tagen.', keywords: ['relative volume', 'rvol', 'volumen'], presets: [['> 1,2', 'gt', 1.2], ['> 1,5', 'gt', 1.5]] }),
    n('maxDrawdown', { col: 'maxDd', group: 'technical', unit: 'pct', label: 'Max. Drawdown (1 Jahr)', short: 'Max. Drawdown', en: 'Max Drawdown', source: 'technical', domain: [-0.9, 0, 0.01], pro: true, better: 1,
      desc: 'Größter Verlust vom Hoch zum Tief innerhalb eines Jahres.', keywords: ['drawdown', 'verlust', 'risiko'] }),
    // Chartbild (Technical Intelligence, meist Wochenchart). Beschreibt die aktuelle
    // Lage und das Hauptszenario - keine Prognose, keine Handlungsempfehlung.
    n('tiOutlook', { col: 'tiOut', group: 'technical', kind: 'enum', label: 'Chartbild-Ausblick', short: 'Ausblick', en: 'Chart Outlook', source: 'technicalIntelligence', timeframe: '1W',
      desc: 'Richtung des Hauptszenarios im Chartbild (meist Wochenchart, für wenige Titel Tageschart): aufwärts, abwärts, seitwärts oder gemischt. Ein Szenario mit Invalidierung, keine Prognose und keine Wahrscheinlichkeit.', keywords: ['chartbild', 'ausblick', 'outlook', 'szenario', 'technical intelligence'] }),
    n('tiStructure', { col: 'tiStr', group: 'technical', kind: 'enum', label: 'Kursstruktur', en: 'Price Structure', source: 'technicalIntelligence', timeframe: '1W',
      desc: 'Trendphase aus der Abfolge von Hochs und Tiefs im Chart (meist Wochenchart), z. B. „Rücksetzer im Aufwärtstrend“. Beschreibt den Ist-Zustand.', keywords: ['struktur', 'trend', 'dow', 'rücksetzer', 'erholung', 'chartbild'] }),
    n('tiElliottApplicable', { col: 'tiEw', group: 'technical', kind: 'enum', label: 'Elliott-Strukturklarheit', short: 'Elliott-Klarheit', en: 'Elliott Structure Clarity', source: 'technicalIntelligence', timeframe: '1W', pro: true,
      desc: 'Experimentell: Wie eindeutig sich der Kursverlauf als Elliott-Wellenstruktur lesen lässt. Für die meisten Titel gibt es keine belastbare Zählung („Niedrig“). Nicht von Experten validiert, fließt nicht in den Ausblick ein, keine Prognose.', keywords: ['elliott', 'wellen', 'wave', 'experimentell', 'chartbild'] }),

    // Supertrader (Plan §7 Z5): Spalten aus dem veroeffentlichten Kandidatenstand (scripts/supertrader/source-faithful/product/screener-export.mjs).
    // Research, keine Empfehlung; keine eigene Berechnung im Screener.
    n('stMethods', { col: 'stMeth', group: 'technical', kind: 'enum', multi: true, label: 'Supertrader-Methode', short: 'Methode', en: 'Supertrader Method', source: 'supertrader', timeframe: '1D', pro: true,
      desc: 'Methoden aus Supertrader, deren veröffentlichter Kandidatenstand die Aktie führt (alle 13 Methoden). Research, keine Empfehlung.', keywords: ['supertrader', 'methode', 'minervini', 'vcp', 'can slim', 'kandidat'] }),
    n('stV1', { col: 'stV1', group: 'technical', kind: 'enum', multi: true, label: 'Supertrader V1-Methode', short: 'V1-Methode', en: 'Supertrader V1 Method', source: 'supertrader', timeframe: '1D', pro: true,
      desc: 'Nur die fünf Methoden der ersten Version (V1), die die Aktie führen. Die übrigen Methoden sind in Forschung. Research, keine Empfehlung.', keywords: ['supertrader', 'v1', 'methode'] }),
    n('stStage', { col: 'stStage', group: 'technical', kind: 'enum', label: 'Supertrader-Stufe', short: 'Stufe', en: 'Supertrader Stage', source: 'supertrader', timeframe: '1D', pro: true,
      desc: 'Höchste Stufe, die eine Methode für die Aktie erreicht: Chart-Kandidat, bestätigtes Setup oder durchgerechneter Plan. Research, keine Empfehlung.', keywords: ['supertrader', 'stufe', 'setup', 'kandidat'] }),

    // ---------------- ANALYSTEN & ESTIMATES ----------------
    n('revenueEstimates', { group: 'analysts', unit: 'usd', label: 'Umsatzschätzungen', en: 'Revenue Estimates', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['revenue', 'estimates', 'schätzung'] }),
    n('epsEstimates', { group: 'analysts', unit: 'usd', label: 'EPS-Schätzungen', en: 'EPS Estimates', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['eps', 'estimates'] }),
    n('epsRevision30', { group: 'analysts', unit: 'pct', label: 'EPS-Revision 30 Tage', en: 'EPS Revision 30D', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['revision', 'eps'] }),
    n('epsRevision90', { group: 'analysts', unit: 'pct', label: 'EPS-Revision 90 Tage', en: 'EPS Revision 90D', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['revision', 'eps'] }),
    n('analystConsensus', { group: 'analysts', kind: 'enum', label: 'Analystenkonsens', en: 'Analyst Consensus', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['konsens', 'rating', 'analyst'] }),
    n('priceTargetUpside', { group: 'analysts', unit: 'pct', label: 'Abstand zum mittleren Analysten-Kursziel', en: 'Price Target Upside', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['kursziel', 'target', 'upside'] }),
    n('estimateDispersion', { group: 'analysts', unit: 'pct', label: 'Streuung der Schätzungen', en: 'Estimate Dispersion', source: 'estimates', available: false, reason: NO_ESTIMATES, keywords: ['dispersion', 'streuung'] }),

    // ---------------- VISION UNIVERSE ----------------
    n('quantScore', { group: 'vu', unit: 'score', label: 'Quant Score', en: 'Quant Score', source: 'factor', available: false, reason: WITHHELD, keywords: ['quant', 'score'] }),
    n('qualityFactor', { col: 'fQuality', group: 'vu', unit: 'score', label: 'Qualitätsfaktor', en: 'Quality Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Qualität aus Quant V2 (0–100, im Branchenvergleich). Einzelfaktor, kein Gesamturteil.', keywords: ['quality', 'qualität', 'faktor', 'quant'], presets: [['≥ 70', 'gte', 70], ['≥ 80', 'gte', 80]] }),
    n('growthFactor', { col: 'fGrowth', group: 'vu', unit: 'score', label: 'Wachstumsfaktor', en: 'Growth Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Wachstum aus Quant V2 (0–100).', keywords: ['growth', 'wachstum', 'faktor', 'quant'], presets: [['≥ 70', 'gte', 70]] }),
    n('momentumFactor', { col: 'fMomentum', group: 'vu', unit: 'score', label: 'Momentumfaktor', en: 'Momentum Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Momentum aus Quant V2 (0–100).', keywords: ['momentum', 'faktor', 'quant'], presets: [['≥ 70', 'gte', 70]] }),
    n('valueFactor', { col: 'fValue', group: 'vu', unit: 'score', label: 'Bewertungsfaktor', en: 'Value Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Bewertung aus Quant V2 (0–100). Hoch = günstiger im Vergleich.', keywords: ['value', 'bewertung', 'faktor', 'quant'], presets: [['≥ 70', 'gte', 70]] }),
    n('profitabilityFactor', { col: 'fProfitability', group: 'vu', unit: 'score', label: 'Profitabilitätsfaktor', en: 'Profitability Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Profitabilität aus Quant V2 (0–100).', keywords: ['profitability', 'profitabilität', 'faktor', 'quant'], presets: [['≥ 70', 'gte', 70]] }),
    n('revisionsFactor', { col: 'fRevisions', group: 'vu', unit: 'score', label: 'Revisionsfaktor', en: 'Revisions Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Schätzungsrevisionen aus Quant V2.', keywords: ['revisions', 'revision', 'faktor'] }),
    n('factorCoverage', { col: 'fAvail', group: 'vu', since: '2026-11-09', unit: 'num', label: 'Bewertete Faktoren (von 7)', short: 'Faktoren mit Wert', en: 'Available Factors', source: 'factor', domain: [0, 7, 1],
      desc: 'Wie viele der sieben Quant-Faktoren für diesen Titel einen Wert tragen (wie im Quant-Screener). Kein Qualitätsurteil, sondern Datenabdeckung.', keywords: ['faktoren', 'abdeckung', 'available factors'], presets: [['alle 7', 'gte', 7], ['mindestens 5', 'gte', 5]] }),
    n('riskFactor', { col: 'fRisk', group: 'vu', unit: 'score', label: 'Risikofaktor', en: 'Risk Factor', source: 'factor', domain: [0, 100, 1], better: 1,
      desc: 'Faktorevidenz Risiko aus Quant V2 (0–100). Hoch = geringeres Risiko im Vergleich.', keywords: ['risk', 'risiko', 'faktor', 'quant'], presets: [['≥ 60', 'gte', 60]] }),
    n('scoreMomentum', { group: 'vu', unit: 'score', label: 'Score-Momentum', en: 'Score Momentum', source: 'factor', available: false, reason: NO_METHOD, keywords: ['score momentum'] }),
    n('opportunityScore', { group: 'vu', unit: 'score', label: 'Opportunity Score', en: 'Opportunity Score', source: 'factor', available: false, reason: NO_METHOD, keywords: ['opportunity', 'chance'] }),
    n('regimeFit', { group: 'vu', unit: 'score', label: 'Market Regime Fit', en: 'Market Regime Fit', source: 'factor', available: false, reason: NO_METHOD, keywords: ['regime', 'markt'] }),
    // ---------------- TECHNICAL-SCREENER (Owner 09.11.2026: alle Technical-Kriterien auch im Hauptscreener) ----------------
    // Erzeugt aus dem Technical-Katalog (quant/engines/technical/technical-query.js, Tageschart); Werte aus
    // technical/data/screener-v1.json, im Universum nur uebernommen (products/screener/producer/build-universe.mjs, TQ_COLUMNS).
    n("aboveSma150", {col: 'tqAboveSma150',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Kurs über SMA 150',short: 'Kurs über SMA 150', sub: 'Trend · wie im Technical-Screener', available: true, en: 'aboveSma150',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['abovesma150','trend']}),
    n("sma150AboveSma200", {col: 'tqSma150AboveSma200',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'SMA 150 über SMA 200',short: 'SMA 150 über SMA 200', sub: 'Trend · wie im Technical-Screener', available: true, en: 'sma150AboveSma200',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['sma150abovesma200','trend']}),
    n("sma50AboveSma150", {col: 'tqSma50AboveSma150',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'SMA 50 über SMA 150',short: 'SMA 50 über SMA 150', sub: 'Trend · wie im Technical-Screener', available: true, en: 'sma50AboveSma150',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['sma50abovesma150','trend']}),
    n("distSma150", {col: 'tqDistSma150',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Abstand zur SMA 150',short: 'Abstand zur SMA 150', sub: 'Trend · wie im Technical-Screener', available: true, en: 'distSma150',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['distsma150','trend']}),
    n("sma200Rising", {col: 'tqSma200Rising',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'SMA 200 steigt (gegenüber vor einem Monat)',short: 'SMA 200 steigt', sub: 'Trend · wie im Technical-Screener', available: true, en: 'sma200Rising',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['sma200rising','trend']}),
    n("sma200Slope21", {col: 'tqSma200Slope21',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Veränderung der SMA 200 über einen Monat',short: 'SMA 200: Steigung 1 Monat', sub: 'Trend · wie im Technical-Screener', available: true, en: 'sma200Slope21',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['sma200slope21','trend']}),
    n("aboveEma20", {col: 'tqAboveEma20',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Kurs über EMA 20',short: 'Kurs über EMA 20', sub: 'Trend · wie im Technical-Screener', available: true, en: 'aboveEma20',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['aboveema20','trend']}),
    n("aboveEma50", {col: 'tqAboveEma50',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Kurs über EMA 50',short: 'Kurs über EMA 50', sub: 'Trend · wie im Technical-Screener', available: true, en: 'aboveEma50',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['aboveema50','trend']}),
    n("structure", {col: 'tqStructure',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',label: 'Marktstruktur (Swings)',short: 'Marktstruktur', sub: 'Trend · wie im Technical-Screener', available: true, en: 'structure',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['structure','trend']}),
    n("newLow52w", {col: 'tqNewLow52w',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Neues 52-Wochen-Tief: Tagestief auf dem tiefsten Tagestief der letzten 52 Wochen',short: 'Neues 52-Wochen-Tief', sub: 'Hochs · wie im Technical-Screener', available: true, en: 'newLow52w',source: 'technicalWorld',timeframe: '1D',desc: 'Hochs · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['newlow52w','hochs']}),
    n("newHigh200w", {col: 'tqNewHigh200w',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Neues 200-Wochen-Hoch (Wochenschluss)',short: 'Neues 200-Wochen-Hoch', sub: 'Hochs · wie im Technical-Screener', available: true, en: 'newHigh200w',source: 'technicalWorld',timeframe: '1D',desc: 'Hochs · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['newhigh200w','hochs']}),
    n("distHigh200w", {col: 'tqDistHigh200w',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Abstand zum 200-Wochen-Schlusshoch',short: 'Abstand zum 200-Wochen-Schlusshoch', sub: 'Hochs · wie im Technical-Screener', available: true, en: 'distHigh200w',source: 'technicalWorld',timeframe: '1D',desc: 'Hochs · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['disthigh200w','hochs']}),
    n("roc21", {col: 'tqRoc21',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Kursänderung 21 Tage (ROC)',short: 'Kursänderung 21 Tage', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'roc21',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['roc21','momentum']}),
    n("roc63", {col: 'tqRoc63',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Kursänderung 63 Tage (ROC, 3 Monate)',short: 'Kursänderung 63 Tage', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'roc63',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['roc63','momentum']}),
    n("roc126", {col: 'tqRoc126',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Kursänderung 126 Tage (ROC, 6 Monate)',short: 'Kursänderung 126 Tage', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'roc126',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['roc126','momentum']}),
    n("roc252", {col: 'tqRoc252',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Kursänderung 252 Tage (ROC, 12 Monate)',short: 'Kursänderung 252 Tage', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'roc252',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['roc252','momentum']}),
    n("connorsRsi", {col: 'tqConnorsRsi',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Connors RSI (3/2/100)',short: 'Connors RSI', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'connorsRsi',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['connorsrsi','momentum']}),
    n("zScore20", {col: 'tqZScore20',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Z-Score 20 (Abstand zum 20-Tage-Mittel in Standardabweichungen)',short: 'Z-Score 20', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'zScore20',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['zscore20','momentum']}),
    n("elderImpulse", {col: 'tqElderImpulse',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Elder Impulse (+1 grün, 0 blau, −1 rot)',short: 'Elder Impulse', sub: 'Momentum · wie im Technical-Screener', available: true, en: 'elderImpulse',source: 'technicalWorld',timeframe: '1D',desc: 'Momentum · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['elderimpulse','momentum']}),
    n("vortexBull", {col: 'tqVortexBull',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Vortex: VI+ über VI− (14)',short: 'Vortex: VI+ über VI−', sub: 'Trend · wie im Technical-Screener', available: true, en: 'vortexBull',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['vortexbull','trend']}),
    n("hmaRising", {col: 'tqHmaRising',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Hull MA 20 steigt',short: 'Hull MA 20 steigt', sub: 'Trend · wie im Technical-Screener', available: true, en: 'hmaRising',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['hmarising','trend']}),
    n("distChandelierLong", {col: 'tqDistChandelierLong',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Abstand zum Chandelier-Stop (lang, 22/3)',short: 'Abstand zum Chandelier-Stop', sub: 'Trend · wie im Technical-Screener', available: true, en: 'distChandelierLong',source: 'technicalWorld',timeframe: '1D',desc: 'Trend · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['distchandelierlong','trend']}),
    n("newHigh20d", {col: 'tqNewHigh20d',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Schluss über dem 20-Tage-Hoch (Donchian-Ausbruch)',short: 'Schluss über dem 20-Tage-Hoch', sub: 'Hochs · wie im Technical-Screener', available: true, en: 'newHigh20d',source: 'technicalWorld',timeframe: '1D',desc: 'Hochs · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['newhigh20d','hochs']}),
    n("newLow20d", {col: 'tqNewLow20d',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Schluss unter dem 20-Tage-Tief (Donchian-Ausbruch)',short: 'Schluss unter dem 20-Tage-Tief', sub: 'Hochs · wie im Technical-Screener', available: true, en: 'newLow20d',source: 'technicalWorld',timeframe: '1D',desc: 'Hochs · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['newlow20d','hochs']}),
    n("choppiness14", {col: 'tqChoppiness14',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Choppiness Index 14 (unter 38,2 Trend, über 61,8 seitwärts)',short: 'Choppiness Index 14', sub: 'Volatilität · wie im Technical-Screener', available: true, en: 'choppiness14',source: 'technicalWorld',timeframe: '1D',desc: 'Volatilität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['choppiness14','volatilität']}),
    n("histVol20", {col: 'tqHistVol20',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Historische Volatilität 20 Tage (annualisiert)',short: 'Historische Volatilität 20 Tage', sub: 'Volatilität · wie im Technical-Screener', available: true, en: 'histVol20',source: 'technicalWorld',timeframe: '1D',desc: 'Volatilität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['histvol20','volatilität']}),
    n("ulcer14", {col: 'tqUlcer14',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Ulcer Index 14 (Rückschlagsrisiko)',short: 'Ulcer Index 14', sub: 'Volatilität · wie im Technical-Screener', available: true, en: 'ulcer14',source: 'technicalWorld',timeframe: '1D',desc: 'Volatilität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['ulcer14','volatilität']}),
    n("rs3m", {col: 'tqRs3m',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Relative Stärke 3 Monate ggü. S&P 500 (SPY)',short: 'Rel. Stärke 3 M. ggü. SPY', sub: 'Relative Stärke · wie im Technical-Screener', available: true, en: 'rs3m',source: 'technicalWorld',timeframe: '1D',desc: 'Relative Stärke · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['rs3m','relative stärke']}),
    n("rs6m", {col: 'tqRs6m',group: 'technicalWorld', since: '2026-11-09',unit: 'pct',label: 'Relative Stärke 6 Monate ggü. S&P 500 (SPY)',short: 'Rel. Stärke 6 M. ggü. SPY', sub: 'Relative Stärke · wie im Technical-Screener', available: true, en: 'rs6m',source: 'technicalWorld',timeframe: '1D',desc: 'Relative Stärke · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['rs6m','relative stärke']}),
    n("rsPositive", {col: 'tqRsPositive',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Positive relative Stärke (6 Monate)',short: 'Positive relative Stärke', sub: 'Relative Stärke · wie im Technical-Screener', available: true, en: 'rsPositive',source: 'technicalWorld',timeframe: '1D',desc: 'Relative Stärke · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['rspositive','relative stärke']}),
    n("volAboveAvg", {col: 'tqVolAboveAvg',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Volumen über Durchschnitt',short: 'Volumen über Durchschnitt', sub: 'Volumen · wie im Technical-Screener', available: true, en: 'volAboveAvg',source: 'technicalWorld',timeframe: '1D',desc: 'Volumen · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['volaboveavg','volumen']}),
    n("insideBar", {col: 'tqInsideBar',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Inside Bar (Hoch und Tief innerhalb des Vortags)',short: 'Inside Bar', sub: 'Volatilität · wie im Technical-Screener', available: true, en: 'insideBar',source: 'technicalWorld',timeframe: '1D',desc: 'Volatilität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['insidebar','volatilität']}),
    n("nr7", {col: 'tqNr7',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'NR7 (engste Tagesspanne der letzten 7 Tage)',short: 'NR7', sub: 'Volatilität · wie im Technical-Screener', available: true, en: 'nr7',source: 'technicalWorld',timeframe: '1D',desc: 'Volatilität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['nr7','volatilität']}),
    n("candleBullish", {col: 'tqCandleBullish',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',multi: true,label: 'Bullisches Kerzenmuster am Stichtag',short: 'Bullische Kerze', sub: 'Kerzenmuster · wie im Technical-Screener', available: true, en: 'candleBullish',source: 'technicalWorld',timeframe: '1D',desc: 'Kerzenmuster · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['candlebullish','kerzenmuster']}),
    n("candleBearish", {col: 'tqCandleBearish',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',multi: true,label: 'Bärisches Kerzenmuster am Stichtag',short: 'Bärische Kerze', sub: 'Kerzenmuster · wie im Technical-Screener', available: true, en: 'candleBearish',source: 'technicalWorld',timeframe: '1D',desc: 'Kerzenmuster · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['candlebearish','kerzenmuster']}),
    n("candleNeutral", {col: 'tqCandleNeutral',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',multi: true,label: 'Neutrales Kerzenmuster am Stichtag (Unentschlossenheit)',short: 'Neutrale Kerze', sub: 'Kerzenmuster · wie im Technical-Screener', available: true, en: 'candleNeutral',source: 'technicalWorld',timeframe: '1D',desc: 'Kerzenmuster · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['candleneutral','kerzenmuster']}),
    n("formationConfirmedUp", {col: 'tqFormationConfirmedUp',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',multi: true,label: 'Formation bestätigt, Ausbruch nach oben',short: 'Ausbruch nach oben', sub: 'Chartmuster · wie im Technical-Screener', available: true, en: 'formationConfirmedUp',source: 'technicalWorld',timeframe: '1D',desc: 'Chartmuster · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['formationconfirmedup','chartmuster']}),
    n("formationConfirmedDown", {col: 'tqFormationConfirmedDown',group: 'technicalWorld', since: '2026-11-09',kind: 'enum',multi: true,label: 'Formation bestätigt, Ausbruch nach unten',short: 'Ausbruch nach unten', sub: 'Chartmuster · wie im Technical-Screener', available: true, en: 'formationConfirmedDown',source: 'technicalWorld',timeframe: '1D',desc: 'Chartmuster · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['formationconfirmeddown','chartmuster']}),
    n("goldenCrossDays", {col: 'tqGoldenCrossDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit Golden Cross (SMA 50 kreuzt SMA 200 aufwärts)',short: 'Tage seit Golden Cross', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'goldenCrossDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['goldencrossdays','ereignisse']}),
    n("deathCrossDays", {col: 'tqDeathCrossDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit Death Cross (SMA 50 kreuzt SMA 200 abwärts)',short: 'Tage seit Death Cross', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'deathCrossDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['deathcrossdays','ereignisse']}),
    n("crossAboveSma200Days", {col: 'tqCrossAboveSma200Days',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit Schluss über SMA 200 gekreuzt',short: 'Tage seit Schluss über SMA 200', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'crossAboveSma200Days',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['crossabovesma200days','ereignisse']}),
    n("crossBelowSma200Days", {col: 'tqCrossBelowSma200Days',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit Schluss unter SMA 200 gekreuzt',short: 'Tage seit Schluss unter SMA 200', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'crossBelowSma200Days',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['crossbelowsma200days','ereignisse']}),
    n("rsiExitOversoldDays", {col: 'tqRsiExitOversoldDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit RSI 14 von unten über 30',short: 'Tage seit RSI 14 von unten über 30', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'rsiExitOversoldDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['rsiexitoversolddays','ereignisse']}),
    n("rsiExitOverboughtDays", {col: 'tqRsiExitOverboughtDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit RSI 14 von oben unter 70',short: 'Tage seit RSI 14 von oben unter 70', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'rsiExitOverboughtDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['rsiexitoverboughtdays','ereignisse']}),
    n("newHigh52wDays", {col: 'tqNewHigh52wDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit neuem 52-Wochen-Hoch (prüfbar 18 Tage)',short: 'Tage seit neuem 52-Wochen-Hoch', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'newHigh52wDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['newhigh52wdays','ereignisse']}),
    n("formationNewDays", {col: 'tqFormationNewDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit der jüngsten Formations-Erkennung',short: 'Tage seit neuer Formation', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'formationNewDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['formationnewdays','ereignisse']}),
    n("candleBullDays", {col: 'tqCandleBullDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit einem bullischen Kerzenmuster',short: 'Tage seit bullischer Kerze', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'candleBullDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['candlebulldays','ereignisse']}),
    n("candleBearDays", {col: 'tqCandleBearDays',group: 'technicalWorld', since: '2026-11-09',unit: 'num',label: 'Tage seit einem bärischen Kerzenmuster',short: 'Tage seit bärischer Kerze', sub: 'Ereignisse · wie im Technical-Screener', available: true, en: 'candleBearDays',source: 'technicalWorld',timeframe: '1D',desc: 'Ereignisse · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json). Prüfbar nur innerhalb des Ereignisfensters; außerhalb leer.',keywords: ['candlebeardays','ereignisse']}),
    n("hasVolume", {col: 'tqHasVolume',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Volumendaten vorhanden',short: 'Volumendaten vorhanden', sub: 'Datenqualität · wie im Technical-Screener', available: true, en: 'hasVolume',source: 'technicalWorld',timeframe: '1D',desc: 'Datenqualität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['hasvolume','datenqualität']}),
    n("fresh", {col: 'tqFresh',group: 'technicalWorld', since: '2026-11-09',kind: 'bool',label: 'Kursstand aktuell',short: 'Kursstand aktuell', sub: 'Datenqualität · wie im Technical-Screener', available: true, en: 'fresh',source: 'technicalWorld',timeframe: '1D',desc: 'Datenqualität · dieselbe Berechnung wie im Technical-Screener (Tageschart, technical/data/screener-v1.json).',keywords: ['fresh','datenqualität']})
  ];

  // Leitfrage (Filter-Detail) und Kurzbeschreibung (Bibliothek) in Alltagssprache.
  var COPY = {
    country: ['Wo ist die Aktie gelistet?', 'Land der Primärbörse'], region: ['In welcher Region wird gehandelt?', 'Region der Primärbörse'],
    exchange: ['An welcher Börse wird gehandelt?', 'NASDAQ, NYSE, AMEX …'], sector: ['In welchem Sektor ist das Unternehmen tätig?', 'Technologie, Gesundheit, Finanzen …'],
    industry: ['In welcher Branche genau?', 'SIC-Hauptgruppe der Meldestelle'], ipoYear: ['Seit wann ist die Aktie an der Börse?', 'Jahr des ersten Handelstags'],
    companyType: ['Um welche Wertpapierart handelt es sich?', 'Stammaktie, REIT, ADR …'], index: ['Ist die Aktie in einem großen Index?', 'S&P 500, Nasdaq-100, Dow Jones'],
    marketCap: ['Wie groß ist ein Unternehmen an der Börse?', 'Von Micro bis Mega Cap'], enterpriseValue: ['Was kostet das Unternehmen inklusive Schulden?', 'Marktwert + Schulden − Kasse'],
    price: ['Wie hoch ist der Aktienkurs?', 'Letzter Schlusskurs'], avgVolume: ['Wie viele Aktien werden täglich gehandelt?', 'Liquidität in Stück'],
    dollarVolume: ['Wie viel Geld wird täglich umgesetzt?', 'Liquidität in Dollar'], beta: ['Wie stark schwankt die Aktie mit dem Markt?', 'Marktsensitivität'],
    revenue: ['Wie viel Umsatz macht das Unternehmen?', 'Letzte zwölf Monate'],
    revenueGrowth: ['Wie stark wächst der Umsatz eines Unternehmens?', 'Letzte zwölf Monate ggü. Vorjahr'], revenueCagr3: ['Wie stark ist der Umsatz über drei Jahre gewachsen?', 'Jährliche Wachstumsrate (CAGR)'],
    revenueCagr10: ['Wie beständig wächst der Umsatz langfristig?', 'CAGR über zehn Jahre'], epsGrowth: ['Wächst der Gewinn je Aktie?', 'Letztes Geschäftsjahr ggü. Vorjahr'],
    epsCagr3: ['Wie stark ist der Gewinn je Aktie über drei Jahre gewachsen?', 'Jährliche Wachstumsrate'], netIncomeGrowth: ['Wächst der Gewinn?', 'Jahresüberschuss, letzte zwölf Monate'],
    fcfGrowth: ['Wächst der freie Cashflow?', 'Letztes Geschäftsjahr ggü. Vorjahr'], marginExpansion: ['Werden die Margen besser?', 'Operative Marge, Veränderung 3 Jahre'],
    grossMargin: ['Wie viel bleibt nach den direkten Kosten übrig?', 'Preissetzungsmacht'], operatingMargin: ['Wie profitabel ist das Kerngeschäft?', 'Operatives Ergebnis je Umsatz'],
    netMargin: ['Wie viel Gewinn bleibt vom Umsatz?', 'Jahresüberschuss je Umsatz'], fcfMargin: ['Wie viel freies Geld erwirtschaftet der Umsatz?', 'Free Cashflow je Umsatz'],
    freeCashFlow: ['Wie viel freies Geld verdient das Unternehmen?', 'Letzte zwölf Monate'], eps: ['Wie viel Gewinn entfällt auf eine Aktie?', 'Verwässert, letzte zwölf Monate'],
    roe: ['Wie gut verzinst sich das Eigenkapital?', 'Return on Equity'], roa: ['Wie effizient arbeitet das gesamte Vermögen?', 'Return on Assets'],
    roic: ['Wie gut verzinst sich das eingesetzte Kapital?', 'Return on Invested Capital'], cashConversion: ['Kommt der Gewinn als Geld an?', 'Operativer Cashflow je Gewinn'],
    debtToEquity: ['Wie hoch ist die Verschuldung?', 'Schulden im Verhältnis zum Eigenkapital'], netDebtEbitda: ['Wie schnell wären die Schulden getilgt?', 'Jahre operativen Ergebnisses'],
    interestCoverage: ['Wie oft deckt das operative Ergebnis die Zinsen?', 'Operatives Ergebnis je Zinsaufwand'], piotroski: ['Wie viele der neun Piotroski-Prüfpunkte sind erfüllt?', 'Rechengröße 0–9, keine Einstufung'],
    currentRatio: ['Wie stehen Umlaufvermögen und kurzfristige Schulden zueinander?', 'Umlaufvermögen je kurzfristige Verbindlichkeiten'], altmanZ: ['Wie lautet der Altman-Z-Wert aus der Bilanz?', 'Rechengröße aus Buchwerten, keine Einstufung'],
    dividendGrowth: ['Wie hat sich die Dividende je Aktie verändert?', 'Letztes Geschäftsjahr ggü. Vorjahr'], dividendYield: ['Wie viel Dividende gibt es im Verhältnis zum Kurs?', 'Gezahlte Dividende ÷ Börsenwert'], dividendStreak: ['Wie viele Jahre in Folge stieg die Dividende?', 'Split-bereinigt, ab Beginn der SEC-Daten'],
    shareholderPayout: ['Wie viel vom freien Cashflow geht an die Aktionäre?', 'Dividenden und Rückkäufe je Free Cashflow'],
    cash: ['Wie viel Geld liegt in der Kasse?', 'Zahlungsmittel'], netCash: ['Mehr Geld als Schulden?', 'Kasse ohne kurzfristige Anlagen minus Finanzschulden'], totalDebt: ['Wie viele Schulden hat das Unternehmen?', 'Kurz- und langfristig'],
    pe: ['Wie teuer ist der Gewinn?', 'Kurs-Gewinn-Verhältnis'], peg: ['Ist das KGV durch Wachstum gedeckt?', 'KGV je Prozent EPS-Wachstum'], ps: ['Wie teuer ist der Umsatz?', 'Kurs-Umsatz-Verhältnis'],
    pb: ['Wie teuer ist das Eigenkapital?', 'Kurs-Buchwert-Verhältnis'], evSales: ['Wie teuer ist der Umsatz inklusive Schulden?', 'EV / Umsatz'],
    evEbitda: ['Wie teuer ist das operative Ergebnis?', 'EV / EBITDA'], pFcf: ['Wie teuer ist der freie Cashflow?', 'Kurs / Free Cashflow'], fcfYield: ['Welche Cashflow-Rendite bietet der Kurs?', 'Free Cashflow / Marktwert'],
    perf1d: ['Wie hat sich der Kurs heute entwickelt?', 'Letzter Handelstag'], perf1w: ['Wie war die letzte Woche?', 'Fünf Handelstage'], perf1m: ['Wie war der letzte Monat?', 'Kursveränderung'],
    perf3m: ['Wie waren die letzten drei Monate?', 'Kursveränderung'], perf6m: ['Wie waren die letzten sechs Monate?', 'Mittelfristiges Momentum'], perfYtd: ['Wie läuft das Jahr bisher?', 'Seit Jahresbeginn'],
    perf1y: ['Wie war das letzte Jahr?', 'Zwölf Monate'], relativeStrength: ['Wie lief die Aktie gegenüber dem Markt?', 'Kursentwicklung gegenüber dem Markt, 6 Monate'],
    relativeStrengthPct: ['Wie stark ist die Aktie im Vergleich zu allen anderen?', 'Rang 0–100 im Universum'], momentumPct: ['Wie stark ist das Momentum im Vergleich?', 'Rang 0–100 im Universum'],
    priceVsSma20: ['Wie steht der Kurs zum kurzfristigen Trend?', 'Aktueller Kurs vs. 20-Tage-Durchschnitt'], priceVsSma50: ['Wie steht der Kurs zum mittelfristigen Trend?', 'Aktueller Kurs vs. 50-Tage-Durchschnitt'],
    priceVsSma100: ['Wie steht der Kurs zum 100-Tage-Trend?', 'Aktueller Kurs vs. 100-Tage-Durchschnitt'], priceVsSma200: ['Wie steht der aktuelle Kurs zum langfristigen Trend?', 'Aktueller Kurs vs. SMA 200'],
    sma50VsSma200: ['Liegt der mittelfristige über dem langfristigen Trend?', 'Golden / Death Cross'], priceVsEma21: ['Wie steht der Kurs zum exponentiellen Durchschnitt?', 'Exponential Moving Average (21)'],
    distance52wHigh: ['Wie nah ist die Aktie am Jahreshoch?', 'Abstand zum 52-Wochen-Hoch'], distance52wLow: ['Wie weit ist die Aktie vom Jahrestief entfernt?', 'Abstand zum 52-Wochen-Tief'],
    newHigh52w: ['Steht die Aktie auf einem neuen Jahreshoch?', 'Höchster Schluss seit 52 Wochen'], rsi: ['Ist die Aktie überkauft oder überverkauft?', 'Relative-Stärke-Index (14)'],
    macd: ['Dreht das Momentum?', 'Trendfolge und Momentum'], bollinger: ['Wo steht der Kurs in seinem Schwankungsband?', 'Volatilität und Ausbrüche'],
    volatility: ['Wie stark schwankt die Aktie?', 'Historische Schwankung'], relativeVolume: ['Wird gerade mehr gehandelt als üblich?', 'Volumen 20 vs. 60 Tage'],
    maxDrawdown: ['Wie tief ist die Aktie im letzten Jahr gefallen?', 'Größter Verlust vom Hoch'],
    qualityFactor: ['Wie stark ist die Qualität im Branchenvergleich?', 'Quant-V2-Faktorevidenz'], growthFactor: ['Wie stark ist das Wachstum im Branchenvergleich?', 'Quant-V2-Faktorevidenz'],
    momentumFactor: ['Wie stark ist das Momentum im Branchenvergleich?', 'Quant-V2-Faktorevidenz'], valueFactor: ['Wie günstig ist die Bewertung im Vergleich?', 'Quant-V2-Faktorevidenz'],
    profitabilityFactor: ['Wie profitabel im Branchenvergleich?', 'Quant-V2-Faktorevidenz'], revisionsFactor: ['Werden Schätzungen angehoben?', 'Quant-V2-Faktorevidenz'],
    riskFactor: ['Wie gering ist das Risiko im Vergleich?', 'Quant-V2-Faktorevidenz']
  };

  var BY_ID = {};
  FIELDS.forEach(function (f) {
    if (COPY[f.id]) { f.question = COPY[f.id][0]; f.sub = COPY[f.id][1]; }
    if (!f.sub) f.sub = f.available ? (f.desc || '') : 'Daten folgen';
    if (f.available === undefined) f.available = true;
    if (!f.short) f.short = f.label;
    f.pro = !!(f.pro || (GROUPS.filter(function (g) { return g.id === f.group; })[0] || {}).pro);
    BY_ID[f.id] = f;
  });

  // ---------------------------------------------------------------- Enums
  var ENUM_LABELS = {
    country: { US: 'USA', DE: 'Deutschland', AT: 'Österreich', CH: 'Schweiz', FR: 'Frankreich', NL: 'Niederlande', BE: 'Belgien', IT: 'Italien',
      ES: 'Spanien', PT: 'Portugal', GB: 'Großbritannien', SE: 'Schweden', DK: 'Dänemark', FI: 'Finnland', NO: 'Norwegen' },
    region: { NA: 'Nordamerika', EU: 'Europa' },
    companyType: { EQUITY_COMMON: 'Stammaktie', REIT: 'REIT', SPAC: 'SPAC', TRUST: 'Trust', ADR: 'ADR' },
    index: { SP500: 'S&P 500', SPX: 'S&P 500', NDX: 'Nasdaq-100', DJIA: 'Dow Jones' },
    // Wortlaut wie im Chartbild (quant/engines/technical/ti/explain.js)
    tiOutlook: { BULLISH: 'Aufwärts', BEARISH: 'Abwärts', NEUTRAL: 'Seitwärts', MIXED: 'Gemischt' },
    tiStructure: { UPTREND_ADVANCING: 'Aufwärtstrend intakt', CORRECTION_IN_UPTREND: 'Rücksetzer im Aufwärtstrend', DOWNTREND_ADVANCING: 'Abwärtstrend intakt',
      RALLY_IN_DOWNTREND: 'Erholung im Abwärtstrend', SIDEWAYS_RANGE: 'Seitwärtsphase', NO_CLEAR_TREND: 'Kein klarer Trend' },
    tiElliottApplicable: { HIGH: 'Hoch', MODERATE: 'Mittel', LOW: 'Niedrig – keine belastbare Zählung' },
    // Technical-Katalog (Wortlaut wie im Technical-Screener)
    "structure": {"BULLISH": "Aufwärtsstruktur", "BEARISH": "Abwärtsstruktur", "RANGE": "Seitwärts", "MIXED": "Gemischt (Hochs und Tiefs widersprechen sich)", "UNDETERMINED": "Unbestimmt (zu wenige Swing-Punkte)"},
    "candleBullish": {"doji": "Doji", "dragonflyDoji": "Libellen-Doji", "gravestoneDoji": "Grabstein-Doji", "longLeggedDoji": "Long-Legged Doji", "hammer": "Hammer", "hangingMan": "Hanging Man", "invertedHammer": "Umgekehrter Hammer", "shootingStar": "Shooting Star", "marubozu": "Marubozu", "spinningTop": "Spinning Top", "engulfing": "Engulfing (umschließend)", "harami": "Harami", "haramiCross": "Harami Cross", "piercing": "Piercing Line", "darkCloudCover": "Dark Cloud Cover", "tweezer": "Tweezer Top/Bottom", "kicking": "Kicker (Kicking)", "morningStar": "Morning Star", "eveningStar": "Evening Star", "morningDojiStar": "Morning Doji Star", "eveningDojiStar": "Evening Doji Star", "abandonedBaby": "Abandoned Baby", "threeWhiteSoldiers": "Three White Soldiers", "threeBlackCrows": "Three Black Crows", "threeInside": "Three Inside Up/Down", "threeOutside": "Three Outside Up/Down", "threeMethods": "Rising/Falling Three Methods"},
    "candleBearish": {"doji": "Doji", "dragonflyDoji": "Libellen-Doji", "gravestoneDoji": "Grabstein-Doji", "longLeggedDoji": "Long-Legged Doji", "hammer": "Hammer", "hangingMan": "Hanging Man", "invertedHammer": "Umgekehrter Hammer", "shootingStar": "Shooting Star", "marubozu": "Marubozu", "spinningTop": "Spinning Top", "engulfing": "Engulfing (umschließend)", "harami": "Harami", "haramiCross": "Harami Cross", "piercing": "Piercing Line", "darkCloudCover": "Dark Cloud Cover", "tweezer": "Tweezer Top/Bottom", "kicking": "Kicker (Kicking)", "morningStar": "Morning Star", "eveningStar": "Evening Star", "morningDojiStar": "Morning Doji Star", "eveningDojiStar": "Evening Doji Star", "abandonedBaby": "Abandoned Baby", "threeWhiteSoldiers": "Three White Soldiers", "threeBlackCrows": "Three Black Crows", "threeInside": "Three Inside Up/Down", "threeOutside": "Three Outside Up/Down", "threeMethods": "Rising/Falling Three Methods"},
    "candleNeutral": {"doji": "Doji", "dragonflyDoji": "Libellen-Doji", "gravestoneDoji": "Grabstein-Doji", "longLeggedDoji": "Long-Legged Doji", "hammer": "Hammer", "hangingMan": "Hanging Man", "invertedHammer": "Umgekehrter Hammer", "shootingStar": "Shooting Star", "marubozu": "Marubozu", "spinningTop": "Spinning Top", "engulfing": "Engulfing (umschließend)", "harami": "Harami", "haramiCross": "Harami Cross", "piercing": "Piercing Line", "darkCloudCover": "Dark Cloud Cover", "tweezer": "Tweezer Top/Bottom", "kicking": "Kicker (Kicking)", "morningStar": "Morning Star", "eveningStar": "Evening Star", "morningDojiStar": "Morning Doji Star", "eveningDojiStar": "Evening Doji Star", "abandonedBaby": "Abandoned Baby", "threeWhiteSoldiers": "Three White Soldiers", "threeBlackCrows": "Three Black Crows", "threeInside": "Three Inside Up/Down", "threeOutside": "Three Outside Up/Down", "threeMethods": "Rising/Falling Three Methods"},
    "formationConfirmedUp": {"SYMMETRICAL_TRIANGLE": "Symmetrisches Dreieck", "ASCENDING_TRIANGLE": "Aufsteigendes Dreieck", "DESCENDING_TRIANGLE": "Absteigendes Dreieck", "BULL_FLAG": "Bullische Flagge", "BEAR_FLAG": "Bärische Flagge", "BULL_PENNANT": "Bullischer Wimpel", "BEAR_PENNANT": "Bärischer Wimpel", "RISING_WEDGE": "Steigender Keil", "FALLING_WEDGE": "Fallender Keil", "DOUBLE_TOP": "Doppeltop", "DOUBLE_BOTTOM": "Doppelboden", "HEAD_AND_SHOULDERS": "Schulter-Kopf-Schulter", "INVERSE_HEAD_AND_SHOULDERS": "Umgekehrte Schulter-Kopf-Schulter", "RECTANGLE": "Seitwärtsrange (Rechteck)", "CUP_WITH_HANDLE": "Tasse mit Henkel", "SUPPORT_TRENDLINE": "Steigende Unterstützungslinie", "RESISTANCE_TRENDLINE": "Fallende Widerstandslinie", "ASCENDING_CHANNEL": "Aufwärtskanal", "DESCENDING_CHANNEL": "Abwärtskanal", "RANGE_BREAKOUT": "Range-Ausbruch", "RESISTANCE_BREAKOUT": "Ausbruch über Widerstand", "VOLATILITY_CONTRACTION": "Volatilitätskontraktion", "GAP_UP": "Kurslücke nach oben", "GAP_DOWN": "Kurslücke nach unten"},
    "formationConfirmedDown": {"SYMMETRICAL_TRIANGLE": "Symmetrisches Dreieck", "ASCENDING_TRIANGLE": "Aufsteigendes Dreieck", "DESCENDING_TRIANGLE": "Absteigendes Dreieck", "BULL_FLAG": "Bullische Flagge", "BEAR_FLAG": "Bärische Flagge", "BULL_PENNANT": "Bullischer Wimpel", "BEAR_PENNANT": "Bärischer Wimpel", "RISING_WEDGE": "Steigender Keil", "FALLING_WEDGE": "Fallender Keil", "DOUBLE_TOP": "Doppeltop", "DOUBLE_BOTTOM": "Doppelboden", "HEAD_AND_SHOULDERS": "Schulter-Kopf-Schulter", "INVERSE_HEAD_AND_SHOULDERS": "Umgekehrte Schulter-Kopf-Schulter", "RECTANGLE": "Seitwärtsrange (Rechteck)", "CUP_WITH_HANDLE": "Tasse mit Henkel", "SUPPORT_TRENDLINE": "Steigende Unterstützungslinie", "RESISTANCE_TRENDLINE": "Fallende Widerstandslinie", "ASCENDING_CHANNEL": "Aufwärtskanal", "DESCENDING_CHANNEL": "Abwärtskanal", "RANGE_BREAKOUT": "Range-Ausbruch", "RESISTANCE_BREAKOUT": "Ausbruch über Widerstand", "VOLATILITY_CONTRACTION": "Volatilitätskontraktion", "GAP_UP": "Kurslücke nach oben", "GAP_DOWN": "Kurslücke nach unten"}
  };
  /* Europa im Haupt-Screener (Owner 20.12.2026): Börsenländer der Europa-Handelsplätze (core/exchanges.js#MIC_COUNTRY). */
  var REGION_OF = { US: 'NA', CA: 'NA', DE: 'EU', AT: 'EU', CH: 'EU', FR: 'EU', NL: 'EU', BE: 'EU', IT: 'EU', ES: 'EU', PT: 'EU', GB: 'EU', SE: 'EU', DK: 'EU', FI: 'EU', NO: 'EU' };

  // ------------------------------------------------------------ Operatoren
  var OPERATORS = {
    gt: { label: 'größer als', sym: '>' },
    gte: { label: 'mindestens', sym: '≥' },
    lt: { label: 'kleiner als', sym: '<' },
    lte: { label: 'höchstens', sym: '≤' },
    between: { label: 'zwischen', sym: '–' },
    eq: { label: 'gleich', sym: '=' },
    in: { label: 'ist eines von', sym: '∈' },
    is: { label: 'ist', sym: '=' }
  };
  function operatorsFor(field) {
    if (field.kind === 'enum') return ['in'];
    if (field.kind === 'bool') return ['is'];
    return ['gt', 'lt', 'between', 'eq', 'gte', 'lte'];
  }

  // ------------------------------------------------------------ Formatierung
  var NBSP = ' ';
  function de(v, digits) { return v.toLocaleString('de-DE', { minimumFractionDigits: digits, maximumFractionDigits: digits }); }
  function compactUsd(v) {
    var a = Math.abs(v), s = v < 0 ? '−' : '';
    if (a >= 1e12) return s + de(a / 1e12, a >= 1e13 ? 1 : 2) + NBSP + 'Bio.' + NBSP + '$';
    if (a >= 1e9) return s + de(a / 1e9, a >= 1e11 ? 0 : 1) + NBSP + 'Mrd.' + NBSP + '$';
    if (a >= 1e6) return s + de(a / 1e6, a >= 1e8 ? 0 : 1) + NBSP + 'Mio.' + NBSP + '$';
    if (a >= 1e3) return s + de(a / 1e3, 0) + NBSP + 'Tsd.' + NBSP + '$';
    return s + de(a, a < 10 ? 2 : 0) + NBSP + '$';
  }
  function compactCount(v) {
    if (v >= 1e9) return de(v / 1e9, 1) + NBSP + 'Mrd.';
    if (v >= 1e6) return de(v / 1e6, 1) + NBSP + 'Mio.';
    if (v >= 1e3) return de(v / 1e3, 0) + NBSP + 'Tsd.';
    return de(v, 0);
  }
  function pct(v, signed) {
    var p = v * 100, a = Math.abs(p), d = a >= 10 || a === 0 || Number.isInteger(a) ? 0 : 1;
    var s = de(a, d) + NBSP + '%';
    if (p < 0 && Math.round(a * Math.pow(10, d)) !== 0) return '−' + s;
    return (signed && p > 0 ? '+' : '') + s;
  }
  /** Rohwert -> Anzeige. signed: Vorzeichen bei positiven Veraenderungen. */
  function format(field, v, opts) {
    opts = opts || {};
    if (v === null || v === undefined || (typeof v === 'number' && !isFinite(v))) return '–';
    if (typeof field === 'string') field = BY_ID[field] || { unit: 'num' };
    if (field.kind === 'bool') return v ? 'Ja' : 'Nein';
    if (field.kind === 'enum') return enumLabel(field, v);
    switch (field.unit) {
      case 'pct': return pct(v, opts.signed !== undefined ? opts.signed : isSigned(field));
      case 'pp': return (v > 0 ? '+' : v < 0 ? '−' : '') + de(Math.abs(v), 1) + NBSP + 'Pp.';
      case 'usd': return field.id === 'price' ? de(v, v < 1 ? 3 : 2) + NBSP + '$' : field.id === 'eps' ? (v < 0 ? '−' : '') + de(Math.abs(v), 2) + NBSP + '$' : compactUsd(v);
      case 'x': return de(v, Math.abs(v) >= 100 ? 0 : 1) + (field.id === 'cashConversion' || field.id === 'relativeVolume' || field.id === 'interestCoverage' || field.id === 'currentRatio' ? '×' : '');
      case 'score': return de(v, 0);
      case 'count': return compactCount(v);
      case 'year': return String(Math.round(v));
      default: return de(v, Number.isInteger(v) || Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2);
    }
  }
  function isSigned(field) {
    return (['growth', 'momentum', 'technical'].indexOf(field.group) >= 0 || field.id === 'dividendGrowth') && field.unit === 'pct' && field.id !== 'volatility';
  }
  function enumLabel(field, v, dict) {
    var id = typeof field === 'string' ? field : field.id;
    var map = ENUM_LABELS[id];
    if (map && map[v]) return map[v];
    var D = dict || (global.VUScreenerFields && global.VUScreenerFields._dict) || null;
    if (D) {
      if ((id === 'chartPattern' || id === 'chartPatternConfirmed' || id === 'chartPatternOpen') && D.formations && D.formations[v]) return D.formations[v];
      if (id === 'sector' && D.sectors && D.sectors[v]) return D.sectors[v];
      if ((id === 'stMethods' || id === 'stV1') && D.stMethods && D.stMethods[v]) return D.stMethods[v];
      if (id === 'stStage' && D.stStages && D.stStages[v]) return D.stStages[v];
      if ((id === 'theme' || id === 'themeWide') && D.themes && D.themes[v]) return D.themes[v];
      if (id === 'industry' && D.majorGroups && D.majorGroups[v]) return D.majorGroups[v];
    }
    return String(v);
  }

  /** Anzeige <-> Rohwert fuer Eingabefelder (Prozente als Prozentzahl). */
  function toInput(field, v) {
    if (v === null || v === undefined || !isFinite(v)) return '';
    if (field.unit === 'pct') return String(Number((v * 100).toPrecision(6)));
    if (field.unit === 'usd' && field.id !== 'price' && field.id !== 'eps') {
      var a = Math.abs(v);
      if (a >= 1e9) return String(Number((v / 1e9).toPrecision(6)));
      if (a >= 1e6) return String(Number((v / 1e6).toPrecision(6)));
    }
    return String(Number(v.toPrecision(6)));
  }
  function inputUnit(field, v) {
    if (field.unit === 'pct') return '%';
    if (field.unit === 'pp') return 'Pp.';
    if (field.unit === 'usd' && field.id !== 'price' && field.id !== 'eps') { var a = Math.abs(v || 0); return a >= 1e9 ? 'Mrd. $' : a >= 1e6 ? 'Mio. $' : '$'; }
    if (field.unit === 'usd') return '$';
    return '';
  }
  function fromInput(field, text, unitHint) {
    var s = String(text).trim().replace(/\s/g, '').replace(/−/g, '-');
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    var v = Number(s);
    if (!isFinite(v) || s === '') return null;
    if (field.unit === 'pct') return v / 100;
    if (unitHint === 'Mrd. $') return v * 1e9;
    if (unitHint === 'Mio. $') return v * 1e6;
    return v;
  }

  /** Kurze, lesbare Beschreibung eines Filters: "Börsenwert < 1 Mrd. $" */
  function describeFilter(filter, dict) {
    var f = BY_ID[filter.field];
    if (!f) return filter.field;
    var name = f.short || f.label;
    if (f.kind === 'enum') {
      var vals = (filter.value || []).map(function (v) { return enumLabel(f, v, dict); });
      /* Themen tragen ihr Kriterium im Text, sonst stünde nur „Künstliche Intelligenz“ im Satz. */
      if ((f.id === 'theme' || f.id === 'themeWide') && vals.length && vals.length <= 2) return name + ': ' + vals.join(', ');
      if (vals.length <= 2) return vals.join(', ') || name;
      return name + ': ' + vals.slice(0, 2).join(', ') + ' +' + (vals.length - 2);
    }
    if (f.kind === 'bool') return filter.value ? f.label : 'Kein ' + f.label;
    if (f.tech === 'sma' || f.tech === 'ema' || f.tech === 'cross') {
      var base = f.tech === 'cross' ? 'SMA50' : 'Kurs', ref = f.tech === 'cross' ? 'SMA200' : (f.tech === 'ema' ? 'EMA' : 'SMA') + f.period;
      if ((filter.op === 'gt' || filter.op === 'gte') && filter.value === 0) return base + ' über ' + ref;
      if ((filter.op === 'lt' || filter.op === 'lte') && filter.value === 0) return base + ' unter ' + ref;
    }
    var fmt = function (v) { return format(f, v, { signed: false }); };
    if (filter.op === 'between') return name + ' ' + fmt(filter.value) + ' – ' + fmt(filter.value2);
    return name + ' ' + OPERATORS[filter.op].sym + ' ' + fmt(filter.value);
  }

  // ---------------------------------------------------------------- Suche
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9%&/ ]/g, ' '); }
  /**
   * Durchsucht Label, englischen Namen, ID und Schlagworte. Ergebnis nach
   * Treffergüte sortiert; nicht verfuegbare Kriterien stehen hinten.
   */
  function search(query, opts) {
    opts = opts || {};
    var q = norm(query).trim();
    if (!q) return [];
    var terms = q.split(/\s+/);
    var out = [];
    FIELDS.forEach(function (f, i) {
      if (opts.mode === 'simple' && f.pro) return;
      var hay = [norm(f.label), norm(f.short), norm(f.en), norm(f.id), norm((f.keywords || []).join(' '))];
      var all = hay.join(' | ');
      if (!terms.every(function (t) { return all.indexOf(t) >= 0; })) return;
      var score = 0;
      if (hay[0].indexOf(q) === 0 || hay[2].indexOf(q) === 0) score += 50;
      if (hay[0].indexOf(q) >= 0 || hay[2].indexOf(q) >= 0 || hay[1].indexOf(q) >= 0) score += 25;
      if (hay[3] === q.replace(/ /g, '')) score += 60;
      if (!f.available) score -= 40;
      out.push({ field: f, score: score, i: i });
    });
    out.sort(function (a, b) { return b.score - a.score || a.i - b.i; });
    return out.map(function (x) { return x.field; });
  }

  function list(opts) {
    opts = opts || {};
    return FIELDS.filter(function (f) { return opts.mode !== 'simple' || !f.pro; });
  }
  function groups(opts) {
    opts = opts || {};
    return GROUPS.filter(function (g) { return opts.mode !== 'simple' || !g.pro; });
  }

  var API = {
    VERSION: 'vu-screener-fields-1.0.0',
    GROUPS: GROUPS, FIELDS: FIELDS, OPERATORS: OPERATORS, ENUM_LABELS: ENUM_LABELS, REGION_OF: REGION_OF,
    field: function (id) { return BY_ID[id] || null; },
    group: function (id) { return GROUPS.filter(function (g) { return g.id === id; })[0] || null; },
    list: list, groups: groups, search: search, operatorsFor: operatorsFor,
    format: format, enumLabel: enumLabel, describeFilter: describeFilter,
    toInput: toInput, fromInput: fromInput, inputUnit: inputUnit,
    setDictionary: function (dict) { API._dict = dict; }, _dict: null
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  global.VUScreenerFields = API;
})(typeof globalThis !== 'undefined' ? globalThis : this);
