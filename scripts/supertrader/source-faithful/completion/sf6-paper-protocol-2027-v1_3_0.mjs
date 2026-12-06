/**
 * Supertrader – SF6-PAPER-2027 protocol version 1.3.0 (owner decision 2026-12-06: twelfth reference
 * "Turtle System 2 with correlation limit"). Added ALONGSIDE 1.1.0 and 1.2.0: both files stay byte-identical in their
 * protocol objects (fingerprints e623b336… and fde5283e… pinned in sf-sf6-readiness) and 1.2.0 is the version this
 * one supersedes. Fixed before the window opens (2027-01-01), as the 1.2.0 header allows for a new protocol version.
 *
 * Change against 1.2.0: one reference is ADDED, none is changed.
 *  - TURTLE_S2_CORR_LIMIT (C02): Turtle System 2, BASE_S0 exactly as the reference TURTLE_S2, plus the limits for
 *    correlated positions TUR-LIMIT6 / TUR-LIMIT10 of the source (W-TUR p. 16). The engine already enforces them when a
 *    group provider is passed (methods/turtle.mjs#correlationLimitBreach); the groups are the pre-registered baseline
 *    research variant RAW-126-COMPLETE-70-50 (research/turtle-correlation.mjs, monthly anchor, causal: the engine asks
 *    with the prior session), unknown securities REPORT_ONLY. The operationalisation is an EQUITY MODEL ASSUMPTION
 *    (the source gives no measure, window or threshold), never SOURCE_EXACT; the variant was pre-registered on
 *    2026-10-21 and is not chosen by return.
 *  - notInScope loses the line "SIC-based Turtle correlation limits (E4)": the limits are now in scope through the
 *    correlation groups above (no SIC level; owner decision 2026-10-20 stays).
 *  - pins: every 1.2.0 pin unchanged (the Turtle engine, the Minervini code and both variant registries are not
 *    touched), plus turtleCorrelationCodeSha256 = sha256 of research/turtle-correlation.mjs.
 *
 * Reference identity: the eleven references of 1.2.0 run on unchanged code (every 1.2.0 pin equal), so the identity shown
 * by R1-R6 carries over. The twelfth reference is new: it has no earlier run to equal; it reproduces TURTLE_S2 exactly
 * whenever no group is known (test PAPER-2027-V13-REF12) and is replayed like every other reference by the four
 * integrity checks of the window.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import { SF6_PAPER_PROTOCOL as V110, sf6PaperProtocolSha256 as v110Sha256 } from './sf6-paper-protocol-2027.mjs';
import { SF6_PAPER_PROTOCOL_1_2_0 as V120, sf6PaperProtocol120Sha256 as v120Sha256 } from './sf6-paper-protocol-2027-v1_2_0.mjs';

/** Fingerprint of 1.2.0 when 1.3.0 was fixed (pinned in sf-sf6-readiness); 1.2.0 itself is not edited. */
export const SUPERSEDED_1_2_0_SHA256 = 'fde5283e927eb52be2f23b76c3791f6ab31b5e60a721e60093708f05e669e5cc';

const CORRELATION_FILE = new URL('../research/turtle-correlation.mjs', import.meta.url);
/** Current fingerprint of the correlation group code (compared with the pin by paper/activation-2027.mjs#pinCheck). */
export function turtleCorrelationCodeSha256() { return crypto.createHash('sha256').update(fs.readFileSync(CORRELATION_FILE)).digest('hex'); }

export const ADDED_REFERENCE = Object.freeze({
  key: 'TURTLE_S2_CORR_LIMIT', candidateId: 'C02', base: 'TURTLE_S2 (BASE_S0, scenario S0_LAST_PRICE, research-v1 costs)',
  rules: Object.freeze(['TUR-LIMIT6', 'TUR-LIMIT10']),
  groups: Object.freeze({ variant: 'RAW-126-COMPLETE-70-50', code: 'research/turtle-correlation.mjs', recompute: 'MONTH_END', unknownPolicy: 'REPORT_ONLY', sourceStatus: 'EQUITY_MODEL_ASSUMPTION', preRegistered: '2026-10-21' }),
  label: 'Turtle System 2 mit Korrelationsgrenze (Forschung, nicht zertifiziert)',
});

export const SF6_PAPER_PROTOCOL_1_3_0 = Object.freeze({
  id: V120.id, version: '1.3.0', fixedOn: '2026-12-06', ownerDecision: `${V120.ownerDecision}; zwölfte Referenz Turtle S2 mit Korrelationsgrenze (Owner 06.12.2026, 1.3.0)`,
  supersedes: Object.freeze({ version: V120.version, fixedOn: V120.fixedOn, sha256: SUPERSEDED_1_2_0_SHA256, status: 'SUPERSEDED_BY_1_3_0_BEFORE_WINDOW_START', why: 'a twelfth reference (Turtle S2 with the correlation limits TUR-LIMIT6 / TUR-LIMIT10) is added; the eleven references and their pins are unchanged' }),
  window: V120.window,
  activation: V120.activation,
  references: Object.freeze({
    scope: `${V120.references.scope}; plus Turtle S2 with correlation limit (TURTLE_S2_CORR_LIMIT, 1.3.0)`,
    count: 12,
    added: ADDED_REFERENCE,
    pinned: Object.freeze({ ...V120.references.pinned, turtleCorrelationCodeSha256: 'a05e104d8ab4ed3520f5c0119f5ae5efe4074d37c26f97ae465342971210168f' }),
    unchangedPins: Object.freeze(Object.keys(V120.references.pinned)),
    referenceIdentity: Object.freeze({
      status: 'SHOWN',
      basis: '1.2.0 referenceIdentity R1-R6 (runs unchanged: every 1.2.0 pin equal in 1.3.0); the added reference has no earlier run and reproduces TURTLE_S2 when no group is known',
      carriedFrom: Object.freeze({ version: V120.version, sha256: SUPERSEDED_1_2_0_SHA256 }),
    }),
    notInScope: Object.freeze(V120.references.notInScope.filter((x) => !x.startsWith('SIC-based Turtle correlation limits'))),
  }),
  data: V120.data,
  recording: V120.recording,
  evaluation: V120.evaluation,
  status: 'PREPARED_NOT_ACTIVE',
});

export function sf6PaperProtocol130Sha256() { return crypto.createHash('sha256').update(JSON.stringify(SF6_PAPER_PROTOCOL_1_3_0)).digest('hex'); }

/** Versions of SF6-PAPER-2027 in order; the last one is the version an activation and the forward log refer to. */
export const SF6_PAPER_PROTOCOL_VERSIONS = Object.freeze([
  Object.freeze({ version: V110.version, protocol: V110, sha256: v110Sha256 }),
  Object.freeze({ version: V120.version, protocol: V120, sha256: v120Sha256 }),
  Object.freeze({ version: SF6_PAPER_PROTOCOL_1_3_0.version, protocol: SF6_PAPER_PROTOCOL_1_3_0, sha256: sf6PaperProtocol130Sha256 }),
]);
export const currentPaperProtocol = () => SF6_PAPER_PROTOCOL_VERSIONS.at(-1);
/** referenceIdentity shown (owner runs recorded) and the version fixed: the precondition of an activation. */
export const referenceIdentityShown = (p) => p.status === 'PREPARED_NOT_ACTIVE' && (!p.references.referenceIdentity.status || p.references.referenceIdentity.status === 'SHOWN');
