#!/usr/bin/env node
/* =========================================================================
   Materialize the broad Factor Evidence product artifact.

   Reads only artifacts that already exist:
     quant/data/market/factors/factors-FULL_UNIVERSE.json   price factors
     quant/data/sec/consumer/CIK*.json                      PIT fundamentals
     quant/data/product/technical-signals-v1/<shard>.json.gz last close
     quant/data/product/sic-peer-taxonomy-v1.json           peer groups
     quant/methodology/quant-v2.json                        the contract

   Writes quant/data/product/factor-evidence-v1/. No provider is called,
   no history is fetched, no second pipeline is created.

   The contract decides what is publishable. Where an input the contract
   demands is not materialized anywhere, the component is UNAVAILABLE with
   a typed reason and the factor falls closed. Nothing is substituted.
   ========================================================================= */
import { createHash } from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFileSync, writeFileSync, readdirSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { resolveProductUniverse } from "../market/universe-source.mjs";

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const FactorEvidence = require(join(ROOT, "quant/engines/factor-evidence.js"));
const RankingPopulation = require(join(ROOT, "quant/engines/ranking-population.js"));
const ChangeEngine = require(join(ROOT, "quant/engines/change-engine.js"));
const FundamentalInputs = require(join(ROOT, "quant/engines/fundamental-inputs.js"));
const PublishedClose = require(join(ROOT, "quant/engines/published-close.js"));
const Catalog = require(join(ROOT, "quant/engines/catalog.js"));
const Radar = require(join(ROOT, "quant/engines/quant-radar.js"));
const ProfileMean = require(join(ROOT, "quant/engines/profile-mean.js"));
const QuantScore = require(join(ROOT, "quant/engines/ranking-score.js"));
const SecurityMaster = require(join(ROOT, "quant/engines/us-security-master.js"));
const Survivorship = require(join(ROOT, "quant/engines/survivorship-control.js"));
const MarketCap = require(join(ROOT, "quant/engines/market-cap.js"));
/* Bewusst zurueckgehaltene Boersenwerte (market-cap-1.0.0): die Bewertung
   nennt den Grund, statt "Eingabe nicht materialisiert" zu sagen. */
const MARKET_CAP_WITHHELD = ["SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING", "SHARE_COUNT_NOT_OUTSTANDING", "REPORTING_CURRENCY_NOT_LISTING_CURRENCY", "SHARE_COUNT_SCALE_SUSPECT"];
/* Wer zur Grundgesamtheit der Perzentile gehoert (seit 02.10.2026: das
   kanonische Produktuniversum, nicht die Faktordatei). Teil der Methodik
   jedes Stands - aendert sich die Regel, ist ein Rangwechsel keine
   Aenderung der Aktie. */
const POPULATION_RULE = "canonical-product-universe-1.0.0";

const OUT_DIR = join(ROOT, "quant/data/product/factor-evidence-v1");
/* Deliberately a sibling of OUT_DIR, not a child: the current artifact is
   rebuilt from scratch on every run, and a published snapshot must not be
   something a rebuild can delete. */
const HISTORY_ROOT = join(ROOT, "quant/data/product/factor-evidence-history");
const CONSUMER_DIR = join(ROOT, "quant/data/sec/consumer");
const TECHNICAL_DIR = join(ROOT, "quant/data/product/technical-signals-v1");

const readJSON = (path) => JSON.parse(readFileSync(path, "utf8"));
const finite = (value) => typeof value === "number" && Number.isFinite(value);
const round = (value, digits = 6) => (finite(value) ? Math.round(value * 10 ** digits) / 10 ** digits : null);

/* ---------------------------------------------------------------------------
   Component contracts.

   Every entry names the quant-v2.0.0 component it implements, the weight the
   contract assigns it, and how it is derived here. `unavailable` marks a
   component whose input the contract demands but which no existing artifact
   materializes; naming it explicitly is what turns a silent gap into a gate.
   --------------------------------------------------------------------------- */
const PRICE_COMPONENTS = {
  momentum: [
    /* Seit quant-v2.1.0 heissen diese drei nach dem, was sie messen.
       Sie hiessen totalReturn*, weil sie auf der gesamtrenditebereinigten
       Spalte liefen; seit der Owner-Entscheidung (Option C) laufen sie auf
       splitbereinigten Kursen, und ein Name, der etwas anderes behauptet
       als der Inhalt, ist genau die stille Umdefinition, die hier
       ausgeschlossen wird. */
    { id: "priceReturn12m1m", weight: 0.375, direction: "higher", label: "Kursentwicklung 12 Monate ohne letzten Monat", unit: "ratio", read: (v) => v.return12M1M },
    { id: "priceReturn6m", weight: 0.25, direction: "higher", label: "Kursentwicklung 6 Monate", unit: "ratio", read: (v) => v.returns?.["6M"] },
    { id: "priceReturn3m", weight: 0.125, direction: "higher", label: "Kursentwicklung 3 Monate", unit: "ratio", read: (v) => v.returns?.["3M"] },
    /* quant-v2.3.0 (13.11.2026, Befund b5): Der Vorsprung gegenueber dem Markt (12-1 minus Vergleichsindex) hatte bei
       5.106 von 5.591 Titeln denselben Rang wie priceReturn12m1m, weil der Indexabzug fuer alle gleich ist; 50 % des
       Gewichts trugen damit ein einziges Signal. Er steht weiter in der Faktorzeile (Discovery), zaehlt aber nicht mehr
       in die Momentumnote; die uebrigen Gewichte sind anteilig auf 1 skaliert. */
    { id: "distanceTo52wHigh", weight: 0.125, direction: "lower", label: "Abstand zum 52-Wochen-Hoch", unit: "ratio", read: (v) => (finite(v.distanceTo52wHigh) ? -v.distanceTo52wHigh : null) },
    { id: "distanceToSma200", weight: 0.125, direction: "higher", label: "Abstand zur 200-Tage-Linie", unit: "ratio", read: (v) => v.distanceToSMA200 }
  ],
  risk: [
    { id: "realizedVolatility252d", weight: 0.35, direction: "lower", label: "Schwankungsbreite 1 Jahr", unit: "ratio", read: (v) => v.volatility252d },
    { id: "downsideVolatility252d", weight: 0.25, direction: "lower", label: "Schwankungsbreite der Verlusttage", unit: "ratio", read: (v) => v.downsideVolatility252d,
      note: "Annualisierte Halbabweichung der negativen Tages-Logrenditen über 252 Sitzungen. Sie kommt aus dem Kursfaktor-Artefakt, sobald dieses sie führt; bis dahin wird sie aus der veröffentlichten 270-Tage-Reihe abgeleitet und trägt dann die Kursbasis SPLIT_ADJUSTED." },
    { id: "maxDrawdown252d", weight: 0.25, direction: "lower", label: "Größter Rückgang im Jahr", unit: "ratio", read: (v) => (finite(v.maxDrawdown252d) ? Math.abs(v.maxDrawdown252d) : null) },
    { id: "beta252d", weight: 0.15, direction: "lower", label: "Marktsensitivität (Beta)", unit: "ratio", read: (v) => v.beta252d,
      note: "Kovarianz der Tagesrenditen zum Vergleichsindex, geteilt durch dessen Varianz, über 252 Sitzungen. Gepaart wird über die Handelstage; ein Tag ohne Gegenstück fällt heraus." }
  ]
};

const FUNDAMENTAL_COMPONENTS = {
  quality: [
    { id: "accrualRatio", weight: 0.25, direction: "lower", label: "Abstand zwischen Gewinn und Zahlungsfluss", unit: "ratio" },
    { id: "netDebtToAssets", weight: 0.20, direction: "lower", label: "Nettoverschuldung zu Bilanzsumme", unit: "ratio" },
    { id: "equityToAssets", weight: 0.15, direction: "higher", label: "Eigenkapitalquote", unit: "ratio" },
    { id: "positiveFcfYears", weight: 0.20, direction: "higher", label: "Jahre mit positivem freien Zahlungsfluss", unit: "count", noWinsor: true },
    { id: "operatingMarginDrawdown", weight: 0.20, direction: "lower", label: "Größter Einbruch der operativen Marge", unit: "ratio",
      note: "Größter Rückgang der jährlichen operativen Marge vom früheren Hoch in den letzten drei Geschäftsjahren; steigende Margen zählen nicht." }
  ],
  growth: [
    { id: "revenueCagr3y", weight: 0.30, direction: "higher", label: "Umsatzwachstum pro Jahr, 3 Jahre", unit: "ratio" },
    { id: "epsCagr3y", weight: 0.20, direction: "higher", label: "Gewinn je Aktie, Wachstum pro Jahr, 3 Jahre", unit: "ratio" },
    { id: "fcfCagr3y", weight: 0.15, direction: "higher", label: "Freier Zahlungsfluss, Wachstum pro Jahr, 3 Jahre", unit: "ratio" },
    { id: "revenueGrowthTtmYoy", weight: 0.15, direction: "higher", label: "Umsatzwachstum der letzten 12 Monate", unit: "ratio" },
    { id: "operatingMarginExpansion3y", weight: 0.10, direction: "higher", label: "Ausweitung der operativen Marge, 3 Jahre", unit: "ratio",
      note: "Operative Marge des letzten Geschäftsjahres minus die des Jahres drei Abschlüsse davor." },
    { id: "revenueGrowthAcceleration", weight: 0.10, direction: "higher", label: "Veränderung des Umsatztempos", unit: "ratio" }
  ],
  value: [
    { id: "fcfYield", weight: 0.30, direction: "higher", label: "Freier Zahlungsfluss je Börsenwert", unit: "ratio" },
    { id: "earningsYield", weight: 0.25, direction: "higher", label: "Gewinn je Börsenwert", unit: "ratio" },
    { id: "ebitdaYield", weight: 0.20, direction: "higher", label: "Operatives Ergebnis vor Abschreibungen je Unternehmenswert", unit: "ratio",
      note: "EBITDA der letzten zwölf Monate je Unternehmenswert. EBITDA entsteht in der SEC-Schicht aus operativem Ergebnis plus Abschreibungen; meldet ein Emittent keine Abschreibungen, bleibt es leer statt zum operativen Ergebnis unter falschem Namen zu werden." },
    { id: "salesYield", weight: 0.10, direction: "higher", label: "Umsatz je Unternehmenswert", unit: "ratio" },
    { id: "bookToMarket", weight: 0.15, direction: "higher", label: "Eigenkapital je Börsenwert", unit: "ratio" }
  ],
  profitability: [
    { id: "roicTtm", weight: 0.25, direction: "higher", label: "Rendite auf das eingesetzte Kapital", unit: "ratio",
      note: "Operatives Ergebnis nach Steuern je eingesetztem Kapital (Schulden plus Eigenkapital minus Kasse). Der Steuersatz ist der gemeldete effektive Satz des Emittenten; ohne positives Vorsteuerergebnis bleibt der Wert leer, statt einen pauschalen Satz zu unterstellen." },
    { id: "roicMedian3y", weight: 0.15, direction: "higher", label: "Rendite auf das eingesetzte Kapital, Median 3 Jahre", unit: "ratio",
      note: "Median der jährlichen ROIC über drei Geschäftsjahre, jedes mit dem effektiven Steuersatz desselben Jahres." },
    { id: "grossProfitabilityTtm", weight: 0.20, direction: "higher", label: "Rohertrag je Bilanzsumme", unit: "ratio" },
    { id: "operatingMarginTtm", weight: 0.15, direction: "higher", label: "Operative Marge", unit: "ratio",
      note: "Operatives Ergebnis der letzten zwölf Monate im Verhältnis zum Umsatz desselben Fensters." },
    { id: "fcfMarginTtm", weight: 0.15, direction: "higher", label: "Marge des freien Zahlungsflusses", unit: "ratio" },
    { id: "roaTtm", weight: 0.10, direction: "higher", label: "Rendite auf die Bilanzsumme", unit: "ratio" }
  ]
};

