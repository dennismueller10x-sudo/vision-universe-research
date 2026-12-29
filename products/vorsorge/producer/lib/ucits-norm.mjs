// Vereinheitlicht Laender- und Branchennamen der Anbieter (Englisch, Deutsch, ISO-Codes) auf deutsche Namen.
const de = new Intl.DisplayNames(["de"], { type: "region" }), en = new Intl.DisplayNames(["en"], { type: "region" });
const key = (s) => String(s).toLowerCase().replace(/ß/g, "ss").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z]/g, "");
const L = new Map();
for (let a = 65; a <= 90; a++) for (let b = 65; b <= 90; b++) {
  const c = String.fromCharCode(a, b);
  let d, e; try { d = de.of(c); e = en.of(c); } catch { continue; }
  if (!d || d === c) continue;
  L.set(key(c), d); L.set(key(d), d); L.set(key(e), d);
}
const extra = { vereinigtestaatenvonamerika: "Vereinigte Staaten", unitedstatesofamerica: "Vereinigte Staaten", usa: "Vereinigte Staaten", grossbritannienuk: "Vereinigtes Königreich", grossbritannien: "Vereinigtes Königreich", uk: "Vereinigtes Königreich", sudkorea: "Südkorea", korea: "Südkorea", southkorea: "Südkorea", saudiarabien: "Saudi-Arabien", verarabischeemirate: "Vereinigte Arabische Emirate", caymanisland: "Kaimaninseln", ciguernsey: "Guernsey", czechrepublic: "Tschechien", russland: "Russland", hongkong: "Hongkong", supranational: "Supranational", supranationals: "Supranational", supranationaler: "Supranational", europaischeunion: "Supranational", xu: "Supranational", taiwan: "Taiwan" };
// Schreibweisen der Anbieter -> ISO-Code (Name dann aus Intl, wie oben)
const alias = { turkey: "TR", uae: "AE", slowakeislowakischerepublik: "SK", macau: "MO", macao: "MO", tschechischerepublik: "CZ", kazachstan: "KZ", chinavolksrepublik: "CN", bermudas: "BM", britishvirgin: "VG", virginislandbrit: "VG", virginislands: "VG", elfenbeinkustecotedivoire: "CI", elfenbeinkuste: "CI", ivorycoast: "CI", republikchinataiwan: "TW", taiwanregion: "TW", korearepubliksudkorea: "KR", korearepublicof: "KR", republicofkorea: "KR", cijersey: "JE", jerseykanalinsel: "JE", tansaniavereinigterepublik: "TZ", faroerinseln: "FO", trinidadandtobago: "TT", kongo: "CG", kongodemokratischerepublik: "CD", democraticrepofcongo: "CD", kirgisien: "KG", russianfederation: "RU", dominicanrepb: "DO", surinam: "SR", mazedonien: "MK", marshallisland: "MH", moldavien: "MD" };
for (const [k, c] of Object.entries(alias)) { try { extra[k] = c === "MO" ? "Macau" : de.of(c); } catch { /* unbekannter Code */ } }
for (const k of ["mo", "sonderverwaltungsregionmacau"]) extra[k] = "Macau";
for (const [k, v] of Object.entries(extra)) L.set(k, v);
export const land = (s) => (s == null || s === "--" || s === "" ? null : L.get(key(s)) || null);

const SEK = [
  ["Liquidität & Derivate", /barmittel|cash|derivat|futures|swap|geldmarkt|money market|fx|devisen/i],
  ["Immobilien", /real estate|immobil|reit|reoc|residential|office/i],
  ["Staats- & Kommunalanleihen", /government|staat|kommunal|agentur|agency|treasury|sovereign|supranational/i],
  ["Verbriefte & Gedeckte Anleihen", /gedeckt|covered|verbrieft|mbs|abs|cmbs|pfandbrief|securiti/i],
  ["Technologie", /technolog|^it$|software|computer|semicond|halbleiter|elektronik|electronic/i],
  ["Kommunikation", /communic|kommunik|telecom|telekom|media/i],
  ["Finanzen", /financ|finanz|bank|versicher|insur|makler|broker|credit services/i],
  ["Gesundheit", /health|gesundheit|pharma|medizin/i],
  ["Zyklischer Konsum", /discretion|nicht-basis|zyklisch|cyclical(?!s?.*non)|consumer, cyclical|retail|automobil|travel|leisure|household goods|^consumer cyclicals$/i],
  ["Basiskonsum", /staples|basiskonsum|non-cyclical|nichtzyklisch|nicht-zyklisch|food|beverage|personal care|verbrauchsg/i],
  ["Energie", /energ|oil|gas|erdgas|coal/i],
  ["Versorger", /utilit|versorg/i],
  ["Grundstoffe", /material|grundstoff|chemi|metal|mining|bergbau|agrar/i],
  ["Industrie", /industr|transport|produktionsmittel|construction|elektroindustrie/i],
  ["Unternehmensanleihen", /unternehmen|corporate/i],
];
export const sektor = (s) => { if (!s || /^(unbekannt|sonstige|unassigned|other|diversified|--)$/i.test(String(s).trim())) return null; for (const [n, re] of SEK) if (re.test(s)) return n; return "Sonstige"; };
