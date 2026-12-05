/* PQ: Zustandspruefungen der veroeffentlichten Produktartefakte (frueher rote Tests, Owner-Auftrag 10.11.2026,
   docs/quality/TESTARTEN.md). Reine Funktionen ueber geladene Artefakte; meldend (WARN), nie blockierend.
   Gleiche Erwartungen wie die Tests, aus denen sie stammen. */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUCore = root.VUCore || {}; root.VUCore.ProductQuality = api;
})(globalThis, function () {
  'use strict';
  function result(id, title, checked, findings, note) {
    return { id, title, severity: 'WARN', status: findings.length ? 'FAIL' : 'PASS', checked, failed: findings.length,
      findings, samples: findings.slice(0, 25), note: checked ? (note || null) : 'Keine prüfbaren Quelldaten vorhanden.' };
  }
  const SCHEMAS = ['universe-list-1.0.0', 'universe-list-1.1.0', 'universe-list-1.2.0', 'universe-list-1.3.0'];

  /* Deckung relativ zum Universum statt fester Titelzahlen (29.11.2026). Die alten Grenzen (> 6000 Titel, > 5000 Kurse,
     > 4000 Namen, > 5000 je Dienst) stammen aus dem Stand mit 6.340 Titeln. Jede begruendete Bereinigung (ETFs, beendete
     Notierungen, ruhende Notierungen) senkt das Universum mit Absicht; bei 5.996 Titeln schlug "> 6000" dauerhaft an,
     ohne dass etwas fehlte. Gemessen wird deshalb der Anteil: dieselben Verhaeltnisse wie bisher (5000/6000, 4000/6000).
     Ob das Universum selbst stimmt, sagt der Vergleich mit dem Produktuniversum der Eignung (Halbstand), nicht eine Zahl. */
  const SHARE = { price: 5 / 6, name: 2 / 3, service: 5 / 6 }, UNIVERSE_TOLERANCE = 0.01;
  const pct = x => (x * 100).toFixed(1) + ' %';

  /** DQ-PQ-1 (aus quant/tests/universe-list): das Verzeichnis nennt seine Deckung und erfindet keinen Kurs.
      productUniverse = Titelzahl der Eignung (optional): das Verzeichnis darf hoechstens 1 % davon abweichen. */
  function universeList(index, today, factorReasons, productUniverse) {
    if (!index) return result('DQ-PQ-1', 'Aktienverzeichnis: Deckung, Kurse, Namen, Bewertungsgrund', 0, []);
    const f = [], c = index.coverage || {}, entries = index.entries || [];
    if (!SCHEMAS.includes(index.schemaVersion)) f.push('unbekannte Fassung ' + index.schemaVersion);
    if (!(c.universe > 0)) f.push('Universum leer (' + c.universe + ')');
    else {
      if (productUniverse > 0 && Math.abs(c.universe - productUniverse) > productUniverse * UNIVERSE_TOLERANCE) f.push('Universum ' + c.universe + ', Produktuniversum der Eignung ' + productUniverse + ' (Halbstand: Verzeichnis nach der Eignung nicht neu gebaut?)');
      if (!(c.withPrice >= c.universe * SHARE.price)) f.push('nur ' + c.withPrice + ' Kurse im Verzeichnis (' + pct(c.withPrice / c.universe) + ' von ' + c.universe + ', Grenze ' + pct(SHARE.price) + ')');
      if (!(c.withName >= c.universe * SHARE.name)) f.push('nur ' + c.withName + ' Namen im Verzeichnis (' + pct(c.withName / c.universe) + ' von ' + c.universe + ', Grenze ' + pct(SHARE.name) + ')');
    }
    if (entries.length !== c.entries) f.push('entries ' + entries.length + ' != coverage.entries ' + c.entries);
    let mitKurs = 0, mitName = 0, mitGrund = 0;
    for (const e of entries) {
      if (!/^[A-Z0-9.-]{1,12}$/.test(e.s)) f.push(e.s + ': Ticker-Form');
      if (e.c !== undefined) {
        mitKurs++;
        if (!(Number.isFinite(e.c) && e.c > 0)) f.push(e.s + ': Kurs ist keine Zahl');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(e.d || '')) f.push(e.s + ': Kurs ohne Datum');
        else if (e.d > today) f.push(e.s + ': Kurs aus der Zukunft');
      }
      if (e.n !== undefined) { mitName++; if (e.n === e.s) f.push(e.s + ': Name ist der Ticker'); }
      if (e.c === undefined && e.n === undefined) f.push(e.s + ': Eintrag ohne Kurs und ohne Namen');
      if (e.v !== undefined && index.schemaVersion !== 'universe-list-1.0.0') {
        mitGrund++;
        const known = (factorReasons || []).includes(e.v) || e.v === 'NO_PIT_SHARE_COUNT' || e.v === 'NO_PUBLISHED_CLOSE';
        if (factorReasons && !known) f.push(e.s + ": unbekannter Bewertungsgrund '" + e.v + "'");
        if (e.v === 'SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING' && !(Number.isFinite(e.il) && e.il > 1)) f.push(e.s + ': zurückgehalten wegen mehrerer Notierungen, aber ' + e.il + ' gemeldet');
      }
    }
    if (mitKurs !== c.withPrice) f.push('withPrice ' + c.withPrice + ' != gezählt ' + mitKurs);
    if (mitName !== c.withName) f.push('withName ' + c.withName + ' != gezählt ' + mitName);
    if (index.schemaVersion !== 'universe-list-1.0.0') {
      if (mitGrund !== c.withValuationReason) f.push('withValuationReason ' + c.withValuationReason + ' != gezählt ' + mitGrund);
      if (!(mitGrund > 0)) f.push('kein einziger Bewertungsgrund im Verzeichnis');
    }
    return result('DQ-PQ-1', 'Aktienverzeichnis: Deckung, Kurse, Namen, Bewertungsgrund', entries.length, f);
  }

  /** DQ-PQ-2 (aus quant/tests/market-data R3): der Statusbericht behauptet nie mehr, als vorhanden ist. */
  function marketStatus(status, modes) {
    if (!status) return result('DQ-PQ-2', 'Marktdaten-Statusbericht behauptet nicht mehr als vorhanden', 0, []);
    const f = [];
    if (!modes.includes(status.dataMode)) f.push('unbekannter Modus ' + status.dataMode);
    if (!status.configured) {
      if (status.dataMode !== 'mock') f.push('ohne Zugang gibt es nur den Mock-Modus');
      if (!/Keine .*Kursdaten/.test(status.notice || '')) f.push('der Hinweis benennt nicht, dass keine Kurse vorliegen');
      if (/Mock-Modus|Modelluniversum|synthetisch/i.test(status.notice || '')) f.push('der Hinweis spricht von Mock/Modelluniversum');
      if (!status.publicDataState || status.publicDataState.mode !== 'UNAVAILABLE') f.push('publicDataState.mode != UNAVAILABLE');
    }
    if (/apikey/i.test(JSON.stringify(status))) f.push('Zugangsdaten im Statusbericht');
    if (!status.boundary) f.push('die Grenze zwischen echt und synthetisch fehlt');
    return result('DQ-PQ-2', 'Marktdaten-Statusbericht behauptet nicht mehr als vorhanden', 1, f);
  }

  /** DQ-PQ-3 (aus quant/tests/benchmark-reference): SPY steht in keinem Produkt- oder Gate-Universum. */
  function benchmarkNotInUniverse(lists) {
    const isSpy = x => x && (x.securityId === 'ref_SPY' || x.ticker === 'SPY' || x.s === 'SPY' || x.m === 'ref_SPY');
    const f = []; let checked = 0;
    for (const [name, rows] of Object.entries(lists)) {
      if (!Array.isArray(rows)) continue;
      checked++;
      if (rows.some(isSpy)) f.push('SPY in ' + name);
    }
    const pu = lists.Produktuniversum, mf = lists.Marktfaehigkeit;
    if (Array.isArray(pu) && Array.isArray(mf) && pu.length !== mf.length) f.push('Marktfähigkeit (' + mf.length + ') und Produktuniversum (' + pu.length + ') sind nicht dieselbe Menge');
    return result('DQ-PQ-3', 'Benchmark SPY steht in keiner Produkt- oder Gate-Liste', checked, f);
  }

  /** DQ-PQ-4 (aus quant/tests/observation-extension): die Beobachtungs-Zusammenfassung traegt ihre Drift-Form, sobald das Feld da ist. */
  function observationSummary(summary) {
    if (!summary) return result('DQ-PQ-4', 'Setup-Beobachtungen: Drift-Feld der Zusammenfassung', 0, []);
    const d = summary.observationDrift, f = [];
    if (d) {
      if (d.asOf !== summary.asOf) f.push('observationDrift.asOf ' + d.asOf + ' != asOf ' + summary.asOf);
      if (!/nicht durch eine heutige Neuberechnung ersetzt/.test(d.note || '')) f.push('Hinweis fehlt: veröffentlichte Beobachtung bleibt stehen');
      if (!Number.isFinite(d.rowsPublished)) f.push('rowsPublished keine Zahl');
      if (!Number.isFinite(d.rowsToday)) f.push('rowsToday keine Zahl');
    }
    return result('DQ-PQ-4', 'Setup-Beobachtungen: Drift-Feld der Zusammenfassung', d ? 1 : 0, f, d ? null : 'Feld observationDrift noch nicht geschrieben.');
  }

  /** DQ-PQ-5 (aus quant/tests/sec-universe-scale): ETFs und Fonds kommen nicht ins SEC-Universum. */
  function secUniverse(payload) {
    if (!payload) return result('DQ-PQ-5', 'SEC-Universum: ETFs/Fonds ausgeschlossen, Validierungssatz benannt', 0, []);
    const f = [], ex = payload.totals && payload.totals.excluded;
    if (!(ex && ex.wrongType >= 0)) f.push('totals.excluded.wrongType fehlt oder negativ');
    if (!/Validierungssatz/.test(payload.description || '')) f.push('Beschreibung nennt den Validierungssatz nicht');
    return result('DQ-PQ-5', 'SEC-Universum: ETFs/Fonds ausgeschlossen, Validierungssatz benannt', 1, f);
  }

  /** DQ-PQ-6 (aus quant/tests/ti-mission4 M4-4): Elliott-v3-Veroeffentlichung traegt Methodenschluessel und die Engine-Version der Produktion. */
  function technicalV3(art, engineVersion) {
    if (!art || (!art.index && !art.meta && !art.shard)) return result('DQ-PQ-6', 'Technical v3: Methodenschlüssel, Engine- und Datenversionen', 0, []);
    const f = [];
    if (art.index && !(art.index.methodologyKey && /elliott/.test(art.index.methodologyKey))) f.push('index.json.gz ohne methodologyKey');
    if (art.meta) {
      const e = art.meta.elliott || {};
      if (e.engine !== 'v3') f.push('meta.elliott.engine ist ' + e.engine);
      if (e.confluenceWeight !== 0) f.push('meta.elliott.confluenceWeight ist ' + e.confluenceWeight);
      if (e.status !== 'EXPERIMENTAL_STRUCTURE_MODEL') f.push('meta.elliott.status ist ' + e.status);
    }
    if (art.shard) {
      const one = Object.values(art.shard)[0], v = one && one.versions;
      if (!v) f.push('Shard ohne versions');
      else {
        if (v.elliott !== engineVersion) f.push('Shard-Daten stammen nicht von der aktuellen Engine (' + v.elliott + ' != ' + engineVersion + ') – neu bauen');
        if (!(v.ruleSet && v.dataAsOf && v.api)) f.push('versions ohne ruleSet/dataAsOf/api');
        if (v.elliottStatus !== 'EXPERIMENTAL_STRUCTURE_MODEL') f.push('versions.elliottStatus ist ' + v.elliottStatus);
      }
    }
    return result('DQ-PQ-6', 'Technical v3: Methodenschlüssel, Engine- und Datenversionen', 1, f);
  }

  /** DQ-PQ-7 (aus quant/tests/security-master-duplicate-resolution): jede Serie, auf die das Doppelzeilen-Register zeigt, liegt im Repository. */
  function duplicateResolutionSeries(records, exists) {
    if (!Array.isArray(records)) return result('DQ-PQ-7', 'Doppelzeilen-Register: Serien vorhanden', 0, []);
    const f = records.filter(r => !(r && r.series && r.series.file && exists(r.series.file))).map(r => (r && r.securityId) + ': Serie fehlt (' + (r && r.series && r.series.file) + ')');
    return result('DQ-PQ-7', 'Doppelzeilen-Register: Serien vorhanden', records.length, f);
  }

  /** DQ-PQ-8 (aus discover/tests/global-search-lazy-europe): die ausgelieferte Suchdatei enthaelt die Pflichttitel gemeinsam (US und Europa).
      `search(index, query)` liefert die Treffer (core/discover-universe.js mit Europa-Freigabe), `cases` sind [Suchwort, erwartete Region]. */
  function requiredSearchTitles(index, search, cases) {
    if (!index || !Array.isArray(index.entries)) return result('DQ-PQ-8', 'Suchdatei: Pflichttitel gemeinsam auffindbar', 0, []);
    const f = [], us = index.entries.filter(d => d.region === 'US').length, eu = index.entries.filter(d => d.region === 'EUROPE').length;
    if (!(us > 400 && eu > 400)) f.push('beide Regionen im selben Index: US ' + us + ', Europa ' + eu);
    for (const [query, region] of cases) {
      const hits = search(index, query);
      if (!hits.length) f.push(query + ' nicht auffindbar');
      else if (hits[0].region !== region) f.push(query + ': erster Treffer ' + hits[0].n + ' (' + hits[0].region + ', erwartet ' + region + ')');
    }
    return result('DQ-PQ-8', 'Suchdatei: Pflichttitel gemeinsam auffindbar', cases.length + 1, f);
  }

  /** DQ-PQ-9 (aus quant/tests/total-return-verification): die committete Total-Return-Messung traegt ein Urteil, das zu ihrer eigenen Evidenz passt. */
  function totalReturnMeasurement(cur) {
    if (!cur) return result('DQ-PQ-9', 'Total-Return-Messung: Urteil passt zur Evidenz', 0, []);
    const f = [], series = cur.series || [], sum = k => series.reduce((n, s) => n + s[k], 0);
    if (cur.schemaVersion !== 'total-return-verification-1.0.0') f.push('schemaVersion ' + cur.schemaVersion);
    if (cur.tolerance !== 0.002) f.push('tolerance ' + cur.tolerance);
    if (!(Number.isInteger(cur.minimumEvents) && cur.minimumEvents > 0)) f.push('minimumEvents ungueltig');
    if (cur.seriesChecked !== series.length) f.push('seriesChecked ' + cur.seriesChecked + ' != ' + series.length);
    if (cur.dividendEventsChecked !== sum('dividendEvents')) f.push('dividendEventsChecked passt nicht zur Summe');
    if (cur.dividendEventsMatching !== sum('matching')) f.push('dividendEventsMatching passt nicht zur Summe');
    if (!(cur.dividendEventsMatching >= 0 && cur.dividendEventsMatching <= cur.dividendEventsChecked)) f.push('matching ausserhalb 0..checked');
    for (const row of series) {
      if ((row.mismatches || []).length !== row.dividendEvents - row.matching) f.push((row.ticker || row.securityId) + ': mismatches passen nicht zu dividendEvents - matching');
      for (const e of row.mismatches || []) if (!(e.error >= cur.tolerance)) f.push((row.ticker || row.securityId) + ': Abweichung unter der Toleranz als Mismatch gezaehlt');
    }
    const expected = cur.dividendEventsChecked < cur.minimumEvents ? 'INSUFFICIENT_EVIDENCE'
      : cur.dividendEventsMatching === cur.dividendEventsChecked ? 'TOTAL_RETURN_CONFIRMED'
      : cur.dividendEventsMatching === 0 ? 'SPLIT_ADJUSTED_ONLY' : 'INCONSISTENT';
    if (cur.verdict !== expected) f.push('Urteil ' + cur.verdict + ', Evidenz ergibt ' + expected);
    if (cur.verdict === 'TOTAL_RETURN_CONFIRMED' && !(cur.worstRelativeError < cur.tolerance)) f.push('bestaetigt, aber worstRelativeError >= tolerance');
    return result('DQ-PQ-9', 'Total-Return-Messung: Urteil passt zur Evidenz', 1, f);
  }

  /** DQ-PQ-10 (aus quant/tests/product-services und launch-gates, 17.11.2026): mindestens 97 % des Produktuniversums
      tragen eine Faktorzeile. Faellt die Deckung, nennt der Befund die Gruende; `stale_last_bar` heisst meist, dass der
      Titel nicht mehr gehandelt wird und das Universum ihn ueber security-master-eligibility.yml noch entfernen muss. */
  function factorCoverage(factors) {
    const title = 'Faktordeckung: mindestens 97 % des Produktuniversums faktorbewertet';
    const c = factors && factors.coverage;
    if (!c || !(c.requested > 0)) return result('DQ-PQ-10', title, 0, []);
    const f = [], share = c.computed / c.requested;
    if (c.computed < Math.floor(c.requested * 0.97)) f.push('berechnet ' + c.computed + ' von ' + c.requested + ' (' + (share * 100).toFixed(1) + ' %), ausgelassen nach Grund ' + JSON.stringify(c.skippedByReason || {}));
    return result('DQ-PQ-10', title, 1, f, 'Faktorzeilen ' + c.computed + ' von ' + c.requested + ' (' + (share * 100).toFixed(1) + ' %).');
  }

  /** DQ-PQ-11 (aus quant/tests/product-services, 18.11.2026): Die Dienste-Tests rechnen auf einem eingefrorenen Datenstand
      (quant/tests/fixtures/product-services). Was sie vorher am Live-Stand prueften, meldet diese Regel: Breite des
      Produktuniversums, Technical- und Signal-Deckung und dass beide Artefakte dasselbe Universum zaehlen (sonst Halbstand
      zwischen Marktlauf und Materialisierung). Grenzen seit 29.11.2026 relativ (siehe SHARE oben): die Faehigkeitsliste
      zaehlt genau das Produktuniversum der Eignung (productUniverse, optional), jede Deckung mindestens 5/6 davon. */
  function serviceCoverage(capability, technicalSummary, signals20, productUniverse) {
    const title = 'Produktdienste: Faehigkeitsliste = Produktuniversum, Technical- und Signal-Deckung mindestens ' + pct(SHARE.service) + ', ein Universum fuer alle';
    if (!capability || !Array.isArray(capability.members)) return result('DQ-PQ-11', title, 0, []);
    const f = [], n = capability.members.length, c = (technicalSummary && technicalSummary.counts) || null, min = n * SHARE.service;
    if (!(n > 0)) f.push('Faehigkeitsliste leer');
    if (productUniverse > 0 && n !== productUniverse) f.push('Faehigkeitsliste ' + n + ' Titel, Produktuniversum der Eignung ' + productUniverse + ' (Halbstand: Umfangsfolge ausstehend?)');
    if (!c) f.push('Technical-Zusammenfassung fehlt');
    else {
      if (c.productUniverse !== n) f.push('Technical zaehlt ' + c.productUniverse + ' Titel, die Faehigkeitsliste ' + n + ' (Halbstand: Materialisierung nach dem Marktlauf ausstehend?)');
      for (const k of ['signalsCapable', 'technicalFullBundles', 'elliottCapable']) if (!(c[k] >= min)) f.push(k + ' ' + c[k] + ' (' + pct(c[k] / n) + ' von ' + n + ', Grenze ' + pct(SHARE.service) + ')');
    }
    const s = signals20 && signals20.counts;
    if (!s) f.push('Signal-Datei (20 Tage) fehlt');
    else {
      if (s.requested !== n) f.push('Signale angefragt ' + s.requested + ', Faehigkeitsliste ' + n);
      if (!(s.available >= min)) f.push('Signale verfuegbar ' + s.available + ' (' + pct(s.available / n) + ' von ' + n + ', Grenze ' + pct(SHARE.service) + ')');
    }
    return result('DQ-PQ-11', title, 1, f, 'Universum ' + n + (c ? ', Technical ' + c.technicalFullBundles + ', Signale ' + c.signalsCapable : '') + (s ? ', Signale 20 T verfuegbar ' + s.available : '') + '.');
  }

  /** DQ-PQ-12 (aus quant/tests/market-calendar, 02.12.2026): an einem eingetragenen Feiertag traegt keine der fuenf
      Referenzreihen (golden-preview) eine Bar, an jedem Handelstag in der Deckung mindestens eine. Der Test prueft dieselbe
      Regel an einer eingefrorenen Kopie; hier laeuft sie am Live-Stand, damit ein fehlender Handelstag einer Reihe den
      naechtlichen Marktdaten-Refresh nicht anhaelt, aber gemeldet wird. reihen: [{ name, dates: [YYYY-MM-DD] }]. */
  function calendarReferenceSeries(reihen, calendar) {
    const title = 'Handelskalender: Referenzreihen ohne Bar an Feiertagen, mit Bar an jedem Handelstag';
    if (!Array.isArray(reihen) || reihen.length < 5 || !calendar) return result('DQ-PQ-12', title, 0, []);
    const xnys = calendar.exchanges && calendar.exchanges.XNYS, cov = calendar.coverage || {};
    const feiertage = new Set((xnys && xnys.holidays) || []);
    const sets = reihen.map(r => ({ name: r.name, dates: new Set(r.dates), first: r.dates.slice().sort()[0], last: r.dates.slice().sort().at(-1) }));
    const von = sets.map(r => r.first).sort().at(-1), bis = sets.map(r => r.last).sort()[0];
    const f = [];
    let gepruefteFeiertage = 0, geprueftHandelstage = 0;
    for (let t = Date.parse(von + 'T00:00:00Z'); t <= Date.parse(bis + 'T00:00:00Z'); t += 86400000) {
      const d = new Date(t), dow = d.getUTCDay();
      if (dow === 0 || dow === 6) continue;
      const datum = d.toISOString().slice(0, 10);
      if (datum < cov.from || datum > cov.to) continue;
      const mitBar = sets.filter(r => r.dates.has(datum)).map(r => r.name);
      if (feiertage.has(datum)) { gepruefteFeiertage++; if (mitBar.length) f.push(datum + ' ist als Feiertag eingetragen, aber ' + mitBar.join(',') + ' haben eine Bar'); }
      else { geprueftHandelstage++; if (!mitBar.length) f.push(datum + ' ist ein Wochentag ohne Feiertagseintrag, aber keine Referenzreihe hat eine Bar'); }
    }
    if (gepruefteFeiertage < 40) f.push('nur ' + gepruefteFeiertage + ' Feiertage geprueft');
    if (geprueftHandelstage < 900) f.push('nur ' + geprueftHandelstage + ' Handelstage geprueft');
    return result('DQ-PQ-12', title, gepruefteFeiertage + geprueftHandelstage, f, 'Zeitraum ' + von + ' bis ' + bis + ', ' + gepruefteFeiertage + ' Feiertage, ' + geprueftHandelstage + ' Handelstage.');
  }

  /** DQ-PQ-13 (aus quant/tests/market-calendar, 02.12.2026): das 270-Bar-Fenster, das Technical- und Signalpruefung je Titel
      durchlaufen, beginnt bei jeder veroeffentlichten Tagesreihe in der Kalenderdeckung; sonst verwerfen beide den Titel.
      windows: [{ id, from }] mit from = Datum der ersten Bar des Fensters. */
  function calendarWindowCoverage(windows, calendar) {
    const title = 'Handelskalender: jedes 270-Bar-Fenster der Tagesreihen liegt in der Deckung';
    const from = calendar && calendar.coverage && calendar.coverage.from;
    if (!Array.isArray(windows) || !windows.length || !from) return result('DQ-PQ-13', title, 0, []);
    const f = windows.filter(w => !(w.from >= from)).map(w => w.id + ': Fenster ab ' + w.from + ', Deckung ab ' + from);
    if (!(windows.length > 1000)) f.push('zu wenige Reihen geprueft: ' + windows.length);
    return result('DQ-PQ-13', title, windows.length, f, f.length + ' von ' + windows.length + ' Reihen mit Fenster vor ' + from + '.');
  }

  /** DQ-PQ-14 (aus quant/tests/factor-evidence, 02.12.2026): Breite der Faktor-Evidenz mit denselben Grenzen, die der
      Test vorher am Live-Stand pruefte. Der Test prueft weiter jede Zeile (Gate, Mindestkomponenten, Zuordnungsregel).
      agg: { current, shards, published, checked, available, withReason, withMarketCap, multiListingGroups,
             singleWithMarketCap, snapshots: [{ asOf, rows }] } (current=false: Artefakt aus einer anderen Methodik). */
  function factorEvidenceBreadth(agg) {
    const title = 'Faktor-Evidenz: Breite des veroeffentlichten Standes (Titel, Faktoren, Boersenwerte, Snapshots)';
    if (!agg) return result('DQ-PQ-14', title, 0, []);
    if (agg.current === false) return result('DQ-PQ-14', title, 0, [], 'Artefakt aus einer anderen Methodikversion; die Breite wird nach der naechsten Materialisierung bewertet.');
    const f = [], min = (k, n, text) => { if (!(agg[k] > n)) f.push(text + ' ' + agg[k] + ' (Grenze > ' + n + ')'); };
    min('shards', 100, 'Shards');
    min('published', 5000, 'veroeffentlichte Titel (summary)');
    min('checked', 5000, 'gepruefte Titel');
    min('available', 10000, 'verfuegbare Faktoren');
    min('withReason', 0, 'Titel mit SHARE_COUNT_NOT_ATTRIBUTABLE_TO_LISTING');
    min('withMarketCap', 3000, 'Titel mit Boersenwert');
    min('multiListingGroups', 50, 'Emittenten mit mehreren Notierungen');
    min('singleWithMarketCap', 3000, 'Einzelnotierungen mit Boersenwert');
    for (const s of agg.snapshots || []) if (!(s.rows > 5000)) f.push('Snapshot ' + s.asOf + ': ' + s.rows + ' Zeilen (Grenze > 5000)');
    return result('DQ-PQ-14', title, 1, f, 'Titel ' + agg.checked + ', Faktoren ' + agg.available + ', Boersenwerte ' + agg.withMarketCap + ', Mehrfachnotierungen ' + agg.multiListingGroups + ', Snapshots ' + (agg.snapshots || []).length + '.');
  }

  /** DQ-PQ-15 (05.12.2026): Deckung je SEC-Kennzahl (Jahreswert) am Bestand mit aktuellen Fundamentaldaten.
      Anlass: Gesamtschulden fehlten bei 47 % der Emittenten (Cloudflare, Snowflake, CrowdStrike ...), weil Wandelanleihen und
      Schuldscheine nicht gemappt waren und eine fehlende Seite den Wert leerte (2.729 von 5.155; nach der Korrektur 4.253).
      Nichts hat das gemeldet. Grenzen = Stand 05.12.2026 minus rund 5 Prozentpunkte (EBITDA nach Formel 1.5.1 ohne
      Banken und Versicherer); faellt eine Kennzahl darunter, ist eine Zuordnung oder Ableitung kaputt. */
  var SEC_FLOORS = { revenue: 0.78, net_income: 0.90, operating_income: 0.75, pretax_income: 0.81, ebitda: 0.68, depreciation_and_amortization: 0.75,
    total_debt: 0.77, cash_and_equivalents: 0.93, stockholders_equity: 0.93, total_assets: 0.94, operating_cash_flow: 0.89, free_cash_flow: 0.80,
    capital_expenditures: 0.80, eps_diluted: 0.84, shares_outstanding: 0.82, gross_profit: 0.50 };
  function secMetricCoverage(coverage) {
    var title = 'SEC-Kennzahlen: Deckung je Kennzahl nicht unter der Grenze (Stand 05.12.2026 minus 5 Pp.)';
    var base = coverage && coverage.latestFundamentals, per = coverage && coverage.perMetric;
    if (!(base > 0) || !per) return result('DQ-PQ-15', title, 0, []);
    var f = [];
    Object.keys(SEC_FLOORS).forEach(function (m) {
      var n = per[m] && per[m].annual, share = (n || 0) / base;
      if (share < SEC_FLOORS[m]) f.push(m + ' ' + (n || 0) + ' von ' + base + ' (' + pct(share) + ', Grenze ' + pct(SEC_FLOORS[m]) + ')');
    });
    return result('DQ-PQ-15', title, Object.keys(SEC_FLOORS).length, f, 'Bestand mit aktuellen Fundamentaldaten ' + base + '.');
  }

  return { universeList, marketStatus, benchmarkNotInUniverse, observationSummary, secUniverse, technicalV3, duplicateResolutionSeries, requiredSearchTitles, totalReturnMeasurement, factorCoverage, serviceCoverage,
    calendarReferenceSeries, calendarWindowCoverage, factorEvidenceBreadth, secMetricCoverage, SEC_FLOORS };
});
