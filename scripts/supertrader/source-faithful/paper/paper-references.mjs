/**
 * SF6-PAPER-2027 – the references the forward log records (protocol 1.3.0, completion/sf6-paper-protocol-2027-v1_3_0.mjs):
 * the eleven unchanged references of research/sf6-references.mjs and, since 1.3.0, the twelfth reference
 * TURTLE_S2_CORR_LIMIT (Turtle System 2 with the correlation limits TUR-LIMIT6 / TUR-LIMIT10).
 *
 * The twelfth reference is TURTLE_S2 exactly (same engine, scenario, costs and parameters) with a correlation group
 * provider passed to the engine; nothing else differs. Groups: the pre-registered research variant named by the protocol
 * (ADDED_REFERENCE.groups), computed from the dataset as known at the close of t (monthly anchors, the engine asks with
 * the prior session), so the record of t uses no later data and a batch replay reproduces it.
 */
import { runTurtle } from '../methods/turtle.mjs';
import { SF6_REFERENCES } from '../research/sf6-references.mjs';
import { CORRELATION_VARIANTS, createCorrelationGroupProvider } from '../research/turtle-correlation.mjs';
import { ADDED_REFERENCE } from '../completion/sf6-paper-protocol-2027-v1_3_0.mjs';

const VARIANT = CORRELATION_VARIANTS.find((v) => v.id === ADDED_REFERENCE.groups.variant);
if (!VARIANT) throw new Error(`PAPER_CORRELATION_VARIANT_MISSING:${ADDED_REFERENCE.groups.variant}`);

function turtleS2CorrLimit(ds, { from, to, costs, groupsOf }) {
  const r = runTurtle(ds, { system: 'S2', from, to, scenario: 'S0_LAST_PRICE', slippageBps: costs.slippageBps, commissionBps: costs.commissionBps, groupsOf });
  const trades = r.positionTrades.map((t) => ({ id: t.id, entryDate: t.entryDate, exitDate: t.exitDate, exitReason: t.reason, shares: t.maxUnits, status: 'CLOSED', pnl: t.pnl, returnPct: t.returnPct, heldSessions: t.heldSessions }));
  return { run: r, trades, metricTrades: r.positionTrades };
}

export const TURTLE_S2_CORR_LIMIT_REFERENCE = Object.freeze({
  key: ADDED_REFERENCE.key, candidateId: ADDED_REFERENCE.candidateId,
  prep: (ds) => ({ groupsOf: createCorrelationGroupProvider(ds, VARIANT, { unknownPolicy: ADDED_REFERENCE.groups.unknownPolicy }).groupsOf }),
  run: (ds, o) => turtleS2CorrLimit(ds, o),
});

export const PAPER_REFERENCES = Object.freeze([...SF6_REFERENCES, TURTLE_S2_CORR_LIMIT_REFERENCE]);
export const PAPER_REFERENCE_KEYS = Object.freeze(PAPER_REFERENCES.map((r) => r.key));
