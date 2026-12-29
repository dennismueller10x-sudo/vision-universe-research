---
name: report-video
description: Macht aus einem Vision-Universe-Report (PDF und Webseite, z. B. KI-Beben oder ein Bankenresearch-Report) Instagram-Videos nach dem freigegebenen Muster – Hauptvideo mit blätterndem Report, Teil 2 mit Zahlenvergleich und eine Story mit Platz für den Link-Sticker. Nutzen, wenn der Owner sagt „mach mir daraus ein Video wie bei unseren anderen Aktienreports", „Reel zum Report" oder „Story zum Report".
---

# Report-Video

1. Lies `docs/studio/REPORT_VIDEO.md` (Muster, Entscheidungen des Owners, Ablauf) und `docs/studio/README.md` (Regeln).
2. Kopiere die Vorlagen unter `studio/reels/templates/`: `ki-beben-report/` (Hauptvideo), `ki-beben-aktien/` (Teil 2), `report-story/` (Story). Jede hat eine README mit den Stellschrauben.
3. Alles bis zur stummen Vorschau ist kostenlos und geht ohne Rückfrage. Die Stimme erst nach Preisangabe und Freigabe aufnehmen.
4. Nichts veröffentlichen: nur die Karte im Approval Center anlegen, und das erst, wenn der Owner die Fassung freigegeben hat.
5. Danach Historie und Muster ergänzen.

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