/* quant-v2.0.0: the generic Quality, Profitability and Value formulas are
   NOT_APPLICABLE for banks, insurers and REITs until separately versioned
   industry templates exist. SIC majors, not a guess.

   DER VERSICHERER-BEREICH REICHTE ZU WEIT.

   6300-6399 sind die Risikotraeger: Leben (6311), Unfall und Kranken
   (6321), Kranken-Kassenplaene (6324), Sach und Haftpflicht (6331),
   Kaution (6351), Titel (6361). 6411 ist etwas anderes - "Insurance
   agents, brokers & service", also Vermittlung und Dienstleistung ohne
   eigenes Risikobuch. Gemessen ueber die 25 Titel in 6411: Umsatz 100 %,
   operatives Ergebnis 72 %, EBITDA 72 %, Rohertrag 44 % - LIFE (Ethos
   Technologies) berichtet wie ein Softwarehaus, weil es eines ist. Fuer
   diese Titel ist die generische Formel nicht unpassend, sondern genau
   richtig; sie standen nur im falschen Tor. Das ist die SIC-Struktur
   selbst, kein erfundenes Mapping. */
const isBank = (sic4) => sic4 >= 6020 && sic4 <= 6220;
const isInsurer = (sic4) => sic4 >= 6300 && sic4 <= 6399;
const isReit = (sic4) => sic4 === 6798;
const needsIndustryTemplate = (sic4) => finite(sic4) && (isBank(sic4) || isInsurer(sic4) || isReit(sic4));

/* =========================================================================
   BRANCHENVORLAGEN

   Gemessen am 26.09.2026 ueber das veroeffentlichte Faktor-Artefakt: 974
   Titel stehen im Branchentor, und fuer jeden davon waren Verlaesslichkeit,
   Bewertung und Ertragskraft NOT_APPLICABLE - 2.922 Faktorzellen, die kein
   Wort sagten ausser "Branchenvorlage fehlt". Sichtbar wurde davon zuerst
   nur die Spitze: zwoelf Titel, bei denen auch Momentum und Risiko
   ausfallen und deshalb gar kein Faktor uebrig blieb.

   WAS AUS DEN VORHANDENEN ABSCHLUESSEN ABLEITBAR IST

   Gemessen ueber die Consumer-Exporte derselben 974 Titel: Bilanzsumme und
   Eigenkapital 98-100 %, Jahresergebnis 98-100 %, operativer Zahlungsfluss
   97-100 %, Jahresrendite-Median 92-98 %, Vorsteuerergebnis 57-80 %,
   Ausschuettung 48-79 %. Damit sind die Kennzahlen darstellbar, mit denen
   diese Branchen wirklich gemessen werden: Eigenkapitalquote, Rendite auf
   Bilanzsumme und Eigenkapital, Schwankung dieser Rendite, Jahre mit
   Gewinn, Eigenkapital und Gewinn je Boersenwert.

   WAS NICHT ABLEITBAR IST - UND DESHALB FEHLT

   Kein FFO. Die Groesse lebt davon, Gewinne aus Immobilienverkaeufen aus
   dem Ergebnis herauszurechnen, und genau diese Position kommt in den
   Exporten nicht vor; gemessen fuehren die REITs Abschreibungen (89 %),
   aber keine Verkaufsgewinne. Ein FFO ohne sie waere ein FFO nur dem Namen
   nach. Die REIT-Vorlage arbeitet deshalb mit dem operativen Zahlungsfluss
   und nennt ihn so, und das ergebnisbasierte Mass traegt bei ihr das
   kleinste Gewicht - weil die Abschreibung auf einer Immobilienbilanz das
   Ergebnis dominiert, was ja der Grund fuer FFO ist.

   Keine Kombinierte Schadenquote fuer Versicherer: Schaeden und
   Betriebskosten stehen nicht als eigene Tags in den Exporten.

   WARUM DIE VORLAGEN IN IHRER EIGENEN GRUNDGESAMTHEIT RANGIEREN

   Eine Eigenkapitalquote von 14,6 % (WSBCO) ist gegen Industriewerte das
   unterste Dezil und fuer eine Bank normal. Die Vorlagenkomponenten werden
   deshalb ueber die 974 Titel des Branchentors normiert, die Peer-Stufe
   darin weiter ueber die SIC-Gruppe (6022 allein hat 101 Titel, also mehr
   als das Vertragsminimum von 20). Der Vertrag verlangt fuer die
   Universumsstufe 200 gueltige Emittenten: der Traeger-Bereich allein hat
   130 und koennte sie nie erfuellen, das gemeinsame Branchentor erfuellt
   sie fuer jede einzelne Komponente (mindestens 436).

   Damit bleibt zugleich jeder bisher veroeffentlichte Wert unveraendert:
   die generischen Komponenten behalten ihre Grundgesamtheit ohne die
   Branchentitel, genau wie bisher. Die Erweiterung oeffnet nur, was vorher
   NOT_APPLICABLE war.

   Wachstum bleibt in dieser Fassung generisch. Es ist vom Branchentor
   ausdruecklich ausgenommen und fuer 256 der 601 Banken schon verfuegbar;
   es zu ersetzen wuerde bestehende Werte neu berechnen statt geschlossene
   zu oeffnen. Was dadurch offen bleibt, ist gezaehlt: 345 Banken ohne
   Wachstumsfaktor, weil ihre Umsatzreihe fehlt.
   ========================================================================= */

/* Eine Grundgesamtheit fuer alle Vorlagen zusammen, damit die
   Universumsstufe das Vertragsminimum erreicht. */
const TEMPLATE_COHORT = "INDUSTRY";

const TEMPLATE_LABELS = {
  equityToAssets: { label: "Eigenkapitalquote", direction: "higher", unit: "ratio" },
  roaStability5y: { label: "Schwankung der Rendite auf die Bilanzsumme", direction: "lower", unit: "ratio",
    note: "Median der absoluten Abweichungen der jaehrlichen Rendite auf die Bilanzsumme von ihrem eigenen Median, ueber bis zu fuenf Geschaeftsjahre und erst ab vier." },
  positiveEarningsYears: { label: "Jahre mit Gewinn", direction: "higher", unit: "count", noWinsor: true },
  dividendCoverageByOcf: { label: "Ausschüttung gedeckt vom operativen Zahlungsfluss", direction: "higher", unit: "ratio",
    note: "Operativer Zahlungsfluss der letzten zwoelf Monate je gezahlter Jahresausschuettung. Die Ausschuettung kommt aus der Jahresreihe, weil die Exporte fuer sie kein TTM-Fenster fuehren." },
  roaTtm: { label: "Rendite auf die Bilanzsumme", direction: "higher", unit: "ratio" },
  roeTtm: { label: "Rendite auf das Eigenkapital", direction: "higher", unit: "ratio" },
  roaMedian3y: { label: "Rendite auf die Bilanzsumme, Median 3 Jahre", direction: "higher", unit: "ratio" },
  pretaxRoaTtm: { label: "Rendite auf die Bilanzsumme vor Steuern", direction: "higher", unit: "ratio",
    note: "Vorsteuerergebnis je durchschnittlicher Bilanzsumme. Ohne Steuerwirkung vergleichbar, wenn zwei Haeuser unterschiedlich besteuert werden." },
  netMarginTtm: { label: "Ergebnis je Umsatz", direction: "higher", unit: "ratio" },
  cashReturnOnAssets: { label: "Operativer Zahlungsfluss je Bilanzsumme", direction: "higher", unit: "ratio" },
  ocfMarginTtm: { label: "Operativer Zahlungsfluss je Umsatz", direction: "higher", unit: "ratio" },
  bookToMarket: { label: "Eigenkapital je Börsenwert", direction: "higher", unit: "ratio" },
  earningsYield: { label: "Gewinn je Börsenwert", direction: "higher", unit: "ratio" },
  pretaxEarningsYield: { label: "Vorsteuerergebnis je Börsenwert", direction: "higher", unit: "ratio" },
  dividendYield: { label: "Ausschüttung je Börsenwert", direction: "higher", unit: "ratio" },
  cashFlowYield: { label: "Operativer Zahlungsfluss je Börsenwert", direction: "higher", unit: "ratio" }
};

const TEMPLATE_GATES = {
  BALANCE_SHEET_FINANCIAL: isBank,
  INSURANCE_CARRIER: isInsurer,
  REAL_ESTATE_TRUST: isReit
};

/* Welche Komponente eine Vorlage zwingend braucht. Ohne sie sagt der
   Faktor nichts, auch wenn das Gewicht reicht. */
const TEMPLATE_MANDATORY = {
  BALANCE_SHEET_FINANCIAL: {
    quality: (has) => has("equityToAssets") && (has("roaStability5y") || has("positiveEarningsYears")),
    profitability: (has) => has("roaTtm") || has("roaMedian3y"),
    value: (has) => has("bookToMarket") || has("earningsYield")
  },
  INSURANCE_CARRIER: {
    quality: (has) => has("equityToAssets") && (has("roaStability5y") || has("positiveEarningsYears")),
    profitability: (has) => has("roaTtm") || has("roaMedian3y"),
    value: (has) => has("bookToMarket") || has("earningsYield")
  },
  REAL_ESTATE_TRUST: {
    quality: (has) => has("equityToAssets") &&
      (has("dividendCoverageByOcf") || has("roaStability5y") || has("positiveEarningsYears")),
    profitability: (has) => has("cashReturnOnAssets") || has("roaMedian3y"),
    value: (has) => has("cashFlowYield") || has("bookToMarket")
  }
};

/* Die Vorlagen entstehen aus dem Vertrag, nicht neben ihm: Gewicht,
   Fenster und Formel stehen dort, die Produktsprache hier. Fehlt eine
   Komponente im Vertrag oder weicht ein Gewicht ab, bricht der Lauf ab -
   zwei Quellen fuer dasselbe Gewicht sind ein Flattern, das niemandem
   auffaellt. */
