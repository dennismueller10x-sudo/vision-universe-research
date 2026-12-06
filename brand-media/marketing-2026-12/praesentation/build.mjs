/* =========================================================================
   MARKETINGPAKET 12/2026 – Präsentation „Was Vision Universe kann“ (16:9, PDF)
   und Mail-Vorlage. Stil: docs/design/redesign-2027 (weiße Folien, schwarze
   Kapitel, Lime-Hervorhebung, Inter 900). Keine Renditezahlen.
   Aufruf: node brand-media/marketing-2026-12/praesentation/build.mjs
   ========================================================================= */
import { createRequire } from "node:module";
import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
function playwright() {
  const require = createRequire(import.meta.url);
  try { return require("playwright"); } catch { /* global */ }
  return createRequire(path.join(execSync("npm root -g").toString().trim(), "x.js"))("playwright");
}
const { chromium } = playwright();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");
const u = (p) => pathToFileURL(path.join(ROOT, p)).href;
const LOGO = u("docs/design/redesign-2027/img/vu-logo.png");
const ICONS = fs.readFileSync(path.join(ROOT, "assets/product-icons.svg"), "utf8").replace(/<svg[^>]*>/, '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">');
const SCR = { kurs: u("insights/img/app/amzn-kurs-2026-12-03.jpg"), analyse: u("insights/img/app/amzn-analyse-2026-12-03.jpg"), geschaeft: u("insights/img/app/amzn-geschaeft-2026-12-03.jpg") };
const REPORT = u("insights/reports/take-two-gta-6/cover.jpg");
const HINWEIS = "Vision Universe ist eine Software zur Analyse von Aktien. Die Ergebnisse entstehen automatisch nach beschriebenen Regeln und sind für alle gleich. Keine Anlageberatung, keine Anlageempfehlung, keine Kauf- oder Verkaufsempfehlung. Aktien können bis zum Totalverlust fallen. Frühere und simulierte Ergebnisse sind kein verlässlicher Hinweis auf die Zukunft.";

