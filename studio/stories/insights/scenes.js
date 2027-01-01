/* Erklaervideo "Insights": Artikel, Marktbriefing, Aktienmagazin, Aktienreport. Szene 2 bis 5 zeigen echte Ansichten (bilder/, Stand 01.01.2027). */
(function () {
  var I = Story.icon;
  function P(d) { return '<svg viewBox="0 0 24 24"><path class="ic" style="stroke-width:1.9" d="' + d + '"/></svg>'; }
  var NEWS = 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-3 2M7.5 9h6M7.5 12.5h6M7.5 16h4';
  // Heft: Titel vorn, zwei Innenseiten schieben sich beim Ereignis links und rechts heraus
  function heft(id, n, s) { return s.map(function (x, i) { return '<div id="' + id + 'h' + i + '" class="abs" style="left:196px;top:10px;width:560px;height:792px">' + Story.bilder(id + 'b' + i, [n + '-' + x], 'inset:0;border-radius:20px') + '</div>'; }).join(''); }
  function faecher(id, t, k, a, e) { var x = k.eio(k.seg(t, e - .5, e + .4)), p = [[-196, -7], [196, 7], [0, 0]]; for (var i = 0; i < 3; i++) { var el = k.$(id + 'h' + i), q = k.eo(k.seg(t, a + .1, a + .6)); el.style.opacity = i < 2 ? (x > .001 ? 1 : 0) : q; el.style.transform = 'translate(' + (p[i][0] * x) + 'px,' + ((1 - q) * 80 + (i < 2 ? 10 : 0) * x) + 'px) rotate(' + (p[i][1] * x) + 'deg) scale(' + (1 - (i < 2 ? .12 : .1) * x) + ')'; } }
  var LINE = 'M0 300 L90 250 L160 290 L250 190 L330 240 L420 120 L500 210 L580 330 L660 280 L740 390 L830 340 L952 450';
  Story.define({
    look: 'neu', kicker: 'Insights', finKick: 'Insights', finSub: 'In deiner Vision Universe App',
    scenes: [
      { hl: 'Die Börse<br>bewegt sich. <span class="lime">Warum?</span>',
        html: '<svg class="abs" style="left:0;top:60px" width="952" height="560" viewBox="0 0 952 560"><defs><linearGradient id="ig" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".28"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs><path id="ia" d="' + LINE + ' L952 560 L0 560 Z" fill="url(#ig)"/><path id="il" class="dr" pathLength="1" d="' + LINE + '" stroke="#c8f531" stroke-width="10"/></svg><div id="iq" class="abs" style="left:610px;top:60px;opacity:0"><span class="tile wh" style="width:200px;height:200px;font-weight:900;font-size:140px;line-height:1">?</span></div>',
        anim: function (t, k) { k.draw('il', t, -.4, 2); k.$('ia').style.opacity = k.seg(t, .8, 1.6); k.zoom('iq', t, k.ev('a', 1.5), .5); } },
      { hl: 'Jeden Tag<br><span class="lime">eigene Artikel.</span>',
        html: Story.bilder('i', ['start', 'artikel'], 'left:176px;top:0;width:600px;height:850px;border-radius:44px'),
        anim: function (t, k, a) { k.pop('i', t, a + .15, 70, .6); k.flip('i', t, [a, k.ev('w1', a + 3)]); } },
      { hl: 'Der Börsentag<br><span class="lime">in Bildern.</span>',
        html: Story.bilder('ib', ['briefing-1', 'briefing-2', 'briefing-3'], 'left:176px;top:0;width:600px;height:850px;border-radius:44px'),
        anim: function (t, k, a) { k.pop('ib', t, a + .15, 60, .6); k.flip('ib', t, [a, a + 2.1, k.ev('tp', a + 4)]); } },
      { hl: 'Das<br><span class="lime">Aktienmagazin.</span>', html: heft('im', 'magazin', ['06', '03', '01']), anim: function (t, k, a) { faecher('im', t, k, a, k.ev('m2', a + 2.5)); } },
      { hl: 'Der<br><span class="lime">Aktienreport.</span>', html: heft('ir', 'report', ['09', '03', '01']), anim: function (t, k, a) { faecher('ir', t, k, a, k.ev('r2', a + 2)); } },
      { hl: 'Klar erklärt.<br><span class="lime">Mit Quellen.</span>',
        html: '<div id="it" class="card abs" style="left:0;right:0;top:0;padding:44px 48px;opacity:0"><div style="font-weight:700;font-size:46px;line-height:1.35;letter-spacing:-.02em">Firma A steigert ihre <span id="itm" style="border-radius:14px;padding:0 12px;font-weight:900">Marge</span> im dritten Quartal.</div><div id="itx" style="margin-top:28px;border-radius:36px;background:#c8f531;color:#101318;padding:28px 36px;font-weight:800;font-size:40px;line-height:1.25;opacity:0">Marge: was vom Umsatz<br>als Gewinn übrig bleibt.</div></div>' +
          '<div id="iqu" class="card abs row" style="left:0;right:0;top:430px;height:170px;padding:0 48px;gap:32px;opacity:0"><span class="tile" style="width:96px;height:96px;flex:none">' + P(NEWS) + '</span><div><div style="font-weight:900;font-size:46px;letter-spacing:-.03em">Quellen</div><div class="lab" style="color:#a1a7af;margin-top:4px">Bericht der Firma, eigene Daten</div></div></div>',
        anim: function (t, k, a) { k.pop('it', t, a + .1, 36); var m = k.seg(t, a + .7, a + 1); k.$('itm').style.background = 'rgba(200,245,49,' + m + ')'; k.$('itm').style.color = m > .5 ? '#101318' : ''; k.pop('itx', t, a + .95, 20); k.pop('iqu', t, k.ev('qu', a + 2.2) - .35, 30); } },
      { hl: 'Verstehen, was<br>die Börse <span class="lime">bewegt.</span>',
        html: '<div id="iapp" class="card abs row" style="left:0;right:0;top:40px;padding:44px;gap:36px;opacity:0"><span class="tile" style="width:150px;height:150px;flex:none">' + I('insights') + '</span><div><div class="big lime" style="font-size:84px">Insights</div><div class="lab" style="margin-top:12px;color:#a1a7af">Artikel, Briefing, Magazin</div></div></div>',
        anim: function (t, k, a) { k.zoom('iapp', t, a + .2, .6); } }
    ]
  });
})();
