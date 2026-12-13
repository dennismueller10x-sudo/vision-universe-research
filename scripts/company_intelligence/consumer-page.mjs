/* Die eine Verbraucherseite der Company Intelligence (Owner 13.12.2026): die Aktienanalyse /aktie/#/<T>/analyse.
   Discover und Quant zeigen die Unternehmensdaten nicht mehr. Alle Live- und Kandidaten-Pruefungen oeffnen diese Seite;
   das Kapitel traegt wie bisher die Marke .ci-company-intelligence mit data-state, data-company-id, data-generated-at
   und aria-busy (aktie/app.js#analyseHtml). */
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
export const CONSUMER_MAIN = '#ak-main';
export function consumerUrl(origin, ticker) {
  return String(origin).replace(/\/$/, '') + '/aktie/#/' + encodeURIComponent(String(ticker)) + '/analyse';
}
/* Kandidaten-Code der Seite (Kandidaten-QA leitet diese Dateien aus dem Checkout statt aus Produktion). */
export const CONSUMER_CODE = ['aktie/app.js', 'aktie/unternehmen.js', 'company-intelligence/api/contract.js'];
/** Leitet die Dateien der Verbraucherseite auf Text aus dem Checkout (files: pfad -> Text). */
export async function routeConsumerCode(page, files) {
  for (const [path, body] of Object.entries(files)) {
    await page.route('**/' + path + '*', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body }));
  }
}
/** Erwartete Kapitelzeilen einer Lieferung, mit demselben Modul wie die Seite (aktie/unternehmen.js). */
export function consumerRows(payload, modules = null) {
  globalThis.VUCompanyIntelligence = globalThis.VUCompanyIntelligence || require('../../company-intelligence/api/contract.js');
  return require('../../aktie/unternehmen.js').build(payload, { modules });
}