function buildTemplates(contract) {
  const templates = {};
  const declared = contract.industryTemplates || {};
  for (const [id, gate] of Object.entries(TEMPLATE_GATES)) {
    const section = declared[id];
    if (!section) throw new Error("industry template missing from quant-v2 contract: " + id);
    const factors = {};
    for (const [factorId, factorSpec] of Object.entries(section.factors)) {
      let weightSum = 0;
      factors[factorId] = {
        minimumDataRequirements: factorSpec.minimumDataRequirements,
        components: factorSpec.components.map((component) => {
          const wording = TEMPLATE_LABELS[component.id];
          if (!wording) throw new Error("no product wording for template component " + id + ":" + component.id);
          weightSum += component.weight;
          return {
            id: component.id, weight: component.weight,
            direction: wording.direction, unit: wording.unit,
            label: wording.label, note: component.note || wording.note || null,
            noWinsor: wording.noWinsor === true,
            window: component.window || null, input: component.input || null
          };
        })
      };
      if (Math.abs(weightSum - 1) > 1e-9) {
        throw new Error("template weights must sum to 1: " + id + ":" + factorId + " = " + weightSum);
      }
    }
    templates[id] = {
      id, version: section.version, label: section.label, appliesTo: section.appliesTo,
      matches: gate, factors,
      mandatory: TEMPLATE_MANDATORY[id]
    };
  }
  return templates;
}

const templateFor = (templates, sic4) => {
  if (!finite(sic4)) return null;
  for (const template of Object.values(templates)) if (template.matches(sic4)) return template;
  return null;
};

