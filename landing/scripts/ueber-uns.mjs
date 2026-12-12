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

const QUELLEN = [
  ['Geschäftszahlen und Pflichtmeldungen', 'U.S. Securities and Exchange Commission (SEC EDGAR): Jahres- und Quartalsberichte, Fondsmeldungen 13F, Fondsbestände N-PORT. Gemeinfrei.'],
  ['Kurse USA', 'Tiingo, Inc.: Tagesschlusskurse, Splits und Dividenden.'],
  ['Kurse Europa', 'Marketstack (apilayer): Tagesschlusskurse europäischer Börsen.'],
  ['Fonds in Europa', 'Europäische Wertpapier- und Marktaufsichtsbehörde (ESMA) und GLEIF-Register.'],
  ['Wirtschaft und Währungen', 'Federal Reserve Bank of St. Louis (FRED), Europäische Zentralbank, Deutsche Bundesbank, U.S. Energy Information Administration.'],
  ['Angaben Dritter', 'Analysten-Konsens und Kursziele über Finnhub und Financial Modeling Prep, unverändert mit Datum und als Angabe Dritter gekennzeichnet.'],
];

const GRUNDSAETZE = [
  ['Feste Regeln, für alle gleich', 'Jede Kennzahl, jede Rangliste und jede Einstufung entsteht automatisch nach einer beschriebenen Regel. Niemand sucht Aktien von Hand aus.'],
  ['Erklären statt empfehlen', 'Vision Universe ist eine Analyse-Software. Wir sagen nicht, was du kaufen oder verkaufen sollst, und berücksichtigen keine persönliche Situation.'],
  ['Jede Zahl mit Datum und Quelle', 'Zu jeder Zahl steht, woher sie kommt und welchen Stand sie hat. Angaben Dritter, etwa Kursziele von Analysten, sind als solche gekennzeichnet.'],
  ['Einfache Sätze', 'Wir schreiben so, dass man es ohne Vorwissen versteht. Fachbegriffe erklären wir beim ersten Auftreten.'],
];

const REDAKTION = [
  ['News', 'Zweimal täglich ein Thema von der Börse: Quartalszahlen, Übernahmen, große Kursbewegungen. Jede Meldung stützt sich auf mindestens drei Quellen mit Adresse, Unternehmensmitteilungen und SEC-Meldungen zuerst.', '/news/'],
  ['Ratgeber', 'Grundlagen zu Aktien, ETFs, Kennzahlen und Altersvorsorge, mit Grafiken aus echten Daten. Gesetzliche Regeln, etwa zum Altersvorsorgedepot, belegen wir mit dem Gesetzestext oder amtlichen Angaben.', '/ratgeber/'],
  ['Aktienreports und Magazin', 'Ausführliche Reports zu einzelnen Firmen und jede Woche das Aktienmagazin. Zahlen aus den Geschäftsberichten, Einordnung in einfachen Sätzen.', '/report/'],
  ['Marktbriefing', 'Der Börsentag als kurze Geschichte: was sich bewegt hat und warum, aus Kursdaten, Notenbanken und Nachrichtenagenturen.', '/marktbriefing/'],
];

const FAQ = [
  ['Wer steht hinter Vision Universe?', 'Vision Universe wird von der RAM Consulting UG (haftungsbeschränkt) mit Sitz in Weinsberg (Baden-Württemberg) entwickelt und betrieben. Die vollständigen Angaben stehen im Impressum.'],
  ['Ist Vision Universe eine Anlageberatung?', 'Nein. Vision Universe ist eine Software zur Analyse von Aktien. Die Ergebnisse entstehen automatisch nach beschriebenen Regeln und sind für alle gleich. Sie sind keine Anlageberatung und keine Kauf- oder Verkaufsempfehlung.'],
  ['Woher kommen die Zahlen?', 'Geschäftszahlen stammen aus den Pflichtberichten an die US-Börsenaufsicht SEC, Kurse von Tiingo und Marketstack, Wirtschaftsdaten von Notenbanken und Behörden. Die vollständige Liste steht unter Datenquellen und Methodik.'],
  ['Werden Texte automatisch erstellt?', 'Kennzahlen, Ranglisten und Grafiken entstehen automatisch aus den Daten. Ein Teil der News wird automatisch geschrieben und vor der Veröffentlichung gegen die genannten Quellen geprüft. Unter jedem Artikel steht, wie er entstanden ist.'],
  ['Wie kann ich Fehler melden?', 'Über das Kontaktformular. Wir prüfen jeden Hinweis und korrigieren Fehler mit neuem Stand-Datum.'],
];

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'})[c]);

