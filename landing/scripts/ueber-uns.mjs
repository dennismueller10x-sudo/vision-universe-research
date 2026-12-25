// www.visionuniverse.de/ueber-uns/ – wer hinter Vision Universe steht, woher die Daten kommen und wie Inhalte entstehen.
//
// Warum (Owner 12.12.2026): Bei Geldthemen achten Google und KI-Suchen darauf, wer schreibt und wie geprüft wird.
// Die Seite zeigt Firma, Datenquellen, Arbeitsweise und Redaktion, bewusst ohne Gesichter und Namen einzelner Personen.
// Artikel, News und Reports verweisen als Autor „Redaktion Vision Universe“ auf #redaktion dieser Seite.
// Der Bau (scripts/build.mjs) hängt die Seite an die Ratgeber-Seiten an (gleicher Rahmen, Sitemap, llms.txt).
import {seite} from './ratgeber.mjs';

const SITE = 'https://www.visionuniverse.de';
export const STAND = '2026-12-12';
// Links wie in assets/legal-notices.json (links). Fest eingetragen: die Landing-CI checkt nur landing/ aus.
const LINKS = {impressum: 'https://konto.visionuniverse.de/rechtliches/impressum', kontakt: 'https://konto.visionuniverse.de/kontakt', methodik: 'https://konto.visionuniverse.de/rechtliches/methodik', quellen: 'https://research.visionuniverse.de/infos/#quellen'};




const VERGLEICH = [
  ['Zahlen aus offiziellen Berichten, mit Datum', 'oft ohne Quelle, Stand unklar', '✓'],
  ['Jeden Tag neu gerechnet, für alle US-Aktien', 'nur auf Nachfrage, Aktie für Aktie', '✓'],
  ['In einfachen Sätzen erklärt', '✓', 'viele Tabellen und Fachbegriffe'],
  ['Nachvollziehbar: gleiche Frage, gleiche Antwort', 'Antwort kann jedes Mal anders ausfallen', 'je nach Werkzeug'],
  ['Chart, Zahlen und große Fonds auf einen Blick', 'nur wenn man gezielt fragt', 'meist verteilt auf viele Werkzeuge'],
  ['Fürs Handy gemacht, ohne Vorwissen', 'ja, aber ohne geprüfte Daten', 'meist für Profis am Rechner'],
];

const FAQ = [
  ['Kann ich nicht einfach ChatGPT fragen?', 'Für allgemeine Fragen schon. Bei Zahlen zu einer Aktie weiß man dort aber oft nicht, woher sie stammen und von wann sie sind. Vision Universe rechnet jeden Tag mit seiner eigenen Analyse-Engine aus offiziellen Berichten und Börsenkursen, und bei jeder Zahl stehen Datum und Quelle.'],
  ['Wer steht hinter Vision Universe?', 'Vision Universe ist ein Produkt der RAM Consulting UG (haftungsbeschränkt). Alle Pflichtangaben stehen im Impressum.'],
  ['Ist Vision Universe eine Anlageberatung?', 'Nein. Vision Universe ist eine Software zur Analyse von Aktien. Die Ergebnisse entstehen automatisch nach beschriebenen Regeln und sind für alle gleich. Sie sind keine Anlageberatung und keine Kauf- oder Verkaufsempfehlung.'],
  ['Woher kommen die Zahlen?', 'Aus offiziellen Geschäftsberichten, Börsenkursen und Pflichtmeldungen. Bei jeder Zahl steht, von wann sie ist und woher sie kommt.'],
  ['Werden Texte automatisch erstellt?', 'Kennzahlen, Ranglisten und Grafiken entstehen automatisch aus den Daten. Ein Teil der News wird automatisch geschrieben und vor der Veröffentlichung gegen die genannten Quellen geprüft. Unter jedem Artikel steht, wie er entstanden ist.'],
  ['Wie kann ich Fehler melden?', 'Über das Kontaktformular. Wir prüfen jeden Hinweis und korrigieren Fehler mit neuem Stand-Datum.'],
];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