/* --------------------------------------------------------------------------- */
function main() {
  const started = Date.now();
  const contract = readJSON(join(ROOT, "quant/methodology/quant-v2.json"));
  const priceFactors = readJSON(join(ROOT, "quant/data/market/factors/factors-FULL_UNIVERSE.json"));
  /* DIE GRUNDGESAMTHEIT IST DAS PRODUKTUNIVERSUM, NICHT DIE FAKTORDATEI.
   *
   * Die Faktordatei baut der Marktdaten-Lauf; nach einem Universumswechsel
   * (02.10.2026: 22 Schuldverschreibungen ausgeschlossen, DEBT) traegt sie
   * bis zum naechsten Lauf noch Zeilen, die nicht mehr im Produkt stehen.
   * Hier wuerden sie Faktorzeilen bekommen - und als Geschwister eines
   * Emittenten dessen Stammaktie den Boersenwert nehmen (PRHI neben dem
   * Senior Note PRHIZ). Gezaehlt wird deshalb nur, wer im kanonischen
   * Produktuniversum steht; die Zahl der verworfenen Zeilen steht im Bericht. */
  /* Wiederverwendete Kuerzel (quant/config/ticker-reuse-quarantine.json, #1206) stehen weiter im Universum,
   * tragen aber eine ungesicherte Identitaet (heute ein ETF unter dem Kuerzel der alten Gesellschaft). Sie
   * bekommen keine Faktorzeile und zaehlen in keinem Rang mit; die Zahl steht im Bericht. */
  const produktuniversum = resolveProductUniverse(ROOT), universum = produktuniversum.securities;
  const identityQuarantined = universum.filter((s) => s.identityStatus === "IDENTITY_QUARANTINED").map((s) => s.securityId).sort();
  const imProdukt = new Set(universum.filter((s) => s.identityStatus !== "IDENTITY_QUARANTINED").map((s) => s.securityId));
  const vorFilter = priceFactors.securities.length;
  priceFactors.securities = priceFactors.securities.filter((s) => imProdukt.has(s.securityId));
  const outsideProductUniverse = vorFilter - priceFactors.securities.length;
  const taxonomy = readJSON(join(ROOT, "quant/data/product/sic-peer-taxonomy-v1.json"));

  if (contract.methodologyVersion !== FactorEvidence.DERIVED_FROM) {
    throw new Error("factor contract drifted: expected " + FactorEvidence.DERIVED_FROM);
  }
  if (contract.publication.allowed !== false) {
    throw new Error("quant-v2 publication opened; this materializer must be revisited before it runs again");
  }

  const templates = buildTemplates(contract);

  /* ----------------------------------------------------------------------
     EINE AKTIENMETHODIK GILT FUER AKTIEN.

     Owner-Entscheidung vom 28.09.2026: ein Papier, dessen veroeffentlichter
     Name ausdruecklich eine andere Gattung nennt, ist keine Aktie - auch wenn
     der Anbieter das unspezifische assetType="Stock" meldet. Gemessen sind
     das 136 Instrumente, die "... ETF" heissen.

     Gemessen am 28.09.2026, was sie hier bisher bekamen: 136 Faktorzeilen,
     34 davon mit bewerteten Eigenschaften (immer Kursstaerke und
     Schwankungsbreite), 9 mit einem berechneten Boersenwert, 0 mit einer
     Bewertung. Kursstaerke ist fuer einen Fonds eine wahre Zahl - aber diese
     Methodik rechnet sieben Eigenschaften eines UNTERNEHMENS und nennt das
     Ergebnis "wie stark die Aktie dasteht". Zwei von sieben davon auf einen
     Rentenfonds anzuwenden ist der falsche Rahmen, nicht eine kleine Luecke,
     und ein "Boersenwert" eines Fonds ist sein Nettovermoegen unter einem
     falschen Namen.

     Deshalb faellt die Zeile hier ganz - fail-closed, mit belegtem Grund.
     Der Titel bleibt im Instrumenten- und Suchuniversum; was er verliert,
     ist die Aktienanalyse. Der Grund steht im Bericht und die Oberflaeche
     sagt ihn in Alltagssprache.

     Die Grundlage ist der Wertpapierstamm und nicht eine zweite Regel: nur
     Instrumente mit HOHER Konfidenz aus einem positiven Beleg
     (SECURITY_NAME / PROVIDER_ASSET_TYPE) und einer Gattung, die keine Aktie
     ist. Ein COMMON_STOCK aus dem Restfall bleibt unberuehrt.
     ---------------------------------------------------------------------- */
  const AKTIENGATTUNGEN = new Set(["COMMON_STOCK", "ADR"]);
  const BELEGTE_BASIS = new Set(["SECURITY_NAME", "PROVIDER_ASSET_TYPE"]);
  const keineAktie = new Map();
  {
    const dir = join(ROOT, "quant/data/universe/instruments");
    if (existsSync(dir)) {
      for (const datei of readdirSync(dir)) {
        if (!datei.endsWith(".json")) continue;
        for (const instrument of (readJSON(join(dir, datei)).instruments || [])) {
          if (AKTIENGATTUNGEN.has(instrument.securityType)) continue;
          if (instrument.securityTypeConfidence !== "HIGH") continue;
          if (!BELEGTE_BASIS.has(instrument.securityTypeBasis)) continue;
          keineAktie.set(instrument.symbol, {
            type: instrument.securityType, basis: instrument.securityTypeBasis,
            name: instrument.companyName || null
          });
        }
      }
    }
  }

  const columns = Object.fromEntries(taxonomy.rowColumns.map((name, index) => [name, index]));
  const peerByTicker = new Map();
  for (const row of taxonomy.rows) {
    peerByTicker.set(row[columns.ticker], {
      securityId: row[columns.securityId],
      cik: row[columns.cik],
      sic4: Number.parseInt(row[columns.sic4], 10),
      division: row[columns.sicDivision],
      level: row[columns.peerLevel],
      confidence: row[columns.peerConfidence],
      penalty: row[columns.confidencePenaltyRequired] === true
    });
  }

  /* Welche notierten Zeilen derselbe Emittent im Produktuniversum fuehrt.
     Gezaehlt wird genau die Grundgesamtheit, die ueberhaupt einen
     Boersenwert bekommen kann - die Titel dieses Laufs -, damit die Regel
     nicht an einer delisteten Zeile haengt, die nirgends erscheint. */
  const listingsByCik = new Map();
  for (const security of priceFactors.securities) {
    const cik = peerByTicker.get(security.ticker)?.cik;
    if (!cik) continue;
    if (!listingsByCik.has(cik)) listingsByCik.set(cik, []);
    listingsByCik.get(cik).push(security.ticker);
  }

  /* 1. Last close per ticker, from the published technical bundles. */
  const closeByTicker = new Map();
  for (const file of readdirSync(TECHNICAL_DIR)) {
    if (!file.endsWith(".json.gz") || file.startsWith("signals-")) continue;
    const bundle = JSON.parse(gunzipSync(readFileSync(join(TECHNICAL_DIR, file))));
    if (bundle.schemaVersion !== "technical-product-artifact-1.0.0") continue;
    for (const [ticker, instrument] of Object.entries(bundle.instruments || {})) {
      const closes = instrument?.bars?.close, stamps = instrument?.bars?.timestamps;
      if (!Array.isArray(closes) || !closes.length || !Array.isArray(stamps)) continue;
      const close = closes.at(-1);
      if (finite(close) && close > 0) {
        closeByTicker.set(ticker, {
          close, asOf: stamps.at(-1), basis: instrument.priceSeriesType,
          downsideVolatility252d: downsideVolatility(closes, 252)
        });
      }
    }
  }

  /* 2. Per-security raw values. Fundamentals are read once per issuer. */
  const cutoff = priceFactors.securities.reduce((latest, row) => (row.asOf > latest ? row.asOf : latest), priceFactors.securities[0].asOf);

  /* 1b. DER KURS, DEN DIE AKTIENSEITE SCHON ZEICHNET.
   *
   * Der Boersenwert las seinen Kurs nur aus den Technical-Buendeln. Gemessen
   * am 26.09.2026: 131 Titel haben einen zeitpunktsicheren Anteilsbestand,
   * einen veroeffentlichten Schlusskurs vom 2026-09-25 - denselben, den die
   * Aktienseite zeichnet und die Universumsliste fuehrt - und trugen trotzdem
   * keinen Boersenwert, weil kein Buendel fuer sie existiert. Dieselbe
   * Vertragspruefung wie in der Liste, aus einer geteilten Engine, damit hier
   * nicht die zweite Fassung derselben Regel steht.
   *
   * Nur der LETZTE Punkt taugt dafuer: die Splitbereinigung normiert auf den
   * juengsten Stand, dort sind bereinigter und roher Schluss derselbe Wert. */
  const DISCOVER_DIR = join(ROOT, "quant/data/market/discover-series");
  let kursAusReihe = 0;
  if (existsSync(DISCOVER_DIR)) {
    for (const security of priceFactors.securities) {
      if (closeByTicker.has(security.ticker) || !security.securityId) continue;
      const pfad = join(DISCOVER_DIR, security.securityId + ".json");
      if (!existsSync(pfad)) continue;
      let punkt = null;
      try { punkt = PublishedClose.lastPoint(readJSON(pfad), cutoff); } catch { punkt = null; }
      if (!punkt) continue;
      closeByTicker.set(security.ticker, {
        close: punkt.close, asOf: punkt.date, basis: punkt.basis,
        source: "PUBLISHED_CLOSE_FROM_SERIES",
        /* Die Halbabweichung kommt aus den Buendeln; diese Reihe liefert sie
           nicht, und ein Ersatz waere eine zweite Rechnung. */
        downsideVolatility252d: null
      });
      kursAusReihe += 1;
    }
  }

  /* Published snapshots of this methodology, oldest first. Only values that
     were published on those dates become a comparison point; nothing is
     recomputed for a past date. */
  const priorDir = join(HISTORY_ROOT, FactorEvidence.METHODOLOGY_VERSION);
  const historyByTicker = new Map();
  if (existsSync(priorDir)) {
    const files = readdirSync(priorDir).filter((name) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(name)).sort();
    for (const file of files) {
      const snapshot = JSON.parse(gunzipSync(readFileSync(join(priorDir, file))));
      if (snapshot.schemaVersion !== FactorEvidence.SNAPSHOT_SCHEMA) continue;
      if (snapshot.methodologyVersion !== FactorEvidence.METHODOLOGY_VERSION) continue;
      if (snapshot.asOf >= cutoff) continue;
      const order = snapshot.fields.map((id) => id.slice((FactorEvidence.NAMESPACE + ".").length));
      for (const [ticker, values] of Object.entries(snapshot.rows || {})) {
        if (!historyByTicker.has(ticker)) historyByTicker.set(ticker, []);
        historyByTicker.get(ticker).push({
          asOf: snapshot.asOf,
          factors: Object.fromEntries(order.map((id, index) => [id, values[index]]))
        });
      }
    }
  }
  const docCache = new Map();
  const records = [];
  const gapCounts = new Map();
  const countGap = (key) => gapCounts.set(key, (gapCounts.get(key) || 0) + 1);

  const uebersprungen = [];
  for (const security of priceFactors.securities) {
    const ticker = security.ticker;
    /* Kein Aktienfaktor fuer ein Papier, das belegt keine Aktie ist. Die
       Zeile entsteht nicht - und der Grund wird gezaehlt, damit die
       Oberflaeche ihn nennen kann statt "keine Daten". */
    const fremdeGattung = keineAktie.get(ticker);
    if (fremdeGattung) {
      uebersprungen.push({ ticker, ...fremdeGattung });
      countGap("NOT_AN_EQUITY_LISTING:" + fremdeGattung.type);
      continue;
    }
    const peer = peerByTicker.get(ticker) || null;
    const quote = closeByTicker.get(ticker) || null;
    /* The certified price factors plus the one value derived here from the
       published bar series. Derived values keep their own basis label. */
    const priceRaw = !finite(security.values?.downsideVolatility252d) && finite(quote?.downsideVolatility252d)
      ? { ...(security.values || {}), downsideVolatility252d: quote.downsideVolatility252d }
      : (security.values || {});
    /* EINGEFRORENER KURS (Plausibilitaetspruefung 13.11.2026, Befund b4; V10-Studie Befund 5):
     * Ein Jahr ohne jede Tagesbewegung (Schwankungsbreite exakt 0) ist kein ruhiger Kurs, sondern
     * ein Kurs, der nicht mehr gehandelt oder nicht mehr geliefert wird. Solche Titel bekamen
     * Risk 97,6 und ein mittleres Momentum. Ihre Kursbausteine fallen weg (Momentum und Risk
     * dann nicht verfuegbar), statt eine Bestnote aus einer Datenluecke zu machen. */
    const frozenPrice = finite(priceRaw.volatility252d) && priceRaw.volatility252d === 0;
    if (frozenPrice) countGap("STALE_PRICE_SERIES_ZERO_VOLATILITY");
    const price = frozenPrice ? {} : priceRaw;
    const priceStatus = security.fieldStatus || {};

    let fundamentals = null;
    if (peer?.cik) {
      if (!docCache.has(peer.cik)) {
        const path = join(CONSUMER_DIR, "CIK" + peer.cik + ".json");
        docCache.set(peer.cik, existsSync(path) ? readJSON(path) : null);
      }
      const doc = docCache.get(peer.cik);
      if (doc) {
        /* Market capitalization needs both a PIT-safe share count and a
           published close. The first pass resolves the share count; the
           second computes the price-dependent block from it rather than
           guessing a capitalization beforehand. */
        const shares = FundamentalInputs.compute(doc, cutoff, null)?.shares || null;
        /* EIN ANTEILSBESTAND JE EMITTENT, ABER MEHRERE NOTIERTE ZEILEN.
         *
         * Gemessen am 26.09.2026 im veroeffentlichten Artefakt: 110 CIKs
         * tragen 304 Kuerzel, 210 davon mit einem Bewertungsfaktor - und
         * jeder dieser Boersenwerte entstand als Anteilsbestand DES
         * EMITTENTEN mal dem Kurs DIESER ZEILE. Das ergibt Zahlen, die es
         * nicht gibt: AMJB, eine Schuldverschreibung von JPMorgan, erbte
         * JPMs 1.408 Mrd; TBB, eine Anleihe von AT&T, 173,9 Mrd; SOJC bis
         * SOJF je die 93,4 Mrd von Southern; vierzehn gehebelte
         * Indexschuldverschreibungen je die 122 Mrd von BMO. Und GOOG wie
         * GOOGL trugen beide den Gesamtbestand von Alphabet, also einen
         * Emittenten zweimal.
         *
         * Welche der Zeilen der Bestand beschreibt, sagt weder der Export
         * (er listet alle Kuerzel des CIK gleichrangig) noch das
         * SEC-Verzeichnis (es nennt fuer jede Zeile denselben Firmennamen).
         * Ohne diese Zuordnung ist ein Boersenwert nicht berechenbar,
         * sondern nur behauptbar - und eine Zeile mit einer erfundenen
         * Bewertung steht im Screener neben echten.
         *
         * Deshalb: kein Boersenwert, wo der Bestand keiner Zeile zuzuordnen
         * ist. Keine Kuerzel-Sonderlogik, keine Heuristik auf Suffixe - die
         * naechste Zeile ist immer die, die sie widerlegt. Was sie
         * zurueckbringen wuerde, ist ein Bestand JE GATTUNG: die
         * Deckblattangabe `dei:EntityCommonStockSharesOutstanding` wird je
         * Gattung eingereicht, und der Export fasst sie zu einer Zahl
         * zusammen. Das ist Arbeit in der SEC-Schicht, kein Anbieterkauf. */
        const zeilen = listingsByCik.get(peer.cik) || [];
        const zuordenbar = zeilen.length <= 1;
        /* BOERSENWERT NUR AUS AUSSTEHENDEN AKTIEN (market-cap-1.0.0).
         * Bis Mapping 1.5.0 fiel die SEC-Schicht auf `CommonStockSharesIssued`
         * zurueck - ausgegebene Aktien einschliesslich eigener. JPMorgan stand
         * so mit 4,10 statt 2,66 Mrd Aktien da, der Boersenwert 54 % zu hoch.
         * Nennt die Konsumschicht das Konzept der Aktienzahl, muss es eine
         * ausstehende Zahl sein; sonst wird zurueckgehalten, nie ersetzt. */
        const sharesConcept = doc.ttm && doc.ttm.shares_outstanding ? doc.ttm.shares_outstanding.concept || null : null;
        const ausstehend = !sharesConcept || MarketCap.OUTSTANDING_CONCEPTS.includes(sharesConcept);
        if (sharesConcept) countGap("SHARE_COUNT_CONCEPT_KNOWN");
        /* GLEICHE WAEHRUNG (market-cap-1.1.0). CNFinance (20-F, berichtet in
         * CNY) stand mit 1,56 Mrd Stammaktien x Kurs des ADS da - Boersenwert
         * um das Verhaeltnis Schein:Aktie verfaelscht, und Gewinn in CNY
         * wurde durch einen Boersenwert in USD geteilt. Rund 650 Emittenten
         * berichten nicht in USD; keiner traegt eine verlaessliche
         * ADS-Quote. Also: Berichtswaehrung ungleich USD -> zurueckhalten. */
        const berichtswaehrung = MarketCap.reportingCurrency(doc.units);
        const gleicheWaehrung = MarketCap.sameCurrencyAsListing(doc.units);
        /* SKALA (market-cap-1.2.0): Zehnerpotenz-Sprung gegen die vorherigen Quartalszahlen oder > 8e12 USD -> zurueckhalten. */
        const rohwert = shares && quote ? shares.value * quote.close : null;
        const skalaPlausibel = MarketCap.scalePlausible(shares, doc, cutoff, rohwert);
        const marketCap = shares && quote && zuordenbar && ausstehend && gleicheWaehrung && skalaPlausibel ? rohwert : null;
        fundamentals = FundamentalInputs.compute(doc, cutoff, marketCap);
        if (fundamentals) {
          fundamentals.marketCap = finite(marketCap) ? marketCap : null;
          fundamentals.priceAsOf = quote?.asOf || null;
          fundamentals.marketCapReason = finite(marketCap) ? null
            : (!zuordenbar ? "SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING"
              : !shares ? "NO_PIT_SHARE_COUNT"
              : !ausstehend ? "SHARE_COUNT_NOT_OUTSTANDING"
              : !gleicheWaehrung ? "REPORTING_CURRENCY_NOT_LISTING_CURRENCY"
              : !skalaPlausibel ? "SHARE_COUNT_SCALE_SUSPECT" : "NO_PUBLISHED_CLOSE");
          fundamentals.sharesConcept = sharesConcept;
          fundamentals.reportingCurrency = berichtswaehrung;
          if (!ausstehend) countGap("SHARE_COUNT_NOT_OUTSTANDING");
          if (!gleicheWaehrung) countGap("REPORTING_CURRENCY_NOT_LISTING_CURRENCY");
          if (!skalaPlausibel) countGap("SHARE_COUNT_SCALE_SUSPECT");
          if (!zuordenbar) {
            fundamentals.issuerListings = zeilen.slice().sort();
            countGap("SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING");
          }
        } else countGap("FUNDAMENTALS_DOCUMENT_INVALID");
      } else countGap("FUNDAMENTALS_DOCUMENT_MISSING");
    } else countGap("IDENTITY_UNRESOLVED");

    records.push({ security, ticker, peer, price, priceStatus, fundamentals, quote });
  }

  /* Ranglisten- und Perzentil-Grundgesamtheit (Steuerung 22.11.2026): nur Stammaktien und ADR (quant/engines/
     ranking-population.js). Getrennte Klassen bleiben im Produkt, rechnen aber in keine Normalisierung und tragen je
     Faktor NOT_APPLICABLE / NOT_IN_COMMON_STOCK_RANKING. Gattung aus der Eignungsschicht. */
  const gattung = new Map(JSON.parse(readFileSync(join(ROOT, "quant/data/market/security-master/eligibility.json"), "utf8")).decisions
    .map((d) => [d.securityId, d.instrument_type]));
  const rankable = records.map((record) => RankingPopulation.isRankable(gattung.get(record.security.securityId)));

  /* 3. Cross-sectional normalization, per component, universe and peer. */
  const allComponents = [];
  for (const [factorId, list] of Object.entries(PRICE_COMPONENTS)) list.forEach((spec) => allComponents.push({ factorId, spec, source: "price" }));
  for (const [factorId, list] of Object.entries(FUNDAMENTAL_COMPONENTS)) list.forEach((spec) => allComponents.push({ factorId, spec, source: "fundamentals" }));

  /* Die Vorlagenkomponenten werden einmal je Kennzahl normiert, nicht
     einmal je Vorlage: der Rang einer Eigenkapitalquote im Branchentor ist
     derselbe, ob die Bank sie mit 0,30 und der REIT sie mit 0,30 gewichtet.
     Das Gewicht steht in der Vorlage, der Rang hier - deshalb traegt der
     Vereinigungs-Eintrag bewusst kein Gewicht. */
  const templateComponentKeys = new Set();
  for (const template of Object.values(templates)) {
    for (const [factorId, factorSpec] of Object.entries(template.factors)) {
      for (const component of factorSpec.components) {
        const key = factorId + ":" + component.id;
        if (templateComponentKeys.has(key)) continue;
        templateComponentKeys.add(key);
        allComponents.push({
          factorId,
          spec: { ...component, weight: null },
          source: "template"
        });
      }
    }
  }

  const scores = new Map(); /* componentId -> array aligned with records */
  const peerSizes = new Map();

  for (const { factorId, spec, source } of allComponents) {
    const key = (source === "template" ? TEMPLATE_COHORT + ":" : "") + factorId + ":" + spec.id;
    if (spec.unavailable) { scores.set(key, records.map(() => null)); continue; }

    const raws = records.map((record, index) => {
      if (!rankable[index]) return null;
      if (source === "price") {
        /* Der Zustand kommt mit: eine Komponente darf einen Wert
           ablehnen, dessen fieldStatus ihn nicht traegt. */
        const value = spec.read(record.price, record.priceStatus);
        return finite(value) ? value : null;
      }
      if (!record.fundamentals) return null;
      /* Zwei getrennte Grundgesamtheiten, damit kein veroeffentlichter Wert
         sich verschiebt: die generische Kennzahl rangiert weiter ohne die
         Branchentitel, die Vorlagenkennzahl nur unter ihnen. */
      const inTemplate = Boolean(templateFor(templates, record.peer?.sic4));
      if (source === "template") { if (!inTemplate) return null; }
      else if (inTemplate && factorId !== "growth") return null;
      const value = record.fundamentals.raws[spec.id];
      return finite(value) ? value : null;
    });

    /* Universe leg. */
    const bounds = spec.noWinsor ? null : FactorEvidence.winsorBounds(raws);
    const universeValues = raws.map((value) => (value === null ? null : FactorEvidence.clamp(value, bounds)));
    const validUniverse = universeValues.filter((value) => value !== null).length;
    const universePercentiles = validUniverse >= contract.normalization.peerFallback.at(-1).minimumValidIssuers
      ? FactorEvidence.midrankPercentiles(universeValues, spec.direction)
      : records.map(() => null);

    /* Peer legs. A level only counts when it reaches the contract minimum
       for this very metric, not for the population. */
    const groupsByLevel = { sic4_industry: new Map(), sic_division: new Map() };
    records.forEach((record, index) => {
      if (universeValues[index] === null || !record.peer) return;
      const industry = finite(record.peer.sic4) ? String(record.peer.sic4) : null;
      if (industry) {
        if (!groupsByLevel.sic4_industry.has(industry)) groupsByLevel.sic4_industry.set(industry, []);
        groupsByLevel.sic4_industry.get(industry).push(index);
      }
      if (record.peer.division) {
        if (!groupsByLevel.sic_division.has(record.peer.division)) groupsByLevel.sic_division.set(record.peer.division, []);
        groupsByLevel.sic_division.get(record.peer.division).push(index);
      }
    });

    const peerPercentiles = records.map(() => null);
    const peerLevels = records.map(() => "universe");
    const peerGroupSizes = records.map(() => validUniverse);

    for (const level of ["sic_division", "sic4_industry"]) {
      const minimum = contract.normalization.peerFallback.find((entry) => entry.level === (level === "sic4_industry" ? "industry" : "sector")).minimumValidIssuers;
      for (const [groupId, indices] of groupsByLevel[level]) {
        if (indices.length < minimum) continue;
        const groupValues = indices.map((index) => universeValues[index]);
        const groupBounds = spec.noWinsor ? null : FactorEvidence.winsorBounds(groupValues);
        const clamped = groupValues.map((value) => FactorEvidence.clamp(value, groupBounds));
        const percentiles = FactorEvidence.midrankPercentiles(clamped, spec.direction);
        indices.forEach((index, position) => {
          peerPercentiles[index] = percentiles[position];
          peerLevels[index] = level;
          peerGroupSizes[index] = indices.length;
        });
        peerSizes.set(level + ":" + groupId, indices.length);
      }
    }

    scores.set(key, records.map((_, index) => {
      if (universeValues[index] === null) return null;
      const blended = FactorEvidence.blend(peerPercentiles[index], universePercentiles[index], peerLevels[index]);
      if (!finite(blended)) return null;
      return {
        raw: raws[index],
        winsorized: universeValues[index],
        score: blended,
        peerPercentile: peerPercentiles[index],
        universePercentile: universePercentiles[index],
        peerLevel: peerLevels[index],
        peerSize: peerGroupSizes[index]
      };
    }));
  }

  /* 4. Assemble factors per security. */
  const out = new Map(); /* shard -> {ticker: record} */
  const componentSpecs = {};
  const factorStates = Object.fromEntries(FactorEvidence.FACTOR_ORDER.map((id) => [id, { AVAILABLE: 0, UNAVAILABLE: 0, NOT_APPLICABLE: 0 }]));
  const reasonCounts = {};
  const componentCoverage = {};

  records.forEach((record, index) => {
    const factors = {};
    const recordTemplate = templateFor(templates, record.peer?.sic4);

    for (const factorId of FactorEvidence.FACTOR_ORDER) {
      /* revisions ist fuer jeden Titel BLOCKED_EXTERNAL (Vertrag), auch ausserhalb der Stammaktien-Rangliste. */
      if (!rankable[index] && factorId !== "revisions") {
        factors[factorId] = { state: "NOT_APPLICABLE", reason: RankingPopulation.REASON, reasonText: RankingPopulation.TEXT, score: null,
          availableWeight: 0, confidence: null, components: [], peer: null };
        factorStates[factorId].NOT_APPLICABLE += 1;
        reasonCounts[RankingPopulation.REASON] = (reasonCounts[RankingPopulation.REASON] || 0) + 1;
        continue;
      }
      if (factorId === "revisions") {
        factors.revisions = {
          state: "UNAVAILABLE", reason: "BLOCKED_EXTERNAL", score: null, availableWeight: 0, confidence: null,
          components: [], peer: null,
          blocker: contract.factors.revisions.blocker
        };
        factorStates.revisions.UNAVAILABLE += 1;
        reasonCounts.BLOCKED_EXTERNAL = (reasonCounts.BLOCKED_EXTERNAL || 0) + 1;
        continue;
      }

      const fundamentalFactor = Boolean(FUNDAMENTAL_COMPONENTS[factorId]);
      /* Die Branchenvorlage ersetzt die generische Formel fuer genau die
         drei Faktoren, die sie fuehrt. Wachstum bleibt generisch, weil es
         vom Branchentor ohnehin ausgenommen ist. */
      const templateFactor = recordTemplate && recordTemplate.factors[factorId] ? recordTemplate.factors[factorId] : null;
      const specs = templateFactor ? templateFactor.components : (PRICE_COMPONENTS[factorId] || FUNDAMENTAL_COMPONENTS[factorId]);
      const scoreKey = (spec) => (templateFactor ? TEMPLATE_COHORT + ":" : "") + factorId + ":" + spec.id;

      const components = specs.map((spec) => {
        const entry = spec.unavailable ? null : scores.get(scoreKey(spec))[index];
        const contractComponent = templateFactor
          ? spec
          : contract.factors[factorId].components.find((component) => component.id === spec.id);
        const base = {
          id: spec.id, label: spec.label, weight: spec.weight, direction: spec.direction, unit: spec.unit,
          basis: spec.basis || null, note: spec.note || null,
          window: contractComponent?.window || null,
          input: contractComponent?.input || null
        };
        if (spec.unavailable) return { ...base, state: "UNAVAILABLE", reason: spec.unavailable, raw: null, score: null };
        if (!entry) {
          /* Welche Komponente am Boersenwert haengt, sagt die Engine, in der
             die Abhaengigkeit entsteht - nicht die Formelzeile des Vertrags.
             Die ist Prosa ("market capitalization", "enterprise value"), und
             eine Suche nach `marketCap` darin fand nur die Vorlagen, die ich
             selbst so geschrieben hatte: T, SO, GOOG und GOOGL sagten
             deshalb weiter "Eingabe nicht materialisiert", obwohl ihr
             Boersenwert zurueckgehalten wurde. */
          const haengtAmBoersenwert = FundamentalInputs.MARKET_CAP_DEPENDENT_RAWS.includes(spec.id);
          const reason = fundamentalFactor && !record.fundamentals ? "FUNDAMENTALS_UNAVAILABLE"
            : (haengtAmBoersenwert && MARKET_CAP_WITHHELD.includes(record.fundamentals?.marketCapReason))
              ? record.fundamentals.marketCapReason
              : "INPUT_NOT_MATERIALIZED";
          return { ...base, state: "UNAVAILABLE", reason, raw: null, score: null };
        }
        const countKey = scoreKey(spec);
        componentCoverage[countKey] = (componentCoverage[countKey] || 0) + 1;
        return {
          ...base, state: "AVAILABLE", reason: null,
          raw: round(entry.raw), score: round(entry.score, 2),
          peerPercentile: round(entry.peerPercentile, 2), universePercentile: round(entry.universePercentile, 2),
          peerLevel: entry.peerLevel, peerSize: entry.peerSize
        };
      });

      let assembled = FactorEvidence.assembleFactor(
        templateFactor ? { minimumDataRequirements: templateFactor.minimumDataRequirements } : contract.factors[factorId],
        components);
      /* Mandatory components are a contract statement, checked after the
         arithmetic so that a satisfied weight can never overrule them. */
      if (assembled.state === "AVAILABLE") {
        const has = (id) => components.some((component) => component.id === id && component.state === "AVAILABLE");
        const mandatoryMissing = templateFactor
          ? !recordTemplate.mandatory[factorId](has)
          : mandatoryUnmet(factorId, components);
        if (mandatoryMissing) assembled = { state: "UNAVAILABLE", reason: "MANDATORY_COMPONENT_MISSING", score: null, availableWeight: assembled.availableWeight };
      }
      /* Traegt der ganze Faktor keinen Wert und liegt es an jeder einzelnen
         Komponente an derselben Ursache, dann nennt der Faktor sie auch -
         sonst stuende ueber einer Seite "Eingabe nicht materialisiert",
         waehrend darunter fuenfmal der eigentliche Grund steht. */
      if (assembled.state !== "AVAILABLE") {
        const fehlende = components.filter((component) => component.state !== "AVAILABLE");
        const grund = fehlende.length ? fehlende[0].reason : null;
        if (MARKET_CAP_WITHHELD.includes(grund) && fehlende.every((component) => component.reason === grund)) {
          assembled = { ...assembled, reason: grund };
        }
      }

      const available = components.filter((component) => component.state === "AVAILABLE");
      const peerLevel = available.length ? mostCommon(available.map((component) => component.peerLevel)) : null;
      const confidenceValue = assembled.state === "AVAILABLE"
        ? FactorEvidence.confidence({
          coverage: (assembled.availableWeight / 1) * 100,
          freshness: freshnessScore(fundamentalFactor ? record.fundamentals?.availableAt : record.security.asOf, cutoff),
          peerQuality: peerLevel === "sic4_industry" ? 100 : peerLevel === "sic_division" ? 75 : 45,
          historyDepth: fundamentalFactor ? Math.min(100, ((record.fundamentals?.annualYears || 0) / 10) * 100) : Math.min(100, (record.security.bars / 1260) * 100),
          provenance: record.security.dataQuality === "PASS" ? 100 : 50
        })
        : null;

      /* Only measurements travel per security; the wording, weight, window
         and contract input of a component live once in the artifact head. */
      components.forEach((component) => {
        /* Eine Vorlagenkomponente traegt ihr eigenes Gewicht und ihre eigene
           Formel. Sie steht deshalb unter ihrem Vorlagennamen im Kopf des
           Artefakts, und die generische Kennzahl desselben Namens bleibt
           daneben unveraendert stehen - fuer jeden Leser, der kein
           Branchentitel ist. */
        const key = (templateFactor ? recordTemplate.id + ":" : "") + factorId + ":" + component.id;
        if (!componentSpecs[key]) {
          componentSpecs[key] = {
            label: component.label, weight: component.weight, direction: component.direction,
            unit: component.unit, basis: component.basis, note: component.note,
            window: component.window, input: component.input
          };
        }
      });

      factors[factorId] = {
        state: assembled.state,
        reason: assembled.reason,
        score: assembled.state === "AVAILABLE" ? round(assembled.score, 2) : null,
        availableWeight: round(assembled.availableWeight, 4),
        confidence: confidenceValue,
        components: components.map((component) => (component.state === "AVAILABLE"
          ? { id: component.id, state: "AVAILABLE", raw: component.raw, score: component.score, peerPercentile: component.peerPercentile, universePercentile: component.universePercentile, peerLevel: component.peerLevel, peerSize: component.peerSize }
          : { id: component.id, state: "UNAVAILABLE", reason: component.reason })),
        peer: peerLevel ? { level: peerLevel, industry: record.peer?.sic4 ?? null, division: record.peer?.division ?? null, confidencePenalty: peerLevel === "universe" } : null
      };

      factorStates[factorId][assembled.state] += 1;
      if (assembled.reason) reasonCounts[assembled.reason] = (reasonCounts[assembled.reason] || 0) + 1;
    }

    const change = ChangeEngine.build({
      price: record.price, priceStatus: record.priceStatus,
      fundamentals: record.fundamentals?.change || null,
      asOf: record.security.asOf, basis: record.security.basis,
      factors: Object.fromEntries(FactorEvidence.FACTOR_ORDER
        .filter((id) => factors[id].state === "AVAILABLE")
        .map((id) => [id, factors[id].score])),
      factorHistory: historyByTicker.get(record.ticker) || null
    });

    const published = {
      ticker: record.ticker,
      securityId: record.security.securityId,
      cik: record.peer?.cik || null,
      asOf: record.security.asOf,
      dataCutoff: cutoff,
      priceBasis: record.security.basis,
      /* WORAUF gerechnet wurde, nicht nur WELCHE SPALTE. Seit
         quant-v2.1.0 ist das der Unterschied zwischen Kursstaerke und
         Anlegerrendite, und er darf nicht aus der Spalte erraten werden
         muessen. */
      returnBasis: record.security.returnBasis || null,
      priceSource: record.security.priceSource || null,
      /* Die Anlegerrendite: eigene Evidenz neben dem Faktor, nie darin.
         Sie beantwortet "Was haette ein Anleger inklusive Ausschuettungen
         verdient?" - der Momentumfaktor beantwortet "Wie stark bewegt
         sich der Kurs?". Option C, Owner-Entscheidung 2026-09-24. */
      investorReturn: record.security.investorReturn
        ? { state: record.security.investorReturn.state,
            reason: record.security.investorReturn.reason || null,
            basis: record.security.investorReturn.basis,
            returns: record.security.investorReturn.returns || {},
            return12M1M: record.security.investorReturn.return12M1M ?? null,
            isFactorComponent: false }
        : { state: "UNAVAILABLE", reason: "NOT_MATERIALIZED", basis: "TOTAL_RETURN",
            returns: {}, return12M1M: null, isFactorComponent: false },
      bars: record.security.bars,
      dataQuality: record.security.dataQuality,
      fundamentalsAsOf: record.fundamentals?.fundamentalsAsOf || null,
      fundamentalsAvailableAt: record.fundamentals?.availableAt || null,
      /* Wie viele Geschaeftsjahre die Abschluesse dieses Titels abdecken.
         Die Konfidenz rechnet damit schon; veroeffentlicht war sie nicht, und
         eine Seite konnte deshalb nicht sagen "ein Geschaeftsjahr liegt vor,
         die Dreijahresfenster brauchen drei". */
      fundamentalYears: record.fundamentals?.annualYears ?? null,
      marketCap: record.fundamentals?.marketCap ?? null,
      /* Warum kein Boersenwert - und bei mehreren Zeilen eines Emittenten
         welche es sind. Ohne diesen Grund liest eine fehlende Bewertung wie
         ein Defekt, und mit ihm wie das, was sie ist. */
      marketCapReason: record.fundamentals?.marketCapReason ?? null,
      /* Woher der Kurs kam, der den Boersenwert gebildet hat. Ein Leser soll
         nicht raten muessen, ob dahinter ein Technical-Buendel oder die
         veroeffentlichte Tagesreihe steht. */
      marketCapPriceSource: finite(record.fundamentals?.marketCap)
        ? (record.quote?.source || "TECHNICAL_BUNDLE_CLOSE") : null,
      issuerListings: record.fundamentals?.issuerListings ?? null,
      peer: record.peer ? { level: record.peer.level, industry: record.peer.sic4, division: record.peer.division, confidence: record.peer.confidence } : null,
      /* Nach welcher Vorlage die Fundamentalfaktoren dieses Titels gemessen
         wurden. Ohne Eintrag gilt die generische Formel - so liest ein
         Verbraucher den Unterschied, statt ihn aus dem Branchenschluessel
         nachbauen zu muessen. */
      template: recordTemplate
        ? { id: recordTemplate.id, version: recordTemplate.version, label: recordTemplate.label, appliesTo: recordTemplate.appliesTo }
        : null,
      factors,
      composite: { state: "WITHHELD", reason: "QUANT_V2_NOT_ACTIVE" },
      change: ChangeEngine.compact(change)
    };

    const violations = FactorEvidence.publicationViolations(published);
    if (violations.length) throw new Error("publication gate violated for " + record.ticker + ": " + violations.join("; "));

    const shard = (record.ticker + "_").slice(0, 2).replace(/[^A-Z0-9._-]/g, "_");
    if (!out.has(shard)) out.set(shard, {});
    out.get(shard)[record.ticker] = published;
  });

  /* 4b. Stufen-Methodik factor-band-2.0.0: die Position jedes Faktorwerts
     unter allen bewerteten Titeln desselben Faktors und Stichtags. Gezaehlt
     ueber genau die Titel, die dieses Artefakt veroeffentlicht - dieselbe
     Menge, die Screener und Methodik als Verteilung lesen. Die Faktorwerte
     selbst bleiben unberuehrt. */
  const bandUniverse = {}, bandCuts = {};
  for (const factorId of FactorEvidence.FACTOR_ORDER) {
    const sorted = [];
    for (const securities of out.values()) for (const rec of Object.values(securities)) {
      const f = rec.factors[factorId];
      if (f && f.state === "AVAILABLE" && finite(f.score)) sorted.push(f.score);
    }
    sorted.sort((a, b) => a - b);
    bandUniverse[factorId] = sorted.length;
    /* Welcher Faktorwert heute fuer welche Stufe reicht - nur zur
       Offenlegung (Methodik-Seite), die Stufe selbst kommt aus der Position. */
    bandCuts[factorId] = sorted.length >= FactorEvidence.MIN_POSITION_UNIVERSE
      ? Object.fromEntries(FactorEvidence.BANDS.filter((b) => b.min > 0).map((b) => [b.id, sorted[Math.ceil(b.min / 100 * (sorted.length - 1))]]))
      : null;
    for (const securities of out.values()) for (const rec of Object.values(securities)) {
      const f = rec.factors[factorId];
      if (f && f.state === "AVAILABLE" && finite(f.score)) {
        const position = FactorEvidence.positionOf(sorted, f.score);
        if (position !== null) f.position = position;
      }
    }
  }
  /* 4c. Gesamtwert (vu-profile-mean-1.0.0): einfacher Durchschnitt der vorhandenen
     Faktorwerte, mindestens 4; eigenes Feld, beruehrt weder Faktorwerte noch
     composite (bleibt WITHHELD). Platz 1 = hoechster Wert. */
  const meanByTicker = {};
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    const m = ProfileMean.mean(FactorEvidence.FACTOR_ORDER.map((id) => (rec.factors[id].state === "AVAILABLE" ? rec.factors[id].score : null)));
    rec.profileMean = { version: ProfileMean.VERSION, state: m.state, reason: m.reason, score: m.score, count: m.count };
    if (m.state === "AVAILABLE") meanByTicker[ticker] = m.score;
  }
  const meanPlaces = ProfileMean.places(meanByTicker);
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    if (rec.profileMean.state === "AVAILABLE") { rec.profileMean.place = meanPlaces.places[ticker]; rec.profileMean.of = meanPlaces.total; }
  }
  /* 4d. Quant Score fuer die Rangliste (vu-quant-score-1.0.0, Owner-Freigabe 19.12.2026):
     gewichtetes Mittel der vorhandenen Faktorwerte mit den Gewichten des Vertrags, ab 60 %
     belegtem Gewicht; eigenes Feld. Der vollstaendige composite bleibt WITHHELD. */
  const weightedByTicker = {};
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    const values = {};
    for (const id of FactorEvidence.FACTOR_ORDER) values[id] = rec.factors[id].state === "AVAILABLE" ? rec.factors[id].score : null;
    const w = QuantScore.score(values, contract.factorWeights);
    rec.weighted = { version: QuantScore.VERSION, state: w.state, reason: w.reason, value: w.score, weight: w.weight, count: w.count };
    if (w.state === "AVAILABLE") weightedByTicker[ticker] = w.score;
  }
  const weightedPlaces = QuantScore.places(weightedByTicker);
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    if (rec.weighted.state === "AVAILABLE") { rec.weighted.place = weightedPlaces.places[ticker]; rec.weighted.of = weightedPlaces.total; }
  }
  const bandSemantics = { version: FactorEvidence.BAND_SEMANTICS_VERSION, basis: "RELATIVE_POSITION", universe: bandUniverse, scoreCuts: bandCuts,
    minimumUniverse: FactorEvidence.MIN_POSITION_UNIVERSE, methodology: "quant/methodology/factor-bands-v2.json" };

  /* 5. Write. */
  if (existsSync(OUT_DIR)) rmSync(OUT_DIR, { recursive: true });
  mkdirSync(OUT_DIR, { recursive: true });

  const generatedAt = new Date().toISOString().replace(/\.\d{3}Z$/, ".000Z");
  const head = {
    schemaVersion: FactorEvidence.SHARD_SCHEMA,
    methodologyVersion: FactorEvidence.METHODOLOGY_VERSION,
    derivedFrom: FactorEvidence.DERIVED_FROM,
    changeMethodologyVersion: ChangeEngine.METHODOLOGY_VERSION,
    generatedAt,
    asOf: cutoff,
    publication: { compositeAllowed: false, rankingAllowed: false, reason: "QUANT_V2_NOT_ACTIVE", explanation: contract.publication.reason },
    factorOrder: contract.factorOrder,
    factorWeights: contract.factorWeights,
    bandSemantics,
    componentSpecs
  };

  let written = 0;
  for (const [shard, securities] of [...out].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const payload = { ...head, shard, securities };
    writeFileSync(join(OUT_DIR, shard + ".json.gz"), gzipSync(Buffer.from(JSON.stringify(payload)), { level: 9 }));
    written += Object.keys(securities).length;
  }

  /* Rangliste Gesamtwert: eigenes Artefakt in einem Unterordner (die Shard-Leser
     ueberspringen Ordner). Spalten: Gesamtwert, Anzahl, Platz, Wirtschaftszweig (SIC-Abteilung), sechs Profilwerte. */
  mkdirSync(join(OUT_DIR, "profile-mean"), { recursive: true });
  const rankingRows = {};
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    if (rec.profileMean.state !== "AVAILABLE") continue;
    rankingRows[ticker] = [rec.profileMean.score, rec.profileMean.count, rec.profileMean.place, rec.peer ? rec.peer.division || null : null]
      .concat(FactorEvidence.FACTOR_ORDER.map((id) => (rec.factors[id].state === "AVAILABLE" ? rec.factors[id].score : null)));
  }
  writeFileSync(join(OUT_DIR, "profile-mean", "ranking.json.gz"), gzipSync(Buffer.from(JSON.stringify({
    schemaVersion: ProfileMean.SCHEMA,
    methodologyVersion: ProfileMean.VERSION,
    factorMethodology: FactorEvidence.METHODOLOGY_VERSION,
    generatedAt,
    asOf: cutoff,
    minimumFactors: ProfileMean.MIN_FACTORS,
    factorOrder: contract.factorOrder,
    fields: ["mean", "count", "place", "division"].concat(contract.factorOrder),
    total: meanPlaces.total,
    rows: rankingRows
  })), { level: 9 }));

  /* Rangliste Quant Score: eigenes Artefakt. Zeilen fuer jede Aktie mit Quant Score oder
     Gesamtwert (ohne Quant Score: value und place null). */
  mkdirSync(join(OUT_DIR, "quant-score"), { recursive: true });
  const weightedRows = {};
  for (const securities of out.values()) for (const [ticker, rec] of Object.entries(securities)) {
    const has = rec.weighted.state === "AVAILABLE";
    if (!has && rec.profileMean.state !== "AVAILABLE") continue;
    weightedRows[ticker] = [has ? rec.weighted.value : null, rec.weighted.weight, has ? rec.weighted.place : null, rec.peer ? rec.peer.division || null : null]
      .concat(FactorEvidence.FACTOR_ORDER.map((id) => (rec.factors[id].state === "AVAILABLE" ? rec.factors[id].score : null)))
      .concat([rec.profileMean.state === "AVAILABLE" ? rec.profileMean.score : null]);
  }
  writeFileSync(join(OUT_DIR, "quant-score", "ranking.json.gz"), gzipSync(Buffer.from(JSON.stringify({
    schemaVersion: QuantScore.SCHEMA,
    methodologyVersion: QuantScore.VERSION,
    factorMethodology: FactorEvidence.METHODOLOGY_VERSION,
    generatedAt,
    asOf: cutoff,
    minimumWeight: QuantScore.MIN_WEIGHT,
    factorOrder: contract.factorOrder,
    factorWeights: contract.factorWeights,
    fields: ["score", "weight", "place", "division"].concat(contract.factorOrder, ["mean"]),
    total: weightedPlaces.total,
    rows: weightedRows
  })), { level: 9 }));

  /* One compact universe-wide table so the Screener and Strategy Match can
     select on Quant V2 evidence without loading 637 shards. The column
     names ARE the canonical catalog field ids of the
     quantV2.factorEvidence namespace: no second naming scheme can drift
     away from the one a rule is written against. */
  const screeningFields = Catalog.namespaceFieldIds(FactorEvidence.NAMESPACE);
  const factorColumns = FactorEvidence.FACTOR_ORDER.map((id) => FactorEvidence.NAMESPACE + "." + id);
  const coverageColumn = FactorEvidence.NAMESPACE + ".availableFactors";
  if (screeningFields.length !== factorColumns.length + 1 || !screeningFields.includes(coverageColumn)) {
    throw new Error("catalog namespace drifted from the published factor set");
  }
  const screeningRows = {};
  for (const securities of out.values()) {
    for (const [ticker, record] of Object.entries(securities)) {
      const values = FactorEvidence.FACTOR_ORDER.map((id) =>
        (record.factors[id].state === "AVAILABLE" ? record.factors[id].score : null));
      screeningRows[ticker] = values.concat(values.filter((value) => value !== null).length);
    }
  }
  writeFileSync(join(OUT_DIR, "screening.json.gz"), gzipSync(Buffer.from(JSON.stringify({
    ...head,
    schemaVersion: FactorEvidence.SCREENING_SCHEMA,
    scope: "CANONICAL_PRODUCT_UNIVERSE",
    namespace: FactorEvidence.NAMESPACE,
    /* Column order is the contract; a reader zips against it rather than
       assuming the factor order twice. */
    fields: factorColumns.concat(coverageColumn),
    rows: screeningRows
  })), { level: 9 }));

  /* ---------------------------------------------------------------------
     The immutable snapshot history.

     This is what opens change.scoreMomentum, and later the SetupState
     contract, without either of them being reconstructed: a comparison
     point has to be a value that was published on that date, not one
     recomputed today.

     Two rules make it immutable in practice. The path carries the
     methodology version, so a later methodology starts its own series
     instead of rewriting this one. And a snapshot for a date that already
     exists is only rewritten when it is byte-identical; anything else
     aborts the run rather than quietly changing a published past.
     --------------------------------------------------------------------- */
  const historyDir = join(HISTORY_ROOT, FactorEvidence.METHODOLOGY_VERSION);
  mkdirSync(historyDir, { recursive: true });
  const snapshotPath = join(historyDir, cutoff + ".json.gz");
  const snapshot = {
    schemaVersion: FactorEvidence.SNAPSHOT_SCHEMA,
    methodologyVersion: FactorEvidence.METHODOLOGY_VERSION,
    derivedFrom: FactorEvidence.DERIVED_FROM,
    namespace: FactorEvidence.NAMESPACE,
    asOf: cutoff,
    fields: factorColumns,
    rows: Object.fromEntries(Object.entries(screeningRows).map(([ticker, values]) => [ticker, values.slice(0, factorColumns.length)])),
    /* Die Methodik dieses Stands (quant-radar.js snapshotMethod): der Radar
       vergleicht nur Staende gleicher Methodik (METHOD_REBASE sonst). */
    method: Radar.snapshotMethod({ factorMethodology: FactorEvidence.METHODOLOGY_VERSION, derivedFrom: FactorEvidence.DERIVED_FROM,
      population: POPULATION_RULE, securityMaster: SecurityMaster.VERSION, listingRule: Survivorship.VERSION,
      marketFactors: priceFactors.engine || null })
  };
  snapshot.contentHash = snapshotHash(snapshot);
  let recomputationDrift = null;
  if (existsSync(snapshotPath)) {
    const existing = JSON.parse(gunzipSync(readFileSync(snapshotPath)));
    /* Corruption is the one case that must stop the run: a stored file
       that does not match its own hash is not evidence of anything, and
       writing past it would launder it. */
    if (existing.contentHash !== snapshotHash(existing)) {
      throw new Error("the published snapshot " + cutoff + " does not match its own content hash; " +
        "it is corrupt and this run will not overwrite it.");
    }
    if (existing.contentHash !== snapshot.contentHash) {
      /* NOT an error, and treating it as one cost a whole materialization
         run before this was measured.
      
         The cutoff is the market data date. The values also depend on the
         fundamentals vintage, which the SEC export refreshes on its own
         schedule - and the factors are PERCENTILES, so when anyone's
         inputs move, everyone's rank moves with them. Measured on
         2026-09-21: 2,653 of 6,403 rows differed, by hundredths.
      
         So a later run recomputing a past cutoff differently is the normal
         case, not a defect. This module's own rule already says what to do
         with it: a comparison point has to be a value that was PUBLISHED on
         that date, not one recomputed today. The published snapshot stands
         untouched; today's recomputation is simply not a snapshot.
      
         What must not happen is that this passes silently: that the inputs
         behind an already-published date have moved is worth knowing, so it
         is measured and carried into the summary. */
      let changed = 0;
      for (const [ticker, values] of Object.entries(snapshot.rows)) {
        const before = existing.rows[ticker];
        if (!before || JSON.stringify(before) !== JSON.stringify(values)) changed += 1;
      }
      recomputationDrift = {
        asOf: cutoff,
        publishedHash: existing.contentHash,
        recomputedHash: snapshot.contentHash,
        rowsDiffering: changed,
        rowsTotal: Object.keys(snapshot.rows).length,
        note: "Die veroeffentlichte Beobachtung bleibt unveraendert. Sie wurde an diesem Stichtag " +
          "veroeffentlicht und wird nicht durch eine heutige Neuberechnung ersetzt."
      };
    }
  } else {
    writeFileSync(snapshotPath, gzipSync(Buffer.from(JSON.stringify(snapshot)), { level: 9 }));
  }

  const snapshotDates = readdirSync(historyDir)
    .filter((name) => /^\d{4}-\d{2}-\d{2}\.json\.gz$/.test(name))
    .map((name) => name.replace(".json.gz", ""))
    .sort();
  writeFileSync(join(HISTORY_ROOT, "index.json"), JSON.stringify({
    schemaVersion: FactorEvidence.SNAPSHOT_INDEX_SCHEMA,
    generatedAt,
    note: "Jede Methodikversion fuehrt ihre eigene Reihe. Ein veroeffentlichter Snapshot wird nie ueberschrieben.",
    series: { [FactorEvidence.METHODOLOGY_VERSION]: snapshotDates }
  }, null, 1));

  const summary = {
    ...head,
    schemaVersion: FactorEvidence.SUMMARY_SCHEMA,
    /* "Open" means a comparison point actually sits inside the velocity
       window, not merely that a second file exists. Two snapshots three days
       apart cannot carry a 30-day trajectory, and saying otherwise here
       would contradict what the engine reports per title. */
    snapshotHistory: { methodologyVersion: FactorEvidence.METHODOLOGY_VERSION, dates: snapshotDates,
      velocityWindowDays: ChangeEngine.SCORE_VELOCITY_DAYS,
      velocityToleranceDays: ChangeEngine.SCORE_VELOCITY_TOLERANCE_DAYS,
      scoreMomentumOpen: snapshotDates.some((date) => {
        const days = (Date.parse(cutoff) - Date.parse(date)) / 86400000;
        return Math.abs(days - ChangeEngine.SCORE_VELOCITY_DAYS) <= ChangeEngine.SCORE_VELOCITY_TOLERANCE_DAYS;
      }),
      /* Null im Normalfall. Steht hier etwas, hat eine spaetere Rechnung
         fuer einen bereits veroeffentlichten Stichtag andere Werte
         ergeben - die veroeffentlichte Beobachtung bleibt trotzdem
         stehen. Sichtbar, damit es niemand fuer Rauschen haelt. */
      recomputationDrift },
    scope: "CANONICAL_PRODUCT_UNIVERSE",
    source: {
      priceFactors: { engine: priceFactors.engine, generatedAt: priceFactors.generatedAt, securities: priceFactors.securities.length, benchmark: priceFactors.benchmark },
      fundamentals: { schema: "vu-consumer-fundamentals-1.0.0", issuersRead: [...docCache.values()].filter(Boolean).length },
      peerTaxonomy: { version: taxonomy.version, rows: taxonomy.rows.length, snapshotMode: taxonomy.snapshotMode },
      quotes: { source: "technical-product-artifact-1.0.0", tickers: closeByTicker.size },
      /* An welchem Produktuniversum gebaut (Steuerung 18.11.2026): der Test prueft nur gegen genau diesen Stand. */
      productUniverse: { file: produktuniversum.file, sha256: produktuniversum.sha256 }
    },
    /* WER HIER BEWUSST NICHT STEHT.
       Ein Papier, das belegt keine Aktie ist, bekommt keine Aktienfaktoren -
       und das ist eine Aussage und keine Luecke. Sie steht im Artefakt mit
       Gattung, Beleggrundlage und Namen, damit jede Flaeche den Grund nennen
       kann und niemand die fehlende Zeile fuer einen Datenfehler haelt. */
    notAnEquityListing: {
      reason: "NOT_AN_EQUITY_LISTING",
      decision: "Owner-Entscheidung 2026-09-28: ausdruecklicher ETF-/Gattungsname im " +
        "veroeffentlichten Wertpapiernamen schlaegt das unspezifische assetType='Stock'.",
      count: uebersprungen.length,
      byType: uebersprungen.reduce((z, e) => { z[e.type] = (z[e.type] || 0) + 1; return z; }, {}),
      byBasis: uebersprungen.reduce((z, e) => { z[e.basis] = (z[e.basis] || 0) + 1; return z; }, {}),
      tickers: uebersprungen.map((e) => e.ticker).sort()
    },
    counts: {
      productUniverse: imProdukt.size,
      priceFactorSecurities: priceFactors.securities.length,
      priceFactorRowsOutsideProductUniverse: outsideProductUniverse,
      notAnEquityListing: uebersprungen.length,
      identityQuarantined: identityQuarantined.length,
      published: written,
      withFundamentals: records.filter((record) => record.fundamentals).length,
      withMarketCap: records.filter((record) => finite(record.fundamentals?.marketCap)).length,
      /* Wie viele Kurse aus der veroeffentlichten Tagesreihe kamen, weil kein
         Technical-Buendel existierte. Steht im Artefakt, damit der Zugewinn
         nachlesbar ist und nicht nur im Protokoll dieses Laufs. */
      quotesFromPublishedSeries: kursAusReihe,
      withMarketCapFromPublishedSeries: records.filter((record) =>
        finite(record.fundamentals?.marketCap) && record.quote?.source === "PUBLISHED_CLOSE_FROM_SERIES").length
    },
    factorStates,
    reasonCounts,
    componentCoverage,
    shards: out.size,
    screening: { schemaVersion: FactorEvidence.SCREENING_SCHEMA, namespace: FactorEvidence.NAMESPACE, rows: Object.keys(screeningRows).length, fields: factorColumns.concat(coverageColumn) },
    /* Named, actionable gates. Each one is a concrete missing input, not a
       vague "not ready": this list is the work queue for the next factor
       certification step.

       Every entry that a run can settle by itself is MEASURED against the
       coverage this run produced, never asserted. A gate that names a
       component which now carries values would otherwise keep claiming a
       blockade that a workflow has already cleared - and a stale gate is
       worse than no gate, because someone acts on it. Only the gates that
       no materialization can close (an external licence, a missing
       methodology, a history that has to accumulate) are declared. */
    openInputGates: measuredGates(componentCoverage).concat([
      { id: "PIT_ANALYST_CONSENSUS", blocks: ["revisions.*"], owner: "external licence" },
      { id: "INDUSTRY_TEMPLATES_BANKS_INSURERS_REITS", blocks: ["quality.*", "value.*", "profitability.*"], owner: "quant-v2 methodology" },
      { id: "FACTOR_SNAPSHOT_HISTORY", blocks: ["change.scoreMomentum"], owner: "this materializer, from its first weekly snapshot forward" }
    ]),
    gapCounts: Object.fromEntries(gapCounts),
    runtimeMs: Date.now() - started
  };
  summary.contentHash = createHash("sha256").update(JSON.stringify({ ...summary, contentHash: undefined, runtimeMs: undefined })).digest("hex").slice(0, 16);
  writeFileSync(join(OUT_DIR, "summary.json"), JSON.stringify(summary, null, 1));

  console.log("factor-evidence: " + written + " securities in " + out.size + " shards");
  for (const factorId of FactorEvidence.FACTOR_ORDER) {
    console.log("  " + factorId.padEnd(14) + JSON.stringify(factorStates[factorId]));
  }
  console.log("  reasons " + JSON.stringify(reasonCounts));
}

