/* Per-stock publication isolation for the Europe Discover display projection
 * (owner approval 2026-11-03). The published universe stays complete: the
 * reviewed 449 securities plus every security added by the admission producer
 * (owner decision 2026-12-19: all DAX, MDAX, SDAX and TecDAX members; the
 * universe may grow). Its size is recorded (manifest.securityCount and the
 * hash-free manifest.universe section: reviewed baseline + admitted ids) and
 * never falls below the reviewed baseline. Each security is admitted only if it passes every existing
 * identity, Close-quality and freshness gate on its own
 * (core/europe-discover-eligibility.js, unchanged criteria). A security that
 * fails is published as BLOCKED: it keeps its catalog identity, carries an
 * explicit reason, and never gets a chart or price (the eligibility gate
 * refuses any listing whose discoverPublication.status is not ADMITTED).
 * The blocked list is part of the manifest and bound by SHA-256 to the
 * hash-bound catalog flags. A broad failure never ships quietly as
 * "partial": more than maxBlockedFor(universe) blocked securities (5 % of
 * the universe, rounded down; 22 of 449) abort the publication. Not counted (09.12.2026):
 * listings pre-excluded as known-invalid provider symbols (recorded HTTP 422,
 * not requested in this run, manifest refresh.preExcluded). They stay BLOCKED
 * with their reason, but carry no information about the run; the run that
 * first sees the 422 still counts it. */
