/* Hell und Dunkel für www.visionuniverse.de (Owner 24.12.2026). Die gemerkte Wahl setzt schon der Inline-Start im <head>
   (THEME_BOOT in scripts/build.mjs, vor dem ersten Bild); dieses Skript kommt mit defer und setzt sie erneut als <html data-theme>. Ohne Wahl bleibt das Attribut weg und die Seite folgt dem Gerät (web/site.css). Danach setzt das
   Skript den Schalter ins Menü. Kein Cookie, kein Abruf: nur ein Eintrag im Speicher dieses Browsers. */
(function () {
  var KEY = 'vu-theme-v1', root = document.documentElement, mq = window.matchMedia ? matchMedia('(prefers-color-scheme: dark)') : null;
  function saved() { try { var t = localStorage.getItem(KEY); return t === 'light' || t === 'dark' ? t : ''; } catch (e) { return ''; } }
  function current() { return root.getAttribute('data-theme') || (mq && mq.matches ? 'dark' : 'light'); }
  function meta() { var m = document.querySelector('meta[name="theme-color"]'); if (m) m.setAttribute('content', current() === 'dark' ? '#000000' : '#ffffff'); }
  function apply(t) { if (t) root.setAttribute('data-theme', t); else root.removeAttribute('data-theme'); meta(); label(); }
  var buttons = [];
  function label() {
    var dark = current() === 'dark';
    buttons.forEach(function (b) {
      b.setAttribute('aria-label', dark ? 'Helles Design einschalten' : 'Dunkles Design einschalten');
      b.setAttribute('title', dark ? 'Helles Design' : 'Dunkles Design');
      b.setAttribute('aria-pressed', dark ? 'true' : 'false');
    });
  }
  function make(extra) {
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'thsw' + (extra ? ' ' + extra : '');
    b.innerHTML = '<svg class="thsw-moon" viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>' +
      '<svg class="thsw-sun" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
    b.addEventListener('click', function () {
      var next = current() === 'dark' ? 'light' : 'dark';
      try { localStorage.setItem(KEY, next); } catch (e) { /* privater Modus: Wahl gilt nur für diese Seite */ }
      apply(next);
    });
    buttons.push(b); return b;
  }
  /* Breite Fenster: in der Menüzeile. Handy: im aufgeklappten Menü neben dem Schließen. Seiten ohne Menü: in der Kopfzeile, sonst schwebend. */
  function mount() {
    if (buttons.length || !document.body) return;
    var right = document.querySelector('.nav .right'), head = document.querySelector('.sheet .hd'), x = head && head.querySelector('.x');
    if (right) right.insertBefore(make(), right.querySelector('.menu'));
    if (head) head.insertBefore(make('thsw--menu'), x);
    if (!right && !head) {
      var bar = document.querySelector('.lphead .w, header.bar, header.header');
      if (bar) bar.appendChild(make('thsw--bar')); else document.body.appendChild(make('thsw--float'));
    }
    label();
  }
  apply(saved());
  if (mq) { var on = function () { if (!saved()) { meta(); label(); } }; if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
})();
