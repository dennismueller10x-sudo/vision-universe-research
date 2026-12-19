/* VUInfo: „Auf einen Blick“ in den Info-Fenstern der Produkt-Startseiten (Owner 12.–17.12.2026: nicht als Box oben, sondern im
   vorhandenen Fenster; groß, mit Symbolen, kurze Wörter, kein Kleingedrucktes). Vier Kacheln je Produkt.
   Keine Renditezahlen ohne Owner-Freigabe. */
(function (root, factory) {
  var api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  root.VUInfo = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  var ICON = {
    pruef: '<path d="M4 12.5l5 5L20 6.5"/>',
    neu: '<path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7"/>',
    test: '<path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3"/><path d="M7.5 15h9"/>',
    auge: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    lernt: '<path d="M12 3l2.2 5.3L20 9l-4.4 3.8L17 19l-5-3-5 3 1.4-6.2L4 9l5.8-.7z"/>',
    amt: '<path d="M3 21h18M5 21V10M19 21V10M9.5 21V10M14.5 21V10M2 10l10-6 10 6z"/>',
    kal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    trend: '<path d="M3 17l6-6 4 4 8-8M15 7h6v6"/>',
    leute: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6.5 6.5 0 0 1 3.5 6"/>',
    welle: '<path d="M2 16l4-7 4 4 4-9 4 8 4-3"/>',
    zone: '<rect x="3" y="9" width="18" height="6" rx="2"/><path d="M3 5h18M3 19h18" stroke-dasharray="2 3"/>',
    stop: '<circle cx="12" cy="12" r="9"/><path d="M6 18L18 6"/>',
    flagge: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
    stufen: '<path d="M4 20h4v-5h4v-5h4V5h4"/>',
    filter: '<path d="M3 5h18l-7 8v6l-4 2v-8z"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/>',
    doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
    lock: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    waage: '<path d="M12 3v18M6 21h12M4 7h16M7 7l-3 7a3 3 0 0 0 6 0zM17 7l-3 7a3 3 0 0 0 6 0z"/>',
    bank: '<path d="M3 21h18M5 21v-9M19 21v-9M9.5 21v-9M14.5 21v-9M3 9l9-6 9 6z"/>',
    haus: '<path d="M4 11l8-7 8 7v10H4z"/><path d="M10 21v-6h4v6"/>',
    schild: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
    liste: '<path d="M9 6h12M9 12h12M9 18h12"/><path d="M3.5 6l1.5 1.5L7.5 5M3.5 12l1.5 1.5 2.5-2.5M3.5 18l1.5 1.5 2.5-2.5"/>',
    uhr: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    rang: '<path d="M4 21V14M10 21V8M16 21V11M22 21H2"/><path d="M20 3v7"/>',
    geld: '<circle cx="12" cy="12" r="9"/><path d="M15 9a3 2.5 0 0 0-6 0c0 3 6 1.5 6 4.5a3 2.5 0 0 1-6 0M12 5v14"/>',
    buch: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3z"/><path d="M5 17a3 3 0 0 1 3-3h11"/>'
  };
  /* Bilder für Wischkarten (120 × 60): Linie in Schriftfarbe, Akzent neongrün, Grenze rot gestrichelt. */
  var LI = "#c6f432", RE = "#ff5a5f";
  function bild(inner) { return '<svg viewBox="0 0 120 60" aria-hidden="true" fill="none" stroke-linecap="round" stroke-linejoin="round">' + inner + "</svg>"; }
  function nb(x, y, t, c) { return '<circle cx="' + x + '" cy="' + y + '" r="6" fill="' + (c || "currentColor") + '"/><text x="' + x + '" y="' + (y + 3) + '" text-anchor="middle" font-size="8" font-weight="900" fill="#000" stroke="none">' + t + "</text>"; }
  var BILD = {
    impuls: bild('<path d="M6 52L30 30L42 40L74 10L86 20L112 6" stroke="currentColor" stroke-width="3"/>' + nb(30, 30, 1) + nb(42, 40, 2) + nb(74, 10, 3, LI) + nb(86, 20, 4) + nb(112, 6, 5)),
    korrektur: bild('<path d="M6 6L44 44L64 26L108 52" stroke="currentColor" stroke-width="3"/>' + nb(44, 44, "A") + nb(64, 26, "B") + nb(108, 52, "C", LI)),
    ungueltig: bild('<path d="M4 40H116" stroke="' + RE + '" stroke-width="2.5" stroke-dasharray="5 4"/><path d="M8 14L40 28L60 18L82 34L98 50" stroke="currentColor" stroke-width="3"/><path d="M94 46l10 10M104 46l-10 10" stroke="' + RE + '" stroke-width="3"/>'),
    neuzaehlung: bild('<path d="M6 50L40 22" stroke="currentColor" stroke-width="3"/><path d="M40 22L70 32L112 6" stroke="' + LI + '" stroke-width="3"/><path d="M40 22L74 14L112 50" stroke="currentColor" stroke-width="2.5" stroke-dasharray="4 4" opacity=".6"/>'),
    klarheit: bild('<rect x="8" y="8" width="20" height="46" rx="4" fill="' + LI + '"/><rect x="36" y="20" width="20" height="34" rx="4" fill="currentColor" opacity=".75"/><rect x="64" y="32" width="20" height="22" rx="4" fill="currentColor" opacity=".45"/><rect x="92" y="44" width="20" height="10" rx="4" fill="currentColor" opacity=".25"/>' +
      ["A", "B", "C", "D"].map(function (t, i) { return '<text x="' + (18 + i * 28) + '" y="' + [24, 36, 48, 40][i] + '" text-anchor="middle" font-size="10" font-weight="900" stroke="none" fill="' + (i > 2 ? "currentColor" : "#000") + '">' + t + "</text>"; }).join("")),
    zone: bild('<rect x="4" y="34" width="112" height="14" rx="3" fill="' + LI + '" opacity=".35"/><path d="M6 8L40 30L56 42L72 26L112 6" stroke="currentColor" stroke-width="3"/><circle cx="56" cy="42" r="4" fill="' + LI + '"/>')
  };
  var CSS = ".vu-wg{margin:20px 0 6px;text-align:left}" +
    ".vu-wg-h{margin:0 0 10px;font-size:20px;font-weight:900;letter-spacing:-.01em}" +
    ".vu-wg-g{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    ".vu-wg-k{display:flex;flex-direction:column;gap:10px;padding:14px;border-radius:16px;background:var(--vu-card,#1c1c1f);border:1px solid var(--vu-hair,#2a2a2e)}" +
    ".vu-wg .vu-wg-i{flex:none;display:flex;margin:0;opacity:1;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:var(--vu-lime,#c6f432);color:#000}" +
    ".vu-wg svg{display:block;width:auto;height:auto;flex:none}" +
    ".vu-wg-k b{display:block;font-size:16px;font-weight:900;line-height:1.2}" +
    ".vu-wg-k p span{display:block;margin-top:3px;font-size:13px;line-height:1.35;opacity:.7}";
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function svg(p) { return '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">' + p + "</svg>"; }
  var TEXT = {
    elliott: [["neu", "Täglich neu", "Alle Aktien, jeder Handelstag"], ["test", "Getestet seit 2005", "S&P 500 und Nasdaq-100"],
      ["auge", "Jede Zählung offen", "Auch die falschen"], ["lernt", "Lernt laufend", "Aus jedem Ergebnis"]],
    quant: [["neu", "Täglich neu", "Kurse und Scores aller Aktien"], ["amt", "Zahlen von der SEC", "Direkt aus den Pflichtmeldungen"],
      ["kal", "15 Jahre geprüft", "2010 bis 2025"], ["trend", "Momentum vorn", "Im Test am deutlichsten"]],
    chartbild: [["welle", "Wellen gezählt", "Nach festen Elliott-Regeln"], ["zone", "Zone laut Methode", "Wo der Rücksetzer enden kann"], ["flagge", "Ziele", "Nächstes und großes Ziel"], ["stop", "Ungültig-Marke", "Ab hier gilt das Bild nicht"]],
    supertrader: [["neu", "Jeden Morgen neu", "Nach jedem US-Handelstag"], ["leute", "13 Profi-Methoden", "Feste Regeln, alle US-Aktien"],
      ["buch", "Musterdepot je Methode", "Jeder Kauf protokolliert"], ["test", "Getestet seit 2016", "Rückwärtstest je Methode"]]
  };
  /* Wischkarten (Vorschlag 17.12.2026): eine Karte je Begriff – Symbol, Schlagwort, eine Zeile; Antippen blendet 1–2 Sätze ein. */
  var SW_CSS = ".vu-sw{margin:16px -20px 4px;text-align:left}.vu-sw-h{margin:0 20px 10px;font-size:20px;font-weight:900}" +
    ".vu-sw-r{display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:0 20px 4px;scrollbar-width:none}.vu-sw-r::-webkit-scrollbar{display:none}" +
    ".vu-sw-k{flex:0 0 72%;scroll-snap-align:center;display:flex;flex-direction:column;gap:10px;padding:16px;border-radius:18px;background:var(--vu-card,#1c1c1f);border:1px solid var(--vu-hair,#2a2a2e);color:inherit;font:inherit;text-align:left;cursor:pointer}" +
    ".vu-sw-k .vu-wg-i{flex:none;display:flex;margin:0;opacity:1;align-items:center;justify-content:center;width:44px;height:44px;border-radius:13px;background:var(--vu-lime,#c6f432);color:#000}" +
    ".vu-sw-k b{font-size:18px;font-weight:900;line-height:1.2}.vu-sw-k .vu-sw-s{font-size:14px;opacity:.72;line-height:1.35}" +
    ".vu-sw-m{display:none;font-size:13.5px;line-height:1.45;opacity:.88;border-top:1px solid var(--vu-hair,#2a2a2e);padding-top:10px}.vu-sw-k[aria-expanded=true] .vu-sw-m{display:block}" +
    ".vu-sw-plus{margin-left:auto;font-size:12px;font-weight:800;opacity:.6}.vu-sw-top{display:flex;align-items:center}" +
    ".vu-sw-bild{display:block;height:84px;margin:-2px 0 2px;color:var(--vu-ink,#f2f2f4)}.vu-sw-bild svg{display:block;width:100%;height:84px}" +
    ".vu-sw-d{display:flex;justify-content:center;gap:6px;margin-top:10px}.vu-sw-d i{width:6px;height:6px;border-radius:3px;background:currentColor;opacity:.25;transition:all .2s}.vu-sw-d i.on{width:18px;opacity:.9;background:var(--vu-lime,#c6f432)}";
  /* cards: [[icon, Schlagwort, eine Zeile, mehr?]] */
  var swBound = false;
  function swBind() {
    if (swBound || typeof document === "undefined") return; swBound = true;
    if (!document.getElementById("vu-sw-css")) { var st = document.createElement("style"); st.id = "vu-sw-css"; st.textContent = SW_CSS; document.head.appendChild(st); }
    document.addEventListener("scroll", function (e) {
      var row = e.target; if (!row.classList || !row.classList.contains("vu-sw-r")) return;
      var k = row.children[0], w = k ? k.offsetWidth + 10 : 1, i = Math.round(row.scrollLeft / w), dots = row.parentNode.querySelectorAll(".vu-sw-d i");
      [].forEach.call(dots, function (d, j) { d.classList.toggle("on", j === i); });
    }, true);
    document.addEventListener("click", function (e) {
      var k = e.target.closest && e.target.closest(".vu-sw-k"); if (!k || !k.querySelector(".vu-sw-m")) return;
      var o = k.getAttribute("aria-expanded") === "true"; k.setAttribute("aria-expanded", o ? "false" : "true");
      var p = k.querySelector(".vu-sw-plus"); if (p) p.textContent = o ? "Mehr +" : "Weniger −";
    });
  }
  /* cards: [[icon, Schlagwort, eine Zeile, mehr?]] → HTML (Verhalten über swBind, einmal je Dokument) */
  function swiperHtml(title, cards) {
    swBind();
    return '<section class="vu-sw" aria-label="' + esc(title || "Kurz erklärt") + '">' + (title ? '<h3 class="vu-sw-h">' + esc(title) + "</h3>" : "") + '<div class="vu-sw-r">' + cards.map(function (c) {
      var head = c[0].charAt(0) === "<" ? '<span class="vu-sw-bild">' + c[0] + "</span>" : '<span class="vu-sw-top"><span class="vu-wg-i">' + svg(ICON[c[0]] || ICON.info) + "</span>" + (c[3] ? '<span class="vu-sw-plus">Mehr +</span>' : "") + "</span>";
      return '<button type="button" class="vu-sw-k" aria-expanded="false">' + head + "<b>" + esc(c[1]) + '</b><span class="vu-sw-s">' + esc(c[2]) + "</span>" + (c[3] ? '<span class="vu-sw-m">' + esc(c[3]) + "</span>" : "") + "</button>";
    }).join("") + '</div><div class="vu-sw-d" aria-hidden="true">' + cards.map(function (_, i) { return "<i" + (i ? "" : ' class="on"') + "></i>"; }).join("") + "</div></section>";
  }
  function swiper(title, cards) {
    if (typeof document === "undefined") return null;
    var t = document.createElement("template"); t.innerHTML = swiperHtml(title, cards); return t.content.firstChild;
  }
  function css() {
    if (typeof document === "undefined" || document.getElementById("vu-wg-css")) return;
    var st = document.createElement("style"); st.id = "vu-wg-css"; st.textContent = CSS; document.head.appendChild(st);
  }
  /* HTML des Abschnitts für ein Produkt (elliott | quant | supertrader) */
  function html(id) {
    var rows = TEXT[id]; if (!rows) return "";
    css();
    return '<section class="vu-wg" aria-label="Auf einen Blick"><h3 class="vu-wg-h">Auf einen Blick</h3><div class="vu-wg-g">' + rows.map(function (r) {
      return '<div class="vu-wg-k"><span class="vu-wg-i">' + svg(ICON[r[0]]) + "</span><p style=\"margin:0\"><b>" + esc(r[1]) + "</b><span>" + esc(r[2]) + "</span></p></div>";
    }).join("") + "</div></section>";
  }
  function node(id) {
    if (typeof document === "undefined") return null;
    var t = document.createElement("template"); t.innerHTML = html(id); return t.content.firstChild;
  }

  /* Steckbrief (Owner 17.12.2026): eine Zeile, Schlagwort-Chips mit Icon, ein Bild, Ablauf-Kacheln, Feature-Kacheln.
     spec = { tags: [[icon, wort]], bild: { h, svg }, ablauf: { h, steps: [wort] }, features: { h, items: [[icon, titel, zeile]] } } */
  var SB_CSS = ".vu-sb{display:flex;flex-direction:column;gap:22px;margin:8px 0 18px;text-align:left}.vu-sb h3{margin:0 0 10px;font-size:20px;font-weight:900}" +
    ".vu-sb-tags{display:flex;flex-wrap:wrap;gap:8px}.vu-sb-tag{display:inline-flex;align-items:center;gap:6px;padding:8px 12px;border-radius:999px;background:var(--vu-card,#1c1c1f);border:1px solid var(--vu-hair,#2a2a2e);font-size:14px;font-weight:800}.vu-sb-tag svg{color:" + LI + "}" +
    ".vu-sb-bild{border-radius:18px;background:var(--vu-card,#1c1c1f);padding:14px}.vu-sb-bild svg{display:block;width:100%;height:auto}" +
    ".vu-sb-flow{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.vu-sb-flow.n2,.vu-sb-flow.n4{grid-template-columns:repeat(2,1fr)}" +
    ".vu-sb-step{display:flex;flex-direction:column;align-items:center;gap:6px;padding:12px 6px;border-radius:14px;background:var(--vu-card,#1c1c1f);text-align:center;font-size:13px;font-weight:800;line-height:1.2}" +
    ".vu-sb-step i{display:flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:" + LI + ";color:#000;font-style:normal;font-weight:900}" +
    ".vu-sb .vu-wg{margin:0}";
  function steckbrief(spec) {
    css();
    if (typeof document !== "undefined" && !document.getElementById("vu-sb-css")) { var st = document.createElement("style"); st.id = "vu-sb-css"; st.textContent = SB_CSS; document.head.appendChild(st); }
    var h = '<div class="vu-sb">';
    if (spec.tags) h += '<div class="vu-sb-tags">' + spec.tags.map(function (t) { return '<span class="vu-sb-tag">' + svg(ICON[t[0]] || ICON.info).replace(/width="22" height="22"/, 'width="16" height="16"') + esc(t[1]) + "</span>"; }).join("") + "</div>";
    if (spec.bild) h += "<section>" + (spec.bild.h ? "<h3>" + esc(spec.bild.h) + "</h3>" : "") + '<div class="vu-sb-bild">' + spec.bild.svg + "</div></section>";
    if (spec.ablauf) h += "<section><h3>" + esc(spec.ablauf.h) + '</h3><div class="vu-sb-flow n' + spec.ablauf.steps.length + '">' + spec.ablauf.steps.map(function (x, i) { return '<div class="vu-sb-step"><i>' + (i + 1) + "</i>" + esc(x) + "</div>"; }).join("") + "</div></section>";
    if (spec.features) h += "<section><h3>" + esc(spec.features.h) + '</h3><div class="vu-wg"><div class="vu-wg-g">' + spec.features.items.map(function (r) {
      return '<div class="vu-wg-k"><span class="vu-wg-i">' + svg(ICON[r[0]] || ICON.info) + "</span><p><b>" + esc(r[1]) + "</b><span>" + esc(r[2]) + "</span></p></div>"; }).join("") + "</div></div></section>";
    return h + "</div>";
  }
  function steckbriefNode(spec) { var t = document.createElement("template"); t.innerHTML = steckbrief(spec); return t.content; }
  return { steckbrief: steckbrief, steckbriefNode: steckbriefNode, icon: function (k, n) { return svg(ICON[k] || ICON.info).replace(/width="22" height="22"/, 'width="' + (n || 22) + '" height="' + (n || 22) + '"'); }, html: html, node: node, swiper: swiper, swiperHtml: swiperHtml, BILD: BILD, TEXT: TEXT };
});