const CSS = `
@font-face{font-family:Inter;src:url(${u("assets/fonts/inter-latin.woff2")}) format("woff2");font-weight:100 900;font-display:block}
@page{size:1920px 1080px;margin:0}
*{box-sizing:border-box}body{margin:0;font-family:Inter,sans-serif;-webkit-font-smoothing:antialiased}
.f{width:1920px;height:1080px;position:relative;overflow:hidden;padding:90px 110px;display:flex;flex-direction:column;page-break-after:always;break-after:page}
.body{flex:1;display:flex;flex-direction:column;justify-content:center;padding-top:30px;min-height:0}
.w{background:#fff;color:#000}.k{background:#000;color:#fff}.l{background:#c8f531;color:#000}
.top{display:flex;justify-content:space-between;align-items:center;font-size:20px;font-weight:900;letter-spacing:.14em;text-transform:uppercase}
.top img{height:24px}.k .top img{filter:invert(1)}.top span{opacity:.55}
h1{font-size:150px;line-height:1.12;letter-spacing:-.06em;font-weight:900;margin:0}
h2{font-size:100px;line-height:1.1;letter-spacing:-.05em;font-weight:900;margin:0 0 20px}
mark{background:#c8f531;color:#000;padding:.02em .14em .06em;border-radius:.12em;box-decoration-break:clone;-webkit-box-decoration-break:clone}
.l mark{background:#000;color:#c8f531}
.say{font-size:38px;line-height:1.35;font-weight:600;opacity:.78;margin:0;max-width:1300px}
.kick{display:inline-flex;align-self:flex-start;background:#000;color:#fff;border-radius:999px;padding:11px 26px;font-size:26px;font-weight:800;margin:0 0 30px}
.k .kick{background:#c8f531;color:#000}
.g{display:grid;gap:24px}.g2{grid-template-columns:1fr 1fr}.g3{grid-template-columns:repeat(3,1fr)}.g4{grid-template-columns:repeat(4,1fr)}.g5{grid-template-columns:repeat(5,1fr)}
.card{background:#f4f4f4;border-radius:30px;padding:40px 44px}.k .card{background:#151515}.card.on{background:#c8f531;color:#000}.card.ink{background:#000;color:#fff}
.card b{display:block;font-size:46px;font-weight:900;letter-spacing:-.025em;line-height:1.15}.card span{display:block;font-size:31px;font-weight:600;opacity:.72;margin-top:8px;line-height:1.35}
.num{font-size:190px;font-weight:900;letter-spacing:-.06em;line-height:.9}
.hud{width:84px;height:84px;border-radius:20px;background:#0e1013;color:#c8f531;display:grid;place-items:center;margin-bottom:18px}.hud svg{width:42px;height:42px}
.phone{border-radius:38px;box-shadow:0 0 0 3px #000,0 30px 60px -24px rgba(0,0,0,.45);display:block}
.k .phone{box-shadow:0 0 0 3px #333}.k .phone.on{box-shadow:0 30px 60px -20px rgba(200,245,49,.35),0 0 0 3px #c8f531}
.row{display:grid;grid-template-columns:370px 1fr;align-items:center;gap:24px;font-size:34px;font-weight:800}
.bar{height:20px;border-radius:999px;background:#e9e9e9;position:relative}.bar i{position:absolute;inset:0 auto 0 0;border-radius:999px;background:#000}
.k .bar{background:#262626}.k .bar i{background:#c8f531}
.chips{display:flex;flex-wrap:wrap;gap:16px}.chip{border-radius:999px;padding:16px 30px;font-size:33px;font-weight:800;background:#151515;color:#fff}.w .chip{background:#f4f4f4;color:#000}
.scale{display:grid;grid-template-columns:25fr 20fr 30fr 15fr 10fr;gap:6px}.scale div{height:84px;border-radius:12px;background:#e9e9e9}.scale div:nth-child(4){background:#000}.scale div:nth-child(5){background:#c8f531;box-shadow:inset 0 0 0 4px #000}
.scl{display:grid;grid-template-columns:25fr 20fr 30fr 15fr 10fr;gap:6px;margin-top:12px;font-size:21px;font-weight:800;line-height:1.15}
.foot{margin-top:auto;display:flex;justify-content:space-between;align-items:flex-end;font-size:20px;font-weight:700;opacity:.6}
.url{display:inline-block;font-size:44px;font-weight:900;background:#c8f531;color:#000;border-radius:22px;padding:22px 30px}
.fine{font-size:21px;line-height:1.45;font-weight:600;opacity:.6;max-width:1500px}
ul{margin:34px 0 0;padding:0;list-style:none;display:grid;gap:20px;font-size:36px;font-weight:700;line-height:1.3}
li{padding-left:44px;position:relative}li:before{content:"";position:absolute;left:0;top:.28em;width:20px;height:20px;border-radius:50%;background:#c8f531;box-shadow:inset 0 0 0 3px #000}
`;
const ic = (id) => `<span class="hud"><svg viewBox="0 0 24 24"><use href="#${id}"/></svg></span>`;
const FAKTOREN = [["Momentum", 86], ["Profitabilität", 92], ["Qualität", 71], ["Wachstum", 64], ["Bewertung", 28], ["Risiko", 55], ["Analysten-Revisionen", 60]];
const METHODEN = ["Turtle S1", "Turtle S2", "Darvas", "Weinstein Investor", "Weinstein Trader", "Minervini SEPA", "Minervini Power Play", "Kullamägi Breakout", "Episodic Pivot", "Parabolic Short", "Pocket Pivot", "Buyable Gap-Up", "Holy Grail"];
const WELTEN = [["discover", "Discover", "Was die Börse heute bewegt. 54 Themen."], ["fundamental", "Fundamental", "Umsatz, Gewinn, Cashflow aus Pflichtberichten."], ["technical", "Technical", "Der Chart in Worten. 78 Indikatoren."], ["quant", "Quant", "Sieben Faktoren im Vergleich aller Aktien."], ["supertrader", "Supertrader", "13 Trader-Methoden als feste Regeln."], ["screener", "Screener", "171 Filter, gebaut als ein Satz."], ["hedgefonds", "Hedgefonds", "Was große Fonds gemeldet haben (13F)."], ["elliott", "Elliott", "Wellenzählung im Chart."], ["vorsorge", "Vorsorge", "ETFs und Sparplan ab 10 €."], ["insights", "Insights", "Zwei Artikel am Tag, Magazin, Reports."]];

