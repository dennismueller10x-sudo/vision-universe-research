/* Die eine Verbraucherseite der Company Intelligence (Owner 13.12.2026): die Aktienanalyse /aktie/#/<T>/analyse.
   Discover und Quant zeigen die Unternehmensdaten nicht mehr. Alle Live- und Kandidaten-Pruefungen oeffnen diese Seite;
   das Kapitel traegt wie bisher die Marke .ci-company-intelligence mit data-state, data-company-id, data-generated-at
   und aria-busy (aktie/app.js#analyseHtml). */
export const CONSUMER_MAIN = '#ak-main';
export function consumerUrl(origin, ticker) {
  return String(origin).replace(/\/$/, '') + '/aktie/#/' + encodeURIComponent(String(ticker)) + '/analyse';
}
/* Kandidaten-Code der Company Intelligence (Kandidaten-QA leitet ihn aus dem Checkout statt aus Produktion). Der Code der
   Aktienseite selbst kommt immer aus der Auslieferung: geprueft wird die Seite, wie sie Nutzer sehen. */
export const CONSUMER_CODE = ['company-intelligence/api/contract.js'];
/** Leitet Dateien auf Text aus dem Checkout (files: pfad -> Text). */
export async function routeConsumerCode(page, files) {
  for (const [path, body] of Object.entries(files)) {
    await page.route('**/' + path + '*', (route) => route.fulfill({ status: 200, contentType: 'application/javascript', body }));
  }
}
/** Erwartete Kapitelzeilen einer Lieferung: in der geoeffneten Seite mit demselben Bauer (VUUnternehmen), mit dem sie rendert. */
export async function consumerRows(page, payload, modules = null) {
  return page.evaluate(([p, m]) => {
    if (!globalThis.VUUnternehmen || typeof globalThis.VUUnternehmen.build !== 'function') throw Error('CONSUMER_BUILDER_MISSING');
    return globalThis.VUUnternehmen.build(p, { modules: m });
  }, [payload, modules]);
}
