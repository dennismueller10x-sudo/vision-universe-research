/* =========================================================================
   VISION UNIVERSE – aktie/fenster.js
   Ausführliche Fenster der Aktienseite (Owner 02.01.2027, „Ein Design für alles“): ein Tipp auf die Modulkachel
   zeigt oben die schnelle Antwort und darunter die Kapitel der Modulseite, mit Sprungleiste und aufklappbaren Zeilen.

   Keine eigene Rechnung und keine eigene Schwelle: Quant liest die Dienste der Modulseite (quant/api/product-services.js) und ihre
   Übersetzung (quant/app/view-model.js), Fundamental den Kennzahlen-Katalog (fundamental/engine/catalog.js) und die Checklisten
   (screener/engine/checklists.js). Skripte und Daten laden erst, wenn ein Fenster aufgeht. Fehlt etwas, entfällt das Kapitel;
   die kurze Fassung des Fensters (aktie/app.js#SHEETS) steht immer.

   API: VUAktieFenster.load(id, ctx) -> Promise<{sections:[{id,label,title,sub,html,late}]} | null>
        ctx {ticker, view, getJSON, script, moves, esc}; late: Promise<html|null> für Kapitel mit großen Vergleichsdaten.
        VUAktieFenster.html(sections) -> {nav, body}; reine Funktionen unter .model (Tests).
   ========================================================================= */
