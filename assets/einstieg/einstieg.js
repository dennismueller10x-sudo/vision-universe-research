/* Einstieg: Startbildschirm und Führung in vier Bildern (Markup: scripts/home/einstieg.mjs). Läuft unter / und in der nativen App.
   Ohne JavaScript steht die Führung einfach unter dem Startbildschirm, alle Knöpfe sind normale Links.
   Die App fängt die Ziele selbst ab: Ereignis „es:ziel“ (detail = neu | anmelden | dabei | umsehen) mit preventDefault(). */
(function () {
  'use strict';
  var root = document.getElementById('einstieg');
  if (!root) return;
  var start = document.getElementById('es-start'), tour = document.getElementById('tour'), sl = root.querySelector('.es-slides'), bg = root.querySelector('.es-bg');
  var bars = root.querySelectorAll('.es-bars i'), at = 0, web = !!root.querySelector('[data-vu-menu-toggle]');
  var calm = false; try { calm = matchMedia('(prefers-reduced-motion:reduce)').matches; } catch (e) { /* alter Browser */ }
  /* Auf Englisch fehlt das Bild zur Vorsorge (assets/vu-lang.js blendet es aus). */
  function count() { return Array.prototype.filter.call(sl.children, function (x) { return getComputedStyle(x).display !== 'none'; }).length; }
  function paint() {
    var N = count();
    var w = sl.clientWidth || 1, x = sl.scrollLeft / w;
    at = Math.max(0, Math.min(N - 1, Math.round(x)));
    for (var i = 0; i < N; i++) bars[i].className = i <= at ? 'is-on' : '';
    tour.setAttribute('data-es-bild', at === N - 1 ? 'ende' : String(at));
    if (bg) bg.style.transform = tour.hidden ? '' : 'translateX(' + (-Math.max(0, bg.offsetWidth - root.clientWidth) * Math.min(1, x / (N - 1))) + 'px)';
  }
  function to(i) { var N = count(); sl.scrollTo({ left: Math.max(0, Math.min(N - 1, i)) * sl.clientWidth, behavior: calm ? 'auto' : 'smooth' }); }
  function show(t) {
    tour.hidden = !t; start.hidden = t;
    document.documentElement.classList.toggle('es-tour-offen', t);
    if (t) { sl.scrollLeft = 0; try { sl.focus({ preventScroll: true }); } catch (e) { sl.focus(); } }
    paint();
  }
  function openTour() { if (web && location.hash !== '#tour') history.pushState({ es: 1 }, '', '#tour'); show(true); }
  function openStart() { if (web && history.state && history.state.es) history.back(); else { if (web) history.replaceState(null, '', location.pathname + location.search); show(false); } }
  root.classList.add('es-js');
  show(web && location.hash === '#tour');
  sl.addEventListener('scroll', paint, { passive: true });
  if (window.ResizeObserver) new ResizeObserver(function () { if (!sl.clientWidth) return; sl.scrollLeft = at * sl.clientWidth; paint(); }).observe(sl);
  if (web) window.addEventListener('popstate', function () { show(location.hash === '#tour'); });
  root.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-es]');
    if (!b) return;
    var z = b.getAttribute('data-es');
    if (z === 'tour') { e.preventDefault(); openTour(); }
    else if (z === 'start') openStart();
    else if (z === 'weiter') to(at + 1);
    else if (z === 'ende') to(count() - 1);
    else {
      if (!root.dispatchEvent(new CustomEvent('es:ziel', { detail: z, cancelable: true }))) e.preventDefault();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (tour.hidden || (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft')) return;
    e.preventDefault(); to(at + (e.key === 'ArrowRight' ? 1 : -1));
  });
  window.VUEinstieg = { start: function () { show(false); }, tour: openTour };
})();