const USP = [
  ['reels', 'Jede Firma als Story.', 'Fast jede US-Aktie hat ihr eigenes Reel: in zwei Minuten, was die Firma macht und woher ihr Geld kommt. Mitraten, Quiz lösen, Firmenkarte sammeln.', 'produkte/reels/', ' lime'],
  ['apple', 'Eine Aktie, drei Sätze.', 'Verdient die Firma Geld? Wohin läuft der Kurs? Was machen die Großen? Drei Antworten auf einen Blick statt dreißig Kennzahlen.', 'produkte/discover/', ''],
  ['supertrader', 'Denk wie die bekanntesten Trader.', 'Die Methoden legendärer Trader, jeden Tag automatisch gegen alle US-Aktien geprüft. Du siehst, welche Aktien ihre Bedingungen heute erfüllen, und warum.', 'produkte/supertrader/', ' dk'],
  ['elliott', 'Eine Analyse, die auch mal Nein sagt.', 'Ist der Chart unklar, sagt Vision Universe: keine Aussage. Gezeigt wird nur, was sich belastbar lesen lässt.', 'produkte/elliott/', ' dk'],
  ['ai', 'Frag einfach.', 'Tippe oder sprich deine Frage wie zu einem Freund. Die Antwort kommt aus geprüften Daten, mit Quelle.', 'produkte/atlas/', ''],
  ['reports', 'Dein Aktienreport in einem Satz.', 'Stell deine Liste in einem Satz zusammen. Die App macht daraus einen Report im Magazin-Design, mit Rangliste und Grafiken.', 'produkte/reports/', ' lime'],
];
// Gemeinsame Bausteine für Über uns und die Startseite (scripts/build.mjs ersetzt <!--UU:vergleich--> und <!--UU:usp-->).
export const vergleichHtml = (pre) => `<section class="w uu-vgl" id="unterschied" data-ch aria-labelledby="uu-u-h"><p class="vw-k">Der Unterschied</p><h2 class="vw-h2" id="uu-u-h">Warum nicht einfach <em>eine KI fragen?</em></h2><p class="uu-vgl-s">Eine KI antwortet in Sekunden, aber woher hat sie die Zahl, und von wann ist sie? Profi-Tools haben die Daten, aber man muss sie lesen können. Vision Universe verbindet beides: mit einer eigenen Analyse-Engine, die jeden Tag mit neuen Daten wächst.</p>
<div class="uu-tab" role="table" aria-label="Vergleich"><div class="uu-tr uu-th" role="row"><span role="columnheader"></span><span role="columnheader">KI-Chat</span><span role="columnheader">Profi-Tools für Trader</span><span role="columnheader" class="uu-wir">Vision Universe</span></div>
${VERGLEICH.map(([z, a, b]) => `<div class="uu-tr" role="row"><b role="rowheader">${z}</b><span role="cell">${a}</span><span role="cell">${b}</span><span role="cell" class="uu-wir"><i aria-label="ja">✓</i></span></div>`).join('')}</div><div class="uu-engine"><div><small>1</small><b>Offizielle Quellen</b><span>Geschäftsberichte, Börsenkurse und Pflichtmeldungen, jeden Tag frisch.</span></div><i aria-hidden="true">→</i><div class="uu-engine-k"><small>2</small><b>Eigene Analyse-Engine</b><span>Führt alles zusammen, rechnet jede Aktie neu und wächst mit jedem neuen Bericht.</span></div><i aria-hidden="true">→</i><div><small>3</small><b>KI, die nicht rät</b><span>Vision Universe AI antwortet nur mit diesen geprüften Daten, mit Datum und Quelle.</span></div></div></section>`;
export const uspHtml = (pre) => `<section class="w uu-usp" id="nur-bei-uns" data-ch aria-labelledby="uu-n-h"><p class="vw-k">Was es so noch nicht gab</p><h2 class="vw-h2" id="uu-n-h">Andere zeigen Zahlen. <em>Wir zeigen, was sie bedeuten.</em></h2><div class="uu-usp-g">${USP.map(([bild, t, x, h, cls]) => `<a class="uu-usp-c${cls}" href="${pre}${h}"><span class="uu-usp-t"><b>${t}</b><span>${x}</span><i>Mehr erfahren →</i></span><span class="uu-usp-ph"><img src="${pre}web/img/app/kachel/${bild}.jpg" alt="" loading="lazy" width="360" height="779"></span></a>`).join('')}</div></section>`;

