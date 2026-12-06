# Marketingpaket Dezember 2026

Stand 06.12.2026. Arbeitsunterlage für den Owner, nichts davon ist veröffentlicht.

| Teil | Ort |
|---|---|
| Strategie, Botschaften, Redaktionsplan | diese Datei, Teil A |
| Was auf Website und in der App fehlt | diese Datei, Teil B |
| 21 Instagram-Bilder (3 Karussells, 6 Einzelposts), 1080×1350 | `posts/instagram/` |
| 6 LinkedIn-Bilder, 1200×1200 | `posts/linkedin/` |
| 1 Bild mit Renditezahlen, erst nach Owner-Freigabe | `posts/freigabe-noetig/` |
| Captions zu allen Posts | [TEXTE.md](TEXTE.md) |
| Präsentation „Was Vision Universe kann“, 10 Folien | `praesentation/was-vision-universe-kann.pdf` |
| Mail-Vorlage und Vorschau | `praesentation/mail-was-vision-universe-kann.html`, `mail-vorschau.png` |
| Neu bauen | `node build.mjs` und `node praesentation/build.mjs` |

Design: Vorlage des Marktbriefing-Karussells (`products/news/briefing/social.js`) und der Redesign-Präsentation
(`docs/design/redesign-2027`). Schwarz, Weiß, Lime `#c8f531`, Inter 900, kein Rot, kein Kleingedrucktes auf den Slides.
Die App-Bildschirme sind echte Aufnahmen aus `insights/img/app/`.

---

# Teil A · Strategie

## 1. Was wir aus den Produkten ziehen können

| Produkt | Was sich belegen lässt | Was sich nicht sagen lässt |
|---|---|---|
| **Quant** | Sieben Faktoren, fünf Stufen (Grenzen 25/45/75/90), Rang im Vergleich aller bewerteten Aktien. Modellpflege mit festen Prüfterminen (2× im Jahr, höchstens 5 Punkte je Faktor, zwei Prüfungen in Folge). | „Der Score findet die besten Aktien“ oder „schlägt den Markt“. Die eigene Forschung (Backtest 2.0, Stufe 16) sagt: Die Trefferquote für spätere Top-Aktien liegt bei Zufall. |
| **Supertrader** | 13 Methoden berühmter Trader als feste Regeln, täglich geprüft, drei Stufen (Muster erkannt, Regel erfüllt, Plan fertig), Quelle je Regel. | Jede Rendite. Keine Methode ist zertifiziert; in den internen Rückrechnungen liegt keine Methode gesichert über dem S&P 500. |
| **Technical** | 78 Indikatoren, 58 Kerzenmuster, 24 Formationen; Ergebnis in Worten; Academy mit 32 Lektionen und Glossar. | Prognosen aus Mustern. |
| **Discover** | 54 Themen, täglich neu sortiert, Aktie des Tages. | „Top-Pick“, „Geheimtipp“. |
| **Screener** | 171 Felder in 11 Gruppen, Bedienung als Lückensatz. | „Findet unterbewertete Aktien“. |
| **Insights, Magazin, Aktienreport** | Zwei Artikel am Tag, frei lesbar; Wochenheft; Report mit 20 Seiten, Bulle und Bär nebeneinander, kein Kursziel. | Kursziele, Empfehlungen. |
| **Daten** | SEC EDGAR, Tiingo, FRED, EZB, ESMA, GLEIF; Aktualisierung an jedem Handelstag; rund 5.800 US-Titel im Produkt (Abnahme 06.12.2026: 5.786). | Feste Mengen im Hook („6.000+“ ist veraltet). In Posts keine Stückzahl der Aktien nennen. |

**Die wichtigste Erkenntnis für das Marketing:** Die Forschung zeigt, dass der Quant-Score Aktien ordnet und Schwächen
sichtbar macht, aber keine Gewinner vorhersagt. Das ist kein Nachteil, sondern die Positionierung. Fast alle
Wettbewerber verkaufen Tipps. Vision Universe verkauft Verständnis und sagt offen, was die eigenen Zahlen nicht können.

## 2. Positionierung

**Ein Satz:** Vision Universe ist die Analyse-Software, die jede Aktie aus mehreren Blickwinkeln zeigt und jede Zahl in
klaren Worten erklärt.

**Drei Säulen, auf die jede Botschaft einzahlt:**

1. **Eine Aktie, jede Perspektive.** Geschäft, Chart, Quant, Supertrader, Fonds auf einer Seite.
2. **Klare Worte.** Jede Perspektive endet mit einem Urteil in einem Wort (Sehr stark, Gemischt, Abwärtstrend) und einer Erklärung.
3. **Regeln statt Tipps.** Veröffentlichte Methodik, Quellen offen, für alle dasselbe Ergebnis, keine Kursziele.

