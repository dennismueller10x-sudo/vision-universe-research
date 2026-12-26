# Vorlage „KI-Beben-Serie" (Report als blätterndes Heft)

Drei Reels zum Report „KI-Beben 2027": 1 Anthropic, 2 „99 von 100", 3 Hacker-Alarm. Eine Komposition für alle, `data.json` wählt mit `{"teil":1}` den Teil (Teil 3 braucht zusätzlich `kurve`, die Punkte der Vorfall-Kurve aus der Report-Seite).

- **Heft:** Die echten Report-Seiten blättern als Doppelseiten um den Rücken (`PG` vorn, `RS` Rückseite), bis das Ereignis `fan` kommt, und fächern dann auf (`heft()`). Im Hook erscheint der Fächer klein. Seitenbilder: `pdftoppm -r 100` aus dem veröffentlichten PDF nach `assets/pg-NN.jpg`.
- **Weitere Bilder:** `assets/` bekommt die KI-Bilder aus `landing/web/img/report/ki-2027/`, `inter-latin.woff2` und `druck/bild/logo-weiss.png`.
- **Ablauf:** `build_script.py script-N.txt tts`, Stimme, `tighten.py`, `build_script.py … timing`, `render.mjs timing=… data=data.json`, `sfx.py`, `mix_adv.py`, `finalize_audio.sh`, `compose.sh a`.
- **Aussprache:** „KI“ als `Ka-Ih` schreiben (Begründung in `ki-beben-report`).
- **Lehren:** Linien mit `vector-effect:non-scaling-stroke` nicht über `pathLength` zeichnen (die Linie bleibt unvollständig), sondern über einen Zuschnitt freigeben. Eine umgeblätterte Seite zeigt ihr eigenes Rückseitenbild (gespiegelt eingesetzt), sonst steht Text spiegelverkehrt im Bild. Klingt „Wischn Juniwörs“ in einer Aufnahme undeutlich, das Satzstück aus einer anderen Aufnahme der Serie einsetzen (kostenlos), nicht neu aufnehmen.