const F = [
  ["k", "", `<div><h1>Aktien verstehen.<br><mark>In klaren Worten.</mark></h1><p class="say" style="margin-top:50px;font-size:42px">Was Vision Universe kann. Eine Übersicht in zehn Folien.</p></div><div class="foot" style="opacity:1;margin-top:90px"><span class="url">visionuniverse.de</span><span style="opacity:.6">Stand Dezember 2026</span></div>`],
  ["w", "Ausgangslage", `<span class="kick">Das Problem</span><h2>Zu viele Zahlen. Zu wenig <mark>Einordnung.</mark></h2><p class="say">Wer eine Aktie verstehen will, springt heute zwischen Kursseite, Geschäftsbericht, Chart-Tool und Forum.</p>
    <div class="g g3" style="margin-top:60px"><div class="card"><b>Verstreut</b><span>Geschäft, Chart und Bewertung liegen in verschiedenen Werkzeugen.</span></div><div class="card"><b>Unerklärt</b><span>Kennzahlen stehen da, aber niemand sagt, ob 23 viel oder wenig ist.</span></div><div class="card"><b>Laut</b><span>Tipps und Kursziele statt nachvollziehbarer Regeln.</span></div></div>`],
  ["k", "Die Idee", `<div class="g" style="grid-template-columns:1fr 800px;gap:50px;flex:1;margin-top:20px"><div><span class="kick">Die Lösung</span><h2 style="font-size:84px;white-space:nowrap">Eine Aktie.<br><mark>Jede Perspektive.</mark></h2><p class="say">Geschäft, Chart, Quant, Supertrader und Fonds auf einer Seite. Jede Perspektive endet mit einem Urteil in einem Wort und einer Erklärung.</p>
    <ul><li>Echte Daten aus Pflichtberichten</li><li>Für jede Zahl eine Erklärung</li><li>Für alle Nutzer dasselbe Ergebnis</li></ul></div>
    <div style="position:relative"><img class="phone" src="${SCR.geschaeft}" style="position:absolute;left:0;top:90px;width:300px;transform:rotate(-7deg)"><img class="phone" src="${SCR.analyse}" style="position:absolute;right:0;top:90px;width:290px;transform:rotate(7deg)"><img class="phone on" src="${SCR.kurs}" style="position:absolute;left:50%;margin-left:-165px;top:20px;width:330px;z-index:2"></div></div>`],
  ["w", "Überblick", `<h2>Alle Welten. <mark>Ein Konto.</mark></h2><div class="g g5" style="margin-top:26px;gap:18px">${WELTEN.map(([i, n, t]) => `<div class="card" style="padding:28px 30px">${ic(i)}<b style="font-size:38px">${n}</b><span style="font-size:25px">${t}</span></div>`).join("")}</div>`],
  ["k", "Quant", `<div class="g g2" style="gap:90px;flex:1"><div><span class="kick">Quant</span><h2>Sieben Faktoren. <mark>Ein Profil.</mark></h2><p class="say">Jeder Faktor ist ein Rang unter allen bewerteten Aktien. Die Stufe sagt, wie viele Aktien schwächer abschneiden.</p>
    <div style="margin-top:50px"><div class="scale"><div style="background:#262626"></div><div style="background:#262626"></div><div style="background:#262626"></div><div style="background:#fff"></div><div></div></div><div class="scl"><span>Sehr schwach</span><span>Schwach</span><span>Mittel</span><span>Stark</span><span>Sehr stark</span></div></div>
    <p class="say" style="margin-top:36px;font-size:31px">Geprüft zweimal im Jahr nach fester Regel. Jede Version mit Nummer, Datum und Begründung.</p></div>
    <div class="card" style="align-self:center;padding:44px"><b style="margin-bottom:26px">Beispielprofil</b><div class="g" style="gap:22px">${FAKTOREN.map(([n, v]) => `<div class="row"><span>${n}</span><span class="bar"><i style="width:${v}%"></i></span></div>`).join("")}</div><span style="margin-top:26px">Eine Einordnung im Vergleich, keine Empfehlung und keine Prognose.</span></div></div>`],
  ["w", "Supertrader", `<span class="kick">Supertrader · Forschung, nicht zertifiziert</span><h2 style="font-size:84px">13 Trader-Methoden. Als <mark>feste Regeln.</mark></h2>
    <div class="g g3" style="margin-top:20px"><div class="card"><b>1 · Muster erkannt</b><span>Der Chart sieht aus wie das Muster der Methode.</span></div><div class="card ink"><b>2 · Regel erfüllt</b><span>Alle prüfbaren Regeln der Methode stimmen.</span></div><div class="card on"><b>3 · Plan fertig</b><span>Zone und Ungültig-Marke laut Methode stehen fest.</span></div></div>
    <div class="chips" style="margin-top:40px">${METHODEN.map((m) => `<span class="chip">${m}</span>`).join("")}</div>
    <p class="say" style="margin-top:44px;font-size:33px">Rechenmodell ohne echtes Geld. Keine Order, kein Broker. Die Quelle jeder Regel steht dabei.</p>`],
  ["k", "Werkzeuge", `<span class="kick">Finden und lesen</span><h2>Vom Thema zur <mark>Aktie.</mark></h2><div class="g g3" style="margin-top:30px">
    <div class="card"><div class="num" style="color:#c8f531">54</div><b style="margin-top:22px">Themen in Discover</b><span>Von KI bis Raumfahrt. Swipen statt suchen.</span></div>
    <div class="card"><div class="num" style="color:#c8f531">171</div><b style="margin-top:22px">Filter im Screener</b><span>Elf Gruppen. Gebaut als ein Satz mit Lücken.</span></div>
    <div class="card"><div class="num" style="color:#c8f531">160</div><b style="margin-top:22px">Chart-Funktionen</b><span>78 Indikatoren, 58 Kerzenmuster, 24 Formationen. Ergebnis in Worten.</span></div></div>
    <p class="say" style="margin-top:44px;font-size:33px">Dazu die Academy: Chart lesen in 32 Lektionen, mit Glossar.</p>`],
  ["w", "Lesen", `<div class="g" style="grid-template-columns:1fr 420px;gap:80px;flex:1"><div><span class="kick">Insights · Magazin · Aktienreport</span><h2>Einordnung zum <mark>Lesen.</mark></h2>
    <div class="g g2" style="margin-top:30px"><div class="card"><b>Insights</b><span>Zwei Artikel am Tag, auch am Wochenende. Frei lesbar.</span></div><div class="card"><b>Aktienmagazin</b><span>Das Wochenheft mit den Themen der Börsenwoche.</span></div><div class="card"><b>Aktienreport</b><span>Eine Aktie auf 20 Seiten. Bulle und Bär nebeneinander, kein Kursziel.</span></div><div class="card"><b>Marktbriefing</b><span>Der Börsentag als Story, mit PDF.</span></div></div></div>
    <img src="${REPORT}" style="width:420px;border-radius:16px;box-shadow:0 0 0 3px #000,0 30px 60px -24px rgba(0,0,0,.45);align-self:center"></div>`],
  ["l", "Vertrauen", `<span class="kick">Darauf kannst du dich verlassen</span><h2>Regeln statt <mark>Tipps.</mark></h2><div class="g g2" style="margin-top:26px">
    <div class="card" style="background:rgba(0,0,0,.08)"><b>Quellen offen</b><span style="opacity:.8">SEC EDGAR, Tiingo, FRED, EZB, ESMA. Jede Kennzahl führt auf eine Quelle zurück.</span></div>
    <div class="card" style="background:rgba(0,0,0,.08)"><b>Methodik veröffentlicht</b><span style="opacity:.8">Jede Regel ist beschrieben, jede Änderung hat Version und Datum.</span></div>
    <div class="card" style="background:rgba(0,0,0,.08)"><b>Für alle gleich</b><span style="opacity:.8">Kein „für dich“. Die Software rechnet für jeden dasselbe Ergebnis.</span></div>
    <div class="card ink"><b>Was wir nicht tun</b><span style="opacity:.8">Keine Anlageberatung, keine Empfehlung, kein Kursziel, keine Prognose.</span></div></div>`],
  ["k", "Start", `<div style="margin-top:auto"><h1 style="font-size:150px">Kostenlos <mark>starten.</mark></h1><p class="say" style="margin-top:40px;font-size:40px">Free kostet 0 €. Ohne Zahlungsdaten, ohne Laufzeit. In zwei Minuten eingerichtet.</p><div style="margin-top:50px"><span class="url">visionuniverse.de</span></div></div><p class="fine" style="margin-top:auto">${HINWEIS}</p>`],
];
const html = `<!doctype html><meta charset=utf-8><style>${CSS}</style>${ICONS}` + F.map(([bg, lab, h], i) => `<section class="f ${bg}"><div class="top"><img src="${LOGO}"><span>${lab ? lab + " · " : ""}${i + 1}/${F.length}</span></div><div class="body">${h}</div></section>`).join("\n");

