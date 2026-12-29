# Vision Universe Studio: Reels

> **Einstieg Studio.** Aktuelle Arbeitsregeln: [CLAUDE.md](../../CLAUDE.md); datierte Entscheidungen: [Neustart-Plan](../PLAN_NEUSTART_2026-11.md). Bei Widersprüchen zu historischen Abschnitten gelten diese Quellen. Weitere Seiten sind Fachbelege, keine parallelen Einstiege. [Landkarte](../README.md).


Einstieg für jede neue Sitzung, in der ein Reel entstehen soll. Stand 2026-10-21.

**Satz für einen neuen Chat:** „Lies `docs/studio/README.md` und baue ein neues Reel zu <Thema>." Claude findet danach alles Weitere hier.

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

## Dokumente

| Datei | Inhalt |
|---|---|
| [NEUES_REEL_ABLAUF.md](NEUES_REEL_ABLAUF.md) | Schritt für Schritt vom Thema bis zur Karte im Approval Center, mit Freigaben und Kosten |
| [REPORT_VIDEO.md](REPORT_VIDEO.md) | **Aus einem Report wird ein Video:** freigegebenes Muster (Hauptvideo, Teil 2, Story) mit Aufbau, Entscheidungen und Ablauf; Skill `report-video` |
| [REEL_PLAYBOOK.md](REEL_PLAYBOOK.md) | Formel (Hook 70 → Spike 90 → Peak/Release → Re-Hook → Beweis → Teilen), Formate, Hook-Score, Checklisten, Messplan |
| [REEL_RESEARCH.md](REEL_RESEARCH.md) | Belege: eigene Zahlen, 332 Finanz-Reels, Nischen, Kallaway, HeyGen-Video |
| [HEYGEN_API.md](HEYGEN_API.md) | HeyGen-Schnittstellen, Stimmen, Preise, Fallstricke |
| [STIMME_UND_SOUND.md](STIMME_UND_SOUND.md) | Helmut, Aussprache, Musik, Effekte, Lautheit |
| [PRODUKTION_HISTORIE.md](PRODUKTION_HISTORIE.md) | Alle bisherigen Reels, Entscheidungen, Fehler und Lösungen |
| [FAKTEN_ALTERSVORSORGE_RIESTER.md](../archiv/studio/FAKTEN_ALTERSVORSORGE_RIESTER.md) | Geprüfte Gesetzesfakten für Altersvorsorge-Reels |
| [ERKLAERSERIE.md](../archiv/studio/ERKLAERSERIE.md) | Willkommensseite `/willkommen/`: Highlights mit Erklärvideos, Produkte, Neuigkeiten; Sprechertexte und Einsetzen neuer Videos |
| [AUTOMATISIERUNG.md](../archiv/studio/AUTOMATISIERUNG.md) | Weg zum automatischen Ablauf, mit den Freigabe-Schranken |
| [../../studio/reels/README.md](../../studio/reels/README.md) | Werkzeuge und Vorlage (Skripte) |
| [../../studio/reels/templates/aktie-geschaeftszahlen/README.md](../../studio/reels/templates/aktie-geschaeftszahlen/README.md) | Aktien-Reel aus Produktdaten, auch deutsche Aktien (Euro, Fiscal.ai-Geschäftszahlen, Xetra-Schluss); Probelauf ohne Kosten mit `stock_storyboard.mjs` |

## Regeln des Owners (gelten immer)

