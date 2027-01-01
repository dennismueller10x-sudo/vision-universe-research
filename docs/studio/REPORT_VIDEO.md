# Aus einem Report wird ein Video (Muster)

Stand 26.12.2026. Freigegebenes Muster des Owners: Hauptvideo zu „KI-Beben 2027", Fassung 4. Für jeden weiteren Report gilt derselbe Aufbau, dieselbe Stimme und dieselbe Musik.

**Satz für einen neuen Chat:** „Mach mir aus dem Report <Name> ein Video wie bei unseren anderen Aktienreports." (Skill `report-video`)

Es entstehen immer drei Stücke:

| Stück | Vorlage (`studio/reels/templates/`) | Länge | Kosten |
|---|---|---|---|
| Hauptvideo: der Report ist die Bühne | `ki-beben-report/` | 60 bis 75 s | Stimme |
| Teil 2, ein bis zwei Tage später: eine Frage aus dem Report mit echten Zahlen | `ki-beben-aktien/` | 55 bis 70 s | Stimme |
| Story mit Platz für den Link-Sticker, Video und Standbild | `report-story/` | 9 s | keine |

Bis zur Stimme ist alles kostenlos. Vor der Aufnahme den Preis nennen und die Freigabe holen (rund 0,1 bis 0,15 USD je Video).

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

## Aufbau des Hauptvideos

| Teil | Inhalt | Im Muster |
|---|---|---|
| 1. Hook (0 bis 7 s) | Größte Zahl des Reports, im ersten Bild lesbar, dazu das Heft | „10-mal schneller … 99 von 100 fallen zurück" |
| 2. Vorlage (bis 18 s) | Wer hat es gesagt, warum zählt das? Nur belegbare Reichweite und Namen | Elad Gil, 13 Mio. Aufrufe, Elon Musk |
| 3. Unsere Arbeit (bis 32 s) | „Wir haben daraus einen ganzen Report gemacht": Grafiken, Checks, Seitenzahl, kostenlos. Das Heft blättert | 14 Grafiken, Aktien-Check, Depot-Check |
| 4. Drei Punkte (bis 53 s) | Je Punkt eine Seite im Heft, Kamera hinein, eine Zahl auf der Karte | Anthropic, Blasen-Falle, Hacker-Alarm |
| 5. Nutzen und Adresse (bis 63 s) | Was kann ich damit tun? Dann die kurze Adresse | „So checkst du dein Depot", visionuniverse.de/aktienreport |
| 6. App (bis 73 s) | Echte App-Seite, Story, „Bald verfügbar", Endkarte | Apple |

## Was der Owner entschieden hat

- Der Report ist **vom ersten Bild an** zu sehen und blättert. Ein Hauptvideo statt einer dreiteiligen Serie.
- Den Report **verkaufen**: „Wir haben daraus einen ganzen Report gemacht". Nie „übersetzt" oder „auf Deutsch zusammengefasst".
- Nicht „Das Beste kommt zum Schluss", sondern der Nutzen („So checkst du dein Depot").
- App-Bilder sind **echte Aufnahmen** aus unserer App. App-Hinweis ja, aber nicht als plumpe Werbung.
- Keine Aktienliste im Hauptvideo; Firmen kommen in Teil 2, mit Zahlen und ohne Urteil.
- „Erstmalig in Deutschland" nur mit Beleg, sonst „exklusiv bei uns".
- Kurze Adresse statt langer: Weiterleitung in `landing/scripts/build.mjs` (`KURZADRESSEN`). `/aktienreport` zeigt auf einen einzigen Report. Für den nächsten eine eigene Adresse anlegen, damit alte Videos nicht auf den falschen Report führen.

## Ablauf

1. **Report muss live sein** (Web, PDF, Kurzadresse). Seiten als Bilder: `pdftoppm -r 150 -jpeg report.pdf h`, benannt `h-01.jpg` und so weiter.
2. **Fakten** aus Report und Primärquellen. Wortwahl nach [WORTWAHL.md](../legal/WORTWAHL.md): beschreiben, keine Empfehlung, kein Kursziel.
3. **Vorlage kopieren**, `script.txt` und `caption.txt` neu schreiben. Seitenzahlen in `PK` und `CK`, Karten, Kopfzeilen (`TAGS`) und bei anderer Seitenzahl die Zahl der Blätter anpassen, in `sfx.py` dieselben Zeiten.
4. **App-Bilder:** Ausgabe bauen (`scripts/ci/seed-data-branch.sh alle`, dann `node scripts/vu2/build-release.mjs --output=<ordner>`, in einem eigenen Worktree), dann `node studio/reels/tools/app-bilder.mjs <ordner> assets TICKER`. Szenen mit Kursgewinnen („Die Zeitreise", „Der Sparplan") nicht zeigen.
5. **Stumme Vorschau, kostenlos:** Wortzeiten schätzen, `build_script.py … timing`, dann `tools/blick.sh "<zeiten>" 6 320 t.json blick.jpg`. Überläufe und Überlappungen hier beheben, nicht nach dem Rendern.
6. **Text und Preis dem Owner zeigen**, Freigabe abwarten.
7. **Stimme** Helmut ([HEYGEN_API.md](HEYGEN_API.md)), dann `tighten.py` mit Tempo 1,14 bis 1,27 (Ziel gut 2,2 Wörter je Sekunde). Prüfen mit Whisper und `tools/lautpruefung.py`. Schreibweisen im Sprechertext: KI = `Ka-Ih`, Vision Universe = `Wischn Juniwörs`, Schrägstrich = `Släsch`, Zahlen ausgeschrieben.
8. **Film:** `tools/film.sh t.json vo.wav <vorlage>/sfx.py music.mp3 out.mp4`. Musik: `System_Collapse` ab 15,6 s ([STIMME_UND_SOUND.md](STIMME_UND_SOUND.md)). Ziel −14,2 LUFS.
9. **Dem Owner schicken**, Änderungen einarbeiten, Freigabe abwarten.
10. **Karte:** Datei hochladen ([HEYGEN_API.md](HEYGEN_API.md), signierte Adresse), Workflow `social.yml` mit `teil=reel`, `reel_action=prepare`. Die Adresse läuft nach rund sieben Tagen ab, vorher posten. Veröffentlichen macht nur der Owner.
11. **Festhalten:** Zeile in [PRODUKTION_HISTORIE.md](PRODUKTION_HISTORIE.md), neue Vorlage oder Lehre hier ergänzen.
