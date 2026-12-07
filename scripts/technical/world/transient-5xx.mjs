/* Vorübergehende 5xx bei einer Auslieferung: die Regel steht seit 07.12.2026 für alle Live-Prüfungen in
   scripts/quality/transient-5xx.mjs (nur 502/503/504, höchstens zwei Wiederholungen nach 5 s und 15 s).
   Vorgeschichte Technical: Messung 20.11.2026 (7 rote Läufe mit je einem 503) und Steuerung 23.11.2026 (Szene nach 503 neu laden). */
export { ohneVorubergehende5xx, szeneMitWiederholung, holeMitWiederholung, wiederholungNach, istVoruebergehend, istKonsole5xx, VORUEBERGEHEND, ABSTAENDE_MS } from "../../quality/transient-5xx.mjs";
