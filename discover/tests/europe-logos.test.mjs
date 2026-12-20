import { test } from "node:test";
import assert from "node:assert/strict";
import { assignEuropeLogos } from "../../scripts/marketstack/europe-discover-logos.mjs";

const LEI = "LEI:W38RGI023J3WT1HWRP32";
const sec = (id, ticker, logo) => ({ securityId: id, companyId: LEI, isin: "DE0007236101", name: "Siemens Aktiengesellschaft", primaryListingId: "l", logo,
  listings: [{ listingId: "l", ticker, identityAdmission: { issuerCountry: "DE" } }] });
const bind = { securityId: "ref_SIE_DE_XETR", isin: "DE0007236101", companyId: LEI };
const asset = () => ({ path: "/discover/logos/files/x.png", sha256: "a".repeat(64), bytes: 10 });

test("Europa-Logo: eigenes Logo nur mit gesichtetem Eintrag und passender Emittentenbindung", () => {
  const catalog = { securities: [sec("ref_SIE_DE_XETR", "SIE.DE", { status: "LOGO_FALLBACK", key: null, initial: "S", reason: "NO_EXACT_OFFICIAL_ISSUER_CENTRAL_MATCH" })] };
  const rows = assignEuropeLogos(catalog, { files: { "SIE.DE": "files/SIE.DE.png" } }, { "SIE.DE": { source: "WEBSITE", sha1: "b".repeat(40), europeIssuer: bind } }, asset);
  assert.equal(catalog.securities[0].logo.status, "LOGO_VALID");
  assert.equal(catalog.securities[0].logo.key, "SIE.DE");
  assert.deepEqual(catalog.securities[0].logo.issuerBinding, bind);
  assert.equal(rows[0].before, "LOGO_FALLBACK");
});

test("Europa-Logo: falsche Bindung, wartendes oder fehlendes Logo bleiben ohne Logo", () => {
  for (const [files, credit] of [
    [{ "SIE.DE": "files/SIE.DE.png" }, { source: "WEBSITE", europeIssuer: { ...bind, isin: "DE0000000001" } }],
    [{ "SIE.DE": "files/SIE.DE.png" }, { source: "WEBSITE", pending: true, europeIssuer: bind }],
    [{}, { source: "WEBSITE", europeIssuer: bind }],
    [{ "SIE.DE": "files/SIE.DE.png" }, { source: "WEBSITE" }]
  ]) {
    const before = { status: "LOGO_FALLBACK", key: null, initial: "S", reason: "X" };
    const catalog = { securities: [sec("ref_SIE_DE_XETR", "SIE.DE", { ...before })] };
    assignEuropeLogos(catalog, { files }, { "SIE.DE": credit }, asset);
    assert.deepEqual(catalog.securities[0].logo, before);
  }
});

test("Europa-Logo: geprüftes zentrales Logo (SAP über ADR-Emittent) bleibt, ohne Datei wird es Initiale", () => {
  const keep = { securities: [sec("ref_SIE_DE_XETR", "SIE.DE", { status: "LOGO_VALID", key: "SAP", initial: "S" })] };
  assignEuropeLogos(keep, { files: { SAP: "files/SAP.png" } }, {}, asset);
  assert.equal(keep.securities[0].logo.key, "SAP");
  const gone = { securities: [sec("ref_SIE_DE_XETR", "SIE.DE", { status: "LOGO_VALID", key: "SAP", initial: "S" })] };
  assignEuropeLogos(gone, { files: {} }, {}, asset);
  assert.equal(gone.securities[0].logo.status, "LOGO_FALLBACK");
  assert.equal(gone.securities[0].logo.key, null);
});