**Abgrenzung:** nicht „die besseren Signale“, sondern „du verstehst, was du dir ansiehst“.

## 3. Zielgruppen und was sie hören müssen

| Gruppe | Ausgangslage | Botschaft | Einstieg | Kanal |
|---|---|---|---|---|
| Einsteiger (Sparplan, erste Einzelaktie) | Kennzahlen überfordern | „Für jede Zahl eine Erklärung.“ | Aktienseite, Vorsorge, Insights | Instagram, Reels |
| Fortgeschrittene Selbstentscheider | Nutzen drei bis fünf Werkzeuge nebeneinander | „Eine Aktie, jede Perspektive.“ | Screener, Quant, Technical | Instagram-Karussells, Newsletter |
| Regelbasierte Trader | Kennen Minervini, Darvas, Turtles | „13 Methoden als feste Regeln, täglich geprüft.“ | Supertrader | Instagram, LinkedIn |
| Fachpublikum, Multiplikatoren, Partner | Skeptisch gegenüber Finanz-Apps | „Methodik offen, Modellpflege nach Regel, keine Performance-Versprechen.“ | Methodik, Modellpflege | LinkedIn, Präsentation per Mail |

## 4. Kanäle und Rollen

| Kanal | Rolle | Takt | Formate |
|---|---|---|---|
| Instagram `@app.visionuniverse` | Reichweite und Produktverständnis | 4 bis 5 Beiträge je Woche | Reels (bestehender Ablauf), **neu:** 1 Erklär-Karussell und 1 Produkt-Einzelpost je Woche |
| LinkedIn | Vertrauen, Methodik, Partner | 2 Beiträge je Woche | Bildpost mit längerem Text; Präsentation als Dokument-Post |
| Newsletter (Brevo) | Aktivierung nach der Anmeldung | Willkommensfolge mit 4 Mails, danach wöchentlich | siehe Abschnitt 6 |
| Insights (öffentlich) | Suchmaschinen und Einstieg ohne Konto | 2 Artikel je Tag (läuft) | am Ende jedes Artikels ein fester Erklärblock zum Produkt |
| Präsentation per Mail | Partner, Presse, Multiplikatoren, Firmenkunden | nach Bedarf | PDF, 10 Folien |

## 5. Inhaltsreihen (Social)

| Reihe | Zweck | Beispiel aus diesem Paket |
|---|---|---|
| **So liest du …** | eine Zahl oder ein Urteil erklären | `ig-b-quant-score-lesen` |
| **Eine Welt in 30 Sekunden** | ein Produkt, ein Nutzen | `ig-d` bis `ig-h` |
| **Was ist eigentlich …** | Begriff aus dem Glossar (200-Tage-Linie, Free Cashflow, 13F) | aus `core/search-terms.json`, 193 Begriffe |
| **Haltung** | Abgrenzung von Tipp-Kanälen | `ig-i-haltung`, `li-1` |
| **Werkstatt** (LinkedIn) | wie die Software entsteht: Datenquellen, Modellpflege, Forschung | `li-3`, `li-4` |
| **Tagesaktuell** | Marktbriefing, Insights-Artikel (läuft) | bestehende Vorlagen |

**Vier-Wochen-Plan für den Start:**

| Woche | Instagram | LinkedIn |
|---|---|---|
| 1 | Karussell A „Was ist Vision Universe?“ · Einzelpost Haltung | li-1 Analyse-Software · li-2 Eine Aktie, jede Perspektive |
| 2 | Karussell B „Quant-Score lesen“ · Einzelpost Discover | li-4 Modellpflege · li-3 Datenquellen |
| 3 | Karussell C „Supertrader erklärt“ · Einzelpost Screener | li-5 Supertrader · Präsentation als Dokument |
| 4 | Einzelposts Technical, Insights, Aktienreport | li-6 Alle Welten · nach Freigabe: li-f1 Rückrechnung |

Reels laufen daneben wie bisher. Jede Veröffentlichung geht weiter durch das Approval Center.

## 6. Mail: Präsentationskonzepte

**a) Präsentation „Was Vision Universe kann“** (PDF, 10 Folien): Problem, Lösung, Welten, Quant, Supertrader,
Werkzeuge, Lesen, Vertrauen, Start. Für Partner, Presse und Interessenten. Anschreiben in [TEXTE.md](TEXTE.md).

**b) Willkommensfolge nach der Anmeldung** (vier Mails, Vorlage für Mail 1 liegt als HTML bei):