(function (root) {
  "use strict";
  function isNum(v) { return typeof v === "number" && isFinite(v); }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function de(v, d) { return v.toLocaleString("de-DE", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function dateDe(iso) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || "")); return m ? m[3] + "." + m[2] + "." + m[1] : ""; }
  function low(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : ""; }

  /* ------------------------------------------------------------- Bausteine */
  function bar(pct, lime) { return '<span class="akf-bar' + (lime ? " l" : "") + '"><i style="width:' + Math.max(1, Math.min(100, Math.round(pct))) + '%"></i></span>'; }
  function more(a, b, html, cls) { return '<details class="akf-d' + (cls ? " " + cls : "") + '"><summary><span class="akf-a">' + a + '</span><span class="akf-b">' + (b || "") + '</span></summary><div class="akf-in">' + html + "</div></details>"; }
  function row(a, b, small) { return '<div class="akf-r"><span>' + esc(a) + (small ? "<small>" + esc(small) + "</small>" : "") + "</span><b>" + esc(b) + "</b></div>"; }
  function check(ok, a, b) { return '<div class="akf-c"><i class="' + (ok === true ? "y" : ok === false ? "n" : "") + '" role="img" aria-label="' + (ok === true ? "erfüllt" : ok === false ? "nicht erfüllt" : "ohne Angabe") + '">' + (ok === true ? "✓" : ok === false ? "✕" : "–") + "</i><span>" + esc(a) + "</span><b>" + esc(b) + "</b></div>"; }
  function dots(met, of) { var s = ""; for (var i = 0; i < of; i++) s += '<i class="' + (i < met ? "y" : "") + '"></i>'; return '<span class="akf-dots" aria-hidden="true">' + s + "</span> " + met + "/" + of; }
  function note(t) { return t ? '<p class="akf-n">' + esc(t) + "</p>" : ""; }
  function tiles(list) { return '<div class="akf-g">' + list.map(function (x) { return '<div class="akf-t"><span>' + esc(x[0]) + "</span><b>" + esc(x[1]) + "</b><small>" + esc(x[2] || "") + "</small></div>"; }).join("") + "</div>"; }
  function table(head, rows, fit) { return '<div class="akf-tw' + (fit ? " fit" : "") + '" tabindex="0" role="group" aria-label="Tabelle, seitlich wischbar"><table><thead><tr>' + head.map(function (h) { return '<th scope="col">' + esc(h) + "</th>"; }).join("") + "</tr></thead><tbody>" + rows.map(function (r) { return "<tr>" + r.map(function (x, i) { return i ? "<td>" + esc(x) + "</td>" : '<th scope="row">' + esc(x) + "</th>"; }).join("") + "</tr>"; }).join("") + "</tbody></table></div>"; }
  /* Säulen mit Nulllinie: Verlustjahre hängen darunter. rows [{v, label}] */
  function columns(rows, h) {
    var v = rows.map(function (r) { return isNum(r.v) ? r.v : 0; }), mx = Math.max.apply(null, v.concat(0)), mn = Math.min.apply(null, v.concat(0)), span = mx - mn || 1, n = rows.length, w = 340, bw = w / n, zero = mx / span * h, step = Math.ceil(n / 6);
    return '<svg class="akf-cols" viewBox="0 0 ' + w + " " + (h + 18) + '" role="img" aria-label="' + esc(rows[0].label + " bis " + rows[n - 1].label) + '">' + rows.map(function (r, i) {
      var y = isNum(r.v) ? Math.abs(r.v) / span * h : 0, x = (i * bw + bw * .14).toFixed(1), last = i === n - 1;
      return (isNum(r.v) ? '<rect class="' + (last ? "is-last" : "") + '" x="' + x + '" y="' + (r.v < 0 ? zero : zero - y).toFixed(1) + '" width="' + (bw * .72).toFixed(1) + '" height="' + Math.max(2, y).toFixed(1) + '" rx="3"/>' : "") +
        ((n - 1 - i) % step === 0 ? '<text x="' + (i * bw + bw / 2).toFixed(1) + '" y="' + (h + 14) + '" text-anchor="middle">' + esc(r.label) + "</text>" : "");
    }).join("") + "</svg>";
  }
  function sec(id, label, title, sub, html, late) { return html || late ? { id: id, label: label, title: title, sub: sub || "", html: html || "", late: late || null } : null; }

  /* ---------------------------------------------------------------- Quant */
  var Q = "/quant/engines/", QUANT = ["/core/exchanges.js", Q + "hash.js", Q + "schema.js", Q + "catalog.js", Q + "query.js", Q + "rule-contract.js", Q + "display-policy.js", Q + "instrument-classification.js", Q + "company-master.js", Q + "instrument-directory.js",
    Q + "return-series.js", Q + "factor-evidence.js", Q + "change-engine.js", Q + "strategy-match.js", Q + "setup-engine.js", Q + "product-language.js", Q + "pattern-research.js", Q + "historical-cases.js", Q + "intelligence-brief.js", Q + "plain-verdict.js",
    "/quant/api/product-services.js", "/quant/app/view-model.js"];
  function scripts(list, script) { return Promise.all(list.map(script)).then(function (r) { return r.every(Boolean); }); }
  var qApi = null;
  function loadQuant(ctx) {
    var T = ctx.ticker;
    if (ctx.eu) return loadQuantEurope(ctx);
    return scripts(QUANT, ctx.script).then(function (ok) {
      if (!ok || !root.VUProductServices || !root.VUQuantViewModel) return null;
      if (!qApi) qApi = root.VUProductServices.create({ loadJSON: function (p) { return ctx.getJSON(p).then(function (j) { if (!j) throw new Error("SOURCE_MISSING"); return j; }); }, displayPolicy: root.VUDisplayPolicy, queryEngine: root.VUQuery });
      var none = function () { return null; };
      return Promise.all([qApi.getFactorEvidence(T).catch(none), qApi.getSetupObservation(T).catch(none), qApi.getPatternMatch(T).catch(none), qApi.getStrategyMatch(T).catch(none), qApi.getHistoricalCases(T).catch(none)]).then(function (r) {
        if (!r[0] || r[0].state !== "AVAILABLE") return null;
        var brief = null;
        try { brief = root.VUIntelligenceBrief.build({ stock: null, factors: r[0], setup: r[1], patterns: r[2], match: r[3], technical: null }); } catch (e) { brief = null; }
        return { sections: quantSections(root.VUQuantViewModel.stock({ ticker: T, factors: r[0], brief: brief, setup: r[1], patterns: r[2], match: r[3], cases: r[4] }), { VM: root.VUQuantViewModel, name: ctx.view.short, moves: ctx.moves, radar: ctx.radar, later: qApi.getFactorEvidenceScreening().then(function (s) { return similar(s, T, root.VUQuantViewModel); }) }) };
      });
    });
  }
  /* Europa: dieselben Quellen wie die Quant-Seite (quant/app/stock-europe-source.js); Setup, Stile und Historie führt Quant dort nicht. */
  function loadQuantEurope(ctx) {
    return scripts(QUANT.concat("/quant/app/stock-europe-source.js"), ctx.script).then(function (ok) {
      var EU = root.QXEuropeStock, VM = root.VUQuantViewModel; if (!ok || !EU || !VM) return null;
      return EU.stock(ctx.eu).then(function (x) {
        if (!x) return null;
        var brief = null;
        try { brief = root.VUIntelligenceBrief.build({ stock: null, factors: x.factors, setup: null, patterns: null, match: null, technical: null }); } catch (e) { brief = null; }
        var later = EU.load().then(function (all) { return similar({ state: "AVAILABLE", asOf: all.data.asOf, rows: all.data.rows.map(function (r) { var o = { ticker: r.ticker }; Object.keys(r.factors || {}).forEach(function (k) { o["quantV2.factorEvidence." + k] = r.factors[k].score; }); return o; }) }, ctx.ticker, VM); }).catch(function () { return null; });
        return { sections: quantSections(VM.stock({ ticker: ctx.ticker, factors: x.factors, brief: brief, setup: null, patterns: null, match: null, cases: null }), { VM: VM, name: ctx.view.short, moves: "", radar: ctx.radar, later: later, how: [x.regionNote ? x.regionNote + "." : "", x.assumption] }) };
      });
    });
  }
  function component(c) {
    if (c.state !== "AVAILABLE") return row(c.label, "–", c.missing || c.reason || "keine Angabe");
    return '<div class="akf-p"><div class="akf-l"><span>' + esc(c.label) + "</span><b>" + esc(c.value) + '</b></div><div class="akf-l">' + bar(c.score, false) + "<small>" + Math.round(c.score) + " von 100" + (c.weightText ? " · zählt " + esc(c.weightText) : "") + "</small></div></div>";
  }
  function factor(f) {
    if (f.state !== "AVAILABLE") return '<div class="akf-r"><span>' + esc(f.name) + "<small>" + esc(String(f.missingText || "").split(/\.\s/)[0].replace(/\.?$/, ".")) + "</small></span><b>–</b></div>";
    return more('<span class="akf-l"><span>' + esc(f.name) + "</span><b>" + Math.round(f.score) + "</b></span>" + bar(f.score, f.tone === "good"), "",
      "<p>" + esc((f.word ? "Stufe: " + f.word + ". " : "") + (f.rankText ? f.rankText.replace(/\.?$/, ".") : "")) + "</p>" + f.components.map(component).join("") + "<p>" + esc(f.measures || "") + "</p>", "akf-f");
  }
  var ARROW = { good: ["▲", "u"], bad: ["▼", "k"], neutral: ["●", ""] };
  function change(i) {
    var a = ARROW[i.tone] || ARROW.neutral;
    return more('<span class="akf-m"><i class="' + a[1] + '" aria-hidden="true">' + a[0] + "</i>" + esc(i.text) + "</span>", "", (i.to ? "<p><b>" + esc(i.to) + "</b></p>" : "") + (i.from ? "<p>Zum Vergleich: " + esc(i.from) + "</p>" : "") + (i.how ? "<p>" + esc(i.how) + "</p>" : ""));
  }
  function swatch(x, cls) { return '<div class="akf-s ' + cls + '"><b>' + esc(x.title) + (isNum(x.score) ? " (" + Math.round(x.score) + ")" : "") + "</b>" + esc(x.text || "") + (x.caveat ? "<br>" + esc(x.caveat) : "") + "</div>"; }
  function style(VM, p, conds) {
    var met = conds.filter(function (c) { return c.state === "MET"; }).length, tag = String(p.label || "").split(" · ")[0];
    return more(esc(VM.styleName(p.id, p.label)) + "<small>" + esc(tag) + "</small>", dots(met, conds.length), conds.map(function (c) { return check(c.state === "MET" ? true : c.state === "NOT_MET" ? false : null, c.label + ", " + c.demand.replace(/^verlangt /, ""), isNum(c.value) ? String(c.value) : "–"); }).join("") + (p.risk ? "<p>" + esc(p.risk) + "</p>" : ""));
  }
  function histogram(list) {
    var mx = Math.max.apply(null, list.map(function (x) { return x.count; }).concat(1));
    return '<div class="akf-h" role="img" aria-label="Verteilung der Fälle nach Veränderung in Prozent">' + list.map(function (x) {
      var p = function (v) { return (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(Math.round(v * 100)); }, up = x.from != null && x.from >= 0;
      return "<div><span>" + (x.count || "") + '</span><i class="' + (up ? "u" : "") + '" style="height:' + Math.round(x.count / mx * 64 + 2) + 'px"></i><small>' + (x.from == null ? "< " + p(x.to) : x.to == null ? "> " + p(x.from) : p(x.from)) + "</small></div>";
    }).join("") + "</div>";
  }
  var PROFILE = [["profitability", "Verdient"], ["growth", "Wächst"], ["quality", "Solide"], ["momentum", "Kurs"], ["value", "Preis"], ["risk", "Ruhig"]];
  /* Ähnliches Profil wie auf der Quant-Seite (page-stock.js#similarProfiles): kleinster Abstand über die sechs Eigenschaften,
     nur Aktien mit vollständigem Profil. */
  function similar(scr, T, VM) {
    if (!scr || scr.state !== "AVAILABLE") return null;
    var vals = function (r) { var v = VM.profileValues(r); return PROFILE.map(function (k) { return v[k[0]]; }); }, full = function (v) { return v.every(isNum); };
    var self = scr.rows.filter(function (r) { return r.ticker === T; })[0], me = self && vals(self); if (!me || !full(me)) return null;
    var near = scr.rows.filter(function (r) { return r.ticker !== T; }).map(function (r) { var v = vals(r); return full(v) ? { t: r.ticker, v: v, d: v.reduce(function (s, x, i) { return s + Math.pow(x - me[i], 2); }, 0) } : null; }).filter(Boolean).sort(function (a, b) { return a.d - b.d; }).slice(0, 5);
    return near.length ? table([""].concat(PROFILE.map(function (k) { return k[1]; })), [{ t: T, v: me }].concat(near).map(function (x) { return [x.t].concat(x.v.map(function (n) { return de(n); })); }), true).replace(/<th scope="row">([^<]+)<\/th>/g, function (m, t) { return t === T ? m : '<th scope="row"><a href="/aktie/#/' + encodeURIComponent(t) + '">' + t + "</a></th>"; }) + note("Stand " + dateDe(scr.asOf) + ".") : null;
  }
  function quantSections(vm, o) {
    var VM = o.VM, out = [], pc = vm.proCon, ch = vm.change, st = vm.strategy, se = vm.setup, same = (vm.replay.levels || []).filter(function (l) { return l.id === "SAME_STOCK"; })[0], wide = (vm.replay.levels || []).filter(function (l) { return l.id === "MARKET_WIDE"; })[0];
    var fs = VM.byProfile(vm.factors, "id").filter(function (f) { return f.state === "AVAILABLE" || f.missingText; }), scored = fs.filter(function (f) { return f.state === "AVAILABLE"; }).sort(function (a, b) { return b.score - a.score; }), rest = fs.filter(function (f) { return f.state !== "AVAILABLE"; });
    out.push(sec("profil", "Profil", "Das Profil", "Tippe auf eine Eigenschaft. Dann siehst du jede Kennzahl dahinter.", (o.radar ? '<div class="akf-mid">' + o.radar + "</div>" : "") + scored.concat(rest).map(factor).join("") +
      more("So wird gerechnet", "", "<p>Jede Kennzahl wird mit derselben Branche (70 %) und dem Gesamtmarkt (30 %) verglichen. 0 bis 100, höher heißt besser. Fehlende Werte werden nicht ersetzt. Der Quant Score ist der gewichtete Durchschnitt der Eigenschaften.</p>" + (o.how || []).filter(Boolean).map(function (t) { return "<p>" + esc(t) + "</p>"; }).join("") + '<p><a href="/quant/#/methodik">Formeln und Methodik</a></p>')));
    if (pc && (pc.pro.length || pc.con.length)) out.push(sec("plus", "Stärken", "Stärken und Schwächen", pc.pro.length + (pc.pro.length === 1 ? " Stärke, " : " Stärken, ") + pc.con.length + (pc.con.length === 1 ? " Schwäche, " : " Schwächen, ") + pc.middle.length + " im Mittelfeld",
      pc.pro.slice().sort(function (a, b) { return b.score - a.score; }).map(function (x) { return swatch(x, "l"); }).join("") + pc.con.map(function (x) { return swatch(x, "k"); }).join("") + (pc.middle.length ? note("Im Mittelfeld: " + pc.middle.map(function (x) { return x.title.split(":")[0] + " (" + Math.round(x.score) + ")"; }).join(", ") + ".") : "")));
    if (ch.state === "AVAILABLE" && ch.items.length) {
      var n = function (t) { return ch.items.filter(function (i) { return i.tone === t; }); }, up = n("good"), down = n("bad"), same0 = n("neutral");
      out.push(sec("neu", "Bewegt", "Was hat sich bewegt?", "Stand " + dateDe(ch.asOf), '<div class="akf-q"><div class="l"><b>' + up.length + "</b>besser</div><div class=\"k\"><b>" + down.length + "</b>schlechter</div><div><b>" + same0.length + "</b>gleich</div></div>" + up.concat(down).map(change).join("") +
        (same0.length ? more("Unverändert", String(same0.length), same0.map(function (i) { return row(i.label, i.to || "–"); }).join("")) : "") + (o.moves ? more("Stufen im Verlauf", "", o.moves) : "")));
    }
    if (st.state === "AVAILABLE") {
      var b = st.best, conds = b.met.concat(b.notMet, b.open);
      out.push(sec("stil", "Stile", "Anlagestile und Setup", "Wie viele Bedingungen eines Stils die Aktie heute erfüllt. Beschreibung, keine Empfehlung.", style(VM, b, conds) + st.others.map(function (p) { return style(VM, p, p.conditions); }).join("") +
        (se.state !== "UNAVAILABLE" ? more("Setup im Chart", esc(se.label), "<p>" + esc([se.where, se.next && se.next.text].filter(Boolean).join(" ")) + "</p>" + (se.next ? se.next.conditions.map(function (c) { return check(c.state === "MET" ? true : c.state === "NOT_MET" ? false : null, c.label + ", " + String(c.demand || "").replace(/^verlangt /, ""), String(c.value || "–").replace(/^aktuell /, "")); }).join("") : "")) : "")));
    }
    if (same && same.state === "AVAILABLE") {
      var hz = same.horizons.filter(function (h) { return h.sufficient; }), m6 = hz.filter(function (h) { return h.id === "m6"; })[0] || hz[hz.length - 1];
      out.push(sec("frueher", "Früher", "Ähnliche Lagen früher", same.text + " So stand der Kurs typischerweise danach.", '<div class="akf-q w">' + hz.map(function (h) { return "<div><b>" + esc(h.median) + "</b>" + esc(h.label) + "</div>"; }).join("") + "</div>" +
        (m6 ? "<p>Nach " + esc(m6.label.replace("Monate", "Monaten")) + " lagen " + esc(m6.positivePct) + " der Fälle höher. Zwischendurch fiel der Kurs typisch um " + esc(String(m6.drawdown).replace("−", "")) + ", im schlechtesten Fall um " + esc(String(m6.worstDrawdown).replace("−", "")) + "." + "</p>" + (m6.distribution ? "<p><b>Die " + m6.completed + " Fälle nach " + esc(m6.label.replace("Monate", "Monaten")) + ", in %</b></p>" + histogram(m6.distribution) : "") : "") +
        '<p class="akf-n">Rückrechnung, keine Prognose. Wenige Fälle, sie überlappen sich.</p>' +
        (wide && wide.state === "AVAILABLE" ? more("Ähnliche Lagen im ganzen Markt", "", [wide.text, wide.upside, wide.downside, wide.sample].filter(Boolean).map(function (t) { return "<p>" + esc(t) + "</p>"; }).join("") + '<p class="akf-n">Rückrechnung, keine Prognose.</p>') : "")));
    }
    if (vm.returns && vm.returns.state === "AVAILABLE" && vm.returns.rows.length) out.push(sec("rendite", "Kurs", "Kurs und Dividende", "Der Kurs allein und mit wieder angelegten Dividenden", table(["Zeitraum", "Kurs", "Mit Dividenden"], vm.returns.rows.map(function (r) { return [r.label, r.price || "–", r.investor || "–"]; })) + note("Vergangenheit, keine Prognose.")));
    if (o.later) out.push(sec("aehnlich", "Ähnliche", "Ähnliche Aktien", "Aktien, deren sechs Eigenschaften am nächsten liegen. Werte 0 bis 100.", "", o.later));
    return out.filter(Boolean);
  }

  /* ---------------------------------------------------------- Fundamental */
  var FUND = ["/quant/engines/fx/currency-registry.js", "/quant/engines/fx/money-format.js", "/fundamental/engine/model.js", "/fundamental/engine/catalog.js", "/screener/engine/checklists.js"];
  var STRIP = [["market_cap", "Börsenwert"], ["revenue", "Umsatz"], ["pe", "KGV"], ["net_margin", "Nettomarge"], ["free_cash_flow", "Free Cashflow"], ["roic", "Kapitalrendite"]];
  var TRACKS = [["revenue", "Umsatz"], ["net_income", "Gewinn"], ["free_cash_flow", "Cashflow"], ["eps_diluted", "Je Aktie"]];
  var FX = ["fx-provider-registry", "fx-rates", "fx-freshness", "currency-registry", "currency-class", "currency-engine", "money-format", "currency-preference", "currency-contract", "bootstrap"].map(function (f) { return "/quant/engines/fx/" + f + ".js"; });
  /* Europa: dieselbe Rechnung wie die Fundamental-Seite (core/europe-fundamentals.js, Beträge in Euro zu EZB-Kursen). Kurs = letzter
     Schluss der Jahresreihe in Euro. Branchenvergleiche mit US-Firmen gibt es dort nicht. */
  function loadFundamentalEurope(ctx) {
    var id = ctx.eu, dir = "/discover/data/europe/";
    return Promise.all([scripts(FX.concat(FUND.slice(2), "/discover/engines/unternehmen.js", "/core/europe-fundamentals.js", "/core/europe-plausibility.js"), ctx.script), ctx.getJSON(dir + "fundamentals/" + encodeURIComponent(id) + ".json"), ctx.getJSON(dir + "series/" + encodeURIComponent(id) + ".json"), ctx.getJSON(dir + "fundamentals/index.json")]).then(function (r) {
      var C = root.VUFundamental && root.VUFundamental.Catalog, EF = root.VUCore && root.VUCore.EuropeFundamentals, EP = root.VUCore && root.VUCore.EuropePlausibility, B = root.VUFx && root.VUFx.Bootstrap, p = r[1], se = r[2];
      var en = (r[3] && r[3].entries || []).filter(function (e) { return e && e.securityId === id; })[0];
      if (!r[0] || !C || !EF || !B || !p || !p.fundamentals || !en || !en.available) return null;
      return B.boot({}).then(function () {
        var rc = EF.reportingCurrency(p), pts = se && Array.isArray(se.points) ? se.points.slice(-2) : [];
        return Promise.all([!pts.length ? null : se.currency === "EUR" ? { available: true, points: pts } : B.regionSeries(pts, se.quoteUnit || se.currency, "EUROPE"), rc && rc !== "EUR" ? B.ensureCurrency(rc).catch(function () { return null; }) : null]).then(function (q) {
          var l = q[0] && q[0].available && q[0].points ? q[0].points[q[0].points.length - 1] : null, quote = l && isNum(l[1]) ? { price: l[1], date: l[0] } : null;
          var eur = EF.toEur(p, EF.converter(root.VUFx.layer)), made = EF.discoverRaw(p, eur.projection, EF.valuation(p, eur.projection, quote), quote, ctx.ticker), book = C.fromDiscover(made.raw);
          if (!book) return null;
          book.source = "europe";
          var hint = (rc && rc !== "EUR" ? "Beträge in Euro, umgerechnet aus " + rc + " mit Kursen der EZB. Wachstumsraten enthalten den Wechselkurs." : "Beträge in Euro, wie berichtet.") + (quote ? " Bewertung zum Schlusskurs vom " + dateDe(quote.date) + "." : "");
          return { sections: fundamentalSections({ C: C, CK: null, t: ctx.ticker, name: ctx.view.short, raw: made.raw, book: book, urow: made.urow, hint: (EP ? EP.notes(p) : []).concat(hint).join(" ") }, Promise.resolve({ U: null, peers: null })) };
        });
      });
    });
  }
  function loadFundamental(ctx) {
    var T = ctx.ticker;
    if (ctx.eu) return loadFundamentalEurope(ctx);
    return Promise.all([scripts(FUND, ctx.script), ctx.getJSON("/discover/data/stocks/US_REAL/" + encodeURIComponent(T) + ".json")]).then(function (r) {
      var C = root.VUFundamental && root.VUFundamental.Catalog, raw = r[1], ID = root.VUCore && root.VUCore.Identity;
      if (!r[0] || !C || !raw || !ID) return null;
      return ctx.getGz(C.historyPath(T, ID.shardKey)).then(function (sh) {
        var is = sh && sh.schema === "vu-fundamental-history-shard-1.0.0" && sh.issuers && sh.issuers[T], book = is && C.fromHistory(is, raw) || C.fromDiscover(raw);
        if (!book) return null;
        var long = C.longSeriesPath(raw.series && raw.series.long && raw.series.long.path);
        /* Vergleichsdaten (rund 0,5 MB): Checklisten, Bewertung und Branche zeichnen, sobald sie da sind. */
        var U = Promise.all([ctx.getJSON(C.UNIVERSE_SLIM_PATH).then(function (u) { return C.universe(u) || ctx.getJSON(C.UNIVERSE_PATH).then(C.universe); }), ctx.getJSON(C.PEERS_PATH), long ? ctx.getJSON(long) : null]).then(function (x) {
          if (x[2] && !book.valuation) C.attachValuation(book, x[2]);
          return { U: x[0], peers: x[1] };
        }).catch(function () { return { U: null, peers: null }; });
        return { sections: fundamentalSections({ C: C, CK: root.VUChecklists, t: T, name: ctx.view.short, raw: raw, book: book }, U) };
      });
    });
  }
  function fundamentalSections(x, later) {
    var C = x.C, b = x.book, cu = b.currency || "USD", snap = C.snapshot(x.raw, x.urow || null), D = C.BY_ID, out = [];
    var has = function (id) { return !!D[id]; }, cur = function (id, s) { return C.current(b, D[id], { snap: s || snap }); }, f = function (id, v) { return C.fmt(D[id], v, cu); };
    var basis = function (c) { return c.note || (c.basis === "TTM" ? "12 Monate" : c.basis === "MARKET" ? "zum Schlusskurs" : c.label || ""); };
    var years = function (id) { return C.seriesOf(b, D[id], "annual").filter(function (r) { return isNum(r.v); }); };
    /* Zeilen „Kennzahl, Wert, Bezug“; ohne Wert entfällt die Zeile. */
    var list = function (ids, s) { return ids.filter(has).map(function (id) { var c = cur(id, s); return isNum(c.v) ? row(D[id].label.replace(/ \(.*\)$/, ""), f(id, c.v), [basis(c), c.change ? C.changeText(D[id], c.change, cu) + " zum Vorjahr" : ""].filter(Boolean).join(" · ")) : ""; }).join(""); };
    var tab = function (ids, n) {
      var ys = {}; ids.filter(has).forEach(function (id) { years(id).forEach(function (r) { ys[r.fy] = 1; }); });
      var ks = Object.keys(ys).map(Number).sort(function (a, z) { return z - a; }).slice(0, n || 5);
      var rows = ids.filter(has).map(function (id) { var m = {}; years(id).forEach(function (r) { m[r.fy] = r.v; }); return [D[id].label.replace(/ \(.*\)$/, "")].concat(ks.map(function (k) { return isNum(m[k]) ? f(id, m[k]) : "–"; })); }).filter(function (r) { return r.slice(1).some(function (v) { return v !== "–"; }); });
      return rows.length && ks.length > 1 ? table([""].concat(ks.map(function (k) { return "GJ " + k; })), rows) : "";
    };
    out.push(sec("zahlen", "Zahlen", "Die wichtigsten Zahlen", "", tiles(STRIP.map(function (s) { var c = cur(s[0]); return [s[1], isNum(c.v) ? f(s[0], c.v) : "–", !isNum(c.v) ? C.reason(c.reason) : s[0] === "pe" && isNum(snap.peMedian) ? "Markt " + C.fmt({ kind: "multiple" }, snap.peMedian) : basis(c)]; })) + (x.hint ? note(x.hint) : "")));
    var tr = TRACKS.map(function (t) { return { id: t[0], label: t[1], rows: years(t[0]).slice(-12) }; }).filter(function (t) { return t.rows.length > 1; });
    if (tr.length) out.push(sec("verlauf", "Verlauf", tr[0].rows.length + " Jahre im Bild", "Geschäftsjahre " + tr[0].rows[0].fy + " bis " + tr[0].rows[tr[0].rows.length - 1].fy, '<div class="akf-tabs" role="group" aria-label="Kennzahl">' + tr.map(function (t, i) { return '<button type="button" data-akf-tab="' + t.id + '" aria-pressed="' + (i === 0) + '">' + t.label + "</button>"; }).join("") + "</div>" +
      tr.map(function (t, i) {
        var l = t.rows[t.rows.length - 1], p = t.rows[t.rows.length - 2], g = p && p.fy === l.fy - 1 && p.v > 0 ? (l.v / p.v - 1) * 100 : null;
        return '<div data-akf-pane="' + t.id + '"' + (i ? " hidden" : "") + '><div class="akf-big"><b>' + esc(f(t.id, l.v)) + "</b><span>GJ " + l.fy + (isNum(g) && t.id !== "eps_diluted" ? " · " + (g < 0 ? "−" : "+") + de(Math.abs(g), 1) + " % zum Vorjahr" : "") + "</span></div>" + columns(t.rows.map(function (r) { return { v: r.v, label: "’" + String(r.fy).slice(2) }; }), 130) + "</div>";
      }).join("") + more("Gewinn- und Verlustrechnung", "", tab(["revenue", "gross_profit", "operating_income", "net_income", "eps_diluted", "research_and_development"], 5)) + more("Margen und Renditen", "", tab(["gross_margin", "operating_margin", "net_margin", "fcf_margin", "roe", "roic"], 5))));
    out.push(sec("check", "Checklisten", "Checklisten", "Welche Bedingungen erfüllt sind. Sagt nichts über den künftigen Kurs.", "", later.then(function (L) {
      var r = L.U && L.U.get(x.t); if (!r || !x.CK) return null;
      var ev = x.CK.CHECKLISTS.map(function (l) { return x.CK.evaluate(l, function (k) { return r[k]; }); });
      return '<div class="akf-q">' + ev.map(function (e) { return '<div class="' + (e.all ? "l" : "") + '"><b>' + e.met + "/" + e.of + "</b>" + esc(e.name) + "</div>"; }).join("") + "</div>" + ev.map(function (e, i) { return more(esc(e.name), e.met + " von " + e.of, e.rows.map(function (q) { return check(q.pass, q.item.label, x.CK.formatValue(q.item, q.value)); }).join("") + '<p><a href="' + esc(x.CK.screenerHref(x.CK.CHECKLISTS[i], "USA")) + '">Alle Aktien mit diesen Punkten im Screener</a></p>'); }).join("");
    })));
    out.push(sec("wert", "Bewertung", "Wie ist sie bewertet?", "Zum Schlusskurs und zu den zuletzt gemeldeten Zahlen", "", later.then(function (L) {
      var s = C.snapshot(x.raw, x.urow || (L.U ? L.U.get(x.t) : null)), g = L.U && C.peerGroup(L.U, x.t, "industry", 6), pe = g && C.position(g.members.filter(function (m) { return m.pe > 0; }), "pe", g.self.pe);
      var cmp = [[x.name, s.pe, true], ["Markt", s.peMedian], ["Branche", pe && pe.count >= 5 ? pe.median : null]].filter(function (c) { return isNum(c[1]) && c[1] > 0; }), mx = Math.max.apply(null, cmp.map(function (c) { return c[1]; }).concat(1));
      return (isNum(s.pe) ? cmp.map(function (c) { return '<div class="akf-p"><div class="akf-l"><span>' + esc(c[0]) + "</span><b>KGV " + C.fmt({ kind: "multiple" }, c[1]) + "</b></div>" + bar(c[1] / mx * 100, c[2]) + "</div>"; }).join("") : note("KGV: " + C.reason(s.reasons && s.reasons.pe) + ".")) +
        more("Alle Kennzahlen zum Schlusskurs", "", list(["market_cap", "enterprise_value", "ps", "pb", "ev_sales", "ev_ebitda", "peg", "fcf_yield"], s)) +
        (function (t) { return t ? more("Nach jedem Jahresbericht", "", t + note("Kurs nach Veröffentlichung des Jahresberichts.")) : ""; })(b.valuation && b.valuation.state === "AVAILABLE" ? tab(["pe", "ps", "pb", "ev_ebitda", "fcf_yield", "market_cap"], 6) : "");
    })));
    var bil = ["equity_ratio", "net_debt"].filter(has).map(function (id) { var c = cur(id); return isNum(c.v) ? [id === "net_debt" ? (c.v < 0 ? "Nettokasse" : "Nettoschulden") : "Eigenkapitalquote", f(id, Math.abs(c.v)), basis(c)] : null; }).filter(Boolean);
    var bt = tab(["total_assets", "stockholders_equity", "total_debt", "cash_and_equivalents", "goodwill"], 5), bs = list(["current_ratio", "interest_coverage", "debt_to_equity", "net_debt_ebitda", "altman_z"]);
    if (bil.length || bt) out.push(sec("bilanz", "Bilanz", "Bilanz und Schulden", "", (bil.length ? tiles(bil) : "") + (bt ? more("Fünf Jahre im Vergleich", "", bt) : "") + (bs ? more("Sicherheit", "", bs) : "")));
    var cf = tab(["operating_cash_flow", "capital_expenditures", "free_cash_flow", "share_repurchases", "dividends_paid"], 5);
    if (cf) out.push(sec("cash", "Cashflow", "Woher das Geld kommt und wohin es geht", "", cf));
    out.push(sec("branche", "Branche", "In der Branche", "", "", later.then(function (L) {
      var g = L.U && C.defaultGroup(L.U, x.t, 6, L.peers); if (!g || g.members.length < 3) return null;
      var ps = g.peers.filter(function (p) { return isNum(p.revenue) && p.revenue > 0; }).sort(function (a, z) { return z.revenue - a.revenue; }), mx = ps.length ? ps[0].revenue : 1;
      var med = [["grossMargin", "gross_margin"], ["opMargin", "operating_margin"], ["netMargin", "net_margin"], ["roic", "roic"], ["evEbitda", "ev_ebitda"], ["fcfYield", "fcf_yield"]].map(function (k) { var p = C.position(g.members, k[0], g.self[k[0]]); return p && isNum(g.self[k[0]]) && p.count >= 5 ? row(D[k[1]].label.replace(/ \(.*\)$/, ""), C.fmt(D[k[1]], g.self[k[0]], "USD"), "Median der Gruppe " + C.fmt(D[k[1]], p.median, "USD") + (C.positionText(p) ? " · " + C.positionText(p) : "")) : ""; }).join("");
      return (ps.length > 1 ? "<p>Umsatz der letzten 12 Monate, die größten der Gruppe nach Börsenwert</p>" + ps.map(function (p) { return '<div class="akf-p"><div class="akf-l"><span>' + (p.s === x.t ? esc(x.name) : '<a href="/aktie/#/' + encodeURIComponent(p.s) + '">' + esc(short(p.n || p.s)) + "</a>") + "</span><b>" + C.fmt(D.revenue, p.revenue, "USD") + "</b></div>" + bar(p.revenue / mx * 100, p.s === x.t) + "</div>"; }).join("") : "") + (med ? more("Weitere Vergleiche", "", med) : "") + note("Gruppe: " + g.members.length + " Firmen, " + (g.by === "peers" ? "engste Branche" : "Branche") + ".");
    })));
    var dv = list(["dividend_yield", "dividends_per_share", "payout_ratio", "dividend_growth", "dividend_streak"]);
    /* Ist nur die Rendite offen, weil die jüngste Zahlung noch fehlt, steht der Grund in der Zeile statt eines leeren Kapitels. */
    var late = !isNum(snap.dividendYield) && snap.reasons && snap.reasons.dividendYield === "DIVIDEND_PERIOD_STALE";
    if (dv && (isNum(snap.dividendYield) || late)) out.push(sec("dividende", "Dividende", "Dividende", "", (late ? row("Dividendenrendite", "–", C.reason("DIVIDEND_PERIOD_STALE")) : "") + dv));
    return out.filter(Boolean);
  }
  function short(n) { var M = root.VUStockSheet && root.VUStockSheet.model; return M && M.shortName ? M.shortName(n) : n; }

  /* ---------------------------------------------------------- Supertrader */
  var EVW = { SETUP: "Wartet", ENTRY_READY: "Plan fertig", ACTIVE: "Regel nimmt auf", ACTIVE_AGAIN: "Warnzeichen vorbei", WARNING: "Warnzeichen laut Methode", CLOSED: "Regel gibt ab", INVALIDATED: "Muster zerfallen" };
  /* Protokoll wie auf der Supertrader-Seite (st-redesign.js#eventsOf, #tradeRes): jeder Zustandswechsel mit Kurs; ACTIVE nach einem
     Warnzeichen ist die Rückkehr, keine neue Aufnahme. Ergebnis nur beim letzten CLOSED. */
  function stEvents(doc, ST) {
    var ev = {}, all = [];
    Object.keys(doc && doc.strategies || {}).forEach(function (id) { var x = doc.strategies[id]; [].concat(x.open || [], x.closed || [], x.invalidated || [], x.retired || []).forEach(function (s) { all.push([id, s]); }); });
    all.forEach(function (e) {
      var tr = e[1].transitions || [], entered = false, inn = e[1].entry && e[1].entry.price;
      tr.forEach(function (t, i) {
        if (t.state === "INVALIDATED" && t.ruleId === "LC-VERSION-RETIRED") return;
        var st = t.state === "TRIGGERED" ? "ACTIVE" : t.state === "EXIT" ? "CLOSED" : t.state;
        if (t.state === "ACTIVE") { if (entered) st = "ACTIVE_AGAIN"; entered = true; }
        var k = t.date + "|" + st, m = ST ? ST.name(e[0], e[0]) : e[0], x = ev[k] || (ev[k] = { date: t.date, st: st, methods: [], price: null, res: [], inn: null });
        if (x.methods.indexOf(m) < 0) x.methods.push(m);
        if (isNum(t.price)) x.price = t.price;
        if (t.state === "CLOSED" && i === tr.length - 1 && isNum(inn) && inn > 0) { var out = e[1].exit && isNum(e[1].exit.price) ? e[1].exit.price : t.price; if (isNum(out)) { x.res.push(out / inn - 1); x.inn = inn; } }
      });
    });
    var ord = Object.keys(EVW);
    return { list: Object.keys(ev).map(function (k) { return ev[k]; }).sort(function (a, b) { return b.date.localeCompare(a.date) || ord.indexOf(b.st) - ord.indexOf(a.st); }), open: all.filter(function (e) { return ["ACTIVE", "WARNING", "TRIGGERED"].indexOf(e[1].state) >= 0; }) };
  }
  function pct(v, d) { return (v > 0 ? "+" : v < 0 ? "−" : "") + de(Math.abs(v * 100), d == null ? 1 : d) + " %"; }
  function events(list) {
    return list.map(function (x) {
      return '<div class="akf-ev"><div class="akf-r"><span>' + esc(dateDe(x.date).slice(0, 6) + " · " + (EVW[x.st] || x.st)) + "<small>" + esc(x.methods.join(" und ") + (isNum(x.price) ? " · " + de(x.price, 2) + " $" : "") + (x.res.length === 1 ? " · Aufnahme " + de(x.inn, 2) + " $" : "")) + "</small></span><b>" + x.res.map(function (r) { return pct(r, 2); }).join("<br>") + "</b></div></div>";
    }).join("");
  }
  function loadSupertrader(ctx) {
    return Promise.all([ctx.getJSON("/supertrader/data/stock/" + encodeURIComponent(ctx.ticker) + ".json"), root.STNames ? true : ctx.script("/supertrader/assets/st-names.js")]).then(function (r) {
      return root.STNames ? { sections: supertraderSections(ctx.view.modules.supertrader, r[0], root.STNames) } : null;
    });
  }
  function supertraderSections(m, doc, ST) {
    var hit = {}; m.entries.forEach(function (e) { hit[e.id] = e; });
    var all = ST.all().slice().sort(function (a, b) { return (hit[b.id] ? 1 : 0) - (hit[a.id] ? 1 : 0); }), out = [];
    out.push(sec("methoden", "Methoden", "Alle " + all.length + " Methoden", "Tippe auf eine Methode. Dann siehst du, wonach sie sucht.", all.map(function (x) {
      var e = hit[x.id], think = ST.think(x.id);
      return more(esc(x.name) + "<small>" + esc(x.style) + "</small>", e ? '<i class="akf-ok">erkannt</i>' : "nein", "<p>" + esc(x.plain) + " Nach " + esc(x.author) + ".</p>" +
        (e ? (e.stageText ? row("Stand im Ablauf", e.stageText) : "") + row("Regeln erfüllt", String(e.met.length)) + (e.notMet.length ? row("Nicht erfüllt", String(e.notMet.length)) : "") + (e.pending.length ? row("Noch offen", String(e.pending.length)) : "") : "") +
        (think ? think.map(function (t, i) { return row((i + 1) + ". " + t[0], "", t[1]); }).join("") : "") + '<p><a href="' + esc(ST.href(x.id)) + '">Zur Methode</a></p>');
    }).join("") + note("Regel-Ergebnis, keine Prognose." + (m.asOf ? " Schlusskurse vom " + dateDe(m.asOf) + "." : ""))));
    if (!doc) return out;
    var ev = stEvents(doc, ST), names = ev.open.map(function (e) { return ST.name(e[0], e[0]); });
    out.push(sec("depot", "Musterdepot", "Im Musterdepot?", "", "<p>" + (names.length ? "Gerade dabei, nach der Regel von: " + esc(names.join(", ")) + "." : "Kein Musterdepot hält die Aktie gerade.") + "</p>" + note("Ein Musterdepot ist ein Rechenmodell. Es zeigt, was die Regel getan hätte, nicht was du tun solltest.")));
    if (ev.list.length) out.push(sec("protokoll", "Protokoll", "Protokoll", "Was die Regeln zuletzt getan haben", events(ev.list.slice(0, 5)) + (ev.list.length > 5 ? more("Ältere Einträge", String(ev.list.length - 5), events(ev.list.slice(5))) : "") + note("Regel-Ergebnis, keine Prognose.")));
    return out;
  }

  /* ----------------------------------------------------------- Hedgefonds */
  var HF = "/hedgefonds/data/";
  function hfShard(cusip) { var s = 0; for (var i = 0; i < cusip.length; i++) s += cusip.charCodeAt(i); return s % 32; }
  function usd(v) { var a = Math.abs(v), s = v < 0 ? "−" : ""; return s + (a >= 1e9 ? de(a / 1e9, 1) + " Mrd. $" : a >= 1e6 ? de(a / 1e6, a >= 1e8 ? 0 : 1) + " Mio. $" : de(a / 1e3, 0) + " Tsd. $"); }
  function quarter(p) { var m = /^(\d{4})-(\d{2})/.exec(String(p || "")); return m ? "Q" + Math.ceil(+m[2] / 3) + " " + m[1] : ""; }
  function loadHedgefonds(ctx) {
    var T = ctx.ticker, ID = root.VUCore && root.VUCore.Identity;
    return ctx.getJSON(HF + "stocks/index.json").then(function (x) {
      var r = (x && x.rows || []).filter(function (q) { return q[1] === T; })[0]; if (!r) return null;
      return Promise.all([ctx.getJSON(HF + "stocks/" + hfShard(r[0]) + ".json"), ctx.getJSON(HF + "hedgefonds.json"), ID ? ctx.getGz("/quant/data/product/ownership-signals-v1/current/" + ID.shardKey(T) + ".json.gz") : null]).then(function (q) {
        var a = q[0] && q[0][r[0]]; if (!a || !q[1]) return null;
        return { sections: hedgefondsSections(a, q[1], q[2] && q[2].issuers && q[2].issuers[T], ctx.getJSON(HF + "universe.json"), q[2] && q[2].asOf) };
      });
    });
  }
  function fund(f) { return f.manager || String(f.name || "").replace(/,?\s+(Inc|LLC|LLP|L\.?P|LP|Ltd|Limited|Corp)\.?$/i, ""); }
  function hfMove(h) { return h.st === "new" ? "neu" : h.st === "sold" ? "verkauft" : isNum(h.d) ? pct(h.d / 100) : "gleich"; }
  function hfRow(h, f, extra) { return '<div class="akf-hf"><div class="akf-r"><span>' + esc(fund(f)) + "<small>" + esc([f.manager ? f.name : f.city || f.style, extra || de(h.w, 1) + " % des Depots"].filter(Boolean).join(" · ")) + "</small></span><b>" + esc(usd(h.v)) + "<small>" + esc(hfMove(h)) + "</small></b></div></div>"; }
  function hedgefondsSections(a, d, own, later, ownAsOf) {
    var by = {}, out = []; (d.funds || []).forEach(function (f) { by[f.slug] = f; });
    var stars = a.holders.filter(function (h) { return by[h.s] && by[h.s].category === "Investoren"; }).sort(function (x, y) { return y.v - x.v; });
    if (stars.length) out.push(sec("stars", "Stars", "Star-Investoren", stars.length + " halten die Aktie, sortiert nach Wert der Position", stars.slice(0, 6).map(function (h) { return hfRow(h, by[h.s]); }).join("") + (stars.length > 6 ? more("Alle weiteren", String(stars.length - 6), stars.slice(6).map(function (h) { return hfRow(h, by[h.s]); }).join("")) : "") + note("Rechts unter dem Wert: Veränderung der Stückzahl zum Vorquartal.")));
    out.push(sec("fonds", "Alle Fonds", "Alle Hedgefonds", "Stand der Depots: " + dateDe(d.latestPeriod), "", later.then(function (u) {
      if (!u) return null;
      (u.funds || []).forEach(function (f) { by[f.slug] = f; });
      var known = function (h) { return by[h.s]; }, hs = a.holders.filter(known).sort(function (x, y) { return y.v - x.v; }), fresh = hs.filter(function (h) { return h.st === "new"; }), sold = (a.sellers || []).filter(known), part = function (l, x) { return l.slice(0, 30).map(function (h) { return hfRow(h, by[h.s], x); }).join("") + (l.length > 30 ? note("Die 30 größten von " + l.length + ".") : ""); };
      return tiles([["Halten", de(hs.length), "von " + de(d.hedgefondsCount || 0) + " erfassten Fonds"], ["Aufgestockt", de(hs.filter(function (h) { return h.st === "new" || h.st === "added"; }).length), "davon " + fresh.length + " neu"], ["Verkleinert", de(hs.filter(function (h) { return h.st === "reduced"; }).length), "halten weiter"], ["Ganz raus", de(sold.length), "Position verkauft"]]) +
        more("Größte Positionen", "", part(hs)) + (fresh.length ? more("Neu eingestiegen", String(fresh.length), part(fresh)) : "") + (sold.length ? more("Komplett ausgestiegen", String(sold.length), part(sold, "Wert im Vorquartal")) : "");
    })));
    var i = own && own.insider, n = own && own.institutions;
    if (i) {
      var b = i.ib90 || 0, s = i.is90 || 0;
      out.push(sec("insider", "Insider", "Insider", "Vorstand und Aufsichtsrat, letzte 90 Tage", '<div class="akf-q w"><div class="l"><b>' + b + '</b>Käufer</div><div class="k"><b>' + s + "</b>Verkäufer</div>" + (isNum(i.nbv90) && i.nbv90 ? "<div><b>" + esc(usd(i.nbv90)) + "</b>Käufe minus Verkäufe</div>" : "") + "</div>" +
        ((i.topBuyers || []).length ? i.topBuyers.map(function (x) { return row(x.name, usd(x.valueUsd), "gemeldet " + dateDe(x.lastFiled)); }).join("") : "") + note((i.complete === false ? "Die jüngsten Wochen sind noch nicht vollständig erfasst. " : "") + "Pflichtmeldungen (Form 4)" + (ownAsOf ? ", Stand " + dateDe(ownAsOf) : "") + ".")));
    }
    if (n) out.push(sec("melder", "Alle Melder", "Alle großen Anleger", "Auch Banken, Versicherer und ETF-Anbieter, " + quarter(n.period), row("Halter", de(n.fh), "Vorquartal " + de(n.fhp)) + row("Neu eingestiegen", de(n.fnew)) + row("Ausgestiegen", de(n.fexit)) + row("Aufgestockt", de(n.finc)) + row("Verkleinert", de(n.fdec)) + (n.previousHoldersLow ? note("Im Vorquartal waren wenige Melder erfasst; der Vergleich ist eingeschränkt.") : "")));
    return out.filter(Boolean);
  }

  /* ------------------------------------------------------------ Technical */
  var TQ = Q + "technical/", TECH = [Q + "hash.js", TQ + "feature-store.js", TQ + "pivot-engine.js", TQ + "elliott/patterns.js", TQ + "elliott/elliott-v2.js", TQ + "canonical-bars.js", TQ + "ti/context.js", TQ + "ti/chart-patterns.js", TQ + "ti/levels.js", TQ + "ti/dow-trend.js", TQ + "indicators.js", TQ + "formations.js", TQ + "candlesticks.js", TQ + "timeframe.js", TQ + "multi-timeframe.js",
    "/core/listing-staleness.js", TQ + "ema-cluster.js", "/technical/engine/chart-explain.js", "/core/query-engine.js", TQ + "price-jumps.js", TQ + "technical-query.js", TQ + "query-text.js", "/technical/engine/templates.js", "/technical/engine/model.js"];
  /* Dieselbe Rechnung wie die Chartseite (technical/app.js#viewChart): Formationen, Zonen, Befunde und „Chart erklären“. */
  /* Europa: derselbe Weg wie die Technical-Seite (technical/engine/europe.js: geprüfte Reihe in Euro, dieselben Engines wie bei US-Aktien). */
  var TECH_EU = ["/quant/engines/hash.js", "/core/europe-exchange-calendar.js", "/quant/engines/return-series.js", "/core/europe-price-adjustment.js", "/core/europe-analysis-input.js", "/quant/engines/technical/feature-store.js", "/quant/engines/technical/elliott/patterns.js", "/quant/engines/technical/elliott/elliott-v2.js"];
  var TECH_RUN = ["engine-common", "market-structure", "trend-engine", "momentum-engine", "relative-strength-engine", "volatility-engine", "volume-engine", "support-resistance", "fibonacci", "scenario-engine", "trade-setup", "confluence", "technical-score", "annotations", "technical-analysis", "product-materialization"].map(function (f) { return "/quant/engines/technical/" + f + ".js"; });
  function loadTechnicalEurope(ctx) {
    return scripts(FX.concat(TECH_EU, TECH, TECH_RUN, "/technical/engine/europe.js").filter(function (s, i, l) { return l.indexOf(s) === i; }), ctx.script).then(function (ok) {
      var VT = root.VUTechnical, EAI = root.VUCore && root.VUCore.EuropeAnalysisInput, B = root.VUFx && root.VUFx.Bootstrap; if (!ok || !VT || !VT.Europe || !EAI) return null;
      return VT.Europe.create({ fetch: function (u) { return root.fetch(u, { credentials: "same-origin" }); }, EAI: EAI, dateDe: dateDe, entry: function (id) { return { s: id, n: ctx.view.name, d: ctx.ticker, a: id.slice(id.lastIndexOf("_") + 1) }; },
        fx: B ? function (pts, q) { return B.regionSeries(pts, q, "EUROPE"); } : null }).load(ctx.eu).then(function (l) { return l && l.state === "READY" ? technicalView(VT.Europe.instrument(l, VT), null, { t: ctx.ticker, ex: l.entry.a, cur: "EUR", source: "marketstack", rev: "europe-" + l.input.to, closeOnly: !!l.input.closeOnly }) : null; });
    });
  }
  function loadTechnical(ctx) {
    var T = ctx.ticker, ID = root.VUCore && root.VUCore.Identity;
    if (ctx.eu) return loadTechnicalEurope(ctx);
    return Promise.all([scripts(TECH, ctx.script), ctx.getGz("/quant/data/product/technical-signals-v1/by-ticker/" + encodeURIComponent(T) + ".json.gz"), ID ? ctx.getJSON("/technical/data/stock/" + ID.shardKey(T) + ".json") : null]).then(function (r) {
      var VT = root.VUTechnical, M = root.VUTechnicalModel, inst = r[1] && r[1].instruments && r[1].instruments[T], sum = r[2] && r[2].stocks && r[2].stocks[T];
      if (!r[0] || !VT || !M || !inst || !inst.bars || sum && sum.frozenSince) return null;
      return technicalView(inst, sum, { t: T, ex: "US", cur: "USD", source: "tiingo", rev: "technical-signals-v1" });
    });
  }
  function technicalView(inst, sum, o) {
    var VT = root.VUTechnical, M = root.VUTechnicalModel;
    var b = inst.bars, bundle = inst.bundle || {}, F = bundle.featuresAtCutoff || {}, S = { dates: b.timestamps, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume };
    var series = VT.CanonicalBars.fromRows(b.timestamps.map(function (d, i) { return { date: d, open: b.open[i], high: b.high[i], low: b.low[i], close: b.close[i], volume: b.volume[i] }; }), { instrumentId: o.t, exchange: o.ex, currency: o.cur, timeframe: "1D", priceSeriesType: "SPLIT_ADJUSTED", source: o.source, sourceRevision: o.rev, meta: o.closeOnly ? { closeOnly: true } : undefined });
    var prep = VT.TIContext.prepare(series), t = series.length - 1, an = VT.Formations.analyzeAt(prep, t), c = VT.TIContext.at(prep, t), lv = VT.TILevels.supportResistance(c), c200 = (bundle.chartSeries || {}).sma200 || [], ema = null;
    M.useCurrency(o.cur);
    try { ema = VT.EmaCluster.calculate({ asOf: String(S.dates[t]).slice(0, 10), bars: S.dates.map(function (d, i) { return { date: String(d).slice(0, 10), close: S.close[i], high: S.high[i], low: S.low[i] }; }) }); } catch (e) { ema = null; }
    var act = (an.formations || []).filter(function (f) { return f.state !== "INVALIDATED"; }).sort(function (x, y) { return String(y.detectedAt).localeCompare(String(x.detectedAt)); })[0];
    var guide = VT.ChartExplain.explain({ close: S.close[t], sma200: F.sma200, sma200Past: t >= 21 ? c200[t - 21] : null, stage: VT.TIDowTrend.weinsteinStage(c), ema: VT.ChartExplain.emaSummary(ema), rsRank: sum && isNum(sum.rsRank) ? sum.rsRank : null,
      support: lv.nearestSupport || null, resistance: lv.nearestResistance || null, fib: VT.ChartExplain.fibSwing(c, VT.TILevels), rsi: F.rsi14, formation: act ? { name: M.plain(act.name), sentence: null, direction: act.direction === "BULLISH" ? 1 : act.direction === "BEARISH" ? -1 : 0, confirmed: act.state === "CONFIRMED" } : null });
    /* Der Verlauf rechnet ein Jahr nach: erst nach dem ersten Bild. */
    var hist = new Promise(function (done) { setTimeout(function () { try { done(VT.Formations.history(prep, Math.max(0, series.length - 252), t)); } catch (e) { done([]); } }, 250); });
    var z = function (x) { return x ? { lo: x.zoneLow, hi: x.zoneHigh } : null; };
    return { zones: { support: z(lv.nearestSupport), resistance: z(lv.nearestResistance) }, sections: technicalSections({ M: M, unit: o.cur === "EUR" ? " €" : " $", close: S.close[t], asOf: S.dates[t], F: F, lv: lv, guide: guide, findings: M.findings(an, F, S.close[t]).filter(function (f) { return !(f.formation && f.formation.state === "INVALIDATED"); }), hist: hist }) };
  }
  function technicalSections(x) {
    var M = x.M, out = [], R = x.lv.nearestResistance, U = x.lv.nearestSupport, zone = function (z) { var d = z.zoneHigh < 20 ? 2 : 0, a = de(z.zoneLow, d), b = de(z.zoneHigh, d); return (a === b ? a : a + "–" + b) + (x.unit || " $"); };
    var mark = function (d) { return ARROW[d > 0 ? "good" : d < 0 ? "bad" : "neutral"]; };
    out.push(sec("erklaert", "Erklärt", "Der Chart, Schritt für Schritt", x.guide.steps.length + " Schritte, ohne Vorwissen", x.guide.steps.map(function (s) { return more(esc(s.n + ". " + s.title), "", "<p>" + esc(s.text) + "</p>" + (s.meaning ? "<p>" + esc(s.meaning) + "</p>" : "")); }).join("") + note(x.guide.note)));
    out.push(sec("zonen", "Zonen", "Wo der Kurs zuletzt drehte", "Kurs " + M.price(x.close) + ", Stand " + dateDe(x.asOf), tiles([R ? ["Widerstand", zone(R), pct(R.center / x.close - 1) + " · " + R.touches + "-mal gestoppt"] : ["Widerstand", "–", "keiner über dem Kurs"], U ? ["Unterstützung", zone(U), pct(U.center / x.close - 1) + " · " + U.touches + "-mal gehalten"] : ["Unterstützung", "–", "keine unter dem Kurs"]])));
    if (x.findings.length) out.push(sec("befunde", "Befunde", "Was die Regeln heute finden", "", x.findings.map(function (f) {
      var d = f.formation ? f.formation.direction === "BULLISH" ? 1 : f.formation.direction === "BEARISH" ? -1 : 0 : f.tone === "positive" && f.id !== "volume" ? 1 : f.tone === "negative" ? -1 : 0, a = mark(d), q = f.formation && f.formation.rules;
      return more('<span class="akf-m"><i class="' + a[1] + '" aria-hidden="true">' + a[0] + "</i>" + esc(f.title) + "</span>", "", "<p>" + esc(f.text) + "</p>" + (q ? "<p><b>Erkannt, wenn:</b> " + esc(q.detect) + "</p><p><b>Bestätigt, wenn:</b> " + esc(q.confirm) + "</p><p><b>Ungültig, wenn:</b> " + esc(q.invalidate) + "</p>" : ""));
    }).join("") + note("Beschreibung nach festen Regeln, keine Prognose.")));
    var st = { CONFIRMED: "heute aktiv", DETECTED: "heute aktiv", INVALIDATED: "heute ungültig" };
    out.push(sec("jahr", "12 Monate", "Die letzten 12 Monate", "Jeder Befund an dem Tag, an dem er erkennbar war", "", x.hist.then(function (h) {
      var l = h.slice().reverse(), r = function (e) { return row(M.plain(e.name), st[e.stateNow] || "nicht mehr aktiv", dateDe(e.detectedAt)); };
      return l.length ? l.slice(0, 5).map(r).join("") + (l.length > 5 ? more("Ältere Befunde", String(l.length - 5), l.slice(5).map(r).join("")) : "") : null;
    })));
    return out.filter(Boolean);
  }

  /* -------------------------------------------------------------- Elliott */
  var WAVE = { "1": "Der erste Schub einer neuen Bewegung. Er wird oft noch nicht als Richtungswechsel erkannt.", "2": "Der Rücklauf nach Welle 1. Er darf nie unter den Startpunkt von Welle 1 fallen.", "3": "Meist der kräftigste Abschnitt eines Trends, schnell und breit getragen.", "4": "Eine Verschnaufpause im Trend. Sie darf das Kursgebiet von Welle 1 nicht betreten.", "5": "Der letzte Schub des Musters, häufig mit nachlassender Kraft.",
    A: "Die erste Gegenbewegung einer Korrektur.", B: "Eine Zwischenerholung innerhalb der Korrektur, oft trügerisch.", C: "Die abschließende Welle einer Korrektur, häufig ähnlich lang wie A.", D: "Vierter Abschnitt eines Dreiecks; die Schwankungen werden enger.", E: "Letzter Abschnitt eines Dreiecks, danach folgt meist ein Ausbruch.", W: "Erster Teil einer doppelten Korrektur.", X: "Verbindungswelle zwischen zwei Korrekturen.", Y: "Zweiter Teil einer doppelten Korrektur." };
  var EW_GRADE = { A: "sehr klare Struktur", B: "klare Struktur", C: "mittlere Klarheit", D: "unruhiger Chart, Neuzählung wahrscheinlich" }, EW_RISK = { LOW: "gering", MEDIUM: "mittel", HIGH: "hoch" };
  var EW_KIND = { FLAT: "Eine Korrektur in drei Teilen", ZIGZAG: "Eine Korrektur in drei Teilen", DOUBLE_ZIGZAG: "Eine zusammengesetzte Korrektur", TRIPLE_ZIGZAG: "Eine zusammengesetzte Korrektur", WXY: "Eine zusammengesetzte Korrektur", TRIANGLE: "Ein Dreieck in fünf Teilen", IMPULSE: "Ein Impuls in fünf Wellen", ENDING_DIAGONAL: "Eine Diagonale in fünf Wellen", LEADING_DIAGONAL: "Eine Diagonale in fünf Wellen" };
  var EW_TREND = { UPTREND_ADVANCING: "Der Aufwärtstrend läuft.", CORRECTION_IN_UPTREND: "Im Aufwärtstrend läuft ein Rücksetzer.", RALLY_IN_DOWNTREND: "Im Abwärtstrend läuft eine Erholung.", DOWNTREND_ADVANCING: "Der Abwärtstrend läuft.", NO_CLEAR_TREND: "Einen klaren Trend gibt es nicht.", SIDEWAYS_RANGE: "Der Kurs läuft seitwärts." };
  var EW_CASE = { PULLBACK: "Rücksetzer in eine Unterstützungszone", CONTINUATION: "Trendfortsetzung", BREAKOUT_RETEST: "Ausbruch mit Rücktest", RANGE: "Seitwärtsspanne", DEEPER_CORRECTION: "Tiefere Korrektur", EXTENDED_MOVE: "Ausgedehnte Bewegung" };
  var EW_OUT = { TARGET1: "Zone erreicht", INVALIDATED: "ungültig", TIMEOUT: "ohne Ergebnis", NO_ENTRY: "Zone nicht erreicht" };
  /* Klarheit A–D wie das Elliott-Bild (quant/app/page-chartbild.js#ewGrade; AK-22 hält beide gleich). */
  function ewGrade(E) {
    var ap = E && E.applicability, lv = ap && !ap.abstain ? ap.level : "LOW", cl = E && E.clarityLevel;
    return lv === "HIGH" && cl === "HIGH" ? "A" : lv === "HIGH" || (lv === "MODERATE" && cl === "HIGH") ? "B" : lv === "MODERATE" ? "C" : "D";
  }
  function loadElliott(ctx) {
    var T = ctx.ticker, ID = root.VUCore && root.VUCore.Identity; if (!ID) return Promise.resolve(null);
    return Promise.all([ctx.getGz("/quant/data/technical-intelligence/v3/" + (ctx.eu ? "europe/" + encodeURIComponent(ctx.eu) : "shards/" + ID.shardKey(T)) + ".json.gz"), root.VUElliottPlan ? true : ctx.script("/elliott/engine/plan.js"), root.VUElliottHome ? true : ctx.script("/elliott/engine/home-model.js")]).then(function (r) {
      var a = r[0] && r[0].instruments && r[0].instruments[ctx.eu || T];
      return root.VUElliottPlan && root.VUElliottHome ? elliottView(a, root.VUElliottPlan, root.VUElliottHome, ctx.view) : null;
    });
  }
  /* Nur lesbare, aktuelle Kursreihen mit einer Lesart; sonst bleibt die kurze Fassung stehen. */
  function elliottView(a, Plan, Home, v) {
    var E = a && a.pro && a.pro.elliott, c = E && E.primary; if (!c || a.withheld || a.dataQuality && a.dataQuality.stalePriceBars) return null;
    var out = [], plan = Plan.planOf(a) || {}, g = ewGrade(E), week = a.timeframe === "1W", unit = a.europe ? " €" : " $", usd2 = function (x) { return de(x, 2) + unit; }, tr = a.pro.elliottTransparency || {}, rl = tr.relabeling;
    var title = function (x) { return Home.patternDe(x.pattern) + (x.complete ? " abgeschlossen" : ", Welle " + (x.currentWave && x.currentWave.label || "–")); };
    var limit = function (i) { return (i.direction === "below" ? "unter " : "über ") + usd2(i.price); };
    var say = (EW_KIND[c.pattern] || EW_KIND.FLAT) + (c.complete ? " ist abgeschlossen." : " läuft, gerade Welle " + String(c.currentWave && c.currentWave.label || "–").replace(/^nach /, "") + ".") + " " + (EW_TREND[a.outlook && a.outlook.structure] || "");
    var kurz = '<p class="k-md k-sec k-mt12">' + esc(g === "D" ? "Bei " + v.short + " lassen sich gerade keine Wellen sauber zählen. Die beste Lesart bisher: " + title(c) + "." : say) + '</p><p class="k-sm k-b7 k-mt8">Klarheit ' + g + ": " + esc(EW_GRADE[g]) + ".</p>";
    out.push(sec("lesart", "Lesart", "Die Lesart", (week ? "Wochenchart" : "Tageschart") + ", Stand " + dateDe(a.asOf), (plan.overtaken ? "<p><b>Zählung überholt.</b> Der Kurs ist über alle Zonen dieser Zählung hinausgelaufen. Eine Neuzählung steht an.</p>" : "") + row("Struktur", "", say) +
      row("Richtung laut Zählung", plan.dir === "UP" ? "▲ nach oben" : plan.dir === "DOWN" ? "▼ nach unten" : "offen", c.complete ? "Nach dem Ende des Musters" : "Laufende Welle") +
      row("Grenze", plan.invalidation ? limit(plan.invalidation) : "keine feste", plan.invalidation ? "Schließt " + (week ? "die Woche" : "der Tag") + " dort, gilt die Zählung nicht mehr." : "Für diese Zählung nennt die Methode keine Ungültig-Marke.") +
      row("Klarheit", g, EW_GRADE[g] + (rl && EW_RISK[rl.risk] ? ". Gefahr einer Neuzählung: " + EW_RISK[rl.risk] : "")) + note("Experimentelles Strukturmodell, keine Prognose.")));
    var td = a.elliottTopDown;
    if (td && td.status === "OK" && td.primary && (td.path || []).length && +td.close > 0) {
      var w0 = td.primary.waves && td.primary.waves[0], inv = td.primary.inv;
      out.push(sec("gross", "Großes Bild", "Das große Bild", w0 ? "Zählung von oben seit " + String(w0.ft).slice(0, 4) : "", row("Gerade läuft", "Welle " + td.primary.cur, WAVE[td.primary.cur] || "") + td.path.map(function (s, i) {
        var t = (s.tiers || []).filter(function (z) { return !z.done; })[0] || (s.tiers || []).slice(-1)[0]; if (!t) return "";
        var d = t.hi < 100 ? 2 : 0; return row((s.dir === "UP" ? "▲ " : "▼ ") + "Welle " + s.disp, de(t.lo, d) + "–" + de(t.hi, d) + unit, (i ? "danach " : "") + (s.dir === "UP" ? "nach oben" : "nach unten") + (i ? "" : zoneGap(s.dir, t, +td.close)));
      }).join("") + (inv && inv.p > 0 ? row("Ungültig", (inv.d === "below" ? "unter " : "über ") + usd2(inv.p), inv.text) : "") + note("Zonen laut Methode, ohne Zeitangabe und ohne Wahrscheinlichkeit. Keine Empfehlung.")));
    }
    var waves = a.overlays && a.overlays.waves && a.overlays.waves.primary || [];
    if (waves.length) out.push(sec("wellen", "Wellen", "Die Wellen einzeln", "Tippe auf eine Welle für die Erklärung", waves.map(function (w) { return more("Welle " + esc(w.label) + "<small>bis " + esc(dateDe(w.time)) + (w.status === "DEVELOPING" ? ", im Aufbau" : "") + "</small>", esc(usd2(w.price)), "<p>" + esc(WAVE[String(w.label).replace(/^.*·/, "").charAt(0).toUpperCase()] || "") + "</p>"); }).join("")));
    var alts = (E.alternatives || []).slice(0, 3);
    if (alts.length) out.push(sec("andere", "Andere Lesarten", "Andere Lesarten", "Der Chart lässt oft mehrere Zählungen zu", alts.map(function (x) { return row(title(x), "", x.invalidation ? "ungültig bei Schluss " + limit(x.invalidation) : "ohne feste Ungültig-Marke"); }).join("") + note("Die Hauptlesart ist die derzeit bevorzugte Deutung, nicht „die richtige Zählung“.")));
    /* Nur echte Wechsel der Lesart; dieselbe Zählung auf anderer Ebene ist für den Leser keiner. */
    var turns = (rl && rl.history || []).filter(function (h) { return EWN(h.to, Home) !== EWN(h.from, Home); }).reverse();
    if (turns.length) out.push(sec("wechsel", "Wechsel", "Wann die Zählung wechselte", "", turns.map(function (h) { return more(esc(dateDe(h.d)) + "<small>" + esc(EWN(h.to, Home)) + "</small>", "", "<p>Vorher: " + esc(EWN(h.from, Home)) + ".</p><p>Grund: " + esc(String(h.why || "").replace(/ \(≥ 1 ATR\)/, "").replace(/\bFlat\b/g, "Flache Korrektur").replace(/Zigzag/g, "Zickzack").replace("Ending Diagonal", "Enddiagonale").replace("Leading Diagonal", "Startdiagonale")) + "</p>"); }).join("")));
    var ev = a.explain && a.explain.evidence, b = a.evidenceBadge || {}, hist = a.history || [], hr = function (h) { return row(EW_CASE[h.template] || "Andere Lage", EW_OUT[h.outcome] || "noch offen", dateDe(h.date) + (isNum(h.barsToT1) ? ", nach " + h.barsToT1 + (week ? " Wochen" : " Tagen") : "")); };
    out.push(sec("historie", "Früher", "Ähnliche Lagen früher", "Rückrechnung, keine Prognose", (b.text ? "<p>" + esc(b.text) + "</p>" : "") + (ev && ev.status === "OK" && isNum(ev.hitRate) && isNum(ev.baseline) && (b.level === "NOT_ESTABLISHED" || b.level === "EXPERIMENTAL") ? tiles([["Zone erreicht", de(ev.hitRate * 100) + " %", "vor der Ungültig-Marke"], ["Zufall", de(ev.baseline * 100) + " %", "gleiche Abstände"]]) + note(de(ev.n) + " ähnliche Lagen in " + (week ? "Wochencharts" : "Tagescharts") + ". Nur heute gelistete Aktien, das kann das Ergebnis schönen.") : "") + (hist.length ? more("Frühere Fälle bei " + esc(v.short), String(hist.length), hist.map(hr).join("")) : "")));
    return { kurz: kurz, sections: out.filter(Boolean) };
  }
  /* Abstand zur Zone nur, solange sie in Laufrichtung vor dem Kurs liegt; sonst steht der Kurs darin oder ist darüber hinaus. */
  function zoneGap(dir, t, close) {
    var near = dir === "UP" ? t.lo : t.hi, far = dir === "UP" ? t.hi : t.lo, s = dir === "UP" ? 1 : -1;
    return (near - close) * s > 0 ? ", " + pct(near / close - 1, 0) + " bis zur Zone" : (far - close) * s >= 0 ? ", Kurs steht in der Zone" : ", Zone schon durchlaufen";
  }
  /* „Ending Diagonal · abgeschlossen“ aus dem Verlauf in den deutschen Namen der Startseite. */
  function EWN(s, Home) { var m = /^(.*?) · (.*)$/.exec(String(s || "")), K = { "Ending Diagonal": "ENDING_DIAGONAL", "Leading Diagonal": "LEADING_DIAGONAL", Flat: "FLAT", Zigzag: "ZIGZAG", "Doppelte Korrektur (W-X-Y)": "WXY", "Doppel-Zigzag": "DOUBLE_ZIGZAG", "Dreifach-Zigzag": "TRIPLE_ZIGZAG", Impuls: "IMPULSE", Impulse: "IMPULSE", Triangle: "TRIANGLE", Dreieck: "TRIANGLE" }; return m ? (K[m[1]] ? Home.patternDe(K[m[1]]) : m[1]) + (/^abgeschlossen/.test(m[2]) ? " abgeschlossen" : ", Welle " + m[2].replace(/^Welle /, "")) : String(s || "keine Zählung"); }

  /* -------------------------------------------------------------- Ausgabe */
  function html(sections) {
    return { nav: '<nav class="akf-nav" aria-label="Kapitel">' + [{ id: "oben", label: "Überblick" }].concat(sections).map(function (s, i) { return '<button type="button" data-akf-to="' + s.id + '"' + (i ? "" : ' aria-current="true"') + ">" + esc(s.label) + "</button>"; }).join("") + "</nav>",
      body: sections.map(function (s) { return '<section class="akf-sec" data-akf-sec="' + s.id + '"><h3>' + esc(s.title) + "</h3>" + (s.sub ? '<p class="akf-sub">' + esc(s.sub) + "</p>" : "") + '<div data-akf-body="' + s.id + '">' + (s.html || '<div class="akf-wait" aria-busy="true"></div>') + "</div></section>"; }).join("") };
  }
  /* Füllt das offene Fenster: Sprungleiste, Kapitel, spätere Kapitel; ohne Daten bleibt ein spätes Kapitel samt Knopf weg. */
  function mount(box, sections) {
    var h = html(sections), nav = box.querySelector("[data-akf-nav]"), body = box.querySelector("[data-akf]"), scroller = box.closest(".vu-sheet-ui") || box;
    if (!nav || !body) return;
    nav.innerHTML = h.nav; body.innerHTML = h.body;
    var bar0 = nav.firstChild, mark = function (id) { Array.prototype.forEach.call(bar0.children, function (b) { var on = b.getAttribute("data-akf-to") === id; if (on !== (b.getAttribute("aria-current") === "true")) { if (on) { b.setAttribute("aria-current", "true"); bar0.scrollLeft = b.offsetLeft - 90; } else b.removeAttribute("aria-current"); } }); };
    var secs = function () { return Array.prototype.slice.call(body.querySelectorAll("[data-akf-sec]")); };
    sections.forEach(function (s) {
      if (!s.late) return;
      s.late.catch(function () { return null; }).then(function (t) {
        var el = body.querySelector('[data-akf-sec="' + s.id + '"]'), b = bar0.querySelector('[data-akf-to="' + s.id + '"]');
        if (!el) return;
        if (t) el.querySelector("[data-akf-body]").innerHTML = t; else { el.remove(); if (b) b.remove(); }
      });
    });
    nav.addEventListener("click", function (e) {
      var b = e.target.closest("[data-akf-to]"); if (!b) return;
      var id = b.getAttribute("data-akf-to"), el = body.querySelector('[data-akf-sec="' + id + '"]');
      var y = el ? el.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - nav.offsetHeight - (parseFloat(root.getComputedStyle(nav).top) || 0) - 6 : 0;
      scroller.scrollTo({ top: y, behavior: root.matchMedia && root.matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
    });
    body.addEventListener("click", function (e) {
      var b = e.target.closest("[data-akf-tab]"); if (!b) return;
      var s = b.closest("[data-akf-sec]"), id = b.getAttribute("data-akf-tab");
      Array.prototype.forEach.call(s.querySelectorAll("[data-akf-tab]"), function (x) { x.setAttribute("aria-pressed", String(x === b)); });
      Array.prototype.forEach.call(s.querySelectorAll("[data-akf-pane]"), function (x) { x.hidden = x.getAttribute("data-akf-pane") !== id; });
    });
    scroller.addEventListener("scroll", function () {
      if (!nav.isConnected) return;
      var top = nav.getBoundingClientRect().bottom + 40, id = "oben", all = secs();
      all.forEach(function (x) { if (x.getBoundingClientRect().top <= top) id = x.getAttribute("data-akf-sec"); });
      if (all.length && scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 4) id = all[all.length - 1].getAttribute("data-akf-sec");
      mark(id);
    }, { passive: true });
  }
  var LOAD = { quant: loadQuant, fundamental: loadFundamental, supertrader: loadSupertrader, hedgefonds: loadHedgefonds, technical: loadTechnical, elliott: loadElliott };
  function load(id, ctx) { var f = LOAD[id]; return f ? Promise.all([f(ctx), root.VULang && root.VULang.need ? root.VULang.need(id) : null]).then(function (x) { var r = x[0]; return r && r.sections.length ? r : null; }).catch(function () { return null; }) : Promise.resolve(null); }

  var api = Object.freeze({ load: load, mount: mount, html: html, has: function (id) { return !!LOAD[id]; }, model: Object.freeze({ quantSections: quantSections, fundamentalSections: fundamentalSections, columns: columns, supertraderSections: supertraderSections, stEvents: stEvents, hedgefondsSections: hedgefondsSections, technicalSections: technicalSections, elliottView: elliottView, zoneGap: zoneGap, ewGrade: ewGrade, QUANT: QUANT, FUND: FUND, TECH: TECH }) });
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  root.VUAktieFenster = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
