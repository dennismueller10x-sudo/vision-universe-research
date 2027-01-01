(async function () {
  const app = document.querySelector('#app');
  const view = document.body.dataset.view || 'home';
  const params = new URLSearchParams(location.search);
  const selected = params.get('symbol') || 'NVDA';
  const rangeDays = [5, 22, 252, 756, 1260].includes(Number(params.get('days'))) ? Number(params.get('days')) : 756;
  const side = params.get('side') === 'short' ? 'short' : 'long';
  const get = (path) => fetch('/dashboard/' + path, { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(path); return r.json(); });
  const esc = (v) => String(v == null ? '—' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d = 1) => v == null || !Number.isFinite(Number(v)) ? '—' : Number(v).toLocaleString('de-DE', { minimumFractionDigits: d, maximumFractionDigits: d });
  const norm = (v) => esc(String(v == null ? '—' : v).replace(/percent/gi, '%').replace(/ratio/gi, 'x'));
  const fmtMoney = (v) => { const n = Number(v); if (v == null || !Number.isFinite(n)) return '—'; const abs = Math.abs(n); if (abs >= 1e12) return fmt(n / 1e12, 2) + ' Bio. USD'; if (abs >= 1e9) return fmt(n / 1e9, 2) + ' Mrd. USD'; if (abs >= 1e6) return fmt(n / 1e6, 1) + ' Mio. USD'; return fmt(n, 2) + ' USD'; };
  const fmtRatio = (v) => v == null || !Number.isFinite(Number(v)) ? '—' : fmt(v, 2) + ' x';
  const fmtPct = (v) => v == null || !Number.isFinite(Number(v)) ? '—' : fmt(v, 1) + ' %';
  const fmtChange = (v) => v == null || !Number.isFinite(Number(v)) ? '' : (v >= 0 ? '+' : '') + fmt(v, 2) + ' %';
  const pick = (tdValue, legacyValue, formatter) => (tdValue != null && Number.isFinite(Number(tdValue))) ? formatter(tdValue) : (legacyValue != null ? norm(legacyValue) : '—');
  const scoreClass = (v) => v < 50 ? 'score-red' : v < 70 ? 'score-yellow' : v < 80 ? 'score-lightgreen' : 'score-darkgreen';
  const picker = (stocks, symbol, target, id) => `<section class="picker"><input class="search" id="${id}" placeholder="Aktie oder Symbol suchen"><div class="stock-buttons">${stocks.map((s) => `<a class="stock-button ${s.symbol === symbol ? 'selected' : ''}" data-search="${esc((s.symbol + ' ' + s.name).toLowerCase())}" href="/dashboard/${target}/?symbol=${s.symbol}${target === 'charting' ? '&days=' + rangeDays + '&side=' + side : ''}"><b>${s.symbol}</b><span>${esc(s.name)}</span></a>`).join('')}</div></section>`;
  const bindSearch = (id) => { const input = document.getElementById(id); if (input) input.oninput = () => document.querySelectorAll('.stock-button,.watch-card').forEach((el) => { el.hidden = !el.dataset.search.includes(input.value.toLowerCase()); }); };

  /* ---------------------------------------------------------------- VU3
     Das Dashboard ist eine dokumentierte Altwelt (dashboard/ARCHITECTURE.md).
     Es bleibt erreichbar, ordnet sich aber in das Gesamtsystem ein: gleiche
     Bausteine (assets/site-navigation.css), Aktienlinks fuehren in die
     Produktwelten (Discover-Aktienseite mit Navigator), Charts in das
     Chartbild der Plattform (/elliott/). Nichts wird neu berechnet. */
  const SC = window.VUCore && window.VUCore.StockContext;
  const ctxOf = (t) => { try { return SC ? SC.fromUs(t) : null; } catch (e) { return null; } };
  const productHref = (t, product) => { const c = ctxOf(t); try { if (c) return SC.href(c, product); } catch (e) { /* unbekannt */ } return product === 'technik' ? '/elliott/#/' + encodeURIComponent(t) : '/discover/#/s/US_REAL/' + encodeURIComponent(t); };
  /* App-Konzept 2 (Owner 16.11.2026): ein Tipp auf eine Aktie öffnet die Vorschau des Rahmens (data-vu-stock), „Ganz öffnen“ /aktie/#/<T>. */
  const stockHref = (t) => /^[A-Z0-9][A-Z0-9-]{0,11}$/.test(String(t || '')) ? '/aktie/#/' + encodeURIComponent(t) : productHref(t, 'discover');
  const stockAttrs = (t, n) => /^[A-Z0-9][A-Z0-9-]{0,11}$/.test(String(t || '')) ? ` data-vu-stock="${esc(t)}" data-vu-stock-name="${esc(n || t)}"` : '';
  const chartHref = (t) => productHref(t, 'technik');
  const dateDe = (iso) => { if (!iso) return '—'; const d = String(iso).slice(0, 10).split('-'); return d.length === 3 ? d[2] + '.' + d[1] + '.' + d[0] : esc(iso); };
  const icon = (id) => `<span class="vu-product-icon vu-product-icon--card" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="/assets/product-icons.svg#${id}"></use></svg></span>`;
  const WORLDS = [
    ['discover', 'Discover', 'Aktien entdecken, Kurs, Kennzahlen', '/discover/#/'],
    ['quant', 'Quant', 'Faktor-Scores und Ranglisten', '/quant/'],
    ['screener', 'Screener', 'Eigene Filter auf Kennzahlen', '/screener/'],
    ['technical', 'Technik & Elliott', 'Chartbild und Wellen', '/elliott/'],
    ['fundamental', 'Fundamental', 'Bilanz und Umsatz aus Meldedaten', '/fundamental/#/'],
    ['supertrader', 'Supertrader', 'Regelbasierte Strategien', '/supertrader/'],
    ['hedgefonds', 'Hedgefonds', 'Was große Investoren halten', '/hedgefonds/'],
    ['vorsorge', 'Vorsorge', 'Rente, ETFs und Förderung', '/vorsorge/#/']
  ];
  const worldsHtml = () => `<div class="db-worlds">${WORLDS.map((w) => `<a class="db-world" href="${w[3]}">${icon(w[0])}<span><b>${w[1]}</b><small>${w[2]}</small></span></a>`).join('')}</div>`;
  /* Dashboard-Score (Beta): fester Wert aus dashboard/data/fundamental_scores.json (Feld fundamental_score_beta),
     von Hand gepflegt, ohne Erzeuger-Skript; Teilwerte quality/growth/value/risk; Stand je Aktie data_as_of. */
  const scoreExplain = (asOf) => `<details class="vu-more db-score-more"><summary>Was ist der Dashboard-Score (Beta)?</summary><div class="vu-more-body"><p>Ein Beta-Wert aus dem älteren Research-Dashboard für einen festen Kreis von Aktien. Er liegt als fester Wert vor (Stand ${dateDe(asOf)}) und wird nicht laufend neu berechnet. Dazu gehören die Teilwerte Qualität, Wachstum, Bewertung und Risiko; beim Risiko bedeutet ein höherer Wert mehr Risiko. Die Gewichtung der Teilwerte zum Gesamtwert ist nicht dokumentiert.</p><p>Er ist <b>kein Gesamturteil von Vision Universe</b> und nicht der Quant-Score. Aktuelle, laufend berechnete Bewertungen findest du in <a href="/quant/">Quant</a> und <a href="/fundamental/#/">Fundamental</a>. Keine Anlageberatung.</p></div></details>`;
  const dm = (rows, asOf) => `<details class="vu-dm"><summary>Daten & Methodik${asOf ? ` <small>Stand ${dateDe(asOf)}</small>` : ''}</summary><dl>${rows.map((r) => `<dt>${r[0]}</dt><dd>${r[1]}</dd>`).join('')}<dt>Hinweis</dt><dd>Das Dashboard ist ein älterer Bereich mit festem Aktienkreis. Keine Anlageberatung.</dd></dl></details>`;

  if (view === 'home') {
    app.innerHTML = `<section class="db-hero"><p class="vu-eyebrow">Dashboard · älterer Bereich</p><h1 class="db-title">Research-Dashboard</h1><p class="vu-lead">Fester Aktienkreis mit Profilen und einem Beta-Score. Laufende Analysen findest du in den Produktwelten.</p></section>` +
      `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Produktwelten</h2></div>${worldsHtml()}</section>` +
      `<section class="vu-sec" id="dbStocks"><div class="vu-sec-head"><h2 class="vu-sec-title">Aktien im Dashboard</h2><a class="vu-sec-link" href="/dashboard/watchlist/">Watchlist →</a></div><p class="vu-empty">Aktien werden geladen …</p></section>` +
      `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Im Dashboard</h2></div><ul class="db-links"><li><a href="/dashboard/research/"><b>Research</b><small>Profil, Kennzahlen und Dashboard-Score (Beta) je Aktie</small></a></li><li><a href="/dashboard/watchlist/"><b>Watchlist</b><small>Der Aktienkreis nach Dashboard-Score (Beta)</small></a></li><li><a href="/dashboard/discover/"><b>Entdecken</b><small>Aktie suchen</small></a></li><li><a href="/news/"><b>News</b><small>Meldungen auf der Vision-Universe-Startseite</small></a></li></ul></section>` +
      dm([['Daten', 'Profile und Scores: Dashboard-Datensätze (dashboard/data). Kursreihen werden im Dashboard nicht veröffentlicht; Charts zeigt das <a href="/elliott/">Chartbild</a> der Plattform.']]);
    get('config/universe.json').then((u) => {
      const list = u.stocks.filter((s) => s.active);
      document.getElementById('dbStocks').innerHTML = `<div class="vu-sec-head"><h2 class="vu-sec-title">Aktien im Dashboard</h2><a class="vu-sec-link" href="/dashboard/watchlist/">Watchlist →</a></div><ul class="db-stocks">${list.map((x) => `<li><a href="${stockHref(x.symbol)}"${stockAttrs(x.symbol)}><b>${esc(x.symbol)}</b><span>${esc(x.name)}</span></a></li>`).join('')}</ul><p class="db-note">Jede Aktie öffnet die Discover-Aktienseite mit allen Produktwelten.</p>`;
    }).catch(() => { document.getElementById('dbStocks').innerHTML = '<p class="vu-alert">Der Aktienkreis konnte nicht geladen werden.</p>'; });
    return;
  }

  try {
    if (view === 'research') {
      const [u, f, p, m, t] = await Promise.all([get('config/universe.json'), get('data/fundamental_scores.json'), get('data/research_profiles.json'), get('data/fundamental_metrics.json'), get('data/technical_scores.json')]);
      const stocks = u.stocks.filter((s) => s.active), stock = stocks.find((s) => s.symbol === selected) || stocks[0];
      const s = f.symbols[stock.symbol], profile = p.symbols[stock.symbol], metric = m.symbols[stock.symbol] || {}, tech = t.symbols[stock.symbol], legacy = metric.legacy || {}, rationale = (profile && profile.score_rationale) || {};
      const reasons = !s ? {} : {
        Quality: rationale.Quality || `Geschäftsqualität, Margen, Kapitalrendite, Bilanz und Cashflow-Stabilität ergeben ${s.quality}/100.`,
        Growth: rationale.Growth || `Umsatz-, Ergebnis- und Cashflow-Dynamik sowie die verfügbare Guidance ergeben ${s.growth}/100.`,
        Value: rationale.Value || `Bewertungsmultiplikatoren und Free-Cashflow-Rendite ergeben ${s.value}/100.`,
        Risiko: rationale.Risiko || `Volatilität, Bewertung, Bilanz- und unternehmensspezifische Risiken ergeben ${s.risk}/100. Ein höherer Wert bedeutet höheres Risiko.`,
        Momentum: tech ? `Relative Kursentwicklung und Trendstärke über 1/3/6/12 Monate ergeben ${Math.round(tech.momentum_score_beta)}/100.` : 'Noch keine technischen Daten vorhanden.',
        Timing: tech ? `${tech.trend_template_tests_passed} von 8 regelbasierten Trendtests (Kurs vs. gleitende Durchschnitte, RSI, 52-Wochen-Abstand) sind erfüllt; daraus ergeben sich ${Math.round(tech.timing_score_beta)}/100.` : 'Noch keine technischen Daten vorhanden.'
      };
      const scoreItems = !s ? [] : [['Quality', s.quality], ['Growth', s.growth], ['Value', s.value], ['Risiko', s.risk]].concat(tech ? [['Momentum', tech.momentum_score_beta], ['Timing', tech.timing_score_beta]] : []);
      const fcfYield = (metric.free_cash_flow_ttm != null && metric.market_capitalization) ? fmtPct(metric.free_cash_flow_ttm / metric.market_capitalization * 100) : (legacy.fcf_yield != null ? norm(legacy.fcf_yield) : '—');
      const metricRows = [
        ['Marktkapitalisierung', fmtMoney(metric.market_capitalization)],
        ['Enterprise Value', fmtMoney(metric.enterprise_value)],
        ['KGV (TTM)', pick(metric.pe_ratio_ttm, legacy.pe_ratio, fmtRatio)],
        ['KGV (erwartet)', fmtRatio(metric.pe_ratio_forward)],
        ['KUV', pick(metric.ps_ratio_ttm, legacy.ps_ratio, fmtRatio)],
        ['EV/Sales', fmtRatio(metric.ev_to_revenue)],
        ['EV/EBITDA', fmtRatio(metric.ev_to_ebitda)],
        ['EV/FCF', fmtRatio(metric.ev_to_fcf)],
        ['KBV', fmtRatio(metric.price_to_book)],
        ['PEG', fmtRatio(metric.peg_ratio)],
        ['Bruttomarge', pick(metric.gross_margin_pct, legacy.gross_margin, fmtPct)],
        ['Operative Marge', pick(metric.operating_margin_pct, legacy.operating_margin, fmtPct)],
        ['Nettomarge', fmtPct(metric.net_margin_pct)],
        ['Eigenkapitalrendite', fmtPct(metric.return_on_equity_pct)],
        ['ROIC', legacy.roic != null ? norm(legacy.roic) : '—'],
        ['Umsatzwachstum YoY', pick(metric.revenue_growth_yoy_pct, legacy.revenue_growth, fmtPct)],
        ['Gewinnwachstum YoY', fmtPct(metric.earnings_growth_yoy_pct)],
        ['FCF-Rendite', fcfYield],
        ['Verschuldungsgrad', fmtRatio(metric.debt_to_equity)],
        ['Dividendenrendite', fmtPct(metric.dividend_yield_pct)],
        ['Free Cashflow (TTM)', fmtMoney(metric.free_cash_flow_ttm)]
      ];
      const top = ['Marktkapitalisierung', 'KGV (TTM)', 'KUV', 'Umsatzwachstum YoY', 'Bruttomarge', 'Operative Marge', 'FCF-Rendite', 'Eigenkapitalrendite'];
      const kpi = (r) => `<div class="vu-kpi"><span class="vu-kpi-label">${r[0]}</span><span class="vu-kpi-value db-kv">${r[1]}</span></div>`;
      const dataAsOf = metric.data_as_of ? String(metric.data_as_of).slice(0, 10) : (m.legacy_data_as_of || (s && s.data_as_of) || null);
      const parts = !s ? [] : [['Qualität', s.quality, 'Quality'], ['Wachstum', s.growth, 'Growth'], ['Bewertung', s.value, 'Value'], ['Risiko', s.risk, 'Risiko']];
      app.innerHTML = `<nav class="db-picker" aria-label="Aktie wählen">${stocks.map((x) => `<a class="vu-product-chip" href="/dashboard/research/?symbol=${x.symbol}"${x.symbol === stock.symbol ? ' aria-current="page"' : ''}>${x.symbol}</a>`).join('')}</nav>` +
        `<section class="db-hero db-hero--stock"><p class="vu-eyebrow">Dashboard · Research</p><h1 class="db-title">${esc(profile ? (profile.name.endsWith(' ' + stock.symbol) ? profile.name.slice(0, -stock.symbol.length - 1) : profile.name) : stock.name)}</h1><p class="db-ticker">${esc(stock.symbol)} · <a href="${stockHref(stock.symbol)}">Aktienseite →</a></p><div id="dbNav" class="db-nav-host"></div></section>` +
        `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Dashboard-Score <span class="db-beta">Beta</span></h2>${s ? `<span class="vu-status" data-tone="warn">Stand ${dateDe(s.data_as_of)}</span>` : ''}</div>` +
        (s ? `<div class="db-score"><div class="vu-kpi vu-kpi--xl"><span class="vu-kpi-label">Dashboard-Score (Beta), nicht laufend aktualisiert</span><span class="vu-kpi-value">${s.fundamental_score_beta}<small> / 100</small></span></div>` +
          `<ul class="db-parts">${parts.map((x) => `<li><span>${x[0]}${x[0] === 'Risiko' ? ' <small>(höher = mehr Risiko)</small>' : ''}</span><b>${Math.round(x[1])}</b><span class="vu-bar${x[0] === 'Risiko' ? ' db-bar-risk' : ''}"><i style="--v:${Math.min(100, Math.max(0, x[1]))}"></i></span></li>`).join('')}</ul></div>` +
          `<details class="vu-more"><summary>Begründung der Teilwerte</summary><div class="vu-more-body">${parts.map((x) => `<p><b>${x[0]}:</b> ${esc(reasons[x[2]])}</p>`).join('')}</div></details>`
          : `<p class="vu-empty"><b>Kein Dashboard-Score</b>Für ${esc(stock.symbol)} liegt im Dashboard kein Score vor. <a href="${productHref(stock.symbol, 'quant')}">Quant-Analyse öffnen →</a></p>`) +
        scoreExplain(s && s.data_as_of) + `</section>` +
        `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Profil</h2></div>${profile ? `<p class="db-summary">${esc(profile.summary)}</p><ul class="db-highlights">${(profile.highlights || []).map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : `<p class="vu-empty">Noch kein Research-Profil hinterlegt.</p>`}</section>` +
        `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Kennzahlen</h2></div><div class="vu-kpis db-kpis">${metricRows.filter((r) => top.indexOf(r[0]) >= 0).map(kpi).join('')}</div>` +
        `<details class="vu-more"><summary>Alle ${metricRows.length} Kennzahlen</summary><div class="vu-more-body"><div class="vu-kpis db-kpis">${metricRows.filter((r) => top.indexOf(r[0]) < 0).map(kpi).join('')}</div></div></details></section>` +
        dm([['Kennzahlen', `Quelle laut Datensatz: ${m.provider ? 'lizenzierter Datenanbieter' : 'STATIC'}; ergänzende Bestandswerte: ${esc(m.legacy_sources || '—')}. Nicht verfügbare Werte werden nicht geschätzt.`], ['Score', 'Dashboard-Score (Beta) aus dashboard/data/fundamental_scores.json, fester Wert je Aktie.']], dataAsOf);
      if (window.VUStockNavigator && ctxOf(stock.symbol)) { try { window.VUStockNavigator.mount(document.getElementById('dbNav'), ctxOf(stock.symbol), null); } catch (e) { /* Navigator optional */ } }
      bindSearch('researchSearch'); return;
    }

    if (view === 'charting') {
      const [u, t, market, fundamentals] = await Promise.all([get('config/universe.json'), get('data/technical_scores.json'), get('data/market_data.json'), get('data/fundamental_metrics.json')]);
      if (market.status !== 'generated' || !Object.keys(market.symbols || {}).length || !market.public_data_state || market.public_data_state.display_allowed !== true) {
        /* Das Dashboard veroeffentlicht keine Kursreihen (ARCHITECTURE.md). Statt einer Sackgasse: das Chartbild der Plattform. */
        const list = u.stocks.filter((s) => s.active), cur = list.find((s) => s.symbol === selected) || list[0];
        app.innerHTML = `<section class="db-hero"><p class="vu-eyebrow">Dashboard · Charts</p><h1 class="db-title">Charts im Chartbild</h1><p class="vu-lead">Kursverläufe, Trend und Wellen zeigt das Chartbild von Vision Universe.</p>` +
          `<div class="db-actions"><a class="vu-product-action" href="${chartHref(cur.symbol)}">Chart ${esc(cur.symbol)} öffnen</a><a class="vu-product-action vu-product-action--secondary" href="/elliott/">Alle Chartbilder</a></div></section>` +
          `<section class="vu-sec"><div class="vu-sec-head"><h2 class="vu-sec-title">Chart je Aktie</h2></div><ul class="db-stocks">${list.map((x) => `<li><a href="${chartHref(x.symbol)}"><b>${esc(x.symbol)}</b><span>${esc(x.name)}</span></a></li>`).join('')}</ul></section>` +
          dm([['Kursdaten', 'Das Dashboard speichert und zeigt keine eigenen Kursreihen; es fällt nicht auf Mock-Kurse oder Nullwerte zurück.']]);
        return;
      }
      const stocks = u.stocks.filter((s) => s.active), stock = stocks.find((s) => s.symbol === selected) || stocks[0], tech = t.symbols[stock.symbol];
      const all = market.symbols[stock.symbol] || [], allCloses = all.map((r) => Number(r.close)), allHighs = all.map((r) => Number(r.high)), allLows = all.map((r) => Number(r.low));
      const totalLen = all.length;
      if (totalLen < 22) throw new Error('Keine Kursdaten');
      const fundMetric = (fundamentals.symbols && fundamentals.symbols[stock.symbol]) || {}, sharesOut = Number(fundMetric.shares_outstanding);
      const hasMcap = Number.isFinite(sharesOut) && sharesOut > 0;
      const emaSeries = (values, n) => { const k = 2 / (n + 1); const out = new Array(values.length).fill(null); let v = null, count = 0; for (let i = 0; i < values.length; i++) { const val = values[i]; if (val == null) continue; v = v == null ? val : val * k + v * (1 - k); count++; out[i] = count >= n ? v : null; } return out; };
      const smaSeries = (values, n) => values.map((_, i) => { if (i < n - 1) return null; const slice = values.slice(i - n + 1, i + 1); return slice.some((v) => v == null) ? null : slice.reduce((a, b) => a + b, 0) / n; });
      const rsiSeries = (values, period) => { const out = new Array(values.length).fill(null); if (values.length <= period) return out; let gains = 0, losses = 0; for (let i = 1; i <= period; i++) { const d = values[i] - values[i - 1]; if (d >= 0) gains += d; else losses -= d; } let avgGain = gains / period, avgLoss = losses / period; out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss); for (let i = period + 1; i < values.length; i++) { const d = values[i] - values[i - 1]; avgGain = (avgGain * (period - 1) + Math.max(d, 0)) / period; avgLoss = (avgLoss * (period - 1) + Math.max(-d, 0)) / period; out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss); } return out; };
      const e20all = emaSeries(allCloses, 20), e50all = emaSeries(allCloses, 50), s200all = smaSeries(allCloses, 200), bbAll = smaSeries(allCloses, 20);
      const sdAll = allCloses.map((_, i) => i < 19 ? null : Math.sqrt(allCloses.slice(i - 19, i + 1).reduce((a, v) => a + (v - bbAll[i]) ** 2, 0) / 20));
      const upperAll = bbAll.map((v, i) => v == null ? null : v + 2 * sdAll[i]), lowerAll = bbAll.map((v, i) => v == null ? null : v - 2 * sdAll[i]);
      const rsiAll = rsiSeries(allCloses, 14), e12All = emaSeries(allCloses, 12), e26All = emaSeries(allCloses, 26);
      const macdLineAll = allCloses.map((_, i) => (e12All[i] == null || e26All[i] == null) ? null : e12All[i] - e26All[i]);
      const signalAll = emaSeries(macdLineAll, 9);
      const histAll = allCloses.map((_, i) => (macdLineAll[i] == null || signalAll[i] == null) ? null : macdLineAll[i] - signalAll[i]);
      const stochKAll = allCloses.map((_, i) => { if (i < 13) return null; const hh = Math.max(...allHighs.slice(i - 13, i + 1)), ll = Math.min(...allLows.slice(i - 13, i + 1)); return hh === ll ? 50 : (allCloses[i] - ll) / (hh - ll) * 100; });
      const stochDAll = smaSeries(stochKAll, 3);
      const W = 1000, H = 750, T = 30, B = 70;
      let winStart = Math.max(0, totalLen - rangeDays), winEnd = totalLen - 1, curSide = side;
      const visible = { ema20: false, ema50: false, sma200: false, bollinger: false, zones: false, rsi: false, macd: false, stoch: false, volume: false, mcap: false };
      const fmt2 = (v) => fmt(v, 2);
      const dateLabel = (s, e) => { const from = new Date(all[s].date + 'T00:00:00'), to = new Date(all[e].date + 'T00:00:00'); const fmtOpt = (e - s) <= 45 ? { day: '2-digit', month: 'short', year: '2-digit' } : { month: 'short', year: '2-digit' }; return `${from.toLocaleDateString('de-DE', fmtOpt)} – ${to.toLocaleDateString('de-DE', fmtOpt)}`; };

      const buildChart = (s, e) => {
        const L = (visible.mcap && hasMcap) ? 74 : 8, R = 48;
        const rows = all.slice(s, e + 1), closes = allCloses.slice(s, e + 1);
        const atPresent = e === totalLen - 1;
        const futureBars = (atPresent && visible.zones) ? Math.max(10, Math.round(rows.length * .15)) : 0;
        const domainLen = Math.max(1, rows.length - 1 + futureBars);
        const x = (i) => L + i * (W - L - R) / domainLen;
        const slice = (arr) => arr.slice(s, e + 1);
        const e20 = slice(e20all), e50 = slice(e50all), s200 = slice(s200all), upper = slice(upperAll), lower = slice(lowerAll);
        const rsi = slice(rsiAll), macdLine = slice(macdLineAll), signalLine = slice(signalAll), hist = slice(histAll), stochK = slice(stochKAll), stochD = slice(stochDAll);
        const volumes = rows.map((r) => Number(r.volume || 0));
        const bandVals = visible.bollinger ? upper.concat(lower) : [];
        const trendVals = [closes, visible.ema20 ? e20 : [], visible.ema50 ? e50 : [], visible.sma200 ? s200 : [], bandVals].flat().filter(Number.isFinite);
        const lo = Math.min(...trendVals), hi = Math.max(...trendVals), pad = (hi - lo) * .05 || 1;
        const domainLo = Math.max(0, lo - pad), domainHi = hi + pad;
        const y = (v) => T + (domainHi - v) * (H - T - B) / (domainHi - domainLo);
        const path = (vals) => vals.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
        const yTicks = Array.from({ length: 5 }, (_, i) => domainLo + i * (domainHi - domainLo) / 4), xIdx = [0, .25, .5, .75, 1].map((v) => Math.round(v * (rows.length - 1)));
        const dateFmt = rows.length <= 45 ? { day: '2-digit', month: 'short' } : { month: 'short', year: '2-digit' };
        const grid = yTicks.map((v) => `<text class="axis-label" x="${W - R + 10}" y="${y(v) + 4}">${fmt2(v)} USD</text>`).join('') + xIdx.map((i, idx) => `<text class="axis-label x-label" style="text-anchor:${idx === 0 ? 'start' : idx === xIdx.length - 1 ? 'end' : 'middle'}" x="${x(i)}" y="${H - 28}">${new Date(rows[i].date + 'T00:00:00').toLocaleDateString('de-DE', dateFmt)}</text>`).join('');
        let mcapPath = '', mcapAxis = '';
        if (visible.mcap && hasMcap) {
          const mcapVals = closes.map((c) => c * sharesOut), lo2 = Math.min(...mcapVals), hi2 = Math.max(...mcapVals), pad2 = (hi2 - lo2) * .05 || 1;
          const y2 = (v) => T + (hi2 + pad2 - v) * (H - T - B) / (hi2 - lo2 + 2 * pad2);
          mcapPath = mcapVals.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y2(v).toFixed(1)}`).join(' ');
          mcapAxis = Array.from({ length: 5 }, (_, i) => lo2 - pad2 + i * (hi2 - lo2 + 2 * pad2) / 4).map((v) => `<text class="axis-label" text-anchor="end" x="${L - 10}" y="${y2(v) + 4}">${fmtMoney(v).replace(' USD', '')}</text>`).join('');
        }
        const pivots = [];
        for (let i = 3; i < closes.length - 3; i++) { const nearby = closes.slice(i - 3, i).concat(closes.slice(i + 1, i + 4)); if (closes[i] > Math.max(...nearby) || closes[i] < Math.min(...nearby)) pivots.push(i); }
        const waves = pivots.slice(-6), wavePoints = waves.map((i) => `${x(i)},${y(closes[i])}`).join(' ');
        let zonesHtml = '', zonesInfo = null;
        if (atPresent) {
          const lookback = Math.min(90, closes.length), recent = closes.slice(-lookback), swingLow = Math.min(...recent), swingHigh = Math.max(...recent), impulse = Math.max(swingHigh - swingLow, closes.at(-1) * .02);
          const longBuy = [swingHigh - impulse * .618, swingHigh - impulse * .5], longTarget = [swingHigh + impulse * .618, swingHigh + impulse * 1], longInvalid = swingLow;
          const shortSell = [swingLow + impulse * .5, swingLow + impulse * .618], shortTarget = [swingLow - impulse * 1, swingLow - impulse * .618], shortInvalid = swingHigh;
          const zoneY = (v) => T + (domainHi - Math.min(Math.max(v, domainLo), domainHi)) * (H - T - B) / (domainHi - domainLo);
          const zoneX0 = x(rows.length - 1), zoneX1 = W - R;
          const zoneRect = (range, cls) => { const y1 = zoneY(range[1]), y2 = zoneY(range[0]); return `<rect class="zone-box ${cls}" x="${zoneX0.toFixed(1)}" y="${y1.toFixed(1)}" width="${Math.max(0, zoneX1 - zoneX0).toFixed(1)}" height="${Math.max(0, y2 - y1).toFixed(1)}"/>`; };
          const buildZones = (buyRange, targetRange, invalid, buyCls, targetCls, buyLabelCls, targetLabelCls, buyText, targetText) => `<line class="zone-now" x1="${zoneX0.toFixed(1)}" x2="${zoneX0.toFixed(1)}" y1="${T}" y2="${H - B}"/>${zoneRect(buyRange, buyCls)}${zoneRect(targetRange, targetCls)}<text class="zone-label ${buyLabelCls}" x="${(zoneX0 + 6).toFixed(1)}" y="${(zoneY(buyRange[1]) - 6).toFixed(1)}">${buyText}</text><text class="zone-label ${targetLabelCls}" x="${(zoneX0 + 6).toFixed(1)}" y="${(zoneY(targetRange[1]) - 6).toFixed(1)}">${targetText}</text><line class="zone-stop" x1="${L}" x2="${W - R}" y1="${zoneY(invalid).toFixed(1)}" y2="${zoneY(invalid).toFixed(1)}"/><text class="zone-stop-text" x="${L + 8}" y="${(zoneY(invalid) - 7).toFixed(1)}">Invalidierung · ${fmt2(invalid)} USD</text>`;
          const info = curSide === 'short'
            ? { html: buildZones(shortSell, shortTarget, shortInvalid, 'zone-buy-short', 'zone-target-short', 'zone-label-buy-short', 'zone-label-target-short', 'Zone der Methode', 'Zielzone'), buy: shortSell, target: shortTarget, invalid: shortInvalid, buyLabel: 'Zone der Methode (abwärts)', targetLabel: 'Zielzone (Short)' }
            : { html: buildZones(longBuy, longTarget, longInvalid, 'zone-buy', 'zone-target', 'zone-label-buy', 'zone-label-target', 'Zone laut Methode', 'Zielzone'), buy: longBuy, target: longTarget, invalid: longInvalid, buyLabel: 'Zone der Methode (aufwärts)', targetLabel: 'Zielzone (Long)' };
          if (visible.zones) zonesHtml = info.html;
          zonesInfo = info;
        }
        const barW = Math.max(1, (W - L - R) / domainLen * .6);
        const RH = 150, RT = 14, RB = 26, ry = (v) => RT + (100 - v) * (RH - RT - RB) / 100;
        const rsiPath = rsi.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${ry(v).toFixed(1)}`).join(' ');
        const rsiSvg = `<svg class="rsi-panel" viewBox="0 0 ${W} ${RH}"><rect class="rsi-ob" x="${L}" y="${RT}" width="${W - R - L}" height="${(ry(70) - RT).toFixed(1)}"/><rect class="rsi-os" x="${L}" y="${ry(30).toFixed(1)}" width="${W - R - L}" height="${(RH - RB - ry(30)).toFixed(1)}"/>${[30, 50, 70].map((v) => `<line class="rsi-band" x1="${L}" x2="${W - R}" y1="${ry(v)}" y2="${ry(v)}"/><text x="${W - R + 8}" y="${ry(v) + 3}">${v}</text>`).join('')}<path class="rsi-line" d="${rsiPath}"/></svg>`;
        const stochPath = (vals) => vals.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${ry(v).toFixed(1)}`).join(' ');
        const stochSvg = `<svg class="stoch-panel" viewBox="0 0 ${W} ${RH}"><rect class="rsi-ob" x="${L}" y="${RT}" width="${W - R - L}" height="${(ry(80) - RT).toFixed(1)}"/><rect class="rsi-os" x="${L}" y="${ry(20).toFixed(1)}" width="${W - R - L}" height="${(RH - RB - ry(20)).toFixed(1)}"/>${[20, 50, 80].map((v) => `<line class="rsi-band" x1="${L}" x2="${W - R}" y1="${ry(v)}" y2="${ry(v)}"/><text x="${W - R + 8}" y="${ry(v) + 3}">${v}</text>`).join('')}<path class="stoch-k" d="${stochPath(stochK)}"/><path class="stoch-d" d="${stochPath(stochD)}"/></svg>`;
        const macdVals = macdLine.concat(signalLine, hist).filter(Number.isFinite), mMax = Math.max(...macdVals, .01), mMin = Math.min(...macdVals, -.01), mPad = (mMax - mMin) * .12 || .01;
        const MH = 170, MT = 14, MB = 26, my = (v) => MT + (mMax + mPad - v) * (MH - MT - MB) / (mMax - mMin + 2 * mPad);
        const macdPath = macdLine.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${my(v).toFixed(1)}`).join(' '), signalPath = signalLine.map((v, i) => v == null ? '' : `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${my(v).toFixed(1)}`).join(' ');
        const histBars = hist.map((v, i) => v == null ? '' : `<rect class="${v >= 0 ? 'hist-pos' : 'hist-neg'}" x="${(x(i) - barW / 2).toFixed(1)}" y="${(v >= 0 ? my(v) : my(0)).toFixed(1)}" width="${barW.toFixed(1)}" height="${Math.abs(my(v) - my(0)).toFixed(1)}"/>`).join('');
        const macdSvg = `<svg class="macd-panel" viewBox="0 0 ${W} ${MH}"><line class="macd-zero" x1="${L}" x2="${W - R}" y1="${my(0)}" y2="${my(0)}"/>${histBars}<path class="macd-line" d="${macdPath}"/><path class="signal-line" d="${signalPath}"/></svg>`;
        const volMax = Math.max(...volumes, 1), VH = 120, VT = 10, VB = 22, vy = (v) => VT + (volMax - v) * (VH - VT - VB) / volMax;
        const volBars = volumes.map((v, i) => `<rect class="${(i === 0 || closes[i] >= closes[i - 1]) ? 'vol-up' : 'vol-down'}" x="${(x(i) - barW / 2).toFixed(1)}" y="${vy(v).toFixed(1)}" width="${barW.toFixed(1)}" height="${(VH - VB - vy(v)).toFixed(1)}"/>`).join('');
        const volAvg = volumes.length ? volumes.reduce((a, b) => a + b, 0) / volumes.length : 0;
        const volFmt = (v) => v >= 1e9 ? (v / 1e9).toFixed(1) + ' Mrd.' : v >= 1e6 ? (v / 1e6).toFixed(1) + ' Mio.' : Math.round(v).toLocaleString('de-DE');
        const volSvg = `<svg class="volume-panel" viewBox="0 0 ${W} ${VH}">${volBars}<line class="vol-avg" x1="${L}" x2="${W - R}" y1="${vy(volAvg).toFixed(1)}" y2="${vy(volAvg).toFixed(1)}"/><text class="vol-axis" x="${W - R + 8}" y="${VT + 4}">${volFmt(volMax)}</text><text class="vol-axis" x="${W - R + 8}" y="${VH - VB + 4}">0</text></svg>`;
        const pctChange = closes[0] ? (closes.at(-1) - closes[0]) / closes[0] * 100 : null;
        const priceDir = (pctChange == null || pctChange >= 0) ? 'up' : 'down';
        return { grid, path, x, y, closes, e20, e50, s200, upper, lower, waves, wavePoints, zonesHtml, zonesInfo, rsiSvg, stochSvg, macdSvg, volSvg, mcapPath, mcapAxis, pctChange, priceDir, dateRange: dateLabel(s, e) };
      };

      const macdLatest = macdLineAll.at(-1), signalLatest = signalAll.at(-1);
      const macdState = (macdLatest != null && signalLatest != null) ? (macdLatest >= signalLatest ? 'Bullish' : 'Bearish') : '—';

      app.innerHTML = `<div class="kicker">Technische Analyse β</div><h1 class="heading">Charting</h1>${picker(stocks, stock.symbol, 'charting', 'chartSearch')}<div class="chart-head"><div><h2>${stock.symbol} · ${esc(stock.name)}</h2><b>${fmt2(tech.close)} USD</b><span class="change-badge" id="pctBadge"></span></div><nav class="range" id="rangeNav"><button class="${rangeDays === 5 ? 'on' : ''}" data-days="5">1 Woche</button><button class="${rangeDays === 22 ? 'on' : ''}" data-days="22">1 Monat</button><button class="${rangeDays === 252 ? 'on' : ''}" data-days="252">1 Jahr</button><button class="${rangeDays === 756 ? 'on' : ''}" data-days="756">3 Jahre</button><button class="${rangeDays === 1260 ? 'on' : ''}" data-days="1260">5 Jahre</button></nav></div><div id="chartCanvas"></div><div class="legend"><span class="lg-price">Kurs</span><span class="lg-e20">EMA 20</span><span class="lg-e50">EMA 50</span><span class="lg-s200">200-Tage-Linie</span><span class="lg-bb">Bollinger-Bänder</span><span class="lg-wave">Elliott-Wellenzählung β</span><span class="lg-mcap" id="lgMcap" hidden>Marktkapitalisierung</span></div><div class="indicator-toggle" id="indicatorToggle"><button data-ind="ema20" class="${visible.ema20 ? 'on' : ''}">EMA 20</button><button data-ind="ema50" class="${visible.ema50 ? 'on' : ''}">EMA 50</button><button data-ind="sma200" class="${visible.sma200 ? 'on' : ''}">200-Tage</button><button data-ind="bollinger">Bollinger</button><button data-ind="zones">Elliott-Zonen</button><button data-ind="rsi">RSI</button><button data-ind="macd">MACD</button><button data-ind="stoch">Stochastik</button><button data-ind="volume">Volumen</button><button data-ind="mcap"${hasMcap ? '' : ' disabled title="Fundamentaldaten für dieses Symbol noch nicht abgerufen"'}>Marktkap.</button></div><div class="side-toggle" id="sideToggle"><button data-side="long" class="${curSide === 'long' ? 'on' : ''}">Long</button><button data-side="short" class="${curSide === 'short' ? 'on' : ''}">Short</button></div><section class="technical-cards">${[['RSI 14', fmt(tech.rsi14)], ['MACD', macdState], ['Momentum', fmt(tech.momentum_score_beta, 0) + '/100'], ['Timing', fmt(tech.timing_score_beta, 0) + '/100'], ['Volatilität', fmt(tech.annualized_volatility_pct) + ' %'], ['Trendtests', tech.trend_template_tests_passed + '/8']].map(([name, value]) => `<div class="metric"><span>${name}</span><b>${value}</b></div>`).join('')}</section>${hasMcap ? `<p class="data-note" id="mcapNote" hidden>Marktkapitalisierung = Kurs × zuletzt gemeldete Aktien im Umlauf (${fmt(sharesOut / 1e6, 1)} Mio., Stand ${fundMetric.data_as_of ? esc(new Date(fundMetric.data_as_of).toLocaleDateString('de-DE')) : '—'}). Rückkäufe/Kapitalerhöhungen zwischen zwei Fundamental-Abrufen werden nicht berücksichtigt.</p>` : ''}<article class="notice" id="chartNotice"></article>`;

      const canvas = document.getElementById('chartCanvas');
      const noticeEl = document.getElementById('chartNotice');
      const lgMcapEl = document.getElementById('lgMcap');
      const mcapNoteEl = document.getElementById('mcapNote');
      const pctBadgeEl = document.getElementById('pctBadge');

      const redraw = () => {
        const c = buildChart(winStart, winEnd);
        canvas.innerHTML = `<div class="chart-wrap"><svg class="chart" viewBox="0 0 ${W} ${H}">${c.grid}${c.mcapAxis}${visible.bollinger ? `<path class="band" d="${c.path(c.upper)}"/><path class="band" d="${c.path(c.lower)}"/>` : ''}${visible.ema20 ? `<path class="indicator ema20" d="${c.path(c.e20)}"/>` : ''}${visible.ema50 ? `<path class="indicator ema50" d="${c.path(c.e50)}"/>` : ''}${visible.sma200 ? `<path class="indicator sma200" d="${c.path(c.s200)}"/>` : ''}${c.zonesHtml}${visible.mcap && hasMcap ? `<path class="indicator mcap" d="${c.mcapPath}"/>` : ''}<path class="price ${c.priceDir}" d="${c.path(c.closes)}"/>${(visible.zones && c.waves.length > 1) ? `<polyline class="elliott-history" points="${c.wavePoints}"/>${c.waves.map((i, n) => `<circle class="wave-dot" cx="${c.x(i)}" cy="${c.y(c.closes[i])}" r="3.5"/><text class="wave-label" x="${c.x(i) + 6}" y="${c.y(c.closes[i]) - 8}">${n < 5 ? n + 1 : 'A'}</text>`).join('')}` : ''}</svg></div>${visible.rsi ? `<p class="panel-label">RSI (14)</p>${c.rsiSvg}` : ''}${visible.stoch ? `<p class="panel-label">Stochastik (14, 3)</p>${c.stochSvg}` : ''}${visible.macd ? `<p class="panel-label">MACD (12, 26, 9)</p>${c.macdSvg}` : ''}${visible.volume ? `<p class="panel-label">Volumen</p>${c.volSvg}` : ''}<p class="window-range">${c.dateRange}</p>`;
        if (pctBadgeEl) { pctBadgeEl.textContent = (c.priceDir === 'up' ? '▲ ' : '▼ ') + fmtChange(c.pctChange); pctBadgeEl.className = `change-badge ${c.priceDir}`; }
        if (lgMcapEl) lgMcapEl.hidden = !(visible.mcap && hasMcap);
        if (mcapNoteEl) mcapNoteEl.hidden = !(visible.mcap && hasMcap);
        const zonesActive = c.zonesInfo && visible.zones;
        noticeEl.innerHTML = zonesActive
          ? `<b>Elliott-Wellenzählung β · ${curSide === 'short' ? 'Short-Szenario' : 'Long-Szenario'}:</b> ${c.zonesInfo.buyLabel} ${fmt2(c.zonesInfo.buy[0])}–${fmt2(c.zonesInfo.buy[1])} USD · ${c.zonesInfo.targetLabel} ${fmt2(c.zonesInfo.target[0])}–${fmt2(c.zonesInfo.target[1])} USD · Invalidierung ${fmt2(c.zonesInfo.invalid)} USD. Die Zählung ist heuristisch, noch nicht backtest-validiert und keine Anlageempfehlung.`
          : `<b>Elliott-Wellenzählung β:</b> Über den Button „Elliott-Zonen“ oben lassen sich Zonen der Methode und Zielzone rechts vom aktuellen Kurs einblenden (nur in der aktuellen Ansicht verfügbar, nicht rückwirkend). Die Zählung ist heuristisch, noch nicht backtest-validiert und keine Anlageempfehlung.`;
      };

      document.getElementById('indicatorToggle').onclick = (e) => {
        const btn = e.target.closest('button[data-ind]'); if (!btn || btn.disabled) return;
        const key = btn.dataset.ind; visible[key] = !visible[key]; btn.classList.toggle('on', visible[key]); redraw();
      };
      document.getElementById('sideToggle').onclick = (e) => {
        const btn = e.target.closest('button[data-side]'); if (!btn) return;
        curSide = btn.dataset.side; visible.zones = true;
        document.querySelectorAll('#sideToggle button').forEach((b) => b.classList.toggle('on', b.dataset.side === curSide));
        document.querySelector('#indicatorToggle button[data-ind="zones"]').classList.add('on');
        redraw();
      };
      document.getElementById('rangeNav').onclick = (e) => {
        const btn = e.target.closest('button[data-days]'); if (!btn) return;
        const days = Number(btn.dataset.days);
        winStart = Math.max(0, totalLen - days); winEnd = totalLen - 1;
        document.querySelectorAll('#rangeNav button').forEach((b) => b.classList.toggle('on', b === btn));
        redraw();
        const url = new URL(location.href); url.searchParams.set('days', String(days)); history.replaceState(null, '', url);
      };

      redraw();
      bindSearch('chartSearch'); return;
    }

    if (view === 'discover' || view === 'watchlist') {
      const [u, f, m] = await Promise.all([get('config/universe.json'), get('data/fundamental_scores.json'), get('data/fundamental_metrics.json')]);
      const stocks = u.stocks.filter((s) => s.active).sort((a, b) => (f.symbols[b.symbol] ? f.symbols[b.symbol].fundamental_score_beta : -1) - (f.symbols[a.symbol] ? f.symbols[a.symbol].fundamental_score_beta : -1));
      if (view === 'discover') {
        app.innerHTML = `<section class="db-hero"><p class="vu-eyebrow">Dashboard · Entdecken</p><h1 class="db-title">Aktie finden</h1><input class="db-search" id="discoverSearch" type="search" placeholder="Aktie oder Symbol suchen" aria-label="Aktie oder Symbol suchen"></section><section class="vu-sec db-sec-tight"><ul class="db-rows" id="discoverList"></ul><p class="db-note">Mehr Aktien: <a href="/discover/#/">Discover</a> durchsucht das ganze Universum.</p></section>` + dm([['Aktienkreis', 'dashboard/config/universe.json, aktive Einträge']]);
        const render = (term) => { document.getElementById('discoverList').innerHTML = stocks.filter((s) => (s.symbol + ' ' + s.name).toLowerCase().includes(term.toLowerCase())).map((s) => `<li><a class="db-row-main" href="${stockHref(s.symbol)}"${stockAttrs(s.symbol)}><b>${s.symbol}</b><span>${esc(s.name)}</span></a><span class="db-row-actions"><a class="vu-product-chip" href="${chartHref(s.symbol)}">Chart</a><a class="vu-product-chip" href="/dashboard/research/?symbol=${s.symbol}">Research</a></span></li>`).join('') || '<li class="vu-empty">Keine Aktie im Dashboard-Kreis passt. <a href="/discover/#/">In Discover suchen →</a></li>'; };
        render(''); document.getElementById('discoverSearch').oninput = (e) => render(e.target.value); return;
      }
      const scoreAsOf = Object.keys(f.symbols).map((k) => f.symbols[k].data_as_of).filter(Boolean).sort().pop();
      app.innerHTML = `<section class="db-hero"><p class="vu-eyebrow">Dashboard · Watchlist</p><h1 class="db-title">Watchlist</h1><p class="vu-lead">Der Dashboard-Aktienkreis, sortiert nach Dashboard-Score (Beta).</p></section>` +
        `<section class="vu-sec db-sec-tight"><ol class="vu-rank db-rank">${stocks.map((s) => { const score = f.symbols[s.symbol], metric = m.symbols[s.symbol] || {}, legacy = metric.legacy || {}; return `<li><a class="db-row-main" href="${stockHref(s.symbol)}"${stockAttrs(s.symbol)}><b>${s.symbol}</b><span>${esc(s.name)}</span><small>KGV ${pick(metric.pe_ratio_ttm, legacy.pe_ratio, fmtRatio)} · KUV ${pick(metric.ps_ratio_ttm, legacy.ps_ratio, fmtRatio)}</small></a><a class="db-score-badge" href="/dashboard/research/?symbol=${s.symbol}" aria-label="Dashboard-Score (Beta) ${score ? score.fundamental_score_beta : 'offen'} für ${s.symbol}"><b>${score ? score.fundamental_score_beta : '—'}</b><small>Score β</small></a></li>`; }).join('')}</ol>` +
        scoreExplain(scoreAsOf) + `</section>` + dm([['Score', 'Dashboard-Score (Beta), fester Wert je Aktie aus dashboard/data/fundamental_scores.json'], ['Kennzahlen', (m.provider ? 'lizenzierter Datenanbieter' : 'STATIC') + '; ergänzend: ' + esc(m.legacy_sources || '—')]], scoreAsOf);
      bindSearch('watchSearch'); return;
    }
  } catch (error) { console.error(error); app.innerHTML = '<p class="notice">Die Daten konnten nicht vollständig geladen werden. Bitte die Seite neu laden.</p>'; }
}());