| Mail | Zeitpunkt | Betreff | Inhalt | Ziel |
|---|---|---|---|---|
| 1 | sofort | Was Vision Universe kann | fünf Blickwinkel, Stufen lesen, erster Schritt | erste Aktie ansehen und merken |
| 2 | Tag 2 | So liest du den Quant-Score | sieben Faktoren, fünf Stufen, was er nicht kann | Quant öffnen |
| 3 | Tag 5 | 13 Trader, 13 Regeln | Trichter, Methoden, „Forschung, nicht zertifiziert“ | Supertrader öffnen |
| 4 | Tag 9 | Dein Wochenrhythmus | Insights am Morgen, Watchlist, Magazin | Gewohnheit |

**c) Monatsbrief „Neu in Vision Universe“:** drei Neuerungen, je ein Bild und ein Satz, plus ein Begriff des Monats.

Der Newsletter ist im Konto-Worker noch aus (`VU_NEWSLETTER = "false"`). Die Folge kann erst laufen, wenn er
eingeschaltet ist.

## 7. Leitplanken

- Wortwahl nach `docs/legal/WORTWAHL.md`: beschreiben, nicht auffordern; kein „für dich“; keine Kursziele; „erfüllt die Regel“ statt „Signal“.
- **Renditen und Performance nur mit Owner-Freigabe.** Das betrifft alle Stufenrenditen, Trefferquoten und Backtests. Für die Stufen-Aussage aus Backtest 2.0 liegt ein fertiges Bild mit allen Pflichtangaben in `posts/freigabe-noetig/`. Der Text entspricht der im Protokoll vorgemerkten Fassung.
- Einzelaktien in Posts nur als Bildschirmaufnahme des Produkts, nie als Aussage über die Aktie.
- Keine Stückzahlen, die veralten, in Hooks.
- Immer der Hinweis „App bald verfügbar“, solange die App nicht in den Stores ist.
- Caption jedes Beitrags endet mit dem redaktionellen Hinweis (steht in TEXTE.md).

## 8. Messen

| Ziel | Kennzahl | Quelle |
|---|---|---|
| Verständnis | Speicherungen und Weiterleitungen je Karussell | Meta |
| Interesse | Klicks auf den Profil-Link, Aufrufe der Produktseiten auf www | Web-Statistik |
| Aktivierung | Anmeldungen; Anteil mit erster gemerkter Aktie nach 7 Tagen | Konto |
| Vertrauen | LinkedIn-Aufrufe der Präsentation, Antworten auf Mails | LinkedIn, Brevo |

---

# Teil B · Was auf Website und in der App fehlt

Grundlage ist der Code im Repository. Den Live-Stand der Server habe ich nicht geprüft.

## Vor allem anderen

1. **Die Research-Seite liegt laut Code hinter einem Passwort.** `pages-release.yml` legt die Sperre vor jede Seite außer `/insights/`. Jede Kampagne muss deshalb auf `www.visionuniverse.de` oder auf einen Insights-Artikel zeigen, bis die Sperre fällt. In allen Bildern steht deshalb `visionuniverse.de`.
2. **Die App ist eine private Testversion, die Marketing-Seite verspricht aber „Kostenlos im App Store oder bei Google Play“** (`landing/index.html`). Bis zur Veröffentlichung sollte dort „App bald verfügbar“ stehen.
3. **Free und Pro widersprechen sich.** Die Preisseite sagt, beide Tarife seien gleich. In Quant, Technical und der Watchlist stehen trotzdem PRO-Marken. Entweder die Marken entfernen oder auf der Preisseite sagen, was Pro bringt.

## Website

