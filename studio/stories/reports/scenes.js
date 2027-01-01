/* Erklaervideo "Reports": Bedingungen in einem Satz, drei Staerken, Treffer, fertiges Heft als PDF. Ab Szene 5 ein echter Report aus der App (bilder/, Stand 30.12.2026). */
(function () {
  var I = Story.icon;
  var logo = '<span class="eb" style="font-size:22px;letter-spacing:.08em"><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#9fca12;margin-right:10px"></i>Report</span>';
  function rows(n, f) { return ['A', 'B', 'C', 'D', 'E'].slice(0, n).map(function (x, i) { return '<div class="row" style="gap:18px;padding:16px 0;border-top:2px solid rgba(16,19,24,.1);font-weight:800;font-size:' + f + 'px"><span style="color:#7b828b;width:28px">' + (i + 1) + '</span><span style="white-space:nowrap">Aktie ' + x + '</span><span class="ln" style="margin-left:auto;flex:none;width:' + (f < 30 ? 66 - i * 12 : 120 - i * 18) + 'px;background:#c8f531"></span></div>'; }).join(''); }
  function check(c) { return '<svg viewBox="0 0 24 24" style="width:52px;height:52px;flex:none;color:' + (c || '#c8f531') + '"><path class="ic" d="M5 12.5 L10 17.5 L19 7"/></svg>'; }
  var BED = ['Umsatz wächst', 'Hohe Marge', 'Wenig Schulden'], ST = ['locker', 'mittel', 'streng'];
  // 12 x 6 Punkte, neun Treffer
  var HIT = [7, 14, 22, 27, 35, 41, 50, 58, 66], dots = '';
  for (var d = 0; d < 72; d++) dots += '<i id="rd' + d + '" class="abs" style="left:' + (d % 12 * 80 + 8) + 'px;top:' + (Math.floor(d / 12) * 66) + 'px;width:36px;height:36px;border-radius:50%;background:#3a3d42"></i>';

  Story.define({
    look: 'neu', kicker: 'Reports', finKick: 'Reports', finSub: 'In deiner Vision Universe App',
    scenes: [
      { hl: 'Deine Liste.<br><span class="lime">Dein Report.</span>',
        html: '<div id="rp0" class="paper" style="left:216px;top:20px;width:520px;height:660px;background:#c8f531"></div><div id="rp1" class="paper" style="left:216px;top:20px;width:520px;height:660px;background:#d9dad6"></div>' +
          '<div id="rp2" class="paper" style="left:216px;top:20px;width:520px;height:660px;padding:40px 44px">' + logo + '<div style="font-weight:900;font-size:58px;line-height:1;letter-spacing:-.04em;margin:26px 0 20px">Mein eigener Report</div><div class="row" style="gap:16px;margin-bottom:22px"><span style="font-weight:900;font-size:96px;letter-spacing:-.05em;line-height:1">9</span><span style="font-weight:800;font-size:34px">Aktien</span></div>' + rows(4, 34) + '</div>',
        anim: function (t, k) { var x = k.back(k.seg(t, .15, 1)), y = Math.sin(t * 1.4) * 5; k.$('rp0').style.transform = 'translateY(' + y + 'px) rotate(' + (-11 * x) + 'deg) translateX(' + (-34 * x) + 'px)'; k.$('rp1').style.transform = 'translateY(' + y + 'px) rotate(' + (9 * x) + 'deg) translateX(' + (34 * x) + 'px)'; k.$('rp2').style.transform = 'translateY(' + y + 'px) rotate(' + (-2 * x) + 'deg)'; } },
      { hl: 'Alles in<br><span class="lime">einem Satz.</span>',
        html: '<div id="rs" class="card abs" style="left:0;right:0;top:20px;padding:56px 52px;background:#c8f531;color:#101318"><div class="eb">Dein Report in einem Satz</div><div style="font-weight:900;font-size:76px;line-height:1.3;letter-spacing:-.045em;margin-top:26px">Zeig mir Aktien aus <span id="rs1" class="mark">dem ganzen Markt</span>, bei denen <span id="rs2" class="mark">der Umsatz wächst</span>.</div></div>',
        anim: function (t, k, a) { k.pop('rs', t, a + .25, 40); ['w', 'b'].forEach(function (e, i) { var x = k.ev(e, a + 2 + i), el = k.$('rs' + (i + 1)), on = k.seg(t, x - .1, x + .15); el.style.transform = 'scale(' + (1 + .07 * k.pulse(t, x - .05, .6)) + ')'; el.style.color = on > .5 ? '#c8f531' : '#8d949c'; }); } },
      { hl: 'Du stellst die<br><span class="lime">Bedingungen.</span>',
        html: BED.map(function (b, i) { return '<div id="rb' + i + '" class="card abs" style="left:0;right:0;top:' + (i * 232) + 'px;height:208px;padding:30px 40px;opacity:0"><div class="row" style="justify-content:space-between"><span style="font-weight:900;font-size:46px;letter-spacing:-.03em">' + b + '</span>' + check() + '</div><div style="position:relative;display:flex;margin-top:20px;background:#232325;border-radius:36px;height:72px"><i id="rbk' + i + '" class="abs" style="left:0;top:0;width:33.333%;height:72px;border-radius:36px;background:#c8f531"></i>' + ST.map(function (s, j) { return '<span id="rbs' + i + j + '" style="position:relative;flex:1;text-align:center;line-height:72px;font-weight:800;font-size:34px">' + s + '</span>'; }).join('') + '</div></div>'; }).join(''),
        anim: function (t, k, a) { var at = [a + .1, a + .4, a + .7], s = k.ev('st', a + 1), to = [1, 2, 1]; for (var i = 0; i < 3; i++) { k.pop('rb' + i, t, at[i], 30); var x = to[i] * k.eio(k.seg(t, s + .5 + i * .25, s + 1.2 + i * .25)); k.$('rbk' + i).style.transform = 'translateX(' + (x * 100) + '%)'; for (var j = 0; j < 3; j++) k.$('rbs' + i + j).style.color = Math.abs(x - j) < .5 ? '#101318' : '#a1a7af'; } } },
      { hl: 'Die App<br><span class="lime">rechnet.</span>',
        html: '<div class="abs" style="left:0;right:0;top:10px;height:400px">' + dots + '</div><div id="rt" class="card abs row" style="left:0;right:0;top:450px;padding:34px 44px;gap:32px;opacity:0"><span class="big lime" style="font-size:150px">9</span><div><div style="font-weight:900;font-size:52px;letter-spacing:-.03em">Treffer</div><div class="lab" style="margin-top:6px;color:#a1a7af">erfüllen alle Bedingungen</div></div></div>',
        anim: function (t, k, a) { var r = k.ev('r', a + 1); for (var i = 0; i < 72; i++) { var el = k.$('rd' + i), h = HIT.indexOf(i), x = k.seg(t, a + .35 + (i % 12) * .09, a + .6 + (i % 12) * .09); if (h < 0) { el.style.opacity = 1 - .72 * x; el.style.transform = 'scale(' + (1 - .4 * x) + ')'; } else { el.style.background = x > .5 ? '#c8f531' : '#3a3d42'; el.style.transform = 'scale(' + (1 + .35 * k.back(x) * (x > 0 ? 1 : 0)) + ')'; } } k.pop('rt', t, r + .1, 36); } },
      { hl: 'So sieht<br><span class="lime">er aus.</span>',
        html: Story.bilder('rx', ['seite-00'], 'left:176px;top:0;width:600px;height:840px;border-radius:22px'),
        anim: function (t, k, a, b) { k.pop('rx', t, a + .15, 90, .6); k.$('rx0').style.transform = 'scale(' + (1 + .12 * k.eio(k.seg(t, a + 1, b - 1))) + ')'; k.$('rx0').style.transformOrigin = '50% 14%'; } },
      { hl: 'Liste. Profile.<br><span class="lime">Regeln.</span>',
        html: Story.bilder('ry', ['seite-03', 'seite-06', 'seite-16'], 'left:176px;top:0;width:600px;height:840px;border-radius:22px'),
        anim: function (t, k, a) { k.pop('ry', t, a + .1, 40); k.flip('ry', t, [a, k.ev('p2', a + 2), k.ev('p3', a + 4)]); } },
      { hl: 'Deine Liste<br>als <span class="lime">PDF.</span>',
        html: '<div id="rapp" class="card abs row" style="left:0;right:0;top:40px;padding:44px;gap:36px;opacity:0"><span class="tile" style="width:150px;height:150px;flex:none">' + I('reports') + '</span><div><div class="big lime" style="font-size:84px">Reports</div><div class="lab" style="margin-top:12px;color:#a1a7af">Bauen, lesen, speichern</div></div></div>',
        anim: function (t, k, a) { k.zoom('rapp', t, a + .2, .6); } }
    ]
  });
})();