/* ---- Mail (600 px, Tabellen, Inline-Stile; Bild-URLs vor Versand auf den Mail-Server legen) ---- */
const LOGO_URL = "https://www.visionuniverse.de/assets/vision-universe-logo-web.png";
const blk = (t, s) => `<tr><td style="padding:0 32px 14px"><table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f4;border-radius:18px"><tr><td style="padding:20px 22px;font-family:Inter,Arial,Helvetica,sans-serif"><div style="font-size:19px;font-weight:800;color:#000;letter-spacing:-.01em">${t}</div><div style="font-size:15px;line-height:1.5;color:#3d424a;margin-top:6px">${s}</div></td></tr></table></td></tr>`;
const mail = `<!doctype html><html lang="de"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Was Vision Universe kann</title></head>
<body style="margin:0;background:#e9e9e9">
<div style="display:none;max-height:0;overflow:hidden">Eine Aktie, jede Perspektive. Für jede Zahl eine Erklärung.</div>
<table width="100%" cellpadding="0" cellspacing="0" style="background:#e9e9e9"><tr><td align="center" style="padding:24px 12px">
<table width="600" cellpadding="0" cellspacing="0" style="width:600px;max-width:100%;background:#ffffff;border-radius:24px;overflow:hidden">
<tr><td style="padding:22px 32px"><img src="${LOGO_URL}" width="170" alt="Vision Universe" style="display:block"></td></tr>
<tr><td style="background:#000;padding:38px 32px 40px;font-family:Inter,Arial,Helvetica,sans-serif">
<div style="font-size:42px;line-height:1.08;font-weight:900;letter-spacing:-.04em;color:#fff">Aktien verstehen.<br><span style="background:#c8f531;color:#000;border-radius:6px;padding:0 6px">In klaren Worten.</span></div>
<div style="font-size:17px;line-height:1.5;color:#c3c7cc;margin-top:20px">Hallo {{VORNAME}}, in zwei Minuten: was Vision Universe kann und wie du die Ergebnisse liest.</div>
<table cellpadding="0" cellspacing="0" style="margin-top:26px"><tr><td style="background:#c8f531;border-radius:999px"><a href="https://www.visionuniverse.de/" style="display:inline-block;padding:16px 28px;font-family:Inter,Arial,Helvetica,sans-serif;font-size:16px;font-weight:800;color:#000;text-decoration:none">Kostenlos starten</a></td></tr></table></td></tr>
<tr><td style="padding:34px 32px 16px;font-family:Inter,Arial,Helvetica,sans-serif"><div style="font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#6e6e6e">Eine Aktie, jede Perspektive</div><div style="font-size:26px;font-weight:900;letter-spacing:-.035em;color:#000;margin-top:6px">Fünf Blickwinkel. Eine Seite.</div></td></tr>
${blk("Fundamental · Das Geschäft", "Umsatz, Gewinn und Cashflow aus Pflichtberichten. Mit einem Urteil in einem Wort.")}
${blk("Technical · Der Chart", "Feste Regeln lesen den Chart und sagen in Worten, was auffällt.")}
${blk("Quant · Sieben Faktoren", "Momentum, Profitabilität, Qualität, Wachstum, Bewertung, Risiko und Analysten-Revisionen. Jeder Faktor ist ein Rang im Vergleich zu allen anderen Aktien.")}
${blk("Supertrader · 13 Methoden", "Trader-Methoden von den Turtles bis Minervini als feste Regeln. Rechenmodell ohne echtes Geld. Forschung, nicht zertifiziert.")}
${blk("Hedgefonds · Meldungen", "Was große Fonds laut 13F-Meldung auf- und abgebaut haben.")}
<tr><td style="padding:22px 32px 8px;font-family:Inter,Arial,Helvetica,sans-serif"><div style="font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#6e6e6e">So liest du eine Stufe</div>
<table width="100%" cellpadding="0" cellspacing="0" style="margin-top:12px"><tr><td width="25%" style="background:#e9e9e9;height:26px;border-radius:6px">&nbsp;</td><td width="2"></td><td width="20%" style="background:#e9e9e9;border-radius:6px">&nbsp;</td><td width="2"></td><td width="30%" style="background:#e9e9e9;border-radius:6px">&nbsp;</td><td width="2"></td><td width="15%" style="background:#000;border-radius:6px">&nbsp;</td><td width="2"></td><td style="background:#c8f531;border-radius:6px">&nbsp;</td></tr></table>
<div style="font-size:15px;line-height:1.5;color:#3d424a;margin-top:12px">Sehr schwach, Schwach, Mittel, Stark, Sehr stark. „Sehr stark“ heißt: besser als 90 % der bewerteten Aktien bei dieser Eigenschaft.</div></td></tr>
<tr><td style="padding:22px 32px 34px"><table width="100%" cellpadding="0" cellspacing="0" style="background:#c8f531;border-radius:18px"><tr><td style="padding:24px;font-family:Inter,Arial,Helvetica,sans-serif"><div style="font-size:22px;font-weight:900;letter-spacing:-.03em;color:#000">Dein erster Schritt</div><div style="font-size:15px;line-height:1.5;color:#000;margin-top:6px">Such eine Aktie, die du kennst, und lies die drei Sätze oben auf der Seite. Dann tippe auf das Herz, um sie dir zu merken.</div>
<table cellpadding="0" cellspacing="0" style="margin-top:16px"><tr><td style="background:#000;border-radius:999px"><a href="https://www.visionuniverse.de/" style="display:inline-block;padding:14px 26px;font-family:Inter,Arial,Helvetica,sans-serif;font-size:15px;font-weight:800;color:#c8f531;text-decoration:none">Aktie suchen</a></td></tr></table></td></tr></table></td></tr>
<tr><td style="background:#f4f4f4;padding:24px 32px;font-family:Inter,Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#6e6e6e">${HINWEIS}<br><br>Du erhältst diese Mail, weil du dich bei Vision Universe angemeldet hast. <a href="{{ABMELDEN}}" style="color:#6e6e6e">Abmelden</a> · {{IMPRESSUM}}</td></tr>
</table></td></tr></table></body></html>`;
fs.writeFileSync(path.join(HERE, "mail-was-vision-universe-kann.html"), mail);