export function ueberUnsSeite({newsHtml}) {
  const pfad = 'ueber-uns/index.html', pre = '../', url = `${SITE}/ueber-uns/`;
  const ic = (d) => `<svg viewBox="0 0 24 24">${d}</svg>`;
  const SCHRITTE = [
    [ic('<path d="M4 4h11l5 5v11H4z"/><path d="M15 4v5h5M8 13h8M8 17h5"/>'), 'Offizielle Zahlen', 'Geschäftsberichte, Börsenkurse und Pflichtmeldungen. Keine Gerüchte, keine Meinungen.'],
    [ic('<rect x="4" y="3" width="16" height="18" rx="3"/><path d="M8 7h8M8 11h2M12 11h2M16 11h0M8 15h2M12 15h2M8 18h8"/>'), 'Eigene Analyse-Engine', 'Rechnet jeden Tag automatisch alles neu und wird laufend weiterentwickelt. Für alle gleich, ohne Bauchgefühl.'],
    [ic('<path d="M4 6h16M4 12h10M4 18h7"/><path d="M17 15l2 2 3-4"/>'), 'Ein Satz dazu', 'Zu jeder Zahl ein Satz, der sagt, was sie bedeutet. Ohne Fachchinesisch, ohne Vorwissen.'],
    [ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>'), 'Mit Datum und Quelle', 'Bei jeder Zahl steht, von wann sie ist und woher sie kommt. Angaben Dritter sind gekennzeichnet.'],
  ];
  const FORMATE = [
    ['News', 'Zweimal am Tag', 'Quartalszahlen, Übernahmen und große Kursbewegungen, eingeordnet mit unseren Daten. Jede Meldung mit mindestens drei Quellen.', 'news/', 'news'],
    ['Ratgeber', 'Grundlagen', 'Aktien, ETFs, Kennzahlen und Altersvorsorge, mit Grafiken aus echten Zahlen echter Firmen.', 'ratgeber/', 'ratgeber'],
    ['Aktienreport', 'Eine Firma im Detail', 'Geschäft, zehn Jahre Zahlen und Bewertung, zum Durchscrollen. Zum Beispiel die Magnificent 7.', 'report/', 'report-magnificent-7'],
    ['Aktienmagazin', 'Das Heft zur Börse', 'Was an der Börse los war, auf 30 Seiten zum Durchblättern.', 'magazin/', 'magazin'],
  ];
  const body = `<section class="fh ps-hero" id="start" data-ch><div class="w fh-g"><div class="fh-copy"><p class="ps-crumb"><a href="${pre}">Startseite</a><span aria-hidden="true">/</span>Über uns</p><span class="ps-tag">Über Vision Universe</span><h1 id="ps-h">Börse ist kein <mark>Geheimwissen.</mark></h1><p class="fh-sub">Die Zahlen hinter jeder Aktie sind öffentlich. Nur liest sie kaum jemand. Vision Universe macht daraus einfache Sätze, damit jeder versteht, was in einer Aktie steckt.</p><div class="uu-ctas"><a class="fh-btn" href="${pre}#newsletter">Zum Start benachrichtigen <i aria-hidden="true">→</i></a><a class="uu-link" href="${pre}app/">Die App ansehen</a></div></div><div class="fh-phone"><div class="fh-wrap"><div class="fh-ph"><img src="${pre}web/img/app/apple.jpg" alt="Die Aktie Apple in der App"></div></div></div></div></section>
<section class="w ps-how" id="antrieb" data-ch aria-labelledby="uu-a-h"><p class="vw-k">Warum es uns gibt</p><div class="ps-how-g"><div class="ps-how-t"><h2 class="vw-h2" id="uu-a-h">Hunderte Seiten Bericht. Eine Frage: Verdient die Firma Geld?</h2></div><div class="ps-how-v step play"><div class="uu-vs"><div class="uu-vs-a"><small>Geschäftsbericht</small><b>Hunderte Seiten</b><span>Tabellen, Fußnoten, Fachbegriffe, auf Englisch.</span></div><i aria-hidden="true">→</i><div class="uu-vs-b"><small>Vision Universe</small><b>Ein Satz</b><span>Was die Zahl bedeutet, mit Datum und Quelle.</span></div></div></div></div></section>
${vergleichHtml(pre)}
${uspHtml(pre)}
<section class="w uu-vision" id="vision" data-ch aria-labelledby="uu-v-h"><p class="vw-k">Unsere Vision</p><h2 class="vw-h2" id="uu-v-h">Den Aktienmarkt verständlich machen. <em>Für jeden.</em></h2><p class="uu-vision-t">Wer eine Aktie kauft, soll wissen, was er kauft. Nicht nur Profis, sondern jeder mit einem Handy und fünf Minuten Zeit. Dafür bauen wir Vision Universe: eine App, die Börse so erklärt, dass man sie versteht. Und die Spaß macht, sodass man gern wiederkommt.</p></section>
<section class="vw-facts w" id="werte" data-ch aria-labelledby="uu-w-h"><p class="vw-k">Wofür wir stehen</p><h2 class="vw-h2" id="uu-w-h">Verstehen statt <em>verkaufen.</em></h2><div class="vw-fgrid">
<div class="vw-fact"><i aria-hidden="true">1</i><b>Einfach erklärt.</b><p>Zu jeder Zahl ein Satz, der sagt, was sie bedeutet. Kein Vorwissen nötig.</p></div>
<div class="vw-fact"><i aria-hidden="true">2</i><b>Aus offiziellen Quellen.</b><p>Geschäftsberichte, Pflichtmeldungen großer Fonds und Börsenkurse. Bei jeder Zahl steht, von wann sie ist.</p></div>
<div class="vw-fact"><i aria-hidden="true">3</i><b>Unabhängig.</b><p>Keine Provisionen, keine Finanzprodukte. Wir verdienen nicht an deinen Käufen.</p></div>
<div class="vw-fact"><i aria-hidden="true">4</i><b>Für alle gleich.</b><p>Keine Anlageberatung. Wir zeigen, was die Zahlen sagen. Die Entscheidung triffst du.</p></div></div></section>
<section class="st" id="so-arbeiten-wir" data-ch aria-labelledby="uu-s-h"><div class="w"><p class="vw-k">So arbeiten wir</p><h2 class="vw-h2" id="uu-s-h">Von der Rohzahl zum <em>Satz.</em></h2><div class="st-band"><div class="st-line" aria-hidden="true"><i></i></div><ol class="st-g uu-st">${SCHRITTE.map(([svg, t, x], n) => `<li><span class="st-ic" aria-hidden="true">${svg}</span><span class="st-k">Schritt ${n + 1}</span><b>${t}</b><p>${x}</p></li>`).join('')}</ol></div></div></section>
<section class="w ps-app uu-spiel" id="spielerisch" data-ch aria-labelledby="uu-p-h"><div class="ps-app-g"><div><p class="vw-k">Lernen, das Spaß macht</p><h2 class="vw-h2" id="uu-p-h">Börse zum <em>Durchwischen.</em></h2><p class="ps-app-t">Verstehen muss nicht trocken sein. In Vision Universe wischst du dich durch Firmen wie durch Stories und rätst mit, bevor du die Zahl siehst.</p><ul class="uu-spiel-l"><li><b>Reels</b><span>Jede Firma in zwei Minuten: was sie macht, woher das Geld kommt, wo sie stark ist.</span></li><li><b>Discover</b><span>Wisch dich durch Themenwelten und Reihen wie „Höchste Margen“, Aktie für Aktie.</span></li><li><b>Erst raten, dann wissen</b><span>Schätz die Zahl, bevor du sie siehst. So bleibt sie hängen.</span></li></ul></div><div class="fh-ph"><img src="${pre}web/img/app/reels.jpg" alt="Reels in der App" loading="lazy"></div></div></section>
<section class="pubs w uu-red" id="redaktion" data-ch aria-labelledby="uu-r-h"><p class="vw-k">Redaktion Vision Universe</p><h2 class="vw-h2" id="uu-r-h">Jeden Tag etwas <em>Neues.</em></h2><p class="pubs-s">Unsere Redaktion arbeitet wie die App: belegte Zahlen, einfache Sätze, keine Empfehlungen. Unter jedem Artikel stehen die Quellen und wie er entstanden ist.</p>
<div class="pubs-g">${FORMATE.map(([t, k, x, h, bild], n) => `<a class="pub${n % 3 ? '' : ' dk'}" href="${pre}${h}"><span class="pub-c"><img src="${pre}assets/share/${bild}.jpg" alt="" loading="lazy" width="1200" height="630"></span><span class="pub-t"><small>${k}</small><b>${t}</b><em>${x}</em><i>Ansehen →</i></span></a>`).join('')}</div></section>
<section class="w ps-app uu-firma" id="dabei" data-ch aria-labelledby="uu-f-h"><div class="ps-app-g"><div><p class="vw-k">Bald im App Store und bei Google Play</p><h2 class="vw-h2" id="uu-f-h">Sei beim Start <em>dabei.</em></h2><p class="ps-app-t">Trag dich ein und wir sagen dir Bescheid, sobald die App da ist. Zum Start kostenlos.</p><div class="uu-ctas"><a class="fh-btn" href="${pre}#newsletter">Zum Start benachrichtigen <i aria-hidden="true">→</i></a></div></div><div class="fh-ph"><img src="${pre}web/img/app/discover.jpg" alt="Discover in der App" loading="lazy"></div></div></section>
<section class="w uu-faq" id="fragen" data-ch aria-labelledby="uu-q-h"><p class="vw-k">Fragen</p><h2 class="vw-h2" id="uu-q-h">Fragen und <em>Antworten.</em></h2><div class="rg-faq">${FAQ.map(([f, a]) => `<details><summary>${esc(f)}<i aria-hidden="true">+</i></summary><p>${esc(a)}</p></details>`).join('')}</div><p class="uu-hinweis">Allgemeine Information, keine Anlage-, Steuer- oder Rechtsberatung. Vision Universe erklärt und vergleicht, empfiehlt aber keine Wertpapiere.</p></section>`;
  const ld = [
    {'@type': 'AboutPage', '@id': url, url, name: 'Über Vision Universe', description: BESCHREIBUNG, inLanguage: 'de-DE', dateModified: STAND, about: {'@id': `${SITE}/#organisation`}, publisher: {'@id': `${SITE}/#organisation`}},
    {'@type': 'Organization', '@id': `${SITE}/ueber-uns/#redaktion`, name: 'Redaktion Vision Universe', url: `${SITE}/ueber-uns/#redaktion`, parentOrganization: {'@id': `${SITE}/#organisation`}},
    {'@type': 'FAQPage', '@id': url + '#fragen', mainEntity: FAQ.map(([f, a]) => ({'@type': 'Question', name: f, acceptedAnswer: {'@type': 'Answer', text: a}}))},
    {'@type': 'BreadcrumbList', itemListElement: [{'@type': 'ListItem', position: 1, name: 'Vision Universe', item: `${SITE}/`}, {'@type': 'ListItem', position: 2, name: 'Über uns', item: url}]},
  ];
  return {pfad, stand: STAND, html: seite({pfad, titel: 'Über uns: Wer hinter Vision Universe steht', beschreibung: BESCHREIBUNG, ld, body, newsHtml, aktiv: 'ueber-uns'}).replace('<main id="inhalt" class="rg">', '<main id="inhalt" class="uu">')};
}
const BESCHREIBUNG = 'Über Vision Universe: Wir machen den Aktienmarkt für jeden verständlich. Einfach erklärt, spielerisch und unabhängig, ohne Empfehlungen.';

export const autor = {'@type': 'Organization', '@id': `${SITE}/ueber-uns/#redaktion`, name: 'Redaktion Vision Universe', url: `${SITE}/ueber-uns/#redaktion`};
