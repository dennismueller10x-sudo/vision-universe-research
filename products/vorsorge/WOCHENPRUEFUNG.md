# ETF-Wochenprüfung

Auftrag des Owners vom 01.01.2027: Jeder ETF muss aktuell sein (Positionen, Kosten, Kurse), ein paar Tage Verzug sind in Ordnung.
Die meisten Werte holen Datenläufe (Kurse werktags, Kosten und Listen samstags). Dieser Ablauf kümmert sich um den Rest:
Werte, die nur nachgeschlagen werden können. Er läuft donnerstags in einer geplanten Claude-Sitzung.

1. Neuesten `main` holen, Zweig neu anlegen. Daten: `git fetch origin data/live`, `vorsorge/data/ucits` in einen leeren Scratch-Ordner entpacken.
2. `node scripts/vorsorge/etf-wochenpruefung.mjs plan --daten <ordner> --out plan.json`
3. **Positionen:** jeden Fonds aus `toplisten` auf seiner `quelle` einmal lesen (Unteragent `web-fetch`). In `producer/recherche/etf-toplisten.json`
   die 25 größten Positionen, `anzahl`, `stand` und `geprueft` erneuern. Auch ohne neuen Stand `geprueft` setzen. Nur übernehmen, was auf der Seite steht.
   Springt ein Gewicht um mehr als 3 Punkte oder wechselt mehr als die Hälfte der Namen, mit einer zweiten Quelle abgleichen.
4. **Kosten, automatisch:** `... kosten --daten <ordner> --schreiben true --out kosten.json` (rund 5 Minuten). Jede Abweichung am Dokument selbst nachlesen, erst dann ändern.
5. **Kosten, von Hand:** die Fonds aus `kosten.dieseWoche` (am längsten ungeprüft zuerst) per Websuche nachschlagen, Anteilsklassen eines Fonds zusammen.
   In `etf-recherche.json` `geprueft` setzen, bei einer Änderung `ter`, `quelle` und `stand`; eine Änderung braucht zwei übereinstimmende Quellen. So ist jeder Wert
   spätestens nach rund vier Wochen wieder geprüft. Dazu je Woche eine Suche nach Gebührenänderungen bei Vanguard, Fidelity und WisdomTree.
6. **Alte Listen und Kurse** (`alteListen`, `alteKurse`): neu dazugekommene Fälle untersuchen. US-Vergleichsfonds (SEC) sind naturgemäß Monate alt.
7. `node --test products/vorsorge/tests/*.test.mjs`, ein PR mit Label `merge-bereit`. Der Kurslauf am selben Abend (22:17 UTC) bringt die Werte auf die Seite.
8. Bericht an den Owner in zwei bis drei Sätzen: was sich geändert hat, was nicht prüfbar war. Hat etwas nicht geklappt, steht das im ersten Satz.

Nie: Sperren umgehen (403, 429, Captcha, Login), Fondsportale per Skript abrufen, Werte schätzen, persönliche Daten in Anfragen.
