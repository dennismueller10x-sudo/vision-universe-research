/* =========================================================================
   VISION UNIVERSE VORSORGE — ui/etfseite.js   ETF-Seite (#/etf/<ISIN>)

   Owner-Freigabe 29.12.2026: Die ETF-Seite hat denselben Aufbau wie die Aktienseite (/aktie/), für alle ETFs:
   Kopf, Verlauf, Reel, drei Sätze, „Was in … steckt“, Module als Kacheln, Entwicklung, News zu den Positionen,
   gleicher Index, Varianten. Bausteine .vsk/.ak aus assets/vu-stock-sheet.css und aktie/*.css, Zusätze in etfseite.css.
   #/etf/<ISIN>/analyse zeigt die ETF-Analyse (Reel und Steckbrief), …/reel öffnet das Reel.

   modell() rechnet, seite()/analyse()/blatt() schreiben HTML (ohne DOM, testbar), mount() bedient die Seite.
   Fehlt ein Wert, fehlt die Kachel oder der Satz. Eine Reihe in Fondswährung (serieFw) zeigt nur die Linie, nie Beträge.
   ========================================================================= */
(function (root, factory) {
  const api = factory(root);
  root.VUEtfSeite = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function (root) {
  "use strict";
  const isN = v => typeof v === "number" && isFinite(v);
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const nf = (v, d = 0) => isN(v) ? v.toLocaleString("de-DE", { minimumFractionDigits: d, maximumFractionDigits: d }).replace("-", "−") : "–";
  const pc = (v, d = 0) => (v > 0 ? "+" : "") + nf(v, d) + " %";
  const eur = v => nf(Math.round(v)) + " €";
  /* Kosten je 10.000 €: ganze Euro, unter 10 € mit Cent, wenn es nicht glatt aufgeht */
  const eurK = t => nf(t * 100, t * 100 < 10 && Math.abs(t * 100 - Math.round(t * 100)) > 0.005 ? 2 : 0) + " €";
  const vol = m => !isN(m) ? "–" : m >= 1000 ? nf(m / 1000, 1) + " Mrd. €" : nf(m) + " Mio. €";
  const dat = s => s ? String(s).slice(0, 10).split("-").reverse().join(".") : "–";
  const LAND = { "Vereinigte Staaten": "USA", "Vereinigtes Königreich": "Großbritannien" }, land = l => LAND[l] || l;
  const FAK = ["Qualität", "Wachstum", "Momentum", "Bewertung", "Profitabilität", "Revisionen", "Risiko"];
  const last = a => a[a.length - 1];
  const jahrVon = t => new Date(t).getUTCFullYear();
  const med = a => { const b = a.filter(isN).sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
  const monate = n => n === 1 ? "einem Monat" : n + " Monaten";

  /* ------------------------------------------------------------ Bausteine */
  const mono = (r, big) => `<span class="es-mono${big ? " big" : ""}" aria-hidden="true">${esc(root.VS.ETFW.kuerzel(r.e, r.el))}</span>`;
  const pill = (t, c = "") => `<span class="k-pill ${c}">${t}</span>`;
  const sh = (t, n) => `<div class="k-sh"><h2>${t}</h2>${n ? `<span>${n}</span>` : ""}</div>`;
  const line = (v, w, h, fill) => {
    const mn = Math.min(...v), mx = Math.max(...v), d = v.map((p, i) => (i ? "L" : "M") + (i / (v.length - 1) * w).toFixed(1) + " " + (h - 4 - (p - mn) / (mx - mn || 1) * (h - 8)).toFixed(1)).join(""), id = "esl" + Math.random().toString(36).slice(2, 8);
    return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="display:block;max-width:100%" aria-hidden="true">${fill ? `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".45"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs><path d="${d}L${w} ${h}L0 ${h}Z" fill="url(#${id})"/>` : ""}<path class="k-line-p" d="${d}" fill="none" stroke-width="2" stroke-linejoin="round"/></svg>`;
  };
  const bars = (v, w, h) => { const mx = Math.max(...v), n = Math.max(v.length, 5), b = w / n; return `<svg class="k-bars" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" style="max-width:100%" aria-hidden="true">${v.map((x, i) => { const y = Math.max(3, x / mx * h); return `<rect class="${i ? "" : "is-last"}" x="${(i * b + b * .14).toFixed(1)}" y="${(h - y).toFixed(1)}" width="${(b * .72).toFixed(1)}" height="${y.toFixed(1)}" rx="3"/>`; }).join("")}</svg>`; };
  const radar = (v, s, cls = "") => {
    const n = v.length, c = s / 2, R = c - 6, pt = (i, r) => [c + r * Math.sin(i * 2 * Math.PI / n), c - r * Math.cos(i * 2 * Math.PI / n)].map(x => x.toFixed(1)).join(","), po = r => v.map((_, i) => pt(i, r)).join(" ");
    return `<svg class="k-radar ${cls}" width="${s}" height="${s}" viewBox="0 0 ${s} ${s}" aria-hidden="true"><polygon class="k-radar-g1" points="${po(R)}"/><polygon class="k-radar-g" points="${po(R * .6)}"/><polygon class="k-radar-a" points="${v.map((x, i) => pt(i, R * Math.max(4, x) / 100)).join(" ")}"/></svg>`;
  };
  const cmp = rows => { rows = rows.filter(r => isN(r[1])); const mx = Math.max(...rows.map(r => r[1])) || 1; return rows.map((r, i) => `<div class="k-fl k-g8 k-sm k-b8 ${i ? "k-mt8" : ""}"><span class="es-cl ${i ? "k-mut" : ""}">${r[0]}</span><div class="k-bar ${i ? "es-g" : "l"} k-f1" style="height:14px"><i style="width:${Math.max(3, r[1] / mx * 100).toFixed(1)}%"></i></div>${r[2] ? `<span class="${i ? "k-mut" : ""}">${r[2]}</span>` : ""}</div>`).join(""); };
  const sri = s => `<div class="es-sri" role="img" aria-label="Risikoklasse ${s} von 7">${[1, 2, 3, 4, 5, 6, 7].map(i => `<i class="${i === s ? "on" : i < s ? "in" : ""}">${i}</i>`).join("")}</div>`;
  const drawdown = w => { let p = w[0]; return w.map(x => { p = Math.max(p, x); return (x / p - 1) * 100; }); };
  const under = (w0, w, h) => { const dd = drawdown(w0), m = Math.min(...dd, -0.01), p = dd.map((v, i) => "L" + (i / (dd.length - 1) * w).toFixed(1) + " " + (2 + v / m * (h - 4)).toFixed(1)).join(""); return `<svg class="es-under" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" aria-hidden="true"><path class="a" d="M0 2${p}L${w} 2Z"/><path class="l" d="M0 2${p}"/></svg>`; };
  const kv = (k, v) => `<div class="k-row k-sb"><span class="k-mut">${k}</span><b style="text-align:right">${v}</b></div>`;
  const hb = (list, un = " %", d = 1) => { const mx = Math.max(...list.map(x => x[1])) || 1; return list.map((x, i) => `<div class="es-hb"><span>${esc(x[0])}</span><div class="k-bar ${i ? "" : "l"}"><i style="width:${Math.min(100, Math.max(2, x[1] / mx * 100)).toFixed(1)}%"></i></div><b>${nf(x[1], d)}${un}</b></div>`).join(""); };
  const icon = (n, s) => root.VUReel ? root.VUReel.svg(n, s) : "";
  const IC = { analyse: "play", wert: "scale", risiko: "shield", kosten: "pct", ertrag: "coin", handel: "store", avd: "cal", quant: "chart", mix: "globe", pos: "users" };
  const HEART = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.3-9.4C1.4 8 3.6 4.5 7 4.5c2 0 3.7 1.1 5 3 1.3-1.9 3-3 5-3 3.4 0 5.6 3.5 4.3 7.1C19.5 16.4 12 21 12 21z"/></svg>';
  const PLAY = '<svg class="ak-an-reelart" aria-hidden="true" width="88" height="56" viewBox="0 0 120 76"><rect class="ak-an-ra3" x="14" y="10" width="36" height="58" rx="8" transform="rotate(-10 32 39)"/><rect class="ak-an-ra3" x="70" y="10" width="36" height="58" rx="8" transform="rotate(10 88 39)"/><rect class="ak-an-ra1" x="38" y="2" width="44" height="72" rx="9"/><circle class="ak-an-ra2" cx="60" cy="34" r="12"/><path class="ak-an-ra4" d="M56 28.5v11l9-5.5z"/><rect class="ak-an-ra5" x="44" y="64" width="32" height="3" rx="1.5"/><rect class="ak-an-ra2" x="44" y="64" width="13" height="3" rx="1.5"/></svg>';
  /* Dividenden: der Kreis liegt mit Rand ganz im Bild (Owner 29.12.2026: oben und unten war er abgeschnitten). */
  const KREIS = '<path d="M71.5 11.5A20 20 0 1 0 76 28" fill="none"/><path d="M73 3.5v9.5h-9.5" fill="none"/><circle cx="56" cy="27" r="7.5"/>';
  const AUS = '<circle cx="24" cy="26" r="12"/><path d="M44 26h30M65 17l10 9-10 9" fill="none"/><rect x="86" y="13" width="22" height="26" rx="5"/>';

  /* ------------------------------------------------------------ Modell */
  const RNG = [["1M", 5, "1 Monat"], ["6M", 27, "6 Monate"], ["1J", 53, "1 Jahr"], ["3J", 157, "3 Jahre"], ["5J", 261, "5 Jahre"], ["10J", 522, "10 Jahre"]];
  const GRUND = { Aktien: "Aktien", Anleihen: "Anleihen" };
  const clean = l => (l || []).filter(x => x[1] > 0 && !/Ohne Angabe|Liquidit|Sonstige/.test(x[0]));
  const KASSE = /^((EUR|USD|GBP|JPY|CHF)\s+)?CASH\b|\bLIQUIDITY\b/i;
  /** Kennzahlen über alle ETFs, je Datenstand einmal: üblicher Preis je Klasse, KGV-Median der Aktien-ETFs. */
  function markt(L) {
    if (L._markt) return L._markt;
    const rows = L.rows.filter(x => !x.us), k = {};
    rows.forEach(x => { (k[x.kl] = k[x.kl] || []).push(x.t); });
    Object.keys(k).forEach(c => { k[c] = med(k[c]); });
    return (L._markt = { ter: k, kgv: med(rows.filter(x => x.kl === "Aktien").map(x => x.kgv)) });
  }
  const UC = /\bUCITS\b|\bETF\b/i;
  /** Fonds im Fonds: „Xtrackers II EUR Corporate Bond SRI PAB UCITS ETF 1C“ -> „EUR Corporate Bond SRI PAB“ (eigene Marke und Klassenzusatz weg). */
  const fondsName = (n, marke) => { const o = String(n).replace(/\s+/g, " ").trim(); let k = o.replace(/\s+UCITS\b.*$/i, ""); if (marke && k.toLowerCase().indexOf(marke.toLowerCase() + " ") === 0) k = k.slice(marke.length + 1).replace(/^II\s+/, ""); return k + (/hedged/i.test(o) && !/hedged/i.test(k) ? " (gesichert)" : "") || o; };
  /** Länder und Branchen zeigen, wenn sie mindestens ein Zehntel des Fonds erklären (Dach-ETFs melden sie nicht). */
  const genug = l => l.reduce((a, q) => a + q[1], 0) >= 10 ? l : [];
  function modell(r, d, sib, L, F) {
    const W = root.VS.ETFW, ER = root.VUEtfReel, M = markt(L), A0 = d.h ? d : sib || d;
    /* Kaputte Liste (Name ist kein Text, z. B. bei Dach-ETFs) wie eine fehlende behandeln; Positionen ohne Namen weglassen. */
    const kaputt = (A0.h || []).some(p => p[0] && typeof p[0] !== "string"), A = kaputt ? {} : A0;
    const serie = d.serie || null, fw = serie ? null : d.serieFw || null;
    const roh = (A.h || []).filter(p => p[0] && p[1] > 0), ohne = r.kl === "Geldmarkt" ? roh : roh.filter(p => p[2] || p[5] || !(p[3] === "Liquidität" || KASSE.test(p[0] || "")));
    /* Dach-ETF: mindestens die Hälfte des Gewichts steckt in anderen Fonds (Name mit UCITS oder ETF). */
    const sum = l => l.reduce((a, p) => a + p[1], 0), dach = sum(roh) > 0 && sum(roh.filter(p => UC.test(p[0]))) / sum(roh) >= 0.5;
    const h = (ohne.length ? ohne : roh).map(p => { const q = p.slice(); q[0] = dach && UC.test(p[0]) ? fondsName(p[0], r.el) : r.kl === "Aktien" ? ER.firma(p[0]) || p[0] : String(p[0] || "").replace(/\s+/g, " ").trim(); return q; });
    const alle = L.rows.filter(x => !x.us);
    const gleich = r.ix ? W.familien(alle.filter(x => x.ix === r.ix)) : [], ich = f => f.m.some(x => x.i === r.i);
    const ts = gleich.map(f => f.t).filter(isN), selbst = gleich.filter(ich)[0];
    const th = r.th || [];
    const verwandt = r.ix && gleich.length > 1 ? gleich : W.familien(alle.filter(x => x.kl === r.kl && (th.length ? (x.th || []).some(t => th.indexOf(t) >= 0) : x.re === r.re && !(x.th || []).length)));
    const perIndex = verwandt === gleich;
    const alt = verwandt.filter(f => !ich(f) && isN(f.t)).sort((a, b) => perIndex ? a.t - b.t || (b.v || 0) - (a.v || 0) : (b.v || 0) - (a.v || 0)).slice(0, 8).map(f => ({ rep: f.rep, m: f.m }));
    const fam = W.familien(L.rows.filter(x => x.e === r.e && x.ix === r.ix && !x.us)).filter(ich)[0];
    const name = ER.shortName(r.n) || r.n;
    const wo = dach ? "Fonds" : r.kl === "Rohstoffe" || r.kl === "Krypto" ? "Positionen" : GRUND[r.kl] || "Wertpapiere";
    const hn = kaputt ? null : dach && r.hn === (A.h || []).length ? h.length : isN(r.hn) && r.hn > 0 ? r.hn : h.length || null;
    return {
      r, d, A, h, hn, name, F, basis: d.hart === "basis", us: d.hart === "us", wo, serie, fw, meta: L.meta,
      dach, ein: dach ? "Fonds" : r.kl === "Aktien" ? "Aktie" : r.kl === "Anleihen" ? "Anleihe" : wo === "Positionen" ? "Position" : "Wertpapier",
      la: genug(clean(A.la)), se: genug(clean(A.se)), top10: isN(A.top10) ? Math.min(100, A.top10) : null,
      fx: d.hart !== "basis" && (A.fx || []).filter(isN).length >= 3 && isN(r.q) ? A.fx : null, mu: d.hart !== "basis" && A.mu && isN(A.mu.kgv) ? A.mu : null, kgvMed: M.kgv,
      nf: gleich.length, tmin: ts.length ? Math.min(...ts) : null, tmed: med(ts), terKl: M.ter[r.kl],
      rang: selbst && isN(selbst.v) ? gleich.filter(f => (f.v || 0) > selbst.v).length + 1 : null,
      jahre: serie ? ER.jahre(serie) : null, spar: serie ? ER.sparplan(serie, 100) : null, weg: serie ? ER.weg(serie) : null,
      alt, perIndex, vars: fam && fam.m.length > 1 ? fam.m : [], reel: d.hart === "basis" || d.hart === "us" ? ER.compose({ ...r, hn: null }, { ...d, top10: null }, null, L.rows, F) : ER.compose(r, d, sib, L.rows, F)
    };
  }

  /* ------------------------------------------------------------ Kopf und Verlauf */
  const zeitraeume = x => {
    if (!x.serie && !x.fw) return []; // Prozentwerte ohne geprüfte Reihe zeigen wir nicht (Split-Fehler, z. B. FR0010245514)
    const p = x.r.p || {}, l = RNG.filter(q => isN(p[q[0]]));
    return x.serie && x.serie.w.length >= 27 ? l.concat([["Max", x.serie.w.length, "seit " + dat(x.serie.von).slice(3)]]) : l;
  };
  const startRng = x => { const z = zeitraeume(x).map(q => q[0]); return z.indexOf("1J") >= 0 ? "1J" : z.indexOf("Max") >= 0 ? "Max" : last(z) || null; };
  function kurz(x) { const el = String(x.r.el || ""), n = x.name; return el.length > 2 && n.toLowerCase().indexOf(el.toLowerCase() + " ") === 0 && n.length - el.length > 4 ? n.slice(el.length + 1) : n; }
  const ertrag = r => r.ev === "T" ? "Thesaurierend" : r.ev === "A" ? "Ausschüttend" : "";
  function kopf(x, gemerkt, rng) {
    const r = x.r, n = kurz(x), long = Math.max(...n.split(/\s+/).map(w => w.length)), gr = long > 13 || n.length > 44 ? 21 : long > 9 || n.length > 26 ? 25 : 31, z = zeitraeume(x);
    return `<div class="k-px ak-an-top"><a class="ak-an-back k-tap" href="#/etfs">‹ ETF-Welt</a></div><header class="k-px k-fl k-g12">${mono(r, 1)}<div class="k-f1"><h1 style="margin:0;font-size:${gr}px;line-height:1.02;overflow-wrap:anywhere">${esc(n)}</h1><div class="k-sm k-mut k-mt4">${[esc(r.el || ""), r.wkn ? "WKN " + esc(r.wkn) : esc(r.i)].filter(Boolean).join(" · ")}</div><div class="k-sm k-mut k-mt4">${[x.basis || x.us ? (x.us ? "US-Vergleichsfonds mit " : "Index mit ") + nf(x.hn) + " " + x.wo : x.hn ? nf(x.hn) + " " + (x.hn === 1 ? x.ein : x.wo) : esc(r.kl || ""), ertrag(r)].filter(Boolean).join(" · ")}</div></div><button type="button" class="k-rnd k-tap k-heart" data-es-merk aria-pressed="${!!gemerkt}" aria-label="Merken" style="width:46px;height:46px">${HEART}</button></header>` +
      (z.length ? `<div class="k-px k-fl k-g10 k-mt12" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:35px" id="es-px"></span><div style="padding-bottom:3px" id="es-mv"></div></div><div class="k-px k-xs k-b7 k-mut k-mt4" id="es-since"></div><div class="k-px" id="es-chart"></div><div class="k-px"><div class="vu-ranges" role="group" aria-label="Zeitraum">${z.map(q => `<button type="button" data-es-r="${q[0]}" aria-pressed="${q[0] === rng}">${q[0]}</button>`).join("")}</div><p class="k-xs k-mut es-quelle">${esc(quelle(x))}</p></div>`
        : `<div class="k-px k-mt12"><div class="k-tile"><b>${r.ps ? "Wertentwicklung nicht gezeigt" : "Noch keine Wertentwicklung"}</b><p class="k-sm k-mut k-mt4">${r.ps ? "Die gelieferte Kursreihe hat unsere Prüfung nicht bestanden." : (r.au ? "Aufgelegt am " + dat(r.au) + ". " : "") + "Der Verlauf erscheint, sobald genug Kurse vorliegen."}</p></div></div>`);
  }
  /** Herkunft und Stand der Kurse (Text aus etfwelt.js, W.quelle). */
  const quelle = x => root.VS.ETFW.quelle(x.r, x.d, { meta: x.meta });
  /** Zeichnet den Verlauf; Zahl oben ist die ausgewiesene Wertentwicklung des Zeitraums (r.p), „Max“ rechnet aus der Reihe. */
  function chart(host, x, rng) {
    const $ = s => host.ownerDocument.querySelector(s), q = zeitraeume(x).filter(a => a[0] === rng)[0]; if (!q) return;
    const SE = root.VUEtfSerie, s = x.serie || x.fw, w = !s ? null : rng === "Max" ? s.w : SE.zeitraum(s, q[1]);
    const p = rng === "Max" ? (last(w) / w[0] - 1) * 100 : x.r.p[rng], geld = !!x.serie;
    const set = (v, pr, t) => {
      $("#es-px").textContent = geld ? eur(v) : pc(pr, Math.abs(pr) >= 100 ? 0 : 2);
      $("#es-mv").innerHTML = geld ? `<span class="k-pill k-move k-move--${pr < 0 ? "down" : "up"} k-move--big">${pr < 0 ? "▼" : "▲"} ${pc(pr, Math.abs(pr) >= 100 ? 0 : 2)}</span>` : "";
      $("#es-since").textContent = t;
    };
    const rest = () => set(1e4 * (1 + p / 100), p, (geld ? "aus 10.000 € · " : "") + q[2] + (x.d.pstand ? " · Stand " + dat(x.d.pstand) : ""));
    rest();
    if (!w) { host.innerHTML = '<p class="k-sm k-mut k-mt12">Für diesen Zeitraum liegt keine Verlaufslinie vor.</p>'; return; }
    const cs = root.getComputedStyle(host), W = Math.max(260, host.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)), H = W > 640 ? 260 : 178, PW = geld ? W - 58 : W, t1 = Date.parse(s.bis), st = (t1 - Date.parse(s.von)) / (s.w.length - 1), T = i => new Date(t1 - (w.length - 1 - i) * st);
    const k = 1e4 / w[0], mn = Math.min(...w), mx = Math.max(...w), Y = v => 12 + (mx - v) / (mx - mn || 1) * (H - 46), X = i => i / (w.length - 1) * PW, yl = last(w);
    const dd = w.map((v, i) => (i ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1)).join("");
    const mon = i => T(i).toLocaleDateString("de-DE", w.length > 160 ? { year: "numeric" } : w.length < 30 ? { day: "2-digit", month: "2-digit" } : { month: "short", year: "2-digit" });
    const lab = !geld ? [] : [[mx, 1], [mn, 1]].filter(a => Math.abs(Y(a[0]) - Y(yl)) > 14).concat(Math.abs(yl * k / (1e4 * (1 + p / 100)) - 1) < 0.003 ? [[yl, 1]] : []); // Wochenwerte: weicht der Endpunkt von der Zahl oben ab, bleibt er ohne Beschriftung
    const dot = `<circle class="k-line-dot" cx="${PW - (geld ? 0 : 5)}" cy="${Y(yl).toFixed(1)}" r="5"/>`;
    host.innerHTML = `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Verlauf, ${esc(q[2])}: ${pc(p, 1)}" style="display:block;touch-action:pan-y"><defs><linearGradient id="es-cg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#c8f531" stop-opacity=".55"/><stop offset="1" stop-color="#c8f531" stop-opacity="0"/></linearGradient></defs><path d="${dd}L${PW} ${H - 30}L0 ${H - 30}Z" fill="url(#es-cg)"/><path class="k-line-base" d="M0 ${Y(w[0]).toFixed(1)}H${PW}" stroke-dasharray="3 4"/><path class="k-line-p" d="${dd}" fill="none" stroke-width="2.2" stroke-linejoin="round"/><g data-es-cur>${dot}</g>${lab.map(a => `<text class="es-ax" x="${PW + 9}" y="${(Y(a[0]) + 4).toFixed(1)}">${nf(a[0] * k)}</text>`).join("")}<text class="es-ax" x="0" y="${H - 8}">${mon(0)}</text><text class="es-ax" x="${PW / 2}" y="${H - 8}" text-anchor="middle">${mon(w.length >> 1)}</text><text class="es-ax" x="${PW}" y="${H - 8}" text-anchor="end">${mon(w.length - 1)}</text></svg>`;
    if (!geld) return;
    const svg = host.querySelector("svg"), cur = host.querySelector("[data-es-cur]");
    const go = e => {
      const i = Math.max(0, Math.min(w.length - 1, Math.round((e.clientX - svg.getBoundingClientRect().left) / PW * (w.length - 1))));
      cur.innerHTML = `<path class="k-line-base" d="M${X(i).toFixed(1)} 8V${H - 30}"/><circle class="k-line-dot" cx="${X(i).toFixed(1)}" cy="${Y(w[i]).toFixed(1)}" r="5"/>`;
      set(w[i] * k, (w[i] / w[0] - 1) * 100, "aus 10.000 € · bis " + T(i).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" }));
    };
    svg.addEventListener("pointermove", go); svg.addEventListener("pointerdown", go);
    svg.addEventListener("pointerleave", () => { rest(); cur.innerHTML = dot; });
  }

  /* ------------------------------------------------------------ Abschnitte */
  const ueblich = x => x.r.ix && x.nf > 1 ? ["Niedrigste", x.tmin] : ["Üblich", x.terKl];
  function saetze(x) {
    const r = x.r, t = x.top10, h = x.h, tf = x.weg && x.weg.tief, C = [];
    const card = (cls, eb, w, gr, s) => C.push(`<div class="k-tile ${cls}" style="width:250px"><div class="k-eb">${eb}</div><div class="k-num k-mt4" style="font-size:23px">${w}</div><div class="k-mt12">${gr}</div><p class="k-sm k-b7 k-mt8 ${cls ? "" : "k-sec"}">${s}</p></div>`);
    if (h.length > 1 && isN(t)) card("ak-lime", x.basis ? "Index dahinter" : x.us ? "US-Vergleichsfonds" : "Inhalt", x.dach ? "Fonds im Fonds" : t < 35 ? "Breit gestreut" : t < 60 ? "Mittel gestreut" : "Konzentriert", bars(h.slice(0, 10).map(p => p[1]), 220, 44), `${nf(x.hn)} ${x.wo}. ${x.hn > 10 ? `Die zehn größten machen ${nf(t)} % aus, vorne` : "Vorne"} ${esc(h[0][0])} mit ${nf(h[0][1] / 100, 1)} %.`);
    if (isN(r.t)) {
      const u = ueblich(x);
      card(C.length ? "" : "ak-lime", "Kosten", eurK(r.t) + " im Jahr", cmp([["Dieser", r.t, nf(r.t, 2) + " %"], [u[0], u[1], nf(u[1], 2) + " %"]]), "Je 10.000 €. " + (r.ix && x.nf > 1 ? (r.t <= x.tmin ? "Kein ETF auf denselben Index kostet weniger." : `Auf denselben Index gibt es ${x.nf} ETFs, ab ${nf(x.tmin, 2)} %.`) : isN(x.terKl) ? `Die Hälfte aller ETFs der Klasse ${esc(r.kl)} kostet höchstens ${nf(x.terKl, 2)} %.` : ""));
    }
    if (isN(r.s) && x.serie && x.serie.w.length > 12) card("", "Schwankung", `Klasse ${r.s} von 7`, under(x.serie.w, 220, 44), tf ? `Größter Rückgang ${nf(tf.pct)} % (${jahrVon(tf.wann)}). ${tf.monate ? `Aufgeholt nach ${monate(tf.monate)}.` : "Noch nicht aufgeholt."}` : `Kein Rückgang über 5 % seit ${jahrVon(Date.parse(x.serie.von))}.`);
    else if (isN(r.s)) card("", "Schwankung", `Klasse ${r.s} von 7`, sri(r.s), "Klasse 1 schwankt am wenigsten, Klasse 7 am stärksten.");
    return C.length ? sh(["", "In einem Satz", "In zwei Sätzen", "In drei Sätzen"][C.length]) + `<div class="k-rail" role="group" tabindex="0" aria-label="Der ETF in Kürze">${C.join("")}</div>` : "";
  }
  function dahinter(x) {
    const r = x.r, top = x.la.length && x.la[0][1] < 97 || !x.se.length ? x.la : x.se, s4 = top.slice(0, 4), out = [];
    if (x.fx) out.push(`<div class="es-q" style="grid-column:1/-1"><button type="button" class="bs-te k-tap" data-es-s="quant"><span class="bs-tl"><b class="bs-th">Quant-Gesamtwert</b><b class="bs-tz">${nf(r.q)}<small>von 100</small></b><i>Schnitt der Aktien, ${nf(r.qc)} % erfasst</i></span>${radar(x.fx.map(v => isN(v) ? v : 0), 104, "es-on-lime")}<em aria-hidden="true">›</em></button></div>`);
    const col = ["#c8f531", "#fff", "#8b9097", "#55595f"], breit = () => s4.length && x.h.length ? "" : ' style="grid-column:1/-1"';
    if (s4.length) out.push(`<div${breit()}><button type="button" class="gb-te k-tap" data-es-s="mix"><svg aria-hidden="true" viewBox="0 0 146 112">${s4.map((v, i) => `<rect x="0" y="${8 + i * 26}" width="146" height="16" rx="8" fill="#2a2d33"/><rect x="0" y="${8 + i * 26}" width="${Math.max(16, v[1] / s4[0][1] * 146).toFixed(0)}" height="16" rx="8" fill="${col[i]}"/>`).join("")}</svg><span class="hs-f"><span><b>Länder und Branchen</b><i>${esc(land(top[0][0]))} ${nf(top[0][1])} %</i></span><em aria-hidden="true">›</em></span></button></div>`);
    if (x.h.length) {
      const N = [[38, 26, 15], [108, 14, 10], [142, 42, 13], [134, 90, 10], [96, 102, 9], [44, 94, 12], [14, 62, 8], [76, 10, 7]].map((n, i) => [n[0], n[1], n[2], i % 3 === 0 ? "g" : i % 3 === 1 ? "" : "b"]).slice(0, Math.max(1, Math.min(8, x.hn)));
      out.push(`<div${breit()}><button type="button" class="nw-te k-tap" data-es-s="pos"><svg aria-hidden="true" viewBox="0 0 160 112">${N.map(n => `<path class="${n[3] === "g" ? "g" : ""}" d="M80 56L${n[0]} ${n[1]}"/>`).join("")}<circle cx="80" cy="56" r="22"/><text x="80" y="60" text-anchor="middle" font-size="${x.hn > 9999 ? 10 : 12}" font-weight="900">${nf(x.hn)}</text>${N.map(n => `<circle class="${n[3]}" cx="${n[0]}" cy="${n[1]}" r="${n[2]}"/>`).join("")}</svg><span class="hs-f"><span><b>Positionen</b><i>Größte: ${esc(x.h[0][0].split(" ").slice(0, 2).join(" "))}</i></span><em aria-hidden="true">›</em></span></button></div>`);
    }
    if (x.d.hart === "mix") out.push(`<p class="k-sm k-mut" style="grid-column:1/-1;margin:0">Der Fonds besteht aus mehreren ETFs. Ihr Inhalt ist hier mit ähnlichen ETFs nachgebildet, deshalb sind Anzahl und Gewichte Näherungen.</p>`);
    if (x.us) out.push(`<p class="k-sm k-mut" style="grid-column:1/-1;margin:0">Nicht die Liste dieses ETF, sondern eines ähnlichen US-Fonds laut Meldung an die US-Börsenaufsicht SEC${x.A.hstand ? ", Stand " + dat(x.A.hstand) : ""}.</p>`);
    if (x.basis) out.push(`<p class="k-sm k-mut" style="grid-column:1/-1;margin:0">Der ETF hält Optionen oder Tauschgeschäfte auf diesen Index statt einzelner Aktien.</p>`);
    if (!x.h.length) out.push(`<p class="k-sm k-mut" style="grid-column:1/-1;margin:0">${r.kl === "Geldmarkt" && r.sw ? "Der ETF folgt über ein Tauschgeschäft einem Zinssatz. Einzelne Positionen gibt es dafür nicht." : "Für diesen ETF liegt keine Positionsliste vor."}</p>`);
    return out.length ? `<section class="ak-hs"><h2>${x.basis ? `Der Index hinter ${esc(x.name)}` : x.us ? `Was im US-Vergleichsfonds von ${esc(x.name)} steckt` : `Was in ${esc(x.name)} steckt`}</h2>${out.join("")}</section>` : "";
  }
  const venues = r => [["Trade Republic", r.tr, "über die LS Exchange"], ["Scalable", r.sc, "über gettex oder Xetra"], ["Xetra", r.xe, "Börse Frankfurt"], ["Tradegate", r.tg, "Börse Berlin"]];
  const avdPill = r => { const b = r.sEst && r.av != null && !/^CH/.test(r.i) ? " (berechnet)" : ""; return /^CH/.test(r.i) || r.av === false ? pill("Nicht fähig" + b, "wh") : r.av === true ? pill("Fähig" + b) : pill("Offen", "dk"); };
  function module(x) {
    const r = x.r, nv = venues(r).filter(v => v[1]).length, T = [];
    const inner = (id, name, p, g, c) => `<span class="k-fl k-g8"><span class="k-hud es-s">${icon(IC[id], 17)}</span><b class="k-sm">${name}</b></span><span class="k-f1 k-fl es-mg">${g}</span>${pill(p, c)}`;
    const t = (id, name, p, g, c) => T.push(`<button type="button" class="k-tile k-tap es-mt" data-es-s="${id}">${inner(id, name, p, g, c)}</button>`);
    T.push(`<a class="k-tile k-tap es-mt" href="#/etf/${esc(r.i)}/analyse">${inner("analyse", "ETF-Analyse", x.reel ? "Reel · Steckbrief" : "Steckbrief", PLAY, "")}</a>`);
    if (x.mu) t("wert", "Bewertung", `KGV ${nf(x.mu.kgv, 1)}`, `<span style="width:100%">${cmp([["ETF", x.mu.kgv, ""], ["Median", x.kgvMed, ""]])}</span>`, "dk");
    if (isN(r.s)) t("risiko", "Risiko", `Klasse ${r.s} von 7`, sri(r.s), "dk");
    if (isN(r.t)) t("kosten", "Kosten", nf(r.t, 2) + " % im Jahr", `<span class="k-num" style="font-size:30px;text-align:center">${eurK(r.t)}<small class="es-kl">je 10.000 €</small></span>`, r.ix && r.t <= x.tmed ? "" : "dk");
    if (r.ev === "T" || r.ev === "A") t("ertrag", r.kl === "Aktien" ? "Dividenden" : "Erträge", r.ev === "T" ? "Wieder angelegt" : "Ausgezahlt", `<svg width="112" height="52" viewBox="0 0 112 52" aria-hidden="true" class="es-div">${r.ev === "T" ? KREIS : AUS}</svg>`, "dk");
    t("handel", "Handelbar", nv + " von 4 Plätzen", `<span class="es-vn">${venues(r).map(v => `<i class="${v[1] ? "on" : ""}">${v[1] ? "✓" : "–"}</i>`).join("")}</span>`, nv === 4 ? "" : "dk");
    return sh(`Analyse aus ${T.length} Modulen`) + `<div class="k-px es-mods">${T.join("")}</div><div class="k-px k-mt8"><button type="button" class="k-tile k-tap k-fl k-g10" data-es-s="avd" style="padding:12px 14px"><span class="k-hud es-s">${icon("cal", 17)}</span><span class="k-f1"><b class="k-sm">Altersvorsorgedepot 2027</b><span class="k-xs k-mut" style="display:block">Grenze: Risikoklasse 5</span></span>${avdPill(r)}</button></div>`;
  }
  const verlaufTabs = x => [x.jahre && x.jahre.rows.length ? "Jahre" : "", x.spar ? "Sparplan" : "", x.weg && x.weg.tief ? "Rückgänge" : ""].filter(Boolean);
  function verlauf(x, tab) {
    const tabs = verlaufTabs(x); if (tabs.indexOf(tab) < 0) tab = tabs[0];
    const kopfz = (z, p, s) => `<div class="k-fl k-g10 k-mt12" style="align-items:flex-end;flex-wrap:wrap"><span class="k-num" style="font-size:38px">${z}</span>${p ? pill(p, "wh") : ""}</div>${s ? `<p class="k-sm k-mut k-b7 k-mt4">${s}</p>` : ""}`;
    let b = "";
    if (tab === "Jahre") {
      const J = x.jahre.rows.slice(-10), l = last(J), mx = Math.max(...J.map(a => a.r), 1), mn = Math.min(...J.map(a => a.r), 0), H = 130, u = H / (mx - mn), z = mx * u, bw = 334 / J.length;
      b = kopfz(pc(l.r, 1), l.y + (x.jahre.lauf ? " bis heute" : "")) + `<svg class="k-bars es-jb k-mt12" viewBox="0 0 334 ${H}" preserveAspectRatio="none" role="img" aria-label="Wertentwicklung je Kalenderjahr: ${J.map(a => a.y + " " + pc(a.r)).join(", ")}">${J.map((a, i) => { const h = Math.max(2, Math.abs(a.r) * u); return `<rect class="${i === J.length - 1 ? "is-last" : ""}" x="${(i * bw + bw * .14).toFixed(1)}" y="${(a.r >= 0 ? z - h : z).toFixed(1)}" width="${(bw * .72).toFixed(1)}" height="${h.toFixed(1)}" rx="3"/>`; }).join("")}</svg><div class="es-jl" aria-hidden="true">${J.map(a => `<i>${String(a.y).slice(2)}</i>`).join("")}</div>`;
    }
    if (tab === "Sparplan") b = kopfz(eur(x.spar.wert), "", `100 € im Monat, ${jahrVon(x.spar.ab)} bis heute`) + `<div class="k-mt16">${cmp([["Wert", x.spar.wert, eur(x.spar.wert)], ["Eingezahlt", x.spar.ein, eur(x.spar.ein)]])}</div><p class="k-xs k-mut k-mt12">Rechnung aus der Kursreihe, ohne Gebühren und Steuern. Vergangene Entwicklung ist kein verlässlicher Hinweis auf die Zukunft.</p>`;
    if (tab === "Rückgänge") { const g = x.weg.tief; b = kopfz(nf(g.pct, 1) + " %", "Tiefpunkt " + jahrVon(g.wann), g.monate ? `Nach ${monate(g.monate)} war der alte Höchststand erreicht.` : "Der alte Höchststand ist noch nicht erreicht.") + `<div class="k-mt12">${under(x.serie.w, 334, 110)}</div><div class="k-fl k-sb k-xs k-mut k-b7 k-mt4"><span>${x.serie.von.slice(0, 4)}</span><span>${x.serie.bis.slice(0, 4)}</span></div>`; }
    return `<div class="k-fl k-g6 k-wr">${tabs.map(n => `<button type="button" class="k-tab" data-es-tab="${n}" aria-pressed="${n === tab}">${n}</button>`).join("")}</div>${b}`;
  }
  const poster = (a, m) => `<a class="k-tile k-tap" href="#/etf/${esc(a.i)}" style="width:136px;padding:12px">${mono(a)}<div class="k-b8 k-mt8 es-cut">${esc(root.VUEtfReel.shortName(a.n))}</div><div class="k-xs k-mut">${isN(a.v) ? vol(a.v) : esc(a.el || "Größe offen")}</div><div class="k-mt8 es-pl" data-es-linie="${esc([a].concat(m.filter(v => v !== a && v.ps)).slice(0, 3).map(v => v.i).join(","))}" data-es-1j="${a.p && isN(a.p["1J"]) ? pc(a.p["1J"], 1) : ""}"></div><div class="k-mt8">${pill(nf(a.t, 2) + " % Kosten", "wh")}</div></a>`;
  function varianten(x) {
    if (!x.vars.length) return "";
    return sh("Varianten", "gleicher Fonds") + `<div class="k-rail">${x.vars.map(v => { const cur = /\bEUR\b/.test(v.n) ? "Euro" : /\bUSD\b/.test(v.n) ? "Dollar" : v.w === "EUR" ? "Euro" : v.w === "USD" ? "Dollar" : v.w || "", ich = v.i === x.r.i; return `<a class="k-tile k-tap${ich ? " es-ich" : ""}" href="#/etf/${esc(v.i)}"${ich ? ' aria-current="page"' : ""} style="width:172px;padding:12px 14px"><b class="k-sm">${ertrag(v) || "Variante"}</b><div class="k-xs k-mut k-mt4">${[esc(cur), isN(v.t) ? nf(v.t, 2) + " %" : "", v.au ? "seit " + v.au.slice(0, 4) : ""].filter(Boolean).join(" · ")}</div></a>`; }).join("")}</div>`;
  }
  function seite(x, o) {
    o = o || {}; const r = x.r, tabs = verlaufTabs(x);
    return `<div class="ak vsk es">` + kopf(x, o.gemerkt, o.rng || startRng(x)) + (x.reel ? `<div class="k-px">${root.VUEtfReel.teaser(x.reel)}</div>` : "") + saetze(x) + dahinter(x) + module(x) +
      (tabs.length ? sh("Die Entwicklung", "in Euro") + `<div class="k-px"><div class="k-tile" id="es-verl">${verlauf(x)}</div></div>` : "") + `<div id="es-news"></div>` +
      (x.alt.length ? sh(x.perIndex ? "Gleicher Index, andere Anbieter" : "Mehr wie dieser ETF") + `<div class="k-rail">${x.alt.map(f => poster(f.rep, f.m)).join("")}</div>` + (x.perIndex && !/:/.test(r.ix) ? `<div class="k-px k-mt12"><a class="k-lk es-lk" href="#/etfs/index/${esc(r.ix)}">Alle ${x.nf} ETFs auf diesen Index</a></div>` : "") : "") +
      varianten(x) +
      `<div class="k-px k-fl k-g8" style="margin-top:22px"><a class="k-btn k-f1 k-tap" href="#/etfs/vergleich?i=${esc(r.i)}">Vergleichen</a><a class="k-btn ol k-f1 k-tap" href="#/etfs/mix?add=${esc(r.i)}">In Mein Mix</a></div></div>`;
  }
  /** Artikel aus Insights, die eine der 15 größten Aktien nennen. */
  function newsZu(x, artikel) {
    if (x.r.kl !== "Aktien") return [];
    const T = x.h.slice(0, 15).filter(p => p[2]), out = [];
    (artikel || []).some(a => { const p = T.filter(q => (a.ticker || []).indexOf(q[2]) >= 0)[0]; if (p && a.href) out.push({ a, p }); return out.length >= 4; });
    return out;
  }
  const news = (l, basis, us) => l.length ? sh(us ? "News zu Aktien im US-Vergleichsfonds" : basis ? "News zu Aktien im Index" : "News zu den Positionen") + `<div class="k-rail">${l.map(n => `<a class="k-cover k-tap" href="${esc(n.a.href)}" style="width:270px;height:170px">${n.a.bildMittel || n.a.bild ? `<img src="${esc(n.a.bildMittel || n.a.bild)}" alt="" loading="lazy" decoding="async">` : ""}<span class="sc"></span><span class="ct2"><span class="k-pill sm">${esc(n.p[0].split(" ")[0])} im ${us ? "US-Fonds" : basis ? "Index" : "ETF"}</span><span class="k-b8 k-mt4" style="display:block;line-height:1.1">${esc(n.a.titel)}</span></span></a>`).join("")}</div>` : "";

  /* ------------------------------------------------------------ ETF-Analyse: Reel oben, darunter Steckbrief, wie /aktie/#/<T>/analyse */
  function analyse(x) {
    const r = x.r, reel = x.reel, W = root.VS.ETFW, COL = ["#c8f531", "#7cc4f4", "#a9b6ff", "#f0abfc", "#fdba74", "#c9ccd1"], K = [];
    const se = x.se.length && !(x.se.length === 1 && x.la.length > 1) ? x.se : x.la, seW = se === x.se ? "Branche" : "Land", s5 = se.slice(0, 5), sr = s5.reduce((a, b) => a + b[1], 0), S = s5.concat(100 - sr > 1 ? [["Weitere", 100 - sr]] : []), g = x.weg && x.weg.tief;
    const sec = (id, l, h, b) => K.push([id, l, h, b]);
    const it = (c, s, t, k) => `<div class="ak-an-it"><i class="${c}" aria-hidden="true">${s}</i><div><b>${t}</b>${k ? `<span>${k}</span>` : ""}</div></div>`;
    if (s5.length) sec("es-k1", "Inhalt", `${esc(land(s5[0][0]))} ist mit <mark>${nf(s5[0][1])} %</mark> ${seW === "Branche" ? "die größte Branche" : "das größte Land"}.`, `<div class="ak-an-lab"><span>${seW === "Branche" ? "Branchen" : "Länder"}</span><span>Anteil am Fonds</span></div><div class="ak-an-bar">${S.map((a, i) => `<span style="flex:${a[1]};background:${COL[i]}">${a[1] >= 10 ? nf(a[1]) + " %" : ""}</span>`).join("")}</div><div class="ak-an-leg">${S.map((a, i) => `<span><i style="background:${COL[i]}"></i>${esc(land(a[0]))}</span>`).join("")}</div>`);
    if (x.h.length > 1) sec("es-k2", "100 €", x.basis || x.us ? `Von 100 € im ${x.us ? "US-Vergleichsfonds" : "Index"} stehen <mark>${nf(x.h[0][1] / 100, 2)} €</mark> für ${esc(x.h[0][0])}.` : `Von 100 € gehen <mark>${nf(x.h[0][1] / 100, 2)} €</mark> an ${esc(x.h[0][0])}.`, `<div class="k-mt12">${hb(x.h.slice(0, 6).map(p => [p[0], p[1] / 100]), " €", 2)}</div>`);
    const L = [];
    if (x.hn > 1 && isN(x.top10)) L.push(x.dach || x.top10 < 60 ? it("p", "+", x.basis || x.us ? `${x.us ? "US-Vergleichsfonds" : "Index"} mit ${nf(x.hn)} ${x.wo}` : `${nf(x.hn)} ${x.wo} in einem Papier`, x.hn > 10 ? `Die zehn größten machen ${nf(x.top10)} % aus.` : "") : it("m", "−", x.hn > 10 ? `Zehn ${x.wo} machen ${nf(x.top10)} % aus` : `Nur ${nf(x.hn)} ${x.wo}`, "Wenige Werte bestimmen den Verlauf."));
    if (isN(r.v)) L.push(it("p", "+", `${vol(r.v)} Fondsgröße`, x.rang && x.nf > 1 ? `Platz ${x.rang} von ${x.nf} auf diesen Index.` : ""));
    if (isN(r.t) && r.ix && x.nf > 1 && r.t <= x.tmin) L.push(it("p", "+", `${nf(r.t, 2)} % Kosten im Jahr`, "Kein ETF auf denselben Index kostet weniger."));
    if (g) L.push(it("m", "−", `Schon einmal ${nf(-g.pct)} % gefallen`, `Tiefpunkt ${jahrVon(g.wann)}, ${g.monate ? `aufgeholt nach ${monate(g.monate)}` : "noch nicht aufgeholt"}.`));
    if (x.la[0] && x.la[0][1] >= 50) L.push(it("m", "−", `${nf(x.la[0][1])} % ${esc(land(x.la[0][0]))}`, "Der Fonds hängt stark an diesem Land."));
    if (L.length) sec("es-k3", "Wissen", `Was den ETF trägt, <mark>und was schwankt.</mark>`, `<div class="ak-an-list">${L.join("")}</div>`);
    const doc = (em, b, s) => `<div class="ak-an-doc"><em>${em}</em><b>${b}</b><span>${s}</span></div>`;
    sec("es-k4", "Quellen", `Dokumente und <mark>Stand.</mark>`, (x.d.kid ? `<a class="ak-an-doc k-tap" href="${esc(x.d.kid)}" target="_blank" rel="noopener"><em>KID</em><b>Basisinformationsblatt</b><span>${esc(r.el || "Anbieter")} ↗</span></a>` : "") +
      (x.d.pstand ? doc("KURS", r.ps === "nav" ? "Anteilswert des Anbieters" : "LS Exchange", dat(x.d.pstand)) : "") + (x.A.hstand ? doc("LISTE", "Bestände" + (x.d.hsrc ? " (" + esc(x.d.hsrc) + ")" : ""), dat(x.A.hstand)) : ""));
    const facts = [isN(r.v) && [vol(r.v), "Fondsgröße"], isN(r.t) && [nf(r.t, 2) + " %", "Kosten"], isN(r.pa5) && zeitraeume(x).length ? [pc(r.pa5, 1), "pro Jahr, 5 J."] : r.p && isN(r.p["1J"]) && zeitraeume(x).length ? [pc(r.p["1J"], 1), "1 Jahr"] : isN(r.s) && [r.s + " von 7", "Risikoklasse"]].filter(Boolean);
    const hook = reel ? esc(reel.scenes[0].hook || reel.short).replace(/\*([^*]+)\*/g, "<mark>$1</mark>") : "";
    const idx = x.d.idx ? esc(String(x.d.idx).replace(/\s*\((Net|NTR|Net Total Return)\)/i, "").replace(/[®™]/g, "")) : "";
    const box = [["Anbieter", esc(r.el || "")], ["Klasse", esc(r.kl || "")], ["ISIN", esc(r.i)], ["WKN", esc(r.wkn || "")], ["Aufgelegt", r.au ? dat(r.au) : ""], ["Aufbau", esc(W.repl(r) || "")], ["Währung", esc(r.w || "")], ["Haltedauer", isN(x.d.halte) ? "mindestens " + x.d.halte + (x.d.halte === 1 ? " Jahr" : " Jahre") + " laut Anbieter" : ""]].filter(a => a[1]);
    return `<div class="ak vsk es"><div class="ak-an"><div class="k-px ak-an-top"><a class="ak-an-back k-tap" href="#/etf/${esc(r.i)}">‹ ${esc(kurz(x))}</a><span class="ak-an-tk">${esc(r.wkn || "")}</span></div>` +
      (reel ? `<div class="ak-an-hw"><button type="button" class="ak-an-hero2 k-tap" data-er-reel aria-haspopup="dialog"><span class="ak-an-seg" aria-hidden="true">${"<i></i>".repeat(reel.scenes.length)}</span><span class="ak-an-kick">Reel</span><span class="ak-an-ic" aria-hidden="true">${["globe", "chart", "coin"].map((c, i) => `<span class="ak-an-i${i}">${icon(c, 28)}</span>`).join("")}</span><span class="ak-an-ht" style="font-size:33px">${hook}</span><span class="ak-an-play"><span class="ak-an-pb"><svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5l11 7-11 7z"/></svg></span><span><b>Reel starten</b><small>${reel.scenes.length} Szenen · mit Quiz und ETF-Karte</small></span></span></button></div>` : `<h1 class="k-px ak-an-h">${esc(x.name)}</h1>`) +
      `<p class="ak-an-lead k-px">${esc(x.name)}${x.basis ? ` bezieht sich über Optionen oder Tauschgeschäfte auf einen Index mit ${nf(x.hn)} ${x.wo}` : x.us ? ` hat keine frei abrufbare Positionsliste. Ein vergleichbarer US-Fonds hält ${nf(x.hn)} ${x.wo}` : x.hn > 1 ? ` bündelt ${nf(x.hn)} ${x.wo} in einem Papier${idx ? " und folgt dem Index " + idx : ""}` : idx ? " folgt dem Index " + idx : ` ist ein ETF der Klasse ${esc(r.kl || "")}`}.${r.ev === "T" ? " Erträge legt der Fonds wieder an." : r.ev === "A" ? " Erträge zahlt der Fonds aus." : ""}</p>` +
      (facts.length ? `<div class="ak-an-facts k-px"><div>${facts.map(f => `<p><b>${f[0]}</b><span>${f[1]}</span></p>`).join("")}</div></div>` : "") +
      `<dl class="ak-an-box k-px">${box.map(a => `<div class="ak-an-row"><dt>${a[0]}</dt><dd>${a[1]}</dd></div>`).join("")}</dl>` +
      `<nav class="ak-an-nav" aria-label="Kapitel"><div>${K.map(a => `<button type="button" data-es-go="${a[0]}">${a[1]}</button>`).join("")}</div></nav>` +
      K.map((a, i) => `<section id="${a[0]}" class="ak-an-s k-px"><div class="ak-an-no">0${i + 1} · ${a[1]}</div><h2 class="ak-an-h2">${a[2]}</h2>${a[3]}</section>`).join("") +
      `<p class="ak-an-ft k-px">Vergangene Entwicklung ist kein verlässlicher Hinweis auf die Zukunft. Keine Empfehlung und keine Anlageberatung.</p></div></div>`;
  }

  /* ------------------------------------------------------------ Fenster je Modul: [Titel, Pille, Inhalt] */
  function posZeile(x, p) {
    const f = p[2] && x.F && x.F.firmen ? x.F.firmen[p[2]] : null, href = p[2] ? "/aktie/#/" + encodeURIComponent(p[2]) : p[5] ? "/discover/" + p[5] : null;
    return `<${href ? `a href="${esc(href)}"` : "div"} class="k-row"><span class="k-lg s" data-mono="${esc((p[2] || p[0] || "").slice(0, 4))}">${p[2] ? `<img src="/discover/logos/files/${encodeURIComponent(p[2])}.png" alt="" loading="lazy" decoding="async" onerror="this.remove()">` : ""}</span><span class="k-f1"><b class="es-cut">${esc(p[0])}</b><span class="k-xs k-mut es-cut">${esc([land(p[3]), p[4]].filter(Boolean).join(" · "))}</span></span><b>${nf(p[1] / 100, 2)} %</b>${f && isN(f.q) ? `<span class="k-pill" title="Quant-Gesamtwert">${nf(f.q)}</span>` : ""}</${href ? "a" : "div"}>`;
  }
  const SPIEGEL = x => x.d.htext ? `<p class="k-sm k-mut k-mt12">${esc(x.d.htext)}.</p>` : !x.d.hsrc ? "" : `<p class="k-sm k-mut k-mt12">${x.basis ? "Der ETF hält Optionen oder Tauschgeschäfte auf einen Index statt einzelner Aktien. Gezeigt sind die Aktien dieses Index laut größtem physischen ETF" : x.d.hart === "index" ? "Der ETF bildet den Index per Swap nach. Gezeigt sind die Bestände des größten physischen ETF desselben Index" : x.d.hart === "indexnah" ? "Der Anbieter stellt keine frei abrufbare Liste bereit. Gezeigt sind die Bestände des größten physischen ETF auf denselben Index, die Gewichte können leicht abweichen" : "Übernommen von einer anderen Anteilsklasse desselben Fonds"} (${esc(x.d.hsrc)}).</p>`;
  const BLATT = {
    quant: x => ["Quant", nf(x.r.q) + " von 100", `<div class="k-fl" style="justify-content:center;padding:14px 0">${radar(x.fx.map(v => isN(v) ? v : 0), 190)}</div>${x.fx.map((v, i) => isN(v) ? `<div class="es-hb"><span>${FAK[i]}</span><div class="k-bar l"><i style="width:${Math.max(2, v)}%"></i></div><b>${nf(v)}</b></div>` : "").join("")}<p class="k-sm k-mut k-mt12">Gewichteter Schnitt der Aktien im Fonds, gemessen an ${nf(x.r.qc)} % des Fonds. Aktien ohne Quant-Wert zählen nicht mit.</p>`],
    mix: x => ["Länder und Branchen", "", (x.la.length ? `<h3>Länder</h3>${hb(x.la.map(a => [land(a[0]), a[1]]))}` : "") + (x.se.length ? `<h3>Branchen</h3>${hb(x.se)}` : "") + SPIEGEL(x)],
    pos: x => ["Positionen", nf(x.hn), (x.fx || x.h.some(p => p[2]) ? '<p class="k-sm k-mut">Grün: Quant-Gesamtwert der Aktie. Ein Tipp öffnet die Aktienseite.</p>' : "") + x.h.map(p => posZeile(x, p)).join("") + (x.h.length < x.hn ? `<p class="k-sm k-mut k-mt12">Gezeigt sind die ${nf(x.h.length)} größten von ${nf(x.hn)}.</p>` : "") + SPIEGEL(x)],
    wert: x => { const m = x.mu; return ["Bewertung", "KGV " + nf(m.kgv, 1), `<div class="k-mt16">${cmp([["ETF", m.kgv, nf(m.kgv, 1)], ["Median", x.kgvMed, nf(x.kgvMed, 1)]])}</div><p class="k-sm k-mut k-mt8">Median: KGV aller Aktien-ETFs in der ETF-Welt.</p><div class="k-mt12">${[["EV/Umsatz", m.evs, ""], ["EV/EBITDA", m.eve, ""], ["Kurs-Buchwert", m.kbv, ""], ["FCF-Rendite", m.fcf, " %"]].filter(a => isN(a[1])).map(a => kv(a[0], nf(a[1], 1) + a[2])).join("")}</div><p class="k-sm k-mut k-mt12">Gewichtet, gemessen an ${nf(m.abd)} % des Fonds.</p>`]; },
    risiko: x => { const W = root.VS.ETFW, g = x.weg && x.weg.tief; return ["Risiko", `Klasse ${x.r.s} von 7`, `<div class="k-mt16">${sri(x.r.s)}</div><p class="k-sm k-mut k-mt8">${esc(W.sriHerkunft(x.r))}.${x.r.sEst ? " " + esc(W.sriErklaerung(x.r)) : ""}</p>${x.serie && x.serie.w.length > 12 ? `<div class="k-mt16">${under(x.serie.w, 350, 110)}</div>` : ""}${g ? kv("Größter Rückgang", nf(g.pct, 1) + " %") : ""}${x.d.ri ? (isN(x.d.ri.vol) ? kv("Schwankung pro Jahr (3 Jahre)", nf(x.d.ri.vol, 1) + " %") : "") + (isN(x.d.ri.mdd) ? kv("Größter Verlust (3 Jahre)", nf(x.d.ri.mdd, 1) + " %") : "") : ""}`]; },
    kosten: x => { const r = x.r, W = root.VS.ETFW; return ["Kosten", nf(r.t, 2) + " %", `<div class="k-mt16">${cmp([["Dieser", r.t, nf(r.t, 2) + " %"]].concat(r.ix && x.nf > 1 ? [["Üblich", x.tmed, nf(x.tmed, 2) + " %"], ["Niedrigste", x.tmin, nf(x.tmin, 2) + " %"]] : [["Üblich", x.terKl, nf(x.terKl, 2) + " %"]]))}</div><p class="k-sm k-mut k-mt8">Üblich: Median ${r.ix && x.nf > 1 ? "der ETFs auf denselben Index" : "aller ETFs der Klasse " + esc(r.kl)}.</p>${kv("Bei 10.000 €", eurK(r.t) + " im Jahr")}${isN(r.tk) ? kv("Transaktionskosten", nf(r.tk, 2) + " %") : ""}${W.repl(r) ? kv("Nachbildung", esc(W.repl(r))) : ""}${r.w ? kv("Fondswährung", esc(r.w)) : ""}${r.au ? kv("Aufgelegt", dat(r.au)) : ""}${x.d.tgp ? kv("Kosten zuletzt geprüft", dat(x.d.tgp)) : ""}${x.d.kid ? `<a class="k-btn ol k-mt16" href="${esc(x.d.kid)}" target="_blank" rel="noopener">Basisinformationsblatt ↗</a>` : ""}`]; },
    ertrag: x => [x.r.kl === "Aktien" ? "Dividenden" : "Erträge", ertrag(x.r), `<p class="k-mt16">${x.r.ev === "T" ? "Dividenden und Zinsen bleiben im Fonds und werden wieder angelegt." : "Dividenden und Zinsen zahlt der Fonds aufs Verrechnungskonto aus."}</p>${x.vars.length ? `<h3>Varianten</h3>${x.vars.map(v => v.i === x.r.i ? kv(ertrag(v) || "Variante", esc(v.i) + " (dieser)") : `<a class="k-row k-sb" href="#/etf/${esc(v.i)}"><span class="k-mut">${ertrag(v) || "Variante"}</span><b>${esc(v.i)} ›</b></a>`).join("")}` : ""}`],
    handel: x => ["Handelbar", "", venues(x.r).map(v => kv(`<b class="es-ink">${v[0]}</b><br><span class="k-xs">${v[2]}</span>`, v[1] ? pill("Gelistet") : pill("Nicht gelistet", "dk"))).join("") + '<p class="k-sm k-mut k-mt12">Handelbar heißt: an diesem Platz gelistet. Ob es einen Sparplan oder das Altersvorsorgedepot dafür gibt, legt jeder Broker selbst fest.</p>'],
    avd: x => ["Altersvorsorgedepot", "", `<div class="k-mt16">${avdPill(x.r)}</div><p class="k-mt12">${esc(root.VS.ETFW.avdText(x.r))}</p><a class="k-btn k-mt16" href="#/foerderung">Förderung ausrechnen</a>`]
  };
  function blatt(x, id) { const s = BLATT[id](x); return { titel: s[0], html: `<div class="vsk es-b"><div class="k-fl k-g10"><span class="k-hud">${icon(IC[id], 22)}</span><div class="k-f1"><div class="k-xs k-mut k-b7 es-cut">${esc(x.name)}</div><h2 style="font-size:20px">${s[0]}</h2></div>${s[1] ? pill(s[1]) : ""}</div>${s[2]}</div>` }; }

  /* ------------------------------------------------------------ Bedienung */
  function mount(host, x, sicht) {
    const W = root.VS.ETFW, U = root.VUUI; let rng = startRng(x);
    host.innerHTML = sicht === "analyse" ? nb(analyse)(x) : nb(seite)(x, { gemerkt: W.merk().indexOf(x.r.i) >= 0, rng });
    const zeichne = () => { const c = host.querySelector("#es-chart"); if (c) chart(c, x, rng); };
    zeichne();
    host.addEventListener("click", ev => {
      const t = ev.target.closest("button"); if (!t) return;
      const a = n => t.getAttribute(n);
      if (a("data-es-r")) { rng = a("data-es-r"); host.querySelectorAll("[data-es-r]").forEach(b => b.setAttribute("aria-pressed", b === t)); zeichne(); }
      else if (a("data-es-tab")) { const n = a("data-es-tab"), v = host.querySelector("#es-verl"); v.innerHTML = nb(verlauf)(x, n); v.querySelector('[aria-pressed="true"]').focus({ preventScroll: true }); }
      else if (a("data-es-s")) {
        const b = nb(blatt)(x, a("data-es-s")), el = root.VS.sheet("es-blatt", b.titel, b.html); if (!el) return;
        el.classList.add("vsk-sheet", "es-sheet");
        el.addEventListener("click", e => { if (e.target.closest("a[href^='#']") && U) U.closeSheet(el); });
      }
      else if (t.hasAttribute("data-es-merk")) t.setAttribute("aria-pressed", W.toggleMerk(x.r.i));
      else if (a("data-es-go")) { const z = host.querySelector("#" + a("data-es-go")); if (z) z.scrollIntoView({ block: "start", behavior: root.matchMedia && root.matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" }); }
    });
    if (sicht === "analyse") return;
    /* Kurven der anderen ETFs und News erst, wenn sie in Sicht kommen (je Kurve eine Datei mit rund 0,6 MB) */
    const sieh = (els, f) => { if (typeof IntersectionObserver !== "function") return els.forEach(f); const io = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting) { io.unobserve(e.target); f(e.target); } }), { rootMargin: "120px" }); els.forEach(e => io.observe(e)); };
    sieh([].slice.call(host.querySelectorAll("[data-es-linie]")), el => {
      /* größte Anteilsklasse zuerst; hat sie keine Reihe, eine andere Klasse desselben Fonds, sonst nur die Zahl */
      const ids = el.getAttribute("data-es-linie").split(","), leer = () => { const p = el.getAttribute("data-es-1j"); el.innerHTML = p ? `<b class="k-sm">${p}</b><span class="k-xs k-mut" style="display:block">1 Jahr</span>` : '<span class="k-xs k-mut">Kein Verlauf</span>'; };
      const hole = k => k >= ids.length ? leer() : W.detail(ids[k]).then(d => { const s = d && (d.serie || d.serieFw), w = s && root.VUEtfSerie.zeitraum(s, 53); if (!w) return hole(k + 1); el.innerHTML = line(w, 112, 38, last(w) >= w[0]); });
      Promise.resolve(hole(0)).catch(leer);
    });
    if (x.r.kl === "Aktien" && x.h.some(p => p[2])) W.artikel().then(l => { const n = host.querySelector("#es-news"); if (n) n.innerHTML = news(newsZu(x, l), x.basis, x.us); }).catch(() => { /* ohne News bleibt der Abschnitt weg */ });
    if (typeof ResizeObserver === "function") { const c = host.querySelector("#es-chart"); if (c) { let b = c.clientWidth; const ro = new ResizeObserver(() => { if (!c.isConnected) return ro.disconnect(); if (c.clientWidth && Math.abs(c.clientWidth - b) > 8) { b = c.clientWidth; zeichne(); } }); ro.observe(c); } }
  }
  /* Zahl und Einheit nie auf zwei Zeilen */
  const nb = f => (...a) => { const o = f(...a), z = t => t.replace(/(\d) (%|€)/g, "$1\u00a0$2"); return typeof o === "string" ? z(o) : Object.assign(o, { html: z(o.html) }); };
  return { modell, seite: nb(seite), analyse: nb(analyse), blatt: nb(blatt), BLATT: Object.keys(BLATT), verlauf, verlaufTabs, newsZu, news, mount };
});