| Nr. | Lücke | Vorschlag |
|---|---|---|
| W1 | Auf Quant, Discover, Supertrader und Screener ist die erklärende Überschrift ausgeblendet. Der erste Bildschirm zeigt Daten ohne Einordnung. | Über jeder Welt eine sichtbare Zeile: was sie ist, in einem Satz, mit Link „So funktioniert es“. Die Texte gibt es schon (z. B. „13 Methoden berühmter Trader als feste Regeln … Ohne echtes Geld.“). |
| W2 | Die Startseite hat kein „So funktioniert es“, keine FAQ, keinen Film. Die 11 Erklärfilme laufen nur auf `/willkommen/` und `/insights/`. | Drei Schritte (Aktie suchen, Urteile lesen, merken), ein Film im Hero, FAQ aus `landing/` übernehmen. |
| W3 | Niemand erklärt auf der Startseite, wie die Urteile entstehen. | Abschnitt „So entsteht ein Urteil“ mit der Stufenleiste und einem Link zur Methodik. Die Grafik aus `ig-b-quant-score-lesen-3` passt dafür. |
| W4 | „Was der Score kann und was nicht“ steht nirgends. | Als Block auf der Quant-Methodik und auf der Startseite. Das ist die stärkste Vertrauensaussage (Bild `ig-b-…-4`). |
| W5 | Die Modellpflege ist nur intern dokumentiert. | Der freigegebene Kurztext aus `docs/quant/MODELLPFLEGE.md` als öffentliche Seite, verlinkt aus Quant. |
| W6 | Kein Glossar für alle Produkte, obwohl 193 Begriffe mit Definition vorliegen. | Eine Seite `/glossar/` aus `core/search-terms.json`; Fachwörter in allen Welten darauf verlinken. |
| W7 | Die Liste der Methodik-Seiten ist lückenhaft: Elliott, Hedgefonds, Screener, Insights und Portfolios fehlen; Technical „Regeln und Grenzen“ ist nicht verlinkt; Macro ist verlinkt, aber stillgelegt. | Je Welt eine Seite „So funktioniert es“ nach demselben Aufbau: Was, Woher, Wie lesen, Grenzen. |
| W8 | Die Wahl „Einsteiger, Fortgeschritten, Profi“ wirkt nur in Discover. | In Quant, Technical und Supertrader ebenfalls auswerten: Einsteiger sehen die Erklärung aufgeklappt. |
| W9 | Uneinheitliche Namen: „Ich“, „Mein Bereich“, „Mein Dashboard“; „News“ führt zu Insights und es gibt ein eigenes `/news/`; „KI“ und „AI“; drei verschiedene Screener; „Faktoren“ und „Eigenschaften“; „6“ und „sieben“; „Neun Welten“, elf Menüpunkte, „elf Bereiche“ auf www. | Eine Namensliste festlegen und überall durchziehen. Zahlen der Welten nicht nennen („Alle Welten. Ein Konto.“). |
| W10 | „6.000+ US-Aktien“ auf der Startseite ist veraltet (Abnahme: 5.786). | Aus den Daten rechnen oder „über 5.000“ schreiben. |
| W11 | Im Fuß der Startseite fehlen Impressum und Datenschutz; sie sind nur über das Menü erreichbar. | In den Fuß aufnehmen. Das ist ein Rechtstext-Thema und braucht deine Freigabe. |
| W12 | Insights ist die einzige öffentliche Fläche, erklärt das Produkt aber erst ganz unten. | Fester Block unter jedem Artikel: „Diese Aktie in Vision Universe“ mit den drei Urteilen und einem Knopf zur Anmeldung. |
| W13 | Keine Belege: keine Nutzerstimmen, keine Presse, keine Zahlen. | Kurzfristig „Darauf kannst du dich verlassen“ ausbauen (Quellen, Methodik, für alle gleich). Nutzerstimmen erst sammeln, wenn die Seite offen ist. |

## App

| Nr. | Lücke | Vorschlag |
|---|---|---|
| A1 | Kein eigenes Onboarding; es gilt der Web-Ablauf. | Drei Karten beim ersten Start: Eine Aktie, jede Perspektive · So liest du ein Urteil · Merke dir deine erste Aktie. Die Karussell-Slides lassen sich dafür übernehmen. |
| A2 | Die App erklärt nicht, warum Registrierung und Abo im Web laufen. | Ein Satz auf dem Anmeldebildschirm mit Knopf „Im Browser registrieren“. |
| A3 | Native Funktionen bleiben unsichtbar (Wischen vom Rand, Face ID, tägliche Zusammenfassung). | Einmaliger Hinweis nach der Anmeldung und ein Eintrag „Tipps“ im Konto. |
| A4 | Das Web-Manifest beschreibt nur Discover und startet dort; die native App startet auf `/willkommen/`. | Beschreibung auf das ganze Produkt ändern, Start vereinheitlichen. |
| A5 | Die Watchlist lässt sich in der App nur lesen und leeren. | Hinzufügen direkt in der App, sonst der Hinweis mit Sprung zur Aktienseite. |
| A6 | Erklärungen („?“) sind ungleich verteilt: viele in Hedgefonds und Discover, wenige in Quant und Supertrader. | Jede Kachel mit einem Urteil bekommt ein „?“ mit demselben Aufbau: Was heißt das, wie entsteht es, was sagt es nicht. |

## Reihenfolge

1. Sofort und ohne Risiko: W1, W9, W10, A2, A4 (Texte und Namen).
2. Danach: W3, W4, W5, W6, W12 (Erklärflächen; die Inhalte liegen vor).
3. Mit deiner Entscheidung: Passwortsperre, PRO-Marken, App-Hinweis auf www, W11.
