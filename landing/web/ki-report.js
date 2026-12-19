/* KI-Report 2027: Umschalter "Als Tabelle zeigen" (CSP-konform als eigene Datei) */
(function () {
  document.querySelectorAll('.ki-tab-k').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var box = btn.closest('.mr-chart');
      var an = box.classList.toggle('tabelle');
      btn.textContent = an ? 'Als Grafik zeigen' : 'Als Tabelle zeigen';
    });
  });
})();
