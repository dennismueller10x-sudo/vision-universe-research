/* =========================================================================
   VISION UNIVERSE — konto/alarme.js   Alarme per E-Mail und Kursschwellen (Owner 29.11.2026)
   Abschnitt #alarme auf /konto/einstellungen/:
     Zustellweg E-Mail je Alarm-Art   GET /v1/alerts, PATCH /v1/alerts/email {types, consent}
                                      (der Zustellweg App steht im Formular „Benachrichtigungen“ darüber)
     Kursschwellen je Watchlist-Titel POST /v1/alerts/thresholds {instrumentId, ticker, direction, value},
                                      …/remove {id}, …/reactivate {id}
   Versand: höchstens EINE Sammelmail am Tag mit allen Ereignissen der eigenen Watchlist, an die bestätigte Adresse des
   Kontos, mit Abmeldelink in jeder Mail. Eigener, ausdrücklicher Wunsch (Wortlaut vom Worker, CONSENT) – kein Newsletter.
   Kursschwelle: veröffentlichter Tagesschluss in der Währung des Listings; löst einmal aus und ruht, bis das Konto sie
   wieder aktiviert.
   Seit 06.12.2026 AN fuer die Kursschwellen (Owner: Auswertung im Dashboard, keine E-Mail); der Zustellweg E-Mail bleibt
   verborgen, solange der Konto-Dienst ihn nicht anbietet (email.enabled, VU_ALERT_EMAIL_ENABLED). Dieselbe Datei zeichnet den
   Abschnitt in /konto/einstellungen/ und in /mein-dashboard/ (gleiche Kennungen). ALARME_KONTO schaltet gemeinsam mit dem
   Worker (VU_WATCHLIST_ALERTS_ENABLED) und der Migration (supabase/migrations/20261206120000_watchlist_alerts.sql). Aus: keine Anfrage,
   Abschnitt verborgen. Texte nach docs/legal/WORTWAHL.md: beschreiben, keine Aufforderung.
   UMD: Browser globalThis.VUAlarme, Node module.exports (konto/tests/alarme.test.mjs).
   ========================================================================= */
