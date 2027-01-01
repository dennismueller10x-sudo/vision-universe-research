/* Erklaervideo "Reels": eine Firma in rund zwei Minuten, zum Durchtippen. Szene 2 und 3 zeigen das echte Reel zu Amazon (bilder/, Stand 30.12.2026). */
(function () {
  var I = Story.icon;
  function P(d, s) { return '<svg viewBox="0 0 24 24" style="' + (s || '') + '"><path class="ic" style="stroke-width:1.9" d="' + d + '"/></svg>'; }
  var D = { shop: 'M3 4h2.5l2.2 11h10.6l2-8H6.6M9 20h.01M17 20h.01', truck: 'M2 6h12v10H2zM14 10h4l3 3v3h-7M6.5 19a1.6 1.6 0 1 0 0-.01M17 19a1.6 1.6 0 1 0 0-.01', cloud: 'M7 18h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.1 3.5 3.5 0 0 0 7 18z', bars: 'M4 20h16M7 20v-6M12 20V6M17 20v-9', coin: 'M12 3v18M16.5 7.5C15.5 6 14 5.5 12 5.5c-2.5 0-4.3 1.2-4.3 3.1 0 4.4 9 2.2 9 6.8 0 2-2 3.1-4.7 3.1-2.3 0-4-.7-5-2.3', shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM8.5 12l2.5 2.5 4.5-5', warn: 'M12 4l9 16H3zM12 10v4M12 17h.01', house: 'M4 21V9l8-5 8 5v12M9 21v-6h6v6' };
  var CL = [['shop', 'on', 90, 30, 230, -8], ['truck', 'wh', 500, 0, 270, 7], ['cloud', '', 350, 270, 190, -3], ['bars', 'wh', 120, 380, 200, 9], ['coin', 'on', 610, 350, 220, -9]];
  var Q = 'Firma A';
  Story.define({
    look: 'neu', kicker: 'Reels', finKick: 'Reels', finSub: 'In deiner Vision Universe App',
    scenes: [
      { hl: 'Kennst du<br>die <span class="lime">Firma?</span>',
        html: CL.map(function (c, i) { return '<div id="ec' + i + '" class="abs" style="left:' + c[2] + 'px;top:' + c[3] + 'px"><span class="tile ' + c[1] + '" style="width:' + c[4] + 'px;height:' + c[4] + 'px">' + P(D[c[0]]) + '</span></div>'; }).join(''),
        anim: function (t, k) { CL.forEach(function (c, i) { var x = k.back(k.seg(t, .05 + i * .12, .7 + i * .12)); k.$('ec' + i).style.opacity = k.seg(t, i * .1, .2 + i * .12); k.$('ec' + i).style.transform = 'translateY(' + (Math.sin(t * 1.6 + i) * 9) + 'px) rotate(' + c[5] + 'deg) scale(' + (.5 + .5 * x) + ')'; }); } },
      { hl: 'In rund<br><span class="lime">zwei Minuten.</span>',
        html: '<div id="eph" class="abs" style="left:278px;top:0;width:396px;height:857px">' + Story.bilder('ep', ['start', 'satz', 'groesse'], 'inset:0;border-radius:56px;border:6px solid #262b31') + '<span id="etp" class="abs" style="left:290px;top:690px;width:90px;height:90px;border-radius:50%;border:6px solid #fff;background:rgba(255,255,255,.25);opacity:0"></span></div>',
        anim: function (t, k, a) { k.pop('eph', t, a + .15, 70, .6); var T = [a, a + 2.1, a + 3.9], p = Math.max(k.pulse(t, T[1] - .35, .6), k.pulse(t, T[2] - .35, .6)); k.flip('ep', t, T); k.$('etp').style.opacity = p; k.$('etp').style.transform = 'scale(' + (1.3 - .4 * p) + ')'; } },
      { hl: 'Zum Beispiel<br><span class="lime">Amazon.</span>',
        html: Story.bilder('ea', ['geschaeft', 'umsatz', 'stark', 'belasten'], 'left:176px;top:0;width:600px;height:850px;border-radius:44px'),
        anim: function (t, k, a) { k.pop('ea', t, a + .15, 60, .6); k.flip('ea', t, [a, k.ev('q2', a + 3.5), k.ev('q3', a + 5.5), k.ev('q4', a + 7)]); } },
      { hl: 'Zahlen mit<br><span class="lime">Quelle.</span>',
        html: '<div id="eq" class="card abs" style="left:0;right:0;top:20px;padding:54px 52px;opacity:0"><div class="row" style="gap:36px"><span class="tile on" style="width:150px;height:150px;flex:none">' + P('M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6') + '</span><div><div class="big" style="font-size:72px">Jahresbericht</div><div class="lab" style="margin-top:14px;color:#a1a7af">Pflichtbericht der Firma</div></div></div>' + [['bars', 'Umsatz'], ['coin', 'Gewinn'], ['shop', 'Bereiche']].map(function (x, i) { return '<div id="eqz' + i + '" class="row" style="gap:28px;margin-top:34px;opacity:0"><span class="tile" style="width:92px;height:92px;flex:none">' + P(D[x[0]]) + '</span><b style="font-size:48px;letter-spacing:-.03em">' + x[1] + '</b><svg viewBox="0 0 24 24" style="width:58px;height:58px;margin-left:auto;color:#c8f531"><path class="ic" d="M5 12.5 L10 17.5 L19 7"/></svg></div>'; }).join('') + '</div>',
        anim: function (t, k, a) { k.pop('eq', t, a + .1, 40); for (var i = 0; i < 3; i++) k.pop('eqz' + i, t, a + .4 + i * .3, 20); } },
      { hl: 'Such einfach<br>den <span class="lime">Namen.</span>',
        html: '<div id="en" class="card abs" style="left:0;right:0;top:0;padding:44px;text-align:center;opacity:0"><div class="big lime" style="font-size:190px"><span>5.000+</span></div><div style="font-weight:800;font-size:44px;margin-top:18px">Aktien mit Reel</div></div>' +
          '<div id="es" class="abs row" style="left:0;right:0;top:390px;height:150px;padding:0 20px 0 48px;gap:24px;border-radius:75px;background:#fff;color:#101318;opacity:0"><svg viewBox="0 0 24 24" style="width:56px;height:56px;flex:none"><circle class="ic" style="stroke-width:2.6" cx="10.5" cy="10.5" r="6.5"/><path class="ic" style="stroke-width:2.6" d="M15.5 15.5 L21 21"/></svg><span id="eqt" style="font-weight:800;font-size:52px"></span><span style="margin-left:auto;width:112px;height:112px;border-radius:50%;background:#c8f531;display:grid;place-items:center"><svg viewBox="0 0 24 24" style="width:54px;height:54px"><path d="M8 5 L19 12 L8 19 Z" fill="#101318"/></svg></span></div>',
        anim: function (t, k, a) { k.pop('en', t, a + .15, 36); var s = k.ev('su', a + 3.5); k.pop('es', t, s - .5, 30); k.$('eqt').textContent = Q.slice(0, Math.round(Q.length * k.seg(t, s, s + 1))); } },
      { hl: 'Eine Firma in<br><span class="lime">zwei Minuten.</span>',
        html: '<div id="eapp" class="card abs row" style="left:0;right:0;top:40px;padding:44px;gap:36px;opacity:0"><span class="tile" style="width:150px;height:150px;flex:none">' + I('reels') + '</span><div><div class="big lime" style="font-size:84px">Reels</div><div class="lab" style="margin-top:12px;color:#a1a7af">Antippen und verstehen</div></div></div>',
        anim: function (t, k, a) { k.zoom('eapp', t, a + .2, .6); } }
    ]
  });
})();