(function (root, factory) {
  'use strict'; var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {}; root.VUCore.EuropePublicationIsolation = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  var VERSION = 'europe-discover-per-stock-isolation-1';
  var REVIEWED_BASELINE = 449;
  var SHARE = 0.05;
  // maxBlocked stays as the value for the reviewed baseline (legacy readers);
  // the limit of a publication is maxBlockedFor(its universe).
  var POLICY = Object.freeze({reviewedBaseline: REVIEWED_BASELINE, maxBlockedShare: SHARE, maxBlocked: Math.floor(REVIEWED_BASELINE * SHARE)});
  function maxBlockedFor(universe) {
    if (!Number.isSafeInteger(universe) || universe < REVIEWED_BASELINE) throw Error('PUBLISHED_UNIVERSE_SET_REQUIRED');
    return Math.floor(universe * SHARE);
  }
  var UNIVERSE_VERSION = 'europe-discover-universe-1';
  /** Recorded universe: the reviewed baseline plus the admitted securities.
   * A manifest without the section is the reviewed 449 set. */
  function universeOf(manifest, ids) {
    var u = manifest && manifest.universe, n = manifest && manifest.securityCount;
    if (u === undefined) { if (n !== REVIEWED_BASELINE) throw Error('PUBLISHED_UNIVERSE_SET_REQUIRED'); return n; }
    if (!u || u.version !== UNIVERSE_VERSION || u.reviewedBaseline !== REVIEWED_BASELINE || !Array.isArray(u.admitted) || u.securityCount !== n || REVIEWED_BASELINE + u.admitted.length !== n) throw Error('PUBLISHED_UNIVERSE_RECORD_INVALID');
    var seen = {};
    u.admitted.forEach(function (a) { if (!a || typeof a.securityId !== 'string' || seen[a.securityId] || ids.indexOf(a.securityId) < 0) throw Error('PUBLISHED_UNIVERSE_RECORD_INVALID'); seen[a.securityId] = true; });
    return n;
  }
  // Reason classes shown in the product. Provider failures, unexplained price
  // breaks, outdated closes and any other failed admission check.
  var CLASSES = Object.freeze(['PROVIDER_DATA_UNAVAILABLE', 'PRICE_DISCONTINUITY_UNRESOLVED', 'PRICES_NOT_CURRENT', 'ADMISSION_CHECK_FAILED', 'DELISTED']);
  // Delisted (09.12.2026): official delisting notice plus no close from the
  // provider (manifest refresh.delisted, providers/marketstack/europe-delisting-notices.json).
  var DELISTED = Object.freeze({reasonClass: 'DELISTED', reasonCode: 'DELISTED_OFFICIAL_NOTICE'});
  var PROVIDER_HOLDS = ['PROVIDER_REQUEST_FAILED', 'PROVIDER_PAGINATION_INCOMPLETE', 'NO_NEW_COMPLETED_SESSION'];
  var PRICE_HOLDS = ['OVERLAP_CLOSE_CONFLICT', 'TAIL_CRITICAL_CLOSE_ISSUE', 'UNEXPLAINED_CLOSE_DISCONTINUITY_AT_JOIN'];

  /** hold: refresh hold reason or null; criticalIssues: issues cut from the
   * appended tail; admissionReasons: discoverReasonCodes of the failed gate. */
  function classify(hold, criticalIssues, admissionReasons) {
    if (hold === DELISTED.reasonCode) return {reasonClass: DELISTED.reasonClass, reasonCode: DELISTED.reasonCode};
    var reasons = (admissionReasons || []).filter(function (r) { return r !== 'PUBLICATION_BLOCKED'; });
    var head = typeof hold === 'string' ? hold.split(':')[0] : null;
    if (head && PROVIDER_HOLDS.indexOf(head) >= 0) return {reasonClass: 'PROVIDER_DATA_UNAVAILABLE', reasonCode: hold};
    if (head && PRICE_HOLDS.indexOf(head) >= 0) return {reasonClass: 'PRICE_DISCONTINUITY_UNRESOLVED', reasonCode: hold};
    if (Array.isArray(criticalIssues) && criticalIssues.length) return {reasonClass: 'PRICE_DISCONTINUITY_UNRESOLVED', reasonCode: 'UNEXPLAINED_CLOSE_DISCONTINUITY'};
    if (hold) return {reasonClass: 'ADMISSION_CHECK_FAILED', reasonCode: hold};
    if (reasons.length === 1 && reasons[0] === 'LAST_CLOSE_TOO_OLD_OR_UNVERIFIABLE') return {reasonClass: 'PRICES_NOT_CURRENT', reasonCode: reasons[0]};
    return {reasonClass: 'ADMISSION_CHECK_FAILED', reasonCode: reasons[0] || 'DISCOVER_ADMISSION_FAILED'};
  }

  /** Blocked entries that count against POLICY.maxBlocked: all except those
   * pre-excluded as known-invalid with the identical provider reason and
   * those recorded as delisted (refresh.delisted); neither says anything
   * about the run. */
  function counted(blocked, preExcluded, delisted) {
    var known = {}, gone = {};
    (preExcluded || []).forEach(function (k) { if (k && typeof k.securityId === 'string' && typeof k.reasonCode === 'string' && k.reasonCode.indexOf('PROVIDER_REQUEST_FAILED:') === 0) known[k.securityId] = k.reasonCode; });
    (delisted || []).forEach(function (d) { if (d && typeof d.securityId === 'string' && d.status === 'DELISTED') gone[d.securityId] = true; });
    return (blocked || []).filter(function (b) {
      if (!b) return true;
      if (known[b.securityId] === b.reasonCode && b.reasonClass === 'PROVIDER_DATA_UNAVAILABLE') return false;
      return !(gone[b.securityId] && b.reasonClass === DELISTED.reasonClass && b.reasonCode === DELISTED.reasonCode);
    });
  }

  function sorted(entries) { return entries.slice().sort(function (a, b) { return a.securityId < b.securityId ? -1 : a.securityId > b.securityId ? 1 : 0; }); }

  /** Builds the manifest section. digest: JSON-string -> hex SHA-256;
   * universe: number of published securities (required). */
  function build(blockedEntries, now, digest, preExcluded, delisted, universe) {
    var limit = maxBlockedFor(universe);
    var blocked = sorted(blockedEntries.map(function (b) {
      if (!b || typeof b.securityId !== 'string' || CLASSES.indexOf(b.reasonClass) < 0 || typeof b.reasonCode !== 'string' || !b.reasonCode) throw Error('BLOCKED_REASON_REQUIRED');
      return {securityId: b.securityId, ticker: b.ticker || null, mic: b.mic || null, reasonClass: b.reasonClass, reasonCode: b.reasonCode,
        admissionReasons: (b.admissionReasons || []).slice()};
    }));
    var count = counted(blocked, preExcluded, delisted).length;
    if (count > limit) throw Error('BLOCKED_SHARE_LIMIT_EXCEEDED:' + count + '>' + limit);
    return {version: VERSION, evaluatedAt: now, universe: universe, admitted: universe - blocked.length, blockedCount: blocked.length,
      policy: {kind: 'PER_STOCK_ISOLATION', maxBlocked: limit, maxBlockedShare: POLICY.maxBlockedShare, countedBlocked: count,
        notCounted: ['PRE_EXCLUDED_KNOWN_INVALID_PROVIDER_SYMBOLS', 'DELISTED_OFFICIAL_NOTICE'],
        rule: 'every admitted security passes the unchanged admission gates individually; blocked securities get no chart or price'},
      blocked: blocked, blockedSha256: digest(JSON.stringify(blocked))};
  }

  /** Checks manifest section, catalog flags and limits. A publication without
   * the section (before per-stock isolation) means every listing is admitted.
   * Returns {admitted:[securityId], blocked:[entry], legacy:boolean}. */
  function verify(manifest, catalog, digest) {
    if (!manifest || !catalog || !Array.isArray(catalog.securities)) throw Error('EUROPE_PUBLICATION_REQUIRED');
    var ids = catalog.securities.map(function (s) { return s.securityId; });
    var UNIVERSE = manifest.securityCount;
    if (!Number.isSafeInteger(UNIVERSE) || ids.length !== UNIVERSE || new Set(ids).size !== UNIVERSE) throw Error('PUBLISHED_UNIVERSE_SET_REQUIRED');
    universeOf(manifest, ids);
    var limit = maxBlockedFor(UNIVERSE);
    var flags = {};
    catalog.securities.forEach(function (s) { var l = s.listings && s.listings[0]; flags[s.securityId] = l && l.discoverPublication; });
    var p = manifest.publication;
    if (p === undefined) {
      if (ids.some(function (id) { return flags[id] !== undefined; })) throw Error('PUBLICATION_SECTION_REQUIRED');
      return {admitted: ids, blocked: [], legacy: true};
    }
    if (!p || p.version !== VERSION || p.universe !== UNIVERSE || !Array.isArray(p.blocked) || p.blockedCount !== p.blocked.length || p.admitted + p.blockedCount !== UNIVERSE) throw Error('PUBLICATION_COUNTS_INVALID');
    var count = counted(p.blocked, manifest.refresh && manifest.refresh.preExcluded, manifest.refresh && manifest.refresh.delisted).length;
    if (!p.policy || p.policy.maxBlocked !== limit || count > limit) throw Error('BLOCKED_SHARE_LIMIT_EXCEEDED:' + count + '>' + limit);
    if (typeof digest === 'function' && digest(JSON.stringify(p.blocked)) !== p.blockedSha256) throw Error('BLOCKED_LIST_HASH_MISMATCH');
    if (JSON.stringify(sorted(p.blocked)) !== JSON.stringify(p.blocked)) throw Error('BLOCKED_LIST_ORDER_INVALID');
    var blocked = {};
    p.blocked.forEach(function (b) {
      if (!b || blocked[b.securityId] || ids.indexOf(b.securityId) < 0 || CLASSES.indexOf(b.reasonClass) < 0 || typeof b.reasonCode !== 'string' || !b.reasonCode) throw Error('BLOCKED_ENTRY_INVALID:' + (b && b.securityId));
      blocked[b.securityId] = b;
    });
    var admitted = [];
    ids.forEach(function (id) {
      var f = flags[id], b = blocked[id];
      if (b) { if (!f || f.status !== 'BLOCKED' || f.reasonClass !== b.reasonClass || f.reasonCode !== b.reasonCode) throw Error('BLOCKED_FLAG_MISMATCH:' + id); }
      else if (!f || f.status !== 'ADMITTED') throw Error('ADMITTED_FLAG_MISMATCH:' + id);
      else admitted.push(id);
    });
    if (admitted.length !== p.admitted || !admitted.length) throw Error('PUBLICATION_COUNTS_INVALID');
    return {admitted: admitted, blocked: p.blocked.slice(), legacy: false};
  }

  return {VERSION: VERSION, UNIVERSE_VERSION: UNIVERSE_VERSION, POLICY: POLICY, maxBlockedFor: maxBlockedFor, universeOf: universeOf, CLASSES: CLASSES, DELISTED: DELISTED, classify: classify, counted: counted, build: build, verify: verify};
});
