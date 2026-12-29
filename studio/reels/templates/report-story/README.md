# Vorlage „Story zum Report" (mit Platz für den Link-Sticker)

9 Sekunden, Musik ohne Stimme, kostenlos. Das Heft blättert auf und wieder zu; das letzte Bild ist zugleich das Standbild.

- **Assets:** `h-01.jpg` bis `h-20.jpg`, `explosion.jpg` (Titelmotiv), `logo-weiss.png`, `inter-latin.woff2`. Bei anderer Seitenzahl `length:10` und `PK` anpassen, dazu „20 Seiten".
- **Timing:** `{"TM":{"sc":[0,2,4,5,6,7,8],"ev":{},"clips":[]},"SUBS":[],"TOTAL":9}` als `t.json`, `{}` als `data.json`.
- **Bauen:** `tools/film.sh t.json - - music.mp3 story.mp4`; Standbild ist `fr_t/f00269.png`.
- **Posten:** Link-Sticker unter den Pfeil (y 1440 bis 1590). Oben 200 px und unten 300 px bleiben frei. Den Link-Sticker setzt der Owner in der Instagram-App, über die Schnittstelle geht das nicht.
