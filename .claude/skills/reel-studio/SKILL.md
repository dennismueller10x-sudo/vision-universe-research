---
name: reel-studio
description: Baut Instagram-Reels für Vision Universe (Thema, Fakten, Hook, Skript, HeyGen-Stimme, HyperFrames-Komposition, FFmpeg, Karte im Approval Center). Nutzen, wenn der Owner ein neues Reel, ein Skript, einen Hook, Caption oder eine Auswertung von Reels möchte.
---

# Reel-Studio

1. Lies `docs/studio/README.md` (Regeln des Owners, Zugänge) und `docs/studio/NEUES_REEL_ABLAUF.md` (Schritte mit Freigaben).
2. Wende die Formel aus `docs/studio/REEL_PLAYBOOK.md` an: Hook 70, Spike 90, Peak und Release, Re-Hook, eigener Beweis, Teilen und App. Hook-Score ab 7, sonst nicht produzieren.
3. Werkzeuge und Vorlage: `studio/reels/` (README dort). HeyGen und Stimme: `docs/studio/HEYGEN_API.md`, `docs/studio/STIMME_UND_SOUND.md`.
4. Halte dich an die harten Regeln: nichts veröffentlichen (nur Karte im Approval Center, Freigabe macht der Owner), vor jedem kostenpflichtigen HeyGen- oder Apify-Aufruf Kosten nennen und Freigabe holen, keine fremden Inhalte, Fakten aus Primärquellen, immer App-Hinweis, kein Kleingedrucktes im Video.
5. Trage nach jedem Reel Ergebnis und Lehre in `docs/studio/PRODUKTION_HISTORIE.md` und `docs/studio/REEL_RESEARCH.md` ein, damit das Wissen nicht verloren geht.

## Bezahlte Datenlieferanten nie nennen (Owner 29.12.2026)

Bezahlte Datenlieferanten werden nie genannt: weder im Video noch im eingeblendeten Text, im Sprechtext, im Bildtext (Caption), im Artikel, auf der Karte, in der Story oder im Report. Gemeint ist jeder Anbieter, von dem Vision Universe Daten, Nachrichtenfeeds oder Werkzeuge bezieht, bezahlt oder kostenlos (Kurs-, Fundamental-, Analysten- und Nachrichtendaten, Abruf- und Medienwerkzeuge); die Liste der Namen steht in `scripts/quality/supplier-names.mjs`. Stattdessen neutral: „lizenzierter Datenanbieter“, „Geschäftsberichte des Unternehmens“, „Angabe Dritter, Stand …“ oder nur „Stand <Datum>“. Öffentliche Quellen dürfen genannt werden: Behörde (SEC, ESMA, EZB), Unternehmensmeldung oder Geschäftsbericht, Börse als Handelsplatz, Fondsgesellschaft, ein Medium als Urheber einer Meldung, ein öffentlicher Beitrag (z. B. auf X). Pressequellen (Medien, Agenturen, Unternehmensmeldungen, Behörden, öffentliche Beiträge) dürfen in Artikeln als Quelle stehen; ein Unternehmen, das unser Datenlieferant ist, wird auch dann nicht genannt, wenn es zugleich Medium ist (weder als Medium noch als Link in `quellen` oder `belege`; der Erzeuger `products/insights/build.mjs` und `reel-check.mjs` brechen dann ab). Stützt sich eine Aussage nur auf eine solche Quelle: mit Pressequelle, Unternehmensmeldung oder Behörde belegen, sonst streichen. Analystenhäuser bleiben Inhalt („Morgan Stanley hebt das Kursziel“). Regel: `docs/legal/WORTWAHL.md` 5a; Prüfung: `core/tests/supplier-names.test.mjs`, `products/aktie/producer/reel-check.mjs`, `products/social/producer/ig-reel.mjs`.

