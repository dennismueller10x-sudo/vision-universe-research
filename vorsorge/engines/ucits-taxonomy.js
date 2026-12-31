/* Vorsorge · Einordnung von UCITS-ETFs (Index, Anlageklasse, Region, Themen, Stil).

   Eine Regel fuer Erzeuger und Oberflaeche. Eingabe: Fondsname (Anbieter oder ESMA),
   optional der Indexname des Anbieters und die Anlageklassen der Bestaende.
   Ausgabe: { indexKey, index, klasse, region, themen[], stil[] }.

   indexKey fasst ETFs zusammen, die denselben Index abbilden (S&P 500 von iShares,
   Vanguard, Xtrackers, Amundi, SPDR, Invesco ...). Varianten wie ESG, gleichgewichtet
   oder waehrungsgesichert bekommen einen eigenen Schluessel, damit nur Gleiches
   nebeneinander steht. */
(function (root) {
  "use strict";

  // Reihenfolge: spezifisch vor allgemein.
  var INDEXES = [
    ["nasdaq100", "Nasdaq-100", /NASDAQ[\s-]*100|NASDAQ\s*US\s*100|\bNDX\b|\bN100\b/],
    ["sp500", "S&P 500", /S\s*[&+]\s*P\s*500(?!\s*(HIGH|LOW|DIV|QUAL|VALUE|GROWTH|MOMENT|EQUAL|EW|ENERGY|INFO|FINAN|HEALTH|INDU|UTIL|CONS|MATER|COMM|REAL|BUYBACK|MINIMUM|MIN|TOP|ESG|SCORED|PARIS|CLIMATE|NET ZERO|COVERED|BUY))/],
    ["sp500-ew", "S&P 500 gleichgewichtet", /S\s*&\s*P\s*500\s*(EQUAL|EW)/],
    ["sp500-esg", "S&P 500 ESG", /S\s*&\s*P\s*500\s*(ESG|SCORED|PARIS|CLIMATE|NET ZERO)/],
    ["msci-world-sc", "MSCI World Small Cap", /MSCI\s*WORLD\s*SMALL/],
    ["msci-world-ew", "MSCI World gleichgewichtet", /MSCI\s*WORLD\s*EQUAL/],
    ["msci-world-mom", "MSCI World Momentum", /MSCI\s*WORLD\s*MOMENTUM/],
    ["msci-world-val", "MSCI World Value", /MSCI\s*WORLD\s*VALUE/],
    ["msci-world-qual", "MSCI World Quality", /MSCI\s*WORLD\s*QUALITY/],
    ["msci-world-mv", "MSCI World Minimum Volatility", /MSCI\s*WORLD\s*MIN/],
    ["msci-world-div", "MSCI World Dividende", /MSCI\s*WORLD\s*(HIGH\s*DIV|DIV)/],
    ["msci-world-exusa", "MSCI World ex USA", /MSCI\s*WORLD\s*EX[\s-]*USA/],
    ["msci-world-esg", "MSCI World ESG/SRI", /MSCI\s*WORLD\s*(SRI|ESG|SOCIALLY|CLIMATE|PAB|PARIS|CTB|SCREENED|SELECT|LEADERS)/],
    ["msci-world-sector", "MSCI World Branche", /MSCI\s*WORLD\s*(INFORMATION|IT\b|HEALTH|FINANC|ENERGY|INDUSTR|CONSUMER|MATERIAL|UTILIT|COMMUNIC|REAL ESTATE|TELECOM)/],
    ["msci-world", "MSCI World", /MSCI\s*WORLD|CORE\s*MSCI\s*WLD|MSCI\s*WLD/],
    ["msci-acwi-esg", "MSCI ACWI ESG/SRI", /(MSCI\s*)?ACWI\s*(SRI|ESG|CLIMATE|PAB|PARIS|CTB|SCREENED|SELECT|IMI\s*SCREENED)/],
    ["msci-acwi-imi", "MSCI ACWI IMI", /ACWI\s*IMI/],
    ["msci-acwi", "MSCI ACWI", /\bACWI\b|ALL\s*COUNTRY\s*WORLD/],
    ["ftse-allworld", "FTSE All-World", /FTSE\s*ALL[\s-]*WORLD(?!\s*HIGH)|\bFTSE\s*AW\b/],
    ["ftse-allworld-div", "FTSE All-World High Dividend", /ALL[\s-]*WORLD\s*HIGH\s*DIV/],
    ["ftse-devworld", "FTSE Developed World", /FTSE\s*DEVELOPED\s*WORLD|FTSE\s*DEV(\.|ELOPED)?\s*WLD/],
    ["msci-em-imi", "MSCI Emerging Markets IMI", /EM(ERGING\s*MARKETS)?\s*IMI/],
    ["msci-em-esg", "MSCI Emerging Markets ESG", /MSCI\s*EM(ERGING\s*MARKETS)?\s*(SRI|ESG|CLIMATE|PAB|SCREENED|SELECT)/],
    ["msci-em-exchina", "MSCI EM ex China", /EM(ERGING\s*MARKETS)?\s*EX[\s-]*CHINA/],
    ["msci-em", "MSCI Emerging Markets", /MSCI\s*(EM\b|EMERGING)|CORE\s*EM\b|MSCI\s*EMERG/],
    ["ftse-em", "FTSE Emerging Markets", /FTSE\s*EMERGING/],
    ["stoxx600", "STOXX Europe 600", /STOXX\s*EUROPE\s*600|STOXX\s*600/],
    ["eurostoxx50", "EURO STOXX 50", /EURO\s*STOXX\s*50|EUROSTOXX\s*50/],
    ["msci-europe", "MSCI Europe", /MSCI\s*EUROPE(?!\s*(SMALL|VALUE|MOMENT|QUAL|MIN|ESG|SRI|EX|HEALTH|FINAN|ENERGY|INDUST|IT|INFORM|CONSUMER|UTIL|DIV|CLIMATE|PAB|SCREENED|SELECT))/],
    ["msci-emu", "MSCI EMU", /MSCI\s*EMU(?!\s*(SMALL|VALUE|ESG|SRI|CLIMATE|PAB|SCREENED|SELECT))/],
    ["ftse-devEurope", "FTSE Developed Europe", /FTSE\s*DEVELOPED\s*EUROPE/],
    ["dax", "DAX", /\bDAX\b(?![\s-]*(ESG|50|SCREENED))/],
    ["mdax", "MDAX", /\bMDAX\b/],
    ["sdax", "SDAX", /\bSDAX\b/],
    ["tecdax", "TecDAX", /\bTECDAX\b/],
    ["msci-usa", "MSCI USA", /MSCI\s*USA(?!\s*(SMALL|VALUE|MOMENT|QUAL|MIN|ESG|SRI|CLIMATE|PAB|SCREENED|SELECT|EQUAL|DIV))/],
    ["msci-japan", "MSCI Japan", /MSCI\s*JAPAN(?!\s*(SMALL|VALUE|ESG|SRI|CLIMATE|PAB|SCREENED|SELECT))/],
    ["topix", "TOPIX", /\bTOPIX\b/],
    ["nikkei225", "Nikkei 225", /NIKKEI\s*225/],
    ["msci-china", "MSCI China", /MSCI\s*CHINA(?!\s*A)/],
    ["msci-china-a", "MSCI China A", /MSCI\s*CHINA\s*A/],
    ["csi300", "CSI 300", /CSI\s*300/],
    ["msci-india", "MSCI India", /MSCI\s*INDIA|NIFTY\s*50/],
    ["msci-pacific", "MSCI Pacific", /MSCI\s*PACIFIC/],
    ["russell2000", "Russell 2000", /RUSSELL\s*2000/],
    ["dowjones", "Dow Jones Industrial Average", /DOW\s*JONES\s*INDUSTRIAL|\bDJIA\b/],
    ["ftse100", "FTSE 100", /FTSE\s*100/],
    ["smi", "SMI", /\bSMI\b/],
    ["global-agg", "Global Aggregate (Anleihen)", /GLOBAL\s*AGG/],
    ["euro-agg", "Euro Aggregate (Anleihen)", /EUR(O)?\s*AGG/],
    ["us-treasury-short", "US-Staatsanleihen kurz", /(US|USD)\s*TREASURY\s*(BOND\s*)?(0|1)[\s-]*(3|5)/],
    ["us-treasury-long", "US-Staatsanleihen lang", /(US|USD)\s*TREASURY\s*(BOND\s*)?(20|25)\+?/],
    ["us-treasury", "US-Staatsanleihen", /(US|USD|U\.S\.)\s*TREASURY/],
    ["euro-govt", "Euro-Staatsanleihen", /EUR(O)?\s*GOV(ERNMEN)?T/],
    ["euro-corp", "Euro-Unternehmensanleihen", /EUR(O)?\s*CORP/],
    ["usd-corp", "USD-Unternehmensanleihen", /(USD|US)\s*CORP/],
    ["euro-geldmarkt", "Euro-Geldmarkt (€STR)", /€STR|\bESTR\b|EURO\s*OVERNIGHT|EUR\s*OVERNIGHT|EURO\s*CASH|MONEY\s*MARKET|GELDMARKT|EONIA/],
    ["gold", "Gold", /\bGOLD\b(?!MAN)/],
  ];

  var LEVER = /LEVERAGED|INVERSE|SHORT\b|\(-?\dX\)|DAILY\s*\(?-?\d|\b-?[23]X\b/;
  var DIFF = /INFORMATION|TECHNOLOGY|CONSUMER|ENERGY|HEALTH|FINANCIAL|UTILIT|INDUSTRIAL|MATERIAL|COMMUNICATION|REAL ESTATE|BUFFER|TAIL\s*HEDGE|\bVIX\b|TARGET\s*INCOME|INCOME\s*ADVANTAGE|COVERED|PREMIUM|\bEX[\s.-]|TOP\s*\d+|ISLAMIC|CATHOLIC|INCLUSION|GDP|ENHANCED|CAPPED|MIN\s*TE|HIGH\s*DIV|DIVIDEND|\bIMI\b|MID[\s-]*CAP|SMALL|VALUE|GROWTH|MOMENTUM|QUALITY|EQUAL|FAR\s*EAST|\b400\b|MINIMUM|MIN\s*VOL|FACTOR|MULTIFACTOR|SCREENED|SELECT|ESG|SRI|CLIMATE|PARIS|\bPAB\b|\bCTB\b|LEADERS|SUSTAINAB|BUYBACK|CORE\s*EM\s*IMI|\bSC\.|\bVAL\b|VAL\.|PRIVATE\s*EQUITY|\bQVM\b|\bPRIME\b|INVESTABLE\s*MARKET|GARP|SHAREHOLDER|OPTION|SHARIAH|\bCLIM|INNOVATOR|MANAGED|FLOOR|DEFENSIVE|BUY\s*WRITE|\bQ\.\d|CONVEX|PROTECT|\bACTIVE\b|RESEARCH\s*ENH|OVERLAY|DISTRIBUTION\s*TARGET/;

  var THEMES = [
    ["ki", "KI & Robotik", /ARTIFICIAL|\bAI\b|\bA\.I\.|ROBOT|AUTOMATION|INTELLIGEN/],
    ["halbleiter", "Halbleiter", /SEMICONDUCTOR|CHIP|HALBLEITER/],
    ["cyber", "Cybersecurity", /CYBER|DIGITAL\s*SECURITY|SECURITY/],
    ["cloud", "Cloud & Software", /CLOUD|SOFTWARE|SAAS|DIGITAL/],
    ["tech", "Technologie", /TECHNOLOGY|INFORMATION\s*TECH|\bIT\b|TECH\b|TECDAX|NASDAQ/],
    ["ruestung", "Verteidigung & Rüstung", /DEFEN[CS]E|AEROSPACE|RUESTUNG|RÜSTUNG/],
    ["raumfahrt", "Raumfahrt", /SPACE/],
    ["clean", "Saubere Energie", /CLEAN|RENEWABLE|SOLAR|WIND|HYDROGEN|WASSERSTOFF|ENERGY\s*TRANSITION|NEW\s*ENERGY/],
    ["uran", "Uran & Kernkraft", /URANIUM|NUCLEAR/],
    ["wasser", "Wasser", /WATER|WASSER/],
    ["gesundheit", "Gesundheit & Biotech", /HEALTH|BIOTECH|PHARMA|MEDICAL|GENOMIC|HEALTHCARE/],
    ["finanzen", "Banken & Finanzen", /BANK|FINANCIAL|FINANZ|INSURANCE/],
    ["fintech", "Fintech & Blockchain", /FINTECH|BLOCKCHAIN|CRYPTO|BITCOIN|DIGITAL\s*ASSET|PAYMENT/],
    ["emob", "E-Mobilität & Batterien", /ELECTRIC\s*VEHICLE|\bEV\b|BATTERY|LITHIUM|MOBILITY|AUTONOM/],
    ["infra", "Infrastruktur", /INFRASTRUCTURE/],
    ["immobilien", "Immobilien", /REAL\s*ESTATE|REIT|PROPERTY|IMMOBILIEN|EPRA/],
    ["rohstoffe", "Rohstoffe & Minen", /MINING|MINER|METAL|COMMODIT|ROHSTOFF|COPPER|SILVER/],
    ["gaming", "Gaming & E-Sport", /GAMING|ESPORT|VIDEO\s*GAME/],
    ["konsum", "Konsum & Marken", /CONSUMER|LUXURY|BRAND/],
    ["energie", "Öl & Gas", /OIL|GAS\b|ENERGY(?!\s*TRANSITION)/],
    ["landwirt", "Agrar & Ernährung", /AGRI|FOOD|FARM/],
  ];

  var REGIONS = [
    ["welt", "Welt", /WORLD|GLOBAL|ACWI|ALL[\s-]*WORLD|\bWLD\b|INTERNATIONAL/],
    ["usa", "USA", /\bUSA?\b|S\s*&\s*P\s*500|NASDAQ|RUSSELL|DOW\s*JONES|AMERICA|U\.S\./],
    ["deutschland", "Deutschland", /\bDAX\b|MDAX|SDAX|TECDAX|GERMANY|DEUTSCHLAND/],
    ["europa", "Europa", /EUROPE|EURO\s*STOXX|STOXX\s*600|\bEMU\b|EUROZONE|EURO\b/],
    ["em", "Schwellenländer", /EMERGING|\bEM\b|FRONTIER/],
    ["japan", "Japan", /JAPAN|TOPIX|NIKKEI/],
    ["china", "China", /CHINA|CSI\s*300|HONG\s*KONG/],
    ["indien", "Indien", /INDIA|NIFTY/],
    ["asien", "Asien-Pazifik", /ASIA|PACIFIC|KOREA|TAIWAN|AUSTRALIA/],
    ["uk", "Großbritannien", /\bUK\b|FTSE\s*100|FTSE\s*250|GILT|UNITED\s*KINGDOM/],
    ["kanada", "Kanada", /CANADA|CANADIAN|\bTSX\b/],
    ["schweiz", "Schweiz", /\bSMI\b|SMIM|\bSLI\b|\bSPI\d?\b|SWISS|SWITZERLAND|\bSXI\b/],
    // Einzellaender (21.12.2026): Europa- und Schwellenlaender einordnen statt "ohne Region"
    ["deutschland", "Deutschland", /DIVDAX|\bDE\)|\(DE\)/],
    ["europa", "Europa", /\bCAC\b|FTSE\s*MIB|ITALY|ITALIA|FRANCE|SPAIN|IBEX|NETHERLANDS|\bAEX\b|BELGIUM|AUSTRIA|\bATX\b|NORDIC|SWEDEN|NORWAY|DENMARK|FINLAND|PORTUGAL|IRELAND|SLOVENIA|CROATIA|CZECH|SLOVAKIA|\bPX\b|\bBUX\b|EASTERN\s*EUROPE|\bCEE\b/],
    ["em", "Schwellenländer", /BRAZIL|MEXICO|THAILAND|INDONESIA|MALAYSIA|PHILIPPINES|VIETNAM|\bGCC\b|SAUDI|QATAR|\bUAE\b|TURKEY|SOUTH\s*AFRICA|RUSSIA|POLAND|WIG20|GREECE|\bASE\b|HUNGARY|ROMANIA|BULGARIA|SERBIA|MACEDONIA|CHILE|PERU|COLOMBIA|LATIN|ARGENTINA|EGYPT|AFRICA|KUWAIT/],
    ["welt", "Welt", /DEVELOPED|ALL\s*COUNTRY|PRIVATE\s*EQUITY|\bLPX\b/],
    ["usa", "USA", /S&P\s*100\b|SMALLCAP\s*600|VALUE\s*LINE|RISING\s*DIVIDEND/],
    ["asien", "Asien-Pazifik", /\bASX\b/],
    ["em", "Schwellenländer", /PAKISTAN/],
  ];

  var STYLES = [
    ["esg", "ESG/Nachhaltig", /ESG|SRI|SUSTAINAB|CLIMATE|PARIS|\bPAB\b|\bCTB\b|NET\s*ZERO|SCREENED|RESPONSIBLE|LOW\s*CARBON|GREEN/],
    ["ew", "Gleichgewichtet", /EQUAL\s*WEIGHT|\bEW\b/],
    ["dividende", "Dividende", /DIVIDEND|DIV\b|INCOME|ARISTOCRAT/],
    ["smallcap", "Small Caps", /SMALL|MID\s*CAP|RUSSELL\s*2000|SDAX|MDAX/],
    ["value", "Value", /\bVALUE\b/],
    ["growth", "Growth", /GROWTH/],
    ["momentum", "Momentum", /MOMENTUM/],
    ["quality", "Qualität", /QUALITY/],
    ["minvol", "Schwankungsarm", /MIN(IMUM)?\s*VOL|LOW\s*VOL/],
    ["hedged", "Währungsgesichert", /HEDGED|EOH\b|\bHEUR\b|\bHCHF\b|\bHGBP\b|PFHDG|\bHDG\b|\bHGD\b|\bH\b\s*(EUR|CHF|GBP)|(EUR|CHF|GBP)\s*H\b|\bHD\b/],
    ["aktiv", "Aktiv gemanagt", /ACTIVE|ENHANCED|RESEARCH\s*ENHANCED/],
    ["covered", "Optionsstrategie", /COVERED\s*CALL|PREMIUM\s*INCOME|BUYWRITE|YIELDMAX/],
  ];

  function norm(s) { return String(s || "").toUpperCase().replace(/&AMP;/g, "&").replace(/[’']/g, "").replace(/\s+/g, " "); }

  // Eindeutige Namenssignale gehen vor: synthetische ETFs (Swap) halten oft einen Aktienkorb,
  // obwohl sie Geldmarkt, Anleihen oder Rohstoffe abbilden (21.12.2026).
  function klasseAusName(n) {
    if (/MANAGED\s*FUTURES|AUTOCALLABLE|LIFECYCLE|DEFINED\s*RETURN|\bGARANT\b|STRATEGIC\s*(BALANCE|DYNAMIC|DEFENSIVE)|DIVERSIFIED\s*PORTFOLIO|GROWTH\s*PORTFOLIO|BALANCED\s*ALLOCATION|\d+%\s*EQUITY/.test(n)) return "Multi-Asset";
    if (/(OVERNIGHT|MONEY\s*MARKET|GELDMARKT|€STR|\bESTR\b|EONIA|\bCASH\b(?!\s*COWS)|FED\s*FUNDS|T-?BILL|1-3\s*MONTH|0-3\s*MONTH|ULTRA[\s-]*SHORT)/.test(n)) return "Geldmarkt";
    if (/\bCLO\b(?=\s+\S)|MORTGAGE(?!\s*(REAL|REIT))|\bMBS\b|SHORT\s*DURATION\s*INCOME|\bTIPS\b|\bGOV\b|GOVT|TREASURY|\bBONDS?\b|\bCORPORATES\b|CORPBO|FIXED\s*INCOME|\bSBI\b.*(AAA|BBB|FOREIGN|DOM)|\bAAA\b/.test(n)) return "Anleihen";
    if (/\bCMCI\b|COMMODIT/.test(n) && !/MINER|MINING|PRODUCER/.test(n)) return "Rohstoffe";
    return null;
  }

  function klasseOf(n, klassen) {
    var ausName = klasseAusName(n);
    if (ausName) return ausName;
    if (klassen) {
      var best = null, w = 0;
      for (var k in klassen) if (klassen[k] > w) { w = klassen[k]; best = k; }
      if (best && w >= 60) {
        if (/^Aktie/i.test(best)) return /REAL\s*ESTATE|REIT|EPRA|PROPERTY/.test(n) ? "Immobilien" : "Aktien";
        if (/Anleih|Renten|Fixed|Bond/i.test(best)) return /MONEY|GELDMARKT|OVERNIGHT|€STR|ESTR|CASH|ULTRASHORT|ULTRA SHORT/.test(n) ? "Geldmarkt" : "Anleihen";
        if (/Geldmarkt|Cash|Liquid/i.test(best)) return "Geldmarkt";
      }
    }
    if (/LIQUIDITY|MONEY\s*MARKET|GELDMARKT|OVERNIGHT|€STR|\bESTR\b|EONIA|SMART\s*CASH|EURO\s*CASH/.test(n)) return "Geldmarkt";
    if (/BITCOIN|CRYPTO|ETHEREUM/.test(n)) return "Krypto";
    if (/BOND|TREASURY|GOVT|GOVERNMENT|CORP(ORATE)?\b|AGGREGATE|\bAGG\b|GILT|BUND|HIGH\s*YIELD|\bHY\b|INFLATION|LINKER|CREDIT|IBOXX|BLOOMBERG|ICE\s*BOFA|FLOATING|ANLEIHE|RENTEN|\bFRN\b|IBONDS|BULLETSHARES|TARGET\s*MAT|MATURITY|\bEMBI|CEMBI|COCO|FALLEN\s*ANGEL|MBS|\bJPM\b.*EM/.test(n)) return "Anleihen";
    if (/REAL\s*ESTATE|REIT|EPRA|PROPERTY|IMMOBILIEN/.test(n)) return "Immobilien";
    if (/COMMODIT|ROHSTOFF|\bGOLD\b|SILVER|PRECIOUS|BROAD\s*COMMOD/.test(n) && !/MINER|MINING/.test(n)) return "Rohstoffe";
    if (/MULTI[\s-]*ASSET|PORTFOLIO|ALLOCATION|BALANCED|LIFESTRATEGY|\d{2}\/\d{2}/.test(n)) return "Multi-Asset";
    return "Aktien";
  }

  function classify(name, opts) {
    opts = opts || {};
    var n = norm(name), ix = norm(opts.index || "");
    var hay = ix ? ix + " | " + n : n;
    var out = { indexKey: null, index: null, klasse: klasseOf(n + " " + ix, opts.klassen), region: null, themen: [], stil: [] };
    for (var i = 0; i < INDEXES.length; i++) if (INDEXES[i][2].test(hay)) { out.indexKey = INDEXES[i][0]; out.index = INDEXES[i][1]; break; }
    // Abgewandelte Indizes (Branche, Hebel, Optionen, Ausschluesse, Faktoren) sind kein "gleicher Index".
    if (out.indexKey && !/-(ew|esg|sc|mom|val|qual|mv|div|exusa|sector|imi|exchina)$/.test(out.indexKey)) {
      if (LEVER.test(n)) { out.indexKey += ":hebel"; out.index += " (Hebel/Short)"; }
      else if (DIFF.test(n)) { out.indexKey = null; out.index = null; }
    }
    for (var t = 0; t < THEMES.length; t++) if (THEMES[t][2].test(n)) out.themen.push(THEMES[t][0]);
    for (var s = 0; s < STYLES.length; s++) if (STYLES[s][2].test(n)) out.stil.push(STYLES[s][0]);
    for (var r = 0; r < REGIONS.length; r++) if (REGIONS[r][2].test(hay)) { out.region = REGIONS[r][0]; break; }
    // Breite Marktindizes sind keine Themen
    if (out.indexKey && /^(sp500|msci-world|msci-acwi|ftse-allworld|msci-usa|msci-europe|stoxx600|eurostoxx50|dax|msci-em)/.test(out.indexKey)) out.themen = out.themen.filter(function (x) { return x !== "tech"; });
    if (out.indexKey === "nasdaq100") out.themen = ["tech"];
    if (out.klasse !== "Aktien") out.themen = out.themen.filter(function (x) { return x === "immobilien" || x === "rohstoffe"; });
    // Themen- und Branchenfonds ohne Laenderangabe streuen weltweit
    if (!out.region && out.klasse === "Aktien" && (out.themen.length || /QUANTUM|INTERNET|E-?COMMERCE|BIOREVOLUTION|NATURAL\s*RESOURCES|INNOVATION|FUTURE\s*ECON/.test(n))) out.region = "welt";
    // Varianten bekommen eigene Gruppe
    if (out.indexKey) {
      if (out.stil.indexOf("hedged") >= 0) out.indexKey += ":h";
      if (out.stil.indexOf("esg") >= 0 && !/esg/.test(out.indexKey)) out.indexKey += ":esg";
      if (out.stil.indexOf("covered") >= 0) out.indexKey += ":cc";
    }
    return out;
  }

  var LABELS = {
    themen: {}, stil: {}, region: {},
  };
  THEMES.forEach(function (x) { LABELS.themen[x[0]] = x[1]; });
  STYLES.forEach(function (x) { LABELS.stil[x[0]] = x[1]; });
  REGIONS.forEach(function (x) { LABELS.region[x[0]] = x[1]; });
  LABELS.index = {};
  INDEXES.forEach(function (x) { LABELS.index[x[0]] = x[1]; });

  var api = { classify: classify, LABELS: LABELS, version: "ucits-taxonomy-1.0.0" };
  root.UcitsTaxonomy = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
