/* Home (/willkommen/): erste Seite nach dem Einstieg und Ziel des Dock-Platzes „Home“. Aufbau nach dem freigegebenen Prototyp
   (Owner 28.12.2026): große Bühne zum Wischen (Leitsatz, dann sechs Werkzeuge), „Alle Bereiche“, „Deine Aktien“ (nur mit Konto und
   Einträgen), „In 30 Sekunden erklärt“ (config/stories.json) und je Gruppe die Werkzeuge mit direkten Wegen in ihre Unterseiten.
   Home erklärt die App und führt schnell hinein; Kurse, Marktlage und Artikel stehen in Discover, Insights und News.
   Das Marktbriefing öffnet weiter über /willkommen/#marktbriefing (Menü „Insights → Marktbriefing“).
   stories.json und news.json werden von Hand gepflegt; die Prüfregeln liegen in validateStories() und validateNews()
   und laufen in willkommen/tests. „Gesehen“ merkt sich der Browser je Video und Fassung (rev).
   Home folgt der gemerkten Wahl Hell/Dunkel wie jede Seite, ohne Wahl hell. */
(function (global) {
  'use strict';
  var BRIEFING = '/willkommen/config/marktbriefing.json', BRIEFING_BASE = 'https://www.visionuniverse.de/marktbriefing/';
  var STORIES = '/willkommen/config/stories.json', HINWEIS = '/willkommen/config/hinweis.json', HINWEIS_KEY = 'vu-home-hinweis-v1', BILD = '/assets/einstieg/';
  var SEEN_KEY = 'vu-welcome-seen-v1', WATCH_KEY = 'vu-home-watch-v1', ICONS = '/assets/product-icons.svg#';
  var MIN_S = 15, MAX_S = 45;

  /* Die 13 Werkzeuge: Frage, Satz, Kurzsatz auf der Karte, Bild der App (assets/einstieg), Video (Id aus stories.json) und direkte
     Wege in die Unterseiten. Die Wege sind die Einträge des Menüs (assets/site-navigation.js), geprüft in willkommen/tests. */
  var AREAS = {
    discover: { name: 'Discover', href: '/discover/#/', frage: 'Was bewegt die Börse heute?', text: 'Themen, Listen und einzelne Firmen zum Stöbern. Ein guter Anfang, wenn du noch keine bestimmte Aktie im Kopf hast.', kurz: 'Stöbern nach Themen, Listen und Firmen.', video: 'discover',
      sub: [['Themen', '/discover/#/welten'], ['Strategien', '/discover/#/strategien'], ['Märkte', '/discover/#/maerkte'], ['Watchlist', '/discover/#/watchlist']] },
    screener: { name: 'Screener', href: '/screener/', frage: 'Welche Aktien erfüllen meine Bedingungen?', text: 'Du legst fest, was dir wichtig ist, zum Beispiel wachsender Umsatz. Die App zeigt alle Firmen, die das erfüllen.', kurz: 'Aktien nach deinen eigenen Regeln finden.', video: 'screener',
      sub: [['Neuer Filter', '/screener/?view=build'], ['Treffer', '/screener/?view=results'], ['Gespeichert', '/screener/?view=saved'], ['Watchlist', '/screener/?view=watchlist']] },
    reports: { name: 'Reports', href: '/reports/', frage: 'Wie sieht meine Liste als Report aus?', text: 'Aus deinen Bedingungen wird ein fertiges Heft mit Erklärungen, als PDF zum Lesen und Speichern.', kurz: 'Deine Liste als fertiges PDF-Heft.', video: null,
      sub: [['Report bauen', '/reports/#/b/eyJ3byI6ImFsbCIsIkwiOnt9LCJidyI6bnVsbCwibiI6MjUsInQiOiIifQ']] },
    reels: { name: 'Reels', href: '/reels/', frage: 'Wie verdient die Firma ihr Geld?', text: 'Eine Firma in rund zwei Minuten: was sie macht, womit sie verdient und wie die Zahlen aussehen.', kurz: 'Eine Firma in zwei Minuten verstehen.', video: null,
      sub: [['Musterbeispiele', '/reels/#beispiele'], ['Reel suchen', '/reels/#suche']] },
    atlas: { name: 'KI', href: '/ask/', bild: 'ai', titel: 'Frag die KI', frage: 'Kann ich einfach fragen?', text: 'Du fragst in deinen Worten. Die App rechnet mit echten Daten und nennt die Quelle.', kurz: 'In deinen Worten fragen. Antwort mit Quelle.', video: 'atlas',
      sub: [['Frage stellen', '/ask/']] },
    fundamental: { name: 'Fundamental', href: '/fundamental/#/', frage: 'Verdient die Firma wirklich Geld?', text: 'Umsatz, Gewinn und Schulden aus den Geschäftsberichten, mit einer Erklärung zu jeder Zahl.', kurz: 'Umsatz, Gewinn und Schulden, einfach erklärt.', video: 'fundamental',
      sub: [['Ranglisten', '/fundamental/#/ranglisten'], ['Branchen', '/fundamental/#/branchen'], ['Suchen', '/fundamental/#/suche'], ['Methodik', '/fundamental/#/methodik']] },
    technical: { name: 'Technical', href: '/technical/#/', frage: 'Was zeigt der Chart?', text: 'Trends und Muster im Kursverlauf, automatisch erkannt und eingezeichnet.', kurz: 'Trends und Muster im Chart, automatisch erkannt.', video: 'technical',
      sub: [['Chart Studio', '/technical/#/chart'], ['Muster', '/technical/#/muster'], ['Ideen', '/technical/ideen/'], ['Lernen', '/technical/#/lernen']] },
    quant: { name: 'Quant', href: '/quant/', frage: 'Wie gut ist die Aktie im Vergleich?', text: 'Jede Aktie wird mit allen anderen verglichen, zum Beispiel bei Wachstum und Bewertung.', kurz: 'Jede Aktie im Vergleich mit allen anderen.', video: 'quant',
      sub: [['Rangliste', '/quant/#/aktien/rangliste'], ['Anlagestile', '/quant/#/stile'], ['Meldungen', '/quant/#/meldungen'], ['Quant Screener', '/quant/#/screener']] },
    elliott: { name: 'Elliott', href: '/elliott/', frage: 'In welcher Welle steht der Kurs?', text: 'Eine Methode für Fortgeschrittene, die Kursverläufe in Wellen einteilt. Experimentell.', kurz: 'Kursverläufe in Wellen einteilen. Experimentell.', video: 'elliott',
      sub: [['Zählbar', '/elliott/#/?zaehlbar=1'], ['Aufwärts', '/elliott/#/?richtung=auf'], ['Abwärts', '/elliott/#/?richtung=ab'], ['Suchen', '/elliott/#/?suche=1']] },
    supertrader: { name: 'Supertrader', href: '/supertrader/', frage: 'Nach welchen Regeln handeln bekannte Trader?', text: 'Ihre Methoden als klare Regeln. Du siehst, welche Aktien eine Regel gerade erfüllen.', kurz: 'Die Methoden bekannter Trader als klare Regeln.', video: 'supertrader',
      sub: [['Methoden', '/supertrader/strategies/'], ['Treffer', '/supertrader/treffer/'], ['Forschung', '/supertrader/forschung/'], ['Quellen', '/supertrader/sources/']] },
    hedgefonds: { name: 'Hedgefonds', href: '/hedgefonds/', frage: 'Was haben große Fonds gemeldet?', text: 'Große Investoren müssen ihre US-Aktien jedes Quartal melden. Hier kannst du nachsehen.', kurz: 'Was große Investoren gemeldet haben.', video: 'hedgefonds',
      sub: [['Investoren', '/hedgefonds/#/investoren'], ['Aktien', '/hedgefonds/#/aktien'], ['Datenbank', '/hedgefonds/#/datenbank'], ['Gruppen-Käufe', '/hedgefonds/#/gruppen-kaeufe']] },
    portfolios: { name: 'Portfolios', href: '/portfolios/', frage: 'Halten Musterdepots ihre Regeln?', text: 'Depots ohne echtes Geld, die streng nach Regeln arbeiten. So siehst du eine Methode im Alltag.', kurz: 'Musterdepots, die streng nach Regeln arbeiten.', video: 'score',
      sub: [['Supertrader', '/portfolios/#/supertrader'], ['Quant', '/portfolios/#/quant'], ['KI-Depots', '/portfolios/#/ki'], ['Bilanz-Depot', '/portfolios/#/bericht']] },
    vorsorge: { name: 'Vorsorge', href: '/vorsorge/#/', bild: 'plan', frage: 'Reicht das später für mich?', text: 'Sparplan, ETFs und Altersvorsorgedepot. Du rechnest mit deinen eigenen Zahlen.', kurz: 'Sparrate, ETFs und staatliche Förderung mit deinen Zahlen durchrechnen.', video: 'vorsorge',
      sub: [['Planer', '/vorsorge/#/plan'], ['ETFs', '/vorsorge/#/etfs'], ['Förderung', '/vorsorge/#/foerderung'], ['Portfolio', '/vorsorge/#/portfolio'], ['Vergleichen', '/vorsorge/#/vergleichen'], ['Wissen', '/vorsorge/#/wissen']] }
  };
  var GROUPS = [
    { id: 'entdecken', name: 'Entdecken', areas: ['discover', 'screener', 'reports', 'reels', 'atlas'] },
    { id: 'verstehen', name: 'Verstehen', areas: ['fundamental', 'technical', 'quant', 'elliott'] },
    { id: 'methoden', name: 'Methoden', areas: ['supertrader', 'hedgefonds', 'portfolios'] },
    { id: 'vorsorgen', name: 'Vorsorgen', areas: ['vorsorge'] }
  ];
  /* Nach dem Leitsatz stehen diese sechs Werkzeuge auf der Bühne. */
  var STAGE = ['discover', 'fundamental', 'screener', 'supertrader', 'vorsorge', 'atlas'];
  // Ziel aus der Startseite („Wo stehst du?“, Schluessel vu-start-path) mit dem naechsten Schritt.
  var GOALS = {
    anfaenger: { label: 'Dein Ziel: Mit einem Sparplan anfangen', step: 'Starte mit dem Vorsorge-Planer', href: '/vorsorge/#/plan' },
    verstehen: { label: 'Dein Ziel: Eine Aktie verstehen', step: 'Starte mit NVIDIA im Überblick', href: '/aktie/#/NVDA' },
    profi: { label: 'Dein Ziel: Wie ein Profi analysieren', step: 'Starte mit den Methoden', href: '/supertrader/strategies/' }
  };
  var NO_GOAL = { label: 'Noch kein Ziel gewählt', step: 'Wähle deinen Einstieg in drei Schritten', href: '/willkommen/start/' };
  function goalFor(key) { return GOALS[key] || NO_GOAL; }
  /* Ziel-Karte (E02): Wahl aus dem ersten Start (willkommen/start/prefs.js, Konto zuerst), sonst „Wo stehst du?“ der Startseite. */
  function goalCard(me) {
    var S = global.VUStart;
    if (!S) { var g = null; try { g = global.localStorage.getItem('vu-start-path'); } catch (e) { g = null; } return goalFor(g); }
    var eff = S.effective(me);
    return eff.goal ? S.goalCard(eff.goal) : S.NO_GOAL;
  }
  /** Zurück-Taste schließt das oberste Fenster: open(close) legt einen Verlaufseintrag an und liefert done() für das Schließen auf anderem
      Weg (Knopf, Escape, Wischen), das ihn wieder abräumt. back() gehört an popstate. leaving(): ein Link verlässt gerade die Seite. */
  function backStack(hist, leaving) {
    var open = [], skip = 0;
    return {
      open: function (close) {
        open.push(close); hist.pushState({ wkFenster: open.length }, '');
        return function () {
          var i = open.indexOf(close); if (i < 0) return;
          open.splice(i, 1);
          if (!leaving() && hist.state && hist.state.wkFenster) { skip++; hist.back(); }
        };
      },
      back: function () { if (skip) { skip--; return; } var close = open.pop(); if (close) close(); }
    };
  }

  function storyDuration(story) {
    return (story.slides || []).reduce(function (sum, slide) { return sum + (Number(slide.duration) || 0); }, 0);
  }
  function internal(href) { return /^\/(?!\/)/.test(href || ''); }
  function validateStories(config) {
    var errors = [], ids = new Set();
    if (!config || !Array.isArray(config.stories) || !config.stories.length) return ['stories fehlt'];
    config.stories.forEach(function (story, i) {
      var at = 'stories[' + i + ']';
      if (!/^[a-z0-9-]+$/.test(story.id || '')) errors.push(at + ': id fehlt oder ungueltig');
      if (ids.has(story.id)) errors.push(at + ': id doppelt'); ids.add(story.id);
      if (!story.title || story.title.length > 12) errors.push(at + ': title fehlt oder laenger als 12 Zeichen');
      if (!story.product) errors.push(at + ': product fehlt');
      if (!Number.isInteger(story.rev) || story.rev < 1) errors.push(at + ': rev muss eine ganze Zahl ab 1 sein');
      if (!Array.isArray(story.slides) || !story.slides.length) { errors.push(at + ': slides fehlt'); return; }
      story.slides.forEach(function (slide, j) {
        var s = at + '.slides[' + j + ']';
        if (!(Number(slide.duration) > 0)) errors.push(s + ': duration fehlt');
        if (slide.type === 'video') { if (!internal(slide.src) && !/^https:\/\//.test(slide.src || '')) errors.push(s + ': src fehlt'); }
        else if (slide.type === 'card') { if (!slide.title) errors.push(s + ': title fehlt'); }
        else errors.push(s + ': type muss video oder card sein');
        if (slide.cta && (!slide.cta.label || !internal(slide.cta.href))) errors.push(s + ': cta braucht label und interne Adresse');
      });
      var total = storyDuration(story);
      if (total < MIN_S || total > MAX_S) errors.push(at + ': Dauer ' + total + ' s ausserhalb ' + MIN_S + ' bis ' + MAX_S + ' s');
    });
    return errors;
  }
  function validateNews(config) {
    var errors = [], ids = new Set();
    if (!config || !Array.isArray(config.items)) return ['items fehlt'];
    config.items.forEach(function (item, i) {
      var at = 'items[' + i + ']';
      if (!/^[a-z0-9-]+$/.test(item.id || '')) errors.push(at + ': id fehlt oder ungueltig');
      if (ids.has(item.id)) errors.push(at + ': id doppelt'); ids.add(item.id);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(item.date || '') || isNaN(Date.parse(item.date))) errors.push(at + ': date muss JJJJ-MM-TT sein');
      if (!item.title) errors.push(at + ': title fehlt');
      if (!item.text) errors.push(at + ': text fehlt');
      if (item.link && (!item.link.label || !internal(item.link.href))) errors.push(at + ': link braucht label und interne Adresse');
    });
    return errors;
  }
  // Angeheftete zuerst, sonst neueste zuerst; gleiche Tage behalten die Reihenfolge der Datei.
  /* Hinweis oben auf Home (config/hinweis.json): Regeln der Datei und ob er heute für dieses Gerät erscheint. */
  function validateHinweis(c) {
    var e = [];
    if (!c || typeof c.aktiv !== 'boolean') return ['aktiv fehlt'];
    if (!/^[a-z0-9-]{3,40}$/.test(c.id || '')) e.push('id');
    if (!c.titel || c.titel.length > 34) e.push('titel');
    if (!c.text || c.text.length > 70) e.push('text');
    if (!internal(c.href)) e.push('href');
    if (!/^[a-z]+$/.test(c.icon || '')) e.push('icon');
    if (c.bis != null && !/^\d{4}-\d{2}-\d{2}$/.test(c.bis)) e.push('bis');
    return e;
  }
  function hinweisZeigen(c, heute, geschlossen) {
    return !validateHinweis(c).length && c.aktiv && c.id !== geschlossen && !(c.bis && heute > c.bis);
  }
  function sortNews(items) {
    return items.map(function (item, i) { return { item: item, i: i }; }).sort(function (a, b) {
      return (b.item.pinned ? 1 : 0) - (a.item.pinned ? 1 : 0) || (b.item.date > a.item.date ? 1 : b.item.date < a.item.date ? -1 : a.i - b.i);
    }).map(function (x) { return x.item; });
  }
  function greeting(hour) { return hour < 5 ? 'Gute Nacht' : hour < 11 ? 'Guten Morgen' : hour < 18 ? 'Guten Tag' : 'Guten Abend'; }
  function formatDate(iso) {
    var p = iso.split('-');
    return Number(p[2]) + '. ' + ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'][Number(p[1]) - 1] + ' ' + p[0];
  }

  function isNum(v) { return typeof v === 'number' && isFinite(v); }
  function validBriefing(b) {
    if (!b || b.schema !== 'vu-marktbriefing-app-1' || !/^\d{4}-\d{2}-\d{2}$/.test(b.session || '') || !b.title) return false;
    var base = BRIEFING_BASE + b.session + '/';
    if (b.url !== base || (b.pdf && b.pdf.indexOf(base) !== 0)) return false;
    return Array.isArray(b.screens) && b.screens.length > 0 && b.screens.every(function (x) { return x && x.title && typeof x.image === 'string' && x.image.indexOf(base) === 0 && /\.(jpg|png)$/.test(x.image); });
  }
  function briefingStory(b) {
    var day = b.session.slice(8, 10) + '.' + b.session.slice(5, 7) + '.';
    return { id: 'marktbriefing', kind: 'briefing', label: b.label || 'Briefing', image: b.screens[0].image, stamp: b.session,
      slides: b.screens.map(function (x) { return { pill: 'Marktbriefing · ' + day, title: x.title, text: '', image: x.image, cta: { label: 'Ganzes Briefing', href: b.url } }; }) };
  }

  var api = { AREAS: AREAS, GROUPS: GROUPS, STAGE: STAGE, GOALS: GOALS, goalFor: goalFor, goalCard: goalCard, validateStories: validateStories, validateNews: validateNews, validateHinweis: validateHinweis, hinweisZeigen: hinweisZeigen, sortNews: sortNews, storyDuration: storyDuration,
    backStack: backStack, greeting: greeting, formatDate: formatDate, MIN_S: MIN_S, MAX_S: MAX_S, validBriefing: validBriefing, briefingStory: briefingStory };
  if (typeof module === 'object' && module.exports) module.exports = api;
  global.VUWelcome = api;
  if (typeof document === 'undefined') return;

  var doc = document, stories = null;
  function getJSON(url) { return fetch(url, { cache: 'no-cache' }).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); }); }
  function h(tag, cls, text) { var n = doc.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var ATLAS = '<path d="M12 2.5c.6 4.6 2.7 7.2 7.5 8-4.8.7-6.9 3.4-7.5 8-.6-4.6-2.7-7.3-7.5-8 4.8-.8 6.9-3.4 7.5-8z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="19.5" cy="19" r="1.4" fill="currentColor"/>';
  function icon(id) {
    var ns = 'http://www.w3.org/2000/svg', svg = doc.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    if (id === 'atlas') svg.innerHTML = ATLAS;
    else { var use = doc.createElementNS(ns, 'use'); use.setAttribute('href', ICONS + id); svg.appendChild(use); }
    return svg;
  }
  function seen() { try { return JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { return {}; } }
  function markSeen(story) {
    var s = seen(); s[story.id] = story.rev;
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(s)); } catch (e) { /* privater Modus: nur ohne Merken */ }
    paintSeen();
  }
  function paintSeen() {
    if (!stories) return;
    var s = seen();
    doc.querySelectorAll('.wk-film[data-story]').forEach(function (b) {
      var story = stories.stories.filter(function (x) { return x.id === b.dataset.story; })[0], done = story && s[story.id] === story.rev;
      b.classList.toggle('is-seen', !!done);
      b.querySelector('.wk-vh').textContent = done ? ', gesehen' : '';
    });
  }

  /* ---------- Abschnitte ---------- */
  function fetchJson(path) { return fetch(path, { cache: 'default', credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error('HTTP_' + r.status); return r.json(); }); }
  function U() { return global.VUUI; }
  /* Fenster und Erklärvideos dieser Seite: die Zurück-Taste schließt sie, statt die Seite zu verlassen. */
  var leaving = false, backs = null;
  function closesOnBack(close) {
    if (!backs) {
      backs = backStack(global.history, function () { return leaving; });
      global.addEventListener('popstate', backs.back);
      doc.addEventListener('click', function (e) {
        if (!(e.target.closest && e.target.closest('a[href]'))) return;
        leaving = true; setTimeout(function () { leaving = false; }, 0);
      }, true);
    }
    return backs.open(close);
  }
  function pop(o) {
    var done = null, el = U().popup(Object.assign({}, o, { onClose: function () { if (done) done(); } }));
    if (el) done = closesOnBack(function () { U().closeSheet(el); });
    return el;
  }
  function esc(s) { return U().esc(s); }

  var CHEV = '<svg class="wk-chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    PLAY = '<svg class="wk-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="currentColor"/></svg>',
    SPARK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2.5c.7 4.7 3.2 7.2 7.9 7.9-4.7.7-7.2 3.2-7.9 7.9-.7-4.7-3.2-7.2-7.9-7.9 4.7-.7 7.2-3.2 7.9-7.9z"/></svg>',
    ACADEMY = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 9L12 4.5 21.5 9 12 13.5zM6 11v5c3.5 2.7 8.5 2.7 12 0v-5M21.5 9v5.5"/></svg>',
    ZEITUNG = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-3 2M8 9h5M8 13h5"/></svg>';
  function glyph(id) { return id === 'atlas' ? SPARK : '<svg viewBox="0 0 24 24" aria-hidden="true"><use href="' + ICONS + id + '"/></svg>'; }
  /* Helle und dunkle Aufnahme; das CSS zeigt die passende, die ausgeblendete lädt der Browser dank lazy nicht. */
  function phone(id) {
    var img = function (cls, end) { return '<img class="' + cls + '" src="' + BILD + (AREAS[id].bild || id) + end + '.webp" width="540" height="1168" alt="" loading="lazy" decoding="async">'; };
    return '<span class="wk-ip">' + img('wk-h', '-hell') + img('wk-d', '') + '</span>';
  }
  function subs(a) { return '<div class="wk-sub">' + a.sub.map(function (l) { return '<a class="wk-tap" href="' + esc(l[1]) + '">' + esc(l[0]) + CHEV + '</a>'; }).join('') + '</div>'; }
  function groupOf(id) { return GROUPS.filter(function (g) { return g.areas.indexOf(id) >= 0; })[0]; }
  /* Alles folgende Markup entsteht aus den festen Texten oben (AREAS), nichts davon aus fremden Daten. */
  function renderStage() {
    var rail = doc.getElementById('wk-stage');
    rail.insertAdjacentHTML('beforeend', STAGE.map(function (id) {
      var a = AREAS[id];
      return '<div class="wk-slide" role="group" aria-label="' + esc(a.name) + '"><div class="wk-dev">' + phone(id) + '</div><div class="wk-say"><p class="wk-kick">' + glyph(id) + esc(groupOf(id).name) + '</p><h2>' + esc(a.titel || a.name) + '</h2><p class="wk-lead">' + esc(a.kurz) + '</p>' +
        '<div class="wk-act"><a class="wk-btn wk-tap" href="' + esc(a.href) + '">Öffnen</a>' + (a.video ? '<button class="wk-btn wk-btn--g wk-tap" type="button" data-story="' + esc(a.video) + '">' + PLAY + 'Video</button>' : '') + '</div></div></div>';
    }).join(''));
    var n = rail.children.length, dots = doc.getElementById('wk-dots'), at = 0, timer = 0;
    dots.innerHTML = Array.from({ length: n }, function (_, i) { return '<button type="button" data-wk-dot="' + i + '" aria-label="Bild ' + (i + 1) + ' von ' + n + '"' + (i ? '' : ' aria-current="true"') + '><i></i></button>'; }).join('');
    function go(i) { rail.scrollTo({ left: i * rail.clientWidth, behavior: reduced() ? 'auto' : 'smooth' }); }
    function stop() { clearInterval(timer); timer = 0; }
    rail.addEventListener('scroll', function () {
      var k = Math.round(rail.scrollLeft / (rail.clientWidth || 1));
      if (k === at) return;
      at = k;
      Array.prototype.forEach.call(dots.children, function (b, i) { if (i === k) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
    }, { passive: true });
    dots.addEventListener('click', function (e) { var b = e.target.closest('[data-wk-dot]'); if (b) { stop(); go(Number(b.dataset.wkDot)); } });
    /* Läuft einmal durch und hält beim ersten Berühren, beim Tastaturfokus und bei reduzierter Bewegung. */
    ['pointerdown', 'focusin', 'wheel'].forEach(function (t) { rail.addEventListener(t, stop, { passive: true }); });
    if (!reduced() && !(global.navigator && global.navigator.webdriver)) timer = setInterval(function () {
      if (doc.hidden || global.scrollY > 200 || doc.documentElement.classList.contains('vu-sheet-open') || doc.documentElement.classList.contains('wk-story-open')) return;
      if (at + 1 >= n) { stop(); go(0); } else go(at + 1);
    }, 6500);
  }
  function renderAreas() {
    var tile = function (id) { return '<li><button class="wk-app wk-tap" type="button" aria-haspopup="dialog" data-area="' + id + '"><span>' + glyph(id) + '</span>' + esc(AREAS[id].name) + '</button></li>'; };
    var link = function (name, href, svg) { return '<li><a class="wk-app wk-tap" href="' + href + '"><span>' + svg + '</span>' + name + '</a></li>'; };
    doc.getElementById('wk-products').innerHTML = '<ul class="wk-apps">' + GROUPS.map(function (g) { return g.areas.map(tile).join(''); }).join('') + link('Insights', '/insights/', glyph('insights')) + link('News', '/news/', ZEITUNG) + link('Academy', '/academy/', ACADEMY) + '</ul>';
    doc.getElementById('wk-groups').innerHTML = GROUPS.map(function (g) {
      return '<section aria-labelledby="wk-g-' + g.id + '"><div class="wk-sh"><h2 id="wk-g-' + g.id + '">' + esc(g.name) + '</h2><small>' + (g.areas.length > 1 ? g.areas.length + ' Werkzeuge' : 'Altersvorsorge') + '</small></div><div class="wk-rail wk-tools' + (g.areas.length > 1 ? '' : ' wk-tools--1') + '">' + g.areas.map(function (id) {
        return '<div class="wk-tool"><button class="wk-tool-o wk-tap" type="button" aria-haspopup="dialog" data-area="' + id + '"><span class="wk-tool-t">' + glyph(id) + '<b>' + esc(AREAS[id].name) + '</b><small>' + esc(AREAS[id].kurz) + '</small></span>' + phone(id) + '</button>' + subs(AREAS[id]) + '</div>';
      }).join('') + '</div></section>';
    }).join('');
  }
  /* Ein Werkzeug im Fenster: Frage, Bild, direkte Wege, Video, Öffnen. */
  function openArea(id) {
    var a = AREAS[id], el;
    if (!a) return;
    el = pop({ id: 'wk-area-pop', cls: 'wk-pop', title: a.name, body: '<h3 class="wk-p-h">' + esc(a.frage) + '</h3><p class="wk-p-t">' + esc(a.text) + '</p><div class="wk-p-pic">' + phone(id) + '</div><h4 class="wk-p-d">Direkt zu</h4>' + subs(a) +
      '<div class="wk-p-act">' + (a.video ? '<button class="wk-btn wk-btn--g wk-tap" type="button" data-video="' + esc(a.video) + '">' + PLAY + 'In 30 Sekunden erklärt</button>' : '') + '<a class="wk-btn wk-tap" href="' + esc(a.href) + '">' + esc(a.name) + ' öffnen</a></div>' });
    if (el) el.addEventListener('click', function (e) { var b = e.target.closest('[data-video]'); if (b) afterClose(el, function () { openStory(b.dataset.video); }); });
  }
  function openAll() {
    pop({ id: 'wk-all-pop', cls: 'wk-pop', title: 'Was kann die App?', body: GROUPS.map(function (g) {
      return '<h3 class="wk-p-d">' + esc(g.name) + '</h3><ul class="wk-all">' + g.areas.map(function (id) { var a = AREAS[id]; return '<li><a href="' + esc(a.href) + '"><span class="wk-all-i">' + glyph(id) + '</span><span><b>' + esc(a.frage) + '</b><small>' + esc(a.name) + '</small></span>' + CHEV + '</a></li>'; }).join('') + '</ul>';
    }).join('') });
  }
  /* Fenster schließen und erst weitermachen, wenn sein Verlaufseintrag wirklich weg ist; sonst nähme history.back() das nächste Fenster mit. */
  function afterClose(el, next) {
    var ran = false, run = function () { if (ran) return; ran = true; global.removeEventListener('popstate', later); next(); }, later = function () { setTimeout(run, 0); };
    global.addEventListener('popstate', later);
    U().closeSheet(el);
    setTimeout(run, 400);
  }
  function renderFilms(host) {
    host.innerHTML = stories.stories.filter(function (s) { return s.id !== 'start'; }).map(function (s) {
      var v = (s.slides || []).filter(function (x) { return x.type === 'video'; })[0] || {}, name = AREAS[s.id] ? AREAS[s.id].name : s.product;
      return '<li><button class="wk-film wk-tap" type="button" data-story="' + esc(s.id) + '"><span class="wk-film-p">' + (internal(v.poster) ? '<img src="' + esc(v.poster) + '" width="720" height="1280" alt="" loading="lazy" decoding="async">' : '') + '<span class="wk-film-b">' + PLAY + '</span></span>' + esc(name) + '<span class="wk-vh"></span></button></li>';
    }).join(''); /* nur maskierte Werte */
    host.removeAttribute('aria-busy');
    paintSeen();
  }


  /* Briefing-Bilder: erst zeigen, wenn das Bild geladen und dekodiert ist; bis dahin bleibt die vorige Folie stehen. Sonst zeigte iOS-Safari
     beim Weitertippen eine leere oder halb gezeichnete Fläche (Owner 12.12.2026). Höchstens 4 s warten, dann trotzdem zeigen.
     Der Speicher gilt für die ganze Seite: die Startseite lädt die ersten Szenen schon vor dem Antippen (warmBriefing). */
  var shots = {};
  function shot(src) {
    if (!src) return Promise.resolve();
    if (!shots[src]) shots[src] = new Promise(function (done) {
      var im = new Image(), t = setTimeout(done, 4000);
      im.onload = function () { clearTimeout(t); if (im.decode) im.decode().then(done, done); else done(); };
      im.onerror = function () { clearTimeout(t); done(); };
      im.src = src;
    });
    return shots[src];
  }
  /* Nacheinander statt alle 18 auf einmal: so bekommt die gerade gebrauchte Szene die Leitung zuerst. */
  function shotChain(list) {
    return list.reduce(function (p, src) { return p.then(function () { return shot(src); }); }, Promise.resolve());
  }
  /* Marktbriefing: eine Szene je Bild, links tippen = zurück, rechts = weiter, nach unten ziehen schließt (Owner 13.12.2026). */
  function openBriefing(s) {
    var list = s.slides, at = 0, el, pull = null, swallow = 0;
    function next() { if (at < list.length - 1) { at++; paint(); } else U().closeSheet(el); }
    function prev() { if (at > 0) { at--; paint(); } }
    function paint() {
      var want = at, sl = list[at];
      shot(sl.image).then(function () {
        shotChain(list.slice(want + 1).map(function (x) { return x.image; }));
        if (!el || !el.isConnected || at !== want) return; /* schnelles Weitertippen: nur die jüngste Folie zeichnen */
        var body = el.querySelector('.vu-sheet-body');
        body.innerHTML = '<div class="wk-s"><div class="wk-s-bars" aria-hidden="true">' + list.map(function (_, i) { return '<i' + (i <= at ? ' class="is-on"' : '') + '></i>'; }).join('') + '</div><img class="wk-s-shot" src="' + esc(sl.image) + '" alt="' + esc(sl.title) + '" decoding="async">' +
          '<div class="wk-s-act"><button class="wk-btn wk-btn--ol wk-tap" type="button" data-wk-prev' + (at ? '' : ' disabled') + '>Zurück</button><a class="wk-btn wk-tap" href="' + esc(sl.cta.href) + '" target="_blank" rel="noopener">' + esc(sl.cta.label) + '</a><button class="wk-btn wk-btn--ol wk-tap" type="button" data-wk-next>' + (at === list.length - 1 ? 'Fertig' : 'Weiter') + '</button></div></div>'; /* nur maskierte Werte */
        el.querySelector('.vu-sheet-ui').setAttribute('aria-label', s.label + ': ' + sl.title);
        el.querySelector('.vu-sheet-ui').scrollTop = 0;
        body.querySelector('[data-wk-next]').onclick = next;
        body.querySelector('[data-wk-prev]').onclick = prev;
        body.onclick = function (e) {
          if (Date.now() < swallow || e.target.closest('a,button')) return;
          var r = body.getBoundingClientRect();
          if (e.clientX - r.left < r.width / 3) prev(); else next();
        };
      });
    }
    el = pop({ id: 'wk-story-pop', cls: 'wk-pop', title: '', label: 'Marktbriefing', body: '<div class="wk-s"></div>' });
    if (!el) return;
    el.addEventListener('keydown', function (e) { if (e.key === 'ArrowRight') next(); else if (e.key === 'ArrowLeft') prev(); });
    var ui = el.querySelector('.vu-sheet-ui');
    ui.addEventListener('touchstart', function (e) {
      pull = null;
      if (e.touches.length !== 1 || ui.scrollTop > 0 || (e.target.closest && e.target.closest('.vu-sheet-grab,.vu-gesture-head'))) return;
      pull = { x: e.touches[0].clientX, y: e.touches[0].clientY, dy: 0, on: false };
    }, { passive: true });
    ui.addEventListener('touchmove', function (e) {
      if (!pull) return;
      var dx = e.touches[0].clientX - pull.x, dy = e.touches[0].clientY - pull.y;
      if (!pull.on) {
        if (dy > 10 && dy > Math.abs(dx) * 1.2 && ui.scrollTop <= 0) pull.on = true;
        else { if (Math.abs(dx) > 10 || dy < -10) pull = null; return; }
      }
      e.preventDefault();
      pull.dy = Math.max(0, dy);
      ui.style.transition = 'none'; ui.style.transform = 'translateY(' + pull.dy + 'px)';
    }, { passive: false });
    function letGo() {
      if (!pull) return;
      var on = pull.on, dy = pull.dy; pull = null;
      ui.style.transition = ''; ui.style.transform = '';
      if (!on) return;
      swallow = Date.now() + 450; /* der Klick nach dem Ziehen blättert nicht */
      if (dy > 90) U().closeSheet(el);
    }
    ui.addEventListener('touchend', letGo); ui.addEventListener('touchcancel', letGo);
    paint();
  }

  /* ---------- Vollbild-Ansicht der Highlights ---------- */
  var view = null;
  function reduced() { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }
  function openStory(id, opener) {
    var index = stories.stories.findIndex(function (s) { return s.id === id; });
    if (index < 0) return;
    if (!view) view = createView();
    view.opener = opener || doc.activeElement;
    view.show(index, 0);
  }

  function createView() {
    var root = h('div', 'wk-story'), stage = h('div', 'wk-story-stage'), bars = h('div', 'wk-story-bars'),
      head = h('div', 'wk-story-head'), who = h('div', 'wk-story-who'), whoIcon = h('span', 'wk-story-who-icon'), whoName = h('strong'),
      controls = h('div', 'wk-story-controls'), pauseBtn = h('button', 'wk-story-ctl'), soundBtn = h('button', 'wk-story-ctl'), closeBtn = h('button', 'wk-story-ctl wk-story-close'),
      body = h('div', 'wk-story-body'), prevZone = h('button', 'wk-story-zone wk-story-prev'), nextZone = h('button', 'wk-story-zone wk-story-next'), live = h('p', 'wk-story-live');
    root.setAttribute('role', 'dialog'); root.setAttribute('aria-modal', 'true'); root.hidden = true;
    [pauseBtn, soundBtn, closeBtn, prevZone, nextZone].forEach(function (b) { b.type = 'button'; });
    closeBtn.setAttribute('aria-label', 'Schließen'); closeBtn.textContent = '×';
    prevZone.setAttribute('aria-label', 'Vorherige Folie'); nextZone.setAttribute('aria-label', 'Nächste Folie');
    live.setAttribute('aria-live', 'polite');
    who.append(whoIcon, whoName); controls.append(pauseBtn, soundBtn, closeBtn); head.append(who, controls);
    stage.append(bars, head, body, prevZone, nextZone, live); root.appendChild(stage); doc.body.appendChild(root);

    var state = { story: 0, slide: 0, t: 0, duration: 0, paused: false, muted: false, video: null, raf: 0, last: 0, holdTimer: 0, held: false, skip: false, startX: 0, startY: 0 };
    var api = { opener: null, show: show }, done = null;
    function all() { return stories.stories; }
    function current() { return all()[state.story]; }
    function fills() { return bars.querySelectorAll('.wk-story-fill'); }

    function show(storyIndex, slideIndex) {
      var wasHidden = root.hidden, story;
      state.story = storyIndex; state.slide = slideIndex; story = current();
      if (wasHidden) {
        root.hidden = false; doc.documentElement.classList.add('wk-story-open'); done = closesOnBack(close);
        doc.addEventListener('keydown', onKey, true);
        closeBtn.focus({ preventScroll: true });
      }
      root.setAttribute('aria-label', 'Erklärvideo ' + story.product);
      whoName.textContent = story.product; whoIcon.replaceChildren(icon(story.icon || 'layers'));
      bars.replaceChildren.apply(bars, story.slides.map(function () { var b = h('span', 'wk-story-bar'); b.appendChild(h('span', 'wk-story-fill')); return b; }));
      render();
    }
    function render() {
      stop();
      var story = current(), slide = story.slides[state.slide];
      fills().forEach(function (f, i) { f.style.transform = 'scaleX(' + (i < state.slide ? 1 : 0) + ')'; });
      state.t = 0; state.duration = Number(slide.duration) || 7; state.paused = false;
      body.replaceChildren(); state.video = null;
      if (slide.type === 'video') {
        var v = h('video', 'wk-story-video');
        v.playsInline = true; v.setAttribute('playsinline', ''); v.preload = 'auto'; v.muted = state.muted;
        if (slide.poster) v.poster = slide.poster;
        v.src = slide.src; if (slide.label) v.setAttribute('aria-label', slide.label);
        v.addEventListener('loadedmetadata', function () { if (isFinite(v.duration) && v.duration > 0) state.duration = v.duration; });
        v.addEventListener('ended', next);
        v.addEventListener('error', function () { if (state.video !== v) return; body.replaceChildren(card({ eyebrow: story.product, title: 'Video gerade nicht verfügbar.', text: 'Tippe rechts für weiter.' })); state.video = null; state.t = 0; state.duration = 4; });
        body.appendChild(v); state.video = v;
        if (slide.cta) { var knopf = link(slide.cta); knopf.className += ' wk-story-cta--v'; body.appendChild(knopf); }
        var p = v.play(); if (p && p.catch) p.catch(function () { if (!v.muted) { v.muted = state.muted = true; paintSound(); v.play().catch(function () {}); } });
      } else body.appendChild(card(slide));
      live.textContent = story.product + ', Folie ' + (state.slide + 1) + ' von ' + story.slides.length;
      soundBtn.hidden = slide.type !== 'video'; paintSound(); paintPause();
      state.last = performance.now(); state.raf = requestAnimationFrame(tick);
    }
    function card(slide) {
      var c = h('div', 'wk-story-card' + (reduced() ? '' : ' is-animated')), art = h('span', 'wk-story-card-icon');
      art.appendChild(icon(current().icon || 'layers')); c.appendChild(art);
      if (slide.eyebrow) c.appendChild(h('p', 'wk-story-eyebrow', slide.eyebrow));
      c.appendChild(h('h2', 'wk-story-title', slide.title));
      if (slide.text) c.appendChild(h('p', 'wk-story-text', slide.text));
      if (slide.cta) c.appendChild(link(slide.cta));
      return c;
    }
    function link(cta) { var a = h('a', 'wk-story-cta', cta.label + ' →'); a.href = cta.href; a.addEventListener('click', close); return a; }
    function tick(now) {
      var dt = (now - state.last) / 1000; state.last = now;
      if (!state.paused && !state.held) { if (state.video) state.t = state.video.currentTime || 0; else state.t += dt; }
      var f = fills()[state.slide]; if (f) f.style.transform = 'scaleX(' + Math.min(1, state.t / state.duration) + ')';
      if (!state.video && state.t >= state.duration) { next(); return; }
      state.raf = requestAnimationFrame(tick);
    }
    function stop() { cancelAnimationFrame(state.raf); if (state.video) { var v = state.video; state.video = null; v.pause(); v.removeAttribute('src'); v.load(); } }
    // Eine abgebrochene Story gilt nicht als gesehen; markSeen erst nach der letzten Folie.
    function next() {
      var story = current();
      if (state.slide + 1 < story.slides.length) { state.slide++; render(); return; }
      markSeen(story);
      if (state.story + 1 < all().length) show(state.story + 1, 0); else close();
    }
    function prev() {
      if (state.slide > 0) { state.slide--; render(); return; }
      if (state.story > 0) { show(state.story - 1, all()[state.story - 1].slides.length - 1); return; }
      render();
    }
    function setPaused(p) {
      state.paused = p;
      if (state.video) { if (p || state.held) state.video.pause(); else state.video.play().catch(function () {}); }
      paintPause();
    }
    function paintPause() { pauseBtn.textContent = state.paused ? '▶' : '❚❚'; pauseBtn.setAttribute('aria-label', state.paused ? 'Abspielen' : 'Pause'); }
    function paintSound() { soundBtn.textContent = state.muted ? '🔇' : '🔊'; soundBtn.setAttribute('aria-label', state.muted ? 'Ton an' : 'Ton aus'); }
    function close() {
      if (root.hidden) return;
      stop(); body.replaceChildren(); root.hidden = true;
      if (done) { done(); done = null; }
      doc.documentElement.classList.remove('wk-story-open');
      doc.removeEventListener('keydown', onKey, true);
      var o = api.opener; api.opener = null;
      if (o && o.isConnected) o.focus({ preventScroll: true });
    }
    function onKey(e) {
      if (e.key === 'Escape') { e.preventDefault(); close(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); next(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); prev(); }
      else if (e.key === ' ' && !/^(BUTTON|A)$/.test(e.target.tagName)) { e.preventDefault(); setPaused(!state.paused); }
      else if (e.key === 'Tab') { // Fokus bleibt in der Ansicht
        var f = Array.from(root.querySelectorAll('button:not([hidden]),a[href]')).filter(function (n) { return n.offsetParent !== null; });
        if (!f.length) return;
        if (e.shiftKey && doc.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
        else if (!e.shiftKey && doc.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
      }
    }
    // Tippen links/rechts blaettert, gedrueckt halten pausiert, nach unten wischen schliesst.
    stage.addEventListener('pointerdown', function (e) {
      state.startX = e.clientX; state.startY = e.clientY; state.held = false; state.skip = false;
      clearTimeout(state.holdTimer);
      if (e.target === prevZone || e.target === nextZone) state.holdTimer = setTimeout(function () { state.held = true; if (state.video) state.video.pause(); }, 220);
    }, true);
    function release() {
      clearTimeout(state.holdTimer);
      if (state.held) { state.skip = true; state.held = false; if (state.video && !state.paused) state.video.play().catch(function () {}); }
    }
    stage.addEventListener('pointerup', function (e) {
      release();
      if (e.clientY - state.startY > 110) { state.skip = true; close(); }
    }, true);
    stage.addEventListener('pointercancel', release, true);
    [prevZone, nextZone].forEach(function (zone) {
      zone.addEventListener('click', function (e) {
        var skip = state.skip; state.skip = false;
        if (skip || Math.abs(e.clientX - state.startX) > 40 || Math.abs(e.clientY - state.startY) > 60) return;
        if (zone === nextZone) next(); else prev();
      });
    });
    pauseBtn.addEventListener('click', function () { setPaused(!state.paused); });
    soundBtn.addEventListener('click', function () { state.muted = !state.muted; if (state.video) state.video.muted = state.muted; paintSound(); });
    closeBtn.addEventListener('click', close);
    root.addEventListener('click', function (e) { if (e.target === root) close(); });
    doc.addEventListener('visibilitychange', function () { if (doc.hidden && !root.hidden && !state.paused) setPaused(true); });
    return api;
  }

  /* ---------- Start ---------- */
  // Rueckmeldung nach Konto-Schritten (/konto/ leitet nach E-Mail-Bestaetigung bzw. bestaetigter Zahlung hierher).
  // Nur feste Texte; der Parameter wird danach aus der Adresse entfernt.
  var FLASH = {
    verified: { title: 'E-Mail bestätigt. Schön, dass du da bist.', sub: 'Dein Konto ist eingerichtet, Tarif Free.' },
    pro: { title: 'Willkommen bei Pro. Dein Abo ist aktiv.', sub: 'Bestätigt von Stripe. Alles Weitere unter Konto.' }
  };
  function flash() {
    var box = doc.getElementById('wk-flash'), key = null, timer = 0;
    try { key = new URLSearchParams(global.location.search).get('konto'); } catch (e) { key = null; }
    if (!box || !FLASH[key]) return;
    doc.getElementById('wk-flash-title').textContent = FLASH[key].title;
    doc.getElementById('wk-flash-sub').textContent = FLASH[key].sub;
    box.hidden = false;
    function hide() { clearTimeout(timer); box.hidden = true; }
    doc.getElementById('wk-flash-x').onclick = hide;
    // Schließt sich selbst; bei reduzierter Bewegung etwas länger sichtbar.
    timer = setTimeout(hide, reduced() ? 12000 : 8000);
    try { global.history.replaceState(null, '', global.location.pathname + global.location.hash); } catch (e) { /* nur Komfort */ }
  }
  /* „Deine Aktien“: die Watchlist als Schiene, nur mit Konto und Einträgen. Kurse über core/watchlist-view.js, Tagesbewegung über
     mein-dashboard/today.js. data-vu-stock öffnet das Vorschau-Fenster des Rahmens; ohne Fenster folgt der Tipp dem href. */
  function cleanName(n) { return String(n || '').replace(/,? (Inc|Corp|Corporation|Ltd|Limited|plc|N\.V\.|S\.A\.|AG|SE|Holdings?|Co)\.?$/i, '').replace(/ Class [A-Z]$/, '').trim(); }
  var WATCH_SHOWN = 12;
  function remember(on) { try { if (on) localStorage.setItem(WATCH_KEY, '1'); else localStorage.removeItem(WATCH_KEY); } catch (e) { /* nur gegen Springen */ } }
  function renderWatch(A) {
    var C = global.VUCore || {}, W = C.WatchlistView, Id = C.Identity, T = global.VUToday, box = doc.getElementById('wk-watch');
    if (!box || !W || !Id || !U() || !T) return;
    A.get('/v1/watchlist').then(function (r) {
      var items = r.ok && r.data && r.data.items ? r.data.items.slice().sort(function (a, b) { return String(b.addedAt || '').localeCompare(String(a.addedAt || '')); }) : [];
      if (r.ok) { remember(items.length > 0); doc.getElementById('wk-goal').hidden = items.length > 0; }
      if (!items.length) return;
      var keys = items.map(function (i) { return i.ticker && Id.normalizeTicker(i.ticker) ? Id.shardKey(i.ticker) : null; }).filter(Boolean);
      return W.load(fetchJson, keys, null).then(function (res) {
        var ix = W.index(res.doc), views = items.slice(0, WATCH_SHOWN).map(function (i) { return W.view(ix, i, new Date()); });
        return T.load(fetchJson, Id, views, WATCH_SHOWN).then(function (moves) {
          doc.getElementById('wk-watch-all').textContent = 'Alle ' + items.length + ' ›';
          doc.getElementById('wk-watch-rail').innerHTML = views.map(function (v, k) {
            var pct = moves[k] && isNum(moves[k].pct) ? moves[k].pct : null, priced = v.price && v.price.state !== 'UNAVAILABLE' && isNum(v.price.close);
            var href = (v.links || []).filter(function (l) { return l.product === 'discover'; }).map(function (l) { return l.href; })[0] || '/mein-dashboard/', name = cleanName(v.name) || v.ticker || '–';
            return '<div role="listitem"><a class="wk-st wk-tap" href="' + esc(href) + '"' + (v.ticker ? ' data-vu-stock="' + esc(v.ticker) + '" data-vu-stock-name="' + esc(name) + '"' : '') + '>' + U().logo(v.ticker || '–') + '<span><b class="wk-st-name">' + esc(name) + '</b>' +
              (priced && pct !== null ? '<small class="' + (pct < 0 ? 'is-down' : 'is-up') + '">' + esc(U().pct(pct)) + '</small>' : '<small>' + (priced ? esc(U().money(v.price.close, v.price.currency)) : 'kein Kurs') + '</small>') + '</span></a></div>';
          }).join(''); /* nur maskierte Werte und VUUI-Markup */
          box.hidden = false;
        });
      });
    }).catch(function () { /* ohne Kurse bleibt der Abschnitt verborgen; die Watchlist steht unter „Ich“ */ });
  }
  function renderHinweis() {
    getJSON(HINWEIS).then(function (c) {
      var zu = null, d = new Date(), heute = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
      try { zu = localStorage.getItem(HINWEIS_KEY); } catch (e) { /* ohne Speicher: erscheint wieder */ }
      if (!hinweisZeigen(c, heute, zu)) return;
      var box = h('aside', 'wk-hinweis'), a = h('a', 'wk-tap'), ic = h('span', 'wk-hinweis-i'), t = h('span', 'wk-hinweis-t'), x = h('button', 'wk-hinweis-x', '×'), stage = doc.querySelector('.wk-stage');
      box.setAttribute('aria-label', 'Hinweis'); a.href = c.href; ic.appendChild(icon(c.icon)); t.append(h('b', '', c.titel), h('small', '', c.text)); a.append(ic, t);
      x.type = 'button'; x.setAttribute('aria-label', 'Hinweis schließen');
      x.onclick = function () { try { localStorage.setItem(HINWEIS_KEY, c.id); } catch (e) { /* nur für jetzt */ } box.remove(); stage.classList.remove('hat-hinweis'); };
      box.append(a, x); stage.classList.add('hat-hinweis'); stage.prepend(box);
    }).catch(function () { /* ohne Datei kein Hinweis */ });
  }
  function init() {
    // Erster Start (E11) erscheint einmal nach der E-Mail-Bestätigung, vor Home; nicht im Pro-Bestellweg (?konto=pro).
    try {
      if (new URLSearchParams(global.location.search).get('konto') === 'verified' && global.VUStart && !global.VUStart.read().done) {
        global.location.replace('/willkommen/start/?konto=verified'); return;
      }
    } catch (e) { /* ohne Speicher: kein erster Start */ }
    var title = doc.getElementById('wk-title'), hour = new Date().getHours(), step = doc.getElementById('wk-goal');
    title.textContent = greeting(hour);
    try { step.hidden = localStorage.getItem(WATCH_KEY) === '1'; } catch (e) { /* ohne Speicher: Schritt sichtbar */ }
    function paintGoal(me) { var goal = goalCard(me); step.href = goal.href; doc.getElementById('wk-goal-step').textContent = goal.step; }
    paintGoal(null);
    renderStage(); renderAreas(); renderHinweis();
    // Anzeigename aus dem Konto (GET /v1/me), nur wenn Konten verbunden sind und jemand angemeldet ist.
    var A = global.VUAccount;
    if (A && A.available && A.available()) A.get('/v1/session').then(function (r) {
      if (!(r.ok && r.data && r.data.authenticated)) { if (r.ok) { remember(false); step.hidden = false; } return null; }
      renderWatch(A);
      return A.get('/v1/me').then(function (m) {
        if (!m.ok) return null;
        // Z1: Wahl aus dem ersten Start ohne Anmeldung einmal ins Konto übernehmen (willkommen/start/prefs.js#adopt).
        return (global.VUStart ? global.VUStart.adopt(A, m.data) : Promise.resolve(m.data)).then(function (me) {
          var n = me && me.profile && me.profile.displayName; if (n) title.textContent = greeting(hour) + ', ' + n; paintGoal(me);
        });
      });
    }).catch(function () {});
    if (global.VUNavigation) global.VUNavigation.dock({});
    doc.getElementById('wk-main').addEventListener('click', function (e) {
      var b = e.target.closest('[data-area],[data-story]');
      if (!b) return;
      if (b.dataset.area) openArea(b.dataset.area); else if (stories) openStory(b.dataset.story, b);
    });
    doc.getElementById('wk-all').onclick = openAll;
    flash();
    var films = doc.getElementById('wk-highlights');
    getJSON(STORIES).then(function (c) { stories = c; renderFilms(films); }).catch(function () { films.closest('section').hidden = true; });
    /* Menü „Insights → Marktbriefing“ führt auf /willkommen/#marktbriefing und öffnet die neueste Ausgabe direkt. */
    function briefing() { if (global.location.hash === '#marktbriefing') fetchJson(BRIEFING).then(function (b) { if (validBriefing(b)) openBriefing(briefingStory(b)); }).catch(function () { /* ohne Ausgabe bleibt Home */ }); }
    briefing(); global.addEventListener('hashchange', briefing);
  }
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', init); else init();
})(typeof globalThis !== 'undefined' ? globalThis : this);