const browser = await chromium.launch();
const tmp = path.join(HERE, ".tmp.html"); fs.writeFileSync(tmp, html);
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
await page.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
await page.evaluate(() => document.fonts.ready);
if (await page.evaluate(() => [...document.images].some((i) => !i.naturalWidth))) throw new Error("Bild fehlt");
const over = await page.evaluate(() => [...document.querySelectorAll("section.f")].map((s, i) => [i + 1, s.scrollHeight - s.clientHeight, s.scrollWidth - s.clientWidth]).filter((x) => x[1] > 0 || x[2] > 0));
if (over.length) console.warn("ÜBERLAUF", JSON.stringify(over));
fs.mkdirSync(path.join(HERE, "folien"), { recursive: true });
const secs = await page.$$("section.f");
for (let i = 0; i < secs.length; i++) await secs[i].screenshot({ path: path.join(HERE, "folien", `folie-${String(i + 1).padStart(2, "0")}.jpg`), quality: 88 });
await page.pdf({ path: path.join(HERE, "was-vision-universe-kann.pdf"), width: "1920px", height: "1080px", printBackground: true, preferCSSPageSize: true });
const m = await browser.newPage({ viewport: { width: 700, height: 900 } });
fs.writeFileSync(tmp, mail.replace(LOGO_URL, LOGO));
await m.goto(pathToFileURL(tmp).href, { waitUntil: "load" });
await m.screenshot({ path: path.join(HERE, "mail-vorschau.png"), fullPage: true });
await browser.close(); fs.rmSync(tmp, { force: true });
console.log(F.length + " Folien, PDF, Mail");