(function (root, factory) {
  'use strict';
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.VUAlarme = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  /* Frontend-Schalter (Vertragstest workers/vu-account/tests/alerts.test.mjs: nur gemeinsam mit dem Worker). */
  var ALARME_KONTO = true;
  /* key = Art in alert_email_settings.types (workers/vu-account/src/alerts.mjs#EMAIL_TYPES); Titel wie konto/push-settings.js. */
  var TYPES = [
    { key: 'PRICE_THRESHOLD', title: 'Kursschwellen', sub: 'Tagesschluss über oder unter deinem Wert' },
    { key: 'PRICE_MOVE', title: 'Kursbewegung über ±5 % am Tag', sub: 'Tagesbewegung eines Titels' },
    { key: 'PRICE_EVENT', title: 'Neues Jahreshoch', sub: 'Höchster Schlusskurs seit 52 Wochen oder auffälliges Volumen' },
    { key: 'EARNINGS', title: 'Neue Quartalszahlen', sub: 'Neuer Unternehmensbericht' },
    { key: 'SUPERTRADER_SIGNAL', title: 'Setups der Methoden', sub: 'Eine Regel einer Methode ist neu erfüllt oder nicht mehr erfüllt' },
    { key: 'QUANT_CHANGE', title: 'Quant-Eigenschaften', sub: 'Eine Eigenschaft ändert sich um mindestens zwei Stufen' },
    { key: 'FUND_13F', title: 'Neue 13F-Meldungen', sub: 'Ein großer Fonds meldet seine Positionen' },
    { key: 'ELLIOTT_CHANGE', title: 'Elliott-Lesarten', sub: 'Neue, bestätigte oder überarbeitete Lesart' }
  ];
  var MAX = 1000000;
  var TEXT = {
    rules: 'Höchstens eine Sammelmail am Tag mit allen Ereignissen zu Titeln deiner Watchlist, mit Stichtag und Abmeldelink. Kein Newsletter. Eine Nachricht beschreibt, dass eine Regel erfüllt ist oder sich Daten geändert haben, und ist keine Kauf- oder Verkaufsaufforderung.',
    app: 'Den Zustellweg App stellst du oben unter „Benachrichtigungen“ ein. Beide Wege sind unabhängig voneinander.',
    notReady: 'Der E-Mail-Versand ist noch nicht eingerichtet; deine Wahl ist im Konto gespeichert.',
    off: 'Kein Alarm per E-Mail eingeschaltet.',
    saved: 'Gespeichert.',
    thresholdRule: 'Verglichen wird der veröffentlichte Tagesschluss in der Währung des Listings. Bei einem Aktiensplit wird die Schwelle nicht umgerechnet. Eine Schwelle löst einmal aus und ruht dann, bis du sie wieder aktivierst.',
    noTitles: 'Kursschwellen gibt es für Titel deiner Watchlist. Merke zuerst eine Aktie.',
    noThresholds: 'Noch keine Kursschwelle angelegt.',
    invalid: 'Bitte gib einen Kurs größer als 0 ein (höchstens 1.000.000, höchstens vier Nachkommastellen).',
    title: 'Kursschwellen', titleMail: 'Alarme per E-Mail und Kursschwellen',
    reactivate: 'Wieder aktivieren', remove: 'Entfernen'
  };
  var MESSAGES = {
    THRESHOLD_INVALID: TEXT.invalid,
    THRESHOLD_LIMIT_REACHED: 'Die Grenze deines Tarifs für Kursschwellen ist erreicht. Entferne zuerst eine Schwelle.',
    THRESHOLD_NOT_ON_WATCHLIST: 'Dieser Titel steht nicht auf deiner Watchlist.',
    THRESHOLD_INSTRUMENT_UNAVAILABLE: 'Für diesen Titel gibt es gerade keinen veröffentlichten Schlusskurs.',
    ALERT_CONSENT_REQUIRED: 'Bitte bestätige den Text zur Zustellung per E-Mail.',
    RATE_LIMITED: 'Zu viele Änderungen in kurzer Zeit. Bitte versuche es gleich noch einmal.'
  };

  function deNumber(n) { return Number(n).toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 4 }); }
  function deDate(iso) { var s = String(iso || ''); return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(8, 10) + '.' + s.slice(5, 7) + '.' + s.slice(0, 4) : '–'; }
  /** Rein: Eingabe „123,45“ / „123.45“ / „1.234,5“ → Zahl oder null (> 0, ≤ 1.000.000, höchstens vier Nachkommastellen). */
  function parseValue(text) {
    var s = String(text == null ? '' : text).trim().replace(/\s/g, '');
    if (!s) return null;
    if (s.indexOf(',') >= 0) s = s.replace(/\./g, '').replace(',', '.');
    if (!/^\d{1,7}(\.\d{1,4})?$/.test(s)) return null;
    var n = Number(s);
    return Number.isFinite(n) && n > 0 && n <= MAX ? n : null;
  }
  /** Rein: eine Schwelle → {label, status, active}. */
  function thresholdLine(t) {
    var cur = t.currency ? ' ' + t.currency : '';
    var condition = 'Kurs ' + (t.direction === 'below' ? 'unter' : 'über') + ' ' + deNumber(t.threshold) + cur;
    var label = t.ticker + ' · ' + condition;
    if (t.active) return { label: label, condition: condition, status: 'Aktiv. Löst beim nächsten Tagesschluss jenseits der Schwelle einmal aus.', active: true };
    return { label: label, condition: condition, status: 'Ausgelöst am ' + deDate(t.triggeredDate) + (t.triggeredClose != null ? ' bei Schluss ' + deNumber(t.triggeredClose) + cur : '') + '. Ruht, bis du sie wieder aktivierst.', active: false };
  }
  /** Rein: Antworten von GET /v1/alerts und GET /v1/watchlist → was der Abschnitt zeigt. */
  function model(alerts, watch) {
    var e = (alerts && alerts.email) || {}, types = e.types || {}, seen = {};
    var titles = ((watch && watch.items) || []).filter(function (i) {
      if (!i.ticker || !i.instrumentId || seen[i.instrumentId]) return false;
      seen[i.instrumentId] = true; return true;
    }).map(function (i) { return { instrumentId: i.instrumentId, ticker: i.ticker }; })
      .sort(function (a, b) { return a.ticker < b.ticker ? -1 : a.ticker > b.ticker ? 1 : 0; });
    var on = TYPES.filter(function (t) { return types[t.key] === true; }).length;
    var status = !on ? TEXT.off : e.available !== true ? TEXT.notReady
      : 'Sammelmail an ' + (e.address || 'die Adresse deines Kontos') + ', höchstens eine am Tag.';
    return {
      email: { enabled: e.enabled === true, available: e.available === true, address: e.address || null, consent: e.consent || null, status: status,
        rows: TYPES.map(function (t) { return { key: t.key, title: t.title, sub: t.sub, on: types[t.key] === true }; }) },
      thresholds: ((alerts && alerts.thresholds) || []).map(function (t) { var l = thresholdLine(t); return { id: t.id, ticker: t.ticker, label: l.label, condition: l.condition, status: l.status, active: l.active }; }),
      titles: titles,
      fired: ((alerts && alerts.thresholds) || []).filter(function (t) { return t.active !== true; }).length,
      limit: (alerts && alerts.limits && alerts.limits.thresholds) || 0
    };
  }
  /** Rein: Körper für PATCH /v1/alerts/email. Einschalten trägt die bestätigte Textfassung. */
  function emailPatch(on, consent) {
    var types = {}, any = false;
    TYPES.forEach(function (t) { types[t.key] = on[t.key] === true; any = any || types[t.key]; });
    return any && consent && consent.version ? { types: types, consent: consent.version } : { types: types };
  }
  function message(A, state) { return MESSAGES[state] || (A && A.message ? A.message(state) : 'Das hat nicht geklappt. Bitte versuche es noch einmal.'); }

  function el(doc, tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function render(doc, A, data, watch) {
    var box = doc.getElementById('alarme');
    if (!box) return;
    var m = model(data, watch);
    var status = doc.getElementById('alarme-status'), list = doc.getElementById('alarme-email'), consent = doc.getElementById('alarme-consent');
    var save = doc.getElementById('alarme-email-save'), tl = doc.getElementById('alarme-thresholds'), form = doc.getElementById('alarme-threshold-form');
    var tstatus = doc.getElementById('alarme-threshold-status');
    var again = function (next) { render(doc, A, next, watch); };
    /* Zustellweg E-Mail (Owner 06.12.2026: ausgeschaltet, Kursschwellen im Dashboard): Der Teil erscheint nur, wenn der
       Konto-Dienst ihn anbietet (email.enabled) und die Seite ihn traegt. Das Dashboard traegt nur die Kursschwellen. */
    var mail = m.email.enabled && !!list, part = doc.getElementById('alarme-email-part'), title = doc.getElementById('alarme-title');
    if (part) part.hidden = !mail;
    if (title && part) title.textContent = mail ? TEXT.titleMail : TEXT.title;
    if (status) { status.textContent = mail ? m.email.status : ''; status.hidden = !mail; }
    var fired = doc.getElementById('alarme-fired');
    if (fired) fired.textContent = m.fired ? m.fired + ' ausgelöst' : '';
    if (mail) {
    consent.textContent = m.email.consent ? m.email.consent.text : '';
    list.textContent = '';
    m.email.rows.forEach(function (r) {
      var label = el(doc, 'label', 'ka-check ka-check--sw'), cb = el(doc, 'input'), span = el(doc, 'span');
      cb.type = 'checkbox'; cb.checked = r.on; cb.setAttribute('data-alarm-email', r.key);
      span.append(r.title + ' ', el(doc, 'small', 'ka-muted', '· ' + r.sub));
      label.append(cb, span); list.append(label);
    });
    save.onclick = function () {
      var on = {};
      Array.prototype.forEach.call(list.querySelectorAll('input[data-alarm-email]'), function (cb) { on[cb.getAttribute('data-alarm-email')] = cb.checked; });
      save.disabled = true;
      A.patch('/v1/alerts/email', emailPatch(on, m.email.consent)).then(function (r) {
        save.disabled = false;
        if (!r.ok) { status.textContent = message(A, r.state); return; }
        data.email = r.data.email; again(data); doc.getElementById('alarme-status').textContent = TEXT.saved + ' ' + model(data, watch).email.status;
      });
    };
    }
    tl.textContent = '';
    if (!m.thresholds.length) tl.append(el(doc, 'li', 'ka-muted', TEXT.noThresholds));
    /* Die Seite kann Namen, letzten Schluss und Logo beisteuern (Owner 06.12.2026: Unternehmen ausschreiben, keine Kürzel).
       Ohne Angabe bleibt das Kürzel stehen. hooks = {name(ticker) -> Text, priceText(ticker) -> Text, decorate(node, ticker)}. */
    var hooks = root.VUAlarmeHooks || {};
    var nameOf = function (ticker) { var n = hooks.name ? hooks.name(ticker) : null; return n ? String(n) : ticker; };
    m.thresholds.forEach(function (t) {
      var li = el(doc, 'li', 'ka-st-row' + (t.active ? '' : ' is-fired')), txt = el(doc, 'span', 'ka-st-t'), name = nameOf(t.ticker);
      var a = el(doc, 'a', 'ka-link', name === t.ticker ? t.label : name);
      a.href = '/aktie/#/' + encodeURIComponent(t.ticker);
      if (name !== t.ticker) txt.append(a, el(doc, 'span', 'ka-st-cond', t.condition), el(doc, 'small', 'ka-muted', t.status));
      else txt.append(a, el(doc, 'small', 'ka-muted', t.status));
      if (hooks.decorate) { var slot = el(doc, 'span', 'ka-st-logo'); slot.setAttribute('aria-hidden', 'true'); hooks.decorate(slot, t.ticker); li.append(slot); }
      li.append(txt);
      var acts = el(doc, 'span', 'ka-st-acts');
      var act = function (path, done) { return function (ev) { ev.target.disabled = true; A.post(path, { id: t.id }).then(function (r) { if (r.ok) done(r); else { ev.target.disabled = false; tstatus.textContent = message(A, r.state); } }); }; };
      if (!t.active) {
        var re = el(doc, 'button', 'ka-btn ka-btn--secondary ka-st-btn', TEXT.reactivate); re.type = 'button';
        re.addEventListener('click', act('/v1/alerts/thresholds/reactivate', function (r) {
          data.thresholds = data.thresholds.map(function (x) { return x.id === t.id ? r.data.threshold : x; }); again(data);
        }));
        acts.append(re);
      }
      var rm = el(doc, 'button', 'ka-btn ka-btn--secondary ka-st-btn', TEXT.remove); rm.type = 'button';
      rm.addEventListener('click', act('/v1/alerts/thresholds/remove', function () {
        data.thresholds = data.thresholds.filter(function (x) { return x.id !== t.id; }); again(data);
      }));
      acts.append(rm); li.append(acts); tl.append(li);
    });
    var sel = doc.getElementById('alarme-threshold-title'), dir = doc.getElementById('alarme-threshold-direction'), val = doc.getElementById('alarme-threshold-value');
    sel.textContent = '';
    m.titles.map(function (x) { return { id: x.instrumentId, ticker: x.ticker, name: nameOf(x.ticker) }; })
      .sort(function (x, y) { return x.name.localeCompare(y.name, 'de'); })
      .forEach(function (x) { var o = el(doc, 'option', '', x.name); o.value = x.id; o.setAttribute('data-ticker', x.ticker); sel.append(o); });
    /* Letzter veröffentlichter Schluss der gewählten Aktie als Anhalt für den Wert (nur wenn die Seite ihn kennt). */
    var last = doc.getElementById('alarme-threshold-last');
    var showLast = function () {
      if (!last) return;
      var o = sel.options[sel.selectedIndex], p = o && hooks.priceText ? hooks.priceText(o.getAttribute('data-ticker')) : null;
      last.textContent = p ? 'Letzter Schluss: ' + p : '';
    };
    sel.onchange = showLast; showLast();
    /* Richtung: Auswahlfeld (Einstellungen) oder zwei Schalter „über / unter“ (Dashboard). */
    var direction = function () {
      var r = form.querySelector('input[name="alarme-threshold-direction"]:checked');
      return (r ? r.value : dir && dir.value) === 'below' ? 'below' : 'above';
    };
    form.hidden = !m.titles.length;
    tstatus.textContent = !m.titles.length ? TEXT.noTitles : m.thresholds.length + ' von ' + m.limit + ' Kursschwellen angelegt.';
    form.onsubmit = function (ev) {
      ev.preventDefault();
      var n = parseValue(val.value), opt = sel.options[sel.selectedIndex];
      if (n === null || !opt) { tstatus.textContent = TEXT.invalid; return; }
      A.post('/v1/alerts/thresholds', { instrumentId: opt.value, ticker: opt.getAttribute('data-ticker'), direction: direction(), value: n }).then(function (r) {
        if (!r.ok) { tstatus.textContent = message(A, r.state); return; }
        if (r.data.state === 'ADDED') data.thresholds = [r.data.threshold].concat(data.thresholds || []);
        val.value = ''; again(data);
      });
    };
    box.hidden = false;
  }
  function start(doc, opt) {
    var A = root.VUAccount, on = opt && typeof opt.enabled === 'boolean' ? opt.enabled : ALARME_KONTO;
    if (!on || !doc || !A || !A.available || !A.available()) return Promise.resolve(false);
    /* Solange der Konto-Worker die Alarme nicht eingeschaltet hat, antwortet er 404 ALERTS_NOT_ACTIVATED: Der Abschnitt
       bleibt verborgen, es folgt keine weitere Anfrage. */
    return A.get('/v1/alerts').then(function (a) {
      if (!a.ok) return false;
      return A.get('/v1/watchlist').then(function (w) { render(doc, A, a.data, w.ok ? w.data : { items: [] }); return true; });
    }).then(null, function () { return false; });
  }
  /* Eine Seite, die Namen und Kurse beisteuert (Dashboard), startet selbst, sobald sie beides hat: data-alarme-manual. */
  function auto(doc) { var box = doc.getElementById('alarme'); if (!box || !box.hasAttribute('data-alarme-manual')) start(doc); }
  if (typeof module !== 'object' && root.document) {
    if (root.document.readyState === 'loading') root.document.addEventListener('DOMContentLoaded', function () { auto(root.document); });
    else auto(root.document);
  }
  return Object.freeze({ TYPES: TYPES, TEXT: TEXT, MESSAGES: MESSAGES, model: model, parseValue: parseValue, thresholdLine: thresholdLine, emailPatch: emailPatch, start: start });
});