1. Nichts wird ohne Freigabe des Owners im Approval Center veröffentlicht. Es gibt keinen Weg daran vorbei.
2. Jedes Reel führt zur Vision-Universe-App („bald verfügbar", Endkarte „App", nicht „Studio").
3. Kein Kleingedrucktes im Video und auf Grafiken oder Karussell-Slides (Owner 23.11.2026). Quellen, Stand und Hinweise stehen in der Caption. Markierte Wörter in Überschriften dürfen nicht in die Zeile darüber ragen (genug Zeilenabstand).
4. Keine fremden oder ungeklärten Videos, Bilder, Stimmen oder Musik. Fremde Reels nur intern analysieren, nie wiederverwenden.
5. Kein neues Abo, keine Änderung an der Produktivinfrastruktur, keine Anzeigen ohne Auftrag.
6. Jeder kostenpflichtige Aufruf (HeyGen, Apify) wird vorher mit Kosten genannt und vom Owner freigegeben. Keine wiederkehrenden Abfragen ohne Zustimmung.
7. Fakten werden an Primärquellen geprüft. Zahlen und Zielkurse sind „Modell, keine Prognose", keine Anlageberatung.
8. Meta verlangt die Kennzeichnung fotorealistischer KI-Bilder: Hinweis in der Caption („Teile der Bilder sind KI-generiert"), bei TikTok der KI-Schalter.
9. Sprache: Deutsch.
10. **Schlussaufruf:** Vorerst immer die App (Entscheidung des Owners am 21.10.2026). Kein Schick-das-weiter-Satz im Sprechertext und keine Änderung an fertigen Reels (das Riester-Reel bleibt in der letzten Fassung). Teilen und Speichern wirken über den Inhalt, nicht über einen gesprochenen Aufruf.

## Was funktioniert (Meta-Daten 17.10. bis 28.12.2026, 133 Reels)

Quelle: Workflow `Social Instagram Check` mit `backup=true`, Branch `backup/instagram-20261229-0558`. Bei jeder neuen Auswertung diesen Abschnitt ersetzen, nicht anhängen.

| Thema | Reels | Median-Reichweite | Median-Wiedergabe | Shares je Reichweite |
|---|---|---|---|---|
| Tesla FSD/Robotaxi | 19 | 25.669 | 21,4 s | 2,3 % |
| Nvidia/Chips | 55 | 1.803 | 14,7 s | 0,4 % |
| Tesla/Musk sonst (Optimus, SpaceX, Fusion) | 13 | 1.789 | 13,7 s | 0,5 % |
| Makro/Zinsen | 4 | 1.722 | 14,7 s | 0,3 % |
| sonstige Aktien | 20 | 734 | 10,4 s | 2,6 % |
| KI allgemein | 22 | 192 | 9,4 s | 0,2 % |

1. **Tesla FSD in Deutschland/Europa trägt den Kanal.** Seit dem 13.12. lag jedes FSD-Europa-Reel bei 10.000 bis 98.000 Reichweite, alles andere fast immer unter 8.000. Tesla ohne FSD-Bezug (Optimus, SpaceX, Fusion) läuft nur wie Nvidia.
2. **Nachricht schlägt Analyse.** Die Top-Hooks melden ein Ereignis: „Es ist durch“, „Es ist offiziell“, „Es ist passiert“, „Am Dienstag stimmt Europa ab“. Deutscher Bezug verstärkt („Todesstoß für die deutschen Autobauer?“, Tagesschau-Reel).
3. **Geteilt wird Bestätigung.** Shares bis 3,7 % der Reichweite bei FSD-Nachrichten; bei Nvidia und Makro unter 0,5 %.
4. **Wiedergabezeit:** Das Tagesschau-Reel hielt 43,6 s im Schnitt (Konflikt mit deutschen Medien, durchgehend Bewegtbild). Reels mit langen Grafikstrecken und Zahlenkolonnen halten 9 bis 15 s.
5. **Schwach:** KI-Allgemeinthemen (Median 192), Tagesrückblicke, Gewinnspiele (unter 6 s Wiedergabe). SpaceX-Kinderaktien (28.12.) nur 1.789 trotz gutem Inhalt: Musk-Thema ohne Tesla-FSD-Bezug.
6. **Uhrzeit** zeigt keinen belastbaren Effekt; das Thema erklärt die Unterschiede.

## Schnitt (Owner 29.12.2026)

- Jede sichtbare Einstellung mindestens 2 s, keine Blitzer unter 1 s. Vor dem Senden harte Schnitte im Bildband prüfen (`select='gt(scene,0.3)'`).
- Kein Herstellerlogo, keine Abspanntexte, keine Aufnahmen nur vom Heck. Ausschnitte nur aus Strecken ohne eigenen Schnitt im Quellvideo (vorher Szenen erkennen).
- Hinter Grafiken läuft immer Video, abgedunkelt und leicht unscharf. Kein leerer Hintergrund.
- Keine Quellenangaben im Bild (siehe Regel 3); „Keine Anlageberatung“ klein in der Fazit-Karte, Quellen in der Caption.
- „Keine Anlageberatung“ nicht als gesprochenen Schlusssatz vor die Frage an die Zuschauer setzen.

## Marke

Hintergrund `#08080a`, Text `#f4f5f1`, Akzent Lime `#c8f531`, Schrift Inter, minimaler Fintech-Look. Logo `assets/vision-universe-logo.png`, Schrift `assets/fonts/inter-latin.woff2`.

## Konto und Zugänge

- Instagram `@app.visionuniverse`, ID `17841480148117405`. Worker `social.visionuniverse.de` hält das Token. Der Admin-Schlüssel liegt nur als GitHub-Secret `VU_SOCIAL_ADMIN_KEY`. Er wird nie im Chat oder in Dateien genannt.
- HeyGen: REST-Aufrufe an `api.heygen.com` laufen über den Proxy der Sitzung (Schlüssel wird dort eingesetzt). HeyGen-Guthaben wird vom Owner aufgeladen, Auto-Reload ist aus.
- Musik: Dropbox des Owners (MCP-Verbindung), eigener Track, siehe STIMME_UND_SOUND.md.
- Recherche: Apify (MCP). Pro Lauf Kosten im Voraus nennen.
- Veröffentlichung: Workflow `Social Reel vorbereiten` (`social.yml, Teil reel (vormals social-reel.yml)`) legt nur die Karte an. Freigeben und Senden macht der Owner im Approval Center.
- Meta-Insights (nur lesend): Workflow `Social Instagram Check`, siehe `docs/operations/INSTAGRAM_CLAUDE_CODE.md` und `INSTAGRAM_REELS.md`.

## Fachbelege und weiterführende Dokumentation

Die folgenden Quellen werden verlinkt, nicht zusammenkopiert. Bei datierten Berichten bezeichnet „gültig“ ihren Referenzwert; daraus folgt keine neue Freigabe.

- [VU_SOCIAL_AGENT_GRAPH.md](../archiv/VU_SOCIAL_AGENT_GRAPH.md)
- [VU_SOCIAL_ARCHITECTURE.md](../archiv/VU_SOCIAL_ARCHITECTURE.md)
- [VU_SOCIAL_E2E_NACHWEIS.md](../VU_SOCIAL_E2E_NACHWEIS.md)
- [VU_SOCIAL_EIGENE_DOMAIN.md](../VU_SOCIAL_EIGENE_DOMAIN.md)
- [VU_SOCIAL_EVIDENCE_REGIME.md](../archiv/VU_SOCIAL_EVIDENCE_REGIME.md)
- [VU_SOCIAL_LINKAGE_DIAGNOSE.md](../archiv/VU_SOCIAL_LINKAGE_DIAGNOSE.md)
- [VU_SOCIAL_META_CONNECT.md](../archiv/VU_SOCIAL_META_CONNECT.md)
- [VU_SOCIAL_META_LOGIN_DIAGNOSE.md](../archiv/VU_SOCIAL_META_LOGIN_DIAGNOSE.md)
- [VU_SOCIAL_NORTH_STAR_GAP.md](../archiv/VU_SOCIAL_NORTH_STAR_GAP.md)
- [VU_SOCIAL_OWNER_DECISIONS.md](../archiv/VU_SOCIAL_OWNER_DECISIONS.md)
- [VU_SOCIAL_SHADOW_LOOP.md](../archiv/VU_SOCIAL_SHADOW_LOOP.md)
- [VU_SOCIAL_SMOKE_PUBLISH.md](../archiv/VU_SOCIAL_SMOKE_PUBLISH.md)
- [VU_SOCIAL_VISUAL_ARCHITECTURE.md](../archiv/VU_SOCIAL_VISUAL_ARCHITECTURE.md)
- [social/WORK_OUTPUT_CONTRACT.md](../social/WORK_OUTPUT_CONTRACT.md)
- [studio/AUTOMATISIERUNG.md](../archiv/studio/AUTOMATISIERUNG.md)
- [studio/ERKLAERSERIE.md](../archiv/studio/ERKLAERSERIE.md)
- [studio/FAKTEN_ALTERSVORSORGE_RIESTER.md](../archiv/studio/FAKTEN_ALTERSVORSORGE_RIESTER.md)
- [studio/HEYGEN_API.md](HEYGEN_API.md)
- [studio/NEUES_REEL_ABLAUF.md](NEUES_REEL_ABLAUF.md)
- [studio/PRODUKTION_HISTORIE.md](PRODUKTION_HISTORIE.md)
- [studio/REEL_PLAYBOOK.md](REEL_PLAYBOOK.md)
- [studio/REEL_RESEARCH.md](REEL_RESEARCH.md)
- [studio/STIMME_UND_SOUND.md](STIMME_UND_SOUND.md)
- [werbetrailer/WERBETRAILER_ARRIVAL_2.md](../archiv/werbetrailer/WERBETRAILER_ARRIVAL_2.md)

### Historische Arbeitsstände

Abgelöste Übergaben und Statusberichte; zur Nachvollziehbarkeit erhalten. Maßgeblich sind der Einstieg und der aktuelle Plan.

- [VU_SOCIAL_HANDOFF.md](../archiv/2026/VU_SOCIAL_HANDOFF.md)
- [VU_SOCIAL_PHASE_A_AUDIT.md](../archiv/2026/VU_SOCIAL_PHASE_A_AUDIT.md)
