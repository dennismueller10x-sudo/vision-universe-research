/* Vision Universe — /status/: Systemzustand und Diagnose je Aktie.
   Dieselben Regeln wie im Terminal (core/health.js, core/diagnose.js),
   gemessen gegen die ausgelieferten Daten. DOM nur ueber textContent. */
(function () {
  "use strict";
  var Core = globalThis.VUCore || {};
  var TS = globalThis.VURealtime && globalThis.VURealtime.TradingSession;
  var LABEL = { OK: "OK", DEGRADED: "EINGESCHRÄNKT", STALE: "VERALTET", FAILED: "AUSFALL", DISABLED: "AUS",
    UNKNOWN: "UNBEKANNT", NOT_DELIVERED: "NICHT AUSGELIEFERT", RELEASE_ONLY: "NUR IN DER AUSLIEFERUNG", WARN: "HINWEIS", SKIPPED: "–" };

  function el(tag, props, kids) {
    var n = document.createElement(tag);
    Object.keys(props || {}).forEach(function (k) { if (k === "text") n.textContent = props[k]; else n.setAttribute(k, props[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return n;
  }
  function badge(status) { return el("span", { class: "st-badge st-" + status, text: LABEL[status] || status }); }
  async function load(path) {
    var r = await fetch(path, { cache: "no-store", credentials: "same-origin" });
    if (!r.ok) throw new Error("HTTP " + r.status + " " + path);
    return r.json();
  }
  function stand(d) {
    if (d.asOf) return d.asOf;
    if (!d.lastUpdate) return "–";
    return new Date(d.lastUpdate).toLocaleString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
  }

  var calendar = null;
  function lagSessions(date, expected) {
    if (!date || !expected || !TS || !calendar) return null;
    if (date >= expected) return 0;
    var d = date, n = 0;
    while (d < expected && n < 60) { d = TS.nextTradingDay(d, { calendar: calendar }); if (!d) return null; n++; }
    return n;
  }

  /* Live ausgelieferte Generation (ADR-008): Code, Datenzweig und Nutzdatenhash aus /core/release-manifest.json. */
  async function releaseGeneration() {
    var p = document.getElementById("release-gen");
    if (!p) return;
    try {
      var m = await load("/core/release-manifest.json");
      var s7 = function (x) { return x ? String(x).slice(0, 7) : "?"; };
      p.textContent = "Ausgeliefert: Code " + s7(m.code && m.code.sha) + " · Datenzweig " + s7(m.dataBranch && m.dataBranch.sha) +
        " · Nutzdaten " + s7(m.payloadHash) + " · Stufe " + m.stage + " · gebaut " + m.builtAt;
    } catch (e) { p.textContent = "Ausgelieferte Generation nicht lesbar (" + e.message + ")."; }
    p.hidden = false;
  }

  /* Zusammensetzung des Produktumfangs (Quant-Kennzahl core/product-composition.js, vom Discover-Erzeuger ins Meta geschrieben). */
  async function productComposition() {
    var p = document.getElementById("product-composition");
    if (!p) return;
    try {
      var meta = await load("/discover/data/meta.json");
      var u = (meta.universes || []).filter(function (x) { return x.universeId === "US_REAL"; })[0];
      var c = u && u.productComposition;
      if (!c || !c.labels) return;
      p.textContent = c.labels.commonStock + " · " + c.labels.productScope + " · davon " + u.securities + " mit Discover-Karte";
      p.hidden = false;
    } catch (e) { /* Zeile bleibt verborgen */ }
  }

  async function health() {
    releaseGeneration();
    productComposition();
    var overall = document.getElementById("overall");
    var body = document.querySelector("#systems tbody");
    body.textContent = "";
    try {
      var reg = await load("/core/registry/domains.json");
      calendar = await load("/quant/config/market-calendar.json").catch(function () { return null; });
      var artifacts = {};
      await Promise.all(reg.domains.map(function (d) {
        if (d.repositoryOnly) return null;
        return load(d.artifact).then(function (data) { artifacts[d.artifact] = { ok: true, data: data }; },
                                      function (e) { artifacts[d.artifact] = { ok: false, error: e.message }; });
      }));
      var report = Core.Health.evaluate(reg, artifacts, { now: new Date(), calendar: calendar, tradingSession: TS, target: "site" });
      overall.textContent = "";
      overall.append("Gesamt: ", badge(report.overall),
        report.market ? " · Markt " + (report.market.state === "OPEN" ? "offen" : "geschlossen") + " · letzte Sitzung " + report.market.lastCompletedSession : "");
      report.domains.forEach(function (d) {
        var befund = [d.reason].concat(d.warnings).filter(Boolean).join(" · ");
        var rec = d.records === null || d.records === undefined ? "–" : String(d.records) + (d.expectedRecords ? " / " + d.expectedRecords : "");
        var cell = function (label, text) { var c = el("td", { "data-label": label, text: text }); if (text === "–") c.setAttribute("data-empty", ""); return c; };
        body.appendChild(el("tr", {}, [
          el("td", {}, [el("strong", { text: d.label }), el("small", { text: (d.workflow || d.producer || "") })]),
          el("td", {}, [badge(d.status)]),
          cell("Stand", stand(d) + (d.lagSessions ? " (" + d.lagSessions + " Sitz. zurück)" : "")),
          cell("Erwartet", d.expected || "–"),
          cell("Datensätze", rec),
          cell("Befund", befund || "–")
        ]));
      });
      await products(report).catch(function (e) {
        var b = document.querySelector("#products tbody");
        if (b) b.textContent = "Produktliste nicht ladbar (" + e.message + ").";
      });
    } catch (e) {
      overall.textContent = "Systemzustand derzeit nicht messbar (" + e.message + "). ";
      var retry = el("button", { type: "button", text: "Erneut prüfen" });
      retry.addEventListener("click", health);
      overall.appendChild(retry);
    }
  }

  /* Produkte aus den Steckbriefen (products/<id>/module.json -> core/registry/modules.json, core/modules.js):
     Zustand = schlechtester Zustand der erzeugten und gelesenen Datenarten. */
  var ACCESS = { free: "Free", pro: "Pro", intern: "Intern" };
  async function products(report) {
    var body = document.querySelector("#products tbody");
    if (!body || !Core.Modules) return;
    body.textContent = "";
    var idx = await load("/core/registry/modules.json");
    Core.Modules.productHealth(idx.modules, report).forEach(function (p) {
      var m = idx.modules.find(function (x) { return x.id === p.id; });
      var link = p.access === "intern" ? el("strong", { text: p.label }) : el("a", { href: p.route }, [el("strong", { text: p.label })]);
      body.appendChild(el("tr", {}, [
        el("td", {}, [link, el("small", { text: p.route })]),
        el("td", {}, [p.status === "NO_DATA" ? el("span", { class: "st-badge st-SKIPPED", text: "ohne Datenart" }) : badge(p.status)]),
        el("td", { "data-label": "Zugang", text: ACCESS[p.access] || p.access }),
        el("td", { "data-label": "Phase", text: p.lifecycle }),
        el("td", { "data-label": "Datenarten", text: m.data.concat(m.reads).join(", ") || "–" }),
        el("td", { "data-label": "Ursache", text: p.cause.join(", ") || "–" })
      ]));
    });
  }

  var qualityReport = null;
  var qualityReady = null;
  var qualityTitles = ["Kurssprung über 50 % ohne Split", "Logo fehlt bei Börsenwert über 10 Mrd.",
    "Firmenname fehlt oder ist nur das Kürzel", "Analysten-Einstufung älter als 45 Tage",
    "Musterdepot-Position ohne aktuellen Kurs", "Supertrader-Position ohne Stopp"];
  async function quality() {
    var grid = document.getElementById("dq-rules"), stand = document.getElementById("dq-stand");
    try {
      qualityReport = await load("/status/data-quality.json");
      if (!Array.isArray(qualityReport.rules) || !Number.isFinite(Date.parse(qualityReport.checkedAt))) throw new Error("Bericht ungültig");
      var current = qualityReport.checkedAt.slice(0, 10) === new Date().toISOString().slice(0, 10);
      stand.textContent = (current ? "Stand: " : "Älterer Bericht – Stand: ") + qualityReport.checkedAt.slice(0, 16).replace("T", " ") +
        " UTC · Nur Hinweise, keine Sperre." + (qualityReport.missingEquityArtifacts?.length ? " Einige Quelldaten fehlen; Prüfung unvollständig." : "");
      qualityTitles.forEach(function (title, i) {
        var r = qualityReport.rules.find(function (row) { return row.id === "DQ-E8-" + (i + 1); });
        var checked = r && r.checked > 0;
        var delta = checked && current && Number.isInteger(r.delta) ? r.delta : null;
        var trend = delta === null ? "Kein Vergleich mit gestern" : delta === 0 ? "±0 gegenüber gestern" : (delta > 0 ? "+" : "") + delta + " gegenüber gestern";
        var card = el("article", { class: "st-dq-card" }, [el("h3", { text: title }),
          el("p", { class: "st-dq-count", text: checked ? String(r.failed) : "–" }),
          el("p", { class: "st-dq-trend", text: trend }),
          el("small", { text: checked ? "Befunde bei " + r.checked + " geprüften Einträgen" : "Keine prüfbaren Quelldaten" })]);
        if (r?.note) card.appendChild(el("small", { text: r.note }));
        var examples = el("ul", { class: "st-dq-examples" });
        (r?.findings || []).slice(0, 3).forEach(function (f) {
          examples.appendChild(el("li", {}, [el("a", { href: "/status/#/" + encodeURIComponent(f.ticker), text: f.ticker }), " · " + f.text]));
        });
        card.appendChild(examples); grid.appendChild(card);
      });
    } catch (e) {
      qualityReport = null;
      stand.textContent = "Datenqualitätsbericht nicht verfügbar. Anzahl und Vortagstrend können derzeit nicht angezeigt werden.";
    }
  }

  /* Refresh-SLO der Company Intelligence: Zahlen aus dem Datenzweig (core/registry/domains.json, companyIntelligenceRefresh). Nur Anzeige. */
  function pct(x) { return Number.isFinite(x) ? (Math.round(x * 1000) / 10).toLocaleString("de-DE") + " %" : "–"; }
  async function refreshSlo() {
    var stand = document.getElementById("cir-stand"), table = document.getElementById("cir-history");
    try {
      var r = await load("/company-intelligence/data/refresh-slo.json");
      if (!r || r.schema !== 1 || !Array.isArray(r.history) || !Number.isFinite(Date.parse(r.asOf))) throw new Error("Bericht ungültig");
      var b = r.blockedByOperator;
      var names = { refreshSLO: "Rückstand/Frische", buildSLO: "Aufbau", publicationSLO: "Veröffentlichung", freezeSLO: "Rollback-Freeze", runtimeSLO: "Laufzeit", blockedByOperatorSLO: "vom Betreiber blockiert" };
      var why = Array.isArray(r.statusDrivers) && r.statusDrivers.length ? " wegen " + r.statusDrivers.map(function (k) {
        return (names[k] || k) + (k === "freezeSLO" && r.rollbackFreeze ? " (" + r.rollbackFreeze.state + (Number.isFinite(r.rollbackFreeze.hoursToExpiry) ? ", noch " + r.rollbackFreeze.hoursToExpiry.toLocaleString("de-DE") + " h" : "") + ")" : "");
      }).join(", ") : "";
      stand.textContent = "Stand: " + r.asOf.slice(0, 16).replace("T", " ") + " UTC · Zustand " + (r.status || "–") + why + " · " +
        (r.backlogBasis === "AVAILABLE_SOURCES_EXCL_BLOCKED_BY_OPERATOR" && Number.isFinite(r.dueOverSevenDaysAvailable) && Number.isFinite(r.eligibleSourcesAvailable)
          ? "abrufbarer Rückstand: " + r.dueOverSevenDaysAvailable.toLocaleString("de-DE") + " von " + r.eligibleSourcesAvailable.toLocaleString("de-DE") + " abrufbaren Quellen mehr als 7 Tage überfällig (" + pct(r.backlogRatio) + "; gesund bis 10 %, Warnung bis 25 %); dazu " + (Number.isFinite(r.dueOverSevenDaysBlocked) ? r.dueOverSevenDaysBlocked.toLocaleString("de-DE") : "–") + " überfällige Quellen, die der Betreiber sperrt (gesamt roh " + (Number.isFinite(r.dueOverSevenDays) ? r.dueOverSevenDays.toLocaleString("de-DE") : "–") + " von " + (Number.isFinite(r.eligibleSources) ? r.eligibleSources.toLocaleString("de-DE") : "–") + ", " + pct(r.backlogRatioRaw) + ")"
          : Number.isFinite(r.dueOverSevenDays) && Number.isFinite(r.eligibleSources)
          ? r.dueOverSevenDays.toLocaleString("de-DE") + " von " + r.eligibleSources.toLocaleString("de-DE") + " Quellen mehr als 7 Tage überfällig (" + pct(r.backlogRatio) + "; gesund bis 10 %, Warnung bis 25 %)" : "Rückstand nicht gemessen") +
        (r.robotsRun ? " · Robots-Sperren im letzten Lauf: " + r.robotsRun.failed.toLocaleString("de-DE") + " von " + r.robotsRun.checked.toLocaleString("de-DE") + " geprüften Quellen (" + pct(r.robotsRun.share) + "; Anteil der geprüften Quellen dieses Laufs, nicht der aktiven Quellen)" : "") +
        (r.robotsRolling3 ? " · gleitend über " + r.robotsRolling3.runs + " Läufe: " + pct(r.robotsRolling3.share) + (r.robotsRolling3.slo === "WARNING" ? " (Alarm über 25 %)" : r.robotsRolling3.slo ? " (unter der Alarmgrenze von 25 %)" : " (Alarm erst ab 3 Läufen)") : "") +
        (b ? " · vom Betreiber blockiert (Tageswert aus dem Quellen-Audit" + (r.blockedByOperatorAsOf ? ", Stand " + String(r.blockedByOperatorAsOf).slice(0, 16).replace("T", " ") + " UTC" : "") + "): " + b.sources.toLocaleString("de-DE") + " (" + pct(b.share) + " der aktiven Quellen)" + (Number.isFinite(b.longRestSources) ? ", davon " + b.longRestSources.toLocaleString("de-DE") + " in 28-Tage-Ruhe (ab dem 6. Fehlschlag in Folge; zählen weiter als blockiert und ohne aktuelle Quelle)" : "")
          : r.blockedByOperatorState === "NOT_MEASURED" ? " · vom Betreiber blockiert: nicht erhoben (der tägliche Audit im Takt 03 UTC liegt noch nicht oder nicht gültig vor)" : "") +
        (r.deliveryDeferred && String(r.deliveryDeferred.basis || "").indexOf("TAKT_") === 0 ? " · Auslieferung des laufenden Takts noch nicht abgeschlossen (spätestens bis " + String(r.deliveryDeferred.deadline || "").slice(0, 16).replace("T", " ") + " UTC, danach wieder kritisch)" : "") +
        (r.deliveryDeferred && String(r.deliveryDeferred.basis || "").indexOf("TAKT_") !== 0 ? " · Auslieferung aufgeschoben bis zum Sammelrelease (Marker " + String(r.deliveryDeferred.markerAt || "").slice(0, 16).replace("T", " ") + " UTC; spätestens bis " + String(r.deliveryDeferred.deadline || "").slice(0, 16).replace("T", " ") + " UTC, danach wieder kritisch)" : "") +
        (Number.isFinite(r.pythonRuntimeSeconds) ? " · Laufzeit " + Math.round(r.pythonRuntimeSeconds) + " s" : "");
      var body = table.querySelector("tbody"); body.textContent = "";
      r.history.slice(-12).reverse().forEach(function (e) {
        body.appendChild(el("tr", {}, [el("td", { text: String(e.asOf || "").slice(0, 16).replace("T", " ") }), el("td", { text: e.status || "–" }),
          el("td", { text: Number.isFinite(e.dueOverSevenDays) ? e.dueOverSevenDays.toLocaleString("de-DE") + " (" + pct(e.backlogRatio) + (Number.isFinite(e.backlogRatioRaw) && e.backlogRatioRaw !== e.backlogRatio ? ", roh " + pct(e.backlogRatioRaw) : "") + ")" : "–" }),
          el("td", { text: Number.isFinite(e.blockedByOperatorSources) ? e.blockedByOperatorSources.toLocaleString("de-DE") + " (" + pct(e.blockedByOperatorShare) + ")" : "–" }),
          el("td", { text: Number.isFinite(e.robotsFailed) && Number.isFinite(e.robotsChecked) ? e.robotsFailed.toLocaleString("de-DE") + " von " + e.robotsChecked.toLocaleString("de-DE") + " (" + pct(e.robotsShare) + ")" : "–" })]));
      });
      table.hidden = !body.children.length;
    } catch (e) {
      table.hidden = true;
      stand.textContent = "Refresh-Bericht nicht verfügbar (erscheint nach dem ersten Lauf des Health-Workflows).";
    }
  }

  async function diagnose(ticker) {
    var out = document.getElementById("diag-out");
    out.textContent = "Prüfe " + ticker + " …";
    try {
      if (!calendar) calendar = await load("/quant/config/market-calendar.json").catch(function () { return null; });
      var lage = TS && calendar ? TS.resolve(new Date(), { calendar: calendar }) : null;
      var d = await Core.Diagnose.diagnose(ticker, { load: load, lagSessions: lagSessions,
        expectedSession: lage && lage.lastCompletedSession ? lage.lastCompletedSession.sessionDate : null,
        marketState: lage ? lage.marketState : null });
      out.textContent = "";
      out.appendChild(el("p", {}, [el("strong", { text: d.ticker + " " }), badge(d.status)]));
      out.appendChild(el("ol", { class: "st-steps" }, d.steps.map(function (s) {
        return el("li", {}, [badge(s.status), " ", el("strong", { text: s.label }), s.detail ? el("small", { text: s.detail }) : null]);
      })));
      await qualityReady;
      out.appendChild(el("h3", { text: "Datenqualität · gespeicherter Bericht" }));
      if (qualityReport) {
        var findings = Core.EquityQuality.forTicker(qualityReport.rules, d.ticker);
        out.appendChild(el("p", { text: "Stand: " + qualityReport.checkedAt.slice(0, 10) }));
        out.appendChild(el("ul", {}, findings.map(function (f) { return el("li", { text: f.rule + ": " + f.text }); })));
        if (!findings.length) out.appendChild(el("p", { text: "Keine Befunde in den prüfbaren Daten." }));
        if (qualityReport.missingEquityArtifacts?.length) out.appendChild(el("p", { text: "Prüfung unvollständig: Quelldaten fehlen." }));
      } else out.appendChild(el("p", { text: "Datenqualitätsbericht nicht verfügbar." }));
      if (d.likelyCause) out.appendChild(el("div", { class: "st-cause" }, [
        el("p", {}, [el("strong", { text: "Wahrscheinliche Ursache: " }), d.likelyCause]),
        d.suggestedRepair ? el("p", {}, [el("strong", { text: "Vorgeschlagene Reparatur: " }), d.suggestedRepair]) : null]));
    } catch (e) {
      out.textContent = "Diagnose nicht möglich: " + e.message;
    }
  }

  function fromHash() {
    var m = location.hash.match(/^#\/([A-Za-z0-9.\-\/]{1,24})$/);
    if (m) { document.getElementById("ticker").value = m[1].toUpperCase(); diagnose(m[1].toUpperCase()); }
  }
  document.getElementById("diag-form").addEventListener("submit", function (ev) {
    ev.preventDefault();
    var t = document.getElementById("ticker").value.trim().toUpperCase();
    if (!t) return;
    if (location.hash !== "#/" + t) location.hash = "#/" + t; else diagnose(t);
  });
  window.addEventListener("hashchange", fromHash);
  if (!Core.Health || !Core.Diagnose) {
    document.getElementById("overall").textContent = "Prüfmodule nicht geladen.";
    return;
  }
  qualityReady = quality();
  refreshSlo();
  health();
  fromHash();
})();