/* A component with no coverage at all is a closed input. A component that
   covers a small part of the universe is a narrow input, and saying so with
   the measured count is more use than either silence or a blanket "blocked".
   The threshold is deliberately coarse; it describes breadth, not quality. */
function measuredGates(componentCoverage) {
  const NARROW = 0.10;
  const universe = Math.max(1, ...Object.values(componentCoverage));
  const closed = [], narrow = [];
  for (const [id, count] of Object.entries(componentCoverage).sort()) {
    if (count === 0) closed.push(id);
    else if (count / universe < NARROW) narrow.push(id + " (" + count + ")");
  }
  const gates = [];
  if (closed.length) {
    gates.push({ id: "COMPONENT_INPUT_NOT_MATERIALIZED", blocks: closed, owner: "the artifact that feeds the component",
      detail: "Diese Komponenten stehen in der Methodik, tragen in diesem Lauf aber keinen einzigen Wert. Gemessen, nicht behauptet." });
  }
  if (narrow.length) {
    gates.push({ id: "COMPONENT_INPUT_NARROW", blocks: narrow, owner: "the artifact that feeds the component",
      detail: "Diese Komponenten sind offen, decken aber weniger als " + Math.round(NARROW * 100) + " % der bewerteten Titel ab. Sie tragen ihren Faktor nicht allein." });
  }
  return gates;
}

