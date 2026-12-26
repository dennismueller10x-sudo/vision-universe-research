# Vorlage „KI-Beben-Serie" (Report als blätterndes Heft)

Drei Reels zum Report „KI-Beben 2027": 1 Anthropic, 2 „99 von 100", 3 Hacker-Alarm. Eine Komposition für alle, `data.json` wählt mit `{"teil":1}` den Teil (Teil 3 braucht zusätzlich `kurve`, die Punkte der Vorfall-Kurve aus der Report-Seite).

- **Heft:** Die echten Report-Seiten blättern als Daumenkino um den Rücken und fächern dann auf (`heft()`), klein im Hook und groß im Schluss. Seitenbilder: `pdftoppm -r 100` aus dem veröffentlichten PDF nach `assets/pg-NN.jpg`.
- **Weitere Bilder:** `assets/` bekommt die KI-Bilder aus `landing/web/img/report/ki-2027/`, `inter-latin.woff2` und `druck/bild/logo-weiss.png`.
- **Ablauf:** `build_script.py script-N.txt tts`, Stimme, `tighten.py`, `build_script.py … timing`, `render.mjs timing=… data=data.json`, `sfx.py`, `mix_adv.py`, `finalize_audio.sh`, `compose.sh a`.
- **Lehren:** Linien mit `vector-effect:non-scaling-stroke` nicht über `pathLength` zeichnen (die Linie bleibt unvollständig), sondern über einen Zuschnitt freigeben. Gedrehte Seiten bekommen eine leere Rückseite, sonst steht gespiegelter Text im Bild.
