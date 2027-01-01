/* Erklaervideo "Reports": erst die fertigen Reports (echte Regale und ein echter Report aus der App), dann selbst bauen (Satz, echtes Fenster mit den drei Staerken, Treffer), am Ende PDF. bilder/: Stand 30.12.2026 bis 01.01.2027. */
(function () {
  var I = Story.icon;
  var logo = '<span class="eb" style="font-size:22px;letter-spacing:.08em"><i style="display:inline-block;width:12px;height:12px;border-radius:50%;background:#9fca12;margin-right:10px"></i>Report</span>';
  function rows(n, f) { return ['A', 'B', 'C', 'D', 'E'].slice(0, n).map(function (x, i) { return '<div class="row" style="gap:18px;padding:16px 0;border-top:2px solid rgba(16,19,24,.1);font-weight:800;font-size:' + f + 'px"><span style="color:#7b828b;width:28px">' + (i + 1) + '</span><span style="white-space:nowrap">Aktie ' + x + '</span><span class="ln" style="margin-left:auto;flex:none;width:' + (f < 30 ? 66 - i * 12 : 120 - i * 18) + 'px;background:#c8f531"></span></div>'; }).join(''); }
  // 12 x 6 Punkte, neun Treffer
  var HIT = [7, 14, 22, 27, 35, 41, 50, 58, 66], dots = '';
  for (var d = 0; d < 72; d++) dots += '<i id="rd' + d + '" class="abs" style="left:' + (d % 12 * 80 + 8) + 'px;top:' + (Math.floor(d / 12) * 66) + 'px;width:36px;height:36px;border-radius:50%;background:#3a3d42"></i>';

  Story.define({
    look: 'neu', kicker: 'Reports', finKick: 'Reports', finSub: 'In deiner Vision Universe App',
    scenes: [
      { hl: 'Deine Frage.<br><span class="lime">Dein Report.</span>',
        html: '<div id="rp0" class="paper" style="left:216px;top:20px;width:520px;height:660px;background:#c8f531"></div><div id="rp1" class="paper" style="left:216px;top:20px;width:520px;height:660px;background:#d9dad6"></div>' +
          '<div id="rp2" class="paper" style="left:216px;top:20px;width:520px;height:660px;padding:40px 44px">' + logo + '<div style="font-weight:900;font-size:58px;line-height:1;letter-spacing:-.04em;margin:26px 0 20px">Dein fertiger Report</div><div class="row" style="gap:16px;margin-bottom:22px"><span style="font-weight:900;font-size:96px;letter-spacing:-.05em;line-height:1">9</span><span style="font-weight:800;font-size:34px">Aktien</span></div>' + rows(4, 34) + '</div>',
        anim: function (t, k) { var x = k.back(k.seg(t, .15, 1)), y = Math.sin(t * 1.4) * 5; k.$('rp0').style.transform = 'translateY(' + y + 'px) rotate(' + (-11 * x) + 'deg) translateX(' + (-34 * x) + 'px)'; k.$('rp1').style.transform = 'translateY(' + y + 'px) rotate(' + (9 * x) + 'deg) translateX(' + (34 * x) + 'px)'; k.$('rp2').style.transform = 'translateY(' + y + 'px) rotate(' + (-2 * x) + 'deg)'; } },
      { hl: 'Über 100<br><span class="lime">fertig.</span>',
        html: Story.bilder('rg', ['regale'], 'left:176px;top:0;width:600px;height:840px;border-radius:44px'),
        anim: function (t, k, a, b) { k.pop('rg', t, a + .1, 70, .5); var el = k.$('rg0'); el.style.height = 'auto'; el.style.transform = 'translateY(' + (-3250 * k.eio(k.seg(t, a + .7, b - .1))) + 'px)'; } },
      { hl: 'Zu vielen<br><span class="lime">Fragen.</span>',
        html: Story.bilder('rz', ['regal-dividende', 'regal-europa', 'regal-themen'], 'left:0;top:40px;width:952px;height:600px;border-radius:52px'),
        anim: function (t, k, a) { k.pop('rz', t, a + .1, 60, .5); k.flip('rz', t, [a, k.ev('d2', a + 2), k.ev('d3', a + 4)]); } },
      { hl: 'So sieht<br><span class="lime">einer aus.</span>',
        html: Story.bilder('ry', ['seite-00', 'seite-03', 'seite-06', 'seite-16'], 'left:176px;top:0;width:600px;height:840px;border-radius:22px'),
        anim: function (t, k, a) { k.pop('ry', t, a + .1, 60); k.flip('ry', t, [a, k.ev('p1', a + 2), k.ev('p2', a + 4), k.ev('p3', a + 6)]); } },
      { hl: 'Oder selbst<br><span class="lime">gebaut.</span>',
        html: '<div id="rs" class="card abs" style="left:0;right:0;top:20px;padding:56px 52px;background:#c8f531;color:#101318"><div class="eb">Dein Report in einem Satz</div><div style="font-weight:900;font-size:76px;line-height:1.3;letter-spacing:-.045em;margin-top:26px">Zeig mir Aktien aus <span id="rs1" class="mark">dem ganzen Markt</span>, bei denen <span id="rs2" class="mark">der Umsatz wächst</span>.</div></div>',
        anim: function (t, k, a) { k.pop('rs', t, a + .25, 40); [0, .8].forEach(function (d, i) { var x = k.ev('w', a + 2) + d, el = k.$('rs' + (i + 1)), on = k.seg(t, x - .1, x + .15); el.style.transform = 'scale(' + (1 + .07 * k.pulse(t, x - .05, .6)) + ')'; el.style.color = on > .5 ? '#c8f531' : '#8d949c'; }); } },
      { hl: 'Du stellst die<br><span class="lime">Bedingungen.</span>',
        html: Story.bilder('rb', ['stufe-0', 'stufe-1', 'stufe-2'], 'left:0;top:20px;width:952px;height:640px;border-radius:52px') + '<span id="rtp" class="abs" style="width:96px;height:96px;margin:-48px 0 0 -48px;border-radius:50%;border:6px solid #fff;background:rgba(255,255,255,.3);opacity:0"></span>',
        anim: function (t, k, a) { k.pop('rb', t, a + .1, 60, .5); var s = k.ev('st', a + 1), T = [a, s + 1.22, s + 2.04], n = t < T[1] ? 0 : t < T[2] ? 1 : 2; for (var i = 0; i < 3; i++) k.$('rb' + i).style.visibility = i === n ? 'visible' : 'hidden'; var q = k.pulse(t, T[1] - .3, .6), r = k.pulse(t, T[2] - .3, .6), el = k.$('rtp'); el.style.opacity = Math.max(q, r); el.style.left = (q > r ? 476 : 775) + 'px'; el.style.top = '350px'; } },
      { hl: 'Die App<br><span class="lime">rechnet.</span>',
        html: '<div class="abs" style="left:0;right:0;top:10px;height:400px">' + dots + '</div><div id="rt" class="card abs row" style="left:0;right:0;top:450px;padding:34px 44px;gap:32px;opacity:0"><span class="big lime" style="font-size:150px">9</span><div><div style="font-weight:900;font-size:52px;letter-spacing:-.03em">Treffer</div><div class="lab" style="margin-top:6px;color:#a1a7af">erfüllen alle Bedingungen</div></div></div>',
        anim: function (t, k, a) { var r = k.ev('r', a + 1); for (var i = 0; i < 72; i++) { var el = k.$('rd' + i), h = HIT.indexOf(i), x = k.seg(t, a + .35 + (i % 12) * .09, a + .6 + (i % 12) * .09); if (h < 0) { el.style.opacity = 1 - .72 * x; el.style.transform = 'scale(' + (1 - .4 * x) + ')'; } else { el.style.background = x > .5 ? '#c8f531' : '#3a3d42'; el.style.transform = 'scale(' + (1 + .35 * k.back(x) * (x > 0 ? 1 : 0)) + ')'; } } k.pop('rt', t, r + .1, 36); } },
      { hl: 'Auch als<br><span class="lime">PDF.</span>',
        html: '<div id="rapp" class="card abs row" style="left:0;right:0;top:40px;padding:44px;gap:36px;opacity:0"><span class="tile" style="width:150px;height:150px;flex:none">' + I('reports') + '</span><div><div class="big lime" style="font-size:84px">Reports</div><div class="lab" style="margin-top:12px;color:#a1a7af">Lesen, bauen, speichern</div></div></div>',
        anim: function (t, k, a) { k.zoom('rapp', t, a + .2, .6); } }
    ]
  });
})();
