/* Testlieferung der Company Intelligence im Format von company-intelligence/api/contract.js (Amazon, gekürzt, Zeiten relativ zu `now`). Nur für Tests. */
export function companyPayload(now = Date.parse("2026-12-13T12:00:00Z")) {
  const iso = (d) => new Date(now + d * 86400000).toISOString().replace(/\.\d{3}Z$/, "Z");
  const day = (d) => iso(d).slice(0, 10);
  const companyId = "iss_cik_0001018724", generatedAt = iso(-0.1);
  return {
    schema: "vu-company-intelligence-1.0.0", state: "AVAILABLE", companyId, generatedAt,
    listings: [{ symbol: "AMZN", instrumentId: "vu_test_amzn", companyId }],
    companyProfile: {
      schema: "company-profile-1.0.0", state: "AVAILABLE", companyId, companyName: "Amazon.com, Inc.", language: "de", confidence: "HIGH", lastVerifiedAt: iso(-1),
      description: "Amazon betreibt Online-Shops und einen Marktplatz für Händler, liefert über ein eigenes Logistiknetz aus und vermietet über AWS Rechenleistung, Speicher und KI-Dienste an Unternehmen.",
      officialWebsite: "https://www.aboutamazon.com/", businessActivities: [], productsServices: [], customerMarkets: [], majorSegments: [],
      sources: [{ companyId, type: "SEC", form: "10-K", url: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000004/amzn-20251231.htm", contentHash: "a".repeat(64) }]
    },
    news: [{ companyId, eventType: "NEWS", headline: "Amazon kündigt neue KI-Chips für AWS an", categories: ["Product"], publishedAt: iso(-3), canonicalUrl: "https://www.aboutamazon.com/news/aws/neue-chips", sourceName: "aboutamazon.com", language: "de" }],
    materialEvents: [{ companyId, eventType: "MATERIAL_SEC_EVENT", importance: "HIGH", secItems: ["5.02"], date: day(-20), sourceUrl: "https://www.sec.gov/Archives/edgar/data/1018724/000101872426000090/0001018724-26-000090-index.htm" },
      { companyId, eventType: "MATERIAL_SEC_EVENT", importance: "LOW", secItems: ["8.01"], date: day(-5), sourceUrl: "https://www.sec.gov/Archives/edgar/data/1018724/low.htm" }],
    earnings: [{ companyId, eventType: "EARNINGS_PUBLISHED", fiscalQuarter: "Q3", fiscalYear: 2026, date: day(-45), earningsReleaseUrl: "https://ir.aboutamazon.com/news-release/q3-2026" },
      { companyId, eventType: "EARNINGS_PUBLISHED", fiscalQuarter: "Q2", fiscalYear: 2026, date: day(-136), earningsReleaseUrl: "https://ir.aboutamazon.com/news-release/q2-2026" }],
    events: [{ companyId, eventType: "EARNINGS_ESTIMATED", confirmationStatus: "ESTIMATED", fiscalQuarter: "Q4", fiscalYear: 2026, dateStart: day(45), dateEnd: day(52) }],
    filings: [{ companyId, form: "10-Q", date: day(-44), fiscalQuarter: "Q3", fiscalYear: 2026, sourceUrl: "https://www.sec.gov/Archives/edgar/data/1018724/q3-2026.htm" },
      { companyId, form: "10-K", date: day(-310), fiscalQuarter: "FY", fiscalYear: 2025, sourceUrl: "https://www.sec.gov/Archives/edgar/data/1018724/fy-2025.htm" },
      { companyId, form: "8-K", date: day(-20), sourceUrl: "https://www.sec.gov/Archives/edgar/data/1018724/8k.htm" }],
    calls: [{ companyId, eventType: "EARNINGS_CALL", fiscalQuarter: "Q3", fiscalYear: 2026, startsAt: iso(-45), replayUrl: "https://ir.aboutamazon.com/events/q3-2026-replay" }],
    materials: [{ companyId, type: "PRESENTATION", fiscalQuarter: "Q3", fiscalYear: 2026, date: day(-45), url: "https://ir.aboutamazon.com/q3-2026-slides.pdf" },
      { companyId, type: "SEC_FACT_FILING_REFERENCE", url: "https://www.sec.gov/fact.htm" }],
    earningsBundles: [], timeline: [],
    latestFinancials: { state: "AVAILABLE", fiscalQuarter: "Q3", fiscalYear: 2026, stale: false,
      metrics: { revenue: { current: { value: 180200000000, unit: "USD" } }, eps_diluted: { current: { value: 1.95, unit: "USD/shares" } }, gross_margin: { current: { value: 53.17, unit: "percent" } } },
      whatChanged: [
      { metric: "revenue_growth", comparison: "PREVIOUS_QUARTER_YOY_GROWTH", previous: 19.62, current: 12.09, unit: "percent" },
      { metric: "free_cash_flow", comparison: "YEAR_AGO_QUARTER", previous: 430000000, current: -34840000000, unit: "USD" },
      { metric: "gross_margin", comparison: "YEAR_AGO_QUARTER", previous: 50.79, current: 53.17, absolute: 2.38, unit: "percentage_points" },
      { metric: "shares_outstanding", comparison: "YEAR_AGO_QUARTER", previous: 1, current: 2, unit: "shares" }] }
  };
}
/** Index ohne Lookup-Shards (contract.js: lookup = index). */
export function companyIndex(payload) {
  return { schema: payload.schema, state: "AVAILABLE", generation: "0123456789abcdef01234567", generatedAt: payload.generatedAt,
    tickers: { AMZN: [{ companyId: payload.companyId, instrumentId: "vu_test_amzn" }] }, companies: { [payload.companyId]: "snapshots/0123456789abcdef01234567/" + payload.companyId + ".json" } };
}