/* Hash over everything but the hash itself, so a stored snapshot can be
   checked against its own record. */
function snapshotHash(snapshot) {
  const body = { ...snapshot };
  delete body.contentHash;
  return createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 16);
}

function mandatoryUnmet(factorId, components) {
  const has = (id) => components.some((component) => component.id === id && component.state === "AVAILABLE");
  if (factorId === "momentum") return !has("priceReturn12m1m");
  if (factorId === "risk") return !has("realizedVolatility252d");
  if (factorId === "quality") return !(has("accrualRatio") || has("positiveFcfYears")) || !(has("netDebtToAssets") || has("equityToAssets"));
  if (factorId === "growth") return !(has("revenueCagr3y") || has("revenueGrowthTtmYoy"));
  if (factorId === "value") return !(has("fcfYield") || has("earningsYield")) || !(has("salesYield") || has("bookToMarket") || has("ebitdaYield"));
  if (factorId === "profitability") return !(has("roicTtm") || has("roaTtm")) || !(has("operatingMarginTtm") || has("fcfMarginTtm") || has("grossProfitabilityTtm"));
  return false;
}

/* Annualized downside semi-deviation about zero, mirroring the log-return
   and sqrt(252) convention of market-factors-1.0.0 so that the two
   volatility components of the Risk factor stay comparable. Returns null
   below the contract minimum of 240 valid returns. */
function downsideVolatility(closes, window) {
  if (!Array.isArray(closes) || closes.length < window + 1) return null;
  const slice = closes.slice(-(window + 1));
  let valid = 0, sum = 0;
  for (let i = 1; i < slice.length; i += 1) {
    const previous = slice[i - 1], current = slice[i];
    if (!finite(previous) || !finite(current) || previous <= 0 || current <= 0) continue;
    valid += 1;
    const logReturn = Math.log(current / previous);
    if (logReturn < 0) sum += logReturn * logReturn;
  }
  if (valid < 240) return null;
  return round(Math.sqrt(sum / (valid - 1)) * Math.sqrt(252));
}

function mostCommon(values) {
  const counts = new Map();
  values.forEach((value) => counts.set(value, (counts.get(value) || 0) + 1));
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function freshnessScore(observed, cutoff) {
  if (typeof observed !== "string" || typeof cutoff !== "string") return 0;
  const days = (Date.parse(cutoff) - Date.parse(observed)) / 86400000;
  if (!Number.isFinite(days) || days < 0) return 100;
  if (days <= 7) return 100;
  if (days <= 45) return 90;
  if (days <= 120) return 75;
  if (days <= 240) return 55;
  if (days <= 400) return 35;
  return 10;
}

main();
