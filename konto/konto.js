/* =========================================================================
   VISION UNIVERSE — konto/konto.js
   Seitensteuerung fuer /konto/ (Anmelden, Registrieren, Passwort, Konto,
   Abo, Tarife, Einstellungen, Kuendigen). Daten werden nur per textContent
   in die Seite geschrieben (kein innerHTML mit Serverdaten).
   ========================================================================= */
(function () {
  'use strict';
  var A = window.VUAccount;
  var view = document.body.getAttribute('data-view');

  // ------------------------------------------------------------ Bausteine
  function el(tag, attrs, children) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === 'text') n.textContent = attrs[k];
      else if (k === 'className') n.className = attrs[k];
      else if (attrs[k] !== null && attrs[k] !== undefined && attrs[k] !== false) n.setAttribute(k, attrs[k] === true ? '' : attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) n.appendChild(typeof c === 'string' ? document.createTextNode(c) : c); });
    return n;
  }
  function $(id) { return document.getElementById(id); }
  function notice(text, kind) {
    var box = $('ka-status');
    if (!box) return;
    box.textContent = text || '';
    box.setAttribute('data-kind', kind || 'info');
    /* WCAG 3.3.1/4.1.3: Fehler werden sofort vorgelesen (alert) und hängen an den als ungültig markierten Feldern;
       sonstige Meldungen bleiben höflich (status). Die Markierung fällt, sobald das Feld bearbeitet wird. */
    var isError = kind === 'error';
    box.setAttribute('role', isError ? 'alert' : 'status');
    box.setAttribute('aria-live', isError ? 'assertive' : 'polite');
    [].forEach.call(document.querySelectorAll('[aria-invalid="true"]'), function (f) {
      if (isError) f.setAttribute('aria-describedby', 'ka-status');
      if (!f.__kaClear) {
        f.__kaClear = true;
        f.addEventListener('input', function () { f.removeAttribute('aria-invalid'); f.removeAttribute('aria-describedby'); });
      }
    });
  }
  function busy(button, on) {
    if (!button) return;
    button.disabled = on;
    button.setAttribute('aria-busy', on ? 'true' : 'false');
  }
  function go(path) { window.location.assign(path); }
  // Automatische Weiterleitung (Anmeldung noetig, angemeldet, bestaetigt): ersetzt den Eintrag. Sonst fuehrt „Zurueck“ auf die
  // weiterleitende Seite und sofort wieder hierher (Befund 28.12.2026).
  function forward(path) { window.location.replace(path); }
  // Lesezeichen-Status der Aktienseiten (assets/watchlist-button.js) gehoert zur Sitzung.
  function forgetWatchlist() { try { sessionStorage.removeItem('vu-watchlist-ids-v1'); } catch (e) { /* leer */ } }
  function param(name) { return new URLSearchParams(window.location.search).get(name); }
  // Nach Anmeldung/Bestaetigung: offene Pro-Bestellung vor der Willkommensseite, Deep Links bleiben
  // (A.nextAfterSignIn, nur eigene Pfade). /v1/me liefert die im Konto gemerkte Tarifwahl (planIntent).
  function continueSignedIn(opts) {
    return A.get('/v1/me').then(function (r) {
      forward(A.nextAfterSignIn({next: opts.next, me: r.ok ? r.data : null, localChoice: pendingChoice(), verified: opts.verified}));
    });
  }
  // Tarifwahl im Konto merken bzw. verwerfen (geraeteuebergreifend). Faellt die Anfrage aus, bleibt nur die lokale Wahl.
  function savePlanIntent(plan) { return A.post('/v1/me/plan-intent', {plan: plan}).catch(function () { return null; }); }
  function showStatusParam() {
    var s = A.statusMessage(param('status'));
    if (s) notice(s.text, s.kind);
  }
  function disableForms() {
    Array.prototype.forEach.call(document.querySelectorAll('form button, form input, form select'), function (n) { n.disabled = true; });
  }
  function unavailable() {
    notice(A.message('ACCOUNTS_NOT_CONFIGURED') + ' Die Seiten sind vorbereitet und werden mit der Freigabe aktiviert.', 'info');
    disableForms();
  }
  function fail(result) { notice(A.message(result.state), 'error'); }

  Array.prototype.forEach.call(document.querySelectorAll('[data-toggle-password]'), function (btn) {
    btn.addEventListener('click', function () {
      var input = $(btn.getAttribute('data-toggle-password'));
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? 'Verbergen' : 'Anzeigen';
      btn.setAttribute('aria-pressed', show ? 'true' : 'false');
    });
  });

  function passwordHints(input, list) {
    if (!input || !list) return;
    function update() {
      var problems = A.passwordProblems(input.value);
      list.textContent = '';
      [['PASSWORD_LENGTH', '10 bis 72 Zeichen'], ['PASSWORD_WEAK', 'drei von vier: klein, GROSS, Ziffer, Sonderzeichen']].forEach(function (r) {
        // Haken-Liste (E04): der Kreis wird neongrün, sobald die Regel erfüllt ist (Stil in konto.css).
        list.appendChild(el('li', {'data-ok': problems.indexOf(r[0]) === -1 ? 'true' : 'false', text: r[1]}));
      });
    }
    input.addEventListener('input', update);
    update();
  }

  function requireSession() {
    return A.get('/v1/session').then(function (r) {
      if (r.ok && r.data && r.data.authenticated) return r.data.user;
      if (r.state === 'ACCOUNTS_NOT_CONFIGURED') { unavailable(); return null; }
      forward('/konto/anmelden/?next=' + encodeURIComponent(window.location.pathname));
      return null;
    });
  }

  // Tarifwahl "Pro" ueberdauert Registrierung und E-Mail-Bestaetigung (gleiches Geraet, 7 Tage).
  // Kein Geheimnis: entscheidet nur, ob nach der Anmeldung die Pro-Bestaetigung erscheint.
  var CHOICE = 'vu-plan-choice-v1';
  function rememberChoice(plan) { try { localStorage.setItem(CHOICE, JSON.stringify({plan: plan, at: Date.now()})); } catch (e) { /* leer */ } }
  function forgetChoice() { try { localStorage.removeItem(CHOICE); } catch (e) { /* leer */ } }
  function pendingChoice() {
    try {
      var c = JSON.parse(localStorage.getItem(CHOICE) || 'null');
      if (c && c.plan === 'pro' && Date.now() - c.at < 7 * 864e5) return 'pro';
      if (c) localStorage.removeItem(CHOICE);
    } catch (e) { /* leer */ }
    return null;
  }

  function planBadge(ent) {
    var plan = (ent && ent.plan_id) || 'free';
    var names = {free: 'Free', plus: 'Plus', pro: 'Pro'};
    return el('span', {className: 'ka-badge', 'data-tone': plan === 'free' ? 'muted' : null, text: names[plan] || plan});
  }

  // ------------------------------------------------------------ Seiten
  var views = {};

  // Ziele nach der Anmeldung in Worten (E05): Grund bei Deep Link und Karte „Danach geht es weiter zu …“.
  var DESTINATIONS = {'/konto/watchlist/': ['deine Watchlist zu sehen', 'Deine Watchlist mit allen Kennzahlen'],
    '/mein-dashboard/': ['deine Watchlist zu sehen', 'Deine Watchlist in Mein Bereich'], '/konto/tarife/': ['deinen Tarif zu sehen', 'Tarife in deinem Konto'],
    '/konto/abo/': ['dein Abonnement zu sehen', 'Dein Abonnement'], '/konto/einstellungen/': ['deine Einstellungen zu sehen', 'Deine Einstellungen'],
    '/konto/kuendigen/': ['einen Vertrag zu kündigen', 'Verträge kündigen']};
  function loginTargets() {
    var next = A.safePath(param('next')), known = next && DESTINATIONS[next];
    if (next && next !== '/konto/' && next !== A.HOME) {
      $('ka-reason').hidden = false;
      $('ka-reason-title').textContent = 'Melde dich an, um ' + (known ? known[0] : 'diese Seite zu sehen') + '.';
      $('ka-login-title').textContent = 'Anmelden';
      $('ka-login-lead').hidden = true;
      $('ka-after').hidden = true;
      return;
    }
    if (pendingChoice() === 'pro') { $('ka-after').href = A.PRO_CONFIRM; $('ka-after-text').textContent = 'Pro bestätigen: Preis und Laufzeit prüfen, dann Zahlung bei Stripe'; }
  }

  views.login = function () {
    showStatusParam();
    if (!A.available()) return unavailable();
    // Bestaetigungslink auf einem anderen Geraet: die Tarifwahl kommt ueber den Link mit.
    if (param('plan') === 'pro') rememberChoice('pro');
    loginTargets();
    // App-Rahmen: es gibt genau eine Anmeldung, die native der Shell (Face ID, Keychain). Mit Sitzung geht es weiter zum Ziel.
    if (A.inApp()) {
      $('ka-login').hidden = true; if ($('ka-after')) $('ka-after').hidden = true;
      notice('In der App meldest du dich im Bereich „Konto“ der App an.', 'info');
      var opened = false;
      A.appToken().then(function (token) { if (token) return continueSignedIn({next: param('next')}); opened = A.openNativeAccount(); });
      // Die Shell zeigt den Rahmen wieder (vu:nav-query): ohne Anmeldung gibt es hier nichts zu tun, also gleich eine Seite weiter zurueck.
      window.addEventListener('message', function (e) {
        if (!opened || e.source !== window.parent || !e.data || e.data.type !== 'vu:nav-query') return;
        opened = false;
        A.appToken().then(function (token) { if (token) continueSignedIn({next: param('next')}); else if (window.VUGestures) window.VUGestures.back(); });
      });
      return;
    }
    $('ka-login').addEventListener('submit', function (e) {
      e.preventDefault();
      var email = $('email').value.trim(), pw = $('password').value, btn = e.submitter || this.querySelector('button[type=submit]');
      if (!A.emailValid(email)) { $('email').setAttribute('aria-invalid', 'true'); return notice(A.message('EMAIL_INVALID'), 'error'); }
      busy(btn, true);
      A.post('/v1/auth/login', {email: email, password: pw}).then(function (r) {
        if (r.ok) return continueSignedIn({next: param('next')});
        busy(btn, false);
        $('password').value = '';
        // Fehler direkt am Formular: beide Felder markiert, „Passwort zurücksetzen“ als Knopf (E05-b).
        if (r.state === 'INVALID_CREDENTIALS') {
          $('email').setAttribute('aria-invalid', 'true'); $('password').setAttribute('aria-invalid', 'true');
          $('ka-reset').hidden = false;
          return notice('E-Mail oder Passwort stimmt nicht. Prüfe die Eingabe oder setze dein Passwort zurück.', 'error');
        }
        fail(r);
      });
    });
  };

  // Schrittanzeige (E04/E06): 1 Konto · 2 E-Mail · 3 Pro bestätigen (nur bei Pro-Wahl).
  function steps(now, pro) {
    var list = $('ka-steps');
    if (!list) return;
    Array.prototype.forEach.call(list.children, function (li, i) {
      if (li.hasAttribute('data-pro')) li.hidden = !pro;
      li.className = i < now ? 'is-done' : i === now ? 'is-now' : '';
    });
  }

  views.register = function () {
    if (!A.available()) return unavailable();
    if (param('plan') === 'pro') rememberChoice('pro');
    if (param('plan') === 'free') forgetChoice();
    var pro = pendingChoice() === 'pro';
    $('ka-plan-hint').hidden = !pro;
    steps(0, pro);
    $('ka-plan-free').addEventListener('click', function () {
      forgetChoice(); pro = false;
      $('ka-plan-hint').hidden = true; steps(0, false);
      notice('Du startest mit Free. Pro kannst du später jederzeit im Konto wählen.', 'ok');
    });
    passwordHints($('password'), $('pw-rules'));
    // Newsletter nur anbieten, wenn er eingerichtet ist (freiwillig, nicht vorausgewaehlt). Pro-Preis nur aus GET /v1/plans.
    A.get('/v1/plans').then(function (r) {
      if (r.ok && r.data && r.data.newsletter) $('newsletter-field').hidden = false;
      var p = r.ok && r.data && (r.data.plans || []).filter(function (x) { return x.id === 'pro'; })[0];
      var month = p && (p.prices || []).filter(function (x) { return x.interval === 'month'; })[0];
      $('ka-plan-price').textContent = month ? A.money(month.unitAmount, month.currency) + ' / Monat' : '';
    });
    $('ka-register-change').addEventListener('click', function () {
      $('ka-register-done').hidden = true; $('ka-register').hidden = false; steps(0, pro); $('email').focus();
    });
    $('ka-register').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]');
      var email = $('email').value.trim(), pw = $('password').value;
      if (!A.emailValid(email)) return notice(A.message('EMAIL_INVALID'), 'error');
      var problems = A.passwordProblems(pw);
      if (problems.length) return notice(A.message(problems[0]), 'error');
      if (!$('terms').checked) return notice(A.message('TERMS_REQUIRED'), 'error');
      busy(btn, true);
      A.post('/v1/auth/signup', {email: email, password: pw, displayName: $('display-name').value.trim() || null,
        acceptTerms: true, newsletter: !$('newsletter-field').hidden && $('newsletter').checked,
        plan: pendingChoice() === 'pro' ? 'pro' : null}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        $('ka-register').hidden = true;
        $('ka-plan-hint').hidden = true;
        $('ka-register-done').hidden = false;
        $('ka-register-done').querySelector('[data-email]').textContent = email;
        steps(1, pro);
        notice('');
      });
    });
  };

  views.forgot = function () {
    showStatusParam();
    if (!A.available()) return unavailable();
    $('ka-forgot').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]'), email = $('email').value.trim();
      if (!A.emailValid(email)) return notice(A.message('EMAIL_INVALID'), 'error');
      busy(btn, true);
      A.post('/v1/auth/recover', {email: email}).then(function (r) {
        busy(btn, false);
        if (!r.ok && r.state !== 'CHECK_EMAIL') return fail(r);
        notice('Wenn es zu ' + email + ' ein Konto gibt, ist ein Link zum Zurücksetzen unterwegs. Er gilt eine Stunde und funktioniert auf diesem Gerät.', 'ok');
        this.reset();
      }.bind(this));
    });
  };

  views['new-password'] = function () {
    if (!A.available()) return unavailable();
    passwordHints($('password'), $('pw-rules'));
    A.get('/v1/session').then(function (r) {
      if (!(r.ok && r.data.authenticated)) {
        notice(A.statusMessage('link_expired').text, 'error');
        disableForms();
      }
    });
    $('ka-new-password').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]'), pw = $('password').value;
      var problems = A.passwordProblems(pw);
      if (problems.length) return notice(A.message(problems[0]), 'error');
      if (pw !== $('password-repeat').value) return notice('Die beiden Passwörter stimmen nicht überein.', 'error');
      busy(btn, true);
      A.post('/v1/auth/password', {password: pw}).then(function (r) {
        busy(btn, false);
        if (r.ok) return forward('/konto/?status=password_changed');
        fail(r);
      });
    });
  };

  // Persoenliche Watchlist: Darstellung in konto/watchlist.js (eigene Datei, nur auf dieser Seite geladen).
  views.watchlist = function () {
    showStatusParam();
    if (!A.available()) return unavailable();
    requireSession().then(function (user) {
      if (!user) return;
      if (window.VUWatchlistPage) window.VUWatchlistPage.start(A, notice);
      // App-Konzept 2: wie /mein-dashboard/ und /konto/ mit Dock („Ich“), sobald die Sitzung steht.
      if (window.VUNavigation) window.VUNavigation.dock({});
    });
  };

  /* „Deine App“ (E07): Erfahrung und Ziel aus dem ersten Start (willkommen/start/prefs.js; Konto zuerst,
     Gerätewahl einmal übernommen, Z1: settings.experienceLevel/goal), Darstellung wie im Menü (VUTheme)
     und im Konto (PATCH /v1/me settings.appearance, bestehende Einstellung). */
  function appSettings(me) {
    var S = window.VUStart;
    if (S) {
      var eff = S.effective(me);
      var paintMode = function (m) { Array.prototype.forEach.call($('ka-mode').children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-mode') === m)); }); };
      paintMode(eff.mode);
      $('ka-mode').addEventListener('click', function (e) {
        var b = e.target.closest('[data-mode]'); if (!b) return;
        var m = b.getAttribute('data-mode');
        S.write({mode: m}); paintMode(m);
        A.patch('/v1/me', {settings: {experienceLevel: m}}).then(function (r) { if (r.ok) notice('Erfahrung im Konto gespeichert.', 'ok'); else fail(r); });
      });
      if (eff.goal) $('ka-goal').textContent = S.GOALS[eff.goal].title;
    } else $('ka-mode').hidden = true;
    /* Ohne gespeicherte Angabe zeigt die Auswahl, was auf diesem Gerät gilt (Standard hell). */
    var theme = (me.settings && me.settings.appearance) || (window.VUTheme && window.VUTheme.choice ? window.VUTheme.choice() : 'light');
    var paintTheme = function (t) { Array.prototype.forEach.call($('ka-theme').children, function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-theme') === t)); }); };
    paintTheme(theme);
    $('ka-theme').addEventListener('click', function (e) {
      var b = e.target.closest('[data-theme]'); if (!b) return;
      var t = b.getAttribute('data-theme');
      paintTheme(t);
      /* „Wie Gerät“: der Rahmen merkt sich die Wahl und folgt dem Gerät (assets/site-navigation.js, VUTheme.set('system')). */
      if (window.VUTheme && window.VUTheme.set) window.VUTheme.set(t);
      A.patch('/v1/me', {settings: {appearance: t}}).then(function (r) { if (!r.ok) fail(r); });
    });
  }

  views.account = function () {
    showStatusParam();
    if (!A.available()) return unavailable();
    requireSession().then(function (user) {
      if (!user) return;
      // Pro gewaehlt (vor der Registrierung): Die Wahl steht lokal, im Konto und, ueber den Bestaetigungslink, als ?plan=pro.
      if (param('plan') === 'pro') rememberChoice('pro');
      return A.get('/v1/me').then(function (r) {
        if (!r.ok) return fail(r);
        var d = r.data;
        // Direkt nach der E-Mail-Bestaetigung: Pro-Bestaetigung bzw. Willkommensseite statt Kontoverwaltung.
        if (param('status') === 'verified') return forward(A.nextAfterSignIn({me: d, localChoice: pendingChoice(), verified: true}));
        var name = d.profile && d.profile.displayName;
        $('ka-hello').textContent = name || 'Mein Konto';
        // Profil (E07): Initialen, Anzeigename, E-Mail, Mitglied seit.
        var initials = String(name || d.user.email || '').split(/[\s@._-]+/).filter(Boolean).slice(0, 2).map(function (w) { return w.charAt(0).toUpperCase(); }).join('');
        $('ka-initials').textContent = initials || '–';
        var since = d.profile && d.profile.createdAt ? new Date(d.profile.createdAt) : null;
        $('ka-profile-sub').textContent = d.user.email + (since && !isNaN(since) ? ' · Mitglied seit ' + since.toLocaleDateString('de-DE', {month: 'short', year: 'numeric'}) : '');
        var dl = $('ka-account-facts');
        dl.textContent = '';
        [['E-Mail', d.user.email], ['Mitglied seit', A.date(d.profile && d.profile.createdAt)]].forEach(function (row) {
          dl.appendChild(el('dt', {text: row[0]}));
          dl.appendChild(el('dd', {text: row[1] || '–'}));
        });
        // Tarif-Karte: bei Pro „Abonnement verwalten“.
        var plan = (d.entitlements && d.entitlements.plan_id) || 'free', names = {free: 'Free', plus: 'Plus', pro: 'Pro'};
        $('ka-plan-name').textContent = names[plan] || plan;
        $('ka-plan-sub').textContent = plan === 'free' ? 'kostenlos, ohne Laufzeit' : 'monatlich, kündbar zum Ende des bezahlten Monats';
        if (plan !== 'free') { $('ka-plan-go').href = '/konto/abo/'; $('ka-plan-go').textContent = 'Abonnement verwalten'; }
        $('ka-sub-line').textContent = plan === 'free' ? 'Kein Abo · Free' : names[plan] + ' aktiv';
        var st = d.settings || {};
        $('ka-currency').textContent = st.displayCurrency === 'EUR' ? '$ / €' : st.displayCurrency || 'Listing';
        var NEWS = {confirmed: 'Du erhältst den Newsletter', pending: 'Bitte Link in der E-Mail bestätigen', requested: 'Bestätigungs-E-Mail unterwegs'};
        $('ka-news-line').textContent = d.newsletter && d.newsletter.available === false ? 'Noch nicht verfügbar' : NEWS[d.newsletter && d.newsletter.status] || 'Freiwillig, Double-Opt-in';
        (window.VUStart ? window.VUStart.adopt(A, d) : Promise.resolve(d)).then(appSettings);
        // Offene Pro-Wahl: eindeutig fortsetzen oder verwerfen, keine automatische Umleitung bei jedem Besuch.
        var pending = A.proPending(d, pendingChoice());
        $('ka-pro-pending').hidden = !pending;
        if (pending) {
          $('ka-pro-dismiss').addEventListener('click', function () {
            busy(this, true);
            forgetChoice();
            savePlanIntent(null).then(function () { $('ka-pro-pending').hidden = true; notice('Du nutzt Vision Universe mit Free.', 'ok'); });
          });
        }
        $('ka-account').hidden = false;
        $('ka-loading').hidden = true;
        if (window.VUNavigation) window.VUNavigation.dock({});
      });
    });
    $('ka-logout').addEventListener('click', function () {
      busy(this, true);
      forgetWatchlist();
      forgetChoice();
      // App-Rahmen: abgemeldet wird nativ (Shell), nicht ueber ein Cookie.
      if (A.inApp()) { busy(this, false); return A.openNativeAccount(); }
      A.post('/v1/auth/logout').then(function () { forward('/konto/anmelden/'); });
    });
  };

  views.subscription = function () {
    if (!A.available()) return unavailable();
    if (param('checkout') === 'success') notice('Danke! Deine Zahlung wird bestätigt …', 'ok');
    requireSession().then(function (user) {
      if (!user) return;
      var tries = 0;
      (function load() {
        A.get('/v1/me/billing').then(function (r) {
          if (!r.ok) return fail(r);
          var d = r.data;
          // Nach dem Checkout kann die Bestaetigung (Webhook) ein paar Sekunden brauchen. Pro gilt erst,
          // wenn die Datenbank es aus einem verifizierten Stripe-Ereignis kennt - der Ruecksprung allein zaehlt nicht.
          if (param('checkout') === 'success' && d.entitlements.plan_id === 'free' && tries++ < 10) return setTimeout(load, 1500);
          renderSubscription(d);
          if (param('checkout') !== 'success') return;
          if (d.entitlements.plan_id !== 'free') {
            forgetChoice();
            notice('Dein Abonnement ist aktiv. Willkommen bei Vision Universe Pro – es geht weiter zur Startseite …', 'ok');
            return setTimeout(function () { forward(A.HOME + '?konto=pro'); }, 1600);
          }
          var waiting = (d.subscriptions || []).some(function (s) { return s.status === 'incomplete'; });
          notice(waiting ? 'Deine Zahlung wird noch bestätigt. Bei SEPA-Lastschrift kann das einige Werktage dauern. Bis dahin nutzt du Vision Universe mit Free; Pro gilt automatisch, sobald Stripe die Zahlung bestätigt.'
            : 'Die Zahlung ist noch nicht bestätigt. Das kann einige Minuten dauern – du bekommst eine E-Mail von Stripe. Bis dahin gilt Free.', 'info');
          $('ka-sub').appendChild(el('div', {className: 'ka-actions'}, [el('a', {className: 'ka-btn ka-btn--secondary', href: A.HOME, text: 'Zur Willkommensseite'})]));
        });
      })();
    });
  };

  function renderSubscription(d) {
    var current = (d.subscriptions || []).filter(function (s) { return ['active', 'trialing', 'past_due', 'in_grace_period', 'incomplete'].indexOf(s.status) !== -1; })[0];
    var box = $('ka-sub');
    box.textContent = '';
    box.appendChild(el('h2', {text: 'Aktueller Tarif'}));
    var dl = el('dl', {className: 'ka-kv'});
    function row(k, v) { dl.appendChild(el('dt', {text: k})); dl.appendChild(el('dd', {}, [v])); }
    row('Tarif', planBadge(d.entitlements));
    if (current) {
      row('Status', el('span', {className: 'ka-badge', 'data-tone': current.status === 'active' || current.status === 'trialing' ? null : 'warn',
        text: A.subscriptionStatus(current.status)}));
      row('Laufzeit', current.interval === 'year' ? 'jährlich' : 'monatlich');
      row(current.cancelAtPeriodEnd ? 'Endet am' : 'Nächste Verlängerung', A.date(current.currentPeriodEnd));
      row('Bezahlt über', {stripe: 'Vision Universe (Stripe)', apple: 'App Store', google: 'Google Play'}[current.provider] || current.provider);
    } else {
      row('Status', 'Kein laufendes Abonnement');
    }
    box.appendChild(dl);
    if (current && current.cancelAtPeriodEnd) {
      box.appendChild(el('p', {className: 'ka-hint', text: 'Gekündigt: Bis zum Ende der bezahlten Zeit bleibt alles wie bisher, danach gilt automatisch Free. Es wird nichts mehr abgebucht.'}));
    }
    if (current && (current.status === 'past_due' || current.status === 'in_grace_period')) {
      box.appendChild(el('p', {className: 'ka-notice', 'data-kind': 'error',
        text: 'Die letzte Zahlung ist fehlgeschlagen. Bitte aktualisiere deine Zahlungsmethode, damit dein Zugang erhalten bleibt.'}));
    }
    var actions = el('div', {className: 'ka-actions'});
    if (current && current.provider === 'stripe') {
      var portal = el('button', {className: 'ka-btn', type: 'button', text: 'Zahlung, Rechnungen und Kündigung verwalten'});
      portal.addEventListener('click', function () {
        busy(portal, true);
        A.post('/v1/billing/portal').then(function (r) {
          busy(portal, false);
          var url = r.ok && A.safePaymentUrl(r.data.url);
          if (url) return window.location.assign(url);
          fail(r);
        });
      });
      actions.appendChild(portal);
    } else if (!current) {
      actions.appendChild(el('a', {className: 'ka-btn', href: '/konto/tarife/', text: 'Tarif wählen'}));
    }
    if (!d.billingAvailable) actions.appendChild(el('p', {className: 'ka-muted', text: A.message('BILLING_NOT_CONFIGURED')}));
    box.appendChild(actions);

    var inv = $('ka-invoices');
    inv.textContent = '';
    inv.appendChild(el('h2', {text: 'Rechnungen und Zahlungen'}));
    if (!(d.invoices || []).length) { inv.appendChild(el('p', {className: 'ka-muted', text: 'Noch keine Rechnungen.'})); }
    else {
      var tbody = el('tbody');
      d.invoices.forEach(function (i) {
        var url = i.url && /^https:\/\//.test(i.url) ? i.url : null;
        tbody.appendChild(el('tr', {}, [el('td', {text: A.date(i.issuedAt)}), el('td', {text: i.number || '–'}),
          el('td', {text: {paid: 'bezahlt', open: 'offen', void: 'storniert', uncollectible: 'uneinbringlich', draft: 'Entwurf'}[i.status] || i.status}),
          el('td', {className: 'num', text: A.money(i.status === 'paid' ? i.amountPaid : i.amountDue, i.currency)}),
          el('td', {}, [url ? el('a', {className: 'ka-link', href: url, target: '_blank', rel: 'noopener noreferrer', text: 'Ansehen'}) : '–'])]));
      });
      inv.appendChild(el('div', {className: 'ka-table-wrap'}, [el('table', {className: 'ka-table'}, [
        el('thead', {}, [el('tr', {}, ['Datum', 'Nummer', 'Status', 'Betrag', 'Beleg'].map(function (h) { return el('th', {scope: 'col', text: h}); }))]), tbody])]));
    }
  }

  // Tarife und Pro-Bestellbestaetigung. Ablauf der Bestaetigung (A.checkoutState):
  //   loading     Buchbarkeit wird geprueft (nichts bedienbar, Hinweis sichtbar)
  //   ready       Pflicht-Checkbox bedienbar; "Weiter zur Zahlung" erst nach dem Haken
  //   not-open    Konto ohne Tester-Freigabe: eigene Erklaerung statt Checkbox, "Mit Free weiter"
  //   unavailable/no-price  Abrechnung bzw. Preis nicht verfuegbar: Erklaerung statt Checkbox
  // Die Checkbox wird nie wegen der Berechtigung gesperrt (frueherer Fehler: gesperrte Checkbox ohne
  // sichtbaren Grund, die Meldung stand ausserhalb des Bildschirms ueber der Bestaetigung).
  views.plans = function () {
    showStatusParam();
    if (!A.available()) return unavailable();
    var canceled = param('checkout') === 'canceled';
    if (canceled) {
      forgetChoice();
      notice('Der Bezahlvorgang wurde abgebrochen. Es wurde nichts berechnet, dein Konto bleibt Free. Möchtest du Pro doch abschließen, wähle unten „Pro auswählen“.', 'info');
    }
    var proPrice = null, me = null, signedIn = false, loaded = false, open = false;
    var confirmBox = $('ka-confirm'), terms = $('ka-confirm-terms'), pay = $('ka-checkout');
    // Bestellweg (E06): mit ?plan=pro nur die Bestellbestätigung, ohne Reiter und ohne zweite Tarifwahl.
    var order = param('plan') === 'pro' && !canceled;
    if (order) { document.documentElement.setAttribute('data-ka-order', ''); $('ka-confirm-title').textContent = 'Deine Bestellung'; }
    $('ka-ready-free').addEventListener('click', function () { $('ka-continue-free').click(); });

    $('ka-choose-free').addEventListener('click', forgetChoice);
    $('ka-choose-pro').addEventListener('click', function () {
      if (loaded && !signedIn) { rememberChoice('pro'); return go('/konto/registrieren/?plan=pro'); }
      // Ausdrueckliche Wahl (auch "Pro fortsetzen" nach einem Abbruch): im Konto merken, dann bestaetigen.
      if (signedIn) savePlanIntent('pro');
      openConfirm();
    });
    function syncPay() {
      pay.disabled = !terms.checked;
      $('ka-checkout-why').hidden = terms.checked;
    }
    terms.addEventListener('change', syncPay);
    terms.addEventListener('input', syncPay);
    pay.addEventListener('click', function () {
      if (!terms.checked) return notice(A.message('CHECKOUT_CONFIRMATION_REQUIRED'), 'error');
      busy(pay, true);
      A.post('/v1/billing/checkout', {price: proPrice.key, confirm: true}).then(function (r) {
        var url = r.ok && A.safePaymentUrl(r.data.url);
        if (url) return window.location.assign(url);
        busy(pay, false);
        syncPay();
        if (r.state === 'ALREADY_SUBSCRIBED') { confirmBox.hidden = true; return notice(A.message('ALREADY_SUBSCRIBED'), 'info'); }
        if (r.state === 'CHECKOUT_NOT_OPEN') { me = Object.assign({}, me, {checkoutAllowed: false}); return renderConfirm(); }
        fail(r);
      });
    });
    $('ka-continue-free').addEventListener('click', function () {
      busy(this, true);
      forgetChoice();
      (signedIn ? savePlanIntent(null) : Promise.resolve()).then(function () { go(A.HOME); });
    });

    Promise.all([A.get('/v1/plans'), A.get('/v1/session')]).then(function (rs) {
      var pro = rs[0].ok ? (rs[0].data.plans || []).filter(function (p) { return p.id === 'pro'; })[0] : null;
      proPrice = pro ? pro.prices.filter(function (x) { return x.interval === 'month'; })[0] || null : null;
      if (proPrice) {
        Array.prototype.forEach.call(document.querySelectorAll('[data-pro-price]'), function (n) { n.textContent = A.money(proPrice.unitAmount, proPrice.currency); });
      }
      signedIn = Boolean(rs[1].ok && rs[1].data && rs[1].data.authenticated);
      if (!signedIn) { loaded = true; return renderConfirm(); }
      // Abbruch bei Stripe: die Wahl auch im Konto verwerfen; "Pro fortsetzen" ist danach ein eigener Klick.
      return Promise.all([A.get('/v1/me'), canceled ? savePlanIntent(null) : null]).then(function (r2) {
        var r = r2[0];
        if (!r.ok) fail(r);
        me = r.ok ? r.data : null; loaded = true; render();
      });
    });

    function render() {
      var plan = me && me.entitlements ? me.entitlements.plan_id : 'free';
      Array.prototype.forEach.call(document.querySelectorAll('[data-plan]'), function (card) {
        card.setAttribute('data-current', String(card.getAttribute('data-plan') === plan));
      });
      var freeAction = $('ka-action-free');
      freeAction.textContent = '';
      freeAction.appendChild(el('span', {className: 'ka-badge', 'data-tone': plan === 'free' ? null : 'muted',
        text: plan === 'free' ? 'Dein Tarif' : 'Gilt nach Ende von Pro automatisch'}));
      if (plan !== 'free') {
        forgetChoice();
        var proAction = $('ka-action-pro');
        proAction.textContent = '';
        proAction.appendChild(el('span', {className: 'ka-badge', text: 'Dein Tarif'}));
        proAction.appendChild(el('a', {className: 'ka-btn ka-btn--block', href: '/konto/abo/', text: 'Abonnement verwalten'}));
        confirmBox.hidden = true;
        if (order) { $('ka-subscribed').hidden = false; document.documentElement.setAttribute('data-ka-subscribed', ''); }
        return;
      }
      // Pro vor der Registrierung gewaehlt (Adresse, dieses Geraet oder im Konto): direkt zur Bestaetigung,
      // keine zweite Tarifwahl. Nach einem Abbruch nur auf ausdruecklichen Klick.
      var wantsPro = !canceled && (param('plan') === 'pro' || A.proPending(me, pendingChoice()));
      if (wantsPro || open) openConfirm(); else renderConfirm();
    }
    function renderConfirm() {
      var state = A.checkoutState({loaded: loaded, signedIn: signedIn, me: me, price: proPrice});
      confirmBox.setAttribute('data-state', state);
      $('ka-confirm-loading').hidden = state !== 'loading';
      $('ka-confirm-ready').hidden = state !== 'ready';
      $('ka-confirm-blocked').hidden = ['not-open', 'unavailable', 'no-price'].indexOf(state) === -1;
      if (state === 'ready') { terms.disabled = false; syncPay(); }
      if (state === 'not-open') {
        $('ka-blocked-title').textContent = 'Pro ist für dein Konto noch nicht buchbar';
        $('ka-blocked-text').textContent = 'Pro befindet sich in einer internen Testphase und kann nur von freigeschalteten Testkonten abgeschlossen werden. Dein kostenloses Konto ist aktiv – mit allen freigegebenen Funktionen. Es wurde nichts bestellt und nichts berechnet.';
      } else if (state === 'unavailable' || state === 'no-price') {
        $('ka-blocked-title').textContent = 'Pro ist gerade nicht buchbar';
        $('ka-blocked-text').textContent = (state === 'unavailable' ? A.message('BILLING_NOT_CONFIGURED') : A.message('PRICE_NOT_AVAILABLE'))
          + ' Dein kostenloses Konto mit Free ist aktiv. Es wurde nichts berechnet.';
      }
      if (state === 'signed-out' && open) { rememberChoice('pro'); forward('/konto/registrieren/?plan=pro'); }
      if (state === 'subscribed') { confirmBox.hidden = true; if (order) { $('ka-subscribed').hidden = false; document.documentElement.setAttribute('data-ka-subscribed', ''); } }
      return state;
    }
    function openConfirm() {
      open = true;
      confirmBox.hidden = false;
      var state = renderConfirm();
      if (state === 'signed-out' || state === 'subscribed') return;
      var title = $('ka-confirm-title');
      if (title.scrollIntoView && !order) title.scrollIntoView({block: 'start'});
      title.focus({preventScroll: true});
    }
  };

  views.settings = function () {
    if (!A.available()) return unavailable();
    passwordHints($('new-password'), $('pw-rules'));
    requireSession().then(function (user) {
      if (!user) return;
      A.get('/v1/me').then(function (r) {
        if (!r.ok) return fail(r);
        var p = r.data.profile || {}, s = r.data.settings || {};
        $('display-name').value = p.displayName || '';
        $('appearance').value = s.appearance || 'system';
        $('currency').value = s.displayCurrency || 'EUR';
        $('experience').value = s.experienceLevel || 'beginner';
        renderNewsletter(r.data.newsletter);
        Array.prototype.forEach.call(document.querySelectorAll('[data-notification]'), function (c) {
          c.checked = Boolean((s.notifications || {})[c.getAttribute('data-notification')]);
        });
        $('ka-settings-wrap').hidden = false;
        $('ka-loading').hidden = true;
      });
    });

    $('ka-settings').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]'), notifications = {};
      Array.prototype.forEach.call(document.querySelectorAll('[data-notification]'), function (c) {
        if (c.checked) notifications[c.getAttribute('data-notification')] = true;
      });
      busy(btn, true);
      A.patch('/v1/me', {profile: {displayName: $('display-name').value.trim() || null}, settings: {appearance: $('appearance').value,
        displayCurrency: $('currency').value, experienceLevel: $('experience').value, notifications: notifications}}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        var mode = $('appearance').value;
        if ((mode === 'dark' || mode === 'light') && window.VUTheme && window.VUTheme.set) window.VUTheme.set(mode);
        notice('Gespeichert.', 'ok');
      });
    });

    // Newsletter: Stand der eigenen Einwilligung; Bestellung per Double-Opt-in, Abmeldung sofort.
    var NEWSLETTER_TEXT = {
      none: 'Du hast den Newsletter nicht bestellt.',
      withdrawn: 'Du hast den Newsletter abbestellt.',
      expired: 'Deine Bestellung wurde nicht bestätigt und ist verfallen.',
      failed: 'Die Bestellung konnte nicht gesendet werden. Bitte versuche es später erneut.',
      requested: 'Bestellt – die Bestätigungs-E-Mail ist unterwegs.',
      pending: 'Bestellt – bitte bestätige den Link in der E-Mail, die wir dir geschickt haben. Erst dann erhältst du den Newsletter.',
      confirmed: 'Du erhältst den Newsletter.'
    };
    var newsletterState = null;
    function renderNewsletter(n) {
      newsletterState = n || {available: false, status: 'none'};
      var active = ['requested', 'pending', 'confirmed'].indexOf(newsletterState.status) !== -1;
      $('ka-newsletter-status').textContent = NEWSLETTER_TEXT[newsletterState.status] || NEWSLETTER_TEXT.none;
      var btn = $('ka-newsletter-toggle');
      btn.hidden = !active && !newsletterState.available;
      btn.textContent = active ? 'Newsletter abbestellen' : 'Newsletter bestellen';
      if (!newsletterState.available && !active) $('ka-newsletter-status').textContent += ' Der Newsletter ist im Konto noch nicht verfügbar.';
    }
    $('ka-newsletter-toggle').addEventListener('click', function () {
      var btn = this, subscribe = ['requested', 'pending', 'confirmed'].indexOf((newsletterState || {}).status) === -1;
      busy(btn, true);
      A.post('/v1/me/newsletter', {subscribe: subscribe}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        renderNewsletter(r.data.newsletter);
        notice(subscribe ? 'Fast geschafft: Bitte bestätige den Link in der E-Mail.' : 'Du hast den Newsletter abbestellt.', 'ok');
      });
    });

    $('ka-password').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]'), pw = $('new-password').value;
      var problems = A.passwordProblems(pw);
      if (problems.length) return notice(A.message(problems[0]), 'error');
      busy(btn, true);
      A.post('/v1/auth/password', {password: pw, currentPassword: $('current-password').value}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        this.reset();
        notice(A.statusMessage('password_changed').text, 'ok');
      }.bind(this));
    });

    $('ka-export').addEventListener('click', function () {
      var btn = this;
      busy(btn, true);
      A.get('/v1/me/export').then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        var blob = new Blob([JSON.stringify(r.data, null, 2)], {type: 'application/json'});
        var a = el('a', {href: URL.createObjectURL(blob), download: 'vision-universe-konto.json'});
        document.body.appendChild(a);
        a.click();
        setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      });
    });

    $('ka-delete').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]');
      var typed = $('delete-confirm').value.trim().toUpperCase();
      if (typed !== 'LÖSCHEN' && typed !== 'LOESCHEN') return notice('Bitte tippe LÖSCHEN zur Bestätigung.', 'error');
      busy(btn, true);
      forgetWatchlist();
      A.post('/v1/me/delete', {confirm: 'LOESCHEN', currentPassword: $('delete-password').value}).then(function (r) {
        busy(btn, false);
        if (r.ok) return forward('/konto/anmelden/?status=deleted');
        fail(r);
      });
    });
  };

  views.cancel = function () {
    var signedIn = false;
    if (!A.available()) { unavailable(); return; }
    A.get('/v1/session').then(function (r) {
      signedIn = Boolean(r.ok && r.data.authenticated);
      if (!signedIn) return;
      return A.get('/v1/me/billing').then(function (b) {
        var sub = b.ok && (b.data.subscriptions || []).filter(function (s) { return ['active', 'trialing', 'past_due', 'in_grace_period'].indexOf(s.status) !== -1 && !s.cancelAtPeriodEnd; })[0];
        if (sub && sub.provider === 'stripe') {
          $('ka-cancel-signed-in').hidden = false;
          $('ka-cancel-sub').textContent = ({plus: 'Plus', pro: 'Pro'}[sub.plan] || sub.plan) + ' · ' + (sub.interval === 'year' ? 'jährlich' : 'monatlich') + ' · läuft bis ' + A.date(sub.currentPeriodEnd);
        }
      });
    });
    $('ka-cancel-now').addEventListener('click', function () {
      var btn = this;
      busy(btn, true);
      A.post('/v1/billing/cancel').then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        confirmation((r.data.state === 'CANCELED_AT_PERIOD_END'
          ? 'Dein Abonnement ist gekündigt und endet am ' + A.date(r.data.endsAt) + '. Bis dahin bleibt dein Zugang erhalten.'
          : 'Deine Kündigung ist eingegangen. Den Zeitpunkt der Vertragsbeendigung teilen wir dir unverzüglich mit.')
          + (r.data.emailSent ? ' Die Bestätigung ist per E-Mail unterwegs.' : ''), r.data);
      });
    });
    $('ka-cancel-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]'), email = $('cancel-email').value.trim();
      if (!A.emailValid(email)) return notice(A.message('EMAIL_INVALID'), 'error');
      if (!$('cancel-name').value.trim()) return notice(A.message('NAME_REQUIRED'), 'error');
      busy(btn, true);
      A.post('/v1/billing/cancellation-request', {email: email, fullName: $('cancel-name').value.trim(), reference: $('cancel-reference').value.trim(),
        kind: $('cancel-kind').value, reason: $('cancel-kind').value === 'extraordinary' ? $('cancel-reason').value.trim() : null}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        confirmation('Deine Kündigung ist eingegangen. ' + (r.data.emailSent
          ? 'Die Eingangsbestätigung mit dem Zeitpunkt der Vertragsbeendigung haben wir an ' + email + ' geschickt.'
          : 'Die Bestätigung per E-Mail an ' + email + ' reichen wir nach. Bitte speichere diese Seite als Nachweis.'), r.data);
      });
    });
    function confirmation(text, data) {
      $('ka-cancel-signed-in').hidden = true;
      $('ka-cancel-form').hidden = true;
      var box = $('ka-cancel-done');
      box.hidden = false;
      box.querySelector('[data-text]').textContent = text;
      box.querySelector('[data-received]').textContent = new Date(data.receivedAt).toLocaleString('de-DE');
      box.querySelector('[data-id]').textContent = data.confirmationId;
      box.querySelector('[data-mail]').textContent = data.emailSent ? 'versendet' : 'folgt (wird nachgereicht)';
      notice('');
    }
    $('cancel-kind').addEventListener('change', function () { $('cancel-reason-field').hidden = this.value !== 'extraordinary'; });
    $('ka-cancel-print').addEventListener('click', function () { window.print(); });
  };

  // ------------------------------------------------------------ Tarifverwaltung (nur Rolle pricing_admin)
  // Der Server entscheidet ueber die Berechtigung (403 NOT_PRICING_ADMIN); die Seite zeigt nur an, was er liefert.
  // Ablauf: Vorschau (nichts geaendert) -> Zusammenfassung -> Passwort + Bestaetigung -> Aenderung.
  views['pricing-admin'] = function () {
    if (!A.available()) return unavailable();
    var current = null, pending = null;
    var STATUS_TEXT = {applied: 'angewendet', failed: 'fehlgeschlagen', started: 'begonnen', stripe_created: 'unvollständig (wird bei Wiederholung abgeschlossen)'};
    function label(p) { return p.plan_id.charAt(0).toUpperCase() + p.plan_id.slice(1) + ', ' + (p.interval === 'year' ? 'jährlich' : 'monatlich'); }
    function cents(text) {
      var t = String(text || '').trim().replace(/\s|€/g, '');
      if (!/^\d{1,3}([.,]\d{1,2})?$/.test(t)) return null;
      var parts = t.replace(',', '.').split('.');
      return Number(parts[0]) * 100 + (parts[1] ? Number((parts[1] + '0').slice(0, 2)) : 0);
    }
    function row(cells) {
      return el('tr', {}, cells.map(function (c) { return el('td', {className: c.num ? 'num' : null, text: c.text}); }));
    }
    function render(d) {
      current = d;
      var byId = {};
      $('ka-loading').hidden = true;
      $('ka-pricing-wrap').hidden = false;
      $('pa-state').textContent = 'Modus: ' + (d.mode === 'live' ? 'Live' : 'Test') + ' · Checkout: ' + d.checkout +
        ' · Umsatzsteuer: ' + (d.tax === 'automatic' ? 'Stripe Tax (' + (d.stripeTax === 'ok' ? 'aktiv' : 'NICHT aktiv') + ')' : 'ohne Ausweis') +
        ' · Erlaubte Preise: ' + A.money(d.limits.min, 'EUR') + ' bis ' + A.money(d.limits.max, 'EUR');
      var body = $('pa-prices'), sel = $('pa-price');
      body.textContent = '';
      sel.textContent = '';
      d.prices.forEach(function (p) {
        byId[p.id] = p;
        var s = d.stripe[p.id];
        var stripe = !p.active ? '–' : !s ? 'nicht geprüft' : s.error ? 'nicht lesbar'
          : (s.matches ? 'stimmt überein' : 'ABWEICHUNG (' + A.money(s.amount, 'EUR') + ')') + (s.taxBehavior === 'inclusive' ? ', inkl. USt' : ', NICHT inkl. USt');
        body.appendChild(row([{text: label(p)}, {text: A.money(p.unit_amount, p.currency), num: true},
          {text: p.active ? 'aktiv (neue Abschlüsse)' : 'früher'}, {text: String(p.subscribers), num: true}, {text: stripe}]));
        if (p.active && p.provider === 'stripe') sel.appendChild(el('option', {value: p.id, text: label(p) + ' – ' + A.money(p.unit_amount, p.currency)}));
      });
      var log = $('pa-log');
      log.textContent = '';
      if (!d.changes.length) log.appendChild(row([{text: 'Noch keine Änderung.'}, {text: ''}, {text: ''}, {text: ''}, {text: ''}]));
      d.changes.forEach(function (c) {
        var p = byId[c.plan_price_id];
        log.appendChild(row([{text: new Date(c.created_at).toLocaleString('de-DE')}, {text: p ? label(p) : c.plan_price_id},
          {text: A.money(c.old_amount, 'EUR'), num: true}, {text: A.money(c.new_amount, 'EUR'), num: true},
          {text: (STATUS_TEXT[c.status] || c.status) + (c.error ? ' (' + c.error + ')' : '')}]));
      });
    }
    function load() {
      return A.get('/v1/admin/pricing').then(function (r) {
        $('ka-loading').hidden = true;
        if (r.ok) return render(r.data);
        disableForms();
        fail(r);
      });
    }
    function reset() {
      pending = null;
      $('pa-apply-form').hidden = true;
      $('pa-apply-form').reset();
    }
    requireSession().then(function (user) { if (user) load(); });

    $('pa-preview-form').addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = this.querySelector('button[type=submit]');
      var amount = cents($('pa-amount').value);
      if (amount === null || !current || amount < current.limits.min || amount > current.limits.max) return notice(A.message('AMOUNT_INVALID'), 'error');
      reset();
      busy(btn, true);
      A.post('/v1/admin/pricing/preview', {price: $('pa-price').value, amount: amount}).then(function (r) {
        busy(btn, false);
        if (!r.ok) return fail(r);
        pending = r.data;
        var list = $('pa-summary');
        list.textContent = '';
        r.data.summary.forEach(function (line) { list.appendChild(el('li', {text: line})); });
        $('pa-warnings').hidden = !r.data.warnings.length;
        $('pa-warnings').textContent = r.data.warnings.join(' ');
        $('pa-apply-form').hidden = false;
        notice('Vorschau erstellt. Es wurde noch nichts geändert.', 'info');
        $('pa-password').focus();
      });
    });
    $('pa-cancel').addEventListener('click', function () { reset(); notice('Abgebrochen. Es wurde nichts geändert.', 'info'); });
    $('pa-apply-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!pending) return;
      if (!$('pa-confirm').checked) return notice('Bitte bestätige, dass du die Zusammenfassung geprüft hast.', 'error');
      var btn = this.querySelector('button[type=submit]');
      busy(btn, true);
      // Wiederholen (z. B. nach Zeitueberschreitung) schickt dieselbe Vorgangs-ID: der Server fuehrt nichts doppelt aus.
      A.post('/v1/admin/pricing/apply', {price: pending.price, amount: pending.amount, changeId: pending.changeId,
        expectedProviderPriceId: pending.expectedProviderPriceId, password: $('pa-password').value, confirm: true}, {timeoutMs: 30000}).then(function (r) {
        busy(btn, false);
        $('pa-password').value = '';
        if (!r.ok) return fail(r);
        var c = r.data.change;
        reset();
        $('pa-amount').value = '';
        notice('Preis geändert: ' + A.money(c.from, 'EUR') + ' → ' + A.money(c.to, 'EUR') + '. Neue Abschlüsse zahlen den neuen Preis (Preisseite spätestens nach 5 Minuten).', 'ok');
        load();
      });
    });
  };

  // ------------------------------------------------------------ Interne Backtest-Vorschau (nur Rolle backtest_reviewer)
  // Entwurf, nicht verlinkt. Der Server entscheidet ueber Aktivierung (404 PREVIEW_NOT_ACTIVATED) und Rolle
  // (403 NOT_BACKTEST_REVIEWER); Anzeige und Auswahl in konto/admin/backtests/review.js. Ohne Sitzung keine Anfrage.
  views['backtest-review'] = function () {
    if (!A.available()) return unavailable();
    if (!window.VUBacktestReview) return;
    window.VUBacktestReview.start({api: A, doc: document, requireSession: requireSession, notice: notice, disableForms: disableForms});
  };

  // Navigation innerhalb des Kontos: aktuelle Seite markieren.
  Array.prototype.forEach.call(document.querySelectorAll('.ka-nav a'), function (a) {
    if (a.getAttribute('href') === window.location.pathname) a.setAttribute('aria-current', 'page');
  });

  if (A && views[view]) views[view]();
})();
