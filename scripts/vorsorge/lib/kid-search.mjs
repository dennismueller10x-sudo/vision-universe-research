/* Vorsorge · Risikoklasse (SRI) und laufende Kosten, wenn der Emittenten-Adapter sie nicht liefert.
   Owner 21.12.2026: „840 ETFs ohne Risikoklasse fallen aus dem Altersvorsorgedepot – absolut schlecht, Lösung finden.“
   Quellen, beide gesetzlich bzw. branchenweit öffentlich (docs/ETF_DATA_RIGHTS.md, Punkt 5):
     1. EPT (European PRIIPs Template): eine Datei je Fondshaus, Feld 00010 = ISIN, 01090 = SRI.
     2. Basisinformationsblatt (PRIIPs-KID) je ISIN: beim Emittenten oder in öffentlichen Dokumentenportalen.
   Abruf schonend über den gemeinsamen HTTP-Client (eigener User-Agent, Abstand); kein Umgehen von Sperren.
   Das KID wird nur ausgelesen und verlinkt, nie als Kopie ausgeliefert. */

/** Pflichtdateien je Fondshaus (eine Anfrage je Datei und Lauf; Recherche 21.12.2026, frei abrufbar, ohne Sperren):
    EPT (PRIIPs-Vorlage): ISIN in 00030_Portfolio_Identifying_Data, SRI in 01090.
    EMT v4 (MiFID-Vorlage): ISIN in 00010_Portfolio_Identifying_Data, SRI in 04010, laufende Kosten (Anteil) in 07100.
    page: Datei-Link wechselt (GUID im Namen) und wird je Lauf von der Literaturseite gelesen. */
export const EPT_SOURCES = [
  { id: "ishares", url: "https://www.blackrock.com/fund-regulatory/literature/regional-regulatory-report/ept-v21-blackrock-en.xlsx", format: "xlsx" },
  { id: "ishares-emt", url: "https://www.blackrock.com/fund-regulatory/literature/regional-regulatory-report/emt-v4-blackrock.xlsx", format: "xlsx" },
  { id: "invesco", url: "https://www.invesco.com/content/dam/invesco/emea/en/product-documents/etf/umbrella/other/emt-report_en_invesco-combined.csv", format: "text", accept: "text/csv,text/plain;q=0.9,*/*;q=0.8" },
  { id: "schroders", page: "https://www.schroders.com/en-lu/lu/professional/literature/european-esg-template-european-priips-template-european-mifid-template-data/", link: /https?:\/\/[^"'\s>]+EPT[^"'\s>]*DEU[^"'\s>]*\.xlsx/i, format: "xlsx" },
  { id: "ubs", url: "https://www.ubs.com/2/e/priip/EPT/EPT_UBSAME_V2.1_de.csv", format: "text" },
  // Recherche 22.12.2026 (frei abrufbar, eigener User-Agent): Invesco-EPT aller ETFs, KraneShares-EPT.
  { id: "invesco-ept", url: "https://www.invesco.com/content/dam/invesco/emea/de/product-documents/etf/umbrella/other/ept-report_de_invesco-combined.csv", format: "text", accept: "text/csv,text/plain;q=0.9,*/*;q=0.8" },
  { id: "kraneshares", url: "https://kraneshares.eu/resources/compliance/emt/2026_11_12_europe_european.MiFID.template.xlsx", format: "xlsx" },
];
export function eptSources() { return EPT_SOURCES.slice(); }

/** Basisinformationsblatt je ISIN: zuerst der Emittent, dann allgemeine Portale. Reihenfolge = Priorität. */
const ISSUER_KID = {
  jpmorgan: [(i) => `https://wl.fundsquare.net/serv/down-doc/request?cdClient=jpmorgan&isin=${i}&docTypeCode=KIDD&docLang=DE&docCountry=DE`],
  amundi: [(i) => `https://www.amundietf.de/pdfDocuments/kid-priips/${i}/DEU/DEU`],
};
const GENERIC_KID = [
  ["publifund-de", (i) => `https://api.publifund.com/publifund-document/hyperlink/kideu/${i}/de_DE`],
  ["publifund-at", (i) => `https://api.publifund.com/publifund-document/hyperlink/kideu/${i}/de_AT`],
  ["publifund-en", (i) => `https://api.publifund.com/publifund-document/hyperlink/kideu/${i}/en_GB`],
];
export function kidCandidates(isin, adapterId) {
  const out = [];
  for (const f of ISSUER_KID[adapterId] || []) out.push({ id: "emittent:" + adapterId, url: f(isin) });
  for (const [id, f] of GENERIC_KID) out.push({ id, url: f(isin) });
  return out;
}

const ISIN_RE = /^[A-Z]{2}[A-Z0-9]{9}\d$/;
/** Text (CSV mit | ; , oder Tab) -> Zeilen. */
export function csvRows(text) {
  const lines = String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = ["|", ";", "\t", ","].map((d) => [d, lines[0].split(d).length]).sort((a, b) => b[1] - a[1])[0][0];
  return lines.map((l) => l.split(sep).map((c) => c.replace(/^"|"$/g, "").trim()));
}
/** EPT- oder EMT-Zeilen (erste Zeile mit Feldnummern = Kopf) -> Map ISIN -> { sri, laufendeKosten (in %), quelle }. */
export function readEptSri(input, src = {}) {
  const rows = Array.isArray(input) ? input : csvRows(input);
  const out = new Map();
  const hi = rows.findIndex((r) => r.some((c) => /^0(0010|0030|1090|4010)/.test(String(c))));
  if (hi < 0) return out;
  const H = rows[hi].map(String), body = rows.slice(hi + 1);
  const col = (re) => H.findIndex((c) => re.test(c));
  // ISIN-Spalte: das Feld „Portfolio_Identifying_Data“, sonst die erste Feldspalte, deren Werte ISINs sind.
  let iIsin = col(/^000(10|30)_Portfolio_Identifying_Data/i);
  if (iIsin < 0) iIsin = ["00010", "00030"].map((k) => col(new RegExp("^" + k))).find((i) => i >= 0 && body.slice(0, 20).some((r) => ISIN_RE.test(String(r[i] || "").trim()))) ?? -1;
  const iSri = col(/^01090/) >= 0 ? col(/^01090/) : col(/^04010/), iCost = col(/^07100/);
  if (iIsin < 0 || iSri < 0) return out;
  for (const r of body) {
    const isin = String(r[iIsin] || "").trim().toUpperCase();
    if (!ISIN_RE.test(isin)) continue;
    const sri = Number(String(r[iSri] ?? "").trim().replace(",", "."));
    if (!(sri >= 1 && sri <= 7) || !Number.isInteger(sri)) continue;
    const cRaw = iCost >= 0 ? String(r[iCost] ?? "").trim() : "", c = cRaw ? Number(cRaw.replace(",", ".")) : NaN;
    out.set(isin, { sri, laufendeKosten: Number.isFinite(c) && c >= 0 && c < 0.1 ? Math.round(c * 1e6) / 1e4 : null, quelle: src.id || "ept" });
  }
  return out;
}
