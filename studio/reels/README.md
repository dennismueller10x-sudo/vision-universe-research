# Studio: Reel-Werkzeuge

Lokale Pipeline für Vision-Universe-Reels (HTML-Komposition im HyperFrames-Stil, Chromium, FFmpeg). Konzept und Formel: [docs/studio/REEL_PLAYBOOK.md](../../docs/studio/REEL_PLAYBOOK.md). Belege: [docs/studio/REEL_RESEARCH.md](../../docs/studio/REEL_RESEARCH.md).

Nichts hier veröffentlicht etwas. Veröffentlicht wird nur im Approval Center durch den Owner. Es liegen keine Medien, Schlüssel oder fremden Inhalte im Ordner.

## Inhalt

| Datei | Zweck |
|---|---|
| `tools/tighten.py` | Kürzt lange Wortlücken (über 0,26 s auf 0,13 s), hebt das Tempo (atempo), schreibt Wortzeiten |
| `tools/synth_sfx.py` | Synthetisierte Einschläge, Riser und Ticks aus den Wortzeiten (rechtefrei) |
| `tools/mix_adv.py` | Stimme, Effekte und Musik mischen, Musik unter der Stimme abgesenkt |
| `tools/finalize_audio.sh` | Pegel auf −14,2 LUFS, Spitzenbegrenzung |
| `tools/render.mjs` | Rendert die Komposition als transparente Bildfolge (Playwright und Chromium) |
| `tools/compose.sh` | FFmpeg: Hintergrund (Variante `b` mit Clips), Bildfolge, Ton zu MP4 |
| `tools/build_script.py` | Skript-DSL (`[[s2]]`, `[[e:name]]`, `{gesprochen|Anzeige}`, `**fett**`) zu Sprechtext und Zeitplan |
| `tools/sfx_events.py` | Effekte aus den Ereignismarken des Skripts (statt fester Wortnummern) |
| `tools/film.sh` | Alles in einem Schritt: Bilder, Effekte, Musik, Mischung, MP4 (auch ohne Stimme) |
| `tools/blick.sh` | Kontaktbogen einzelner Zeitpunkte, kostenlose Vorschau vor der Stimme |
| `tools/app-bilder.mjs` | Handybilder der eigenen Aktienseite und Story aus einer lokal gebauten Ausgabe |
| `tools/lautpruefung.py` | Aussprache mit einem Lautmodell prüfen (KI, Namen) |
| `templates/ki-beben-report/`, `ki-beben-aktien/`, `report-story/` | Muster für Report-Videos, siehe [REPORT_VIDEO.md](../../docs/studio/REPORT_VIDEO.md) |
| `templates/tesla-ark/` | Referenzreel: Komposition, Zeitberechnung, Stimmentext, Caption |
| `templates/meta-muse/` | Hook ab Bild 1, Zeichnungen, Handy-Mock-up, Hintergrundbilder |
| `templates/quartalszahlen/` | datengesteuerte Zahlenvorlage (`data.json`), Beispiel Tesla Q3 |
| `templates/aktie-geschaeftszahlen/` | Einzelaktie aus den Produktdaten (US und Europa, Beträge in Landeswährung), Daten/Sprechtext/Caption/Storyboard aus `tools/stock_storyboard.mjs` (Probelauf ohne Kosten) |
| `tools/stock_storyboard.mjs` | Aktien-Reel als Probelauf: liest die Aktiendatei (Europa: Fiscal.ai-Geschäftszahlen), schreibt `data.json`, `script.txt`, `caption.txt`, `storyboard.json` nach `--out`, prüft die Wortwahl; `--alle-europa` für alle Europa-Titel mit Geschäftszahlen (in Euro; EZB-Kurse aus dem Datenzweig wie die Aktienseite, Umsatz und Gewinn mit dem Kurs des Kurstags) |
| `templates/marktbriefing-film/` | zeitloser Produktfilm im hellen Website-Design (weißer Grund), Bildschirme aus einer Ausgabe, Ablage der Videos |

## Ablauf in Kürze

Arbeitsordner anlegen, `assets/` mit `assets/fonts/inter-latin.woff2` (als `inter-latin.woff2`) und `assets/vision-universe-logo.png` aus dem Repo füllen. Playwright-Core und Chromium bereitstellen (in der Cloud-Sitzung `/opt/pw-browsers/chromium-*`).

```bash
# 1. Stimme (kostet Guthaben, nur nach Freigabe, ein Aufruf)
curl -X POST https://api.heygen.com/v3/voices/speech -H "Content-Type: application/json" \
     -H "Idempotency-Key: <neu je Aufruf>" -d @tts_request.json -o tts_response.json
# Stimme Helmut: voice_id e8b866d761284bd6b188848f3c9f5d4e, engine elevenlabs, model eleven_v3
# Aussprache: "Vision Universe" als "Wischn Juniwörs" schreiben, kein <break> am Textanfang

# 2. Audio laden, Pausen kürzen, Tempo 1,14
python3 -I tools/tighten.py tts_response.json vo_raw.wav vo.wav words.json 1.14

# 3. Transkript gegenprüfen (faster-whisper small), Aussprache und Wortgrenzen kontrollieren

# 4. Zeiten und Szenen (Skript anpassen: Wortanzahl und Szenengrenzen)
python3 -I templates/tesla-ark/build_timing.py words.json timing.json

# 5. Bilder rendern (vier Prozesse parallel, i0/i1 sind Bildnummern bei 30 fps)
node tools/render.mjs out=frames timing=timing.json i0=0 i1=361 &  # usw.

# 6. Ton
python3 -I tools/synth_sfx.py timing.json sfx.wav
ffmpeg -ss 15.6 -t <Länge+3> -i music.mp3 -ar 48000 -ac 2 music_slice.wav
python3 -I tools/mix_adv.py timing.json vo.wav sfx.wav music_slice.wav mixraw.wav 1.0
tools/finalize_audio.sh mixraw.wav mix.wav

# 7. Zusammensetzen (b = mit Hintergrund-Clips, a = nur Grafik)
bash tools/compose.sh b frames mix.wav out.mp4 timing.json [clip1.mp4 ...]
```

Hosting und Karte: HeyGen-Asset-Upload (`create_asset_upload`, PUT, `complete_asset_upload`) liefert eine signierte Adresse, die rund sieben Tage gilt. Danach Workflow **Social Reel vorbereiten** (`social.yml, Teil reel (vormals social-reel.yml)`, `action=prepare`) mit Content-ID, Video-Adresse und Caption.

## Hinweise

- Das Render-Werkzeug wiederholt Bilder bis zu dreimal. Bricht es dennoch mit `Target crashed` ab: `df -h /tmp` prüfen (Kontingent voll) und fehlende Bilder (`f00000.png` bis `f0NNNN.png`) in Blöcken nachrendern (`i0=… i1=…`).
- `render.mjs` nimmt `data=data.json` (setzt `window.DATA`) und `ovl=0` (undurchsichtiger Hintergrund).

- `templates/tesla-ark/composition.html` verweist auf zwei Bilddateien (`cab_duo.jpg`, `opt_duo.jpg`), die nicht im Repo liegen (Herkunft und Rechte der Bilder sind Sache des Owners). Für neue Reels diese Szenen durch eigenes Material oder reine Grafik ersetzen.
- Die Skripte schreiben nur in den Arbeitsordner, nie in `quant/data`, `discover/data` oder andere generierte Artefakte.
- Kosten je Reel: Stimme etwa 0,1 bis 0,15 USD, HeyGen-Clip 768p etwa 0,10 USD je 5 Sekunden.