export function ueberUnsSeite({newsHtml}) {
  const pfad = 'ueber-uns/index.html', pre = '../', url = `${SITE}/ueber-uns/`;
  const toc = [['was', 'Was Vision Universe ist'], ['grundsaetze', 'Wie wir arbeiten'], ['daten', 'Woher die Daten kommen'], ['redaktion', 'Redaktion'], ['firma', 'Die Firma'], ['fragen', 'Häufige Fragen']];
  const liste = (l) => `<div class="rg-grid">${l.map(([t, x, h]) => `<div class="rg-card"><b>${esc(t)}</b><span class="rg-card-t">${esc(x)}</span>${h ? `<a class="rg-more" href="${h}">${esc(t)} ansehen <span aria-hidden="true">→</span></a>` : ''}</div>`).join('')}</div>`;
  const body = `<article class="rg-art">
<section class="fh ps-hero rg-art-hero"><div class="w fh-g"><div class="fh-copy"><nav class="rg-crumb" aria-label="Brotkrumen"><a href="${pre}">Startseite</a><span aria-hidden="true">/</span><span aria-current="page">Über uns</span></nav>
<span class="rg-tag">Über Vision Universe</span>
<h1>Wir machen Aktien <mark>verständlich.</mark></h1>
<p class="fh-sub">Vision Universe ist eine Analyse-Software für Aktien, ETFs und Altersvorsorge. Wir übersetzen Geschäftsberichte, Kurse und Fondsmeldungen in einfache Sätze, nach festen Regeln und mit Quelle.</p>
<p class="rg-meta"><span class="rg-av" aria-hidden="true">VU</span>Vision Universe · Stand ${STAND.split('-').reverse().join('.')}</p></div></div></section>
<div class="rg-body w"><div class="rg-text">
<aside class="rg-kurz"><span>Kurz gesagt</span><p>Vision Universe rechnet jeden Abend über 5.600 US-Aktien nach festen Regeln durch: Geschäftszahlen aus den Pflichtberichten an die SEC, Kurse, Charttechnik und was große Fonds melden. Daraus entstehen die App, die News, der Ratgeber und die Aktienreports. Wir erklären, wir empfehlen nicht.</p></aside>
<nav class="rg-toc" aria-label="Inhalt"><span>Inhalt</span><ol>${toc.map(([i, t]) => `<li><a href="#${i}">${t}</a></li>`).join('')}</ol></nav>
<section class="rg-sec" id="was"><h2>Was Vision Universe ist</h2><p>Die meisten Anleger haben weder Zeit noch Lust, Geschäftsberichte zu lesen. Genau dort setzt Vision Universe an: Zu jeder Aktie zeigt die App, ob die Firma Geld verdient, wie sich Umsatz und Gewinn über die Jahre entwickelt haben, wo der Kurs im Trend steht und welche großen Fonds kaufen oder verkaufen. Jede Zahl steht mit einem Satz da, der sie erklärt.</p>
<p>Die App gibt es bald für iPhone, Android und im Browser. Auf dieser Website stehen frei lesbar die <a href="${pre}news/">News</a>, der <a href="${pre}ratgeber/">Ratgeber</a>, die <a href="${pre}report/">Aktienreports</a> und das <a href="${pre}marktbriefing/">Marktbriefing</a>.</p></section>
<section class="rg-sec" id="grundsaetze"><h2>Wie wir arbeiten</h2>${liste(GRUNDSAETZE)}</section>
<section class="rg-sec" id="daten"><h2>Woher die Daten kommen</h2><p>Wir nutzen vor allem amtliche Pflichtmeldungen und lizenzierte Kursdaten. Wo wir Angaben Dritter zeigen, steht das dabei.</p>
<div class="rg-tab"><table><thead><tr><th>Bereich</th><th>Quelle</th></tr></thead><tbody>${QUELLEN.map(([b, q]) => `<tr><td>${esc(b)}</td><td>${esc(q)}</td></tr>`).join('')}</tbody></table></div>
<p>Die vollständige Liste mit allen Quellen je Produkt steht unter <a href="${LINKS.quellen}">Datenquellen und Methodik</a>, die Regeln je Methode unter <a href="${LINKS.methodik}">Methodik, Quellen und Interessen</a>.</p></section>
<section class="rg-sec" id="redaktion"><h2>Redaktion</h2><p>Die Redaktion Vision Universe schreibt News, Ratgeber, Reports und das Marktbriefing. Alle Inhalte folgen denselben Grundsätzen: belegte Zahlen, einfache Sätze, keine Empfehlungen. Unter jedem Artikel stehen die Quellen und wie er entstanden ist.</p>${liste(REDAKTION)}</section>
<section class="rg-sec" id="firma"><h2>Die Firma</h2><p>Vision Universe ist ein Produkt der <b>RAM Consulting UG (haftungsbeschränkt)</b>, Bahnhofplatz 15, 74189 Weinsberg. Alle Pflichtangaben stehen im <a href="${LINKS.impressum}">Impressum</a>; für Fragen und Hinweise gibt es das <a href="${LINKS.kontakt}">Kontaktformular</a>.</p></section>
<section class="rg-sec" id="fragen"><h2>Häufige Fragen</h2><div class="rg-faq">${FAQ.map(([f, a]) => `<details><summary>${esc(f)}<i aria-hidden="true">+</i></summary><p>${esc(a)}</p></details>`).join('')}</div></section>
<section class="rg-quellen"><p>Allgemeine Information, keine Anlage-, Steuer- oder Rechtsberatung. Vision Universe erklärt und vergleicht, empfiehlt aber keine Wertpapiere.</p></section>
</div><aside class="rg-side"><div class="rg-side-in"><span class="rg-gk">Auf dieser Seite</span><ol>${toc.map(([i, t]) => `<li><a href="#${i}">${t}</a></li>`).join('')}</ol><div class="rg-side-app"><b>Zum Start der App</b><p>Wir sagen Bescheid, sobald die App da ist.</p><a class="rg-btn lime" href="${pre}#newsletter">Benachrichtigen <span aria-hidden="true">→</span></a></div></div></aside></div>
</article>`;
  const ld = [
    {'@type': 'AboutPage', '@id': url, url, name: 'Über Vision Universe', description: BESCHREIBUNG, inLanguage: 'de-DE', dateModified: STAND, about: {'@id': `${SITE}/#organisation`}, publisher: {'@id': `${SITE}/#organisation`}},
    {'@type': 'Organization', '@id': `${SITE}/ueber-uns/#redaktion`, name: 'Redaktion Vision Universe', url: `${SITE}/ueber-uns/#redaktion`, parentOrganization: {'@id': `${SITE}/#organisation`}},
    {'@type': 'FAQPage', '@id': url + '#fragen', mainEntity: FAQ.map(([f, a]) => ({'@type': 'Question', name: f, acceptedAnswer: {'@type': 'Answer', text: a}}))},
    {'@type': 'BreadcrumbList', itemListElement: [{'@type': 'ListItem', position: 1, name: 'Vision Universe', item: `${SITE}/`}, {'@type': 'ListItem', position: 2, name: 'Über uns', item: url}]},
  ];
  return {pfad, stand: STAND, html: seite({pfad, titel: 'Über uns: Wer hinter Vision Universe steht', beschreibung: BESCHREIBUNG, ld, body, newsHtml, aktiv: 'ueber-uns'})};
}
const BESCHREIBUNG = 'Über Vision Universe: wer hinter der Aktien-App steht, woher die Daten kommen, wie die Redaktion arbeitet und warum wir keine Empfehlungen geben.';

export const autor = {'@type': 'Organization', '@id': `${SITE}/ueber-uns/#redaktion`, name: 'Redaktion Vision Universe', url: `${SITE}/ueber-uns/#redaktion`};
